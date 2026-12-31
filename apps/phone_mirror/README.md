# Building it

What the app does, what it cannot do and what it keeps is in the [main README](../../README.md#phone-mirror).

| Package | Folder | What it is |
|---|---|---|
| `phone_mirror` | this one | The app on the screen |
| `phone-mirror-d` | `service/`, with the receiver from `receiver/` | The receiver, the pairing and the firewall |

## Who can connect
- The receiver runs, and the firewall is open for it, only while the app is in front, and up to 10 seconds after (a minute when a phone is mirroring, for the reversing camera). With **Stop when I leave the app** off, a connected phone stays until it stops.
- UxPlay's own code entry can be walked round: its open pairing lets any phone in, and it takes a code before one was shown. `receiver/patch.py` shuts these ways. A phone that has not proved a key that we know may only ask for information and pair. A code is good for one try, and at most six are given until the receiver starts again.
- The receiver runs as `nobody`. Only the service, which opens the firewall, is root.
- The service has no internet and sends nothing. Its log holds no name, code, address or key.

## Sound
The phone sends its sound with the picture. The receiver drops it, still packed, because the way to the speakers that was tried stays silent on iDrive 8.

## Build
1. `bash receiver/build.sh` makes `receiver/build/mirror-rx` in a pinned Ubuntu 18.04. It needs Docker, and fetches UxPlay, libplist and OpenSSL at fixed versions.
2. `sh build.sh <kit folder> <node 8>` builds the app and tests it. The kit folder is the idrive7-apps kit with the changes from this repository's [`kit/`](../../kit). Then make a source package of it, as step 4 there says.
3. Pack `service/` with mgu-store's `deploy/hu artifact`.

## Tests
- `sh receiver/test/run.sh`: the receiver with a pretend iPhone that pairs, encrypts and sends a picture as a real one does. Also strangers, wrong and used codes, and false keys.
- `python3 service/test/test_service.py <node 8>` (as root) and `node8 service/test/test_net.js`: the service with the real receiver and a pretend firewall.
- `node8 test/test.js <built javascript folder>`: the app with a pretend service and a pretend car.

The name people see is `title` in `app.json` and in `service/component.json`, and in `store.json`, `NOTICE` and the main README.
