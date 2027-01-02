'use strict';
/**
 * driver.js - puts the model's colours on the car's lights, one light a write (about 0.2 s each): always the light
 * furthest from what it should show. A colour is held 60 s and sent again after 40, so the car's own light is back by
 * itself within a minute if this app stops. Never NAD 0 (a whole circuit): the door M panels are on it, and stay
 * BMW's unless the owner picks a colour for them.
 * All of it goes through IterioDev Comfort's one diagnostic session (comfort.js); without Comfort nothing is sent.
 */
const EventEmitter = require('events');
const lin = require('./lin');
const { L, PANELS } = require('./model');
const HOLD_S = 60, RENEW_MS = 40000, SETTLED_MS = 3000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** [r, g, b] with the brightness in it -> the full colour and the lamp's level */
function split(c) {
    const m = Math.max(c[0], c[1], c[2]), bright = Math.max(0, Math.min(100, Math.round(m / 2.55)));
    return { bright, rgb: bright ? c.map((v) => Math.min(254, Math.round(v * 254 / m))) : [0, 0, 0] };
}
/** the circuit's write identifier, as comfort.js takes it */
const did = (bus) => { const b = lin.BUSES[bus].write; return { write: b[0] << 8 | b[1] }; };
const seenAs = (a) => a.rgb.map((v) => v * a.bright / 100);
const far = (a, b) => { const x = seenAs(a), y = seenAs(b); return Math.max(Math.abs(x[0] - y[0]), Math.abs(x[1] - y[1]), Math.abs(x[2] - y[2])); };
/** does the car report another colour than ours? At full strength (a dim lamp rounds more), and only the colour: the car may
 *  dim the lamps itself. A light we have off says nothing. */
const other = (ours, r) => ours.bright > 3 && r.bright > 0 && ours.rgb.some((v, i) => Math.abs(v - r.rgb[i]) > 24);

class Driver extends EventEmitter {
    constructor(o) {
        super();
        this.model = o.model; this.link = o.link; this.log = o.log; this.retryMs = o.retryMs || 4000;
        this.mods = [];                 // { bus, nad, loc, l, sent: { rgb, bright, at, since } | null, base }
        (o.known || []).forEach((k) => this._add(k));
        this.writeMs = 200; this.fails = 0; this.pauseTill = 0; this.why = ''; this.found = false;
        this.trust = false; this.odd = []; this.overridden = false; this.calmTill = Date.now() + 15 * this.retryMs; this.watching = false; this.lookAt = 0; this.stopped = false;
        this.changedAt = 0;
    }
    _add(k) {
        const l = L.concat(PANELS).find((x) => x.locs.indexOf(k.loc) >= 0);
        if (!l || !(k.bus === 0 || k.bus === 1) || !(k.nad >= 1 && k.nad <= 26)) return null;
        let m = this.mods.find((x) => x.bus === k.bus && x.nad === k.nad);
        if (!m) { m = { bus: k.bus, nad: k.nad, loc: k.loc, sent: null, base: null }; this.mods.push(m); }
        m.loc = k.loc; m.l = l;
        return m;
    }
    say(why) { if (this.why !== why) { this.why = why; if (why) this.log.warn(why); this.emit('change'); } }
    async _status(bus) {
        const b = lin.BUSES[bus].read, d = await this.link.read(lin.BDC, b[0] << 8 | b[1], 12000);
        return lin.parseStatus(bus, [0x62, b[0], b[1]].concat(Array.from(d))) || [];
    }
    /** which lights are fitted, and where: both circuits read, each up to 5 times (one often refuses at first) */
    async find() {
        const got = [];
        for (let bus = 0; bus < 2 && !this.stopped; bus++) {
            for (let n = 0; n < 5 && !this.stopped; n++) {
                try {
                    const list = await this._status(bus);
                    if (list.length) { got.push({ bus, list }); break; }
                } catch (e) { this.log.info('circuit ' + (bus + 1) + ': ' + e.message); if (/not running/.test(e.message)) { this.say('IterioDev Comfort is not running, so the lights cannot be set'); return false; } }
                await sleep(this.retryMs);
            }
        }
        got.forEach((g) => {
            this.mods = this.mods.filter((m) => m.bus !== g.bus || g.list.some((r) => r.nad === m.nad && r.loc === m.loc));
            g.list.forEach((r) => { const m = this._add(r); if (m && !m.sent) m.base = { rgb: r.rgb, bright: r.bright }; });
            this.log.info('circuit ' + (g.bus + 1) + ': ' + g.list.map((r) => r.loc.toString(16) + '@' + r.nad + ' ' + r.rgb.join(',') + ' ' + r.bright).join(' | '));
        });
        this.found = got.length === 2;
        if (this.mods.length) { this.say(''); this.emit('known', this.mods.map((m) => ({ bus: m.bus, nad: m.nad, loc: m.loc }))); } else this.say(!got.length && await this._newer() ? 'IterioDev Comfort cannot set the lights for other apps in this car yet' : 'The car did not list its lights. Trying again');
        return this.found;
    }
    /** the lights this car listed, by id; null while that is not known */
    get have() { return this.found && this.mods.length ? this.mods.map((m) => m.l.id) : null; }
    /** some newer cars have another body controller, at another address, where Comfort lets other apps read but not set lights */
    async _newer() {
        try { const d = Array.from(await this.link.read(0x10, 0xf150, 3000)); return d[0] === 0x0f && d[1] === 0x28 && d[2] === 0xb0; } catch (e) { return false; }
    }
    /** every light written again: another app has let go of them */
    refresh() { this.mods.forEach((m) => { m.stale = true; }); }
    /** the write that is due most, or null */
    pick(now) {
        const mo = this.model, moving = mo.moving(now);
        let best = null, top = 0, lit = 0;
        this.mods.forEach((m) => {
            const c = mo.target(m.l, now, this.writeMs, true);
            if (!c) return;
            const want = split(c), s = m.stale ? null : m.sent;
            if (m.l.g !== 'panel' && (want.bright || (s && s.bright))) lit++;        // (effects leave the panels alone)
            const d = s ? far(want, s) : 999, old = s ? now - s.at : 1e6;
            let score = d >= (moving ? 8 : 3) || !s ? d * (1 + Math.min(old, 5000) / 1000) * (mo.urgent(m.l) ? 6 : 1) : old > RENEW_MS ? 1 : 0;
            if (score > top) { top = score; best = { m, want }; }
        });
        mo.round = Math.max(1, lit) * this.writeMs;
        return best;
    }
    async _write(m, want) {
        const t = Date.now();
        await this.link.light(did(m.bus), lin.writeFrame(m.bus, m.nad, want.rgb, want.bright, HOLD_S).slice(2));
        const ms = Date.now() - t;
        this.writeMs = Math.round(this.writeMs * 0.9 + Math.min(2000, ms) * 0.1);
        this.count = (this.count || 0) + 1;
        if (this.count === 20 || this.count % 2000 === 0) this.log.info('one light takes about ' + this.writeMs + ' ms');
        if (!m.sent || far(want, m.sent) > 1) this.changedAt = Date.now();
        m.sent = { rgb: want.rgb, bright: want.bright, at: Date.now() }; m.stale = false;
    }
    /** every light we hold back to the car */
    async giveBack(why) {
        const held = this.mods.filter((m) => m.sent);
        if (held.length) this.log.info('lights back to the car: ' + why);
        for (const m of held) {
            for (let n = 0; n < 2; n++) { try { await this.link.light(did(m.bus), lin.releaseFrame(m.bus, m.nad).slice(2)); break; } catch (e) { if (n) this.log.info('release: ' + e.message + ' (its hold ends within a minute)'); } }
            m.sent = null;
        }
    }
    /**
     * Another app on the same lights: what the car reports against what we sent. The report counts only once it has shown
     * a colour of ours that is not the car's own (not every car reports a held colour). Two looks in a row must differ.
     */
    async look() {
        const seen = [];
        for (let bus = 0; bus < 2; bus++) if (this.mods.some((m) => m.bus === bus && m.sent)) seen.push.apply(seen, await this._status(bus));
        let same = 0, odd = 0;
        seen.forEach((r) => {
            const m = this.mods.find((x) => x.bus === r.bus && x.nad === r.nad);
            if (!m || !m.sent || m.stale) return;
            if (other(m.sent, r)) odd++; else if (!m.base || other(m.sent, m.base)) same++;
        });
        if (!this.trust && same && same >= odd) { this.trust = true; this.log.info('the car reports the colours this app sets: another app can be noticed'); }
        // BMW shows its own colour for a while at unlock or a door: that is no other app. So nothing counts in the first
        // minute, the lights are written again, and it takes 4 times spread over half a minute, within 5 minutes
        const now = Date.now(), was = this.overridden, unit = this.retryMs / 4000, bad = this.trust && odd >= 2;
        if (bad && (now >= this.calmTill || this.wantLook)) this.odd.push(now);
        this.odd = this.odd.filter((t) => now - t < 300000);
        this.overridden = bad && (was || (this.wantLook ? this.odd.length >= 2 : this.odd.length >= 4 && now - this.odd[0] >= 30000 * unit));
        if (bad) { this.log.info(odd + ' lights show another colour: ' + seen.map((r) => r.loc.toString(16) + ' ' + r.rgb.join(',') + ' ' + r.bright).join(' | ')); this.refresh(); }
        if (was !== this.overridden) { this.log[this.overridden ? 'warn' : 'info'](this.overridden ? 'another app sets the lights: ' + odd + ' show other colours' : 'no other app on the lights'); this.emit('change'); }
        return { same, odd };
    }
    /** what "Check again" asks: two looks now. true: still another app */
    async recheck() { this.odd = []; this.overridden = false; this.wantLook = 2; await new Promise((r) => { this._done = r; setTimeout(r, 40000); }); return this.overridden; }

    async step() {
        const now = Date.now(), mo = this.model;
        mo.writeMs = this.writeMs;
        // a goodbye ends before the lights are let go, unless the car was locked already. After it they stay out: each hold ends by itself
        const bye = !mo.s.off && !this.panic && mo.car.away ? mo.leaving() : '';
        if (!bye) this.out = false;
        const dark = this.out || (bye === 'done' && !this.mods.some((m) => { const c = mo.target(m.l, now, this.writeMs, true); return c && (!m.sent || far(split(c), m.sent) >= 3); }));
        if (bye && !this.out && (dark || (bye === 'done' && mo.car.gone))) { this.out = true; this.log.info('the lights stay out after the goodbye'); this.mods.forEach((m) => { if (m.sent && !m.sent.bright) m.sent = null; }); }
        if (mo.s.off || (mo.car.away && !(bye && !this.out && !mo.car.gone)) || this.panic) {
            await this.giveBack(this.panic ? 'stop all' : mo.s.off ? 'cabin lighting off' : 'the car was left');
            if (this._done) { this._done(); this._done = null; this.wantLook = 0; }
            if (mo.car.away) { this.odd = []; this.calmTill = now + 15 * this.retryMs; if (this.link.close) this.link.close(); }
            return 300;
        }
        if (now < this.pauseTill) return 200;
        if (!this.found && now >= (this.findAt || 0) && (!this.mods.length || !this.mods.some((m) => !m.sent && m.l.g !== 'panel'))) { const ok = await this.find(); this.findAt = Date.now() + (ok ? 0 : 60000); if (!this.mods.length) return 1000; }
        // a door panel set back to BMW's own colours
        const own = this.mods.find((m) => m.sent && m.l.g === 'panel' && !mo.panel(m.l.side));
        if (own) { try { await this.link.light(did(own.bus), lin.releaseFrame(own.bus, own.nad).slice(2)); } catch (e) { this.log.info('panel: ' + e.message + ' (its hold ends within a minute)'); } own.sent = null; return 0; }
        const p = this.pick(now);
        if (p) {
            try { await this._write(p.m, p.want); this.fails = 0; if (this.mods.length) this.say(''); } catch (e) {
                this.fails++;
                this.log.info('light ' + p.m.loc.toString(16) + ': ' + e.message);
                if (/not running/.test(e.message)) { this.say('IterioDev Comfort is not running, so the lights cannot be set'); this.pauseTill = Date.now() + 10000; } else if (this.fails >= 5) { this.say('The car is not taking light changes. Trying again'); this.found = false; this.pauseTill = Date.now() + 15000; }
            }
            return 0;
        }
        const due = this.wantLook || !this.trust && !this.tried || (this.watching && now >= this.lookAt);
        if (due && this.mods.some((m) => m.sent) && !mo.moving(now) && now - this.changedAt > (this.wantLook ? 500 : SETTLED_MS)) {
            this.tried = true;
            let r = null;
            try { r = await this.look(); } catch (e) { this.log.info('look: ' + e.message); }
            this.lookAt = Date.now() + (this.odd.length && !this.overridden ? 10000 * this.retryMs / 4000 : 20000);
            if (this.wantLook && !--this.wantLook && this._done) { this._done(); this._done = null; }
        }
        return 40;
    }
    async run() {
        while (!this.stopped) {
            let ms = 1000;
            try { ms = await this.step(); } catch (e) { this.log.error('lights: ' + (e && e.stack || e)); }
            if (ms) await sleep(ms);
        }
    }
    async stop() { this.stopped = true; await this.giveBack('the app stops'); }
}
module.exports = { Driver, split, far };
