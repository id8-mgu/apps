'use strict';
/**
 * control.js - when a seat may move, and stopping it. Every way to move a seat goes through here.
 *   A held control asks Comfort again every 250 ms. Comfort stops the motor 0.9 s after the last ask, so a seat also stops
 *   when this app hangs, closes or loses the line. Letting go sends a stop at once.
 *   Nothing starts, and what this app started stops, unless the car is known to stand, the app is on the screen, nothing
 *   covers it and Stop all is off. One hold lasts 10 s at most, in case the end of a touch never arrives.
 *   Comfort drops a held move until the control is let go when the seat refuses it, and also when it takes a slow motor for
 *   one at its end stop. follow() asks again while the finger is still down: after a refusal REFUSALS times, after an "end
 *   stop" only if the seat was still moving just before it.
 *   A move to a saved position is Comfort's own: this app stops it when the car moves or the app is left. Comfort says nothing
 *   when it ignores one (it wants its own reading that the car stands), when the seat refuses, or when a slow seat stops short.
 *   step() waits a moment for that reading, sees what came of the move, and asks again: as long as the
 *   seat gets nearer, else at most TRIES times, and never after a door opened and easy exit took over.
 */
const AXES = { pos: 'SLV', height: 'SHV', back: 'LNV', tilt: 'SNV' }, SEATS = ['driver', 'passenger'];
const BEAT_MS = 250, HOLD_MS = 10000, NUDGE_MS = 450, SPEED_FRESH_MS = 6000, STATE_FRESH_MS = 4000, ANSWER_MS = 2500, REFUSALS = 3, REFUSED_MS = 700, STILL_MS = 1000, STILL_COUNTS = 4, STALE_MS = 15000, END_MS = 1000, DOUBLE_MS = 1000, READY_MS = 5000, NEXT_MS = 700, SEEN_MS = 250, TRIES = 3, ASKS = 6, NEARER = 16, JOB_MS = 90000, NEAR = 48, SAVE_MS = 12000, STOPS = 6, STOP_MS = 60, AGAIN_MS = 25000, AGAINS = 3;

class Control {
    constructor(o) {
        this.link = o.link; this.log = o.log; this.now = o.now || Date.now;
        this.shown = false; this.covered = false; this.panic = false;
        this.speed = null; this.speedAt = 0; this.move = null; this.job = null; this.note = null; this.waiting = 0; this.told = {};
        this.stops = null; this.saving = null; this.out = {}; this.asked = 0; this.tried = 0; this.triedAt = 0;
        this.link.onDown(() => { if (this.move) { clearInterval(this.move.beat); this.log.info('move ended: the line to Comfort was lost'); } this.move = null; this.job = null; });
        this.link.onState(() => { this.check(); this.follow(); this.step(); this.kept(); });
    }
    setSpeed(v) { this.speed = v; this.speedAt = this.now(); this.check(); }
    show(on) { this.shown = on; if (on) { this.tried = 0; this.triedAt = this.now(); } this.check(); }
    cover(on) { this.covered = on; this.check(); }
    stopAll(on) { this.panic = on; this.check(); }

    get seats() { return this.link.state && this.link.state.seats; }
    /** true only when the car says so: a fresh speed of 0. The car may send its speed only when it changes: then the last one
     *  must be 0 and Comfort, which reads the speed itself, must say now that the car stands. With no speed at all: that, and
     *  the car switched off */
    standing() {
        const t = this.now(), s = this.link.state;
        if (this.speed !== null && t - this.speedAt < SPEED_FRESH_MS) return this.speed < 0.5;
        return !!s && t - this.link.at < STATE_FRESH_MS && s.parked === true && (this.speed !== null ? this.speed < 0.5 : s.carOn === false);
    }
    /** why no seat may move now, '' when one may */
    why() {
        const t = this.now();
        if (!this.link.up || !this.seats) return 'IterioDev Comfort is not running';
        if (this.panic) return 'Stop all is on';
        if (!this.standing()) return this.speed !== null && (this.speed >= 0.5 || t - this.speedAt < SPEED_FRESH_MS) ? 'Moves only when parked' : 'Waiting for the speed';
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
        if (this.job) return { who: this.job.who, part: 'all' };
        if (s && s.job) return { who: s.jobSeat || (m && m.seat) || 'passenger', part: 'all' };
        return m && SEATS.indexOf(m.seat) >= 0 ? { who: m.seat, part: Object.keys(AXES).find((k) => AXES[k] === m.axis) || 'all' } : null;
    }
    /** the word for it: Comfort needs a second or more to wake a seat, and as long to stop it */
    word() {
        const m = this.move, j = this.job, s = this.seats;
        if (m) return m.ran ? 'Moving' : 'Starting';
        if (j) return j.moved ? 'Moving' : 'Starting';
        return s && s.job ? 'Moving' : 'Stopping';
    }
    /** the button that started what runs: pressed again, it stops it */
    runs(who, key) { const j = this.job; return !!j && j.who === who && j.key === key; }
    failed(who) { const f = this.seats && this.seats.failed; return f && f.seat === who ? f.why : ''; }

    /** what a held control that moves nothing has to say, '' when there is nothing */
    says(who) { const n = this.note; return n && n.who === who && this.now() - n.at < 6000 ? n.text : ''; }
    /** good: what went as it should, not a warning */
    tell(who, text, good) { this.note = { who, text, good: !!good, at: this.now() }; }
    fine(who) { return !!this.says(who) && this.note.good; }
    /** a fault worth a report, each kind once while the app runs */
    fault(kind, text) { if (this.told[kind]) this.log.info(text); else { this.told[kind] = true; this.log.error(text); } }

    /** a control pressed. A seat on its way to a saved position stops at any press, and that press moves nothing */
    hold(who, part, dir, ms) {
        const s = this.seats;
        if (s && (s.job || this.job)) { this.halt('a control was pressed'); return false; }
        if (!this.ready()) this.log.info('a control did nothing: ' + (this.why() || (this.covered ? 'something covers the app' : 'the app is not shown')));
        if (!this.ready() || (dir !== 1 && dir !== -1) || this.axes(who).indexOf(part) < 0) return false;
        this.release('another control');
        this.quiet(); this.note = null;
        this.move = { who, part, dir, at: this.now(), till: this.now() + Math.min(ms || HOLD_MS, HOLD_MS), beat: null, wait: 0, refused: 0, ran: false, run: { at: this.now(), seen: false, was: [] } };
        this.move.beat = setInterval(() => this.beat(), BEAT_MS);
        this.log.info('move ' + who + ' ' + part + ' ' + dir);
        this.ask();
        return true;
    }
    /** one short step, for the iDrive controller, which cannot tell the app when it is let go */
    nudge(who, part, dir) {
        if (!this.hold(who, part, dir, NUDGE_MS)) return;
        const m = this.move; setTimeout(() => { if (this.move === m) this.release('one step'); }, NUDGE_MS);
    }
    ask() { const m = this.move; if (m && !this.link.send({ op: 'jog', seat: m.who, axis: AXES[m.part], dir: m.dir })) this.release('the line to Comfort'); }
    beat() {
        const m = this.move, t = this.now();
        if (!m) return;
        if (!this.ready()) { this.release(this.why() || 'the app was covered or left'); return; }
        if (t >= m.till) { this.tell(m.who, 'Let go, then hold again'); this.release('the longest hold'); return; }
        if (m.wait === Infinity || t < m.wait) return;
        const s = this.seats;
        if (m.wait && s && s.moving) return;        // the one before is still being stopped
        if (m.wait) { m.wait = 0; m.run = { at: t, seen: false, was: [] }; }
        if (!m.ran && !m.slow && !m.refused && t - m.at > ANSWER_MS) { m.slow = true; this.tell(m.who, 'Waiting for the seat'); this.fault('slow', 'held for ' + (t - m.at) + ' ms and Comfort has not started ' + m.who + ' ' + m.part); }
        this.ask();
    }
    /** on every state while a control is held: has Comfort dropped this move? */
    follow() {
        const m = this.move, s = this.seats, t = this.now();
        if (!m || m.wait || !s) return;
        const r = m.run, axis = AXES[m.part], p = s.pos && s.pos[m.who] && s.pos[m.who][axis], f = s.failed;
        if (typeof p === 'number') { if (m.from === undefined) m.from = p; r.was.push([t, p]); while (r.was.length > 2 && r.was[1][0] < t - STILL_MS) r.was.shift(); }
        if (f && f.seat === m.who && f.axis === axis && f.at >= r.at) {
            m.refused++;
            this.log.info('refused, ' + m.refused + ': ' + f.why);
            if (m.refused > REFUSALS) { m.wait = Infinity; this.link.send({ op: 'stop' }); this.fault('refused', m.who + ' ' + m.part + ' ' + m.dir + ' refused while held: ' + f.why); } else this.again(REFUSED_MS);
            return;
        }
        if (s.moving && s.moving.seat === m.who && s.moving.axis === axis) {
            r.seen = true;        // (Comfort says so before the motor has its order: it runs once the position changes)
            if (typeof p !== 'number' || p !== m.from) m.ran = true;
            return;
        }
        if (!r.seen) return;
        if (t - r.at < END_MS) { r.seen = false; return; }        // the end of the press before this one
        const n = r.was.length, went = n ? (r.was[n - 1][1] - r.was[0][1]) * m.dir : 0, far = Math.abs(went) >= STILL_COUNTS;
        this.log.info('Comfort ended it after ' + (t - r.at) + ' ms, ' + went + ' counts in the last second' + (far ? ': asked again' : ': the end of its travel'));
        if (far) this.again(1); else { m.wait = Infinity; this.link.send({ op: 'stop' }); this.tell(m.who, 'As far as it goes'); }
    }
    /** the same as letting go and pressing again: Comfort forgets what it dropped */
    again(ms) { this.link.send({ op: 'stop' }); this.move.wait = this.now() + ms; }
    release(why) {
        const m = this.move;
        if (!m) return;
        clearInterval(m.beat); this.move = null;
        this.stop();
        this.log.info('stop after ' + (this.now() - m.at) + ' ms' + (m.ran ? '' : ', it never started') + ': ' + (why || 'let go'));
    }
    halt(why) { this.log.info('stop: ' + why); this.job = null; if (this.move) this.release(why); else this.stop(); }
    /** Comfort may miss the first stop for a moment while it reads the seat: said a few times more, until something new is pressed */
    stop() {
        this.quiet(); this.link.send({ op: 'stop' });
        let n = STOPS; this.stops = setInterval(() => { this.link.send({ op: 'stop' }); if (--n <= 0) this.quiet(); }, STOP_MS);
    }
    quiet() { clearInterval(this.stops); this.stops = null; }

    /** key: the button's; room: what roomOut is once it worked (Make room and Move back) */
    run(o, key, room) {
        const s = this.seats, t = this.now(), who = o.seat || 'passenger';
        if (this.job && t - this.job.at < DOUBLE_MS) return false;        // a double press does not take back the first
        if (s && (s.job || this.job)) { this.halt('pressed again'); this.tell(who, 'Stopped', true); return false; }
        if (!this.ready()) { this.dead(who); return false; }
        if (this.move || !this.knows(who)) return false;
        this.quiet(); this.note = null;
        this.job = { o, key, who, room, at: t, from: t, next: t, sent: 0, seen: false, moved: false, tries: 0, asks: 0, was: null };
        this.log.info('go: ' + JSON.stringify(o));
        this.step();
        return true;
    }
    /** a button that looks as if it works and may not: never without a word */
    dead(who) { if (this.why()) return; this.tell(who, 'Close what covers the app'); this.fault('dead', 'a button did nothing: the app is ' + (this.covered ? 'covered' : 'not shown')); }
    /** a button without a saved position behind it says so */
    empty(who, text) { if (!this.why()) this.tell(who, text); return false; }
    recall(who, i) { if (!this.saved(who, i)) return this.empty(who, 'M' + (i + 1) + ' is empty. Save it first'); return this.run({ op: 'memory', seat: who, slot: i, save: false }, 'm' + (i + 1)); }
    goExit(who) { if (!this.exitSet(who)) return this.empty(who, 'Press Save, then Easy exit'); return this.run({ op: 'exit', seat: who, save: false }, 'exit'); }
    room() { return this.run({ op: 'gentleman' }, 'room', !this.roomOut); }
    /** how far the seat of this job is from where it was when it was last asked, in counts */
    far(j) { const p = this.seats.pos && this.seats.pos[j.who]; return p && j.was ? Object.keys(j.was).reduce((m, a) => Math.max(m, Math.abs((p[a] || 0) - j.was[a]) || 0), 0) : 0; }
    /** the seat stands at this saved position, as far as it says where it is */
    near(who, q) { const p = this.seats.pos && this.seats.pos[who]; return !!p && !!q && Object.keys(q).every((a) => typeof q[a] !== 'number' || typeof p[a] !== 'number' || Math.abs(p[a] - q[a]) <= NEAR); }
    /** did the job get where it should? Comfort does not say when a seat stopped short */
    arrived(j, refused) {
        if (j.room !== undefined) return this.roomOut === j.room;
        if (refused) return false;
        if (j.o.op === 'memory') return this.near(j.who, this.seats.memories[j.who][j.o.slot]);
        if (this.link.state.parked !== true) return false;
        return j.moved || (!!this.out[j.who] && this.near(j.who, this.out[j.who]));
    }
    /** on every state and every half second while a job runs */
    step() {
        const j = this.job, s = this.seats, t = this.now();
        if (!j || !s) return;
        if (t - j.at > JOB_MS) { this.halt('the longest time for a saved position'); return; }
        if (!j.sent) {
            if (t < j.next) return;
            // Comfort ignores easy exit and Make room without a word until it knows that the car stands
            if (s.job) { this.job = null; this.log.info(j.key + ': ' + s.job + ' goes first'); return; }
            const deaf = j.o.op !== 'memory' && this.link.state.parked !== true;
            if (deaf || s.moving) {
                if (t - j.from > READY_MS) this.end(j, deaf ? 'Comfort is not ready. Try in a minute' : 'The seat is still busy. Try again', deaf ? 'Comfort does not know that the car stands' : 'Comfort is still busy');
                return;
            }
            j.was = Object.assign({}, s.pos && s.pos[j.who]); j.seen = false;
            if (!this.link.send(j.o)) { this.job = null; return; }
            j.sent = t; j.looked = false;
            return;
        }
        // a door opened and easy exit took over, or another app: never moved again after that
        if (s.job && (s.job !== j.o.op || (s.jobSeat && s.jobSeat !== j.who))) { this.job = null; this.log.info(j.key + ': ' + s.job + ' took over'); return; }
        if (!j.moved && this.far(j) > 2) j.moved = true;
        if (s.job) { j.seen = true; return; }
        const f = s.failed, refused = !!f && f.seat === j.who && f.at >= j.sent;
        if (!j.seen && !refused) {
            // only a state from after the request says that nothing started
            if (t - j.sent <= SEEN_MS) return;
            if (!j.looked) { j.looked = t; this.link.send({ op: 'get' }); return; }
            if (this.link.at < j.looked) return;
        }
        const there = this.arrived(j, refused), went = this.far(j);
        this.log.info(j.key + ': ' + (there ? 'done' : 'not there') + ' after ' + (t - j.sent) + ' ms, moved ' + went + ' counts' + (refused ? ', ' + f.why : '') + (j.seen ? '' : ', it never started'));
        if (there) {
            this.job = null;
            if (j.o.op === 'exit') this.out[j.who] = Object.assign({}, s.pos[j.who]);
            if (!j.moved && j.room === undefined) this.tell(j.who, 'Already there', true);
            return;
        }
        // stopped short without getting nearer: something may be in the way, so not again
        const nearer = went >= NEARER;
        if (j.asks < ASKS && (nearer || (j.tries < TRIES && (refused || !j.seen || !j.moved)))) { j.asks++; if (!nearer) j.tries++; j.sent = 0; j.from = t; j.next = t + NEXT_MS; return; }
        this.end(j, j.moved ? 'The seat stopped short' : 'The seat did not move', refused ? f.why : 'moved ' + went + ' counts in the last try');
    }
    end(j, text, why) { this.job = null; this.tell(j.who, text); this.fault('job', j.key + ' gave up, ' + j.tries + ' tries without getting nearer: ' + why); }
    canSave(who) { const s = this.seats; return !!s && this.knows(who) && !this.move && !this.job && !s.job && !s.moving; }
    save(who, i) { return this.keep(who, i, { op: 'memory', seat: who, slot: i, save: true }); }
    saveExit(who) { return this.keep(who, -1, { op: 'exit', seat: who, save: true }); }
    /** Comfort reads the seat first, which can take seconds, and says nothing when that fails */
    keep(who, i, o) {
        if (!this.canSave(who) || !this.link.send(o)) return false;
        const p = Object.assign({}, this.seats.pos && this.seats.pos[who]);
        if (i < 0) this.out[who] = p;
        this.saving = i < 0 && this.exitSet(who) ? null : { who, i, at: this.now() };
        if (this.saving) this.tell(who, 'Saving', true);
        return true;
    }
    kept() {
        const v = this.saving, t = this.now();
        if (!v || !this.seats || t - v.at < SEEN_MS) return;
        if (v.i < 0 ? this.exitSet(v.who) : this.saved(v.who, v.i) && this.near(v.who, this.seats.memories[v.who][v.i])) { this.saving = null; this.tell(v.who, 'Saved', true); } else if (t - v.at > SAVE_MS) { this.saving = null; this.tell(v.who, 'Not saved. Try again'); this.fault('save', 'Comfort did not save ' + (v.i < 0 ? 'easy exit' : 'M' + (v.i + 1))); }
    }
    setEasyExit(on) { return this.link.send({ op: 'set', settings: { easyExit: !!on } }); }

    /** on every state, every speed and every half second: stops what this app started as soon as it may not go on */
    check() {
        if (this.move && !this.ready()) this.release(this.why() || 'the app was covered or left');
        if (this.job && !this.ready()) this.halt('the car moves, or the app was left');
    }
    tick() {
        const t = this.now(), s = this.seats;
        this.check(); this.step(); this.kept();
        if (!this.shown) return;
        if (this.why() !== 'Waiting for the speed') this.waiting = 0;
        else if (!this.waiting) this.waiting = t;
        else if (t - this.waiting > STALE_MS) this.fault('speed', 'no control works: the last speed was ' + this.speed + ', ' + (this.speed === null ? 'never sent' : (t - this.speedAt) + ' ms ago') + ', Comfort says parked ' + this.link.state.parked + ', car on ' + this.link.state.carOn);
        if (Math.abs(t - this.asked) >= 1000) { this.asked = t; this.link.send({ op: 'get' }); }        // (the car may set its clock back)
        const quiet = s && !this.move && !this.job && !s.job && !s.moving;
        if (quiet && this.tried < AGAINS && t - this.triedAt > AGAIN_MS && SEATS.some((w) => !this.axes(w).length)) { this.tried++; this.triedAt = t; this.link.again(); }
    }
}
module.exports = { Control, AXES, SEATS };
