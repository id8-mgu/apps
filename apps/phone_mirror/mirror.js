'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * mirror.js - the rules: when the service may listen, and when the picture may show. No screen and no timers in here:
 * main.js calls tick() four times a second.
 *
 * The picture shows while the car stands still. Video in motion keeps it on while the car moves. It is off after every start:
 * it is never saved, can only be turned on while the car stands still, and goes off when the ignition does, when the
 * engine is started, and when the head unit was asleep.
 */
const ASLEEP = 20000, IGNITION = 7, STARTING = 8, AWAY = 10000, HOLD = 60000;      // HOLD: the reversing camera or a pop-up does not end the mirroring
const NONE = { state: 'none', name: 'BMW', code: null, phone: null, phones: [], video: null, error: null };

class Mirror {
    /** o: { send(m), parked, opts: { leave }, now() } */
    constructor(o) { this.o = o; this.now = o.now || Date.now; this.st = NONE; this.lines = []; this.motion = false; this.front = false; this.seen = -Infinity; this.at = this.now(); this.asked = null; }

    get moving() { return this.o.parked.moving(); }
    /** no picture now */
    get blind() { return this.moving && !this.motion; }
    /** true when it is as asked */
    setMotion(on) { if (on && this.moving) return false; this.motion = !!on; return true; }
    /** the car's own state, 1 to 12 (kit/condition.js); undefined: it is no longer known */
    condition(n) { if (!(n >= IGNITION) || n === STARTING) this.motion = false; }
    get on() { return this.st.state === 'on'; }
    get picture() { return this.front && this.on && !!this.st.video && !this.blind; }
    /** the service listens while the app is in front; after that only for a phone that is there, if Options says so */
    get wants() { return this.now() - this.seen < (this.on ? HOLD : AWAY) || (this.on && !this.o.opts.leave); }
    message(m) { if (m.ev === 'state') this.st = Object.assign({}, NONE, m); else if (m.ev === 'diag' && Array.isArray(m.lines)) this.lines = m.lines.map(String).slice(0, 14); }
    up() { this.asked = null; this.tick(); }
    down() { this.st = NONE; this.asked = null; }
    stop() { this.o.send({ cmd: 'drop' }); }
    forget(id) { this.o.send({ cmd: 'forget', id }); }
    diag() { this.o.send({ cmd: 'diag' }); }

    tick() {
        const now = this.now(); if (now - this.at > ASLEEP || now < this.at) this.motion = false;
        this.at = now; if (this.front) this.seen = now;
        if (this.st.state !== 'none' && this.wants !== this.asked) { this.asked = this.wants; this.o.send({ cmd: 'on', on: this.asked }); }
    }
}
module.exports = { Mirror, AWAY, HOLD };
