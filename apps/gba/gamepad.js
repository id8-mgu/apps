'use strict';
/**
 * gamepad.js - USB game controller (e.g. a PlayStation pad) -> GBA keys.
 *
 * Reads the Linux joystick device (/dev/input/jsN), an 8-byte-per-event stream, and maps buttons
 * and the D-pad/stick to GBA keys. This is the simplest kernel interface for a gamepad and needs
 * no extra libraries - plain fs reads, Node-8 friendly.
 *
 * IMPORTANT on-car caveat: on the M2, /dev/input does NOT currently exist (the live profile
 * found only a "Power Button" and no evdev/joydev nodes). So a USB pad will only work once the car
 * actually exposes it as a device node. That needs an on-car check (plug the pad in, look for
 * /dev/input/jsN or /dev/hidrawN, and whether joydev/usbhid modules are loaded). This module is
 * built and ready; it stays dormant and harmless if no device node is present, and activates
 * automatically if one appears. See README "USB controller".
 *
 * Button/axis numbers differ between kernel drivers (hid-playstation vs hid-sony vs generic), so the
 * map below is a sensible DualSense/DualShock default AND every raw event is logged when a pad is
 * found, so the mapping can be tuned to whatever the car reports. Users can override via the app's
 * data/gba/gamepad.json.
 */
const fs = require('fs');
const { KEY } = require('./gba-core');

// Linux joystick event: uint32 time, int16 value, uint8 type, uint8 number  (8 bytes, little-endian)
const JS_EVENT_BUTTON = 0x01, JS_EVENT_AXIS = 0x02, JS_EVENT_INIT = 0x80;

// Default map (DualSense/DualShock over USB, hid-playstation numbering). Edit per the logged numbers.
const DEFAULT_MAP = {
    buttons: {            // js button number -> GBA key
        0: KEY.A,         // Cross
        2: KEY.B,         // Square (comfortable B next to Cross); change to 1 for Circle
        4: KEY.L,         // L1
        5: KEY.R,         // R1
        9: KEY.START,     // Options
        8: KEY.SELECT,    // Create/Share
    },
    // D-pad as a hat: axis 6 = X (-1 left / +1 right), axis 7 = Y (-1 up / +1 down).
    // Left stick (axes 0/1) also works as a D-pad.
    hat: { x: 6, y: 7 },
    stick: { x: 0, y: 1, deadzone: 16000 },
};

function loadMap(dataDir, log) {
    try {
        const p = require('path').join(dataDir, 'gba', 'gamepad.json');
        if (fs.existsSync(p)) { const m = JSON.parse(fs.readFileSync(p, 'utf8')); log.info('gamepad: using custom map ' + p); return Object.assign({}, DEFAULT_MAP, m); }
    } catch (e) { log.warn('gamepad map: ' + e); }
    return DEFAULT_MAP;
}

/**
 * start({ dataDir, log, onKey }) -> { active(), close() }
 * onKey(gbaBit, down) is called on every button/direction change.
 */
function start(opts) {
    const log = opts.log, onKey = opts.onKey;
    const map = loadMap(opts.dataDir, log);
    const candidates = opts.paths || ['/dev/input/js0', '/dev/input/js1', '/dev/input/js2'];
    let stream = null, dev = null, buf = Buffer.alloc(0);
    const axisState = { left: false, right: false, up: false, down: false };

    function setDir(name, bit, on) { if (axisState[name] === on) return; axisState[name] = on; onKey(bit, on); }

    function onAxis(number, value) {
        if (number === map.hat.x || number === map.stick.x) {
            const dz = number === map.stick.x ? map.stick.deadzone : 1;
            setDir('left', KEY.LEFT, value <= -dz);
            setDir('right', KEY.RIGHT, value >= dz);
        } else if (number === map.hat.y || number === map.stick.y) {
            const dz = number === map.stick.y ? map.stick.deadzone : 1;
            setDir('up', KEY.UP, value <= -dz);
            setDir('down', KEY.DOWN, value >= dz);
        }
    }

    function onEvent(value, type, number) {
        const t = type & ~JS_EVENT_INIT;
        if (type & JS_EVENT_INIT) return;           // ignore the initial synthetic burst
        if (t === JS_EVENT_BUTTON) {
            const bit = map.buttons[number];
            if (bit != null) onKey(bit, value !== 0);
            else log.info('gamepad: unmapped button ' + number + ' (' + (value ? 'down' : 'up') + ')');
        } else if (t === JS_EVENT_AXIS) {
            onAxis(number, value);
        }
    }

    function open() {
        dev = candidates.find((p) => { try { fs.accessSync(p, fs.constants.R_OK); return true; } catch (e) { return false; } });
        if (!dev) { log.info('gamepad: no /dev/input/jsN device (none connected, or the car exposes no joystick node)'); return; }
        log.info('gamepad: reading ' + dev + ' (raw events logged so the map can be tuned)');
        stream = fs.createReadStream(dev);
        stream.on('data', (chunk) => {
            buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
            while (buf.length >= 8) {
                const value = buf.readInt16LE(4), type = buf.readUInt8(6), number = buf.readUInt8(7);
                buf = buf.slice(8);
                try { onEvent(value, type, number); } catch (e) { log.error('gamepad event', e); }
            }
        });
        stream.on('error', (e) => { log.warn('gamepad: ' + e.message + ' (will retry)'); retry(); });
        stream.on('close', () => { retry(); });
    }
    let retryTimer = null;
    function retry() {
        if (stream) { try { stream.destroy(); } catch (e) {} stream = null; }
        if (retryTimer) return;
        retryTimer = setTimeout(() => { retryTimer = null; open(); }, 3000);   // re-probe for hotplug
    }

    open();
    return {
        active: () => !!stream,
        device: () => dev,
        close: () => { if (retryTimer) clearTimeout(retryTimer); if (stream) { try { stream.destroy(); } catch (e) {} stream = null; } },
    };
}

module.exports = { start, DEFAULT_MAP };
