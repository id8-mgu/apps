'use strict';
/**
 * news.js - what is new in this version, shown once after an update (menu.js draws it).
 * The notes come from the app's news.json, newest first, through the build into app-spec.json:
 *   [{ "version": "0.10.0", "notes": ["New feature", "Fixed this bug"] }, ...]
 * What was shown is kept in news-seen.json. It is written before the notes are shown, and what cannot be written is not
 * shown: a full or broken disk must not bring them up at every start.
 */
const fs = require('fs'), path = require('path');

/** which version is newer: above 0 when a is */
function order(a, b) {
    const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; }
    return 0;
}

class News {
    /** o: { dir, version, notes, used: the app has run before, log } */
    constructor(o) {
        this.o = o; this.file = path.join(o.dir, 'news-seen.json');
        let seen = null; try { seen = JSON.parse(fs.readFileSync(this.file, 'utf8')).version; } catch (e) { /* none yet, or damaged */ }
        if (!/^\d+\.\d+\.\d+$/.test(seen)) seen = null;
        const all = (o.notes || []).filter((n) => order(n.version, o.version) <= 0);
        // without a kept version: a new install has no news, and an app that has run before gets this version's
        this.list = seen ? all.filter((n) => order(n.version, seen) > 0) : o.used ? all.filter((n) => n.version === o.version) : [];
        if (!this.list.length && seen !== o.version) this.keep();
    }
    keep() {
        try { fs.writeFileSync(this.file + '.tmp', JSON.stringify({ version: this.o.version })); fs.renameSync(this.file + '.tmp', this.file); return true; } catch (e) {
            if (this.o.log) this.o.log.warn('news: ' + (e && e.message || e)); return false;
        }
    }
    /** the notes to show now, once; null when there are none */
    take() { const l = this.list; this.list = []; return l.length && this.keep() ? l : null; }
}

module.exports = { News, order };
