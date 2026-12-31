'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
// However the service ended: the firewall as it was, and no frame file left. It never fails.
try { require('fs').unlinkSync('/dev/shm/mgu-video-phonemirror'); } catch (e) { /* none */ }
try { const n = require('./nft').remove(); if (n) console.log('firewall: ' + n + ' rules taken out'); } catch (e) { console.log('cleanup: ' + String(e && e.message).split('\n')[0]); }
process.exit(0);
