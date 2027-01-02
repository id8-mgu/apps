'use strict';
/**
 * Fault Scanner - fault codes of every control unit, Check Control messages and service dates.
 *   scan.js    reads and clears the codes   codes.js  what a code means, in our own words
 *   history.js  the saved scans, and what is new or gone
 *   cluster.js  Check Control and service, from the car's signals
 *   view.js    the pages                    kit/menu.js  the menu, the same in all our apps
 * Log lines and error texts can be sent (Options, Share reports), so none may hold a fault code or a kept value (scan.js).
 */
const fs = require('fs'), path = require('path');
const mgu = require('./kit/mgu');
const { watchCondition } = require('./kit/condition');
const { Scanner } = require('./scan');
const { History } = require('./history');
const { unitName } = require('./codes');
const { View, count } = require('./view');
const cluster = require('./cluster');

const OPTS = { scanOpen: false, menuRight: false };

mgu.run({
    async start(ctx) {
        const { ui, log, signals } = ctx, car = {};
        const file = (n) => path.join(ctx.dataDir, n);
        const load = (n) => { try { return JSON.parse(fs.readFileSync(file(n), 'utf8')) || null; } catch (e) { if (e.code !== 'ENOENT') log.warn(n + ': ' + (e.code || 'not readable, starting without it')); return null; } };
        const store = (n, v) => { try { fs.writeFileSync(file(n + '.new'), JSON.stringify(v)); fs.renameSync(file(n + '.new'), file(n)); return true; } catch (e) { log.warn(n + ': ' + (e.code || 'not saved')); return false; } };
        const remove = (n) => { try { fs.unlinkSync(file(n)); } catch (e) { if (e.code !== 'ENOENT') log.warn(n + ': ' + (e.code || 'not deleted')); } };
        const opts = Object.assign({}, OPTS), old = load('options.json') || {};
        Object.keys(OPTS).forEach((k) => { if (typeof old[k] === typeof OPTS[k]) opts[k] = old[k]; });

        const scanner = new Scanner({ signals, log, car }), history = new History({ load, store, remove });
        /* unit, code: the ones whose page is open; detail: { list, why } as scan.js gives it, list undefined while it is read;
           old: { gone, at } when that code is from a saved scan, not from the car now; past: the saved scan that is open, { scan, gone: only what is gone };
           work: 'scan', 'clear' or 'kept' while the link is in use; msg: what went wrong, or done: what went right */
        const m = { opts, history, scan: history.last, unit: null, code: null, detail: null, old: null, past: null, work: null, msg: '', done: '', seen: 0, data: cluster.listen(signals, log), notReady: () => scanner.notReady() };
        m.set = (k, v) => { opts[k] = v; store('options.json', opts); };
        const { menu } = new View(m, ctx.reports);

        const w = (i, h) => signals.watch(i, '1', h, log).catch((e) => log.warn(i + ': ' + (e && e.message || e)));
        w('de.bmw.infotainment.vehicle.Vehicle2', { statusCarSpeed2: (v) => { const n = v && v.speedVehicleCentreOfGravity; car.speed = typeof n === 'number' && n !== 65535 ? n : undefined; } });
        w('de.bmw.infotainment.vehicle.CDS', { statusEngineSpeed2: (v) => { const n = v && v.actualValueRPMEngineCrankshaft; car.rpm = typeof n === 'number' && n !== 65535 ? n : undefined; } });
        watchCondition(signals, log, (n) => { car.state = n; }, { strict: true });

        const failed = (e) => { m.msg = e && e.message || String(e); log.warn('faults: ' + m.msg); };
        /** the link is free again: a code page that was opened meanwhile gets its kept values now */
        const free = () => { m.work = null; if (menu.key === 'code' && m.code && !m.detail && !m.old) m.show(m.unit, m.code); };
        /** an open page goes on with the new scan's unit and code, or closes when they are gone */
        const follow = (units) => {
            if (!m.unit || m.old) return;
            const u = units.filter((x) => x.addr === m.unit.addr && x.codes.length)[0], k = u && m.code && u.codes.filter((x) => x.code === m.code.code)[0], on = menu.key;
            if (on === 'unit' || on === 'code') { if (!u) menu.open('faults'); else if (on === 'code' && !k) menu.open('unit'); }
            m.unit = u || null; m.code = k || null; m.detail = null;
        };
        m.doScan = () => {
            if (m.work) return;
            m.work = 'scan'; m.msg = ''; m.seen = 0; m.unit = m.code = m.detail = m.old = null;
            if (menu.key !== 'faults') menu.open('faults');
            scanner.scan((a, n) => { m.seen = n; }).then((units) => {
                if (!units.length) { m.msg = 'No control unit answered. Turn the ignition on'; return; }
                m.scan = history.add(units, Date.now()); follow(units);
                log.info('scan: ' + units.length + ' units answered');
            }).catch(failed).then(free);
        };
        m.clear = (u) => {
            if (m.work) return;
            m.work = 'clear'; m.msg = '';
            scanner.clear(u.addr).then((left) => {
                history.cleared(u, left);
                m.msg = left.length ? count(left.length, 'code came back', 'codes came back') + ' in ' + unitName(u.addr) : (m.done = unitName(u.addr) + ' has no codes now');
                if (m.unit !== u) return;             // (another unit's page was opened meanwhile)
                if (menu.key === 'code' || (menu.key === 'unit' && !left.length)) menu.open(left.length ? 'unit' : 'faults');
                m.code = m.detail = null; if (!left.length) m.unit = null;
            }).catch(failed).then(free);
        };
        m.show = (u, k) => {
            m.unit = u; m.code = k; m.detail = m.old = null;
            if (m.work) return;
            const mine = m.detail = { list: undefined };
            m.work = 'kept';
            scanner.kept(u.addr, k.code).then((r) => { Object.assign(mine, r); }).catch((e) => { mine.list = []; mine.why = 'silent'; failed(e); }).then(free);
        };

        /** a code of a saved scan: nothing is asked of the car for it */
        m.showOld = (u, k, old) => { m.unit = u; m.code = k; m.detail = null; m.old = old; };
        m.wipe = () => { if (m.work) return; history.wipe(); m.scan = m.past = m.unit = m.code = m.detail = m.old = null; m.msg = ''; };

        let visible = false;
        const shown = (v) => { if (v === visible) return; visible = v; if (v && opts.scanOpen) m.doScan(); };
        ui.onVisible((name, v) => { if (name === 'MAIN') shown(v); });
        shown(ui.isVisible ? !!ui.isVisible('MAIN') : false);
        menu.run(ctx, { moving: () => car.speed > 0 });
    },
});
