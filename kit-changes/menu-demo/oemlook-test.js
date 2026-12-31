'use strict';
// node8 oemlook-test.js <dist/menu_demo/source/javascript> [real pack folder]: the helper's copies, with made-up pictures: there, missing, broken
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), Module = require('module'), js = path.resolve(process.argv[2]);
const load = Module._load; Module._load = function (r) { return r === './kit/mgu' ? { run() {} } : load.apply(this, arguments); };
const L = require(js + '/kit/oemlook'), { Menu } = require(js + '/kit/menu'), { Recorder } = require(js + '/kit/record'), fonts = require(js + '/kit/fonts'); Object.assign(fonts.alias, { label: 'hind', light: 'hindl', bold: 'hind', num: 'hind' });
/** pixels packed as LZ4 (what repeats the pixel before it is a match), in a pack like the car's */
const pack = (w, h, px) => {
    const n = px.length, out = [], more = (v) => { for (v -= 15; v >= 255; v -= 255) out.push(255); out.push(v); };
    for (let i = 0, from = 0; i <= n;) {
        let k = 0; if (i >= 4) while (i + k < n && px[i + k] === px[i + k - 4]) k++;
        if (k < 12 && i < n) { i++; continue; }
        const lit = i - from, m = i < n ? k - 4 : 0; out.push(Math.min(15, lit) << 4 | Math.min(15, m)); if (lit >= 15) more(lit); for (; from < i; from++) out.push(px[from]);
        if (i >= n) break; out.push(4, 0); if (m >= 15) more(m); i += k; from = i; if (i >= n) break;
    }
    const blob = Buffer.from(out), head = Buffer.alloc(56); head.writeUInt32LE(w, 0); head.writeUInt32LE(h, 4); head.writeUInt32LE(5, 8); Buffer.from([0, 1, 2, 3]).copy(head, 12);
    head.writeUInt32LE(n, 40); head.writeUInt32LE(blob.length, 44); head.writeUInt32LE(56, 48); head.writeUInt32LE(blob.length + 49, 52); return Buffer.concat([head, Buffer.alloc(49), blob]);
};
const icon = (fill) => { const px = Buffer.alloc(84 * 84 * 2); for (let y = 20; y < 60; y++) for (let x = 20; x < 64; x++) px[(y * 84 + x) * 2 + 1] = fill + (y > 50 ? 1 : 0); return pack(84, 84, px); };
const lines = (w, h) => { const px = Buffer.alloc(w * h * 4), dot = (x, y) => { for (const d of [0, 1]) px[((h - 1 - y) * w + Math.round(x) + d) * 4] = 255; }; for (let x = 40; x < 240; x++) { dot(x, 300); dot(x, 301); } for (let y = 300; y < 500; y++) dot(240 + (y - 300) * Math.tan(Math.PI / 6), y); return pack(w, h, px); };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'look')), put = (n, b) => { try { fs.mkdirSync(path.dirname(path.join(dir, n))); } catch (e) { /* there */ } fs.writeFileSync(path.join(dir, n), b); };
const index = (names) => put('index.json', JSON.stringify({ v: 1, files: names.reduce((o, n) => { o[n] = {}; return o; }, {}), other: 1 }));
const line = [[[4, 8], [24, 8]]], said = [], menu = () => new Menu({ items: [{ key: 'a', name: 'A', icon: line, oem: ['None', 'Two', 'One'] }, { key: 'b', name: 'B', icon: line, oem: ['Gone'] }, { key: 'c', name: 'C', icon: line }], page: () => ({ rows: [] }) });
const look = () => { const m = menu(); m.useLook(L.open(dir), { info(s) { said.push(s); } }); const cv = new Recorder(1440, 382); let n = 0; const p = cv.polyline; cv.polyline = function (q, w) { if (w === 1.6) n++; return p.apply(this, arguments); }; m.draw(cv); m.own = n; return m; };
let bad = 0; const t = (n, f) => { try { f(); console.log('ok   ' + n); } catch (e) { bad++; console.log('FAIL ' + n + ': ' + e.stack.split('\n').slice(0, 3).join('\n')); } };
const NAMES = ['icons/One.res', 'icons/Two.res', 'icons/Bad.res', 'm/id8_Background_Stage.res', 'm/id8_panel_selectionbar.res'];
t('no helper: our own shapes', () => { assert.strictEqual(L.open(dir), null); const m = look(); assert.strictEqual(m.own, 3); });
put('icons/One.res', icon(200)); put('icons/Two.res', icon(90)); put('icons/Bad.res', Buffer.from('nothing')); put('m/id8_Background_Stage.res', lines(2880, 960)); put('m/id8_panel_selectionbar.res', lines(400, 960)); index(NAMES);
t('icons: the best one there, the right way up', () => { const g = L.open(dir).icon(['None', 'Two']); assert.strictEqual(g.alpha[30 * 84 + 30], 91); assert.strictEqual(g.alpha[50 * 84 + 30], 90); const m = look(); assert.strictEqual(m.own, 2); assert.strictEqual(m.glyphs.join('|'), '\ue000||'); assert(/1 of 3 icons \(not b, c\), lines yes, menu lines yes/.test(said.pop())); });
t('lines: level and slanted, in place', () => { const l = look().lines; assert.strictEqual(l.length, 2, JSON.stringify(l)); const n = (a, b) => assert(Math.abs(a - b) < 1.6, a + ' is not ' + b); n(l[0][0][0], 20); n(l[0][0][1], 112.5); n(l[0][1][0], 120.5); n(l[1][0][1], 112); n(l[1][1][1], 212); n(l[1][1][0], 178); });
t('broken: short file, other sizes, not in the index, other version', () => {
    const b = fs.readFileSync(dir + '/icons/Two.res'); put('icons/Two.res', b.slice(0, 150)); let m = look(); assert.strictEqual(m.glyphs[0], '\ue000'); assert.strictEqual(L.open(dir).icon(['Two', 'Bad']), null);
    put('m/id8_Background_Stage.res', lines(1000, 960)); m = look(); assert(m.lines.length > 5); assert.strictEqual(m.colLines.length, 2);
    index(['icons/Bad.res', 'icons/Never.res']); m = look(); assert.strictEqual(m.own, 3); put('index.json', '{"v":2,"files":{}}'); assert.strictEqual(L.open(dir), null); put('index.json', '{"v":1'); assert.strictEqual(L.open(dir), null); put('index.json', '{"v":1,"files":5}'); assert.strictEqual(L.open(dir), null);
});
if (process.argv[3]) t('the real lines', () => { const R = process.argv[3]; put('m/id8_Background_Stage.res', fs.readFileSync(R + '/background/Stage/id8_Background_Stage/bitmaps.res')); put('m/id8_panel_selectionbar.res', fs.readFileSync(R + '/panel/id8_panel_selectionbar/bitmaps.res')); index(NAMES); const at = Date.now(), m = look(); assert.strictEqual(m.lines.length, 29); assert.strictEqual(m.colLines.length, 6); console.log('     ' + (Date.now() - at) + ' ms, kept in ' + dir); });
console.log(bad ? bad + ' FAILED' : 'all passed on ' + process.version); process.exit(bad ? 1 : 0);
