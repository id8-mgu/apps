'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
// cast.js - videos sent from the YouTube app on a phone. The phone is linked once with a TV code (its Cast
// button, Add a device), after that its Cast button lists "MTube". Phone and car talk through YouTube's servers, so they need
// not be in the same network. Only a video's id and where it is come over this link: the car fetches the video itself.
//
// Cast (in the daemon, root) starts this same file as a child with the internet uid, keeps the link's id (state/cast.json,
// 0600: whoever has it can send videos to this car) and checks all the child says. The child holds the link. Both speak
// JSON lines on the child's stdin and stdout. Nobody's name, no code and no video id is logged.
//
// How the link works was learned from yt-cast-receiver by Patrick Kan (github.com/patrickkfkan/yt-cast-receiver, MIT):
// the addresses, the parameters and the messages. The code here is our own. Node 8: no ?. / ?? / catch without binding.
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const crypto = require('crypto');
const { StringDecoder } = require('string_decoder');

const BASE = 'https://www.youtube.com/api/lounge/';
const NAME = 'MTube', APP = 'ytcr';
const ID_RE = /^[A-Za-z0-9_-]{11}$/, SCREEN_RE = /^[\w-]{8,256}$/, DEVICE_RE = /^[\w-]{8,64}$/, SECRET_RE = /^[\w+/=-]{8,512}$/;
const S = { idle: 4, preparing: 3, playing: 1, paused: 2, ended: 4, error: 4 };   // the phone's numbers for our states
const CODE_MS = 300000, QUIET_MS = 100000, TIMEOUT_MS = 15000, TOKEN_MS = 13 * 86400000, IDS_MAX = 200;
const WAITS = [2000, 5000, 10000, 30000, 60000];

const form = (o) => Object.keys(o).map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(o[k])).join('&');

/** the messages in a stream of "length, newline, [[number, [name, ...]], ...]": found by their brackets, the length is not
 *  needed. feed(text) -> [{ aid, name, args }] */
function Reader() { this.buf = ''; }
Reader.prototype.feed = function (text) {
    this.buf += text;
    const out = [];
    let start = -1, depth = 0, str = false, used = 0;
    for (let i = 0; i < this.buf.length; i++) {
        const c = this.buf[i];
        if (str) { if (c === '\\') i++; else if (c === '"') str = false; continue; }
        if (c === '"' && depth) str = true;
        else if (c === '[' || c === '{') { if (!depth++) start = i; } else if ((c === ']' || c === '}') && depth && !--depth) {
            used = i + 1;
            let list = null;
            try { list = JSON.parse(this.buf.slice(start, used)); } catch (e) { continue; }
            if (Array.isArray(list)) list.forEach((m) => { if (Array.isArray(m) && Array.isArray(m[1]) && typeof m[1][0] === 'string') out.push({ aid: Number(m[0]) || 0, name: m[1][0], args: m[1].slice(1) }); });
        }
    }
    this.buf = this.buf.slice(used);
    if (this.buf.length > 1 << 20) throw new Error('message too long');
    return out;
};

// ---------------------------------------------------------------- the child: the link itself
/** o: { say(obj), base, lookup, via, waits, codeMs, quietMs } */
function Link(o) {
    this.o = o; this.say = o.say; this.waits = o.waits || WAITS;
    this.dev = null; this.screen = null; this.secret = null; this.token = null; this.tokenAt = 0;
    this.sid = null; this.gs = null; this.aid = 0; this.rid = 0; this.ofs = 0;
    this.phones = {}; this.list = { id: '', ids: [], at: -1, ctt: '', params: '' };
    this.st = { state: 'idle', id: null, pos: 0, dur: 0 }; this.cpn = '';
    this.queue = Promise.resolve(); this.fails = 0; this.closed = false; this.wantCode = false;
}
/** -> { status, body } ; each(text): the body as it comes, for the long request, which may stay open but not silent */
Link.prototype.ask = function (method, url, body, each) {
    const o = this.o, u = require('url').parse(url), data = body ? Buffer.from(form(body)) : null;
    return new Promise((resolve, reject) => {
        let req = null, timer = null, done = false;
        const end = (e, v) => { if (done) return; done = true; clearTimeout(timer); if (each) this.long = null; if (e) { if (req) req.abort(); reject(e); } else resolve(v); };
        const quiet = (ms) => { clearTimeout(timer); timer = setTimeout(() => end(Object.assign(new Error('timeout'), { quiet: true })), ms); };
        quiet(TIMEOUT_MS);
        const h = data ? { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': data.length } : {};
        const plain = u.protocol === 'http:' && /^(127\.0\.0\.1|localhost)$/.test(u.hostname);   // a test's pretend server, on this machine only
        const go = (sock) => {
            if (done) { if (sock) sock.destroy(); return; }
            const q = { hostname: u.hostname, port: u.port, path: u.path, method: method, headers: h, lookup: o.lookup };
            if (sock) Object.assign(q, { port: 443, defaultPort: 443, createConnection: () => require('tls').connect({ socket: sock, servername: u.hostname }) });
            req = (plain ? http : https).request(q, (res) => {
                const dec = new StringDecoder('utf8'); let text = '';
                res.on('data', (c) => {
                    if (done) return;
                    const t = dec.write(c);
                    if (each && res.statusCode === 200) { quiet(o.quietMs || QUIET_MS); try { each(t); } catch (e) { end(e); } return; }
                    text += t; if (text.length > 1 << 20) end(new Error('answer too big'));
                });
                res.on('aborted', () => end(new Error('cut off')));
                res.on('end', () => end(null, { status: res.statusCode, body: text }));
                if (each && res.statusCode === 200) quiet(o.quietMs || QUIET_MS);
            });
            req.on('error', end); req.end(data || undefined);
        };
        if (each) this.long = () => end(new Error('closed'));
        if (o.via && !plain) require('./proxy.js').connect(o.via, u.hostname, 443, { timeoutMs: TIMEOUT_MS, lookup: o.lookup }, (e, sock) => (e ? end(e) : go(sock))); else go(null);
    });
};
Link.prototype.pair = async function (what, body, method) {
    const r = await this.ask(method || 'POST', (this.o.base || BASE) + 'pairing/' + what, body);
    if (r.status !== 200) throw Object.assign(new Error(what.split('?')[0] + ' ' + r.status), { status: r.status });
    return r.body.trim();
};
Link.prototype.url = function (extra) {
    return (this.o.base || BASE) + 'bc/bind?' + form(Object.assign({ device: 'LOUNGE_SCREEN', id: this.dev, obfuscatedGaiaId: '', name: NAME, app: APP, theme: 'cl', capabilities: 'dsp,mic,dpa,ntb', cst: 'm', mdxVersion: 2,
        loungeIdToken: this.token, screenIdSecret: this.secret, enforce_screen_id_secret_validation: true, VER: 8, v: 2, zx: crypto.randomBytes(8).toString('hex').slice(0, 12), t: 1 }, extra));
};
const DEVICE = JSON.stringify({ brand: 'Generic', model: 'SmartTV', year: 0, os: 'Linux', osVersion: '', chipset: '', clientName: 'TVHTML5', dialAdditionalDataSupportLevel: 'unsupported', mdxDialServerType: 'MDX_DIAL_SERVER_TYPE_UNKNOWN' });

/** the link's id, a token for it, then a session */
Link.prototype.open = async function () {
    const fresh = async () => {
        // (since December 2026 YouTube refuses an id that came without its secret)
        const j = JSON.parse(await this.pair('generate_screen_id?enable_screen_id_secret_generation=true', null, 'GET'));
        if (!j || !SCREEN_RE.test(j.screenId) || !SECRET_RE.test(j.screenIdSecret)) throw new Error('no link id');
        this.screen = j.screenId; this.secret = j.screenIdSecret; this.token = null; this.say({ ev: 'kept', screen: this.screen, secret: this.secret, device: this.dev });
    };
    const token = async () => {
        const j = JSON.parse(await this.pair('get_lounge_token_batch', { screen_ids: this.screen })), s = j && j.screens && j.screens[0];
        if (!s || !s.loungeToken) throw Object.assign(new Error('no token'), { status: 404 });
        this.token = String(s.loungeToken); this.tokenAt = Date.now();
    };
    if (!this.screen || !this.secret) await fresh();
    if (!this.token || Date.now() - this.tokenAt > TOKEN_MS) {
        // (only YouTube saying it does not know this id makes a new one: it would unlink every phone)
        try { await token(); } catch (e) { if (e.status !== 404 && e.status !== 400) throw e; await fresh(); await token(); }
    }
    this.sid = this.gs = null; this.aid = 0; this.ofs = 0; this.rid = 10000 + crypto.randomBytes(2).readUInt16BE(0);
    const r = await this.ask('POST', this.url({ deviceInfo: DEVICE, RID: this.rid++, CVER: 1 }), { count: 0 });
    if (r.status !== 200) throw Object.assign(new Error('session ' + r.status), { status: r.status });
    const ms = new Reader().feed(r.body);
    ms.forEach((m) => { if (m.name === 'c') this.sid = String(m.args[0]); else if (m.name === 'S') this.gs = String(m.args[0]); });
    if (!this.sid || !this.gs) throw new Error('no session');
    this.phones = {};
    this.up = true; this.hush = false; this.fails = 0; this.say({ ev: 'up' }); this.tellPhones();
    ms.forEach((m) => this.on(m));
    if (this.wantCode) this.code();
};
Link.prototype.run = async function () {
    while (!this.closed) {
        try {
            if (!this.sid) await this.open();
            const rd = new Reader(), t0 = Date.now();
            const r = await this.ask('GET', this.url({ RID: 'rpc', SID: this.sid, CI: 0, AID: this.aid, gsessionid: this.gs, TYPE: 'xmlhttp' }), null, (t) => { this.hush = false; rd.feed(t).forEach((m) => this.on(m)); });
            if (r.status !== 200) throw Object.assign(new Error('link ' + r.status), { status: r.status });
            if (Date.now() - t0 < 1000) await this.sleep(1000);   // (it ends by itself every few minutes; never a tight loop)
        } catch (e) {
            if (this.closed) return;
            if (e.quiet && this.up && !this.hush) { this.hush = true; continue; }      // no word for long: the same session asked again, once
            if (e.status === 401 || e.status === 403) this.token = null;
            this.sid = null; this.up = false;
            const w = this.waits[Math.min(this.fails++, this.waits.length - 1)];
            this.say({ ev: 'down', msg: e.message, clock: /CERT_NOT_YET_VALID|CERT_HAS_EXPIRED/.test(e.code || '') });
            await this.sleep(w);
        }
    }
};
Link.prototype.sleep = function (ms) { return new Promise((r) => { this.wake = r; setTimeout(r, ms); }); };
Link.prototype.close = function () { this.closed = true; clearTimeout(this.codeT); clearTimeout(this.echo); if (this.wake) this.wake(); if (this.long) this.long(); };

/** messages to the phones, one request at a time and in order: [[name, { }], ...] */
Link.prototype.send = function (list) {
    this.queue = this.queue.then(async () => {
        if (!this.sid || this.closed) return;
        const sid = this.sid, body = { count: list.length, ofs: this.ofs };
        list.forEach((m, i) => { body['req' + i + '__sc'] = m[0]; Object.keys(m[1]).forEach((k) => { body['req' + i + '_' + k] = m[1][k]; }); });
        this.ofs += list.length;
        const r = await this.ask('POST', this.url({ deviceInfo: DEVICE, SID: sid, RID: this.rid++, AID: this.aid, gsessionid: this.gs }), body);
        // refused: this session is over. The long request ends, run() makes a new one, which tells the phones again
        if (r.status !== 200 && this.sid === sid) { this.sid = null; if (this.long) this.long(); }
    }).catch(() => { if (this.sid) { this.sid = null; if (this.long) this.long(); } });
};
/** what plays now, as the phones want to know it */
Link.prototype.now = function () {
    const s = this.st, on = !!s.id && s.state !== 'idle', dur = Math.round((s.dur || 0) / 100) / 10, pos = (s.pos || 0) + (s.state === 'playing' ? Date.now() - this.stAt : 0);
    const o = { state: S[s.state] || 4, currentTime: Math.min(dur || Infinity, Math.round(pos / 100) / 10), duration: dur, loadedTime: dur, seekableStartTime: 0, seekableEndTime: dur, cpn: this.cpn };
    if (!on) return [['nowPlaying', {}]];
    const n = Object.assign({ videoId: s.id }, o), at = this.list.ids.indexOf(s.id);
    if (this.list.id && at >= 0) { n.listId = this.list.id; n.currentIndex = this.list.ids[this.list.at] === s.id ? this.list.at : at; if (this.list.ctt) n.ctt = this.list.ctt; if (this.list.params) n.params = this.list.params; }
    return [['nowPlaying', n], ['onStateChange', o], ['onHasPreviousNextChanged', { hasPrevious: true, hasNext: true }]];
};
Link.prototype.tell = function () { if (Object.keys(this.phones).length) this.send(this.now()); };
/** the daemon says what plays */
Link.prototype.state = function (s) {
    if (s.id !== this.st.id) this.cpn = crypto.randomBytes(12).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
    this.st = s; this.stAt = Date.now(); this.tell();
};
Link.prototype.tellPhones = function () { this.say({ ev: 'phones', names: Object.keys(this.phones).map((k) => this.phones[k]) }); };
Link.prototype.code = async function () {
    clearTimeout(this.codeT);
    if (!this.wantCode || !this.up || this.closed) return;
    let wait = this.o.codeMs || CODE_MS;
    try {
        const c = (await this.pair('get_pairing_code?ctx=pair', { access_type: 'permanent', app: APP, lounge_token: this.token, screen_id: this.screen, screenIdSecret: this.secret, enforce_screen_id_secret_validation: true, screen_name: NAME, device_id: this.dev })).replace(/\D/g, '');
        if (c.length < 6 || c.length > 20) throw new Error('no code');
        if (this.wantCode) this.say({ ev: 'code', code: c });
    } catch (e) { wait = 10000; }
    if (this.wantCode && !this.closed) { clearTimeout(this.codeT); this.codeT = setTimeout(() => this.code(), wait); }
};
Link.prototype.setList = function (p) {
    const ids = String(p.videoIds || '').split(',').filter((x) => ID_RE.test(x)), id = ID_RE.test(p.videoId) ? p.videoId : null;
    let at = parseInt(p.currentIndex, 10);
    if (id && ids[at] !== id) at = ids.indexOf(id);
    if (id && at < 0) { ids.unshift(id); at = 0; }
    this.list = { id: p.listId ? String(p.listId) : '', ids: ids, at: at >= 0 ? at : -1, ctt: p.ctt || '', params: p.params || '' };
    return id;
};
/** the videos after number `at`, as many as a line carries */
Link.prototype.rest = function (at) { return this.list.ids.slice(at + 1, at + 1 + IDS_MAX); };
Link.prototype.on = function (m) {
    if (m.aid > this.aid) this.aid = m.aid;
    const p = m.args[0] && typeof m.args[0] === 'object' ? m.args[0] : {}, 
        // (the phone shows at once what it asked for: told soon how it really is, in case the car did not do it)
        act = (what, more) => { this.say(Object.assign({ ev: 'do', what: what }, more)); clearTimeout(this.echo); this.echo = setTimeout(() => this.tell(), 1500); };
    switch (m.name) {
    case 'loungeStatus': {
        let all = [];
        try { all = JSON.parse(p.devices); } catch (e) { /* none */ }
        const was = this.phones, is = {};
        (Array.isArray(all) ? all : []).forEach((d) => { if (d && d.type === 'REMOTE_CONTROL' && d.id) is[d.id] = String(d.name || d.clientName || 'Phone').slice(0, 60); });
        this.phones = is;
        if (Object.keys(is).sort().join() !== Object.keys(was).sort().join()) this.tellPhones();
        if (Object.keys(is).some((k) => !was[k])) this.send([['onAutoplayModeChanged', { autoplayMode: 'UNSUPPORTED' }], ['onVolumeChanged', { volume: 100, muted: false }]].concat(this.now()));
        return;
    }
    case 'getNowPlaying': this.send(this.now()); return;
    // the car's own volume knob is the volume: always told as full
    case 'getVolume': case 'setVolume': this.send([['onVolumeChanged', { volume: 100, muted: false }]]); return;
    case 'setPlaylist': {
        const was = this.list.ids[this.list.at], id = this.setList(p), same = id && id === this.st.id && id === was && (this.st.state === 'playing' || this.st.state === 'paused' || this.st.state === 'preparing');
        if (!id) return;
        if (same) { act('queue', { ids: this.rest(this.list.at) }); this.tell(); } else act('play', { id: id, ms: Math.max(0, Math.round(Number(p.currentTime) * 1000) || 0), before: this.list.ids.slice(Math.max(0, this.list.at - 20), this.list.at), ids: this.rest(this.list.at) });
        return;
    }
    case 'updatePlaylist': {
        const cur = this.st.id, ids = String(p.videoIds || '').split(',').filter((x) => ID_RE.test(x));
        this.list = { id: p.listId ? String(p.listId) : '', ids: ids, at: ids.indexOf(cur), ctt: '', params: p.params || '' };
        act('queue', { ids: this.list.at < 0 ? [] : this.rest(this.list.at) }); this.tell(); return;
    }
    case 'play': act('resume'); return;
    case 'pause': act('pause'); return;
    case 'stopVideo': act('stop'); return;
    case 'next': act('next'); return;
    case 'previous': act('prev'); return;
    case 'seekTo': { const ms = Math.round(Number(p.newTime) * 1000); if (ms >= 0) act('seek', { ms: ms }); return; }
    default:
    }
};

// ---------------------------------------------------------------- the daemon's side
/** d: the Daemon. On only once someone turned it on in the app, and only while the app is connected: the app is what plays. */
function Cast(d) { this.d = d; this.child = null; this.k = null; this.up = false; this.phones = []; this.codeNow = null; this.want = false; this.said = ''; this.sent = null; this.tries = 0; this.clock = false; }
Cast.prototype.file = function () { return path.join(this.d.opts.stateDir, 'cast.json'); };
Cast.prototype.kept = function () {
    if (!this.k) {
        let j = null;
        try { j = JSON.parse(fs.readFileSync(this.file(), 'utf8')); } catch (e) { /* never linked */ }
        this.k = { on: !!(j && j.on === true), screen: j && SCREEN_RE.test(j.screen) ? j.screen : null, secret: j && SECRET_RE.test(j.secret) ? j.secret : null, device: j && DEVICE_RE.test(j.device) ? j.device : crypto.randomBytes(16).toString('hex') };
    }
    return this.k;
};
Cast.prototype.save = function () {
    const f = this.file(), dir = path.dirname(f), tmp = f + '.tmp';
    try {
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, 0o700);
        try { fs.unlinkSync(tmp); } catch (e) { /* none */ }
        fs.writeFileSync(tmp, JSON.stringify(this.k), { mode: 0o600, flag: 'wx' }); fs.renameSync(tmp, f);
    } catch (e) { this.d.log('casting: not kept: ' + (e.code || e.message)); }
};
/** `cast` { on?: true|false, code?: true|false }: on false unlinks every phone. Always answered with where it stands */
Cast.prototype.cmd = function (m) {
    const k = this.kept();
    if (m.on === true && !k.on) { k.on = true; this.save(); this.d.log('casting: on'); }
    if (m.on === false) { this.end(); this.k = { on: false, screen: null, secret: null, device: crypto.randomBytes(16).toString('hex') }; this.save(); this.d.log('casting: off, every phone unlinked'); }
    if (typeof m.code === 'boolean') { this.want = m.code; if (!m.code) this.codeNow = null; this.write({ code: this.want }); }
    this.begin(); this.said = ''; this.status();
};
Cast.prototype.status = function () {
    const o = { ev: 'cast', on: this.kept().on, up: this.up, code: this.codeNow, phones: this.phones, clock: this.clock }, s = JSON.stringify(o);
    if (s !== this.said) { this.said = s; this.d.emit(o); }
};
Cast.prototype.write = function (o) { if (this.child) try { this.child.stdin.write(JSON.stringify(o) + '\n'); } catch (e) { /* it ended */ } };
Cast.prototype.begin = function () {
    const k = this.kept(), d = this.d;
    if (this.child || !k.on || !d.client || d.closed) return;
    clearTimeout(this.again); this.sent = null;
    let c;
    try { c = d.spawnFetchUid(d.opts.castCmd, [], true); } catch (e) { d.log('casting: ' + e.message); return; }
    this.child = c;
    const gone = (why) => {
        if (this.child !== c) return;
        this.child = null; this.up = false; this.phones = []; this.codeNow = null; this.status();
        d.log('casting: ended (' + why + ')');
        this.again = setTimeout(() => this.begin(), Math.min(300000, 5000 * Math.pow(2, this.tries++)));
        if (this.again.unref) this.again.unref();
    };
    let buf = '';
    c.stdout.setEncoding('utf8'); c.stderr.resume(); c.stdin.on('error', () => { /* close says */ });
    c.stdout.on('data', (t) => {
        buf += t; if (buf.length > 1 << 20) { c.kill('SIGKILL'); return; }
        let i;
        while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (this.child === c) d.guard(() => { let m = null; try { m = JSON.parse(l); } catch (e) { /* not ours */ } if (m) this.heard(m); }); }
    });
    c.on('error', (e) => gone(e.code || e.message)); c.on('close', (n, s) => gone(s || n));
    this.write({ screen: k.screen, secret: k.secret, device: k.device, code: this.want });
    this.state(true);
};
Cast.prototype.end = function () {
    const c = this.child;
    clearTimeout(this.again); this.child = null; this.up = false; this.phones = []; this.codeNow = null; this.want = false; this.tries = 0; this.said = '';
    if (c) { try { c.stdin.end(); } catch (e) { /* gone */ } const t = setTimeout(() => { try { c.kill('SIGKILL'); } catch (e) { /* gone */ } }, 1500); if (t.unref) t.unref(); }
};
const vids = (l) => (Array.isArray(l) ? l : []).filter((x) => typeof x === 'string' && ID_RE.test(x)).slice(0, IDS_MAX);
Cast.prototype.heard = function (m) {
    const k = this.kept();
    if (m.ev === 'kept') { if (SCREEN_RE.test(m.screen) && SECRET_RE.test(m.secret)) { k.screen = m.screen; k.secret = m.secret; this.save(); } } else if (m.ev === 'up') { if (!this.up) this.d.log('casting: linked to YouTube'); this.up = true; this.clock = false; this.tries = 0; } else if (m.ev === 'down') {
        if (this.up || !this.saidDown) this.d.log('casting: no link: ' + String(m.msg).replace(/[^\w .:-]/g, '').slice(0, 80));
        this.saidDown = true; this.up = false; this.codeNow = null; this.phones = []; this.clock = m.clock === true;
    } else if (m.ev === 'code') this.codeNow = this.want && /^\d{6,20}$/.test(m.code) ? m.code : null;
    else if (m.ev === 'phones') { this.phones = (Array.isArray(m.names) ? m.names : []).slice(0, 8).map((n) => String(n).slice(0, 60)); this.d.log('casting: ' + this.phones.length + ' phone(s) connected'); } else if (m.ev === 'do') {
        const o = { ev: 'cast_do', what: String(m.what) };
        if (['play', 'queue', 'resume', 'pause', 'stop', 'next', 'prev', 'seek'].indexOf(o.what) < 0) return;
        if (o.what === 'play') { if (typeof m.id !== 'string' || !ID_RE.test(m.id)) return; o.id = m.id; o.before = vids(m.before); }
        if (o.what === 'play' || o.what === 'queue') o.ids = vids(m.ids);
        if (o.what === 'play' || o.what === 'seek') o.ms = Math.max(0, Math.floor(Number(m.ms) || 0));
        this.d.emit(o); return;
    }
    this.status();
};
/** what plays, told to the child when it changed; the phone counts on by itself, so the time only when it is 3 s off */
Cast.prototype.state = function (force) {
    if (!this.child) return;
    const d = this.d, on = d.state === 'playing', now = Date.now(), l = this.sent, s = { state: d.buffering ? 'preparing' : d.state, id: d.cur ? d.cur.id : null, pos: Math.max(0, Math.round(d.elapsed || 0)), dur: d.total || (d.cur && d.cur.durationMs) || 0 };
    if (s.state === 'preparing' && !d.buffering) s.pos = d.restart ? d.restart.ms || 0 : 0;
    if (!force && l && l.s.state === s.state && l.s.id === s.id && Math.abs(l.s.dur - s.dur) < 1500 && Math.abs(l.s.pos + (on && s.state === 'playing' ? now - l.t : 0) - s.pos) < 3000) return;
    this.sent = { s: s, t: now }; this.write({ state: s });
};

if (require.main === module) {
    // (the hotspot's name servers, read each time: they can change while this runs)
    const uplink = require('./ytd.js').uplinkLookup, lookup = (h, o, cb) => (uplink() || require('dns').lookup)(h, o, cb);
    const via = require('./proxy.js').fromEnv(), say = (o) => process.stdout.write(JSON.stringify(o) + '\n');
    const link = new Link({ say: say, base: process.env.MGU_YT_LOUNGE, lookup: lookup, via: via, waits: process.env.MGU_YT_LOUNGE ? [200] : WAITS, quietMs: Number(process.env.MGU_YT_LOUNGE_QUIET) || QUIET_MS });
    let buf = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (t) => {
        buf += t; let i;
        while ((i = buf.indexOf('\n')) >= 0) {
            const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
            if (m.device) { link.dev = m.device; link.screen = m.screen; link.secret = m.secret; }
            if (typeof m.code === 'boolean') { link.wantCode = m.code; if (!m.device) link.code(); }
            if (m.state) link.state(m.state);
            if (m.device) link.run().catch((e) => { process.stderr.write(e.message); process.exit(1); });
        }
    });
    process.stdin.on('end', () => { link.close(); setTimeout(() => process.exit(0), 200); });
}
module.exports = { Cast: Cast, Link: Link, Reader: Reader };
