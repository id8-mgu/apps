'use strict';
/**
 * codes.js - what a fault code means, in our own words. BMW's own texts are BMW's, so they are not in this app: a code
 * without an entry says so and is shown with its control unit, to be looked up.
 *   explain(unit address, code) -> { text, means, todo, known }
 * Keys: "<unit address>:<code>", or "*:<code>" when the code says the same in every unit.
 */
const { ECU } = require('./kit/ecus');
const hex = (n) => ('0' + n.toString(16).toUpperCase()).slice(-2);
const ENTRY = {
    '63:B7F8E5': ['Debugging mode is on', 'The head unit is in its debugging mode. This is normal while root access is being set up.', 'Nothing. It goes once debugging mode is turned off.'],
    '63:B7F8F9': ['Head unit restarted', 'The head unit restarted by itself at some point.', 'Nothing if it happened once. If it keeps coming back, note what you were doing when the screen went black.'],
    '12:CDBA3B': ['Fuel level message missing', 'The engine unit did not get the fuel level and range from another control unit.', 'Clear it once. If it comes back, have the wiring and the unit that sends it checked.'],
    '*:D16DEC': ['Assistance message missing', 'The front radar did not get a message about the assistance systems from the brakes or the assist sensors.', 'Look for codes in the brakes and assist sensors first. Theirs is usually the cause.'],
    '*:D16E01': ['Chassis message missing', 'The front radar did not get the car\'s acceleration from the brakes or the chassis control.', 'Look for codes in the brakes first. Theirs is usually the cause.'],
};
/** the control unit's name in plain words; an address this app does not know is shown as it is */
const NAMES = { 0x01: 'Airbags', 0x06: 'Cameras', 0x0D: 'Tailgate', 0x10: 'Gateway', 0x12: 'Engine', 0x18: 'Gearbox', 0x21: 'Front radar', 0x23: 'Assist sensors', 0x29: 'Brakes and stability', 0x2C: 'Parking sensors', 0x30: 'Steering',
    0x37: 'Audio', 0x38: 'Four-wheel drive', 0x39: 'Brake booster', 0x40: 'Body', 0x43: 'Headlight 1', 0x44: 'Headlight 2', 0x45: 'Driver camera', 0x56: 'Roof', 0x5D: 'Front camera', 0x5E: 'Gear selector', 0x60: 'Instrument cluster',
    0x61: 'Phone and aerial', 0x63: 'Head unit', 0x64: 'Parking', 0x67: 'iDrive controller', 0x6D: 'Seat', 0x76: 'Dampers', 0x78: 'Climate' };
const unitName = (a) => NAMES[a] || ECU[a] || 'Control unit ' + hex(a);

function explain(addr, code) {
    const e = ENTRY[hex(addr) + ':' + code] || ENTRY['*:' + code];
    if (e) return { text: e[0], means: e[1], todo: e[2], known: true };
    const link = /^[C-F]/.test(code);      // the top two bits set: the standard's group for messages between units
    return { known: false, text: link ? 'Message or link fault' : 'No description yet',
        means: link ? 'This app has no description for this code yet. Codes that start with C, D, E or F are usually about a message another control unit should have sent.' : 'This app has no description for this code yet.',
        todo: 'Look up ' + code + ' and the unit it is in, ' + unitName(addr) + (link ? '. One flat battery or one unplugged unit can store many of these.' : '.') };
}
module.exports = { explain, unitName, hex, ENTRY };
