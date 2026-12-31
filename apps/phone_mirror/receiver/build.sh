#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# Makes build/mirror-rx for the head unit: UxPlay at UXPLAY_REV with our changes (patch.py), compiled in ubuntu:18.04
# (glibc 2.27, as the head unit). From myAirPlay's build.sh. Needs git, python3, curl and Docker.
# DOCKER_ARGS: more for `docker run`, such as a proxy and its certificates.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
rev=$(cat "$here/UXPLAY_REV")
work="$here/build"
image=ubuntu:18.04@sha256:dca176c9663a7ba4c1f0e710986f5a25e672842963d95b960191e2d9f7185ebe
mkdir -p "$work/dl"
if [ "$(git -C "$work/src" rev-parse HEAD 2>/dev/null)" != "$rev" ] || [ ! -d "$work/src/.git" ]; then
    rm -rf "$work/src"
    git init -q "$work/src"
    git -C "$work/src" fetch -q --depth 1 https://github.com/FDH2/UxPlay "$rev"
    git -C "$work/src" checkout -q FETCH_HEAD
fi
git -C "$work/src" checkout -q -- .
python3 "$here/patch.py" "$work/src"
# libplist: UxPlay needs 2.1 or later (18.04 has 2.0)
plist=libplist-2.6.0
[ -f "$work/dl/$plist.tar.bz2" ] || curl -sSfL -o "$work/dl/$plist.tar.bz2" "https://github.com/libimobiledevice/libplist/releases/download/2.6.0/$plist.tar.bz2"
echo "67be9ee3169366589c92dc7c22809b90f51911dd9de22520c39c9a64fb047c9c  $work/dl/$plist.tar.bz2" | sha256sum -c -
# OpenSSL 3 (Apache-2.0): 18.04's 1.1.1 may not be built into a GPL program.
# Without its assembler: smaller, and quick enough for one phone's picture
ssl=openssl-3.5.10
[ -f "$work/dl/$ssl.tar.gz" ] || curl -sSfL -o "$work/dl/$ssl.tar.gz" "https://github.com/openssl/openssl/releases/download/$ssl/$ssl.tar.gz"
echo "809c73022dfbda5dc7c6c6908cb838d59cbbace61c02f4e6b5cbf0b3c456ca03  $work/dl/$ssl.tar.gz" | sha256sum -c -
# shellcheck disable=SC2086
docker run --rm ${DOCKER_ARGS:-} -v "$here:/w" -w /w "$image" sh -c '
    set -e
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -qq >/dev/null
    apt-get install -y -qq --no-install-recommends build-essential pkg-config libglib2.0-dev libpcre3-dev python3 python3-pyelftools >/dev/null
    if [ ! -f build/plist/lib/libplist-2.0.a ]; then
        rm -rf build/plist-src && mkdir -p build/plist-src && tar -xjf build/dl/libplist-2.6.0.tar.bz2 -C build/plist-src --strip-components 1
        (cd build/plist-src && ./configure -q --prefix=/w/build/plist --enable-static --disable-shared --without-cython --without-tests >/dev/null && make -s -j"$(nproc)" >/dev/null && make -s install >/dev/null)
    fi
    if [ ! -f build/ssl/lib/libcrypto.a ]; then
        rm -rf build/ssl-src && mkdir -p build/ssl-src && tar -xzf build/dl/openssl-3.5.10.tar.gz -C build/ssl-src --strip-components 1
        (cd build/ssl-src && ./Configure linux-x86_64 no-asm no-shared no-tests no-apps no-module no-legacy no-engine --libdir=lib --prefix=/w/build/ssl --openssldir=/nonexistent >/dev/null && make -s -j"$(nproc)" build_libs >/dev/null 2>&1 && make -s install_dev >/dev/null)
    fi
    make -s SRC=build/src OUT=build/out PLIST=/w/build/plist SSL=/w/build/ssl -j"$(nproc)"
    ln -sf /lib/x86_64-linux-gnu/ld-2.27.so /lib/ld-linux-x86-64.so.2
    LD_LIBRARY_PATH=/w/build/out/stub build/out/mirror-rx -h 2>&1 | head -1 | grep -q UxPlay || { echo "build.sh: mirror-rx does not start" >&2; exit 1; }
    chown -R '"$(id -u):$(id -g)"' build
'
# the head unit has only /lib/ld-linux-x86-64.so.2
interp=$(readelf -l "$work/out/mirror-rx" | sed -n 's/.*Requesting program interpreter: \(.*\)]/\1/p')
[ "$interp" = "/lib/ld-linux-x86-64.so.2" ] || { echo "build.sh: wrong loader: $interp" >&2; exit 1; }
cp "$work/out/mirror-rx" "$work/mirror-rx"
ls -l "$work/mirror-rx"; sha256sum "$work/mirror-rx"
