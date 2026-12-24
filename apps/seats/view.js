'use strict';
/**
 * view.js - the app's one screen, 1440 x 382 (half of iDrive 8's pixels): both seats side by side with their controls round
 * them, the page beside them (it can be hidden) and the menu at the driver's edge.
 */
const pics = require('./pics');
const PW = 460, MW = 142, W = 1440, H = 382;
const TEXT = '#ffffff', DIM = '#a9c4d6', HEAD = '#22a2f2', LINE = '#2b516f', HLINE = '#156cb8', RED = '#e2200f', OFF = '#718899', WARN = '#ffd200';
const NAMES = { driver: 'Driver seat', passenger: 'Passenger seat' }, PART = { pos: 'cushion', height: 'cushion', tilt: 'cushion', back: 'back', all: 'all' };
const hex2 = (v) => ('0' + Math.round(v).toString(16)).slice(-2);
const mix = (h, a, b) => '#' + [1, 3, 5].map((i) => { const x = parseInt(a.substr(i, 2), 16); return hex2(x + (parseInt(b.substr(i, 2), 16) - x) * h); }).join('');
const ramp = (mid) => [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => { const f = i / 8; return f < mid ? mix(f / mid, '#1a70bf', '#0d3f68') : mix((f - mid) / (1 - mid), '#0d3f68', '#0b3757'); });
const ROWLIT = ramp(0.65), TABLIT = ramp(0.85);
const box = (x, y, w) => [[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]];
const ICON = {
    seats: [[[12, 4], [16, 4], [17, 16], [25, 16], [26, 21], [16, 21], [12, 4]], [[15, 21], [15, 25]], [[24, 21], [24, 25]]],
    options: [[[3, 8], [11, 8]], [[17, 8], [25, 8]], [[3, 20], [7, 20]], [[13, 20], [25, 20]], box(11, 5, 6), box(7, 17, 6)],
};
const MENU = [['seats', 'Seats'], ['options', 'Options']];
/* around the seat, from its picture's top left. A guide: [centre x, y, radius, from, to in degrees], or a line's two ends */
const on = (c, a) => [c[0] + c[2] * Math.cos(a * Math.PI / 180), c[1] - c[2] * Math.sin(a * Math.PI / 180)];
const BACK = [120, 150, 175], TOPA = 56, TILT = [40, 200, 80];
const arc = (c, a, b) => { const o = []; for (let i = 0; i <= 12; i++) o.push(on(c, a + (b - a) * i / 12)); return o; };
const straight = (a, b) => { const o = []; for (let i = 0; i <= 8; i++) o.push([a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8]); return o; };
const GUIDE = { back: arc(BACK, TOPA, 22), height: straight([262, 172], [262, 240]), tilt: arc(TILT, 150, 210), pos: straight([40, 257], [180, 257]) };
/* a control: the part, 1 or -1 as Comfort counts it (forward, up), where it is, and which way its arrow points */
const POINTS = [['back', 1, on(BACK, TOPA), 'W'], ['back', -1, on(BACK, 22), 'E'], ['height', 1, [262, 172], 'N'], ['height', -1, [262, 240], 'S'],
    ['tilt', 1, on(TILT, 150), 'N'], ['tilt', -1, on(TILT, 210), 'S'], ['pos', 1, [40, 257], 'W'], ['pos', -1, [180, 257], 'E']];
/* BMW's own arrow: thin, no circle or box round it. The place to press is larger than the arrow */
const ARROW = { E: [[-4, -9], [4, 0], [-4, 9]], W: [[4, -9], [-4, 0], [4, 9]], N: [[-9, 4], [0, -4], [9, 4]], S: [[-9, -4], [0, 4], [9, -4]] }, TURN = { E: 'W', W: 'E', N: 'N', S: 'S' };
const R = 20, REACH = 26, SLIP = 40, TOP = 50, STRIP = 44;        // half a control's place, how near a finger presses it, how far it may slip, the hide arrow's place

class View {
    /** o: { control, set: { lhd }, reports or null, changed() } */
    constructor(o) {
        this.c = o.control; this.set = o.set; this.reports = o.reports; this.changed = o.changed;
        this.full = true; this.page = 'seats'; this.y = 0; this.max = 0; this.saving = ''; this.held = null; this.points = [];
        this.glow = { driver: {}, passenger: {} }; this.from = { driver: null, passenger: null };
    }
    open(page) { this.page = page; this.full = false; this.y = 0; }

    /* ---------- drawing ---------- */
    t(s, x, y, size, c, o) { return this.cv.text(s, x, y, size, c, Object.assign({ literal: true }, o)); }
    wide(s, size) { return this.cv.textWidth(s, size, { literal: true }); }
    fit(s, x, y, size, c, w, o) { s = String(s); if (this.wide(s, size) > w) { while (s.length > 1 && this.wide(s + '...', size) > w) s = s.slice(0, -1); s += '...'; } return this.t(s, x, y, size, c, o); }
    chev(x, y, k, c, w, d) { d = d || 1; this.cv.polyline([[x - 2 * k * d, y - 4.5 * k], [x + 2 * k * d, y], [x - 2 * k * d, y + 4.5 * k]], w, c); }
    lit(x, y, w, h, s, stops) { this.cv.rampRect(x, y, w - s, h, 0, stops, x, w); this.cv.fill([[x + w - s, y], [x + w, y], [x + w - s, y + h]], stops[8]); }
    tap(x, y, w, h, key, run) { this.cv.target(x, y, w, h, run, key, 2); }

    /** how far the picture has moved with the seat since the app opened: [x, y] */
    shift(who) {
        const s = this.c.seats, p = (s && s.pos && s.pos[who]) || {}, f = this.from[who] || (this.from[who] = {});
        const d = (a, k) => { const v = p[a]; if (typeof v !== 'number') return 0; if (f[a] === undefined) f[a] = v; return Math.max(-14, Math.min(14, (v - f[a]) * k)); };
        return [-d('SLV', 0.08), -d('SHV', 0.08)];
    }
    half(who, x, w) {
        const cv = this.cv, c = this.c, axes = c.axes(who), why = c.why(), m = c.moving(), part = m && m.who === who ? m.part : '', flip = (who === 'passenger') !== this.set.lhd, sx = x + w / 2 - pics.W / 2 + (flip ? 2 : -2), fail = c.failed(who);
        const lit = (k) => part === k || part === 'all', none = !axes.length && !!c.seats;
        this.t(NAMES[who], x + 24, 30, 18, HEAD);
        const say = why ? [why === 'IterioDev Comfort is not running' ? '' : why, WARN] : none ? ['No answer from this seat', WARN] : fail ? ['The seat did not move', WARN]
            : this.saving === who ? ['Choose where to save', HEAD] : part ? ['Moving', HEAD] : ['', HEAD];
        this.t(say[0], x + w - 24, 30, 16, say[1], { align: 'right' });
        /* the seat at the left faces right, as if both look at the middle of the screen */
        const X = (v) => sx + (flip ? pics.W - v : v), d = this.shift(who), g = this.glow[who];
        if (flip) d[0] = -d[0];
        cv.fillRect(sx + (flip ? pics.W - 184 : 24), 293, 160, 5, '#00000060'); cv.fillRect(sx + (flip ? pics.W - 164 : 44), 291, 120, 9, '#00000060');
        pics.seat(cv, 'base', sx + d[0], TOP + d[1], none ? 0.45 : 1, flip);
        ['back', 'cushion', 'all'].forEach((k) => { const to = part && PART[part] === k ? (k === 'all' ? 0.7 : 0.85) : 0; g[k] = (g[k] || 0) + (to - (g[k] || 0)) * 0.35; pics.seat(cv, k, sx + d[0], TOP + d[1], g[k], flip); });
        axes.forEach((k) => { const p = GUIDE[k]; const ends = [p[0], p[p.length - 1]], clear = (q) => ends.every((e) => Math.hypot(q[0] - e[0], q[1] - e[1]) > 13); for (let i = 1; i < p.length; i++) if (clear(p[i - 1]) && clear(p[i])) cv.line(X(p[i - 1][0]), TOP + p[i - 1][1], X(p[i][0]), TOP + p[i][1], 2, lit(k) ? HEAD : LINE); });
        POINTS.forEach((p) => {
            if (axes.indexOf(p[0]) < 0) return;
            const px = X(p[2][0]), py = TOP + p[2][1], now = !!c.move && c.move.who === who && c.move.part === p[0] && c.move.dir === p[1];
            cv.polyline(ARROW[flip ? TURN[p[3]] : p[3]].map((q) => [px + q[0], py + q[1]]), now ? 3.2 : 2.6, why ? OFF : now ? TEXT : HEAD);
            this.points.push({ x: px, y: py, who, part: p[0], dir: p[1] });
            this.tap(px - R, py - R, 2 * R, 2 * R, 'move-' + who + '-' + p[0] + (p[1] > 0 ? '+' : '-'), () => c.nudge(who, p[0], p[1]));
        });
        if (axes.length && c.knows(who)) this.keys(who, x, w, why);
        else if (axes.length) this.t('This seat cannot save positions', x + w / 2, 356, 16, DIM, { align: 'center' });
        else if (none) this.t('Switch the car on, then open Seats again', x + w / 2, 356, 16, DIM, { align: 'center' });
    }
    keys(who, x, w, why) {
        const c = this.c, saving = this.saving === who, all = [0, 1, 2].map((i) => ({ key: 'm' + (i + 1), label: 'M' + (i + 1), lit: saving, off: !saving && (!!why || !c.saved(who, i)), run: () => { if (saving) { if (c.save(who, i)) this.saving = ''; } else c.recall(who, i); } }));
        all.push({ key: 'save', label: saving ? 'Cancel' : 'Save', off: !saving && !c.canSave(who), run: () => { this.saving = saving || !c.canSave(who) ? '' : who; } });
        all.push({ key: 'exit', label: 'Easy exit', lit: saving, off: !saving && (!!why || !c.exitSet(who)), run: () => { if (saving) { if (c.saveExit(who)) this.saving = ''; } else c.goExit(who); } });
        if (who === 'passenger') all.push({ key: 'room', label: c.roomOut ? 'Move back' : 'Make room', off: !!why || saving, run: () => { if (!saving) c.room(); } });
        /* plain words of one size, on one line, whether the page is open or not */
        const words = all.map((b) => this.wide(b.label, 16)), pad = Math.min(24, (w - 8 - words.reduce((a, b) => a + b, 0)) / all.length), ws = words.map((v) => v + pad), sum = ws.reduce((a, b) => a + b, 0);
        let kx = x + (w - sum) / 2;
        this.cv.fillRect(kx, 327, sum, 1, LINE);
        all.forEach((b, i) => {
            if (b.lit) this.cv.fillRect(kx + 1, 328, ws[i] - 2, 44, '#0d3f68');
            this.t(b.label, kx + ws[i] / 2, 355.5, 16, b.off ? OFF : TEXT, { align: 'center' });
            this.tap(kx, 328, ws[i], 44, b.key + '-' + who, b.run);
            kx += ws[i];
        });
    }
    drawMain(x, w) {
        const cv = this.cv, c = this.c, sides = this.set.lhd ? ['driver', 'passenger'] : ['passenger', 'driver'];
        cv.fillRect(x, 0, w, H, '#03070c');
        if (this.saving && !c.canSave(this.saving)) this.saving = '';
        const strip = this.full ? 0 : STRIP, sx = x + (this.set.lhd ? strip : 0), hw = (w - strip) / 2;
        sides.forEach((who, i) => this.half(who, sx + i * hw, hw));
        cv.fillRect(sx + hw - 0.5, 0, 1, H, LINE);
        if (!c.link.up) {
            cv.fillRect(x + w / 2 - 230, 142, 460, 92, '#052337'); cv.fillRect(x + w / 2 - 230, 142, 460, 2, HEAD);
            this.t('IterioDev Comfort is not running', x + w / 2, 180, 20, WARN, { align: 'center' });
            this.t('It moves the seats. Install it from the Store', x + w / 2, 212, 16, DIM, { align: 'center' });
        }
    }
    /** while the page is open: a red arrow in the main view, beside the page and pointing at it, hides it */
    arrow(x, dir) {
        this.cv.polyline([[x + 22 - 4 * dir, 182], [x + 22 + 4 * dir, 191], [x + 22 - 4 * dir, 200]], 2.6, RED);
        this.tap(x, 0, STRIP, H, 'panel', () => { this.full = true; });
    }
    drawMenu(x) {
        const cv = this.cv, h = H / MENU.length;
        cv.gradientRect(x, 0, MW, H, [[0, '#060c13'], [0.45, '#091018'], [1, '#060b12']]);
        MENU.forEach((m, i) => {
            const now = (this.page === 'seats' ? 'seats' : 'options') === m[0], c = now ? HEAD : TEXT, y = i * h, mid = y + h / 2;
            ICON[m[0]].forEach((p) => cv.polyline(p.map((q) => [x + MW / 2 - 14 + q[0], mid - 27 + q[1]]), 1.8, c));
            this.t(m[1], x + MW / 2, mid + 22, 16, c, { align: 'center' });
            this.tap(x, y, MW, h, 'menu-' + m[0], () => { if (now && !this.full) this.full = true; else this.open(m[0]); });
        });
    }
    head(parts, back) {
        const cv = this.cv, x = this.px;
        cv.fillRect(x + 15, 39, PW - 30, 1, HLINE);
        let tx = x + 30;
        if (back) { this.chev(x + 37, 20, 2, RED, 2.6, -1); tx = x + 59; this.tap(x + 15, 0, 60, 39, 'back', () => this.open(back)); }
        parts.forEach((p, i) => { if (i) { this.chev(tx + 13, 20.5, 0.85, HEAD, 1.5); tx += 26; } tx += this.t(p, tx, 26.5, 18, HEAD); });
    }
    /** rows: { key, label, about, note, more, on, box, run } */
    list(rows) {
        const cv = this.cv, x = this.px, top = 40, vis = 338, all = rows.length * 60;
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
            const w = x + PW - 36 - tx - (r.note ? this.wide(r.note, 16) + 10 : 0) - (r.more ? 20 : 0);
            this.fit(r.label, tx, y + (r.about ? 26.5 : 36.5), 19, r.off ? OFF : TEXT, w);
            if (r.about) this.fit(r.about, tx, y + 47, 16, DIM, w);
            if (r.more) this.chev(x + PW - 40, y + 30, 0.85, DIM, 1.5);
            if (r.note) this.t(r.note, x + PW - 36 - (r.more ? 20 : 0), y + 35.5, 16, DIM, { align: 'right' });
            const a = Math.max(top, y), b = Math.min(top + vis, y + 60);
            if (r.run && b - a > 12) this.tap(x + 24, a, PW - 34, b - a, 'row-' + r.key, r.run);
        });
        cv.noclip();
        if (this.max) {
            const bh = Math.max(40, vis * vis / all), bar = { x: x + PW - 7, y: top + (vis - bh) * this.y / this.max, w: 3, h: bh };
            cv.fillRect(bar.x, top, 3, vis, '#5c6f7d60'); cv.fillRect(bar.x, bar.y, 3, bh, '#ffffff'); cv.scroll = { y: top, bar };
        }
    }
    drawPage() {
        const c = this.c, set = this.set;
        if (this.page === 'side') {
            this.head(['Configuration', 'Driver side'], 'config');
            this.list([[false, 'Right', 'Menu on the right, for right-hand drive'], [true, 'Left', 'Menu on the left, for left-hand drive']].map((q) => ({ key: q[1], label: q[1], about: q[2], box: true, on: set.lhd === q[0], lit: set.lhd === q[0], run: () => { set.lhd = q[0]; this.changed(); } })));
        } else if (this.page === 'config') {
            const found = ['driver', 'passenger'].filter((w) => c.axes(w).length);
            this.head(['Options', 'Configuration'], 'options');
            this.list([{ key: 'side', label: 'Driver side', note: set.lhd ? 'Left' : 'Right', more: true, run: () => this.open('side') },
                { key: 'found', label: 'Seats found', about: found.length === 2 ? 'Driver and passenger' : found.length ? 'Only the ' + found[0] + ' seat answered' : 'None yet' }]);
        } else if (this.page === 'options') {
            const easy = c.easyExit, rp = this.reports;
            this.head(['Options']);
            this.list([{ key: 'easy', label: 'Easy exit', about: 'Seat moves back when its door opens', box: true, on: easy, off: !c.seats, run: () => { if (c.seats) c.setEasyExit(!easy); } },
                rp && { key: 'reports', label: 'Share reports', about: 'Sends errors and usage, never who you are', box: true, on: rp.on, run: () => rp.set(!rp.on) },
                { key: 'config', label: 'Configuration', about: 'Driver side', more: true, run: () => this.open('config') }].filter(Boolean));
        } else {
            this.head(['Seats']);
            this.list([{ key: 'how', label: 'Hold an arrow to move a seat', about: 'The seat stops when you let go' }].concat(['driver', 'passenger'].filter((w) => c.knows(w)).map((w) => ({
                key: 'exit-' + w, label: 'Set easy exit, ' + w, about: c.exitSet(w) ? 'Set. Tap to use where the seat is now' : 'Saves where the seat is now', off: !c.canSave(w), run: () => c.saveExit(w) }))));
        }
    }
    draw(cv) {
        const lhd = this.set.lhd, w = W - MW - (this.full ? 0 : PW), x = lhd ? W - w : 0;
        this.cv = cv; this.points = []; this.max = 0;
        this.px = lhd ? MW : w;
        pics.load();
        this.drawMain(x, w);
        this.drawMenu(lhd ? 0 : W - MW);
        if (!this.full) {
            const p = this.px;
            cv.gradientRect(p, 0, PW, H, [[0, '#062c43'], [0.38, '#06283e'], [0.78, '#052033'], [1, '#041b2c']]);
            cv.quad([[p, 0], [p + 231, 0], [p + 10.4, H], [p, H]], '#02111d8c');
            this.drawPage();
            this.arrow(lhd ? x : w - STRIP, lhd ? -1 : 1);
        }
    }
    /** 1 down, 2 move, 3 up. A control under the finger takes the whole gesture: it moves until the finger lifts or slips off */
    touch(phase, x, y) {
        if (phase === 1) {
            if (this.held) { this.held = null; this.c.release(); }
            const p = this.points.find((q) => Math.hypot(x - q.x, y - q.y) <= REACH);
            if (!p) return false;
            this.held = p; this.c.hold(p.who, p.part, p.dir);
            return true;
        }
        const h = this.held;
        if (h && (phase === 3 || Math.hypot(x - h.x, y - h.y) > SLIP)) { this.held = null; this.c.release(); }
        return !!h;
    }
    /** a tap beside the controls shows the page or hides it */
    tapMain(x, y) {
        const lhd = this.set.lhd, w = W - MW - (this.full ? 0 : PW + STRIP), mx = x - (lhd ? W - w : 0), half = w / 2;
        if (mx < 0 || mx >= w) return;
        const left = (half / 2 - 107), at = mx < half ? half - mx : mx - half;        // (the left seat is mirrored)
        if (y > 38 && at > left - 75 && at < left + 315) return;        // (not close to a control: a missed press must not move them under the finger)
        this.full = !this.full;
    }
    scroll(dy) { const y = Math.max(0, Math.min(this.max, this.y + dy)), moved = y !== this.y; this.y = y; return moved; }
}
module.exports = { View, POINTS };
