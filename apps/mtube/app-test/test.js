'use strict';
// node8 test.js <built javascript folder>: the built app on the head unit's own Node version, with a pretend service that answers slowly
// and a pretend car that sends its speed only when it changes
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), Module = require('module'), fake = require('./fakeservice');
const js = path.resolve(process.argv[2]), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mt-'));
process.env.MGU_YT_SOCKET = path.join(dir, 's.sock'); process.env.MGU_YT_VIDEO = path.join(dir, 'frames');
let impl; const load = Module._load; Module._load = function (r) { return r === './kit/mgu' ? { run: (i) => { impl = i; }, SPEC: { version: '0.2.1' } } : load.apply(this, arguments); };
const { Recorder, OP } = require(js + '/kit/record'), letters = new Set(require(js + '/letters').CHARS); require(js + '/app.js');
const log = { info() {}, warn(m) { console.log('  warn', m); }, error(w, e) { console.error('ERROR', w, e && e.stack); process.exit(1); }, debug() {} };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let shift = 0; const real = Date.now; Date.now = () => real() + shift;
const s = fake({ sock: process.env.MGU_YT_SOCKET, frames: process.env.MGU_YT_VIDEO, slow: 60 });
const subs = {}, polls = {}, V2 = 'de.bmw.infotainment.vehicle.Vehicle2', CCU = 'de.bmw.infotainment.controlelements.FrontCCU', COND = 'de.bmw.infrastructure.VehicleCondition';
const feed = (i, f, v) => (subs[i] || []).forEach((h) => h[f] && h[f](v));
let input, shut = [], alone = true, kmh = null, quiet = false, loop, cv = null, said = [], front = true, named = null, vis = [], touch;
const tell = () => { if (kmh !== null && !quiet) feed(V2, 'statusCarSpeed2', { speedVehicleCentreOfGravity: kmh * 64 }); };
// (the kit reads it again every 2 s; here at each drawing, because the clock runs fast)
const speed = async (v) => { kmh = v; tell(); await sleep(320); };
const text = Recorder.prototype.text; Recorder.prototype.text = function (t, x, y, size, c, o) { const w = this.textWidth(t, size, o); said.push({ s: String(t), x: o && o.align === 'center' ? x - w / 2 : o && o.align === 'right' ? x - w : x, y, w }); return text.apply(this, arguments); };
const video = Recorder.prototype.video; let films = [], clips = [];
Recorder.prototype.video = function (id, x, y, w, h) { films.push([x, y, w, h]); return video.apply(this, arguments); };
const pages = [], rep = { url: 'https://service.example', on: true, page(p) { if (pages.indexOf(p) < 0) pages.push(p); }, set(v) { this.on = v; } };
const { News } = require(js + '/kit/news'), notes = [{ version: '0.2.1', notes: ['A new thing', 'x '.repeat(50).trim()] }, { version: '0.2.0', notes: ['An older thing', 'Fixed one', 'Fixed two', 'Fixed three', 'Fixed four'] }];
fs.writeFileSync(path.join(dir, 'news-seen.json'), '{"version":"0.1.0"}'); const newer = () => new News({ dir, version: '0.2.1', notes, used: true, log });
const ctx = { news: newer(), reports: rep, ui: { isVisible: () => front, hasFocus: () => front, onVisible: (f) => vis.push(f), image: () => Promise.resolve(), close: (n) => shut.push(n) }, log, dataDir: dir, display: { place: { h: 764 } },
    signals: { watch(i, n, h) { (subs[i] = subs[i] || []).push(h); return Promise.resolve({ proxy: true }); } }, controller: { onInput(f) { input = f; } }, onTouch: (f) => { touch = f; }, canVideo: () => true, videoFile: (id, p) => { named = p; },
    canvas: () => { cv = new Recorder(1440, 382, { textScale: 2 }); said = []; films = []; return cv; }, loop: (n, f, d) => { loop = d; } };
const draw = () => { shift += 260; tell(); loop(); said.filter((q) => q.x > 0 && q.x < 1440 && q.y > 0 && q.y < 382).forEach((q) => { Array.from(q.s).forEach((c) => assert(letters.has(c), 'no letter for ' + c)); }); return said; };
const words = () => { draw(); return said.filter((q) => q.y > 0 && q.y < 400 && q.x < 1440).map((q) => q.s).join(' | '); };
const until = async (re, not) => { for (let i = 0; i < 120; i++) { const w = words(); if (re.test(w) === !not) return w; await sleep(25); } throw new Error((not ? 'still ' : 'never ') + re + ': ' + words()); };
const tap = async (x, y) => { draw(); touch(1, x, y); await sleep(10); touch(3, x, y); await sleep(20); draw(); };
const press = async (t) => { draw(); const q = said.filter((k) => k.s === t && k.y > 0 && k.y < 400)[0]; assert(q, 'no "' + t + '" in ' + words()); await tap(q.x + q.w / 2, q.y - 6); };
const drag = async (x0, y0, x1, y1) => { draw(); touch(1, x0, y0); for (let i = 1; i <= 6; i++) { await sleep(12); touch(2, x0 + (x1 - x0) * i / 6, y0 + (y1 - y0) * i / 6); } await sleep(120); touch(3, x1, y1); draw(); };
let n = 100; const knob = (o) => feed(CCU, 'statusRotaryEncoderState', Object.assign({ frontRotaryEncoderOperation: n, frontRotaryEncoderPushButton: 0, frontRotaryEncoderDeflection: 0 }, o));
const turn = (d) => { n += d; knob(); draw(); }, push = (w) => { if (alone) input(); knob({ frontRotaryEncoderDeflection: w }); knob(); draw(); }, click = () => { knob({ frontRotaryEncoderPushButton: 1 }); knob(); draw(); };
const cmds = (c) => s.got.filter((m) => m.cmd === c), last = (c) => cmds(c).slice(-1)[0], state = async (w) => { for (const t0 = real(); s.state !== w;) { if (real() - t0 > 4000) throw new Error(s.state + ', not ' + w); await sleep(25); } };
const tests = [], t = (name, f) => tests.push([name, f]);

t('no speed yet: nothing to pick, no picture', async () => { await until(/Waiting for the car's speed/); });
t('what is new: only when parked, back until answered, then never again', async () => {
    await speed(40); await sleep(300); assert(!/A new thing/.test(words())); assert(/0\.1\.0/.test(fs.readFileSync(path.join(dir, 'news-seen.json'), 'utf8')));
    await speed(0); const w = await until(/MTube 0\.2\.1.*A new thing.*0\.2\.0.*An older thing.*And 3 more.*OK/); assert(!/Fixed two/.test(w)); assert(said.every((q) => q.y < 382));
    await speed(40); await until(/A new thing/, true); await speed(0); await until(/A new thing/);
    front = false; vis.forEach((f) => f('MAIN', false)); await sleep(300); front = true; vis.forEach((f) => f('MAIN', true)); await until(/A new thing/);
    await press('OK'); await until(/A new thing/, true); await sleep(600); assert(!/A new thing/.test(words())); assert.strictEqual(newer().list.length, 0);
});
t('parked: the home page, its pictures asked for once', async () => {
    await speed(0); await until(/Recommended.*From channels you follow/); await sleep(400); draw(); draw();
    const ids = cmds('thumb').map((m) => m.id); assert(ids.length >= 5, ids.length); assert.strictEqual(new Set(ids).size, ids.length);
});
t('a tap plays, the picture shows, moving hides it and the sound goes on', async () => {
    await tap(262, 150); await until(/Loading/); await state('playing'); assert.strictEqual(last('play').rect, '1358x764'); assert.deepStrictEqual(last('play').skip, ['sponsor', 'selfpromo', 'interaction', 'intro']);
    await until(/Up next/); await sleep(300); draw(); assert.strictEqual(films.length, 1); assert(named); assert.strictEqual(s.video, true);
    await speed(20); await until(/The picture returns when you park/); assert.strictEqual(films.length, 0); await sleep(300); assert.strictEqual(s.video, false); assert.strictEqual(named, null); assert.strictEqual(s.state, 'playing');
    await speed(0); await until(/Up next/); await sleep(300); draw(); assert.strictEqual(films.length, 1);
});
t('a speed that goes quiet counts as moving', async () => {
    quiet = true; await sleep(50); shift += 6000; await until(/The picture returns/); assert.strictEqual(films.length, 0); quiet = false; await speed(0); await until(/Up next/);
});
t('full screen and its three sizes', async () => {
    knob(); await press('Size: Fit'); draw(); assert.deepStrictEqual(films[0].map(Math.round), [270, -62, 900, 506]);
    push(10); await press('Size: Zoom'); draw(); assert.deepStrictEqual(films[0].map(Math.round), [0, -214, 1440, 810]); push(10);
    await press('Size: Fill'); draw(); assert.deepStrictEqual(films[0].map(Math.round), [381, 0, 679, 382]); push(10); await until(/Up next/);
});
t('a finger on the bar seeks once', async () => { const c = cmds('seek').length; await until(/ \/ 12:34/); await drag(100, 308, 400, 308); await sleep(100); assert.strictEqual(cmds('seek').length, c + 1); assert(last('seek').ms > 300000); });
t('Video in motion: not while moving, off after a start, a sleep and the ignition', async () => {
    const set = async () => { await tap(32, 32); await tap(60, 340); await until(/Video in motion/); }, on = async () => { await press('Video in motion'); await until(/For tracks and private/); await press('Turn on'); };
    await set(); await on(); await speed(60); await until(/Video in motion \| On/);
    feed(COND, 'VehicleCondition', { statusConditionVehicle: 10 }); await until(/Video in motion \| On/);
    await speed(0); feed(COND, 'VehicleCondition', { statusConditionVehicle: 8 }); await until(/Video in motion \| Off/);
    await on(); feed(COND, 'VehicleCondition', { statusConditionVehicle: 5 }); await until(/Video in motion \| Off/);
    await on(); shift += 60000; await sleep(300); await speed(0); await until(/Video in motion \| Off/);
    // asked for while parked, answered after moving off: no
    await press('Video in motion'); await until(/For tracks/); await speed(30); await until(/The picture returns/); await speed(0); await until(/Video in motion \| Off/);
    assert(!/track/i.test(fs.readFileSync(path.join(dir, 'options.json'), 'utf8')));
});
t('Video in motion keeps the picture on', async () => {
    await press('Video in motion'); await press('Turn on'); await tap(60, 115); await until(/Recommended/); await tap(262, 150); await until(/Up next/); await state('playing'); await sleep(300); await speed(90); draw(); assert.strictEqual(films.length, 1); await until(/Up next/);
    feed(COND, 'VehicleCondition', { statusConditionVehicle: 8 }); await until(/The picture returns/); await speed(0);
});
t('sound while driving off: paused, then on again when parked; a pause by hand stays', async () => {
    await tap(32, 32); await tap(60, 340); await press('Sound while driving'); await speed(30); await until(/Paused while you drive/); await state('paused'); await speed(0); await state('playing');
    await tap(60, 115); await tap(262, 150); await until(/Up next/); await state('playing'); await tap(400, 200); await tap(208, 354); await state('paused'); await speed(30); await sleep(300); await speed(0); await sleep(400); assert.strictEqual(s.state, 'paused');
    await tap(32, 32); await tap(60, 340); await press('Sound while driving');
});
t('a pause by hand just before the car moves off stays a pause', async () => {
    const flip = async (w) => { await tap(60, 340); await press('Sound while driving'); await until(w); await tap(60, 115); };
    if (!/Subscriptions/.test(words())) await tap(32, 32); await flip(/Sound while driving \| Off/); await tap(262 + 544, 150); await until(/Up next/); await state('playing'); await sleep(200);
    if (!/\d \/ \d+:\d\d/.test(words())) await tap(400, 200); const q = s.tell; s.tell = () => {}; await tap(208, 354); await state('paused'); await speed(30); draw(); s.tell = q; s.tell(true); await sleep(400); await speed(0); await sleep(400); assert.strictEqual(s.state, 'paused');
    await tap(32, 32); await flip(/Sound while driving \| On/);
});
t('the end: the next of the row, or none, or again', async () => {
    await tap(60, 115); await tap(262 + 272, 150); await state('playing'); await until(/six-cylinder/); s.end(); await until(/Next video in/); shift += 6000; await state('playing'); assert.strictEqual(last('play').id, fake.item(2).id);
    s.end(); await until(/Next video in/); await press('Cancel'); shift += 6000; await sleep(400); assert.strictEqual(s.state, 'ended');
});
t('hidden: the picture stops, the sound does not', async () => {
    await tap(32, 32); await tap(262, 150); await state('playing'); await sleep(300); front = false; vis.forEach((f) => f('MAIN', false)); await sleep(300); assert.strictEqual(s.video, false); assert.strictEqual(named, null); assert.strictEqual(s.state, 'playing'); front = true; vis.forEach((f) => f('MAIN', true)); await sleep(300); assert.strictEqual(s.video, true);
});
t('the knob: tiles, the row below, the rail, a video, its bar', async () => {
    await tap(32, 32); knob(); turn(1); turn(2); click(); await sleep(100); await state('playing'); assert.strictEqual(last('play').id, fake.item(2).id); await until(/ \/ 18:41/);
    turn(1); push(1); const c = cmds('seek').length; click(); turn(3); assert.strictEqual(cmds('seek').length, c); click(); await sleep(80); assert.strictEqual(cmds('seek').length, c + 1); assert(last('seek').ms >= 30000 && last('seek').ms < 45000, last('seek').ms);
    push(10); await until(/Recommended/); push(10); turn(2); click(); await until(/Saved on the car|Nothing saved yet/); push(4); turn(20); turn(-20);
});
t('search: typed, found, nothing found, an error', async () => {
    await tap(60, 40); await press('Search'); draw(); await tap(360, 40); for (const k of 'wet') await press(k); await press('Search'); await until(/Results/); assert.strictEqual(last('search').q, 'wet');
    s.fail.search = 'search offline'; await tap(300, 38); await until(/Space/); await press('x'); const k2 = said.filter((q) => q.s === 'Search' && q.y > 300)[0]; await tap(k2.x + 20, k2.y - 6); await until(/No internet/); s.fail.search = null; await press('Try again'); await until(/Results/);
});
t('the small player on the other pages: back to the video, pause, close', async () => {
    if (!/Results/.test(words())) await tap(32, 32); await tap(262, 230); await state('playing'); await tap(32, 32); await tap(1000, 330); await until(/Up next/); await tap(32, 32); await tap(1326, 328); await state('paused'); await tap(1382, 328); await state('idle'); await sleep(50); const w = words(); await tap(1000, 350); assert(!/Up next/.test(w));
    s.state = 'idle'; await tap(60, 40); await until(/Search/); await tap(60, 115); await until(/Recommended/);
});
t('Share reports: on from the start, and a tap turns it off and on', async () => {
    if (!/Subscriptions/.test(words())) await tap(32, 32); await tap(60, 340); await drag(700, 330, 700, 60); await until(/Share reports \| On/); await press('Share reports'); await until(/Share reports \| Off/); assert.strictEqual(rep.on, false); await press('Share reports'); await until(/Share reports \| On/); assert.strictEqual(rep.on, true); await tap(60, 115);
});
t('casting: off at first, the page shows a TV code only while it is open', async () => {
    if (!/Home/.test(words())) await tap(32, 32); await tap(60, 340); await until(/Cast from your phone \| Off/); assert.strictEqual(cmds('cast').length, 0); await press('Cast from your phone'); await until(/482 915 736 204/); assert.deepStrictEqual(last('cast'), { cmd: 'cast', on: true, code: true });
    s.phone('Phone 1'); await until(/Connected: Phone 1/); s.drop(); await until(/482 915 736 204/, true); await until(/482 915 736 204/); push(10); await until(/Quality/); await sleep(100); assert.deepStrictEqual(last('cast'), { cmd: 'cast', code: false }); await until(/Cast from your phone \| Phone connected/);
});
t('a video from the phone plays from where the phone was, with its queue', async () => {
    const V = (n) => fake.item(n).id; s.does('play', { id: V(20), ms: 61000, before: [V(19)], ids: [V(21), V(22)] }); await state('playing'); assert.strictEqual(s.id, V(20)); assert.strictEqual(last('seek').ms, 61000); await until(/Up next/); await until(/From your phone/); await sleep(400);
    s.does('pause'); await state('paused'); s.does('pause'); await sleep(100); assert.strictEqual(s.state, 'paused'); s.does('resume'); await state('playing'); s.does('resume'); await sleep(100); assert.strictEqual(s.state, 'playing'); s.does('seek', { ms: 90000 }); await sleep(150); assert.strictEqual(last('seek').ms, 90000);
    s.does('next'); await sleep(150); await state('playing'); assert.strictEqual(s.id, V(21)); s.does('queue', { ids: [V(30)] }); await sleep(100); s.does('next'); await sleep(150); await state('playing'); assert.strictEqual(s.id, V(30));
    s.does('prev'); await sleep(150); await state('playing'); assert.strictEqual(s.id, V(21)); s.does('stop'); await state('idle');
});
t('casting while the car moves: sound only, and nothing starts when the sound is off too', async () => {
    const V = (n) => fake.item(n).id; await speed(50); s.does('play', { id: V(24), ms: 0, before: [], ids: [] }); await state('playing'); await until(/The picture returns when you park/); assert.strictEqual(films.length, 0); await sleep(300); assert.strictEqual(named, null); assert.strictEqual(s.video, false);
    s.does('stop'); await state('idle'); await speed(0); await tap(32, 32); await tap(60, 340); await press('Sound while driving'); await speed(50); const k = cmds('play').length; s.does('play', { id: V(25), ms: 0, before: [], ids: [] }); await until(/Send it again when you park/); assert.strictEqual(cmds('play').length, k); s.does('resume'); await sleep(100); assert.strictEqual(s.state, 'idle');
    await speed(0); await until(/Quality/); await press('Sound while driving'); await press('Cast from your phone'); await until(/482/); await press('Turn casting off'); await until(/Every linked phone/); await press('Turn off'); await until(/Cast from your phone \| Off/); assert.strictEqual(s.cast.on, false); await tap(60, 115); await until(/Recommended/);
});
t('save, what it says, and remove', async () => {
    await tap(262, 230); await state('playing'); await until(/\| Save \|/); await press('Save'); await until(/Saves after this/); assert(last('download').meta.title); await press('Saves after this'); await until(/Remove this video/); await press('Remove'); await until(/\| Save \|/);
});
t('left closes the app only from the menu, one step at a time', async () => {
    const left = async (n) => { push(10); await sleep(200); draw(); assert.strictEqual(shut.length, n); };
    await speed(0); await tap(32, 32); await tap(60, 115); await until(/Recommended/); await tap(262, 150); await until(/Up next/); await state('playing'); shut = [];
    await left(0); await until(/Recommended/); await left(0); await left(1); assert.strictEqual(shut[0], 'MAIN');
    push(4); await left(1); await left(2);                                             // into the page, back to the menu, out
    alone = false; shift += 1000; await left(2); alone = true;                         // the head unit saw this one, and leaves by itself
    await tap(60, 340); await press('Cast from your phone'); await until(/482/); await left(2); await until(/Quality/); await left(2); await left(3);
    await press('Video in motion'); await until(/For tracks/); await left(3); await until(/For tracks/, true); await press('Video in motion'); await press('Cancel');
    await tap(60, 115); await tap(262, 150); await state('playing'); await speed(50); await until(/The picture returns/); await left(4);   // no menu here
    await speed(0); await until(/Up next/); shut = [];
    ['home', 'watch', 'settings', 'cast'].forEach((p) => assert(pages.indexOf(p) >= 0, p)); assert(pages.every((p) => require('../app/app.json').pages.indexOf(p) >= 0), pages.join());
});
t('no internet, a video that fails, the service gone and back', async () => {
    s.fail.feed = 'feed offline'; shift += 700000; await speed(0); await tap(32, 32); await tap(60, 190); await until(/No internet|New from/); s.fail.feed = null;
    await tap(60, 115); await until(/Recommended/); s.fail.play = 'no format MTube can play'; await tap(262 + 816, 150); await until(/This video did not play/); s.fail.play = 'yt-dlp: The yt-dlp download failed its safety check, so it was not used.'; await press('Try again'); await until(/^The yt-dlp download failed/m); s.fail.play = null; await press('Try again'); await state('playing');
    s.close(); await until(/One moment|not running/);
});

(async () => {
    await impl.start(ctx); let bad = 0;
    for (const x of tests) { try { await x[1](); console.log('ok   ' + x[0]); } catch (e) { bad++; console.log('FAIL ' + x[0] + '\n     ' + (e.stack || e).slice(0, 700)); } }
    console.log(bad ? bad + ' failed' : 'all ' + tests.length + ' passed'); process.exit(bad ? 1 : 0);
})();
