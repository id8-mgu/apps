'use strict';
/**
 * Performance - acceleration times, g-forces, braking distance and an estimated power curve, from signals the car sends anyway.
 * It only reads: nothing is asked of a control unit and nothing in the car is changed.
 * The log can be sent with an error (Options, Share reports), so no line holds a speed, a result or when it was driven.
 *   model.js  what is measured (brakes.js, physics.js, kit/run_timer.js)      view.js  the pages      kit/menu.js  the menu, the same in all our apps
 */
const fs = require('fs'), path = require('path');
const mgu = require('./kit/mgu');
const Car = require('./kit/car');
const { Model, G0 } = require('./model');
const { View } = require('./view');
require('./kit/fonts').add('mnum', require('./mnum').sizes);        // the readouts' digits

const now = () => { const h = process.hrtime(); return h[0] * 1000 + h[1] / 1e6; };

mgu.run({
    async start(ctx) {
        const { log } = ctx, file = path.join(ctx.dataDir, 'state.json');
        let saved = null;
        try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') log.warn('state.json: ' + (e.code || 'damaged, not used')); }
        const save = (o) => { try { fs.writeFileSync(file + '.new', JSON.stringify(o)); fs.renameSync(file + '.new', file); } catch (e) { log.warn('state.json not saved: ' + (e.code || e.name)); } };
        const model = new Model({ saved, save, log, now }), view = new View(model, ctx.reports);
        /** a number the car sent, scaled; `bad` is its "no value" */
        const read = (v, k, bad, scale, fn) => { const n = v && v[k]; if (typeof n === 'number' && isFinite(n) && n !== bad) fn(scale(n)); };
        const watch = (iface, h) => ctx.signals.watch(iface, '1', h, log).catch((e) => log.warn(iface + ': ' + (e && e.message || e)));
        const accel = (n) => (n * 0.002 - 65) / G0;
        watch('de.bmw.infotainment.vehicle.Vehicle2', { statusCarSpeed2: (v) => read(v, 'speedVehicleCentreOfGravity', 65535, (n) => n * 0.015625, (x) => model.onSpeed(x)) });
        watch('de.bmw.infotainment.vehicle.CDS2', {
            statusLongitudinalAccelerationMassCenter: (v) => read(v, 'longitudinalAccelerationCentreOfGravity', 65535, accel, (x) => model.onLong(x)),
            statusLateralAccelerationMassCenter: (v) => read(v, 'lateralAccelerationCentreOfGravity', 65535, accel, (x) => model.onLat(x)),
        });
        watch('de.bmw.infotainment.vehicle.CDS', { statusEngineSpeed2: (v) => read(v, 'actualValueRPMEngineCrankshaft', 65535, (n) => n * 0.25, (x) => model.onRpm(x)) });
        watch('de.bmw.infrastructure.VehicleInformation', { DataPowerTrain2: (v) => { const s = Car.selectionOf(v && v.statusGearSelectionDrive); model.gearNow = s && s.gear > 0 ? s.gear : null; } });
        watch('de.bmw.infrastructure.EnvironmentalInformation', { ExteriorTemperature: (v) => read(v, 'temperatureExterior', 255, (n) => n * 0.5 - 40, (x) => { model.air = x; }) });
        setInterval(() => model.tick(), 50);
        view.menu.run(ctx, { fps: 30, moving: () => model.speed > 3 });
    },
});
