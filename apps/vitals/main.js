'use strict';
/**
 * Vitals - engine values, warm-up, tyres and trips. It only reads.
 *   car.js     the car's signals as plain values      trips.js   the trip computer
 *   view.js    the pages                              look.js    the style and the screen's parts
 * The trips are counted from when the head unit starts, also while the app is closed.
 * Log lines and error texts can be sent (Options, Share reports), so none may hold a trip's time, distance or fuel.
 */
const fs = require('fs'), path = require('path');
const mgu = require('./kit/mgu');
const { Trips, dayKey } = require('./trips');
const { View, KEYS, WARM, HOT } = require('./view');
const cars = require('./car'), LOOK = require('./look');
const fonts = require('./kit/fonts'), carfont = require('./carfont');
Object.assign(fonts.alias, { label: 'hind', light: 'hindl', bold: 'hind', num: 'hind' });
fonts.add('mnum', require('./mnum'));
const themes = require('./kit/themes');
themes.theme = () => themes.THEMES.m8;

const FONT_DIRS = ['/var/opt/car-fonts', '/usr/share/didui', '/mnt/dataro/dataro2/hmi/common/font', '/var/opt/cluster-render/fonts', '/usr/share'].map((d) => [d, d === '/usr/share' ? 4 : 2]);
const FONT_NAMES = ['BMW_TA_LG.otf', 'BMWTALG.ttf', 'BMWTALG.otf', 'BMW_TA_LG.ttf', 'BMW_TA_RG.otf', 'BMWTARG.ttf', 'BMWTNA_LG.otf', 'BMWTNA_RG.otf'];
/** the car's own font when this app may read it, else the kit's Hind */
function useCarFont(log) {
    try {
        const f = carfont.find(FONT_DIRS, FONT_NAMES, log);
        if (!f) { log.info("the car's font was not found: the app's own is used"); return; }
        fonts.add('car', carfont.bake(carfont.parse(fs.readFileSync(f)), [32, 38, 44, 144]));
        Object.assign(fonts.alias, { label: 'car', light: 'car', bold: 'car', num: 'car' });
    } catch (e) { log.warn("the car's font: " + (e && e.message || e)); }
}

const OPTS = { trip: 'last', revCold: 4500, msgWarm: true, msgHot: true, miles: true, psi: true, price: 1.52, lhd: false };
const TICK = 500, POINTS = 120;

function background(bg) {
    const { log, signals } = bg, file = path.join(bg.dataDir, 'state.json');
    let saved = null;
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') log.warn('state.json not read: ' + (e.code || e.name)); }
    saved = saved && typeof saved === 'object' ? saved : {};
    const opts = Object.assign({}, OPTS), old = saved.opts || {};
    Object.keys(OPTS).forEach((k) => { if (typeof old[k] === typeof OPTS[k]) opts[k] = old[k]; });
    if (['last', 'today', 'week', 'month'].indexOf(opts.trip) < 0) opts.trip = OPTS.trip;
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
        const { ui, log, signals } = ctx, m = ctx.background || background(ctx), view = new View(m, ctx.reports), look = view.look;
        useCarFont(log);
        let visible = false;
        m.say = (s) => { if (visible) view.say(s); };
        const render = () => { const cv = ctx.canvas(LOOK.W, LOOK.H).clear('#000000'); view.draw(cv); return ui.image('MAIN_GFX', cv); };
        ctx.onTouch((p, x) => { if (p === 1) look.down(x); });
        ctx.onScroll((dy) => look.scroll(dy));
        // in full screen, pushing the controller toward the menu brings the menu's page back
        signals.watch('de.bmw.infotainment.controlelements.FrontCCU', '1', { statusRotaryEncoderState: (v) => {
            const d = String(cars.plain(v && v.frontRotaryEncoderDeflection));
            if (visible && (m.opts.lhd ? /^(WEST|1[01]$)/ : /^(OST|[45]$)/).test(d)) look.full = false;
        } }, log).catch((e) => log.warn('controller: ' + (e && e.message || e)));
        ui.onVisible((name, v) => { if (name === 'MAIN') { visible = v; if (!v) view.ask = null; } });
        visible = ui.isVisible ? !!ui.isVisible('MAIN') : false;
        ctx.loop('MAIN', 10, render);
        Promise.resolve(render()).then(() => log.info('first frame done')).catch((e) => log.warn('first render: ' + (e && e.stack || e)));
    },
});
