'use strict';
// node8 news-test.js <dist/menu_demo/source/javascript>: what is new is shown once per update (kit/runtime/news.js and menu.js)
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), js = path.resolve(process.argv[2]);
const { News, order } = require(js + '/kit/news'), { Recorder } = require(js + '/kit/record'), { Menu } = require(js + '/kit/menu');
const fonts = require(js + '/kit/fonts'), al = { label: 'hind', light: 'hindl', bold: 'hind', num: 'hind' };
const REAL = Date.now; let clock = REAL(); Date.now = () => clock;
const notes = ['0.10.0', '0.9.1', '0.9.0', '0.8.0'].map((v) => ({ version: v, notes: ['New in ' + v, 'Fixed in ' + v] }));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'news-')), at = (dir, version, used, list) => new News({ dir, version, notes: list || notes, used });
const names = (l) => (l || []).map((n) => n.version).join(' ');
let bad = 0; const t = (name, f) => { try { f(); console.log('ok   ' + name); } catch (e) { bad++; console.log('FAIL ' + name + ': ' + e.stack.split('\n').slice(0, 3).join('\n')); } };
t('0.10 is newer than 0.9', () => assert(order('0.10.0', '0.9.1') > 0 && order('1.0.0', '0.99.9') > 0 && order('0.9.0', '0.9.0') === 0));
t('a first install shows nothing, its next version does', () => { const d = tmp(); assert.strictEqual(at(d, '0.9.0', false).take(), null); assert.strictEqual(at(d, '0.9.0', true).take(), null); assert.strictEqual(names(at(d, '0.9.1', true).take()), '0.9.1'); assert.strictEqual(at(d, '0.9.1', true).take(), null); });
t('skipped versions, newest first', () => { const d = tmp(); at(d, '0.8.0', false); assert.strictEqual(names(at(d, '0.10.0', true).take()), '0.10.0 0.9.1 0.9.0'); assert.strictEqual(at(d, '0.10.0', true).take(), null); });
t('the first version that has this: only its own notes', () => { const d = tmp(); assert.strictEqual(names(at(d, '0.9.1', true).take()), '0.9.1'); });
t('not shown yet, so it comes again at the next start', () => { const d = tmp(); at(d, '0.8.0', false); at(d, '0.9.0', true); assert.strictEqual(names(at(d, '0.9.0', true).take()), '0.9.0'); });
t('an older version put back', () => { const d = tmp(); at(d, '0.10.0', false); assert.strictEqual(at(d, '0.9.0', true).take(), null); assert.strictEqual(names(at(d, '0.10.0', true).take()), '0.10.0 0.9.1'); });
t('a damaged file: once at most', () => ['', '{', 'null', '[]', '{"version":5}', '{"version":"x"}'].forEach((s) => { const d = tmp(); fs.writeFileSync(path.join(d, 'news-seen.json'), s); at(d, '0.9.1', true).take(); assert.strictEqual(at(d, '0.9.1', true).take(), null, s); }));
t('nowhere to write: never', () => { const d = path.join(tmp(), 'gone'); for (let i = 0; i < 2; i++) assert.strictEqual(at(d, '0.9.1', true).take(), null); });

/** an app in the car: r() draws once; its state in s */
const app = (o) => {
    const s = Object.assign({ visible: true, moving: false, own: false, version: '0.10.0', dir: tmp() }, o); let render, seen;
    if (o.before) at(s.dir, o.before, false);
    const menu = new Menu({ items: [{ key: 'a', name: 'A', icon: [] }, { key: 'b', name: 'B', icon: [] }], page: (k) => (s.own && k === 'a' ? { own: { draw() {}, press: () => { s.pressed = true; } } } : { rows: [{ key: 'row', label: 'Row' }] }) });
    const ctx = { spec: { title: 'Cabin Lighting', version: s.version }, news: at(s.dir, s.version, true, s.notes), reports: { page: (k) => (s.pages = s.pages || []).push(k) }, ui: { onVisible: (f) => { seen = f; }, isVisible: () => s.visible, image: () => 1 }, log: { info() {}, warn() {} }, signals: { watch: () => Promise.resolve() }, onTouch() {}, onScroll() {}, loop: (n, f, q) => { render = q; },
        canvas: () => { const c = new Recorder(1440, 382), tx = c.text; s.said = []; s.cv = c; c.text = function (q) { s.said.push(String(q)); return tx.apply(this, arguments); }; return c; } };
    menu.run(ctx, { fps: 30, moving: () => s.moving }); Object.assign(fonts.alias, al);
    s.menu = menu; s.r = () => { for (let i = 0; i < 3; i++) { clock += 200; render(); } return !!(menu.pop && menu.pop.news); }; s.show = (v) => { s.visible = v; seen('MAIN', v); }; return s;
};
t('on the screen: title, notes, closed by a tap', () => {
    const s = app({ before: '0.9.0' }); assert(s.r()); ['Cabin Lighting 0.10.0', 'New in 0.10.0', 'Fixed in 0.10.0', '0.9.1', 'New in 0.9.1', 'OK'].forEach((q) => assert(s.said.indexOf(q) >= 0, q + ' not in ' + s.said.join('|')));
    assert.strictEqual(s.cv.targets.length, 1); s.cv.targets[0].run(); assert(!s.r()); assert(!app({ dir: s.dir }).r());
});
t('closed by a press or a push', () => { [(m) => m.press(), (m) => m.push('left'), (m) => { m.turn(3); m.press(); }].forEach((f) => { const s = app({ before: '0.9.0' }); assert(s.r()); clock += 500; f(s.menu); assert(!s.r()); }); });
t('started with the car: waits until it is opened', () => { const s = app({ before: '0.9.0', visible: false }); assert(!s.r()); assert.strictEqual(JSON.parse(fs.readFileSync(s.dir + '/news-seen.json')).version, '0.9.0'); s.show(true); assert(s.r()); });
t('waits until the car is parked, and makes room when it drives off', () => { const s = app({ before: '0.9.0', moving: true }); assert(!s.r()); s.moving = false; assert(s.r()); s.moving = true; assert(!s.r()); s.moving = false; assert(s.r()); });
t('the screen goes to something else meanwhile, such as the reversing camera', () => { const s = app({ before: '0.9.0' }); assert(s.r()); s.show(false); s.show(true); assert(s.r()); });
t('never in the middle of a game, but over it as the app opens', () => { let s = app({ before: '0.9.0', own: true }); assert(s.r()); clock += 500; s.menu.press(); assert(!s.r() && !s.pressed); s = app({ before: '0.9.0', own: true, moving: true }); s.r(); s.moving = false; assert(!s.r()); s.menu.open('b'); assert(s.r()); });
t('not over a question', () => { const s = app({ before: '0.9.0', moving: true }); s.r(); s.menu.ask({ title: 'Q', yes: 'Y' }); s.moving = false; assert(!s.r()); s.menu.pop = null; assert(s.r()); });
t('a lot of news still fits', () => { const many = ['0.10.0', '0.9.1', '0.9.0'].map((v) => ({ version: v, notes: Array.from({ length: 6 }, (x, i) => 'A note that is so long that it needs a second line on the screen of the car, number ' + i) })), s = app({ before: '0.8.0', notes: many }); assert(s.r()); assert(s.said.some((q) => /^And \d+ more$/.test(q)), s.said.join('|')); const b = s.cv; assert(b.targets[0].h <= 382); });
t('the usage numbers hear of each page once, only while the app is on the screen', () => {
    const s = app({ visible: false }), is = (q) => assert.strictEqual((s.pages || []).join(), q);
    s.r(); is(''); s.show(true); s.r(); is('a'); s.menu.open('b'); s.r(); s.r(); is('a,b'); s.menu.open('b/sub'); s.r(); is('a,b,b/sub'); s.show(false); s.r(); s.show(true); s.r(); is('a,b,b/sub,b/sub');
});
console.log(bad ? bad + ' FAILED' : 'all passed on ' + process.version); process.exit(bad ? 1 : 0);
