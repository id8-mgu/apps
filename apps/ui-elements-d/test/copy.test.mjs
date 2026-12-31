// The helper, run for real on a pretend car's folders with made-up files.  NODE8=<node 8.16.2> node --test test/copy.test.mjs
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const COPY = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'copy.js');
const NODE = process.env.NODE8 || process.execPath;
const LOOK = '/mnt/dataro/data/hmi8', ICONS = '/bmw/id8/assetDB/icons/class_default';
const M = '/bmwm/id8/widgetasset/deliveries', B = '/bmw/id8/widgetasset/deliveries';
const PACKS = [M + '/background/Stage/id8_Background_Stage', M + '/panel/id8_panel_selectionbar', B + '/checkicon/id8_checkicon', B + '/radiobutton/id8_radiobutton', B + '/ValueList/id8_valuelist', B + '/MenuNavigationArrow/id8_menunavigationarrow'];
const top = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-elements-')); let car, n = 0;
const w = (f, t) => { fs.mkdirSync(path.dirname(car + f), { recursive: true }); fs.writeFileSync(car + f, t); };
const run = (...a) => execFileSync(NODE, [COPY, ...a], { env: { ...process.env, UI_ELEMENTS_ROOT: car }, encoding: 'utf8' });
const D = '/var/opt/ui-elements';
const at = (f) => car + D + '/' + f;
const index = () => JSON.parse(fs.readFileSync(at('index.json'), 'utf8'));
const system = (id = 'mgu', v = '1') => { w('/etc/os-release', `ID=${id}\nPRETTY_NAME="BMW MGU ${v}"\n`); w('/etc/version', v + '\n'); };
/** every path under a folder with its size and time, to see that nothing there changed */
const state = (d) => fs.readdirSync(car + d, { recursive: true }).sort().map((f) => { const s = fs.lstatSync(path.join(car + d, f)); return [f, s.size, s.mtimeMs, s.ctimeMs, s.mode].join(); });
function look(root = LOOK) {
  ['Settings', 'Tyre-2', 'Home'].forEach((i) => { w(root + ICONS + '/icon_' + i + '/wbitmaps.res', 'icon ' + i); w(root + ICONS + '/icon_' + i + '/other.txt', 'x'); });
  PACKS.forEach((p) => { w(root + p + '/bitmaps.res', 'pack ' + p); w(root + p + '/bitmaps.res.ids', 'ids ' + p); });
}
beforeEach(() => { car = path.join(top, String(++n)); fs.mkdirSync(car + '/var/opt', { recursive: true }); system(); });
after(() => fs.rmSync(top, { recursive: true, force: true }));

test('copies icons and packs unchanged, for every app to read', () => {
  look(); const before = state('/mnt');
  run();
  const i = index();
  assert.equal(i.v, 1); assert.equal(i.icons, 3); assert.deepEqual(i.missing, []); assert.deepEqual(i.failed, {});
  assert.equal(fs.readFileSync(at('icons/Tyre-2.res'), 'utf8'), 'icon Tyre-2');
  assert.equal(fs.readFileSync(at('m/id8_checkicon.res'), 'utf8'), 'pack ' + PACKS[2]);
  assert.equal(fs.readFileSync(at('m/id8_checkicon.ids'), 'utf8'), 'ids ' + PACKS[2]);
  assert.equal(Object.keys(i.files).length, 15);
  for (const f of Object.keys(i.files)) { const s = fs.lstatSync(at(f)); assert.equal(s.mode & 0o777, 0o644); assert.equal(s.size, i.files[f].bytes); }
  for (const d of ['', 'icons', 'm']) assert.equal(fs.statSync(at(d)).mode & 0o777, 0o755);
  assert.deepEqual(state('/mnt'), before);
  assert.deepEqual(fs.readdirSync(at('')), ['icons', 'index.json', 'large', 'm']);
});

test('does nothing the second time, copies what changed, and all of it after new car software', () => {
  look(); run(); const first = fs.statSync(at('icons/Home.res')).ino;
  assert.match(run(), / 0 files copied now/);
  w(LOOK + ICONS + '/icon_Settings/wbitmaps.res', 'newer icon'); fs.rmSync(car + LOOK + ICONS + '/icon_Tyre-2', { recursive: true });
  assert.match(run(), / 1 files copied now/);
  assert.equal(fs.readFileSync(at('icons/Settings.res'), 'utf8'), 'newer icon');
  assert.ok(!fs.existsSync(at('icons/Tyre-2.res'))); assert.equal(fs.statSync(at('icons/Home.res')).ino, first);
  fs.writeFileSync(at('icons/Home.res'), 'x'); assert.match(run(), / 1 files copied now/); // a damaged copy
  system('mgu', '2'); assert.match(run(), / 14 files copied now/);
});

test('finds the folder elsewhere, the M pack before the normal one, and other spelling', () => {
  look('/mnt/dataro/some/where'); w('/mnt/dataro/some/where' + M + '/tick/ID8_CheckIcon/bitmaps.res', 'M tick');
  run(); assert.equal(index().from, '/mnt/dataro/some/where');
  assert.equal(fs.readFileSync(at('m/id8_checkicon.res'), 'utf8'), 'M tick'); assert.equal(index().icons, 3);
});

test('a car with other names says what is there', () => {
  w(LOOK + '/bmw/id8/assetDB/symbols/a', 'x'); w(LOOK + '/bmwm/readme', 'x'); run();
  const i = index(); assert.equal(i.icons, 0); assert.equal(i.missing.length, 6);
  assert.deepEqual(i.seen[0], { at: LOOK + '/bmw/id8/assetDB', whole: false, there: ['symbols'] });
});

test('nothing found, or not a known head unit', () => {
  w('/mnt/dataro/hddata/x/bmw/id8/a', 'private'); run(); assert.equal(index().from, null); assert.ok(!JSON.stringify(index()).includes('private'));
  car += 'b'; fs.mkdirSync(car + '/var/opt', { recursive: true }); system('debian'); look();
  assert.match(run(), /nothing copied/); assert.ok(!fs.existsSync(car + D));
});

test('links, large and empty files and folders of others are left alone', () => {
  look(); w('/secret', 'secret');
  const f = car + LOOK + ICONS;
  fs.rmSync(f + '/icon_Home/wbitmaps.res'); fs.symlinkSync(car + '/secret', f + '/icon_Home/wbitmaps.res');
  fs.mkdirSync(car + '/etc/out'); w('/etc/out/wbitmaps.res', 'secret'); fs.symlinkSync(car + '/etc/out', f + '/icon_Out');
  w(LOOK + ICONS + '/icon_Empty/wbitmaps.res', ''); w(LOOK + ICONS + '/icon_Big/wbitmaps.res', ''); fs.truncateSync(f + '/icon_Big/wbitmaps.res', 5 << 20);
  w(LOOK + ICONS + '/icon_a b/wbitmaps.res', 'x');
  run(); assert.deepEqual(fs.readdirSync(at('icons')), ['Settings.res', 'Tyre-2.res']);
  assert.deepEqual(index().failed, { ELOOP: 1, outside: 1, size: 2 });
  car += 'b'; system(); look(); fs.mkdirSync(car + '/elsewhere'); fs.mkdirSync(car + '/var/opt', { recursive: true }); fs.symlinkSync(car + '/elsewhere', car + D);
  assert.match(run(), /stopped: ui-elements is not ours/); run('remove'); assert.deepEqual(fs.readdirSync(car + '/elsewhere'), []); assert.ok(fs.lstatSync(car + D).isSymbolicLink());
});

test('capital Icon_, the large set, and the M icon before the normal one', () => {
  look(); const L = '/id8/assetDB/icons/class_menu_large';
  w(LOOK + ICONS + '/Icon_HowTo/wbitmaps.res', 'capital');
  w(LOOK + '/bmw' + L + '/icon_Car/wbitmaps.res', 'normal'); w(LOOK + '/bmw' + L + '/icon_Phone/wbitmaps.res', 'phone'); w(LOOK + '/bmwm' + L + '/icon_Car/wbitmaps.res', 'M');
  run(); assert.equal(index().icons, 4); assert.equal(index().large, 2);
  assert.equal(fs.readFileSync(at('icons/HowTo.res'), 'utf8'), 'capital');
  assert.equal(fs.readFileSync(at('large/Car.res'), 'utf8'), 'M'); assert.equal(fs.readFileSync(at('large/Phone.res'), 'utf8'), 'phone');
});

test('removing takes the copies away and nothing else', () => {
  look(); const before = state('/mnt'); run(); run('remove');
  assert.deepEqual(fs.readdirSync(car + '/var/opt'), []); assert.deepEqual(state('/mnt'), before); run('remove');
  run(); w(D + '/other/file', 'x'); run('remove'); assert.deepEqual(fs.readdirSync(at('')), ['other']);
});
