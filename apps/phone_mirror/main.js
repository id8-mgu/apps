'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Phone Mirror - the phone's screen in the car, for iDrive 8, with the phone's own Screen Mirroring button.
 *   link.js    the link to the service phone-mirror-d, which holds the AirPlay receiver
 *   mirror.js  when it listens, when the picture may show, Video in motion
 *   view.js    the pages                    kit/menu.js   the menu, the same in all our apps
 * The renderer draws the picture by itself from the receiver's frame file. Names and codes are never written to the log.
 */
const fs = require('fs'), path = require('path');
const mgu = require('./kit/mgu'), parkedCheck = require('./parked'), { watchCondition } = require('./kit/condition');
const link = require('./link'), { Mirror } = require('./mirror'), { View, VID, SIZES } = require('./view');
const FRAMES = process.env.MIRROR_FRAMES || '/dev/shm/mgu-video-phonemirror';
const FIRST = { size: 'fit', leave: true, menuRight: false };

/** the options, in the app's own folder. Video in motion is not one of them: it is never kept */
function options(dir, log) {
    const file = path.join(dir, 'options.json'), v = Object.assign({}, FIRST); let was = {};
    try { was = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (e) { if (e.code !== 'ENOENT') log.warn('options not read: ' + (e.code || e.name)); }
    Object.keys(FIRST).forEach((k) => { if (k === 'size' ? SIZES.some((s) => s[0] === was[k]) : typeof was[k] === 'boolean') v[k] = was[k]; });
    return { v, set(k, x) { v[k] = x; try { fs.writeFileSync(file + '.new', JSON.stringify(v)); fs.renameSync(file + '.new', file); } catch (e) { log.warn('options not saved: ' + (e.code || e.name)); } } };
}

mgu.run({
    async start(ctx) {
        const { ui, log, signals } = ctx, opts = options(ctx.dataDir, log), parked = parkedCheck.watch(ctx, log, { strict: true });
        let service = null; const rp = ctx.reports && ctx.reports.url ? ctx.reports : null, mirror = new Mirror({ send: (m) => { if (service) service.send(m); }, parked, opts: opts.v });
        const view = new View({ mirror, opts: opts.v, set: opts.set, reports: rp, title: mgu.SPEC.title, version: mgu.SPEC.version });
        service = link({ path: process.env.MIRROR_SOCKET, onMsg: (m) => { mirror.message(m); mirror.tick(); view.follow(); }, onUp: () => { log.info('service: there'); mirror.up(); }, onDown: () => { log.warn('service: gone'); mirror.down(); view.follow(); } });

        const here = () => !!ui.isVisible('MAIN') && (!ui.hasFocus || ui.hasFocus('MAIN'));
        let file = null;
        /** names the frame file to the renderer only while the picture may show; a phone that is turned makes a new file */
        const picture = () => {
            mirror.front = here(); let now = null;
            if (mirror.picture) try { const st = fs.statSync(FRAMES); now = st.isFile() ? st.ino : null; } catch (e) { now = null; }
            if (now !== file) { ctx.videoFile(VID, null); if (now) ctx.videoFile(VID, FRAMES); file = now; }
            view.shown = !!now && ctx.canVideo();
        };
        const tick = () => { picture(); mirror.tick(); };
        setInterval(() => { try { tick(); } catch (e) { log.error('tick', e); } }, 250);
        watchCondition(signals, log, (n) => mirror.condition(n), { strict: true }).catch((e) => log.warn('car state: ' + (e && e.message || e)));
        ui.onVisible((name) => { if (name === 'MAIN') try { picture(); } catch (e) { log.error('picture', e); } });
        view.menu.run(ctx, { before: picture, moving: () => mirror.moving });
    },
});
