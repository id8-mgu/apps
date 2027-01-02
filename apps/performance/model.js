'use strict';
/**
 * model.js - what is measured, without a screen. Every time is in ms of a clock that only goes forward.
 *   timer (kit/run_timer.js), rolling.js, brakes.js, the g-forces, and the dyno (physics.js, from Virtual Dyno in idrive7-apps, MIT)
 */
const { RunTimer } = require('./kit/run_timer');
const { Rolling } = require('./rolling');
const { Brakes } = require('./brakes');
const Phys = require('./physics');
const MPH = 1.609344, G0 = 9.80665, KEEP = 300;
const num = (x) => typeof x === 'number' && isFinite(x);
const RUNS = { m60: '0–60 mph', k100: '0–100 km/h', m100: '0–100 mph', qm: 'Quarter mile', r30: '30–70 mph', r60: '60–130 mph' };
/** the times that start on the move. They are taken only while one of them is picked, so that everyday driving does not fill the results */
const ROLL = { r30: { from: 30 * MPH, to: 70 * MPH, say: '30 mph' }, r60: { from: 60 * MPH, to: 130 * MPH, say: '60 mph' } };
const STOPS = { m60: { label: '60–0 mph', v: 60 * MPH, say: '60 mph' }, k100: { label: '100–0 km/h', v: 100, say: '100 km/h' } };
const SPLITS = [{ key: 'm30', from: 0, to: 30 * MPH }, { key: 'm60', from: 0, to: 60 * MPH }, { key: 'k100', from: 0, to: 100 }, { key: 'm100', from: 0, to: 100 * MPH }, { key: 'qm', dist: 402.336 }];
const LOSS = 0.15, CDA = 0.78, CRR = 0.013;        // the share lost in the drive, air drag area (m2) and rolling: assumed, not measured
const PULL_SPAN = 2500, PULL_TOP = 5500, REST_MS = 20 * 60000, STILL = 0.5;
/** settings and what each may be; the first is used when nothing is saved */
const SET = { mode: ['m60', 'k100', 'm100', 'qm', 'r30', 'r60'], bmode: ['m60', 'k100'], scale: [1.5, 1, 2], trail: [true, false], keep: [true, false], miles: [true, false], weight: [1800, 1700, 1750, 1850, 1900], gear: [3, 2, 4], corr: ['din', 'sae', 'none'], wheels: [true, false], compare: [true, false], menuRight: [false, true] };

class Model {
    /** saved: what save() was given last time, or null */
    constructor(o) {
        this.save = o.save; this.log = o.log; this.now = o.now;
        const s = o.saved && typeof o.saved === 'object' ? o.saved : {}, q = s.set || {};
        this.set = {}; Object.keys(SET).forEach((k) => { this.set[k] = SET[k].indexOf(q[k]) >= 0 ? q[k] : SET[k][0]; });
        const rows = (l, names) => (Array.isArray(l) ? l.filter((r) => Array.isArray(r) && names[r[0]] && num(r[1]) && num(r[2])).slice(0, KEEP) : []);
        this.results = rows(s.results, RUNS); this.stops = rows(s.stops, STOPS);
        this.dyno = (Array.isArray(s.dyno) ? s.dyno : []).filter((r) => r && num(r.at) && Array.isArray(r.curve) && r.curve.length && r.curve.every((c) => Array.isArray(c) && num(c[0]) && num(c[1]))).slice(0, 2);
        this.speed = null; this.rpm = null; this.air = null; this.gearNow = null; this.long = null; this.lat = null;
        this.g = { lat: 0, long: 0, known: false }; this.smooth = []; this.trail = []; this.moved = null; this.resetPeaks();
        this.timer = new RunTimer(SPLITS, { onDone: (r) => this.ran(r) });
        this.rolling = new Rolling(Object.keys(ROLL).map((key) => ({ key, from: ROLL[key].from, to: ROLL[key].to })), (key, sec, pull) => this.add('results', [[key, Math.round(sec * 1000) / 1000, pull.at]]));
        this.brakes = new Brakes(Object.keys(STOPS).map((key) => ({ key, v: STOPS[key].v })), (r) => this.stopped(r));
        this.first = null; this.pull = { state: 'off' }; this.recent = [];
    }
    write() { this.save({ set: this.set, results: this.results, stops: this.stops, dyno: this.dyno.filter((r) => !r.temp) }); }
    change(k, v) { if (k === 'mode' && !ROLL[this.set.mode] !== !ROLL[v]) this.rolling.reset(); this.set[k] = v; this.write(); }
    add(list, rows) {
        if (!this.set.keep || !rows.length) return;
        // (the best of each stays, however old)
        const all = rows.concat(this[list]), top = {}; all.forEach((r) => { if (!top[r[0]] || r[1] < top[r[0]][1]) top[r[0]] = r; });
        let over = all.length - KEEP; for (let i = all.length - 1; over > 0; i--) if (top[all[i][0]] !== all[i]) { all.splice(i, 1); over--; }
        this[list] = all; this.write();
    }
    clear(list) { this[list] = []; this.write(); }
    best(list, key) { const x = this[list].filter((r) => r[0] === key).map((r) => r[1]); return x.length ? Math.min.apply(null, x) : null; }

    /** the results of a list as runs, newest first: [{ at, times: { key: value } }]. One run can give several */
    runs(list) {
        const c = this.grouped || (this.grouped = {});
        if (!c[list] || c[list].of !== this[list]) {
            const by = {}; this[list].forEach((r) => { const q = by[r[2]] || (by[r[2]] = { at: r[2], times: {} }); if (q.times[r[0]] === undefined) q.times[r[0]] = r[1]; });
            c[list] = { of: this[list], runs: Object.keys(by).map((k) => by[k]).sort((a, b) => b.at - a.at) };
        }
        return c[list].runs;
    }

    /* ---------- what the car sends ---------- */
    onSpeed(v) {
        const t = this.now();
        if (this.speed === null && v < STILL) this.resetPeaks();        // (the sensors may answer before the speed)
        this.speed = v; if (v < STILL && this.g.known) this.force(t);
        this.clock(t, v); if (ROLL[this.set.mode]) this.rolling.feed(t, v); this.brakes.feed(t, v, this.long);
        if (v > 3) { if (this.moved !== null && t - this.moved > REST_MS) this.resetPeaks(); this.moved = t; }
        this.sample(t);
    }
    onLong(g) { if (Math.abs(g) > 3) return; const t = this.now(); this.long = g; if (this.speed !== null) this.brakes.feed(t, this.speed, g); this.force(t); this.sample(t); }
    onLat(g) { if (Math.abs(g) > 3) return; this.lat = g; this.force(this.now()); }
    onRpm(n) { this.rpm = n; this.sample(this.now()); }

    /* ---------- timer and brakes ---------- */
    /**
     * The speed comes about ten times a second, so its first value above nought arrives up to a tenth after the car
     * moved. That value waits for the next one, and the line through both, back to nought, is when the car set off.
     */
    clock(t, v) {
        const f = this.first;
        if (f) {
            this.first = null;
            const back = v > f.v ? f.v * (t - f.t) / (v - f.v) : 0;
            if (back) this.timer.feed(f.t - Math.min(300, back), 0);
            this.timer.feed(f.t, f.v);
        } else if (this.timer.state === 'ready' && v > 0 && this.timer.prev && this.timer.prev.v === 0) { this.first = { t, v }; return; }
        this.timer.feed(t, v);
    }
    ran(r) { this.add('results', Object.keys(RUNS).filter((k) => r.result[k] !== undefined).map((k) => [k, Math.round(r.result[k] * 1000) / 1000, r.at])); }
    stopped(r) { this.add('stops', Object.keys(STOPS).filter((k) => r.result[k]).map((k) => [k, Math.round(r.result[k].m * 100) / 100, Date.now()])); }

    /* ---------- g-forces: the mean of 150 ms, so a bump is no record. Forward and left count up.
     * A sloping road and the sensors' own offset read a few hundredths while the car stands: that is no force, so it is shown as nought ---------- */
    resetPeaks() { this.peaks = { left: 0, right: 0, brake: 0, accel: 0 }; }
    force(t) {
        if (this.speed !== null && this.speed < STILL) { this.smooth = []; this.g = { lat: 0, long: 0, known: true }; return; }
        const s = this.smooth; s.push([t, this.lat || 0, this.long || 0]); while (t - s[0][0] > 150) s.shift();
        const mean = (i) => s.reduce((a, x) => a + x[i], 0) / s.length, lat = mean(1), long = mean(2), p = this.peaks;
        this.g = { lat, long, known: true };
        p.left = Math.max(p.left, lat); p.right = Math.max(p.right, -lat); p.accel = Math.max(p.accel, long); p.brake = Math.max(p.brake, -long);
    }

    /* ---------- dyno ---------- */
    arm(on) { this.pull = { state: on ? 'armed' : 'off' }; }
    sample(t) {
        if (this.speed === null || this.long === null || this.rpm === null) return;
        const s = { t, rpm: this.rpm, v: this.speed, g: this.long, ecu: null }, p = this.pull;
        this.recent.push(s); while (t - this.recent[0].t > Phys.PRE_MS + 1000) this.recent.shift();
        if (p.state !== 'armed' && p.state !== 'pull') return;
        if (s.g > 0.12 && s.v > 15 && s.rpm > 1200) {
            if (p.state === 'armed') { this.pull = { state: 'pull', segs: [], pre: this.recent.filter((x) => x.t < t - 200 && x.t >= t - Phys.PRE_MS - 200) }; }
            const segs = this.pull.segs, k = s.rpm / s.v; let seg = segs[segs.length - 1];
            if (!seg || Math.abs(k - seg.k) / seg.k > 0.04) { seg = { k, pts: [], gear: this.gearNow }; segs.push(seg); }
            seg.k += (k - seg.k) * 0.1; seg.pts.push(s); this.pull.hard = t;
        } else if (p.state === 'pull' && t - p.hard > 500) this.pulled(t);
    }
    pulled(t) {
        const span = (q) => { const r = q.pts.map((x) => x.rpm); return [Math.max.apply(null, r) - Math.min.apply(null, r), Math.max.apply(null, r)]; }, p = this.pull;
        const all = p.segs.map((q) => ({ q, r: span(q) })), good = all.filter((x) => x.r[0] >= PULL_SPAN && x.r[1] >= PULL_TOP).sort((a, b) => a.q.k - b.q.k)[0];
        this.pull = { state: 'armed', short: !good && all.some((x) => x.r[0] >= 1000) ? t : undefined };
        if (!good) return;
        const r = Phys.analyse(good.q.pts, p.pre, { m: this.set.weight, loss: 0, cda: CDA, crr: CRR, rho: Phys.airDensity(this.air, null), accel: 'fused', inertia: Phys.inertia('petrol'), cf: 1 });
        if (!r || r.curve.length < 10) { this.pull.short = t; return; }
        const run = { at: Date.now(), gear: good.q.gear || this.set.gear, air: this.air, weight: this.set.weight, curve: r.curve.map((c) => [c.rpm, Math.round(c.t * 10) / 10]) };
        if (!this.set.keep) run.temp = true;
        this.dyno = [run].concat(this.dyno).slice(0, 2); this.pull = { state: 'off' }; this.write();
        this.log.info('dyno run measured');
    }
    /** a run as it is to be shown: { pts: [[rpm, hp, Nm]], hp, hpAt, nm, nmFrom, nmTo, cf } */
    curve(run) {
        const s = this.set, cf = run.air === null || s.corr === 'none' ? 1 : s.corr === 'din' ? Phys.din(run.air, 101.3) : Phys.sae(run.air, 101.3), k = cf / (s.wheels ? 1 : 1 - LOSS);
        const pts = run.curve.map((c) => [c[0], c[1] * k * c[0] * Math.PI / 30 / 745.7, c[1] * k]), hp = pts.reduce((a, c) => (c[1] > a[1] ? c : a)), i = pts.reduce((a, c, j) => (c[2] > pts[a][2] ? j : a), 0);
        let a = i, b = i; const flat = pts[i][2] * 0.97;
        while (a > 0 && pts[a - 1][2] >= flat) a--; while (b < pts.length - 1 && pts[b + 1][2] >= flat) b++;
        return { pts, hp: hp[1], hpAt: hp[0], nm: pts[i][2], nmFrom: pts[a][0], nmTo: pts[b][0], cf };
    }
    tick() {
        const t = this.now();
        if (this.first && t - this.first.t > 400) { this.timer.feed(this.first.t, this.first.v); this.first = null; }
        if (!this.first) this.timer.idle(t);
        this.rolling.idle(t);
        const k = this.trail[this.trail.length - 1];
        if (this.g.known && (!k || t - k[0] >= 50)) this.trail.push([t, this.g.lat, this.g.long]);
        while (this.trail.length && t - this.trail[0][0] > 5000) this.trail.shift();
        if (this.pull.state === 'pull' && t - this.pull.hard > 1500) this.pulled(t);
    }
}
module.exports = { Model, RUNS, ROLL, STOPS, SPLITS, SET, LOSS, MPH, G0, num };
