'use strict';
/**
 * history.js - the saved scans, newest first, and what changed from one to the next.
 * A scan: { at, prev, units, gone, quiet }
 *   prev    when the scan before it was, or null for the first one
 *   units   as scan.js gives them; each code also has since (the scan that first found it) and mark ('new', 'back' or none).
 *           was: what the scan found, once codes of that unit were cleared after it
 *   gone    [{ addr, type, code, status, since }]  codes a unit no longer reports
 *   quiet   [{ addr, n, refused }]  units that had n codes and did not tell them this time. Nothing of theirs counts as gone
 * A unit is compared with the last scan in which it did tell its codes, which can be an older one than the last.
 * The scans stay in the app's own folder. Nothing in them is ever logged, because log lines can be part of a report.
 */
const KEEP = 30, FILE = 'scans.json', OLD = 'scan.json';      // OLD: the one scan that versions before 0.1.4 kept

const num = (v) => typeof v === 'number' && isFinite(v);
const time = (v) => num(v) && Math.abs(v) < 8e15;
const codeOk = (k) => k && /^[0-9A-F]{6}$/.test(k.code) && num(k.status);
const list = (v, ok) => (Array.isArray(v) ? v.filter((q) => q && ok(q)) : []);
/** a scan from the file without what this app could not draw; null: not a scan */
function tidy(s) {
    if (!s || !time(s.at) || !Array.isArray(s.units)) return null;
    const codes = (l) => list(l, codeOk).map((k) => ({ code: k.code, status: k.status, since: time(k.since) ? k.since : s.at, mark: k.mark === 'new' || k.mark === 'back' ? k.mark : undefined }));
    return { at: s.at, prev: time(s.prev) ? s.prev : null,
        units: list(s.units, (u) => num(u.addr)).map((u) => ({ addr: u.addr, codes: codes(u.codes), refused: !!u.refused, type: typeof u.type === 'string' ? u.type : undefined, was: Array.isArray(u.was) ? codes(u.was) : undefined })),
        gone: list(s.gone, (k) => num(k.addr) && codeOk(k)).map((k) => ({ addr: k.addr, type: k.type, code: k.code, status: k.status, since: time(k.since) ? k.since : s.at })),
        quiet: list(s.quiet, (q) => num(q.addr) && num(q.n)).map((q) => ({ addr: q.addr, n: q.n, refused: !!q.refused })) };
}

class History {
    /** o: { load(name), store(name, value), remove(name) } */
    constructor(o) {
        this.o = o;
        const l = o.load(FILE); this.list = Array.isArray(l) ? l.map(tidy).filter(Boolean).slice(0, KEEP) : [];
        if (this.list.length) return;
        const one = tidy(o.load(OLD)); if (one) { this.list = [one]; if (this.save()) o.remove(OLD); }
    }
    save() { return this.o.store(FILE, this.list); }
    get last() { return this.list[0] || null; }

    /** what a unit said the last time it told its codes */
    known(addr) { for (const s of this.list) { const u = s.units.filter((x) => x.addr === addr && !x.refused)[0]; if (u) return u; } return null; }
    had(addr, code) { return this.list.some((s) => s.units.some((u) => u.addr === addr && (u.was || u.codes).some((k) => k.code === code))); }

    /** keeps a new scan and says what changed in it */
    add(units, at) {
        const s = { at, prev: this.last ? this.last.at : null, units, gone: [], quiet: [] }, told = {};
        units.forEach((u) => {
            if (u.refused) return;
            told[u.addr] = true;
            const b = this.known(u.addr);
            u.codes.forEach((k) => {
                const o = b && b.codes.filter((x) => x.code === k.code)[0];
                k.since = o ? o.since : at;
                if (b && !o) k.mark = this.had(u.addr, k.code) ? 'back' : 'new';
            });
            if (b) b.codes.forEach((k) => { if (!u.codes.some((x) => x.code === k.code)) s.gone.push({ addr: u.addr, type: u.type || b.type, code: k.code, status: k.status, since: k.since }); });
        });
        const addrs = {}; this.list.forEach((q) => q.units.forEach((u) => { addrs[u.addr] = true; }));
        Object.keys(addrs).map(Number).sort((a, b) => a - b).forEach((a) => {
            if (told[a]) return;
            const b = this.known(a); if (b && b.codes.length) s.quiet.push({ addr: a, n: b.codes.length, refused: units.some((u) => u.addr === a) });
        });
        this.list.unshift(s); this.list.length = Math.min(KEEP, this.list.length); this.save();
        return s;
    }

    /** codes of a unit were cleared, left: what it still reports. The scan goes on saying what it found */
    cleared(u, left) {
        const found = u.codes;
        if (!u.was) u.was = found;
        u.codes = left.map((k) => { const o = found.filter((x) => x.code === k.code)[0]; return Object.assign({ since: Date.now() }, o && { since: o.since, mark: o.mark }, { code: k.code, status: k.status }); });
        this.save();
    }

    wipe() { this.list = []; this.o.remove(FILE); this.o.remove(OLD); }
}

/** everything one scan found, and what was gone in it: [{ u, k, state }], state: 'cleared', 'gone' or undefined */
function found(s) {
    const out = []; s.units.forEach((u) => (u.was || u.codes).forEach((k) => out.push({ u, k, state: u.was && !u.codes.some((x) => x.code === k.code) ? 'cleared' : undefined })));
    return out.concat(s.gone.map((k) => ({ u: { addr: k.addr, type: k.type }, k, state: 'gone' })));
}
module.exports = { History, found, KEEP };
