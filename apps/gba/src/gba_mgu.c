/* gba_mgu.c - the real GBA core for the app: a thin platform shim over mGBA's mCore API, exposing
 * the mgu_* ABI that gba-core.js drives (the same ABI as test_core.c).
 *
 * mGBA (https://github.com/mgba-emu/mgba, MPL-2.0) is the portable C GBA core used by RetroArch.
 * build.sh clones it at a pinned tag and compiles its GBA core sources together with this file to
 * wasm32-wasi (MVP), then legalizes for Node 8 - exactly the recipe the Doom app uses for
 * doomgeneric. mGBA is a pure-C interpreter core (no JIT), which is what WASM MVP needs.
 *
 * STATUS: integration target. The ABI, lifecycle and calls below follow mGBA's public mCore API,
 * but the exact build flags (color format, disabled subsystems) must be settled on the first real
 * compile - see build.sh notes. test_core.c is the piece that compiles and runs on the car today.
 */
#include "mgu_abi.h"
#include <stdlib.h>
#include <string.h>

#include <mgba/core/core.h>
#include <mgba/core/serialize.h>
#include <mgba/gba/core.h>
/* struct GBA: reach video.frameskip to skip the PPU render too. mgu_abi.h defines GBA_H (screen height)
 * as a macro, which collides with this header's own #ifndef GBA_H include guard and would skip its body.
 * Undefine our macro across the include, then restore it so the array-size uses below still work. */
#pragma push_macro("GBA_H")
#undef GBA_H
#include <mgba/internal/gba/gba.h>
#pragma pop_macro("GBA_H")
#include <mgba-util/vfs.h>

static struct mCore *core = NULL;
static uint32_t cbuf[GBA_W * GBA_H];        /* core draws here (mColor = 32-bit) */
static uint8_t  fb[GBA_W * GBA_H * 4];      /* we hand RGBA bytes to JS */
static uint32_t keymask = 0;
static char argbuf[1024];
static int skip = 0;

char *MGU_EXPORT(mgu_argbuf)(void) { return argbuf; }
int MGU_EXPORT(mgu_width)(void) { return GBA_W; }
int MGU_EXPORT(mgu_height)(void) { return GBA_H; }
uint8_t *MGU_EXPORT(mgu_screen)(void) { return fb; }
/* n frames skipped between drawn ones. This drives mGBA's own video.frameskip, so the PPU does NOT render the
 * skipped frames (the real cost saved), not just the copy out. The CPU still runs every frame, so game time keeps
 * advancing: skipping lets more frames of game run per second on a slow unit (real speed) while drawing fewer. */
void MGU_EXPORT(mgu_frameskip)(int n) {
    skip = (n < 0) ? 0 : (n > 8 ? 8 : n);
    if (core) ((struct GBA *)core->board)->video.frameskip = skip;
}
int MGU_EXPORT(mgu_sram_dirty)(void) { return 0; }   /* battery save flush: wire later */

int MGU_EXPORT(mgu_start)(void) {
    core = GBACoreCreate();
    if (!core) return -1;
    if (!core->init(core)) return -2;
    mCoreInitConfig(core, NULL);
    core->setVideoBuffer(core, (void *)cbuf, GBA_W);
    /* 240x160, no frame skip in the core (we pace in JS / skip here) */
    unsigned w = GBA_W, h = GBA_H;
    core->desiredVideoDimensions(core, &w, &h);
    return 0;
}

int MGU_EXPORT(mgu_load_rom)(void) {
    if (!core) return -1;
    struct VFile *rom = VFileOpen(argbuf, O_RDONLY);
    if (!rom) return -2;
    if (!core->loadROM(core, rom)) { rom->close(rom); return -3; }
    /* battery save lives next to the state, under the app data dir; path chosen by JS via argbuf2
     * could be added. For now the core keeps SRAM in memory; save states capture it. */
    core->reset(core);
    return 0;
}

void MGU_EXPORT(mgu_reset)(void) { if (core) core->reset(core); }

void MGU_EXPORT(mgu_key)(int down, int bit) {
    if (bit < 0 || bit > 9) return;
    if (down) keymask |= (1u << bit); else keymask &= ~(1u << bit);
}

static void to_rgba(void) {
    /* mGBA's 32-bit color_t is BGR8 (M_RGB5_TO_BGR8 / M_RGB8_TO_NATIVE = 0x00BBGGRR), so on
     * little-endian wasm the bytes in memory are R,G,B,X (red in the low byte). We emit R,G,B,255. */
    for (int i = 0; i < GBA_W * GBA_H; i++) {
        uint32_t c = cbuf[i];
        fb[i * 4 + 0] = (uint8_t)(c);         /* R */
        fb[i * 4 + 1] = (uint8_t)(c >> 8);    /* G */
        fb[i * 4 + 2] = (uint8_t)(c >> 16);   /* B */
        fb[i * 4 + 3] = 255;
    }
}

void MGU_EXPORT(mgu_tick)(void) {
    if (!core) return;
    struct GBA *gba = core->board;
    core->setKeys(core, keymask);
    /* mGBA renders this frame iff its counter is <= 0 now (it decrements/resets inside runFrame); present exactly
     * those, so to_rgba never copies a frame the PPU skipped. */
    int rendered = gba->video.frameskipCounter <= 0;
    core->runFrame(core);
    if (!rendered) return;
    to_rgba();
    js_frame();
}

int MGU_EXPORT(mgu_save)(int slot) {
    if (!core) return -1;
    char path[64];
    /* /state/slot<n>.ss resolves (gba-core.js) to dataDir/gba/state/slot<n>.ss */
    int n = 0; const char *pre = "/state/slot"; while (pre[n]) { path[n] = pre[n]; n++; }
    path[n++] = (char)('0' + (slot & 7));
    const char *suf = ".ss"; for (int i = 0; suf[i]; i++) path[n++] = suf[i];
    path[n] = 0;
    struct VFile *vf = VFileOpen(path, O_WRONLY | O_CREAT | O_TRUNC);
    if (!vf) return -2;
    bool ok = mCoreSaveStateNamed(core, vf, SAVESTATE_SAVEDATA | SAVESTATE_RTC);
    vf->close(vf);
    return ok ? 0 : -3;
}

int MGU_EXPORT(mgu_load)(int slot) {
    if (!core) return -1;
    char path[64];
    int n = 0; const char *pre = "/state/slot"; while (pre[n]) { path[n] = pre[n]; n++; }
    path[n++] = (char)('0' + (slot & 7));
    const char *suf = ".ss"; for (int i = 0; suf[i]; i++) path[n++] = suf[i];
    path[n] = 0;
    struct VFile *vf = VFileOpen(path, O_RDONLY);
    if (!vf) return -2;
    bool ok = mCoreLoadStateNamed(core, vf, SAVESTATE_SAVEDATA | SAVESTATE_RTC);
    vf->close(vf);
    return ok ? 0 : -3;
}
