'use strict';
/**
 * hmiicons.js - the head unit's own menu icons, read from the car the app runs on when it starts. Nothing of BMW's is
 * in the package: where the files are missing or can't be read, the menu shows its names alone.
 * An icon is <DIR>/icon_<Name>/wbitmaps.res: a texture record (u32 width, height, format, swizzle 0 1 2 3, u32 mips,
 * type, a 16 byte hash), then u32 raw size, packed size, blob offset, blob size; the blob is LZ4 behind a 49 byte head.
 * The pixels are grey + alpha, bottom row first. Only the alpha is used: the menu tints it.
 */
const fs = require('fs'), path = require('path');
const DIR = process.env.CAR_LAB_ICONS || '/mnt/dataro/data/hmi8/bmw/id8/assetDB/icons/class_default';
const BLOB_HEAD = 49;

function unlz4(b, size) {
    const out = Buffer.alloc(size); let i = 0, n = 0;
    const more = (v) => { if (v === 15) { let c; do { c = b[i++]; if (c === undefined) throw new Error('short'); v += c; } while (c === 255); } return v; };
    while (i < b.length && n < size) {
        const token = b[i++], lit = more(token >> 4);
        if (n + lit > size || i + lit > b.length) throw new Error('literals');
        b.copy(out, n, i, i + lit); i += lit; n += lit;
        if (n >= size || i >= b.length) break;
        const back = b.readUInt16LE(i); i += 2;
        const len = more(token & 15) + 4;
        if (!back || back > n || n + len > size) throw new Error('match');
        for (let k = 0; k < len; k++, n++) out[n] = out[n - back];
    }
    if (n !== size) throw new Error('size');
    return out;
}
/** { w, h, alpha } of one wbitmaps.res, top row first; throws on anything unexpected */
function decode(b) {
    const mark = Buffer.from([0, 1, 2, 3]);
    for (let at = b.indexOf(mark); at >= 0; at = b.indexOf(mark, at + 1)) {
        const p = at + 28;
        if (at < 12 || p + 16 > b.length) continue;
        const w = b.readUInt32LE(at - 12), h = b.readUInt32LE(at - 8);
        if (!(w > 0 && w <= 512 && h > 0 && h <= 512) || b.readUInt32LE(p) !== w * h * 2) continue;
        const packed = b.readUInt32LE(p + 4), from = b.readUInt32LE(p + 8) + BLOB_HEAD;
        const px = unlz4(b.slice(from, from + packed), w * h * 2), alpha = Buffer.alloc(w * h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) alpha[(h - 1 - y) * w + x] = px[(y * w + x) * 2 + 1];
        return { w, h, alpha };
    }
    throw new Error('no picture');
}
/** the icons that are there, by name: { name: { w, h, alpha } } */
function read(names, dir) {
    const out = {};
    names.forEach((n) => { try { out[n] = decode(fs.readFileSync(path.join(dir || DIR, 'icon_' + n, 'wbitmaps.res'))); } catch (e) { /* not there */ } });
    return out;
}
/** the icons as a font of the kit's (one letter each, from U+E000), so the renderer tints them like text; null: none there */
function font(names, dir) {
    const got = read(names, dir), have = names.filter((n) => got[n]);
    if (!have.length) return null;
    const S = Math.max.apply(null, have.map((n) => Math.max(got[n].w, got[n].h))), cell = S + 2, cols = 5;
    const W = cell * cols, H = cell * Math.ceil(have.length / cols), alpha = Buffer.alloc(W * H), glyphs = { 63: [0, 0, 0, 0, 0, 0, 0] }, at = {};
    let sum = 0;
    have.forEach((n, i) => {
        const g = got[n], x0 = (i % cols) * cell + 1, y0 = Math.floor(i / cols) * cell + 1, cp = 0xe000 + names.indexOf(n);
        for (let y = 0; y < g.h; y++) g.alpha.copy(alpha, (y0 + y) * W + x0, y * g.w, (y + 1) * g.w);
        for (let k = 0; k < g.alpha.length; k += 7) sum = (Math.imul(sum, 31) + g.alpha[k]) >>> 0;
        glyphs[cp] = [x0, y0, g.w, g.h, (S - g.w) / 2, -S + (S - g.h) / 2, S];
        at[n] = String.fromCharCode(cp);
    });
    return { at, size: { size: S, ascent: S, descent: 0, atlasW: W, atlasH: H, glyphs, alpha, family: 'hmiicons', cacheKey: have.join() + sum } };
}
module.exports = { DIR, decode, read, font };
