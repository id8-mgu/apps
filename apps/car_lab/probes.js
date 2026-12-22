'use strict';
/** probes.js - read-only checks of the head unit itself: what runs, what can be reached, what is plugged in. */
const fs = require('fs'), os = require('os'), path = require('path');
const R = process.env.CAR_LAB_ROOT || '';
const read = (f) => { try { return fs.readFileSync(R + f, 'utf8').trim(); } catch (e) { return null; } };
const list = (d) => { try { return fs.readdirSync(R + d); } catch (e) { return null; } };
function access(f) {
    try { fs.statSync(R + f); } catch (e) { return e.code === 'ENOENT' ? 'not there' : 'no access'; }
    const can = (m) => { try { fs.accessSync(R + f, m); return true; } catch (e) { return false; } };
    return can(fs.constants.R_OK | fs.constants.W_OK) ? 'read and write' : can(fs.constants.R_OK) ? 'read only' : 'there, no access';
}
const SOCKS = [['Comfort (lights, seats, units)', '/run/iteriodev-comfort/ctl.sock'], ['Store renderer', '/run/mgu-render/render.sock'],
    ['Kit renderer', '/run/mgu-renderd/renderd.sock'], ['Cluster and HUD drawing', '/dev/shm/cluster-render/render.sock'], ['RideTube player', '/run/jap-ridetube-d/ctl.sock'],
    ['Audio pipes', '/run/smartx'], ['Input devices', '/dev/input'], ['Node 22', '/var/opt/jap-node22/current/bin/node'], ['Python 3.12', '/var/opt/mgu-python/current/bin/python3']];

/** USB devices: name, whether it looks like a game controller, and whether this app may open it */
function usb() {
    const l = list('/sys/bus/usb/devices');
    if (!l) return null;
    return l.filter((d) => /^\d+-[\d.]+$/.test(d)).map((d) => {
        const at = '/sys/bus/usb/devices/' + d + '/', g = (f) => read(at + f) || '', pad = (n) => ('00' + n).slice(-3);
        const ifs = l.filter((x) => x.indexOf(d + ':') === 0).map((x) => ['bInterfaceClass', 'bInterfaceSubClass', 'bInterfaceProtocol'].map((k) => read('/sys/bus/usb/devices/' + x + '/' + k) || '').join('/'));
        const xinput = ifs.some((i) => /^ff\/5d\//i.test(i) || /^ff\/47\/d0/i.test(i)), hid = ifs.some((i) => /^03\//.test(i));
        return { name: Array.from(new Set([g('manufacturer'), g('product')])).join(' ').trim() || 'unnamed', id: g('idVendor') + ':' + g('idProduct'),
            kind: xinput ? 'Xbox-type controller' : hid ? 'HID (controller, keyboard...)' : ifs.length ? 'other' : 'no interfaces', open: access('/dev/bus/usb/' + pad(g('busnum')) + '/' + pad(g('devnum'))) };
    });
}
function system() {
    const mem = read('/proc/meminfo') || '', mb = (k) => { const m = new RegExp('^' + k + ':\\s+(\\d+)', 'm').exec(mem); return m ? Math.round(m[1] / 1024) : null; };
    const hot = (list('/sys/class/thermal') || []).filter((z) => /^thermal_zone/.test(z)).map((z) => Number(read('/sys/class/thermal/' + z + '/temp'))).filter((v) => v > 0).map((v) => v / 1000);
    const st = read('/proc/self/status') || '', groups = /^Groups:\s*(.*)$/m.exec(st);
    return { node: process.version, kernel: os.release(), arch: process.arch, cpus: os.cpus().length, load: os.loadavg().map((v) => Math.round(v * 100) / 100), memTotal: mb('MemTotal'), memFree: mb('MemAvailable'),
        own: Math.round(process.memoryUsage().rss / 1048576), temp: hot.length ? Math.round(Math.max.apply(null, hot)) : null, uid: process.getuid ? process.getuid() : null, groups: groups ? groups[1].trim() : '' };
}
const places = () => SOCKS.map((s) => ({ name: s[0], path: s[1], state: access(s[1]) }));
module.exports = { usb, system, places };
