'use strict';
// Copies the pictures BMW's own menus are drawn with to /var/opt/ui-elements, where the apps can read them.
// Runs once at each start of the head unit, as root because BMW's folder is closed to apps, then ends.
//   node copy.js          copy what is new or changed
//   node copy.js remove   take the copies away (run when the helper is removed)
// It takes no requests, never writes to BMW's files, and holds nothing of BMW's itself. Runs on the car's Node 8.
const fs = require('fs'), path = require('path');

const ROOT = process.env.UI_ELEMENTS_ROOT || ''; // a pretend car, for the tests
const DEST = ROOT + '/var/opt/ui-elements';
// Where the look's files may be: BMW's read-only disk areas. The first two are the places we know of.
const KNOWN = ['/mnt/dataro/data/hmi8', '/var/begu/hmi-data'];
const AREAS = ['/mnt/dataro', '/var/begu'];
const SKIP = ['/mnt/dataro/hddata']; // the owner's own files
const ICONS = 'id8/assetDB/icons';
const SETS = { icons: 'class_default', large: 'class_menu_large' }; // our folder: BMW's
const PACKS = 'id8/widgetasset/deliveries';
// The lines behind the menus, the tick, the round button, the triangle and the arrow.
const ITEMS = ['id8_Background_Stage', 'id8_panel_selectionbar', 'id8_checkicon', 'id8_radiobutton', 'id8_valuelist', 'id8_menunavigationarrow'];
const OURS = ['icons', 'large', 'm']; // the folders we make in DEST
const MAX = { file: 4 << 20, all: 64 << 20, icons: 6000, folders: 6000 };
const log = (m) => console.log(m);
const code = (e) => e.code || e.message;

function list(p) { try { return fs.readdirSync(ROOT + p).sort(); } catch (e) { return []; } }
function isDir(p) { try { return fs.lstatSync(ROOT + p).isDirectory(); } catch (e) { return false; } }
/** the folders under `top` that `want` picks, nearest first; links are not followed */
function find(top, depth, want) {
    const out = []; let level = isDir(top) ? [top] : [], seen = 0;
    for (; level.length && depth >= 0; depth--) {
        const next = [];
        for (const d of level) {
            if (++seen > MAX.folders) return out;
            if (want(d)) out.push(d);
            else if (depth) list(d).forEach((n) => { const p = d + '/' + n; if (SKIP.indexOf(p) < 0 && isDir(p)) next.push(p); });
        }
        level = next;
    }
    return out;
}
/** one of BMW's files: { data, bytes, t }, or without data when `had` says it is copied already */
function read(p, had) {
    const real = fs.realpathSync(ROOT + path.dirname(p));
    if (!AREAS.some((a) => { let r; try { r = fs.realpathSync(ROOT + a); } catch (e) { return false; } return real.indexOf(r + '/') === 0; })) throw new Error('outside');
    const fd = fs.openSync(real + '/' + path.basename(p), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
        const s = fs.fstatSync(fd), t = Math.floor(s.mtimeMs);
        if (!s.isFile() || !s.size || s.size > MAX.file) throw new Error('size');
        if (had && had.bytes === s.size && had.t === t) return { bytes: s.size, t };
        const data = fs.readFileSync(fd);
        if (data.length !== s.size) throw new Error('short');
        return { data, bytes: s.size, t };
    } finally { fs.closeSync(fd); }
}

function rm(p) {
    let s; try { s = fs.lstatSync(p); } catch (e) { return; }
    if (s.isDirectory()) { fs.readdirSync(p).forEach((n) => rm(p + '/' + n)); fs.rmdirSync(p); } else fs.unlinkSync(p);
}
/** false: something that is not ours has that name */
function ours(p) { let s; try { s = fs.lstatSync(p); } catch (e) { return true; } return s.isDirectory() && s.uid === process.getuid(); }
function folder(p) {
    if (!ours(p)) throw new Error(path.basename(p) + ' is not ours');
    try { fs.mkdirSync(p); } catch (e) { if (e.code !== 'EEXIST') throw e; }
    fs.chmodSync(p, 0o755);
}
function put(name, data) {
    const f = DEST + '/' + name;
    rm(f + '.part');
    fs.writeFileSync(f + '.part', data, { mode: 0o644, flag: 'wx' });
    fs.renameSync(f + '.part', f);
}
const intact = (name, bytes) => { try { const s = fs.lstatSync(DEST + '/' + name); return s.isFile() && s.size === bytes; } catch (e) { return false; } };

/** how far a path goes on this car, and what is there where it ends: names only */
function reach(p) {
    const l = p.split('/').slice(1); let at = '';
    while (l.length && isDir(at + '/' + l[0])) at += '/' + l.shift();
    let there; try { there = fs.readdirSync(ROOT + (at || '/')).sort(); } catch (e) { there = [code(e)]; }
    return { at: at || '/', whole: !l.length, there: there.slice(0, 40) };
}

function software() {
    let t; try { t = fs.readFileSync(ROOT + '/etc/os-release', 'utf8'); } catch (e) { return null; }
    const get = (k) => { const m = new RegExp('^' + k + '="?([^"\\n]*)', 'm').exec(t); return m ? m[1] : ''; };
    if (get('ID') !== 'mgu') return null;
    let v = ''; try { v = fs.readFileSync(ROOT + '/etc/version', 'utf8').trim(); } catch (e) { /* the name will do */ }
    return (get('PRETTY_NAME') + ' ' + v).trim().slice(0, 120);
}

function copy() {
    const car = software();
    if (!car) return log('not a head unit this helper knows: nothing copied');
    const isLook = (d) => isDir(d + '/bmw/id8');
    let from = KNOWN.find(isLook);
    for (const a of AREAS) if (!from) from = find(a, 5, isLook)[0];

    folder(DEST);
    OURS.forEach((d) => folder(DEST + '/' + d));
    let old = {}; try { old = JSON.parse(fs.readFileSync(DEST + '/index.json', 'utf8')); } catch (e) { /* the first time */ }
    const had = old.v === 1 && old.car === car && old.from === from && old.files ? old.files : {};

    const jobs = []; // [name of the copy, BMW's file]
    const index = { v: 1, car, from: from || null, icons: 0, large: 0, files: {}, missing: [], source: {}, failed: {}, seen: [] };
    if (from) {
        // the M look's own icon first, and BMW's normal one where M has none
        Object.keys(SETS).forEach((set) => {
            const got = {};
            ['bmwm', 'bmw'].forEach((l) => list(from + '/' + l + '/' + ICONS + '/' + SETS[set]).forEach((n) => {
                const m = /^icon_([A-Za-z0-9_-]{1,80})$/i.exec(n); // a few start with a capital
                if (!m || got[m[1]] || jobs.length >= MAX.icons) return;
                got[m[1]] = 1; jobs.push([set + '/' + m[1] + '.res', from + '/' + l + '/' + ICONS + '/' + SETS[set] + '/' + n + '/wbitmaps.res']);
            }));
            if (!Object.keys(got).length) index.seen.push(reach(from + '/bmw/' + ICONS + '/' + SETS[set]));
        });
        // the M look's own picture first, and BMW's normal one where M has none
        const dirs = [].concat.apply([], ['bmwm', 'bmw'].map((l) => find(from + '/' + l + '/' + PACKS, 5, (d) => ITEMS.some((i) => i.toLowerCase() === path.basename(d).toLowerCase()))));
        ITEMS.forEach((i) => {
            const d = dirs.find((x) => path.basename(x).toLowerCase() === i.toLowerCase() && list(x).indexOf('bitmaps.res') >= 0);
            if (!d) return index.missing.push('m/' + i + '.res');
            index.source[i] = d.slice(from.length + 1);
            jobs.push(['m/' + i + '.res', d + '/bitmaps.res']);
            if (list(d).indexOf('bitmaps.res.ids') >= 0) jobs.push(['m/' + i + '.ids', d + '/bitmaps.res.ids']);
        });
        if (index.missing.length) ['bmwm', 'bmw'].forEach((l) => index.seen.push(reach(from + '/' + l + '/' + PACKS)));
    } else {
        ITEMS.forEach((i) => index.missing.push('m/' + i + '.res'));
        KNOWN.forEach((k) => index.seen.push(reach(k + '/bmw/id8')));
    }

    let all = 0, fresh = 0;
    jobs.forEach((j) => {
        const name = j[0];
        try {
            const was = had[name] && intact(name, had[name].bytes) ? had[name] : null, r = read(j[1], was);
            if (all + r.bytes > MAX.all) throw new Error('full');
            if (r.data) { put(name, r.data); fresh++; }
            all += r.bytes; index.files[name] = { bytes: r.bytes, t: r.t };
            const set = name.split('/')[0]; if (SETS[set]) index[set]++;
        } catch (e) {
            const why = code(e); index.failed[why] = (index.failed[why] || 0) + 1;
            if (/^m\/.*res$/.test(name)) index.missing.push(name);
        }
    });
    put('index.json', JSON.stringify(index) + '\n');
    // what is no longer in the list goes once the list says so
    OURS.forEach((d) => fs.readdirSync(DEST + '/' + d).forEach((n) => { if (!index.files[d + '/' + n]) rm(DEST + '/' + d + '/' + n); }));
    log(car + ': ' + index.icons + ' icons, ' + index.large + ' large ones, ' + (ITEMS.length - index.missing.length) + ' of ' + ITEMS.length + ' menu pictures, ' + fresh + ' files copied now, ' + Math.round(all / 1024) + ' KB in all; failed ' + JSON.stringify(index.failed));
}

/** takes away what copy() made, and the folder if nothing else is in it */
function remove() {
    if (!ours(DEST)) return log('left alone: not ours');
    OURS.concat('index.json', 'index.json.part').forEach((n) => rm(DEST + '/' + n));
    try { fs.rmdirSync(DEST); } catch (e) { if (e.code !== 'ENOENT') log('folder kept: ' + code(e)); }
}

process.umask(0o022);
try {
    if (process.argv[2] === 'remove') remove(); else copy();
} catch (e) { log('stopped: ' + code(e)); } // never a failed start: the apps draw their own shapes without the copies
