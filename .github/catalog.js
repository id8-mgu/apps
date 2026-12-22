// node catalog.js <public folder> <owner/repo> <out>: the Store's catalog.json (mgu-store docs/PUBLISHING.md, "Catalog"),
// the newest package of each app. Stops when a package breaks one of the Store's rules.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process');
const [dir, repo, out] = process.argv.slice(2), sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const names = JSON.parse(fs.readFileSync(path.join(dir, 'store.json'), 'utf8')).apps, newest = {};
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
for (const f of fs.readdirSync(path.join(dir, 'packages'))) {
    const m = /^([a-z0-9][a-z0-9_-]{0,63})@((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))\.tgz$/.exec(f), file = path.join(dir, 'packages', f);
    if (!m) throw new Error(f + ': the name is not <id>@<x.y.z>.tgz');
    const read = (n) => JSON.parse(cp.execFileSync('tar', ['xzOf', file, n], { maxBuffer: 1 << 26 }));
    const app = read('mgu-app.json'), pkg = read(app.tree + '/package.json');
    if (app.id !== m[1] || app.version !== m[2] || pkg.name !== m[1] || pkg.version !== m[2]) throw new Error(f + ': the package holds ' + app.id + ' ' + app.version + ', ' + pkg.name + ' ' + pkg.version);
    const hmi = app.mguHmi || pkg.mguHmi;
    if (!Array.isArray(hmi) || !hmi.length || !hmi.every((h) => h === 'ID7' || h === 'ID8')) throw new Error(f + ': mguHmi does not say which head units it is for');
    if (cp.execFileSync('tar', ['tzf', file], { encoding: 'utf8' }).includes('node_modules/oap-sdk')) throw new Error(f + ': holds the oap-sdk');
    if (!names[m[1]]) throw new Error(f + ': no title in store.json');
    if (!newest[m[1]] || newer(m[2], newest[m[1]].version)) newest[m[1]] = { id: m[1], version: m[2], file, f, hmi, pkg };
}
const components = Object.values(newest).sort((a, b) => (a.id < b.id ? -1 : 1)).map((n) => {
    const t = names[n.id], e = { id: n.id, kind: 'app', title: t.title, description: t.description, version: n.version,
        artifact: { name: n.f, size: fs.statSync(n.file).size, sha256: sha(n.file),
            url: `https://github.com/${repo}/releases/download/${n.id}-${n.version}/${encodeURIComponent(n.f)}` },
        build: 'unit', uninstallable: true, mguHmi: n.hmi, mguNeeds: ['renderer'] };
    if (t.icon) {
        const i = path.join(dir, 'icons', t.icon);
        if (fs.statSync(i).size > 131072) throw new Error(t.icon + ': over 128 KiB');
        e.icon = t.icon; e.iconSha256 = sha(i);
    }
    return e;
});
fs.writeFileSync(out, JSON.stringify({ schema: 2, components }, null, 1) + '\n');
console.log('Catalog: ' + components.map((c) => c.id + ' ' + c.version).join(', '));
