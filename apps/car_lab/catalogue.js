'use strict';
/**
 * catalogue.js - which car interfaces this head unit's software knows, whether or not an app uses them.
 * iDrive 7 keeps them in one ~10 MB file; parsed whole it could push the app over its memory allowance, so it is
 * walked in pieces and only names are kept. Elsewhere: BMW's app host's folder of one small file per interface.
 */
const fs = require('fs'), path = require('path');
const FILES = (process.env.CAR_LAB_CATALOG || '/etc/oap/someip/someip-interfaces.json').split(':');
const DIRS = (process.env.CAR_LAB_CATALOG_DIRS || '/usr/lib/oap-mainapp21/src-gen/someip:/usr/lib/oap-mainapp21/src-gen:/usr/lib/oap-mainapp/src-gen').split(':');
const KINDS = { fields: 'f', attributes: 'f', methods: 'm', broadcasts: 'b', events: 'b' };
const ACC = { getter: 'r', notifier: 's', setter: 'w' };

/** A JSON walker fed text pieces: at(path, value) for each scalar, open(path) for each object or array. path is reused. */
function walker(at, open) {
    const st = [], p = [];
    let mode = 0, s = '', esc = false, key = null;       // 0 between tokens, 1 in a string, 2 in a bare value
    const value = (v) => { const c = st[st.length - 1]; if (!c) return; p[st.length - 1] = c.arr ? c.n : key; p.length = st.length; at(p, v); };
    const push = (arr) => {
        const c = st[st.length - 1];
        if (c) { p[st.length - 1] = c.arr ? c.n : key; p.length = st.length; open(p); }
        st.push({ arr, n: 0, want: !arr }); key = null;
    };
    const next = (ch) => {
        const c = st[st.length - 1];
        if (ch === ',') { if (c) { if (c.arr) c.n++; else c.want = true; } }
        else if (ch === '{' || ch === '[') push(ch === '[');
        else if (ch === '}' || ch === ']') st.pop();
        else if (ch === '"') { mode = 1; s = ''; }
        else if (ch === ':') { if (c) c.want = false; }
        else if (ch > ' ') { mode = 2; s = ch; }
    };
    return (text) => {
        for (let i = 0; i < text.length; i++) {
            const ch = text[i];
            if (mode === 1) {
                if (esc) { s += ch; esc = false; } else if (ch === '\\') esc = true;
                else if (ch === '"') { mode = 0; const c = st[st.length - 1]; if (c && !c.arr && c.want) key = s; else value(s); }
                else s += ch;
            } else if (mode === 2) {
                if (ch === ',' || ch === '}' || ch === ']' || ch <= ' ') { mode = 0; value(s === 'false' || s === 'null' ? null : s); next(ch); } else s += ch;
            } else next(ch);
        }
    };
}

const INSTANCES = Symbol('instances'), ZERO = Symbol('zero');
/** Collects { iface: { member: 'f|rsw' } } from the walker's calls; root = 'interfaces' for the big file. */
function collector(out) {
    const inst = {};        // interface -> its instance names: the installer refuses an app that asks for another one
    Object.defineProperty(out, INSTANCES, { value: inst });
    const zero = [];        // 'iface|field|getter' whose id is 0: there in name only, and the installer refuses an app that asks for it
    Object.defineProperty(out, ZERO, { value: zero });
    const names = {};       // members given as a list: their place -> name
    const put = (p, acc, name) => {
        const kind = KINDS[p[2]];
        if (p[0] !== 'interfaces' || !kind) return;
        const id = p[1], n = typeof p[3] === 'number' ? names[id + p[2] + p[3]] || name : p[3];
        if (!n) return;
        const o = out[id] || (out[id] = {}), was = o[n] || kind + '|';
        o[n] = acc && was.indexOf(acc, 2) < 0 ? was + acc : was;
    };
    return {
        open: (p) => {
            if (p.length === 2 && p[0] === 'interfaces' && !out[p[1]]) out[p[1]] = {};
            else if (p.length === 4) put(p, '');
        },
        at: (p, v) => {
            if (p.length === 3 && p[0] === 'instanceIDs') { (inst[p[1]] || (inst[p[1]] = [])).push(String(p[2])); return; }
            if (p.length === 6 && p[0] === 'interfaces' && ACC[p[4]] && p[5] === 'id' && Number(v)) put(p, ACC[p[4]]);
            else if (p.length === 6 && p[0] === 'interfaces' && ACC[p[4]] && p[5] === 'id') zero.push(p[1] + '|' + (names[p[1] + p[2] + p[3]] || p[3]) + '|' + p[4]);
            if (p.length === 5 && p[4] === 'name' && typeof p[3] === 'number') { names[p[1] + p[2] + p[3]] = v; put(p, '', v); }
            else if (p.length === 5 && ACC[p[4]] && v !== null) put(p, ACC[p[4]]);
            else if (p.length === 4 && typeof p[3] === 'number') { names[p[1] + p[2] + p[3]] = v; put(p, '', v); }
        },
    };
}

function readBig(file, progress) {
    return new Promise((ok, no) => {
        const out = {}, c = collector(out), feed = walker(c.at, c.open), size = fs.statSync(file).size;
        const rs = fs.createReadStream(file, { encoding: 'utf8', highWaterMark: 65536 });
        let done = 0;
        rs.on('data', (d) => { feed(d); done += d.length; progress(done / size); rs.pause(); setImmediate(() => rs.resume()); });
        rs.on('end', () => ok(out)); rs.on('error', no);
    });
}
function readDir(dir, progress) {
    const files = fs.readdirSync(dir).filter((f) => /\.json$/.test(f)), out = {}, c = collector(out);
    if (!files.length) throw new Error('no interface files');
    return files.reduce((p, f, i) => p.then(() => new Promise((ok) => setImmediate(() => {
        try {
            const file = path.join(dir, f);
            if (fs.statSync(file).size < 2e6) {
                const j = JSON.parse(fs.readFileSync(file, 'utf8'));
                if (j && (j.fields || j.methods || j.broadcasts || j.attributes)) {
                    const id = String(j.name || j.interface || f.replace(/\.json$/, '').replace(/_/g, '.'));
                    walker(c.at, c.open)('{"interfaces":{' + JSON.stringify(id) + ':' + JSON.stringify(j) + '}}');
                }
            }
        } catch (e) { /* not an interface file */ }
        progress((i + 1) / files.length); ok();
    }))), Promise.resolve()).then(() => out);
}
/** The first place that can be read and holds anything: { from, data, tried } */
function load(progress) {
    const tried = [], places = FILES.map((f) => [f, readBig]).concat(DIRS.map((d) => [d, readDir]));
    const go = (i) => {
        if (i >= places.length) return Promise.resolve({ from: null, data: {}, tried });
        return Promise.resolve().then(() => places[i][1](places[i][0], progress)).then((data) => {
            if (!Object.keys(data).length) throw new Error('nothing in it');
            return { from: places[i][0], data, tried };
        }).catch((e) => { tried.push(places[i][0] + ': ' + (e.code || e.message)); return go(i + 1); });
    };
    return go(0);
}
const TOPICS = [
    ['Lights', /light|lamp|illumin|ambien|licht|welcome/i], ['Seats', /seat|sitz|massage|lumbar/i], ['Doors, windows', /door|window|lock|mirror|roof|trunk|tailgate|wiper/i],
    ['Climate', /climate|aircond|heating|ventil|blower|temperature/i], ['Sound', /audio|sound|volume|equal|speaker|media/i], ['Cluster, HUD', /kombi|cluster|headup|hud|checkcontrol/i],
    ['Drive', /dynamic|mdrive|sport|exhaust|gearbox|powertrain|damper|traction|dsc/i], ['Cameras, assist', /camera|parking|assist|radar|lane|dass/i], ['All', /./],
];
/** matches for a topic, the ones no known app uses first: [{ id, m, hits, used, settable }] */
function search(data, re, known) {
    return Object.keys(data).map((id) => {
        const m = data[id], names = Object.keys(m), hits = names.filter((n) => re.test(n)).length, own = re.test(id.split('.').slice(2).join('.'));
        return { id, m, hits, own, used: known.indexOf(id) >= 0, settable: names.filter((n) => m[n][0] === 'm' || m[n].indexOf('w') > 0).length };
    }).filter((x) => x.hits || x.own).sort((a, b) => (a.used - b.used) || (b.own - a.own) || (b.hits - a.hits) || (a.id < b.id ? -1 : 1));
}
module.exports = { INSTANCES, ZERO, load, search, TOPICS, walker, collector };
