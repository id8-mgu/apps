'use strict';
/**
 * widgetlook.js - look-only: does this head unit's own app software (MainApp) take home screen widgets from apps, and in
 * which form? Opens files for reading only. Reports file names and, near each hit, words from a fixed list; never code.
 * Node 8. CAR_LAB_ROOT points it at a test folder.
 */
const fs = require('fs'), path = require('path');
const R = process.env.CAR_LAB_ROOT || '';
const BASE = '/usr/lib/oap-mainapp21';
const HIT = /superstackWidget|startWidget|rhmiDataStartWidget|LT_SuperStackWidget_\w{1,40}|LT_StartmenuWidget_\w{1,40}|LT_Table_OnlineApps_\w{1,40}/gi;
const NEAR = /\b(ID7|ID8|ID8_5|ID9|superstackWidget|startWidget|StartWidget|rhmiDataStartWidget|WidgetSize|PreviewTitle|PreviewIcon|MatrixIcon|SelectionName|SelectionIcon|Register|Unregister|enabled|disabled|true|false)\b/g;
const TEXT = /\.(js|json|xml)$/i, MAX_FILE = 4e6, MAX_FILES = 6000, MAX_MS = 60000;
const tick = () => new Promise((r) => setImmediate(r));

async function look() {
    const t0 = Date.now(), out = { base: BASE, files: 0, skipped: 0, noAccess: 0, whole: true, totals: {}, hits: [], widgetFolders: [], preinstalled: null };
    try { out.preinstalled = fs.readdirSync(R + BASE + '/preinstalled_apps').sort().slice(0, 100); } catch (e) { out.preinstalled = e.code; }
    const todo = ['config', 'schemas', 'src', 'rhmiData', 'preinstalled_apps'].map((d) => BASE + '/' + d);
    while (todo.length) {
        if (out.files >= MAX_FILES || Date.now() - t0 > MAX_MS) { out.whole = false; break; }
        const d = todo.shift();
        let l; try { l = fs.readdirSync(R + d); } catch (e) { out.noAccess++; continue; }
        for (const n of l) {
            const p = path.posix.join(d, n);
            let s; try { s = fs.lstatSync(R + p); } catch (e) { out.noAccess++; continue; }
            if (s.isSymbolicLink()) continue;
            if (s.isDirectory()) { if (/StartWidget|superstack/i.test(n)) out.widgetFolders.push(p); if (n !== 'node_modules') todo.push(p); continue; }
            if (!s.isFile() || !TEXT.test(n)) continue;
            if (s.size > MAX_FILE) { out.skipped++; continue; }
            let b; try { b = fs.readFileSync(R + p, 'utf8'); } catch (e) { out.noAccess++; continue; }
            out.files++;
            const words = {}, near = {}; let m; HIT.lastIndex = 0;
            while ((m = HIT.exec(b))) {
                words[m[0]] = (words[m[0]] || 0) + 1; out.totals[m[0]] = (out.totals[m[0]] || 0) + 1;
                (b.slice(Math.max(0, m.index - 200), m.index + 200).match(NEAR) || []).forEach((w) => { near[w] = 1; });
            }
            if (Object.keys(words).length && out.hits.length < 80) out.hits.push({ file: p.slice(BASE.length + 1), words, near: Object.keys(near).sort() });
            if (out.files % 20 === 0) await tick();
        }
        await tick();
    }
    out.ms = Date.now() - t0;
    return out;
}
module.exports = { look };
