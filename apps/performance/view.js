'use strict';
/** view.js - the pages: the measurements in the main view and the rows beside them. The menu itself is kit/menu.js, the same in all our apps */
const { Menu, C } = require('./kit/menu');
const { RUNS, ROLL, STOPS, SET, LOSS, MPH } = require('./model');
const TEXT = C.text, DIM = C.dim, HEAD = C.head, LINE = C.line, HLINE = C.strip, WARN = C.warn, OLD = C.thumb;
const box = (x, y, w) => [[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]];
const ring = (x, y, r) => { const o = []; for (let i = 0; i <= 32; i++) o.push([x + r * Math.sin(i * Math.PI / 16), y - r * Math.cos(i * Math.PI / 16)]); return o; };
/* the far menu: our own icons as lines in a 28 unit box, and the names of the car's own that fit */
const MENU = [
    { key: 'timer', name: 'Timer', oem: ['SelfTimer', 'MLaptimer'], icon: [ring(14, 17, 8), [[14, 17], [18, 13]], [[11, 3.5], [17, 3.5]], [[14, 3.5], [14, 9]]] },
    { key: 'g', name: 'G-Force', icon: [ring(14, 14, 11), [[3, 14], [25, 14]], [[14, 3], [14, 25]]] },
    { key: 'brake', name: 'Braking', oem: ['MBrake'], icon: [ring(14, 14, 10), ring(14, 14, 4), [[21, 5.5], [24, 2.5]]] },
    { key: 'dyno', name: 'Dyno', oem: ['Motordynamic'], icon: [[[3, 4], [3, 24], [25, 24]], [[5, 21], [8, 20], [11, 17], [14, 12], [17, 8], [20, 6.5], [24, 9]]] },
    { key: 'options', name: 'Options', oem: ['Settings', 'MyVehicleSettings'], icon: [[[3, 8], [11, 8]], [[17, 8], [25, 8]], [[3, 20], [7, 20]], [[13, 20], [25, 20]], box(11, 5, 6), box(7, 17, 6)] },
];
const WEIGHT = SET.weight.slice().sort((a, b) => a - b), GEAR = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'], CORR = { din: 'DIN 70020', sae: 'SAE J1349', none: 'None' };
const comma = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ','), whole = (v) => comma(String(Math.round(v)));
const two = (n) => ('0' + n).slice(-2);
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], MONTHS = 'January February March April May June July August September October November December'.split(' ');
const clock = (at) => { const d = new Date(at); return two(d.getHours()) + ':' + two(d.getMinutes()); };
/** the day: "Today", "Yesterday", "Saturday 12 December", and the year if it is not this one */
function day(at) {
    const d = new Date(at), n = new Date(), ago = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
    return ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + (d.getFullYear() === n.getFullYear() ? '' : ' ' + d.getFullYear());
}
/** short, for a line of a chart: "Today 13:20", "12 Dec 11:05" */
const when = (at) => { const s = day(at), d = new Date(at); return (/day$/.test(s) ? s : d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3)) + ' ' + clock(at); };
/** the two lists of results: what their times are called, their digits and unit, and the page they belong to */
const LISTS = { results: { name: (k) => RUNS[k], d: 2, u: 's', back: 'timer', pick: 'mode', title: 'This run' }, stops: { name: (k) => STOPS[k].label, d: 1, u: 'm', back: 'brake', pick: 'bmode', title: 'This stop' } };

class View {
    /** reports: the kit's switch for sending errors and usage */
    constructor(model, reports) {
        this.m = model; this.rp = reports && reports.url ? reports : null;
        this.menu = new Menu({ items: MENU, page: (key) => this.page(key), side: { get: () => model.set.menuRight, set: (v) => model.change('menuRight', v) } });
    }

    /* ---------- drawing ---------- */
    get cv() { return this.menu.cv; }
    t(s, x, y, size, c, o) { return this.menu.t(s, x, y, size, c, o); }
    wide(s, size) { return this.menu.wide(s, size); }
    /** a readout in the M digits, every digit equally wide so that a running number stands still. -> its width */
    num(s, x, y, size, c, right) {
        s = String(s);
        const o = { literal: true, font: 'mnum' }, w = (q) => this.cv.textWidth(q, size, o), cell = w('0'), ws = Array.from(s).map((q) => (/\d/.test(q) ? cell : w(q))), sum = ws.reduce((a, b) => a + b, 0);
        let px = right ? x - sum : x;
        Array.from(s).forEach((q, i) => { this.cv.text(q, px + (ws[i] - w(q)) / 2, y, size, c || TEXT, o); px += ws[i]; });
        return sum;
    }
    kmh(v) { return Math.round(this.m.set.miles ? v / MPH : v); }
    get unit() { return this.m.set.miles ? 'mph' : 'km/h'; }

    /* ---------- timer and braking share one layout ---------- */
    drawRun(top) {
        const m = this.m, s = m.set, x0 = this.menu.x0, x1 = x0 + this.menu.w0, v = m.speed; let o;
        if (top === 'brake') {
            const b = m.brakes, r = b.last && b.last.result[s.bmode], on = b.state === 'braking', far = on ? b.distance(s.bmode) : null, best = m.best('stops', s.bmode), quit = b.releasedAt !== null && m.now() - b.releasedAt < 4000;
            o = { say: on ? 'Braking' : quit ? 'Brake released. Stop not counted' : v !== null && v >= STOPS[s.bmode].v ? 'Ready. Brake hard to start' : 'Drive above ' + STOPS[s.bmode].say + ' to start', busy: on || quit,
                big: r ? r.m.toFixed(1) : far !== null ? far.toFixed(1) : on || b.last ? '–' : '0.0', unit: 'm', name: STOPS[s.bmode].label, best: best === null ? '' : 'Best ' + best.toFixed(1) + ' m', max: 160 * MPH, title: 'This stop',
                rows: [['Time', r && r.s.toFixed(2), 's'], ['Distance', r && r.m.toFixed(1), 'm'], ['Highest braking', r && b.last.g.toFixed(2), 'g'], ['Speed at the start', r && this.kmh(b.last.from), this.unit]] };
        } else if (ROLL[s.mode]) {
            const c = m.rolling, k = c.look(s.mode, m.now()), low = ROLL[s.mode].say, best = m.best('results', s.mode), got = c.pull ? c.pull.result : {};
            const say = { run: 'Running', ready: 'Ready. Starts at ' + low, done: 'Done. Go below ' + low + ' for the next run', failed: 'Not finished. Go below ' + low + ' to try again', wait: 'Go below ' + low + ' to start' }[k.state];
            o = { say, busy: k.state === 'run', big: k.s.toFixed(2), unit: 's', name: RUNS[s.mode], best: best === null ? '' : 'Best ' + best.toFixed(2) + ' s', max: ROLL[s.mode].to, title: 'This run',
                rows: Object.keys(ROLL).map((q) => [RUNS[q], got[q] !== undefined && got[q].toFixed(2), 's', q === s.mode]) };
        } else {
            const c = m.timer, r = c.result, hit = r[s.mode], on = c.state === 'run' && hit === undefined, ended = c.endAt !== undefined, best = m.best('results', s.mode);
            const say = on ? 'Running' : hit !== undefined && c.state !== 'ready' ? 'Done. Stop the car for the next run' : c.state === 'ready' ? 'Ready. Pull away to start' : ended && v > 0 ? 'Not finished. Stop the car to try again' : 'Stop the car to start a run';
            o = { say, busy: on, big: (hit !== undefined ? hit : on ? c.elapsed(m.now()) : 0).toFixed(2), unit: 's', name: RUNS[s.mode], best: best === null ? '' : 'Best ' + best.toFixed(2) + ' s', max: { m60: 60 * MPH, k100: 100, m100: 100 * MPH, qm: 120 * MPH }[s.mode], title: 'This run',
                rows: [['m30', '0–30 mph'], ['m60', RUNS.m60], ['k100', RUNS.k100], ['m100', RUNS.m100], ['qm', RUNS.qm]].map((q) => [q[1], r[q[0]] !== undefined && r[q[0]].toFixed(2), 's', q[0] === s.mode]) };
        }
        if (v === null) { o.say = 'Waiting for the speed from the car'; o.busy = true; }
        this.t(o.say, x0, 43, 18, o.busy ? WARN : HEAD);
        const w = this.num(o.big, x0, 139, 104); this.t(o.unit, x0 + w + 10, 139, 26, DIM);
        const nw = this.t(o.name, x0, 180, 18, TEXT); this.t(o.best, x0 + nw + 14, 180, 18, DIM);
        this.t('Speed', x0, 224, 16, DIM); const uw = this.t(this.unit, x0 + 400, 224, 16, TEXT, { align: 'right' }); this.num(v === null ? '–' : this.kmh(v), x0 + 400 - uw - 6, 224, 16, TEXT, true);
        this.cv.fillRect(x0, 234, 400, 8, LINE); this.cv.fillRect(x0, 234, 400 * Math.min(1, (v || 0) / o.max), 8, HEAD);
        this.column(o.title, o.rows, x0 + 440, x1);
    }
    /** the times of a run under each other: [name, value, unit, lit] */
    column(title, rows, rx, x1) {
        this.t(title, rx, 41, 16, DIM); this.cv.fillRect(rx, 52, x1 - rx, 1, HLINE);
        rows.forEach((r, i) => {
            const y = 53 + i * 54, has = r[1] !== undefined && r[1] !== false && r[1] !== null;
            this.t(r[0], rx, y + 33, 19, r[3] ? HEAD : TEXT); this.cv.fillRect(rx, y + 53, x1 - rx, 1, LINE);
            const u = has ? this.t(r[2], x1, y + 35, 18, DIM, { align: 'right' }) + 6 : 0; this.num(has ? r[1] : '–', x1 - u, y + 35, 24, TEXT, true);
        });
    }
    /** the run lit in the list of results */
    drawPast(list) {
        const l = this.menu, m = this.m, L = LISTS[list], e = l.rows[l.foc], runs = m.runs(list), q = (e && e.r.past) || runs[0], x0 = l.x0, x1 = x0 + l.w0;
        if (!q) { this.t('No results yet', x0, 43, 18, HEAD); this.t('Every finished run is listed here with its day and time', x0, 74, 16, DIM); return; }
        const k = this.main(list, q), v = q.times[k], best = m.best(list, k);
        this.t(day(q.at) + ', ' + clock(q.at), x0, 43, 18, HEAD);
        const w = this.num(v.toFixed(L.d), x0, 139, 104); this.t(L.u, x0 + w + 10, 139, 26, DIM);
        const nw = this.t(L.name(k), x0, 180, 18, TEXT); this.t(v <= best ? 'Your best' : 'Best ' + best.toFixed(L.d) + ' ' + L.u, x0 + nw + 14, 180, 18, DIM);
        this.column(L.title, this.keys(list, q).map((n) => [L.name(n), q.times[n].toFixed(L.d), L.u, n === k]), x0 + 440, x1);
    }
    keys(list, q) { return Object.keys(list === 'results' ? RUNS : STOPS).filter((k) => q.times[k] !== undefined); }
    /** the time that stands for a run: the one picked, or its first */
    main(list, q) { const k = this.m.set[LISTS[list].pick]; return q.times[k] !== undefined ? k : this.keys(list, q)[0]; }
    /** the way the car is pushed: up is accelerating, left is a left turn */
    drawG() {
        const x0 = this.menu.x0, x1 = x0 + this.menu.w0, cv = this.cv, m = this.m, s = m.set, cx = x0 + 170, cy = 191, k = 150 / s.scale, lim = (v) => Math.max(-162, Math.min(162, v));
        [1, 2, 3].forEach((i) => { cv.polyline(ring(cx, cy, 50 * i), 1, LINE); this.t((s.scale / 3 * i).toFixed(1), cx + 4, cy - 50 * i + 16, 16, DIM); });
        cv.fillRect(cx - 168, cy - 0.5, 336, 1, LINE); cv.fillRect(cx - 0.5, cy - 168, 1, 336, LINE);
        const at = (lat, long) => [cx + lim(-lat * k), cy + lim(-long * k)];
        if (s.trail && m.trail.length > 1) cv.polyline(m.trail.map((p) => at(p[1], p[2])), 2, HEAD);
        if (m.g.known) { const p = at(m.g.lat, m.g.long); cv.circle(p[0], p[1], 9, TEXT); }
        const x = x0 + 380, cw = (x1 - x - 30) / 2, p = m.peaks;
        this.t(m.g.known ? 'Now' : 'Waiting for the sensors', x, 38, 18, m.g.known ? HEAD : WARN);
        const w = this.num(m.g.known ? Math.hypot(m.g.lat, m.g.long).toFixed(2) : '–', x, 104, 72); this.t('g', x + w + 8, 104, 22, DIM);
        this.t('Highest this drive', x, 140, 16, DIM); cv.fillRect(x, 151, x1 - x, 1, HLINE);
        [['Left', p.left], ['Right', p.right], ['Braking', p.brake], ['Accelerating', p.accel]].forEach((r, i) => {
            const px = x + (i % 2) * (cw + 30), y = 152 + (i >> 1) * 76;
            this.t(r[0], px, y + 25, 16, DIM); const v = this.num(r[1].toFixed(2), px, y + 58, 26); this.t('g', px + v + 6, y + 58, 16, DIM); cv.fillRect(px, y + 75, cw, 1, LINE);
        });
    }
    drawDyno() {
        const x0 = this.menu.x0, x1 = x0 + this.menu.w0, cv = this.cv, m = this.m, s = m.set, cw = x1 - x0, run = m.dyno[0], old = s.compare && m.dyno[1], a = run && m.curve(run), b = old && m.curve(old), st = m.pull.state;
        const say = st === 'pull' ? 'Measuring. Keep full throttle' : st === 'armed' ? (m.rpm === null || m.long === null || m.speed === null ? 'Waiting for the car' : m.pull.short && m.now() - m.pull.short < 5000 ? 'Too short. Go from 2,000 rpm to the limiter' : 'Ready. Full throttle in ' + GEAR[s.gear]) : '';
        this.t(say, x1, 37, 16, st === 'pull' || m.pull.short ? WARN : HEAD, { align: 'right' });
        const value = (x, title, c, v, unit) => { this.t(title, x, 37, 16, c); const w = this.num(v, x, 84, 44); return Math.max(w + 10 + this.t(unit, x + w + 10, 84, 18, DIM), this.wide(title, 16)); };
        const w = value(x0, 'Power ' + (s.wheels ? 'at the wheels' : 'at the engine') + ', estimated', HEAD, a ? whole(a.hp) : '–', a ? 'hp at ' + whole(a.hpAt) + ' rpm' : 'hp');
        value(x0 + w + 44, 'Torque', DIM, a ? whole(a.nm) : '–', a ? 'Nm at ' + (a.nmTo - a.nmFrom > 300 ? whole(a.nmFrom) + ' to ' : '') + whole(a.nmTo - a.nmFrom > 300 ? a.nmTo : a.nmFrom) + ' rpm' : 'Nm');
        const up = (k, v, step) => { while (v > k) k += step; return k; }, all = [a, b].filter(Boolean), hpMax = up(600, Math.max.apply(null, [0].concat(all.map((q) => q.hp))), 200), nmMax = up(800, Math.max.apply(null, [0].concat(all.map((q) => q.nm))), 200);
        const X = (r) => x0 + 44 + (r - 1000) / 6400 * (cw - 88), Y = (v, max) => 300 - v / max * 180;
        [0, 1, 2, 3, 4].forEach((i) => { const y = 300 - i * 45; cv.fillRect(x0 + 44, y, cw - 88, 1, LINE); this.t(hpMax / 4 * i, x0 + 38, y + 5, 16, HEAD, { align: 'right' }); this.t(nmMax / 4 * i, x1 - 38, y + 5, 16, DIM); });
        for (let r = 1000; r <= 7000; r += 1000) this.t(whole(r), X(r), 321, 16, DIM, { align: 'center' });
        this.t('rpm', x0 + cw / 2, 339, 16, DIM, { align: 'center' });
        const line = (q, i, max) => q.pts.filter((p) => p[0] >= 1000 && p[0] <= 7400).map((p) => [X(p[0]), Y(p[i], max)]);
        const dash = (pts, wd) => { let on = 6, gap = false; for (let i = 1; i < pts.length; i++) { let p = pts[i - 1], len = Math.hypot(pts[i][0] - p[0], pts[i][1] - p[1]); while (len > 0) { const d = Math.min(on, len), q = [p[0] + (pts[i][0] - p[0]) * d / len, p[1] + (pts[i][1] - p[1]) * d / len]; if (!gap) cv.line(p[0], p[1], q[0], q[1], wd, OLD); p = q; len -= d; on -= d; if (on <= 0) { gap = !gap; on = gap ? 5 : 6; } } } };
        if (b) { dash(line(b, 1, hpMax), 2); dash(line(b, 2, nmMax), 1.5); }
        if (a) { cv.polyline(line(a, 2, nmMax), 2, TEXT); cv.polyline(line(a, 1, hpMax), 3, HEAD); } else {
            this.t('No dyno run yet', x0 + cw / 2, 204, 19, TEXT, { align: 'center' });
            this.t(GEAR[s.gear] + ' gear, full throttle, 2,000 rpm to the limiter', x0 + cw / 2, 230, 16, DIM, { align: 'center' });
        }
        let lx = x0; const key = (c, h, label) => { if (h) cv.fillRect(lx, 362.5 - h / 2, 22, h, c); else [0, 11].forEach((d) => cv.fillRect(lx + d, 361.5, 7, 2, c)); lx += 28 + this.t(label, lx + 28, 368, 16, DIM) + 24; };
        key(HEAD, 3, 'Power, hp'); key(TEXT, 2, 'Torque, Nm'); if (b) key(OLD, 0, 'Last run, ' + when(old.at));
        if (a) this.t((run.air === null ? 'No air temperature, not corrected' : 'Air ' + Math.round(run.air) + ' °C, ' + (s.corr === 'none' ? 'not corrected' : CORR[s.corr])) + ', ' + GEAR[run.gear] + ' gear', x1, 368, 16, DIM, { align: 'right' });
    }

    /* ---------- the lists ---------- */
    drop(key, label, about, list) { const m = this.m; return { key, label, about, choices: list.map((c) => ({ key: key + c[0], label: c[1], on: m.set[key] === c[0], run: () => m.change(key, c[0]) })) }; }
    box(key, label, about) { const m = this.m; return { key, label, about, box: true, on: m.set[key], run: () => m.change(key, !m.set[key]) }; }
    /** the runs to pick from, each with its best */
    picks(key, list, names, d, u) { const m = this.m; return names.map((n) => { const b = m.best(list, n[0]); return { key: key + n[0], label: n[1], value: b === null ? '' : 'best ' + b.toFixed(d) + ' ' + u, lit: m.set[key] === n[0], run: () => m.change(key, n[0]) }; }); }
    /** every run under its day, newest first */
    results(list) {
        const m = this.m, L = LISTS[list], runs = m.runs(list), n = runs.length, rows = []; let last = '';
        runs.forEach((q) => {
            const d = day(q.at), k = this.main(list, q); if (d !== last) rows.push({ head: d }); last = d;
            rows.push({ key: 'result' + q.at, label: L.name(k), value: q.times[k].toFixed(L.d) + ' ' + L.u, mark: clock(q.at), past: q, run: () => {} });
        });
        rows.push(n ? { head: 'All results' } : { key: 'none', label: 'No results yet', off: true }, n && { key: 'remove', label: 'Remove all results',
            run: () => this.menu.ask({ title: 'Remove all results?', text: (n === 1 ? 'The run on this page is' : 'All ' + n + ' runs on this page are') + ' removed. This cannot be undone.', yes: 'Remove', safe: true, run: () => m.clear(list) }) });
        return { title: 'Results', back: L.back, top: L.back, main: () => this.drawPast(list), rows };
    }
    page(key) {
        const m = this.m, s = m.set, rp = this.rp;
        if (key === 'timer') return { main: () => this.drawRun('timer'), rows: this.picks('mode', 'results', Object.keys(RUNS).map((k) => [k, RUNS[k]]), 2, 's').concat([{ key: 'results', label: 'Results', value: m.runs('results').length, to: 'results' }]) };
        if (key === 'results') return this.results('results');
        if (key === 'brake') return { main: () => this.drawRun('brake'), rows: this.picks('bmode', 'stops', Object.keys(STOPS).map((k) => [k, STOPS[k].label]), 1, 'm').concat([{ key: 'stops', label: 'Results', value: m.runs('stops').length, to: 'stops' }]) };
        if (key === 'stops') return this.results('stops');
        if (key === 'g') return { main: () => this.drawG(), rows: [this.box('trail', 'Trail of the last 5 seconds'), this.drop('scale', 'Scale', '', [1, 1.5, 2].map((v) => [v, v.toFixed(1) + ' g'])),
            { key: 'reset', label: 'Reset highest', run: () => this.menu.ask({ title: 'Reset the highest values?', text: 'Left, right, braking and accelerating start again from zero.', yes: 'Reset', run: () => m.resetPeaks() }) }] };
        if (key === 'dyno') {
            const on = m.pull.state !== 'off';
            return { main: () => this.drawDyno(), rows: [{ key: 'run', label: on ? 'Stop the run' : 'Start a dyno run', run: () => m.arm(!on) },
                this.drop('gear', 'Gear', '', [2, 3, 4].map((g) => [g, GEAR[g]])), this.drop('wheels', 'Show', '', [[true, 'At the wheels'], [false, 'At the engine, ' + Math.round(LOSS * 100) + '% loss added']]),
                this.box('compare', 'Compare with last run'), this.drop('corr', 'Correction', '', Object.keys(CORR).map((k) => [k, CORR[k]])), { key: 'air', label: 'Air pressure', value: '1,013 hPa, not measured' }] };
        }
        return { rows: [this.box('keep', 'Keep results', 'Saves every run in Results'), rp && { key: 'reports', label: 'Share reports', about: 'Sends errors and usage, never who you are', box: true, on: rp.on, run: () => rp.set(!rp.on) },
            this.drop('miles', 'Units', 'Speed in mph or km/h', [[true, 'Miles'], [false, 'Kilometres']]),
            { key: 'weight', label: 'Car weight', value: whole(s.weight) + ' kg', about: 'With driver and fuel, for the dyno. 1,800 kg fits an M2 automatic', v: s.weight, lo: WEIGHT[0], hi: WEIGHT[WEIGHT.length - 1], step: 50, set: (v) => m.change('weight', v) },
            this.menu.sideRow()] };
    }
}
module.exports = { View, when };
