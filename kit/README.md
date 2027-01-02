# Kit

The apps are built with the app kit from [idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps), which was made for iDrive 7. This folder holds the changes that make it work on iDrive 8 (`kit.patch`) and the parts the apps share, such as the menu, the text and the error reports.

## Build an app
1. Get idrive7-apps at commit `999b2ef` and run `git apply kit.patch` in it.
2. Copy the `.js` files from here, except `srcpack.js`, to its `kit/runtime/`, and `hind.json`, `hindl.json` and `OFL-Hind.txt` to `kit/runtime/fonts/`.
3. Copy the app's folder from [`apps/`](../apps) to its `apps/` and run `python3 kit/tools/build.py <id>`. [MTube](../apps/mtube/docs/BUILD.md), [Phone Mirror](../apps/phone_mirror/README.md) and [GBA](../apps/gba/README.md) have more steps of their own. The build puts the licences of the kit and its fonts in every package, in `kit/` and `kit/fonts/`.
4. Make a source package, the only kind that runs on iDrive 8: `node srcpack.js dist/<id>@<version>.tgz <version> <new file>.tgz <folder of mgu-store>`. The head unit adds BMW's own library to it when the Store installs it.
