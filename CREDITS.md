# Licences and credits

This project's own code is under the [MIT licence](LICENSE). You can use, change and share it, as long as you keep the copyright notice. MTube and Phone Mirror are the exceptions.

**MTube has a different licence:** everything in [`apps/mtube/`](apps/mtube) and both of its packages are under the [GPL, version 3 or later](apps/mtube/LICENSE). It includes changed code by other authors, who are named in its [NOTICE](apps/mtube/NOTICE). If you share a changed version, you must share its source under the same licence. [BUILD.md](apps/mtube/docs/BUILD.md) says what was changed and how to build it.

**Phone Mirror has a different licence too:** everything in [`apps/phone_mirror/`](apps/phone_mirror) and both of its packages are under the [GPL, version 3 or later](apps/phone_mirror/LICENSE), on the same terms. It includes changed code by other authors, who are named in its [licence list](apps/phone_mirror/THIRD_PARTY_LICENSES). Its [README](apps/phone_mirror/README.md) says how to build it.

The built-in Snake game is free for any use ([CC0](https://creativecommons.org/publicdomain/zero/1.0/)).

These parts belong to others and keep their own terms:

| Part | Used in | Terms |
|---|---|---|
| [idrive7-apps kit](https://github.com/cauliflowermossgrape/idrive7-apps) | All apps except UI Elements | MIT, [licence](kit/LICENSE-idrive7-apps.txt) |
| [mGBA](https://github.com/mgba-emu/mgba) 0.10.3 | GBA | [MPL-2.0](https://github.com/mgba-emu/mgba/blob/0.10.3/LICENSE), used without changes. `apps/gba/build.sh` builds it from its source |
| Code by others in MTube's service | MTube | GPL and others, [all licences](apps/mtube/THIRD_PARTY_LICENSES) |
| [UxPlay](https://github.com/FDH2/UxPlay) 1.74 with playfair, and other code in Phone Mirror's service | Phone Mirror | GPL and others, [all licences](apps/phone_mirror/THIRD_PARTY_LICENSES) |
| Material Symbols by Google | The icons in MTube | Apache 2.0, [licence](apps/mtube/NOTICE) |
| [SponsorBlock](https://sponsor.ajay.app) | The parts of videos that MTube skips | CC BY-NC-SA 4.0 |
| [jpeg-js](https://github.com/jpeg-js/jpeg-js) 0.4.4 | Opens the pictures in Cabin Lighting | BSD and Apache 2.0, [licences](apps/cabin_lights/NOTICE) |
| Hind | Text, and the large digits in Pong | SIL Open Font License, [licence](kit/OFL-Hind.txt) |
| Sarpanch | The large digits in Performance and Vitals | SIL Open Font License, [licence](apps/performance/NOTICE) |
| Noto Sans SC and Ubuntu | Text from the kit | SIL Open Font License and [Ubuntu Font Licence](https://ubuntu.com/legal/font-licence) |
| Cabin pictures | Cabin Lighting, its package and its screenshots | Four BMW press photos, © BMW AG, made darker, with the lights drawn in. |
| Seat picture | Seats, its package and its screenshots | From BMW's iDrive 8 software, © BMW AG. |

BMW, M and iDrive are trademarks of BMW AG. Game Boy Advance is a trademark of Nintendo. Pong is a trademark of Atari. YouTube is a trademark of Google. iPhone and AirPlay are trademarks of Apple. This project is not connected to any of these companies.

Each app's code is in [`apps/`](apps). The code the apps share, and the changes to the idrive7-apps kit they are built with, are in [`kit/`](kit).
