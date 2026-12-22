# GBA emulator app for the BMW MGU (iDrive 8)

A Game Boy Advance emulator packaged as an MGU Store app, built the same way the community Doom app
is built. This folder is a working **skeleton with a proven build pipeline**: a test core compiles,
runs through the real app driver, and responds to input. The remaining work is wiring and compiling
the actual GBA core (mGBA) and measuring its speed on the car.

Status as of 2026-12-20: **the real mGBA core is built and verified off-car.** It compiles to WASM,
loads a ROM, renders correct video, takes input (D-pad / A / B / ...), and saves/loads states, all
through the app driver. The shipped `gba.wasm` **is the real mGBA core**. Not yet deployed to the car;
on-car speed is the remaining unknown, and deploy waits for the owner's go-ahead.

---

## How it works (why this is the right shape)

Custom MGU apps don't run native binaries and don't own a raw framebuffer. They are JavaScript apps
that run in the car's **OAP app runtime (Node 8.16.2)** and draw through BMW's GPU renderer
(`mgu-render`). The Doom app proves the pattern: the game engine (doomgeneric, C) is compiled to
**WebAssembly**, and JS glue feeds it input and pulls each RGBA frame to the renderer.

This app does the same with a GBA core:

```
ROM (yours) ─▶ gba.wasm (GBA core, C→WASM) ─▶ gba-core.js (drives it, Node-8 WASI shim)
                                                      │ RGBA 240×160 frame each tick
                                                      ▼
   iDrive knob + on-screen buttons ─▶ controls.js ─▶ main.js ─▶ mgu-render (GPU) ─▶ screen
                                                      ▲
                                         parked-only gate (car speed signal)
```

Key consequence: **the core is compiled to `wasm32`, not native x86-64.** The host CPU (the car's
Intel Atom A3960) runs the WASM inside Node's V8, so the build is CPU-independent — one `gba.wasm`
works regardless of the unit's architecture. That is why the Doom app ships a single `doom.wasm`.
("Compile for x86-64 off-unit" applies to native programs; this app has no native code.)

### Confirmed platform facts (from the live read of the car)

- **App runtime: Node 8.16.2** (OAP apps run under `/usr/bin/node`). → WebAssembly **MVP only**, so
  the build lowers sign-extension and splits 64-bit args (`wasm-opt --legalize-js-interface`), and
  `gba-core.js` provides its own WASI shim over `fs` (Node 8 has no `node:wasi`). Node 22 is present
  but is only for Store background services, not app code.
- **CPU: Intel Atom A3960, 4 cores @ 1.9 GHz, no AVX**, 7.4 GB RAM (~2.4 GB free). Modest but real.
- **Graphics: GLES 3.0 via `mgu-render` 0.8.2** (+ `idrive7-renderd` 2.1.20). Draw through the
  renderer (this app does), never a raw framebuffer.
- **Input: no `/dev/input`.** Touch and knob arrive via `mgu-render` + `mgu-inputgate` 1.3.0 and the
  `FrontCCU` SOME/IP signal. → controls are the iDrive knob + an **on-screen touch overlay**.
- **Install target: `/var/opt`** (31.6 GB free). System `/` is read-only and 98 % full — never write there.
- **Packaging: MGU Store packages** (`component.json`); the `idrive7-apps` build tool produces these.

---

## Files

| File | What |
|---|---|
| `app.json` | manifest: screens (MAIN menu, GAME canvas), settings (parked-only, frame skip, scale, knob), the `FrontCCU`/`Vehicle2` signals, `mguHmi: [ID7, ID8]`, `requires` renderer + inputgate |
| `main.js` | app entry: menu, ROM picker, parked gate, the draw loop, save-state on pause/exit |
| `gba-core.js` | drives the WASM core; Node-8 WASI shim (ROM read-only under `/rom`, saves under `/state`,`/save`) |
| `controls.js` | iDrive knob (push = D-pad, press = A) + on-screen buttons + USB gamepad → GBA keys |
| `gamepad.js` | USB controller (PlayStation pad etc.) via the Linux joystick device → GBA keys |
| `build.sh` | `./build.sh test` (test core) or `./build.sh` (real mGBA core) → `gba.wasm`. Verified. |
| `src/mgu_abi.h` | the `mgu_*` export ABI + `env.*` imports, shared by both cores |
| `src/test_core.c` | self-contained test-pattern "core" on the ABI — the pipeline proof |
| `src/gba_mgu.c` | the real core: a thin shim over mGBA's `mCore` API. **Verified working.** |
| `gba.wasm` | **the real mGBA core** (2.78 MB). `build.sh test` swaps in the test core if you want it. |

---

## Build

Needs `zig` (wasm32-wasi C compiler) and binaryen's `wasm-opt`:

```sh
pip install ziglang==0.13.0          # provides `python3 -m ziglang`
npm install binaryen@119             # provides node_modules/.bin/wasm-opt
export WASM_OPT=$PWD/node_modules/.bin/wasm-opt

./build.sh test     # -> gba.wasm (test-pattern core; verified working)
./build.sh          # -> gba.wasm (clones mGBA 0.10.3 + compiles the GBA core; see notes below)
```

Then package it as a Store app with the `idrive7-apps` kit's `kit/tools/build.py gba`
(produces `dist/gba@<version>.tgz`), add it to the MGU Store as a repo/tree source, and install.

### What's proven vs what's left

- **Proven off-car (done):**
  - `build.sh` compiles **mGBA 0.10.3** + the shim clean to WASM MVP (2.78 MB), and `build.sh test`
    builds the test core. Both legalize for Node 8.
  - `gba-core.js` instantiates the module under the Node-8 WASI shim; `mgu_start / mgu_load_rom /
    mgu_tick / mgu_screen / mgu_key / mgu_save / mgu_load` all work.
  - Running a tiny **self-built** test ROM (no copyright), the core renders the full picture
    correctly, input reaches the emulated `KEYINPUT` (RIGHT clears bit 4, A clears bit 0, release
    returns to idle), and a 397 KB save state writes and loads.
  - Rough speed **on this cloud x86-64 host (Node 22): ~0.5 ms/frame, ~35× real-time.** This is NOT
    the car; see below.
  - App plumbing (menu, ROM picker, parked gate, renderer draw, knob + touch + gamepad controls) is complete.
- **Left (next milestones):**
  1. **Measure speed on the car** — the one real unknown. The Atom A3960 under **Node 8** (older,
     slower V8) and WASM-MVP interpreter (no JIT) will be far slower than the host above. Deploy the
     test core first to confirm the on-car path, then the mGBA core and read the fps log line. Expect
     heavier games to need frame skip; some may not hit full speed.
  2. **On-car render/input transport** — this app uses the `idrive7-apps` kit, which draws through
     `idrive7-renderd` (installed on the car, 2.1.20). Confirm the draw + touch path against the real
     renderer protocol and adjust if needed.
  3. **USB controller on-car check** — see the section below (needs an on-car device-node check).
  4. **Audio** — off by default; wire `js_audio` → an MGU audio sink if wanted (non-trivial).
  5. **Touch overlay polish** — draw the D-pad + buttons on the GAME canvas so they're visible.

---

## Using it (once a real core is built)

1. Copy your own `.gba` files to the car under the app's data dir: `data/gba/rom/`. **Nothing is
   bundled; only use game files you are entitled to.**
2. Open the app → it lists your games → **Choose game** cycles them, **Play** starts.
3. **Parked only** is on by default: the game pauses while the car moves and saves a state. Keep it on.

## USB controller (e.g. a PlayStation pad)

Supported in the app: `gamepad.js` reads the Linux joystick device (`/dev/input/jsN`) and maps a
pad's buttons + D-pad/stick to GBA keys. It's hot-plug aware, and its default map targets a
DualSense/DualShock over USB; every event is logged on first connect so the map can be tuned, and you
can override it with `data/gba/gamepad.json`.

**The open question is the car, not the app.** The live profile found that **`/dev/input` does not
exist** on the MGU today, and only a "Power Button" shows in the input list. So before a USB pad can
work we need an on-car check (via the debug/MCP side):

1. Plug a USB controller into the car's data USB port and see if any node appears: `/dev/input/jsN`,
   `/dev/input/eventN`, or `/dev/hidrawN`.
2. Check `dmesg` for USB enumeration of the pad and whether `joydev` / `usbhid` / `evdev` modules are
   present/loaded.
3. If a `jsN` node appears → it should work as-is. If only `hidraw` → `gamepad.js` needs a small
   hidraw reader added (straightforward). If nothing appears → the car's USB port may not be in host
   mode for HID, or the kernel lacks the input nodes, and it may not be feasible without deeper changes.

The app is built so this "just works" the moment a joystick node is present, and stays dormant and
harmless if it isn't.

## Caveats

- Personal use on your own rooted car. Don't deploy without testing the test core first.
- GBA on a knob is inherently awkward; the on-screen touch buttons are the primary controls.
- mGBA is MPL-2.0; this shim and the app glue follow the Doom app's GPL-compatible structure. Keep
  the licenses with any build you distribute.
