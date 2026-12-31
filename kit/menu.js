'use strict';
/**
 * menu.js - the one iDrive 8 menu for all our apps: the far menu, the list beside it and the main view. An app says what is
 * in them; how they look and what the knob and a finger do is decided here, and only here.
 *
 *   const menu = new Menu({ items: [{ key, name, icon }], page: (key) => page, side: { get(), set(right) } });
 *   menu.run(ctx);
 *
 * page:  { rows, title, back, top, main }
 *   title, back, top   for a page inside another: its name, the page the red arrow goes back to, the far menu's item it is under
 *   main(menu)         draws the main view from x0, w0 wide; without it the lit row's `about` is shown there
 *   fps                pictures a second for this page, where the app runs above 30 for a game and this page moves too
 *   press(), turn(d)   the knob is pressed or turned while the list is hidden. Without turn, or where that returns false, it then scrolls the main view (table, or main.max and main.y)
 *   own: { draw(menu), all, turn(d), press(), push(way), touch(phase, x, y), leave(key), still() }     in place of rows and main:
 *                      a screen of the app's own, such as a game. The list is away; the far menu stays unless `all`. It gets the
 *                      knob (push returns false for a way it has no use for, which can then go to the far menu: zone is 'menu' while
 *                      the knob is there) and the finger (touch returns true on phase 1 to follow it); leave(key): a far menu item was picked;
 *                      raw(v): each knob message as the car sends it, for a button that is held; null: the app went away, let go;
 *                      still(): true when there is nothing new to draw. A question from ask() still works over it
 * A push of the knob goes one step: far menu, list, main view (list hidden), the other way round with the menu on the right. An open
 *   drop-down closes first, and toward the far menu an inner page goes back first. The app closes only on a push to the left with
 *   nothing further left. On an own page push() has to return false for that.
 * row:   { key, label, value, about, off, warn, run, to }     value: shown after the name
 *   { box, on }        a tick box          { toggle, on }     a switch           { head: 'Name' }     a heading
 *   { choices: [{ key, label, on, run }] }                    a drop-down, open inside the list
 *   { v, lo, hi, step, set, mid, colours }                    a slider; mid: from the middle; colours(0..1): a colour strip
 *   { sub, subWarn, mark }                                    a second line under the name; a small mark at the end: 'New', or true for a dot
 *   { swatches: [{ key, colour, on, run }] }                  colour squares beside each other, the label over them if there is one
 *   lit: true          the row the page is about when neither knob nor finger has chosen one; the list opens with it in sight
 * To read, for a main view: about (what the lit row explains), drop (the key of the open drop-down), full (the list is hidden).
 * item: icon is our own drawing, lines in a 28 unit box. oem: ['Name', ...] are the head unit's own icons that would fit, the
 *   best first; the first one there is drawn instead, if a helper app has copied them to where apps may read (oemlook.js)
 * On the screen: ask({ title, text, yes, run, safe: true to light Cancel first }), say(text), open(key).
 *   type({ title, text, hint, max, yes, run(text) })     asks for a name, with a keyboard; hint: shown grey while it is empty, and
 *                                                        then run('') is called
 *   table({ n, h, top, x, w, lit(i), draw(i, y) })                  in main(): lines that scroll; draw may return { key, run } to be tapped
 */
const fs = require('fs'), fonts = require('./fonts'), themes = require('./themes'), oemlook = require('./oemlook');

const W = 1440, H = 382, MW = 144, PW = 504, CW = W - MW - PW;
const C = {
    text: '#ffffff', title: '#197fb2', head: '#22a2f2', dim: '#a9c4d6', off: '#718899', line: '#244662', strip: '#156cb8', field: '#011e2e',
    arrow: '#d70f00', go: '#00dd00', warn: '#ffd200', crit: '#ff0000', thumb: '#5c6f7d', grey: '#aeb5bf', on: '#26c2f1',
};
const mix = (a, b, f) => '#' + [1, 3, 5].map((i) => { const x = parseInt(a.substr(i, 2), 16); return ('0' + Math.round(x + (parseInt(b.substr(i, 2), 16) - x) * f).toString(16)).slice(-2); }).join('');
/** colours at even steps along [[place 0..1, colour] ...] */
const ramp = (stops, n) => Array.from({ length: n }, (_, i) => { const f = i / (n - 1); let k = 1; while (k < stops.length - 1 && f > stops[k][0]) k++; const a = stops[k - 1], b = stops[k]; return mix(a[1], b[1], Math.max(0, Math.min(1, (f - a[0]) / (b[0] - a[0])))); });
const LIT = ramp([[0, '#1670bd'], [0.25, '#125b99'], [0.5, '#0d4879'], [0.9, '#0b395c'], [1, '#0b395c']], 21), ITEM = ['#1670bd', '#1566ad'], SHADOW = ['#00000000', '#00000090'];
const PAGE = [[0, '#0b141d'], [0.5, '#0f1b29'], [1, '#0b141d']], PANEL = [[0, '#062c44'], [0.29, '#062a41'], [0.5, '#05273d'], [0.69, '#052337'], [0.95, '#041c2e'], [1, '#041c2e']];
const COLUMN = [[0, '#060b13'], [0.5, '#090f18'], [1, '#070c14']], COLUMN_ON = [[0, '#17426b'], [0.5, '#123859'], [1, '#0b2b47']];
/* the thin lines behind everything, our own drawing: level lines and 60 degree ones between them. So faint that they only just show, measured beside BMW's own page in the car */
const FAINT = '10';
const LINES = [
    [[36, 0], [64, 48], [0, 159]], [[64, 48], [194, 48], [222, 0]], [[64, 48], [257, 382]], [[194, 48], [129, 160]], [[5, 382], [69, 271], [193, 271], [257, 160], [377, 160], [505, 382]],
    [[249, 382], [436, 58]], [[402, 0], [494, 160], [621, 160], [713, 0]], [[621, 160], [685, 271]], [[503, 382], [567, 271], [797, 271]],
    [[769, 0], [990, 382]], [[733, 382], [954, 0]], [[926, 48], [990, 160], [926, 271]], [[990, 160], [1105, 160], [1198, 0]], [[1105, 160], [1233, 382]],
    [[1170, 48], [1363, 382]], [[1234, 160], [1311, 160], [1404, 0]], [[1298, 271], [1375, 271], [1440, 159]],
];
const up = (s) => String(s).toUpperCase(), NEWS = 8;       // NEWS: lines of what is new that fit
/* the keyboard: < deletes, + is yes, - is Cancel */
const KEYS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM<', ' -+'].map((q) => q.split('')), KEYW = { ' ': 290, '-': 160, '+': 160, '<': 90 };
const HEAD = 60, ROW = 60, TWO = 92, SLIDER = 109, SX = 75, SW = 350, EDGE = 8, TOAST = 8000;

/* ---------- the knob ---------- */
const PRESSED = { DREHGEBER_KURZ_GEDRUECKT: 1, DREHGEBER_LANG_GEDRUECKT: 2 };
const PUSHED = { OST_KURZ_GEDRUECKT: 'right', OST_LANG_GEDRUECKT: 'right', 4: 'right', 5: 'right', WEST_KURZ_GEDRUECKT: 'left', WEST_LANG_GEDRUECKT: 'left', 10: 'left', 11: 'left',
    NORD_KURZ_GEDRUECKT: 'up', NORD_LANG_GEDRUECKT: 'up', 1: 'up', 2: 'up', SUED_KURZ_GEDRUECKT: 'down', SUED_LANG_GEDRUECKT: 'down', 7: 'down', 8: 'down' };
/** a value comes as a number, a name, or { name, value } */
const plain = (v) => (v && typeof v === 'object' ? (v.name !== undefined ? v.name : v.value) : v);
const down = (v) => { const p = plain(v); return p === 1 || p === 2 || !!PRESSED[p]; };
/** the iDrive knob from the car's FrontCCU messages. o: { turn(steps, + to the right), press(), push(way) } */
class Knob {
    constructor(o) { this.o = o; this.last = null; }
    /** live: false while the app is not in front. The state is still followed, so that nothing old is acted on later */
    feed(v, live) {
        if (!v) return;
        const n = Number(plain(v.frontRotaryEncoderOperation)), was = this.last;
        const now = { n: isFinite(n) ? n : was ? was.n : NaN, down: down(v.frontRotaryEncoderPushButton), way: PUSHED[plain(v.frontRotaryEncoderDeflection)] || '' };
        this.last = now;
        if (!was || !live) return;                      // the first message only says where the knob is
        let d = ((now.n - was.n + 32768) & 0xffff) - 32768;
        if (!isFinite(now.n) || !isFinite(was.n) || Math.abs(d) > 64) d = 0;       // (a count that starts again)
        if (d) this.o.turn(d);
        if (now.down && !was.down) this.o.press();
        if (now.way && now.way !== was.way) this.o.push(now.way);
    }
}

/* ---------- the menu ---------- */
class Menu {
    /** o: { items, page(key), side: { get(), set(right) }, hide: false where the list must stay open } */
    constructor(o) {
        this.o = o; this.key = o.items[0].key; this.full = false; this.knob = false; this.pop = null; this.msg = null; this.rows = []; this.sliders = []; this.drag = null; this.glyphs = []; this.lines = LINES; this.colLines = LINES;
        this._fresh();
    }
    _fresh() { this.foc = -1; this.zone = 'list'; this.menuF = 0; this.drop = null; this.edit = false; this.side = { y: 0, max: 0 }; this.main = { y: 0, max: 0 }; }
    /** the far menu's side: left as BMW has it, or the right */
    get right() { return !!(this.o.side && this.o.side.get()); }
    get hides() { return this.o.hide !== false; }
    open(key) { this.key = key; this.full = false; this._fresh(); }
    ask(q) { this.pop = { q, f: q.safe ? 1 : 0, at: Date.now() }; }
    type(q) { this.pop = { q, keys: true, text: q.text || '', f: 10, at: Date.now() }; }
    /** the notes of an update, once: not over another question, in the middle of a game, or while the car moves */
    _update(news, title, moving, opened) {
        if (this.pop && this.pop.news && moving) this.pop = null;
        if (this.pop || moving || !this.pg || (this.pg.own && !opened)) return;
        if (news && news.list.length) this.newsLeft = news.take();
        if (this.newsLeft) this.pop = { q: { title }, news: this.newsLeft, f: 0, at: Date.now() };
    }
    say(text) { this.msg = { text, until: Date.now() + TOAST }; }
    /** the row that picks the side, for an app's Options */
    sideRow() { return { key: 'side', label: 'Menu side', about: 'Which side of the screen the menu is on', choices: [[false, 'Left'], [true, 'Right']].map((c) => ({ key: 'side' + c[1], label: c[1], on: this.right === c[0], run: () => this.o.side.set(c[0]) })) }; }

    /** the head unit's own icons and lines where a helper has put them; what is missing stays as we draw it */
    useLook(look, log) {
        if (!look) return;
        const icons = this.o.items.map((m) => look.icon(m.oem)), f = oemlook.iconFont(icons);
        if (f) { fonts.add('oemicons', [f]); this.glyphs = icons.map((g, i) => (g ? String.fromCharCode(0xe000 + i) : '')); }
        // (the pictures are 2 pixels a unit and start at the top of the screen, 38 units above us)
        const ours = (l) => l && l.length && l.map((q) => q.map((a) => [a[0] / 2, a[1] / 2 - 38])), page = ours(look.lines('id8_Background_Stage', 2880, 960)), col = ours(look.lines('id8_panel_selectionbar', 400, 960));
        if (page) this.lines = page; if (col) this.colLines = col;
        if (log) log.info('from the car: ' + icons.filter(Boolean).length + ' of ' + icons.length + ' icons' + (icons.every(Boolean) ? '' : ' (not ' + this.o.items.filter((m, i) => !icons[i]).map((m) => m.key).join(', ') + ')') + ', lines ' + (page ? 'yes' : 'no') + ', menu lines ' + (col ? 'yes' : 'no'));
    }

    /* ---------- drawing ---------- */
    draw(cv) {
        this.cv = cv;
        const pg = this.pg = this._read(), R = this.right, menuOn = this.menuOn = this.zone === 'menu' && !pg.back && !this.full && !(pg.own && pg.own.all), own = pg.own, all = !!(own && own.all);
        this.cw = all ? W : this.full || own ? CW + PW : CW; this.mx = R || all ? 0 : W - this.cw; this.px = R ? CW : MW; this.colX = R ? W - MW : 0; this.main.max = 0;
        cv.gradientRect(0, 0, W, H, PAGE); this._lines(this.lines, 0, 0);
        const s = this.mx; cv.quad([[s, 0], [s + 260, 0], [s + 40, H], [s, H]], '#02060ca6');
        this.quiet = !!this.pop;                       // (under a question nothing else can be pressed)
        if (own) own.draw(this); else if (pg.main) pg.main(this); else this._help();
        if (!this.full && !own) this._panel(); else { this.side.max = 0; this.sliders = []; }
        if (!all) this._column();
        if (!own) this._arrows();
        if (this.msg && Date.now() < this.msg.until) this._toast(this.msg.text); else this.msg = null;
        if (this.pop) this._popup();
        else if (this.hides && !own) cv.target(this.mx, 0, this.cw, H, () => this._hide(!this.full), 'main', 0);
        const l = this.main.max ? this.main : this.side; if (l.max) cv.scroll = { y: 0 };
    }
    /** the page, its rows as they are on the screen (a drop-down's choices among them) and which one is lit */
    _read() {
        const pg = this.o.page(this.key), out = []; let y = pg.back ? HEAD : 0;
        const add = (r, o) => { const e = Object.assign({ r, y }, o); y += e.h; out.push(e); };
        (pg.rows || []).filter(Boolean).forEach((r) => {
            if (r.head) { add(r, { h: HEAD, head: true }); return; }
            const open = !!r.choices && this.drop === r.key;
            add(r, { h: r.set ? SLIDER : r.swatches ? (r.label ? 116 : 76) : (r.choices && !open) || r.sub ? TWO : ROW, open });
            if (open) r.choices.forEach((c) => add(c, { h: ROW, choice: true, of: r }));
        });
        this.rows = out; this.all = y;
        if (this.foc < 0 || this.foc >= out.length || out[this.foc].head) {
            const fresh = this.foc < 0, i = this.foc < 0 ? out.findIndex((e) => e.r.lit) : -1;
            this.foc = i >= 0 ? i : Math.max(0, out.findIndex((e, k) => !e.head && k >= Math.min(this.foc, out.length - 1)));
            if (fresh && i > 0) this._show(i);
        }
        return pg;
    }
    _lines(list, x, w) { if (w) this.cv.clip(x, 0, w, H); list.forEach((l) => this.cv.polyline(list === this.colLines ? l.map((p) => [p[0] + x, p[1]]) : l, 1, C.strip + FAINT)); if (w) this.cv.noclip(); }
    get about() { const e = this.rows[this.foc]; return (e && (e.r.about || (e.of && e.of.about))) || ''; }
    _help() {
        const s = this.about;
        if (s) this.wrap(s, this.mx + this.cw / 2, 62, 22, C.dim, this.cw - 160, 30, 4, 'center');
    }
    _column() {
        const cv = this.cv, x = this.colX, list = this.o.items, on = this.menuOn, pg = this.pg;
        cv.gradientRect(x, 0, MW, H, on ? COLUMN_ON : COLUMN); this._lines(this.colLines, x, MW);
        if (pg.back && !this.full) { this._arrow(x + MW / 2, H / 2, -1); this.tap(x, 0, MW, H, 'back', () => this.open(pg.back)); return; }
        const h = Math.min(86, 366 / list.length), top = list.length > 4 ? 8 : 20, now = pg.top || this.key;
        list.forEach((m, i) => {
            const y = top + i * h, lit = on && i === this.menuF, c = m.key === now && !on ? C.head : C.text;
            if (lit) cv.rampRect(x, y, MW, h, 0, ITEM);
            const iy = y + h / 2 - 27;
            if (this.glyphs[i]) this.t(this.glyphs[i], x + MW / 2, iy + 34, 42, c, { font: 'oemicons', align: 'center' });
            else m.icon.forEach((p) => cv.polyline(p.map((q) => [x + MW / 2 - 13 + q[0] * 26 / 28, iy + q[1] * 26 / 28]), 1.6, c));
            this.fit(m.name, x + MW / 2, iy + 48, 18, c, MW - 8, { align: 'center' });
            this.tap(x, y, MW, h, 'menu-' + m.key, () => this._go(m.key));
        });
    }
    _go(key) { const own = this.pg.own; if (own) { if (own.leave) own.leave(key); if (this.key !== key) this.open(key); return; } if ((this.pg.top || this.key) !== key || this.pg.back) this.open(key); else if (this.hides) this._hide(!this.full); }
    _hide(full) { this.full = full && this.hides; this.zone = 'list'; this.edit = false; }
    _panel() {
        const cv = this.cv, x = this.px, s = this.side, on = !this.menuOn;
        cv.rampRect(this.right ? x - 12 : x + PW, 0, 12, H, 0, this.right ? SHADOW : SHADOW.slice().reverse());
        if (on) { cv.gradientRect(x, 0, PW, H, PANEL); cv.fill([[x, 0], [x + 222, 0], [x, H]], '#00000052'); }
        s.max = Math.max(0, this.all - H); s.y = Math.max(0, Math.min(s.max, s.y)); this.sliders = [];
        cv.clip(x, 0, PW, H);
        if (this.pg.back) this._heading(this.pg.title, -s.y);
        this.rows.forEach((e, i) => { const y = e.y - s.y; if (y + e.h > 0 && y < H) this._row(e, i, y, on && i === this.foc); });
        cv.noclip();
        if (s.max) { const bh = Math.max(40, 366 * H / this.all), bx = this.right ? x - 8 : x + PW + 5; cv.fillRect(bx, EDGE, 3, 366, C.thumb); cv.fillRect(bx, EDGE + (366 - bh) * s.y / s.max, 3, bh, C.text); }
    }
    _heading(s, y) { this.fit(up(s), this.px + 31, y + 39, 23, C.title, PW - 60); this.cv.fillRect(this.px + 15, y + HEAD - 1, PW - 30, 1, C.strip); }
    _row(e, i, y, lit) {
        const cv = this.cv, x = this.px, r = e.r;
        if (e.head) { this._heading(r.head, y); return; }
        if (lit) { cv.rampRect(x, y, 454, e.h, 0, LIT, x, 488); cv.fill([[x + 454, y], [x + 488, y], [x + 454, y + e.h]], LIT[20]); } else cv.fillRect(x + 15, y + e.h - 1, PW - 30, 1, C.line);
        const dead = r.off || !(r.run || r.to || r.choices || r.set || r.swatches), c = r.off ? C.off : e.choice && r.on ? C.head : C.text;
        let tx = x + 31, end = x + PW - 30;
        if (r.box) { this._tick(tx - 1, y + 21, r.on, r.off); tx += 40; }
        if (e.choice) { cv.arc(tx + 8.5, y + 30, 7.3, 9.2, 0, 360, C.text); if (r.on) cv.circle(tx + 8.5, y + 30, 5.4, C.text); tx += 40; }
        if (r.toggle) { this._switch(end - 32, y + 21, r.on, r.off); end -= 42; }
        if (r.mark) { if (r.mark === true) { cv.circle(end - 8, y + e.h / 2, 5, C.head); end -= 28; } else { const w = this.wide(r.mark, 18); this.t(r.mark, end - w, y + e.h / 2 + 6, 18, C.head); end -= w + 14; } }
        if (r.choices) { const t = [[-7, -3.5], [7, -3.5], [0, 3.5]], k = e.open ? -1 : 1; cv.fill(t.map((p) => [x + 464 + p[0], y + 30 + p[1] * k]), C.text); end = x + 446; }
        this.fit((r.label || '') + (r.value !== undefined && r.value !== '' ? ': ' + r.value : ''), tx, y + ((r.choices && !e.open) || r.sub ? 37 : 38), 24, r.warn ? C.warn : c, end - tx);
        if (r.choices && !e.open) { const now = r.choices.filter((q) => q.on)[0]; this.fit(now ? now.label : '', tx, y + 70, 22, C.head, end - tx); }
        else if (r.sub) this.fit(r.sub, tx, y + 70, 22, r.off ? C.off : r.subWarn ? C.warn : C.dim, end - tx);
        const a = Math.max(0, y), b = Math.min(H, y + e.h);
        if (r.swatches) this._swatches(e, i, y, lit); else if (r.set) this._slider(e, i, y, lit); else if (!dead && b - a > 12) this.tap(x, a, PW, b - a, e.choice ? r.key || e.of.key + '-' + i : r.key, () => this._pick(i));
    }
    _swatches(e, i, y, lit) {
        const cv = this.cv, l = e.r.swatches, w = Math.min(44, (PW - 62 - 8 * (l.length - 1)) / l.length), top = y + (e.r.label ? 56 : 16), a = Math.max(0, top - 4), b = Math.min(H, top + 48);
        l.forEach((q, k) => {
            const x = this.px + 31 + k * (w + 8); cv.fillRect(x, top, w, 44, q.colour);
            if (q.on) { cv.strokeRoundRect(x + 1, top + 1, w - 2, 42, 0, 2.4, C.text); cv.strokeRoundRect(x + 3.4, top + 3.4, w - 6.8, 37.2, 0, 1.4, '#000000a0'); }
            if (lit && this.edit && k === this.sw) cv.strokeRoundRect(x - 3.5, top - 3.5, w + 7, 51, 0, 2.4, C.on);
            if (b - a > 12 && !e.r.off) this.tap(x - 4, a, w + 8, b - a, q.key, () => { this._touched(i); q.run(); });
        });
    }
    _tick(x, y, on, off) {
        const cv = this.cv, c = off ? C.off : C.text;
        if (!on) { cv.strokeRoundRect(x + 1, y + 1, 15, 15, 0, 1.9, c); return; }
        cv.fillRect(x, y, 17, 17, c); cv.polyline([[x + 3.6, y + 7.4], [x + 8, y + 11.8], [x + 16.4, y + 1.6]], 2.4, '#0a2c44');
    }
    _switch(x, y, on, off) {
        const cv = this.cv, c = off ? C.off : on ? C.on : C.text;
        if (on) cv.roundRect(x, y, 32, 18, 9, c); else cv.strokeRoundRect(x + 1, y + 1, 30, 16, 8, 1.8, c);
        const kx = x + (on ? 22 : 10); if (on) cv.circle(kx, y + 9, 5.6, '#bfccd9'); cv.arc(kx, y + 9, 4.8, 6.4, 0, 360, on ? C.text : c);
    }
    _slider(e, i, y, lit) {
        const cv = this.cv, r = e.r, x0 = this.px + SX, base = y + 81, lo = r.lo || 0, st = r.step || 1, f = Math.max(0, Math.min(1, (r.v - lo) / (r.hi - lo))), steps = Math.round((r.hi - lo) / st) + 1;
        const n = r.colours ? 24 : r.mid ? Math.min(21, steps % 2 ? steps : steps + 1) : 12, w = SW / n, at = Math.round(f * (n - 1)), c = (n - 1) / 2;
        const piece = (k, h, from, col) => {
            const a = x0 + k * w, b = a + w - 1.6, d = (X, q) => X + (r.mid && X < x0 + SW / 2 ? -1 : 1) * q * 0.55;
            cv.quad([[d(a, h), base - h], [d(b, h), base - h], [d(b, from), base - from], [d(a, from), base - from]], col);
        };
        for (let k = 0; k < n; k++) {
            if (r.mid) { if (k === at) { piece(k, 9, 0, lit && at !== c ? C.arrow : '#dde4ea'); piece(k, 12, 9, C.text); } else piece(k, k === c ? 10 : 3, 0, C.grey); }
            else if (r.colours) piece(k, k === at ? 12 : 9, 0, k === at ? C.text : r.colours(k / (n - 1)));
            else piece(k, k > at ? 3 : 12, 0, k === at ? C.text : k > at || !lit ? '#8b98a2' : mix('#990000', '#d70f00', k / Math.max(1, at)));
        }
        const m = this.px + 37, p = this.px + 464, ec = lit && this.edit ? C.head : C.text;
        cv.fillRect(m - 9, y + 78, 18, 2.4, ec); cv.fillRect(p - 10, y + 78, 20, 2.4, ec); cv.fillRect(p - 1.2, y + 69.2, 2.4, 20, ec);
        const a = Math.max(0, y + 55), b = Math.min(H, y + e.h - 4), by = (d) => () => { this._touched(i); this._set(r, r.v + d * st); };
        if (b - a > 12 && !this.quiet) {
            this.tap(m - 24, a, 48, b - a, r.key + '-less', by(-1)); this.tap(p - 24, a, 48, b - a, r.key + '-more', by(1));
            this.sliders.push({ i, x: x0 - 8, y: a, w: SW + 16, h: b - a, set: (X) => this._set(r, lo + Math.max(0, Math.min(1, (X - x0) / SW)) * (r.hi - lo)) });
        }
    }
    _set(r, v) { const lo = r.lo || 0, st = r.step || 1; v = Math.max(lo, Math.min(r.hi, lo + Math.round((v - lo) / st) * st)); v = Math.round(v * 1e6) / 1e6; if (v !== r.v) r.set(v); }
    /** BMW's red arrow: d -1 points left, 1 right */
    _arrow(x, y, d) { this.cv.polyline([[x - 4.5 * d, y - 11.5], [x + 4.5 * d, y], [x - 4.5 * d, y + 11.5]], 2.6, C.arrow); }
    /** where the knob can go from here; none of these with a finger */
    _arrows() {
        if (!this.knob || this.full || this.pop) return;
        const d = this.right ? -1 : 1, edge = this.right ? this.px + PW : this.px, y = H / 2;       // d: from the far menu to the list
        if (this.menuOn) { this._arrow(edge + 14 * d, y, d); return; }
        if (!this.pg.back) this._arrow(edge - 13 * d, y, -d);
        if (this.hides) this._arrow(edge + (PW + 25) * d, y, d);
    }
    _toast(s) { const cv = this.cv, y = H - 52, x = this.mx + 15; cv.fillRect(x, y, this.cw - 30, 44, C.field); cv.fillRect(x, y, this.cw - 30, 1, C.strip); this.fit(s, x + 16, y + 30, 20, C.text, this.cw - 62); }
    /** what is new, after an update: a tap anywhere or a press closes it */
    _news() {
        const cv = this.cv, l = this.pop.news, x = this.mx + 60, w = this.cw - 120, out = [];
        l.forEach((v, i) => { if (i) out.push({ head: v.version }); v.notes.forEach((n) => this._cut(n, 20, w - 90, 2).forEach((s, k) => out.push({ s, dot: !k }))); });
        if (out.length > NEWS) { let n = NEWS - 1; while (n > 1 && (out[n - 1].head || !(out[n].dot || out[n].head))) n--; const more = out.slice(n).filter((q) => q.dot).length; out.length = n; out.push({ s: 'And ' + more + ' more', more: true }); }
        const h = 60 + 20 + out.length * 27 + 12 + 60 + 12, y = Math.max(4, Math.min(70, (H - h) / 2)), by = y + h - 72;
        cv.fillRect(this.mx, 0, this.cw, H, '#00000070'); cv.gradientRect(x, y, w, h, PANEL);
        this.fit(this.pop.q.title, x + 31, y + 39, 24, C.title, w - 62); cv.fillRect(x + 15, y + 59, w - 30, 1, C.strip);
        out.forEach((q, i) => {
            const ly = y + 93 + i * 27;
            if (q.head) { this.t(q.head, x + 31, ly, 18, C.head); return; }
            if (q.dot) cv.fillRect(x + 33, ly - 8, 9, 2, C.head);
            this.t(q.s, x + (q.more ? 31 : 54), ly, 20, q.more ? C.dim : C.text);
        });
        cv.rampRect(x, by, w - 50, 60, 0, LIT, x, w - 16); cv.fill([[x + w - 50, by], [x + w - 16, by], [x + w - 50, by + 60]], LIT[20]); this.t('OK', x + 31, by + 38, 24, C.text);
        this.quiet = false; this.tap(this.mx, 0, this.cw, H, 'news-ok', () => this._answer(true)); this.quiet = true;
    }
    _popup() {
        if (this.pop.news) { this._news(); return; }
        if (this.pop.keys) { this._keyboard(); return; }
        const cv = this.cv, q = this.pop.q, x = this.mx + 60, w = this.cw - 120, lines = this._cut(q.text, 20, w - 62, 4), h = 60 + 28 + lines.length * 27 + 120 + 12, y = Math.max(4, Math.min(70, (H - h) / 2));
        cv.fillRect(this.mx, 0, this.cw, H, '#00000070'); cv.gradientRect(x, y, w, h, PANEL);
        this.fit(q.title, x + 31, y + 39, 24, C.title, w - 62); cv.fillRect(x + 15, y + 59, w - 30, 1, C.strip);
        lines.forEach((s, i) => this.t(s, x + 31, y + 94 + i * 27, 20, C.text));
        const top = y + h - 132; this.quiet = false;
        [q.yes, 'Cancel'].forEach((s, i) => {
            const by = top + i * 60;
            if (i === this.pop.f) { cv.rampRect(x, by, w - 50, 60, 0, LIT, x, w - 16); cv.fill([[x + w - 50, by], [x + w - 16, by], [x + w - 50, by + 60]], LIT[20]); }
            this.fit(s, x + 31, by + 38, 24, C.text, w - 90); this.tap(x, by, w, 60, i ? 'pop-no' : 'pop-yes', () => this._answer(!i));
        });
        this.quiet = true;
    }
    _answer(yes) { const p = this.pop; this.pop = null; if (p && p.news) this.newsLeft = null; if (p && yes && p.q.run) p.q.run(p.keys ? p.text.trim() : undefined); }
    _keyboard() {
        const cv = this.cv, p = this.pop, q = p.q, w = 700, x = this.mx + (this.cw - w) / 2; let i = 0;
        cv.fillRect(this.mx, 0, this.cw, H, '#00000070'); cv.gradientRect(x, 0, w, H, PANEL);
        this.fit(q.title, x + 31, 34, 24, C.title, w - 62); cv.fillRect(x + 15, 48, w - 30, 1, C.strip);
        cv.fillRect(x + 31, 60, w - 62, 48, C.field); cv.fillRect(x + 31, 107, w - 62, 1, C.strip);
        const tw = p.text ? this.t(p.text, x + 44, 92, 24, C.text) : 0; if (!p.text && q.hint) this.fit(q.hint, x + 50, 92, 24, C.off, w - 100);
        if (Date.now() % 1000 < 550) cv.fillRect(x + 45 + tw, 71, 1.6, 26, C.text);
        this.quiet = false; p.at2 = [];
        KEYS.forEach((row, n) => {
            const ws = row.map((k) => KEYW[k] || 58), y = 118 + n * 52; let kx = x + (w - ws.reduce((a, b) => a + b + 5, -5)) / 2;
            row.forEach((k, m) => {
                const at = i++, b = ws[m], mid = kx + b / 2;
                if (at === p.f && this.knob) cv.rampRect(kx, y, b, 47, 0, ITEM); else cv.fillRect(kx, y, b, 47, '#0a2f49');
                if (k === '<') { const z = y + 23.5; cv.polyline([[mid - 14, z], [mid - 7, z - 8.5], [mid + 13, z - 8.5], [mid + 13, z + 8.5], [mid - 7, z + 8.5], [mid - 14, z]], 1.6, C.text); cv.polyline([[mid - 1, z - 4], [mid + 7, z + 4]], 1.6, C.text); cv.polyline([[mid - 1, z + 4], [mid + 7, z - 4]], 1.6, C.text); } else this.fit(k === ' ' ? 'Space' : k === '-' ? 'Cancel' : k === '+' ? q.yes || 'Save' : k, mid, y + 31, 22, C.text, b - 8, { align: 'center' });
                this.tap(kx, y, b, 47, 'key-' + k, () => this._type(k)); p.at2.push([n, mid]); kx += b + 5;
            });
        });
        this.quiet = true;
    }
    _type(k) {
        const p = this.pop, s = p.text;
        if (k === '-' || k === '+') this._answer(k === '+');
        else if (k === '<') p.text = s.slice(0, -1);
        else if (s.length < (p.q.max || 18) && !(k === ' ' && (!s || / $/.test(s)))) p.text = s + (s && !/ $/.test(s) ? k.toLowerCase() : k);
    }
    /** the knob on the keyboard: turned it goes along the keys, pushed it goes to the one beside, above or under */
    _along(d) { const p = this.pop, n = KEYS.reduce((a, q) => a + q.length, 0); p.f = Math.max(0, Math.min(n - 1, p.f + d)); }
    _over(s) { const p = this.pop, l = p.at2 || [], me = l[p.f]; let best = -1; if (me) l.forEach((q, i) => { if (q[0] === me[0] + s && (best < 0 || Math.abs(q[1] - me[1]) < Math.abs(l[best][1] - me[1]))) best = i; }); if (best >= 0) p.f = best; }

    /* ---------- what a finger and the knob do ---------- */
    _touched(i) { this.foc = i; this.zone = 'list'; this.knob = false; this.edit = false; }
    /** row i tapped, or pressed with the knob */
    _pick(i) {
        const e = this.rows[i]; if (!e || e.head || e.r.off) return;
        const r = e.r; this.foc = i; this.zone = 'list';
        if (e.choice) { this.drop = null; this.foc = this.rows.indexOf(this.rows.filter((q) => q.r.key === e.of.key && !q.choice)[0]); r.run(); if (this.drop === null && this.foc >= 0) { this.pg = this._read(); this._show(this.foc); } return; }
        if (r.choices) {
            if (e.open) { this.drop = null; return; }
            const was = this.rows.findIndex((q) => q.open); this.drop = r.key;
            const at = was >= 0 && was < i ? i - this.rows[was].r.choices.length : i; this.foc = at + 1 + Math.max(0, r.choices.findIndex((q) => q.on));
            this.pg = this._read(); this._show(at + r.choices.length); this._show(this.foc); this._show(at); return;
        }
        if (r.swatches) { if (this.edit) { this.edit = false; r.swatches[this.sw].run(); } else { this.edit = this.knob; this.sw = Math.max(0, r.swatches.findIndex((q) => q.on)); } return; }
        if (r.set) { this.edit = this.knob && !this.edit; return; }
        if (r.run) r.run(); if (r.to) this.open(r.to);
    }
    /** scrolls the list until row i is on the screen */
    _show(i) {
        const e = this.rows[i], s = this.side; if (!e) return;
        const y = i === 0 ? 0 : e.y; s.max = Math.max(0, this.all - H);
        s.y = Math.max(0, Math.min(s.max, y < s.y ? y : e.y + e.h > s.y + H ? e.y + e.h - H : s.y));
    }
    _own(what, v) { const o = this.pg.own; return o[what] ? o[what](v) : false; }
    _raw(v) { if (this.pg && !this.pop && this._mine && this.pg.own.raw) this.pg.own.raw(v); }
    /** an app's own screen has the knob, until it is pushed to the far menu */
    get _mine() { return !!this.pg.own && this.zone !== 'menu'; }
    turn(d) {
        this.knob = true; if (!this.pg) return;
        if (this.pop) { if (this.pop.keys) this._along(d); else this.pop.f = d > 0 ? 1 : 0; return; }
        if (this._mine) { this._own('turn', d); return; }
        if (this.full) { if (this.pg.turn && this.pg.turn(d) !== false) return; const m = this.main; m.y = Math.max(0, Math.min(m.max, m.y + d * 60)); return; }
        const s = d > 0 ? 1 : -1;
        if (this.zone === 'menu') { this.menuF = Math.max(0, Math.min(this.o.items.length - 1, this.menuF + d)); return; }
        const e = this.rows[this.foc];
        if (this.edit && e && e.r.set) { this._set(e.r, e.r.v + d * (e.r.step || 1)); this._read(); return; }
        if (this.edit && e && e.r.swatches) { this.sw = Math.max(0, Math.min(e.r.swatches.length - 1, this.sw + d)); return; }
        for (let k = Math.abs(d); k > 0; k--) { let f = this.foc + s; while (this.rows[f] && this.rows[f].head) f += s; if (!this.rows[f]) break; this.foc = f; }
        this._show(this.foc); if (this.foc > 0 && this.rows[this.foc - 1].head) this._show(this.foc - 1);
    }
    press() {
        this.knob = true; if (!this.pg) return;
        if (this.pop) { const p = this.pop; if (Date.now() - p.at > 400) { if (p.keys) this._type([].concat.apply([], KEYS)[p.f]); else this._answer(p.f === 0); } return; }
        if (this._mine) { this._own('press'); return; }
        if (this.full) { if (this.pg.press) this.pg.press(); return; }
        if (this.zone === 'menu') { const k = this.o.items[this.menuF].key; if (this.pg.own) { this.zone = 'list'; this._go(k); } else this.open(k); return; }
        this._pick(this.foc);
    }
    push(way) {
        this.knob = true; if (!this.pg) return;
        if (this.pop) { if (this.pop.keys) { if (way === 'up' || way === 'down') this._over(way === 'up' ? -1 : 1); else this._along(way === 'left' ? -1 : 1); } else if (way === 'left') this._answer(false); return; }
        if (this._mine && (this._own('push', way) !== false || this.pg.own.all)) return;
        if (way === 'up' || way === 'down') { this.turn(way === 'up' ? -1 : 1); return; }
        const toMenu = way === (this.right ? 'right' : 'left');
        // a push goes one step: far menu, list, main view (or the other way round). Only a push to the left with nothing further left leaves the app
        const end = way === 'left' && (this.right ? this.full || this.pg.own || !this.hides : this.zone === 'menu');
        if (this.full) { if (toMenu) this._hide(false); else if (end) this._leave(); return; }
        if (this.edit) { this.edit = false; return; }
        if (this.zone === 'menu') { if (!toMenu) this.zone = 'list'; else if (end) this._leave(); return; }
        if (this.drop !== null) { this.foc = Math.max(0, this.rows.findIndex((q) => q.open)); this.drop = null; return; }
        if (this.pg.back && (toMenu || (end && !this.pg.own))) { this.open(this.pg.back); return; }
        if (toMenu) { this.zone = 'menu'; this.menuF = Math.max(0, this.o.items.findIndex((m) => m.key === (this.pg.top || this.key))); return; }
        if (end) this._leave(); else if (!this.pg.own) this._hide(true);
    }
    _leave() { if (this.onLeave) this.onLeave(); }
    /** a finger: true on a slider, which then follows it (or scrolls the list, if it goes up or down first) */
    touch(phase, x, y) {
        // (what followed the finger from the start also hears that it is lifted, whatever is on the screen by then)
        if (phase !== 1 && this.held) { const h = this.held; if (phase === 3) this.held = null; h.touch(phase, x, y); return true; }
        if (phase === 1) {
            const own = this.pg && !this.pop && this.pg.own; this.held = null;
            if (own) { this.knob = false; this.zone = 'list'; this.drag = null; if (own.touch && own.touch(1, x, y)) this.held = own; return !!this.held; }
            this.knob = false; this.edit = false; if (this.zone === 'menu') this.zone = 'list';
            this.fingerAt = Date.now(); this.finger = !this.full && x >= this.px && x < this.px + PW ? this.side : this.main; this.drag = null;
            const s = this.pop ? null : this.sliders.filter((q) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h)[0];
            if (s) this.drag = { i: s.i, x, y, way: '' };
            return !!s;
        }
        const g = this.drag; if (!g) return false;
        const now = this.sliders.filter((q) => q.i === g.i)[0];
        if (!g.way && Math.abs(y - g.y) > 14) g.way = 'list'; else if (!g.way && (Math.abs(x - g.x) > 8 || phase === 3)) g.way = 'slider';
        if (g.way === 'slider') { this._touched(g.i); if (now) now.set(x); } else if (g.way === 'list') this.side.y = Math.max(0, Math.min(this.side.max, this.side.y - (y - g.y)));
        if (g.way === 'list') g.y = y;
        if (phase === 3) this.drag = null;
        return true;
    }
    /** a finger scrolls the list under it */
    scroll(dy) {
        const s = this.finger && Date.now() - this.fingerAt < 1200 ? this.finger : this.side; this.fingerAt = Date.now();
        const y = Math.max(0, Math.min(s.max, s.y + dy)), moved = y !== s.y; s.y = y; return moved;
    }

    /* ---------- in an app ---------- */
    /** the font, the screen, the knob and touch. o: { screen: 'MAIN', fps: 10, before(): called before each picture } */
    run(ctx, o) {
        o = Object.assign({ screen: 'MAIN', fps: 10 }, o);
        const { ui, log, signals } = ctx, here = () => (ui.isVisible ? !!ui.isVisible(o.screen) : true) && (ui.hasFocus ? ui.hasFocus(o.screen) : true);
        let ours = 0;
        useFont(log);
        const knob = new Knob({ turn: (d) => this.turn(d), press: () => this.press(), push: (w) => this.push(w) });
        // the menu follows the knob itself, so the kit must not move its own cursor, press or leave the app too
        if (ctx.controller && ctx.controller.onInput) ctx.controller.onInput(() => { ours = Date.now(); }, { all: true });
        // the head unit does not see a push that came to us alone (ours), so we leave as its own Back does. One it did see leaves by itself
        this.onLeave = () => setTimeout(() => { if (here() && Date.now() - ours < 700 && ui.close) { log.info('menu: pushed left at the far left, leaving'); ui.close(o.screen); } }, 150);
        Promise.resolve().then(() => signals.watch('de.bmw.infotainment.controlelements.FrontCCU', '1', { statusRotaryEncoderState: (v) => { const h = here(); knob.feed(v, h); if (h) this._raw(v); } }, log)).catch((e) => log.warn('controller: ' + (e && e.message || e)));
        ctx.onTouch((p, x, y) => this.touch(p, x, y));
        ctx.onScroll((dy) => this.scroll(dy));
        ui.onVisible((name, on) => { if (name === o.screen && !on) { opened = true; told = null; this.pop = null; this.edit = false; this.knob = false; this.drag = null; if (this.held) { const h = this.held; this.held = null; h.touch(3, -1, -1); } if (this.pg && this.pg.own && this.pg.own.raw) this.pg.own.raw(null); } });
        // (up to 30 a second every page gets what the app asked for; above that only an app's own screen does, and other pages ten or their `fps`)
        // (told: the page last given to the usage numbers, which count only the names in app.json's "pages")
        let drawn = 0, opened = true, told = null;
        const title = ctx.spec ? (ctx.spec.title || '') + ' ' + ctx.spec.version : '';
        const render = () => {
            if (o.before) o.before();
            if (here()) { this._update(ctx.news, title, !!(o.moving && o.moving()), opened); if (this.pg) opened = false; if (told !== this.key) { told = this.key; if (ctx.reports && ctx.reports.page) ctx.reports.page(told); } }
            const now = Date.now(), was = this.pg && this.pg.own;
            const rate = (this.pg && this.pg.fps) || (o.fps > 30 ? 10 : o.fps);
            const rest = was && !this.pop ? was.still && was.still() && now - drawn < 500 : rate < o.fps && now - drawn < 950 / rate - 2;
            if (rest && now >= drawn && !!was === !!this.o.page(this.key).own) return null;
            drawn = now;
            const cv = ctx.canvas(W, H).clear('#000000'); this.draw(cv); return ui.image(o.screen + '_GFX', cv);
        };
        ctx.loop(o.screen, o.fps, render);
        Promise.resolve(render()).then(() => { log.info('first frame done'); this.useLook(oemlook.open(), log); }).catch((e) => log.warn('first render: ' + (e && e.stack || e)));
    }

    /* ---------- for an app's main view ---------- */
    /** its left edge and width, clear of the red arrow */
    get x0() { return this.mx + (!this.full && !this.pg.own && !this.right ? 44 : 30); }
    get w0() { return this.cw - (this.full || this.pg.own ? 60 : 74); }
    tap(x, y, w, h, key, run) { if (!this.quiet) this.cv.target(x, y, w, h, () => { this.knob = false; return run(); }, key, 2); }
    t(s, x, y, size, c, o) { return this.cv.text(String(s), x, y, size, c, Object.assign({ literal: true, font: 'light' }, o)); }
    wide(s, size, font) { return this.cv.textWidth(String(s), size, { literal: true, font: font || 'light' }); }
    cut(s, size, w) {
        s = String(s); if (this.wide(s, size) <= w) return s;
        let a = 0, b = s.length;
        while (a < b) { const m = (a + b + 1) >> 1; if (this.wide(s.slice(0, m) + '...', size) > w) b = m - 1; else a = m; }
        return s.slice(0, a).replace(/[\s,.:]+$/, '') + '...';
    }
    fit(s, x, y, size, c, w, o) { return this.t(this.cut(s, size, w), x, y, size, c, o); }
    /** text in lines at most w wide, the last of max cut short */
    _cut(s, size, w, max) {
        const out = []; let l = '';
        String(s).split(' ').forEach((k) => { const v = l ? l + ' ' + k : k; if (l && this.wide(v, size) > w) { out.push(l); l = k; } else l = v; });
        if (l) out.push(l);
        if (max && out.length > max) { const rest = out.splice(max - 1).join(' '); out.push(rest); }
        return out.map((q) => this.cut(q, size, w));
    }
    /** the y under it */
    wrap(s, x, y, size, c, w, lh, max, align) { this._cut(s, size, w, max).forEach((l) => { this.t(l, x, y, size, c, align ? { align } : null); y += lh; }); return y; }
    /** a number, in the app's own digits if it has some (font 'mnum'), and its unit after it; the width of both */
    number(s, x, y, size, c, unit, us) { const w = this.t(s, x, y, size, c, { font: fonts.has('mnum') ? 'mnum' : 'light' }); return unit ? w + us * 0.4 + this.t(unit, x + w + us * 0.4, y, us, C.dim) : w; }
    /** lines in the main view that scroll under `top`: n of them, h high; draw(i, y) draws one from x (x0), w wide (to the right edge) */
    table(o) {
        const cv = this.cv, h = o.h || 44, top = o.top || 0, vis = H - 8 - top, s = this.main, all = o.n * h, x = o.x === undefined ? this.x0 : o.x, w = o.w || this.x0 + this.w0 - x;
        s.max = Math.max(0, all - vis); s.y = Math.max(0, Math.min(s.max, s.y));
        cv.clip(this.mx, top, this.cw, vis);
        for (let i = Math.floor(s.y / h); i < o.n && top + i * h - s.y < top + vis; i++) {
            const y = top + i * h - s.y;
            if (o.lit && o.lit(i)) cv.rampRect(x, y, w, h, 0, LIT); else cv.fillRect(x, y + h - 1, w, 1, C.line);
            const t = o.draw(i, y), a = Math.max(top, y), b = Math.min(top + vis, y + h);
            if (t && b - a > 12) this.tap(x, a, w, b - a, t.key, t.run);
        }
        cv.noclip();
        if (s.max) { const bh = Math.max(40, vis * vis / all), bx = o.w ? x + w + 8 : this.mx + this.cw - 11; cv.fillRect(bx, top, 3, vis, C.thumb); cv.fillRect(bx, top + (vis - bh) * s.y / s.max, 3, bh, C.text); }
    }
    /** how far something is, 0..1, on a line */
    meter(x, y, w, h, f, c) { this.cv.fillRect(x, y, w, h, C.line); if (f > 0) this.cv.fillRect(x, y, w * Math.min(1, f), h, c); }
}

/* ---------- the font: the car's own when this app may read it, else Hind ---------- */
const DIRS = ['/var/opt/car-fonts', '/usr/share/didui', '/mnt/dataro/dataro2/hmi/common/font', '/var/opt/cluster-render/fonts', '/usr/share'].map((d) => [d, d === '/usr/share' ? 4 : 2]);
const NAMES = ['BMW_TA_LG.otf', 'BMWTALG.ttf', 'BMWTALG.otf', 'BMW_TA_LG.ttf', 'BMW_TA_RG.otf', 'BMWTARG.ttf', 'BMWTNA_LG.otf', 'BMWTNA_RG.otf'];
function useFont(log) {
    themes.theme = () => themes.THEMES.m8;
    Object.assign(fonts.alias, { label: 'hind', light: 'hindl', bold: 'hind', num: 'hind' });
    try {
        const carfont = require('./carfont'), f = carfont.find(DIRS, NAMES, log);
        if (!f) { log.info("the car's font was not found: the app's own is used"); return; }
        fonts.add('car', carfont.bake(carfont.parse(fs.readFileSync(f)), [36, 48, 144]));
        Object.assign(fonts.alias, { label: 'car', light: 'car', bold: 'car', num: 'car' });
    } catch (e) { log.warn("the car's font: " + (e && e.message || e)); }
}
module.exports = { Menu, Knob, C, W, H, plain };
