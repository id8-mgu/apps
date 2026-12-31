'use strict';
/**
 * link.js - the line to IterioDev Comfort, the installed service that can move the seats (its control socket, JSON lines).
 * This app opens no diagnostic session of its own: a second one beside Comfort's has restarted a head unit.
 *   connect(log) -> { state, at, up, send(o), onState(fn), onDown(fn), again(), start(), stop() }
 */
const net = require('net');
const SOCK = process.env.SEATS_COMFORT || '/run/iteriodev-comfort/ctl.sock', RETRY_MS = +process.env.SEATS_RETRY_MS || 3000;

function connect(log) {
    let sock = null, timer = null, on = false, said = '';
    const told = [], lost = [];
    const say = (m) => { if (m !== said) { said = m; log.info(m); } };
    const l = { state: null, at: 0, up: false,
        send(o) { if (!l.up) return false; try { sock.write(JSON.stringify(o) + '\n'); return true; } catch (e) { return false; } },
        onState(fn) { told.push(fn); }, onDown(fn) { lost.push(fn); },
        /** a new connection makes Comfort ask a seat that did not answer once more */
        again() { if (sock) sock.destroy(); },
        start() { if (!on) { on = true; open(); } },
        stop() { on = false; clearTimeout(timer); timer = null; if (sock) sock.destroy(); } };
    function open() {
        timer = null;
        if (!on || sock) return;
        const s = net.connect(SOCK); let buf = '';
        sock = s;
        s.setEncoding('utf8');
        s.on('connect', () => { l.up = true; say('connected to Comfort'); });
        s.on('error', (e) => say('Comfort: ' + (e.code || e.message)));
        s.on('close', () => {
            const was = l.up;
            sock = null; l.up = false; l.state = null; l.at = 0;
            if (was) lost.forEach((fn) => fn());
            if (on && !timer) timer = setTimeout(open, was ? 200 : RETRY_MS);
        });
        s.on('data', (d) => {
            buf += d;
            if (buf.length > 1e6) { s.destroy(); return; }
            for (let n; (n = buf.indexOf('\n')) >= 0;) {
                const t = buf.slice(0, n); buf = buf.slice(n + 1);
                let m = null;
                try { m = JSON.parse(t); } catch (e) { continue; }
                if (m && m.state && m.state.seats) { l.state = m.state; l.at = Date.now(); told.forEach((fn) => fn(m.state)); }
            }
        });
    }
    return l;
}
module.exports = { connect, SOCK };
