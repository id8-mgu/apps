'use strict';
/** kept.js - the options and the last searches, in the app's own folder. Video in motion is not one of them: it is never kept. */
const fs = require('fs'), path = require('path');
const CHOICES = {
    quality: [['auto', 'Auto'], ['720', '720p'], ['480', '480p'], ['360', '360p']],
    after: [['next', 'Play the next one'], ['repeat', 'Play it again'], ['stop', 'Stop']],
    size: [['fit', 'Fit'], ['zoom', 'Zoom'], ['fill', 'Fill']],
};
const FIRST = { quality: 'auto', after: 'next', size: 'fit', sound: true, skip: true };

module.exports = function kept(dir, log) {
    const file = path.join(dir, 'options.json'), v = Object.assign({}, FIRST); let was = {};
    try { was = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (e) { if (e.code !== 'ENOENT') log.warn('options not read: ' + (e.code || e.name)); }
    Object.keys(FIRST).forEach((k) => { if (CHOICES[k] ? CHOICES[k].some((c) => c[0] === was[k]) : typeof was[k] === 'boolean') v[k] = was[k]; });
    const o = { recent: (Array.isArray(was.recent) ? was.recent : []).filter((q) => typeof q === 'string').slice(0, 6), get: (k) => v[k],
        set(k, x) { v[k] = x; save(); }, searched(q) { o.recent = [q].concat(o.recent.filter((x) => x !== q)).slice(0, 6); save(); } };
    function save() { try { fs.writeFileSync(file + '.new', JSON.stringify(Object.assign({ recent: o.recent }, v))); fs.renameSync(file + '.new', file); } catch (e) { log.warn('options not saved: ' + (e.code || e.name)); } }
    return o;
};
module.exports.CHOICES = CHOICES;
