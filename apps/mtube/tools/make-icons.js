'use strict';
// make-icons.js - Google's Material Symbols (Apache 2.0) as shapes the kit can draw: node make-icons.js <folder rounded/ of
// @material-symbols/svg-400> <kit/runtime> <out.js>. Curves become short lines, a hole is joined to its outline by a cut,
// and each shape is cut into triangles here, so that the car need not.
const fs = require('fs'), path = require('path');
const [dir, kit, out] = process.argv.slice(2), { triangulate } = require(path.resolve(kit, 'record.js'));
const USE = { home: 'home', homeOn: 'home-fill', subs: 'subscriptions', subsOn: 'subscriptions-fill', library: 'video_library', libraryOn: 'video_library-fill', settings: 'settings', settingsOn: 'settings-fill', search: 'search', searchOn: 'search',
    prev: 'skip_previous-fill', next: 'skip_next-fill', back: 'replay_10', fwd: 'forward_10', play: 'play_arrow-fill', pause: 'pause-fill', wide: 'fullscreen', small: 'fullscreen_exit', left: 'arrow_back', close: 'close', cast: 'cast' };
const NEAR = 3;   // of 960: a sixth of a pixel on the screen
const area = (p) => { let a = 0; p.forEach((q, i) => { const r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; }); return a / 2; };
const has = (p, x, y) => { let c = false; p.forEach((a, i) => { const b = p[(i + 1) % p.length]; if ((a[1] <= y) !== (b[1] <= y) && x < a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])) c = !c; }); return c; };
function rings(d) {
    const t = d.match(/[a-zA-Z]|-?(?:\d*\.\d+|\d+)(?:e-?\d+)?/g), all = []; let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, cur = null, last = null, kind = '';
    const n = () => Number(t[i++]), to = (X, Y) => { x = X; y = Y; cur.push([x, y]); };
    const curve = (f, deg) => { const steps = (function go(k) { let worst = 0; for (let j = 0; j < k; j++) { const a = f(j / k), b = f((j + 1) / k), m = f((j + 0.5) / k); worst = Math.max(worst, Math.hypot(m[0] - (a[0] + b[0]) / 2, m[1] - (a[1] + b[1]) / 2)); } return worst > NEAR && k < 24 ? go(k + 1) : k; }(1)); for (let j = 1; j <= steps; j++) { const p = f(j / steps); to(p[0], p[1]); } kind = deg; };
    const quad = (x1, y1, X, Y) => { const a = x, b = y; last = [x1, y1]; curve((s) => [(1 - s) * (1 - s) * a + 2 * s * (1 - s) * x1 + s * s * X, (1 - s) * (1 - s) * b + 2 * s * (1 - s) * y1 + s * s * Y], 'q'); };
    const cube = (x1, y1, x2, y2, X, Y) => { const a = x, b = y; last = [x2, y2]; curve((s) => { const r = 1 - s; return [r * r * r * a + 3 * r * r * s * x1 + 3 * r * s * s * x2 + s * s * s * X, r * r * r * b + 3 * r * r * s * y1 + 3 * r * s * s * y2 + s * s * s * Y]; }, 'c'); };
    while (i < t.length) {
        if (/[a-zA-Z]/.test(t[i])) cmd = t[i++];
        const rel = cmd === cmd.toLowerCase(), ox = rel ? x : 0, oy = rel ? y : 0, c = cmd.toUpperCase();
        if (c === 'Z') { x = sx; y = sy; kind = ''; continue; }
        if (c === 'M') { x = ox + n(); y = oy + n(); sx = x; sy = y; cur = [[x, y]]; all.push(cur); cmd = rel ? 'l' : 'L'; kind = ''; } else if (c === 'L') { to(ox + n(), oy + n()); kind = ''; } else if (c === 'H') { to(ox + n(), y); kind = ''; } else if (c === 'V') { to(x, oy + n()); kind = ''; } else if (c === 'Q') quad(ox + n(), oy + n(), ox + n(), oy + n());
        else if (c === 'T') { const l = kind === 'q' ? [2 * x - last[0], 2 * y - last[1]] : [x, y]; quad(l[0], l[1], ox + n(), oy + n()); } else if (c === 'C') cube(ox + n(), oy + n(), ox + n(), oy + n(), ox + n(), oy + n()); else if (c === 'S') { const l = kind === 'c' ? [2 * x - last[0], 2 * y - last[1]] : [x, y]; cube(l[0], l[1], ox + n(), oy + n(), ox + n(), oy + n()); } else throw new Error('path ' + cmd);
    }
    return all.map((r) => r.filter((p, k) => { const q = r[(k + 1) % r.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.5; })).filter((r) => r.length > 2);
}
/** the hole joined to the outline by a cut from its rightmost point straight to the right */
function join(p, h) {
    if (area(p) * area(h) > 0) h = h.slice().reverse();
    let k = 0; h.forEach((q, i) => { if (q[0] > h[k][0]) k = i; });
    const [hx, hy] = h[k]; let at = null;
    p.forEach((a, i) => { const b = p[(i + 1) % p.length]; if ((a[1] <= hy) === (b[1] <= hy)) return; const X = a[0] + (hy - a[1]) * (b[0] - a[0]) / (b[1] - a[1]); if (X > hx && (!at || X < at.X)) at = { X, i }; });
    return p.slice(0, at.i + 1).concat([[at.X, hy]], h.slice(k), h.slice(0, k + 1).map((q, i, l) => (i === l.length - 1 ? [q[0], q[1] + 0.01] : q)), [[at.X, hy + 0.01]], p.slice(at.i + 1));
}
const res = {};
Object.keys(USE).forEach((name) => {
    const all = rings(/<path d="([^"]+)"/.exec(fs.readFileSync(path.join(dir, USE[name] + '.svg'), 'utf8'))[1]).map((r) => r.map((p) => [p[0] - 480, p[1] + 480]));
    const depth = (r) => all.filter((o) => o !== r && has(o, r[0][0], r[0][1])).length, tris = []; let want = 0;
    all.filter((r) => depth(r) % 2 === 0).forEach((o) => {
        let p = o; want += Math.abs(area(o));
        all.filter((h) => depth(h) === depth(o) + 1 && has(o, h[0][0], h[0][1])).sort((a, b) => Math.max(...b.map((q) => q[0])) - Math.max(...a.map((q) => q[0]))).forEach((h) => { p = join(p, h); want -= Math.abs(area(h)); });
        tris.push(...triangulate(p));
    });
    const got = tris.reduce((s, q) => s + Math.abs(area(q)), 0);
    if (Math.abs(got / want - 1) > 0.004) throw new Error(name + ': cut wrong, ' + got / want);
    res[name] = [].concat(...tris.map((q) => [].concat(...(area(q) < 0 ? [q[0], q[2], q[1]] : q)))).map(Math.round);
    console.log(name, tris.length);
});
fs.writeFileSync(out, '\'use strict\';\n/** Google\'s Material Symbols, Rounded (github.com/google/material-design-icons, Apache License 2.0), cut into triangles by tools/make-icons.js. The box is 960 wide, its middle at 0, 0 */\nmodule.exports = {\n' + Object.keys(res).map((k) => '    ' + k + ': [' + res[k].join(',') + ']').join(',\n') + '\n};\n');
