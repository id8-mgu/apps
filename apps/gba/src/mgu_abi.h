/* mgu_abi.h - the exports a GBA core wasm module must provide for gba-core.js, and the imports
 * the JS side provides. Shared by the real core (gba_mgu.c, wrapping mGBA) and the pipeline test
 * core (test_core.c). Keeping both on one ABI means the JS driver never changes between them.
 */
#ifndef MGU_ABI_H
#define MGU_ABI_H
#include <stdint.h>

#define GBA_W 240
#define GBA_H 160

/* export a function to the wasm module under an exact name (wasm-ld keeps it) */
#define MGU_EXPORT(name) __attribute__((export_name(#name))) name

/* GBA key bits, REG_KEYINPUT order (matches KEY in gba-core.js) */
enum { K_A = 0, K_B = 1, K_SELECT = 2, K_START = 3, K_RIGHT = 4, K_LEFT = 5, K_UP = 6, K_DOWN = 7, K_R = 8, K_L = 9 };

/* imports from JS (env.*). Marked as wasm imports so wasm-ld binds them to the env module that
 * gba-core.js supplies, instead of erroring on an undefined symbol. */
#define MGU_IMPORT(name) __attribute__((import_module("env"), import_name(#name))) name

extern uint32_t MGU_IMPORT(js_ticks)(void);           /* monotonic ms since start */
extern void MGU_IMPORT(js_frame)(void);               /* mark: a video frame was drawn this tick */
extern void MGU_IMPORT(js_audio)(const int16_t *p, uint32_t nsamples); /* optional: stereo s16 samples */

#endif
