'use strict';
/**
 * model.js - what the lights should show: the owner's colours and looks, the drive modes, what the car does (warm-up,
 * revs, doors ...) and the options. Pure: a state, a car, a clock in; a colour per light out. No I/O.
 * A colour is [hue 0-359, strength 0-100, brightness 0-100]; brightness is the lamp's own, sent apart from the colour.
 */
// locs: the light modules (lin.js) behind each one. A car has only some of them: larger ones also have door lines, second
// strips and lights in the back, which go with the front light on their side. The dash centre module (0x15) feeds the inner end of the
// passenger's dash line, so the two always go together. The roof lights follow no module and no whole circuit: not here.
const { CARS, car } = require('./cars');
const L = [
    { id: 'pHandle', g: 'doors', side: 'P', x: 0, name: 'Passenger door handle', locs: [0x0e, 0x0c, 0x0d, 0x0f, 0x10, 0x11, 0x12, 0x22, 0x64, 0x65] },
    { id: 'pFoot', g: 'feet', side: 'P', x: 0, name: 'Passenger footwell', locs: [0x03, 0x04] },
    { id: 'pDash', g: 'dash', side: 'P', x: 0, name: 'Dash line, passenger', locs: [0x17, 0x15, 0x16, 0x18] },
    { id: 'tray', g: 'centre', side: 'C', x: 1, name: 'Phone tray', locs: [0x1d, 0x1e, 0x1f, 0x20, 0x2b, 0x2c, 0x2d, 0x2e, 0x2f, 0x30, 0x31, 0x32, 0x4b, 0x4c] },
    { id: 'dDash', g: 'dash', side: 'D', x: 2, name: 'Dash line, driver', locs: [0x13, 0x14] },
    { id: 'dFoot', g: 'feet', side: 'D', x: 2, name: 'Driver footwell', locs: [0x01, 0x02] },
    { id: 'dHandle', g: 'doors', side: 'D', x: 2, name: 'Driver door handle', locs: [0x07, 0x05, 0x06, 0x08, 0x09, 0x0a, 0x0b, 0x21, 0x62, 0x63] },
];
// the M panels in the doors, two modules each: BMW's own colours (null) unless the owner or a look sets one. Not part of effects or Reactive
const PANELS = [
    { id: 'pPanel', g: 'panel', side: 'P', x: 0, name: 'Passenger door panel', locs: [0x55, 0x56] },
    { id: 'dPanel', g: 'panel', side: 'D', x: 2, name: 'Driver door panel', locs: [0x51, 0x52] },
];
const NAT = { dash: 96, feet: 96, doors: 48, centre: 19, panel: 96 };      // the brightness the car itself uses
const BLUE = [196, 94, 100], RED = [255, 16, 8], AMBER = [255, 120, 0], COOL = [0, 70, 255], WHITE = [255, 246, 232];
const rgb = (h, s, v) => { s /= 100; v /= 100; const f = (n) => { const k = (n + h / 60) % 6; return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))); }; return [f(5), f(3), f(1)]; };
const of = (c) => rgb(c[0], c[1], c[2]);
const mix = (a, b, f) => a.map((x, i) => x + (b[i] - x) * f);
const cl = (x) => Math.max(0, Math.min(1, x));
const every = (fn) => { const o = {}; L.forEach((l) => { o[l.id] = fn(l); }); return o; };
const wearing = (z) => every((l) => { const c = z(l); return [c[0], c[1], Math.round(c[2] * NAT[l.g] / 100)]; });
// the door panels in white, as bright as the look asks for
const white = (v) => { const c = [210, 8, Math.round(v * NAT.panel / 100)]; return { P: c, D: c }; };
const by = (o) => (l) => o[l.g] || o.rest;
const VIOLET = [268, 90, 100];
const SIDES = { P: [295, 94, 100], D: [194, 100, 100] };      // His & Hers
// panel: the door panels in a look. Null for a side: BMW's own. None at all (saved before 0.2.0): they stay as they are
const LOOKS = [
    { id: 'mcolours', label: 'M colours', note: 'Light blue, blue and red', panel: white(100), z: wearing(by({ dash: [200, 75, 100], doors: [226, 100, 100], feet: [0, 100, 90], rest: [226, 100, 80] })) },
    { id: 'stealth', label: 'Stealth', note: 'Dash only, dim red', panel: white(0), z: wearing(by({ dash: [0, 100, 45], rest: [0, 100, 0] })) },
    { id: 'midnight', label: 'Midnight', note: 'Deep blue, low', panel: white(35), z: wearing(by({ dash: [222, 100, 60], feet: [228, 100, 45], doors: [225, 100, 35], rest: [225, 100, 25] })) },
    { id: 'hishers', label: 'His & Hers', note: 'Pink on passenger side, blue on driver side', panel: white(100), z: wearing((l) => SIDES[l.side] || [210, 8, 100]) },
].map((m) => Object.assign({ anim: 'solid', speed: 50, to: VIOLET }, m));
// the door panels these looks had before: Stealth in 0.2.1, the others in 0.2.0
const WAS = { stealth: [[210, 8, 43], [210, 8, 43]], midnight: [[225, 100, 34], [225, 100, 34]], hishers: [[295, 94, 96], [194, 100, 96]] };
// three separate things in an M car, the first in this order with a look is shown
const MODES = [['m1', 'M1 button'], ['m2', 'M2 button'], ['track', 'M Mode: Track'], ['msport', 'M Mode: Sport'], ['road', 'M Mode: Road'],
    ['plus', 'Engine: Sport Plus'], ['sport', 'Engine: Sport'], ['eff', 'Engine: Efficient']];
const DEFLOOK = { m1: 'mcolours', m2: 'stealth', track: '', msport: '', road: '', plus: '', sport: '', eff: '' };
const FX = { solid: ['Steady', 'The lights stay on your colour.'], breathing: ['Breathing', 'The lights gently dim and brighten.'],
    rainbow: ['Rainbow', 'The lights move through every colour.'], fade: ['Fade', 'The lights drift from your colour to a second one, then back again.'],
    wave: ['Wave', 'The lights brighten one after the other, across the cabin.'] };
// the scenes: the order the lights come on in at unlock, or go out in when the car is switched off. Each light has a turn, 0 first
const TURN = { centre: 0, dash: 1, doors: 2, panel: 2, feet: 3 };
const ORDERS = {
    centre: ['From the centre', (l) => TURN[l.g]], ends: ['From the doors', (l) => 3 - TURN[l.g]],
    driver: ['Driver side first', (l) => ({ D: 0, C: 1, P: 2 })[l.side]], passenger: ['Passenger side first', (l) => ({ P: 0, C: 1, D: 2 })[l.side]], all: ['All at once', () => 0],
};
const scene = (o) => ({ order: o && ORDERS[o.order] ? o.order : 'centre', speed: o && o.speed >= 0 && o.speed <= 100 ? o.speed : 85, one: !!(o && o.one), c: o && isC(o.c) ? o.c.slice() : [210, 0, 80] });
// what is kept on the car (state.json)
const fresh = () => ({ z: wearing(() => BLUE), look: '', anim: 'solid', speed: 50, to: VIOLET, byMode: false, modeLook: Object.assign({}, DEFLOOK),
    live: { warm: false, rev: false, boost: false, redline: false, sport: false, seats: false }, al: { turn: false, door: false, hazard: false, welcome: false, bye: false, night: false, dayoff: false }, hi: scene(), bye: scene(),
    v: 5, panel: { P: null, D: null }, car: '', white: false, off: false, startWith: '', lhd: false, menuRight: false, mine: [], count: 0 });

const isC = (c) => Array.isArray(c) && c.length === 3 && c.every((v) => typeof v === 'number' && isFinite(v) && v >= 0 && v <= 360);
const isZ = (z) => !!z && typeof z === 'object' && L.every((l) => isC(z[l.id]));
const panels = (p) => ({ P: p && isC(p.P) ? p.P.slice() : null, D: p && isC(p.D) ? p.D.slice() : null });
/** a saved file -> a whole state: anything missing or broken gets its default */
function restore(o) {
    const s = fresh();
    if (!o || typeof o !== 'object') return s;
    if (isZ(o.z)) s.z = every((l) => o.z[l.id].slice());
    // before 0.1.6 (no v) most of these were on without being chosen: they start again from off, once
    if (!(o.v >= 2)) o = Object.assign({}, o, { white: false, live: null, al: null });
    s.panel = panels(o.panel);
    ['byMode', 'white', 'off', 'lhd', 'menuRight'].forEach((k) => { if (typeof o[k] === 'boolean') s[k] = o[k]; });
    ['live', 'al'].forEach((k) => Object.keys(s[k]).forEach((q) => { if (o[k] && typeof o[k][q] === 'boolean') s[k][q] = o[k][q]; }));
    const move = (a, b) => { if (FX[a.anim]) b.anim = a.anim; if (a.speed >= 0 && a.speed <= 100) b.speed = a.speed; if (isC(a.to)) b.to = a.to.slice(); return b; };
    move(o, s);
    (Array.isArray(o.mine) ? o.mine : []).slice(0, 40).forEach((m) => { if (m && typeof m.id === 'string' && m.label && isZ(m.z)) s.mine.push(move(m, { id: m.id, label: String(m.label).slice(0, 18), z: every((l) => m.z[l.id].slice()), panel: m.panel ? panels(m.panel) : undefined, anim: 'solid', speed: 50, to: VIOLET })); });
    if (o.count >= 0) s.count = o.count | 0;
    const known = (id) => id === '' || LOOKS.concat(s.mine).some((m) => m.id === id);
    if (known(o.look)) s.look = o.look;
    // the look that is on brings its new door panels, unless the owner had picked a colour for them
    const on = !(o.v >= 5) && LOOKS.find((m) => m.id === s.look), now = String([s.panel.P, s.panel.D]);
    if (on && (now === String([null, null]) || now === String(WAS[on.id]))) s.panel = panels(on.panel);
    if (CARS.some((c) => c.id === o.car)) s.car = o.car;
    s.hi = scene(o.hi); s.bye = scene(o.bye);
    if (known(o.startWith)) s.startWith = o.startWith;
    Object.keys(DEFLOOK).forEach((k) => { if (o.modeLook && known(o.modeLook[k])) s.modeLook[k] = o.modeLook[k]; });
    return s;
}

class Model {
    constructor(saved) {
        this.s = restore(saved);
        // car: null = the car has not said
        this.car = { oil: null, rpm: null, torque: null, dDoor: false, pDoor: false, ind: '', haz: false, setup: '', mmode: '', eng: '', night: null, away: false, gone: false, on: null };
        this.phase = 0; this.was = 0; this.scene = null; this.on = false; this.locked = false; this.flash = null; this.writeMs = 200;
        this.found = '';             // the interior that fits the car's own model code, once the car has said it
        this.preview = '';           // the drive mode whose look is being picked: shown on the lights meanwhile
        this.round = 1600;           // ms to write every lit light once (the driver measures it): effects never outrun it
    }
    looks() { return this.s.mine.map((m) => Object.assign({ note: 'Saved by you' }, m)).concat(LOOKS); }
    find(id) { return (id && this.looks().find((m) => m.id === id)) || null; }
    lead() {
        const s = this.s, c = this.car;
        return this.preview || [c.setup, c.mmode, c.eng].find((k) => k && s.modeLook[k]) || c.eng || c.mmode;
    }
    /** the look the drive mode brings, or null: the owner's own colours */
    modeWear() { return this.s.byMode || this.preview ? this.find(this.s.modeLook[this.lead()]) : null; }
    wear() { return this.modeWear() || this.s; }
    /** the interior that was picked; until then the one that fits the car */
    get interior() { return car(this.s.car || this.found); }
    /** the door panel on this side: a colour, or null for BMW's own */
    panel(side) { return !this.interior.groups.panel ? null : (this.wear().panel || this.s.panel)[side]; }
    put(m) { if (m.panel) this.s.panel = panels(m.panel); Object.assign(this.s, { look: m.id, z: every((l) => m.z[l.id].slice()), anim: m.anim, speed: m.speed, to: m.to.slice(), byMode: false, off: false }); }
    save(name, now) {
        const s = this.s, auto = !name.trim();
        if (auto) s.count++;
        const m = { id: '_' + now, label: auto ? 'My look ' + s.count : name.trim(), z: every((l) => s.z[l.id].slice()), panel: panels(s.panel), anim: s.anim, speed: s.speed, to: s.to.slice() };
        s.mine.unshift(m); s.look = m.id;
        return m;
    }
    /** forget saved looks: one id, or all of them */
    forget(id) {
        const s = this.s, gone = (x) => (id ? x === id : s.mine.some((m) => m.id === x));
        if (gone(s.startWith)) s.startWith = '';
        Object.keys(s.modeLook).forEach((k) => { if (gone(s.modeLook[k])) s.modeLook[k] = DEFLOOK[k]; });
        if (gone(s.look)) s.look = '';
        s.mine = id ? s.mine.filter((m) => m.id !== id) : [];
        if (!id) s.count = 0;
    }
    /** the car starts (or is opened again) */
    start(now) {
        const m = this.find(this.s.startWith);
        if (m) { const keep = { byMode: this.s.byMode, off: this.s.off }; this.put(m); Object.assign(this.s, keep); }
        this.scene = null; this.locked = false;
        if (this.s.al.welcome) this.play('hi', now);
    }
    /**
     * Play a scene. hi: the lights come on, bye: they go out and stay out until the car is on again or the app is used.
     * demo: to look at it now. dark: all lights go out first, as they are on already.
     */
    play(kind, now, demo, dark) { this.scene = { kind, demo: !!demo, dark: !!dark, at: now + (demo && kind === 'hi' ? Math.max(900, Math.min(4000, 1.3 * this.round)) : 0), done: false }; }
    /** the car was switched on or off, by the driver */
    power(on, now) {
        const was = this.on; this.on = on;
        if (!on) { if (was && this.s.al.bye && !this.s.off) this.play('bye', now); return; }
        if (this.back() && this.s.al.welcome) this.play('hi', now, false, true);
    }
    /** the lights are wanted again after a goodbye. true: there was one */
    back() { const was = !!this.scene && this.scene.kind === 'bye' && !this.scene.demo; if (was) this.scene = null; return was; }
    /** a goodbye: 'run' while the lights go out, 'done' while they stay out, else '' */
    leaving() { const q = this.scene; return q && q.kind === 'bye' && !q.demo ? (q.done ? 'done' : 'run') : ''; }
    /** a scene's times in ms: gap between two turns, second: when the second pass starts, end */
    times(o) {
        const gap = Math.max(300 + (100 - o.speed) * 12, 2.2 * this.writeMs), n = { all: 0, driver: 2, passenger: 2 }[o.order], turns = (n === undefined ? 3 : n) * gap, pass = Math.max(turns, this.round), second = o.one ? pass + 900 : 0;
        return { gap, second, end: second + pass + 500 };
    }
    /** light l in the scene that is on; c: its colour without one. hw: see target() */
    staged(l, c, now, hw) {
        const q = this.scene, o = this.s[q.kind], T = this.times(o), t = now - q.at, r = ORDERS[o.order][1](l) * T.gap, BLACK = [0, 0, 0];
        const one = rgb(o.c[0], o.c[1], o.c[2] * (this.s.al.night && this.car.night === true ? 0.4 : 1)), last = q.kind === 'hi' ? c : BLACK, first = o.one ? one : last;
        // (at unlock a light keeps BMW's own colour until its turn)
        if (t < r) return q.kind === 'bye' ? c : hw && !q.demo && !q.dark ? null : BLACK;
        const two = o.one && t >= T.second + r, a = two ? last : first;
        if (hw) return a;
        const from = two ? first : q.kind === 'hi' ? BLACK : c;
        return mix(from, a, cl((t - r - (two ? T.second : 0)) / 450));
    }
    pulse(now) { if (this.s.live.sport) this.flash = { c: RED, till: now + 1500 }; }
    seat(now, heat) { if (this.s.live.seats) this.flash = { c: heat ? RED : COOL, till: now + 5000 }; }

    /** one cycle of the effect in ms: 100 on the slider is the fastest the lights can follow, 0 a quarter of that */
    cycle(w) {
        const n = { breathing: 1, wave: 1, fade: 1.4, rainbow: 2.5 }[w.anim] || 1;
        return Math.max(2500, 3 * this.round) * n * Math.pow(4, (100 - w.speed) / 100);
    }
    tick(now) {
        const q = this.scene;
        if (q && !q.done && now - q.at > this.times(this.s[q.kind]).end + (q.demo && q.kind === 'bye' ? 1500 : 0)) { if (q.kind === 'bye' && !q.demo) q.done = true; else this.scene = null; }
        const d = Math.max(0, Math.min(1000, now - (this.was || now))); this.was = now; this.phase = (this.phase + d / this.cycle(this.wear())) % 1;
    }

    running() { return this.car.rpm !== null && this.car.rpm >= 400; }
    /** the lights change by themselves right now */
    moving(now) {
        const s = this.s, c = this.car;
        return !s.off && (this.wear().anim !== 'solid' || (this.flash && now < this.flash.till) || (this.scene && !this.scene.done) || !!c.ind || c.haz || (this.running() && (s.live.rev || s.live.boost)));
    }
    /** lights that blink together and have to keep up: how many are written for one change */
    beat(now, n, writeMs) { const p = Math.max(700, 2.3 * n * writeMs); return (now % p) < p * 0.55; }

    /**
     * The colour of light l now: [r, g, b] 0-255, the brightness in it (its largest part). writeMs: one write's time.
     * hw: for the car's own lights (the picture changes smoothly; the car's lights just change one by one: null = not yet).
     */
    target(l, now, writeMs, hw) {
        const s = this.s, k = this.car;
        if (l.g === 'panel') {          // null: BMW's own colours
            const c = s.off ? null : this.panel(l.side);
            if (!c) return null;
            if (s.al.dayoff && k.night === false) return [0, 0, 0];
            const a = of(c).map((v) => v * (s.al.night && k.night === true ? 0.4 : 1));
            return this.scene ? this.staged(l, a, now, hw) : a;
        }
        const w = this.wear(), z = w.z[l.id], p = this.phase * 2 * Math.PI;
        if (s.off) return of([BLUE[0], BLUE[1], NAT[l.g]]);
        let c = of(z);
        if (w.anim === 'breathing') c = c.map((v) => v * (0.55 + 0.45 * Math.cos(p)));
        else if (w.anim === 'rainbow') c = rgb(this.phase * 360, 100, z[2]);
        else if (w.anim === 'fade') c = mix(c, rgb(w.to[0], w.to[1], z[2]), 0.5 - 0.5 * Math.cos(p));
        else if (w.anim === 'wave') c = c.map((v) => v * (0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.cos(p - l.x * 1.6), 2)));
        if (this.running() && !this.preview) {
            if (s.live.boost && k.torque !== null) c = c.map((v) => v * (0.3 + 0.7 * cl(k.torque / 500)));
            if (s.live.warm && k.oil !== null) c = mix(RED.map((v) => v * NAT[l.g] / 100), c, cl((k.oil - 60) / 20));
            if (s.live.rev) c = mix(c, RED, cl((k.rpm - 3000) / 3500));
            // (only the dash lines flash, three modules: every light at once would take too long)
            if (s.live.redline && k.rpm >= 7000) c = l.g !== 'dash' || this.beat(now, 3, writeMs) ? RED : [40, 2, 1];
        }
        if (this.flash && now < this.flash.till) c = this.flash.c;
        if (s.al.night && k.night === true) c = c.map((v) => v * 0.4);
        if (s.al.dayoff && k.night === false) c = [0, 0, 0];
        if (this.scene && !(s.al.dayoff && k.night === false)) { c = this.staged(l, c, now, hw); if (!c) return null; }
        if (l.g === 'feet' && s.white && (k.dDoor || k.pDoor)) return WHITE;
        if (l.g === 'doors') {
            const driver = s.lhd ? 'L' : 'R';
            if (s.al.turn && k.ind && (k.ind === driver) === (l.side === 'D')) c = this.beat(now, 1, writeMs) ? AMBER : [30, 14, 0];
            if (s.al.door && (l.side === 'D' ? k.dDoor : k.pDoor)) c = RED;
            if (s.al.hazard && k.haz) c = this.beat(now, 2, writeMs) ? RED : [30, 1, 1];
        }
        return c;
    }
    /** an alert on this light: written before the others */
    urgent(l) { const k = this.car; return (l.g === 'doors' && (!!k.ind || k.haz || k.dDoor || k.pDoor)) || (l.g === 'dash' && this.s.live.redline && k.rpm >= 7000); }
}
module.exports = { L, PANELS, NAT, BLUE, RED, AMBER, LOOKS, MODES, DEFLOOK, FX, ORDERS, Model, fresh, restore, rgb, of, mix, cl };
