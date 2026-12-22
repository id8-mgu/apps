'use strict';
/** lights.js - the interior light modules on the body controller's two LIN buses: the list, and one module's timed colour. */
const BUSES = [{ name: 'LIN 1', read: 0xda5f, write: 0xda5e }, { name: 'LIN 2', read: 0xe3d1, write: 0xe3d1 }];
const NAMES = {
    0x01: 'Footwell driver front', 0x02: 'Footwell driver rear', 0x03: 'Footwell passenger front', 0x04: 'Footwell passenger rear',
    0x05: 'Driver door line', 0x06: 'Driver door decor', 0x07: 'Driver door handle', 0x08: 'Driver door pocket',
    0x0c: 'Passenger door line', 0x0d: 'Passenger door decor', 0x0e: 'Passenger door handle', 0x0f: 'Passenger door pocket',
    0x13: 'Dash line driver', 0x14: 'Dash decor driver', 0x15: 'Dash line centre', 0x16: 'Dash decor centre', 0x17: 'Dash line passenger', 0x18: 'Dash decor passenger',
    0x19: 'B-pillar driver', 0x1a: 'B-pillar passenger', 0x1b: 'Driver seat back', 0x1c: 'Passenger seat back',
    0x1d: 'Centre stack tray', 0x1e: 'Console tray', 0x1f: 'Gear selector left', 0x20: 'Gear selector right',
    0x2b: 'Console line driver front', 0x2c: 'Console line driver rear', 0x2d: 'Console line passenger front', 0x2e: 'Console line passenger rear',
    0x33: 'Driver seat back, 2nd row', 0x34: 'Passenger seat back, 2nd row', 0x4b: 'Cupholder front', 0x4c: 'Cupholder rear',
    0x51: 'Driver door trim, top', 0x52: 'Driver door trim, bottom', 0x55: 'Passenger door trim, top', 0x56: 'Passenger door trim, bottom',
    0x59: 'Driver door tweeter', 0x5a: 'Passenger door tweeter', 0x5b: 'Driver door speaker', 0x5c: 'Passenger door speaker', 0x5f: 'Centre speaker',
    0x71: 'Driver seat back left', 0x72: 'Passenger seat back left', 0x73: 'Driver seat back right', 0x74: 'Passenger seat back right',
};
const SEAT = [0x1b, 0x1c, 0x33, 0x34, 0x71, 0x72, 0x73, 0x74];
const FAULTS = ['short circuit', 'too hot', 'open load', 'internal fault'];
const hex = (n) => '0x' + (n < 16 ? '0' : '') + n.toString(16).toUpperCase();

/** the data after 62 xx xx: 26 records of 10 or 11 bytes (location, blue, green, red, brightness, white, 4 faults), FF = empty */
function parse(data, bus) {
    const size = data.length >= 26 * 11 ? 11 : 10, out = [];
    for (let i = 0, nad = 1; i + size <= data.length; i += size, nad++) {
        const r = data.slice(i, i + size);
        if (r[0] === 0xff) continue;
        out.push({ key: bus.name + '.' + nad, bus, nad, loc: r[0], name: NAMES[r[0]] || 'Light ' + hex(r[0]), seat: SEAT.indexOf(r[0]) >= 0,
            rgb: [r[3], r[2], r[1]], bright: r[4], faults: FAULTS.filter((f, k) => r[6 + k]) });
    }
    return out;
}
const cap = (v, m) => Math.max(0, Math.min(m, Math.round(v)));
/** module, on, brightness, red, green, blue, seconds: the module goes back to the car's own colour by itself after them */
const colour = (m, rgb, bright, secs) => [m.nad, 1, cap(bright, 100), cap(rgb[0], 254), cap(rgb[1], 254), cap(rgb[2], 254), Math.max(1, cap(secs, 60))];
const release = (m) => [m.nad, 0, 0, 0, 0, 0, 0];
module.exports = { BUSES, parse, colour, release, hex };
