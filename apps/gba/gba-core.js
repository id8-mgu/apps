'use strict';
/**
 * gba-core.js - runs a Game Boy Advance core (compiled to WebAssembly: gba.wasm) inside the app.
 *
 *   const game = new Gba({ wasm, romDir, dataDir, log });
 *   game.start();                      // compiles + instantiates the wasm, inits the core
 *   game.loadRom('zelda.gba');         // reads the ROM through the fs shim
 *   game.key(true, KEY.A);             // press / release GBA buttons
 *   game.run();                        // ticks at ~59.73 Hz; game.onFrame(rgba,w,h) after each drawn frame
 *
 * This is the same shape as apps/doom/doom-core.js. Node 8 has no WASI, so the handful of system
 * calls the C core makes are implemented here over `fs`: one preopened directory "/", where
 * "/rom/..." is the user's game files (read-only) and "/state/..." / "/save/..." live in the app's
 * data folder (save states and battery saves). 64-bit arguments arrive as two 32-bit halves (the
 * build runs binaryen's --legalize-js-interface for Node 8).
 *
 * The wasm must export (see src/gba_mgu.c):
 *   _initialize()                         wasi reactor init
 *   mgu_argbuf() -> ptr                   buffer JS writes the ROM path into before mgu_load_rom
 *   mgu_start() -> int                    create + init the core (0 ok)
 *   mgu_load_rom() -> int                 load the ROM whose path is in argbuf (0 ok)
 *   mgu_reset()                           reset the loaded game
 *   mgu_width() -> 240, mgu_height() -> 160
 *   mgu_screen() -> ptr                   RGBA framebuffer (240*160*4), valid until the next tick
 *   mgu_key(down, bit)                    set/clear a GBA key bit (see KEY below)
 *   mgu_tick()                            run one video frame; calls env.js_frame() when a frame is drawn
 *   mgu_frameskip(n)                      0..3 frames skipped between drawn frames
 *   mgu_save(slot) -> int, mgu_load(slot) -> int   save-state to /state/slot<n> (0 ok)
 *   mgu_sram_dirty() -> int               1 if the battery save changed (JS then flushes it; optional)
 */
const fs = require('fs');
const path = require('path');

// GBA key bits (REG_KEYINPUT order): the C side maps these to the core's own key enum.
const KEY = { A: 0, B: 1, SELECT: 2, START: 3, RIGHT: 4, LEFT: 5, UP: 6, DOWN: 7, R: 8, L: 9 };

const E = { OK: 0, BADF: 8, EXIST: 20, INVAL: 28, IO: 29, ISDIR: 31, NOENT: 44, NOSYS: 52 };
const FPS = 59.7275;                 // GBA refresh
const TIC_MS = 1000 / FPS;
function mono() { const t = process.hrtime(); return t[0] * 1000 + t[1] / 1e6; }

class Exit extends Error { constructor(code) { super('gba exited (' + code + ')'); this.code = code; } }

class Gba {
    constructor(opts) {
        this.o = opts;
        this.log = opts.log || console;
        this.fds = new Map();
        this.nextFd = 4;
        this.t0 = mono();
        this.dead = null;
        this.frameReady = false;
        this.timer = null;
        this.paused = false;
        this.onFrame = null;
        this.rom = null;
        this.ticks = 0;   /* total emulated frames run (drawn or skipped); drives the game-speed readout */
        this.out = '';
    }

    /* ---------- memory helpers (views are remade: memory.grow detaches them) ---------- */
    get u8() { return new Uint8Array(this.mem.buffer); }
    get dv() { return new DataView(this.mem.buffer); }
    str(p, n) { return Buffer.from(this.mem.buffer, p, n).toString('utf8'); }

    /** where a guest path points on disk: { file, ro } or null */
    resolve(p) {
        p = p.replace(/^\/+/, '').replace(/^\.\//, '');
        if (p.split('/').indexOf('..') >= 0) return null;
        if (p.indexOf('rom/') === 0) return { file: path.join(this.o.romDir, p.slice(4)), ro: true };
        return { file: path.join(this.o.dataDir, 'gba', p), ro: false };
    }

    imports() {
        const self = this;
        // WASI preview1 shim, same as doom-core.js (one preopened dir, fd 3 = "/").
        const w = {
            fd_close(fd) { const f = self.fds.get(fd); if (!f) return E.BADF; try { fs.closeSync(f.fd); } catch (e) {} self.fds.delete(fd); return E.OK; },
            fd_fdstat_get(fd, p) {
                const dv = self.dv;
                const type = fd <= 2 ? 2 : fd === 3 ? 3 : self.fds.has(fd) ? 4 : -1;
                if (type < 0) return E.BADF;
                for (let i = 0; i < 24; i++) dv.setUint8(p + i, 0);
                dv.setUint8(p, type);
                dv.setUint32(p + 8, 0xffffffff, true); dv.setUint32(p + 12, 0xffffffff, true);
                dv.setUint32(p + 16, 0xffffffff, true); dv.setUint32(p + 20, 0xffffffff, true);
                return E.OK;
            },
            fd_fdstat_set_flags() { return E.OK; },
            fd_sync(fd) { const f = self.fds.get(fd); if (f) { try { fs.fsyncSync(f.fd); } catch (e) {} } return E.OK; },
            fd_tell(fd, out) { const f = self.fds.get(fd); if (!f) return E.BADF; const dv = self.dv; dv.setUint32(out, f.pos >>> 0, true); dv.setUint32(out + 4, Math.floor(f.pos / 4294967296), true); return E.OK; },
            fd_filestat_get(fd, out) {
                const f = self.fds.get(fd);
                let st; try { st = f ? fs.fstatSync(f.fd) : null; } catch (e) { return E.IO; }
                if (!st) return (fd <= 3 ? E.OK : E.BADF);
                const dv = self.dv; for (let i = 0; i < 64; i++) dv.setUint8(out + i, 0);
                dv.setUint8(out + 16, st.isDirectory() ? 3 : 4);               // filetype
                dv.setUint32(out + 32, st.size >>> 0, true); dv.setUint32(out + 36, Math.floor(st.size / 4294967296), true);
                return E.OK;
            },
            fd_filestat_set_size(fd, lo, hi) {
                const f = self.fds.get(fd);
                if (!f) return E.BADF;
                const size = (hi | 0) * 4294967296 + (lo >>> 0);
                try { fs.ftruncateSync(f.fd, size); } catch (e) { return E.IO; }
                return E.OK;
            },
            fd_prestat_get(fd, p) {
                if (fd !== 3) return E.BADF;
                const dv = self.dv; dv.setUint32(p, 0, true); dv.setUint32(p + 4, 1, true);
                return E.OK;
            },
            fd_prestat_dir_name(fd, p, n) { if (fd !== 3) return E.BADF; if (n >= 1) self.u8[p] = 47; return E.OK; },
            fd_read(fd, iovs, n, nread) {
                const f = self.fds.get(fd);
                if (!f) { self.dv.setUint32(nread, 0, true); return fd === 0 ? E.OK : E.BADF; }
                let total = 0;
                try {
                    for (let i = 0; i < n; i++) {
                        const dv = self.dv, b = dv.getUint32(iovs + i * 8, true), len = dv.getUint32(iovs + i * 8 + 4, true);
                        if (!len) continue;
                        const got = fs.readSync(f.fd, Buffer.from(self.mem.buffer, b, len), 0, len, f.pos);
                        f.pos += got; total += got;
                        if (got < len) break;
                    }
                } catch (e) { return E.IO; }
                self.dv.setUint32(nread, total, true);
                return E.OK;
            },
            fd_write(fd, iovs, n, nwritten) {
                let total = 0;
                const f = self.fds.get(fd);
                try {
                    for (let i = 0; i < n; i++) {
                        const dv = self.dv, b = dv.getUint32(iovs + i * 8, true), len = dv.getUint32(iovs + i * 8 + 4, true);
                        const buf = Buffer.from(self.mem.buffer, b, len);
                        if (fd === 1 || fd === 2) self.print(buf.toString('utf8'));
                        else if (f) { fs.writeSync(f.fd, buf, 0, len, f.pos); f.pos += len; } else return E.BADF;
                        total += len;
                    }
                } catch (e) { return E.IO; }
                self.dv.setUint32(nwritten, total, true);
                return E.OK;
            },
            fd_seek(fd, lo, hi, whence, out) {
                const f = self.fds.get(fd);
                if (!f) return E.BADF;
                const off = (hi | 0) * 4294967296 + (lo >>> 0);
                let base = 0;
                if (whence === 1) base = f.pos;
                else if (whence === 2) { try { base = fs.fstatSync(f.fd).size; } catch (e) { return E.IO; } }
                const np = base + off;
                if (np < 0) return E.INVAL;
                f.pos = np;
                const dv = self.dv; dv.setUint32(out, np >>> 0, true); dv.setUint32(out + 4, Math.floor(np / 4294967296), true);
                return E.OK;
            },
            path_open(dirfd, dirflags, p, plen, oflags, rbLo, rbHi, riLo, riHi, fdflags, out) {
                if (dirfd !== 3) return E.BADF;
                const r = self.resolve(self.str(p, plen));
                if (!r) return E.NOENT;
                const creat = oflags & 1, dir = oflags & 2, excl = oflags & 4, trunc = oflags & 8;
                const write = (rbLo & 0x40) !== 0 || creat || trunc;
                if (dir) { try { return fs.statSync(r.file).isDirectory() ? E.NOSYS : E.NOENT; } catch (e) { return E.NOENT; } }
                if (write && r.ro) return E.NOENT;
                let flag = write ? (trunc ? 'w+' : 'r+') : 'r';
                try {
                    if (write) {
                        mkdirp(path.dirname(r.file));
                        if (excl && fs.existsSync(r.file)) return E.EXIST;
                        if (!fs.existsSync(r.file)) { if (!creat) return E.NOENT; flag = 'w+'; }
                    }
                    const nfd = fs.openSync(r.file, flag);
                    if (fs.fstatSync(nfd).isDirectory()) { fs.closeSync(nfd); return E.ISDIR; }
                    const id = self.nextFd++;
                    self.fds.set(id, { fd: nfd, pos: 0, path: r.file });
                    self.dv.setUint32(out, id, true);
                    return E.OK;
                } catch (e) { return e.code === 'ENOENT' ? E.NOENT : E.IO; }
            },
            path_create_directory(dirfd, p, n) { const r = self.resolve(self.str(p, n)); if (!r || r.ro) return E.NOENT; try { mkdirp(r.file); return E.OK; } catch (e) { return E.IO; } },
            path_filestat_get(dirfd, flags, p, n, out) {
                const r = self.resolve(self.str(p, n));
                if (!r) return E.NOENT;
                let st; try { st = fs.statSync(r.file); } catch (e) { return E.NOENT; }
                const dv = self.dv; for (let i = 0; i < 64; i++) dv.setUint8(out + i, 0);
                dv.setUint8(out + 16, st.isDirectory() ? 3 : 4);               // filetype
                dv.setUint32(out + 32, st.size >>> 0, true); dv.setUint32(out + 36, Math.floor(st.size / 4294967296), true);
                return E.OK;
            },
            path_unlink_file(dirfd, p, n) { const r = self.resolve(self.str(p, n)); if (!r || r.ro) return E.NOENT; try { fs.unlinkSync(r.file); return E.OK; } catch (e) { return E.NOENT; } },
            path_rename(fd1, p1, n1, fd2, p2, n2) {
                const a = self.resolve(self.str(p1, n1)), b = self.resolve(self.str(p2, n2));
                if (!a || !b || a.ro || b.ro) return E.NOENT;
                try { fs.renameSync(a.file, b.file); return E.OK; } catch (e) { return E.NOENT; }
            },
            clock_time_get(id, prec, out) {
                const ns = Math.round((mono()) * 1e6);
                const dv = self.dv; dv.setUint32(out, ns >>> 0, true); dv.setUint32(out + 4, Math.floor(ns / 4294967296), true);
                return E.OK;
            },
            environ_get() { return E.OK; },
            environ_sizes_get(cp, bp) { const dv = self.dv; dv.setUint32(cp, 0, true); dv.setUint32(bp, 0, true); return E.OK; },
            proc_exit(code) { throw new Exit(code); },
            random_get(p, n) { const u = self.u8; for (let i = 0; i < n; i++) u[p + i] = (Math.random() * 256) | 0; return E.OK; },
        };
        const env = {
            js_ticks: () => Math.floor(mono() - self.t0) >>> 0,
            js_frame: () => { self.frameReady = true; },
            // audio is optional; the C side may push samples here. Stubbed unless main.js wires it.
            js_audio: (ptr, nsamples) => { if (self.onAudio) self.onAudio(new Int16Array(self.mem.buffer, ptr, nsamples * 2)); },
        };
        return { wasi_snapshot_preview1: w, env };
    }

    print(s) {
        this.out += s;
        let i;
        while ((i = this.out.indexOf('\n')) >= 0) { const line = this.out.slice(0, i).trim(); this.out = this.out.slice(i + 1); if (line) this.log.info('gba: ' + line); }
    }

    /** Load and start the core (synchronous compile: a few seconds on the head unit, once). */
    start() {
        mkdirp(path.join(this.o.dataDir, 'gba', 'state'));
        mkdirp(path.join(this.o.dataDir, 'gba', 'save'));
        const t = Date.now();
        const mod = new WebAssembly.Module(fs.readFileSync(this.o.wasm));
        this.inst = new WebAssembly.Instance(mod, this.imports());
        this.mem = this.inst.exports.memory;
        this.x = this.inst.exports;
        this.log.info('gba: wasm ready in ' + (Date.now() - t) + ' ms');
        if (this.x._initialize) this.x._initialize();
        this.guard(() => { if (this.x.mgu_start() !== 0) throw new Error('core init failed'); });
        this.w = this.x.mgu_width(); this.h = this.x.mgu_height();
    }

    /** Load a ROM by name (relative to romDir). Returns true on success. */
    loadRom(name) {
        if (!this.x || this.dead) return false;
        const guestPath = '/rom/' + name;
        const s = Buffer.from(guestPath + '\0', 'utf8');
        if (s.length > 1024) throw new Error('gba: rom path too long');
        this.u8.set(s, this.x.mgu_argbuf());
        let ok = false;
        this.guard(() => { ok = this.x.mgu_load_rom() === 0; });
        // Never log the game's file name: the log lines and errors can be sent in reports, and a game name is personal.
        if (ok) { this.rom = name; this.log.info('gba: loaded a game'); }
        else this.log.error('gba: failed to load a game');
        return ok;
    }

    guard(fn) {
        if (this.dead) return;
        try { fn(); } catch (e) {
            this.dead = e;
            this.stop();
            if (e instanceof Exit) this.log.info('gba: ' + e.message); else this.log.error('gba crashed', e);
            if (this.onDead) this.onDead(e);
        }
    }

    key(down, bit) { if (!this.dead && this.x) this.x.mgu_key(down ? 1 : 0, bit); }
    reset() { if (!this.dead && this.x && this.rom) this.guard(() => this.x.mgu_reset()); }
    frameskip(n) { if (!this.dead && this.x && this.x.mgu_frameskip) this.x.mgu_frameskip(n | 0); }

    hasSave(slot) { return fs.existsSync(path.join(this.o.dataDir, 'gba', 'state', 'slot' + slot + '.ss')); }
    save(slot) { if (!this.x || this.dead || !this.rom) return false; let ok = false; this.guard(() => { ok = this.x.mgu_save(slot | 0) === 0; }); return ok; }
    load(slot) { if (!this.x || this.dead || !this.hasSave(slot)) return false; let ok = false; this.guard(() => { ok = this.x.mgu_load(slot | 0) === 0; }); return ok; }

    /** the last frame: RGBA bytes (a view into the core's memory, valid until the next tick) */
    frame() { return new Uint8Array(this.mem.buffer, this.x.mgu_screen(), this.w * this.h * 4); }

    /** One video frame; returns true when a new frame was drawn (false when skipped). */
    tick() {
        this.frameReady = false;
        this.guard(() => this.x.mgu_tick());
        this.ticks++;
        return this.frameReady;
    }

    /** Tick at ~59.73 Hz, aligned to the core's clock. */
    run() {
        if (this.timer || this.dead || !this.rom) return;
        const loop = () => {
            this.timer = null;
            if (this.paused || this.dead) return;
            if (this.tick() && this.onFrame) this.onFrame(this.frame(), this.w, this.h);
            const now = mono() - this.t0, next = (Math.floor(now / TIC_MS) + 1) * TIC_MS;
            this.timer = setTimeout(loop, Math.max(1, Math.ceil(next - now) + 1));
        };
        this.timer = setTimeout(loop, 0);
    }
    stop() { if (this.timer) { clearTimeout(this.timer); this.timer = null; } }
    pause(on) {
        on = !!on;
        if (on && !this.paused) this.pausedAt = mono();
        if (!on && this.paused && this.pausedAt != null) { this.t0 += mono() - this.pausedAt; this.pausedAt = null; }
        this.paused = on;
        if (on) this.stop(); else this.run();
    }
}

function mkdirp(d) {
    if (fs.existsSync(d)) return;
    mkdirp(path.dirname(d));
    try { fs.mkdirSync(d); } catch (e) { if (e.code !== 'EEXIST') throw e; }
}

module.exports = { Gba, KEY, FPS, TIC_MS };
