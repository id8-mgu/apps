'use strict';
/** view.js - the pages: what the main view and the panel show, from the state in main.js */
const LOOK = require('./look'), { PSI } = require('./car');
const { TEXT, DIM, HEAD, LINE, GO, WARN, CRIT } = LOOK;
const MENU = [['engine', 'Engine'], ['warm', 'Warm-up'], ['tyres', 'Tyres'], ['trips', 'Trips'], ['options', 'Options']];
const TOPS = { revcold: 'warm', units: 'options', price: 'options', side: 'options' };
const WARM = { oil: 90, cool: 80 }, HOT = { oil: 130, cool: 115 };
const G = {
    oil: { label: 'Oil temperature', unit: '°C', lo: 40, hi: 150, warm: WARM.oil, hot: HOT.oil, about: 'Warm at 90 °C' },
    cool: { label: 'Coolant', unit: '°C', lo: 40, hi: 130, warm: WARM.cool, hot: HOT.cool, about: 'Warm at 80 °C' },
    boost: { label: 'Boost', lo: 0, hi: 1.8 },
    rpm: { label: 'Revs', unit: 'rpm', lo: 0, hi: 7200, hot: 6800 },
    batt: { label: 'Battery', unit: '%', lo: 0, hi: 100, low: 40, about: 'Charge in the 12 V battery' },
    out: { label: 'Outside', unit: '°C', lo: -20, hi: 50, about: 'Air temperature outside' },
};
const KEYS = Object.keys(G), TYRES = ['Front left', 'Front right', 'Rear left', 'Rear right'], LOW = 0.3;
const PERIODS = { last: 'Last trip', today: 'Today', week: 'Last 7 days', month: 'Last 30 days' };
const MILE = 1.609344, GALLON = 4.54609, NONE = '--';
/** 1234.5 -> 1,234.5 */
const fmt = (n, d) => { const s = Math.abs(n).toFixed(d || 0).split('.'); return (n < 0 && +s.join('.') ? '-' : '') + s[0].replace(/\B(?=(\d{3})+$)/g, ',') + (s[1] ? '.' + s[1] : ''); };
const two = (n) => ('0' + n).slice(-2);
const clock = (t) => { const d = new Date(t); return two(d.getHours()) + ':' + two(d.getMinutes()); };
const MONTHS = 'January February March April May June July August September October November December'.split(' ');
const date = (t) => { const d = new Date(t); return d.getDate() + ' ' + MONTHS[d.getMonth()]; };
const pence = (p) => Math.round(p * 100) + 'p a litre';
const known = (x) => x !== null && x !== undefined;

class View {
    /** m: { car, opts, trips, peaks, hist, minutes(), set(key, value), resetTrips() } */
    constructor(m, reports) {
        this.reports = reports && reports.url ? reports : null;      // (the kit's switch for error and usage reports)
        this.m = m; this.page = 'engine'; this.sel = 'oil'; this.ask = null; this.msg = null;
        this.look = new LOOK.Look(MENU, (p) => this.open(p));
        this.look.lhd = m.opts.lhd;
    }
    open(p) { this.page = p; this.look.reset(); }
    say(text) { this.msg = { text, until: Date.now() + 8000 }; }

    /* ---------- values in the units picked in Options ---------- */
    press(bar) { return !known(bar) ? NONE : this.m.opts.psi ? fmt(bar * PSI) : fmt(bar, 1); }
    get pUnit() { return this.m.opts.psi ? 'psi' : 'bar'; }
    unit(k) { return k === 'boost' ? this.pUnit : G[k].unit; }
    num(k, v) { return k === 'boost' ? this.press(v) : known(v) ? fmt(v) : NONE; }
    dist(km) { const d = this.m.opts.miles ? km / MILE : km; return fmt(d, d < 999.95 ? 1 : 0); }
    get dUnit() { return this.m.opts.miles ? 'miles' : 'km'; }
    dur(ms) { const m = Math.round(ms / 60000); return m < 120 ? m + ' min' : Math.floor(m / 60) + ' h ' + m % 60 + ' min'; }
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
        const l = this.look, tw = (w - 30) / 2;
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
        const l = this.look, m = this.m, k = this.sel, g = G[k], j = this.judge(k), x = l.x0, w = 360;
        l.t(g.label, x, 44, 18, HEAD);
        l.number(this.num(k, m.car[k]), x, 134, 96, j[0] === CRIT ? CRIT : TEXT, this.unit(k), 22);
        l.meter(x, 166, w, 8, this.part(k, m.car[k]), j[0]);
        l.t(this.num(k, g.lo), x, 197, 16, DIM); l.t(j[1], x + w / 2, 197, 16, j[2], { align: 'center' }); l.t(this.num(k, g.hi), x + w, 197, 16, DIM, { align: 'right' });
        l.t('Last minute', x, 233, 16, DIM);
        [295, 347].forEach((y) => l.cv.fillRect(x, y, w, 1, LINE));
        const h = m.hist[k], n = h.length; let run = [];
        const line = () => { if (run.length > 1) l.cv.polyline(run, 2, HEAD); run = []; };
        h.forEach((v, i) => { if (known(v)) run.push([x + w - (n - 1 - i) * w / 119, 347 - this.part(k, v) * 100]); else line(); });
        line();
        this.tiles(KEYS.map((q) => { const c = this.judge(q)[0]; return { label: G[q].label, value: this.num(q, m.car[q]), unit: this.unit(q), f: this.part(q, m.car[q]), c, vc: c === CRIT ? CRIT : TEXT, lc: q === k ? HEAD : DIM, run: () => { this.sel = q; } }; }), x + w + 36, l.w0 - w - 36);
    }
    drawWarm() {
        const l = this.look, m = this.m, x = l.x0, w = l.w0, cold = m.opts.revCold, mins = m.minutes(), car = m.car;
        const some = known(car.oil) && known(car.cool), ok = some && car.oil >= WARM.oil && car.cool >= WARM.cool, left = known(mins) ? ', about ' + mins + ' min' : '';
        l.t(!some ? 'Warm-up' : ok ? 'Oil and coolant are warm' : cold ? 'Keep the revs below' : 'Warming up', x, 44, 18, HEAD);
        if (!some) l.t('Waiting for the car', x, 112, 44, TEXT, { font: 'light' });
        else if (ok) l.t('Warm', x, 116, 72, GO, { font: 'light' });
        else if (cold) l.number(fmt(cold), x, 116, 72, TEXT, 'rpm', 26);
        else if (known(mins)) { const a = l.t('About ', x, 116, 72, TEXT, { font: 'light' }); l.number(String(mins), x + a, 116, 72, TEXT, 'min', 26); } else l.t('Not warm yet', x, 116, 72, TEXT, { font: 'light' });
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
        const l = this.look, c = this.m.car, x = l.x0, w = (l.w0 - 60) / 2, some = c.press.some(known), low = TYRES.filter((t, i) => this.low(i));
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
        if (kind !== 'last') { const d = new Date(now); return date(new Date(d.getFullYear(), d.getMonth(), d.getDate() - (kind === 'week' ? 6 : 29), 12)) + ' to ' + date(now); }
        if (!o.start) return 'No trip recorded yet';
        const day = date(o.start) === date(now) ? 'Today' : date(o.start);
        return day + (o.live ? ', since ' + clock(o.start) : ', ' + clock(o.start) + ' to ' + clock(o.end));
    }
    drawTrips() {
        const l = this.look, m = this.m, o = m.opts, now = Date.now(), t = m.trips.total(o.trip, now), x = l.x0, w = 360, mi = o.miles, h = t.ms / 3600000, L = t.litres, car = m.car;
        l.t(o.trip === 'last' && t.live ? 'This trip' : PERIODS[o.trip], x, 44, 18, HEAD);
        l.number(this.dist(t.km), x, 134, 96, TEXT, this.dUnit, 22);
        l.t(this.when(o.trip, t, now), x, 165, 16, DIM);
        l.cv.fillRect(x, 270, w, 1, LINE);
        l.t('Fuel in the tank', x, 298, 16, DIM); l.number(known(car.fuel) ? fmt(car.fuel) : NONE, x, 344, 44, known(car.fuel) && car.fuel < 8 ? WARN : TEXT, 'litres', 16);
        l.t('Range', x + 195, 298, 16, DIM); l.number(known(car.range) ? fmt(mi ? car.range / MILE : car.range) : NONE, x + 195, 344, 44, TEXT, this.dUnit, 16);
        const speed = h > 0.008 ? t.km / h : null, use = L && t.km >= 1 ? (mi ? t.km / MILE / (L / GALLON) : L / t.km * 100) : null, cost = L === null ? null : L * o.price, mins = Math.round(t.ms / 60000);
        this.tiles([
            { label: 'Time', value: mins < 120 ? String(mins) : fmt(h, 1), unit: mins < 120 ? 'min' : 'hours' },
            { label: 'Average speed', value: speed === null ? NONE : fmt(mi ? speed / MILE : speed), unit: mi ? 'mph' : 'km/h' },
            { label: 'Consumption', value: use === null ? NONE : fmt(use, 1), unit: mi ? 'mpg' : 'l/100 km' },
            { label: 'Fuel used', value: L === null ? NONE : fmt(L, 1), unit: 'litres' },
            { label: 'Cost', value: cost === null ? NONE : '£' + fmt(cost, cost < 100 ? 2 : 0), unit: '' },
            { label: 'Drives', value: String(t.n), unit: '' },
        ], x + w + 36, l.w0 - w - 36);
    }

    /* ---------- the panel ---------- */
    pick(key, v, label, about) { return { key: key + v, label, about, box: true, on: this.m.opts[key] === v, run: () => this.m.set(key, v) }; }
    value(k, about) { return { key: 'row-' + k, label: G[k].label, about: about || G[k].about, note: this.num(k, this.m.car[k]) + ' ' + this.unit(k), lit: this.page === 'engine' && this.sel === k, run: () => { this.sel = k; } }; }
    go(p) { return () => this.open(p); }
    panel() {
        const l = this.look, m = this.m, o = m.opts, now = Date.now(), pk = m.peaks, car = m.car;
        const P = {
            engine: () => { l.head(['Engine']); l.list([this.value('oil'), this.value('cool'), this.value('boost', 'Highest today ' + this.press(pk.boost) + ' ' + this.pUnit), this.value('rpm', 'Highest today ' + fmt(pk.rpm) + ' rpm'), this.value('batt'), this.value('out')]); },
            warm: () => {
                l.head(['Warm-up']);
                l.list(['oil', 'cool'].map((k) => Object.assign(this.value(k), { run: null })).concat([{ key: 'revcold', label: 'Rev limit while cold', about: 'Shown until the oil is warm', note: o.revCold ? fmt(o.revCold) + ' rpm' : 'Not used', more: true, run: this.go('revcold') }]));
            },
            revcold: () => { l.head(['Warm-up', 'Rev limit while cold'], this.go('warm')); l.list([4000, 4500, 5000, 5500].map((r) => this.pick('revCold', r, fmt(r) + ' rpm')).concat([this.pick('revCold', 0, 'Not used')])); },
            tyres: () => {
                l.head(['Tyres']);
                l.list(TYRES.map((t, i) => ({ key: 'tyre' + i, label: t, about: known(car.target[i]) ? 'Target ' + this.press(car.target[i]) + ' ' + this.pUnit : 'No target from the car', warn: this.low(i), note: this.press(car.press[i]) + ' ' + this.pUnit + ', ' + (known(car.temp[i]) ? fmt(car.temp[i]) : NONE) + ' °C' })));
            },
            trips: () => {
                l.head(['Trips']);
                const learning = m.trips.total(o.trip, now).litres === null;
                l.list(Object.keys(PERIODS).map((k) => { const t = m.trips.total(k, now); return this.pick('trip', k, k === 'last' && t.live ? 'This trip' : PERIODS[k], this.dist(t.km) + ' ' + this.dUnit + ', ' + this.dur(t.ms)); })
                    .concat([{ key: 'reset', label: 'Reset trips', about: 'Starts all four again from zero', run: () => { this.ask = { title: 'Reset all trips?', text: 'Last trip, Today, Last 7 days and Last 30 days start again from zero.', yes: 'Reset', run: () => m.resetTrips() }; } }]),
                learning ? 'Fuel used, consumption and cost appear once the app has checked them against the tank.' : null);
            },
            options: () => {
                l.head(['Options']);
                const box = (k, label, about) => ({ key: k, label, about, box: true, on: o[k], run: () => m.set(k, !o[k]) });
                l.list([box('msgWarm', 'Warm-up message', 'In this app, when oil and coolant are warm'), box('msgHot', 'Too hot message', 'In this app, when oil or coolant runs hot'),
                    this.reports && { key: 'reports', label: 'Share reports', about: 'Sends errors and usage, never who you are', box: true, on: this.reports.on, run: () => this.reports.set(!this.reports.on) },
                    { key: 'units', label: 'Units', note: (o.miles ? 'Miles, ' : 'Kilometres, ') + this.pUnit, more: true, run: this.go('units') },
                    { key: 'price', label: 'Fuel price', about: 'Used for the cost of each trip', note: pence(o.price), more: true, run: this.go('price') },
                    { key: 'side', label: 'Driver side', note: o.lhd ? 'Left' : 'Right', more: true, run: this.go('side') }].filter(Boolean));
            },
            units: () => { l.head(['Options', 'Units'], this.go('options')); l.list([this.pick('miles', true, 'Miles', 'mph and mpg'), this.pick('miles', false, 'Kilometres', 'km/h and l/100 km'), this.pick('psi', true, 'psi', 'Boost and tyre pressure'), this.pick('psi', false, 'bar', 'Boost and tyre pressure')]); },
            price: () => {
                l.head(['Options', 'Fuel price'], this.go('options'));
                const by = (d, label) => { const p = Math.round((o.price + d) * 100) / 100, off = p < 0.5 || p > 5; return { key: 'price' + d, label, about: off ? '' : pence(p), off, run: () => m.set('price', p) }; };
                l.list([by(0.01, '1p more'), by(-0.01, '1p less'), by(0.1, '10p more'), by(-0.1, '10p less')], 'Now ' + pence(o.price) + '. Trips you have already made use this price too.');
            },
            side: () => { l.head(['Options', 'Driver side'], this.go('options')); l.list([this.pick('lhd', false, 'Right', 'Menu on the right, for right-hand drive'), this.pick('lhd', true, 'Left', 'Menu on the left, for left-hand drive')]); },
        };
        P[this.page]();
    }
    draw(cv) {
        const l = this.look, top = TOPS[this.page] || this.page;
        l.lhd = this.m.opts.lhd; l.quiet = !!this.ask;      // (under a question nothing else can be pressed)
        l.begin(cv, top);
        if (top === 'warm') this.drawWarm(); else if (top === 'tyres') this.drawTyres(); else if (top === 'trips') this.drawTrips(); else this.drawEngine();
        this.panel();
        if (this.msg && Date.now() < this.msg.until) l.toast(this.msg.text);
        l.hide();
        if (this.ask) { const a = this.ask; l.popup(a, (yes) => { this.ask = null; if (yes) a.run(); }); } else l.flip();
        l.end();
    }
}
module.exports = { View, KEYS, WARM, HOT, fmt };
