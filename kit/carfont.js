'use strict';
/**
 * carfont.js - text in the font the head unit itself uses. The font is BMW's, so it is not in this app: its file is read
 * where the car keeps it, and the letters are drawn from it here, into the same form as the kit's own fonts. Without a
 * file this app may read, the kit's font stays.
 *   parse(buffer) -> { units, glyph(char) -> { adv, lines: [[x0, y0, x1, y1] ...] } | null }    OpenType, both outline kinds
 *   bake(font, sizes, chars) -> sizes for kit/fonts add()        find(dirs) -> path | null
 */
const fs = require('fs'), path = require('path');

function parse(b) {
    const u16 = (o) => b.readUInt16BE(o), i16 = (o) => b.readInt16BE(o), u32 = (o) => b.readUInt32BE(o);
    const tab = {};
    for (let i = 0, n = u16(4); i < n; i++) { const o = 12 + i * 16; tab[b.toString('latin1', o, o + 4)] = u32(o + 8); }
    if (!tab.head || !tab.cmap || !tab.hmtx || !tab.hhea || !(tab['CFF '] || (tab.glyf && tab.loca))) throw new Error('not a font this app can read');
    const units = u16(tab.head + 18), nAdv = u16(tab.hhea + 34), long = i16(tab.head + 50);
    /* character -> glyph */
    let map = null;
    for (let i = 0, n = u16(tab.cmap + 2), best = 0; i < n; i++) {
        const o = tab.cmap + 4 + i * 8, p = u16(o), e = u16(o + 2), at = tab.cmap + u32(o + 4), f = u16(at), rank = (p === 0 || (p === 3 && (e === 1 || e === 10))) ? (f === 12 ? 2 : f === 4 ? 1 : 0) : 0;
        if (rank > best) { best = rank; map = { f, at }; }
    }
    if (!map) throw new Error('no character table');
    const gid = (c) => {
        const at = map.at;
        if (map.f === 12) { for (let i = 0, n = u32(at + 12); i < n; i++) { const o = at + 16 + i * 12; if (c <= u32(o + 4)) return c >= u32(o) ? u32(o + 8) + c - u32(o) : 0; } return 0; }
        const x2 = u16(at + 6), end = at + 14, start = end + x2 + 2, delta = start + x2, range = delta + x2;
        for (let i = 0; i < x2; i += 2) if (c <= u16(end + i)) {
            if (c < u16(start + i)) return 0;
            const r = u16(range + i), g = r ? u16(range + i + r + (c - u16(start + i)) * 2) : c;
            return g ? (g + u16(delta + i)) & 65535 : 0;
        }
        return 0;
    };
    const pen = () => {
        const lines = []; let x = 0, y = 0, sx = 0, sy = 0;
        const to = (a, c) => { if (a !== x || c !== y) lines.push([x, y, a, c]); x = a; y = c; };
        const p = { lines, close() { to(sx, sy); }, move(a, c) { p.close(); x = sx = a; y = sy = c; }, line: to,
            cubic(a, c, d, e, f, g) { const x0 = x, y0 = y; for (let i = 1; i <= 8; i++) { const t = i / 8, u = 1 - t; to(u * u * u * x0 + 3 * u * u * t * a + 3 * u * t * t * d + t * t * t * f, u * u * u * y0 + 3 * u * u * t * c + 3 * u * t * t * e + t * t * t * g); } },
            quad(a, c, d, e) { const x0 = x, y0 = y; for (let i = 1; i <= 6; i++) { const t = i / 6, u = 1 - t; to(u * u * x0 + 2 * u * t * a + t * t * d, u * u * y0 + 2 * u * t * c + t * t * e); } } };
        return p;
    };
    const outline = tab['CFF '] ? cff(b, tab['CFF '], pen) : glyf(b, tab, long, pen);
    return { units, glyph(ch) { const g = gid(ch.codePointAt(0)); return g ? { adv: u16(tab.hmtx + Math.min(g, nAdv - 1) * 4), lines: outline(g) } : null; } };
}

function glyf(b, tab, long, pen) {
    const i16 = (o) => b.readInt16BE(o), u16 = (o) => b.readUInt16BE(o), at = (g) => tab.glyf + (long ? b.readUInt32BE(tab.loca + g * 4) : u16(tab.loca + g * 2) * 2);
    const one = (g, p, m, deep) => {
        let o = at(g); if (at(g + 1) <= o || deep > 5) return;
        const n = i16(o); o += 10;
        const T = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
        if (n < 0) {
            for (let f = 32; f & 32;) {
                f = u16(o); const c = u16(o + 2); o += 4;
                let dx = 0, dy = 0, a = 1, d = 1, bb = 0, cc = 0;
                if (f & 1) { dx = i16(o); dy = i16(o + 2); o += 4; } else { dx = b.readInt8(o); dy = b.readInt8(o + 1); o += 2; }
                const q = () => { const v = i16(o) / 16384; o += 2; return v; };
                if (f & 8) a = d = q(); else if (f & 64) { a = q(); d = q(); } else if (f & 128) { a = q(); bb = q(); cc = q(); d = q(); }
                const t = T(f & 2 ? dx : 0, f & 2 ? dy : 0);
                one(c, p, [m[0] * a + m[2] * bb, m[1] * a + m[3] * bb, m[0] * cc + m[2] * d, m[1] * cc + m[3] * d, t[0], t[1]], deep + 1);
            }
            return;
        }
        const ends = []; for (let i = 0; i < n; i++, o += 2) ends.push(u16(o));
        o += 2 + u16(o);
        const N = n ? ends[n - 1] + 1 : 0, fl = [], xs = [], ys = [];
        while (fl.length < N) { const f = b[o++]; fl.push(f); if (f & 8) for (let r = b[o++]; r--;) fl.push(f); }
        const read = (out, s, same) => { let v = 0; for (let i = 0; i < N; i++) { if (fl[i] & s) { const d = b[o++]; v += fl[i] & same ? d : -d; } else if (!(fl[i] & same)) { v += i16(o); o += 2; } out.push(v); } };
        read(xs, 2, 16); read(ys, 4, 32);
        for (let c = 0, s = 0; c < n; s = ends[c++] + 1) {
            const pts = []; for (let i = s; i <= ends[c]; i++) pts.push(T(xs[i], ys[i]).concat(fl[i] & 1));
            if (pts.length < 2) continue;
            const mid = (a, d) => [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2, 1], k = pts.findIndex((q) => q[2]), ring = k < 0 ? [mid(pts[0], pts[pts.length - 1])].concat(pts) : pts.slice(k).concat(pts.slice(0, k));
            ring.push(ring[0]); p.move(ring[0][0], ring[0][1]);
            for (let i = 1; i < ring.length; i++) { const q = ring[i]; if (q[2]) p.line(q[0], q[1]); else { const e = ring[i + 1][2] ? ring[++i] : mid(q, ring[i + 1]); p.quad(q[0], q[1], e[0], e[1]); } }
        }
    };
    return (g) => { const p = pen(); one(g, p, [1, 0, 0, 1, 0, 0], 0); p.close(); return p.lines; };
}

function cff(b, base, pen) {
    const index = (o) => { const n = b.readUInt16BE(o), z = b[o + 2], v = (i) => b.readUIntBE(o + 3 + i * z, z), d = o + 2 + (n + 1) * z; return n ? { n, end: d + v(n), at: (i) => [d + v(i), d + v(i + 1)] } : { n: 0, end: o + 2 }; };
    const dict = (o, end) => {
        const out = {}; let st = [];
        while (o < end) {
            const c = b[o++];
            if (c <= 21) { out[c === 12 ? 1200 + b[o++] : c] = st; st = []; } else if (c === 28) { st.push(b.readInt16BE(o)); o += 2; } else if (c === 29) { st.push(b.readInt32BE(o)); o += 4; } else if (c === 30) { let s = ''; for (let go = true; go;) { const x = b[o++]; [x >> 4, x & 15].forEach((k) => { if (k === 15) go = false; else if (go) s += '0123456789.EE -'[k] + (k === 12 ? '-' : ''); }); } st.push(+s); } else if (c <= 246) st.push(c - 139); else if (c <= 250) st.push((c - 247) * 256 + b[o++] + 108); else st.push(-(c - 251) * 256 - b[o++] - 108);
        }
        return out;
    };
    const tops = index(index(base + b[base + 2]).end), top = dict.apply(null, tops.at(0)), gs = index(index(tops.end).end), cs = index(base + top[17][0]);
    const priv = (d) => { const p = d[18]; if (!p) return { n: 0 }; const o = base + p[1], q = dict(o, o + p[0]); return q[19] ? index(o + q[19][0]) : { n: 0 }; };
    let subrs;
    if (top[1236]) {        // more than one private part
        const fa = index(base + top[1236][0]), subs = [], s = base + top[1237][0];
        for (let i = 0; i < fa.n; i++) subs.push(priv(dict.apply(null, fa.at(i))));
        subrs = (g) => { if (b[s] === 0) return subs[b[s + 1 + g]]; for (let i = 0, n = b.readUInt16BE(s + 1); i < n; i++) if (g < b.readUInt16BE(s + 6 + i * 3)) return subs[b[s + 5 + i * 3]]; return subs[0]; };
    } else { const one = priv(top); subrs = () => one; }
    const bias = (x) => (x.n < 1240 ? 107 : x.n < 33900 ? 1131 : 32768);
    return (g) => {
        const p = pen(), ls = subrs(g); let st = [], x = 0, y = 0, hints = 0, done = false;
        const mv = (dx, dy) => { x += dx; y += dy; p.move(x, y); }, ln = (dx, dy) => { x += dx; y += dy; p.line(x, y); };
        const cv = (a, c, d, e, f, h) => { const x1 = x + a, y1 = y + c, x2 = x1 + d, y2 = y1 + e; x = x2 + f; y = y2 + h; p.cubic(x1, y1, x2, y2, x, y); };
        const run = (r, deep) => {
            let o = r[0];
            while (o < r[1] && !done) {
                const c = b[o++];
                if (c === 28) { st.push(b.readInt16BE(o)); o += 2; continue; }
                if (c >= 32) { if (c <= 246) st.push(c - 139); else if (c <= 250) st.push((c - 247) * 256 + b[o++] + 108); else if (c <= 254) st.push(-(c - 251) * 256 - b[o++] - 108); else { st.push(b.readInt32BE(o) / 65536); o += 4; } continue; }
                const s = st; let i = 0;
                if (c === 10 || c === 29) { const k = c === 10 ? ls : gs, q = st.pop() + bias(k); if (deep < 11 && q >= 0 && q < k.n) run(k.at(q), deep + 1); continue; }
                if (c === 11) return;
                if (c === 1 || c === 3 || c === 18 || c === 23) hints += s.length >> 1;
                else if (c === 19 || c === 20) { hints += s.length >> 1; o += (hints + 7) >> 3; } else if (c === 21) mv(s[s.length - 2], s[s.length - 1]); else if (c === 22) mv(s[s.length - 1], 0); else if (c === 4) mv(0, s[s.length - 1]); else if (c === 14) done = true;
                else if (c === 5) for (; i + 1 < s.length; i += 2) ln(s[i], s[i + 1]);
                else if (c === 6 || c === 7) for (let h = c === 6; i < s.length; i++, h = !h) ln(h ? s[i] : 0, h ? 0 : s[i]);
                else if (c === 8 || c === 24) { for (; i + 5 < s.length; i += 6) cv(s[i], s[i + 1], s[i + 2], s[i + 3], s[i + 4], s[i + 5]); if (c === 24) ln(s[i], s[i + 1]); } else if (c === 25) { for (; i + 7 < s.length; i += 2) ln(s[i], s[i + 1]); cv(s[i], s[i + 1], s[i + 2], s[i + 3], s[i + 4], s[i + 5]); } else if (c === 26) { let d = 0; if (s.length & 1) d = s[i++]; for (; i + 3 < s.length; i += 4, d = 0) cv(d, s[i], s[i + 1], s[i + 2], 0, s[i + 3]); } else if (c === 27) { let d = 0; if (s.length & 1) d = s[i++]; for (; i + 3 < s.length; i += 4, d = 0) cv(s[i], d, s[i + 1], s[i + 2], s[i + 3], 0); } else if (c === 30 || c === 31) for (let h = c === 31; i + 3 < s.length; i += 4, h = !h) { const l = s.length - i === 5 ? s[i + 4] : 0; if (h) cv(s[i], 0, s[i + 1], s[i + 2], l, s[i + 3]); else cv(0, s[i], s[i + 1], s[i + 2], s[i + 3], l); } else if (c === 12) {
                    const e = b[o++];
                    if (e === 35) { cv(s[0], s[1], s[2], s[3], s[4], s[5]); cv(s[6], s[7], s[8], s[9], s[10], s[11]); } else if (e === 34) { cv(s[0], 0, s[1], s[2], s[3], 0); cv(s[4], 0, s[5], -s[2], s[6], 0); } else if (e === 36) { cv(s[0], s[1], s[2], s[3], s[4], 0); cv(s[5], 0, s[6], s[7], s[8], -(s[1] + s[3] + s[7])); } else if (e === 37) { const dx = s[0] + s[2] + s[4] + s[6] + s[8], dy = s[1] + s[3] + s[5] + s[7] + s[9], h = Math.abs(dx) > Math.abs(dy); cv(s[0], s[1], s[2], s[3], s[4], s[5]); cv(s[6], s[7], s[8], s[9], h ? s[10] : -dx, h ? -dy : s[10]); }
                }
                st = [];
            }
        };
        run(cs.at(g), 0); p.close();
        return p.lines;
    };
}

/** one letter's coverage: { x, y, w, h, a } around the pen on the baseline, y down */
function raster(lines, k) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    lines.forEach((l) => { x0 = Math.min(x0, l[0], l[2]); x1 = Math.max(x1, l[0], l[2]); y0 = Math.min(y0, -l[1], -l[3]); y1 = Math.max(y1, -l[1], -l[3]); });
    if (!lines.length) return { x: 0, y: 0, w: 0, h: 0, a: null };
    const X = Math.floor(x0 * k), Y = Math.floor(y0 * k), w = Math.ceil(x1 * k) - X + 1, h = Math.ceil(y1 * k) - Y + 1, acc = new Float64Array(w * h + 1);
    lines.forEach((l) => {        // each edge adds the area to its right, summed along the row below
        let ax = l[0] * k - X, ay = -l[1] * k - Y, bx = l[2] * k - X, by = -l[3] * k - Y, dir = 1;
        if (ay === by) return;
        if (ay > by) { [ax, ay, bx, by] = [bx, by, ax, ay]; dir = -1; }
        const s = (bx - ax) / (by - ay);
        for (let r = Math.floor(ay); r < by; r++) {
            const t = Math.max(ay, r), e = Math.min(by, r + 1); let p = ax + (t - ay) * s, q = ax + (e - ay) * s;
            const dy = (e - t) * dir; if (p > q) { const z = p; p = q; q = z; }
            const i = Math.floor(p), j = Math.floor(q), o = r * w;
            if (i === j || q === p) { const m = 1 - ((p + q) / 2 - i); acc[o + i] += dy * m; acc[o + i + 1] += dy * (1 - m); } else {
                let before = 0;
                for (let c = i; c <= j + 1; c++) { const area = (v) => (v <= p ? 0 : v >= q ? v - (p + q) / 2 : (v - p) * (v - p) / (2 * (q - p))), now = area(c + 1) - area(c); acc[o + c] += dy * (now - before); before = now; }
            }
        }
    });
    const a = Buffer.alloc(w * h);
    for (let r = 0; r < h; r++) for (let c = 0, v = 0; c < w; c++) { v += acc[r * w + c]; a[r * w + c] = Math.min(255, Math.round(Math.abs(v) * 255)); }
    return { x: X, y: Y, w, h, a };
}

const CHARS = (() => { let s = ''; for (let c = 32; c < 127; c++) s += String.fromCharCode(c); return s + '°·–…'; })();
function bake(font, sizes, chars) {
    const W = 1024, got = Array.from(chars || CHARS).map((ch) => ({ ch, g: font.glyph(ch) })).filter((q) => q.g);
    if (got.length < 90) throw new Error('only ' + got.length + ' letters in it');
    return sizes.map((size) => {
        const k = size / font.units, glyphs = {}, put = []; let x = 0, y = 0, row = 0;
        got.forEach((q) => {
            const r = raster(q.g.lines, k);
            if (x + r.w > W) { x = 0; y += row + 1; row = 0; }
            glyphs[q.ch.codePointAt(0)] = r.a ? [x, y, r.w, r.h, r.x, r.y, q.g.adv * k] : [0, 0, 0, 0, 0, 0, q.g.adv * k];
            if (r.a) { put.push([x, y, r]); x += r.w + 1; row = Math.max(row, r.h); }
        });
        const H = y + row + 1, alpha = Buffer.alloc(W * H);
        put.forEach((p) => { for (let i = 0; i < p[2].h; i++) p[2].a.copy(alpha, (p[1] + i) * W + p[0], i * p[2].w, (i + 1) * p[2].w); });
        return { size, ascent: Math.round(size * 0.95), descent: Math.round(size * 0.25), atlasW: W, atlasH: H, glyphs, alpha };
    });
}

/** the car's font file: the first of `names` anywhere under `dirs` that this app may read */
function find(dirs, names, log) {
    const hit = {}; let seen = 0;
    const walk = (d, deep) => {
        let l; try { l = fs.readdirSync(d); } catch (e) { return; }
        l.forEach((n) => {
            if (names.indexOf(n) >= 0) { const f = path.join(d, n); try { fs.accessSync(f, fs.constants.R_OK); hit[n] = hit[n] || f; } catch (e) { if (log) log.info(f + ': ' + e.code); } } else if (deep && ++seen < 8000 && !/\./.test(n)) walk(path.join(d, n), deep - 1);
        });
    };
    for (const d of dirs) { walk(d[0], d[1]); if (hit[names[0]]) break; }
    return names.map((n) => hit[n]).find(Boolean) || null;
}
module.exports = { parse, bake, raster, find, CHARS };
