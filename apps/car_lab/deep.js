'use strict';
/** deep.js - the slower read-only look round the head unit for a report: names and versions, never file contents of others. */
const fs = require('fs'), path = require('path');
const R = process.env.CAR_LAB_ROOT || '';
const read = (f) => { try { return fs.readFileSync(R + f, 'utf8'); } catch (e) { return null; } };
const uniq = (l) => Array.from(new Set(l)).sort();
const tick = () => new Promise((r) => setImmediate(r));
function names(d, max) {
    try { const l = fs.readdirSync(R + d).sort(); return l.length > max ? l.slice(0, max).concat('+' + (l.length - max) + ' more') : l; } catch (e) { return e.code; }
}
/** files under dir whose name matches, looking in at most `dirs` folders, links not followed */
async function find(dir, re, dirs, max) {
    const out = [], todo = [dir]; let seen = 0;
    while (todo.length && seen < dirs && out.length < max) {
        const d = todo.shift(); seen++;
        let l; try { l = fs.readdirSync(R + d); } catch (e) { if (d === dir) return { error: e.code }; continue; }
        for (const n of l) {
            const p = path.join(d, n); let s; try { s = fs.lstatSync(R + p); } catch (e) { continue; }
            if (s.isDirectory()) todo.push(p); else if (re.test(n) && out.length < max) out.push(p + ' ' + s.size);
        }
        await tick();
    }
    return { files: out, folders: seen, whole: !todo.length };
}
async function look() {
    const o = {};
    let pids = []; try { pids = fs.readdirSync(R + '/proc').filter((p) => /^\d+$/.test(p)); } catch (e) { /* none */ }
    // names only: command lines can carry the VIN
    o.processes = uniq(pids.map((p) => (read('/proc/' + p + '/comm') || '').trim()).filter(Boolean));
    o.sockets = uniq((read('/proc/net/unix') || '').split('\n').map((l) => l.split(/\s+/)[7]).filter((s) => s && s[0] === '/')).slice(0, 500);
    o.modules = (read('/proc/modules') || '').split('\n').map((l) => l.split(' ')[0]).filter(Boolean);
    o.mounts = (read('/proc/mounts') || '').split('\n').map((l) => l.split(' ')).filter((m) => m[1] && !/^\/(proc|sys)/.test(m[1])).map((m) => m[1] + ' ' + m[2] + ' ' + (m[3] || '').split(',')[0]).slice(0, 150);
    o.soundCards = read('/proc/asound/cards'); o.soundDevices = read('/proc/asound/pcm');
    o.folders = {};
    ['/run', '/run/smartx', '/run/mgu-render', '/dev', '/dev/shm', '/dev/snd', '/var/opt', '/etc/oap', '/etc/oap/someip', '/usr/lib/oap-mainapp21', '/usr/lib/oap-mainapp21/src-gen', '/mnt/dataro/data', '/mnt/dataro/data/hmi8', '/usr/share/fonts'].forEach((d) => { o.folders[d] = names(d, 300); });
    await tick();
    o.tools = {};
    (Array.isArray(o.folders['/var/opt']) ? o.folders['/var/opt'] : []).forEach((t) => { const v = names('/var/opt/' + t + '/versions', 20); if (Array.isArray(v)) o.tools[t] = v; });
    o.fonts = await find('/usr/share/fonts', /\.(ttf|otf|ttc|pfb)$/i, 300, 200);
    o.hmiFonts = await find('/mnt/dataro/data/hmi8', /font|\.(ttf|otf)$/i, 1500, 200);
    return o;
}

// (module (func (export "f") (param i32 i32) (result i32)
//   (loop (local.set 1 (i32.add (i32.mul (local.get 1) (i32.const 1103515)) (i32.const 12345)))
//         (br_if 0 (local.tee 0 (i32.sub (local.get 0) (i32.const 1))))) (local.get 1)))
/** how many million steps of the same sum a second in plain JavaScript and in WebAssembly (what the GBA core is) */
async function speed() {
    const js = (n, x) => { while (n--) x = (Math.imul(x, 1103515) + 12345) | 0; return x; };
    const rate = async (f) => { let best = 0; f(1e6, 1); for (let i = 0; i < 5; i++) { const t = process.hrtime(); f(1e7, i); const d = process.hrtime(t); best = Math.max(best, 10 / (d[0] + d[1] / 1e9)); await tick(); } return Math.round(best); };
    const out = { js: await rate(js) };
    try { const m = await WebAssembly.instantiate(wasm()); out.wasm = await rate(m.instance.exports.f); } catch (e) { out.wasmError = String(e.message || e); }
    return out;
}
/** the module above, put together byte by byte so its lengths are always right */
function wasm() {
    const leb = (v) => { const b = []; for (;;) { const x = v & 127; v >>= 7; if ((v === 0 && !(x & 64)) || (v === -1 && (x & 64))) { b.push(x); return b; } b.push(x | 128); } };
    const code = [0, 3, 0x40, 0x20, 1, 0x41].concat(leb(1103515), [0x6c, 0x41], leb(12345), [0x6a, 0x21, 1, 0x20, 0, 0x41, 1, 0x6b, 0x22, 0, 0x0d, 0, 0x0b, 0x20, 1, 0x0b]);
    const sec = (id, b) => [id, b.length].concat(b);
    return Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0].concat(sec(1, [1, 0x60, 2, 0x7f, 0x7f, 1, 0x7f]), sec(3, [1, 0]), sec(7, [1, 1, 0x66, 0, 0]), sec(10, [1, code.length].concat(code))));
}
module.exports = { look, speed, wasm };
