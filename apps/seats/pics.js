'use strict';
/** pics.js - the seat for mgu-render: the seat itself, and a blue copy of the whole seat, its backrest and its cushion.
 *  Each also mirrored, for the seat that faces right, with the M badge turned back so that it still reads. */
const zlib = require('zlib');
const { setImage } = require('./kit/record');
const ID = { base: 820, all: 821, back: 822, cushion: 823 }, FLIP = 4, W = 213.5, H = 234.5;
const BADGE = { x: 305, y: 93, w: 18, h: 9 };        // in the picture's own pixels
let ready = false;
function mirror(a, w, h) {
    const o = new Uint8Array(a.length), b = BADGE, s = new Uint32Array(a.buffer, a.byteOffset, w * h), d = new Uint32Array(o.buffer);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + w - 1 - x] = s[y * w + x];
    for (let y = b.y; y < b.y + b.h; y++) for (let x = 0; x < b.w; x++) d[y * w + w - b.x - b.w + x] = s[y * w + b.x + x];
    return o;
}
function load() {
    if (ready) return;
    ready = true;
    const data = require('./seatdata');
    Object.keys(ID).forEach((k) => {
        const w = data[k][0], h = data[k][1], a = zlib.inflateSync(Buffer.from(data[k][2], 'base64'));
        for (let y = 0; y < h; y++) for (let i = y * w * 4 + 4, e = (y + 1) * w * 4; i < e; i++) a[i] = (a[i] + a[i - 4]) & 255;
        const p = new Uint8Array(a);
        setImage(ID[k], w, h, p); setImage(ID[k] + FLIP, w, h, mirror(p, w, h));
    });
}
/** layer k at x, y, as strong as a (0..1), facing right when flip */
function seat(cv, k, x, y, a, flip) { if (a > 0.01) { cv.alpha(a).picture(ID[k] + (flip ? FLIP : 0), x, y, W, H, 0); cv.alpha(1); } }
module.exports = { load, seat, W, H };
