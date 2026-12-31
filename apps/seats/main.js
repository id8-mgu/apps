'use strict';
/**
 * Seats - the front seats from the screen, while the car stands: hold a control and the seat moves, let go and it stops.
 *   control.js  when a seat may move, and stopping it      link.js  the line to IterioDev Comfort, which drives the motors
 *   view.js     the screen (pics.js: the seat)               kit/menu.js  the menu, the same in all our apps
 */
const fs = require('fs'), path = require('path');
const mgu = require('./kit/mgu');
const { connect } = require('./link');
const { Control } = require('./control');
const { View } = require('./view');

mgu.run({
    async start(ctx) {
        const { ui, log } = ctx, file = path.join(ctx.dataDir, 'state.json');
        const set = { lhd: false, menuRight: false };
        try { const old = JSON.parse(fs.readFileSync(file, 'utf8')); Object.keys(set).forEach((k) => { set[k] = old[k] === true; }); } catch (e) { if (e.code !== 'ENOENT') log.warn('state.json: ' + e.message); }
        const write = () => { try { fs.writeFileSync(file + '.new', JSON.stringify(set)); fs.renameSync(file + '.new', file); } catch (e) { log.warn('state.json: ' + e.message); } };
        const link = connect(log), control = new Control({ link, log }), rp = ctx.reports && ctx.reports.url ? ctx.reports : null, view = new View({ control, set, reports: rp, changed: write });
        // nothing starts sending while a seat moves: it waits for the next time
        if (rp) { const tick = rp.tick; rp.tick = () => (control.moving() || control.job ? Promise.resolve(false) : tick.call(rp)); }
        const show = (on) => { if (!on) view.touch(3, -1, -1); control.cover(!ui.hasFocus('MAIN')); control.show(on); if (on) link.start(); else setTimeout(() => { if (!control.shown) link.stop(); }, 300); };
        view.menu.run(ctx, { fps: 30, before: () => view.clear(), moving: () => control.speed >= 0.5 || !!control.moving() });
        // the seats' controls take a finger before the menu does
        let taken = false;
        ctx.onTouch((p, x, y) => {
            if (p === 1) { const s = view.menu.touch(1, x, y); taken = view.touch(1, x, y); return taken || s; }
            const t = taken; if (p === 3) taken = false;
            return t ? view.touch(p, x, y) || t : view.menu.touch(p, x, y);
        });
        ctx.onPanic((on) => control.stopAll(on));
        ui.onVisible((name, on) => { if (name === 'MAIN') show(on); });
        ui.onFocus((name, on) => { if (name === 'MAIN') control.cover(!on); });
        ctx.signals.watch('de.bmw.infotainment.vehicle.Vehicle2', '1', {
            statusCarSpeed2: (v) => { const k = v && v.speedVehicleCentreOfGravity; if (typeof k === 'number' && k !== 65535) control.setSpeed(k * 0.015625); },
        }, log, { pollMs: 2000 }).catch((e) => log.warn('speed: ' + (e && e.message || e)));
        // (the kit forgets a popup without a word when the app is left under it: asked again, not only told)
        const covered = () => control.cover(!ui.hasFocus('MAIN'));
        setInterval(() => { covered(); control.tick(); }, 500);
        covered();
        if (ui.isVisible('MAIN')) show(true);
    },
});
