'use strict';
/**
 * soundtest.js - can an ordinary app make a sound? One short, quiet beep at a time through BMW's media player, on a
 * button press, then the person says if it was heard. Nothing is recorded: this app does not use the microphone.
 *
 * The audio manager joins a source to the front speakers (connect), the player that belongs to that source plays a
 * file, and the connection is taken away again, whatever happened. Only a connection made here is ever taken away.
 */
const fs = require('fs'), path = require('path');
const AM = 'org.genivi.am.commandinterface.CommandControl', MP = 'de.bmw.infotainment.entertainment.mediaplayer.MediaPlayer';
const FRONT = 1024, ENGLISH = 7695972, CAR_SOUND = '/usr/share/pal/sounds/bmw/kling.wav';
const TRIES = [
    { k: 'overlay', name: 'Beep over the music', source: 1048, player: 'OapGenericOverlay' },
    { k: 'carsound', name: "The car's own chime", source: 1048, player: 'OapGenericOverlay', file: CAR_SOUND },
    { k: 'media', name: 'Beep in place of the music', source: 1046, player: 'OapGenericMedia' },
];
const T = { settle: 250, play: 1800, answer: 4000, ready: 2000 };

/** a second of a quiet 660 Hz tone, soft at both ends: 16 bit, stereo, 48 kHz */
function beep() {
    const rate = 48000, n = rate, b = Buffer.alloc(44 + n * 4), fade = rate / 20;
    b.write('RIFF', 0, 'latin1'); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8, 'latin1'); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
    b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36, 'latin1'); b.writeUInt32LE(n * 4, 40);
    for (let i = 0; i < n; i++) { const v = Math.round(Math.sin(2 * Math.PI * 660 * i / rate) * 5000 * Math.min(1, i / fade, (n - i) / fade)); b.writeInt16LE(v, 44 + i * 4); b.writeInt16LE(v, 46 + i * 4); }
    return b;
}
/** an enum as its name, whatever shape the car gives it in */
const word = (v) => { if (v && typeof v === 'object') { const k = Object.keys(v); return 'name' in v ? String(v.name) : k.length ? word(v[k[0]]) : ''; } return v === undefined ? '' : String(v); };

/** o: { signals, log, line, app, dataDir, folders (tests), done(what) } */
function create(o) {
    let run = null, results = [], lists = null, am = null, mine = null, serial = 0;
    const players = {};
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const within = (p, ms, what) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(what)), ms); })]).then((v) => { clearTimeout(t); return v; }, (e) => { clearTimeout(t); throw e; }); };
    const why = (e) => String(e && e.message || e).slice(0, 200);

    /** a proxy whose provider is there; it is kept for the next sound */
    async function open(iface, inst) {
        const p = await within(o.signals.proxy(iface, inst), T.answer, 'no proxy in time');
        let there = false; await within(o.signals.onAvailable(p, (a) => { if (a) there = true; }), T.answer, 'no answer in time');
        for (let i = 0; i < 20 && !there; i++) await wait(T.ready / 20);
        if (!there) throw new Error('not running in the car');
        return p;
    }
    async function player(inst) {
        if (players[inst]) return players[inst];
        const p = await open(MP, inst);
        for (const f of ['playerState', 'currentItemTime', 'playbackErrorEvent']) await within(o.signals.on(p, f, (v) => { const c = run && run.now; if (c && c.trace.length < 80) c.trace.push([Date.now() - c.t0, f, o.line(v)]); }, o.log), T.answer, 'no answer in time').catch((e) => o.log.warn('sound: ' + f + ': ' + why(e)));
        return (players[inst] = p);
    }
    /** the beep where the player may read it: the folder BMW's app library shares, else /tmp, else our own */
    function write(step) {
        const l = o.folders || [() => o.app.getSharedFolder('mediaFolder'), () => '/tmp', () => o.dataDir];
        for (const f of l) {
            let file = null;
            try {
                const d = f(); if (typeof d !== 'string' || !d) throw new Error('none');
                try { fs.mkdirSync(d, 0o755); } catch (e) { if (e.code !== 'EEXIST') throw e; }
                const to = path.join(d, 'car-lab-beep-' + process.pid + '-' + Date.now() + '.wav');
                fs.writeFileSync(to, beep(), { flag: 'wx', mode: 0o644 }); file = to; fs.chmodSync(to, 0o644); step('file', to); return to;
            } catch (e) { step('file', why(e)); if (file) try { fs.unlinkSync(file); } catch (x) { /* gone */ } }
        }
        throw new Error('no folder for the beep');
    }
    const connections = () => within(new Promise((r) => setImmediate(r)).then(() => am.getValue('listOfMainConnections', 3000)), T.answer, 'no answer in time').then(o.line, (e) => 'Failed: ' + why(e));
    async function release() {
        const id = mine; if (id === null) return ''; mine = null;
        return word(await o.signals.call(am, 'disconnect', { mainConnectionID: id }, T.answer)) || 'answered';
    }

    async function one(me) {
        const t = TRIES[me.i], q = { k: t.k, name: t.name, source: t.source, sink: FRONT, player: t.player, steps: [], trace: [], t0: Date.now(), verdict: '' };
        const step = (n, a) => { q.steps.push([Date.now() - q.t0, n, a]); o.log.info('sound: ' + t.k + ': ' + n + ': ' + a); }, live = () => run === me;
        results = results.filter((r) => r.k !== t.k).concat(q); me.now = q; me.phase = 'play';
        let file = null, stage = 'The audio manager';
        try {
            if (!am) am = await open(AM, '1');
            step('before', await connections());
            stage = 'The media player'; const p = await player(t.player);
            if (!t.file) { stage = 'The beep'; file = write(step); }
            if (!live()) return;
            stage = 'The speakers';
            const c = await o.signals.call(am, 'connect', { sourceID: t.source, sinkID: FRONT }, T.answer), err = word(c && c.amError), id = c && c.mainConnectionID;
            step('connect', o.line(c));
            if (err !== 'E_OK' && err !== '0') throw new Error('refused' + (err ? ', ' + err : ''));
            if (typeof id !== 'number') throw new Error('no connection number');
            mine = id; me.phase = live() ? 'listen' : me.phase;
            await wait(T.settle); if (!live()) return;
            step('during', await connections()); if (!live()) return;
            stage = 'The media player';
            const r = await o.signals.call(p, 'playFile', { path: t.file || file, languageCode: ENGLISH }, T.answer), e = word(r);
            step('playFile', o.line(r));
            if (e && e !== 'OK' && e !== '0') throw new Error('refused, ' + e);
            q.accepted = true;
            for (let n = 0; n < 18 && live(); n++) await wait(T.play / 18);
        } catch (e) { q.verdict = stage + ': ' + why(e); step('failed', q.verdict); } finally {
            try { const d = await release(); if (d) step('disconnect', d); } catch (e) { step('disconnect', 'Failed: ' + why(e)); }
            if (file) try { fs.unlinkSync(file); } catch (e) { /* gone */ }
            if (!q.verdict && !q.accepted) q.verdict = 'Stopped';
            if (live()) { if (q.accepted) me.phase = 'ask'; else await next(); }
        }
    }
    async function next() {
        const me = run; if (!me) return;
        if (me.i + 1 < TRIES.length) { run = { i: me.i + 1, phase: 'play', now: null, id: ++serial }; go(); return; }
        me.phase = 'play';
        // nothing was heard: what could be joined to what, for the next version
        if (am && !lists) {
            const l = {};
            for (const m of ['getListMainSources', 'getListMainSinks']) { try { l[m] = JSON.parse(JSON.stringify(await o.signals.call(am, m, {}, T.answer))); } catch (e) { l[m] = 'Failed: ' + why(e); } }
            lists = l;
        }
        if (run === me) { run = null; o.done('Sound test finished'); }
    }
    let last = Promise.resolve();
    /** one sound at a time: the one before is cleaned up first */
    function go() { const me = run; last = last.then(() => (run === me ? one(me) : null)).catch((e) => { o.log.warn('sound: ' + why(e)); if (run === me) run = null; }); }
    return {
        TRIES,
        start() { if (run) return; results = []; lists = null; run = { i: 0, phase: 'play', now: null, id: ++serial }; go(); },
        again() { if (run && run.phase === 'ask') { run = { i: run.i, phase: 'play', now: null, id: ++serial }; go(); } },
        /** ends the sound that plays now and gives its connection back at once */
        stop() { if (!run) return; const q = run.now; run = null; if (q && !q.verdict) q.verdict = q.accepted ? 'Played, not answered' : 'Stopped'; if (mine !== null) release().catch((e) => o.log.warn('sound: ' + why(e))); },
        answer(heard) {
            if (!run || run.phase !== 'ask') return;
            run.now.heard = heard; run.now.verdict = heard ? 'Heard' : 'Played, not heard';
            if (heard) { run = null; o.done('Sound test finished'); } else next().catch((e) => o.log.warn('sound: ' + why(e)));
        },
        get run() { return run; }, get results() { return results; },
        report() { return results.length ? { heard: results.some((r) => r.heard), tries: results.map((r) => Object.assign({}, r, { t0: undefined })), lists, microphone: 'not tested, apps cannot reach it' } : null; },
    };
}
module.exports = { create, beep, word, TRIES, T, AM, MP };
