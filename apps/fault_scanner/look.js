'use strict';
/**
 * look.js - the one style of all our apps (/design/app-design-guide.md), 1440 x 382: a main view, a 460 wide panel of
 * rows beside it, and the menu at the driver's edge. Full screen puts the panel away: its room goes to the main view. Pages say what is in them; everything about how it looks is here.
 */
const PW = 460, MW = 142, CW = 838, H = 382, W = CW + PW + MW, ROW = 40, TOP = 40;
const TEXT = '#ffffff', DIM = '#a9c4d6', HEAD = '#22a2f2', LINE = '#2b516f', HLINE = '#156cb8', FIELD = '#011e2e', RED = '#e2200f', OFF = '#718899', GO = '#00dd00', WARN = '#ffd200', CRIT = '#ff0000';
const hex2 = (v) => ('0' + Math.round(v).toString(16)).slice(-2);
const part = (f, a, b) => '#' + [1, 3, 5].map((i) => { const x = parseInt(a.substr(i, 2), 16); return hex2(x + (parseInt(b.substr(i, 2), 16) - x) * f); }).join('');
const LIT = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => { const f = i / 8, m = 0.65; return f < m ? part(f / m, '#1a70bf', '#0d3f68') : part((f - m) / (1 - m), '#0d3f68', '#0b3757'); });
const bow = (x, y, r, a0, a1) => { const o = []; for (let i = 0; i <= 18; i++) { const a = (a0 + (a1 - a0) * i / 18) * Math.PI / 180; o.push([x + r * Math.cos(a), y + r * Math.sin(a)]); } return o; };
const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + (h || w)], [x, y + (h || w)], [x, y]];
/* line icons in a 28 unit box */
const ICON = {
    faults: [[[14, 4], [25, 23], [3, 23], [14, 4]], [[14, 11], [14, 17]], [[14, 19.6], [14, 20.6]]],
    cc: [bow(14, 14, 11, 0, 360), [[14, 12], [14, 20]], [[14, 8], [14, 8.8]]],
    service: [[[18, 4], [14, 5.8], [12, 9], [12, 12], [4, 20], [7, 23], [15, 15], [19, 14.6], [22, 12], [23, 8], [19, 10], [16, 7], [18, 4]]],
    options: [[[3, 8], [11, 8]], [[17, 8], [25, 8]], [[3, 20], [7, 20]], [[13, 20], [25, 20]], box(11, 5, 6), box(7, 17, 6)],
};

class Look {
    /** menu: [[key, name]], open(key) */
    constructor(menu, open) { this.menu = menu; this.openPage = open; this.lhd = false; this.full = false; this.reset(); }
    reset() { this.main = { y: 0, max: 0 }; this.side = { y: 0, max: 0 }; }
    begin(cv, page) {
        const l = this.lhd;
        this.cv = cv; this.cw = this.full ? CW + PW : CW; this.mx = l ? W - this.cw : 0; this.px = l ? MW : CW; this.main.max = this.side.max = 0;
        const x = this.px, dark = [[0, '#060c13'], [0.45, '#091018'], [1, '#060b12']];
        cv.gradientRect(0, 0, W, H, dark);
        if (!this.full) cv.gradientRect(x, 0, PW, H, [[0, '#062c43'], [0.38, '#06283e'], [0.78, '#052033'], [1, '#041b2c']]);
        if (!this.full) cv.quad([[x, 0], [x + 231, 0], [x + 10.4, H], [x, H]], '#02111d8c');
        const mx = l ? 0 : CW + PW, h = H / this.menu.length;
        this.menu.forEach((m, i) => {
            const c = page === m[0] ? HEAD : TEXT, y = i * h;
            ICON[m[0]].forEach((p) => cv.polyline(p.map((q) => [mx + MW / 2 - 14 + q[0], y + 11 + q[1]]), 1.8, c));
            this.t(m[1], mx + MW / 2, y + 59, 16, c, { align: 'center' });
            this.tap(mx, y, MW, h, 'menu-' + m[0], () => { if (page === m[0]) this.full = !this.full; else { this.full = false; this.openPage(m[0]); } });
        });
    }
    /** rows of any height down the main view from top, scrolling: draw(i, y) -> { key, run } to make the row a button */
    rows(n, top, h, draw) {
        const s = this.main, vis = H - 4 - top, cv = this.cv;
        s.max = Math.max(0, n * h - vis); s.y = Math.max(0, Math.min(s.max, s.y));
        cv.clip(this.mx, top, this.cw, vis);
        for (let i = 0; i < n; i++) {
            const y = top + i * h - s.y;
            if (y + h <= top || y >= top + vis) continue;
            const t = draw(i, y), a = Math.max(top, y), b = Math.min(top + vis, y + h);
            if (t && b - a > 12) this.tap(this.mx + (this.full || !this.lhd ? 30 : 44), a, this.cw - (this.full ? 60 : 74), b - a, t.key, t.run);   // (clear of the red arrow)
        }
        cv.noclip();
        if (s.max) this.bar(s, this.mx + this.cw - 9, top, vis, n * h);
    }
    /** a question over the main view: { title, text, yes }, done(true | false) */
    popup(p, done) {
        const w = 580, h = 186, x = this.mx + (this.cw - w) / 2, y = 82, cv = this.cv, bw = (w - 54) / 2, by = y + h - 64;
        cv.fillRect(this.mx, 0, this.cw, H, '#000000a0');
        cv.fillRect(x, y, w, h, '#052337'); cv.strokeRoundRect(x, y, w, h, 0, 1, LINE); cv.fillRect(x, y, w, 2, HEAD);
        this.fit(p.title, x + 22, y + 38, 22, TEXT, w - 44); this.wrap(p.text, x + 22, y + 68, 18, '#c6d8e4', w - 44, 24, 2);
        cv.fillRect(x + 22, by + 45, bw, 1, LINE); this.t('Cancel', x + 22 + bw / 2, by + 29, 18, TEXT, { align: 'center' });
        this.lit(x + 32 + bw, by, bw, 46, 14); this.t(p.yes, x + 32 + bw * 1.5, by + 29, 18, TEXT, { align: 'center' });
        this.quiet = false;
        this.tap(x + 22, by, bw, 46, 'pop-no', () => done(false)); this.tap(x + 32 + bw, by, bw, 46, 'pop-yes', () => done(true));
    }
    /** a tap on the main view, where nothing else is: puts the panel away, or brings it back (the menu does the same) */
    flip() { this.cv.target(this.mx, 0, this.cw, H, () => { this.full = !this.full; }, 'main', 0); }
    /** the red arrow at the main view's edge beside an open panel: puts the panel away. Nothing takes its place in full screen */
    hide() {
        if (this.full) return;
        const d = this.lhd ? -1 : 1, x = this.lhd ? this.mx + 22 : this.mx + this.cw - 22, y = H / 2;
        this.cv.polyline([[x - 4 * d, y - 9], [x + 4 * d, y], [x - 4 * d, y + 9]], 2.6, RED);
        if (!this.quiet) this.cv.target(x - 22, 0, 44, H, () => { this.full = true; }, 'hide', 1);
    }
    /** after the page: which list the scroll bar of the controller belongs to */
    end() { const s = this.main.max ? this.main : this.side; if (s.max) this.cv.scroll = { y: TOP, bar: s.bar }; }
    tap(x, y, w, h, key, run) { if (!this.quiet) this.cv.target(x, y, w, h, run, key, 2); }
    t(s, x, y, size, c, o) { return this.cv.text(String(s), x, y, size, c, Object.assign({ literal: true }, o)); }
    wide(s, size) { return this.cv.textWidth(String(s), size, { literal: true }); }
    cut(s, size, w) {
        s = String(s);
        if (this.wide(s, size) <= w) return s;
        let a = 0, b = s.length;
        while (a < b) { const m = (a + b + 1) >> 1; if (this.wide(s.slice(0, m) + '...', size) > w) b = m - 1; else a = m; }
        return s.slice(0, a).replace(/[\s,.]+$/, '') + '...';
    }
    fit(s, x, y, size, c, w, o) { return this.t(this.cut(s, size, w), x, y, size, c, o); }
    wrap(s, x, y, size, c, w, lh, max) {
        let l = '', n = 1;
        const put = (v) => { if (n <= (max || 99)) { this.fit(v, x, y, size, c, w); y += lh; } n++; };
        String(s).split(' ').forEach((k) => { const v = l ? l + ' ' + k : k; if (l && this.wide(v, size) > w) { put(l); l = k; } else l = v; });
        if (l) put(l);
        return y;
    }
    chev(x, y, k, c, w, d) { d = d || 1; this.cv.polyline([[x - 2 * k * d, y - 4.5 * k], [x + 2 * k * d, y], [x - 2 * k * d, y + 4.5 * k]], w, c); }
    lit(x, y, w, h, s) { this.cv.rampRect(x, y, w - s, h, 0, LIT, x, w); this.cv.fill([[x + w - s, y], [x + w, y], [x + w - s, y + h]], LIT[8]); }
    bar(s, x, top, vis, all) {
        const bh = Math.max(40, vis * vis / all); s.bar = { x, y: top + (vis - bh) * s.y / s.max, w: 3, h: bh };
        this.cv.fillRect(x, top, 3, vis, '#5c6f7d60'); this.cv.fillRect(x, s.bar.y, 3, bh, TEXT);
    }

    /* ---------- the panel ---------- */
    /** parts: the menu's name, then the pages below it; back: the red arrow */
    head(parts, back) {
        if (this.full) return;
        const x = this.px; let tx = x + 30;
        this.cv.fillRect(x + 15, 39, PW - 30, 1, HLINE);
        if (back) { this.chev(x + 37, 20, 2, RED, 2.6, -1); tx = x + 59; this.tap(x + 15, 0, 60, 39, 'back', back); }
        parts.forEach((p, i) => { if (i) { this.chev(tx + 13, 20.5, 0.85, HEAD, 1.5); tx += 26; } tx += this.fit(p, tx, 26.5, 18, HEAD, x + PW - 20 - tx); });
    }
    /** rows: { key, label, about, note, more, box, on, lit, off, run }; hint: a sentence under them */
    list(rows, hint, from) {
        if (this.full) { this.side.max = 0; return 0; }
        const cv = this.cv, x = this.px, s = this.side, top = from || TOP, vis = H - 4 - top - (hint ? 62 : 0), all = rows.length * 60;
        s.max = Math.max(0, all - vis); s.y = Math.max(0, Math.min(s.max, s.y));
        cv.clip(x, top, PW, vis);
        rows.forEach((r, i) => {
            const y = top + i * 60 - s.y;
            if (y + 60 <= top || y >= top + vis) return;
            if (r.lit) this.lit(x, y, PW, 60, 28); else cv.fillRect(x + 15, y + 59, PW - 30, 1, LINE);
            let tx = x + 30;
            if (r.box) {
                const by = y + 21, c = r.off ? OFF : '#d5dee5';
                cv.strokeRoundRect(tx + 2, by + 2, 16, 16, 0, 2, '#00000080'); cv.strokeRoundRect(tx + 1, by + 1, 16, 16, 0, 2, c);
                if (r.on) cv.polyline([[tx + 3.5, by + 6.5], [tx + 8, by + 11], [tx + 18.5, by - 1.5]], 2.6, TEXT);
                tx += 32;
            }
            const nw = (r.note ? this.wide(r.note, 16) + 10 : 0) + (r.more ? 20 : 0), w = x + PW - 36 - tx - nw;
            this.fit(r.label, tx, y + (r.about ? 26.5 : 36.5), 19, r.off ? OFF : TEXT, w);
            if (r.about) this.fit(r.about, tx, y + 47, 16, r.warn ? WARN : DIM, w);
            if (r.more) this.chev(x + PW - 40, y + 30, 0.85, DIM, 1.5);
            if (r.note) this.t(r.note, x + PW - 36 - (r.more ? 20 : 0), y + 35.5, 16, DIM, { align: 'right' });
            const a = Math.max(top, y), b = Math.min(top + vis, y + 60);
            if (r.run && !r.off && b - a > 12) this.tap(x, a, PW - 10, b - a, r.key, r.run);
        });
        cv.noclip();
        if (s.max) this.bar(s, x + PW - 7, top, vis, all);
        if (hint) this.wrap(hint, x + 30, top + vis + 22, 16, DIM, PW - 50, 20, 2);
        return top + all;
    }
    /** a name and its text under each other, down the panel from y; the next y */
    info(label, text, y, max) {
        const x = this.px + 30;
        this.t(label, x, y + 21, 16, DIM);
        const end = this.wrap(text, x, y + 44, 17, TEXT, PW - 60, 22, max) - 12;
        this.cv.fillRect(x - 15, end, PW - 30, 1, LINE);
        return end;
    }

    /* ---------- the main view ---------- */
    /** what it shows: big, then note at the right; f: 0..1 done, drawn on the line under it */
    title(big, note, f, c) {
        const x = this.mx + 30, w = this.cw - 60, bw = this.fit(big, x, 26.5, 18, TEXT, w * 0.7);
        if (note) this.fit(note, x + w, 26.5, 16, c || DIM, w - bw - 24, { align: 'right' });
        this.cv.fillRect(x - 15, 39, w + 30, 1, HLINE);
        if (f > 0) this.cv.fillRect(x - 15, 38, (w + 30) * Math.min(1, f), 3, TEXT);
    }
    /** items under each other, scrolling: draw(item, y, i) with cell() and dot(); o: { from, to, tap(it) -> { key, run }, lit(it) } */
    table(items, draw, o) {
        o = o || {};
        const cv = this.cv, x = this.mx, s = o.still ? { y: 0, max: 0 } : this.main, top = o.from || TOP, vis = (o.to || H - 4) - top, all = items.length * ROW;
        s.max = o.still ? 0 : Math.max(0, all - vis); s.y = Math.max(0, Math.min(s.max, s.y));
        cv.clip(x, top, this.cw, vis);
        items.forEach((it, i) => {
            const y = top + i * ROW - s.y;
            if (y + ROW <= top || y >= top + vis) return;
            if (o.lit && o.lit(it)) this.lit(x + 15, y, this.cw - 30, ROW, 20); else cv.fillRect(x + 15, y + ROW - 1, this.cw - 30, 1, LINE);
            this.ry = y; draw(it, i);
            const t = o.tap && o.tap(it), a = Math.max(top, y), b = Math.min(top + vis, y + ROW);
            if (t && b - a > 12) this.tap(x + 15, a, this.cw - 30, b - a, t.key, t.run);
        });
        cv.noclip();
        if (s.max) this.bar(s, x + this.cw - 9, top, vis, all);
    }
    /** text in the row being drawn, from a to at most b (counted from the main view's left edge) */
    cell(s, a, b, c, right) { const y = this.ry + 26; if (right) this.fit(s, this.mx + b, y, 16, c || DIM, b - a, { align: 'right' }); else this.fit(s, this.mx + a, y, c && c !== DIM ? 17 : 16, c || DIM, b - a); }
    dot(c) { this.cv.fillRect(this.mx + 30, this.ry + 15, 10, 10, c); }
    /** a few sentences where a table would be */
    say(lines) { let y = 76; lines.forEach((s, i) => { y = this.wrap(s, this.mx + 30, y, 18, i ? DIM : TEXT, this.cw - 60, 25) + 9; }); }
    /** a short message over the foot of the main view */
    toast(s) { const y = H - 50, x = this.mx + 15; this.cv.fillRect(x, y, this.cw - 30, 42, FIELD); this.cv.strokeRoundRect(x + 0.5, y + 0.5, this.cw - 31, 41, 0, 1, HLINE); this.fit(s, x + 15, y + 27, 18, TEXT, this.cw - 60); }

    /** a finger scrolls the list under it; the controller the panel's first, then the main view's */
    down(x) { this.fingerAt = Date.now(); this.finger = !this.full && x >= this.px && x < this.px + PW ? this.side : this.main; }
    scroll(dy) {
        const by = (s) => { const y = Math.max(0, Math.min(s.max, s.y + dy)), moved = y !== s.y; s.y = y; return moved; };
        if (this.finger && Date.now() - this.fingerAt < 1200) { this.fingerAt = Date.now(); return by(this.finger); }      // (the controller has no finger down before it)
        return by(this.side) || by(this.main);
    }
}
module.exports = { Look, W, H, CW, PW, TOP, ROW, TEXT, DIM, HEAD, LINE, HLINE, FIELD, OFF, GO, WARN, CRIT };
