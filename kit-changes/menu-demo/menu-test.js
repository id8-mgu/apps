'use strict';
// node8 menu-test.js <dist/menu_demo/source/javascript>: every control of kit/runtime/menu.js, by finger and by knob, on both sides
const assert = require('assert'), path = require('path'), Module = require('module'), js = path.resolve(process.argv[2]);
const load = Module._load; Module._load = function (r) { return r === './kit/mgu' ? { run() {} } : load.apply(this, arguments); };
const { Recorder } = require(js + '/kit/record'), { Knob, H } = require(js + '/kit/menu'), { menu, S } = require(js + '/app.js');
const REAL = Date.now; let clock = REAL(); Date.now = () => clock;
const F = Object.assign({}, S), fonts = require(js + '/kit/fonts'); Object.assign(fonts.alias, { label: 'hind', light: 'hindl', bold: 'hind', num: 'hind' });
let cv, said, bad = 0;
const draw = () => { cv = new Recorder(1440, 382); said = []; const tx = cv.text; cv.text = function (s, x, y, size, c, o) { said.push(String(s)); return tx.apply(this, arguments); }; menu.draw(cv); return cv; };
const key = (k) => { draw(); return cv.targets.filter((q) => q.key === k)[0]; }, tap = (k) => { const x = key(k); assert(x, 'no ' + k + ' among ' + cv.targets.map((q) => q.key).join(' ')); x.run(); draw(); };
const on = (s) => { draw(); assert(said.some((q) => q === s), s + ' is not in ' + said.join('|')); };
const knob = (l) => l.forEach((a) => { if (typeof a === 'number') menu.turn(a); else if (a === '*') menu.press(); else menu.push(a); draw(); });
const t = (name, f) => [false, true].forEach((right) => {
    Object.assign(S, F, { right, game: [], pickRow: -1 }); menu.o.hide = undefined; menu.pop = null; menu.msg = null; menu.knob = false; menu.open('rows'); draw();
    try { f(right, right ? 'right' : 'left', right ? 'left' : 'right'); console.log('ok   ' + name + ', menu ' + (right ? 'right' : 'left')); } catch (e) { bad++; console.log('FAIL ' + name + ', menu ' + (right ? 'right' : 'left') + ': ' + e.stack.split('\n').slice(0, 4).join('\n')); }
});
t('by finger: rows, ticks, switches, not available, page inside', () => {
    tap('plain'); assert.strictEqual(S.ran, 1); tap('tick'); assert(!S.tick); tap('sw'); assert(!S.sw); menu.side.y = 200; assert(!key('dead') && !key('read') && !key('deadsw'));
    tap('sub'); on('A PAGE INSIDE'); assert(!key('menu-rows')); tap('back'); on('Tick box');
});
t('by knob: headings skipped, not available does nothing, page inside and back', (r, menuWay, away) => {
    knob([2]); assert.strictEqual(menu.rows[menu.foc].r.key, 'sw'); knob([1]); assert.strictEqual(menu.rows[menu.foc].r.key, 'sub'); knob([-1]); assert.strictEqual(menu.rows[menu.foc].r.key, 'sw'); knob([2, '*']); assert.strictEqual(S.ran, 0);
    knob([-9]); assert.strictEqual(menu.foc, 0); knob([99]); assert.strictEqual(menu.rows[menu.foc].r.key, 'ask'); knob([-99, 3, '*']); on('A PAGE INSIDE'); knob(['*']); assert.strictEqual(S.ran, 1); knob([menuWay]); on('Tick box');
    knob([menuWay]); assert.strictEqual(menu.zone, 'menu'); knob([1, '*']); on('Volume: 40 %'); knob([menuWay, away]); assert.strictEqual(menu.zone, 'list');
});
t('hiding the list', (r, menuWay, away) => {
    tap('main'); assert(menu.full && !key('plain')); tap('main'); assert(!menu.full); tap('menu-rows'); assert(menu.full); tap('menu-rows'); assert(!menu.full); tap('main'); tap('menu-sliders'); assert(!menu.full);
    knob([away]); assert(menu.full); knob(['*', 1]); knob([menuWay]); assert(!menu.full && menu.zone === 'list');
    menu.o.hide = false; assert(!key('main')); knob([away]); assert(!menu.full); tap('menu-sliders'); assert(!menu.full);
});
t('a question', () => {
    menu.side.y = 400; tap('ask'); assert(cv.targets.every((q) => /^pop/.test(q.key))); tap('pop-no'); assert.strictEqual(S.ran, 0);
    knob([-99, 99, '*', '*']); assert(menu.pop, 'the press that opened it does not answer it'); clock += 500; knob([1, '*']); assert(!menu.pop); assert.strictEqual(S.ran, 0); knob(['*']); clock += 500; knob(['*']); assert.strictEqual(S.ran, 99); on('Deleted'); clock += 9000; draw(); assert(said.indexOf('Deleted') < 0);
});
t('a question that lights Cancel first', () => { let n = 0; menu.ask({ title: 'Sure?', yes: 'Yes', safe: true, run: () => { n++; } }); draw(); clock += 500; knob(['*']); assert(!menu.pop && n === 0); menu.ask({ title: 'Sure?', yes: 'Yes', safe: true, run: () => { n++; } }); draw(); clock += 500; knob([-1, '*']); assert.strictEqual(n, 1); });
t('drop-down', () => {
    menu.open('sliders'); draw(); menu.scroll(900); tap('pick'); on('Choice a'); tap('pick-c'); assert.strictEqual(S.pick, 'c'); draw(); assert(said.indexOf('Choice a') < 0); on('Choice c');
    knob(['*']); assert.strictEqual(menu.rows[menu.foc].r.label, 'Choice c'); knob([-1, '*']); assert.strictEqual(S.pick, 'b'); assert.strictEqual(menu.rows[menu.foc].r.key, 'pick');
    const pp = menu.o.page; let got = -1; menu.o.page = () => ({ rows: [{ key: 'long', label: 'Long', choices: Array.from({ length: 14 }, (x, i) => ({ key: 'l' + i, label: 'L' + i, on: i === got, run: () => { got = i; } })) }].concat(Array.from({ length: 12 }, (x, i) => ({ key: 'z' + i, label: 'Z' + i })), [{ key: 'bare', swatches: [{ key: 'b0', colour: '#ffffff', run() {} }] }]) });
    menu.open('sliders'); draw(); tap('long'); draw(); menu.side.y = 700; tap('l12'); assert.strictEqual(got, 12); assert(key('long'), 'its own row is in sight again'); menu.scroll(9999); assert(key('b0')); assert(said.indexOf('undefined') < 0, 'a row without a name'); menu.o.page = pp; menu.open('sliders'); draw(); menu.scroll(900); draw();
    tap('pick'); menu.scroll(900); tap('side'); draw(); assert(said.indexOf('Choice a') < 0, 'one open at a time'); assert.strictEqual(menu.rows[menu.foc].r.on, true);
});
t('sliders', () => {
    menu.open('sliders'); tap('vol-more'); assert.strictEqual(S.vol, 45); tap('vol-less'); tap('vol-less'); assert.strictEqual(S.vol, 35);
    knob([-9, 1, -1, '*', 20]); assert.strictEqual(S.vol, 100, 'stops at the end'); knob(['*', 1]); assert.strictEqual(S.vol, 100); assert.strictEqual(menu.foc, 1); knob(['*', -3]); assert.strictEqual(S.bal, -3); knob([99]); assert.strictEqual(S.bal, 10); knob(['*']);
    menu.side.y = 0; draw(); const x = menu.px + 75, y = 80; assert.strictEqual(menu.touch(1, x + 100, y), true); menu.touch(2, x + 175, y); assert.strictEqual(S.vol, 50); menu.touch(3, x - 90, y); assert.strictEqual(S.vol, 0);
    menu.touch(1, x + 100, y); menu.touch(2, x + 100, y - 40); draw(); menu.touch(3, x + 300, y - 60); assert.strictEqual(S.vol, 0, 'up is a scroll'); assert(menu.side.y > 0); assert.strictEqual(menu.touch(1, menu.mx + 100, 100), false);
});
t('two lines, marks and colour squares', () => {
    menu.open('more'); draw(); on('Answered, 12 min ago'); on('New'); tap('two'); assert.strictEqual(S.ran, 1); assert.strictEqual(menu.rows[0].h, 92); tap('sq-4'); assert.strictEqual(S.sq, 4);
    knob([-9, 2, '*', 1, 1]); assert.strictEqual(S.sq, 4, 'nothing is chosen before the press'); knob(['*']); assert.strictEqual(S.sq, 6); knob([1]); assert.strictEqual(menu.rows[menu.foc].r.key, 'name'); knob([-1, '*', 9, 1, '*']); assert.strictEqual(S.sq, 7);
});
t('typing a name', (r) => {
    menu.open('more'); draw(); menu.scroll(900); tap('name'); on('My look 3'); assert(cv.targets.every((q) => /^key-/.test(q.key) && q.x >= 0 && q.x + q.w <= 1440 && q.y + q.h <= H));
    ['key- ', 'key-M', 'key-Y', 'key- ', 'key- ', 'key-C', 'key-A', 'key-R', 'key-<', 'key-7'].forEach(tap); on('My Ca7'); tap('key-+'); assert.strictEqual(S.name, 'My Ca7'); assert(!menu.pop);
    tap('name'); tap('key-A'); tap('key--'); assert.strictEqual(S.name, 'My Ca7', 'Cancel'); tap('name'); tap('key-+'); assert.strictEqual(S.name, 'My look 3', 'empty');
    tap('name'); for (let i = 0; i < 30; i++) tap('key-X'); assert.strictEqual(menu.pop.text.length, 18); tap('key--');
    menu.foc = 3; knob(['*', '*']); assert.strictEqual(menu.pop.text, '', 'the press that opened it types nothing'); clock += 500; knob(['*', 1, '*', 'down', '*']); assert(/^Qw[as]$/.test(menu.pop.text), menu.pop.text); knob([-99, '*', 99, '*']); assert(/^Qw[as]1$/.test(S.name), S.name);
});
t('a table, and the knob on the main view', (r, menuWay, away) => {
    menu.open('more'); draw(); tap('line-2'); assert.strictEqual(S.pickRow, 2); assert(!key('line-20')); assert(cv.targets.filter((q) => /^line/.test(q.key)).every((q) => q.y >= 60 && q.y + q.h <= H));
    knob([away]); assert(menu.full); knob([3]); assert.strictEqual(menu.main.y, 180); knob([99]); assert(key('line-39')); assert.strictEqual(menu.main.y, menu.main.max); knob(['*']); assert.strictEqual(S.ran, 10); knob([-99]); assert.strictEqual(menu.main.y, 0); knob([menuWay]); assert(!menu.full);
});
t('the knob turned on the main view', (r, menuWay, away) => { const pg = menu.o.page, d = []; let mine = true; menu.o.page = () => ({ turn: (n) => { d.push(n); return mine; }, main: (l) => l.table({ n: 40, draw() {} }), rows: [{ key: 'a', label: 'A' }] }); draw(); knob([1]); assert.strictEqual(d.length, 0, 'not while the list has it'); knob([away, 2]); assert.deepStrictEqual(d, [2]); assert.strictEqual(menu.main.y, 0); mine = false; knob([1]); assert.strictEqual(menu.main.y, 60); menu.o.page = pg; });
t('a table in part of the main view', () => { const pg = menu.o.page; [[300, undefined], [20, 200]].forEach((q) => { menu.o.page = () => ({ main: (l) => l.table({ n: 30, x: l.x0 + q[0], w: q[1], draw: (i) => ({ key: 'c' + i, run() {} }) }), rows: [] }); const c = key('c0'); assert.strictEqual(c.x, menu.x0 + q[0]); assert.strictEqual(c.w, q[1] || menu.w0 - 300); }); menu.o.page = pg; });
t('the list opens at its lit row', () => { menu.open('far'); draw(); draw(); assert(key('far-25') && !key('far-0')); knob([-99]); assert(key('far-0')); draw(); assert(key('far-0'), 'and stays where it is moved'); });
t("an app's own screen", (r, menuWay, away) => {
    menu.open('play'); draw(); on('A game'); assert(key('menu-rows') && !key('main') && !key('two')); knob([2, '*', 'up']); assert.deepStrictEqual(S.game, [2, '*', 'up']);
    S.game = []; assert.strictEqual(menu.touch(1, 700, 100), true); menu.touch(2, 710, 100); menu.touch(3, 710, 100); assert.strictEqual(menu.touch(2, 1, 1), false); assert.deepStrictEqual(S.game, ['t1', 't2', 't3']);
    S.game = []; knob([away]); assert(!menu.full && menu.zone === 'list'); knob([menuWay]); assert.strictEqual(menu.zone, 'menu'); knob([-9, 1]); knob([away, 5]); assert.deepStrictEqual(S.game, [away, menuWay, 5]); S.game = []; knob([menuWay, -9, '*']); assert.deepStrictEqual(S.game, [menuWay, 'to rows']); assert.strictEqual(menu.key, 'rows');
    menu.open('big'); draw(); assert.strictEqual(cv.targets.length, 0); assert.strictEqual(menu.cw, 1440); knob([menuWay]); assert.strictEqual(menu.zone, 'list'); S.game = []; menu.touch(1, 5, 5); menu.touch(3, 5, 5); assert.deepStrictEqual(S.game, ['t1', 't3']); assert.strictEqual(menu.key, 'more'); draw(); assert(key('two'));
    menu.open('play'); draw(); menu.ask({ title: 'Stop?', yes: 'Stop', run: () => menu.open('more') }); S.game = []; clock += 500; knob([1, 0, '*']); assert.deepStrictEqual(S.game, []); menu.ask({ title: 'Stop?', yes: 'Stop', run: () => menu.open('more') }); draw(); tap('pop-yes'); assert.strictEqual(menu.key, 'more');
});
t('how often it draws', () => {
    let render, seen, made = 0; const ccu = (v) => menu._raw(v); const ctx = { ui: { onVisible(f) { seen = f; }, image: () => { made++; return 1; } }, log: { info() {}, warn() {} }, signals: { watch: () => Promise.resolve() }, onTouch() {}, onScroll() {}, canvas: () => { const c = new Recorder(1440, 382); return c; }, loop: (s, f, r) => { render = r; } };
    const count = (n) => { made = 0; for (let i = 0; i < n; i++) { clock += 17; render(); } return made; };
    const al = Object.assign({}, fonts.alias); menu.run(ctx, { fps: 60 }); Object.assign(fonts.alias, al); const slow = count(60); assert(slow >= 9 && slow <= 11, 'menu ' + slow); menu.open('play'); assert(count(60) >= 59, 'own ' + made); S.still = true; assert(count(60) <= 3, 'still ' + made); 
    const raw = [], own = menu.pg.own, page = menu.o.page, m = { frontRotaryEncoderOperation: 5, frontRotaryEncoderPushButton: 0, frontRotaryEncoderDeflection: 0 }; own.raw = (v) => raw.push(v); menu.o.page = () => ({ own }); draw(); ccu(m); seen('MAIN', false); menu.ask({ title: 'x' }); ccu(m); menu.o.page = page; assert.deepStrictEqual(raw, [m, null]); menu.pop = null;
    menu.open('rows'); render(); const pg = menu.o.page; menu.o.page = () => Object.assign(pg('rows'), { fps: 30 }); draw(); const f = count(60); assert(f >= 29 && f <= 31, 'its own fps ' + f); menu.o.page = pg; draw();
    const al2 = Object.assign({}, fonts.alias); menu.run(Object.assign({}, ctx, { loop: (s, n, q) => { render = q; } }), { fps: 30 }); Object.assign(fonts.alias, al2); made = 0; for (let i = 0; i < 30; i++) { clock += 33; render(); } assert.strictEqual(made, 30, 'an app at 30');
    ccu(m); assert.strictEqual(menu.pg.own, undefined); assert.strictEqual(raw.length, 2);
});
t('a push to the left leaves only from the far left', (r) => {
    let left = 0; menu.onLeave = () => { left++; }; const at = () => (menu.zone === 'menu' ? 'menu' : menu.full ? 'main' : 'list') + (left ? '!' : ''), go = (l) => { left = 0; return l.map((w) => { knob([w]); return at(); }).join(' '); };
    menu.open('rows'); draw(); assert.strictEqual(go(r ? ['left', 'left', 'left', 'right', 'right', 'right', 'left'] : ['left', 'left', 'left', 'right', 'right', 'right', 'left']), r ? 'main main! main! list! menu! menu! list!' : 'menu menu! menu! list! main! main! list!');
    menu.open('inside'); draw(); go(['left']); assert.strictEqual(left, 0); if (r) { assert(menu.full && menu.key === 'inside', 'an inner page hides its list'); knob(['right']); assert.strictEqual(menu.key, 'inside'); knob(['right']); } assert.strictEqual(menu.key, 'rows'); assert.strictEqual(menu.zone, 'list');
    menu.open('sliders'); draw(); menu.scroll(900); tap('pick'); assert(menu.drop); go(['left']); assert(!menu.drop && !left && menu.zone === 'list' && !menu.full); assert.strictEqual(menu.rows[menu.foc].r.key, 'pick');
    menu.ask({ title: 'Q', yes: 'Y' }); draw(); go(['left']); assert(!menu.pop && !left);
    menu.o.hide = false; menu.open('rows'); draw(); assert.strictEqual(go(['left', 'left']), r ? 'list! list!' : 'menu menu!'); menu.open('inside'); draw(); go(['left']); assert(!left && menu.key === 'rows'); menu.o.hide = undefined;
    const pg = menu.o.page; menu.o.page = () => ({ own: { draw() {}, push: () => false } }); menu.open('play'); draw(); assert.strictEqual(go(['left', 'left']), r ? 'list! list!' : 'menu menu!'); menu.o.page = () => ({ own: { draw() {}, push() {} } }); menu.open('play'); draw(); go(['left', 'left', 'left']); assert.strictEqual(left, 0, 'a game keeps its pushes'); menu.o.page = pg; menu.onLeave = null; menu.open('rows'); draw();
});
t('nothing leaves the list, every press is on the screen', () => { ['rows', 'sliders', 'more', 'far', 'inside'].forEach((p) => { menu.open(p); draw(); for (let y = 0; y <= menu.side.max; y += 7) { menu.side.y = y; draw(); cv.targets.forEach((q) => assert(q.x >= 0 && q.y >= 0 && q.x + q.w <= 1440 && q.y + q.h <= H && q.h > 11, q.key)); } }); });
const got = [], k = new Knob({ turn: (d) => got.push(d), press: () => got.push('*'), push: (w) => got.push(w) }), v = (n, b, d) => ({ frontRotaryEncoderOperation: n, frontRotaryEncoderPushButton: b, frontRotaryEncoderDeflection: d });
[[65535, 0, 0], [1, 0, 0], [1, 'DREHGEBER_KURZ_GEDRUECKT', 0], [1, { name: 'DREHGEBER_LANG_GEDRUECKT', value: 2 }, 0], [1, 0, 'OST_KURZ_GEDRUECKT'], [1, 0, 0], [900, 0, 10]].forEach((a) => k.feed(v.apply(null, a), true)); k.feed(v(905, 1, 0), false);
try { assert.deepStrictEqual(got, [2, '*', 'right', 'left']); console.log('ok   the knob\'s messages'); } catch (e) { bad++; console.log('FAIL knob ' + JSON.stringify(got)); }
console.log(bad ? bad + ' FAILED' : 'all passed on ' + process.version); process.exit(bad ? 1 : 0);
