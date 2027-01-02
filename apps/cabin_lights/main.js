'use strict';
/**
 * Cabin Lighting - every light in the cabin in its own colour: looks, a look for each drive mode, lights that react to
 * the car, and the car's own lighting back whenever this is off, stopped or gone.
 *   model.js   what each light should show        driver.js   puts it on the car, through IterioDev Comfort (comfort.js)
 *   car.js     the car's signals                  view.js     the pages (pics.js: the cabin picture, kit/menu.js: the menu)
 *   cars.js    the interiors to choose from       pic_*.js    their pictures (jpeg.js reads them)
 */
const fs = require('fs'), path = require('path');
const mgu = require('./kit/mgu');
const comfort = require('./comfort');
const { Others } = require('./others');
const { Model } = require('./model');
const { Driver } = require('./driver');
const { View } = require('./view');
const car = require('./car'), { ofModel } = require('./cars');

function background(bg) {
    const { log, signals } = bg, file = path.join(bg.dataDir, 'state.json');
    let saved = {};
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (e) { if (e.code !== 'ENOENT') log.warn('state.json: ' + e.message); }
    let known = Array.isArray(saved.lights) ? saved.lights : [], timer = null;
    const model = new Model(saved.state);
    if (typeof saved.fits === 'string') model.found = saved.fits;
    const write = () => { timer = null; try { fs.writeFileSync(file + '.new', JSON.stringify({ state: model.s, lights: known, fits: model.found })); fs.renameSync(file + '.new', file); } catch (e) { log.warn('state.json: ' + e.message); } };
    const changed = () => { if (!timer) timer = setTimeout(write, 1000); };
    const link = comfort.connect(log), driver = new Driver({ model, link, log, known, retryMs: +process.env.CABIN_RETRY_MS || 4000 });
    driver.on('known', (l) => { known = l; changed(); });
    const others = new Others({ log }).start();
    let held = false;
    link.onAmbient((a) => { others.tell(a); if (held && a && !a.on && !a.lit) driver.refresh(); if (a) held = a.on || a.lit; });
    model.start(Date.now());
    changed();
    car.listen(signals, model, log, (key) => { if (key === 'on') { model.power(model.car.on, Date.now()); if (model.leaving()) log.info('the car was switched off: goodbye'); } if (key === 'gone' && model.car.gone) model.locked = true; if (key === 'away') { log.info(model.car.away ? 'the car was left' : 'the car is in use'); if (!model.car.away && (!model.leaving() || model.locked)) { model.start(Date.now()); changed(); } } });
    // which BMW this is, for the picture: the type only, as all cars of that type have it
    signals.watch('de.bmw.infotainment.vehicle.Vehicle2', '1', { statusVehiclePartType: (v) => { const id = ofModel(v && /^[A-Z]{1,2}\d{2,3}$/.test(v.typeVehicle) ? v.typeVehicle : ''); if (id && id !== model.found) { model.found = id; changed(); } } }, log);
    if (bg.onPanic) bg.onPanic((on) => { driver.panic = on; });
    setInterval(() => model.tick(Date.now()), 50);
    driver.run();
    return { model, driver, others, changed, link };
}

mgu.run({
    background,
    async start(ctx) {
        const { ui } = ctx, b = ctx.background || background(ctx), { model, driver, others } = b;
        const view = new View({
            model, changed: b.changed, writeMs: () => driver.writeMs, status: () => driver.why, have: () => driver.have,
            reports: ctx.reports && ctx.reports.url ? ctx.reports : null,
            comfortOn: () => others.comfort, comfortOff: () => b.link.ambientOff(),
            conflict: () => (others.comfort ? 'IterioDev Comfort' : driver.overridden ? 'Another app, most likely Ambient Config,' : null),
            recheck: () => { others.check(); return others.comfort ? Promise.resolve(true) : driver.recheck(); },
        });
        // (before the menu's own: a question it takes off the screen here is asked again later)
        ui.onVisible((name, v) => { if (name === 'MAIN') { driver.watching = v; if (!v) view.gone(); } });
        driver.watching = ui.isVisible ? !!ui.isVisible('MAIN') : false;
        view.menu.run(ctx, { fps: 15, before: () => view.before() });
        // the first time: which car is this?
        if (!model.s.car) view.menu.open('first');
    },
});
