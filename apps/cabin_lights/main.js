'use strict';
/**
 * Cabin lighting - every light in an M2's cabin in its own colour: looks, a look for each drive mode, lights that react to
 * the car, and the car's own lighting back whenever this is off, stopped or gone.
 *   model.js   what each light should show        driver.js   puts it on the car, through IterioDev Comfort (comfort.js)
 *   car.js     the car's signals                  view.js     the screen (pics.js: the cabin picture)
 */
const fs = require('fs'), path = require('path');
const mgu = require('./kit/mgu');
const comfort = require('./comfort');
const { Others } = require('./others');
const { Model } = require('./model');
const { Driver } = require('./driver');
const { View } = require('./view');
const car = require('./car');
const fonts = require('./kit/fonts'), carfont = require('./carfont');
Object.assign(fonts.alias, { label: 'hind', light: 'hindl', bold: 'hind', num: 'hind' });
const themes = require('./kit/themes');
themes.theme = () => themes.THEMES.m8;

/** the car's own font when this app may read it (the installer puts a copy in the first folder), else the kit's */
const FONT_DIRS = (process.env.CABIN_FONT_DIRS ? process.env.CABIN_FONT_DIRS.split(':') : ['/var/opt/car-fonts', '/usr/share/didui', '/mnt/dataro/dataro2/hmi/common/font', '/var/opt/cluster-render/fonts', '/usr/share']).map((d) => [d, d === '/usr/share' ? 4 : 2]);
const FONT_NAMES = ['BMW_TA_LG.otf', 'BMWTALG.ttf', 'BMWTALG.otf', 'BMW_TA_LG.ttf', 'BMW_TA_RG.otf', 'BMWTARG.ttf', 'BMWTNA_LG.otf', 'BMWTNA_RG.otf'];
function useCarFont(log) {
    try {
        const t = Date.now(); let data = null, f = 'the copy in this package';
        try { data = require('./bmwfont'); } catch (e) { /* a build without it */ }
        if (!data) {
            f = carfont.find(FONT_DIRS, FONT_NAMES, log);
            if (!f) { log.info("the car's font was not found: the app's own is used"); return; }
            data = fs.readFileSync(f);
        }
        fonts.add('car', carfont.bake(carfont.parse(data), [32, 38, 44]));
        Object.assign(fonts.alias, { label: 'car', light: 'car', bold: 'car', num: 'car' });
        log.info("text in the car's font: " + f + ' (' + (Date.now() - t) + ' ms)');
    } catch (e) { log.warn("the car's font: " + (e && e.message || e)); }
}

function background(bg) {
    const { log, signals } = bg, file = path.join(bg.dataDir, 'state.json');
    let saved = {};
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (e) { if (e.code !== 'ENOENT') log.warn('state.json: ' + e.message); }
    let known = Array.isArray(saved.lights) ? saved.lights : [], timer = null;
    const model = new Model(saved.state);
    const write = () => { timer = null; try { fs.writeFileSync(file + '.new', JSON.stringify({ state: model.s, lights: known })); fs.renameSync(file + '.new', file); } catch (e) { log.warn('state.json: ' + e.message); } };
    const changed = () => { if (!timer) timer = setTimeout(write, 1000); };
    const link = comfort.connect(log), driver = new Driver({ model, link, log, known, retryMs: +process.env.CABIN_RETRY_MS || 4000 });
    driver.on('known', (l) => { known = l; changed(); });
    const others = new Others({ log }).start();
    let held = false;
    link.onAmbient((a) => { others.tell(a); if (held && a && !a.on && !a.lit) driver.refresh(); if (a) held = a.on || a.lit; });
    model.start(Date.now());
    changed();
    car.listen(signals, model, log, (key) => { if (key === 'away') { log.info(model.car.away ? 'the car was left' : 'the car is in use'); if (!model.car.away) { model.start(Date.now()); changed(); } } });
    if (bg.onPanic) bg.onPanic((on) => { driver.panic = on; });
    setInterval(() => model.tick(Date.now()), 50);
    driver.run();
    return { model, driver, others, changed, link };
}

mgu.run({
    background,
    async start(ctx) {
        const { ui, log } = ctx, b = ctx.background || background(ctx), { model, driver, others } = b;
        useCarFont(log);
        const view = new View({
            model, changed: b.changed, writeMs: () => driver.writeMs, status: () => driver.why,
            reports: ctx.reports && ctx.reports.url ? ctx.reports : null,
            comfortOn: () => others.comfort, comfortOff: () => b.link.ambientOff(),
            conflict: () => (others.comfort ? 'IterioDev Comfort' : driver.overridden ? 'Another app, most likely Ambient Config,' : null),
            recheck: () => { others.check(); return others.comfort ? Promise.resolve(true) : driver.recheck(); },
        });
        const render = () => { const cv = ctx.canvas(1440, 382).clear('#000000'); view.draw(cv); return ui.image('MAIN_GFX', cv); };
        ctx.onTouch((p, x, y) => view.touch(p, x, y));
        ctx.onScroll((dy) => view.scroll(dy));
        ui.onVisible((name, v) => { if (name === 'MAIN') { driver.watching = v; if (!v) { model.preview = ''; view.pickFor = ''; view.drop = false; } } });
        driver.watching = ui.isVisible ? !!ui.isVisible('MAIN') : false;
        ctx.loop('MAIN', 15, render);
        Promise.resolve(render()).then(() => log.info('first frame done')).catch((e) => log.warn('first render: ' + (e && e.stack || e)));
    },
});
