'use strict';
/**
 * view.js - both seats side by side with their controls round them, and what is in the menu (kit/menu.js, the same in all our apps).
 */
const pics = require('./pics');
const { Menu, C, H } = require('./kit/menu');
const TEXT = C.text, DIM = C.dim, HEAD = C.head, LINE = C.line, OFF = C.off, WARN = C.warn;
const NAMES = { driver: 'Driver seat', passenger: 'Passenger seat' }, PART = { pos: 'cushion', height: 'cushion', tilt: 'cushion', back: 'back', all: 'all' };
const box = (x, y, w) => [[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]];
/* the far menu, its icons as lines in a 28 unit box; oem: the head unit's own, where a helper has put them */
const ITEMS = [
    { key: 'seats', name: 'Seats', oem: ['LeftSeat', 'LastSeatPosition'], icon: [[[12, 4], [16, 4], [17, 16], [25, 16], [26, 21], [16, 21], [12, 4]], [[15, 21], [15, 25]], [[24, 21], [24, 25]]] },
    { key: 'options', name: 'Options', oem: ['Settings', 'MyVehicleSettings'], icon: [[[3, 8], [11, 8]], [[17, 8], [25, 8]], [[3, 20], [7, 20]], [[13, 20], [25, 20]], box(11, 5, 6), box(7, 17, 6)] },
];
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
const R = 20, REACH = 26, SLIP = 40, KEYS = 322, ROLL = 30, TOP = 50, STRIP = 44;        // half a control's place, how near a finger presses it, how far it may slip, where the words' place starts, how far a finger may roll on one, the place of the menu's red arrow

class View {
    /** o: { control, set: { lhd, menuRight }, reports or null, changed() } */
    constructor(o) {
        this.c = o.control; this.set = o.set; this.reports = o.reports; this.changed = o.changed;
        this.saving = ''; this.held = null; this.points = []; this.rows = []; this.down = null; this.miss = false; this.spots = []; this.spot = '';
        this.glow = { driver: {}, passenger: {} }; this.from = { driver: null, passenger: null };
        this.menu = new Menu({ items: ITEMS, page: (key) => this.page(key), side: { get: () => this.set.menuRight, set: (v) => { this.set.menuRight = v; this.changed(); } } });
    }
    /** d places on, round the seats */
    go(d) { const n = this.spots.length, i = this.spots.findIndex((q) => q.id === this.spot); this.spot = this.spots[i < 0 ? 0 : Math.max(0, Math.min(n - 1, i + d))].id; }
    press() { const s = this.spots.find((q) => q.id === this.spot); if (s) s.run(); }
    /** the controller is on this control: on the Seats page, until it is pushed to the menu */
    on(id) { const m = this.menu; return m.knob && m.key === 'seats' && m.zone !== 'menu' && this.spot === id; }

    /* ---------- drawing ---------- */
    t(s, x, y, size, c, o) { return this.menu.t(s, x, y, size, c, o); }
    wide(s, size) { return this.menu.wide(s, size); }
    tap(x, y, w, h, key, run) { this.menu.tap(x, y, w, h, key, run); this.spots.push({ id: key, run }); }

    /** how far the picture has moved with the seat since the app opened: [x, y] */
    shift(who) {
        const s = this.c.seats, p = (s && s.pos && s.pos[who]) || {}, f = this.from[who] || (this.from[who] = {});
        const d = (a, k) => { const v = p[a]; if (typeof v !== 'number') return 0; if (f[a] === undefined) f[a] = v; return Math.max(-14, Math.min(14, (v - f[a]) * k)); };
        return [-d('SLV', 0.08), -d('SHV', 0.08)];
    }
    half(who, x, w) {
        const cv = this.cv, c = this.c, axes = c.axes(who), why = c.why(), m = c.moving(), part = m && m.who === who ? m.part : '', flip = (who === 'passenger') !== this.set.lhd, sx = x + w / 2 - pics.W / 2 + (flip ? 1 : -1) * (w < 400 ? 10 : 2), fail = c.failed(who);
        const lit = (k) => part === k || part === 'all', none = !axes.length && !!c.seats;
        this.t(NAMES[who], x + 24, 30, 18, HEAD);
        const say = why ? [why === 'IterioDev Comfort is not running' ? '' : why, WARN] : none ? ['No answer from this seat', WARN] : fail ? ['The seat did not move', WARN] : this.saving === who ? ['Choose where to save', HEAD]
            : c.says(who) ? [c.says(who), c.fine(who) ? HEAD : WARN] : part ? [c.word(), HEAD] : ['', HEAD];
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
            const px = X(p[2][0]), py = TOP + p[2][1], id = 'move-' + who + '-' + p[0] + (p[1] > 0 ? '+' : '-'), here = this.on(id), now = !!c.move && c.move.who === who && c.move.part === p[0] && c.move.dir === p[1];
            cv.polyline(ARROW[flip ? TURN[p[3]] : p[3]].map((q) => [px + q[0], py + q[1]]), now || here ? 3.2 : 2.6, why ? OFF : now || here ? TEXT : HEAD);
            this.points.push({ x: px, y: py, who, part: p[0], dir: p[1] });
            this.tap(px - R, py - R, 2 * R, 2 * R, id, () => c.nudge(who, p[0], p[1]));
        });
        if (axes.length && c.knows(who)) this.keys(who, x, w, why);
        else if (axes.length) this.t('This seat cannot save positions', x + w / 2, 356, 16, DIM, { align: 'center' });
        else if (none) this.t('Switch the car on, then open Seats again', x + w / 2, 356, 16, DIM, { align: 'center' });
    }
    keys(who, x, w, why) {
        const c = this.c, saving = this.saving === who, all = [0, 1, 2].map((i) => ({ key: 'm' + (i + 1), label: 'M' + (i + 1), lit: saving, off: !saving && (!!why || !c.saved(who, i)), run: () => { if (saving) { if (c.save(who, i)) this.saving = ''; } else c.recall(who, i); } }));
        all.push({ key: 'save', label: saving ? 'Cancel' : 'Save', off: !saving && !c.canSave(who), run: () => { if (!saving && !c.canSave(who)) c.empty(who, 'The seat is busy. Try again'); this.saving = saving || !c.canSave(who) ? '' : who; } });
        all.push({ key: 'exit', label: 'Easy exit', lit: saving, off: !saving && (!!why || !c.exitSet(who)), run: () => { if (saving) { if (c.saveExit(who)) this.saving = ''; } else c.goExit(who); } });
        if (who === 'passenger') all.push({ key: 'room', label: c.roomOut ? 'Move back' : 'Make room', off: !!why || saving, run: () => { if (!saving) c.room(); } });
        all.forEach((b) => { if (!saving && c.runs(who, b.key)) { b.label = 'Stop'; b.off = false; b.lit = true; } });
        /* plain words of one size, on one line, whether the page is open or not */
        /* (as wide as each can get: a button that says Stop must not move the others under the finger) */
        const words = all.map((b) => Math.max.apply(null, [b.label, 'Stop'].concat(b.key === 'save' ? ['Save', 'Cancel'] : b.key === 'room' ? ['Make room', 'Move back'] : []).map((v) => this.wide(v, 16)))), pad = Math.min(24, (w - 8 - words.reduce((a, b) => a + b, 0)) / all.length), ws = words.map((v) => v + pad), sum = ws.reduce((a, b) => a + b, 0);
        let kx = x + (w - sum) / 2;
        this.cv.fillRect(kx, 327, sum, 1, LINE);
        all.forEach((b, i) => {
            const id = b.key + '-' + who;
            if (b.lit || this.on(id) || (this.down && this.down.id === id)) this.cv.fillRect(kx + 1, 328, ws[i] - 2, 44, '#0d3f68');
            this.t(b.label, kx + ws[i] / 2, 355.5, 16, b.off ? OFF : TEXT, { align: 'center' });
            this.tap(kx, 328, ws[i], 44, id, b.run);
            this.rows.push({ id, label: b.label, x: kx, w: ws[i], run: b.run });
            kx += ws[i];
        });
    }
    drawMain() {
        const m = this.menu, x = m.mx, w = m.cw, cv = this.cv = m.cv, c = this.c, sides = this.set.lhd ? ['driver', 'passenger'] : ['passenger', 'driver'];
        pics.load();
        if (this.saving && !c.canSave(this.saving)) this.saving = '';
        const strip = m.full || m.key === 'seats' ? 0 : STRIP, sx = x + (m.right ? 0 : strip), hw = (w - strip) / 2;
        sides.forEach((who, i) => this.half(who, sx + i * hw, hw));
        cv.fillRect(sx + hw - 0.5, 0, 1, H, LINE);
        if (!c.link.up) {
            cv.fillRect(x + w / 2 - 230, 142, 460, 92, C.field); cv.fillRect(x + w / 2 - 230, 142, 460, 2, HEAD);
            this.t('IterioDev Comfort is not running', x + w / 2, 180, 20, WARN, { align: 'center' });
            this.t('It moves the seats. Install it from the Store', x + w / 2, 212, 16, DIM, { align: 'center' });
        }
    }
    /** Seats has no list: both seats take all of it, and the controller goes round their controls. Under Options they show while one moves, with their Stop */
    page(key) {
        const c = this.c, set = this.set, main = () => this.drawMain(), rp = this.reports, easy = c.easyExit, found = ['driver', 'passenger'].filter((w) => c.axes(w).length);
        if (key === 'seats') return { own: { draw: main, turn: (d) => this.go(d), press: () => this.press() } };
        return { main: c.moving() || c.job || this.held ? main : null, rows: [
            { key: 'easy', label: 'Easy exit', about: 'Seat moves back when its door opens', box: true, on: easy, off: !c.seats, run: () => { if (c.seats) c.setEasyExit(!easy); } },
            rp && { key: 'reports', label: 'Share reports', about: 'Sends errors and usage, never who you are', box: true, on: rp.on, run: () => rp.set(!rp.on) },
            { key: 'found', label: 'Seats found', value: found.length === 2 ? 'Driver and passenger' : found.length ? 'Only the ' + found[0] : 'None yet' },
            { key: 'driver', label: 'Driver side', about: 'Which side the driver sits on', choices: [[false, 'Right'], [true, 'Left']].map((q) => ({ key: 'driver' + q[1], label: q[1], on: set.lhd === q[0], run: () => { set.lhd = q[0]; this.changed(); } })) },
            this.menu.sideRow()] };
    }
    /** before each picture: a control counts only while it is drawn. A pop-up gives way to a seat that starts to move, so that its Stop shows */
    clear() { if (this.menu.pop && (this.c.moving() || this.c.job)) this.menu.pop = null; this.points = []; this.rows = []; this.spots = []; }
    /** 1 down, 2 move, 3 up. A control under the finger takes the whole gesture: it moves until the finger lifts or slips off */
    touch(phase, x, y) {
        if (phase === 1) {
            this.miss = false; this.spot = '';
            if (this.held) { this.held = null; this.c.release('a second touch'); }
            this.down = null;
            if (this.menu.pop) return false;            // (it covers the seats)
            // the words under a seat, down to the screen's edge: the finger may roll a little before it lifts
            const b = y >= KEYS && this.rows.find((q) => x >= q.x && x < q.x + q.w);
            if (b) { if (b.label === 'Stop') b.run(); else this.down = b; return true; }        // (a stop does not wait for the finger to lift)
            const p = this.points.find((q) => Math.hypot(x - q.x, y - q.y) <= REACH);
            if (!p) {
                // beside the controls nothing happens: a missed press under Options must not hide the list, that would move them under the finger
                const m = this.menu; return this.miss = x >= m.mx && x < m.mx + m.cw && this.points.length > 0;
            }
            this.held = p; this.c.hold(p.who, p.part, p.dir);
            return true;
        }
        const d = this.down;
        if (d) {
            const off = x < d.x - ROLL || x > d.x + d.w + ROLL || y < KEYS - ROLL;
            if (off || phase === 3) this.down = null;
            if (off || phase !== 3) return true;
            // it became another button meanwhile: not that one
            const b = this.rows.find((q) => q.id === d.id);
            if (b && b.label === d.label) b.run();
            return true;
        }
        const h = this.held;
        if (h && (phase === 3 || Math.hypot(x - h.x, y - h.y) > SLIP)) { this.held = null; this.c.release(phase === 3 ? 'let go' : 'the finger slipped off'); }
        return !!h || this.miss;
    }
}
module.exports = { View, POINTS };
