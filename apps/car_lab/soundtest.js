'use strict';
/**
 * soundtest.js - can an ordinary app make a sound? A short, quiet beep through the car's own media player, on a button
 * press, then the person says if it was heard. Nothing is recorded: this app does not use the microphone.
 *
 * iDrive 8's DynamicMediaPlayer is asked as a guest: getAudioFocus gives a token, createPlaylist takes one file, a
 * position starts it. Afterwards the playlist is emptied and the focus given back, whatever happened. The player is
 * offered the beep as AAC, then as a WAV, then a chime that is on the car, until it says that it plays.
 */
const fs = require('fs'), path = require('path');
const DP = 'de.bmw.infotainment.entertainment.dynamicmediaplayer.DynamicMediaPlayer', AM = 'org.genivi.am.commandinterface.CommandControl';
const CAR_SOUND = '/usr/share/pal/sounds/bmw/kling.wav', APP_NUMBER = 0xcb;
// type: the kind of player, part of an item's id. timers: what the focus may be asked with, in ms (0 = no time limit)
const TRIES = [
    { k: 'temp', name: 'Beep in place of the music', player: 'DynamicMediaPlayerTempMedia', type: 3, timers: [0] },
    { k: 'overlay', name: 'Beep over the music', player: 'DynamicMediaPlayerOverlay', type: 2, timers: [0, 10000, 5000, 3000] },
];
const WATCH = ['playerState', 'currentAudioFocus', 'connectionState', 'currentItemPosition', 'currentItemTime', 'playbackErrorEvent'];
const T = { play: 1700, answer: 5000, ready: 2000, focus: 1500, start: 2500, beat: 1500 };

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
    let run = null, results = [], am = null, held = null, count = 0;
    const players = {};
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const within = (p, ms, what) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(what)), ms); })]).then((v) => { clearTimeout(t); return v; }, (e) => { clearTimeout(t); throw e; }); };
    const why = (e) => String(e && e.message || e).slice(0, 200);
    const until = async (ok, ms) => { for (let t = 0; t < ms && !ok(); t += 50) await wait(50); return ok(); };

    /** a proxy whose provider is there; it is kept for the next sound */
    async function open(iface, inst) {
        const p = await within(o.signals.proxy(iface, inst), T.answer, 'no proxy in time');
        let there = false; await within(o.signals.onAvailable(p, (a) => { if (a) there = true; }), T.answer, 'no answer in time');
        if (!(await until(() => there, T.ready))) throw new Error('not running in the car');
        return p;
    }
    async function player(inst) {
        if (players[inst]) return players[inst];
        const p = await open(DP, inst);
        for (const f of WATCH) await within(o.signals.on(p, f, (v) => {
            const c = run && run.now, s = o.line(v); if (!c || c.player !== inst) return;
            if (f === 'playerState') c.state = s; else if (f === 'currentAudioFocus') c.focus = s;
            if (c.trace.length < 80) c.trace.push([Date.now() - c.t0, f, s]);
        }, o.log), T.answer, 'no answer in time').catch((e) => o.log.warn('sound: ' + f + ': ' + why(e)));
        return (players[inst] = p);
    }
    /** may the car's media programs, other users, get to a file in this folder? */
    const reachable = (d) => { try { for (let p = path.resolve(d); ; p = path.dirname(p)) { if (!(fs.statSync(p).mode & 1)) return false; if (p === path.dirname(p)) return true; } } catch (e) { return false; } };
    /** the beep where the player may read it: the folder BMW's app library shares, else our own, else /tmp */
    function write(step) {
        const l = o.folders || [() => o.app.getSharedFolder('mediaFolder'), () => o.dataDir, () => '/tmp'], dirs = [];
        for (const f of l) {
            try {
                const d = f(); if (typeof d !== 'string' || !d) throw new Error('none');
                try { fs.mkdirSync(d, 0o755); } catch (e) { if (e.code !== 'EEXIST') throw e; }
                const open = reachable(d); step('folder', d + (open ? '' : ', closed to other programs')); if (open) dirs.unshift(d); else dirs.push(d);
                if (open) break;
            } catch (e) { step('folder', why(e)); }
        }
        for (const d of dirs) {
            const made = [];
            try {
                [['.m4a', require('./beepm4a')], ['.wav', beep()]].forEach((x) => { const to = path.join(d, 'car-lab-beep-' + process.pid + '-' + Date.now() + x[0]); fs.writeFileSync(to, x[1], { flag: 'wx', mode: 0o644 }); made.push(to); fs.chmodSync(to, 0o644); });
                return made;
            } catch (e) { step('file', why(e)); remove(made); }
        }
        return [];
    }
    const remove = (l) => l.forEach((f) => { try { fs.unlinkSync(f); } catch (e) { /* gone */ } });
    /** empties our playlist and gives the focus back; the focus even when the first is refused */
    async function release() {
        const h = held; if (!h) return ''; held = null; clearInterval(h.beat);
        const said = [];
        for (const c of [['createPlaylist', { token: h.token, newPlaylist: [] }], ['releaseAudioFocus', { token: h.token }]]) { try { said.push(word(await o.signals.call(h.p, c[0], c[1], T.answer)) || 'answered'); } catch (e) { said.push('Failed: ' + why(e)); } }
        return said.join(', ');
    }
    function item(file, type) {
        const id = Buffer.from([type, APP_NUMBER, ++count >> 8 & 255, count & 255]), m = [{ key: 'ITEM_ID', value: { id: Buffer.from(id) } }, { key: 'FILE_NAME', value: { stringValue: file } }];
        try { m.unshift({ key: 'FILE_SIZE', value: { numeric: fs.statSync(file).size } }); } catch (e) { /* without it */ }
        return { pos: 1, id, metadata: m };
    }

    async function one(me) {
        const t = TRIES[me.i], q = { k: t.k, name: t.name, player: t.player, steps: [], trace: [], t0: Date.now(), verdict: '', state: '', focus: '' };
        const step = (n, a) => { q.steps.push([Date.now() - q.t0, n, a]); o.log.info('sound: ' + t.k + ': ' + n + ': ' + a); }, live = () => run === me;
        const playing = () => /PLAYER_STATE_PLAY\b/.test(q.state);
        results = results.filter((r) => r.k !== t.k).concat(q); me.now = q; me.phase = 'play';
        let files = [], stage = 'The media player';
        try {
            const p = await player(t.player);
            files = write(step);
            if (!live()) return;
            stage = 'The speakers';
            let r = null, err = '';
            for (const ms of t.timers) {
                r = await o.signals.call(p, 'getAudioFocus', { clientId: 'car_lab', clientName: 'Car Lab', timeOutHeartBeatTimer: ms }, T.answer); err = word(r && r.dynMediaPlayerError); step('getAudioFocus ' + ms, err);
                if (r && r.token && (err === 'OK' || err === '0')) {
                    const token = r.token; held = { p, token, beat: setInterval(() => { o.signals.call(p, 'heartBeat', { token }, 2000).catch(() => { /* the next one */ }); }, T.beat) };
                    break;
                }
                if (err !== 'BAD_ARGUMENT' || !live()) break;
            }
            if (!held) throw new Error('refused' + (err ? ', ' + err : ''));
            await until(() => /HAS_FOCUS/.test(q.focus) || !live(), T.focus);
            for (const file of files.concat(CAR_SOUND)) {
                if (!live()) return;
                q.state = ''; const kind = file === CAR_SOUND ? 'the chime' : path.extname(file).slice(1);
                stage = 'The playlist';
                const a = word(await o.signals.call(p, 'createPlaylist', { token: held.token, newPlaylist: [item(file, t.type)] }, T.answer)); step('createPlaylist ' + kind, a);
                if (!live()) return;
                const b = word(await o.signals.call(p, 'setCurrentItemPositionAndTime', { token: held.token, newPosition: 1, newTimeElapsed: 0 }, T.answer)); step('start ' + kind, b);
                if (await until(() => playing() || !live(), T.start) && playing()) { q.played = kind; break; }
            }
            if (!live()) return;
            if (!q.played) throw new Error('took the file, did not play it');
            me.phase = 'listen';
            if (!am) am = await open(AM, '1').catch((e) => { step('audio manager', why(e)); return null; });
            if (am) step('connections', await within(new Promise((x) => setImmediate(x)).then(() => am.getValue('listOfMainConnections', 3000)), T.answer, 'no answer in time').then(o.line, (e) => 'Failed: ' + why(e)));
            await until(() => !live(), T.play);
        } catch (e) { if (live()) { q.verdict = stage + ': ' + why(e); step('failed', q.verdict); } } finally {
            const d = await release(); if (d) step('given back', d);
            remove(files);
            if (live()) { if (q.played) me.phase = 'ask'; else next(); }
        }
    }
    function next() {
        const me = run; if (!me) return;
        if (me.i + 1 < TRIES.length) { run = { i: me.i + 1, phase: 'play', now: null }; go(); } else { run = null; o.done('Sound test finished'); }
    }
    let last = Promise.resolve();
    /** one sound at a time: the one before is cleaned up first */
    function go() { const me = run; last = last.then(() => (run === me ? one(me) : null)).catch((e) => { o.log.warn('sound: ' + why(e)); if (run === me) run = null; }); }
    return {
        TRIES,
        start() { if (run) return; results = []; run = { i: 0, phase: 'play', now: null }; go(); },
        again() { if (run && run.phase === 'ask') { run = { i: run.i, phase: 'play', now: null }; go(); } },
        /** ends the sound that plays now and gives the focus back at once */
        stop() { if (!run) return; const q = run.now; run = null; if (q && !q.verdict) q.verdict = q.played ? 'Played, not answered' : 'Stopped'; release().catch((e) => o.log.warn('sound: ' + why(e))); },
        answer(heard) { if (!run || run.phase !== 'ask') return; run.now.heard = heard; run.now.verdict = heard ? 'Heard' : 'Played, not heard'; next(); },
        get run() { return run; }, get results() { return results; },
        report() { return results.length ? { heard: results.some((r) => r.heard), tries: results.map((r) => Object.assign({}, r, { t0: undefined })), microphone: 'not tested, apps cannot reach it' } : null; },
    };
}
module.exports = { create, beep, word, TRIES, T, AM, DP };
