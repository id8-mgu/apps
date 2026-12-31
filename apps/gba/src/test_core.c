/* test_core.c - a self-contained "core" on the real mgu_* ABI, to prove the toolchain and the
 * JS driver end to end WITHOUT a GBA core. It renders a 240x160 animated test pattern, moves a
 * box with the D-pad, and flashes on A. Build:  ./build.sh test   ->  gba.wasm
 *
 * When this runs in the app on the car and you can see the pattern move with the knob, the whole
 * pipeline (zig -> wasm MVP -> Node 8 -> framebuffer -> renderer -> screen -> input) is proven,
 * and only the GBA core itself (gba_mgu.c) remains.
 */
#include "mgu_abi.h"
#include <string.h>

static uint8_t fb[GBA_W * GBA_H * 4];      /* RGBA */
static uint8_t keys[10];
static int bx = 112, by = 72;              /* box position */
static uint32_t t = 0;
static char argbuf[1024];

char *MGU_EXPORT(mgu_argbuf)(void) { return argbuf; }
int MGU_EXPORT(mgu_start)(void) { memset(fb, 0, sizeof fb); return 0; }
int MGU_EXPORT(mgu_load_rom)(void) { bx = 112; by = 72; return 0; }   /* "loads" the test pattern */
void MGU_EXPORT(mgu_reset)(void) { bx = 112; by = 72; t = 0; }
int MGU_EXPORT(mgu_width)(void) { return GBA_W; }
int MGU_EXPORT(mgu_height)(void) { return GBA_H; }
uint8_t *MGU_EXPORT(mgu_screen)(void) { return fb; }
void MGU_EXPORT(mgu_key)(int down, int bit) { if (bit >= 0 && bit < 10) keys[bit] = down ? 1 : 0; }
void MGU_EXPORT(mgu_frameskip)(int n) { (void)n; }
int MGU_EXPORT(mgu_save)(int slot) { (void)slot; return 0; }
int MGU_EXPORT(mgu_load)(int slot) { (void)slot; return -1; }
int MGU_EXPORT(mgu_sram_dirty)(void) { return 0; }

static void put(int x, int y, uint8_t r, uint8_t g, uint8_t b) {
    if (x < 0 || y < 0 || x >= GBA_W || y >= GBA_H) return;
    uint8_t *p = &fb[(y * GBA_W + x) * 4];
    p[0] = r; p[1] = g; p[2] = b; p[3] = 255;
}

void MGU_EXPORT(mgu_tick)(void) {
    if (keys[K_LEFT]) bx -= 2;
    if (keys[K_RIGHT]) bx += 2;
    if (keys[K_UP]) by -= 2;
    if (keys[K_DOWN]) by += 2;
    if (bx < 0) bx = 0; if (bx > GBA_W - 24) bx = GBA_W - 24;
    if (by < 0) by = 0; if (by > GBA_H - 24) by = GBA_H - 24;
    /* animated gradient background, so a frozen screen is obvious */
    for (int y = 0; y < GBA_H; y++)
        for (int x = 0; x < GBA_W; x++)
            put(x, y, (uint8_t)(x + t), (uint8_t)(y - t), (uint8_t)(t >> 1));
    /* the box: white, or red while A is held */
    uint8_t r = 255, g = keys[K_A] ? 0 : 255, b = keys[K_A] ? 0 : 255;
    for (int y = 0; y < 24; y++)
        for (int x = 0; x < 24; x++)
            put(bx + x, by + y, r, g, b);
    t++;
    js_frame();
}
