'use strict';
/**
 * view.js - the GBA app's screen, drawn at 1440 x 382 (half of iDrive 8's pixels) in the iDrive 8 M house
 * style: the game in the main view, a dark-blue page beside it, and the menu at the driver's edge.
 *
 * Two states, same as the approved design:
 *   shell       the game (or "No game loaded") in the main view, the Play/Games/Controls/Options page and the
 *               menu. Shown when paused or while you navigate.
 *   full screen the game across the whole screen with the sidebar hidden, the touch buttons clustered on the
 *               driver's side and a Menu tab in the corner. Shown while a game is playing.
 *
 * It draws the model and turns touches into actions; the emulator core and the car live in main.js, reached
 * through the handlers in `o`.
 */
const { KEY } = require('./gba-core');

const PW = 460, MW = 142, H = 382, MAINW = 1440 - PW - MW;   // 838
const GBA_W = 240, GBA_H = 160;
const TEXT = '#ffffff', DIM = '#a9c4d6', HEAD = '#22a2f2', HLINE = '#156cb8', LINE = '#2b516f', RED = '#e2200f', WARN = '#ffd200', MUTE = '#718899';

const hex2 = (v) => ('0' + Math.max(0, Math.min(255, Math.round(v))).toString(16)).slice(-2);
const part = (h, a, b) => [1, 3, 5].map((i) => { const x = parseInt(a.substr(i, 2), 16); return x + (parseInt(b.substr(i, 2), 16) - x) * h; });
const css = (c) => '#' + c.map(hex2).join('');
const ramp = (mid) => [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => { const f = i / 8; return css(f < mid ? part(f / mid, '#1a70bf', '#0d3f68') : part((f - mid) / (1 - mid), '#0d3f68', '#0b3757')); });
const ROWLIT = ramp(0.65);

/* line icons in a 26-unit box */
const bow = (x, y, r, a0, a1) => { const o = []; for (let i = 0; i <= 20; i++) { const a = (a0 + (a1 - a0) * i / 20) * Math.PI / 180; o.push([x + r * Math.cos(a), y + r * Math.sin(a)]); } return o; };
const ICON = {
    play: [[[8, 5], [21, 13], [8, 21], [8, 5]]],
    games: [[[6, 3], [20, 3], [20, 23], [6, 23], [6, 3]], [[9, 3], [9, 7], [17, 7], [17, 3]], [[9, 12], [17, 12]], [[9, 16], [17, 16]]],
    controls: [bow(13, 13, 10, 0, 360), [[13, 7], [13, 13], [17, 15]]],
    options: [[[3, 8], [10, 8]], [[16, 8], [23, 8]], [[3, 18], [8, 18]], [[14, 18], [23, 18]], bow(13, 8, 3, 0, 360), bow(11, 18, 3, 0, 360)],
};
const MENU = [['Play', 'play'], ['Games', 'games'], ['Controls', 'controls'], ['Options', 'options']];

const FRAMESKIP = [['auto', 'Auto (recommended)'], ['0', 'None (full speed only)'], ['1', 'Skip 1'], ['2', 'Skip 2'], ['3', 'Skip 3']];
const SCALES = [['fit', 'Fit height (pixel-sharp)'], ['fill', 'Stretch to full width'], ['int', 'Integer only (crisp, smaller)']];
const SIDES = [['right', 'Right side'], ['left', 'Left side']];
const KNOBMAP = [['Tip up, down, left, right', 'D-pad'], ['Press the knob in', 'A'], ['BACK', 'B'], ['MENU', 'Start'], ['OPTION', 'Select']];

class View {
    /** o: { get(key), set(key,v), roms(), current(), hasFrame(), hasSave(), driving(), err(), IMG, ctl, act:{select,resume,save,load,reset} } */
    constructor(o) {
        this.o = o;
        this.page = 'Play'; this.crumb = null; this.paused = true; this.y = 0; this.max = 0;
        this.touchCtl = null;           // key held by the current finger, in full screen
    }
    side() { return this.o.get('side') === 'left' ? 'left' : 'right'; }
    lhd() { return this.side() === 'left'; }
    /** true while the game should run full screen */
    fullscreen() { return this.page === 'Play' && !!this.o.current() && !this.paused && !this.o.driving(); }
    goShell() { this.paused = true; this.page = 'Play'; this.crumb = null; }
    /**
     * The controller was pushed toward the game while the menu is up: go back to the game. The game sits on the side
     * away from the panel, so "toward the game" is left when the gamepad is on the right, and right when it is on the
     * left. defl is the raw FrontCCU deflection code (west 10/11, east 4/5). Returns true if it resumed.
     */
    menuTiltResume(defl) {
        if (this.fullscreen() || !this.o.current() || this.o.driving()) return false;
        const towardGame = this.lhd() ? (defl === 4 || defl === 5) : (defl === 10 || defl === 11);
        if (!towardGame) return false;
        this.paused = false; this.page = 'Play'; this.crumb = null;
        return true;
    }

    /* ---------- small drawing helpers (as the lighting app) ---------- */
    t(s, x, y, size, c, o) { return this.cv.text(s, x, y, size, c, Object.assign({ literal: true }, o)); }
    fit(s, x, y, size, c, w, o) { const cv = this.cv; s = String(s); if (cv.textWidth(s, size, { literal: true }) > w) { while (s.length > 1 && cv.textWidth(s + '...', size, { literal: true }) > w) s = s.slice(0, -1); s += '...'; } return this.t(s, x, y, size, c, o); }
    wrap(s, x, y, size, c, w, lh) { let l = ''; s.split(' ').forEach((k) => { const n = l ? l + ' ' + k : k; if (l && this.cv.textWidth(n, size, { literal: true }) > w) { this.t(l, x, y, size, c); y += lh; l = k; } else l = n; }); if (l) { this.t(l, x, y, size, c); y += lh; } return y; }
    icon(name, x, y, k, c) { ICON[name].forEach((p) => this.cv.polyline(p.map((q) => [x + q[0] * k, y + q[1] * k]), 1.8 * k, c)); }
    chev(x, y, k, c, w, d) { d = d || 1; this.cv.polyline([[x - 2 * k * d, y - 4.5 * k], [x + 2 * k * d, y], [x - 2 * k * d, y + 4.5 * k]], w, c); }
    lit(x, y, w, h, s, stops) { this.cv.rampRect(x, y, w - s, h, 0, stops, x, w); this.cv.fill([[x + w - s, y], [x + w, y], [x + w - s, y + h]], stops[8]); }
    tap(x, y, w, h, key, run) { this.cv.target(x, y, w, h, run, key, 2); }

    /* ---------- geometry ---------- */
    px() { return this.lhd() ? MW : MAINW; }          // panel left
    mainX() { return this.lhd() ? MW + PW : 0; }      // main-view left
    menuX() { return this.lhd() ? 0 : MAINW + PW; }   // menu left
    geom(w, h) {
        const mode = this.o.get('scale');
        if (mode === 'fill') return { w, h, x: 0, y: 0 };
        if (mode === 'int') { const k = Math.max(1, Math.floor(Math.min(w / GBA_W, h / GBA_H))); const gw = GBA_W * k, gh = GBA_H * k; return { w: gw, h: gh, x: Math.round((w - gw) / 2), y: Math.round((h - gh) / 2) }; }
        const gh = h, gw = Math.round(gh * GBA_W / GBA_H); return { w: gw, h: gh, x: Math.round((w - gw) / 2), y: 0 };
    }

    /* ---------- the game picture ---------- */
    drawGame(x0, w, h) {
        const cv = this.cv, o = this.o;
        cv.fillRect(x0, 0, w, h, '#000000');
        if (o.err()) { this.t('Emulator stopped', x0 + w / 2, h / 2, 26, TEXT, { align: 'center', font: 'bold' }); return; }
        if (o.current() && o.hasFrame()) { const g = this.geom(w, h); this.blit(o.IMG, x0 + g.x, g.y, g.w, g.h); }
    }
    /*
     * Draw the game picture. Best: cv.video (a self-refreshing shared-memory frame the renderer redraws on its own,
     * so the picture keeps real speed instead of a frame-per-send round trip). Else the renderer's own image order:
     * cv.picture on mgu-render/1 (native), else cv.image (software/preview).
     */
    blit(id, x, y, w, h) {
        const cv = this.cv;
        if (cv.canVideo && this.o.VID != null) cv.video(this.o.VID, x, y, w, h, 0);
        else if (cv.native && cv.picture) cv.picture(id, x, y, w, h, 0);
        else cv.image(id, x, y, w, h);
    }
    playPrompt(cx, cy, name) {
        const cv = this.cv, s = 22;
        cv.fill([[cx - s * 0.5, cy - s], [cx + s * 0.9, cy], [cx - s * 0.5, cy + s]], '#9fb6c8');
        this.fit('Tap to play ' + name.replace(/\.(gba|zip|agb|bin)$/i, ''), cx, cy + s + 30, 17, DIM, 760, { align: 'center' });
    }

    /* ---------- menu ---------- */
    drawMenu() {
        const cv = this.cv, x = this.menuX(), h = H / MENU.length;
        cv.gradientRect(x, 0, MW, H, [[0, '#060c13'], [0.45, '#091018'], [1, '#060b12']]);
        MENU.forEach((m, i) => {
            const cur = this.page === m[0], c = cur ? HEAD : TEXT, y = i * h;
            if (cur) cv.fillRect(this.lhd() ? x + MW - 3 : x, y + h * 0.1, 3, h * 0.8, HEAD);
            this.icon(m[1], x + MW / 2 - 13, y + h / 2 - 28, 1, c);
            this.t(m[0], x + MW / 2, y + h / 2 + 24, 16, c, { align: 'center' });
            this.tap(x, y, MW, h, 'menu-' + m[0], () => { this.page = m[0]; this.crumb = null; this.y = 0; });
        });
    }

    /* ---------- page title with a red back arrow on sub-pages ---------- */
    head(parts, back) {
        const cv = this.cv, x = this.px();
        cv.fillRect(x + 15, 39, PW - 30, 1, HLINE);
        let tx = x + 30;
        if (back) { this.chev(x + 37, 20, 2, RED, 2.6, -1); tx = x + 59; this.tap(x + 15, 0, 60, 39, 'back', () => { this.crumb = null; this.y = 0; }); }
        parts.forEach((p, i) => { if (i) { this.chev(tx + 13, 20.5, 0.85, HEAD, 1.5); tx += 26; } tx += this.fit(p, tx, 26.5, 18, HEAD, x + PW - 20 - tx); });
    }

    /* ---------- a scrolling list of rows ---------- */
    /** rows: { key, label, about, note, more, on, lit, box, run }; hint under them */
    list(rows, hint) {
        const cv = this.cv, x = this.px(), top = 40, vis = hint ? 276 : 338, all = rows.length * 60;
        this.max = Math.max(0, all - vis); this.y = Math.max(0, Math.min(this.max, this.y));
        cv.clip(x, top, PW, vis);
        rows.forEach((r, i) => {
            const y = top + i * 60 - this.y;
            if (y + 60 <= top || y >= top + vis) return;
            if (r.lit) this.lit(x, y, PW, 60, 28, ROWLIT); else cv.fillRect(x + 15, y + 59, PW - 30, 1, LINE);
            let tx = x + 30;
            if (r.box) {
                const by = y + 21;
                cv.strokeRoundRect(tx + 2, by + 2, 16, 16, 0, 2, '#00000080'); cv.strokeRoundRect(tx + 1, by + 1, 16, 16, 0, 2, '#d5dee5');
                if (r.on) cv.polyline([[tx + 3.5, by + 6.5], [tx + 8, by + 11], [tx + 18.5, by - 1.5]], 2.6, '#ffffff');
                tx += 32;
            }
            const nw = (r.note ? cv.textWidth(r.note, 16, { literal: true }) + 10 : 0) + (r.more ? 20 : 0), w = x + PW - 36 - tx - nw;
            if (r.about) { this.fit(r.label, tx, y + 26.5, 19, r.dim ? MUTE : TEXT, w); this.fit(r.about, tx, y + 47, 16, DIM, w); } else this.fit(r.label, tx, y + 36.5, 19, r.dim ? MUTE : TEXT, w);
            if (r.more) this.chev(x + PW - 40, y + 30, 0.85, DIM, 1.5);
            if (r.note) this.t(r.note, x + PW - 36 - (r.more ? 20 : 0), y + 35.5, 16, DIM, { align: 'right' });
            const a = Math.max(top, y), b = Math.min(top + vis, y + 60);
            if (r.run && b - a > 12) this.tap(x, a, PW - 10, b - a, 'row-' + r.key, r.run);
        });
        cv.noclip();
        if (this.max) {
            const bh = Math.max(40, vis * vis / all), bar = { x: x + PW - 7, y: top + (vis - bh) * this.y / this.max, w: 3, h: bh };
            cv.fillRect(bar.x, top, 3, vis, '#5c6f7d60'); cv.fillRect(bar.x, bar.y, 3, bh, '#ffffff');
            cv.scroll = { y: top, bar };
        }
        if (hint) this.wrap(hint, x + 30, top + vis + 22, 16, DIM, PW - 50, 20);
    }
    labelOf(list, v) { const f = list.find((a) => a[0] === v); return f ? f[1] : v; }

    /* ---------- pages ---------- */
    drawPlay() {
        const o = this.o;
        this.head(['Play']);
        if (!o.current()) { this.list([{ key: 'choose', label: 'Choose a game', about: 'Open Games and pick one to play', more: true, run: () => { this.page = 'Games'; this.y = 0; } }]); return; }
        const rows = [
            { key: 'cur', label: o.current(), about: 'Paused', lit: true },
            { key: 'resume', label: 'Resume', about: 'Back to the game', run: () => { this.paused = false; } },
            { key: 'save', label: 'Save state', about: 'Keep your place, stored in the car', run: () => o.act.save() },
            { key: 'load', label: 'Load state', about: 'Go back to your saved place', run: () => o.act.load() },
            { key: 'reset', label: 'Reset game', about: 'Start again from the beginning', run: () => { o.act.reset(); this.paused = false; } },
        ];
        this.list(rows, o.get('parkedOnly') !== false ? 'Pauses automatically while the car is moving.' : '');
    }
    drawGames() {
        const o = this.o, roms = o.roms(), cur = o.current();
        this.head(['Games']);
        if (!roms.length) { this.list([], 'No games yet. Copy .gba files to the app folder data/gba/rom on the car, then reopen.'); return; }
        const rows = roms.map((name) => ({ key: name, label: name.replace(/\.(gba|zip|agb|bin)$/i, ''), about: name === cur ? 'Playing now' : 'Ready to play', box: true, on: name === cur, lit: name === cur, run: () => o.act.select(name) }));
        this.list(rows, 'Your games live in the app folder, data/gba/rom.');
    }
    drawControls() {
        const o = this.o, on = o.get('knob') === 'on';
        this.head(['Controls']);
        const rows = [{ key: 'knob', label: 'iDrive knob', about: 'Play with the controller', box: true, on, lit: on, note: on ? 'On' : 'Off', run: () => o.set('knob', on ? 'off' : 'on') }];
        if (on) KNOBMAP.forEach(([a, b], i) => rows.push({ key: 'km' + i, label: a, note: b }));
        rows.push({ key: 'screen', label: 'On-screen buttons', about: 'D-pad, A, B, L, R, Start, Select, always on' });
        rows.push({ key: 'usb', label: 'USB controller', about: 'Works where the car exposes the pad' });
        this.list(rows);
    }
    drawOptions() {
        const o = this.o;
        if (this.crumb === 'Frame skip') return this.choice('Frame skip', FRAMESKIP, 'frameskip');
        if (this.crumb === 'Picture size') return this.choice('Picture size', SCALES, 'scale');
        if (this.crumb === 'Gamepad side') return this.choice('Gamepad side', SIDES, 'side');
        this.head(['Options']);
        const parked = o.get('parkedOnly') !== false, showFps = o.get('showFps') !== false;
        const rp = o.reports ? o.reports() : null;
        const rows = [
            { key: 'parked', label: 'Parked only', about: 'Pauses the game while you\'re driving', box: true, on: parked, lit: parked, note: parked ? 'On' : 'Off', run: () => o.set('parkedOnly', !parked) },
            { key: 'showfps', label: 'Show frame rate', about: 'A small fps number while you play', box: true, on: showFps, note: showFps ? 'On' : 'Off', run: () => o.set('showFps', !showFps) },
            { key: 'frameskip', label: 'Frame skip', about: this.labelOf(FRAMESKIP, o.get('frameskip')), more: true, run: () => { this.crumb = 'Frame skip'; this.y = 0; } },
            { key: 'scale', label: 'Picture size', about: this.labelOf(SCALES, o.get('scale')), more: true, run: () => { this.crumb = 'Picture size'; this.y = 0; } },
            { key: 'side', label: 'Gamepad side', about: this.labelOf(SIDES, this.side()) + ' of the screen', more: true, run: () => { this.crumb = 'Gamepad side'; this.y = 0; } },
        ];
        if (rp) rows.push({ key: 'reports', label: 'Share reports', about: 'Sends errors and usage, never who you are', box: true, on: rp.on, note: rp.on ? 'On' : 'Off', run: () => rp.set(!rp.on) });
        this.list(rows);
    }
    choice(title, list, key) {
        const o = this.o, cur = key === 'side' ? this.side() : o.get(key);
        this.head(['Options', title], true);
        this.list(list.map(([v, label]) => ({ key: v, label, box: true, on: cur === v, lit: cur === v, run: () => { o.set(key, v); this.crumb = null; } })));
    }

    /* ---------- the shell (menu + panel + main view) ---------- */
    drawShell() {
        const cv = this.cv, px = this.px(), o = this.o;
        // main view: the paused game, or the empty state
        this.drawGame(this.mainX(), MAINW, H);
        const cx = this.mainX() + MAINW / 2;
        if (!o.current()) {
            this.t('No game loaded', cx, H / 2 - 12, 22, '#9fb6c8', { align: 'center' });
            this.t('Open Games and choose a game to play.', cx, H / 2 + 18, 16, '#6f8296', { align: 'center' });
        } else {
            if (!o.err() && !o.hasFrame()) this.playPrompt(cx, H / 2 - 16, o.current());
            // tap the game to go (back) to full screen
            this.tap(this.mainX(), 0, MAINW, H, 'to-full', () => { this.paused = false; this.page = 'Play'; this.crumb = null; });
        }
        // panel
        cv.gradientRect(px, 0, PW, H, [[0, '#062c43'], [0.38, '#06283e'], [0.78, '#052033'], [1, '#041b2c']]);
        cv.quad([[px, 0], [px + 231, 0], [px + 10.4, H], [px, H]], '#02111d8c');
        this.drawMenu();
        this[{ Play: 'drawPlay', Games: 'drawGames', Controls: 'drawControls', Options: 'drawOptions' }[this.page]]();
        if (this._flash && Date.now() < this._flashT) this.t(this._flash, this.mainX() + MAINW / 2, 28, 17, WARN, { align: 'center' });
    }

    /* ---------- full-screen play + the touch cluster ---------- */
    rects() {
        const cw = 430, m = 16, left = this.lhd() ? m : 1440 - m - cw, mid = H / 2;
        const dx = left + 18, dy = mid - 60, fx = left + cw - 18 - 120, fy = mid - 60;
        return {
            dpad: { x: dx, y: dy },
            UP: { x: dx + 40, y: dy, w: 40, h: 40 }, DOWN: { x: dx + 40, y: dy + 80, w: 40, h: 40 },
            LEFT: { x: dx, y: dy + 40, w: 40, h: 40 }, RIGHT: { x: dx + 80, y: dy + 40, w: 40, h: 40 },
            A: { cx: fx + 94, cy: fy + 44, r: 26 }, B: { cx: fx + 26, cy: fy + 84, r: 26 },
            L: { x: left + 18, y: 74, w: 66, h: 34 }, R: { x: left + cw - 18 - 66, y: 74, w: 66, h: 34 },
            SELECT: { x: left + 34, y: H - 60, w: 94, h: 34 }, START: { x: left + cw - 34 - 94, y: H - 60, w: 94, h: 34 },
            menutab: { x: this.lhd() ? m : 1440 - m - 112, y: 10, w: 112, h: 40 },
        };
    }
    btnAt(x, y) {
        const R = this.rects();
        const inBox = (b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
        const inCirc = (b) => (x - b.cx) * (x - b.cx) + (y - b.cy) * (y - b.cy) <= b.r * b.r * 1.3;
        for (const k of ['UP', 'DOWN', 'LEFT', 'RIGHT', 'L', 'R', 'SELECT', 'START']) if (inBox(R[k])) return k;
        if (inCirc(R.A)) return 'A'; if (inCirc(R.B)) return 'B';
        if (inBox(R.menutab)) return 'MENU';
        return null;
    }
    drawFull() {
        const cv = this.cv, o = this.o, R = this.rects(), held = this.touchCtl;
        this.drawGame(0, 1440, H);
        if (!o.err() && !o.hasFrame()) this.t('Loading...', 720, H / 2, 26, TEXT, { align: 'center', font: 'bold' });
        const line = '#ffffff8c', box = (b, k, label, round) => {
            const on = held === k;
            cv.strokeRoundRect(b.x, b.y, b.w, b.h, round == null ? 6 : round, 1.4, on ? HEAD : line);
            if (label) this.t(label, b.x + b.w / 2, b.y + b.h / 2 + (b.h > 36 ? 0 : 6), b.h > 40 ? 18 : 14, on ? HEAD : TEXT, { align: 'center' });
        };
        // D-pad
        ['UP', 'DOWN', 'LEFT', 'RIGHT'].forEach((k) => box(R[k], k, '', 6));
        cv.strokeRoundRect(R.dpad.x + 40, R.dpad.y + 40, 40, 40, 0, 1.4, '#ffffff4d');
        // face
        [['A', R.A], ['B', R.B]].forEach(([k, b]) => { const on = held === k; cv.circle(b.cx, b.cy, b.r, on ? '#22a2f22e' : '#0a141c47'); cv.arc(b.cx, b.cy, b.r - 1.4, b.r, 0, 360, on ? HEAD : line); this.t(k, b.cx, b.cy + 6, 18, on ? HEAD : TEXT, { align: 'center' }); });
        box(R.L, 'L', 'L', 6); box(R.R, 'R', 'R', 6);
        box(R.SELECT, 'SELECT', 'SELECT', 17); box(R.START, 'START', 'START', 17);
        // menu tab
        const mt = R.menutab, mon = held === 'MENU';
        cv.strokeRoundRect(mt.x, mt.y, mt.w, mt.h, 6, 1.4, mon ? HEAD : line);
        cv.polyline([[mt.x + 16, mt.y + 15], [mt.x + 30, mt.y + 15]], 1.7, mon ? HEAD : '#dce8f3');
        cv.polyline([[mt.x + 16, mt.y + 20], [mt.x + 30, mt.y + 20]], 1.7, mon ? HEAD : '#dce8f3');
        cv.polyline([[mt.x + 16, mt.y + 25], [mt.x + 30, mt.y + 25]], 1.7, mon ? HEAD : '#dce8f3');
        this.t('Menu', mt.x + 40, mt.y + 26, 15, mon ? HEAD : '#dce8f3');
        // readout in the top corner opposite the Menu tab: drawn frames per second, and the game speed (1.0x = real
        // time). Colour follows SPEED, since that is the real health of the game; a low drawn fps at 1.0x just means the
        // picture refreshes less often while the game runs full speed.
        if (o.get('showFps') !== false && o.fps && o.hasFrame()) {
            const f = o.fps() | 0;
            const s = o.spd ? o.spd() : 1;
            const c = s >= 0.95 ? '#8fe39a' : (s >= 0.7 ? WARN : '#ffb0a6');
            const txt = f + ' fps \u00b7 ' + s.toFixed(1) + 'x';
            if (this.lhd()) this.t(txt, 1440 - 16, 30, 15, c, { align: 'right' });
            else this.t(txt, 16, 30, 15, c);
        }
    }

    /* ---------- the one entry point ---------- */
    draw(cv) {
        this.cv = cv; this.max = 0; cv.scroll = null;
        if (this.fullscreen()) this.drawFull(); else this.drawShell();
    }
    flash(msg) { this._flash = msg; this._flashT = Date.now() + 1200; }

    /* ---------- touch (full screen only; the shell uses tap targets) ---------- */
    touch(phase, x, y) {
        if (!this.fullscreen()) { if (this.touchCtl) { this.o.ctl.clearTouch(); this.touchCtl = null; } return false; }
        if (phase === 1 || phase === 2) {
            const k = this.btnAt(x, y);
            if (k !== this.touchCtl) {
                if (this.touchCtl && this.touchCtl !== 'MENU') this.o.ctl.onTouchKey(KEY[this.touchCtl], false);
                this.touchCtl = k;
                if (k && k !== 'MENU') this.o.ctl.onTouchKey(KEY[k], true);
            }
            return true;
        }
        // phase 3: release
        const k = this.touchCtl; this.touchCtl = null;
        if (k === 'MENU') { if (this.btnAt(x, y) === 'MENU') this.goShell(); }
        else if (k) this.o.ctl.onTouchKey(KEY[k], false);
        return true;
    }
    scroll(dy) { const y = Math.max(0, Math.min(this.max, this.y + dy)), moved = y !== this.y; this.y = y; return moved; }
}
module.exports = { View };
