'use strict';
/** fakeservice.js - a stand-in for mtube-d on its socket: invented videos, slow answers, the player's clock. Nothing here reaches YouTube. */
const net = require('net'), fs = require('fs');
const NAMES = [['Night drive in the rain, no talking', 'Quiet Roads', 754], ['How a six-cylinder engine works, part one: the crankshaft and why it is so smooth', 'Bench Notes', 633], ['Mountain pass at sunrise', 'Quiet Roads', 1121], ['Three days by the lake', 'Slow Weekends', 1386], ['Washing a car the slow way', 'Garage Hours', 912], ['Why tyres go off', 'Bench Notes', 488],
    ['The coast road from end to end', 'Quiet Roads', 1804], ['Hot air balloons over the valley', 'Slow Weekends', 541], ['Straight six against flat six', 'Bench Notes', 705], ['Lap of a very wet track', 'Garage Hours', 3798], ['Café à l’été: “un tour” à vélo 🚲', 'Élise', 300], ['Old lorries, new paint', 'Garage Hours', 820]];
const item = (i) => { const n = NAMES[i % NAMES.length]; return { id: 'vid' + String(i).padStart(8, '0'), title: n[0], channel: n[1], duration_s: n[2], meta: ['12K views', '1 day ago'] }; };
const row = (a, n) => Array.from({ length: n }, (_, i) => item(a + i));
function scene(k) {
    const w = 320, h = 180, b = Buffer.alloc(w * h * 4), P = [[[40, 60, 110], [240, 168, 104], [45, 74, 76]], [[10, 16, 34], [40, 56, 92], [16, 21, 31]], [[111, 179, 217], [245, 217, 184], [63, 107, 92]], [[200, 205, 210], [240, 240, 240], [110, 120, 130]]][k % 4];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const hill = 110 - 22 * Math.sin(x * 0.02 + k) - 9 * Math.sin(x * 0.05 + k * 2), sun = Math.hypot(x - 60 - (k * 53) % 200, y - 70) < 18, f = Math.min(1, y / 120), o = (y * w + x) * 4; for (let c = 0; c < 3; c++) b[o + c] = y > hill ? P[2][c] * (1 - (y - hill) / 260) : sun ? 250 : P[0][c] + (P[1][c] - P[0][c]) * f; b[o + 3] = 255; }
    return b;
}
/** o: { sock, frames, slow (ms) }; s.fail = { cmd: 'words' } refuses a command; s.got: what was asked */
module.exports = function fake(o) {
    const s = { got: [], fail: {}, auth: 'signed_in', state: 'idle', id: null, title: '', at: 0, total: 0, video: true, lib: [], caps: ['related', 'hist', 'health', 'ytdlp', 'download', 'proxy', 'loop', 'cast'], cast: { on: false, up: false, code: null, phones: [], clock: false }, speed: 1, positions: [Object.assign(item(3), { ms: 500000, total: 1386000, done: false, at: 1 })] };
    let c = null, last = '';
    const slow = o.slow === undefined ? 120 : o.slow, send = (m, ms) => setTimeout(() => { if (c) c.write(JSON.stringify(m) + '\n'); }, ms === undefined ? slow : ms);
    s.tell = (force) => { const m = { ev: 'state', state: s.state, pct: s.pct || 0, id: s.id, title: s.title }; if (s.state === 'playing' || s.state === 'paused') m.snd = { route: 'dyn', name: 'TempMedia', kept: true, silent: 0 }; const t = JSON.stringify(m); if (force || t !== last) { last = t; send(m, 5); } };
    const frames = (on) => { if (!o.frames) return; if (on) fs.writeFileSync(o.frames, 'MGVF'); else try { fs.unlinkSync(o.frames); } catch (e) { /* none */ } };
    const play = (id) => { const i = Number(id.slice(3)), it = item(i); clearTimeout(s.t1); clearTimeout(s.t2); s.id = id; s.title = id; s.state = 'preparing'; s.pct = 0; s.at = 0; s.total = 0; frames(false); s.tell();
        if (s.fail.play) { s.t1 = setTimeout(() => { s.state = 'error'; s.tell(); send({ ev: 'error', msg: s.fail.play }, 6); }, slow * 2); return; }
        s.t1 = setTimeout(() => { s.pct = 40; s.tell(); }, slow); s.t2 = setTimeout(() => { s.title = it.title; s.state = 'playing'; s.total = it.duration_s * 1000; frames(true); s.tell(); send({ ev: 'extras', id, chapters: [[0, 'The start'], [200000, 'The long bend']], segments: [] }); }, slow * 3); };
    const list = () => send({ ev: 'library', items: s.lib });
    const on = {
        hello: () => { send({ ev: 'hello', service: '0.1.1', caps: s.caps }); if (s.cast.on) { s.cast.code = null; s.phone(); } }, status: () => s.tell(true), positions: () => send({ ev: 'positions', items: s.positions }),
        auth_status: () => send(s.auth === 'signed_in' ? { ev: 'auth', state: 'signed_in' } : { ev: 'auth', state: 'signed_out' }), auth: () => send({ ev: 'auth', state: 'code', code: 'KFTR-WQMP', url: 'https://www.google.com/device', expires: 1800 }), sign_out: () => { s.auth = 'signed_out'; send({ ev: 'auth', state: 'signed_out' }); },
        search: (m) => send(m.q === 'nothing' ? { ev: 'results', q: m.q, items: [] } : { ev: 'results', q: m.q, items: row(4, 8) }, slow * 3), thumb: (m) => send({ ev: 'thumb', id: m.id, w: 320, h: 180, rgba: scene(Number(m.id.slice(3))).toString('base64') }),
        feed: (m) => send(m.which === 'home' ? { ev: 'feed', which: 'home', items: row(0, 12), shelves: [{ title: 'Recommended', items: row(0, 12) }, { title: 'From channels you follow', items: row(3, 9) }, { title: 'Watch it again', items: row(6, 5) }] } : { ev: 'feed', which: m.which, items: row({ subs: 3, wl: 6, hist: 2, liked: 7 }[m.which], 7) }, slow * 2),
        channels: () => send({ ev: 'channels', items: ['Bench Notes', 'Garage Hours', 'Quiet Roads', 'Slow Weekends', 'Élise'].map((title, i) => ({ id: 'UC' + String(i).padStart(22, '0'), title, handle: '@' + i })) }), channel: (m) => send({ ev: 'channel', id: m.id, items: row(2, 6), shelves: [{ title: 'Videos', items: row(2, 6) }, { title: 'Popular', items: row(5, 4) }] }),
        playlists: () => send({ ev: 'playlists', items: [{ id: 'PLone', title: 'Long drives', count: '14 videos', thumb: item(2).id }] }), playlist: (m) => send({ ev: 'playlist', id: m.id, title: 'Long drives', items: row(0, 14) }), related: (m) => send({ ev: 'related', id: m.id, items: row(Number(m.id.slice(3)) + 20, 8) }),
        library: list, download: (m) => { s.lib = [Object.assign({ id: m.id, ready: false }, m.meta)].concat(s.lib); list(); }, remove: (m) => { s.lib = s.lib.filter((x) => x.id !== m.id); list(); },
        play: (m) => play(m.id), pause: () => { if (s.state === 'playing') { s.state = 'paused'; s.tell(); } }, resume: () => { if (s.state === 'paused') { s.state = 'playing'; s.tell(); } }, seek: (m) => { s.at = m.ms; send({ ev: 'time', elapsed: s.at, total: s.total }); }, stop: () => { s.state = 'idle'; frames(false); s.tell(); },
        cast: (m) => { const k = s.cast; if (typeof m.on === 'boolean') { k.on = m.on; k.up = m.on; if (!m.on) k.phones = []; } if (typeof m.code === 'boolean') k.code = m.code && k.on ? '482915736204' : null; s.phone(); },
        video: (m) => { s.video = m.on; }, loop: () => {}, quality: () => {}, fill: () => {}, prefetch: () => {}, nosound: () => {}, soundreset: () => {}, diag: () => send({ ev: 'diag', version: '0.1.0', ready: true, lines: ['# Sound', 'TempMedia, found at once', '# Files', 'none'] }),
    };
    s.phone = (name) => { if (name) s.cast.phones = [name]; send(Object.assign({ ev: 'cast' }, s.cast), slow * 2); };
    s.does = (what, more) => send(Object.assign({ ev: 'cast_do', what }, more));
    s.end = () => { s.at = s.total; s.state = 'ended'; frames(false); s.tell(); };
    const clock = setInterval(() => { if (s.state !== 'playing') return; s.at += 250 * s.speed; if (s.at >= s.total) { s.end(); return; } send({ ev: 'time', elapsed: s.at, total: s.total }, 0); }, 250);
    try { fs.unlinkSync(o.sock); } catch (e) { /* none */ }
    const srv = net.createServer((k) => { if (c) c.destroy(); c = k; last = ''; let b = ''; k.setEncoding('utf8'); k.on('error', () => {}); k.on('close', () => { if (c === k) c = null; });
        k.on('data', (d) => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { const m = JSON.parse(b.slice(0, i)); b = b.slice(i + 1); s.got.push(m); if (!on[m.cmd]) throw new Error('unknown cmd ' + m.cmd); if (s.fail[m.cmd] && m.cmd !== 'play') { if (m.cmd === 'search') send({ ev: 'error', msg: s.fail.search }); else send({ ev: m.cmd, which: m.which, id: m.id, error: s.fail[m.cmd] }); } else on[m.cmd](m); } }); });
    s.up = () => srv.listen(o.sock); s.close = () => { clearInterval(clock); if (c) c.destroy(); srv.close(); }; s.drop = () => { if (c) c.destroy(); };
    s.up(); return s;
};
module.exports.scene = scene; module.exports.item = item;
