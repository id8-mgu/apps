'use strict';
/**
 * car.js - the car's signals into model.car. Values come as names, numbers or { name, value }; what is not known is ignored.
 * The turn signal and door tables are ambient_config's (MIT).
 */
const { watchPower, fromValue } = require('./kit/condition');
const TURN_NO = { 1: 'both', 6: 'both', 7: 'left', 8: 'right', 9: 'left', 10: 'right', 12: 'both', 13: 'both', 16: 'both', 18: 'left', 19: 'right', 20: 'left', 21: 'right', 22: 'left', 23: 'right', 24: 'both', 25: 'both' };
const CONTROL_NO = { 1: 'left', 3: 'left', 2: 'right', 4: 'right', 8: 'both' };
const plain = (x) => (x && typeof x === 'object' && ('name' in x || 'value' in x) ? (x.name !== undefined ? x.name : x.value) : x);
const sideOf = (s) => (/BEIDSEITIG/.test(s) ? 'both' : /RECH/.test(s) ? 'right' : /(^|_)LINK/.test(s) ? 'left' : null);
/** '' off, 'L', 'R', or 'H' the hazards */
function turnOf(v) {
    const x = plain(v && typeof v === 'object' ? v.activeFunctionIndicateDirection : v);
    let r = null;
    if (typeof x === 'number') r = TURN_NO[x] || null;
    else if (typeof x === 'string' && !/AUS$|^BLINKEN$|ANKUEND|QUITT|DWA|REVERS|UEBERFALL/.test(x)) {
        const c = plain(v && v.controlIndicateDirection);
        r = /WARN|CRASH/.test(x) ? 'both' : (typeof c === 'number' ? CONTROL_NO[c] : typeof c === 'string' ? sideOf(c) : null) || sideOf(x);
    }
    return r === 'left' ? 'L' : r === 'right' ? 'R' : r === 'both' ? 'H' : '';
}
const open = (x) => { x = plain(x); return x === 1 || /_OFFEN$/.test(String(x)); };
/** the M systems: { mmode, eng, setup }, each undefined when this value does not say */
function modesOf(v) {
    const out = {}, d = plain(v && v.controlDisplayDrivingMode), e = plain(v && v.controlDisplayEngineMode), p = plain(v && v.controlDisplayCID);
    const n = typeof d === 'number' ? (d >= 1 && d <= 6 ? Math.ceil(d / 2) : 0) : +(/^FAHRMODUS_([123])/.exec(String(d)) || [])[1] || 0;
    if (n) out.mmode = ['road', 'msport', 'track'][n - 1];
    if (e === 1 || /^(KOMFORT|EFFICIENT|EFFIZIENT)/.test(String(e))) out.eng = 'eff';
    else if (e === 3 || /^SPORT_?PLUS/.test(String(e))) out.eng = 'plus';
    else if (e === 2 || e === 'SPORT') out.eng = 'sport';
    // M1 / M2: the car shows a panel when one goes on or off (not confirmed on an M2 yet)
    const m = { 5: 'm1', 6: '', 7: 'm2', 8: '', M1_AKTIV: 'm1', M1_NICHT_AKTIV: '', M2_AKTIV: 'm2', M2_NICHT_AKTIV: '' }[p];
    if (m !== undefined) out.setup = m;
    return out;
}
/** the first value of `key` anywhere in v (the car may wrap it in a list) */
function dig(v, key) {
    if (!v || typeof v !== 'object') return undefined;
    if (key in v) return plain(v[key]);
    for (const k of Object.keys(v)) { const r = dig(v[k], key); if (r !== undefined) return r; }
    return undefined;
}
/** a seat's level 0-3; undefined when it does not say. The field's name differs from seat to seat: any number under a known name */
function levelOf(v, keys) {
    for (const k of keys) {
        const x = dig(v, k);
        if (typeof x === 'number' && x >= 0 && x < 15) return Math.min(3, x);
        if (typeof x === 'string') { if (/AUS|OFF|INAKTIV/.test(x)) return 0; const n = /STUFE_?(\d)|LEVEL_?(\d)/.exec(x); if (n) return +(n[1] || n[2]); }
    }
    return typeof v === 'number' && v >= 0 && v < 15 ? Math.min(3, v) : undefined;
}

function listen(signals, model, log, onChange) {
    const car = model.car, last = {}, said = new Set();
    const now = () => Date.now();
    const seen = (what, v) => { if (!said.has(what)) { said.add(what); let t; try { t = JSON.stringify(v); } catch (e) { t = String(v); } log.info('first ' + what + ': ' + String(t).slice(0, 300)); } };
    const put = (k, v) => { if (v !== undefined && car[k] !== v) { car[k] = v; onChange(k); } };
    const watch = (iface, handlers, opts) => {
        const h = {};
        Object.keys(handlers).forEach((f) => { h[f] = (v) => { if (v === undefined || v === null) return; seen(f, v); try { handlers[f](v); } catch (e) { log.warn(f + ': ' + e); } }; });
        return Promise.resolve().then(() => signals.watch(iface, '1', h, log, opts)).catch((e) => log.warn(iface + ': ' + (e && e.message || e)));
    };
    // a level that goes from 0 to more: the flash (the first value is only what was on already)
    const rose = (key, n, heat) => { if (n === undefined) return; if (last[key] === 0 && n > 0) { model.seat(now(), heat); onChange('seat'); } last[key] = n; };

    watch('de.bmw.infotainment.vehicle.CDS', {
        statusEngineSpeed2: (v) => { const x = v.actualValueRPMEngineCrankshaft; put('rpm', typeof x === 'number' && x < 65535 ? Math.round(x * 0.25) : null); },
        statusEngineTemperature: (v) => { const x = v.temperatureEngineOilDrive; put('oil', typeof x === 'number' && x < 255 ? x - 48 : null); },
    }, { pollMs: 5000 });
    watch('de.bmw.infotainment.drivingexcitement.FES', {
        statusActualValueTorque2: (v) => { const x = v.actualValueTorqueCrankshaft; put('torque', typeof x === 'number' && x < 4095 ? Math.max(0, x * 0.5 - 1023.5) : null); },
    });
    watch('de.bmw.infotainment.misc.MDrive', {
        controlDisplayMSystems: (v) => {
            const m = modesOf(v), had = { mmode: car.mmode, eng: car.eng };
            if ((had.mmode && m.mmode === 'msport' && had.mmode !== 'msport') || (had.eng && m.eng === 'sport' && had.eng !== 'sport')) model.pulse(now());
            put('mmode', m.mmode); put('eng', m.eng); put('setup', m.setup);
        },
    });
    watch('de.bmw.body.Light', { StatusFunctionsIndicators: (v) => { const t = turnOf(v); put('haz', t === 'H'); put('ind', t === 'H' ? '' : t); } });
    watch('de.bmw.body.DoorsWindowsRoofMirrors', { CentralLockingSystemAndPanelStatus: (v) => { put('dDoor', open(v.statusDoorSwitchDRD)); put('pDoor', open(v.statusDoorSwitchPSD)); } });
    watch('de.bmw.infotainment.vehicle.Vehicle', { statusDayNightChangeOver: (v) => { const x = plain(v.dayNightChangeOver); if (x === 1 || x === 'TAG') put('night', false); else if (x === 2 || x === 'NACHT') put('night', true); } });
    watch('de.bmw.infotainment.climate.Climate', {
        statusSeatHeatingDR: (v) => rose('hd', levelOf(v, ['statusSeatHeaterDR', 'statusSeatHeatingDR']), true),
        statusSeatHeatingPS: (v) => rose('hp', levelOf(v, ['statusSeatHeaterPS', 'statusSeatHeatingPS']), true),
        statusSeatClimateDR: (v) => rose('cd', levelOf(v, ['statusSeatClimateDR', 'statusSeatVentilationDR']), false),
        statusSeatClimatePS: (v) => rose('cp', levelOf(v, ['statusSeatClimatePS', 'statusSeatVentilationPS']), false),
    }, { pollMs: 5000, active: () => !car.away });
    watch('de.bmw.body.steeringwheelcomfort.SteeringWheelClimate', {
        heatingState: (v) => { const h = typeof v === 'boolean' ? v : dig(v, 'heating'); if (typeof h === 'boolean') rose('w', h ? 1 : 0, true); },
    }, { pollMs: 5000, active: () => !car.away });

    // away: the car locked and left, or the head unit off with the ignition off. The lights go back to the car then
    let state, unitOff = false;
    // gone: locked and left. on: switched on by the driver (ready, driving), 12 is the car switching off
    const away = () => { const gone = state !== undefined && state <= 3; if (state !== undefined) put('on', state >= 7 && state !== 12); put('gone', gone); put('away', gone || (unitOff && !(state >= 7))); };
    const cond = (v) => { const n = fromValue(v); if (n !== undefined) { state = n; away(); } };
    watch('de.bmw.infrastructure.VehicleCondition', { VehicleCondition: cond, vehicleConditionNoCrc: cond });
    try { watchPower(signals, log, (on) => { unitOff = !on; away(); }); } catch (e) { log.warn('power: ' + e); }
}
module.exports = { listen, turnOf, modesOf, levelOf, open, dig };
