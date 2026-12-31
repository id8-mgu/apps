#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# sh receiver/test/run.sh   needs build/ (build.sh), gcc, ffmpeg and python3 with `cryptography`
set -eu
here=$(cd "$(dirname "$0")" && pwd); b="$here/../build"; t="$b/test"; mkdir -p "$t"
gcc -shared -fPIC -O2 -w -o "$t/playfair.so" "$b"/src/lib/playfair/*.c
[ -f "$t/upright.h264" ] || ffmpeg -v error -y -f lavfi -i testsrc=size=332x720:rate=30 -t 3 -pix_fmt yuv420p -c:v libx264 -profile:v main -bf 0 -g 30 -x264-params slices=1:aud=0:repeat-headers=1 -bsf:v 'filter_units=remove_types=6' "$t/upright.h264"
[ -e /lib/ld-linux-x86-64.so.2 ] || ln -s /lib64/ld-linux-x86-64.so.2 /lib/ld-linux-x86-64.so.2
PLAYFAIR="$t/playfair.so" LD_LIBRARY_PATH="$b/out/stub" python3 "$here/test_receiver.py" "$b/out/mirror-rx" "$t"
