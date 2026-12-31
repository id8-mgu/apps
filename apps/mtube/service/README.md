# mtube-d

MTube's background service: a renamed copy of RideTube's car-side daemon, without its phone remote and log sending (`ytd.js`, Node 8, root, `mtube-d.service`), packaged as an
mgu-deploy tool with the video decoder `ytdec` (built in `../ytdec`). yt-dlp, search and thumbnails all
run on the car. A video played is deleted once it stops; a download (since 0.5.0, below) stays until removed and plays
with no network.

- audio: BMW MediaPlayer over SOME/IP (`/usr/lib/someip.node`), source 1046 → sink 1024,
  `playFile` on `cache/<id>/audio.m4a`. The interface descriptions come from the first of
  `/usr/lib/oap-mainapp/src-gen{,/someip}` (iDrive 7) and `/usr/lib/oap-mainapp21/src-gen{/someip,}` (iDrive 8)
  that has them. At start the log lists the audio manager's sources and sinks
  (`audio sources <id>:<name> ...; sinks ...; using source 1046, sink 1024`). Where 1046 is not listed and exactly
  one source is named like `OapGenericMedia`, that one is used. Another route (a head unit that is not the
  measured iDrive 7) goes in `/var/opt/mtube-d/state/audio.json`, read at each start of the service:
  `{"sourceID": n, "sinkID": n, "instance": "OapGenericMedia"}` (any of them). A MediaPlayer without the instance
  says which ones it has.
  0.4.1, for head units that keep things elsewhere (iDrive 8): a description that is not in MainApp's folders is
  taken from an installed app's `someipInterfaces/` (the app manager writes one there for every interface an app's
  manifest names), then from a file with a numbered name (`...commandinterface2_CommandControl2.json`), then made
  from the interface catalog (`/etc/oap/someip/someip-interfaces.json`) by the app manager's own generator (a module
  of `<MainApp>/src/AppManagement/AppManagement.js`, loaded without the bundle's entry). CommandControl without an
  instance `1` and with only one: that one. A player without `OapGenericMedia` and with one instance named like it:
  that one. Sink 1024 not listed: the only sink, or the only one the unit's own connections use; among several
  nothing is picked. The start is tried every 5 s until it succeeds, each proxy given 8 s a try; a play meanwhile
  gets `error` with the reason, and `diag` has the rest.
  0.4.2, for a head unit that does not offer `OapGenericMedia` (an iDrive 8 car: `Service unavailable for call
  playFile()`): when the player does not answer at the start, every instance of every MediaPlayer description on
  the unit is asked; the same instance under another description, else the only offered instance named like the
  generic OAP media player (with the audio source named like it), is used. Other players (USB, Bluetooth) are never
  played through. At a play a player that does not answer is given 4 s once its source is connected. `diag` then
  also says who the unit's SOME/IP security (`/etc/vsomeip`) lets ask for and offer the two services, and what the
  installed apps' code uses to play media.
- video: `ytdec --dir cache/<id> --rect WxH [--fill] --log /var/opt/mtube-d/log/ytdec.log`, which
  writes `/dev/shm/mgu-video-mtubevid` for mgu-render; paced by `clock <elapsed_ms> <mono_ms>` lines.
- media: `/var/opt/mtube-d/cache/<id>/` {meta.json, thumb.rgba, audio.m4a, index.bin, video.h264, and
  `audio.head.m4a` while the rest of the audio downloads}, written on the car by the fetcher (below).

## Architecture

Every internet request runs as the daemon's fetch uid (below, "Internet: the fetch uid"), never root:

- `ytfetch.py` in mgu-python (`/var/opt/mgu-python/current/bin/python3 -I`), with yt-dlp
  on its `sys.path` (downloaded on the car, below), fetches the playing video straight into its cache dir
  (`cache/<id>/`); yt-dlp's own cache is `/var/opt/mtube-d/cache/ytdlp`.
- Playable gate: a play starts once enough of the files is on disk to play, not when the download
  ends; until then the state is `preparing` and `pct` is the download progress towards playable.
- Audio (0.2.1): `playFile` needs a complete file, so the fetcher downloads the audio format yt-dlp picked
  itself, 4 parallel `Range` requests (1 MB, then 2 MB chunks, handed out in file order; googlevideo
  paces each connection), into `audio.src.m4a`; yt-dlp's own download is the fallback (no `filesize`,
  not https, or a range failing 3 times). Once the gap-free prefix holds max(60 s, 1.5 x the rest's
  estimated download time) of samples, it writes `audio.head.m4a`, a plain MP4 of just those, and says
  `audio_head {ms}`. The daemon starts on `audio_head` (or `audio_ready`) + 10 s of video, playing the head.
- Track info: BMW's MediaPlayer takes only a path (`playFile`, `setTime`: no title or artist), so the car shows
  what the file says. Both files carry iTunes tags in `moov/udta/meta/ilst`: the title (`©nam`), the channel
  (`©ART`) and the video's `mqdefault.jpg` thumbnail (`covr`), fetched alongside the audio (playback never
  waits for it; the head has it if it came in time, `audio.m4a` waits up to 5 s). No picture: no cover, no failure.
  Newer firmware's MediaPlayer reports what it read (`currentItemMetadata`, read-only: it has no setter): the daemon
  logs text values by their length only, so no title reaches a log report: `player metadata: TITLE(42 chars) ARTIST(12 chars) COVER_FILE(30 chars)` (`journalctl -u mtube-d | grep "player metadata"`).
- Head -> full: on `audio_ready` the daemon calls `playFile(audio.m4a)` on the live connection, then
  `setTime` at the clock (extrapolated from the last tick: ytdec keeps running) and deletes the head; the
  player's times and states between the two are ignored, and its times below the target for 3 s after.
  Paused at that moment: `resume` does it (as after a STOP mid-file). Within 1.5 s of the head's end, or a
  seek past it, before `audio_ready`: the player and ytdec pause there, the state is `playing` with
  `buffering: true` (never `ended`), and `audio_ready` resumes there. The fetcher dying with only the
  head: fetched again, twice at most (below, "Rules"), then `error`. A cached video (audio.m4a there) plays it at
  once, as before. The switch itself (a restart of the file, then the seek) may be audible: not measured on the car
  yet.
- Buffering: if playback catches up with the download, the `state` event says `buffering: true`
  until enough data is there again.
- Search: InnerTube (`/youtubei/v1/search`) from the daemon, through the same fetch helper.
- Thumbnails: `thumb.js` in jap-node22 fetches `i.ytimg.com/vi/<id>/mqdefault.jpg` (8 s, no
  redirects, ≤ 2 MB, any status but 200 fails: private videos get a 404 placeholder), decodes it
  with the vendored jpeg-js decoder (baseline and progressive; the car has no image library),
  resamples to 320x180 if needed and writes 230400 bytes RGBA on stdout. DNS: the uplink lease's
  servers (`--lease`, default `/run/mgu-uplink/lease.json`), else the system resolver.

## Sound on iDrive 8 (0.5.0, `sound.js`)

iDrive 8 has no `OapGenericMedia` player, and which way plays a file there is not known yet. So a play
on such a car works through the ways, the quick ones first, and keeps the first that plays
(`state/sound.json`; a new version of the service starts over). Nothing here is confirmed on a car.

- The car's audio router is Intel's SmartXbar (its source and that of its ALSA plugin, AVB-AudioModules, are
  public). A device of it (`smartx:<name>`: a ring buffer in `/dev/shm`, a lock and a wake-up pipe in
  `/run/smartx`) is read only while its source is connected to a sink. `ytalsa.py probe` lists the devices from
  those files without opening any, with the program that has each open; `ytalsa.py scan` writes silence to all the
  free ones at once, each in a process of its own, and says which take it as time passes.
- `DirectRoute` (`direct:<device>`): the service's own player. The devices are scanned as the car is and again
  with our source connected by the audio manager (`connect`, as on iDrive 7); on one that then takes samples,
  `ytaud` (`../ytaud`, FAAD2, static) decodes the AAC as `nobody` and `ytalsa.py play` writes it and reports the
  time. Where none of the devices named like ours does, the router's other free devices are scanned too.
- `FocusRoute` (`focus:<instance>|<device>`): the audio focus of a DynamicMediaPlayer instance (`getAudioFocus`,
  kept alive by `heartBeat`) makes the car connect that player's source; the scan again, and the same player on a
  device that then takes samples.
- `DynRoute` (`dyn:<instance>`): the instance's playlist. The first car gives the focus to
  `getAudioFocus(<our app>, RideTube, 0)` (timer 0, as BMW's code passes for the entertainment instances) and
  answers `OK` to `createPlaylist` while its list stays empty. So first BMW's item with each id an app could give
  it on that instance (0.5.2: four bytes - the app's number, the instance's type, a count) at the file's place, in
  the car's store for online media (`/mnt/share/ent/oe`) and in the app's `data` folder, a moment each; then
  `createPlaylist` in each form with the file in each place (also `file://`, `/run`, a local HTTP server), then
  each way to start it, BMW's own first. A way counts once the player says PLAY or its time moves. Minutes.
  Since 0.5.3 a car that has kept no way is first asked **the way a car is known to play** (a G87 M2):
  `DynamicMediaPlayerTempMedia`, BMW's item (`FILE_SIZE`, `ITEM_ID`, `FILE_NAME`, `pos`) with the id `03 B8` and a
  count, the file where it is, started by `setCurrentItemPositionAndTime(token, 1, 0)` - written here, so a car
  where no installed app carries BMW's code (a G80 M3) is asked the same. Not played: the search above, that
  instance first, with the built-in ids beside those read; a list that says "empty" is given the start too.
- `sdkread.js` reads, on the car, how BMW's own SDK asks the dynamic player: it loads an installed app's player
  class in a `vm` sandbox with every dependency replaced by a recording stub, in a child running as `nobody` with
  no environment, and records the item it builds, the ids its `generateItemId` gives per instance, the arguments
  of `getAudioFocus`, the heartbeat and what it asks after its playlist. The result stays on the car
  (`state/sdk.json`, the Diagnostics page). No BMW code is in this repository.
- The driver's verdict: the app's "No sound?" (`nosound`) marks the way that claims to play as silent and the same
  video goes on with the next way.
- `ytalsa.py` and the router: a device is opened blocking, written to non-blocking, started by hand, never prepared
  twice; no call that waits for the router is made without a time limit (a thread ends the process past it).

## yt-dlp on the car

yt-dlp ([github.com/yt-dlp/yt-dlp](https://github.com/yt-dlp/yt-dlp), Unlicense) is not in this package. The daemon runs
`ytfetch.py update --cache-dir cache/ytdlp` as the fetch uid, never as root:

- the first time when the app is open, or when a video is asked for: that video waits, the app shows how far the download
  is, and what is wrong when it fails. Nothing is fetched from YouTube without yt-dlp;
- later, while updates are on (the default, kept in `state/ytdlp.json`): 2 minutes after the daemon's start, then daily (an
  hour after a look that failed), and after a play fails past its retries (not a refused video) once an hour has passed
  since the last look; only with the uplink's lease and not while a play is preparing.

`update`:

1. reads the newest release's tag from where `https://github.com/yt-dlp/yt-dlp/releases/latest` redirects, and stops
   when it is not newer than the one it has;
2. downloads that release's `SHA2-256SUMS` and `SHA2-256SUMS.sig`, and checks that the list is signed with yt-dlp's own
   release key. The key's public half is written in `ytfetch.py` and is never fetched. If yt-dlp ever changes its key, a
   new version of this service has to bring it;
3. downloads the `yt-dlp` zipapp (at most 32 MiB), and checks its sha256 against that list and that it says that version;
4. repacks it (`yt_dlp`, `yt_dlp_ejs` and `__main__.py` only, no native code, every module precompiled), at nice 10;
5. imports it in a fresh mgu-python, then names it in `cache/ytdlp/pyz/current.json` (`{version, pyz, sha256}`) and
   removes older ones.

If a check fails, the download is deleted and never run, and the one that was there stays. `fetch`, `extract` and the
spare `serve` get `--pyz cache/ytdlp/pyz/<version>/ytdlp.pyz` (only a file inside that folder). The `ytdlp` command (cap
`ytdlp`, `{auto}`) turns updates on or off, and the `ytdlp` event (`{auto, version, checking}`) answers it and follows
each look. To get it afresh (root):

    rm -rf /var/opt/mtube-d/cache/ytdlp/pyz

## Self-check on the car (root)

    /var/opt/mgu-python/current/bin/python3 -I /var/opt/mtube-d/current/ytfetch.py check --cache-dir /var/opt/mtube-d/cache/ytdlp
    U=$(sed 's/.*"fetch":\([0-9]*\).*/\1/' /var/opt/mtube-d/state/uids.json); /var/opt/mgu-python/current/bin/python3 -I -c "import os,sys;u=int(sys.argv[1]);os.setgroups([]);os.setgid(u);os.setuid(u);os.execv('/var/opt/jap-node22/current/bin/node',['node','/var/opt/mtube-d/current/thumb.js','dQw4w9WgXcQ'])" $U | wc -c    # 230400
    sh /var/opt/mtube-d/current/check.sh    # offline; exit 0

The first two need the internet, which the uplink gives the fetch uid, never root: `ytfetch.py check`
drops to that uid itself (from `state/uids.json`); `thumb.js` does not, so the second line runs it
as that uid. `check.sh` is the install `check`: mgu-python has the modules `ytfetch.py` needs and reads it, and node22 loads the JPEG decoder and `thumb.js`.

## Control socket `/run/mtube-d/ctl.sock` (`<app uid>:root` 0600, below "Security notes"), JSON lines

The audio head is internal: `time.total` is the video's length, not the head's.

App → daemon (every `case` of `onLine` in `ytd.js`, no more, no fewer: `test_ytd.js` checks the two match):

| cmd | |
|---|---|
| `{"cmd":"hello","app":"0.4.0","lang":"ru","region":"RU"}` | → `hello` `{service, caps, clock?}`. `lang` (`^[a-z]{2}$`) and `region` (`^[A-Z]{2}$`) are optional; one that does not match is dropped (logged), never refused. Both hold for this connection only, kept for the `hl` / `gl` of its feed, search and related requests. `caps` lists only what this build really answers, from the frozen names `health`, `related`, `hist`, `ytdlp`, `remote`, `proxy`, `stream`, `download`; this build: `related`, `hist`, `health`, `remote`, `ytdlp`, `download`, `proxy`, and `stream` where the videos go to RAM (below, "Videos in RAM"). A service older than 0.4.0 answers `error` `unknown cmd hello`: the app reads that as no caps |
| `{"cmd":"status"}` | → `state` (and `time` when known) |
| `{"cmd":"search","q":".."}` | → `results` (InnerTube), or `error` `empty search` / `search offline` |
| `{"cmd":"thumb","id":".."}` | → `thumb` (cache `thumb.rgba` first, else `thumb.js` on the car; nothing if neither works, or if the length is neither 57600 nor 230400) |
| `{"cmd":"prefetch","id":".."}` | the stream lookup (`ytfetch.py extract`) ahead of a likely play, while the controller rests on a tile; nothing is answered. Skipped when cached, being prepared or looked up in the last 25 min; one at a time (the last one asked waits) |
| `{"cmd":"play","id":"..","rect":"WxH","fill":bool,"at":ms,"quality":q,"skip":[cat],"noUpscale":bool}` | cached and ready: plays; else fetches with `ytfetch.py` (`preparing` + pct, `retry` between tries), plays once playable. `at`: YouTube's own resume point (the tile's `start_s`; none: looked up in the account's History, 2.5 s at most, when signed in); `quality`: `360`, `480`, `720`, else auto (720 on Wi-Fi or no uplink known, 480 on phone data); `skip`: the SponsorBlock categories skipped (default `sponsor`, `selfpromo`, `interaction`, `intro`). Starts at the furthest of where this car left it (`positions`, unless finished) and YouTube's point (0.5.4). `noUpscale` true (app 0.6.6, service 0.5.6): ytdec gets `--no-upscale` (the picture at most at the video's own size, no bars; the app draws it where the bars put it), kept over quality restarts |
| `{"cmd":"pause"}` / `{"cmd":"resume"}` | `sendButtonEvent PAUSE/PLAY` + ytdec `pause`/`resume` |
| `{"cmd":"seek","ms":N}` | absolute; `setTime` + ytdec `seek N` |
| `{"cmd":"video","on":bool}` | ytdec `video 1/0` (audio unaffected) |
| `{"cmd":"loop","on":bool}` | (0.5.5, cap `loop`) the app's Repeat, for this connection (a client replacing another mid-video keeps it for that video until it says `loop` again): at the audio's end the video plays again from 0 instead of `ended` (state stays `playing`, `time` goes back to 0). Nothing is fetched again but a stream's video window from 0: the lookup and the audio stay, and the car's audio connection is made again as a resume does |
| `{"cmd":"fill","on":bool}` | zoom while playing: ytdec again at the clock with `--fill` or without; the sound plays on; the same mode: nothing |
| `{"cmd":"quality","quality":q}` | while playing, at another height (as `play`): the video fetched again from where it is (in the first 10 s too), paused if it was; the same height: nothing. A pause, resume, seek, stop or play sent during that restart is applied or cancels it |
| `{"cmd":"stop"}` | STOP, disconnect, ytdec `quit` (SIGKILL after 1 s) |
| `{"cmd":"positions"}` | → `positions` |
| `{"cmd":"auth_status"}` | → `auth` |
| `{"cmd":"auth"}` | signed in, or a code still valid: → that `auth` again; else a new device code → `auth` `code`, then polled until `signed_in`, `signed_out` (expired, denied) or `error` |
| `{"cmd":"sign_out"}` | deletes the account → `auth` `signed_out` |
| `{"cmd":"feed","which":"home\|subs\|wl\|hist\|liked"}` | → `feed` (items, or error `signed out` / `feed offline` / `unknown feed`). `hist` (`FEhistory`, the watch history) and `liked` (`VLLL`) are new in 0.4.0, cap `hist`; an older service answers them `unknown feed` |
| `{"cmd":"channels"}` | → `channels` (every subscription; kept 10 min), or its error as `feed` |
| `{"cmd":"channel","id":"UC.."}` | → `channel` (its page), or its error as `feed`, or `bad channel` |
| `{"cmd":"playlists"}` | → `playlists` (the account's playlists, or error as `feed`) |
| `{"cmd":"playlist","id":".."}` | → `playlist` (its videos, or error as `feed`, or `bad playlist`) |
| `{"cmd":"health"}` | 0.4.0, cap `health`: → one `{"ev":"health","key","ok","text"}` per check as each one ends, then `{"ev":"health","done":true}`, all within about 8 s. The 12 keys: `service`, `node`, `node22`, `python`, `ytdlp`, `uid`, `lease`, `dns`, `tls`, `free`, `audio`, `socket` (`ytdlp`, `dns` and `tls` from `ytfetch.py check --json`, run as the fetch uid). Every key is answered; a check that could not run says `not checked: <why>`. `text` is one short line with no address (IP, MAC), video id or title |
| `{"cmd":"related","id":".."}` | 0.4.0, cap `related`: → `{"ev":"related","id","items":[item]}` (the TVHTML5 watch-next tiles, the video itself left out, ≤ 100; kept 10 min per video and language) or `{"ev":"related","id","error"}` (`bad id`, `related offline`) |
| `{"cmd":"ytdlp","auto":bool}` | 0.4.1, cap `ytdlp` (WP6): `auto` optional (sets the self-update on or off, kept in `state/ytdlp.json`) → `{"ev":"ytdlp","auto","version","checking"}`, also after each look for a newer yt-dlp (above, "yt-dlp on the car"). `version`: the yt-dlp fetches use, null before the first one is there |
| `{"cmd":"library"}` | 0.5.0, cap `download`: → `library` (below) |
| `{"cmd":"download","id":"..","meta":{"title","channel","duration_s"},"quality":q}` | 0.5.0, cap `download`: keeps the video on the car (`cache/saved/<id>`, root's) → `library`. Fetched one at a time by `ytfetch.py fetch` as the fetch uid, into the video's folder as a play fetches it, at `quality`'s height (as `play`); never while a play starts, plays or is paused (a play stops the download, which starts again from scratch later), and only with 4 GB free in the cache's file system (else its item says `not enough space`). After 3 failures (1 for a refused video) it is given up: `download failed` (asked again: tried again). Kept until `remove`: the cleanup after a play and the thumbnails' cap skip it. A downloaded video plays from its files, with no network. `meta` (the tile's) names it until the fetch's own `meta.json` |
| `{"cmd":"remove","id":".."}` | 0.5.0, cap `download`: forgets the download, stops it if it is being fetched, deletes its files (the one playing: once it stops) and its thumbnail → `library` |
| `{"cmd":"auto_download","max":N}` | 0.5.0, cap `download`: auto-downloads (kept in `state/autodl.json`; absent: off): `max` 0 (off) to 10, the newest Subscriptions videos not watched to the end (no Shorts, live or members-only videos, up to 1 hour), looked for every 30 min while signed in and on Wi-Fi (the uplink lease's `wlan*`: never on phone data, never with no lease) → `{"ev":"auto_download","max"}`. Their items carry `auto: true`; one goes once watched, when newer videos push it out, or when `max` goes down |
| `{"cmd":"proxy","mode":"store\|off"}` | 0.5.3, cap `proxy`: the app's "Use the MGU Store's proxy" switch. `store` (the default) uses the Store's proxy when one is set there, `off` goes direct; kept in `state/proxy.json` → `{"ev":"proxy","mode","store"}` (`store`: whether the Store has a proxy set, a wrong one included; also sent when that changes, so the app's switch can follow the Store until the user flips it). Any other mode: `error` `bad proxy mode`. Only on or off: the address is the Store's alone (below, "Through the MGU Store's proxy"), so no client of the socket can send the account's traffic somewhere else |
| `{"cmd":"cast","on":bool,"code":bool}` | cap `cast`, both fields optional: `on` turns casting from phones on, or off (then every phone is unlinked and the link's id deleted); `code` asks for a TV code while the page with it is open → `cast`. Kept in `state/cast.json` (root's). The link is held by `cast.js` as the internet user, only while the app is connected |
| `{"cmd":"diag"}` | → `diag`: `{"ev":"diag","version","ready","lines":[..]}`, the app's Settings > Diagnostics page (lines of text, `# ` starts a section: the sound's start and what the car answered, the files, the log's last lines) |
| `{"cmd":"nosound"}` | iDrive 8: the way that plays now gave no sound: it is left out and the same video goes on with the next way, from where it was |
| `{"cmd":"soundreset"}` | iDrive 8: forgets the way kept and the ways left out → `state` |

A command not in this table: `{"ev":"error","msg":"unknown cmd <cmd>"}`. A command of the table whose package has not
landed: `{"ev":"error","cmd":"<cmd>","msg":"not implemented <cmd>"}`; the app sends none of them unless `hello` listed its cap.

Daemon → app:

- `{"ev":"hello","service":"0.4.0","caps":[..]}`: the answer to `hello` (above). `"clock":"2026-10-13"` is added
  only while the head unit's clock is wrong (below, "Security notes"): the date the head unit shows. The app then warns
  the driver.
- `{"ev":"clock","clock":"2026-10-13"|null}`: the clock went wrong, or right again (`null`), after `hello`. Checked at
  each fetch, lookup, request and health check.
- `{"ev":"state","state":"idle|preparing|playing|paused|ended|error","pct","id","title","buffering"}`; with cap
  `stream`, `"stored":"ram|flash"` too while a video is loaded: where it is held (below, "Videos in RAM").
  iDrive 8, once a play was tried: `"snd":{route, name, kept, silent}` too (the way to sound found by trying).
- `{"ev":"note","msg"}`: a line for the preparing screen (iDrive 8: what the search for sound is trying).
- `{"ev":"cast","on","up","code","phones":[name],"clock"}`: where casting stands: linked to YouTube (`up`), the TV code to type (digits, or null), the names of the phones connected. `clock`: the link fails because the head unit's clock is wrong.
- `{"ev":"cast_do","what":"play|queue|resume|pause|stop|next|prev|seek"}`: a phone asks; the app does it, by its own rules. `play` has `id`, `ms`, `before` and `ids` (the videos after it), `queue` has `ids`, `seek` has `ms`.
- `{"ev":"diag","version","ready","lines":[..]}`: the answer to `diag`.
- `{"ev":"time","elapsed","total"}` (ms, ≤ 4/s).
- `{"ev":"results","q","items":[item]}` (`meta: ["12K views"]` when there is a view count).
- `{"ev":"thumb","id","w","h","rgba":"<base64 w*h*4 bytes>"}` (320x180; 160x90 from caches older than 0.1.6; the size comes
  from the length; a 320x180 line is ~307 kB).
- `{"ev":"error","msg"}` (with `cmd` for a command not implemented yet). A play that failed carries `"offline":true` when
  the car had no uplink lease or the fetch failed for the network (the app then points to the downloads).
- 0.5.0, cap `download`: `{"ev":"library","items":[{id,title,channel,duration_s,ready,pct?,error?,auto?}]}`: the downloads,
  newest asked first, sent on each change. `ready`: on the car, playable offline; else queued, or being fetched (`pct`
  0-99), or `error` `download failed` / `not enough space`. `{"ev":"auto_download","max"}`: the setting (above).
- `{"ev":"retry","id","n","msg"}`: the fetch of the video being prepared failed (the network, not the video), tried again
  after a wait; `n` counts from 1.
- `{"ev":"extras","id","chapters":[[ms,title]],"segments":[[ms,ms,category]]}`: the playing video's chapters (yt-dlp's)
  and SponsorBlock segments (`sponsor`, `selfpromo`, `interaction`, `intro`, `outro`, `music_offtopic`), at the play and
  again when the segments come in.
- `{"ev":"skipped","category","ms"}`: a SponsorBlock segment of a `skip` category was skipped (`ms`: its length).
- `{"ev":"positions","items":[{id,ms,total,done,at,title,channel,duration_s}]}`: where each video played on this car was
  left, newest first (`at`: when, epoch ms; `done`: within 5 % or 5 s of its end), at most 300.
- `{"ev":"auth","state":"signed_out|code|signed_in|error","code","url","expires" (s left, with code),"msg" (with error)}`.
- `{"ev":"feed","which","items":[item],"shelves":[{title,items:[item]}]}` or `{"ev":"feed","which","error"}` (feed thumbs:
  `thumb`).
- `{"ev":"channels","items":[{id,title,handle}]}` or `{"ev":"channels","error"}`: the subscriptions, A-Z.
- `{"ev":"channel","id","items":[item],"shelves":[..]}` or `{"ev":"channel","id","error"}`: a channel's page (Videos,
  Popular...), as `feed`.
- `{"ev":"playlists",..}`, `{"ev":"playlist",..}`: below.
- 0.4.0 / 0.4.1, cap-gated: `{"ev":"health",..}`, `{"ev":"related",..}`, `{"ev":"ytdlp",..}` (shapes in the table).
- 0.5.3, cap `proxy`: `{"ev":"proxy","mode":"store|off","store":bool}`, the answer to `proxy` and whenever a proxy is set or cleared in the Store (the table).
- kept from `state/uids.json` (`{"fetch": N}`) while nothing else holds it (running processes do not
  count: they may be our own helpers);
- else the lowest number above MainApp's app uid ranges (`usableUidsAndGids` and
  `usableUidsAndGidsRse` in the `config/base.json` of `/usr/lib/oap-mainapp` or `oap-mainapp21`;
  both there: the one whose HMI, `HmiMain3D` or `Hmi8`, runs), at most 60000, inside none of them and
  not taken: a uid or gid in `/etc/passwd` or `/etc/group`, an `oap_<uid>` folder, MainApp's app
  registry and `uids.txt`, `mainAppUids`, another component's `mgu-uplink/uids.d` entry,
  mgu-updater's `state/uids.json`, a running process's uid or gid;
- no readable MainApp config and no kept uid: none. The log says why; `auth` and `feed` answer with
  the error `no internet uid on the car (see the log)`.

It is written to `state/internet-uids` (component.json `"internet": true, "uids":
"state/internet-uids"`: the deploy tool copies it into `/var/opt/mgu-uplink/uids.d/mtube-d`) and,
while the uplink is installed, straight into that drop-in (the uplink rescans every 5 s). The unit
starts node with `--max-http-header-size=65536`: the TV page's headers pass 8 kB.

### Through the MGU Store's proxy

Where YouTube is blocked or slow on the car's network, RideTube goes out through the proxy set in the MGU Store
(Settings → **Proxy**, or its phone page): `http://host:port` (HTTP `CONNECT`) or `socks5://host:port`, with
`user:password@` when it wants one. RideTube has only an on/off switch ("Use the MGU Store's proxy": until the user flips it,
it shows on when the Store has a proxy and off when not; off goes direct and leaves the Store's own proxy alone; a flip, like a Store change, applies to the next request), never an address of its own. The Store keeps it in
`/var/opt/mgu-updater/updater.local.conf` (`proxy = ...`, 0600 root), and the daemon reads that line again at each
fetch-uid spawn, so a change applies to the next request (the warm `serve` spare is dropped). `proxy.js` parses it
with the Store's own rules (`tunnel.js` in mgu-updater), so a setting the Store takes is one RideTube takes.

- Every request goes through it: sign-in, feeds, search, SponsorBlock and log reports (`ytRequest`), thumbnails
  (`thumb.js`), and in `ytfetch.py` yt-dlp (its `proxy`, `socks5h://` so the proxy looks names up), the audio and
  video ranges, the RAM window, covers, yt-dlp updates and the health check (`socket.create_connection` patched).
- Names are looked up by the proxy, never on the car: with a proxy set `ytfetch.py` refuses to resolve any name
  but the proxy's own. TLS runs through the tunnel to YouTube itself, with the usual certificate checks.
- Fail closed: a setting that cannot be read or parsed, or a proxy that is down or refuses, fails each request
  with an error naming the proxy by host:port (`proxy 192.168.8.1:7891: user name or password refused`). Only an
  absent or empty setting goes direct.
- The children get it as `RT_PROXY` (JSON: kind, host, port, user, password) or `RT_PROXY_ERROR` in their env:
  `/proc/<pid>/environ` is readable by the fetch uid and root only, the uid that gets the account's token on stdin
  anyway, and one value reaches every helper, stdin or not. The log says `network: through socks5 host:port` or
  `network: direct`; a log report drops the proxy's host, user name and password. The health check's DNS and TLS
  rows say `the Store's proxy`.
- Read from `/var/opt/mgu-updater/updater.local.conf` only, where the Store's Settings and phone page write it.
  shortcut: a `proxy` put by hand in the Store's version-folder `updater.conf`, or a local conf moved with
  `local_conf` / `MGU_UPDATER_CONF`, is not seen (RideTube goes direct); read those too if anyone sets it there.
- `mgu-uplink` lets the fetch uid out over IPv4 on the uplink interface: a proxy on the car's own network (a
  router, a computer running Clash) or on the internet works; an IPv6-only proxy does not.
- The tunnels come from istt1899's fork (github.com/istt1899/ridetube, `proxy.js`), the parser from the MGU Store.
  Tests: `node test/test_proxy.js`, `python3.12 -I test/test_proxy.py` (fake CONNECT and SOCKS5 proxies here).

## Rules

- Every exit path releases audio (STOP + `disconnect`): stop, end of file, playback error, app
  gone, SIGTERM, uncaught exception. At start it disconnects every connection with sourceID 1046
  left over (no other) before any play.
- ytdec dies while playing → restarted once at the current clock; a second death → `error`
  `video failed, audio only`, the state stays `playing` and audio continues. No change in
  `stats.decoded` for 5 s while playing with video on → the child is killed (counts as a death).
- A buffer underrun from the player (`ITEM_BUFFER_UNDERRUN`) keeps the video: the player starts again at the clock
  after a short wait, 3 times in a rolling minute, then `error` `audio underrun: 3 recoveries in a minute, stopped`.
  On the head it waits for `audio.m4a`; during the head -> full switch, a recovery or a pause it is ignored.
- The audio start (connect + `playFile`) is tried once more after 1 s, in play, resume and recovery.
- The fetcher dying mid-play (not a refusal, not a full disk) runs again into the same folder, twice a video at
  most, while the sound plays on; ytdec restarts on the new index. Then as before: `video incomplete`, or `error`
  with only the head.
- Cache: `keep` played ids by dir mtime (default 0: a video is deleted once played), never the
  playing or preparing one. ytfetch stops a download when less than 256 MiB is left free.
- Never exits on its own; uncaught errors → log, release audio, idle.
- Unit: `Restart=on-failure`, `RestartSec=3`, `TimeoutStopSec=5`, `LimitCORE=1`; `recmgr`
  and `crashNames` in `component.json` (recmgr's list counts from the next boot; the unit is
  safe before that: it starts idle and stays active).

## Security notes

- The head unit's clock. TLS checks that a certificate's dates hold for the head unit's own date, so a clock that is
  weeks behind makes every certificate look not yet valid, and nothing plays. When the clock reads a date before this
  build's release day (`BUILT` in `ytd.js`), the clock must be wrong. Only then does every TLS connection the
  service makes skip the certificate's validity dates (OpenSSL's `X509_V_FLAG_NO_CHECK_TIME`, through
  `ytfetch.py --no-cert-time`). The certificate must still chain to a trusted CA and match the host name. This covers
  every host the service talks to: YouTube and googlevideo (yt-dlp and ytfetch.py), the sign-in and the feeds,
  SponsorBlock and the log relay (in `ytfetch.py request`, since Node 8 cannot skip only the dates). The risk: someone
  who holds an old, expired certificate of one of these hosts, with its private key, and can reach the car's traffic
  could pose as that host. The app says so on screen while it lasts (`hello` `clock`), and the health check's TLS line
  says the dates are skipped. A clock ahead of real time cannot be proven wrong: its errors stay ("Wrong head unit
  clock"). Thumbnails (`thumb.js`, Node 22) keep the full check, so they do not show while the clock is wrong.
- The daemon runs as root: it talks SOME/IP to BMW's MediaPlayer. Every internet request runs as the fetch uid
  instead (above).
- ytdec also runs as root (accepted risk, not verified otherwise on the car). It opens the GPU's render node
  `/dev/dri/renderD128` for the Intel Media SDK and writes the frames to `/dev/shm/mgu-video-mtubevid` for
  mgu-render, and running it under another uid was not tested on a head unit. It reads only the video folder
  the daemon names (`--dir`) and takes commands only from the daemon's pipe. It opens no socket and fetches
  nothing.
- `/run/mtube-d/ctl.sock` belongs to RideTube's app alone: the daemon reads the app's uid (`userId`) from
  MainApp's registry (`/var/opt/public/oap/oap_12201/data/apps/mtube.json`) and makes the socket
  `<uid>:root` 0600, checked again every 5 s (a reinstall can change the uid). The uid must be an integer, inside
  MainApp's app uid ranges when those can be read, and never the fetch uid. The last good uid is kept in `state/app-uid.json`: if the
  registry later cannot be read, the socket stays locked to that uid, across restarts too. If the entry is gone from
  the registry (the app was uninstalled), the socket is root only (0600) until it comes back, because MainApp may give
  the old uid to another app. When the owner changes,
  the connected client is dropped and the app reconnects under the new owner. Only when no uid was ever known (a
  fresh install whose registry cannot be read) is the socket 0660 root:`tm_oap_app`, logged: then every app on the
  head unit shares that group, so any installed app can drive the daemon (play, search, read the feeds and the
  watch history, sign the account in or out).
- Root does not walk, chown or write below a folder the fetch uid owns (a symlink planted there could point root
  anywhere): SponsorBlock answers sit in root's `cache/.sb/` (0700), yt-dlp's `ytdlp/info/` is made and pruned by
  the fetcher itself, and a video's folder is emptied by its owner (`rm -rf` as that uid; rm never runs as root, and a
  folder owned by an app's uid is refused) before root removes the empty folder. Root still touches these folders in a few places:
  - it reads `meta.json` and `thumb.rgba` there, only as regular files that are not symlinks, size-capped, opened
    non-blocking (a FIFO or a link to `/dev/zero` counts as missing);
  - it unlinks `audio.head.m4a` once the full audio is ready (unlink does not follow a symlink in the last component);
  - ytdec, as root, reads `index.bin` and `video.h264` there: a known remaining surface;
  - a retried play extracts again without `--info`, so root never unlinks anything in `ytdlp/info/`.
- `cache/` itself must be a real folder owned by root: the daemon refuses to start otherwise (systemd then retries
  every 3 s), and puts it back to 0711 (logged) if it was group or other writable. To recover from a refusal, remove
  the folder as root (`rm -rf /var/opt/mtube-d/cache`) and restart the service; it only holds cached videos and
  saved positions.
- The cache (`/var/opt/mtube-d/cache`) is 0711: the fetch uid reaches its own folders, and nobody else can
  list what was watched. Each video's folder is 0711: BMW's media engine (its own uid) opens the audio in it by
  name, and nobody can list it. The thumbnail folder is 0700 and `positions.json` (where each video was left, the
  watch history) 0600. The account tokens live in `state/` (0700).
- iDrive 8 (0.5.0): BMW's player code is run only inside `sdkread.js`'s sandbox, in a child as `nobody` with no
  environment, every dependency a stub, 12 s at most; it can reach neither the car's services nor the network
  from there. `ytaud` parses the downloaded file as `nobody` too. `ytalsa.py` runs as root (it opens the sound
  devices) and reads only the decoder's pipe. A scan writes silence only, to devices no program has open, and
  never to one named for the telephone, the navigation, a warning or another source. To let the media engine open the audio, a copy under a random name
  is put in the app's `data` folder or `/run/mtube-d/media` (0644), or served on 127.0.0.1 under a random
  path, for the time of the play.

## Build and test

    node test/test_sdkread.js       # the reader of the SDK's player code, against a made-up bundle (test/fake_sdk_bundle.js)
    node test/test_sound.js         # the search for sound, against a made-up car (test/fake_car.js, test/fake_ytalsa.js)
    python3 -I test/test_ytalsa.py  # a stand-in libasound that behaves as the router's plugin does (test/fake_asound.c: needs cc); the real `null` device and ytaud when present
    node test/test_ytd.js           # fake someip, fake ytdec, fake fetcher, fake youtube.com
    node test/test_thumb.js         # Node 22+: ffmpeg-made JPEGs (baseline, resampled, progressive via jpegtran); online part skipped offline
    python3.12 -I test/test_ytfetch.py   # ffmpeg fixtures, local Range server (head MP4, ranged == one stream); online part skipped offline
    node test/test_proxy.js         # the Store's proxy: parse, conf, env, CONNECT and SOCKS5 tunnels, fail closed
    python3.12 -I test/test_proxy.py     # the same in ytfetch.py: every connection through it, no local name lookup
    python3 -I test/test_stream.py       # WP8: window, retries, sidx and Cues, a demux from a fragment, punching, the RAM/flash/whole plan
    python3 -I test/live_stream.py $PWD/ytfetch.py <yt-dlp's zipapp>   # WP8, online: streamed and restreamed == a whole fetch

`prebuilt.sh` puts ytdec in `build/`, `../ytaud/build.sh` builds ytaud there (`sh ../ytaud/build.sh build/ytaud`), and the MGU
Store's `deploy/hu artifact` packs it all.
`tools/vendor_jpeg.sh` fetches the pinned jpeg-js tarball (BSD-3-Clause) from the npm registry,
checks its sha512 and keeps only `lib/decoder.js` and `LICENSE`.

Requires (catalog `requires`, installed first): mgu-deploy 0.7.0, mgu-python 1.0.2, jap-node22 22.23.4,
mgu-render 0.6.11 (the video layer).

Overrides (tests): `MGU_YT_SOMEIP`, `MGU_YT_SRCGEN`, `MGU_YT_YTDEC`, `MGU_YT_CACHE`,
`MGU_YT_LOGDIR`, `MGU_YT_SOCK`, `MGU_YT_STATE`, `MGU_YT_ACCOUNT`, `MGU_YT_REPORT_URL`, or the `Daemon` constructor options.
