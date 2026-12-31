'use strict';
/**
 * trips.js - the trip computer. A trip runs from the engine's start until the car has stood with the engine off for ten
 * minutes. Distance is the car's speed over time. Fuel comes from the engine's injection counter, whose step size the car
 * does not say: it is worked out by comparing the counter with the tank's level, and until two comparisons agree there is
 * no figure (or the tank's own drop, once that is big enough to mean something).
 *   feed(now, { speed km/h, running, inj, tank })   about twice a second; null: not known
 *   total('last' | 'today' | 'week' | 'month', now) -> { n, km, ms, litres | null, start, end, live }
 */
const END_MS = 600000, MAX_DT = 5000, PART = 6, REFUEL = 4, DROP = 8;
const isNum = (x) => typeof x === 'number' && isFinite(x);
const two = (n) => ('0' + n).slice(-2);
const dayKey = (t) => { const d = new Date(t); return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()); };
/** the day n days before t's (by the calendar: a day can have 23 or 25 hours) */
const dayBefore = (t, n) => { const d = new Date(t); return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - n, 12).getTime()); };
const SUMS = ['n', 'km', 'ms', 'c', 't'];      // drives, km, engine-on time, injection counts, litres the tank fell
const blank = () => ({ n: 0, km: 0, ms: 0, c: 0, t: 0 });
const good = (o, keys) => !!o && typeof o === 'object' && keys.every((k) => isNum(o[k]));
const plus = (a, b) => { SUMS.forEach((k) => { a[k] += b[k]; }); return a; };

class Trips {
    constructor(saved) {
        const s = saved && typeof saved === 'object' ? saved : {}, all = SUMS.concat(['start', 'end']);
        this.cur = good(s.cur, all) ? s.cur : null;
        this.last = good(s.last, all) ? s.last : null;
        this.days = {};
        Object.keys(s.days || {}).forEach((k) => { if (/^\d{4}-\d\d-\d\d$/.test(k) && good(s.days[k], SUMS)) this.days[k] = s.days[k]; });
        this.parts = Array.isArray(s.parts) ? s.parts.filter((p) => good(p, ['c', 't']) && p.c > 0).slice(-8) : [];
        this.part = good(s.part, ['c', 't']) ? s.part : { c: 0, t: 0 };
        this.at = this.inj = this.tank = null; this.ver = 0;
    }
    /** litres for one count, or null */
    step() {
        const r = this.parts.map((p) => p.t / p.c);
        if (r.length < 2 || Math.max.apply(null, r) > 1.5 * Math.min.apply(null, r)) return null;
        const a = this.parts.reduce((x, p) => ({ c: x.c + p.c, t: x.t + p.t }), { c: 0, t: 0 });
        return a.t / a.c;
    }
    /** counts and litres since the last sample */
    used(dt, x) {
        let c = 0, t = 0;
        if (isNum(x.inj)) {
            const d = this.inj === null ? 0 : (x.inj - this.inj + 65536) % 65536;
            if (dt > 0 && dt <= MAX_DT && d < 40000) c = d;
            this.inj = x.inj;
        }
        if (isNum(x.tank)) {
            // (the level moves up and down a little as it splashes: only a new lowest counts, and a big rise is a refuel)
            if (this.tank === null || x.tank >= this.tank + REFUEL) this.tank = x.tank;
            else if (x.tank < this.tank) { t = this.tank - x.tank; this.tank = x.tank; }
        }
        return { c, t };
    }
    feed(now, x) {
        const v = isNum(x.speed) && x.speed > 0 ? x.speed : 0, on = !!x.running || v > 2, dt = this.at === null ? 0 : now - this.at;
        this.at = now;
        const u = this.used(dt, x);
        let ended = false;
        if (this.cur && (now - this.cur.end > END_MS || now < this.cur.end - 60000)) { this.finish(); ended = true; }
        if (!on && !this.cur) return ended;
        if (!this.cur) this.cur = Object.assign(blank(), { n: 1, start: now, end: now });
        const c = this.cur;
        c.t += u.t;
        if (on) { c.end = now; if (dt > 0 && dt <= MAX_DT) { c.km += v * dt / 3600000; c.ms += dt; } c.c += u.c; }
        this.part.c += on ? u.c : 0; this.part.t += u.t;
        if (this.part.t >= PART) { if (this.part.c > 0) this.parts = this.parts.concat([this.part]).slice(-8); this.part = { c: 0, t: 0 }; }
        if (on || u.t) this.ver++;
        return ended;
    }
    finish() {
        const c = this.cur; this.cur = null; this.ver++;
        if (!c || c.km < 0.1) return;
        this.last = c;
        const k = dayKey(c.start), oldest = dayBefore(c.end, 30);
        this.days[k] = plus(this.days[k] || blank(), c);
        Object.keys(this.days).forEach((d) => { if (d < oldest) delete this.days[d]; });
    }
    total(kind, now) {
        const c = this.cur && this.cur.km >= 0.1 ? this.cur : null;
        let o;
        if (kind === 'last') o = Object.assign(blank(), c || this.last || {}, { live: !!c });
        else {
            const from = dayBefore(now, { today: 0, week: 6, month: 29 }[kind]);
            o = blank();
            Object.keys(this.days).forEach((d) => { if (d >= from && d <= dayKey(now)) plus(o, this.days[d]); });
            if (c && dayKey(c.start) >= from) plus(o, c);
        }
        const k = this.step();
        o.litres = k && o.c > 0 ? o.c * k : o.t >= DROP ? o.t : null;
        return o;
    }
    /** everything again from zero, but not what was learned about the counter */
    reset() { this.cur = this.last = null; this.days = {}; this.ver++; }
    toJSON() { return { cur: this.cur, last: this.last, days: this.days, parts: this.parts, part: this.part }; }
}
module.exports = { Trips, dayKey, dayBefore };
