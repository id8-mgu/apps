'use strict';
/**
 * view.js - the GBA app on the shared iDrive 8 menu (kit/menu.js). The far menu (Play, Games, Controls,
 * Options) stays at the side; the game is an "own" page that takes the rest of the screen and drives the
 * emulator with the iDrive knob and the on-screen buttons. The look, the font, the list and the knob all
 * live in the shared menu; this file only says what each page holds and draws the game and its buttons.
 *
 *   Play      the game. While you are on it the knob and the on-screen buttons play the game; tap a far
 *             menu item (or push the knob toward it, with the knob control off) to step out.
 *   Games     your games, and Save / Load / Reset for the one playing now.
 *   Controls  the iDrive knob as a controller, on or off, and what each input does.
 *   Options   parked-only, frame rate, picture size, the faster engine, Share reports, and Menu side.
 */
const { Menu, C } = require('./kit/menu');
const { KEY } = require('./gba-core');

const H = 382, GBA_W = 240, GBA_H = 160;
const DIM = C.dim, TEXT = C.text, HEAD = C.head, LINE = C.line, WARN = C.warn, GO = C.go;

/* far-menu icons: our own line drawings in a 28-unit box, with BMW's own icon names (UI Elements) where one fits */
const bow = (x, y, r, a0, a1) => { const o = []; for (let i = 0; i <= 20; i++) { const a = (a0 + (a1 - a0) * i / 20) * Math.PI / 180; o.push([x + r * Math.cos(a), y + r * Math.sin(a)]); } return o; };
const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + (h || w)], [x, y + (h || w)], [x, y]];
const ITEMS = [
    { key: 'play', name: 'Play', oem: ['Media', 'Entertainment', 'Multimedia'], icon: [[[9, 5], [23, 14], [9, 23], [9, 5]]] },
    { key: 'games', name: 'Games', oem: ['AppStore', 'Apps', 'Applications'], icon: [box(5, 4, 18, 20), [[9, 4], [9, 8], [19, 8], [19, 4]], [[9, 13], [19, 13]], [[9, 18], [19, 18]]] },
    { key: 'controls', name: 'Controls', oem: ['Controller', 'Gamepad', 'Input'], icon: [bow(14, 14, 11, 0, 360), [[14, 7], [14, 14], [19, 17]]] },
    { key: 'options', name: 'Options', oem: ['Settings', 'MyVehicleSettings', 'SystemSettings'], icon: [[[3, 8], [11, 8]], [[17, 8], [25, 8]], [[3, 20], [8, 20]], [[14, 20], [25, 20]], bow(14, 8, 3, 0, 360), bow(11, 20, 3, 0, 360)] },
];

const FRAMESKIP = [['auto', 'Auto (recommended)'], ['0', 'None (full speed only)'], ['1', 'Skip 1'], ['2', 'Skip 2'], ['3', 'Skip 3']];
const SCALES = [['fit', 'Fit height (pixel-sharp)'], ['fill', 'Stretch to full width'], ['int', 'Integer only (crisp, smaller)']];
const GAMEPAD = [['right', 'Right side'], ['left', 'Left side']];
const KNOBMAP = [['Tip up, down, left, right', 'D-pad'], ['Press the knob in', 'A']];
const romName = (f) => String(f).replace(/\.(gba|zip|agb|bin)$/i, '');

class View {
    /**
     * o: { get(key), set(key,v), roms(), current(), hasFrame(), fps(), spd(), hasSave(), driving(), err(),
     *      VID, IMG, ctl, reports(), onLeave(), act: { select, save, load, reset } }
     */
    constructor(o) {
        this.o = o;
        this.held = null;              // on-screen button under the finger (full-screen play)
        this._dirtyT = 0; this._nextT = 0;   // for own.still(): when to draw again
        this._videoOn = false;
        this._flash = ''; this._flashT = 0;
        this.menu = new Menu({
            items: ITEMS,
            page: (key) => this.page(key),
            side: { get: () => !!o.get('menuRight'), set: (v) => o.set('menuRight', !!v) },
        });
        // the game page: its own screen, with the knob and the finger (see kit/menu.js)
        this.play = {
            draw: (m) => this.drawPlay(m),
            raw: (v) => this.onRaw(v),
            turn: () => { this.bump(); },                       // a turn is not a game control; swallow it
            press: () => { this.bump(); },                      // A comes from raw(); swallow the click
            push: (way) => this.onPush(way),
            touch: (p, x, y) => this.onTouch(p, x, y),
            leave: () => { this.release(); if (this.o.onLeave) this.o.onLeave(); },
            still: () => this.still(),
        };
    }

    flash(msg) { this._flash = msg; this._flashT = Date.now() + 1400; this.bump(); }
    bump() { this._dirtyT = Date.now() + 300; }
    gamepadSide() { return this.o.get('side') === 'left' ? 'left' : 'right'; }
    knobOn() { return this.o.get('knob') === 'on'; }
    /** true while the game should be running (on Play, knob not moved to the far menu, a game loaded, parked) */
    playing() { const m = this.menu; return m.key === 'play' && m.zone !== 'menu' && !m.pop && !!this.o.current() && !this.o.driving(); }

    /* ---------- the knob and the finger, while playing ---------- */
    onRaw(v) {
        // every FrontCCU message: feed the game's controller (D-pad from the tilt, A from the knob press).
        // v === null means the app went away: let every held key go.
        if (v == null) { this.release(); return; }
        if (this.knobOn()) { this.o.ctl.raw(v); this.bump(); }
    }
    onPush(way) {
        // Keep the push for the game ONLY while a game is actually running with the knob on: then every tilt
        // is the D-pad, so return true. Any other time the game has no use for the push, so return false and
        // let the menu have it, so a push steps to the far menu and a left with nothing further left leaves.
        if (this.knobOn() && this.playing()) { this.bump(); return true; }
        return false;
    }
    release() { if (this.o.ctl) { this.o.ctl.clearTouch(); if (this.o.ctl.releaseKnob) this.o.ctl.releaseKnob(); } this.held = null; }

    /* ---------- geometry (the game fills the own area, clear of the far menu) ---------- */
    area(m) { return { x: m.mx, w: m.cw }; }
    geom(w, h) {
        const mode = this.o.get('scale');
        if (mode === 'fill') return { w, h, x: 0, y: 0 };
        // keep the game clear of the on-screen gamepad: reserve its column (gap 16 + width 430 + margin)
        // on the gamepad side and centre the game in what is left, so it sits beside the buttons, not under them.
        const PADW = 470, p0 = this.gamepadSide() === 'left' ? PADW : 0, aw = Math.max(GBA_W, w - PADW);
        if (mode === 'int') { const k = Math.max(1, Math.floor(Math.min(aw / GBA_W, h / GBA_H))); const gw = GBA_W * k, gh = GBA_H * k; return { w: gw, h: gh, x: p0 + Math.round((aw - gw) / 2), y: Math.round((h - gh) / 2) }; }
        const gh = h, gw = Math.min(Math.round(gh * GBA_W / GBA_H), aw); return { w: gw, h: gh, x: p0 + Math.round((aw - gw) / 2), y: 0 };
    }
    blit(m, ax, g) {
        const cv = m.cv;
        if (cv.canVideo && this.o.VID != null) cv.video(this.o.VID, ax + g.x, g.y, g.w, g.h, 0);
        else if (cv.native && cv.picture && this.o.IMG != null) cv.picture(this.o.IMG, ax + g.x, g.y, g.w, g.h, 0);
        else if (this.o.IMG != null) cv.image(this.o.IMG, ax + g.x, g.y, g.w, g.h);
    }

    /* ---------- the on-screen buttons ---------- */
    rects(m) {
        const a = this.area(m), cw = 430, gap = 16;
        const left = this.gamepadSide() === 'left' ? a.x + gap : a.x + a.w - gap - cw, mid = H / 2;
        const dx = left + 18, dy = mid - 60, fx = left + cw - 18 - 120, fy = mid - 60;
        return {
            dpad: { x: dx, y: dy },
            UP: { x: dx + 40, y: dy, w: 40, h: 40 }, DOWN: { x: dx + 40, y: dy + 80, w: 40, h: 40 },
            LEFT: { x: dx, y: dy + 40, w: 40, h: 40 }, RIGHT: { x: dx + 80, y: dy + 40, w: 40, h: 40 },
            A: { cx: fx + 94, cy: fy + 44, r: 26 }, B: { cx: fx + 26, cy: fy + 84, r: 26 },
            L: { x: left + 18, y: 70, w: 66, h: 34 }, R: { x: left + cw - 18 - 66, y: 70, w: 66, h: 34 },
            SELECT: { x: left + 36, y: H - 58, w: 94, h: 34 }, START: { x: left + cw - 36 - 94, y: H - 58, w: 94, h: 34 },
        };
    }
    btnAt(m, x, y) {
        const R = this.rects(m);
        const inBox = (b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
        const inCirc = (b) => (x - b.cx) * (x - b.cx) + (y - b.cy) * (y - b.cy) <= b.r * b.r * 1.3;
        for (const k of ['UP', 'DOWN', 'LEFT', 'RIGHT', 'L', 'R', 'SELECT', 'START']) if (inBox(R[k])) return k;
        if (inCirc(R.A)) return 'A'; if (inCirc(R.B)) return 'B';
        return null;
    }
    onTouch(phase, x, y) {
        const m = this.menu;
        if (phase === 1 || phase === 2) {
            const k = this.playing() ? this.btnAt(m, x, y) : null;
            if (k !== this.held) {
                if (this.held) this.o.ctl.onTouchKey(KEY[this.held], false);
                this.held = k;
                if (k) this.o.ctl.onTouchKey(KEY[k], true);
            }
            this.bump();
            return !!k;          // return true only when a button took the finger, so taps elsewhere can step out
        }
        const k = this.held; this.held = null;
        if (k) { this.o.ctl.onTouchKey(KEY[k], false); this.bump(); return true; }
        return false;
    }

    /* ---------- drawing the game page ---------- */
    still() {
        const now = Date.now();
        if (this._flash && now < this._flashT) return false;
        if (now < this._dirtyT) return false;
        if (!this._videoOn) return false;                 // keep drawing until the picture is placed
        return now < this._nextT;
    }
    drawPlay(m) {
        const cv = m.cv, o = this.o, a = this.area(m), now = Date.now();
        cv.fillRect(a.x, 0, a.w, H, '#000000');
        // when to draw again (the renderer refreshes the picture itself; we only repaint for the readout / highlights)
        this._nextT = now + (this.playing() && o.get('showFps') !== false ? 450 : 1800);

        if (o.err()) { m.t('Emulator stopped', a.x + a.w / 2, H / 2, 26, TEXT, { align: 'center', font: 'bold' }); return; }
        if (!o.current()) {
            m.t('No game loaded', a.x + a.w / 2, H / 2 - 14, 24, '#9fb6c8', { align: 'center' });
            m.fit('Open Games and choose one to play', a.x + a.w / 2, H / 2 + 16, 17, DIM, a.w - 80, { align: 'center' });
            m.tap(a.x, 0, a.w, H, 'to-games', () => m.open('games'));
            return;
        }
        const g = this.geom(a.w, H);
        if (o.hasFrame()) { this.blit(m, a.x, g); this._videoOn = (cv.canVideo && o.VID != null); } else { m.t('Loading...', a.x + a.w / 2, H / 2, 24, TEXT, { align: 'center', font: 'bold' }); }

        if (o.driving()) {
            cv.fillRect(a.x, 0, a.w, H, '#000000c0');
            m.t('Paused while driving', a.x + a.w / 2, H / 2 - 6, 24, WARN, { align: 'center' });
            m.fit('The game starts again when you stop', a.x + a.w / 2, H / 2 + 24, 17, DIM, a.w - 80, { align: 'center' });
            return;
        }
        this.drawPad(m);
        if (o.get('showFps') !== false && o.fps && o.hasFrame()) {
            const f = o.fps() | 0, s = o.spd ? o.spd() : 1, c = s >= 0.95 ? '#8fe39a' : s >= 0.7 ? WARN : '#ffb0a6';
            const txt = f + ' fps \u00b7 ' + s.toFixed(1) + 'x';
            if (this.gamepadSide() === 'left') m.t(txt, a.x + a.w - 16, 30, 15, c, { align: 'right' });
            else m.t(txt, a.x + 16, 30, 15, c);
        }
        if (this._flash && now < this._flashT) m.t(this._flash, a.x + a.w / 2, 30, 17, WARN, { align: 'center' });
    }
    drawPad(m) {
        const cv = m.cv, R = this.rects(m), held = this.held, line = '#ffffff8c';
        const box = (b, k, label, round) => {
            const on = held === k;
            cv.strokeRoundRect(b.x, b.y, b.w, b.h, round == null ? 6 : round, 1.4, on ? HEAD : line);
            if (label) m.t(label, b.x + b.w / 2, b.y + b.h / 2 + (b.h > 40 ? 0 : 6), b.h > 40 ? 18 : 14, on ? HEAD : TEXT, { align: 'center' });
        };
        ['UP', 'DOWN', 'LEFT', 'RIGHT'].forEach((k) => box(R[k], k, '', 6));
        cv.strokeRoundRect(R.dpad.x + 40, R.dpad.y + 40, 40, 40, 0, 1.4, '#ffffff4d');
        [['A', R.A], ['B', R.B]].forEach(([k, b]) => { const on = held === k; cv.circle(b.cx, b.cy, b.r, on ? '#22a2f22e' : '#0a141c47'); cv.arc(b.cx, b.cy, b.r - 1.4, b.r, 0, 360, on ? HEAD : line); m.t(k, b.cx, b.cy + 6, 18, on ? HEAD : TEXT, { align: 'center' }); });
        box(R.L, 'L', 'L', 6); box(R.R, 'R', 'R', 6);
        box(R.SELECT, 'SELECT', 'SELECT', 17); box(R.START, 'START', 'START', 17);
    }

    /* ---------- the pages ---------- */
    page(key) {
        if (key === 'play') return { own: this.play };
        if (key === 'games') return this.pageGames();
        if (key === 'source') return this.pageSource();
        if (key === 'controls') return this.pageControls();
        return this.pageOptions();
    }
    pageGames() {
        const o = this.o, roms = o.roms(), cur = o.current();
        const rows = [];
        if (cur) {
            rows.push({ head: romName(cur) });
            rows.push({ key: 'resume', label: 'Resume', about: 'Back to the game', run: () => this.menu.open('play') });
            const slot = String(o.get('slot') || '1');
            const slots = ['1', '2', '3'].map((n) => ({ key: 'slot' + n, label: 'Slot ' + n + (o.hasSave(n) ? ' - saved' : ' - empty'), on: slot === n, run: () => o.set('slot', n) }));
            rows.push({ key: 'slot', label: 'Save slot', about: 'Which of your three slots Save and Load use. Your place is also kept on its own and comes back when you reopen', choices: slots });
            rows.push({ key: 'save', label: 'Save to slot ' + slot, about: 'Keep your place in this slot, stored in the car', run: () => o.act.save() });
            rows.push({ key: 'load', label: 'Load slot ' + slot, about: o.hasSave(slot) ? 'Go back to the place saved in this slot' : 'This slot is empty', off: !o.hasSave(slot), run: () => o.act.load() });
            rows.push({ key: 'reset', label: 'Reset game', about: 'Start again from the beginning', run: () => this.menu.ask({ title: 'Reset ' + romName(cur) + '?', text: 'The game starts again from the beginning. Your saved slots are kept.', yes: 'Reset', run: () => { o.act.reset(); this.menu.open('play'); } }) });
        }
        rows.push({ head: 'Your games' });
        if (!roms.length) rows.push({ key: 'none', label: 'No games yet', about: 'Copy .gba files to the app folder data/gba/rom on the car, or add a games source below', off: true });
        else roms.forEach((name) => rows.push({ key: 'rom-' + name, label: romName(name), value: name === cur ? 'Playing' : '', box: true, on: name === cur, lit: name === cur, run: () => o.act.select(name) }));
        if (o.src) {
            rows.push({ head: 'Games source' });
            const repo = o.src.repo();
            if (!repo) rows.push({ key: 'addsrc', label: 'Add a games source', about: 'Paste a public GitHub repo to download games. Homebrew, or games you own', run: () => this.askSource() });
            else rows.push({ key: 'browse', label: 'Browse ' + repo, about: 'See and download the games in your source', run: () => { if (o.src.state().phase !== 'done') o.src.refresh(); this.menu.open('source'); } });
        }
        return { main: (m) => this.gamesMain(m), rows };
    }
    askSource() {
        const o = this.o;
        this.menu.type({ title: 'Games source', hint: 'owner/repo on GitHub', max: 80, yes: 'Add', run: (t) => { o.src.set(t); if (o.src.repo()) this.menu.open('source'); } });
    }
    pageSource() {
        const o = this.o, src = o.src, st = src.state(), repo = src.repo();
        const rows = [{ key: 'repo', label: repo || 'No source', sub: 'Your games source', off: true }];
        if (st.phase === 'loading') rows.push({ key: 'busy', label: 'Loading the list...', off: true });
        else if (st.phase === 'error') rows.push({ key: 'err', label: 'Could not load the list', sub: st.error, subWarn: true, off: true });
        else if (st.phase === 'done' && !st.items.length) rows.push({ key: 'empty', label: 'No .gba games found in that repo', off: true });
        else if (st.phase === 'done') st.items.forEach((it) => {
            const d = src.dl(it.name), mb = it.size ? (it.size / 1048576).toFixed(1) + ' MB' : '';
            const sub = d === 'done' ? 'Added to your games' : d === 'down' ? 'Downloading...' : d === 'error' ? 'Download failed - tap to try again' : mb || 'Tap to download';
            rows.push({ key: 'g-' + it.name, label: romName(it.name), sub: sub, subWarn: d === 'error', box: true, on: d === 'done', lit: d === 'done', run: () => src.get(it) });
        });
        rows.push({ head: 'Source' });
        rows.push({ key: 'refresh', label: 'Refresh list', about: 'Check the repo again', run: () => src.refresh() });
        rows.push({ key: 'change', label: 'Change source', about: 'Use a different GitHub repo', run: () => this.askSource() });
        rows.push({ key: 'remove', label: 'Remove this source', about: 'Forget the repo. Games you already downloaded stay', warn: true, run: () => this.menu.ask({ title: 'Remove this source?', text: 'The repo is forgotten. Games you already downloaded stay in Your games.', yes: 'Remove', run: () => { src.clear(); this.menu.open('games'); } }) });
        return { title: 'Games source', back: 'games', top: 'games', rows };
    }
    gamesMain(m) {
        const o = this.o, x = m.x0, cur = o.current();
        if (cur && o.hasFrame()) { const g = this.geom(m.w0, H - 56); this.blit(m, x + Math.round((m.w0 - g.w) / 2) - g.x, { x: 0, y: 28, w: g.w, h: g.h }); m.fit('Playing ' + romName(cur), x + m.w0 / 2, H - 16, 16, DIM, m.w0, { align: 'center' }); return; }
        m.t(cur ? romName(cur) : 'Games', x + m.w0 / 2, H / 2 - 14, 24, HEAD, { align: 'center' });
        m.fit(cur ? 'Open Play to start it' : 'Pick a game from the list', x + m.w0 / 2, H / 2 + 16, 17, DIM, m.w0, { align: 'center' });
    }
    pageControls() {
        const o = this.o, on = this.knobOn();
        const rows = [
            { key: 'knob', label: 'iDrive knob', about: 'Play the game with the controller', toggle: true, on, run: () => { o.set('knob', on ? 'off' : 'on'); } },
        ];
        if (on) { rows.push({ head: 'What the knob does' }); KNOBMAP.forEach(([a, b], i) => rows.push({ key: 'km' + i, label: a, value: b, off: true })); }
        rows.push({ head: 'Always on' });
        rows.push({ key: 'screen', label: 'On-screen buttons', about: 'D-pad, A, B, L, R, Start and Select, on the game picture', off: true });
        rows.push({ key: 'usb', label: 'USB controller', about: 'Works where the car exposes a pad', off: true });
        return { rows };
    }
    pageOptions() {
        const o = this.o, parked = o.get('parkedOnly') !== false, showFps = o.get('showFps') !== false, fastOn = o.get('fastEngine') !== false, rep = o.reports ? o.reports() : null;
        const drop = (key, label, about, list, cur, set) => ({ key, label, about, choices: list.map((c) => ({ key: key + c[0], label: c[1], on: cur === c[0], run: () => set(c[0]) })) });
        const rows = [
            { key: 'parked', label: 'Parked only', about: 'Pauses the game while you are driving', toggle: true, on: parked, run: () => o.set('parkedOnly', !parked) },
            { key: 'showfps', label: 'Show frame rate', about: 'A small frame-rate and speed readout while you play', toggle: true, on: showFps, run: () => o.set('showFps', !showFps) },
            drop('frameskip', 'Frame skip', 'Skips drawing some frames to hold full speed on heavy games', FRAMESKIP, String(o.get('frameskip') || 'auto'), (v) => o.set('frameskip', v)),
            drop('scale', 'Picture size', 'How the game fills the screen', SCALES, o.get('scale') || 'fit', (v) => o.set('scale', v)),
            drop('side', 'Gamepad side', 'Which side the on-screen buttons sit on', GAMEPAD, this.gamepadSide(), (v) => o.set('side', v)),
            { key: 'fastengine', label: 'Faster engine', about: 'Runs the game on a newer engine, a little quicker on heavy games', toggle: true, on: fastOn, run: () => { o.set('fastEngine', !fastOn); this.flash('Reopen the app to switch engine'); } },
            rep && { key: 'reports', label: 'Share reports', about: 'Sends errors and usage, never who you are', toggle: true, on: rep.on, run: () => rep.set(!rep.on) },
            this.menu.sideRow(),
        ];
        return { rows };
    }
}
module.exports = { View };
