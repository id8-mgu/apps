'use strict';
/**
 * GBA - a Game Boy Advance emulator on the iDrive, for when you're parked ("Parked only", on by default).
 *
 * You supply your own game files. Put them on the car under the app's data folder:
 *   data/gba/rom/<name>.gba   (the app lists every .gba / .zip there; "Choose game" cycles them)
 * Nothing is bundled. Only use game files you are entitled to.
 *
 * The emulator core is a GBA core compiled to WebAssembly (gba.wasm, built by build.sh with a C
 * platform shim, src/gba_mgu.c) and driven by gba-core.js, the same way apps/doom runs doomgeneric.
 *
 * Screens:
 *   MAIN  the menu: Play / Choose game / Reset, and the current game + parked status.
 *   GAME  the game alone on the whole screen ("chrome": false). BACK returns to the menu and saves a state.
 *
 * Controls (controls.js): the iDrive knob (push = D-pad, press = A) and the on-screen buttons.
 *
 * The game runs only on GAME, and - with "Parked only" (default) - only while the car stands; when
 * it stops it writes a save state, and Play resumes from there.
 */
const fs = require('fs');
const path = require('path');
const mgu = require('./kit/mgu');
const { Recorder, setImage } = require('./kit/record');
const { Gba, KEY } = require('./gba-core');
const { Controls } = require('./controls');
const gamepad = require('./gamepad');
const Parked = require('./kit/parked');

const W = 1600, H = 520;             // logical canvas (software/standard layout)
const IMG = 1;                       // image slot for the game framebuffer
const SLOT = 0;                      // the single auto save-state slot
const GBA_W = 240, GBA_H = 160;

function listRoms(romDir) {
    try {
        return fs.readdirSync(romDir).filter((f) => /\.(gba|zip|agb|bin)$/i.test(f)).sort();
    } catch (e) { return []; }
}

mgu.run({
    async start(ctx) {
        const { ui, settings, log } = ctx;
        const romDir = path.join(ctx.dataDir, 'gba', 'rom');
        try { fs.mkdirSync(romDir, { recursive: true }); } catch (e) { mkdirp(romDir); }

        /* ---------- parked only ---------- */
        const parked = Parked.watch(ctx, log);
        const driving = () => settings.get('parkedOnly') !== false && parked.moving();

        /* ---------- the core ---------- */
        const game = new Gba({ wasm: path.join(__dirname, 'gba.wasm'), romDir, dataDir: ctx.dataDir, log });
        let started = false, err = null, frames = 0, loaded = false;
        game.onFrame = (px, w, h) => { setImage(IMG, w, h, px); frames++; };
        game.onDead = (e) => { err = e; ui.open('MAIN'); menu(); };
        try { game.start(); started = true; } catch (e) { err = e; log.error('gba start', e); }

        /* ---------- rom selection ---------- */
        let roms = listRoms(romDir);
        let romIdx = 0;
        // remember the last game across restarts
        const lastRom = settings.get('_lastRom');
        if (lastRom && roms.indexOf(lastRom) >= 0) romIdx = roms.indexOf(lastRom);
        function curRom() { return roms.length ? roms[romIdx % roms.length] : null; }
        function ensureLoaded() {
            const r = curRom();
            if (!r) return false;
            if (loaded && game.rom === r) return true;
            frames = 0;
            loaded = game.loadRom(r);
            if (loaded) {
                settings.set('_lastRom', r, 'app');
                applyFrameskip();
                if (game.load(SLOT)) log.info('resumed save state'); // resume if one exists
            }
            return loaded;
        }
        function applyFrameskip() {
            const fs2 = settings.get('frameskip');
            if (fs2 === 'auto') game.frameskip(0);            // auto handled by pacing in run(); core draws every frame
            else game.frameskip(Number(fs2) || 0);
        }

        /* ---------- main menu ---------- */
        function menu() {
            roms = listRoms(romDir);
            let info;
            if (err) info = 'Emulator stopped: ' + (err.message || err);
            else if (!roms.length) info = 'No games found. Copy .gba files to data/gba/rom on the car, then reopen.';
            else if (driving()) info = 'Parked only - the game waits while you drive (Settings: Parked only)';
            else info = 'Game: ' + (curRom() || '-') + (game.hasSave(SLOT) ? ' (save state ready)' : '');
            ui.text('BTN_PLAY', game.hasSave(SLOT) ? 'Continue' : 'Play');
            ui.text('BTN_ROM', roms.length > 1 ? ('Choose game (' + ((romIdx % roms.length) + 1) + '/' + roms.length + ')') : 'Choose game');
            ui.text('MENU_INFO', info);
        }
        ui.onClick('BTN_PLAY', () => { if (!started || err || !roms.length) return; if (ensureLoaded()) ui.open('GAME'); else menu(); });
        ui.onClick('BTN_ROM', () => {
            roms = listRoms(romDir);
            if (!roms.length) return menu();
            romIdx = (romIdx + 1) % roms.length;
            loaded = false;                     // load on next Play
            menu();
        });
        ui.onClick('BTN_RESET', () => { if (loaded && !err) { game.reset(); log.info('game reset'); } });
        menu();
        setInterval(() => { if (ui.isVisible('MAIN')) menu(); }, 2000);

        /* ---------- controls ---------- */
        const ctl = new Controls(game, { log, knob: () => settings.get('knob') });
        let ccuT = 0;
        if (ctx.controller && ctx.controller.onInput) ctx.controller.onInput((v) => { ccuT = Date.now(); ctl.raw(v); });
        ctx.signals.watch('de.bmw.infotainment.controlelements.FrontCCU', '1', {
            statusRotaryEncoderState: (v) => { if (Date.now() - ccuT > 1000) ctl.raw(v); },
            statusPushButtonsState: () => {},
        }, log).then((s) => log.info('controller ' + (s.error ? 'error: ' + s.error : 'subscribed')));
        // USB game controller (e.g. a PlayStation pad over USB). Dormant if the car exposes no
        // joystick device node (see gamepad.js / README). Keys are gated by ctl.enabled, so they
        // only drive the game while it's on screen and the car is parked.
        try { gamepad.start({ dataDir: ctx.dataDir, log, onKey: (bit, down) => ctl.onGamepadKey(bit, down) }); }
        catch (e) { log.warn('gamepad init: ' + e); }
        const BTNS = ['BTN_UP', 'BTN_DOWN', 'BTN_LEFT', 'BTN_RIGHT', 'BTN_A', 'BTN_B', 'BTN_L', 'BTN_R', 'BTN_START', 'BTN_SELECT'];
        BTNS.forEach((b) => {
            const c = ui.rhmi && ui.rhmi.getByName(b);
            if (c && c.on) c.on('focus', (ev) => { if (ev && typeof ev.value === 'boolean') ctl.barFocus(b, ev.value); });
            ui.onClick(b, () => ctl.barClick(b));
        });

        /* ---------- run while the game screen is up; save when it stops ---------- */
        const shown = () => ui.isVisible('GAME') && (!ui.hasFocus || ui.hasFocus('GAME'));
        let going = false;
        function sync() {
            const go = started && !err && loaded && shown() && !driving();
            if (go !== going) {
                if (!go && shown() && driving()) { log.info('car moving: game paused'); ui.open('MAIN'); }
                going = go;
                if (ctx.controller) ctx.controller.grab(go);
                if (!go) {
                    ctl.enable(false);
                    if (game.save(SLOT)) log.info('saved state');
                    game.pause(true);
                    menu();
                } else { game.pause(false); ctl.enable(true); }
            }
            ctl.apply();
            applyFrameskip();
        }
        setInterval(sync, 200);
        if (ui.onFocus) ui.onFocus(() => sync());
        process.on('exit', () => { try { if (going) game.save(SLOT); } catch (e) {} });

        /* ---------- drawing: the game across the screen ---------- */
        let sr = null;
        function geom(availW, availH) {
            const mode = settings.get('scale');
            if (mode === 'fill') return { w: availW, h: availH, x: 0, y: 0 };
            if (mode === 'int') {
                const k = Math.max(1, Math.floor(Math.min(availW / GBA_W, availH / GBA_H)));
                const w = GBA_W * k, h = GBA_H * k;
                return { w, h, x: Math.round((availW - w) / 2), y: Math.round((availH - h) / 2) };
            }
            // fit height, keep 3:2
            const h = availH, w = Math.round(h * GBA_W / GBA_H);
            return { w, h, x: Math.round((availW - w) / 2), y: 0 };
        }
        function render() {
            const cv = ctx.canvas(W, H).clear('#000000');
            const pl = cv.place;
            const msg = err ? 'Emulator stopped' : !loaded ? 'Loading...' : !frames ? 'Starting...' : null;
            if (pl && pl.full) {
                if (!sr || sr.w !== pl.w || sr.h !== pl.h) sr = new Recorder(pl.w, pl.h);
                sr.reset();
                sr.fillRect(0, 0, pl.w, pl.h, '#000000');
                if (msg) sr.text(msg, pl.w / 2, pl.h / 2, 30, '#ffffff', { align: 'center', font: 'bold' });
                else { const g = geom(pl.w, pl.h); sr.image(IMG, g.x, g.y, g.w, g.h); }
                cv.xf(1, 0, 0).append(sr).xf();
            } else {
                if (msg) cv.text(msg, W / 2, H / 2, 28, '#ffffff', { align: 'center', font: 'bold' });
                else { const g = geom(W, H); cv.image(IMG, g.x, g.y, g.w, g.h); }
            }
            return ui.image('GAME_GFX', cv);
        }
        // draw at 60 fps; the core paces itself (gba-core run())
        ctx.loop('GAME', 60, render);
        log.info('gba app started');
    },
});

function mkdirp(d) { try { fs.mkdirSync(d); } catch (e) { if (e.code === 'ENOENT') { mkdirp(path.dirname(d)); fs.mkdirSync(d); } else if (e.code !== 'EEXIST') throw e; } }
