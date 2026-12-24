'use strict';
/**
 * view.js - the app's one screen, 1440 x 382 (half of iDrive 8's pixels): the measurements, the page beside them (it can be
 * hidden) and the menu at the driver's edge.
 */
const { RUNS, STOPS, SET, LOSS, MPH } = require('./model');
const PW = 460, MW = 142, W = 1440, H = 382, STRIP = 44;
const TEXT = '#ffffff', DIM = '#a9c4d6', HEAD = '#22a2f2', LINE = '#2b516f', HLINE = '#156cb8', RED = '#e2200f', OFF = '#718899', WARN = '#ffd200', OLD = '#5c6f7d';
const hex2 = (v) => ('0' + Math.round(v).toString(16)).slice(-2);
const mix = (h, a, b) => '#' + [1, 3, 5].map((i) => { const x = parseInt(a.substr(i, 2), 16); return hex2(x + (parseInt(b.substr(i, 2), 16) - x) * h); }).join('');
const ramp = (mid) => [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => { const f = i / 8; return f < mid ? mix(f / mid, '#1a70bf', '#0d3f68') : mix((f - mid) / (1 - mid), '#0d3f68', '#0b3757'); });
const ROWLIT = ramp(0.65), TABLIT = ramp(0.85);
const box = (x, y, w) => [[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]];
const ring = (x, y, r) => { const o = []; for (let i = 0; i <= 32; i++) o.push([x + r * Math.sin(i * Math.PI / 16), y - r * Math.cos(i * Math.PI / 16)]); return o; };
const ICON = {
    timer: [ring(14, 17, 8), [[14, 17], [18, 13]], [[11, 3.5], [17, 3.5]], [[14, 3.5], [14, 9]]],
    g: [ring(14, 14, 11), [[3, 14], [25, 14]], [[14, 3], [14, 25]]],
    brake: [ring(14, 14, 10), ring(14, 14, 4), [[21, 5.5], [24, 2.5]]],
    dyno: [[[3, 4], [3, 24], [25, 24]], [[5, 21], [8, 20], [11, 17], [14, 12], [17, 8], [20, 6.5], [24, 9]]],
    options: [[[3, 8], [11, 8]], [[17, 8], [25, 8]], [[3, 20], [7, 20]], [[13, 20], [25, 20]], box(11, 5, 6), box(7, 17, 6)],
};
const MENU = [['timer', 'Timer'], ['g', 'G-Force'], ['brake', 'Braking'], ['dyno', 'Dyno'], ['options', 'Options']];
const PARENT = { results: 'timer', scale: 'g', stops: 'brake', show: 'dyno', corr: 'dyno', gear: 'dyno', units: 'options', weight: 'options', side: 'options' };
const GEAR = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'], CORR = { din: 'DIN 70020', sae: 'SAE J1349', none: 'None' };
const comma = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ','), whole = (v) => comma(String(Math.round(v)));
const two = (n) => ('0' + n).slice(-2);
/** when: "Today 13:20", "Sat 11:05", "12 Dec 11:05" */
function when(at) {
    const d = new Date(at), n = new Date(), t = ' ' + two(d.getHours()) + ':' + two(d.getMinutes()), days = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
    return (days === 0 ? 'Today' : days > 0 && days < 7 ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()] : d.getDate() + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]) + t;
}

class View {
    /** reports: the kit's switch for sending errors and usage */
    constructor(model, reports) { this.m = model; this.rp = reports && reports.url ? reports : null; this.full = false; this.page = 'timer'; this.y = 0; this.max = 0; this.pop = null; }
    open(page) { this.page = page; this.full = false; this.y = 0; }
    get top() { return PARENT[this.page] || this.page; }

    /* ---------- drawing ---------- */
    t(s, x, y, size, c, o) { return this.cv.text(String(s), x, y, size, c, Object.assign({ literal: true }, o)); }
    wide(s, size) { return this.cv.textWidth(String(s), size, { literal: true }); }
    fit(s, x, y, size, c, w) { s = String(s); if (this.wide(s, size) > w) { while (s.length > 1 && this.wide(s + '...', size) > w) s = s.slice(0, -1); s += '...'; } return this.t(s, x, y, size, c); }
    /** a readout in the M digits, every digit equally wide so that a running number stands still. -> its width */
    num(s, x, y, size, c, right) {
        s = String(s);
        const o = { literal: true, font: 'mnum' }, w = (q) => this.cv.textWidth(q, size, o), cell = w('0'), ws = Array.from(s).map((q) => (/\d/.test(q) ? cell : w(q))), sum = ws.reduce((a, b) => a + b, 0);
        let px = right ? x - sum : x;
        Array.from(s).forEach((q, i) => { this.cv.text(q, px + (ws[i] - w(q)) / 2, y, size, c || TEXT, o); px += ws[i]; });
        return sum;
    }
    chev(x, y, k, c, w, d) { d = d || 1; this.cv.polyline([[x - 2 * k * d, y - 4.5 * k], [x + 2 * k * d, y], [x - 2 * k * d, y + 4.5 * k]], w, c); }
    lit(x, y, w, h, s, stops) { this.cv.rampRect(x, y, w - s, h, 0, stops, x, w); this.cv.fill([[x + w - s, y], [x + w, y], [x + w - s, y + h]], stops[8]); }
    tap(x, y, w, h, key, run) { this.cv.target(x, y, w, h, run, key, 2); }
    kmh(v) { return Math.round(this.m.set.miles ? v / MPH : v); }
    get unit() { return this.m.set.miles ? 'mph' : 'km/h'; }

    /* ---------- timer and braking share one layout ---------- */
    drawRun(x0, x1) {
        const m = this.m, s = m.set, top = this.top, v = m.speed; let o;
        if (top === 'brake') {
            const b = m.brakes, r = b.last && b.last.result[s.bmode], on = b.state === 'braking', far = on ? b.distance(s.bmode) : null, best = m.best('stops', s.bmode), quit = b.releasedAt !== null && m.now() - b.releasedAt < 4000;
            o = { say: on ? 'Braking' : quit ? 'Brake released. Stop not counted' : v !== null && v >= STOPS[s.bmode].v ? 'Ready. Brake hard to start' : 'Drive above ' + STOPS[s.bmode].say + ' to start', busy: on || quit,
                big: r ? r.m.toFixed(1) : far !== null ? far.toFixed(1) : on || b.last ? '–' : '0.0', unit: 'm', name: STOPS[s.bmode].label, best: best === null ? '' : 'Best ' + best.toFixed(1) + ' m', max: 160 * MPH, title: 'This stop',
                rows: [['Time', r && r.s.toFixed(2), 's'], ['Distance', r && r.m.toFixed(1), 'm'], ['Highest braking', r && b.last.g.toFixed(2), 'g'], ['Speed when braking began', r && this.kmh(b.last.from), this.unit]] };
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
        const rx = x0 + 440; this.t(o.title, rx, 41, 16, DIM); this.cv.fillRect(rx, 52, x1 - rx, 1, HLINE);
        o.rows.forEach((r, i) => {
            const y = 53 + i * 54, has = r[1] !== undefined && r[1] !== false && r[1] !== null;
            this.t(r[0], rx, y + 33, 19, r[3] ? HEAD : TEXT); this.cv.fillRect(rx, y + 53, x1 - rx, 1, LINE);
            const u = has ? this.t(r[2], x1, y + 35, 18, DIM, { align: 'right' }) + 6 : 0; this.num(has ? r[1] : '–', x1 - u, y + 35, 24, TEXT, true);
        });
    }
    /** the way the car is pushed: up is accelerating, left is a left turn */
    drawG(x0, x1) {
        const cv = this.cv, m = this.m, s = m.set, cx = x0 + 170, cy = 191, k = 150 / s.scale, lim = (v) => Math.max(-162, Math.min(162, v));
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
    drawDyno(x0, x1) {
        const cv = this.cv, m = this.m, s = m.set, cw = x1 - x0, run = m.dyno[0], old = s.compare && m.dyno[1], a = run && m.curve(run), b = old && m.curve(old), st = m.pull.state;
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
        if (a) { cv.polyline(line(a, 2, nmMax), 2, TEXT); cv.polyline(line(a, 1, hpMax), 3, HEAD); } else this.t('No dyno run yet', x0 + cw / 2, 216, 19, DIM, { align: 'center' });
        let lx = x0; const key = (c, h, label) => { if (h) cv.fillRect(lx, 362.5 - h / 2, 22, h, c); else [0, 11].forEach((d) => cv.fillRect(lx + d, 361.5, 7, 2, c)); lx += 28 + this.t(label, lx + 28, 368, 16, DIM) + 24; };
        key(HEAD, 3, 'Power, hp'); key(TEXT, 2, 'Torque, Nm'); if (b) key(OLD, 0, 'Last run, ' + when(old.at));
        if (a) this.t((run.air === null ? 'Air temperature not known, not corrected' : 'Air ' + Math.round(run.air) + ' °C, ' + (s.corr === 'none' ? 'not corrected' : CORR[s.corr])) + ', ' + GEAR[run.gear] + ' gear', x1, 368, 16, DIM, { align: 'right' });
    }
    drawMain(x, w) {
        const top = this.top, lhd = this.m.set.lhd, x0 = x + (!this.full && lhd ? 48 : 30), x1 = x + w - (!this.full && !lhd ? 48 : 30);
        this.cv.fillRect(x, 0, w, H, '#03070c');
        if (top === 'g') this.drawG(x0, x1); else if (top === 'dyno') this.drawDyno(x0, x1); else this.drawRun(x0, x1);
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
            const now = this.top === m[0], c = now ? HEAD : TEXT, y = i * h, mid = y + h / 2;
            ICON[m[0]].forEach((p) => cv.polyline(p.map((q) => [x + MW / 2 - 14 + q[0], mid - 27 + q[1]]), 1.8, c));
            this.t(m[1], x + MW / 2, mid + 22, 16, c, { align: 'center' });
            this.tap(x, y, MW, h, 'menu-' + m[0], () => { if (now && !this.full) this.full = true; else this.open(m[0]); });
        });
    }
    /** a question over the main view; nothing else can be pressed until it is answered */
    drawPop(x, w) {
        const cv = this.cv, p = this.pop, px = x + (w - 580) / 2, y = 102;
        cv.fillRect(px - 1, y - 1, 582, 172, LINE); cv.fillRect(px, y, 580, 170, '#052337'); cv.fillRect(px, y, 580, 2, HEAD);
        this.t(p.title, px + 22, y + 38, 22, TEXT); this.t(p.text, px + 22, y + 72, 18, '#c6d8e4');
        cv.targets = [];
        cv.fillRect(px + 22, y + 151, 263, 1, LINE); this.t('Cancel', px + 153, y + 134, 18, TEXT, { align: 'center' }); this.tap(px + 22, y + 104, 263, 48, 'cancel', () => { this.pop = null; });
        this.lit(px + 295, y + 104, 263, 48, 14, TABLIT); this.t(p.yes, px + 420, y + 134, 18, TEXT, { align: 'center' }); this.tap(px + 295, y + 104, 263, 48, 'yes', () => { this.pop = null; p.run(); });
    }
    head(parts, back) {
        const cv = this.cv, x = this.px;
        cv.fillRect(x + 15, 39, PW - 30, 1, HLINE);
        let tx = x + 30;
        if (back) { this.chev(x + 37, 20, 2, RED, 2.6, -1); tx = x + 59; this.tap(x + 15, 0, 60, 39, 'back', () => this.open(back)); }
        parts.forEach((p, i) => { if (i) { this.chev(tx + 13, 20.5, 0.85, HEAD, 1.5); tx += 26; } tx += this.t(p, tx, 26.5, 18, HEAD); });
    }
    /** rows: { label, about, note, more, on, box, lit, off, run } */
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
            if (r.run && !r.off && b - a > 12) this.tap(x + 24, a, PW - 34, b - a, 'row-' + r.label, r.run);
        });
        cv.noclip();
        if (this.max) {
            const bh = Math.max(40, vis * vis / all), bar = { x: x + PW - 7, y: top + (vis - bh) * this.y / this.max, w: 3, h: bh };
            cv.fillRect(bar.x, top, 3, vis, '#5c6f7d60'); cv.fillRect(bar.x, bar.y, 3, bh, '#ffffff'); cv.scroll = { y: top, bar };
        }
    }
    drawPage() {
        const m = this.m, s = m.set, go = (page) => () => this.open(page), flip = (k) => () => m.change(k, !s[k]);
        const pick = (k, v, label, about) => ({ label, about, box: true, on: s[k] === v, lit: s[k] === v, run: () => m.change(k, v) });
        const best = (list, k, d, u) => { const b = m.best(list, k); return b === null ? 'No runs yet' : 'Best ' + b.toFixed(d) + ' ' + u; };
        const saved = (list, name, d, u) => m[list].map((r) => ({ label: r[1].toFixed(d) + ' ' + u, about: name(r[0]) + ', ' + when(r[2]) })).concat([{ label: 'Remove all results', about: m[list].length ? 'Removes ' + m[list].length + (m[list].length === 1 ? ' result' : ' results') : 'Nothing saved yet', off: !m[list].length,
            run: () => { this.pop = { title: 'Remove all results?', text: 'Everything on this page is removed. This cannot be undone.', yes: 'Remove', run: () => m.clear(list) }; } }]);
        const pages = {
            timer: () => Object.keys(RUNS).map((k) => pick('mode', k, RUNS[k], best('results', k, 2, 's'))).concat([{ label: 'Results', note: String(m.results.length), more: true, run: go('results') }]),
            results: () => saved('results', (k) => RUNS[k], 2, 's'),
            g: () => [{ label: 'Trail', about: 'Shows the last 5 seconds', box: true, on: s.trail, run: flip('trail') }, { label: 'Scale', note: s.scale.toFixed(1) + ' g', more: true, run: go('scale') },
                { label: 'Reset highest', about: 'Starts the four highest again', run: () => { this.pop = { title: 'Reset the highest values?', text: 'Left, right, braking and accelerating start again from zero.', yes: 'Reset', run: () => m.resetPeaks() }; } }],
            scale: () => [1, 1.5, 2].map((v) => pick('scale', v, v.toFixed(1) + ' g')),
            brake: () => Object.keys(STOPS).map((k) => pick('bmode', k, STOPS[k].label, best('stops', k, 1, 'm'))).concat([{ label: 'Results', note: String(m.stops.length), more: true, run: go('stops') }]),
            stops: () => saved('stops', (k) => STOPS[k].label, 1, 'm'),
            dyno: () => { const on = m.pull.state !== 'off'; return [{ label: on ? 'Stop the run' : 'Start a dyno run', about: on ? 'Ends without a result' : GEAR[s.gear] + ' gear, full throttle, 2,000 rpm to the limiter', lit: on, run: () => m.arm(!on) },
                { label: 'Show', note: s.wheels ? 'At the wheels' : 'At the engine', more: true, run: go('show') }, { label: 'Correction', note: CORR[s.corr], more: true, run: go('corr') },
                { label: 'Compare with last run', about: 'Last run as a dashed line', box: true, on: s.compare, run: flip('compare') }, { label: 'Gear', note: GEAR[s.gear], more: true, run: go('gear') }]; },
            show: () => [pick('wheels', true, 'At the wheels', 'Estimated from acceleration and car weight'), pick('wheels', false, 'At the engine', 'Adds ' + Math.round(LOSS * 100) + '% for gearbox and drive losses')],
            corr: () => [pick('corr', 'din', CORR.din, 'Corrected to 20 °C and 1,013 hPa'), pick('corr', 'sae', CORR.sae, 'Corrected to 25 °C and 990 hPa'), pick('corr', 'none', CORR.none, 'As measured'), { label: 'Only the temperature is measured', about: 'Air pressure is taken as 1,013 hPa' }],
            gear: () => [2, 3, 4].map((g) => pick('gear', g, GEAR[g], g === 3 ? 'Most even result' : '')),
            options: () => [{ label: 'Keep results', about: 'Saves every run in Results', box: true, on: s.keep, run: flip('keep') }].concat(this.rp ? [{ label: 'Share reports', about: 'Sends errors and usage, never who you are', box: true, on: this.rp.on, run: () => this.rp.set(!this.rp.on) }] : [], [{ label: 'Units', note: s.miles ? 'Miles' : 'Kilometres', more: true, run: go('units') },
                { label: 'Car weight', about: 'With driver and fuel, for the dyno', note: whole(s.weight) + ' kg', more: true, run: go('weight') }, { label: 'Driver side', note: s.lhd ? 'Left' : 'Right', more: true, run: go('side') }]),
            units: () => [pick('miles', true, 'Miles', 'Speed in mph'), pick('miles', false, 'Kilometres', 'Speed in km/h')],
            weight: () => SET.weight.slice().sort((a, b) => a - b).map((w) => pick('weight', w, whole(w) + ' kg', w === 1800 ? 'M2 automatic with driver and fuel' : '')),
            side: () => [pick('lhd', false, 'Right', 'Menu on the right, for right-hand drive'), pick('lhd', true, 'Left', 'Menu on the left, for left-hand drive')],
        };
        const top = this.top, sub = { results: 'Results', stops: 'Results', scale: 'Scale', show: 'Show', corr: 'Correction', gear: 'Gear', units: 'Units', weight: 'Car weight', side: 'Driver side' }[this.page], name = MENU.find((q) => q[0] === top)[1];
        this.head(sub ? [name, sub] : [name], sub && top);
        this.list(pages[this.page]());
    }
    draw(cv) {
        const lhd = this.m.set.lhd, w = W - MW - (this.full ? 0 : PW), x = lhd ? W - w : 0;
        this.cv = cv; this.max = 0; this.px = lhd ? MW : w; this.mx = x; this.mw = w;
        this.drawMain(x, w);
        this.drawMenu(lhd ? 0 : W - MW);
        if (!this.full) {
            const p = this.px;
            cv.gradientRect(p, 0, PW, H, [[0, '#062c43'], [0.38, '#06283e'], [0.78, '#052033'], [1, '#041b2c']]);
            cv.quad([[p, 0], [p + 231, 0], [p + 10.4, H], [p, H]], '#02111d8c');
            this.drawPage();
            this.arrow(lhd ? x : w - STRIP, lhd ? -1 : 1);
        }
        if (this.pop) this.drawPop(x, w);
    }
    /** a tap on the main view shows the page or hides it */
    tapMain(x) { if (!this.pop && x >= this.mx && x < this.mx + this.mw) this.full = !this.full; }
    /** the controller pushed towards the menu (names, or 4, 5 east and 10, 11 west) brings the page back */
    pushed(d) { if (this.full && (this.m.set.lhd ? /^(WEST|1[01]$)/ : /^(OST|[45]$)/).test(String(d))) this.full = false; }
    scroll(dy) { if (this.pop) return false; const y = Math.max(0, Math.min(this.max, this.y + dy)), moved = y !== this.y; this.y = y; return moved; }
}
module.exports = { View, when };
