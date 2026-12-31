'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * mirror.js - the rules: when the service may listen, and when the picture may show, which is only while the car stands
 * still. No screen and no timers in here: main.js calls tick() four times a second.
 */
const AWAY = 10000, HOLD = 60000;      // HOLD: the reversing camera or a pop-up does not end the mirroring
const NONE = { state: 'none', name: 'BMW', code: null, phone: null, phones: [], video: null, error: null };

class Mirror {
    /** o: { send(m), parked, opts: { leave }, now() } */
    constructor(o) { this.o = o; this.now = o.now || Date.now; this.st = NONE; this.lines = []; this.front = false; this.seen = -Infinity; this.asked = null; }

    get moving() { return this.o.parked.moving(); }
    get on() { return this.st.state === 'on'; }
    get picture() { return this.front && this.on && !!this.st.video && !this.moving; }
    /** the service listens while the app is in front; after that only for a phone that is there, if Options says so */
    get wants() { return this.now() - this.seen < (this.on ? HOLD : AWAY) || (this.on && !this.o.opts.leave); }
    message(m) { if (m.ev === 'state') this.st = Object.assign({}, NONE, m); else if (m.ev === 'diag' && Array.isArray(m.lines)) this.lines = m.lines.map(String).slice(0, 14); }
    up() { this.asked = null; this.tick(); }
    down() { this.st = NONE; this.asked = null; }
    stop() { this.o.send({ cmd: 'drop' }); }
    forget(id) { this.o.send({ cmd: 'forget', id }); }
    diag() { this.o.send({ cmd: 'diag' }); }

    tick() {
        if (this.front) this.seen = this.now();
        if (this.st.state !== 'none' && this.wants !== this.asked) { this.asked = this.wants; this.o.send({ cmd: 'on', on: this.asked }); }
    }
}
module.exports = { Mirror, AWAY, HOLD };
