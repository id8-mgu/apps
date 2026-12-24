'use strict';
/**
 * GBA - a Game Boy Advance emulator on iDrive 8, for when you're parked ("Parked only", on by default).
 *
 * The whole screen is drawn by the app in the iDrive 8 M house style (view.js): the game in the main view, a
 * dark-blue page beside it (Play / Games / Controls / Options) and the menu at the driver's edge. A game plays
 * full screen with the sidebar hidden and the touch buttons on the driver's side; tap Menu to step out, tap the
 * game to go back in.
 *
 * A free homebrew game is built in (roms/). Add your own under the app's data folder:
 *   data/gba/rom/<name>.gba
 * Only use game files you are entitled to.
 *
 * The emulator core is mGBA compiled to WebAssembly (gba.wasm) driven by gba-core.js, the way apps/doom runs.
 */
const fs = require('fs');
const path = require('path');
const mgu = require('./kit/mgu');
const { setImage } = require('./kit/record');
const { Gba, KEY } = require('./gba-core');
const { Controls } = require('./controls');
const { VideoShm } = require('./videoshm');
const gamepad = require('./gamepad');
const Parked = require('./kit/parked');
const { View } = require('./view');
const fonts = require('./kit/fonts'), carfont = require('./carfont');

// Match the house style: text in Hind (the kit's stand-in), or the car's own BMW font where readable.
Object.assign(fonts.alias, { label: 'hind', light: 'hindl', bold: 'hind', num: 'hind' });
const FONT_DIRS = (process.env.GBA_FONT_DIRS ? process.env.GBA_FONT_DIRS.split(':') : ['/var/opt/car-fonts', '/usr/share/didui', '/mnt/dataro/dataro2/hmi/common/font', '/var/opt/cluster-render/fonts', '/usr/share']).map((d) => [d, d === '/usr/share' ? 4 : 2]);
const FONT_NAMES = ['BMW_TA_LG.otf', 'BMWTALG.ttf', 'BMWTALG.otf', 'BMW_TA_LG.ttf', 'BMW_TA_RG.otf', 'BMWTARG.ttf', 'BMWTNA_LG.otf', 'BMWTNA_RG.otf'];
function useCarFont(log) {
    try {
        const t = Date.now();
        const f = carfont.find(FONT_DIRS, FONT_NAMES, log);
        if (!f) { log.info("the car's font was not found: the app's own is used"); return; }
        fonts.add('car', carfont.bake(carfont.parse(fs.readFileSync(f)), [32, 38, 44]));
        Object.assign(fonts.alias, { label: 'car', light: 'car', bold: 'car', num: 'car' });
        log.info("text in the car's font: " + f + ' (' + (Date.now() - t) + ' ms)');
    } catch (e) { log.warn("the car's font: " + (e && e.message || e)); }
}

const IMG = 1;        // image slot for the game framebuffer (fallback path)
const VID = 1;        // video id for the game framebuffer (fast shared-memory path; separate namespace from IMG)
const VIDEO_FILE = '/dev/shm/mgu-video-gba';
const SLOT = 0;       // the single auto save-state slot

function mkdirp(d) {
    // Node 8.16.2 (the OAP runtime) ignores { recursive: true }, so build the parents by hand.
    d = path.resolve(d);
    const parent = path.dirname(d);
    if (parent !== d && !fs.existsSync(parent)) mkdirp(parent);
    try { fs.mkdirSync(d); } catch (e) { if (e.code !== 'EEXIST') throw e; }
}
function listRoms(dir) { try { return fs.readdirSync(dir).filter((f) => /\.(gba|zip|agb|bin)$/i.test(f)).sort(); } catch (e) { return []; } }

/** copy the built-in homebrew game(s) into the car's rom folder the first time, so there is something to play */
function seedRoms(romDir, log) {
    let bundled = [];
    try { bundled = fs.readdirSync(__dirname).filter((f) => /\.(gba|agb)$/i.test(f)); } catch (e) { return; }
    bundled.forEach((f) => {
        const dst = path.join(romDir, f);
        if (!fs.existsSync(dst)) { try { fs.writeFileSync(dst, fs.readFileSync(path.join(__dirname, f))); log.info('added a built-in game'); } catch (e) { log.warn('seed a built-in game: ' + e.message); } }
    });
}

mgu.run({
    async start(ctx) {
        const { ui, settings, log } = ctx;
        useCarFont(log);
        const romDir = path.join(ctx.dataDir, 'gba', 'rom');
        mkdirp(romDir);
        seedRoms(romDir, log);

        const parked = Parked.watch(ctx, log);

        /* ---------- the core ---------- */
        const game = new Gba({ wasm: path.join(__dirname, 'gba.wasm'), romDir, dataDir: ctx.dataDir, log });
        let err = null, frames = 0, loaded = false;
        let fps = 0, fpsN = 0, fpsT = Date.now();
        // Game speed: emulated frames per second / 59.73. 1.0 = real time. The paced loop never fast-forwards, so this
        // only dips below 1.0 when the chip can't keep up. It is the honest meter of whether a game runs full speed,
        // and (with the drawn fps beside it) tells apart a slow chip from a display that just refreshes less often.
        let spd = 1, spdTicks = 0, spdT = Date.now(), autoSkip = 0;
        // The fast path: the renderer reads the game's frames from shared memory and redraws on its own clock, so the
        // picture keeps real speed. Made the first time the renderer says it can (ctx.canVideo); the image path is the
        // fallback (older renderer, software preview) and when the shared-memory file can't be opened.
        let shm = null, videoTried = false;
        game.onFrame = (px, w, h) => {
            frames++; fpsN++;
            const now = Date.now();
            if (now - fpsT >= 500) { fps = Math.round(fpsN * 1000 / (now - fpsT)); fpsN = 0; fpsT = now; }
            if (!shm && !videoTried && ctx.canVideo && ctx.canVideo()) {
                videoTried = true;
                try { shm = new VideoShm(VIDEO_FILE, w, h); ctx.videoFile(VID, shm.path); log.info('video path on: ' + shm.path + ' (' + w + 'x' + h + ')'); }
                catch (e) { shm = null; log.warn('video path off (' + (e && e.message || e) + '); using the image path'); }
            }
            if (shm) { try { shm.writeRGBA(px, w, h); } catch (e) { log.warn('video write: ' + (e && e.message || e)); shm.close(); shm = null; setImage(IMG, w, h, px); } }
            else setImage(IMG, w, h, px);
        };
        game.onDead = (e) => { err = e; };
        try { game.start(); } catch (e) { err = e; log.error('gba start', e); }

        /* ---------- rom selection ---------- */
        let roms = listRoms(romDir);
        let sel = settings.get('_lastRom');
        if (!sel || roms.indexOf(sel) < 0) sel = roms.length ? roms[0] : null;

        function ensureLoaded() {
            if (!sel || err) return false;
            if (loaded && game.rom === sel) return true;
            frames = 0;
            loaded = game.loadRom(sel);
            if (loaded) { settings.set('_lastRom', sel, 'app'); applyFrameskip(); if (game.load(SLOT)) log.info('resumed save state'); }
            return loaded;
        }
        // "auto" lets the app pick the frame skip itself (adaptiveSkip below hill-climbs it toward real speed); a fixed
        // number is honoured as given. Frame skip drops only the PICTURE on some frames; the game itself still runs every
        // frame, so skipping turns saved draw time into more game speed on a slow chip.
        function applyFrameskip() {
            const f = settings.get('frameskip');
            if (f === 'auto') { game.frameskip(autoSkip); }
            else { autoSkip = Number(f) || 0; game.frameskip(autoSkip); }
        }
        // Called ~2x/sec while a game is on. Measures real game speed, and in "auto" nudges the frame skip: skip more when
        // the game is running slow, ease off once it holds full speed. Clamped 0..4 so the picture never stutters needlessly.
        function adaptiveSkip(playing) {
            const now = Date.now(), tk = game.ticks || 0, dt = now - spdT;
            if (dt < 450) return;
            const tps = (tk - spdTicks) * 1000 / dt;
            spd = playing ? Math.min(1, tps / 59.7275) : 1;
            spdTicks = tk; spdT = now;
            if (!playing || settings.get('frameskip') !== 'auto') return;
            if (tps < 57 && autoSkip < 4) { autoSkip++; game.frameskip(autoSkip); }
            else if (tps >= 59.3 && autoSkip > 0) { autoSkip--; game.frameskip(autoSkip); }
        }

        /* ---------- controls ---------- */
        const ctl = new Controls(game, { log, knob: () => settings.get('knob') });
        let ccuT = 0, lastDefl = 0;
        // Deflection names -> codes we care about for the menu (east is right, west is left); numbers pass through.
        const DEFLN = { OST_KURZ_GEDRUECKT: 4, OST_LANG_GEDRUECKT: 5, WEST_KURZ_GEDRUECKT: 10, WEST_LANG_GEDRUECKT: 11 };
        const isTilt = (d) => d === 4 || d === 5 || d === 10 || d === 11;
        // Every controller event: feed the game, and (only on a fresh push, while the menu is up) let a push toward the
        // game resume play. Edge-detected so holding the stick doesn't repeat.
        function ccuIn(v) {
            ctl.raw(v);
            if (!v) return;
            const raw = v.frontRotaryEncoderDeflection;
            const defl = typeof raw === 'number' ? raw : (DEFLN[raw] != null ? DEFLN[raw] : 0);
            if (isTilt(defl) && !isTilt(lastDefl) && view.menuTiltResume(defl)) sync();
            lastDefl = defl;
        }
        if (ctx.controller && ctx.controller.onInput) ctx.controller.onInput((v) => { ccuT = Date.now(); ccuIn(v); });
        ctx.signals.watch('de.bmw.infotainment.controlelements.FrontCCU', '1', {
            statusRotaryEncoderState: (v) => { if (Date.now() - ccuT > 1000) ccuIn(v); },
            statusPushButtonsState: () => {},
        }, log).then((s) => log.info('controller ' + (s.error ? 'error: ' + s.error : 'subscribed')));
        try { gamepad.start({ dataDir: ctx.dataDir, log, onKey: (bit, down) => ctl.onGamepadKey(bit, down) }); }
        catch (e) { log.warn('gamepad init: ' + e); }

        /* ---------- the view ---------- */
        const view = new View({
            get: (k) => settings.get(k),
            set: (k, v) => settings.set(k, v, 'user'),
            roms: () => roms,
            current: () => sel,
            hasFrame: () => frames > 0,
            fps: () => fps,
            spd: () => spd,
            skip: () => autoSkip,
            reports: () => (ctx.reports && ctx.reports.url ? ctx.reports : null),
            hasSave: () => game.hasSave(SLOT),
            driving: () => settings.get('parkedOnly') !== false && parked.moving(),
            err: () => (err ? (err.message || String(err)) : null),
            IMG, VID, ctl,
            act: {
                select(name) { sel = name; loaded = false; if (ensureLoaded()) { view.paused = false; view.page = 'Play'; view.crumb = null; } else view.flash('Could not load ' + name); },
                save() { if (ensureLoaded() && game.save(SLOT)) view.flash('Saved'); },
                load() { if (ensureLoaded() && game.load(SLOT)) view.flash('Loaded'); else view.flash('No saved state yet'); },
                reset() { if (ensureLoaded()) { game.reset(); view.flash('Reset'); } },
            },
        });
        ctx.onTouch((p, x, y) => view.touch(p, x, y));
        ctx.onScroll((dy) => view.scroll(dy));

        // dev-only: preview a given page / full-screen (set GBA_PREVIEW=games|controls|options|full|left)
        if (process.env.GBA_PREVIEW) {
            const p = process.env.GBA_PREVIEW.toLowerCase();
            if (p.indexOf('left') >= 0) settings.set('side', 'left', 'user');
            if (p.indexOf('knob') >= 0) settings.set('knob', 'on', 'user');
            if (p.indexOf('full') >= 0) view.paused = false;
            else if (p.indexOf('games') >= 0) view.page = 'Games';
            else if (p.indexOf('controls') >= 0) view.page = 'Controls';
            else if (p.indexOf('options') >= 0) view.page = 'Options';
        }

        /* ---------- run the core while the game is full screen; save when it stops ---------- */
        let going = false;
        function sync() {
            roms = listRoms(romDir);
            if (sel && roms.indexOf(sel) < 0) { sel = roms.length ? roms[0] : null; loaded = false; }
            let run = view.fullscreen();
            if (run && !loaded) run = ensureLoaded();
            if (run !== going) {
                going = run;
                if (ctx.controller) ctx.controller.grab(run);
                if (!run) { ctl.enable(false); try { if (game.save(SLOT)) log.info('saved state'); } catch (e) {} game.pause(true); fps = 0; fpsN = 0; fpsT = Date.now(); spd = 1; spdTicks = game.ticks || 0; spdT = Date.now(); }
                else { game.pause(false); ctl.enable(true); spdTicks = game.ticks || 0; spdT = Date.now(); }
            }
            adaptiveSkip(going);
            applyFrameskip();
            ctl.apply();
        }
        setInterval(sync, 200);
        if (ui.onFocus) ui.onFocus(() => sync());
        process.on('exit', () => { try { if (going) game.save(SLOT); } catch (e) {} try { if (shm) shm.close(); } catch (e) {} });

        /* ---------- draw ---------- */
        let lastSig = null;
        function render() {
            const full = view.fullscreen();
            if (!full) {
                const sig = [view.page, view.crumb, view.y, view.paused, sel, roms.length, settings.get('parkedOnly'), settings.get('sound'), settings.get('frameskip'), settings.get('scale'), settings.get('knob'), settings.get('side'), frames > 0, !!err, (view._flashT > Date.now() ? view._flash : '')].join('|');
                if (sig === lastSig) return null;    // nothing changed: don't repaint the shell
                lastSig = sig;
            } else lastSig = null;
            const cv = ctx.canvas(1440, 382).clear('#000000');
            view.draw(cv);
            return ui.image('MAIN_GFX', cv);
        }
        ctx.loop('MAIN', 60, render);
        log.info('gba app started');
    },
});
