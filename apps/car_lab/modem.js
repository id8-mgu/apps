'use strict';
/**
 * modem.js - would a USB 4G stick give this car internet? Read only, from /sys and the Store's own status files.
 *
 * The Store's internet service (mgu-uplink) talks to a stick itself through usbfs; the kernel needs no driver for it. It
 * takes a CDC-ECM stick (a Huawei HiLink stick such as the E3372h: 12d1:14db / 14dc), switches one that still shows its
 * install disc (12d1:1f01), and takes RNDIS and NCM only where phones over USB are on. Serial-only, QMI and MBIM are
 * not in its list. status.json says which device it uses, lease.json is there only while it has an address.
 */
const fs = require('fs');
const R = process.env.CAR_LAB_ROOT || '', USB = '/sys/bus/usb/devices/';
const read = (f) => { try { return fs.readFileSync(R + f, 'utf8').trim(); } catch (e) { return null; } };
const json = (f) => { try { return JSON.parse(fs.readFileSync(R + f, 'utf8')); } catch (e) { return { missing: e.code || 'unreadable' }; } };
const list = (d) => { try { return fs.readdirSync(R + d); } catch (e) { return null; } };
const link = (f) => { try { return fs.readlinkSync(R + f).split('/').pop(); } catch (e) { return ''; } };
const x2 = (n) => ('0' + n.toString(16)).slice(-2);

/** every interface of every configuration, from the raw descriptors: a stick can hide its network mode in another one */
function parse(b) {
    const out = []; let cfg = 0;
    for (let i = 0; b && i + 2 <= b.length && b[i] >= 2; i += b[i]) {
        if (b[i + 1] === 2 && i + 6 <= b.length) cfg = b[i + 5];
        else if (b[i + 1] === 4 && i + 8 <= b.length) { const c = [b[i + 5], b[i + 6], b[i + 7]].map(x2).join('/'), k = cfg + ' ' + c; if (out.indexOf(k) < 0) out.push(k); }
    }
    return out;
}
const MODES = [['ecm', /^02\/06\//, 'CDC-ECM network'], ['ncm', /^02\/0d\//, 'CDC-NCM network'], ['rndis', /^(e0\/01\/03|02\/02\/ff|ef\/04\/01)$/, 'RNDIS network'],
    ['mbim', /^02\/0e\//, 'MBIM modem'], ['iphone', /^ff\/fd\/01$/, 'iPhone hotspot'], ['serial', /^02\/02\/(0[0-6])$/, 'Serial modem'], ['disc', /^08\//, 'USB storage']];
function mode(d) {
    if (d.id === '12d1:1f01') return ['switch', 'Install disc, switches to network by itself'];
    if (d.net.length) return ['adapter', 'Network adapter with its own driver'];
    const c = d.all.map((x) => x.split(' ')[1]);
    for (const m of MODES) if (m[0] !== 'disc' && c.some((x) => m[1].test(x))) return [m[0], m[2]];
    if (d.id.slice(0, 4) === '12d1' && c.some((x) => /^ff\//.test(x))) return ['stick', 'Huawei stick in serial or vendor mode'];
    return c.some((x) => MODES[6][1].test(x)) ? ['disc', 'USB storage'] : ['other', 'Not a network device'];
}
function devices() {
    const l = list(USB);
    if (!l) return null;
    return l.filter((n) => /^\d+-[\d.]+$/.test(n)).map((n) => {
        const g = (f) => read(USB + n + '/' + f) || '', ifs = l.filter((x) => x.indexOf(n + ':') === 0);
        let raw = null; try { raw = fs.readFileSync(R + USB + n + '/descriptors'); } catch (e) { /* the running configuration then */ }
        const now = ifs.map((x) => ['bInterfaceClass', 'bInterfaceSubClass', 'bInterfaceProtocol'].map((k) => read(USB + x + '/' + k) || '').join('/'));
        const d = { port: n, id: g('idVendor') + ':' + g('idProduct'), name: Array.from(new Set([g('manufacturer'), g('product')])).join(' ').trim() || 'unnamed', mbit: g('speed'), config: g('bConfigurationValue'), hub: g('bDeviceClass') === '09',
            power: g('bMaxPower'), interfaces: now, all: raw && raw.length > 18 ? parse(raw) : now.map((c) => g('bConfigurationValue') + ' ' + c), drivers: ifs.map((x) => link(USB + x + '/driver') || 'none'),
            net: ifs.reduce((a, x) => a.concat(list(USB + x + '/net') || []), []), serial: ifs.reduce((a, x) => a.concat((list(USB + x) || []).filter((f) => /^ttyUSB/.test(f)), list(USB + x + '/tty') || []), []) };
        const m = mode(d); d.mode = m[0]; d.modeText = m[1];
        return d;
    }).filter((d) => !d.hub);
}
/** the internet service: its state, without the names of Wi-Fi networks */
function uplink() {
    const s = json('/run/mgu-uplink/status.json'), l = json('/run/mgu-uplink/lease.json');
    const dev = s.device || null, wifi = !!dev && dev.kind === 'wifi';
    return { running: !s.missing, why: s.missing || null, state: s.state || null, kind: dev ? dev.kind : null, name: dev ? (wifi ? '(Wi-Fi)' : dev.name) : null, error: s.error && !wifi ? s.error : s.error ? '(Wi-Fi error, left out)' : null,
        preferred: s.preferred || '', usbPhone: s.usbPhone === undefined ? null : s.usbPhone, wifi: s.wifi ? s.wifi.link : null,
        lease: l.missing ? null : { interface: l.interface, ip: l.ip, router: l.router, dns: (l.dns || []).length, updated: l.updated } };
}
const NETS = ['ecm', 'switch', 'adapter', 'rndis', 'ncm'], KIND = { ecm: 'usbecm', switch: 'usbecm', adapter: 'usb', rndis: 'rndis', ncm: 'ncm' };
const MODEM = NETS.concat(['mbim', 'serial', 'stick']);
/** four questions, each { q, ok: true | false | null (not known yet), a } and one line that sums them up */
function check() {
    const all = devices(), up = uplink(), kernel = (list('/sys/class/net') || []).map((n) => n + ' ' + (read('/sys/class/net/' + n + '/operstate') || ''));
    const cand = (all || []).filter((d) => MODEM.indexOf(d.mode) >= 0).sort((a, b) => MODEM.indexOf(a.mode) - MODEM.indexOf(b.mode)), d = cand[0] || null;
    const steps = [], add = (q, ok, a) => steps.push({ q, ok, a });
    const phone = d && (d.mode === 'rndis' || d.mode === 'ncm'), can = !!d && NETS.indexOf(d.mode) >= 0 && !(phone && up.usbPhone === false);
    const used = !!d && up.kind === KIND[d.mode];
    if (all === null) add('Seen by the car', null, 'This app may not look at USB');
    else add('Seen by the car', d ? true : null, d ? d.name + ', ' + d.id + ', ' + (d.mbit || '?') + ' Mbit/s' : all.length ? 'No modem among ' + all.length + ' USB device' + (all.length > 1 ? 's' : '') : 'Nothing plugged in');
    add('Mode it comes up in', d ? can : null, d ? d.modeText + (phone && up.usbPhone === false ? ', left alone: Phones over USB is off in the Store' : can ? '' : ', the Store cannot use this') : 'Waiting for a stick');
    add('Picked for internet', !up.running ? (d ? false : null) : used ? true : d && can && up.state !== 'searching' && up.kind ? false : null,
        !up.running ? (up.why === 'ENOENT' ? 'The Store\'s internet service is not running' : 'Cannot read the internet service (' + up.why + ')') : used ? 'Yes, ' + up.state + (up.error ? ': ' + up.error : '')
            : !d ? 'Service is ' + up.state + (up.kind ? ' on ' + (up.kind === 'wifi' ? 'Wi-Fi' : up.kind) : '') : up.kind === 'wifi' ? 'Not yet: Wi-Fi is in use and goes first' : up.kind ? 'Not yet: ' + up.kind + ' is in use' : 'Not yet, service is ' + up.state + (up.error ? ': ' + up.error : ''));
    add('Gets an address', used ? (up.lease ? true : null) : null, used ? (up.lease ? up.lease.ip + ' from ' + up.lease.router : 'Waiting for one') : up.lease ? 'The current address is not from a stick' : 'None yet');
    const good = steps.filter((s) => s.ok === true).length, bad = steps.filter((s) => s.ok === false)[0];
    const verdict = good === 4 ? 'This stick works with the car. Open the Store to see that its SIM has data.' : !d ? 'Plug a 4G stick into a USB data port.' : !can ? 'The Store cannot use this stick as it is.'
        : up.kind === 'wifi' ? 'The stick looks right. In the Store, set the connection to USB to try it.' : bad ? 'The stick looks right, but something is in the way.' : 'The stick looks right. Give it up to a minute.';
    return { steps, good, verdict, stick: d, devices: all, uplink: up, interfaces: kernel };
}
/** what changed, for the log: a switching stick leaves and comes back as another device within seconds */
const mark = (c) => (c.stick ? c.stick.id + ' ' + c.stick.mode : 'no stick') + ', service ' + (c.uplink.state || 'off') + (c.uplink.kind ? ' on ' + c.uplink.kind : '') + (c.uplink.lease ? ', has an address' : '');
module.exports = { check, mark, parse };
