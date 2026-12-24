'use strict';
/**
 * car.js - the car's signals as plain values: temperatures in degrees C, pressures in bar, speed in km/h, litres and km.
 * A value is null until the car sends it, and again when the car says it has none.
 */
const PSI = 14.5038;
const CORNERS = ['FLH', 'FRH', 'RLH', 'RRH'];
/** raw * k + o, or null when it is missing or one of the car's "no value" numbers (bad and above) */
const scaled = (x, k, o, bad) => (typeof x === 'number' && isFinite(x) && x < bad ? x * k + o : null);
/** an enum value, which may come as its number, its name or both */
const plain = (x) => (x && typeof x === 'object' && 'name' in x ? x.name : x);
const UNIT = { 1: 'BAR', 2: 'KPA', 3: 'PSI', BAR: 'BAR', KPA: 'KPA', PSI: 'PSI' };
/** a tyre pressure in bar: 0.1 bar, kPa or psi a step, in the unit the car is set to; the number's size says which when it does not */
function tyre(raw, unit) {
    if (typeof raw !== 'number' || raw <= 0 || raw >= 65532) return null;
    const u = unit || (raw < 60 ? 'BAR' : raw < 700 ? 'PSI' : 'KPA');
    return u === 'PSI' ? raw / 10 / PSI : u === 'KPA' ? raw / 1000 : raw / 10;
}
const boost = (raw, unit) => (!unit ? null : scaled(raw, unit === 'PSI' ? 0.1 / PSI : 0.01, 0, 255));

function create() { return { oil: null, cool: null, boost: null, rpm: null, batt: null, out: null, speed: null, fuel: null, range: null, inj: null, press: [null, null, null, null], target: [null, null, null, null], temp: [null, null, null, null] }; }

function listen(signals, car, log) {
    let unit = null; const raw = {};
    const w = (i, h, pollMs) => {
        const safe = {};
        Object.keys(h).forEach((f) => { safe[f] = (v) => { if (v) h[f](v); }; });
        return Promise.resolve().then(() => signals.watch(i, '1', safe, log, pollMs ? { pollMs } : undefined)).catch((e) => log.warn(i + ': ' + (e && e.message || e)));
    };
    const four = (v, name) => CORNERS.map((c) => v && v[name + c]);
    const pressures = () => {
        car.boost = boost(raw.boost, unit);
        car.press = four(raw.press, 'actualValuePressureTyre').map((x) => tyre(x, unit));
        car.target = four(raw.target, 'targetPressureTyre').map((x) => tyre(x, unit));
    };
    w('de.bmw.infotainment.vehicle.Vehicle', { statusNewCurrentUnitsStatusExt: (v) => { unit = UNIT[plain(v.unitOfMeasurementAirPressure)] || null; pressures(); } });
    w('de.bmw.infotainment.vehicle.CDS', {
        statusEngineTemperature: (v) => { car.oil = scaled(v.temperatureEngineOilDrive, 1, -48, 255); car.cool = scaled(v.temperatureEngineDrive, 1, -48, 255); },
        statusEngineSpeed2: (v) => { car.rpm = scaled(v.actualValueRPMEngineCrankshaft, 0.25, 0, 65535); },
        statusBattery2: (v) => { car.batt = scaled(v.conditionBatteryChargingCondition, 1, 0, 101); },
    }, 5000);
    w('de.bmw.infotainment.vehicle.CDS2', { statusInjectionVolume: (v) => { car.inj = scaled(v.injectionVolumeFuelEngine, 1, 0, 65536); } });
    w('de.bmw.infotainment.vehicle.Vehicle2', { statusCarSpeed2: (v) => { car.speed = scaled(v.speedVehicleCentreOfGravity, 0.015625, 0, 65535); } }, 5000);
    w('de.bmw.infotainment.drivingexcitement.FES', { statusSwitchDriveDynamicSport2: (v) => { raw.boost = v.displayBoostPressure; pressures(); } });
    w('de.bmw.infotainment.vehicle.TPMS', {
        statusTyrePressure: (v) => { raw.press = v; pressures(); },
        statusTargetTyrePressure: (v) => { raw.target = v; pressures(); },
        statusTyreTemperature: (v) => { car.temp = four(v, 'actualValueTemperatureTyre').map((x) => { const t = scaled(x, 1, -40, 65535); return t !== null && t <= 150 ? t : null; }); },
    }, 10000);
    w('de.bmw.infotainment.KombiIF', { statusRangeTankStatus: (v) => { car.fuel = scaled(v.fluidLevelFuelTank, 1, 0, 255); car.range = scaled(v.range, 1, 0, 4095); } }, 10000);
    w('de.bmw.infrastructure.EnvironmentalInformation', { ExteriorTemperature: (v) => { car.out = scaled(v.temperatureExterior, 0.5, -40, 255); } });
}
module.exports = { create, listen, tyre, boost, plain, PSI };
