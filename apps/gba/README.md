# GBA

A Game Boy Advance emulator for iDrive 8 (MGU), styled to match the iDrive 8 M interface. It plays
full screen while the car is parked, with the iDrive knob or on-screen touch buttons. A small free
homebrew game (Snake) is built in, so there is something to play straight away.

## How it works

- The emulator core is **mGBA 0.10.3** compiled to WebAssembly (`gba.wasm`), driven from JavaScript
  by `gba-core.js` (a small WASI shim for the OAP Node runtime). This is the same shape as the
  community Doom app: the C engine runs in WebAssembly, the app code is plain JS.
- The whole screen is drawn by the app (`view.js`) in the house style: the game in the main view, a
  dark-blue page beside it (Play / Games / Controls / Options), and the menu at the driver's edge.
- A game plays full screen with the sidebar hidden and the touch buttons clustered on the driver's
  side. Tap **Menu** to step out, tap the game to go back in.

## Using it

- **Play / Games / Controls / Options** switch freely from the menu.
- **Games** lists your games. Pick one to play. A built-in Snake is always there.
- **Play** (while a game is loaded and paused) has Resume, Save state, Load state and Reset.
- **Controls**: the iDrive knob is off by default; turn it on to use it (press = A, BACK = B,
  MENU = Start, OPTION = Select, tip = D-pad). On-screen buttons are always available. A USB pad is
  mapped automatically where the unit exposes it as an input device.
- **Options**: Parked only (on by default), Sound, Show frame rate, Frame skip, Picture size, and
  Driver's side (right or left, flips the whole layout).

## Adding your own games

Copy `.gba` files into the app's data folder on the car:

```
data/gba/rom/<name>.gba
```

Make the file readable by the app (world-readable, e.g. `chmod 644`), then reopen the app and pick it
under Games. Only use game files you are entitled to; none are included beyond the built-in homebrew.

## Settings

| Setting | Default | What it does |
|---|---|---|
| Parked only | On | Pauses the game while the car is moving |
| Sound | Off | Game sound through the speakers (limited; see notes) |
| Show frame rate | On | A small fps number in the corner while you play |
| Frame skip | Auto | Skip frames to keep heavier games smooth |
| Picture size | Fit height | Fit, stretch, or integer-only scaling |
| iDrive knob | Off | Use the rotary controller to play |
| Driver's side | Right | Which side the menu and touch buttons sit on |

## Notes and limits

- **Frame rate** is shown on screen (Options › Show frame rate) so you can read the real on-car
  speed. It is the one thing that depends on the head unit's own performance.
- **Sound** is off by default; routing game audio to the car's audio system is limited and still
  rough.
- **USB controller** support depends on the unit exposing the pad as an input device; not all units
  do.
- Parked-only is on by default and should stay on for safety.

## Building

`build.sh` (no argument) clones mGBA 0.10.3 and compiles it to WebAssembly (WASM MVP) with `zig cc`
plus `wasm-opt --legalize-js-interface` for the Node runtime. The app ships as a **source package**,
which the head unit builds with its own copy of BMW's OAP SDK at install time. See `src/` for the
C shim over mGBA's mCore API and the app ABI header.
