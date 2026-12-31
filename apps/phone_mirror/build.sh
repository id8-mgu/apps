#!/bin/sh
# Builds the app with the shared app kit and tests it. Usage: build.sh <kit folder> <node 8>
# The kit: idrive7-apps with this repository's kit/ folder on top. The service is packed from service/ with mgu-store's
# `deploy/hu artifact`, after receiver/build.sh has made the receiver.
set -eu
here=$(cd "$(dirname "$0")" && pwd); kit=$1; node8=$2; a=$kit/apps/phone_mirror
rm -rf "$a"; mkdir -p "$a"
for f in app.json icon.png news.json LICENSE NOTICE main.js link.js mirror.js parked.js view.js; do cp "$here/$f" "$a/"; done
(cd "$kit" && python3 kit/tools/build.py phone_mirror)
"$node8" "$here/test/test.js" "$kit/dist/phone_mirror/source/javascript"
