# UI Elements

iDrive keeps the icons and background of its menus where apps cannot read them. UI Elements copies them, on the head unit itself, to a folder that apps can read. The Store installs it with the apps that use it, and they draw their own icons where a picture is missing.

It has no screen. An earlier version copied everything in one car with iDrive 8, and Vitals showed the icons and background. This version has only been tested on a computer. Other cars and software versions have not been tried.

## What it does
At each start of the head unit `copy.js` runs once, as root, and ends:
1. It checks that this is a BMW head unit with the iDrive 8 look. If not, it copies nothing.
2. It copies these, unchanged, to `/var/opt/ui-elements/`:
   - `icons/<Name>.res`: every icon in the menu icon folder
   - `large/<Name>.res`: every icon in the folder of large menu icons. In both, the M icon where there is one
   - `m/<item>.res` and `.ids`: six named packs: the thin background lines (two), the tick, the round button, the triangle and the arrow, from the M set where it has them
   - `index.json`, written last: `v` (1), `files`, `missing`, and where they were found
3. Later starts copy only what has changed, and everything again after new car software.

An app should read `index.json` once, never wait for it, and draw its own shapes when a file is missing. [`oemlook.js`](../../kit-changes/oemlook.js) does that.

## Access
- systemd leaves it one of root's special rights: reading files that are closed to others. One `mkdir` for the folder runs before that with full rights, and the Store runs `copy.js remove` as root when you remove it.
- It looks only under `/mnt/dataro` (not `hddata`, where personal files are) and `/var/begu`, plus the software version in `/etc`. It copies only files with the names above, opens them read-only and follows no links out of there.
- It writes only to `/var/opt/ui-elements`: at most 4 MB a file and 64 MB in all. Every app on the head unit can read the copies, and only root can change them.
- It has no network and reads no car signals. It takes no requests, names or paths from apps.
- Neither this folder nor the package holds a BMW file.

## Build and test
- Pack this folder with mgu-store's `deploy/hu artifact`.
- `NODE8=<node 8.16.2> node --test test/copy.test.mjs` runs it on a pretend car with made-up files. The head unit runs Node 8.
