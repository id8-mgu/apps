'use strict';
/**
 * view.js - the pages: the cabin with its lights in the main view, and what is in the menu beside it. The menu itself, its
 * rows, the knob and the pop-ups are kit/menu.js, the same in all our apps. Draws the model, changes it and calls changed().
 */
const pics = require('./pics');
const { Menu, C } = require('./kit/menu');
const { L, PANELS, NAT, MODES, FX, rgb } = require('./model');
const H = 382, TOP = 31;
const HIT = { pHandle: [0, 286, 225, 138], pPanel: [0, 424, 160, 119], pFoot: [412, 524, 349, 218], pDash: [257, 286, 470, 102], centre: [807, 487, 272, 114], dDash: [1581, 286, 138, 102], dFoot: [1147, 545, 366, 206], dHandle: [1699, 318, 221, 145], dPanel: [1760, 465, 160, 124] };    // in the photo's pixels, as pics.js has them
const ALL = L.concat(PANELS), OWN = [210, 8, NAT.panel];    // OWN: where a panel's sliders start from BMW's own colours
const EYE = { doors: 0.4, centre: 0.25, panel: 0.4 };       // how the picture shows a lamp's level
// what a colour goes to. One light alone is tapped in the picture
const AREAS = [['all', 'All lights'], ['dash', 'Dash'], ['centre', 'Phone tray'], ['doors', 'Door handles'], ['feet', 'Footwells'], ['panel', 'Door panels']];
const LIVE = { warm: ['Warm-up', 'Lights are red until the oil is warm'], rev: ['Rev glow', 'Lights turn red as the revs climb'], redline: ['Redline glow', 'Lights flash red at the redline'],
    boost: ['Boost glow', 'Lights get brighter as boost builds'], sport: ['Sport pulse', 'Lights flash red when you switch to Sport'], turn: ['Indicators', 'Glows amber when indicators are on'],
    hazard: ['Hazard lights', 'Lights turn red when hazards are on'], door: ['Open door', 'Light turns red when door is open'], seats: ['Heated seats', 'Red when heating comes on, blue for cooling'] };
const OPT = { welcome: ['Welcome sweep', 'Lights come on one by one at unlock'], night: ['Dimmer at night', 'Dims the lights when it is dark outside'], dayoff: ['Off by day', 'Lights stay off while it is light outside'] };
const hex2 = (v) => ('0' + Math.max(0, Math.min(255, Math.round(v))).toString(16)).slice(-2);
const css = (c) => '#' + c.map(hex2).join('');

/* line icons in a 28 unit box */
const bez = (a, b, c, d) => { const o = []; for (let i = 0; i <= 8; i++) { const t = i / 8, u = 1 - t; o.push([0, 1].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k])); } return o; };
const bow = (x, y, r, a0, a1) => { const o = []; for (let i = 0; i <= 18; i++) { const a = (a0 + (a1 - a0) * i / 18) * Math.PI / 180; o.push([x + r * Math.cos(a), y + r * Math.sin(a)]); } return o; };
const box = (x, y, w) => [[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]];
const ICON = {
    colour: [bez([14, 3], [9, 10], [6, 13], [6, 17]).concat(bow(14, 17, 8, 180, 0), bez([22, 17], [22, 13], [19, 10], [14, 3]))],
    looks: [box(4, 4, 8), box(16, 4, 8), box(4, 16, 8), box(16, 16, 8)],
    modes: [bow(14, 16.42, 11, 155.4, 384.6), [[14, 18], [19, 10]]],
    live: [[[2, 15], [7, 15], [10, 6], [16, 23], [20, 11], [22, 15], [26, 15]]],
    options: [[[3, 8], [11, 8]], [[17, 8], [25, 8]], [[3, 20], [7, 20]], [[13, 20], [25, 20]], box(11, 5, 6), box(7, 17, 6)],
};
const MENU = [
    { key: 'colour', name: 'Colour', oem: ['AmbientLight', 'InteriorLighting'], icon: ICON.colour }, { key: 'looks', name: 'Looks', oem: ['BurstMode'], icon: ICON.looks },
    { key: 'modes', name: 'Drive Modes', oem: ['MMODE', 'DriveSettings'], icon: ICON.modes }, { key: 'live', name: 'Reactive', oem: ['Motordynamic'], icon: ICON.live }, { key: 'options', name: 'Options', oem: ['Settings', 'MyVehicleSettings'], icon: ICON.options },
];

class View {
    /** o: { model, changed(), conflict() -> null | the other app, comfortOn(), comfortOff(), recheck() -> Promise, status() -> '' | why the lights cannot be set, reports, writeMs() } */
    constructor(o) {
        this.o = o; this.m = o.model; this.cur = {}; this.sel = 'all'; this.popState = ''; this.asked = null; this.pick = '';
        const s = () => this.m.s;
        this.menu = new Menu({ items: MENU, page: (key) => this.page(key), side: { get: () => s().menuRight, set: (v) => { s().menuRight = v; this.changed(); } } });
    }
    changed() { this.o.changed(); }
    picked() { const s = this.sel; return s === 'all' ? L : ALL.filter((l) => l.g === s || l.id === s); }
    /** the owner's colour of a light; null: a door panel in BMW's own */
    get(l) { const s = this.m.s; return l.g === 'panel' ? s.panel[l.side] : s.z[l.id]; }
    put(l, c) { const s = this.m.s; if (l.g === 'panel') s.panel[l.side] = c; else s.z[l.id] = c; }
    ref() { const p = this.picked(); return this.get(p.find((l) => l.g === 'dash') || p[0]) || OWN; }
    /** i: 0 colour, 1 strength, 2 brightness; -1: v is a [colour, strength] */
    paint(i, v) {
        const s = this.m.s, p = this.picked();
        p.forEach((l) => { const c = (this.get(l) || OWN).slice(); if (i >= 0) c[i] = v; else { c[0] = v[0]; c[1] = v[1]; if (!c[2]) c[2] = NAT[l.g]; } this.put(l, c); });
        Object.assign(s, { look: '', off: false, byMode: false });
        this.changed();
    }
    /** a light tapped in the picture: its colour is copied, or it is the one to colour (tapped again: all of them) */
    tapLight(id) {
        const now = this.menu.key, l = ALL.find((q) => q.id === id || q.g === id);
        if (now === 'copy') { this.copy(l); return; }
        this.sel = now === 'colour' && !this.menu.full && this.sel === id ? 'all' : id;
        this.menu.open('colour');
    }
    copy(l) { const c = this.get(l); if (c) { this.paint(-1, c); this.menu.open('colour'); } }

    /** before each picture and when the app goes: the preview of a drive mode's look, and the question about another app */
    before() {
        const menu = this.menu, m = this.m;
        if (menu.key !== 'modes') this.pick = '';
        else if (menu.drop) this.pick = menu.drop;
        else { const e = menu.rows[menu.foc]; if (this.pick && e && e.r.key !== this.pick) this.pick = ''; }
        m.preview = this.pick;
        this.conflict();
    }
    /** the app is not in front any more */
    gone() { this.m.preview = this.pick = ''; this.menu.drop = null; this.asked = null; }
    conflict() {
        const o = this.o, menu = this.menu, name = o.conflict();
        if (!name) this.popState = '';
        if (this.asked && menu.pop !== this.asked) { this.asked = null; if (this.popState !== 'busy') this.popState = 'closed'; }
        const want = !!name && !this.m.s.off && this.popState !== 'closed' && this.popState !== 'busy';
        if (this.asked && !want) { menu.pop = this.asked = null; }
        if (!want || menu.pop) return;
        const ctl = o.comfortOn && o.comfortOn();
        menu.ask({ title: 'Another app is changing your lights', yes: ctl ? 'Turn them off' : 'Check again', run: () => this.recheck(ctl),
            text: ctl ? 'IterioDev Comfort is still setting colours for its Ambient Light app, even if you removed that app.' : name + (this.popState === 'still' ? ' is still changing them.' : ' is setting its own colours.') + ' Turn off its colours first, then press Check again.' });
        this.asked = menu.pop;
    }
    recheck(ctl) {
        this.popState = 'busy'; this.menu.say(ctl ? 'Turning them off...' : 'Checking the lights...');
        if (ctl) return this.o.comfortOff().catch(() => {}).then(() => new Promise((r) => setTimeout(r, 6000))).then(() => { if (this.popState === 'busy') this.popState = ''; });
        return this.o.recheck().then((on) => { this.popState = on ? 'still' : ''; });
    }

    /* ---------- the picture ---------- */
    shown(l) {
        const c = this.cur[l.id], m = Math.max(c[0], c[1], c[2]);
        if (m < 2) return [0, 0, 0];
        const a = Math.pow(m / 255, EYE[l.g] || 0.7);
        return c.map((v) => v / m * a);
    }
    cabin() {
        const menu = this.menu, cv = menu.cv, x0 = menu.mx, s = this.m.s, now = Date.now(), ms = this.o.writeMs();
        pics.load(s.lhd);
        const p = pics.place(x0, menu.cw);
        cv.fillRect(x0, 0, menu.cw, H, '#04060a'); cv.clip(x0, 0, menu.cw, H);
        pics.cabin(cv, p);
        ALL.forEach((l) => {
            const t = this.m.target(l, now, ms, false), b = t || (l.g === 'panel' ? null : [0, 0, 0]), a = b && (this.cur[l.id] || b);
            this.cur[l.id] = b && a.map((v, i) => (Math.abs(b[i] - v) < 1 ? b[i] : v + (b[i] - v) * 0.3));
            if (!b) return;
            if (l.g === 'panel') pics.cover(cv, p, l.id);
            pics.glow(cv, p, l.id, this.shown(l));
        });
        // the photo's edges fade into the dark beside it when the list is hidden
        if (p.x > x0 + 1) { cv.rampRect(p.x - 1, 0, 90, H, 0, ['#04060a', '#04060a00']); cv.rampRect(p.x + p.w - 89, 0, 90, H, 0, ['#04060a00', '#04060a']); }
        cv.noclip();
        this.caption(x0 + menu.cw / 2);
        const spot = (k) => { const b = pics.at(p, HIT[k]), y = Math.max(0, b[1]); return [b[0], y, b[2], Math.min(H, b[1] + b[3]) - y]; };
        if (menu.key === 'colour' && !menu.full && !menu.pop && HIT[this.sel]) { const h = spot(this.sel); cv.strokeRoundRect(h[0] + 1, h[1] + 1, h[2] - 2, h[3] - 2, 0, 2, '#ffffffb0'); }
        // (these win over the menu's own tap on the picture, which hides the list or brings it back)
        Object.keys(HIT).forEach((k) => { const h = spot(k); menu.tap(h[0], h[1], h[2], h[3], 'light-' + k, () => this.tapLight(k)); });
    }
    /** why the lights cannot be set, and under it what the lit row does */
    caption(mid) {
        const menu = this.menu, key = menu.key, why = this.m.s.off ? '' : this.o.status();
        const say = key === 'copy' ? 'Tap the light to copy the colour from' : key === 'colour' || menu.full ? 'Tap a light to colour it' : menu.about;
        let y = TOP;
        [[why, C.warn], [say, C.text]].forEach((q) => {
            if (!q[0]) return;
            const put = (x, d, c) => menu.wrap(q[0], x, y + d, 20, c, menu.cw - 60, 26, 2, 'center');
            put(mid + 0.8, 1.2, '#000000c0'); put(mid - 0.6, 0.8, '#000000c0'); y = put(mid, 0, q[1]);
        });
    }

    /* ---------- the pages ---------- */
    page(key) {
        const pg = this[{ colour: 'colour', fx: 'effect', copy: 'copyFrom', looks: 'looks', modes: 'modes', live: 'live', options: 'options' }[key]]();
        return Object.assign({ main: () => this.cabin() }, pg);
    }
    did(fn) { return () => { fn(); this.changed(); }; }
    hue(key, label, v, set) { return { key, label, v, lo: 0, hi: 355, step: 5, colours: (f) => css(rgb(f * 355, 100, 100)), set }; }
    strength(key, h, v, set, mixed) { return { key, label: 'Strength', value: mixed ? 'Mixed' : v + '%', v, lo: 0, hi: 100, step: 5, colours: (f) => css(rgb(h, f * 100, 100)), set }; }
    colour() {
        const s = this.m.s, p = this.picked(), r = this.ref(), panel = p[0].g === 'panel', same = (i) => p.every((l) => (this.get(l) || [])[i] === r[i]), bmw = panel && p.every((l) => !this.get(l));
        const one = ALL.find((l) => l.id === this.sel), own = s.mine.find((m) => m.id === s.look), hint = 'My look ' + (s.count + 1);
        return { rows: [
            { key: 'area', label: 'Light', choices: AREAS.concat(one ? [[one.id, one.name]] : []).map((a) => ({ key: 'tab-' + a[0], label: a[1], on: this.sel === a[0], run: () => { this.sel = a[0]; } })) },
            panel && { key: 'panelown', label: "BMW's own colours", box: true, on: bmw, run: this.did(() => { p.forEach((l) => this.put(l, bmw ? OWN.slice() : null)); Object.assign(s, { look: '', off: false, byMode: false }); }) },
            this.hue('hue', 'Colour', r[0], (v) => this.paint(0, v)), this.strength('sat', r[0], r[1], (v) => this.paint(1, v), !bmw && !same(1)),
            { key: 'bri', label: 'Brightness', value: bmw ? 'BMW' : same(2) ? r[2] + '%' : 'Mixed', v: r[2], lo: 0, hi: 100, step: 5, set: (v) => this.paint(2, v) },
            { key: 'copy', label: 'Copy from another light', to: 'copy' },
            !panel && { key: 'effect', label: 'Effect', value: FX[s.anim][0], to: 'fx' },
            !panel && (own ? { key: 'saved', label: 'Saved as ' + own.label } : { key: 'save', label: 'Save as a look', run: () => this.menu.type({ title: 'Save as a look', hint, max: 18, yes: 'Save', run: this.save.bind(this) }) })] };
    }
    save(name) { this.m.save(name || '', Date.now()); this.changed(); }
    copyFrom() {
        return { title: 'Copy from', back: 'colour', top: 'colour', rows: ALL.map((l) => ({ key: 'from-' + l.id, label: l.name, value: this.get(l) ? '' : 'BMW', off: !this.get(l), run: () => this.copy(l) })) };
    }
    effect() {
        const s = this.m.s, set = (o) => { Object.assign(s, { look: '' }, o); this.changed(); }, on = s.anim !== 'solid';
        return { title: 'Effect', back: 'colour', top: 'colour', rows: [
            { key: 'anim', label: 'Effect', about: FX[s.anim][1], choices: Object.keys(FX).map((k) => ({ key: 'fx-' + k, label: FX[k][0], about: FX[k][1], on: s.anim === k, run: () => set({ anim: k, off: false }) })) },
            on && { key: 'speed', label: 'Speed', value: s.speed < 34 ? 'Slow' : s.speed > 66 ? 'Fast' : 'Normal', about: FX[s.anim][1], v: s.speed, lo: 0, hi: 100, step: 5, set: (v) => set({ speed: v }) }].concat(s.anim !== 'fade' ? [] : [
            { head: 'Fades to' }, this.hue('tohue', 'Colour', s.to[0], (v) => set({ to: [v, s.to[1], 100] })), this.strength('tosat', s.to[0], s.to[1], (v) => set({ to: [s.to[0], v, 100] }))]) };
    }
    looks() {
        const m = this.m, s = m.s, own = s.mine.find((q) => q.id === s.look);
        const rows = m.looks().map((q) => { const on = !s.off && !s.byMode && s.look === q.id; return { key: q.id, label: q.label, about: own && q.id === own.id ? 'Saved by you. Changing a colour starts a new look' : q.note, box: true, on, lit: on, run: this.did(() => m.put(q)) }; });
        rows.push({ key: 'add', label: 'Add your own', about: 'Set the colours on the Colour page, then press Save as a look', to: 'colour' });
        if (own) rows.push({ key: 'remove', label: 'Remove ' + own.label, about: 'Deletes this look only', run: this.did(() => m.forget(own.id)) });
        if (s.mine.length) rows.push({ key: 'reset', label: 'Reset saved looks', about: 'Deletes all ' + s.mine.length, run: () => this.menu.ask({ title: 'Delete all your saved looks?', text: 'This deletes ' + (s.mine.length === 1 ? '1 look' : s.mine.length + ' looks') + ' and cannot be undone. Drive modes that used them go back to their first setting.', yes: 'Delete', run: this.did(() => m.forget()) }) });
        return { rows };
    }
    modes() {
        const m = this.m, s = m.s, was = m.preview; m.preview = ''; const lead = m.lead(); m.preview = was;
        const give = (k, id) => this.did(() => { s.modeLook[k] = id; s.byMode = true; s.off = false; });
        return { rows: [{ key: 'bymode', label: 'Change with the drive mode', about: 'Each mode below has its own look', box: true, on: s.byMode, run: this.did(() => { s.byMode = !s.byMode; s.off = false; }) }].concat(MODES.map((q) => {
            const k = q[0], now = s.byMode && !!m.find(s.modeLook[k]) && lead === k;
            return { key: k, label: q[1] + (now ? ', on now' : ''), lit: now, about: 'Open to pick a look. If two modes are on together, the one higher up is used',
                choices: m.looks().map((w) => ({ key: k + '-' + w.id, label: w.label, about: w.note, on: s.modeLook[k] === w.id, run: give(k, w.id) })).concat([{ key: k + '-none', label: 'Not used', about: 'Keeps your own colours', on: !m.find(s.modeLook[k]), run: give(k, '') }]) };
        })) };
    }
    live() {
        const s = this.m.s;
        return { rows: Object.keys(LIVE).map((k) => { const o = k in s.live ? s.live : s.al; return { key: k, label: LIVE[k][0], about: LIVE[k][1], box: true, on: o[k], run: this.did(() => { o[k] = !o[k]; }) }; }) };
    }
    options() {
        const m = this.m, s = m.s, rp = this.o.reports, box = (key, label, about, on, fn) => ({ key, label, about, box: true, on, run: this.did(fn) });
        const al = (k) => box(k, OPT[k][0], OPT[k][1], s.al[k], () => { s.al[k] = !s.al[k]; if (k === 'welcome' && s.al[k]) m.welcome = Date.now(); });
        const start = (id, label, about) => ({ key: 'start-' + (id || 'last'), label, about, on: s.startWith === id, run: this.did(() => { s.startWith = id; }) });
        return { rows: [{ key: 'off', label: 'Cabin Lighting', about: s.off ? "BMW's own lighting is on" : 'This app sets your lights', toggle: true, on: !s.off, run: this.did(() => { s.off = !s.off; }) },
            al('welcome'), box('white', 'White footwells', 'Footwells turn white when door is open', s.white, () => { s.white = !s.white; }), al('night'), al('dayoff'),
            { key: 'start', label: 'Start with', about: 'The lights change to this every time the car starts', choices: [start('', 'Last used', 'Keeps the colours from your last drive')].concat(m.looks().map((q) => start(q.id, q.label, q.note))) },
            rp && box('reports', 'Share reports', 'Sends errors and usage, never who you are', rp.on, () => { rp.set(!rp.on); }),
            { key: 'drive', label: 'Configuration', about: 'Which side the driver sits on', choices: [[false, 'Right-hand drive'], [true, 'Left-hand drive']].map((c) => ({ key: 'drive-' + (c[0] ? 'left' : 'right'), label: c[1], on: s.lhd === c[0], run: this.did(() => { s.lhd = c[0]; }) })) },
            this.menu.sideRow()] };
    }
}
module.exports = { View, HIT };
