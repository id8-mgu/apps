'use strict';
/**
 * pics.js - the cabin picture and its lights for mgu-render, for the interior that was picked. A glow is gray and has to take
 * any colour at any moment without being sent again, so it is loaded three times, red, green and blue alone with no opacity
 * (they add to what is under them), and each is drawn as strong as that part of the colour.
 */
const { setImage } = require('./kit/record'), jpeg = require('./jpeg');
// the door panels are lit blue in the picture itself: these go dark first when they have another colour
const COVER = ['pPanel', 'dPanel'], DARK = 740;
// PW, PH: the photo's own pixels, which every place in cars.js is in. It is stored as wide as the screen shows it
const PW = 1920, PH = 926, WIDE = 792, CABIN = 700, FIRST = 710;
let now = null, glowOf = {}, names = [], ready = { cabin: false }, jobs = [], data = null, busy = false;
const FILES = { m2: () => require.resolve('./pic_m2'), m3: () => require.resolve('./pic_m3'), g20: () => require.resolve('./pic_g20'), x5: () => require.resolve('./pic_x5') };
const open = (name) => jpeg.decode(Buffer.from(data[name], 'base64'));
function base(name) {
    const p = open(name), half = p.width >> 1, n = p.data.length / (p.width * p.height);
    for (let k = 0; k < 2; k++) {
        const o = new Uint8Array(half * p.height * 4);
        for (let y = 0, q = 0; y < p.height; y++) for (let x = 0, i = (y * p.width + k * half) * n; x < half; x++, i += n, q += 4) { o[q] = p.data[i]; o[q + 1] = p.data[i + 1]; o[q + 2] = p.data[i + 2]; o[q + 3] = 255; }
        setImage(CABIN + k, half, p.height, o);
    }
    ready.cabin = true;
}
/** flip: the other way round, for a left-hand drive car */
function light(name, file, flip) {
    const p = open(file), w = p.width, h = p.height, n = p.data.length / (w * h), at = (x, y) => p.data[(y * w + (flip ? w - 1 - x : x)) * n];
    for (let k = 0; k < 3; k++) {
        const o = new Uint8Array(w * h * 4);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[(y * w + x) * 4 + k] = at(x, y);
        setImage(FIRST + names.indexOf(name) * 3 + k, w, h, o);
    }
    const c = COVER.indexOf(name);
    if (c >= 0) {
        const o = new Uint8Array(w * h * 4);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[(y * w + x) * 4 + 3] = Math.min(255, at(x, y) * 4);
        setImage(DARK + c, w, h, o);
    }
    ready[name] = true;
}
/** one picture after the other, with room for everything else in between */
function work() {
    const job = jobs.shift();
    if (job) { job(); setTimeout(work, 5); return; }
    // (the text of the pictures is not needed any more)
    busy = false; data = null; if (now) delete require.cache[FILES[now.pic]()];
}
/** start to load the pictures of an interior, for left or right-hand drive (nothing to do when they are loaded already) */
function load(c, lhd) {
    if (now && now.pic === c.pic && now.lhd === !!lhd) return;
    if (now && now.pic !== c.pic) delete require.cache[FILES[now.pic]()];
    now = { pic: c.pic, lhd: !!lhd }; glowOf = c.glow; names = Object.keys(c.glow); ready = { cabin: false };
    data = require(FILES[c.pic]());
    jobs = [() => base(lhd ? 'left' : 'right')].concat(names.map((n) => () => { const own = lhd && c.sided === n; light(n, own ? n + 'Left' : n, lhd && !own); }));
    if (!busy) { busy = true; work(); }
}
/**
 * Where the photo goes in w units beside the menu: the whole cabin at one size, in the middle when the list is hidden.
 * k: units a pixel.
 */
function place(x, w) { const s = Math.min(w, WIDE); return { x: x + (w - s) / 2, w: s, k: s / PW, y: 0 }; }
/** a box in the photo as it is on the screen, mirrored for left-hand drive */
function at(p, b) { const x = now.lhd ? PW - b[0] - b[2] : b[0]; return [p.x + x * p.k, p.y + b[1] * p.k, b[2] * p.k, b[3] * p.k]; }
function cabin(cv, p) { if (ready.cabin) for (let k = 0; k < 2; k++) cv.picture(CABIN + k, p.x + k * p.w / 2, p.y, p.w / 2, PH * p.k, 0); }
/** light `name` in c = [r, g, b] 0..1, already as strong as it should look */
function glow(cv, p, name, c) {
    if (!ready[name] || !ready.cabin) return;
    const g = at(p, glowOf[name]), i = names.indexOf(name);
    for (let k = 0; k < 3; k++) if (c[k] > 0.004) cv.alpha(Math.min(1, c[k])).picture(FIRST + i * 3 + k, g[0], g[1], g[2], g[3], 0);
    cv.alpha(1);
}
/** a door panel without the light that is in the picture itself */
function cover(cv, p, name) { if (!ready[name]) return; const g = at(p, glowOf[name]); cv.picture(DARK + COVER.indexOf(name), g[0], g[1], g[2], g[3], 0); }
module.exports = { load, place, at, cabin, glow, cover };
