'use strict';
/** make-font.js <Hind-Regular.ttf> <kit/runtime> <out.js> - the app's letters, with the accents and quotes that video titles have. Hind: SIL OFL 1.1. */
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const [ttf, kit, out] = process.argv.slice(2), carfont = require(path.resolve(kit, 'carfont.js')), { CHARS, SIZES } = require('../app/letters');
const f = carfont.bake(carfont.parse(fs.readFileSync(ttf)), SIZES, CHARS);
fs.writeFileSync(out, "'use strict';\n/** Hind Regular, SIL Open Font License 1.1 (kit/fonts/OFL-Hind.txt), made by tools/make-font.js */\nconst z = require('zlib');\nmodule.exports = " +
    JSON.stringify(f.map((s) => Object.assign({}, s, { alpha: zlib.deflateSync(s.alpha, { level: 9 }).toString('base64') }))) + ".map((s) => Object.assign(s, { alpha: z.inflateSync(Buffer.from(s.alpha, 'base64')) }));\n");
console.log(f.map((s) => s.size + ': ' + Object.keys(s.glyphs).length + ' letters, ' + s.atlasH + ' rows').join('\n'));
