'use strict';
/**
 * srcpack.js <in.tgz> <new version> <out.tgz> <mgu-store checkout> [ID8 | ID7,ID8]   (head units it is for; ID8 alone if left out)
 * Turns a kit app package without the oap-sdk into a Store "source package", which the car's install tool builds with
 * its own copy of the SDK. Needed on iDrive 8: up to mgu-deploy 0.8.50 its install (id8Package) skips generating
 * node_modules/oap-sdk for a ready-made package, so the app dies at require('oap-sdk'). No BMW code is in here.
 *
 *   javascript/app.js       written by the car: SDK modules + entry.js
 *   entry.js                hands the SDK to the kit (kit/sdk.js), then loads javascript/app_main.js
 */
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const [inFile, version, outFile, store, units] = process.argv.slice(2), mguHmi = (units || 'ID8').split(',');
const link = require(path.join(path.resolve(store), 'tools', 'oap_link.js'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'srcpack-'));
cp.execFileSync('tar', ['xzf', path.resolve(inFile), '-C', dir]);
const tree = path.join(dir, 'package'), js = path.join(tree, 'javascript');
const edit = (f, fn) => fs.writeFileSync(f, fn(fs.readFileSync(f, 'utf8')));
const json = (f, fn) => edit(f, (s) => { const j = JSON.parse(s); fn(j); return JSON.stringify(j, null, 2) + '\n'; });
let id, internet;
json(path.join(tree, 'package.json'), (p) => { id = p.name; internet = p.mguInternet === true; p.version = version; p.mguLocalOnly = true; p.mguHmi = mguHmi; p.files = fs.readdirSync(tree).sort(); });
json(path.join(tree, 'npm-shrinkwrap.json'), (p) => { p.version = version; });
json(path.join(js, 'kit', 'app-spec.json'), (p) => {
    if (p.version) p.version = version;
    if (p.news && p.news[0].version !== version) throw new Error('news.json has no notes for ' + version + ': add them and build again');
});
json(path.join(tree, 'rhmiData', 'application.json'), (p) => { p.application.version = version; });
fs.renameSync(path.join(js, 'app.js'), path.join(js, 'app_main.js'));
let n = 0;
edit(path.join(js, 'kit', 'mgu.js'), (s) => s.replace(/require\('oap-sdk'\)/g, () => { n++; return "require('./sdk')"; }));
if (!n) throw new Error('kit/mgu.js does not load the SDK as expected');
fs.writeFileSync(path.join(js, 'kit', 'sdk.js'), "'use strict';\n// BMW's SDK, handed over by the entry point (javascript/app.js, built on the car)\n" +
    "if (!global.mguKitSdk) throw new Error('the SDK was not handed over by app.js');\nmodule.exports = global.mguKitSdk;\n");
fs.writeFileSync(path.join(dir, 'entry.js'), `'use strict';
const path = require('path');
const core = require('oap-sdk/src/core/OnlineApp.js');
const logging = require('oap-sdk/src/logging/logging');
const builders = require('oap-sdk/src/someip/someipBuilders');
global.mguKitSdk = {
    OnlineApp: core.OnlineApp || core,
    logging: logging.logging || logging,
    someipBuilders: builders.someipBuilders || builders
};
require(path.join(__dirname, 'app_main.js'));
`);
fs.writeFileSync(path.join(dir, 'mgu-app.json'), JSON.stringify({ schema: 1, id, version, internet: internet || undefined, mguHmi, tree: 'package', modules: ['entry.js'],
    sdk: ['oap-sdk/src/core/OnlineApp.js', 'oap-sdk/src/logging/logging', 'oap-sdk/src/someip/someipBuilders'] }, null, 2) + '\n');
const names = link.packSource(dir, path.resolve(outFile));
console.log(id + ' ' + version + ': ' + names.length + ' files, ' + fs.statSync(outFile).size + ' bytes');
