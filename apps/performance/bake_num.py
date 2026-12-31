# bake_num.py <Sarpanch-SemiBold.ttf> <bake_fonts.py folder> <out mnum.js>: the readouts' digits, drawn from Sarpanch SemiBold (SIL OFL 1.1)
import sys, os, json
ttf, kit, out = sys.argv[1:4]
os.environ['FONTDIR'] = os.path.dirname(os.path.abspath(ttf)); sys.path.insert(0, kit)
import bake_fonts as b
s = [b.bake(os.path.basename(ttf), None, n, '0123456789.,-–') for n in (52, 96, 144, 208)]
for x in s: x['_alpha'] = x.pop('alpha'); x['alpha'] = None; x['family'] = 'mnum'
print([ (x['size'], x['atlasH'], sorted(x['glyphs'])) for x in s])
open(out, 'w').write("'use strict';\n// made by bake_num.py: digits of the font Sarpanch SemiBold (c) Indian Type Foundry, SIL Open Font License 1.1 (OFL-Sarpanch.txt)\nmodule.exports = " + json.dumps({'sizes': s}, separators=(',', ':')) + ';\n')
