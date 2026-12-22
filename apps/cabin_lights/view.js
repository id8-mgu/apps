'use strict';
/**
 * view.js - the app's one screen, 1440 x 382 (half of iDrive 8's pixels): the cabin with its lights, the page beside it and
 * the menu at the driver's edge. Draws the model, changes it on a touch or the controller, and calls changed().
 */
const pics = require('./pics');
const { L, NAT, BLUE, LOOKS, MODES, DEFLOOK, FX, rgb } = require('./model');
const PW = 460, MW = 142, CW = pics.W, H = pics.H;
const HIT = { pHandle: [0, 112, 98, 84], pFoot: [180, 215, 152, 95], pDash: [112, 112, 205, 44], tray: [352, 200, 118, 50], dDash: [690, 112, 60, 44], dFoot: [500, 225, 160, 90], dHandle: [742, 126, 96, 86] };
const ROOF = [[6, 6, 118, 44, 'Roof, front'], [714, 6, 118, 44, 'Roof, rear']];
const EYE = { doors: 0.4, centre: 0.25, roof: 0.4 };       // how the picture shows a lamp's level
const TEXT = '#ffffff', DIM = '#a9c4d6', HEAD = '#22a2f2', LINE = '#2b516f', HLINE = '#156cb8', FIELD = '#011e2e', KEY = '#0a2f49', RED = '#e2200f';
const SW = [['Your blue', BLUE], ['Deep blue', [225, 100, 100]], ['Violet', [268, 90, 100]], ['Pink', [325, 90, 100]], ['Red', [0, 100, 100]], ['Orange', [24, 100, 100]], ['Green', [130, 95, 90]], ['White', [210, 8, 100]]];
const AREAS = [['all', 'All'], ['dash', 'Dash'], ['centre', 'Tray'], ['doors', 'Doors'], ['feet', 'Feet'], ['roof', 'Roof']];
const LIVE = { warm: ['Warm-up', 'Lights are red until the oil is warm'], rev: ['Rev glow', 'Lights turn red as the revs climb'], redline: ['Redline glow', 'Lights flash red at the redline'],
    boost: ['Boost glow', 'Lights get brighter as boost builds'], sport: ['Sport pulse', 'Lights flash red when you switch to Sport'], turn: ['Indicators', 'Glows amber when indicators are on'],
    hazard: ['Hazard lights', 'Lights turn red when hazards are on'], door: ['Open door', 'Light turns red when door is open'], seats: ['Heated seats', 'Red when heating comes on, blue for cooling'] };
const OPT = { welcome: ['Welcome sweep', 'Lights come on one by one at unlock'], night: ['Dimmer at night', 'Dims the lights when it is dark outside'], dayoff: ['Off by day', 'Lights stay off while it is light outside'] };
const KEYS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM<', '1234567890', ' '];
const hex2 = (v) => ('0' + Math.max(0, Math.min(255, Math.round(v))).toString(16)).slice(-2);
const css = (c) => '#' + c.map(hex2).join('');
const part = (h, a, b) => [1, 3, 5].map((i) => { const x = parseInt(a.substr(i, 2), 16); return x + (parseInt(b.substr(i, 2), 16) - x) * h; });
const ramp = (mid) => [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => { const f = i / 8; return css(f < mid ? part(f / mid, '#1a70bf', '#0d3f68') : part((f - mid) / (1 - mid), '#0d3f68', '#0b3757')); });
const ROWLIT = ramp(0.65), TABLIT = ramp(0.85);
const HUES = ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff', '#ff0000'];

/* line icons in a 28 (26 for the dropper) unit box */
const bez = (a, b, c, d) => { const o = []; for (let i = 0; i <= 8; i++) { const t = i / 8, u = 1 - t; o.push([0, 1].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k])); } return o; };
const bow = (x, y, r, a0, a1) => { const o = []; for (let i = 0; i <= 18; i++) { const a = (a0 + (a1 - a0) * i / 18) * Math.PI / 180; o.push([x + r * Math.cos(a), y + r * Math.sin(a)]); } return o; };
const box = (x, y, w) => [[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]];
const ICON = {
    colour: [bez([14, 3], [9, 10], [6, 13], [6, 17]).concat(bow(14, 17, 8, 180, 0), bez([22, 17], [22, 13], [19, 10], [14, 3]))],
    looks: [box(4, 4, 8), box(16, 4, 8), box(4, 16, 8), box(16, 16, 8)],
    modes: [bow(14, 16.42, 11, 155.4, 384.6), [[14, 18], [19, 10]]],
    live: [[[2, 15], [7, 15], [10, 6], [16, 23], [20, 11], [22, 15], [26, 15]]],
    options: [[[3, 8], [11, 8]], [[17, 8], [25, 8]], [[3, 20], [7, 20]], [[13, 20], [25, 20]], box(11, 5, 6), box(7, 17, 6)],
    dropper: [[[13, 7], [19, 13]], [[15, 9], [5.5, 18.5], [4, 22], [7.5, 20.5], [17, 11]], [[16, 6], [18.2, 3.8]].concat(bow(20.2, 5.8, 2.83, 225, 405), [[20, 10]])],
};
const MENU = [['colour', 'Colour'], ['looks', 'Looks'], ['modes', 'Drive Modes'], ['live', 'Reactive'], ['options', 'Options']];

class View {
    /** o: { model, changed(), conflict() -> null | 'Ambient Config', recheck() -> Promise, status() -> '' | why the lights cannot be set, onOff(), writeMs() } */
    constructor(o) {
        this.o = o; this.m = o.model;
        this.cur = {}; this.lastLive = 'warm'; this.lastOpt = 'off'; this.sel = 'all'; this.popState = '';
        this.open('colour');
    }
    open(page) {
        this.leaveRoof();
        this.page = page; this.fx = this.naming = this.resetting = this.startPick = this.drop = false; this.name = ''; this.y = 0; this.max = 0; this.drag = null;
        this.m.preview = ''; this.pickFor = '';
    }
    changed() { this.o.changed(); }
    picked() { const s = this.sel; return L.filter((l) => s === 'all' || l.g === s || l.id === s); }
    ref() { const p = this.picked(); return this.m.s.z[(p.find((l) => l.g === 'dash') || p[0]).id]; }
    /** i: 0 colour, 1 strength, 2 brightness; -1: v is a [colour, strength] */
    paint(i, v) {
        const s = this.m.s;
        this.picked().forEach((l) => { const c = s.z[l.id].slice(); if (i >= 0) c[i] = v; else { c[0] = v[0]; c[1] = v[1]; if (!c[2]) c[2] = NAT[l.g]; } s.z[l.id] = c; });
        Object.assign(s, { look: '', off: false, byMode: false });
        this.changed();
    }
    tapLight(id) {
        if (this.drop && this.page === 'colour') { this.paint(-1, this.m.s.z[id]); this.drop = false; return; }
        const same = this.page === 'colour' && this.sel === id;
        this.open('colour'); this.sel = same ? 'all' : id;
    }
    type(ch) { const n = this.name; this.name = ch === '<' ? n.slice(0, -1) : (n + (n && !/ $/.test(n) ? ch.toLowerCase() : ch)).slice(0, 18); }
    save(name) { this.m.save(name, Date.now()); this.naming = false; this.name = ''; this.changed(); }

    /* ---------- drawing ---------- */
    t(s, x, y, size, c, o) { return this.cv.text(s, x, y, size, c, Object.assign({ literal: true }, o)); }
    /** as t(), cut to fit w */
    fit(s, x, y, size, c, w, o) { const cv = this.cv; s = String(s); if (cv.textWidth(s, size, { literal: true }) > w) { while (s.length > 1 && cv.textWidth(s + '...', size, { literal: true }) > w) s = s.slice(0, -1); s += '...'; } return this.t(s, x, y, size, c, o); }
    wrap(s, x, y, size, c, w, lh) {
        let l = '';
        s.split(' ').forEach((k) => { const n = l ? l + ' ' + k : k; if (l && this.cv.textWidth(n, size, { literal: true }) > w) { this.t(l, x, y, size, c); y += lh; l = k; } else l = n; });
        if (l) { this.t(l, x, y, size, c); y += lh; }
        return y;
    }
    icon(name, x, y, k, c) { ICON[name].forEach((p) => this.cv.polyline(p.map((q) => [x + q[0] * k, y + q[1] * k]), 1.8 * k, c)); }
    /** > (or < with d = -1), its middle at x, y */
    chev(x, y, k, c, w, d) { d = d || 1; this.cv.polyline([[x - 2 * k * d, y - 4.5 * k], [x + 2 * k * d, y], [x - 2 * k * d, y + 4.5 * k]], w, c); }
    /** iDrive 8's lit shape: blue, fading to the right, ending in a slant s wide */
    lit(x, y, w, h, s, stops) { this.cv.rampRect(x, y, w - s, h, 0, stops, x, w); this.cv.fill([[x + w - s, y], [x + w, y], [x + w - s, y + h]], stops[8]); }
    tap(x, y, w, h, key, run) { this.cv.target(x, y, w, h, run, key, 2); }

    shown(l) {
        const c = this.cur[l.id], m = Math.max(c[0], c[1], c[2]);
        if (m < 2) return [0, 0, 0];
        const a = Math.pow(m / 255, EYE[l.g] || 0.7);
        return c.map((v) => v / m * a);
    }
    drawCabin(x0) {
        const cv = this.cv, s = this.m.s, now = Date.now(), ms = this.o.writeMs();
        const mir = (b) => x0 + (s.lhd ? CW - b[0] - b[2] : b[0]);
        cv.fillRect(x0, 0, CW, H, '#04060a');
        pics.cabin(cv, x0);
        L.forEach((l) => {
            const b = this.m.target(l, now, ms, false) || [0, 0, 0], a = this.cur[l.id] || b;
            this.cur[l.id] = a.map((v, i) => (Math.abs(b[i] - v) < 1 ? b[i] : v + (b[i] - v) * 0.3));
            pics.glow(cv, x0, l.id, this.shown(l));
        });
        const roof = L.find((l) => l.g === 'roof'), rc = this.shown(roof), rm = Math.max(rc[0], rc[1], rc[2]);
        const dot = rm ? css(rc.map((v) => v / rm * 255)) + hex2(rm * 255) : '#00000000', soft = rm ? css(rc.map((v) => v / rm * 255)) + hex2(rm * 60) : '#00000000';
        ROOF.forEach((r) => {
            const x = x0 + r[0];
            cv.fillRect(x, r[1], r[2], r[3], '#04060ab0'); cv.strokeRoundRect(x, r[1], r[2], r[3], 0, 1, '#55758c');
            cv.circle(x + 18, r[1] + 22, 11, soft); cv.circle(x + 18, r[1] + 22, 8.5, soft); cv.circle(x + 18, r[1] + 22, 6, dot);
            this.t(r[4], x + 34, r[1] + 27.5, 16, TEXT);
        });
        const name = this.o.conflict(), why = this.o.status(), mid = x0 + CW / 2;
        if (!name) this.popState = '';
        const pop = !!name && !s.off && this.popState !== 'closed';
        const cap = this.drop ? 'Tap the light to copy the colour from' : s.off || !why ? 'Tap a light to colour it' : why;
        [[0.8, 1.2], [-0.6, 0.8]].forEach((d) => this.t(cap, mid + d[0], 31 + d[1], 17, '#000000c0', { align: 'center' }));
        this.t(cap, mid, 31, 17, why && !s.off && !this.drop ? '#ffd200' : TEXT, { align: 'center' });
        const ring = (b) => cv.strokeRoundRect(b[0] + 1, b[1] + 1, b[2] - 2, b[3] - 2, 0, 2, '#ffffffb0');
        if (this.page === 'colour' && !pop) {
            if (HIT[this.sel]) { const h = HIT[this.sel]; ring([mir(h), h[1], h[2], h[3]]); }
            if (this.sel === roof.id) ROOF.forEach((r) => ring([x0 + r[0], r[1], r[2], r[3]]));
        }
        if (pop) { this.drawPop(x0, name); return; }
        L.forEach((l) => { const h = HIT[l.id]; if (h) this.tap(mir(h), h[1], h[2], h[3], 'light-' + l.id, () => this.tapLight(l.id)); });
        ROOF.forEach((r, i) => this.tap(x0 + r[0], r[1], r[2], r[3], 'roof' + i, () => this.tapLight(roof.id)));
    }
    drawPop(x0, name) {
        const cv = this.cv, x = x0 + 129, y = 82, w = 580, h = 178, busy = this.popState === 'busy';
        cv.fillRect(x - 6, y - 4, w + 12, h + 12, '#00000070');
        cv.fillRect(x, y, w, h, '#052337'); cv.strokeRoundRect(x, y, w, h, 0, 1, LINE); cv.fillRect(x, y, w, 2, HEAD);
        this.t('Another app is changing your lights', x + 22, y + 36, 22, TEXT);
        const ctl = this.o.comfortOn && this.o.comfortOn();
        this.wrap(busy ? (ctl ? 'Turning them off...' : 'Checking the lights...') : ctl ? 'IterioDev Comfort is still setting colours for its Ambient Light app, even if you removed that app.' : name + (this.popState === 'still' ? ' is still changing them.' : ' is setting its own colours.') + ' Turn off its colours first, then press Check again.', x + 22, y + 68, 18, '#c6d8e4', w - 44, 24);
        const by = y + h - 64, bw = (w - 54) / 2;
        cv.fillRect(x + 22, by + 45, bw, 1, LINE); this.t('Close', x + 22 + bw / 2, by + 29, 18, TEXT, { align: 'center' });
        this.lit(x + 32 + bw, by, bw, 46, 14, TABLIT); this.t(ctl ? 'Turn them off' : 'Check again', x + 32 + bw * 1.5, by + 29, 18, TEXT, { align: 'center' });
        this.tap(x + 22, by, bw, 46, 'pop-close', () => { this.popState = 'closed'; });
        if (!busy) this.tap(x + 32 + bw, by, bw, 46, 'pop-check', () => {
            this.popState = 'busy';
            if (ctl) return this.o.comfortOff().catch(() => {}).then(() => new Promise((r) => setTimeout(r, 6000))).then(() => { if (this.popState === 'busy') this.popState = ''; });
            return this.o.recheck().then((on) => { this.popState = on ? 'still' : ''; }); });
        this.tap(x, y, w, h, 'pop-none', () => {});
    }
    drawMenu(x) {
        const cv = this.cv, h = H / 5;
        cv.gradientRect(x, 0, MW, H, [[0, '#060c13'], [0.45, '#091018'], [1, '#060b12']]);
        MENU.forEach((m, i) => {
            const c = this.page === m[0] ? HEAD : TEXT, y = i * h;
            this.icon(m[0], x + MW / 2 - 14, y + 11, 1, c);
            this.t(m[1], x + MW / 2, y + 59, 16, c, { align: 'center' });
            this.tap(x, y, MW, h, 'menu-' + m[0], () => this.open(m[0]));
        });
    }
    head(parts, back) {
        const cv = this.cv, x = this.px;
        cv.fillRect(x + 15, 39, PW - 30, 1, HLINE);
        let tx = x + 30;
        if (back) { this.chev(x + 37, 20, 2, RED, 2.6, -1); tx = x + 59; this.tap(x + 15, 0, 60, 39, 'back', () => this.back()); }
        parts.forEach((p, i) => { if (i) { this.chev(tx + 13, 20.5, 0.85, HEAD, 1.5); tx += 26; } tx += this.fit(p, tx, 26.5, 18, HEAD, x + PW - 20 - tx); });
    }
    back() {
        if (this.naming) { this.naming = false; this.name = ''; } else if (this.fx) this.fx = false; else if (this.pickFor) { this.pickFor = this.m.preview = ''; } else { this.resetting = this.startPick = false; this.leaveRoof(); }
        this.y = 0;
    }
    tabs(list, y) {
        const cv = this.cv, x = this.px + 15, w = PW - 30, ws = list.map((a) => cv.textWidth(a.label, 18, { literal: true })), room = (w - ws.reduce((a, b) => a + b, 0)) / list.length;
        cv.fillRect(x, y + 44, w, 1, LINE);
        let tx = x;
        list.forEach((a, i) => {
            const tw = ws[i] + room;
            if (a.on) this.lit(tx, y, tw, 44, 14, TABLIT);
            this.t(a.label, tx + tw / 2, y + 28, 18, a.on ? TEXT : '#c6d8e4', { align: 'center' });
            this.tap(tx, y, tw, 44, 'tab-' + a.key, a.run);
            tx += tw;
        });
    }
    /** o: { key, label, y, v, max, stops | fill, note, set(v), step } */
    slider(o) {
        const cv = this.cv, x = this.px + 140, w = PW - 160 - (o.note !== undefined ? (o.noteW || 52) + 10 : 0), y = o.y + 22, f = o.v / o.max;
        this.t(o.label, this.px + 30, y + 6.5, 19, TEXT);
        if (o.stops) cv.rampRect(x, y - 4, w, 8, 0, o.stops); else { cv.fillRect(x, y - 4, w, 8, LINE); cv.fillRect(x, y - 4, w * f, 8, HEAD); }
        cv.roundRect(x + (w - 14) * f, y - 14, 14, 28, 2, '#ffffff');
        if (o.note !== undefined) this.t(o.note, this.px + PW - 20, y + 6, 17, TEXT, { align: 'right' });
        this.sliders.push({ x: x - 12, y: o.y, w: w + 24, h: 44, at: (px) => o.set(Math.round(Math.max(0, Math.min(1, (px - x - 7) / (w - 14))) * o.max)) });
        // (the controller cannot drag: each press is a step up, from the top back to the bottom)
        this.tap(x - 6, o.y, w + 12, 44, 'slide-' + o.key, () => o.set(o.v >= o.max ? 0 : Math.min(o.max, o.v + o.step)));
    }
    /** a row that does something: label, note, > */
    action(y, label, note, key, run, more) {
        const cv = this.cv, x = this.px;
        cv.fillRect(x + 15, y, PW - 30, 1, LINE);
        this.t(label, x + 30, y + 29.5, 19, TEXT);
        if (more) this.chev(x + PW - 40, y + 23.5, 0.85, DIM, 1.5);
        if (note) this.t(note, x + PW - 54, y + 29, 16, DIM, { align: 'right' });
        if (run) this.tap(x + 15, y + 1, PW - 30, 45, key, run);
    }
    drawColour() {
        const s = this.m.s, cv = this.cv, x = this.px, one = L.find((l) => l.id === this.sel), p = this.picked(), r = this.ref(), same = (i) => p.every((l) => s.z[l.id][i] === r[i]);
        this.head(['Colour', one ? one.name : AREAS.find((a) => a[0] === this.sel)[1]]);
        this.tabs(AREAS.map((a) => ({ key: a[0], label: a[1], on: this.sel === a[0], run: () => { this.sel = a[0]; } })), 40);
        const gap = 6, w = (PW - 40 - 8 * gap) / 9, y = 95;
        SW.forEach((q, i) => {
            const sx = x + 20 + i * (w + gap), c = q[1];
            cv.fillRect(sx, y, w, 44, css(rgb(c[0], c[1], c[2])));
            if (c[0] === r[0] && c[1] === r[1] && same(0) && same(1)) { cv.strokeRoundRect(sx + 4, y + 4, w - 8, 36, 0, 2, '#000000'); cv.strokeRoundRect(sx + 1.5, y + 1.5, w - 3, 41, 0, 3, '#ffffff'); }
            this.tap(sx, y, w, 44, 'sw' + i, () => { this.drop = false; this.paint(-1, c); });
        });
        const dx = x + 20 + 8 * (w + gap);
        cv.fillRect(dx, y, w, 44, this.drop ? '#1a70bf' : FIELD); cv.strokeRoundRect(dx + 0.5, y + 0.5, w - 1, 43, 0, 1, this.drop ? '#ffffff' : '#55758c');
        this.icon('dropper', dx + w / 2 - 13, y + 9, 1, TEXT);
        this.tap(dx, y, w, 44, 'dropper', () => { this.drop = !this.drop; });
        this.slider({ key: 'hue', label: 'Colour', y: 143, v: r[0], max: 359, stops: HUES, step: 15, set: (v) => this.paint(0, v) });
        this.slider({ key: 'sat', label: 'Strength', y: 187, v: r[1], max: 100, stops: ['#ffffff', css(rgb(r[0], 100, 100))], step: 10, set: (v) => this.paint(1, v) });
        this.slider({ key: 'bri', label: 'Brightness', y: 231, v: r[2], max: 100, note: same(2) ? r[2] + '%' : 'Mixed', step: 10, set: (v) => this.paint(2, v) });
        const own = s.mine.find((m) => m.id === s.look);
        this.action(280, 'Effect', FX[s.anim][0], 'effect', () => { this.fx = true; this.drop = false; }, true);
        if (own) this.action(327, 'Saved as ' + own.label, '', 'saved'); else this.action(327, 'Save as a look', '', 'save', () => { this.naming = true; this.drop = false; this.name = ''; }, true);
    }
    drawFx() {
        const s = this.m.s, cv = this.cv, x = this.px, set = (o) => { Object.assign(s, { look: '' }, o); this.changed(); };
        this.head(['Colour', 'Effect'], true);
        this.tabs(Object.keys(FX).map((k) => ({ key: k, label: FX[k][0], on: s.anim === k, run: () => set({ anim: k, off: false }) })), 40);
        const y = this.wrap(FX[s.anim][1], x + 30, 116, 18, TEXT, PW - 60, 23.5) - 6;
        if (s.anim === 'solid') return;
        this.slider({ key: 'speed', label: 'Speed', y, v: s.speed, max: 100, noteW: 62, note: s.speed < 34 ? 'Slow' : s.speed > 66 ? 'Fast' : 'Normal', step: 10, set: (v) => set({ speed: v }) });
        if (s.anim !== 'fade') return;
        const w = this.t('Fades to', x + 30, y + 72, 18, HEAD);
        cv.fillRect(x + 42 + w, y + 58, 34, 16, css(rgb(s.to[0], s.to[1], 100))); cv.fillRect(x + 15, y + 82, PW - 30, 1, HLINE);
        this.slider({ key: 'tohue', label: 'Colour', y: y + 87, v: s.to[0], max: 359, stops: HUES, step: 15, set: (v) => set({ to: [v, s.to[1], 100] }) });
        this.slider({ key: 'tosat', label: 'Strength', y: y + 131, v: s.to[1], max: 100, stops: ['#ffffff', css(rgb(s.to[0], 100, 100))], step: 10, set: (v) => set({ to: [s.to[0], v, 100] }) });
    }
    drawNaming() {
        const cv = this.cv, x = this.px;
        this.head(['Colour', 'Save as a look'], true);
        cv.fillRect(x + 20, 50, PW - 40, 46, FIELD); cv.strokeRoundRect(x + 20.5, 50.5, PW - 41, 45, 0, 1, HLINE);
        const w = this.name ? this.t(this.name, x + 33, 80, 20, TEXT) : 0;
        if (!this.name) this.t('My look ' + (this.m.s.count + 1), x + 36, 80, 20, '#718899');
        if (Date.now() % 1000 < 550) cv.fillRect(x + 34 + w, 61, 1.5, 24, '#ffffff');
        KEYS.forEach((k, r) => {
            const ws = k.split('').map((ch) => (ch === ' ' ? 250 : ch === '<' ? 58 : 38)), all = ws.reduce((a, b) => a + b, 0) + 4 * (ws.length - 1), y = 101 + r * 43;
            let kx = x + (PW - all) / 2;
            k.split('').forEach((ch, i) => {
                cv.fillRect(kx, y, ws[i], 38, KEY);
                if (ch === '<') { const bx = kx + 29, by = y + 19; cv.polyline([[bx - 13, by], [bx - 6, by - 8], [bx + 12, by - 8], [bx + 12, by + 8], [bx - 6, by + 8], [bx - 13, by]], 1.5, TEXT); cv.line(bx - 1, by - 3.5, bx + 6, by + 3.5, 1.5, TEXT); cv.line(bx - 1, by + 3.5, bx + 6, by - 3.5, 1.5, TEXT); } else this.t(ch === ' ' ? 'Space' : ch, kx + ws[i] / 2, y + 26, 19, TEXT, { align: 'center' });
                this.tap(kx, y, ws[i], 38, 'key' + ch, () => this.type(ch));
                kx += ws[i] + 4;
            });
        });
        const bw = (PW - 56) / 3;
        [['Cancel', () => this.back()], ['Skip', () => this.save('')], ['Save', () => this.save(this.name)]].forEach((b, i) => {
            const bx = x + 20 + i * (bw + 8), y = 324;
            if (i === 2) this.lit(bx, y, bw, 44, 14, TABLIT); else cv.fillRect(bx, y + 43, bw, 1, LINE);
            this.t(b[0], bx + bw / 2, y + 28, 17, TEXT, { align: 'center' });
            this.tap(bx, y, bw, 44, 'name-' + b[0], b[1]);
        });
    }
    /** rows: { key, label, about, note, more, on, lit, box, run }; hint under them */
    list(rows, hint) {
        const cv = this.cv, x = this.px, top = 40, vis = hint ? 276 : 338, all = rows.length * 60;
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
            if (r.about) { this.fit(r.label, tx, y + 26.5, 19, TEXT, w); this.fit(r.about, tx, y + 47, 16, DIM, w); } else this.fit(r.label, tx, y + 36.5, 19, TEXT, w);
            if (r.more) this.chev(x + PW - 40, y + 30, 0.85, DIM, 1.5);
            if (r.note) this.t(r.note, x + PW - 36 - (r.more ? 20 : 0), y + 35.5, 16, DIM, { align: 'right' });
            const a = Math.max(top, y), b = Math.min(top + vis, y + 60);
            if (b - a > 12) this.tap(x, a, PW - 10, b - a, 'row-' + r.key, r.run);
        });
        cv.noclip();
        if (this.max) {
            const bh = Math.max(40, vis * vis / all), bar = { x: x + PW - 7, y: top + (vis - bh) * this.y / this.max, w: 3, h: bh };
            cv.fillRect(bar.x, top, 3, vis, '#5c6f7d60'); cv.fillRect(bar.x, bar.y, 3, bh, '#ffffff');
            cv.scroll = { y: top, bar };
        }
        if (hint) this.wrap(hint, x + 30, top + vis + 22, 16, DIM, PW - 50, 20);
    }
    drawLooks() {
        const m = this.m, s = m.s, own = s.mine.find((q) => q.id === s.look), did = (fn) => () => { fn(); this.changed(); };
        if (this.resetting) {
            this.head(['Looks', 'Reset'], true);
            this.list([{ key: 'yes', label: 'Yes, delete them', about: s.mine.length === 1 ? '1 look' : s.mine.length + ' looks', run: did(() => { m.forget(); this.resetting = false; }) }, { key: 'no', label: 'No, keep them', run: () => { this.resetting = false; } }],
                'Delete all your saved looks? This cannot be undone. Drive modes that used them go back to their first setting.');
            return;
        }
        this.head(['Looks']);
        const rows = m.looks().map((q) => { const on = !s.off && !s.byMode && s.look === q.id; return { key: q.id, label: q.label, about: q.note, box: true, on, lit: on, run: did(() => m.put(q)) }; });
        if (own) rows.push({ key: 'remove', label: 'Remove ' + own.label, about: 'Deletes this look only', run: did(() => m.forget(own.id)) });
        if (s.mine.length) rows.push({ key: 'reset', label: 'Reset saved looks', about: 'Deletes all ' + s.mine.length, run: () => { this.resetting = true; this.y = 0; } });
        this.list(rows, own ? own.label + ' is on. Changing a colour starts a new look.' : 'To add your own, set the colours on the Colour page and press Save as a look.');
    }
    drawModes() {
        const m = this.m, s = m.s, did = (fn) => () => { fn(); this.changed(); };
        if (this.pickFor) {
            const k = this.pickFor, give = (id) => did(() => { s.modeLook[k] = id; }), now = s.modeLook[k];
            this.head(['Drive Modes', MODES.find((q) => q[0] === k)[1]], true);
            this.list(m.looks().map((q) => ({ key: q.id, label: q.label, about: q.note, box: true, on: now === q.id, lit: now === q.id, run: give(q.id) })).concat([{ key: 'none', label: 'Not used', about: 'Keeps your own colours', box: true, on: !now, lit: !now, run: give('') }]),
                s.mine.length ? 'Tap a look to preview it on the lights. Looks you saved are at the top.' : 'Tap a look to preview it on the lights. Looks you save on the Colour page will show up here too.');
            return;
        }
        this.head(['Drive Modes']);
        this.list([{ key: 'bymode', label: 'Change with the drive mode', about: 'Each mode below has its own look', box: true, on: s.byMode, run: did(() => { s.byMode = !s.byMode; s.off = false; }) }].concat(MODES.map((q) => {
            const k = q[0], w = m.find(s.modeLook[k]), now = s.byMode && !!w && m.lead() === k;
            return { key: k, label: q[1], about: w ? w.label : 'Not used', lit: now, note: now ? 'On now' : '', more: true, run: did(() => { s.byMode = true; s.off = false; this.pickFor = m.preview = k; this.y = 0; }) };
        })), 'If two modes are on together, the one higher up this list is used.');
    }
    drawLive() {
        const s = this.m.s;
        this.head(['Reactive']);
        this.list(Object.keys(LIVE).map((k) => { const o = k in s.live ? s.live : s.al; return { key: k, label: LIVE[k][0], about: LIVE[k][1], box: true, on: o[k], lit: this.lastLive === k, run: () => { o[k] = !o[k]; this.lastLive = k; this.changed(); } }; }));
    }
    leaveRoof() { if (this.roofPage) { this.roofPage = false; this.o.driver.roofStop(); } }
    drawRoof() {
        const d = this.o.driver, t = d.test && !d.test.stop ? d.test : null, go = (label, about) => ({ key: 'roofgo', label, about, run: () => { d.roofStart(); } });
        this.head(['Options', 'Find the roof light'], true);
        if (!t) { this.list([go('Start', 'Takes a minute or two')], 'Do this parked, in the dark. Some lights turn green, and you say if the roof is one of them.'); return; }
        if (t.stage === 'busy') { this.list([{ key: 'roofwait', label: 'Changing the lights', about: 'Wait a moment' }], 'Look up at the roof, front and back.'); return; }
        if (t.stage === 'ask') {
            this.list([{ key: 'roofyes', label: 'Yes', about: 'The roof is green', run: () => d.roofAnswer(true) }, { key: 'roofno', label: 'No', about: 'The roof is not green', run: () => d.roofAnswer(false) }],
                'Question ' + t.n + '. Is the roof green, front or back? Other lights may be green too.');
            return;
        }
        const R = { found: ['Roof light found', 'Roof now changes with your colours'], together: ['Roof light not separate', 'It only changes with all the lights together'],
            none: ['Roof light not found', 'This app cannot reach it'], error: ['Not finished', 'The lights did not answer'] }[t.result];
        this.list([{ key: 'roofdone', label: R[0], about: R[1] }, go('Try again', 'Starts from the first question')]);
    }
    drawOptions() {
        if (this.roofPage) { this.drawRoof(); return; }
        const m = this.m, s = m.s, run = (k, fn) => () => { this.lastOpt = k; fn(); this.changed(); };
        if (this.startPick) {
            this.head(['Options', 'Start with'], true);
            const row = (id, label, about) => ({ key: id || 'last', label, about, box: true, on: s.startWith === id, lit: s.startWith === id, run: run('start', () => { s.startWith = id; }) });
            this.list([row('', 'Last used', 'Keeps the colours from your last drive')].concat(m.looks().map((q) => row(q.id, q.label, q.note))), 'The lights change to this every time the car starts.');
            return;
        }
        this.head(['Options']);
        const al = (k) => ({ key: k, label: OPT[k][0], about: OPT[k][1], box: true, on: s.al[k], run: run(k, () => { s.al[k] = !s.al[k]; if (k === 'welcome' && s.al[k]) m.welcome = Date.now(); }) });
        this.list([{ key: 'off', label: 'Cabin lighting', about: s.off ? "BMW's own lighting is on" : 'This app sets your lights', note: s.off ? 'Off' : 'On', box: true, on: !s.off, run: run('off', () => { s.off = !s.off; }) },
            al('welcome'), { key: 'white', label: 'White footwells', about: 'Footwells turn white when door is open', box: true, on: s.white, run: run('white', () => { s.white = !s.white; }) }, al('night'), al('dayoff'),
            { key: 'start', label: 'Start with', about: (m.find(s.startWith) || { label: 'Last used' }).label, more: true, run: run('start', () => { this.startPick = true; this.y = 0; }) },
            { key: 'roof', label: 'Find the roof light', about: s.roofAt ? 'Found' : 'Not found yet', more: true, run: run('roof', () => { this.roofPage = true; this.y = 0; }) },
            { key: 'side', label: 'Configuration', about: s.lhd ? 'Left-hand drive' : 'Right-hand drive', note: 'Change', run: run('side', () => { s.lhd = !s.lhd; }) }].map((r) => Object.assign(r, { lit: this.lastOpt === r.key })));
    }
    draw(cv) {
        const s = this.m.s, cx = s.lhd ? MW + PW : 0, x = this.px = s.lhd ? MW : CW;
        this.cv = cv; this.sliders = []; this.max = 0;
        pics.load(s.lhd);
        this.drawCabin(cx);
        cv.gradientRect(x, 0, PW, H, [[0, '#062c43'], [0.38, '#06283e'], [0.78, '#052033'], [1, '#041b2c']]);
        cv.quad([[x, 0], [x + 231, 0], [x + 10.4, H], [x, H]], '#02111d8c');
        this.drawMenu(s.lhd ? 0 : CW + PW);
        if (this.page === 'colour') { if (this.naming) this.drawNaming(); else if (this.fx) this.drawFx(); else this.drawColour(); } else this[{ looks: 'drawLooks', modes: 'drawModes', live: 'drawLive', options: 'drawOptions' }[this.page]]();
    }
    /** 1 down, 2 move, 3 up; true: a slider is under the finger and takes it */
    touch(phase, x, y) {
        if (phase === 1) this.drag = (this.sliders || []).find((q) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h) || null;
        const d = this.drag;
        if (d) d.at(x);
        if (phase === 3) this.drag = null;
        return !!d;
    }
    scroll(dy) { const y = Math.max(0, Math.min(this.max, this.y + dy)), moved = y !== this.y; this.y = y; return moved; }
}
module.exports = { View, HIT, SW };
