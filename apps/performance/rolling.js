'use strict';
/**
 * rolling.js - times between two speeds on the move. A pull starts as the car passes a lower speed on its way up and gives every
 * time it passes the whole of. It ends when the car loses 5 km/h, stops gaining speed, or after a minute. Moments between two
 * samples are interpolated, as in kit/run_timer.js.
 */
const DROP = 5, GAIN = 1, STALL = 3000, LIMIT = 60000, GAP = 300;

class Rolling {
    /** splits: [{ key, from, to }] in km/h; onTime(key, seconds, the pull): called as each time is complete */
    constructor(splits, onTime) { this.splits = splits; this.onTime = onTime; this.reset(); }
    reset() { this.prev = null; this.step = 100; this.pull = null; }
    get active() { return !!this.pull && !this.pull.over; }

    feed(t, v) {
        let p = this.prev; this.prev = { t, v };
        if (!p || t <= p.t) return;
        // the car sends its speed only when it changes, so after a pause the old one held until a sample ago
        const gap = t - p.t;
        if (gap > GAP) p = { t: t - this.step, v: p.v }; else this.step += (gap - this.step) * 0.2;
        const at = (x) => p.t + (x - p.v) / (v - p.v) * (t - p.t), up = (x) => p.v < x && v >= x;
        this.idle(t - 1);
        if (this.active && v < this.pull.top - DROP) this.pull.over = t;
        this.splits.forEach((s) => {
            if (up(s.from)) {
                if (!this.active) this.pull = { at: Date.now(), from: {}, result: {}, top: v, gained: v, since: t };
                if (this.pull.result[s.key] === undefined) this.pull.from[s.key] = at(s.from);
            }
            const q = this.pull; if (!this.active || q.from[s.key] === undefined || q.result[s.key] !== undefined) return;
            if (v < s.from) delete q.from[s.key];
            else if (up(s.to)) { q.result[s.key] = (at(s.to) - q.from[s.key]) / 1000; this.onTime(s.key, q.result[s.key], q); }
        });
        const q = this.pull; if (!this.active) return;
        q.top = Math.max(q.top, v); if (v >= q.gained + GAIN) { q.gained = v; q.since = t; }
        if (!Object.keys(q.from).length) this.pull = null;
    }
    /** between samples too: at a steady speed none come */
    idle(t) {
        const q = this.pull; if (!this.active) return;
        const open = Object.keys(q.from).filter((k) => q.result[k] === undefined).map((k) => q.from[k]);
        if (t - q.since > STALL || (open.length && t - Math.min.apply(null, open) > LIMIT)) q.over = t;
    }
    /** one time, for the screen: { state: 'wait' | 'ready' | 'run' | 'done' | 'failed', s: seconds so far or in the end } */
    look(key, now) {
        const s = this.splits.filter((x) => x.key === key)[0], q = this.pull, v = this.prev ? this.prev.v : null, got = q && q.result[key], from = q && q.from[key];
        if (this.active && from !== undefined && got === undefined) return { state: 'run', s: (now - from) / 1000 };
        const state = v !== null && v < s.from ? 'ready' : got !== undefined && got !== null ? 'done' : q && from !== undefined ? 'failed' : 'wait';
        return { state, s: got || 0 };
    }
}
module.exports = { Rolling };
