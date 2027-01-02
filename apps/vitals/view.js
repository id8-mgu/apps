'use strict';
/** view.js - the pages: what the main view and the panel show, from the state in main.js */
const { Menu, C } = require('./kit/menu'), { PSI } = require('./car');
const TEXT = C.text, DIM = C.dim, HEAD = C.head, LINE = C.line, GO = C.go, WARN = C.warn, CRIT = C.crit;
const bow = (x, y, r, a0, a1) => { const o = []; for (let i = 0; i <= 18; i++) { const a = (a0 + (a1 - a0) * i / 18) * Math.PI / 180; o.push([x + r * Math.cos(a), y + r * Math.sin(a)]); } return o; };
const box = (x, y, w) => [[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]];
/* the far menu, its icons as lines in a 28 unit box */
const MENU = [
    { key: 'engine', name: 'Engine', oem: ['Motordynamic', 'MBoost'], icon: [[[4, 11], [8, 11], [8, 8], [17, 8], [17, 11], [20, 11], [22, 14], [24, 14], [24, 20], [22, 20], [20, 23], [9, 23], [7, 20], [4, 20], [4, 11]]] },
    { key: 'warm', name: 'Warm-up', oem: ['OilTemperature', 'EngineTemperature'], icon: [bow(14, 5, 2, 180, 360).concat(bow(14, 20.58, 5, -66.4, 246.4), [[12, 5]]), [[14, 11], [14, 19]]] },
    { key: 'tyres', name: 'Tyres', oem: ['TirePressure'], icon: [bow(14, 14, 11, 0, 360), bow(14, 14, 5, 0, 360), [[14, 3], [14, 9]], [[14, 19], [14, 25]], [[3, 14], [9, 14]], [[19, 14], [25, 14]]] },
    { key: 'trips', name: 'Trips', oem: ['RouteOverview', 'RouteSinceReset'], icon: [[[6, 24], [6, 4]], [[6, 5], [21, 5], [18, 9.5], [21, 14], [6, 14]]] },
    { key: 'options', name: 'Options', oem: ['Settings', 'MyVehicleSettings'], icon: [[[3, 8], [11, 8]], [[17, 8], [25, 8]], [[3, 20], [7, 20]], [[13, 20], [25, 20]], box(11, 5, 6), box(7, 17, 6)] },
];
const WARM = { oil: 90, cool: 80 }, HOT = { oil: 130, cool: 115 };
const G = {
    oil: { label: 'Oil temperature', unit: '°C', lo: 40, hi: 150, warm: WARM.oil, hot: HOT.oil, about: 'Warm at 90 °C' },
    cool: { label: 'Coolant', unit: '°C', lo: 40, hi: 130, warm: WARM.cool, hot: HOT.cool, about: 'Warm at 80 °C' },
    boost: { label: 'Boost', lo: 0, hi: 1.8 },
    rpm: { label: 'Revs', unit: 'rpm', lo: 0, hi: 7200, hot: 6800 },
    batt: { label: 'Battery', unit: '%', lo: 0, hi: 100, low: 40, about: 'In the 12 V battery' },
    out: { label: 'Outside', unit: '°C', lo: -20, hi: 50, about: '' },
};
const KEYS = Object.keys(G), TYRES = ['Front left', 'Front right', 'Rear left', 'Rear right'], LOW = 0.3;
const PERIODS = { last: 'Last trip', today: 'Today', week: 'Last 7 days', month: 'Last 30 days', own: 'Trip counter' };
const MILE = 1.609344, GALLON = 4.54609, NONE = '--';
/** 1234.5 -> 1,234.5 */
const fmt = (n, d) => { const s = Math.abs(n).toFixed(d || 0).split('.'); return (n < 0 && +s.join('.') ? '-' : '') + s[0].replace(/\B(?=(\d{3})+$)/g, ',') + (s[1] ? '.' + s[1] : ''); };
const two = (n) => ('0' + n).slice(-2);
const clock = (t) => { const d = new Date(t); return two(d.getHours()) + ':' + two(d.getMinutes()); };
const MONTHS = 'January February March April May June July August September October November December'.split(' ');
/** 2 January, with the year where that is not this one */
const date = (t) => { const d = new Date(t), y = d.getFullYear(); return d.getDate() + ' ' + MONTHS[d.getMonth()] + (y === new Date().getFullYear() ? '' : ' ' + y); };
const pence = (p) => Math.round(p * 100) + 'p a litre';
const known = (x) => x !== null && x !== undefined;

class View {
    /** m: { car, opts, trips, peaks, hist, minutes(), set(key, value), resetTrips(), resetOwn() } */
    constructor(m, reports) {
        this.reports = reports && reports.url ? reports : null;      // (the kit's switch for error and usage reports)
        this.m = m; this.sel = 'oil';
        this.menu = new Menu({ items: MENU, page: (key) => this.page(key), side: { get: () => m.opts.menuRight, set: (v) => m.set('menuRight', v) } });
    }

    /* ---------- values in the units picked in Options ---------- */
    press(bar) { return !known(bar) ? NONE : this.m.opts.psi ? fmt(bar * PSI) : fmt(bar, 1); }
    get pUnit() { return this.m.opts.psi ? 'psi' : 'bar'; }
    unit(k) { return k === 'boost' ? this.pUnit : G[k].unit; }
    num(k, v) { return k === 'boost' ? this.press(v) : known(v) ? fmt(v) : NONE; }
    dist(km) { const d = this.m.opts.miles ? km / MILE : km; return fmt(d, d < 999.95 ? 1 : 0); }
    get dUnit() { return this.m.opts.miles ? 'miles' : 'km'; }
    /** [colour of the bar, words, colour of the words] */
    judge(k) {
        const g = G[k], v = this.m.car[k];
        if (!known(v)) return [LINE, 'No value from the car', DIM];
        if (g.hot && v >= g.hot) return [CRIT, k === 'rpm' ? 'Near the limit' : 'Too hot', CRIT];
        if (g.low && v < g.low) return [WARN, 'Low', WARN];
        if (g.warm && v < g.warm) return [WARN, 'Not warm yet', DIM];
        return [HEAD, g.warm || g.low ? 'Normal' : '', DIM];
    }
    part(k, v) { return known(v) ? Math.max(0, Math.min(1, (v - G[k].lo) / (G[k].hi - G[k].lo))) : 0; }

    /* ---------- the main view ---------- */
    /** six values beside the big one: { label, value, unit, f, c, vc, lc, run } */
    tiles(list, x, w) {
        const l = this.menu, tw = (w - 30) / 2;
        list.forEach((t, i) => {
            const tx = x + (i % 2) * (tw + 30), y = 26 + Math.floor(i / 2) * 110;
            l.fit(t.label, tx, y + 26, 16, t.lc || DIM, tw);
            l.number(t.value, tx, y + 72, 44, t.vc || TEXT, t.unit, 16);
            if (t.f !== undefined) l.meter(tx, y + 90, tw, 4, t.f, t.c);
            l.cv.fillRect(tx, y + 109, tw, 1, LINE);
            if (t.run) l.tap(tx, y, tw, 110, 'tile' + i, t.run);
        });
    }
    drawEngine() {
        const l = this.menu, m = this.m, k = this.sel, g = G[k], j = this.judge(k), x = l.x0, w = 330;
        l.t(g.label, x, 44, 18, HEAD);
        l.number(this.num(k, m.car[k]), x, 134, 96, j[0] === CRIT ? CRIT : TEXT, this.unit(k), 22);
        l.meter(x, 166, w, 8, this.part(k, m.car[k]), j[0]);
        l.t(this.num(k, g.lo), x, 197, 16, DIM); l.t(j[1], x + w / 2, 197, 16, j[2], { align: 'center' }); l.t(this.num(k, g.hi), x + w, 197, 16, DIM, { align: 'right' });
        l.t('Last minute', x, 233, 16, DIM);
        const more = k === 'boost' || k === 'rpm' ? 'Highest today ' + this.num(k, m.peaks[k]) + ' ' + this.unit(k) : g.about;
        if (more) l.t(more, x + w, 233, 16, DIM, { align: 'right' });
        [295, 347].forEach((y) => l.cv.fillRect(x, y, w, 1, LINE));
        const h = m.hist[k], n = h.length; let run = [];
        const line = () => { if (run.length > 1) l.cv.polyline(run, 2, HEAD); run = []; };
        h.forEach((v, i) => { if (known(v)) run.push([x + w - (n - 1 - i) * w / 119, 347 - this.part(k, v) * 100]); else line(); });
        line();
        this.tiles(KEYS.map((q) => { const c = this.judge(q)[0]; return { label: G[q].label, value: this.num(q, m.car[q]), unit: this.unit(q), f: this.part(q, m.car[q]), c, vc: c === CRIT ? CRIT : TEXT, lc: q === k ? HEAD : DIM, run: () => { this.sel = q; l.foc = -1; } }; }), x + w + 30, l.w0 - w - 30);
    }
    drawWarm() {
        const l = this.menu, m = this.m, x = l.x0, w = l.w0, cold = m.opts.revCold, mins = m.minutes(), car = m.car;
        const some = known(car.oil) && known(car.cool), ok = some && car.oil >= WARM.oil && car.cool >= WARM.cool, left = known(mins) ? ', about ' + mins + ' min' : '';
        l.t(!some ? 'Warm-up' : ok ? 'Oil and coolant are warm' : cold ? 'Keep the revs below' : 'Warming up', x, 44, 18, HEAD);
        if (!some) l.t('Waiting for the car', x, 112, 44, TEXT);
        else if (ok) l.t('Warm', x, 116, 72, GO);
        else if (cold) l.number(fmt(cold), x, 116, 72, TEXT, 'rpm', 26);
        else if (known(mins)) { const a = l.t('About ', x, 116, 72, TEXT); l.number(String(mins), x + a, 116, 72, TEXT, 'min', 26); } else l.t('Not warm yet', x, 116, 72, TEXT);
        l.t(!some ? 'Oil and coolant temperature have not arrived yet' : ok ? 'Full revs are fine' : car.oil < WARM.oil ? 'Until the oil is at 90 °C' + left : 'Until the coolant is at 80 °C' + left, x, 143, 16, DIM);
        l.cv.fillRect(x, 168, w, 1, LINE);
        ['oil', 'cool'].forEach((k, i) => {
            const y = 169 + i * 62, v = car[k], t = WARM[k], warm = known(v) && v >= t, bw = w - 150 - 170;
            l.t(G[k].label, x, y + 37, 19, TEXT);
            l.meter(x + 150, y + 27, bw, 8, this.part(k, v), warm ? GO : WARN);
            l.cv.fillRect(x + 150 + bw * this.part(k, t) - 1, y + 18, 2, 26, TEXT);
            const u = warm ? '°C, warm' : 'of ' + t + ' °C', uw = l.wide(u, 16);
            l.t(u, x + w, y + 38, 16, DIM, { align: 'right' });
            l.t(this.num(k, v), x + w - uw - 6, y + 38, 24, TEXT, { font: 'mnum', align: 'right' });
            l.cv.fillRect(x, y + 61, w, 1, LINE);
        });
    }
    low(i) { const c = this.m.car; return known(c.press[i]) && known(c.target[i]) && c.press[i] < c.target[i] - LOW; }
    drawTyres() {
        const l = this.menu, c = this.m.car, x = l.x0, w = (l.w0 - 60) / 2, some = c.press.some(known), low = TYRES.filter((t, i) => this.low(i));
        const every = c.press.every(known) && c.target.every(known);
        l.t(low.length ? 'Pressure low, check the tyre' + (low.length > 1 ? 's' : '') : !some ? 'Waiting for the car' : every ? 'All tyres at the right pressure' : 'Tyre pressures', x, 44, 18, low.length ? WARN : HEAD);
        TYRES.forEach((name, i) => {
            const tx = x + (i % 2) * (w + 60), y = 60 + Math.floor(i / 2) * 148, bad = this.low(i);
            l.t(name, tx, y + 27, 16, DIM);
            l.number(this.press(c.press[i]), tx, y + 82, 56, bad ? WARN : TEXT, this.pUnit, 18);
            const u = l.wide('°C', 16); l.t('°C', tx + w, y + 82, 16, DIM, { align: 'right' });
            l.t(known(c.temp[i]) ? fmt(c.temp[i]) : NONE, tx + w - u - 6, y + 82, 26, TEXT, { font: 'mnum', align: 'right' });
            l.meter(tx, y + 98, w, 4, known(c.press[i]) ? c.press[i] / 3.2 : 0, bad ? WARN : HEAD);
            l.t(known(c.target[i]) ? 'Target ' + this.press(c.target[i]) + ' ' + this.pUnit : 'No target from the car', tx, y + 125, 16, DIM);
            l.cv.fillRect(tx, y + 144, w, 1, LINE);
        });
    }
    when(kind, o, now) {
        if (kind === 'today') return 'Since midnight';
        if (kind === 'own') return o.since ? 'Since ' + date(o.since) + ', ' + clock(o.since) : 'Starts with the next drive';
        if (kind !== 'last') { const d = new Date(now); return date(new Date(d.getFullYear(), d.getMonth(), d.getDate() - (kind === 'week' ? 6 : 29), 12)) + ' to ' + date(now); }
        if (!o.start) return 'No trip recorded yet';
        const day = date(o.start) === date(now) ? 'Today' : date(o.start);
        return day + (o.live ? ', since ' + clock(o.start) : ', ' + clock(o.start) + ' to ' + clock(o.end));
    }
    /** how long, as [number, unit] */
    time(ms) { const mins = Math.round(ms / 60000); return mins < 120 ? [String(mins), 'min'] : [fmt(ms / 3600000, ms < 3.6e8 ? 1 : 0), 'hours']; }
    drawTank(x, w, mi, car) {
        const l = this.menu;
        l.cv.fillRect(x, 270, w, 1, LINE);
        l.t('Fuel in the tank', x, 298, 16, DIM); l.number(known(car.fuel) ? fmt(car.fuel) : NONE, x, 344, 44, known(car.fuel) && car.fuel < 8 ? WARN : TEXT, 'litres', 16);
        l.t('Range', x + 175, 298, 16, DIM); l.number(known(car.range) ? fmt(mi ? car.range / MILE : car.range) : NONE, x + 175, 344, 44, TEXT, this.dUnit, 16);
    }
    /** a trip, a period, or (past) the drive that is lit in the list */
    drawTrips(past) {
        const l = this.menu, m = this.m, o = m.opts, now = Date.now(), kind = past ? 'last' : o.trip, t = past ? m.trips.drive(Math.max(0, l.foc)) : m.trips.total(kind, now), x = l.x0, w = 330, mi = o.miles, car = m.car;
        if (!t) { l.t('Past drives', x, 44, 18, HEAD); l.t('No drives yet', x, 112, 44, TEXT); l.t('Each drive is added once it has ended', x, 143, 16, DIM); return; }
        const h = t.ms / 3600000, L = t.litres, long = this.time(t.ms);
        l.t(past ? 'Past drive' : kind === 'last' && t.live ? 'This trip' : PERIODS[kind], x, 44, 18, HEAD);
        l.number(this.dist(t.km), x, 134, 96, TEXT, this.dUnit, 22);
        l.fit(this.when(kind, t, now), x, 165, 16, DIM, w);
        if (L === null) l.wrap('Fuel used, consumption and cost appear once the app has checked them against the tank.', x, 200, 16, DIM, w, 21, 3);
        if (!past) this.drawTank(x, w, mi, car);
        const speed = h > 0.008 ? t.km / h : null, use = L && t.km >= 1 ? (mi ? t.km / MILE / (L / GALLON) : L / t.km * 100) : null, cost = L === null ? null : L * o.price;
        this.tiles([
            { label: 'Time', value: long[0], unit: long[1] },
            { label: 'Average speed', value: speed === null ? NONE : fmt(mi ? speed / MILE : speed), unit: mi ? 'mph' : 'km/h' },
            { label: 'Consumption', value: use === null ? NONE : fmt(use, 1), unit: mi ? 'mpg' : 'l/100 km' },
            { label: 'Fuel used', value: L === null ? NONE : fmt(L, L < 100 ? 1 : 0), unit: 'litres' },
            { label: 'Cost', value: cost === null ? NONE : '£' + fmt(cost, cost < 100 ? 2 : 0), unit: '' },
            past ? { label: 'Fuel price', value: fmt(o.price * 100), unit: 'p a litre' } : { label: 'Drives', value: String(t.n), unit: '' },
        ], x + w + 30, l.w0 - w - 30);
    }

    /* ---------- the lists ---------- */
    drop(key, label, about, list) { return { key, label, about, choices: list.map((c) => ({ key: key + c[0], label: c[1], on: this.m.opts[key] === c[0], run: () => this.m.set(key, c[0]) })) }; }
    value(k, o) { return Object.assign({ key: 'row-' + k, label: G[k].label, value: this.num(k, this.m.car[k]) + ' ' + this.unit(k), lit: this.sel === k, run: () => { this.sel = k; } }, o); }
    page(key) {
        const m = this.m, o = m.opts, car = m.car;
        if (key === 'engine') return { main: () => this.drawEngine(), rows: KEYS.map((k) => this.value(k)) };
        if (key === 'warm') return { main: () => this.drawWarm(), rows: ['oil', 'cool'].map((k) => this.value(k, { run: null, lit: false })).concat([this.drop('revCold', 'Rev limit while cold', '', [4000, 4500, 5000, 5500].map((r) => [r, fmt(r) + ' rpm']).concat([[0, 'Not used']]))]) };
        if (key === 'tyres') return { main: () => this.drawTyres(), rows: TYRES.map((t, i) => ({ key: 'tyre' + i, label: t, warn: this.low(i), value: this.press(car.press[i]) + ' ' + this.pUnit + ', ' + (known(car.temp[i]) ? fmt(car.temp[i]) : NONE) + ' °C' })) };
        if (key === 'drives') return { title: 'Past drives', back: 'trips', top: 'trips', main: () => this.drawTrips(true), rows: m.trips.drives.length ? m.trips.drives.map((d, i) => ({
            key: 'drive' + i, label: date(d.start) + ', ' + clock(d.start), sub: this.dist(d.km) + ' ' + this.dUnit + ', ' + this.time(d.ms).join(' '), run: () => {} })) : [{ key: 'none', label: 'No drives yet', off: true }] };
        if (key === 'trips') return { main: () => this.drawTrips(), rows: [this.drop('trip', 'Show', '', Object.keys(PERIODS).map((k) => [k, k === 'last' && m.trips.cur ? 'This trip' : PERIODS[k]])),
            { key: 'drives', label: 'Past drives', value: String(m.trips.drives.length), to: 'drives' },
            { key: 'resetOwn', label: 'Reset trip counter', run: () => this.menu.ask({ title: 'Reset the trip counter?', text: 'It starts again from zero now. Your other trips and past drives stay.', yes: 'Reset', run: () => m.resetOwn() }) },
            { key: 'reset', label: 'Reset trips', run: () => this.menu.ask({ title: 'Reset all trips?', text: 'Clears past drives, Last trip, Today, Last 7 days and Last 30 days. The trip counter stays.', yes: 'Reset', run: () => m.resetTrips() }) }] };
        const box = (k, label, about) => ({ key: k, label, about, box: true, on: o[k], run: () => m.set(k, !o[k]) }), rep = this.reports;
        return { rows: [box('msgWarm', 'Warm-up message', 'Shown in this app when oil and coolant are warm'), box('msgHot', 'Too hot message', 'Shown in this app when oil or coolant runs hot'),
            rep && { key: 'reports', label: 'Share reports', about: 'Sends errors and usage, never who you are', box: true, on: rep.on, run: () => rep.set(!rep.on) },
            this.drop('miles', 'Distance', 'Also sets mph and mpg, or km/h and l/100 km', [[true, 'Miles'], [false, 'Kilometres']]), this.drop('psi', 'Pressure', 'For boost and the tyres', [[true, 'psi'], [false, 'bar']]),
            { key: 'price', label: 'Fuel price', value: pence(o.price), about: 'Used for the cost of each trip, also the ones already made', v: o.price, lo: 0.5, hi: 3, step: 0.01, set: (v) => m.set('price', v) },
            this.menu.sideRow()] };
    }
}
module.exports = { View, KEYS, WARM, HOT, fmt };
