'use strict';
/**
 * pics.js - the cabin picture and its lights for mgu-render. A glow is gray and has to take any colour at any moment
 * without being sent again, so it is loaded three times, red, green and blue alone with no opacity (they add to what is
 * under them), and each is drawn as strong as that part of the colour.
 */
const zlib = require('zlib');
const { setImage } = require('./kit/record');
// left, top, width, height in the cabin picture (838 x 382, right-hand drive)
const GLOW = { pDash: [68, 86, 292, 108], dDash: [625, 101, 154, 108], pFoot: [143, 191, 207, 124], dFoot: [474, 204, 271, 128], pHandle: [0, 118, 87, 74], dHandle: [758, 132, 80, 80], tray: [354, 203, 115, 47], pPanel: [0, 170, 30, 55], dPanel: [808, 190, 30, 55] };
// the door panels are lit blue in the picture itself: these go dark first when they have another colour
const COVER = ['pPanel', 'dPanel'], DARK = 740;
const W = 838, H = 382, CABIN = 700, FIRST = 710;
let data = null, side = null;
const raw = {};
function pixels(name) {
    if (raw[name]) return raw[name];
    if (!data) data = require('./picdata');
    const d = data[name], w = d[0], h = d[1], n = d[2], a = zlib.inflateSync(Buffer.from(d[3], 'base64'));
    for (let y = 0, i = 0; y < h; y++) { i = y * w * n + n; for (let x = n; x < w * n; x++, i++) a[i] = (a[i] + a[i - n]) & 255; }
    return { w, h, n, a };
}
/** load the pictures for left or right-hand drive (nothing to do when they are loaded already) */
function load(lhd) {
    if (side === !!lhd) return;
    side = !!lhd;
    const c = pixels(lhd ? 'lhd' : 'rhd'), half = c.w / 2;
    for (let k = 0; k < 2; k++) {
        const o = new Uint8Array(half * c.h * 4);
        for (let y = 0, q = 0; y < c.h; y++) for (let x = 0, i = (y * c.w + k * half) * 3; x < half; x++, i += 3, q += 4) { o[q] = c.a[i]; o[q + 1] = c.a[i + 1]; o[q + 2] = c.a[i + 2]; o[q + 3] = 255; }
        setImage(CABIN + k, half, c.h, o);
    }
    Object.keys(GLOW).forEach((name, g) => {
        const p = pixels(name); raw[name] = p;
        for (let k = 0; k < 3; k++) {
            const o = new Uint8Array(p.w * p.h * 4);
            for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) o[(y * p.w + x) * 4 + k] = p.a[y * p.w + (lhd ? p.w - 1 - x : x)];
            setImage(FIRST + g * 3 + k, p.w, p.h, o);
        }
        const n = COVER.indexOf(name);
        if (n >= 0) {
            const o = new Uint8Array(p.w * p.h * 4);
            for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const v = p.a[y * p.w + (lhd ? p.w - 1 - x : x)]; o[(y * p.w + x) * 4 + 3] = Math.min(255, v * 4); }
            setImage(DARK + n, p.w, p.h, o);
        }
    });
}
function cabin(cv, x) { cv.picture(CABIN, x, 0, W / 2, H, 0); cv.picture(CABIN + 1, x + W / 2, 0, W / 2, H, 0); }
/** light `name` in c = [r, g, b] 0..1, already as strong as it should look */
function glow(cv, x, name, c) {
    const g = GLOW[name], i = Object.keys(GLOW).indexOf(name);
    if (!g) return;
    const gx = x + (side ? W - g[0] - g[2] : g[0]);
    for (let k = 0; k < 3; k++) if (c[k] > 0.004) cv.alpha(Math.min(1, c[k])).picture(FIRST + i * 3 + k, gx, g[1], g[2], g[3], 0);
    cv.alpha(1);
}
function cover(cv, x, name) { const g = GLOW[name]; cv.picture(DARK + COVER.indexOf(name), x + (side ? W - g[0] - g[2] : g[0]), g[1], g[2], g[3], 0); }
module.exports = { load, cabin, glow, cover, GLOW, W, H };
