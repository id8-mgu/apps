'use strict';
/**
 * pics.js - the cabin picture and its lights for mgu-render. A glow is gray and has to take any colour at any moment
 * without being sent again, so it is loaded three times, red, green and blue alone with no opacity (they add to what is
 * under them), and each is drawn as strong as that part of the colour.
 */
const zlib = require('zlib');
const { setImage } = require('./kit/record');
// left, top, width, height in the photo's own pixels (1920 x 926, right-hand drive)
const GLOW = { pDash: [156, 226, 668, 248], dDash: [1432, 260, 352, 250], pFoot: [328, 468, 474, 284], dFoot: [1086, 498, 620, 292], pHandle: [0, 302, 200, 168], dHandle: [1736, 332, 184, 184], tray: [812, 494, 262, 108], pPanel: [0, 416, 74, 132], dPanel: [1846, 464, 74, 132] };
// the door panels are lit blue in the picture itself: these go dark first when they have another colour
const COVER = ['pPanel', 'dPanel'], DARK = 740;
const PW = 1920, PH = 926, ZOOM = 210, CABIN = 700, FIRST = 710;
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
/**
 * Where the photo goes in w units beside the menu: all of it next to the list, and closer when the list is hidden, from
 * ZOOM pixels down, where the lights are. k: units a pixel.
 */
function place(x, w) { const k = w / PW; return { x, w, k, y: w > 1000 ? -ZOOM * k : 0 }; }
/** a box in the photo as it is on the screen, mirrored for left-hand drive */
const at = (p, b) => [p.x + (side ? PW - b[0] - b[2] : b[0]) * p.k, p.y + b[1] * p.k, b[2] * p.k, b[3] * p.k];
function cabin(cv, p) { cv.picture(CABIN, p.x, p.y, p.w / 2, PH * p.k, 0); cv.picture(CABIN + 1, p.x + p.w / 2, p.y, p.w / 2, PH * p.k, 0); }
/** light `name` in c = [r, g, b] 0..1, already as strong as it should look */
function glow(cv, p, name, c) {
    if (!GLOW[name]) return;
    const g = at(p, GLOW[name]), i = Object.keys(GLOW).indexOf(name);
    for (let k = 0; k < 3; k++) if (c[k] > 0.004) cv.alpha(Math.min(1, c[k])).picture(FIRST + i * 3 + k, g[0], g[1], g[2], g[3], 0);
    cv.alpha(1);
}
function cover(cv, p, name) { const g = at(p, GLOW[name]); cv.picture(DARK + COVER.indexOf(name), g[0], g[1], g[2], g[3], 0); }
module.exports = { load, place, at, cabin, glow, cover, GLOW };
