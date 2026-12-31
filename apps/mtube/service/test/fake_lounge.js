'use strict';
// fake_lounge.js - a stand-in for YouTube's side of casting, on this machine only: hands out ids, their secrets and codes, keeps the long
// request open, answers slowly and can refuse. s.push([name, {..}]) is a phone's message, s.sent what the car told the phones.
const http = require('http'), qs = require('querystring'), url = require('url');
module.exports = (o) => new Promise((ready) => {
    const s = { sent: [], got: [], long: null, hist: [], aid: 1, n: 0, refuse: {}, sid: null, screens: {}, codes: {}, phones: [] };
    const chunk = (ms) => { const t = JSON.stringify(ms); return t.length + '\n' + t + '\n'; };
    const flush = (from) => { const ms = s.hist.filter((m) => m[0] > from); if (s.long && ms.length) { const b = Buffer.from(chunk(ms)), k = Math.floor(b.length / 2); s.long.write(b.slice(0, k)); const l = s.long; setTimeout(() => l.write(b.slice(k)), 5); } };   // (cut in the middle, as on a phone link)
    s.push = (m) => { s.hist.push([++s.aid, m]); if (s.long) flush(s.aid - 1); };
    s.connect = (name, id) => { s.phones.push({ type: 'REMOTE_CONTROL', id: id, name: name, theme: 'cl' }); s.push(['loungeStatus', status()]); };
    s.leave = (id) => { s.phones = s.phones.filter((p) => p.id !== id); s.push(['loungeStatus', status()]); };
    s.cut = () => { if (s.long) s.long.destroy(); s.long = null; };
    const status = () => ({ devices: JSON.stringify([{ type: 'LOUNGE_SCREEN', id: 'x', name: 'MTube' }].concat(s.phones)) });
    const srv = http.createServer((q, r) => {
        const u = url.parse(q.url, true), what = u.pathname.split('/').pop(); let b = '';
        q.on('data', (d) => { b += d; });
        q.on('end', () => setTimeout(() => {
            const p = qs.parse(b); s.got.push({ what, q: u.query, p });
            const no = s.refuse[what + (u.query.RID === 'rpc' ? ':rpc' : '')]; if (no) { r.statusCode = no; r.end('no'); return; }
            if (what === 'generate_screen_id') { const id = 'screen-' + (++s.n) + '-abcdef'; if (u.query.enable_screen_id_secret_generation !== 'true') { r.end(id + '\n'); return; } s.screens[id] = 'c2VjcmV0+/' + s.n + '=='; r.end(JSON.stringify({ screenId: id, screenIdSecret: s.screens[id] })); return; }
            if (what === 'get_lounge_token_batch') { if (!s.screens[p.screen_ids]) { r.statusCode = 404; r.end(); return; } r.end(JSON.stringify({ screens: [{ screenId: p.screen_ids, loungeToken: 'tok-' + p.screen_ids }] })); return; }
            const id = what === 'bind' ? String(u.query.loungeIdToken).slice(4) : p.screen_id, from = what === 'bind' ? u.query : p;
            if ((what === 'bind' || what === 'get_pairing_code') && (!s.screens[id] || from.screenIdSecret !== s.screens[id] || from.enforce_screen_id_secret_validation !== 'true')) { r.statusCode = 403; r.end('Invalid or missing screen id secret.'); return; }
            if (what === 'get_pairing_code') { const c = String(100000000000 + (++s.n)); s.codes[c] = p.screen_id; r.end(c); return; }
            if (what !== 'bind') { r.statusCode = 404; r.end(); return; }
            if (u.query.RID === 'rpc') {
                if (u.query.SID !== s.sid) { r.statusCode = 400; r.end('Unknown SID'); return; }
                r.writeHead(200); s.long = r; r.on('close', () => { if (s.long === r) s.long = null; }); flush(Number(u.query.AID)); if (r.flushHeaders) r.flushHeaders(); return;
            }
            if (!u.query.SID) { s.sid = 'sid' + (++s.n); s.aid = 1; s.hist = []; s.ofs = 0; s.aid = 2; s.hist.push([2, ['loungeStatus', status()]]); r.end(chunk([[0, ['c', s.sid, '', 8]], [1, ['S', 'gs']]].concat(s.hist))); return; }
            if (u.query.SID !== s.sid) { r.statusCode = 400; r.end('Unknown SID'); return; }
            if (Number(p.ofs) !== s.ofs) throw new Error('ofs ' + p.ofs + ', not ' + s.ofs);
            s.ofs += Number(p.count);
            for (let i = 0; i < Number(p.count); i++) { const m = { name: p['req' + i + '__sc'] }; Object.keys(p).forEach((k) => { const a = /^req(\d+)_(?!_sc)(.+)$/.exec(k); if (a && Number(a[1]) === i) m[a[2]] = p[k]; }); s.sent.push(m); }
            r.end(chunk([]));
        }, o && o.slow === undefined ? 30 : (o && o.slow) || 30));
    });
    srv.listen(0, '127.0.0.1', () => { s.base = 'http://127.0.0.1:' + srv.address().port + '/api/lounge/'; ready(s); });
    s.close = () => { s.cut(); srv.close(); };
});
