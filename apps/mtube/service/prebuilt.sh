#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# Puts ytdec (the picture decoder, source ../ytdec) in build/, from RideTube's release and checked by its sha256.
# ytdec has the name of its picture file built in. MTube's needs another one, so that both apps can be installed: the two
# places are changed to the name in ../ytdec/src/main.cpp, which has the same length.
set -eu
here=$(cd "$(dirname "$0")" && pwd); dl=$(mktemp -d); trap 'rm -rf "$dl"' EXIT
curl -fsSL --retry 3 -o "$dl/a.tgz" https://github.com/waliworld/iDrive8-RideTube/releases/download/beta6/jap-ridetube-d@8.0.0.tgz
tar -xzOf "$dl/a.tgz" files/ytdec > "$dl/ytdec"
[ "$(sha256sum "$dl/ytdec" | cut -d' ' -f1)" = 8c42bc7cd6f9b99f3523014bfcb7d50e387c3dc04ec440897a545784daee20c1 ] || { echo "prebuilt.sh: ytdec is not the pinned one" >&2; exit 1; }
python3 -I - "$dl/ytdec" <<'P'
import sys
b = open(sys.argv[1], 'rb').read(); old, new = b'/dev/shm/mgu-video-ridetube\0', b'/dev/shm/mgu-video-mtubevid\0'
assert len(old) == len(new) and b.count(old) == 2 and b.count(b'ridetube') == 2
open(sys.argv[1], 'wb').write(b.replace(old, new))
P
mkdir -p "$here/build"
install -m 755 "$dl/ytdec" "$here/build/"
