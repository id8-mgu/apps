'use strict';
// node8 test.js <built javascript folder>: the built app on the head unit's own Node version, with a pretend service that answers slowly
// and a pretend car that sends its speed only when it changes
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), Module = require('module'), fake = require('./fakeservice');
const js = path.resolve(process.argv[2]), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mi-'));
process.env.MIRROR_SOCKET = path.join(dir, 's.sock'); process.env.MIRROR_FRAMES = path.join(dir, 'frames');
let impl; const load = Module._load; Module._load = function (r) { return r === './kit/mgu' ? { run: (i) => { impl = i; }, SPEC: { version: JSON.parse(fs.readFileSync(path.join(__dirname, '../app.json'), 'utf8')).version, title: 'Phone Mirror' } } : load.apply(this, arguments); };
const { Recorder } = require(js + '/kit/record'); require(js + '/app.js');
const logged = [], log = { info(m) { logged.push(m); }, warn(m) { logged.push(m); }, error(w, e) { console.error('ERROR', w, e && e.stack); process.exit(1); }, debug() {} };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let shift = 0; const real = Date.now; Date.now = () => real() + shift;
let s = null; const serve = () => { s = fake({ sock: process.env.MIRROR_SOCKET, frames: process.env.MIRROR_FRAMES, slow: 60 }); };
const subs = {}, V2 = 'de.bmw.infotainment.vehicle.Vehicle2', CCU = 'de.bmw.infotainment.controlelements.FrontCCU', COND = 'de.bmw.infrastructure.VehicleCondition';
const feed = (i, f, v) => (subs[i] || []).forEach((h) => h[f] && h[f](v));
let kmh = null, quiet = false, loop, cv = null, said = [], films = [], front = true, named = null, touch, vis = [];
const tell = () => { if (kmh !== null && !quiet) feed(V2, 'statusCarSpeed2', { speedVehicleCentreOfGravity: kmh * 64 }); };       // (the kit reads it again every 2 s)
const speed = async (v) => { kmh = v; tell(); await sleep(300); };
const text = Recorder.prototype.text; Recorder.prototype.text = function (t, x, y, size, c, o) { const w = this.textWidth(t, size, o); said.push({ s: String(t), x: o && o.align === 'center' ? x - w / 2 : x, y, w }); return text.apply(this, arguments); };
const video = Recorder.prototype.video; Recorder.prototype.video = function (id, x, y, w, h) { films.push([x, y, w, h].map(Math.round)); return video.apply(this, arguments); };
/* the knob: the kit hands us each push alone, and the menu closes the app by itself */
let closed = 0, tookKnob = null, kn = 0; const knob = async (way) => { const m = (w) => ({ frontRotaryEncoderOperation: kn, frontRotaryEncoderPushButton: 0, frontRotaryEncoderDeflection: w ? { left: 'WEST_KURZ_GEDRUECKT', right: 'OST_KURZ_GEDRUECKT' }[w] : 0 }); feed(CCU, 'statusRotaryEncoderState', m()); if (tookKnob) tookKnob({}); feed(CCU, 'statusRotaryEncoderState', m(way)); feed(CCU, 'statusRotaryEncoderState', m()); await sleep(200); draw(); const c = closed; closed = 0; return c ? 'closed' : 'open'; };
const notes = JSON.parse(fs.readFileSync(path.join(__dirname, '../news.json'), 'utf8')), news = { list: notes, take() { const l = this.list; this.list = []; return l; } };
const reports = { url: 'x', on: true, pages: [], page(k) { this.pages.push(k); }, set(v) { this.on = v; } };
const ctx = { news, reports, spec: { title: 'Phone Mirror', version: JSON.parse(fs.readFileSync(path.join(__dirname, '../app.json'), 'utf8')).version }, app: { on() {} }, ui: { isVisible: () => front, hasFocus: () => front, onVisible: (f) => vis.push(f), close: () => { closed++; }, image: () => Promise.resolve() }, log, dataDir: dir,
    signals: { watch(i, n, h) { (subs[i] = subs[i] || []).push(h); return Promise.resolve({ proxy: true }); }, proxy: () => sleep(20).then(() => ({})), onAvailable: (p, f) => setTimeout(() => f(true), 20) },
    controller: { onInput(f, o) { assert(o && o.all); tookKnob = f; } }, onTouch: (f) => { touch = f; }, onScroll() {}, canVideo: () => true, videoFile: (id, p) => { named = p; }, canvas: () => { cv = new Recorder(1440, 382, { textScale: 2 }); said = []; films = []; return cv; }, loop: (n, f, d) => { loop = d; } };
const draw = () => { shift += 20; tell(); loop(); return said; }, words = () => { draw(); return said.map((q) => q.s).join(' | '); };
const until = async (re, not) => { for (let i = 0; i < 160; i++) { const w = words(); if (re.test(w) === !not) return w; await sleep(25); } throw new Error((not ? 'still ' : 'never ') + re + ': ' + words()); };
const becomes = async (f, what) => { for (let i = 0; i < 160; i++) { draw(); if (f()) return; await sleep(25); } throw new Error('never: ' + what); };
const press = async (t) => { draw(); const q = said.filter((k) => k.s === t)[0]; assert(q, 'no "' + t + '" in ' + words()); const hit = cv.targets.filter((g) => q.x + q.w / 2 >= g.x && q.x + q.w / 2 < g.x + g.w && q.y - 6 >= g.y && q.y - 6 < g.y + g.h).sort((a, b) => b.r - a.r)[0]; assert(hit, 'nothing to press at ' + t); hit.run(); await sleep(20); draw(); };
const show = async (on) => { front = on; vis.forEach((f) => f('MAIN', on)); await sleep(300); draw(); };
const count = (c) => s.got.filter((m) => m.cmd === c).length;
const assertRejects = async (p, re) => { let e = null; try { await p; } catch (x) { e = x; } assert(e && re.test(e.message), 'it could be pressed'); };
const tests = [], t = (name, f) => tests.push([name, f]);

t('without the service it says so, and finds it later', async () => { await until(/service is not running/); serve(); await until(/Getting ready|Ready for your iPhone/); await until(/Choose BMW 12345/); assert.deepStrictEqual(s.got[0], { cmd: 'on', on: true }); });
t('a code is shown large, and goes', async () => { s.set({ state: 'code', code: '4072' }); await until(/Enter this code.*4 \| 0 \| 7 \| 2/); });
t('no speed from the car yet: no picture', async () => { s.phone(332, 720); await until(/Picture hidden while you drive/); assert.strictEqual(films.length, 0); assert.strictEqual(named, null); });
t('parked: the picture, all of it, the menu hidden', async () => { await speed(0); await becomes(() => films.length === 1, 'a picture'); assert.deepStrictEqual(films[0], [704, 0, 176, 382]); assert(named); assert(!/Picture size/.test(words())); });
t('what is new: once, when parked', async () => { await until(new RegExp(notes[0].notes[0].slice(0, 20))); await press('Phone Mirror ' + ctx.spec.version); await until(new RegExp(notes[0].notes[0].slice(0, 20)), true); assert.strictEqual(news.list.length, 0); });
t('turned sideways: a new file, wider; the three sizes', async () => {
    s.phone(1560, 720); await becomes(() => films[0] && films[0][2] === 828, 'a wide picture'); await press('Screen'); await until(/Picture size/); draw(); assert.deepStrictEqual(films[0], [648, 8, 792, 366]);
    await press('Picture size'); await press('Fill'); await press('Screen'); draw(); assert.deepStrictEqual(films[0], [144, -108, 1296, 598]);
    await press('Screen'); await press('Picture size'); await press('Zoom'); await press('Picture size'); await press('Whole screen'); assert.strictEqual(JSON.parse(fs.readFileSync(dir + '/options.json')).size, 'fit');
});
t('the knob pushed left closes the app only from the furthest left', async () => {
    const go = async (l) => { const r = []; for (const w of l) r.push(await knob(w)); return r.join(' '); };
    await press('Options'); assert.strictEqual(await go(['left', 'left']), 'open closed'); await press('Details'); assert.strictEqual(await go(['left']), 'open'); await until(/Menu side/);
    await press('Menu side'); await press('Right'); assert.strictEqual(await go(['left', 'left']), 'open closed'); assert.strictEqual(await go(['right', 'right', 'right']), 'open open open');
    assert.strictEqual(await go(['left']), 'open'); await press('Details'); await go(['left']); assert(!/Menu side/.test(words())); assert.strictEqual(await go(['right', 'right']), 'open open'); await until(/Menu side/); await press('Menu side'); await press('Left'); await press('Screen');
});
t('moving hides the picture, the phone stays connected, parked brings it back', async () => {
    await speed(20); await until(/Picture hidden while you drive.*It returns when you park/); assert.strictEqual(films.length, 0); await becomes(() => named === null, 'the file let go'); assert.strictEqual(s.st.state, 'on');
    await press('Options'); await until(/Video in motion: Park to turn on/); assert(!/[Ss]ound/.test(words())); await assertRejects(press('Video in motion: Park to turn on'), /nothing to press/); await press('Screen'); await speed(0); await becomes(() => films.length === 1, 'the picture');
});
t('Video in motion: only when parked and asked, off after the ignition, a start and a sleep, and never saved', async () => {
    const cond = (n) => feed(COND, 'VehicleCondition', { statusConditionVehicle: n }), on = async () => { await press('Options'); await press('Video in motion'); await until(/Turn on Video in motion/); await press('Turn on'); await press('Screen'); };
    const shows = async () => { await speed(60); await becomes(() => films.length === 1, 'the picture'); }, hides = async () => { await speed(60); await until(/Picture hidden/); assert.strictEqual(films.length, 0); await speed(0); };
    cond(10); await press('Options'); await press('Video in motion'); await press('Cancel'); await press('Screen'); await hides();
    await on(); await shows(); await sleep(600); draw(); assert.strictEqual(films.length, 1); assert(named); await press('Options'); await press('Video in motion'); await press('Screen'); await until(/Picture hidden/); await speed(0);
    for (const n of [5, 8]) { await on(); await shows(); await speed(0); cond(n); await hides(); cond(10); }
    await on(); shift += 30000; await sleep(600); await hides();
    assert(!/motion/i.test(fs.existsSync(dir + '/options.json') ? fs.readFileSync(dir + '/options.json', 'utf8') : '')); await becomes(() => films.length === 1, 'the picture');
});
t('Share reports: there, on, and turned off; the pages are named', async () => {
    await press('Options'); await until(/Share reports/); await press('Share reports'); assert.strictEqual(reports.on, false); await press('Share reports'); assert.strictEqual(reports.on, true);
    const own = JSON.parse(fs.readFileSync(path.join(__dirname, '../app.json'), 'utf8')).pages; await press('Phones'); await press('Screen'); reports.pages.forEach((k) => assert(own.indexOf(k) >= 0, k)); assert(reports.pages.indexOf('phones') >= 0);
});
t('a speed that goes quiet counts as moving', async () => { await becomes(() => films.length === 1, 'the picture'); quiet = true; shift += 6000; await until(/Picture hidden/); assert.strictEqual(films.length, 0); quiet = false; await speed(0); await becomes(() => films.length === 1, 'the picture'); });
t('leaving: no picture at once, a short pop-up is nothing, after a minute it stops', async () => {
    await show(false); assert.strictEqual(named, null); shift += 9000; await sleep(300); await show(true); await becomes(() => films.length === 1, 'the picture'); assert.strictEqual(s.got.filter((m) => m.cmd === 'on' && m.on === false).length, 0);
    await show(false); for (let i = 0; i < 5; i++) { shift += 13000; await sleep(260); } await becomes(() => s.st.state === 'off', 'off'); await show(true); await until(/Ready for your iPhone/);
});
t('leaving with "Stop when I leave" off: the phone stays, but nobody new can come', async () => {
    await press('Options'); await press('Stop when I leave the app'); s.phone(332, 720); await sleep(400);
    await show(false); for (let i = 0; i < 6; i++) { shift += 13000; await sleep(260); } assert.strictEqual(s.st.state, 'on'); assert.strictEqual(named, null);
    s.phone(0); await becomes(() => s.st.state === 'off', 'off'); await show(true);
});
t('stop, and removing a phone', async () => {
    await press('Screen'); await until(/Ready/); s.phone(332, 720); await until(/Ready/, true); await press('Screen'); await press('Stop mirroring'); await until(/Ready/); assert.strictEqual(count('drop'), 1);
    s.set({ phones: [{ id: 'aa11', name: 'Zo\u00eb\u2019s phone \ud83d\ude97' }] }); await press('Phones'); await until(/Zoe's phone/); await press("Zoe's phone"); await press('Remove'); await until(/No phones yet/i); assert.strictEqual(count('forget'), 1);
});
t('Details, and what went wrong in words', async () => { await press('Options'); await press('Screen'); s.set({ state: 'on', video: null, error: 'The picture could not be shown' }); await until(/could not be shown/); s.set({ state: 'nonet', error: null }); await until(/Wi-Fi is off/); s.set({ state: 'failed' }); await until(/did not start/); });
t('the service stops: said', async () => { s.close(); await until(/service is not running/); });
t('nothing private in the log', async () => { const l = logged.join('\n'); ['12345', '4072', 'phone \ud83d', 'My phone'].forEach((w) => assert(l.indexOf(w) < 0, w)); });

(async () => { Promise.resolve(impl.start(ctx)).catch((e) => { console.error(e); process.exit(1); }); await sleep(100); for (const [name, f] of tests) { try { await f(); console.log('ok  ' + name); } catch (e) { console.log('FAIL ' + name + '\n' + e.stack); process.exit(1); } } console.log('ALL ' + tests.length + ' PASSED'); process.exit(0); })();
