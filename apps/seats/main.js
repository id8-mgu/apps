'use strict';
/**
 * Seats - the front seats from the screen, while the car stands: hold a control and the seat moves, let go and it stops.
 *   control.js  when a seat may move, and stopping it      link.js  the line to IterioDev Comfort, which drives the motors
 *   view.js     the screen (pics.js: the seat)
 */
const fs = require('fs'), path = require('path');
const mgu = require('./kit/mgu');
const { connect } = require('./link');
const { Control } = require('./control');
const { View } = require('./view');
const fonts = require('./kit/fonts'), carfont = require('./carfont');
Object.assign(fonts.alias, { label: 'hind', light: 'hindl', bold: 'hind', num: 'hind' });
const themes = require('./kit/themes');
themes.theme = () => themes.THEMES.m8;

/** the car's own font when this app may read it, else the kit's */
const FONT_DIRS = ['/var/opt/car-fonts', '/usr/share/didui', '/mnt/dataro/dataro2/hmi/common/font', '/var/opt/cluster-render/fonts', '/usr/share'].map((d) => [d, d === '/usr/share' ? 4 : 2]);
const FONT_NAMES = ['BMW_TA_LG.otf', 'BMWTALG.ttf', 'BMWTALG.otf', 'BMW_TA_LG.ttf', 'BMW_TA_RG.otf', 'BMWTARG.ttf', 'BMWTNA_LG.otf', 'BMWTNA_RG.otf'];
function useCarFont(log) {
    try {
        const f = carfont.find(FONT_DIRS, FONT_NAMES, log);
        if (!f) { log.info("the car's font was not found: the app's own is used"); return; }
        fonts.add('car', carfont.bake(carfont.parse(fs.readFileSync(f)), [32, 38, 44]));
        Object.assign(fonts.alias, { label: 'car', light: 'car', bold: 'car', num: 'car' });
        log.info("text in the car's font: " + f);
    } catch (e) { log.warn("the car's font: " + (e && e.message || e)); }
}

mgu.run({
    async start(ctx) {
        const { ui, log } = ctx, file = path.join(ctx.dataDir, 'state.json');
        let set = { lhd: false };
        try { set.lhd = JSON.parse(fs.readFileSync(file, 'utf8')).lhd === true; } catch (e) { if (e.code !== 'ENOENT') log.warn('state.json: ' + e.message); }
        const write = () => { try { fs.writeFileSync(file + '.new', JSON.stringify(set)); fs.renameSync(file + '.new', file); } catch (e) { log.warn('state.json: ' + e.message); } };
        useCarFont(log);
        const link = connect(log), control = new Control({ link, log }), rp = ctx.reports && ctx.reports.url ? ctx.reports : null, view = new View({ control, set, reports: rp, changed: write });
        // nothing starts sending while a seat moves: it waits for the next time
        if (rp) { const tick = rp.tick; rp.tick = () => (control.moving() || control.job ? Promise.resolve(false) : tick.call(rp)); }
        const render = () => { const cv = ctx.canvas(1440, 382).clear('#000000'); view.draw(cv); return ui.image('MAIN_GFX', cv); };
        const show = (on) => { if (!on) view.touch(3, -1, -1); control.show(on); if (on) link.start(); else setTimeout(() => { if (!control.shown) link.stop(); }, 300); };
        ctx.onTouch((p, x, y) => view.touch(p, x, y));
        ctx.onTap((x, y) => view.tapMain(x, y));
        ctx.onScroll((dy) => view.scroll(dy));
        ctx.onPanic((on) => control.stopAll(on));
        ui.onVisible((name, on) => { if (name === 'MAIN') show(on); });
        ui.onFocus((name, on) => { if (name === 'MAIN') control.cover(!on); });
        ctx.signals.watch('de.bmw.infotainment.vehicle.Vehicle2', '1', {
            statusCarSpeed2: (v) => { const k = v && v.speedVehicleCentreOfGravity; if (typeof k === 'number' && k !== 65535) control.setSpeed(k * 0.015625); },
        }, log, { pollMs: 2000 }).catch((e) => log.warn('speed: ' + (e && e.message || e)));
        setInterval(() => control.tick(), 500);
        control.cover(!ui.hasFocus('MAIN'));
        if (ui.isVisible('MAIN')) show(true);
        ctx.loop('MAIN', 30, render);
        Promise.resolve(render()).then(() => log.info('first frame done')).catch((e) => log.warn('first render: ' + (e && e.stack || e)));
    },
});
