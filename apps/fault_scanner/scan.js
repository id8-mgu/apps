'use strict';
/**
 * scan.js - reads and clears fault codes over the head unit's diagnostic link, with a connection of its own, the way the
 * Fault Scanner of idrive7-apps does (MIT, kit/diag.js is its link). Other apps may use the link at the same time, so:
 *   - it is opened for the first scan, not before, and one request goes at a time;
 *   - only answers to this app's own requests count (diag.js sees every app's).
 * Reading works at any time, also while driving. Codes are cleared for one control unit at a time, standing, with the engine off and the ignition on.
 * Requests that can leave here: 19 02 (codes), 19 03 and 19 04 (what was kept with a code), 14 FF FF FF (clear).
 * The app's log lines can be part of a report, so no code and no kept value is ever logged: the link does not log its
 * requests (19 04 names a code) or the frames it cannot read (any app's).
 */
const { Diag, parseDtcReply, NRC } = require('./kit/diag');
const MASK = 0x0C;                      // pending and confirmed

const bytes = (code) => [0, 2, 4].map((i) => parseInt(code.substr(i, 2), 16));
const why = (u) => (u[2] === 0x22 ? 'The unit refused. Turn the engine off and the ignition on' : 'The unit refused: ' + (NRC[u[2]] || 'code ' + u[2].toString(16)));

/** the link's log, without what a control unit said */
const plain = (log) => ({ info: (m) => log.info(m), debug() {}, error: (m) => log.error(m), warn: (m) => log.warn(/^short TASU frame/.test(m) ? 'short TASU frame' : m) });

class Scanner {
    /** o: { signals, log, car: { speed, rpm, state } (each undefined until the car has said it), Diag (tests) } */
    constructor(o) { this.o = o; this.link = null; this.busy = false; }

    async open() {
        if (!this.link) this.link = new (this.o.Diag || Diag)(this.o.signals, plain(this.o.log)).init();
        const d = await this.link; d.quiet = true;
        if (d.error) { this.link = null; throw new Error('No diagnostic link. Try again in a minute'); }
        return d;
    }
    async only(job) {
        if (this.busy) throw new Error('Still busy with the last request');
        this.busy = true;
        try { return await job(); } finally { this.busy = false; }
    }

    /** '' when codes may be cleared now, else why not. A value the car has not sent is a no. */
    notReady() {
        const c = this.o.car;
        if (c.speed === undefined || c.rpm === undefined || c.state === undefined) return 'Waiting for the car to say it stands still';
        if (c.speed !== 0) return 'Only while the car stands still';
        if (c.rpm !== 0) return 'Turn the engine off first';
        return c.state === 7 ? '' : 'Turn the ignition on, engine off';
    }

    /** every unit that answers: [{ addr, codes: [{ code, status }], refused }] */
    scan(onUnit) {
        return this.only(async () => {
            const d = await this.open(), ask = [0x02, MASK];
            const replies = await d.functional(0x19, ask, { onReply: (a, n) => onUnit && onUnit(a, n) });
            const out = [];
            replies.forEach((uds, addr) => { const p = parseDtcReply(uds, ask); out.push({ addr, codes: p.dtcs, refused: !p.ok }); });
            return out.sort((a, b) => a.addr - b.addr);
        });
    }

    /** what the unit kept with one code: [{ record, did, data: 'hex' }]; null: it did not say */
    kept(addr, code) {
        return this.only(async () => {
            const d = await this.open(), c = bytes(code), out = [];
            const mine = (sub) => (u) => (u[0] === 0x59 && u[1] === sub) || (u[0] === 0x7F && u[1] === 0x19);
            const list = await d.physical(addr, 0x19, [0x03], 3000, mine(0x03));
            if (!list || list[0] !== 0x59) return null;
            for (let i = 2; i + 4 <= list.length && out.length < 4; i += 4) {
                if (c.some((b, k) => list[i + k] !== b)) continue;
                const r = await d.physical(addr, 0x19, [0x04].concat(c, [list[i + 3]]), 3000, mine(0x04));
                if (r && r[0] === 0x59 && r.length >= 10) out.push({ record: r[6], did: r[8] << 8 | r[9], data: Buffer.from(r.slice(10)).toString('hex').toUpperCase() });
            }
            return out;
        });
    }

    /** clears one unit and reads it again: what is left there, [{ code, status }] */
    clear(addr) {
        return this.only(async () => {
            const no = this.notReady(); if (no) throw new Error(no);
            const d = await this.open(), late = this.notReady(); if (late) throw new Error(late);
            const r = await d.physical(addr, 0x14, [0xFF, 0xFF, 0xFF], 8000, (u) => u[0] === 0x54 || (u[0] === 0x7F && u[1] === 0x14));
            if (!r) throw new Error('No answer. Scan again to see what is left');
            if (r[0] !== 0x54) throw new Error(why(r));
            const ask = [0x02, MASK], p = parseDtcReply(await d.physical(addr, 0x19, ask, 5000, (u) => (u[0] === 0x59 && u[1] === 0x02) || (u[0] === 0x7F && u[1] === 0x19)), ask);
            if (!p.ok) throw new Error('Cleared, but the unit did not answer after it. Scan again');
            return p.dtcs;
        });
    }
}
module.exports = { Scanner };
