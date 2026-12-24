'use strict';
/**
 * control.js - when a seat may move, and stopping it. Every way to move a seat goes through here.
 *   A held control asks Comfort again every 250 ms. Comfort stops the motor 0.9 s after the last ask, so a seat also stops
 *   when this app hangs, closes or loses the line. Letting go sends a stop at once.
 *   Nothing starts, and what this app started stops, unless the car is known to stand, the app is on the screen, nothing
 *   covers it and Stop all is off. One hold lasts 10 s at most, in case the end of a touch never arrives.
 *   A move to a saved position is Comfort's own: this app stops it when the car moves or the app is left.
 */
const AXES = { pos: 'SLV', height: 'SHV', back: 'LNV', tilt: 'SNV' }, SEATS = ['driver', 'passenger'];
const BEAT_MS = 250, HOLD_MS = 10000, NUDGE_MS = 450, SPEED_FRESH_MS = 6000, STATE_FRESH_MS = 4000, START_MS = 3000, AGAIN_MS = 25000, AGAINS = 3;

class Control {
    constructor(o) {
        this.link = o.link; this.log = o.log; this.now = o.now || Date.now;
        this.shown = false; this.covered = false; this.panic = false;
        this.speed = null; this.speedAt = 0; this.move = null; this.job = null;
        this.asked = 0; this.tried = 0; this.triedAt = 0;
        this.link.onDown(() => { if (this.move) clearInterval(this.move.beat); this.move = null; this.job = null; });
        this.link.onState(() => this.check());
    }
    setSpeed(v) { this.speed = v; this.speedAt = this.now(); this.check(); }
    show(on) { this.shown = on; if (on) { this.tried = 0; this.triedAt = this.now(); } this.check(); }
    cover(on) { this.covered = on; this.check(); }
    stopAll(on) { this.panic = on; this.check(); }

    get seats() { return this.link.state && this.link.state.seats; }
    /** true only when the car says so: a fresh speed of 0, or no speed and the car switched off */
    standing() {
        const t = this.now(), s = this.link.state;
        if (this.speed !== null && t - this.speedAt < SPEED_FRESH_MS) return this.speed < 0.5;
        return !!s && t - this.link.at < STATE_FRESH_MS && s.carOn === false && s.parked === true;
    }
    /** why no seat may move now, '' when one may */
    why() {
        const t = this.now();
        if (!this.link.up || !this.seats) return 'IterioDev Comfort is not running';
        if (this.panic) return 'Stop all is on';
        if (!this.standing()) return this.speed !== null && t - this.speedAt < SPEED_FRESH_MS ? 'Moves only when parked' : 'Waiting for the speed';
        return '';
    }
    ready() { return !this.why() && this.shown && !this.covered; }
    axes(who) { const s = this.seats, a = (s && s.axes && s.axes[who]) || []; return Object.keys(AXES).filter((k) => a.indexOf(AXES[k]) >= 0); }
    /** the seat knows its position: it can be saved and gone back to */
    knows(who) { const s = this.seats; return !!(s && s.hall && s.hall[who]) && this.axes(who).length > 0; }
    saved(who, i) { const s = this.seats, m = s && s.memories && s.memories[who]; return !!(m && m[i]); }
    exitSet(who) { const s = this.seats; return !!(s && s.exit && s.exit[who]); }
    get roomOut() { const s = this.seats; return !!(s && s.roomOut); }
    get easyExit() { const s = this.link.state; return !!(s && s.settings && s.settings.easyExit); }
    /** what moves: { who, part } (part 'all' on the way to a saved position), or null */
    moving() {
        const s = this.seats, m = s && s.moving;
        if (this.move) return { who: this.move.who, part: this.move.part };
        if (s && s.job) return { who: s.jobSeat || (m && m.seat) || 'passenger', part: 'all' };
        return m && SEATS.indexOf(m.seat) >= 0 ? { who: m.seat, part: Object.keys(AXES).find((k) => AXES[k] === m.axis) || 'all' } : null;
    }
    failed(who) { const f = this.seats && this.seats.failed; return f && f.seat === who ? f.why : ''; }

    /** a control pressed. A seat on its way to a saved position stops at any press, and that press moves nothing */
    hold(who, part, dir, ms) {
        const s = this.seats;
        if (s && (s.job || this.job)) { this.halt('a control was pressed'); return false; }
        if (!this.ready() || (dir !== 1 && dir !== -1) || this.axes(who).indexOf(part) < 0) return false;
        this.release();
        this.move = { who, part, dir, till: this.now() + Math.min(ms || HOLD_MS, HOLD_MS), beat: null };
        this.move.beat = setInterval(() => this.beat(), BEAT_MS);
        this.log.info('move ' + who + ' ' + part + ' ' + dir);
        this.ask();
        return true;
    }
    /** one short step, for the iDrive controller, which cannot tell the app when it is let go */
    nudge(who, part, dir) {
        if (!this.hold(who, part, dir, NUDGE_MS)) return;
        const m = this.move; setTimeout(() => { if (this.move === m) this.release(); }, NUDGE_MS);
    }
    ask() { const m = this.move; if (m && !this.link.send({ op: 'jog', seat: m.who, axis: AXES[m.part], dir: m.dir })) this.release(); }
    beat() { const m = this.move; if (!m) return; if (!this.ready() || this.now() >= m.till) this.release(); else this.ask(); }
    release() {
        const m = this.move;
        if (!m) return;
        clearInterval(m.beat); this.move = null;
        this.link.send({ op: 'stop' });
    }
    halt(why) { this.log.info('stop: ' + why); this.job = null; if (this.move) this.release(); else this.link.send({ op: 'stop' }); }

    run(o) {
        const s = this.seats;
        if (s && (s.job || this.job)) { this.halt('pressed again'); return false; }
        if (!this.ready() || this.move || !this.knows(o.seat || 'passenger')) return false;
        if (!this.link.send(o)) return false;
        this.job = { at: this.now(), seen: false };
        this.log.info('go: ' + JSON.stringify(o));
        return true;
    }
    recall(who, i) { return this.saved(who, i) && this.run({ op: 'memory', seat: who, slot: i, save: false }); }
    goExit(who) { return this.exitSet(who) && this.run({ op: 'exit', seat: who, save: false }); }
    room() { return this.run({ op: 'gentleman' }); }
    canSave(who) { const s = this.seats; return !!s && this.knows(who) && !this.move && !this.job && !s.job && !s.moving; }
    save(who, i) { return this.canSave(who) && this.link.send({ op: 'memory', seat: who, slot: i, save: true }); }
    saveExit(who) { return this.canSave(who) && this.link.send({ op: 'exit', seat: who, save: true }); }
    setEasyExit(on) { return this.link.send({ op: 'set', settings: { easyExit: !!on } }); }

    /** on every state, every speed and every half second: stops what this app started as soon as it may not go on */
    check() {
        const t = this.now(), s = this.seats;
        if (this.move && !this.ready()) this.release();
        if (this.job) {
            if (s && s.job) this.job.seen = true;
            else if (this.job.seen || t - this.job.at > START_MS) this.job = null;
            if (this.job && !this.ready()) this.halt('the car moves, or the app was left');
        }
    }
    tick() {
        const t = this.now(), s = this.seats;
        this.check();
        if (!this.shown) return;
        if (t - this.asked >= 1000) { this.asked = t; this.link.send({ op: 'get' }); }
        const quiet = s && !this.move && !this.job && !s.job && !s.moving;
        if (quiet && this.tried < AGAINS && t - this.triedAt > AGAIN_MS && SEATS.some((w) => !this.axes(w).length)) { this.tried++; this.triedAt = t; this.link.again(); }
    }
}
module.exports = { Control, AXES, SEATS };
