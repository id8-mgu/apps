#!/bin/sh
# mgu-deploy "check": mgu-python has what ytfetch.py needs for yt-dlp (which comes later, checked) and node22 loads the JPEG decoder; the unit's own
# Node (8, the one the service runs on) loads the service's files and mgu-python parses ytfetch.py and ytalsa.py - a construct one
# of them does not take refuses the update here instead of stopping the service later. Offline on purpose.
set -eu
d=$(cd "$(dirname "$0")" && pwd)
/var/opt/mgu-python/current/bin/python3 -I -c "import ssl,zipfile,compileall,ast,hashlib;[hashlib.new(n) for n in ('sha256','sha384','sha512')];[ast.parse(open('$d/'+f).read()) for f in ('ytfetch.py','ytalsa.py')]"
/usr/bin/node -e "require('$d/ytd.js');require('$d/sound.js');require('$d/sdkread.js');require('$d/cast.js')"
exec /var/opt/jap-node22/current/bin/node -e "require('$d/vendor/jpeg-js/decoder.js');require('$d/thumb.js')"
