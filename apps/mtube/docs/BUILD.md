# How MTube is made

Two packages: `mtube` (the files in this folder, the app on the screen) and `mtube-d` (`service/`, search, fetching, decoding and sound).

- From [RideTube for iDrive 8](https://github.com/waliworld/iDrive8-RideTube) at `b43844f`, by JustAnotherPU and Waliworld: `service/`, `ytdec/` (video decoder), `ytaud/` (sound decoder), `yt.js` and `parked.js`.
- yt-dlp is in neither package. The service downloads yt-dlp's official release on the head unit and runs it only if it is signed with yt-dlp's own key: see [service/README.md](../service/README.md).
- Changed in the service: its own name, socket, folders, frame file and internet user, so that it can be installed beside RideTube. The phone remote and the sending of logs are removed.
- New: `service/cast.js`, `app-test/`, `tools/` and all other files of the app.
- How the link to a phone works was learned from [yt-cast-receiver](https://github.com/patrickkfkan/yt-cast-receiver) by Patrick Kan (MIT). None of its code is used.

## Build
1. The app kit, as in steps 1 and 2 of the [kit](../../../kit), then `patch -p1 -d kit/runtime < kit-font.patch` (icons as ready shapes, and a font of the app's own).
2. The app's files (those beside `app.json`) to `apps/mtube/` in the kit, `python3 kit/tools/build.py mtube`, then make a source package of it (step 4 there). Ready-made packages crash on iDrive 8.
3. `bash service/prebuilt.sh` fetches the picture decoder from RideTube's release and checks it, and `sh ytaud/build.sh service/build/ytaud` builds the sound decoder. Then pack `service/` with mgu-store's `deploy/hu artifact`.
4. `icons.js` is made by `node tools/make-icons.js <rounded/ of @material-symbols/svg-400> <kit/runtime> icons.js`.
5. `latin.js` is made by `node tools/make-font.js <Hind-Regular.ttf> <kit/runtime> latin.js`.

## Tests
- `node8 app-test/test.js <built javascript folder>`: the built app on Node 8.16.2 with a pretend service and a pretend car.
- `node service/test/test_ytd.js`, `test_cast.js` (with a pretend YouTube and phone), `test_sound.js`, `test_sdkread.js`, `test_thumb.js`, `test_proxy.js`, and the Python tests beside them.
- The link to phones was tried with YouTube's own servers and a pretend phone on 2026-12-31: code, play, pause, seek, next.
