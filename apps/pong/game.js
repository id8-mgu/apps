'use strict';
/**
 * game.js - the court, the ball, the bats, the car's play and how it is all drawn.
 */
const W = 1298, H = 382, EDGE = 46, THICK = 12, R = 9, STEP = 1 / 120;      // 1298 x 382 is the full-screen picture
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.substr(i, 2), 16)), mixes = {};
/** colour a, t (0 to 1) of the way to b */
function mix(a, b, t) {
    const q = Math.round(clamp(t, 0, 1) * 16), key = a + b + q;
    if (mixes[key]) return mixes[key];
    const x = hex(a), y = hex(b);
    return (mixes[key] = '#' + x.map((v, i) => ('0' + Math.round(v + (y[i] - v) * q / 16).toString(16)).slice(-2)).join(''));
}
const LEVEL = {      // first ball speed, how fast the car's bat moves, how far it misjudges the ball
    easy: { ball: 560, move: 270, miss: 104 }, normal: { ball: 680, move: 390, miss: 84 }, hard: { ball: 800, move: 560, miss: 72 },
};
const SIZE = { small: 62, normal: 86, large: 118 };

class Game {
    /** o: { level, to, size, spin, lhd, two }. two: a passenger plays the other bat, not the car */
    constructor(o) {
        this.o = o; this.lv = LEVEL[o.level]; this.half = SIZE[o.size] / 2;
        const bat = (side) => ({ side, x: side > 0 ? W - EDGE : EDGE, y: H / 2, to: H / 2, v: 0, score: 0, kick: 0, plan: H / 2 });
        this.me = bat(o.lhd ? -1 : 1); this.foe = bat(o.lhd ? 1 : -1);
        this.rally = 0; this.longest = 0; this.points = 0; this.over = null; this.trail = []; this.wait = 0;
        this.toServe(this.me);
    }
    toServe(b) { this.state = 'serve'; this.server = b; this.wait = 0.9; this.rally = 0; this.ball = { x: 0, y: 0, vx: 0, vy: 0, spin: 0 }; this.trail = []; this.hold(); }
    hold() { const s = this.server; this.ball.x = s.x - s.side * (THICK / 2 + R + 1); this.ball.y = s.y; }
    /** true while the game waits for this player to serve */
    asks(b) { return this.state === 'serve' && this.server === (b || this.me); }
    move(b, y) { b.to = clamp(y, this.half + 4, H - this.half - 4); }
    serve() {
        if (this.state !== 'serve') return;
        const s = this.server; this.state = 'play'; this.speed = this.lv.ball;
        this.send(s, clamp(s.v / 500, -1, 1) * 0.5 + (Math.random() - 0.5) * 0.5);
    }
    /** the ball leaves a bat at an angle, in radians, curving if the bat was moving */
    send(b, angle) {
        const q = this.ball; q.vx = -b.side * this.speed * Math.cos(angle); q.vy = this.speed * Math.sin(angle);
        q.spin = this.o.spin ? clamp(b.v / 420, -1, 1) : 0; b.kick = 1;
        if (b === this.me && !this.o.two) this.think(this.foe);
    }
    /** where the car thinks the ball will arrive. It misjudges more as a rally gets longer, so it can always be beaten. */
    think(b) {
        const q = Object.assign({}, this.ball); let n = 0;
        while ((b.x - q.x) * b.side > 0 && n++ < 1200) this.fly(q, STEP);
        const miss = this.lv.miss * (1 + this.rally * 0.05);
        b.plan = q.y + (Math.random() + Math.random() - 1) * miss;
    }
    fly(q, dt) {
        q.vy = clamp(q.vy + q.spin * 560 * dt, -this.speed * 0.85, this.speed * 0.85); q.spin *= 1 - 0.5 * dt; q.x += q.vx * dt; q.y += q.vy * dt;
        if (q.y < R + 3 && q.vy < 0) { q.y = R + 3; q.vy = -q.vy; q.spin *= 0.4; } else if (q.y > H - R - 3 && q.vy > 0) { q.y = H - R - 3; q.vy = -q.vy; q.spin *= 0.4; }
    }
    step(dt) { for (let t = dt; t > 1e-6; t -= STEP) this.tick(Math.min(t, STEP)); }
    tick(dt) {
        const f = this.foe, coming = this.state === 'play' && this.ball.vx * f.side > 0, d = this.lv.move * (coming ? 1 : 0.4) * dt;
        if (!this.o.two) this.move(f, f.to + clamp((coming ? f.plan : H / 2) - f.to, -d, d));      // only the car's bat moves by itself
        [this.me, this.foe].forEach((b) => {
            const was = b.y; b.y += (b.to - b.y) * Math.min(1, dt * 24); b.v += ((b.y - was) / dt - b.v) * Math.min(1, dt * 18); b.kick = Math.max(0, b.kick - dt * 6);
        });
        if (this.over) return;
        if (this.state === 'point') { if ((this.wait -= dt) <= 0) this.toServe(this.next); return; }
        if (this.state === 'serve') { this.hold(); if (!this.o.two && !this.asks() && (this.wait -= dt) <= 0) this.serve(); return; }
        const q = this.ball, x = q.x; this.fly(q, dt);
        this.trail.push([q.x, q.y]); if (this.trail.length > 26) this.trail.shift();
        const b = q.vx * this.me.side > 0 ? this.me : this.foe, face = b.x - b.side * (THICK / 2 + R);
        if ((x - face) * b.side <= 0 && (q.x - face) * b.side > 0) {
            const off = (q.y - b.y) / (this.half + R * 0.8);
            if (Math.abs(off) <= 1) {
                q.x = face; this.rally++; this.longest = Math.max(this.longest, this.rally); this.speed = Math.min(1300, this.speed * 1.05);
                this.send(b, clamp(off * 0.75 - Math.sign(off) * 0.05, -0.8, 0.8)); return;
            }
        }
        if (q.x < -30 || q.x > W + 30) this.lost(b);
    }
    lost(b) {
        const w = b === this.me ? this.foe : this.me; this.points++; this.state = 'point'; this.wait = 1.1; this.trail = [];
        w.score++; this.last = w; if (w.score >= this.o.to) { this.over = w === this.me ? 'me' : 'foe'; return; }
        this.next = Math.floor(this.points / 2) % 2 ? this.foe : this.me;      // each side serves two in a row
    }
}

/**
 * draws the court from x0, w wide. Things keep their size and only their places move in when the picture is narrower.
 * o: { count } the rally counter
 */
function court(cv, x0, w, g, o) {
    const X = (v) => x0 + v, px = (x) => x0 + (w === W ? x : EDGE + (x - EDGE) * (w - 2 * EDGE) / (W - 2 * EDGE));
    const say = (s, x, y, z, c, q) => cv.text(s, x, y, z, c, Object.assign({ literal: true }, q));
    cv.gradientRect(x0, 0, w, H, [[0, '#073049'], [0.45, '#06263b'], [1, '#03141f']]);
    /* a diagonal shade from each end */
    cv.quad([[X(0), 0], [X(w * 0.36), 0], [X(w * 0.2), H], [X(0), H]], '#05202f'); cv.quad([[X(w), H], [X(w * 0.64), H], [X(w * 0.8), 0], [X(w), 0]], '#05202f');
    cv.line(X(w * 0.36), 0, X(w * 0.2), H, 1, '#0e4263'); cv.line(X(w * 0.8), 0, X(w * 0.64), H, 1, '#0e4263');
    cv.fillRect(x0, 0, w, 2, '#156cb8'); cv.fillRect(x0, H - 2, w, 2, '#156cb8');
    for (let y = 15; y < H - 10; y += 24) cv.fillRect(X(w / 2 - 1), y, 2, 12, '#2b516f');
    /* the score, on each player's own side of the net */
    [g.foe, g.me].forEach((b) => {
        const x = X(w / 2 + b.side * 74); say(String(b.score), x, 74, 76, '#ffffff', { align: 'center', font: 'score' });
        say(g.o.two ? (b === g.me ? 'Driver' : 'Passenger') : b === g.me ? 'You' : 'Car', x + b.side * 58, 72, 24, b === g.me ? '#22a2f2' : '#a9c4d6', { align: b.side > 0 ? 'left' : 'right' });
    });
    if (o.count && g.rally > 1) { cv.fillRect(X(w / 2 - 34), 340, 68, 30, '#06293f'); say(String(g.rally), X(w / 2), 363, 24, '#a9c4d6', { align: 'center' }); }
    /* the ball's trail: bluer the more it curves */
    const q = g.ball, n = g.trail.length, hot = mix('#5b7f98', '#22a2f2', Math.abs(q.spin) * 2.2);
    for (let i = 0; i < n; i += 2) { const t = i / 26; if (g.trail[i][0] > 0 && g.trail[i][0] < W) cv.circle(px(g.trail[i][0]), g.trail[i][1], 1.5 + t * 6, mix('#06263b', hot, t * t)); }
    [g.foe, g.me].forEach((b) => {
        const x = px(b.x) + b.side * b.kick * 5, c = b === g.me ? '#22a2f2' : '#d5dee5', h = g.half;
        cv.fillRect(x - THICK / 2, b.y - h, THICK, h * 2, mix(c, '#ffffff', b.kick)); cv.fillRect(x + (b.side > 0 ? THICK / 2 - 3 : -THICK / 2), b.y - h, 3, h * 2, mix(c, '#06263b', 0.5));
    });
    if (g.state !== 'point' && q.x > -R && q.x < W + R) cv.circle(px(q.x), q.y, R, '#ffffff');
}
module.exports = { Game, court, W, H, SIZE };
