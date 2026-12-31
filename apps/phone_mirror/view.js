'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/** view.js - the pages and the main view. The menu itself is the one all our apps share (kit/menu.js). */
const { Menu, C, H } = require('./kit/menu');
const MOTION = 'Keeps the picture on while the car moves. For tracks and private land, and for your passenger only. It turns off when the car next starts.';
const VID = 1, SIZES = [['fit', 'Whole screen'], ['zoom', 'Zoom'], ['fill', 'Fill']];
const line = (...p) => p, box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
const ITEMS = [
    { key: 'screen', name: 'Screen', oem: ['Display'], icon: [box(3, 6, 22, 14), line([10, 24], [18, 24])] },
    { key: 'phones', name: 'Phones', oem: ['Smartphone'], icon: [box(9, 3, 10, 22), line([12.5, 21.5], [15.5, 21.5])] },
    { key: 'options', name: 'Options', oem: ['Settings'], icon: [line([3, 8], [11, 8]), line([17, 8], [25, 8]), line([3, 20], [7, 20]), line([13, 20], [25, 20]), box(11, 5, 6, 6), box(7, 17, 6, 6)] },
];
/** a phone's name in the letters the font has */
const plain = (s) => String(s || '').replace(/[\u2018\u2019]/g, "'").normalize('NFD').replace(/[^\x20-\x7e]/g, '').trim() || 'iPhone';

/** where the picture goes in a view w wide: all of it, or a phone held sideways larger, with its top and bottom cut */
function place(v, w, size) {
    const r = v.w / v.h, fit = Math.min(w, H * r), most = Math.max(w, fit), z = r <= 1 || size === 'fit' ? fit : size === 'fill' ? most : (fit + most) / 2;
    return [(w - z) / 2, (H - z / r) / 2, z, z / r];
}

class View {
    /** o: { mirror, opts, set(key, value), reports or null, title, version } */
    constructor(o) {
        this.o = o; this.shown = false; this.was = false; this.diagAt = 0;
        this.menu = new Menu({ items: ITEMS, page: (k) => this[k](), side: { get: () => o.opts.menuRight, set: (v) => o.set('menuRight', v) } });
    }
    /** a phone that starts gets the whole width once; when it goes the menu comes back */
    follow() { const on = this.o.mirror.on; if (on === this.was) return; this.was = on; const m = this.menu; if (on ? m.key === 'screen' && !m.pop : m.full) m._hide(on); }

    screen() {
        const { mirror, opts, set } = this.o;
        return { rows: [
            { key: 'size', label: 'Picture size', choices: SIZES.map((s) => ({ key: 'size-' + s[0], label: s[1], on: opts.size === s[0], run: () => set('size', s[0]) })) },
            { key: 'stop', label: 'Stop mirroring', off: !mirror.on, run: () => mirror.stop() },
        ], main: (m) => this.main(m) };
    }
    motion() {
        const { mirror } = this.o; if (mirror.motion) { mirror.setMotion(false); return; }
        this.menu.ask({ title: 'Turn on Video in motion?', text: MOTION, yes: 'Turn on', run: () => { if (!mirror.setMotion(true)) this.menu.say('Park to turn on Video in motion'); } });
    }
    phones() {
        const { mirror } = this.o, list = mirror.st.phones;
        return { rows: list.length ? [{ head: 'Can connect without a code' }].concat(list.map((p) => { const n = plain(p.name); return { key: p.id, label: n, about: mirror.on && mirror.st.phone === p.name ? 'Connected. Press to remove it.' : 'Press to remove it.', run: () => this.menu.ask({ title: 'Remove ' + n + '?', text: 'It needs a new code to connect again.', yes: 'Remove', run: () => mirror.forget(p.id) }) }; })) : [{ head: 'No phones yet' }] };
    }
    options() {
        const { mirror, opts, set, reports } = this.o, park = mirror.moving && !mirror.motion;
        return { rows: [
            { key: 'motion', label: 'Video in motion', value: park ? 'Park to turn on' : '', off: park, toggle: true, on: mirror.motion, about: MOTION, run: () => this.motion() },
            { key: 'leave', label: 'Stop when I leave the app', box: true, on: opts.leave, about: 'It stops a minute after you leave. Off: a connected phone stays connected', run: () => set('leave', !opts.leave) },
            this.menu.sideRow(),
            reports && { key: 'reports', label: 'Share reports', about: 'Sends errors and usage, never who you are', box: true, on: reports.on, run: () => reports.set(!reports.on) },
            { key: 'details', label: 'Details', about: 'What the app and its service say, for finding a fault', to: 'details' },
        ].filter(Boolean) };
    }
    details() {
        const { mirror, version } = this.o, now = Date.now(); if (now - this.diagAt > 1000) { this.diagAt = now; mirror.diag(); }
        const lines = ['App ' + version + ', ' + (mirror.st.state === 'none' ? 'no service' : 'service ' + mirror.st.version), 'Picture on the screen: ' + (this.shown ? 'yes' : 'no')].concat(mirror.lines);
        return { title: 'Details', back: 'options', top: 'options', rows: lines.map((s, i) => ({ key: 'd' + i, label: s, about: s })), main: (m) => { let y = 30; lines.slice(0, 15).forEach((s) => { m.fit(s, m.x0, y, 17, C.dim, m.w0); y += 24; }); } };
    }

    main(m) {
        const { mirror, opts } = this.o, st = mirror.st, say = (a, b) => { const y = m.wrap(a, m.x0 + 16, 150, 30, C.text, m.w0 - 32, 38, 2); m.wrap(b, m.x0 + 16, y + 8, 22, C.dim, m.w0 - 32, 31, 4); };
        if (st.state === 'none') return say('The ' + this.o.title + ' service is not running', 'Install ' + this.o.title + ' service from the Store. If it is there, restart the head unit.');
        if (st.state === 'failed') return say('Mirroring did not start', 'Leave the app and open it again. Options, Details says more.');
        if (st.state === 'nonet') return say("The car's Wi-Fi is off", "Turn it on in the car's settings, then connect your iPhone to it.");
        if (st.state === 'code' && st.code) {
            m.t('Enter this code on your iPhone', m.x0 + 16, 100, 30, C.text);
            st.code.split('').forEach((d, i) => m.t(d, m.x0 + 16 + i * 84, 215, 96, C.text));
            m.t('You only need it the first time.', m.x0 + 16, 275, 22, C.dim); return null;
        }
        if (st.state === 'on') {
            if (mirror.blind) return say('Picture hidden while you drive', 'It returns when you park.');
            if (st.error) return say(st.error, 'Stop mirroring on the phone and start it again. Options, Details says more.');
            if (!st.video || !this.shown) return say('Connected', 'Waiting for the picture');
            const p = place(st.video, m.cw, opts.size); m.cv.fillRect(m.mx, 0, m.cw, H, '#000000'); m.cv.clip(m.mx, 0, m.cw, H); m.cv.video(VID, m.mx + p[0], p[1], p[2], p[3], 0); m.cv.noclip(); return null;
        }
        if (st.state !== 'wait') return say('Getting ready', 'This takes a few seconds');
        m.t('Ready for your iPhone', m.x0 + 16, 74, 30, C.text);
        ['Open Control Centre', 'Tap Screen Mirroring', 'Choose ' + plain(st.name)].forEach((s, i) => { const y = 92 + i * 60; m.t(i + 1, m.x0 + 16, y + 38, 24, C.head); m.fit(s, m.x0 + 60, y + 38, 24, C.text, m.w0 - 76); m.cv.fillRect(m.x0 + 16, y + 59, m.w0 - 32, 1, C.line); });
        m.fit("Not in the list? Connect your iPhone to the car's Wi-Fi.", m.x0 + 16, 312, 20, C.dim, m.w0 - 32);
        m.fit('Everything on your phone shows here, messages too. There is no sound.', m.x0 + 16, 342, 20, C.dim, m.w0 - 32); return null;
    }
}
module.exports = { View, VID, SIZES, place, plain };
