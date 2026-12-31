'use strict';
/**
 * errors.js - what went wrong in this app, kept in its data folder (app-errors.json) until it has been collected or sent.
 *
 * The same fault is kept once, with a count and its first and last time, and with the log lines just before it. The car's
 * VIN, network addresses and positions are taken out. A crash is written at once; anything else within two seconds.
 *
 *   const er = new Errors({ dir, app, version });
 *   er.line('INFO started');         // every log line: the last ones go with a fault
 *   er.note('ERROR', 'what failed'); // a fault
 */
const fs = require('fs');
const path = require('path');

const KEEP = 40, LINES = 15, LONG = 3000;

/** an IPv6 address has a digit in it nearly always; Name::name in the library's texts has none */
const V6 = /\b(?:(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:){1,6}(?::[0-9a-f]{1,4}){1,6})\b/gi;
const clean = (s) => String(s)
    .replace(/\b(?=[A-HJ-NPR-Z0-9]*\d)(?=[A-HJ-NPR-Z0-9]*[A-HJ-NPR-Z])[A-HJ-NPR-Z0-9]{17}\b/g, '(VIN)')
    .replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, '(address)')
    .replace(V6, (q) => (/\d/.test(q) ? '(address)' : q)).replace(/\b([0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/gi, '(address)')
    .replace(/-?\b\d{1,3}\.\d{4,}\b/g, '(number)');
/** the same fault, whatever the numbers in it */
const same = (s) => s.split('\n')[0].replace(/0x[0-9a-f]+/gi, '#').replace(/\d+/g, '#').slice(0, 200);

class Errors {
    constructor(o) {
        this.file = path.join(o.dir, 'app-errors.json'); this.app = o.app; this.version = o.version; this.now = o.now || Date.now;
        this.last = []; this.timer = null; this.crashed = false;
        let old = null;
        try { old = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (e) { /* none yet */ }
        this.list = old && Array.isArray(old.errors) ? old.errors.filter((e) => e && typeof e.key === 'string').slice(-KEEP) : [];
    }
    line(s) { this.last.push(clean(s).slice(0, 300)); if (this.last.length > LINES) this.last.shift(); }
    note(level, text) {
        const fatal = level === 'FATAL';
        text = clean(text).slice(0, LONG);
        // (a crash logs its reason, then its exit code: one fault)
        if (fatal && this.crashed && /^exit code/.test(text)) return;
        if (fatal) this.crashed = true;
        const key = this.version + ' ' + level + ' ' + same(text), at = new Date(this.now()).toISOString();
        let e = this.list.find((q) => q.key === key);
        if (e) {
            e.count++; e.last = at;
            // (set aside by reports.js: only what goes with this time may be sent)
            if (e.stale) { e.text = text; e.before = this.last.slice(); delete e.stale; }
        } else {
            e = { key, version: this.version, level, crash: fatal, text, count: 1, first: at, last: at, before: this.last.slice() };
            this.list.push(e);
            if (this.list.length > KEEP) this.list.shift();
        }
        if (fatal) this.write(); else if (!this.timer) { this.timer = setTimeout(() => this.write(), 2000); if (this.timer.unref) this.timer.unref(); }
    }
    write() {
        if (this.timer) { clearTimeout(this.timer); this.timer = null; }
        try {
            fs.writeFileSync(this.file + '.tmp', JSON.stringify({ app: this.app, version: this.version, saved: new Date(this.now()).toISOString(), errors: this.list }, null, 1));
            fs.renameSync(this.file + '.tmp', this.file);
        } catch (e) { /* data folder not writable (host preview) */ }
    }
}
module.exports = { Errors, clean };
