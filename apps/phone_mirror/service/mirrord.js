'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * mirrord.js - the background part of Phone Mirror. It runs the AirPlay receiver (mirror-rx, UxPlay made for the
 * head unit) only while the app asks for it, opens the firewall for it meanwhile, and keeps the list of phones that may
 * connect without a code. When the app goes away the receiver ends and the firewall is as it was. Plain Node 8.
 *
 * Socket /run/phone-mirror-d/ctl.sock, JSON lines:
 *   app:     {"cmd":"on","on":true|false}   wait for a phone, or stop      {"cmd":"drop"}  end the phone's mirroring
 *            {"cmd":"forget","id":"..."}    this phone needs a code again  {"cmd":"diag"}  what the car's log would say
 *   service: {"ev":"state","version","state","name","code","phone","phones":[{"id","name"}],"video","error"}
 *              state: off | nonet | starting | wait | code | on | failed
 *              video: {"w","h","path"} while a picture comes (else null)
 *            {"ev":"diag","lines":[...]}
 *
 * Never written to the log: the car's name, a phone's name, a code, an address or a key.
 */
const fs = require('fs'), net = require('net'), os = require('os'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
const nft = require('./nft');
const E = process.env, VERSION = '0.3.0';
const SOCK = E.MIRROR_SOCK || '/run/phone-mirror-d/ctl.sock', STATE = E.MIRROR_STATE || '/var/opt/phone-mirror-d/state', BIN = E.MIRROR_BIN || path.join(__dirname, 'mirror-rx');
const FRAMES = E.MIRROR_FRAMES || '/dev/shm/mgu-video-phonemirror', NAMES = E.MIRROR_NAMES || '/var/opt/public/con';
const PORT = Number(E.MIRROR_PORT) || 7300, PORTS = [PORT, PORT + 1, PORT + 2];       // (7000 is the car's own CarPlay)
const NOBODY = 65534, APPS = 12202, GROUPS = 'video';
const TICK = Number(E.MIRROR_TICK) || 5000, CODE_FOR = 120000, TRIES = 4, MOST = 10;
const log = (m) => console.log(m);
const root = process.getuid() === 0;

/* ---------- the car's name, as its Bluetooth shows it ---------- */
/** "BMW 12345" from where the head unit keeps its connections (found by noth4m4d/mgu-hamadstools); plain "BMW" without it */
function carName(done) {
    cp.execFile('/bin/sh', ['-c', 'ulimit -c 1; grep -rhoasE "BMW [0-9]{5}" "$0" 2>/dev/null | head -n 200', NAMES], { timeout: 10000, maxBuffer: 1 << 20 }, (e, out) => {
        const n = {}; String(out || '').split('\n').filter((s) => /^BMW \d{5}$/.test(s)).forEach((s) => { n[s] = (n[s] || 0) + 1; });
        done(Object.keys(n).sort((a, b) => n[b] - n[a])[0] || null);
    });
}

/* ---------- the network the phone is on ---------- */
/** the car's own Wi-Fi if a phone is on it, else the phone's hotspot if the car is on that, else the car's own */
function pickNet(ifaces, arp) {
    const list = []; Object.keys(ifaces).forEach((name) => (ifaces[name] || []).forEach((a) => { if ((a.family === 'IPv4' || a.family === 4) && !a.internal && !/^169\.254\./.test(a.address)) list.push({ iface: name, ip: a.address }); }));
    const hot = list.filter((a) => /^172\.20\.10\./.test(a.ip))[0], car = list.filter((a) => a.iface === 'wlan_bridge')[0] || list.filter((a) => a !== hot && /^(wlan|uap|wl|p2p)/.test(a.iface))[0];
    const busy = car && String(arp).split('\n').some((l) => { const f = l.trim().split(/\s+/); return f[5] === car.iface && f[2] === '0x2' && !/^[0:]+$/.test(f[3]); });
    if (car && (busy || !hot)) return Object.assign({ kind: "the car's Wi-Fi", busy: !!busy }, car);
    return hot ? Object.assign({ kind: "the phone's hotspot", busy: true }, hot) : null;
}
function network() {
    if (E.MIRROR_NET) { const m = E.MIRROR_NET.split('='); return m[1] ? { iface: m[0], ip: m[1], kind: 'test', busy: true } : null; }
    let arp = ''; try { arp = fs.readFileSync('/proc/net/arp', 'utf8'); } catch (e) { /* none */ }
    return pickNet(os.networkInterfaces(), arp);
}

/* ---------- what is kept: our own identity and the phones ---------- */
const RX = path.join(STATE, 'rx'), file = (n) => path.join(STATE, n);
const kept = { id: '', phones: [] };
const idOf = (key) => crypto.createHash('sha256').update(key).digest('hex').slice(0, 12);
function save() { fs.writeFileSync(file('phones.json.new'), JSON.stringify(kept), { mode: 0o600 }); fs.renameSync(file('phones.json.new'), file('phones.json')); }
function load() {
    [STATE, RX].forEach((d, i) => { try { fs.mkdirSync(d); } catch (e) { if (e.code !== 'EEXIST') throw e; } fs.chmodSync(d, i ? 0o700 : 0o711); });
    if (root) fs.chownSync(RX, NOBODY, NOBODY);
    let j = null; try { j = JSON.parse(fs.readFileSync(file('phones.json'), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') log('the list of phones was not read: ' + (e.code || e.name)); }
    if (j && /^02(:[0-9a-f]{2}){5}$/.test(j.id)) kept.id = j.id;
    if (j && Array.isArray(j.phones)) kept.phones = j.phones.filter((p) => p && /^[A-Za-z0-9+/=]{40,48}$/.test(p.key)).slice(-MOST).map((p) => ({ key: p.key, dev: String(p.dev || ''), name: String(p.name || '') }));
    if (!kept.id) { kept.id = '02' + crypto.randomBytes(5).toString('hex').replace(/../g, ':$&'); save(); }
}
/** the receiver reads who is known from a file of its own */
function writeKnown() {
    const f = path.join(RX, 'known'); try { fs.unlinkSync(f); } catch (e) { /* none */ }
    fs.writeFileSync(f, kept.phones.map((p) => p.key + ',phone\n').join(''), { mode: 0o600, flag: 'wx' }); if (root) fs.chownSync(f, NOBODY, NOBODY);
}
function paired(key, dev, name) {
    if (!/^[A-Za-z0-9+/=]{40,48}$/.test(key)) return;
    const was = kept.phones.filter((p) => p.key === key)[0];
    kept.phones = kept.phones.filter((p) => p.key !== key && !(dev && p.dev === dev)).concat({ key, dev, name: name || (was && was.name) || '' }).slice(-MOST);
    save(); if (!was) log('a new phone was paired, ' + kept.phones.length + ' known');
}

/* ---------- the receiver ---------- */
const s = { want: false, name: 'BMW', named: false, net: null, child: null, up: false, code: null, codeAt: 0, phone: null, phoneKey: null, video: null, picture: null, error: null, fails: 0, stats: null, wall: null, said: [] };
let retry = null, change = Promise.resolve();
const LINES = /mgu: (refused|too many|pairing)|ERROR|WARNING|error|failed|Assert|decoder/;
function heard(line) {
    if (line.indexOf('MGU ') === 0) { let m = null; try { m = JSON.parse(line.slice(4)); } catch (e) { return; } event(m); return; }
    // (UxPlay's lines can hold names and addresses: only the kind we know, with those masked)
    if (!LINES.test(line)) return;
    line = line.replace(/([0-9a-f]{2}:){5}[0-9a-f]{2}/gi, '[id]').replace(/\d+\.\d+\.\d+\.\d+/g, '[ip]').replace(/[^\x20-\x7e]/g, '').slice(0, 140);
    if (s.said[s.said.length - 1] !== line) { s.said.push(line); if (s.said.length > 8) s.said.shift(); }
}
function event(m) {
    if (m.ev === 'code') { s.code = /^\d{4}$/.test(m.a) ? m.a : null; s.codeAt = Date.now(); }
    else if (m.ev === 'paired') { s.code = null; paired(String(m.a), String(m.b), String(m.c)); }
    else if (m.ev === 'client') { s.code = null; s.phone = String(m.name || '').slice(0, 60) || 'iPhone'; }
    else if (m.ev === 'video') { if (m.codec !== 'h264') { s.error = 'The phone sends a picture that the car cannot show'; } else s.size = m.w + ' x ' + m.h; }
    else if (m.ev === 'decoder') { s.code = null; s.picture = m.ok ? 'ok' : String(m.error); s.video = m.ok ? { w: m.w, h: m.h, path: FRAMES } : null; s.error = m.ok ? null : 'The picture could not be shown'; log(m.ok ? 'a picture comes' : 'no picture: ' + s.picture); }
    else if (m.ev === 'stop') { s.video = null; s.phone = null; s.error = null; }
    else if (m.ev === 'stats') { s.stats = m; return; }
    else return;
    tell();
}
function spawn() {
    writeKnown();
    try { fs.unlinkSync(FRAMES); } catch (e) { /* none */ }
    const env = { HOME: RX, PATH: '/usr/bin:/bin', UXPLAY_MDNS_IPV4: s.net.ip, MGU_VIDEO_PATH: FRAMES };
    if (root) { env.MGU_RUN_AS = 'nobody'; env.MGU_GROUPS = GROUPS; }
    if (E.MIRROR_RX_ENV) Object.assign(env, JSON.parse(E.MIRROR_RX_ENV));
    const c = cp.spawn(BIN, ['-n', s.name, '-nh', '-p', String(PORT), '-m', kept.id, '-s', '1920x720@60', '-pin', '-reg', path.join(RX, 'known'), '-key', path.join(RX, 'key.pem'), '-reset', '8', '-nofreeze'], { env, cwd: RX, stdio: ['ignore', 'pipe', 'pipe'] });
    s.child = c; s.up = false; const born = Date.now();
    [c.stdout, c.stderr].forEach((o) => { let b = ''; o.setEncoding('utf8'); o.on('data', (d) => { b += d; if (b.length > 65536) b = b.slice(-65536); let i; while ((i = b.indexOf('\n')) >= 0) { const l = b.slice(0, i); b = b.slice(i + 1); if (s.child === c) { if (/^Initialized server socket/.test(l)) { s.up = true; tell(); } heard(l); } } }); });
    const gone = (why) => {
        if (c.over) return; c.over = true; if (c.done) c.done();
        if (s.child !== c) return;
        s.child = null; quiet(); if (!s.want) return;
        s.fails = Date.now() - born > 60000 ? 1 : s.fails + 1; log('the receiver ended (' + why + ')');
        if (s.fails >= TRIES) { s.error = 'The receiver does not start'; closeWall(); } else retry = setTimeout(() => { retry = null; if (s.want && !s.child) go(); }, 1000 * s.fails);
        tell();
    };
    c.on('error', (e) => gone(e.code || 'error')); c.on('exit', (code, sig) => gone(sig || 'code ' + code));
}
function quiet() { s.up = false; s.code = null; s.phone = null; s.video = null; s.stats = null; s.error = null; try { fs.unlinkSync(FRAMES); } catch (e) { /* none */ } }
/** ends it, at the latest after 3 s */
function end() {
    clearTimeout(retry); retry = null; const c = s.child; s.child = null; quiet();
    if (!c || c.over) return Promise.resolve();
    return new Promise((ok) => { const t = setTimeout(() => c.kill('SIGKILL'), 2500); c.done = () => { clearTimeout(t); ok(); }; c.kill('SIGTERM'); });
}
function openWall() {
    try { const r = nft.apply({ iface: s.net.iface, ports: PORTS, uid: root ? NOBODY : process.getuid() }); s.wall = r.errors.length ? r.errors[0] : 'open, ' + r.chains + ' chains'; if (r.changed) log('firewall: ' + s.wall); } catch (e) { s.wall = 'failed: ' + String(e.stderr || e.message).split('\n')[0].slice(0, 120); log('firewall ' + s.wall); }
}
function closeWall() { try { const n = nft.remove(); if (n) log('firewall: ' + n + ' rules taken out'); s.wall = 'closed'; } catch (e) { s.wall = 'not closed: ' + String(e.stderr || e.message).split('\n')[0].slice(0, 120); log('firewall ' + s.wall); } }

/** one step at a time: what is wanted, and what is there */
function go() { change = change.then(step).catch((e) => log('step: ' + (e && e.message))); return change; }
let moving = null;
function step() {
    if (!s.want) { const had = s.child || s.wall && s.wall !== 'closed'; return end().then(() => { if (had) { closeWall(); log('off'); } s.net = null; tell(); }); }
    const n = network(), same = n && s.net && n.iface === s.net.iface && n.ip === s.net.ip;
    if (s.child && !s.phone && !s.code && !same) {                                     // (another network: believed the second time)
        const k = n ? n.iface + n.ip : ''; if (moving !== k) { moving = k; return null; }
        moving = null; return end().then(() => { closeWall(); s.net = null; if (n) return begin(n); tell(); return null; });
    }
    moving = null;
    if (s.child) { openWall(); if (s.code && Date.now() - s.codeAt > CODE_FOR) { s.code = null; tell(); } return null; }
    if (s.fails >= TRIES || retry) return null;
    if (!n) { s.net = null; tell(); return null; }
    return begin(n);
}
function begin(n) {
    return new Promise((ok) => { if (s.named) ok(); else carName((x) => { s.named = true; if (x) s.name = x; log("the car's name was " + (x ? 'found' : 'not found: BMW')); ok(); }); }).then(() => { if (!s.want) return; s.net = n; log('waiting for a phone on ' + n.kind); openWall(); spawn(); tell(); });
}

/* ---------- the app ---------- */
const apps = [];
const stateNow = () => (!s.want ? 'off' : s.fails >= TRIES ? 'failed' : s.video || s.error && s.phone ? 'on' : s.code ? 'code' : !s.child ? (s.net || network() ? 'starting' : 'nonet') : s.up ? 'wait' : 'starting');
const report = () => ({ ev: 'state', version: VERSION, state: stateNow(), name: s.name, code: s.code, phone: s.phone, phones: kept.phones.map((p) => ({ id: idOf(p.key), name: p.name || 'iPhone' })), video: s.video, error: s.fails >= TRIES ? 'The receiver does not start' : s.error });
const put = (c, m) => { if (!c.destroyed) c.write(JSON.stringify(m) + '\n'); };
let told = '';
function tell() { const r = JSON.stringify(report()); if (r === told) return; told = r; apps.forEach((c) => { if (!c.destroyed) c.write(r + '\n'); }); }
function diag() {
    const q = s.stats || {}, l = ['Service ' + VERSION + ', ' + stateNow(), 'Network: ' + (s.net ? s.net.kind : 'none'), 'Firewall: ' + (s.wall || 'closed'), 'Name found: ' + (!s.named ? 'not looked yet' : s.name !== 'BMW' ? 'yes' : 'no'), 'Phones known: ' + kept.phones.length,
        'Picture: ' + (s.picture || 'none yet') + (s.size ? ', ' + s.size : '') + (q.fps !== undefined ? ', ' + q.fps + ' a second, ' + q.shown + ' shown, ' + q.decerr + ' failed' : '')];
    return l.concat(s.said.slice(-4));
}
function want(on) { if (on === s.want && !(on && s.fails)) return; s.want = on; if (on) s.fails = 0; go(); }
function command(c, m) {
    if (m.cmd === 'on') { c.on1 = m.on === true; want(apps.some((a) => a.on1)); }
    else if (m.cmd === 'drop') { if (s.child) { change = change.then(end); go(); } }
    else if (m.cmd === 'forget') { const n = kept.phones.length; kept.phones = kept.phones.filter((p) => idOf(p.key) !== m.id); if (kept.phones.length < n) { save(); log('a phone was removed'); if (s.child) change = change.then(end); go(); tell(); } }
    else if (m.cmd === 'diag') put(c, { ev: 'diag', lines: diag() });
}
function onApp(c) {
    let b = ''; apps.push(c); c.setEncoding('utf8'); put(c, report());
    c.on('data', (d) => { b += d; if (b.length > 8192) { c.destroy(); return; } let i; while ((i = b.indexOf('\n')) >= 0) { let m = null; try { m = JSON.parse(b.slice(0, i)); } catch (e) { /* not ours */ } b = b.slice(i + 1); if (m && typeof m === 'object') command(c, m); } });
    c.on('error', () => {}); c.on('close', () => { const i = apps.indexOf(c); if (i >= 0) apps.splice(i, 1); want(apps.some((a) => a.on1)); });
}

function main() {
    load(); closeWall(); s.wall = null; try { fs.unlinkSync(FRAMES); } catch (e) { /* none */ }
    try { fs.unlinkSync(SOCK); } catch (e) { /* none */ }
    const server = net.createServer(onApp), mask = process.umask(0o117);
    server.listen(SOCK, () => { process.umask(mask); if (root) try { fs.chownSync(SOCK, 0, APPS); } catch (e) { log('socket: ' + e.message); } log('ready'); });
    server.on('error', (e) => { log('socket: ' + e.message); process.exit(1); });
    setInterval(() => { if (s.want) go(); }, TICK);
    const stop = () => { s.want = false; end().then(() => { closeWall(); process.exit(0); }); };
    process.on('SIGTERM', stop); process.on('SIGINT', stop);
    process.on('exit', () => { if (s.child) try { s.child.kill('SIGKILL'); } catch (e) { /* gone */ } });
}
if (require.main === module) main();
module.exports = { pickNet, carName, VERSION };
