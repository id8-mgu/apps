'use strict';
/**
 * Vitals - engine values, warm-up, tyres and trips. It only reads.
 *   car.js     the car's signals as plain values      trips.js   the trip computer
 *   view.js    the pages                              kit/menu.js   the menu, the same in all our apps
 * The trips are counted from when the head unit starts, also while the app is closed.
 * Log lines and error texts can be sent (Options, Share reports), so none may hold a trip's time, distance or fuel.
 */
const fs = require('fs'), path = require('path');
const mgu = require('./kit/mgu');
const { Trips, dayKey } = require('./trips');
const { View, KEYS, WARM, HOT } = require('./view');
const cars = require('./car');
require('./kit/fonts').add('mnum', require('./mnum'));

const OPTS = { trip: 'last', revCold: 4500, msgWarm: true, msgHot: true, miles: true, psi: true, price: 1.52, menuRight: false };
const TICK = 500, POINTS = 120;

function background(bg) {
    const { log, signals } = bg, file = path.join(bg.dataDir, 'state.json');
    let saved = null;
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') log.warn('state.json not read: ' + (e.code || e.name)); }
    saved = saved && typeof saved === 'object' ? saved : {};
    const opts = Object.assign({}, OPTS), old = saved.opts || {};
    Object.keys(OPTS).forEach((k) => { if (typeof old[k] === typeof OPTS[k]) opts[k] = old[k]; });
    if (['last', 'today', 'week', 'month', 'own'].indexOf(opts.trip) < 0) opts.trip = OPTS.trip;
    if (!(opts.price >= 0.5 && opts.price <= 5)) opts.price = OPTS.price;
    const car = cars.create(), m = { car, opts, trips: new Trips(saved.trips), peaks: Object.assign({ day: '', boost: 0, rpm: 0 }, saved.peaks), hist: {}, say: null };
    KEYS.forEach((k) => { m.hist[k] = []; });

    let timer = null, savedVer = m.trips.ver, wroteAt = Date.now();
    const write = () => {
        clearTimeout(timer); timer = null; savedVer = m.trips.ver; wroteAt = Date.now();
        try { fs.writeFileSync(file + '.new', JSON.stringify({ opts, trips: m.trips, peaks: m.peaks })); fs.renameSync(file + '.new', file); } catch (e) { log.warn('state.json not saved: ' + (e.code || e.name)); }
    };
    const soon = () => { if (!timer) timer = setTimeout(write, 1000); };
    m.set = (k, v) => { opts[k] = v; soon(); };
    m.resetTrips = () => { m.trips.reset(); soon(); };
    m.resetOwn = () => { m.trips.resetOwn(Date.now()); soon(); };

    /** minutes until the oil (or, once that is warm, the coolant) is warm, from how fast it has risen; null while that is not clear */
    let rise = [];
    m.minutes = () => {
        const k = car.oil !== null && car.oil < WARM.oil ? 'oil' : 'cool', a = rise[0], b = rise[rise.length - 1];
        if (!a || b.at - a.at < 60000 || a[k] === null || b[k] === null) return null;
        const rate = (b[k] - a[k]) / (b.at - a.at) * 60000, left = (WARM[k] - b[k]) / rate;
        return rate >= 1 && left <= 30 ? Math.max(1, Math.ceil(left)) : null;
    };
    let cold = false, hot = false, wasOn = false;
    const tick = () => {
        const now = Date.now(), on = car.rpm > 0, day = dayKey(now), both = car.oil !== null && car.cool !== null;
        if (m.peaks.day !== day) m.peaks = { day, boost: 0, rpm: 0 };
        ['boost', 'rpm'].forEach((k) => { if (car[k] > m.peaks[k]) m.peaks[k] = car[k]; });
        KEYS.forEach((k) => { const h = m.hist[k]; h.push(car[k]); if (h.length > POINTS) h.shift(); });
        const last = rise[rise.length - 1];
        if (!on || (last && now < last.at)) rise = [];
        else if (!last || now - last.at >= 10000) { rise.push({ at: now, oil: car.oil, cool: car.cool }); if (rise.length > 19) rise.shift(); }

        if (both && (car.oil < WARM.oil - 5 || car.cool < WARM.cool - 5)) cold = true;
        else if (cold && both && car.oil >= WARM.oil && car.cool >= WARM.cool) { cold = false; if (on && opts.msgWarm && m.say) m.say('Oil and coolant are warm'); }
        const over = car.oil >= HOT.oil ? 'Oil' : car.cool >= HOT.cool ? 'Coolant' : '';
        if (over && !hot) { hot = true; if (opts.msgHot && m.say) m.say(over + ' is too hot. Ease off and let it cool'); } else if (!(car.oil > HOT.oil - 5) && !(car.cool > HOT.cool - 3)) hot = false;

        const ended = m.trips.feed(now, { speed: car.speed, running: on, inj: car.inj, tank: car.fuel });
        if (ended || (wasOn && !on) || (m.trips.ver !== savedVer && Math.abs(now - wroteAt) > 60000)) soon();
        wasOn = on;
    };
    cars.listen(signals, car, log);
    m.tick = tick; m.timer = setInterval(tick, TICK);
    return m;
}

mgu.run({
    background,
    async start(ctx) {
        const m = ctx.background || background(ctx), menu = new View(m, ctx.reports).menu;
        m.say = (s) => { if (ctx.ui.isVisible && ctx.ui.isVisible('MAIN')) menu.say(s); };
        menu.run(ctx, { moving: () => m.car.speed > 2 });      // (the list of what is new waits until the car is parked)
    },
});
