'use strict';
/**
 * Pong - bat and ball with the iDrive knob, only in Park, against the car or with a passenger on the touchscreen.
 * It reads the knob, the speed and the gear, and changes nothing in the car.
 *   game.js  the rules, the car's play and the court      view.js  the screen and what knob and touch do      knob.js  the knob
 */
const fs = require('fs'), path = require('path');
const mgu = require('./kit/mgu');
const Car = require('./kit/car');
const { Knob } = require('./knob');
const { View } = require('./view');
const fonts = require('./kit/fonts'), carfont = require('./carfont');
Object.assign(fonts.alias, { label: 'hind', light: 'hindl', bold: 'hind', num: 'hind' });
fonts.add('score', require('./digits').sizes);        // the score's large digits
const themes = require('./kit/themes');
themes.theme = () => themes.THEMES.m8;

/** the car's own font when this app may read it, else the kit's */
const FONT_DIRS = ['/var/opt/car-fonts', '/usr/share/didui', '/mnt/dataro/dataro2/hmi/common/font', '/var/opt/cluster-render/fonts', '/usr/share'].map((d) => [d, d === '/usr/share' ? 4 : 2]);
const FONT_NAMES = ['BMW_TA_LG.otf', 'BMWTALG.ttf', 'BMWTALG.otf', 'BMW_TA_LG.ttf', 'BMW_TA_RG.otf', 'BMWTARG.ttf', 'BMWTNA_LG.otf', 'BMWTNA_RG.otf'];
/** only the digits, at one large size: a whole alphabet that size would fill the renderer's memory for letters */
function digits(font, size) {
    const k = size / font.units, put = [], glyphs = {}; let x = 0, h = 0;
    for (const ch of '0123456789') {
        const g = font.glyph(ch), r = carfont.raster(g.lines, k);
        glyphs[ch.charCodeAt(0)] = [x, 0, r.w, r.h, r.x, r.y, g.adv * k]; put.push([x, r]); x += r.w + 1; h = Math.max(h, r.h);
    }
    const w = Math.max(1024, x), alpha = Buffer.alloc(w * h);
    put.forEach((p) => { for (let i = 0; i < p[1].h; i++) p[1].a.copy(alpha, i * w + p[0], i * p[1].w, (i + 1) * p[1].w); });
    if (w > 1024) throw new Error('the digits are too wide');
    return { size, ascent: Math.round(size * 0.95), descent: Math.round(size * 0.25), atlasW: w, atlasH: h, glyphs, alpha };
}
function useCarFont(log) {
    try {
        const f = carfont.find(FONT_DIRS, FONT_NAMES, log);
        if (!f) { log.info("the car's font was not found: the app's own is used"); return; }
        const font = carfont.parse(fs.readFileSync(f));
        fonts.add('car', carfont.bake(font, [32, 38, 44]));
        Object.assign(fonts.alias, { label: 'car', light: 'car', bold: 'car', num: 'car' });
        try { fonts.add('score', [digits(font, 152)]); } catch (e) { log.warn("the score in the car's font: " + (e && e.message || e)); }
        log.info("text in the car's font: " + f);
    } catch (e) { log.warn("the car's font: " + (e && e.message || e)); }
}
const now = () => { const h = process.hrtime(); return h[0] + h[1] / 1e9; };
const STANDS = 3;        // km/h: below this the car counts as standing, as in the kit's own games

mgu.run({
    async start(ctx) {
        const { ui, log } = ctx, file = path.join(ctx.dataDir, 'state.json');
        let saved = null;
        try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') log.warn('state.json: ' + (e.code || 'damaged, not used')); }
        const save = (o) => { try { fs.writeFileSync(file + '.new', JSON.stringify(o)); fs.renameSync(file + '.new', file); } catch (e) { log.warn('state.json not saved: ' + (e.code || e.name)); } };
        useCarFont(log);

        /* in Park: the car stands and the gear is P. A car that does not send its gear is judged by its speed alone */
        let speed = null, gear;
        const parked = () => !(speed > STANDS) && (gear === undefined || gear === 'P');
        const rp = ctx.reports && ctx.reports.url ? ctx.reports : null, view = new View({ saved, save, parked, reports: rp });
        const here = () => ui.isVisible('MAIN') && ui.hasFocus('MAIN');
        // nothing is sent during a rally: it waits for the next time
        if (rp) { const tick = rp.tick; rp.tick = () => (view.mode === 'play' && view.game.state !== 'serve' && here() ? Promise.resolve(false) : tick.call(rp)); }

        const knob = new Knob({ turn: (d) => view.turn(d), press: () => view.press(), push: (w) => view.push(w) });
        if (ctx.controller && ctx.controller.onInput) ctx.controller.onInput(() => {});        // the app follows the knob itself, so the kit must not move its own cursor too
        const watch = (iface, h, o) => ctx.signals.watch(iface, '1', h, log, o).catch((e) => log.warn(iface + ': ' + (e && e.message || e)));
        watch('de.bmw.infotainment.controlelements.FrontCCU', { statusRotaryEncoderState: (v) => knob.feed(v, here()) });
        watch('de.bmw.infotainment.vehicle.Vehicle2', { statusCarSpeed2: (v) => { const k = v && v.speedVehicleCentreOfGravity; if (typeof k === 'number' && k !== 65535) speed = k * 0.015625; } }, { pollMs: 2000 });
        watch('de.bmw.infrastructure.VehicleInformation', { DataPowerTrain2: (v) => { const x = v && v.statusGearSelectionDrive, s = Car.selectionOf(x && typeof x === 'object' ? x.name : x); gear = !s ? undefined : s.stage === undefined ? 'P' : s.stage; } });
        ctx.onTouch((p, x, y) => view.touch(p, x, y));
        ctx.onTap((x) => view.tapMain(x));

        let last = now(), drawn = -1, drawnT = 0;
        const render = () => {
            const t = now(), dt = Math.min(0.05, t - last); last = t;
            view.step(dt, here());
            // a page that does not change is drawn only twice a second
            if (view.mode !== 'play' && view.n === drawn && t - drawnT < 0.5) return null;
            drawn = view.n; drawnT = t;
            const cv = ctx.canvas(1440, 382).clear('#000000'); view.draw(cv); return ui.image('MAIN_GFX', cv);
        };
        ui.onVisible((name, on) => { if (name === 'MAIN' && !on) view.step(0, false); });
        ctx.loop('MAIN', 60, render);
        Promise.resolve(render()).then(() => log.info('first frame done')).catch((e) => log.warn('first render: ' + (e && e.stack || e)));
    },
});
