'use strict';
/**
 * oemlook.js - the head unit's own icons and background lines for the shared menu (menu.js), where a helper app has put copies
 * that apps may read. Nothing of them is in any app: without the helper, or for a file that is missing or not as expected,
 * the menu draws its own shapes. The folder: index.json { v: 1, files: { 'icons/<Name>.res': {}, 'm/<item>.res': {} } }.
 *   const look = open(dir);           null without the helper
 *   look.icon(['Engine', 'Motor'])    { w, h, alpha } of the first that is there, or null        look.lines(item, w, h)
 *   iconFont([icon | null ...])       those icons as a font of the kit's, so the renderer tints them like text
 */
const fs = require('fs'), path = require('path');
const DIR = '/var/opt/ui-elements', BLOB_HEAD = 49, BIG = 4 << 20;

function unlz4(b, size) {
    const out = Buffer.alloc(size); let i = 0, n = 0;
    const more = (v) => { if (v === 15) { let c; do { c = b[i++]; if (c === undefined) throw new Error('short'); v += c; } while (c === 255); } return v; };
    while (i < b.length && n < size) {
        const token = b[i++], lit = more(token >> 4);
        if (n + lit > size || i + lit > b.length) throw new Error('literals');
        b.copy(out, n, i, i + lit); i += lit; n += lit;
        if (n >= size || i >= b.length) break;
        const back = b.readUInt16LE(i), len = more(token & 15, i += 2) + 4;
        if (!back || back > n || n + len > size) throw new Error('match');
        if (back >= len) { out.copy(out, n, n - back, n - back + len); n += len; } else if (back === 1) { out.fill(out[n - 1], n, n + len); n += len; } else for (let k = 0; k < len; k++, n++) out[n] = out[n - back];
    }
    if (n !== size) throw new Error('size');
    return out;
}
/** one picture of a pack, w x h with n bytes a pixel, as { w, h, px }, bottom row first; w 0: the first one, whatever its size */
function picture(b, w, h, n) {
    const mark = Buffer.from([0, 1, 2, 3]);
    if (!w) for (let at = b.indexOf(mark); at >= 0 && !w; at = b.indexOf(mark, at + 1)) {
        if (at < 12) continue;
        const a = b.readUInt32LE(at - 12), c = b.readUInt32LE(at - 8);
        if (a > 0 && a <= 512 && c > 0 && c <= 512) { w = a; h = c; }
    }
    // the pack's list of pictures: raw size, packed size, place, packed size with its head
    for (let p = 0; w && p + 16 <= Math.min(b.length, 8192); p++) {
        const raw = b.readUInt32LE(p), packed = b.readUInt32LE(p + 4), from = b.readUInt32LE(p + 8);
        if (raw === w * h * n && b.readUInt32LE(p + 12) === packed + BLOB_HEAD && from + BLOB_HEAD + packed <= b.length) return { w, h, px: unlz4(b.slice(from + BLOB_HEAD, from + BLOB_HEAD + packed), raw) };
    }
    throw new Error('no picture');
}
/** an icon: grey and alpha, only the alpha is used */
function icon(b) {
    const p = picture(b, 0, 0, 2), alpha = Buffer.alloc(p.w * p.h);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) alpha[(p.h - 1 - y) * p.w + x] = p.px[(y * p.w + x) * 2 + 1];
    return { w: p.w, h: p.h, alpha };
}
/** the thin lines of a background picture (red), level or at 60 degrees, as [[x0, y0], [x1, y1]] in its pixels from the top */
function trace(p) {
    const { w, h, px } = p, K = Math.tan(Math.PI / 6), out = [], level = [];
    const lit = (x, y) => x >= 0 && x < w && y >= 0 && y < h && px[((h - 1 - y) * w + x) * 4] > 60;
    /** the middle of the line at about x in row y, or null */
    const mid = (x, y) => { for (const d of [0, 1, -1, 2, -2]) { let a = Math.round(x) + d; if (lit(a, y)) { let b = a; while (lit(a - 1, y) && x - a < 6) a--; while (lit(b + 1, y) && b - x < 6) b++; return b - a > 8 ? x : (a + b + 1) / 2; } } return null; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (lit(x, y)) {
        const a = x; while (lit(x + 1, y)) x++;
        if (x - a < 24) continue;
        const same = level.filter((l) => y - l.last < 3 && a < l.b && x > l.a)[0];
        if (same) { same.last = y; same.a = Math.min(same.a, a); same.b = Math.max(same.b, x); } else level.push({ y, last: y, a, b: x });
    }
    level.forEach((l) => out.push([[l.a, (l.y + l.last + 1) / 2], [l.b + 1, (l.y + l.last + 1) / 2]]));
    const slant = [], onOne = (x, y) => slant.some((l) => y >= l[0][1] - 3 && y <= l[1][1] + 3 && Math.abs(l[0][0] + (l[1][0] - l[0][0]) * (y - l[0][1]) / (l[1][1] - l[0][1]) - x) < 4);
    for (let y = 6; y < h; y += 12) for (let x = 0; x < w; x++) if (lit(x, y)) {
        const a = x; while (lit(x + 1, y)) x++;
        if (x - a > 8) continue;
        const c = (a + x + 1) / 2;
        for (const s of [K, -K]) {
            const go = (d) => { let X = c, Y = y; for (;;) { const m = mid(X + s * d, Y + d); if (m === null) return [X, Y]; X += s * d; X += (m - X) * 0.1; Y += d; } };
            const t = go(-1), e = go(1);
            if (e[1] - t[1] > 24 && !onOne(c, y)) slant.push([t, [e[0], e[1] + 1]]);
        }
    }
    return out.concat(slant);
}

function open(dir) {
    dir = dir || process.env.MGU_UI_ELEMENTS || DIR;
    let files = null;
    try { const j = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')); if (j && j.v === 1) files = j.files; } catch (e) { /* no helper */ }
    if (!files || typeof files !== 'object') return null;
    const read = (name) => { const f = path.join(dir, name); if (!files[name] || fs.statSync(f).size > BIG) throw new Error('not there'); return fs.readFileSync(f); };
    return {
        icon(names) { for (const n of names || []) try { return icon(read('icons/' + n + '.res')); } catch (e) { /* the next one */ } return null; },
        lines(item, w, h) { try { return trace(picture(read('m/' + item + '.res'), w, h, 4)); } catch (e) { return null; } },
    };
}
/** a letter from U+E000 for each icon; null where there is none at all */
function iconFont(icons) {
    const have = icons.filter(Boolean); if (!have.length) return null;
    const S = Math.max.apply(null, have.map((g) => Math.max(g.w, g.h))), cell = S + 2, cols = Math.min(5, have.length), W = cell * cols, H = cell * Math.ceil(have.length / cols), alpha = Buffer.alloc(W * H), glyphs = { 63: [0, 0, 0, 0, 0, 0, 0] };
    let sum = 0, i = 0;
    icons.forEach((g, n) => {
        if (!g) return;
        const x0 = (i % cols) * cell + 1, y0 = Math.floor(i / cols) * cell + 1; i++;
        for (let y = 0; y < g.h; y++) g.alpha.copy(alpha, (y0 + y) * W + x0, y * g.w, (y + 1) * g.w);
        for (let k = 0; k < g.alpha.length; k++) sum = (Math.imul(sum, 31) + g.alpha[k] + n) >>> 0;      // (the renderer shares pictures between apps by this)
        glyphs[0xe000 + n] = [x0, y0, g.w, g.h, (S - g.w) / 2, -S + (S - g.h) / 2, S];
    });
    return { size: S, ascent: S, descent: 0, atlasW: W, atlasH: H, glyphs, alpha, family: 'oemicons', cacheKey: W + 'x' + H + '-' + sum };
}
module.exports = { open, picture, icon, trace, iconFont, DIR };
