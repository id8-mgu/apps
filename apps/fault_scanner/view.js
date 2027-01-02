'use strict';
/** view.js - the pages: what the list and the main view show, from the state in main.js. The menu itself is kit/menu.js, the same in all our apps */
const { Menu, C } = require('./kit/menu'), { statusInfo } = require('./kit/diag'), { explain, unitName } = require('./codes'), { found } = require('./history');
const TEXT = C.text, DIM = C.dim, HEAD = C.head, LINE = C.line, WARN = C.warn;
const bow = (x, y, r, a0, a1) => { const o = []; for (let i = 0; i <= 18; i++) { const a = (a0 + (a1 - a0) * i / 18) * Math.PI / 180; o.push([x + r * Math.cos(a), y + r * Math.sin(a)]); } return o; };
const box = (x, y, w) => [[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]];
/* the far menu, its icons as lines in a 28 unit box */
const MENU = [
    { key: 'faults', name: 'Faults', oem: ['Warning'], icon: [[[14, 4], [25, 23], [3, 23], [14, 4]], [[14, 11], [14, 17]], [[14, 19.6], [14, 20.6]]] },
    { key: 'cc', name: 'Check Control', oem: ['ConditionCheck', 'VehicleStatus'], icon: [bow(14, 14, 11, 0, 360), [[14, 12], [14, 20]], [[14, 8], [14, 8.8]]] },
    { key: 'service', name: 'Service', oem: ['CCMScrewWrench', 'ServiceHistory'], icon: [[[18, 4], [14, 5.8], [12, 9], [12, 12], [4, 20], [7, 23], [15, 15], [19, 14.6], [22, 12], [23, 8], [19, 10], [16, 7], [18, 4]]] },
    { key: 'options', name: 'Options', oem: ['Settings', 'MyVehicleSettings'], icon: [[[3, 8], [11, 8]], [[17, 8], [25, 8]], [[3, 20], [7, 20]], [[13, 20], [25, 20]], box(11, 5, 6), box(7, 17, 6)] },
];
const count = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const STATE = { ACTIVE: 'Active', 'WARNING LAMP': 'Active, warning light on', PENDING: 'Seen once, not confirmed', STORED: 'Stored', HISTORY: 'Old' };
const active = (k) => !!(k.status & 0x81);
const stateOf = (k) => STATE[statusInfo(k.status).label];
const BITS = [[0x01, 'Failing now'], [0x02, 'Failed this drive'], [0x08, 'Confirmed'], [0x80, 'Asks for a warning light']];
const tint = (c) => (c === 'RED' ? C.crit : c === 'YELLOW' || c === 'ORANGE' ? WARN : HEAD);
const two = (v) => ('0' + v).slice(-2);
const when = (t) => { const d = new Date(t); return (d.toDateString() === new Date().toDateString() ? 'today' : d.getDate() + '/' + two(d.getMonth() + 1) + (d.getFullYear() === new Date().getFullYear() ? '' : '/' + two(d.getFullYear() % 100))) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes()); };
const NOTHING = { none: 'None', refused: 'Not given', silent: 'No answer' };      // (why there are no kept values, from scan.js)
const MARK = { new: 'New', back: 'Back' };
const many = (l) => l.filter(Boolean).join(', ');
const HEX = 20;             // how much of a kept value fits on one row

class View {
    /** m: the state and what can be done, from main.js */
    constructor(m, reports) {
        this.m = m; this.reports = reports && reports.url ? reports : null;      // (the kit's switch for error and usage reports)
        this.menu = new Menu({ items: MENU, page: (key) => this.page(key), side: { get: () => m.opts.menuRight, set: (v) => m.set('menuRight', v) } });
        this.seen = '';
    }
    faulty() { return this.m.scan ? this.m.scan.units.filter((u) => u.codes.length) : []; }
    /** old: from a saved scan, so without a word about now */
    words(u, k, old) { return explain(u.addr, k.code, u.type, old ? null : k.status); }
    /** '2 new, 1 back, 1 gone' in a scan, or in one unit of it; '' when nothing changed */
    changed(s, unit) {
        const l = (unit ? [unit] : s.units).reduce((o, u) => o.concat(u.was || u.codes), []), n = (w) => l.filter((k) => k.mark === w).length, g = s.gone.filter((k) => !unit || k.addr === unit.addr).length;
        return many([n('new') && n('new') + ' new', n('back') && n('back') + ' back', g && g + ' gone']);
    }
    all() { return this.faulty().reduce((l, u) => l.concat(u.codes.map((k) => ({ u, k }))), []); }

    /* ---------- the main view ---------- */
    /** entries under each other from top, scrolling: draw(i, y) -> { key, run } to make one a button. at: the entry the lit row is about; the knob brings it into view. part: { x, w } when they take only a part of the main view */
    entries(n, top, h, draw, at, part) {
        const l = this.menu, s = l.main, vis = 374 - top, cv = l.cv, now = l.key + ' ' + l.foc;
        if (l.knob && !l.full && at >= 0 && now !== this.seen) s.y = at * h < s.y ? at * h : Math.max(s.y, (at + 1) * h - vis);
        this.seen = now;
        if (!part) { l.table({ n, h, top, draw }); return; }
        s.max = Math.max(0, n * h - vis); s.y = Math.max(0, Math.min(s.max, s.y));
        cv.clip(part.x, top, part.w, vis);
        for (let i = Math.floor(s.y / h); i < n && top + i * h - s.y < top + vis; i++) {
            const y = top + i * h - s.y, t = draw(i, y), a = Math.max(top, y), b = Math.min(top + vis, y + h);
            cv.fillRect(part.x, y + h - 1, part.w, 1, LINE);
            if (t && b - a > 12) l.tap(part.x, a, part.w, b - a, t.key, t.run);
        }
        cv.noclip();
        if (s.max) { const bh = Math.max(40, vis * vis / (n * h)), bx = l.mx + l.cw - 11; cv.fillRect(bx, top, 3, vis, C.thumb); cv.fillRect(bx, top + (vis - bh) * s.y / s.max, 3, bh, TEXT); }
    }
    drawFaults(unit) {
        const l = this.menu, cv = l.cv, m = this.m, x = l.x0, codes = unit ? unit.codes.map((k) => ({ u: unit, k })) : this.all(), n = codes.length, busy = m.work === 'scan' && !unit, units = m.scan ? m.scan.units.length : 0;
        const big = busy ? m.seen : m.scan ? n : null, left = 260;
        l.fit(busy ? 'Scanning' : unit ? unitName(unit.addr) : 'Fault codes', x, 44, 18, HEAD, left);
        l.t(big === null ? '--' : big, x, 146, 110, busy || big === null ? TEXT : n ? WARN : C.go);
        l.fit(busy ? 'units have answered' : !m.scan ? 'Not scanned yet' : unit ? (n === 1 ? 'code in this unit' : 'codes in this unit') : n ? (n === 1 ? 'code in ' : 'codes in ') + this.faulty().length + ' of ' + units + ' units' : 'No codes in ' + count(units, 'unit', 'units'), x, 180, 18, TEXT, left);
        let y = l.wrap(m.msg || (busy ? 'Keep the ignition on' : m.scan ? 'Last scan ' + when(m.scan.at) : 'Turn the ignition on, then scan'), x, 208, 16, m.msg && m.msg !== m.done ? WARN : DIM, left, 21, 4);
        if (m.scan && !busy && !m.msg) {
            const c = this.changed(m.scan, unit), q = m.scan.quiet.length;
            y = l.wrap(m.scan.prev === null ? 'The next scan shows what has changed' : (c ? 'Since ' : 'No change since ') + when(m.scan.prev) + (c ? ': ' + c : ''), x, y + 4, 16, c ? TEXT : DIM, left, 21, 2);
            if (q && !unit) l.wrap(count(q, 'unit', 'units') + ' with codes did not answer this time', x, y + 4, 16, WARN, left, 21, 2);
        }
        const gone = m.scan && !busy ? m.scan.gone.filter((k) => !unit || k.addr === unit.addr).map((k) => ({ u: { addr: k.addr, type: k.type }, k, state: 'gone' })) : [], list = codes.concat(gone);
        if (unit) { const no = m.notReady(); l.t('Clear these codes', x, 306, 16, DIM); l.wrap(no || 'They come back if the fault is still there', x, 329, 16, no ? WARN : TEXT, left, 21, 3); }
        const lx = x + left + 30, lw = l.w0 - left - 30, lit = l.rows[l.foc], about = lit && lit.r.shows;
        l.fit(unit ? 'Codes in ' + unitName(unit.addr) : 'All codes', lx, 38, 16, DIM, lw); cv.fillRect(lx, 47, lw, 1, C.strip);
        this.drawList(list, lx, lw, (q) => (q.state ? this.showOld(q, m.scan, 'faults') : this.show(q.u, q.k)), list.findIndex((q) => about && q.u === about.u && (!about.k || q.k === about.k)));
    }
    /** codes under each other, open(entry) when one is tapped. Entries as in history.js: with a state they are from a saved scan */
    drawList(list, lx, lw, open, at, past) {
        const l = this.menu, cv = l.cv;
        this.entries(list.length, 48, 66, (i, y) => {
            const { u, k, state } = list[i], e = this.words(u, k, state || past), on = !state && active(k), word = state === 'gone' ? 'Gone' : state ? 'Cleared' : on ? 'Active' : k.status & 0x08 ? 'Stored' : 'Pending';
            cv.fillRect(lx, y + 9, 6, 48, on ? WARN : C.off);
            l.fit(e.text, lx + 22, y + 29, 19, state ? DIM : TEXT, lw - 110); l.fit(k.code + ', ' + unitName(u.addr), lx + 22, y + 51, 16, DIM, lw - 110);
            const mark = state === 'gone' ? '' : MARK[k.mark];
            l.t(word, lx + lw, mark ? y + 29 : y + 39, 16, on ? WARN : DIM, { align: 'right' }); if (mark) l.t(mark, lx + lw, y + 51, 16, HEAD, { align: 'right' });
            return { key: (state || 'code') + '-' + u.addr + '-' + k.code, run: () => open(list[i]) };
        }, at, { x: lx, w: lw });
    }
    /** a saved scan: what it found, and what had gone */
    drawPast(s, only) {
        const l = this.menu, x = l.x0, left = 260, lx = x + left + 30, lw = l.w0 - left - 30; if (!s) return;
        const all = found(s), list = only ? all.filter((q) => q.state === 'gone') : all, n = only ? list.length : all.filter((q) => q.state !== 'gone').length, c = this.changed(s);
        l.fit(only ? 'Gone' : 'Scan of ' + when(s.at), x, 44, 18, HEAD, left); l.t(n, x, 146, 110, n && !only ? WARN : C.go);
        l.fit(only ? (n === 1 ? 'code is gone' : 'codes are gone') : (n === 1 ? 'code in ' : 'codes in ') + count(s.units.length, 'unit', 'units'), x, 180, 18, TEXT, left);
        let y = l.wrap(only ? 'Their units answered, and no longer report them' : s.prev === null ? 'The first saved scan' : c ? 'Since ' + when(s.prev) + ': ' + c : 'No change since ' + when(s.prev), x, 208, 16, DIM, left, 21, 3);
        if (s.quiet.length) l.wrap(count(s.quiet.length, 'unit', 'units') + ' with codes did not answer', x, y + 4, 16, WARN, left, 21, 2);
        l.fit(only ? 'Gone in the last scan' : 'All codes', lx, 38, 16, DIM, lw); l.cv.fillRect(lx, 47, lw, 1, C.strip);
        const lit = l.rows[l.foc], about = lit && lit.r.shows;
        this.drawList(list, lx, lw, (q) => this.showOld(q, s, 'past', only), list.findIndex((q) => about && q.k === about.k), true);
    }
    drawCode() {
        const l = this.menu, m = this.m, { unit, code, old } = m, e = this.words(unit, code, old), x = l.x0, w = l.w0;
        l.fit(code.code + ', ' + unitName(unit.addr), x, 44, 18, HEAD, w);
        let y = l.wrap(e.text, x, 88, 34, TEXT, w, 40, 2);
        l.t(!old ? stateOf(code) + (code.mark ? ', ' + (code.mark === 'new' ? 'new in this scan' : 'back after it was gone') : m.scan && code.since < m.scan.at ? ', first seen ' + when(code.since) : '') : old.state === 'gone' ? 'Gone in the scan of ' + when(old.at) : (old.state === 'cleared' ? 'Cleared after the scan of ' : stateOf(code) + ' in the scan of ') + when(old.at), x, y - 6, 16, !old && active(code) ? WARN : DIM);
        y = l.wrap(e.means, x, y + 34, 18, TEXT, w, 24, 4);
        l.t('What to do', x, y + 16, 16, DIM);
        l.wrap(old && old.state === 'gone' ? 'Nothing now. Look at it again if it comes back.' : e.todo, x, y + 42, 18, TEXT, w, 24, 3);
    }
    drawCheck() {
        const l = this.menu, cv = l.cv, list = this.m.data.messages, x = l.x0, w = l.w0;
        l.t(list === null ? 'Check Control' : count(list.length, 'message', 'messages'), x, 44, 18, HEAD);
        if (!list || !list.length) { l.t(list ? 'No messages' : 'Waiting for the car', x, 92, 30, TEXT); l.fit(list ? 'The instrument cluster shows no Check Control messages' : 'The instrument cluster has not answered yet', x, 120, 16, DIM, w); return; }
        this.entries(list.length, 58, 92, (i, y) => {
            const m = list[i], c = m.colour === 'RED' ? C.crit : m.colour === 'YELLOW' || m.colour === 'ORANGE' ? WARN : TEXT;
            cv.polyline([[x + 28, y + 24], [x + 53, y + 68], [x + 3, y + 68], [x + 28, y + 24]], 2.4, c); cv.polyline([[x + 28, y + 39], [x + 28, y + 54]], 2.6, c); cv.polyline([[x + 28, y + 59], [x + 28, y + 62]], 2.6, c);
            l.fit(m.name, x + 78, y + (m.about ? 42 : 56), 28, TEXT, w - 78);
            if (m.about) l.fit(m.about, x + 78, y + 68, 16, DIM, w - 78);
        }, l.foc);
    }
    drawService() {
        const l = this.menu, cv = l.cv, list = this.m.data.service, x = l.x0, w = l.w0;
        l.t('Service requirements', x, 44, 18, HEAD); cv.fillRect(x, 56, w, 1, C.strip);
        if (!list || !list.length) { l.t(list ? 'Nothing listed' : 'Waiting for the car', x, 104, 30, TEXT); return; }
        this.entries(list.length, 57, 60, (i, y) => {
            const s = list[i], bw = w - 230 - 270;
            l.fit(s.name, x, y + 36, 19, TEXT, 220);
            if (s.left !== null) l.meter(x + 230, y + 27, bw, 8, s.left / 100, tint(s.colour));
            l.fit(s.due, x + w, y + 36, 16, s.colour === 'RED' || s.colour === 'YELLOW' ? WARN : DIM, 255, { align: 'right' });
        }, l.foc);
    }

    /* ---------- the lists ---------- */
    show(u, k) { this.m.show(u, k); this.menu.open('code'); }
    /** an entry of a saved scan; from: the page that Back leads to */
    showOld(q, scan, from) { this.m.showOld(q.u, q.k, { state: q.state, at: scan.at, from }); this.menu.open('code'); }
    /** what the unit kept with the code, all of it, over as many rows as it takes */
    kept() {
        const d = this.m.detail, l = d && d.list;
        if (!l || !l.length) return [{ key: 'rec', label: 'Kept values', value: d ? (l === undefined ? 'Reading' : NOTHING[d.why]) : 'Waiting' }];
        return l.reduce((o, r) => {
            const parts = (r.data || '').match(new RegExp('.{1,' + HEX + '}', 'g')) || ['Empty'];
            return o.concat([{ head: r.did !== null ? 'Kept value ' + ('000' + r.did.toString(16).toUpperCase()).slice(-4) : r.record === 'all' ? 'Kept values' : 'Counters' }], parts.map((p, i) => ({ key: 'rec' + r.record + '-' + i, label: p })));
        }, []);
    }
    page(key) {
        const m = this.m, unit = m.unit, code = m.code;
        if (key === 'code' && unit && code) return { title: code.code, back: m.old ? m.old.from : 'unit', top: 'faults', main: () => this.drawCode(), rows: (m.old ? [{ key: 'since', label: 'First seen', value: when(code.since) }] : []).concat(m.old && m.old.state === 'gone' ? [] : BITS.map((b) => ({ key: 'bit' + b[0], label: b[1], value: code.status & b[0] ? 'Yes' : 'No' })), m.old ? [] : this.kept()) };
        if (key === 'scans') { const list = m.history.list; return { title: 'Past scans', back: 'faults', top: 'faults', main: () => this.drawPast(list[this.menu.foc]),
            rows: list.length ? list.map((s, i) => ({ key: 'scan' + i, label: when(s.at).replace(/^t/, 'T'), value: count(found(s).filter((q) => q.state !== 'gone').length, 'code', 'codes'), sub: s.prev === null ? 'First saved scan' : this.changed(s) || 'No change', run: () => { m.past = { scan: s, gone: false }; this.menu.open('past'); } })) : [{ key: 'none', label: 'No saved scans' }] }; }
        if (key === 'past' && m.past) { const { scan, gone } = m.past, list = found(scan).filter((q) => !gone || q.state === 'gone'); return { title: gone ? 'Gone' : when(scan.at), back: gone ? 'faults' : 'scans', top: 'faults', main: () => this.drawPast(scan, gone),
            rows: list.length ? list.map((q) => ({ key: 'p' + q.u.addr + '-' + q.k.code + (q.state || ''), label: q.k.code, value: this.words(q.u, q.k, true).text, mark: q.state === 'gone' && !gone ? 'Gone' : MARK[q.state ? '' : q.k.mark], shows: q, run: () => this.showOld(q, scan, 'past') })) : [{ key: 'none', label: 'No codes' }] }; }
        if (key === 'unit' && unit) return { title: unitName(unit.addr), back: 'faults', top: 'faults', main: () => this.drawFaults(unit),
            rows: unit.codes.map((k) => ({ key: 'k' + k.code, label: k.code, value: this.words(unit, k).text, mark: MARK[k.mark], shows: { u: unit, k }, run: () => this.show(unit, k) }))
                .concat([{ key: 'clear', label: m.work === 'clear' ? 'Clearing' : 'Clear these codes', off: !!m.notReady() || !!m.work, run: () => this.menu.ask({ title: 'Clear ' + count(unit.codes.length, 'code', 'codes') + ' in ' + unitName(unit.addr) + '?', text: 'Codes come back if the fault is still there. Keep the car parked with the engine off.', yes: 'Clear', run: () => m.clear(unit) }) }]) };
        if (key === 'cc') { const l = m.data.messages; return { main: () => this.drawCheck(), rows: l && l.length ? l.map((q, i) => ({ key: 'm' + i, label: q.name })) : [{ key: 'none', label: l ? 'No messages' : 'Waiting for the car' }] }; }
        if (key === 'service') { const l = m.data.service; return { main: () => this.drawService(), rows: l && l.length ? l.map((s, i) => ({ key: 's' + i, label: s.name, value: s.due, warn: s.colour === 'RED' || s.colour === 'YELLOW' })) : [{ key: 'none', label: l ? 'Nothing listed' : 'Waiting for the car' }] }; }
        if (key === 'options') { const rep = this.reports; return { rows: [{ key: 'scanOpen', label: 'Scan when opened', about: 'Reads all units when you open the app', box: true, on: m.opts.scanOpen, run: () => m.set('scanOpen', !m.opts.scanOpen) },
            rep && { key: 'reports', label: 'Share reports', about: 'Sends errors and usage, never who you are', box: true, on: rep.on, run: () => rep.set(!rep.on) },
            { key: 'wipe', label: 'Delete saved scans', value: m.history.list.length || undefined, about: 'Scans stay in the car. The app keeps the last 30', off: !m.history.list.length || !!m.work, run: () => this.menu.ask({ title: 'Delete all saved scans?', text: 'The fault codes in the car stay as they are.', yes: 'Delete', safe: true, run: () => m.wipe() }) }, this.menu.sideRow()] }; }
        const refused = m.scan ? m.scan.units.filter((u) => u.refused).length : 0;
        return { main: () => this.drawFaults(null), rows: [{ key: 'scan', label: m.work === 'scan' ? 'Scanning' : 'Scan all units', value: m.work === 'scan' ? count(m.seen, 'unit', 'units') : undefined, off: !!m.work, run: () => m.doScan() }]
            .concat(this.faulty().map((u) => ({ key: 'u' + u.addr, label: unitName(u.addr), value: count(u.codes.length, 'code', 'codes'), mark: u.codes.some((k) => k.mark === 'new') ? 'New' : u.codes.some((k) => k.mark) ? 'Back' : undefined, shows: { u }, run: () => { m.unit = u; m.code = m.detail = m.old = null; this.menu.open('unit'); } })))
            .concat(refused ? [{ key: 'refused', label: 'Not readable', value: count(refused, 'unit', 'units'), warn: true }] : [])
            .concat(m.scan ? m.scan.quiet.map((q) => ({ key: 'quiet' + q.addr, label: unitName(q.addr), value: q.refused ? 'not readable' : 'no answer', sub: 'Had ' + count(q.n, 'code', 'codes') + ' before', subWarn: true })) : [])
            .concat(m.scan && m.scan.gone.length ? [{ key: 'gone', label: 'Gone', value: count(m.scan.gone.length, 'code', 'codes'), run: () => { m.past = { scan: m.scan, gone: true }; this.menu.open('past'); } }] : [])
            .concat(m.scan ? [{ key: 'scans', label: 'Past scans', value: m.history.list.length, run: () => this.menu.open('scans') }] : []) };
    }
}
module.exports = { View, count };
