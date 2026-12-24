'use strict';
/**
 * view.js - the app's one screen, 1440 x 382 (half of iDrive 8's pixels), and what the knob and the touchscreen do on it:
 * the court, the page beside it (it can be hidden) and the menu at the driver's edge. The rules of the game are in game.js.
 */
const { Game, court, W: CW, SIZE } = require('./game');
const PW = 460, MW = 142, W = 1440, H = 382, STRIP = 44, TOP = 40, ROW = 60;
const TEXT = '#ffffff', DIM = '#a9c4d6', HEAD = '#22a2f2', LINE = '#2b516f', HLINE = '#156cb8', RED = '#e2200f', OFF = '#718899', WARN = '#ffd200';
const hex2 = (v) => ('0' + Math.round(v).toString(16)).slice(-2);
const mix = (h, a, b) => '#' + [1, 3, 5].map((i) => { const x = parseInt(a.substr(i, 2), 16); return hex2(x + (parseInt(b.substr(i, 2), 16) - x) * h); }).join('');
const ramp = (mid) => [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => { const f = i / 8; return f < mid ? mix(f / mid, '#1a70bf', '#0d3f68') : mix((f - mid) / (1 - mid), '#0d3f68', '#0b3757'); });
const ROWLIT = ramp(0.65), KEYLIT = ramp(0.85);
const box = (x, y, w) => [[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]];
const bow = (x, y, r, a, b) => { const o = []; for (let i = 0; i <= 24; i++) { const v = (a + (b - a) * i / 24) * Math.PI / 180; o.push([x + r * Math.cos(v), y + r * Math.sin(v)]); } return o; };
/* line icons in a 28 box */
const ICON = {
    Play: [[[4, 6], [4, 17]], [[24, 11], [24, 22]], [[8, 9], [11.5, 11.5]], [[13, 13], [15, 14.5]], bow(18.5, 17, 2.2, 0, 360)],
    Controls: [bow(14, 14, 10.5, 0, 360), bow(14, 14, 5, 0, 360), [[14, 3.5], [14, 7]]],
    Scores: [[[9, 4], [19, 4], [19, 12]].concat(bow(14, 12, 5, 0, 180), [[9, 4]]), [[9, 6], [4.5, 6], [4.5, 8]].concat(bow(9, 8, 4.5, 180, 90)), [[19, 6], [23.5, 6], [23.5, 8]].concat(bow(19, 8, 4.5, 0, 90)), [[14, 17], [14, 23]], [[9, 23.5], [19, 23.5]]],
    Options: [[[3, 8], [11, 8]], [[17, 8], [25, 8]], [[3, 20], [7, 20]], [[13, 20], [25, 20]], box(11, 5, 6), box(7, 17, 6)],
};
const MENU = Object.keys(ICON);
/* the settings that are picked from a list: key, then [value, name, description] */
const PICK = {
    'Players': ['two', [[false, '1', 'Play against the car'], [true, '2', 'Driver and passenger']]],
    'iDrive knob': ['knob', [['driver', 'Driver', 'Passenger uses the touchscreen'], ['passenger', 'Passenger', 'Driver uses the touchscreen']]],
    'Level': ['level', [['easy', 'Easy', 'Slower ball'], ['normal', 'Normal'], ['hard', 'Hard', 'Faster ball']]],
    'Points to win': ['to', [[5, '5'], [7, '7'], [11, '11']]],
    'Bat speed': ['step', [[20, 'Slow'], [30, 'Normal'], [44, 'Fast']]],
    'Bat size': ['size', [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']]],
    "Driver's side": ['lhd', [[false, 'Right'], [true, 'Left']]],
};
const TICK = ['flip', 'spin', 'count'];             // the settings with a tick box
const COURT = ['two', 'level', 'to', 'lhd'];        // these start a new game
const RANK = PICK.Level[1].map((a) => a[0]);
const START = { two: false, knob: 'driver', level: 'normal', to: 11, step: 30, flip: false, spin: false, size: 'normal', count: false, lhd: false, best: 0, won: 0, lost: 0, top: null };
const whole = (n) => typeof n === 'number' && n >= 0 && n < 1e6 && Math.floor(n) === n;

/** the saved settings and scores, each used only if it makes sense */
function settings(saved) {
    const s = Object.assign({}, START), o = saved && typeof saved === 'object' ? saved : {}, t = o.top;
    Object.keys(PICK).forEach((n) => { const k = PICK[n][0]; if (PICK[n][1].some((a) => a[0] === o[k])) s[k] = o[k]; });
    TICK.forEach((k) => { if (typeof o[k] === 'boolean') s[k] = o[k]; });
    ['best', 'won', 'lost'].forEach((k) => { if (whole(o[k])) s[k] = o[k]; });
    if (t && whole(t.me) && whole(t.foe) && t.me > t.foe && RANK.indexOf(t.level) >= 0) s.top = { me: t.me, foe: t.foe, level: t.level };
    return s;
}
/** the biggest win is the top score. The same margin on a harder level is better */
const beats = (a, b) => !b || a.me - a.foe > b.me - b.foe || (a.me - a.foe === b.me - b.foe && RANK.indexOf(a.level) > RANK.indexOf(b.level));

class View {
    /** o: { saved, save(settings), parked(), reports or null } */
    constructor(o) {
        this.o = o; this.set = settings(o.saved);
        this.page = 'Play'; this.sub = ''; this.lit = 0; this.at = 'rows';     // at: where the knob is, on the rows or on the menu. lit -1: on the back arrow
        this.full = false; this.pop = null; this.result = null; this.doneT = 0; this.warnT = 0; this.ready = 0; this.finger = false;
        this.n = 0;                                                             // counts up with every change of the picture
        this.game = this.make(); this.mode = 'play';                            // menu, play, paused or done. It opens ready to serve
    }
    make() { const s = this.set; return new Game({ level: s.level, to: s.to, size: s.size, spin: s.spin, lhd: s.lhd, two: s.two }); }
    /** the page is put away */
    wide() { return this.full || this.mode === 'play' || this.mode === 'done'; }
    /** with two players, one has the knob and the other the touchscreen. The driver's bat is always on the driver's side */
    knobbed() { return this.set.two && this.set.knob === 'passenger' ? this.game.foe : this.game.me; }
    touched() { return this.set.two && this.set.knob === 'driver' ? this.game.foe : this.game.me; }
    keep() { this.o.save(this.set); }

    /* ---------- the game's course ---------- */
    start(fresh) {
        this.n++;
        if (!this.o.parked()) { this.pop = { title: 'Not in Park', text: 'You can only play in Park.', yes: 'OK', at: 1, run() {} }; return; }
        this.ready = fresh || this.game.over || this.game.state !== 'play' ? 0 : 1;        // a moment to find the knob again
        if (fresh || this.game.over) { this.game = this.make(); this.result = null; }
        this.mode = 'play'; this.warnT = 0; this.finger = false;
    }
    pause(page) {
        if (this.mode !== 'play') return;
        this.mode = 'paused'; this.finger = false; this.open(page || 'Play');
    }
    open(page) { this.page = page; this.sub = ''; this.lit = 0; this.at = 'rows'; this.full = false; this.n++; }
    finish() {
        const s = this.set, g = this.game, win = g.over === 'me', hi = Math.max(g.me.score, g.foe.score), lo = Math.min(g.me.score, g.foe.score);
        this.mode = 'done'; this.doneT = 3.2; this.finger = false; this.n++;
        if (s.two) { this.result = { t: win ? 'Driver won' : 'Passenger won', d: 'Longest rally ' + g.longest, v: hi + ' to ' + lo }; return; }       // the scores are for games against the car
        const now = { me: g.me.score, foe: g.foe.score, level: s.level }, top = win && beats(now, s.top);
        if (top) s.top = now;
        s.best = Math.max(s.best, g.longest); if (win) s.won++; else s.lost++;
        this.keep();
        this.result = { t: win ? 'You won' : 'You lost', d: top ? 'New top score' : 'Longest rally ' + g.longest, v: now.me + ' to ' + now.foe };
    }
    leave() { this.mode = 'menu'; this.open('Play'); this.lit = this.result ? 1 : 0; }
    change(k, v) {
        const s = this.set; if (s[k] === v) return;
        s[k] = v; this.n++;
        if (COURT.indexOf(k) >= 0) { this.game = this.make(); this.mode = 'menu'; this.result = null; } else if (k === 'size') { this.game.half = SIZE[v] / 2; [this.game.me, this.game.foe].forEach((b) => this.game.move(b, b.to)); } else if (k === 'spin') this.game.o.spin = v;
        this.keep();
    }
    /** once a frame, dt in seconds. here: false while something else is in front of the app */
    step(dt, here) {
        const g = this.game;
        if (this.warnT > 0 && (this.warnT -= dt) <= 0) this.n++;
        if (this.mode === 'play') {
            if (!this.o.parked()) { this.pause(); this.warnT = 5; return; }
            if (!here) { if (g.state !== 'serve') this.pause(); return; }
            if (this.ready > 0) { this.ready -= dt; return; }
            g.step(dt); if (g.over) this.finish();
        } else if (this.mode === 'done' && (this.doneT -= dt) <= 0) this.leave();
    }

    /* ---------- the iDrive knob ---------- */
    turn(d) {
        this.n++;
        if (this.pop) { this.pop.at = d > 0 ? 1 : 0; return; }
        if (this.mode === 'play') { const b = this.knobbed(); this.game.move(b, b.to + (this.set.flip ? -d : d) * this.set.step); return; }
        if (this.mode === 'done' || this.full) return;
        if (this.at === 'menu') { const i = Math.max(0, Math.min(MENU.length - 1, MENU.indexOf(this.page) + d)); if (MENU[i] !== this.page) { this.open(MENU[i]); this.at = 'menu'; } } else this.lit = Math.max(this.sub ? -1 : 0, Math.min(this.rows().length - 1, this.lit + d));
    }
    press() {
        this.n++;
        if (this.pop) return this.answer(this.pop.at);
        if (this.mode === 'play') { if (this.game.asks(this.knobbed())) this.game.serve(); return; }
        if (this.mode === 'done') return this.leave();
        if (this.full) { this.full = false; return; }
        if (this.at === 'menu') { this.at = 'rows'; return; }
        if (this.lit < 0) return this.back();
        this.pick(this.lit);
    }
    push(way) {
        this.n++;
        if (this.pop) { this.pop.at = way === 'right' ? 1 : 0; return; }
        if (this.mode === 'done') return;
        /* the head unit may take a push to the left itself, so to the right always leads to the menu, also with the menu on the left */
        if (way === 'right') { if (this.mode === 'play') return this.pause(); if (this.full) { this.full = false; return; } this.at = this.at === 'menu' && this.set.lhd ? 'rows' : 'menu'; return; }
        if (this.mode === 'play' || this.full) return;
        if (this.at === 'menu') this.at = 'rows'; else if (this.sub) this.back();
    }
    answer(yes) { const p = this.pop; this.pop = null; this.n++; if (yes) p.run(); }
    back() { const was = this.sub; this.sub = ''; this.at = 'rows'; this.lit = Math.max(0, this.rows().findIndex((r) => r.t === was)); this.n++; }

    /* ---------- touch: 1 down, 2 move, 3 up ---------- */
    /** true: the finger is on the court while a game runs, and the whole gesture is the bat's */
    touch(phase, x, y) {
        if (phase === 1) {
            const cx = x - (this.set.lhd ? MW : 0); this.finger = this.mode === 'play' && !this.pop && cx >= 0 && cx < CW;
            if (!this.finger) return false;
        }
        if (!this.finger) return false;
        this.n++;
        if (phase !== 3) this.game.move(this.touched(), y);
        else { this.finger = false; if (this.game.asks(this.touched())) this.game.serve(); }
        return true;
    }
    /** a tap where no button is: the main view shows the page or hides it */
    tapMain(x) {
        if (this.pop) return;
        const w = W - MW - (this.wide() ? 0 : PW), cx = x - (this.set.lhd ? W - w : 0);
        if (cx < 0 || cx >= w) return;
        this.n++;
        if (this.mode === 'done') this.leave(); else if (this.mode !== 'play') { this.full = !this.full; this.at = 'rows'; }
    }

    /* ---------- the pages: { t: label, d: description, v: value, go, tick, off, run } ---------- */
    value(n, v) { const k = PICK[n]; return k[1].find((a) => a[0] === (v === undefined ? this.set[k[0]] : v)); }
    more(n) { return { t: n, v: this.value(n)[1], go: true, run: () => { this.sub = n; this.lit = PICK[n][1].indexOf(this.value(n)); this.at = 'rows'; } }; }
    box(t, d, k) { return { t, d, tick: this.set[k], run: () => this.change(k, !this.set[k]) }; }
    rows() {
        const s = this.set, g = this.game, rp = this.o.reports;
        if (this.sub) { const k = PICK[this.sub][0]; return PICK[this.sub][1].map((a) => ({ t: a[1], d: a[2], tick: s[k] === a[0], run: () => this.change(k, a[0]) })); }
        if (this.page === 'Play') {
            if (this.mode === 'paused') return [{ t: 'Resume', v: s.two ? '' : g.me.score + ' to ' + g.foe.score, run: () => this.start(false) }, { t: 'Start again', run: () => this.start(true) },
                { t: 'End game', d: s.two ? '' : "This game won't count", run: () => { this.mode = 'menu'; this.game = this.make(); this.lit = 0; } }];
            const r = this.result;
            return (r ? [{ t: r.t, d: r.d, v: r.v }] : []).concat([{ t: r ? 'Play again' : 'Start game', d: 'First to ' + s.to, run: () => this.start(true) }, this.more('Players'), this.more(s.two ? 'iDrive knob' : 'Level'), this.more('Points to win')]);
        }
        if (this.page === 'Controls') return [this.more('Bat speed'), this.box('Reverse knob', 'Turn right to move up', 'flip'), { t: 'Press knob', v: 'Serve' }, { t: s.lhd ? 'Push knob right' : 'Push knob to menu', v: 'Pause' },
            { t: 'Drag on screen', v: s.two ? 'Move ' + (s.knob === 'driver' ? 'passenger' : 'driver') + "'s bat" : 'Move bat' }];
        if (this.page === 'Scores') {
            const any = !!(s.won + s.lost);
            return [{ t: 'Top score', d: s.top ? this.value('Level', s.top.level)[1] : '', v: s.top ? s.top.me + ' to ' + s.top.foe : 'None yet' }, { t: 'Longest rally', v: String(s.best) }, { t: 'Games won', v: String(s.won) }, { t: 'Games lost', v: String(s.lost) },
                { t: 'Reset scores', off: !any, run: () => { if (any) this.pop = { title: 'Reset scores?', text: 'This clears everything on this page.', yes: 'Reset', at: 0, run: () => { s.best = s.won = s.lost = 0; s.top = this.result = null; this.keep(); } }; } }];
        }
        return [this.box('Curve shots', 'Hit with a moving bat to curve the ball', 'spin'), this.box('Rally counter', 'Counts the hits in each rally', 'count'), this.more('Bat size'),
            rp && { t: 'Share reports', d: 'Sends errors and usage, never who you are', tick: rp.on, run: () => rp.set(!rp.on) }, this.more("Driver's side")].filter(Boolean);
    }
    pick(i) { const r = this.rows()[i]; this.lit = i; this.at = 'rows'; this.n++; if (r && r.run) r.run(); }

    /* ---------- drawing ---------- */
    t(s, x, y, size, c, o) { return this.cv.text(s, x, y, size, c, Object.assign({ literal: true }, o)); }
    len(s, size) { return this.cv.textWidth(s, size, { literal: true }); }
    chev(x, y, k, c, w, d) { this.cv.polyline([[x - 2 * k * d, y - 4.5 * k], [x + 2 * k * d, y], [x - 2 * k * d, y + 4.5 * k]], w, c); }
    bar(x, y, w, h, s, stops) { this.cv.rampRect(x, y, w - s, h, 0, stops, x, w); this.cv.fill([[x + w - s, y], [x + w, y], [x + w - s, y + h]], stops[8]); }
    tap(x, y, w, h, key, run) { if (!this.pop) this.cv.target(x, y, w, h, () => { this.n++; run(); }, key, 2); }
    banner(x, w, s, c) { const b = this.len(s, 24) + 48; this.cv.fillRect(x + (w - b) / 2, 319, b, 46, '#02111d'); this.t(s, x + w / 2, 350, 24, c || TEXT, { align: 'center' }); }
    drawMain(x, w) {
        const g = this.game, s = this.set, r = this.result, who = g.server === g.me ? 'Driver' : 'Passenger';
        court(this.cv, x, w, g, { count: s.count && this.mode === 'play' && g.state === 'play' && this.ready <= 0 });
        if (this.mode === 'play') {
            if (this.ready > 0) this.banner(x, w, 'Get ready');
            else if (g.state === 'point') this.banner(x, w, s.two ? (g.last === g.me ? "Driver's point" : "Passenger's point") : g.last === g.me ? 'Your point' : "Car's point");
            else if (s.two && g.state === 'serve') this.banner(x, w, who + (g.server === this.knobbed() ? ', press knob to serve' : ', tap to serve'));
            else if (g.asks()) this.banner(x, w, 'Press knob or tap to serve');
        } else if (this.mode === 'done') {
            this.cv.fillRect(x, 118, w, 142, '#02111d'); this.t(r.t, x + w / 2, 182, 44, TEXT, { align: 'center' });
            this.t(r.v + ', ' + r.d.toLowerCase(), x + w / 2, 226, 22, DIM, { align: 'center' });
        } else if (this.mode === 'paused') this.banner(x, w, this.warnT > 0 ? 'Put the car in Park to play' : 'Paused', this.warnT > 0 ? WARN : '');
    }
    drawMenu(x) {
        const cv = this.cv, h = H / MENU.length;
        cv.gradientRect(x, 0, MW, H, [[0, '#060c13'], [0.45, '#091018'], [1, '#060b12']]);
        MENU.forEach((m, i) => {
            const now = m === this.page && !this.wide(), c = now ? HEAD : TEXT, y = i * h, mid = y + h / 2;
            if (now) { cv.rampRect(x, y, MW, h, 0, ['#0d3f68', '#0b3757'], x, MW); cv.fillRect(x, y, MW, 2, HLINE); }
            if (now && this.at === 'menu') cv.strokeRoundRect(x + 1, y + 1, MW - 2, h - 2, 0, 2, TEXT);
            ICON[m].forEach((p) => cv.polyline(p.map((q) => [x + MW / 2 - 14 + q[0], mid - 31 + q[1]]), 1.8, c));
            this.t(m, x + MW / 2, mid + 22, 16, c, { align: 'center' });
            this.tap(x, y, MW, h, 'menu-' + m, () => { if (this.mode === 'done') return; if (this.mode === 'play') this.pause(m); else if (now && !this.sub) this.full = true; else this.open(m); });
        });
    }
    drawPage(x) {
        const cv = this.cv, rows = this.rows();
        this.lit = Math.max(this.sub ? -1 : 0, Math.min(rows.length - 1, this.lit));
        cv.gradientRect(x, 0, PW, H, [[0, '#062c43'], [0.38, '#06283e'], [0.78, '#052033'], [1, '#041b2c']]);
        cv.quad([[x, 0], [x + 231, 0], [x + 10.4, H], [x, H]], '#02111d8c');
        cv.fillRect(x + 15, 39, PW - 30, 1, HLINE);
        let tx = x + 30;
        if (this.sub) {
            if (this.lit < 0 && this.at === 'rows') this.bar(x + 15, 1, 48, 37, 10, KEYLIT);
            this.chev(x + 37, 20, 2, RED, 2.6, -1); tx = x + 71;
            this.tap(x + 15, 0, 60, 39, 'back', () => this.back());
        }
        tx += this.t(this.page, tx, 26.5, 18, HEAD);
        if (this.sub) { this.chev(tx + 13, 20.5, 0.85, HEAD, 1.5, 1); this.t(this.sub, tx + 26, 26.5, 18, HEAD); }
        rows.forEach((r, i) => {
            const y = TOP + i * ROW; let rx = x + 30;
            if (i === this.lit && this.at === 'rows') this.bar(x + 15, y, PW - 21, ROW, 18, ROWLIT); else cv.fillRect(x + 15, y + ROW - 1, PW - 30, 1, LINE);
            if (r.tick !== undefined) {
                const by = y + 21;
                cv.strokeRoundRect(rx + 2, by + 2, 16, 16, 0, 2, '#00000080'); cv.strokeRoundRect(rx + 1, by + 1, 16, 16, 0, 2, '#d5dee5');
                if (r.tick) cv.polyline([[rx + 3.5, by + 6.5], [rx + 8, by + 11], [rx + 18.5, by - 1.5]], 2.6, TEXT);
                rx += 32;
            }
            this.t(r.t, rx, y + (r.d ? 26.5 : 36.5), 19, r.off ? OFF : TEXT);
            if (r.d) this.t(r.d, rx, y + 47, 16, DIM);
            if (r.go) this.chev(x + PW - 40, y + 30, 0.85, DIM, 1.5, 1);
            if (r.v) this.t(r.v, x + PW - 36 - (r.go ? 20 : 0), y + 35.5, 16, DIM, { align: 'right' });
            this.tap(x + 15, y, PW - 21, ROW, 'row-' + r.t, () => this.pick(i));
        });
    }
    drawPop() {
        const p = this.pop, cv = this.cv, w = 580, h = 186, x = (W - w) / 2, y = 98, bw = (w - 54) / 2, by = y + h - 64, one = p.yes === 'OK';
        cv.fillRect(0, 0, W, H, '#000000a0');
        cv.fillRect(x, y, w, h, '#052337'); cv.strokeRoundRect(x, y, w, h, 0, 1, LINE); cv.fillRect(x, y, w, 2, HEAD);
        this.t(p.title, x + 22, y + 38, 22, TEXT); this.t(p.text, x + 22, y + 70, 18, '#c6d8e4');
        const key = (kx, s, yes) => {
            if (one || p.at === yes) this.bar(kx, by, bw, 46, 14, KEYLIT); else cv.fillRect(kx, by + 45, bw, 1, LINE);
            this.t(s, kx + bw / 2, by + 29, 18, TEXT, { align: 'center' });
            cv.target(kx, by, bw, 46, () => this.answer(yes), 'pop-' + (yes ? 'yes' : 'no'), 2);
        };
        if (!one) key(x + 22, 'Cancel', 0);
        key(x + 32 + bw, p.yes, 1);
    }
    draw(cv) {
        const lhd = this.set.lhd, wide = this.wide(), w = W - MW - (wide ? 0 : PW), x = lhd ? W - w : 0;
        this.cv = cv;
        this.drawMain(x, w);
        this.drawMenu(lhd ? 0 : W - MW);
        if (!wide) {
            const d = lhd ? -1 : 1, ax = lhd ? x : w - STRIP;
            this.drawPage(lhd ? MW : w);
            cv.polyline([[ax + 22 - 4 * d, 182], [ax + 22 + 4 * d, 191], [ax + 22 - 4 * d, 200]], 2.6, RED);        // hides the page
            this.tap(ax, 0, STRIP, H, 'hide', () => { this.full = true; this.at = 'rows'; });
        }
        if (this.pop) this.drawPop();
    }
}
module.exports = { View, settings };
