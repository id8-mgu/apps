#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# mgu-deploy "check": the service's files load on the head unit's Node, and the receiver starts with its libraries
set -eu
d=$(cd "$(dirname "$0")" && pwd)
ulimit -c 1
/usr/bin/node -e "require('$d/mirrord.js');require('$d/nft.js')"
"$d/mirror-rx" -h 2>/dev/null | grep -q UxPlay
