'use strict';
/**
 * brakes.js - stopping distance and time from the speed and the acceleration sensor. The way of measuring is Brake Test's
 * (idrive7-apps, MIT): the speed comes about ten times a second and the sensor more often, so the moment the test speed
 * was passed is placed between two speeds with the braking measured in between. The distance is the speed added up.
 *   feed(t ms, km/h, g forward or null)      state: 'arm' | 'braking'      last: { result: { key: { m, s } }, g, from }
 */
const TRIGGER = 0.4, HELD = 0.1, RELEASED_MS = 1200, KMH_PER_G = 9.80665 * 3.6;
const num = (x) => typeof x === 'number' && isFinite(x);

class Brakes {
    /** tests: [{ key, v }] in km/h; onStop(last) */
    constructor(tests, onStop) { this.tests = tests.slice().sort((a, b) => b.v - a.v); this.onStop = onStop; this.last = null; this.releasedAt = null; this.reset(); }
    reset() { this.state = 'arm'; this.run = null; this.prev = null; this.curve = []; this.from = null; }
    /** when the speed had dropped by `need` of the `lost` since the last one */
    cross(need, lost, t) {
        const c = this.curve, t1 = c.length ? c[0][0] : this.prev.t, end = c.length ? c[c.length - 1][1] : 0;
        if (!(end > 0)) return t1 + need / lost * (t - t1);
        const k = lost / end;
        for (let i = 1; i < c.length; i++) if (k * c[i][1] >= need && c[i][1] > c[i - 1][1]) return c[i - 1][0] + (need - k * c[i - 1][1]) / (k * (c[i][1] - c[i - 1][1])) * (c[i][0] - c[i - 1][0]);
        return t;
    }
    /** metres since the speed of test `key` was passed */
    distance(key) { const c = this.run && this.run.cross[key]; return c ? this.run.dist - c.d : null; }
    feed(t, v, g) {
        if (!num(v)) return;
        const p = this.prev, fresh = !p || v !== p.v;
        if (!num(g)) g = p && fresh && t > p.t ? (v - p.v) / ((t - p.t) / 1000) / KMH_PER_G : this.guess || 0;        // no sensor: from the speed
        this.guess = g;
        const braking = -g >= HELD, c = this.curve[this.curve.length - 1];
        if (c && t > c[0]) this.curve.push([t, c[1] + (braking ? -g * KMH_PER_G * (t - c[0]) / 1000 : 0)]);
        if (!braking && this.state === 'arm') this.from = v;
        if (this.state === 'braking') this.brake(t, v, g, fresh);
        else if (p && fresh && v < p.v && -g >= TRIGGER) {
            const hit = this.tests.filter((x) => p.v >= x.v && v < x.v);        // (a hard stop passes both test speeds between two values)
            if (hit.length) {
                const at = hit.map((x) => this.cross(p.v - x.v, p.v - v, t)), cross = {}, way = (v0, t0, v1, t1) => (v0 + v1) / 7.2 * (t1 - t0) / 1000;
                hit.forEach((x, i) => { cross[x.key] = { t: at[i], d: way(hit[0].v, at[0], x.v, at[i]) }; });
                this.run = { dist: way(hit[0].v, at[0], v, t), cross, g: -g, from: Math.max(this.from || 0, p.v), off: 0 };
                this.state = 'braking'; this.last = null; this.releasedAt = null;
            }
        }
        if (fresh || !braking) this.curve = [[t, 0]];
        if (fresh && this.state !== 'over') this.prev = { t, v };
        if (this.state === 'over') { this.state = 'arm'; this.prev = { t, v }; }
    }
    brake(t, v, g, fresh) {
        const r = this.run, p = this.prev;
        r.g = Math.max(r.g, -g);
        if (fresh && t > p.t) {
            const step = (p.v + v) / 7.2 * (t - p.t) / 1000, at = r.dist;
            r.dist += step;
            this.tests.forEach((x) => { if (!r.cross[x.key] && p.v >= x.v && v < x.v) { const f = (p.v - x.v) / (p.v - v); r.cross[x.key] = { t: p.t + f * (t - p.t), d: at + (p.v + x.v) / 7.2 * f * (t - p.t) / 1000 }; } });
        }
        if (v < 0.5) {
            const result = {};
            Object.keys(r.cross).forEach((k) => { result[k] = { m: r.dist - r.cross[k].d, s: (t - r.cross[k].t) / 1000 }; });
            this.last = { result, g: r.g, from: r.from }; this.run = null; this.state = 'over';
            this.onStop(this.last);
        } else if (-g < HELD) { r.off = r.off || t; if (t - r.off > RELEASED_MS) { this.run = null; this.state = 'over'; this.releasedAt = t; } } else r.off = 0;
    }
}
module.exports = { Brakes };
