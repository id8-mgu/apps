'use strict';
/**
 * player.js - what plays, what comes next, and when the picture may show. No screen and no timers in here: main.js calls
 * tick() a few times a second.
 *
 * The picture shows while the car stands still. Video in motion keeps it on while the car moves. It is off after every start:
 * it is never saved, can only be turned on while the car stands still, and goes off when the ignition does, when the
 * engine is started, and when the head unit was asleep.
 */
const SKIP = ['sponsor', 'selfpromo', 'interaction', 'intro'];
const NEXT_IN = 5000, ASLEEP = 20000, LOW = 65, IGNITION = 7, STARTING = 8;
const VIDEO = /^[\w-]{11}$/;

class Player {
    /** o: { model, settings, parked, rect(), now() } */
    constructor(o) {
        this.o = o; this.m = o.model; this.now = o.now || Date.now;
        this.track = false; this.queue = []; this.hist = []; this.cur = null; this.nextAt = 0; this.held = false; this.at = this.now(); this.battery = null; this.warned = false;
        this.m.onCast = (o) => this.cast(o);
    }
    /* ---------- the car ---------- */
    get moving() { return this.o.parked.moving(); }
    /** no picture now */
    get blind() { return this.moving && !this.track; }
    /** true when it is as asked */
    setTrack(on) {
        if (on && this.moving) return false;
        this.track = !!on;
        return true;
    }
    /** the car's own state, 1 to 12 (kit/condition.js) */
    condition(n) { if (n < IGNITION || n === STARTING) this.track = false; }

    /* ---------- playing ---------- */
    get quiet() { return this.blind && !this.o.settings.get('sound'); }
    _start(id, it) { this.held = false; this.nextAt = 0; return this.m.play(id, this.o.rect(), false, it, { quality: this.o.settings.get('quality'), skip: this.o.settings.get('skip') ? SKIP : [] }); }
    /** it: the tile; list: the row it is in, which goes on after it */
    play(it, list, back) {
        if (this.quiet) return false;
        if (list) this.queue = list.slice(list.indexOf(it) + 1).filter((r) => VIDEO.test(r.id));
        if (this.m.id === it.id && this.m.active()) return true;
        if (this.cur && this.cur.id !== it.id && !back) { this.hist.push(this.cur); if (this.hist.length > 30) this.hist.shift(); }
        this.cur = it;
        return this._start(it.id, it);
    }
    again() { const id = this.m.id; return !!id && !this.quiet && this._start(id, this.cur && this.cur.id === id ? this.cur : this.m.item(id)); }
    /** what plays next: the rest of the row, then what goes with this video */
    upNext() {
        const rel = this.m.related && this.m.related.id === this.m.id ? this.m.related.items : [];
        const seen = {}, out = [];
        this.queue.concat(rel).forEach((r) => { if (!seen[r.id] && r.id !== this.m.id && VIDEO.test(r.id) && !(this.queue.indexOf(r) < 0 && this.hist.some((h) => h.id === r.id))) { seen[r.id] = 1; out.push(r); } });
        return out;
    }
    next() {
        const r = this.upNext()[0];
        if (!r) return false;
        const i = this.queue.indexOf(r);
        if (i >= 0) this.queue.splice(0, i + 1);
        return this.play(r);
    }
    /** the start of this video, or within its first 5 seconds the one before */
    prev() {
        if (this.m.elapsed > 5000 || !this.hist.length) return this.m.skip(-this.m.elapsed);
        if (this.cur) this.queue.unshift(this.cur);
        return this.play(this.hist.pop(), null, true);
    }
    toggle() {
        if (this.quiet) return false;
        this.held = false;
        if (this.m.state === 'ended' || this.m.state === 'error') return this.again();
        // the service says "paused" a moment later: moving off in between must not count as our own pause, which ends by itself
        this.byHand = this.m.state === 'playing' ? this.now() + 3000 : 0;
        return this.m.toggle();
    }
    /** what the YouTube app on a linked phone asks for. The same rules as for a tap: the picture waits for the car to stand still */
    cast(o) {
        const m = this.m;
        if (o.what === 'play') {
            if (this.quiet) { m.toast = { text: 'Your phone sent a video. Send it again when you park.', until: this.now() + 6000 }; return false; }
            const it = m.fromPhone([o.id])[0], old = m.fromPhone(o.before);
            this.queue = m.fromPhone(o.ids); m.sent = [it].concat(m.sent);
            this.hist = old.slice(-30); this.cur = it;
            // (the phone says where it was: that counts, not where this car left it)
            const ok = m.id === it.id && (m.state === 'playing' || m.state === 'paused') ? m.toggleTo(true) : this._start(it.id, it);
            m.send({ cmd: 'seek', ms: o.ms }); if (this.o.shown) this.o.shown();
            return ok;
        }
        if (o.what === 'queue') { this.queue = m.fromPhone(o.ids); return true; }
        if (o.what === 'pause') return m.toggleTo(false);
        if (o.what === 'resume') return m.state === 'ended' || m.state === 'paused' ? this.toggle() : false;
        if (o.what === 'seek') return m.active() && m.send({ cmd: 'seek', ms: o.ms });
        if (o.what === 'next') return this.next();
        if (o.what === 'prev') return this.prev();
        if (o.what === 'stop') return this.stop();
        return false;
    }
    stop() { this.held = false; return this.m.stop(); }
    /** seconds until the next video, or 0 */
    get countdown() { return this.nextAt > 0 ? Math.max(1, Math.ceil((this.nextAt - this.now()) / 1000)) : 0; }
    stay() { this.nextAt = -1; }

    tick() {
        const now = this.now(), m = this.m, after = this.o.settings.get('after');
        if (now - this.at > ASLEEP) this.track = false;
        this.at = now;
        if (this.cur && this.cur.phone && this.cur.id === m.id && m.title) this.cur.title = m.title;
        m.setLoop(after === 'repeat');
        if (m.state !== 'playing') this.byHand = 0;
        if (this.quiet && m.state === 'playing' && !(this.byHand > now)) { this.held = true; m.toggle(); } else if (this.held && !this.quiet) { this.held = false; if (m.state === 'paused') m.toggle(); }
        if (m.state !== 'ended') this.nextAt = 0;
        else if (after === 'repeat' && !this.quiet) { if (!m.can('loop')) this.again(); } else if (after === 'next' && this.nextAt >= 0 && !this.quiet && this.upNext().length) {
            if (!this.nextAt) this.nextAt = now + NEXT_IN;
            else if (now >= this.nextAt) { this.nextAt = 0; this.next(); }
        } else if (this.nextAt > 0) this.nextAt = 0;
        this._battery(now);
    }
    /** parked with the engine off, a video must not empty the car's battery */
    _battery(now) {
        const b = this.battery, m = this.m;
        if (b === null || b >= LOW + 5) { this.warned = false; return; }
        if (this.moving || m.state !== 'playing') return;
        if (b < LOW) { m.toggle(); m.toast = { text: 'Paused: the car\'s battery is at ' + Math.round(b) + '%. Start the engine to carry on.', until: now + 15000 }; } else if (!this.warned) {
            this.warned = true; m.toast = { text: 'The car\'s battery is at ' + Math.round(b) + '%. The video pauses at ' + LOW + '%.', until: now + 8000 };
        }
    }
}
module.exports = { Player, LOW };
