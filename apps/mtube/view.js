'use strict';
/**
 * view.js - the pages, in a 1440 x 382 page: a rail on the left, rows of pictures, the watch page, and what shows while
 * the car moves. Every place that can be pressed is an item { key, x, y, w, h, run } of the page, also those that are
 * scrolled away, so that the knob can go to them.
 */
const { C, icon, clean, fit, wrap, wide, LIT } = require('./draw'), { Thumbs } = require('./thumbs'), { clock } = require('./yt'), qr = require('./kit/qr'), { CHOICES } = require('./kept');
const W = 1440, H = 382, RAIL = 120, LEFT = 134, HUD = 4000, STALE = 600000, AGAIN = 20000, NEWS = 7;     // NEWS: lines of what is new that fit
const TABS = [['search', 'Search'], ['home', 'Home'], ['subs', 'Subscriptions'], ['library', 'Library'], ['settings', 'Settings']];
const KEYS = ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const TRACK = 'Keeps the picture on while the car moves. For tracks and private land, and for your passenger only. It turns off when the car next starts.';
const STEPS = ['1. Open the YouTube app on your phone and press Cast.', '2. Press Add a device.', '3. Type this code and press Link.'];
const GETTING = /^yt-dlp: /;   // the service could not get yt-dlp: it says why, in a sentence for the screen
const OFFLINE = /offline|internet|network|uplink|lease|resolve|timed out|timeout|connect|unreachable/i;
const BOX = { fit: [380.5, 679], zoom: [270, 900], fill: [0, 1440] };
const VID = 1;

class View {
    /** o: { model, player, settings, now(), canVideo(), speed(), version } */
    constructor(o) {
        this.o = o; this.m = o.model; this.p = o.player; this.now = o.now || Date.now; this.thumbs = new Thumbs(o.model);
        this.page = 'home'; this.from = 'home'; this.wide = false; this.typing = false; this.q = ''; this.asked = null; this.pop = null; this.hud = 0; this.shown = false; this.born = this.now(); this.offAt = 0;
        this.items = []; this.focus = null; this.knob = false; this.sy = 0; this.sx = {}; this.max = 0; this.maxX = {}; this.down = null; this.fling = null; this.seeking = null; this.barAt = null; this.dirty = true;
    }
    set(k, v) { this.o.settings.set(k, v); }
    get(k) { return this.o.settings.get(k); }
    show() { this.hud = this.now() + HUD; this.dirty = true; }
    ask(title, text, yes, ok) { this.pop = { title, text, yes, ok }; this.focus = 'pop:yes'; this.dirty = true; }
    say(text) { this.m.toast = { text, until: this.now() + 6000 }; this.dirty = true; }
    go(page) { if (this.page === 'cast' && page !== 'cast') this.m.castClose(); this.page = page; this.wide = false; this.typing = false; this.sy = 0; this.sx = {}; this.fling = null; this.seeking = null; this.focus = null; this.dirty = true; if (page === 'cast') this.castAt = this.now(); }
    watch() { if (this.page === 'cast') this.go('settings'); if (this.page !== 'watch') { this.from = this.page; this.fromY = this.sy; this.fromX = this.sx; this.fromFocus = this.focus; } this.page = 'watch'; this.typing = false; this.sy = 0; this.sx = {}; this.fling = null; this.focus = null; this.show(); }
    leave() { const y = this.fromY, x = this.fromX, f = this.fromFocus; this.go(this.from); this.sy = y || 0; this.sx = x || {}; this.focus = f || null; }
    start(it, list) { if (this.p.play(it, list)) this.watch(); }
    find(q) {
        q = q.trim(); this.typing = false; this.focus = null; this.dirty = true;
        if (!q) { this.asked = null; this.q = ''; return; }
        this.q = q; this.asked = q; this.sy = 0; this.sx = {}; this.o.settings.searched(q); this.m.search(q);
    }

    /* ---------- which view ---------- */
    mode() {
        if (!this.m.connected) return 'service';
        if (this.p.blind) return !this.m.active() && this.m.state !== 'ended' ? 'still' : this.p.quiet ? 'drive' : 'audio';
        if (this.page === 'watch') return 'watch';
        if (this.page === 'settings') return 'settings';
        if (this.page === 'details' || this.page === 'cast') return this.page;
        if (this.page === 'search') return this.typing ? 'keys' : 'browse';
        if (this.page === 'library' || this.page === 'list') return 'browse';
        return this.m.auth.state === 'signed_in' ? 'browse' : 'sign';
    }
    /** the picture should be on the screen now */
    wantsPicture() { return this.mode() === 'watch' && !this.p.blind; }
    hudOn() { return this.m.state !== 'playing' || !this.shown || this.now() < this.hud || !!this.seeking; }

    /* ---------- pieces ---------- */
    item(key, x, y, w, h, run, o) { const it = Object.assign({ key, x, y, w, h, run, r: 10 }, o || {}); this.items.push(it); return it; }
    /** where an item is on the screen */
    at(it) { return { x: it.x - (it.row ? this.sx[it.row] || 0 : 0), y: it.y - (it.fixed ? 0 : this.sy), w: it.w, h: it.h }; }
    /** the knob is on it: as in YouTube's app for TVs it turns light, with dark words */
    hot(key) { return this.knob && this.focus === key; }
    mark(it) {
        const b = this.at(it), cv = this.cv;
        if (this.down && !this.down.moved && this.down.key === it.key) cv.roundRect(b.x, b.y, b.w, b.h, it.r, C.press);
        if (this.hot(it.key) && !it.solid) cv.strokeRoundRect(b.x - 2, b.y - 2, b.w + 4, b.h + 4, it.r + 2, 3, this.seeking && it.bar ? C.play : C.text);
    }
    /** a round button with an icon; light: always shown light */
    round(key, name, x, y, w, h, run, o) {
        o = o || {}; const hot = this.hot(key) || o.light, it = this.item(key, x, y, w, h, run, Object.assign({ fixed: true, solid: !o.light, r: Math.min(w, h) / 2 }, o)), b = this.at(it), cx = b.x + w / 2, cy = b.y + h / 2;
        if (hot || o.bg) this.cv.circle(cx, cy, Math.min(w, h) / 2, hot ? C.light : o.bg);
        icon(this.cv, name, cx, cy, o.size || 32, hot ? C.bg : o.fg || C.text); this.mark(it);
    }
    text(s, x, y, size, c, align) { this.cv.text(s, x, y, size, c || C.text, align ? { literal: true, align } : LIT); }
    /** a rounded button with text in it; returns its width */
    pill(key, label, x, y, h, size, run, o) {
        o = o || {}; const pad = o.pad || 22, w = o.w || Math.ceil(wide(this.cv, label, size) + pad * 2), it = this.item(key, x, y, w, h, run, Object.assign({ r: o.r === undefined ? h / 2 : o.r, solid: o.bg !== C.light }, o)), b = this.at(it), hot = this.hot(key), fg = hot ? C.bg : o.fg;
        if (b.x < W && b.x + w > 0 && b.y < H && b.y + h > 0) {
            this.cv.roundRect(b.x, b.y, w, h, it.r, hot ? C.light : o.bg || C.button);
            if (o.left) this.text(fit(this.cv, label, size, w - pad * 2), b.x + pad, b.y + h / 2 + size * 0.35, size, fg); else this.text(label, b.x + w / 2, b.y + h / 2 + size * 0.35, size, fg, 'center');
            this.mark(it);
        }
        return w;
    }
    badge(s, x, y, right) { const w = wide(this.cv, s, 16) + 12; if (right) x -= w; this.cv.roundRect(x, y, w, 22, 4, C.badge); this.text(s, x + 6, y + 16.5, 16); }
    picture(v, x, y, w, h, dim) {
        const cv = this.cv, id = v.thumb || v.id;
        if (!this.thumbs.draw(cv, id, x, y, w, h, 8)) cv.roundRect(x, y, w, h, 8, C.tile);
        if (dim) return;
        if (v.duration_s > 0) this.badge(clock(v.duration_s * 1000), x + w - 6, y + h - 29, true); else if (v.meta && v.list) this.badge(fit(cv, clean(v.meta[0]), 16, w - 30), x + w - 6, y + h - 29, true);
        const s = this.m.saved(v.id), p = this.m.pos[v.id];
        if (s) this.badge(s.ready ? 'Saved' : this.saveText(s), x + 6, y + 6);
        if (p && !p.done && p.ms > 10000) { cv.fillRect(x, y + h - 4, w, 4, C.track); this._played(x, y + h - 4, w * Math.min(1, p.ms / p.total), w, 0); }
    }
    /** the part played */
    _played(x, y, w, all, r) { if (w > 1) this.cv.rampRect(x, y, w, 4, r, [C.play, C.play, C.play, C.play, C.playEnd], x, w); }
    saveText(s) { return s.ready ? 'Saved' : s.error ? (/space/.test(s.error) ? 'No room left' : 'Not saved') : s.pct !== null ? 'Saving ' + Math.round(s.pct) + '%' : this.m.active() ? 'Saves after this' : 'Waiting to save'; }

    /** a row of tiles; returns the y below it */
    shelf(name, list, y, key, open) {
        const cv = this.cv, row = 's:' + key, top = y - this.sy;
        if (top < H && top > -40) this.text(fit(cv, clean(name), 23, 1200), LEFT, top + 34, 23);
        this.maxX[row] = Math.max(0, list.length * 272 - 16 + 40 - (W - LEFT));
        const sx = this.sx[row] = Math.min(this.sx[row] || 0, this.maxX[row]);
        list.forEach((v, i) => {
            const x = LEFT + i * 272, it = this.item(row + ':' + i, x - 4, y + 46, 264, 230, () => (open ? open(v) : this.start(v, list)), { row, r: 11 });
            const X = x - sx, Y = top + 50;
            if (X > W || X + 256 < RAIL || Y > H || Y + 224 < 0) return;
            this.picture(v, X, Y, 256, 144);
            wrap(cv, v.title, 20, 256, 2).forEach((l, k) => this.text(l, X, Y + 171 + k * 24, 20));
            const under = clean(v.channel || (v.meta || []).join(' · '));
            if (under) this.text(fit(cv, under, 17, 256), X, Y + 218, 17, C.dim);
            this.mark(it);
        });
        return y + 278;
    }
    chips(list, y, key) {
        const row = 'c:' + key; let x = LEFT;
        list.forEach((c, i) => { x += this.pill(row + ':' + i, fit(this.cv, clean(c[0]), 19, 260), x, y, 48, 19, c[1], { row, r: 10, pad: 20 }) + 12; });
        this.maxX[row] = Math.max(0, x + 20 - W); this.sx[row] = Math.min(this.sx[row] || 0, this.maxX[row]);
        return y + 48;
    }
    note(title, text, y, again) {
        y = (y === undefined ? 120 : y) - this.sy;
        this.text(title, 180, y + 30, 30); wrap(this.cv, text, 22, 1100, 3).forEach((l, i) => this.text(l, 180, y + 68 + i * 30, 22, C.dim));
        if (again) this.pill('again', 'Try again', 180, y + this.sy + 138, 50, 21, again);
        return y + this.sy + 200;
    }
    trouble(error, y, again) {
        if (OFFLINE.test(error)) return this.note('No internet', 'Turn on the hotspot on your phone. Videos saved in the Library still play.', y, again);
        return this.note('This did not load', clean(error), y, again);
    }

    /* ---------- pages ---------- */
    /** a list of the account's, asked for when it is old, or again after an error */
    need(which) {
        const f = which === 'lists' ? this.m.lists : which === 'chans' ? this.m.chans : this.m.feeds[which], age = f ? this.now() - (f.t || 0) : Infinity;
        if (this.m.auth.state === 'signed_in' && (!f || (!f.loading && age > (f.error ? AGAIN : STALE)))) { if (which === 'lists') this.m.loadPlaylists(); else if (which === 'chans') this.m.loadChannels(); else this.m.feed(which); }
        return (which === 'lists' ? this.m.lists : which === 'chans' ? this.m.chans : this.m.feeds[which]) || { items: [], loading: true };
    }
    feed(which, name, y) {
        const f = this.need(which), again = () => { f.t = 0; this.m.feed(which); };
        if (!f.items.length && !f.shelves) return f.error ? this.trouble(f.error, y + 100, again) : f.loading ? this.note('One moment', 'Loading', y + 100) : this.note('Nothing here yet', '', y + 100);
        if (f.shelves) f.shelves.forEach((s, i) => { y = this.shelf(s.title || (i ? 'More' : name), s.items, y, which + i); }); else y = this.shelf(name, f.items, y, which);
        return y;
    }
    browse() {
        const m = this.m; let y = 0;
        if (this.page === 'home') y = this.feed('home', 'Recommended', y);
        else if (this.page === 'subs') {
            const c = this.need('chans');
            if (c.items.length) y = this.chips(c.items.slice(0, 60).map((x) => [x.title, () => { m.openChannel(x.id, x.title); this.list = 'chan'; this.back = 'subs'; this.go('list'); }]), 14, 'chans');
            y = this.feed('subs', 'New from channels you follow', y);
        } else if (this.page === 'list') {
            const f = this.list === 'chan' ? m.chan : m.list, again = () => (this.list === 'chan' ? m.openChannel(f.id, f.title) : m.openPlaylist(f.id, f.title));
            this.round('listback', 'left', LEFT, 8, 48, 48, () => this.go(this.back), { fixed: false, bg: C.button });
            if (f) this.text(fit(this.cv, clean(f.title), 25, 1100), LEFT + 68, 41 - this.sy, 25);
            y = 50;
            if (!f || (!f.items.length && !(f.shelves && f.shelves.length))) y = f && f.error ? this.trouble(f.error, y + 50, again) : f && f.loading ? this.note('One moment', 'Loading', y + 50) : this.note('Nothing here yet', '', y + 50);
            else if (f.shelves && f.shelves.length) f.shelves.forEach((s, i) => { y = this.shelf(s.title || 'Videos', s.items, y, 'list' + i); }); else for (let i = 0; i * 12 < f.items.length; i++) y = this.shelf(i ? 'More' : 'Videos', f.items.slice(i * 12, i * 12 + 12), y, 'list' + i);
        } else if (this.page === 'search') {
            this.pill('ask', this.q || 'Search', LEFT, 14, 48, 21, () => { this.typing = true; this.focus = 'k:q'; this.dirty = true; }, { w: 460, left: true, pad: 58, fg: this.q ? C.text : C.dim }); icon(this.cv, 'search', LEFT + 34, 38 - this.sy, 28, this.hot('ask') ? C.bg : C.text);
            let x = LEFT + 472; this.o.settings.recent.slice(0, 4).forEach((q, i) => { const s = fit(this.cv, clean(q), 19, 200), w = wide(this.cv, s, 19) + 40; if (x + w < W - 10) x += this.pill('r' + i, s, x, 14, 48, 19, () => this.find(q), { r: 10, pad: 20 }) + 12; });
            y = 62;
            if (this.asked === null) { if (m.auth.state === 'signed_in') y = this.feed('home', 'Recommended', y); } else if (m.searching) y = this.note('One moment', 'Searching', y + 40); else if (m.searchError) y = this.trouble(m.searchError, y + 40, () => this.find(this.asked)); else y = m.results.length ? this.shelf('Results', m.results, y, 'found') : this.note('Nothing found', 'Try other words.', y + 40);
        } else {
            const lib = m.lib; y = lib.length ? this.shelf('Saved on the car', lib, y, 'saved', (v) => this.open(v)) : this.empty('Nothing saved yet', 'Press Save beside a video to keep it on the car.', y);
            if (m.resume.length) y = this.shelf('Carry on watching', m.resume, y, 'resume');
            if (m.auth.state === 'signed_in') {
                [['wl', 'Watch later'], ['hist', 'History'], ['liked', 'Liked videos']].forEach((k) => { const f = this.need(k[0]); if (f.items.length) y = this.shelf(k[1], f.items, y, k[0]); });
                const l = this.need('lists'); if (l.items.length) y = this.shelf('Playlists', l.items, y, 'lists', (v) => { m.openPlaylist(v.list, v.title); this.list = 'list'; this.back = 'library'; this.go('list'); });
            }
        }
        this.max = Math.max(0, y + 6 - H);
    }
    empty(title, text, y) { this.text(title, LEFT, y + 34 - this.sy, 23); this.text(text, LEFT, y + 66 - this.sy, 19, C.dim); return y + 90; }
    /** a saved video */
    open(v) {
        if (v.ready) { this.start(v, this.m.lib.filter((x) => x.ready)); return; }
        this.ask(v.error ? 'This video was not saved' : 'This video is not saved yet', v.error ? 'Remove it from the list, or save it again from its page.' : this.saveText(v) + '. It saves while nothing else plays.', 'Remove', () => this.m.remove(v.id));
    }
    sign() {
        const a = this.m.auth, cv = this.cv;
        if (a.state === 'signed_out') this.m.authStart();
        if (a.state === 'error') { this.trouble(a.msg || 'No answer', 100, () => this.m.authStart(true)); return; }
        if (a.state !== 'code' || !a.code) { this.note('One moment', 'Asking for a code to sign in'); return; }
        const url = a.url || 'https://www.google.com/device';
        if (!this.code || this.code.url !== url) this.code = { url, q: qr.encode(Buffer.from(url), { ecl: 'M' }) };
        const q = this.code.q, u = 260 / (q.size + 8), x0 = 300, y0 = 60;
        cv.fillRect(x0, y0, 260, 260, '#ffffff');
        for (let j = 0; j < q.size; j++) for (let i = 0; i < q.size; i++) if (q.get(i, j)) { let n = 1; while (i + n < q.size && q.get(i + n, j)) n++; cv.fillRect(x0 + (i + 4) * u, y0 + (j + 4) * u, n * u, u + 0.2, '#000000'); i += n; }
        this.text('Sign in on your phone', 610, 110, 28);
        wrap(cv, 'Scan this, or open google.com/device and enter the code.', 21, 500, 3).forEach((l, i) => this.text(l, 610, 146 + i * 30, 21, C.dim));
        cv.text(a.code, 610, 248, 42, C.text, { literal: true, spacing: 3 });
        this.text('Search works without signing in.', 610, 300, 19, C.dim);
    }
    keys() {
        const cv = this.cv, X = 300, w = 900, room = 60;
        cv.roundRect(X, 14, w, 52, 26, C.button);
        let s = this.q; while (s && wide(cv, s, 23) > w - 60) s = s.slice(1);
        this.text(s, X + 24, 48, 23); cv.fillRect(X + 26 + wide(cv, s, 23), 27, 2, 26, C.text);
        KEYS.forEach((l, r) => { const k = (w - 6 * (l.length - 1)) / l.length; l.split('').forEach((ch, i) => this.pill('k:' + ch, ch, X + i * (k + 6), 73 + r * 59, 52, 23, () => { if (this.q.length < room) this.q += ch; }, { w: k, r: 8 })); });
        const k = (w - 18) / 10; let x = X;
        [['Cancel', 2, () => { this.typing = false; this.focus = 'ask'; this.q = this.asked || ''; }], ['Space', 4, () => { if (this.q && this.q.length < room && !/ $/.test(this.q)) this.q += ' '; }], ['Delete', 2, () => { this.q = this.q.slice(0, -1); }], ['Search', 2, () => this.find(this.q)]].forEach((b) => { this.pill('k:' + b[0], b[0], x, 309, 52, 23, b[2], { w: b[1] * k, r: 8, bg: b[0] === 'Search' ? C.light : C.tile, fg: b[0] === 'Search' ? C.bg : C.text }); x += b[1] * k + 6; });
    }
    choice(key) { const s = CHOICES[key], v = this.get(key), i = Math.max(0, s.findIndex((x) => x[0] === v)); return { label: s[i][1], next: s[(i + 1) % s.length][0] }; }
    quality() { const n = this.choice('quality').next; this.set('quality', n); this.m.quality(n); }
    settings() {
        const m = this.m, p = this.p, rep = this.o.reports, onoff = (b) => (b ? 'On' : 'Off'), inn = m.auth.state === 'signed_in', flip = (k) => () => this.set(k, !this.get(k)), turn = (k) => () => this.set(k, this.choice(k).next);
        const rows = [['Quality', this.choice('quality').label, () => this.quality()], ['When a video ends', this.choice('after').label, turn('after')], ['Picture size', this.choice('size').label, turn('size')], ['Sound while driving', onoff(this.get('sound')), flip('sound')],
            ['Video in motion', p.track ? 'On' : p.moving ? 'Park to turn on' : 'Off', () => this.trackTap()], ['Skip sponsor parts', onoff(this.get('skip')), flip('skip')],
            ['Cast from your phone', !m.can('cast') ? 'Update MTube service' : !m.cast || !m.cast.on ? 'Off' : m.cast.phones.length ? 'Phone connected' : 'On', () => { if (m.can('cast')) this.go('cast'); }],
            ['No sound?', m.snd && m.snd.route && m.active() ? 'Try another way' : 'Play a video first', () => { if (m.snd && m.snd.route && m.active()) this.ask('Is there no sound?', 'MTube tries another way to play the sound, from the same place in the video.', 'Try it', () => m.noSound()); }],
            [inn ? 'Sign out' : 'Sign in', '', () => (inn ? this.ask('Sign out?', 'Your account leaves the car. Saved videos stay.', 'Sign out', () => m.signOut()) : this.go('home'))], ['Details for a problem', '', () => { m.diag = null; m.askDiag(); this.go('details'); }]].concat(rep ? [['Share reports', onoff(rep.on), () => { rep.set(!rep.on); this.dirty = true; }]] : []);
        const w = (W - LEFT - 24 - 16) / 2;
        rows.forEach((r, i) => {
            const x = LEFT + (i % 2) * (w + 16), y = 14 + Math.floor(i / 2) * 88, it = this.item('set' + i, x, y, w, 78, r[2], { r: 12, solid: true }), Y = y - this.sy, hot = this.hot(it.key);
            if (Y > H || Y + 78 < 0) return;
            this.cv.roundRect(x, Y, w, 78, 12, hot ? C.light : C.card); this.text(r[0], x + 24, Y + 47, 22, hot ? C.bg : C.text); this.text(r[1], x + w - 24, Y + 47, 22, hot ? C.line : C.dim, 'right'); this.mark(it);
        });
        const y = 14 + Math.ceil(rows.length / 2) * 88 + 20 - this.sy;
        (rep ? ['Share reports sends errors and usage, never who you are or what you watch.'] : []).concat(['MTube ' + this.o.version + '. An unofficial client, not made by or linked to YouTube.', 'Built on RideTube by JustAnotherPU and its iDrive 8 version by Waliworld, GPL-3.0-or-later.', 'Sponsor parts: SponsorBlock (sponsor.ajay.app), CC BY-NC-SA 4.0.']).forEach((l, i) => this.text(l, LEFT + 4, y + i * 26, 17, C.dim));
        this.max = Math.max(0, y + this.sy + 70 - H);
    }
    trackTap() { if (this.p.track) this.p.setTrack(false); else if (!this.p.moving) this.ask('Turn on Video in motion?', TRACK, 'Turn on', () => { if (!this.p.setTrack(true)) this.say('Park to turn on Video in motion'); }); }
    /** the TV code that links a phone, as long as this page is open */
    cast() {
        const m = this.m, c = m.cast || {}, X = 700; m.castOpen(); this.round('castback', 'left', LEFT, 8, 48, 48, () => this.go('settings'), { bg: C.button });
        this.text('Cast from your phone', LEFT + 68, 41, 25);
        const code = c.up && c.code ? c.code.replace(/(\d{3})(?=\d)/g, '$1 ') : '';
        this.text('TV code', LEFT + 4, 116, 21, C.dim);
        if (code) this.cv.text(code, LEFT + 4, 164, 42, C.text, { literal: true, spacing: 2 }); else this.text(c.clock ? 'The head unit\'s clock is wrong' : c.on && !c.up && this.now() - this.castAt > 8000 ? 'No internet' : 'One moment', LEFT + 4, 160, 30);
        const names = c.phones || []; this.text(fit(this.cv, names.length ? 'Connected: ' + clean(names.join(', ')) : 'No phone is connected now.', 19, 520), LEFT + 4, 216, 19, C.dim);
        this.pill('castoff', 'Turn casting off', LEFT, 300, 50, 20, () => this.ask('Turn casting off?', 'Every linked phone needs a new TV code after that.', 'Turn off', () => { m.castOff(); this.go('settings'); }), { fixed: true });
        this.text('The first time', X, 116, 21, C.dim); STEPS.forEach((l, i) => this.text(l, X, 148 + i * 29, 21));
        this.text('After that', X, 264, 21, C.dim); ['Press Cast in the YouTube app and pick MTube.', 'MTube has to be open in the car. Volume: use the car\'s own knob.'].forEach((l, i) => this.text(l, X, 296 + i * 29, 21));
    }
    details() {
        const d = this.m.diag, lines = []; let y = 64;
        this.round('detback', 'left', LEFT, 8, 48, 48, () => this.go('settings'), { fixed: false, bg: C.button }); this.text('Details for a problem', LEFT + 68, 41 - this.sy, 25);
        (d ? ['Speed: ' + (this.o.speed() === null ? 'not read' : Math.round(this.o.speed()) + ' km/h') + '. Picture: ' + (this.o.canVideo() ? 'can be drawn' : 'cannot be drawn')].concat(d.lines) : ['Asking the MTube service']).forEach((l) => wrap(this.cv, l, 17, W - LEFT - 30, 6).forEach((k) => lines.push(k)));
        lines.forEach((l) => { y += 23; const Y = y - this.sy; if (Y > 0 && Y < H + 20) this.text(l, LEFT, Y, 17, /^# /.test(l) ? C.text : C.dim); });
        this.max = Math.max(0, y + 20 - H);
    }

    /* ---------- playing ---------- */
    _bar(x, y, w) {
        const cv = this.cv, m = this.m, it = this.item('bar', x, y - 22, w, 44, () => { this.seeking = this.seeking ? null : { at: m.elapsed }; this.show(); }, { bar: { x, w }, r: 8, fixed: true });
        const at = this.barAt !== null ? this.barAt : this.seeking ? this.seeking.at : m.elapsed, f = m.total > 0 ? Math.max(0, Math.min(1, at / m.total)) : 0;
        cv.fillRect(x, y - 2, w, 4, C.track); this._played(x, y - 2, w * f, w, 2); cv.circle(x + w * f, y, this.barAt !== null || this.seeking ? 11 : 8, C.play);
        this.mark(it);
        return at;
    }
    _buttons(x, y, w, h, gap) {
        const m = this.m, p = this.p, on = m.state === 'playing', k = h > 60 ? 1.25 : 1;
        [['prev', 'prev', () => p.prev()], ['back', 'back', () => m.skip(-10000)], ['play', on ? 'pause' : 'play', () => p.toggle()], ['fwd', 'fwd', () => m.skip(10000)], ['next', 'next', () => p.next()]].forEach((b, i) => {
            // (play is light unless the knob is on another button, as on a TV, where it is the one chosen first)
            const other = this.knob && this.focus && this.focus !== 'b:play';
            this.round('b:' + b[0], b[1], x + i * (w + gap), y, w, h, () => { b[2](); this.show(); }, { size: 34 * k, light: b[0] === 'play' && !other, fg: b[0] === 'next' && !p.upNext().length ? '#ffffff66' : C.text });
        });
    }
    /** what stands over the picture while there is none */
    state() {
        const m = this.m;
        if (m.state === 'preparing') return m.retry ? 'No connection. Trying again' : m.note ? clean(m.note) : 'Loading ' + Math.round(m.pct || 0) + '%';
        if (m.state === 'error') return GETTING.test(m.error || '') ? clean(m.error.replace(GETTING, '')) : OFFLINE.test(m.error || '') ? 'No internet. Turn on the hotspot on your phone.' : 'This video did not play';
        if (m.state === 'ended') return this.p.countdown ? 'Next video in ' + this.p.countdown : '';
        if (m.active() && !this.o.canVideo()) return 'The picture needs a newer MGU Render from the Store';
        if (m.active() && !this.shown) return m.state === 'paused' ? '' : 'Starting the picture';
        return '';
    }
    watchPage() {
        const cv = this.cv, m = this.m, p = this.p, size = BOX[this.get('size')] || BOX.fit, box = this.wide ? size : [64, 679], x = box[0], w = box[1], live = m.state === 'playing' || m.state === 'paused', full = w * 9 / 16;
        if (this.wide) cv.fillRect(0, 0, W, H, '#000000');
        if (this.shown && live) { cv.clip(x, 0, w, H); cv.video(VID, x, (H - full) / 2, w, full, 0); cv.noclip(); } else {
            cv.fillRect(x, 0, w, H, '#000000');
            if (m.id && !live) { cv.clip(x, 0, w, H); this.picture({ id: m.id }, x + (w - 679) / 2, 0, 679, H, true); cv.noclip(); cv.fillRect(x, 0, w, H, '#000000a0'); }
        }
        const hud = this.hudOn(), say = this.state();
        this.item('pic', x, 0, w, H, () => { if (this.hudOn() && m.state === 'playing') { this.hud = 0; this.dirty = true; } else this.show(); }, { fixed: true, quiet: true });
        if (say) wrap(cv, say, 24, w - 60, 2).forEach((l, i, all) => this.text(l, x + w / 2, (m.state === 'error' ? 208 - all.length * 32 : 176) + i * 32, 24, C.text, 'center'));   // (an error has a button below it)
        if (m.state === 'error') { this.pill('again', 'Try again', x + w / 2 - 70, 214, 50, 21, () => p.again(), { w: 140, fixed: true, bg: C.button }); if (m.error && !OFFLINE.test(m.error) && !GETTING.test(m.error)) this.text(fit(cv, clean(m.error), 17, w - 60), x + w / 2, 140, 17, C.dim, 'center'); }
        if (p.countdown) this.pill('stay', 'Cancel', x + w / 2 - 60, 214, 50, 21, () => p.stay(), { w: 120, fixed: true, bg: C.button });
        if (hud && (live || m.state === 'ended')) {
            cv.gradientRect(x, H - 140, w, 140, [[0, '#00000000'], [0.55, '#000000d9'], [1, '#000000d9']]);
            const at = this._bar(x + 24, H - 74, w - 48);
            this._buttons(x + 14, H - 52, 52, 48, 0); this.text(clock(at) + ' / ' + clock(m.total), x + 290, H - 21, 18);
            const ch = m.chapter(); if (ch) this.text(fit(cv, clean(ch), 18, w - 530), x + 430, H - 21, 18, C.dim);
        }
        if (hud) this.round('wide', this.wide ? 'small' : 'wide', x + w - 66, H - 52, 52, 48, () => { this.wide = !this.wide; this.focus = 'wide'; this.show(); }, { size: 34 });
        if (this.wide) return;
        this.round('leave', 'left', 6, 6, 52, 52, () => this.leave());
        const X = 772, r = 648;
        this.text(fit(cv, clean(m.title || m.id), 25, r), X, 38, 25); this.text(fit(cv, clean(m.channel), 19, r), X, 67, 19, C.dim);
        let px = X; const pill = (key, label, run, on) => { px += this.pill(key, label, px, 84, 48, 19, run, { bg: on ? C.light : C.button, fg: on ? C.bg : C.text, fixed: true }) + 10; };
        pill('quality', 'Quality: ' + this.choice('quality').label, () => this.quality());
        pill('size', 'Size: ' + this.choice('size').label, () => { this.set('size', this.choice('size').next); this.wide = true; this.focus = 'wide'; this.show(); });
        if (m.can('download') && m.id) { const s = m.saved(m.id); pill('save', s ? this.saveText(s) : 'Save', () => { if (!s) m.download(m.id, p.cur && p.cur.id === m.id ? p.cur : null, this.get('quality')); else this.ask('Remove this video from the car?', 'You can save it again later.', 'Remove', () => m.remove(m.id)); }, !!(s && s.ready)); }
        const up = p.upNext().slice(0, 3); if (!up.length) return;
        this.text('Up next', X, 164, 19);
        up.forEach((v, i) => { const ux = X + i * 218, it = this.item('up' + i, ux - 4, 170, 212, 176, () => { if (p.queue.indexOf(v) >= 0) p.queue.splice(0, p.queue.indexOf(v) + 1); this.start(v); }, { fixed: true }); this.picture(v, ux, 174, 204, 115); wrap(cv, v.title, 17, 204, 2).forEach((l, k) => this.text(l, ux, 311 + k * 20.5, 17)); this.mark(it); });
    }
    /** the car moves: no picture, large buttons, no lists and no typing */
    audio() {
        const m = this.m, cv = this.cv, known = this.o.speed() !== null;
        this.text(fit(cv, clean(m.title || m.id), 32, 1240), 100, 84, 32);
        this.text(fit(cv, [clean(m.channel), known ? 'The picture returns when you park' : 'The picture starts once the car\'s speed is known'].filter(Boolean).join(' · '), 21, 1240), 100, 120, 21, C.dim);
        const at = this._bar(100, 180, 1060); this.text(clock(at) + ' / ' + clock(m.total), 1340, 187, 19, C.dim, 'right');
        const say = m.state === 'preparing' || m.state === 'error' ? this.state() : ''; if (say) this.text(say, 100, 228, 19, C.dim);
        this._buttons(720 - (5 * 96 + 4 * 24) / 2, 248, 96, 88, 24);
    }
    rail() {
        this.cv.fillRect(0, 0, RAIL, H, C.bg);
        const h = 68, gap = (H - TABS.length * h) / (TABS.length + 1);
        TABS.forEach((t, i) => {
            const y = gap + i * (h + gap), here = this.page === 'list' ? this.back : this.page === 'details' || this.page === 'cast' ? 'settings' : this.page, on = here === t[0], it = this.item('t:' + t[0], 10, y, 100, h, () => { const same = this.page === t[0]; this.go(t[0]); if (t[0] === 'search' && same) { this.asked = null; this.q = ''; } if (this.knob) this.focus = 't:' + t[0]; }, { fixed: true, tab: true, solid: true, r: 12 }), hot = this.hot(it.key), c = hot ? C.bg : C.text;
            if (on || hot) this.cv.roundRect(6, y, 108, h, 12, hot ? C.light : C.tile);
            icon(this.cv, t[0] + (on ? 'On' : ''), 60, y + 24, 32, c); this.text(t[1], 60, y + 58, 16, c, 'center'); this.mark(it);
        });
    }
    /** what plays now, small, on the other pages */
    mini() {
        const m = this.m, cv = this.cv, x = W - 24 - 470, y = H - 12 - 84;
        if (!m.id || !m.active() || this.page === 'cast') return;       // (it would cover the steps there)
        this.max += 96;
        const it = this.item('mini', x, y, 470, 84, () => this.watch(), { fixed: true, r: 12 });
        cv.roundRect(x, y, 470, 84, 12, C.button); this.picture({ id: m.id }, x + 8, y + 8, 121, 68, true);
        wrap(cv, m.title || m.id, 17, 200, 2).forEach((l, i, a) => this.text(l, x + 144, y + (a.length > 1 ? 38 : 48) + i * 21, 17)); this.mark(it);
        [['mini:play', m.state === 'playing' ? 'pause' : 'play', () => this.p.toggle()], ['mini:stop', 'close', () => { this.p.stop(); this.focus = null; }]].forEach((b, i) => { this.round(b[0], b[1], x + 352 + i * 56, y + 14, 56, 56, b[2]); });
    }
    /** what is new after an update (ctx.news): once, parked, never over a video. It comes back until it is answered. */
    offerNews(news) {
        if (this.pop && this.pop.news && this.p.moving) { this.pop = null; this.focus = null; this.dirty = true; }
        if (this.pop || this.typing || this.p.moving || this.mode() === 'watch') return;
        if (news && news.list.length) this.unread = news.take();
        if (this.unread) { this.pop = { news: this.unread }; this.focus = 'pop:yes'; this.dirty = true; }
    }
    newsLines() {
        const out = [];
        this.pop.news.forEach((v, i) => { if (i) out.push({ s: v.version, head: true }); v.notes.forEach((t) => wrap(this.cv, t, 21, 700, 3).forEach((s, k) => out.push({ s, dot: !k }))); });
        if (out.length <= NEWS) return out;
        let n = NEWS - 1; while (n > 1 && (out[n - 1].head || !(out[n].dot || out[n].head))) n--;
        return out.slice(0, n).concat({ s: 'And ' + out.slice(n).filter((q) => q.dot).length + ' more', head: true });
    }
    newsPop() {
        const cv = this.cv, ls = this.newsLines(), h = 165 + ls.length * 29, y = (H - h) / 2, ok = () => { this.pop = null; this.unread = null; this.focus = null; };
        this.items = []; cv.fillRect(0, 0, W, H, '#000000b0'); cv.roundRect(330, y, 780, h, 14, C.pop);
        this.text('MTube ' + this.o.version, 360, y + 50, 26);
        ls.forEach((l, i) => { const b = y + 88 + i * 29; if (l.dot) cv.circle(367, b - 7, 3.5, C.play); this.text(l.s, l.head ? 360 : 384, b, 21, l.head ? '#aaaaaa' : '#e6e6e6'); });
        this.pill('pop:yes', 'OK', 360, y + h - 76, 50, 21, ok, { bg: C.light, fg: C.bg, pad: 40, fixed: true, solid: true });
    }
    popup() {
        if (this.pop.news) { this.newsPop(); return; }
        const cv = this.cv, q = this.pop, ls = wrap(cv, q.text, 21, 580, 5), h = 26 + 31 + 10 + ls.length * 29 + 22 + 50 + 26, y = Math.max(8, (H - h) / 2);
        this.items = []; cv.fillRect(0, 0, W, H, '#000000b0'); cv.roundRect(400, y, 640, h, 14, C.pop);
        this.text(q.title, 430, y + 50, 26); ls.forEach((l, i) => this.text(l, 430, y + 88 + i * 29, 21, '#cccccc'));
        const by = y + h - 76, w = this.pill('pop:yes', q.yes, 430, by, 50, 21, () => { this.pop = null; this.focus = null; q.ok(); }, { bg: this.hot('pop:no') ? C.button : C.light, fg: this.hot('pop:no') ? C.text : C.bg, pad: 28, fixed: true, solid: true });
        this.pill('pop:no', 'Cancel', 442 + w, by, 50, 21, () => { this.pop = null; this.focus = null; }, { bg: C.button, pad: 28, fixed: true });
    }

    draw(cv) {
        const m = this.m, mode = this.mode();
        if (mode !== this.was) { this.was = mode; this.seeking = null; this.barAt = null; if (this.p.blind) { this.pop = null; this.typing = false; } if (this.down) this.down.moved = true; }
        this.cv = cv; this.items = []; this.max = 0; this.thumbs.begin();
        cv.fillRect(0, 0, W, H, C.bg);
        if (mode === 'service') {
            if (this.now() - this.born < 6000) this.note('One moment', 'Starting'); else this.note('MTube\'s service is not running', 'Install MTube service from the Store, then restart the head unit.');
        } else if (mode === 'still') this.note(this.o.speed() === null ? 'One moment' : 'Park to pick a video', this.o.speed() === null ? 'Waiting for the car\'s speed. Videos start once it is known.' : 'The sound can carry on while you drive once a video has started.');
        else if (mode === 'drive') this.note('Paused while you drive', 'The video carries on when you park.');
        else if (mode === 'audio') this.audio();
        else if (mode === 'watch') this.watchPage();
        else { if (mode === 'keys') this.keys(); else if (mode === 'sign') this.sign(); else if (mode === 'settings') this.settings(); else if (mode === 'details') this.details(); else if (mode === 'cast') this.cast(); else this.browse(); this.rail(); if (mode !== 'keys') this.mini(); }
        this.sy = Math.max(0, Math.min(this.sy, this.max));
        if (m.toast && this.now() < m.toast.until) { const s = fit(cv, clean(m.toast.text), 20, 1000), w = wide(cv, s, 20) + 48; cv.roundRect(720 - w / 2, 14, w, 46, 12, '#212121f5'); this.text(s, 720, 44, 20, C.text, 'center'); }
        if (this.pop) this.popup();
        if (this.focus && !this.items.some((i) => i.key === this.focus)) this.focus = null;
    }

    /* ---------- touch ---------- */
    hit(x, y) { for (let i = this.items.length - 1; i >= 0; i--) { const it = this.items[i], b = this.at(it); if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h && (it.tab || !this.items.some((t) => t.tab) || x >= RAIL || it.fixed)) return it; } return null; }
    touch(phase, x, y) {
        const t = this.now(); this.dirty = true; this.knob = false;
        if (phase === 1) {
            const it = this.hit(x, y); this.fling = null; this.seeking = null; this.down = { key: it && it.key, it, x, y, lx: x, ly: y, t, moved: false, way: null, v: 0 };
            if (it && it.bar && this.m.total > 0) this.slide(x);
            return;
        }
        const d = this.down; if (!d) return;
        if (phase === 2) {
            if (d.it && d.it.bar) { if (this.barAt !== null) this.slide(x); return; }
            if (!d.moved && (Math.abs(x - d.x) > 12 || Math.abs(y - d.y) > 12)) { d.moved = true; if (!this.pop) d.way = Math.abs(x - d.x) > Math.abs(y - d.y) ? this.rowAt(d.y) : 'y'; d.lx = x; d.ly = y; d.t = t; return; }
            if (d.moved && d.way) { const by = d.way === 'y' ? d.ly - y : d.lx - x, dt = Math.max(1, t - d.t); this.move(d.way, by); d.v = d.v * 0.4 + 0.6 * by / dt; d.lx = x; d.ly = y; d.t = t; }
            return;
        }
        this.down = null;
        if (d.it && d.it.bar) { if (this.barAt !== null) { this.m.skip(this.barAt - this.m.elapsed); this.barAt = null; this.show(); } return; }
        if (d.moved) { if (d.way && t - d.t < 80 && Math.abs(d.v) > 0.15) this.fling = { way: d.way, v: Math.max(-4, Math.min(4, d.v)), t }; return; }
        const it = this.hit(x, y); if (it && it.key === d.key) it.run();
    }
    slide(x) { const b = this.down.it.bar; this.barAt = Math.max(0, Math.min(1, (x - b.x) / b.w)) * this.m.total; this.show(); }
    /** the row under y, or null */
    rowAt(y) { const it = this.items.filter((i) => i.row && y >= this.at(i).y - 50 && y < this.at(i).y + i.h)[0]; return it ? it.row : null; }
    move(way, by) {
        if (way === 'y') { const v = Math.max(0, Math.min(this.max, this.sy + by)), moved = v !== this.sy; this.sy = v; return moved; }
        const was = this.sx[way] || 0, v = Math.max(0, Math.min(this.maxX[way] || 0, was + by)); this.sx[way] = v; return v !== was;
    }
    /** a list let go of glides on; true while it does */
    glide() {
        const f = this.fling; if (!f) return false;
        const t = this.now(), dt = Math.min(100, t - f.t); f.t = t;
        if (!this.move(f.way, f.v * dt) && dt) { this.fling = null; return true; }
        f.v *= Math.pow(0.996, dt); if (Math.abs(f.v) < 0.03) this.fling = null;
        return true;
    }

    /* ---------- the knob ---------- */
    get places() { return this.items.filter((i) => !i.quiet); }
    _to(it) {
        if (!it) return;
        this.focus = it.key;
        if (!it.fixed && !it.tab) { if (it.y - 50 < this.sy) this.sy = Math.max(0, it.y - 50); else if (it.y + it.h + 10 > this.sy + H) this.sy = Math.min(this.max, it.y + it.h + 10 - H); }
        if (it.row) { const s = this.sx[it.row] || 0; if (it.x - 60 < s + RAIL) this.sx[it.row] = Math.max(0, it.x - 60 - RAIL); else if (it.x + it.w + 60 > s + W) this.sx[it.row] = Math.min(this.maxX[it.row], it.x + it.w + 60 - W); }
    }
    /** the first turn or push only shows where the knob is */
    _wake() {
        const woke = this.knob && this.focus && (this.page !== 'watch' || this.hudOn()); this.knob = true; this.fling = null; this.dirty = true;
        if (this.page === 'watch' || this.p.blind) this.show();
        if (woke) return true;
        const list = this.places; if (this.focus && list.some((i) => i.key === this.focus)) return false;
        this._to(this.pop ? list[0] : list.filter((i) => i.key === 'b:play')[0] || list.filter((i) => !i.tab)[0] || list[0]);
        return false;
    }
    turn(d) {
        if (this.seeking) { this.seeking.at = Math.max(0, Math.min(Math.max(0, this.m.total - 1000), this.seeking.at + d * 10000)); this.show(); return; }
        if (this.mode() === 'details' && this.focus === 'detback') { this.move('y', d * 60); this.dirty = true; return; }
        if (!this._wake()) return;
        const all = this.places, cur = all.filter((i) => i.key === this.focus)[0], list = all.filter((i) => !!i.tab === !!(cur && cur.tab)), i = list.indexOf(cur);
        this._to(list[Math.max(0, Math.min(list.length - 1, i + d))]);
    }
    press() {
        if (this.seeking) { const at = this.seeking.at; this.seeking = null; this.m.skip(at - this.m.elapsed); this.show(); return; }
        if (!this._wake()) return;
        const it = this.places.filter((i) => i.key === this.focus)[0]; if (it) it.run();
    }
    push(way) {
        if (this.seeking) { this.seeking = null; this.show(); return; }
        if (this.pop) { if (way === 'left') { this.pop = null; this.unread = null; this.focus = null; } this.dirty = true; return; }
        const all = this.places, cur = all.filter((i) => i.key === this.focus)[0], mode = this.mode(), tabs = all.filter((i) => i.tab), awake = this.knob;
        if (way === 'left') {
            this.knob = true; this.dirty = true;
            if (mode === 'watch') { if (this.wide) { this.wide = false; this.focus = 'wide'; this.show(); } else if (cur && /^(quality|size|save|up)/.test(cur.key)) { this.show(); this.focus = 'b:play'; } else this.leave(); return; }
            if (mode === 'keys') { this.typing = false; this.focus = 'ask'; return; }
            if (this.page === 'list') { this.go(this.back); return; }
            if (this.page === 'details' || this.page === 'cast') { this.go('settings'); return; }
            // one step to the left each time; the app closes only from the menu, or where there is none
            if (!tabs.length || (awake && cur && cur.tab)) { this.o.close(); return; }
            this._to(tabs.filter((i) => i.key === 't:' + this.page)[0] || tabs[0]); return;
        }
        if (!this._wake() || !cur) return;
        if (way === 'right') { if (cur.tab) this._to(all.filter((i) => !i.tab)[0]); else if (mode !== 'watch') this._to(all.filter((i) => i.key === 'mini')[0]); else if (!this.wide) this._to(all.filter((i) => i.key === 'quality')[0]); return; }
        const a = this.at(cur), sign = way === 'down' ? 1 : -1; let best = null, score = Infinity;
        all.forEach((i) => { if (i === cur || !!i.tab !== !!cur.tab || (cur.row && i.row === cur.row)) return; const b = this.at(i), dy = (b.y + b.h / 2 - a.y - a.h / 2) * sign; if (dy < 10) return; const s = dy * 3 + Math.abs(b.x + b.w / 2 - a.x - a.w / 2); if (s < score) { score = s; best = i; } });
        this._to(best);
    }
}
module.exports = { View, W, H, VID };
