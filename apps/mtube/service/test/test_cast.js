'use strict';
// node test/test_cast.js - cast.js: the real child against a pretend YouTube, the daemon's side with a pretend daemon
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const lounge = require('./fake_lounge.js'), { Cast, Reader } = require('../cast.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), V = (n) => 'video' + String(n).padStart(6, '0');
const until = async (f, what) => { for (let i = 0; i < 200; i++) { const v = f(); if (v) return v; await sleep(20); } throw new Error('never: ' + what); };
let n = 0; const t = async (name, f) => { try { await f(); } catch (e) { console.log('FAIL ' + name + '\n' + e.stack); process.exit(1); } n++; console.log('ok   ' + name); };

(async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cast-')), s = await lounge(), logs = [], out = [];
    const d = { opts: { stateDir: path.join(dir, 'state'), castCmd: [process.execPath, path.join(__dirname, '..', 'cast.js')] }, client: {}, state: 'idle', cur: null, elapsed: 0, total: 0, log: (m) => logs.push(m), guard: (f) => f(), emit: (o) => out.push(o),
        spawnFetchUid: (c, a, i) => cp.spawn(c[0], c.slice(1).concat(a), { cwd: '/', env: { MGU_YT_LOUNGE: s.base, MGU_YT_LOUNGE_QUIET: '1500' }, stdio: [i ? 'pipe' : 'ignore', 'pipe', 'pipe'] }) };
    const c = d.cast = new Cast(d), last = () => out.filter((o) => o.ev === 'cast').slice(-1)[0], dos = () => out.filter((o) => o.ev === 'cast_do'), file = path.join(dir, 'state', 'cast.json');
    const phone = (m) => s.push(m), told = (name) => s.sent.filter((m) => m.name === name).slice(-1)[0];
    const set = (list, i, sec, more) => ['setPlaylist', Object.assign({ videoIds: list.join(','), videoId: list[i], currentIndex: String(i), currentTime: String(sec), listId: 'RQabc' }, more)];

    await t('messages: cut anywhere, brackets and quotes in names, more in one piece', async () => {
        const msgs = [[4, ['x', { a: 'q"]}[\\', b: 'é😀' }]], [5, ['noop']]], text = '12\n' + JSON.stringify(msgs) + '\n9\n[[6,["y",1]]]\n';
        for (let k = 0; k <= text.length; k++) { const r = new Reader(), got = r.feed(text.slice(0, k)).concat(r.feed(text.slice(k))); assert.deepStrictEqual(got.map((m) => m.aid), [4, 5, 6]); assert.strictEqual(got[0].args[0].a, 'q"]}[\\'); }
    });
    await t('off until it is turned on: nothing runs and nothing is asked', async () => { c.cmd({}); assert.deepStrictEqual(last(), { ev: 'cast', on: false, up: false, code: null, phones: [], clock: false }); await sleep(100); assert.strictEqual(s.got.length, 0); });
    await t('turned on: a code of digits, the link kept for root only', async () => {
        c.cmd({ on: true, code: true }); const o = await until(() => last().code && last(), 'a code'); assert(/^\d{12}$/.test(o.code) && o.up); assert(s.codes[o.code]);
        assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600); const k = JSON.parse(fs.readFileSync(file)); assert.strictEqual(k.on, true); assert.strictEqual(k.screen, s.codes[o.code]); assert.strictEqual(k.secret, s.screens[k.screen]);
    });
    await t('a phone comes: shown by its name, told that nothing plays and the volume', async () => { s.connect('Phone é "1"', 'p1'); await until(() => last().phones[0] === 'Phone é "1"', 'phone'); await until(() => told('nowPlaying'), 'told'); assert.strictEqual(told('nowPlaying').videoId, undefined); assert.strictEqual(told('onVolumeChanged').volume, '100'); });
    await t('a video from the phone: which, from where, what is before and after', async () => {
        const l = [V(1), V(2), V(3), V(4)]; phone(set(l, 1, 61.5)); const o = await until(() => dos()[0], 'play'); assert.deepStrictEqual(o, { ev: 'cast_do', what: 'play', id: V(2), before: [V(1)], ids: [V(3), V(4)], ms: 61500 });
        d.state = 'preparing'; d.cur = { id: V(2) }; d.restart = { ms: 61500 }; c.state(); await until(() => told('onStateChange') && told('onStateChange').state === '3', 'loading'); assert.strictEqual(told('onStateChange').currentTime, '61.5');
        d.restart = null; d.state = 'playing'; d.elapsed = 61500; d.total = 600000; c.state(); await until(() => told('onStateChange').state === '1', 'playing');
        const p = told('nowPlaying'); assert.deepStrictEqual([p.videoId, p.listId, p.currentIndex, p.duration, p.state], [V(2), 'RQabc', '1', '600', '1']);
    });
    await t('the phone counts on by itself: told only when the place jumps', async () => {
        const k = s.sent.length; for (let i = 0; i < 5; i++) { await sleep(50); d.elapsed += 50; c.state(); } await sleep(100); assert.strictEqual(s.sent.length, k);
        d.elapsed = 300000; c.state(); await until(() => Math.abs(Number(told('onStateChange').currentTime) - 300) < 1, 'jump');
    });
    await t('pause, play, seek, next, previous, stop', async () => {
        const k = dos().length; [['pause'], ['play'], ['seekTo', { newTime: '12.25' }], ['next'], ['previous'], ['stopVideo']].forEach(phone); await until(() => dos().length === k + 6, 'six');
        assert.deepStrictEqual(dos().slice(k).map((o) => o.what), ['pause', 'resume', 'seek', 'next', 'prev', 'stop']); assert.strictEqual(dos()[k + 2].ms, 12250);
    });
    await t('the queue changed on the phone: the video plays on', async () => {
        let k = dos().length; phone(['updatePlaylist', { videoIds: [V(2), V(9)].join(','), listId: 'RQabc' }]); await until(() => dos().length > k, 'queue'); assert.deepStrictEqual(dos()[k], { ev: 'cast_do', what: 'queue', ids: [V(9)] });
        k = dos().length; phone(set([V(2), V(9), V(8)], 0, 5)); await until(() => dos().length > k, 'same'); assert.deepStrictEqual(dos()[k], { ev: 'cast_do', what: 'queue', ids: [V(9), V(8)] });
    });
    await t('nonsense from the phone is dropped', async () => {
        const k = dos().length; phone(set(['../../etc', 'x'], 0, 0)); phone(['seekTo', { newTime: 'x' }]); phone(['setPlaylist', null]); phone(['loungeStatus', { devices: '{' }]); phone(['getVolume']); await sleep(300); assert.strictEqual(dos().length, k);
        c.heard({ ev: 'do', what: 'play', id: '../x' }); c.heard({ ev: 'do', what: 'exec' }); c.heard({ ev: 'code', code: 'abc' }); c.heard({ ev: 'kept', screen: '../..' }); assert.strictEqual(dos().length, k); assert(/^screen-/.test(JSON.parse(fs.readFileSync(file)).screen));
        s.connect('Phone 1', 'p1'); await until(() => last().phones[0] === 'Phone 1', 'back');
    });
    await t('a long request that ends, or says nothing for long, is asked again with nothing lost', async () => {
        const k = dos().length, sid = s.sid; s.long.end(); s.long = null; phone(['pause']); await until(() => dos().length === k + 1, 'after an end'); assert.strictEqual(s.sid, sid);
        const g = s.got.length; await until(() => s.got.slice(g).some((r) => r.q.RID === 'rpc'), 'asked again'); phone(['play']); await until(() => dos().length === k + 2, 'after silence'); assert.strictEqual(s.sid, sid);
    });
    await t('the internet goes and comes: linked again to the same phones, which are told what plays', async () => {
        s.refuse = { bind: 503, 'bind:rpc': 503 }; s.cut(); await until(() => last().up === false, 'down'); assert.deepStrictEqual(last().phones, []); s.sent = []; s.refuse = {};
        await until(() => last().up && last().phones.length === 1, 'up'); await until(() => told('nowPlaying'), 'told'); assert.strictEqual(told('nowPlaying').videoId, V(2)); assert.strictEqual(new Set(s.got.filter((r) => r.what === 'get_pairing_code').map((r) => r.p.screen_id)).size, 1);
    });
    await t('a refused session or token: made anew, the same link id', async () => { const id = JSON.parse(fs.readFileSync(file)).screen, was = s.sid; s.sid = 'gone'; d.elapsed = 10; c.state(); await until(() => s.sid !== 'gone' && s.sid !== was && last().up && last().phones.length === 1, 'anew'); assert.strictEqual(JSON.parse(fs.readFileSync(file)).screen, id); });
    await t('the child dies: started again', async () => { c.child.kill('SIGKILL'); await until(() => !c.child, 'gone'); clearTimeout(c.again); c.begin(); await until(() => last().up && last().phones.length === 1, 'again'); });
    await t('the app goes: the link ends and is made again when it comes back', async () => {
        await sleep(400); const kid = c.child, k = s.got.length; d.client = null; c.end(); await until(() => kid.exitCode !== null || kid.signalCode, 'exit'); await sleep(200); c.begin(); assert(!c.child); const e = s.got.length; await sleep(300); assert.strictEqual(s.got.length, e); assert(e - k < 3, s.got.slice(k).map((r) => r.what + (r.q.RID || '')).join());
        d.client = {}; c.k = null; c.cmd({ code: false }); await until(() => last().up && last().phones.length === 1, 'back'); assert.strictEqual(last().code, null);
    });
    await t('turned off: every phone is unlinked, the next link has another id', async () => {
        const id = JSON.parse(fs.readFileSync(file)).screen; c.cmd({ on: false }); assert.strictEqual(last().on, false); assert.strictEqual(JSON.parse(fs.readFileSync(file)).screen, null);
        c.cmd({ on: true, code: true }); await until(() => last().code, 'code'); assert.notStrictEqual(JSON.parse(fs.readFileSync(file)).screen, id);
    });
    await t('no name, code or video in the log', async () => { const l = logs.join('\n'); assert(!/Phone|video0|screen-|c2Vj|\d{12}/.test(l), l); });
    c.end(); s.close(); console.log('all ' + n + ' passed'); setTimeout(() => process.exit(0), 100);
})();
