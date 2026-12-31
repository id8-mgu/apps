'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/** link.js - the link to the service phone-mirror-d (its protocol: service/mirrord.js). It is tried again until it is there. */
const net = require('net');
const SOCKET = '/run/phone-mirror-d/ctl.sock', AGAIN = 2000, LONGEST = 65536;

/** o: { path, onMsg(m), onUp(), onDown() } */
module.exports = function link(o) {
    let c = null, up = false, b = '';
    const open = () => {
        const s = c = net.connect(o.path || SOCKET); s.setEncoding('utf8'); b = '';
        s.on('connect', () => { up = true; o.onUp(); });
        s.on('data', (d) => {
            b += d; if (b.length > LONGEST) { s.destroy(); return; }
            let i; while ((i = b.indexOf('\n')) >= 0) { let m = null; try { m = JSON.parse(b.slice(0, i)); } catch (e) { /* not ours */ } b = b.slice(i + 1); if (m && typeof m === 'object') o.onMsg(m); }
        });
        s.on('error', () => {});
        s.on('close', () => { const was = up; up = false; if (was) o.onDown(); setTimeout(open, AGAIN); });
    };
    open();
    return { get up() { return up; }, send(m) { if (up && !c.destroyed) c.write(JSON.stringify(m) + '\n'); } };
};
module.exports.SOCKET = SOCKET;
