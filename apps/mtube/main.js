'use strict';
/**
 * MTube - videos in the car, for iDrive 8: an unofficial client for YouTube.
 * Built on RideTube (GPL-3.0-or-later): the link to the service (yt.js) and the service itself are RideTube's, changed.
 *   yt.js      the link to the service mtube-d, which fetches, decodes and plays
 *   player.js  what plays, what is next, when the picture may show, Video in motion
 *   view.js    the pages     draw.js  colours, icons, text     thumbs.js  the small pictures     latin.js  the letters     kept.js  options and searches
 * The renderer draws the picture by itself from the service's frame file. Closing the link stops the sound, so it stays
 * open while the app is hidden. Log lines and error texts can be sent (Settings, Share reports): no title, search, video or account in any of them.
 */
const fs = require('fs');
const mgu = require('./kit/mgu'), menu = require('./kit/menu'), parkedCheck = require('./parked');
const fonts = require('./kit/fonts'), letters = require('./letters');
const { watchCondition } = require('./kit/condition');
const { Ctl, Model, SOCKET } = require('./yt'), { Player } = require('./player'), { View, W, H, VID } = require('./view'), kept = require('./kept');
const FRAMES = process.env.MGU_YT_VIDEO || '/dev/shm/mgu-video-mtubevid', LINK = process.env.MGU_YT_SOCKET || SOCKET;

mgu.run({
    async start(ctx) {
        const { ui, log, signals } = ctx, settings = kept(ctx.dataDir, log);
        fonts.add('latin', require('./latin'));
        menu.useFont(log, Object.assign({ family: 'latin' }, { chars: letters.CHARS, sizes: letters.SIZES }));
        const parked = parkedCheck.watch(ctx, log, { strict: true });
        const ctl = new Ctl(LINK, log), model = new Model((o) => ctl.send(o));
        model.appVersion = mgu.SPEC.version;
        // as tall as the page on the screen, 16:9: what is shown is what is decoded
        const rect = () => { const pl = ctx.display && ctx.display.place, h = pl && pl.h ? pl.h : 764, even = (v) => Math.max(16, Math.round(v / 2) * 2); return even(Math.min(2048, h * 16 / 9)) + 'x' + even(Math.min(2048, h)); };
        const player = new Player({ model, settings, parked, rect });
        const view = new View({ model, player, settings, canVideo: () => ctx.canVideo(), speed: () => parked.speed(), version: mgu.SPEC.version, reports: ctx.reports && ctx.reports.url ? ctx.reports : null, close: () => leave() });
        player.o.shown = () => { if (view.page !== 'watch') view.watch(); view.dirty = true; };
        ctl.on('msg', (m) => { model.onMsg(m); view.dirty = true; }).on('up', () => model.setConnected(true)).on('down', () => { model.setConnected(false); view.dirty = true; });
        ctl.connect();

        const here = () => !!ui.isVisible('MAIN') && (!ui.hasFocus || ui.hasFocus('MAIN'));
        /* the picture: only while its page is in front and the car stands still (or Video in motion is on) */
        let file = null;
        const picture = () => {
            const want = here() && view.wantsPicture();
            model.setWantVideo(want);
            let now = null;
            if (want && (model.state === 'playing' || model.state === 'paused')) try { const st = fs.statSync(FRAMES); now = st.isFile() ? st.ino : null; } catch (e) { now = null; }
            if (now !== file) { ctx.videoFile(VID, null); if (now) ctx.videoFile(VID, FRAMES); file = now; }
            const shown = !!now && ctx.canVideo();
            if (shown !== view.shown) { view.shown = shown; if (shown) view.show(); view.dirty = true; }
        };
        const tick = () => { player.tick(); if (here()) view.offerNews(ctx.news); model.checkSearch(Date.now(), 25000); model.checkFeeds(Date.now(), 40000); picture(); };
        setInterval(() => { try { tick(); } catch (e) { log.error('tick', e); } }, 250);

        watchCondition(signals, log, (n) => player.condition(n)).catch((e) => log.warn('car state: ' + (e && e.message || e)));
        Promise.resolve(signals.watch('de.bmw.infotainment.vehicle.CDS', '1', { statusBattery2: (v) => { const b = v && v.conditionBatteryChargingCondition; if (typeof b === 'number' && b > 0 && b <= 100) player.battery = b; } }, log, { pollMs: 10000 })).catch((e) => log.warn('battery: ' + (e && e.message || e)));
        // the head unit does not see a push that came to us alone (ours), so we leave as its own Back does. One it did see leaves by itself
        let ours = 0, told = null;
        const leave = () => setTimeout(() => { if (here() && Date.now() - ours < 700) { log.info('pushed left at the far left, leaving'); ui.close('MAIN'); } }, 150);
        const knob = new menu.Knob({ turn: (d) => view.turn(d), press: () => view.press(), push: (w) => view.push(w) });
        ctx.controller.onInput(() => { ours = Date.now(); }, { all: true });
        Promise.resolve(signals.watch('de.bmw.infotainment.controlelements.FrontCCU', '1', { statusRotaryEncoderState: (v) => knob.feed(v, here()) }, log)).catch((e) => log.warn('controller: ' + (e && e.message || e)));
        ctx.onTouch((phase, x, y) => { view.touch(phase, x, y); return true; });
        ui.onVisible((name, on) => { if (name !== 'MAIN') return; view.dirty = true; if (!on) { view.pop = null; view.typing = false; view.down = null; view.fling = null; view.seeking = null; view.knob = false; } try { picture(); } catch (e) { log.error('picture', e); } });

        let drawn = 0;
        const render = () => {
            const now = Date.now(), glides = view.glide();
            if (!glides && !view.dirty && now - drawn < 250) return null;
            // (cleared first: what a page asks for while it is drawn shows in the next frame)
            view.dirty = false; drawn = now;
            // which page is open, for the usage numbers: only its fixed name
            if (here() && told !== view.page) { told = view.page; if (ctx.reports && ctx.reports.page) ctx.reports.page(told); }
            const cv = ctx.canvas(W, H).clear('#0f0f0f'); view.draw(cv);
            return ui.image('MAIN_GFX', cv);
        };
        ctx.loop('MAIN', 10, render);
        Promise.resolve(render()).then(() => log.info('first frame done')).catch((e) => log.warn('first render: ' + (e && e.stack || e)));
    },
});
