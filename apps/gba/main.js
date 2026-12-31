'use strict';
/**
 * GBA - a Game Boy Advance emulator on iDrive 8, for when you're parked ("Parked only", on by default).
 *
 * The screen is the shared iDrive 8 menu (kit/menu.js): the far menu (Play, Games, Controls, Options) at the
 * side, and the game as an "own" page that fills the rest and takes the iDrive knob and the on-screen buttons.
 * view.js says what each page holds and draws the game; main.js runs the emulator, the car and the saves.
 *
 * A free homebrew game is built in (snake.gba). Add your own under the app's data folder:
 *   data/gba/rom/<name>.gba
 * Only use game files you are entitled to.
 *
 * The emulator core is mGBA compiled to WebAssembly (gba.wasm) driven by gba-core.js. The "Faster engine"
 * option (on by default) runs it in a child process on the Store's newer Node (gba-remote.js + gba-child.js).
 */
const fs = require('fs');
const path = require('path');
const mgu = require('./kit/mgu');
const { setImage } = require('./kit/record');
const { Gba } = require('./gba-core');
const { GbaChild } = require('./gba-remote');
const { Controls } = require('./controls');
const { VideoShm } = require('./videoshm');
const gamepad = require('./gamepad');
const Parked = require('./kit/parked');
const { View } = require('./view');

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
        const romDir = path.join(ctx.dataDir, 'gba', 'rom');
        mkdirp(romDir);
        seedRoms(romDir, log);

        const parked = Parked.watch(ctx, log);

        /* ---------- the core ---------- */
        // Normally the core runs in-process on the app's Node 8. The "Faster engine" option (on by default) runs it
        // instead in a child process on the Store's newer Node (gba-remote.js + gba-child.js), a little quicker on
        // heavy games. If that engine is missing or won't start, we fall back to in-process. Skipped in preview.
        let game = null;
        if (settings.get('fastEngine') !== false && !process.env.GBA_PREVIEW) {
            const remote = new GbaChild({ wasm: path.join(__dirname, 'gba.wasm'), romDir, dataDir: ctx.dataDir, log, child: path.join(__dirname, 'gba-child.js'), video: VIDEO_FILE });
            let ok = false;
            try { ok = await remote.startAndWait(2500); } catch (e) { log.warn('faster engine: ' + (e && e.message || e)); }
            if (ok) { game = remote; log.info('core: faster engine (separate process)'); }
            else { try { remote.kill(); } catch (e) {} log.info('core: built-in engine (faster engine unavailable)'); }
        }
        const fastEngine = !!game;
        if (!game) game = new Gba({ wasm: path.join(__dirname, 'gba.wasm'), romDir, dataDir: ctx.dataDir, log });
        let err = null, frames = 0, loaded = false;
        let fps = 0, fpsN = 0, fpsT = Date.now();
        let spd = 1, spdTicks = 0, spdT = Date.now(), autoSkip = 0;
        let shm = null, videoTried = false;
        game.onFrame = (px, w, h) => {
            frames++;
            if (px == null) {
                // faster-engine mode: the child drew and published the shared-memory frame itself, so point the
                // renderer at that file once. The drawn fps and game speed then come from the child.
                if (!videoTried) {
                    videoTried = true;
                    try { ctx.videoFile(VID, VIDEO_FILE); log.info('video path on (separate process): ' + VIDEO_FILE); }
                    catch (e) { log.warn('video path: ' + (e && e.message || e)); }
                }
                return;
            }
            fpsN++;
            const now = Date.now();
            if (now - fpsT >= 500) { fps = Math.round(fpsN * 1000 / (now - fpsT)); fpsN = 0; fpsT = now; }
            if (!shm && !videoTried && ctx.canVideo && ctx.canVideo()) {
                videoTried = true;
                try { shm = new VideoShm(VIDEO_FILE, w, h); ctx.videoFile(VID, shm.path); log.info('video path on: ' + shm.path + ' (' + w + 'x' + h + ')'); }
                catch (e) { shm = null; log.warn('video path off (' + (e && e.message || e) + '); using the image path'); }
            }
            // the game frame is fully opaque: pass true so the kit's fast in-place pixel path applies to it
            if (shm) { try { shm.writeRGBA(px, w, h); } catch (e) { log.warn('video write: ' + (e && e.message || e)); shm.close(); shm = null; setImage(IMG, w, h, px, true); } }
            else setImage(IMG, w, h, px, true);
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
        function applyFrameskip() {
            const f = settings.get('frameskip');
            if (f === 'auto') { game.frameskip(autoSkip); }
            else { autoSkip = Number(f) || 0; game.frameskip(autoSkip); }
        }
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

        /* ---------- controls (the knob comes through the view's own-page raw(); USB through gamepad.js) ---------- */
        const ctl = new Controls(game, { log, knob: () => settings.get('knob') });
        try { gamepad.start({ dataDir: ctx.dataDir, log, onKey: (bit, down) => ctl.onGamepadKey(bit, down) }); }
        catch (e) { log.warn('gamepad init: ' + e); }

        /* ---------- the view + shared menu ---------- */
        const view = new View({
            get: (k) => settings.get(k),
            set: (k, v) => { settings.set(k, v, 'user'); sync(); },
            roms: () => roms,
            current: () => sel,
            hasFrame: () => frames > 0,
            fps: () => (fastEngine ? (game.fps || 0) : fps),
            spd: () => spd,
            skip: () => autoSkip,
            reports: () => (ctx.reports && ctx.reports.url ? ctx.reports : null),
            hasSave: () => game.hasSave(SLOT),
            driving: () => settings.get('parkedOnly') !== false && parked.moving(),
            err: () => (err ? (err.message || String(err)) : null),
            IMG, VID, ctl,
            onLeave: () => sync(),
            act: {
                select(name) { sel = name; loaded = false; if (ensureLoaded()) { view.menu.open('play'); sync(); } else view.flash('Could not load ' + name); },
                save() { if (ensureLoaded() && game.save(SLOT)) view.flash('Saved'); else view.flash('Nothing to save yet'); },
                load() { if (ensureLoaded() && game.load(SLOT)) view.flash('Loaded'); else view.flash('No saved state yet'); },
                reset() { if (ensureLoaded()) { game.reset(); view.flash('Reset'); } },
            },
        });
        const menu = view.menu;

        // dev-only preview: GBA_PREVIEW=play|games|controls|options|left
        if (process.env.GBA_PREVIEW) {
            const p = process.env.GBA_PREVIEW.toLowerCase();
            if (p.indexOf('left') >= 0) settings.set('menuRight', false, 'user');
            if (p.indexOf('right') >= 0) settings.set('menuRight', true, 'user');
            if (p.indexOf('games') >= 0) menu.open('games');
            else if (p.indexOf('controls') >= 0) menu.open('controls');
            else if (p.indexOf('options') >= 0) menu.open('options');
            else menu.open('play');
        }

        /* ---------- run the core while the game page is in front; save when it stops ---------- */
        let going = false;
        function sync() {
            roms = listRoms(romDir);
            if (sel && roms.indexOf(sel) < 0) { sel = roms.length ? roms[0] : null; loaded = false; }
            let run = view.playing();
            if (run && !loaded) run = ensureLoaded();
            if (run !== going) {
                going = run;
                if (!run) { ctl.enable(false); view.release(); try { if (game.save(SLOT)) log.info('saved state'); } catch (e) {} game.pause(true); fps = 0; fpsN = 0; fpsT = Date.now(); spd = 1; spdTicks = game.ticks || 0; spdT = Date.now(); }
                else { game.pause(false); ctl.enable(true); spdTicks = game.ticks || 0; spdT = Date.now(); }
            }
            adaptiveSkip(going);
            applyFrameskip();
            ctl.apply();
        }
        setInterval(sync, 150);
        if (ui.onFocus) ui.onFocus(() => sync());
        process.on('exit', () => { try { if (going) game.save(SLOT); } catch (e) {} try { if (game.kill) game.kill(); } catch (e) {} try { if (shm) shm.close(); } catch (e) {} });

        menu.run(ctx, { fps: 60, before: () => {} });
        log.info('gba app started');
    },
});
