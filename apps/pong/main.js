'use strict';
/**
 * Pong - bat and ball with the iDrive knob, in Park unless Video in motion is on, against the car or with a passenger on the touchscreen.
 * It reads the knob, the speed and the gear, and changes nothing in the car.
 *   game.js  the rules, the car's play and the court      view.js  the game's course and the pages      kit/menu.js  the menu
 */
const fs = require('fs'), path = require('path');
const mgu = require('./kit/mgu');
const Car = require('./kit/car');
const fonts = require('./kit/fonts');
const { View } = require('./view');
fonts.add('score', require('./digits').sizes);        // the score's large digits, where the car's own font can't be read
const now = () => { const h = process.hrtime(); return h[0] + h[1] / 1e9; };
const STANDS = 3;        // km/h: below this the car counts as standing, as in the kit's own games

mgu.run({
    async start(ctx) {
        const { ui, log } = ctx, file = path.join(ctx.dataDir, 'state.json');
        let saved = null;
        try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') log.warn('state.json: ' + (e.code || 'damaged, not used')); }
        const save = (o) => { try { fs.writeFileSync(file + '.new', JSON.stringify(o)); fs.renameSync(file + '.new', file); } catch (e) { log.warn('state.json not saved: ' + (e.code || e.name)); } };

        /* in Park: the car stands and the gear is P. A car that does not send its gear is judged by its speed alone */
        let speed = null, gear;
        const parked = () => !(speed > STANDS) && (gear === undefined || gear === 'P');
        const rp = ctx.reports && ctx.reports.url ? ctx.reports : null, view = new View({ saved, save, parked, reports: rp });
        const here = () => ui.isVisible('MAIN') && ui.hasFocus('MAIN');
        // nothing is sent during a rally: it waits for the next time
        if (rp) { const tick = rp.tick; rp.tick = () => (view.mode === 'play' && view.game.state !== 'serve' && here() ? Promise.resolve(false) : tick.call(rp)); }

        const watch = (iface, h, o) => ctx.signals.watch(iface, '1', h, log, o).catch((e) => log.warn(iface + ': ' + (e && e.message || e)));
        watch('de.bmw.infotainment.vehicle.Vehicle2', { statusCarSpeed2: (v) => { const k = v && v.speedVehicleCentreOfGravity; if (typeof k === 'number' && k !== 65535) speed = k * 0.015625; } }, { pollMs: 2000 });
        watch('de.bmw.infrastructure.VehicleInformation', { DataPowerTrain2: (v) => { const x = v && v.statusGearSelectionDrive, s = Car.selectionOf(x && typeof x === 'object' ? x.name : x); gear = !s ? undefined : s.stage === undefined ? 'P' : s.stage; } });
        ui.onVisible((name, on) => { if (name === 'MAIN' && !on) view.step(0, false); });

        // the game moves on before every picture
        let last = now();
        view.menu.run(ctx, { fps: 60, moving: () => speed > STANDS, before() { const t = now(), dt = Math.min(0.05, t - last); last = t; view.step(dt, here()); } });
        if (fonts.has('car')) fonts.alias.score = 'car';
    },
});
