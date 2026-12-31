'use strict';
/**
 * view.js - the game's course, the pages and the court as the main view. The menu itself is kit/menu.js, the same in all our
 * apps; the rules of the game are in game.js. A game has the screen, the knob and the finger to itself, beside the far menu.
 */
const { Menu, C } = require('./kit/menu'), { Game, court, SIZE } = require('./game');
const BAND = '#02111d';
const box = (x, y, w) => [[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]];
const bow = (x, y, r, a, b) => { const o = []; for (let i = 0; i <= 24; i++) { const v = (a + (b - a) * i / 24) * Math.PI / 180; o.push([x + r * Math.cos(v), y + r * Math.sin(v)]); } return o; };
const ITEMS = [
    { key: 'play', name: 'Play', oem: ['Play'], icon: [[[4, 6], [4, 17]], [[24, 11], [24, 22]], [[8, 9], [11.5, 11.5]], [[13, 13], [15, 14.5]], bow(18.5, 17, 2.2, 0, 360)] },
    { key: 'controls', name: 'Controls', oem: ['Gamepad'], icon: [bow(14, 14, 10.5, 0, 360), bow(14, 14, 5, 0, 360), [[14, 3.5], [14, 7]]] },
    { key: 'scores', name: 'Scores', oem: ['FavoriteList', 'FavoritesHistory'], icon: [[[9, 4], [19, 4], [19, 12]].concat(bow(14, 12, 5, 0, 180), [[9, 4]]), [[9, 6], [4.5, 6], [4.5, 8]].concat(bow(9, 8, 4.5, 180, 90)), [[19, 6], [23.5, 6], [23.5, 8]].concat(bow(19, 8, 4.5, 0, 90)), [[14, 17], [14, 23]], [[9, 23.5], [19, 23.5]]] },
    { key: 'options', name: 'Options', oem: ['Settings'], icon: [[[3, 8], [11, 8]], [[17, 8], [25, 8]], [[3, 20], [7, 20]], [[13, 20], [25, 20]], box(11, 5, 6), box(7, 17, 6)] },
];
/* the settings that are picked from a list: [name, [value, name] ...] */
const PICK = {
    two: ['Players', [[false, '1, against the car'], [true, '2, driver and passenger']]],
    knob: ['iDrive knob', [['driver', 'Driver'], ['passenger', 'Passenger']]],
    level: ['Level', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']]],
    to: ['Points to win', [[5, '5'], [7, '7'], [11, '11']]],
    step: ['Bat speed', [[20, 'Slow'], [30, 'Normal'], [44, 'Fast']]],
    size: ['Bat size', [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']]],
    lhd: ["Driver's side", [[false, 'Right'], [true, 'Left']]],
};
const TICK = ['flip', 'spin', 'count', 'motion', 'menuRight'];      // the settings that are on or off
const COURT = ['two', 'level', 'to', 'lhd'];        // these start a new game
const RANK = PICK.level[1].map((a) => a[0]);
const START = { two: false, knob: 'driver', level: 'normal', to: 11, step: 30, flip: false, spin: false, size: 'normal', count: false, motion: false, lhd: false, menuRight: false, best: 0, won: 0, lost: 0, top: null };
const whole = (n) => typeof n === 'number' && n >= 0 && n < 1e6 && Math.floor(n) === n;

/** the saved settings and scores, each used only if it makes sense */
function settings(saved) {
    const s = Object.assign({}, START), o = saved && typeof saved === 'object' ? saved : {}, t = o.top;
    Object.keys(PICK).forEach((k) => { if (PICK[k][1].some((a) => a[0] === o[k])) s[k] = o[k]; });
    if (o.motion === undefined && o.park === false) s.motion = true;        // up to 0.1.3 it was Only in Park, the other way round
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
        this.result = null; this.doneT = 0; this.warnT = 0; this.ready = 0; this.finger = false;
        this.game = this.make(); this.mode = 'play';                            // menu, play, paused or done. It opens ready to serve
        /* the game's own screen, while one is played and for its result */
        this.own = { draw: () => this.drawMain(), turn: (d) => this.turn(d), press: () => this.press(), push: (w) => this.push(w), touch: (p, x, y) => this.touch(p, x, y), leave: (key) => this.left(key), still: () => this.mode === 'done' };
        this.menu = new Menu({ items: ITEMS, page: (key) => this.page(key), side: { get: () => this.set.menuRight, set: (v) => this.change('menuRight', v) } });
    }
    make() { const s = this.set; return new Game({ level: s.level, to: s.to, size: s.size, spin: s.spin, lhd: s.lhd, two: s.two }); }
    /** with two players, one has the knob and the other the touchscreen. The driver's bat is always on the driver's side */
    knobbed() { return this.set.two && this.set.knob === 'passenger' ? this.game.foe : this.game.me; }
    touched() { return this.set.two && this.set.knob === 'driver' ? this.game.foe : this.game.me; }
    keep() { this.o.save(this.set); }
    /** the game may run: in Park, or anywhere once the owner has turned Video in motion on, for passengers */
    allowed() { return this.set.motion || this.o.parked(); }

    /* ---------- the game's course ---------- */
    start(fresh) {
        if (!this.allowed()) { this.warnT = 5; return; }
        this.ready = fresh || this.game.over || this.game.state !== 'play' ? 0 : 1;        // a moment to find the knob again
        if (fresh || this.game.over) { this.game = this.make(); this.result = null; }
        this.mode = 'play'; this.warnT = 0; this.finger = false; this.menu.open('play');
    }
    pause() { this.mode = 'paused'; this.finger = false; this.menu.open('play'); }
    finish() {
        const s = this.set, g = this.game, win = g.over === 'me', hi = Math.max(g.me.score, g.foe.score), lo = Math.min(g.me.score, g.foe.score);
        this.mode = 'done'; this.doneT = 3.2; this.finger = false;
        if (s.two) { this.result = { t: win ? 'Driver won' : 'Passenger won', d: 'Longest rally ' + g.longest, v: hi + ' to ' + lo }; return; }       // the scores are for games against the car
        const now = { me: g.me.score, foe: g.foe.score, level: s.level }, top = win && beats(now, s.top);
        if (top) s.top = now;
        s.best = Math.max(s.best, g.longest); if (win) s.won++; else s.lost++;
        this.keep();
        this.result = { t: win ? 'You won' : 'You lost', d: top ? 'New top score' : 'Longest rally ' + g.longest, v: now.me + ' to ' + now.foe };
    }
    leave() { this.mode = 'menu'; this.menu.open('play'); }
    /** a far menu button was picked during a game or its result: the game waits, and the menu opens that page */
    left(key) { if (this.mode === 'play') this.pause(); else this.leave(); if (key !== 'play') this.menu.open(key); }
    change(k, v) {
        const s = this.set; if (s[k] === v) return;
        s[k] = v;
        if (COURT.indexOf(k) >= 0) { this.game = this.make(); this.mode = 'menu'; this.result = null; } else if (k === 'size') { this.game.half = SIZE[v] / 2; [this.game.me, this.game.foe].forEach((b) => this.game.move(b, b.to)); } else if (k === 'spin') this.game.o.spin = v;
        this.keep();
    }
    /** once a frame, dt in seconds. here: false while something else is in front of the app */
    step(dt, here) {
        const g = this.game;
        if (this.warnT > 0) this.warnT -= dt;
        if (this.mode === 'play') {
            if (!this.allowed()) { this.pause(); this.warnT = 5; return; }
            if (!here) { if (g.state !== 'serve') this.pause(); return; }
            if (this.menu.pop) return;        // what is new, after an update
            if (this.ready > 0) { this.ready -= dt; return; }
            g.step(dt); if (g.over) this.finish();
        } else if (this.mode === 'done' && (this.doneT -= dt) <= 0) this.leave();
    }

    /* ---------- the iDrive knob and the finger, in a game ---------- */
    turn(d) { if (this.mode === 'play') { const b = this.knobbed(); this.game.move(b, b.to + (this.set.flip ? -d : d) * this.set.step); } }
    press() { if (this.mode === 'done') this.leave(); else if (this.mode === 'play' && this.game.asks(this.knobbed())) this.game.serve(); }
    /** toward the menu pauses. false: the menu may have the push, so that left can leave the app, but never while the ball is in play */
    push(way) {
        if (this.mode !== 'play') return false;
        if (way === (this.menu.right ? 'right' : 'left')) { this.pause(); return true; }
        return way !== 'left' || this.game.state !== 'serve';
    }
    /** 1 down, 2 move, 3 up. A finger that starts on the court is the bat's until it is lifted. Lifted at -1: the app was left */
    touch(phase, x, y) {
        const m = this.menu;
        if (phase === 1) {
            if (x < m.mx || x >= m.mx + m.cw) return false;
            if (this.mode === 'done') { this.leave(); return true; }
            this.finger = this.mode === 'play';
        }
        if (!this.finger) return false;
        if (phase !== 3) this.game.move(this.touched(), y);
        else { this.finger = false; if (x >= 0 && this.game.asks(this.touched())) this.game.serve(); }
        return true;
    }

    /* ---------- the pages ---------- */
    name(k, v) { return PICK[k][1].find((a) => a[0] === v)[1]; }
    drop(k, about) { return { key: k, label: PICK[k][0], about, choices: PICK[k][1].map((a) => ({ key: k + '-' + a[0], label: a[1], on: this.set[k] === a[0], run: () => this.change(k, a[0]) })) }; }
    box(k, label, about) { return { key: k, label, about, box: true, on: this.set[k], run: () => this.change(k, !this.set[k]) }; }
    page(key) {
        const s = this.set, g = this.game, r = this.result, rp = this.o.reports, main = () => this.drawMain(), press = () => { this.menu.full = false; };
        if (this.mode === 'play' || this.mode === 'done') return { own: this.own };
        if (key === 'play') {
            if (this.mode === 'paused') return { main, press, rows: [{ key: 'resume', label: 'Resume', value: s.two ? '' : g.me.score + ' to ' + g.foe.score, run: () => this.start(false) }, { key: 'again', label: 'Start again', run: () => this.start(true) },
                { key: 'end', label: 'End game', run: () => { this.game = this.make(); this.leave(); } }] };
            return { main, press, rows: [r && { key: 'result', label: r.t, value: r.v }, { key: 'start', label: r ? 'Play again' : 'Start game', lit: true, run: () => this.start(true) }, this.drop('two'), this.drop(s.two ? 'knob' : 'level'), this.drop('to')] };
        }
        if (key === 'scores') return { main, press, rows: [{ key: 'top', label: 'Top score', value: s.top ? s.top.me + ' to ' + s.top.foe + ', ' + this.name('level', s.top.level) : 'None yet' }, { key: 'best', label: 'Longest rally', value: s.best }, { key: 'won', label: 'Games won', value: s.won }, { key: 'lost', label: 'Games lost', value: s.lost },
            { key: 'reset', label: 'Reset scores', off: !(s.won + s.lost), run: () => this.menu.ask({ safe: true, title: 'Reset scores?', text: 'This clears everything on this page.', yes: 'Reset', run: () => { s.best = s.won = s.lost = 0; s.top = this.result = null; this.keep(); } }) }] };
        if (key === 'controls') return { main, press, rows: [this.drop('step'), this.drop('size'), this.box('flip', 'Reverse knob', 'Turn right to move up'), { key: 'pause', label: 'Push knob to menu', value: 'Pause' },
            { key: 'drag', label: 'Drag on screen', value: s.two ? 'Move ' + (s.knob === 'driver' ? 'passenger' : 'driver') + "'s bat" : 'Move bat' }] };
        return { main, press, rows: [this.box('spin', 'Curve shots', 'Hit with a moving bat to curve the ball'), this.box('count', 'Rally counter', 'Counts the hits in each rally'),
            { key: 'motion', label: 'Video in motion', about: 'Play while driving, for passengers only', box: true, on: s.motion, run: () => {
                if (s.motion) return this.change('motion', false);
                this.menu.ask({ safe: true, title: 'Play while driving?', text: 'For passengers only. The driver must not play or watch.', yes: 'Turn on', run: () => this.change('motion', true) });
            } },
            rp && { key: 'reports', label: 'Share reports', about: 'Sends errors and usage, never who you are', box: true, on: rp.on, run: () => rp.set(!rp.on) }, this.drop('lhd', "The driver's bat is on this side"), this.menu.sideRow()] };
    }

    /* ---------- the main view ---------- */
    banner(s, c) { const l = this.menu, x = l.mx + l.cw / 2, b = l.wide(s, 24) + 48; l.cv.fillRect(x - b / 2, 319, b, 46, BAND); l.t(s, x, 350, 24, c || C.text, { align: 'center' }); }
    drawMain() {
        const l = this.menu, g = this.game, s = this.set, r = this.result, x = l.mx + l.cw / 2, who = g.server === g.me ? 'Driver' : 'Passenger';
        court(l.cv, l.mx, l.cw, g, { count: s.count && this.mode === 'play' && g.state === 'play' && this.ready <= 0 });
        if (this.mode === 'play') {
            if (this.ready > 0) this.banner('Get ready');
            else if (g.state === 'point') this.banner(s.two ? (g.last === g.me ? "Driver's point" : "Passenger's point") : g.last === g.me ? 'Your point' : "Car's point");
            else if (s.two && g.state === 'serve') this.banner(who + (g.server === this.knobbed() ? ', press knob to serve' : ', tap to serve'));
            else if (g.asks()) this.banner('Press knob or tap to serve');
        } else if (this.mode === 'done') {
            l.cv.fillRect(l.mx, 118, l.cw, 142, BAND); l.t(r.t, x, 182, 44, C.text, { align: 'center' });
            l.t(r.v + ', ' + r.d.toLowerCase(), x, 226, 22, C.dim, { align: 'center' });
        } else if (this.warnT > 0) this.banner('Put the car in Park to play', C.warn);
        else if (!l.full && l.about) this.banner(l.about);        // what the lit row does
        else if (this.mode === 'paused') this.banner('Paused');
    }
}
module.exports = { View, settings };
