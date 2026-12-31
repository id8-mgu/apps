# Building it

What the app does and how to add games is in the [main README](../../README.md#gba).

- `gba.wasm` is the emulator: [mGBA](https://github.com/mgba-emu/mgba) 0.10.3 (MPL-2.0, not changed) with the small layer in `src/`, compiled to WebAssembly.
- `gba-core.js` runs it. With **Faster engine** on, `gba-remote.js` starts `gba-child.js`, which runs it in a second process on the Store's newer Node. If that fails, the app runs it itself.
- `videoshm.js` writes each picture to a shared memory file, which the Store's renderer shows.
- `view.js` holds the pages, on the shared menu. `controls.js` turns the iDrive controller and the on-screen buttons into the game's keys.
- `snake.gba` is the built-in game.

## USB controller
`gamepad.js` reads `/dev/input/js0` to `js2`, if the head unit has them. The buttons follow a PlayStation controller. `data/gba/gamepad.json` in the app's folder can change them.

## Build
1. `bash build.sh` fetches mGBA and makes `gba.wasm`. The top of the file lists what it needs. `bash build.sh test` makes a test picture instead, to check the tools.
2. Build the app with the shared [kit](../../kit).
