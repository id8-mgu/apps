#!/bin/bash
# build.sh - build gba.wasm, the GBA emulator core, the way the Doom app builds doomgeneric:
# zig cc -> wasm32-wasi (MVP) -> wasm-opt (legalize for the car's Node 8 OAP runtime).
#
#   ./build.sh test      compile src/test_core.c  (self-contained test pattern; pipeline proof)
#   ./build.sh           compile the real core: mGBA (pinned) + src/gba_mgu.c   <-- VERIFIED WORKING
#
# Verified 2026-12-20: mGBA 0.10.3 compiles clean to WASM MVP with the recipe below; the built core
# loads a ROM, renders correct video, takes input (D-pad/A/B/...), and saves/loads states, all driven
# by gba-core.js under a Node-8-style WASI shim.
#
# Needs: zig + binaryen's wasm-opt.
#   pip install ziglang==0.13.0            # -> `python3 -m ziglang`
#   npm install binaryen@119              # -> node_modules/.bin/wasm-opt
#   export WASM_OPT=$PWD/node_modules/.bin/wasm-opt
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
ZIG=${ZIG:-"python3 -m ziglang"}
WASM_OPT=${WASM_OPT:-wasm-opt}
OUT=${OUT:-$HERE/gba.wasm}
MODE=${1:-mgba}
MGBA_TAG=${MGBA_TAG:-0.10.3}
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT

ZIGFLAGS="-target wasm32-wasi -mcpu=mvp -mexec-model=reactor -O2 -DNDEBUG -Wno-everything"
LEGALIZE="--enable-sign-ext --enable-mutable-globals --legalize-js-interface --signext-lowering -O3"

if [ "$MODE" = "test" ]; then
    echo "== building test core (pipeline proof) =="
    $ZIG cc $ZIGFLAGS -I"$HERE/src" -o "$TMP/raw.wasm" "$HERE/src/test_core.c"
    "$WASM_OPT" "$TMP/raw.wasm" $LEGALIZE -o "$OUT"
    ls -l "$OUT"; exit 0
fi

echo "== building mGBA core (tag $MGBA_TAG) =="
MGBA="$HERE/third_party/mgba"
if [ ! -d "$MGBA/.git" ]; then
    git clone --depth 1 --branch "$MGBA_TAG" https://github.com/mgba-emu/mgba "$MGBA"
fi

# mGBA has no generated headers to make: flags come from -D (below), and version.c is written here
# (the core only needs the symbols to exist).
cat > "$TMP/version.c" <<'VEOF'
#include <mgba/core/version.h>
MGBA_EXPORT const char* const gitCommit = "wasm";
MGBA_EXPORT const char* const gitCommitShort = "wasm";
MGBA_EXPORT const char* const gitBranch = "wasm";
MGBA_EXPORT const int gitRevision = -1;
MGBA_EXPORT const char* const binaryName = "mgba";
MGBA_EXPORT const char* const projectName = "mGBA";
MGBA_EXPORT const char* const projectVersion = "0.10.3";
VEOF

# The verified minimal GBA-core source set (ARM cpu + GBA board + software renderer + mCore + util +
# blip_buf). No GL, no debuggers, no scripting, no threads, no zip/png/elf, no FILE*-based vfs.
FILES="
 arm/arm arm/decoder arm/decoder-arm arm/decoder-thumb arm/isa-arm arm/isa-thumb
 core/core core/config core/interface core/log core/serialize core/directories core/input core/timing
 core/cache-set core/map-cache core/tile-cache core/bitmap-cache core/sync core/lockstep core/library core/cheats core/mem-search
 gba/gba gba/core gba/bios gba/hle-bios gba/dma gba/io gba/memory gba/timer gba/video gba/audio gba/savedata
 gba/serialize gba/overrides gba/input gba/sio gba/sharkport gba/cheats gba/sio/gbp gba/sio/joybus
 gba/cart/gpio gba/cart/ereader gba/cart/matrix gba/cart/vfame
 gba/cheats/codebreaker gba/cheats/gameshark gba/cheats/parv3
 gba/renderers/video-software gba/renderers/software-bg gba/renderers/software-mode0 gba/renderers/software-obj gba/renderers/cache-set gba/renderers/common
 gb/audio
 util/vfs util/string util/formatting util/table util/hash util/crc32 util/circle-buffer util/configuration util/memory util/gbk-table util/text-codec util/ring-fifo util/patch util/patch-ips util/patch-ups util/patch-fast
 util/vfs/vfs-fd util/vfs/vfs-mem util/vfs/vfs-dirent
 third-party/blip_buf/blip_buf
"
SRC=""; for f in $FILES; do SRC="$SRC $MGBA/src/$f.c"; done

# Defines: GBA-only, no threads, 32-bit colour (default). HAVE_LOCALE etc. tell mGBA that
# wasi-musl already provides locale_t / localtime_r / strdup (so it does not redefine them).
DEFS="-DM_CORE_GBA -DDISABLE_THREADING -DMINIMAL_CORE=2 -DMGBA_STANDALONE \
 -DHAVE_STRDUP -DHAVE_STRNDUP -DHAVE_LOCALTIME_R -DHAVE_LOCALE -DHAVE_NEWLOCALE -DHAVE_FREELOCALE -DHAVE_USELOCALE"

# shellcheck disable=SC2086
$ZIG cc $ZIGFLAGS $DEFS -I"$MGBA/include" -I"$MGBA/src" -I"$HERE/src" \
    $SRC "$TMP/version.c" "$HERE/src/gba_mgu.c" -o "$TMP/raw.wasm"
"$WASM_OPT" "$TMP/raw.wasm" $LEGALIZE -o "$OUT"
ls -l "$OUT"
echo "built the real mGBA core."
