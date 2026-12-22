'use strict';
/**
 * comfort.js - diagnostic requests through IterioDev Comfort's control socket (JSON lines). Comfort already holds the
 * head unit's one diagnostic session, and a second one beside it has restarted a head unit, so Car Lab never opens
 * its own: without Comfort these tests say so and do nothing.
 * Sent here: reads (22 + a 2-byte identifier) and the interior lights' timed colour, nothing else.
 */
const net = require('net');
const SOCK = process.env.CAR_LAB_COMFORT || '/run/iteriodev-comfort/ctl.sock';

function connect(log) {
    let sock = null, buf = '', id = 0, wait = {}, chain = Promise.resolve();
    const failAll = (why) => { const w = wait; wait = {}; Object.keys(w).forEach((k) => w[k].no(new Error(why))); };
    function open() {
        if (sock) return Promise.resolve(sock);
        return new Promise((ok, no) => {
            const s = net.connect(SOCK);
            let up = false;
            s.setEncoding('utf8');
            s.on('connect', () => { up = true; sock = s; buf = ''; ok(s); });
            s.on('error', (e) => { if (!up) no(new Error(e.code === 'ENOENT' || e.code === 'ECONNREFUSED' ? 'IterioDev Comfort is not running' : 'Comfort: ' + (e.code || e.message))); });
            s.on('close', () => { if (sock === s) { sock = null; failAll('Comfort closed the connection'); } });
            s.on('data', (d) => {
                buf += d;
                if (buf.length > 1e6) { s.destroy(); return; }
                let n;
                while ((n = buf.indexOf('\n')) >= 0) {
                    const l = buf.slice(0, n); buf = buf.slice(n + 1);
                    let m = null;
                    try { m = JSON.parse(l); } catch (e) { continue; }
                    const r = m && m.diag, w = r && wait[r.id];
                    if (!w) continue;
                    delete wait[r.id];
                    if (r.ok) w.ok(Buffer.from(String(r.uds || ''), 'hex')); else w.no(new Error(String(r.error || 'no answer')));
                }
            });
        });
    }
    /** one request at a time: a slow light bus must not pile requests up in Comfort's queue */
    function send(target, sid, data, ms) {
        const job = () => open().then((s) => new Promise((ok, no) => {
            const k = ++id, t = setTimeout(() => { if (wait[k]) { delete wait[k]; no(new Error('no answer in time')); } }, ms + 5000);
            wait[k] = { ok: (v) => { clearTimeout(t); ok(v); }, no: (e) => { clearTimeout(t); no(e); } };
            s.write(JSON.stringify({ op: 'diag', id: k, target, sid, data, ms }) + '\n');
        }));
        const p = chain.then(job, job);
        chain = p.catch(() => {});
        return p;
    }
    return {
        read: (target, did, ms) => send(target, 0x22, [did >> 8, did & 255], ms || 3000).then((b) => {
            if (b[0] !== 0x62 || b[1] !== did >> 8 || b[2] !== (did & 255)) throw new Error('unexpected answer ' + b.slice(0, 4).toString('hex'));
            return b.slice(3);
        }),
        light: (bus, bytes) => send(0x40, 0x2e, [bus.write >> 8, bus.write & 255].concat(bytes), 5000),
        close: () => { if (sock) sock.destroy(); },
    };
}
module.exports = { connect, SOCK };
