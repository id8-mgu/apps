'use strict';
/** draw.js - colours, icons and text helpers. The icons are Google's open Material Symbols. */
const C = { bg: '#0f0f0f', tile: '#272727', card: '#212121', press: '#ffffff22', line: '#606060', text: '#f1f1f1', dim: '#aaaaaa', play: '#2fb5c7', playEnd: '#7d8bff', track: '#ffffff4d', badge: '#000000cc', light: '#f1f1f1', pop: '#212121', button: '#373737' };
const ICONS = require('./icons');
/** an icon with its middle at x, y, in a box of `size` */
const icon = (cv, name, x, y, size, c) => cv.shape(ICONS[name], x, y, size / 960, c);

const KNOWN = new Set(require('./letters').CHARS);
/** what the fonts can draw: letters of other scripts stay (the kit has some), little pictures go */
const clean = (s) => Array.from(String(s === undefined || s === null ? '' : s)).map((ch) => (KNOWN.has(ch) || /[\u0400-\u04ff\u1100-\u11ff\u3000-\u9fff\uac00-\ud7ff\uff00-\uffef]/.test(ch) ? ch : /[\s|]/.test(ch) ? ' ' : /[\u2010-\u2015\u2212]/.test(ch) ? '-' : plainer(ch))).join('').replace(/\s+/g, ' ').trim();
/** a letter with marks the font lacks, without them */
const plainer = (ch) => { let p = ''; try { p = ch.normalize('NFKD').replace(/[^\x20-\x7e]/g, ''); } catch (e) { /* no such tables in this Node */ } return p; };
const LIT = { literal: true };
const wide = (cv, s, size) => cv.textWidth(s, size, LIT);
/** s, cut with dots to fit w */
function fit(cv, s, size, w) {
    if (wide(cv, s, size) <= w) return s;
    let lo = 0, hi = s.length;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (wide(cv, s.slice(0, m) + '…', size) <= w) lo = m; else hi = m - 1; }
    return s.slice(0, lo).replace(/\s+$/, '') + '…';
}
const kept = new Map();
/** s as at most n lines of width w, the last one cut */
function wrap(cv, s, size, w, n) {
    const key = [s, size, w, n].join('|');
    let out = kept.get(key);
    if (out) return out;
    out = [];
    let rest = clean(s);
    while (rest && out.length < n) {
        if (out.length === n - 1 || wide(cv, rest, size) <= w) { out.push(fit(cv, rest, size, w)); break; }
        const words = rest.split(' '); let i = 1;
        while (i < words.length && wide(cv, words.slice(0, i + 1).join(' '), size) <= w) i++;
        let line = words.slice(0, i).join(' ');
        // (one long word, or a language without spaces)
        if (wide(cv, line, size) > w) { let k = line.length; while (k > 1 && wide(cv, line.slice(0, k), size) > w) k--; line = line.slice(0, k); }
        out.push(line); rest = rest.slice(line.length).trim();
    }
    if (kept.size > 600) kept.clear();
    kept.set(key, out);
    return out;
}
module.exports = { C, icon, clean, fit, wrap, wide, LIT };
