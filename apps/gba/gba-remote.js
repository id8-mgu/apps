'use strict';
/**
 * gba-remote.js - the app side of the "faster engine" experiment. GbaChild has the same shape the app and
 * controls.js use on the in-process Gba (start/loadRom/key/frameskip/reset/save/load/hasSave/pause, and the
 * .rom/.ticks/.fps fields, onFrame/onDead), but runs the real core in a child process on a newer Node
 * (/var/opt/jap-node22/current/bin/node) via gba-child.js. The child writes frames to the shared-memory video
 * file itself, so onFrame fires once (px = null, with the dimensions) only to let the parent point the renderer
 * at that file; the picture then flows child -> shared memory -> renderer without the app in the loop.
 *
 * If the newer engine is missing, the sandbox refuses to spawn it, or the child does not become ready in time,
 * startAndWait() returns false and the app uses the in-process Gba instead, so nothing breaks.
 *
 * save()/load()/loadRom() are fire-and-forget here (the child does the real work and the result comes back
 * asynchronously); they return true optimistically, and a genuine failure surfaces through onDead or a missing
 * picture, the same way a bad ROM already does in-process. hasSave() reads the save-state file directly.
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const DEFAULT_NODES = ['/var/opt/jap-node22/current/bin/node'];   // the Store's newer engine on the car

class GbaChild {
    constructor(opts) {
        this.o = opts;
        this.log = opts.log || console;
        this.rom = null;
        this.ticks = 0;
        this.fps = 0;
        this.onFrame = null;
        this.onDead = null;
        this.dead = false;
        this.child = null;
        this._buf = '';
        this._gotFrame = false;
        this._onReady = null;
        this._ready = false;
    }

    /** Candidate engine paths: an override first (GBA_NODE / a setting), then the known on-car path. */
    _nodes() {
        const list = [];
        if (this.o.node) list.push(this.o.node);
        if (process.env.GBA_NODE) list.push(process.env.GBA_NODE);
        DEFAULT_NODES.forEach((n) => list.push(n));
        return list.filter((n, i) => n && list.indexOf(n) === i);
    }

    /** Spawn the child on the first engine that exists, and resolve true once it reports ready (else false). */
    startAndWait(timeoutMs) {
        return new Promise((resolve) => {
            const nodes = this._nodes();
            const nodeBin = nodes.find((n) => { try { return fs.existsSync(n); } catch (e) { return false; } });
            if (!nodeBin) { this.log.warn('faster engine: no newer Node found (' + nodes.join(', ') + ')'); return resolve(false); }
            let done = false;
            const finish = (ok) => { if (done) return; done = true; clearTimeout(timer); resolve(ok); };
            const timer = setTimeout(() => { this.log.warn('faster engine: the helper did not start in time'); finish(false); }, timeoutMs || 2000);
            this._onReady = () => finish(true);
            try {
                const env = Object.assign({}, process.env, {
                    GBA_CHILD: JSON.stringify({ wasm: this.o.wasm, romDir: this.o.romDir, dataDir: this.o.dataDir, video: this.o.video }),
                });
                const childJs = this.o.child || path.join(__dirname, 'gba-child.js');
                this.child = cp.spawn(nodeBin, [childJs], { env: env, stdio: ['pipe', 'pipe', 'pipe'] });
            } catch (e) { this.log.warn('faster engine: spawn failed (' + (e && e.message || e) + ')'); return finish(false); }

            this.child.on('error', (e) => { this.log.warn('faster engine: ' + (e && e.message || e)); finish(false); this._fail(e); });
            this.child.on('exit', (code, sig) => { if (!this.dead) { this.log.warn('faster engine: helper exited (' + code + (sig ? '/' + sig : '') + ')'); } finish(false); this._fail(new Error('helper exited')); });
            this.child.stdout.on('data', (d) => this._stdout(d));
            this.child.stderr.on('data', (d) => this.log.warn('faster engine (helper): ' + String(d).trim()));
            this.log.info('faster engine: using ' + nodeBin);
        });
    }

    _stdout(d) {
        this._buf += d.toString('utf8');
        let i;
        while ((i = this._buf.indexOf('\n')) >= 0) {
            const line = this._buf.slice(0, i); this._buf = this._buf.slice(i + 1);
            if (line) this._msg(line);
        }
    }

    _msg(line) {
        let m; try { m = JSON.parse(line); } catch (e) { return; }
        switch (m.t) {
            case 'ready': this._ready = true; if (this._onReady) this._onReady(); break;
            case 'frame':
                if (!this._gotFrame) { this._gotFrame = true; this.w = m.w; this.h = m.h; if (this.onFrame) try { this.onFrame(null, m.w, m.h); } catch (e) {} }
                break;
            case 'stat': if (typeof m.fps === 'number') this.fps = m.fps; if (typeof m.ticks === 'number') this.ticks = m.ticks; break;
            case 'dead': this._fail(new Error(m.m)); break;
            case 'noshm': this.log.warn('faster engine: no shared memory (' + m.m + ')'); break;
            case 'log': (this.log[m.l] || this.log.info)('core: ' + m.m); break;
            case 'r': /* command result; fire-and-forget */ break;
        }
    }

    _fail(e) { if (this.dead) return; this.dead = true; if (this.onDead) try { this.onDead(e); } catch (_) {} }
    _send(obj) { try { if (this.child && this.child.stdin && this.child.stdin.writable) this.child.stdin.write(JSON.stringify(obj) + '\n'); } catch (e) { /* pipe gone */ } }

    // ---- the Gba-shaped interface the app and controls.js call ----
    start() { /* spawning is done in startAndWait */ }
    loadRom(name) { this.rom = name; this._gotFrame = false; this._send({ c: 'load', name: name }); return true; }
    key(down, bit) { this._send({ c: 'key', d: !!down, b: bit | 0 }); }
    frameskip(n) { this._send({ c: 'skip', n: n | 0 }); }
    reset() { this._send({ c: 'reset' }); }
    save(slot) { this._send({ c: 'save', slot: slot | 0 }); return true; }
    load(slot) { if (!this.hasSave(slot)) return false; this._send({ c: 'loadstate', slot: slot | 0 }); return true; }
    hasSave(slot) { try { return fs.existsSync(path.join(this.o.dataDir, 'gba', 'state', 'slot' + slot + '.ss')); } catch (e) { return false; } }
    pause(on) { this._send({ c: 'pause', on: !!on }); }
    kill() { try { this._send({ c: 'quit' }); } catch (e) {} try { if (this.child) this.child.kill('SIGTERM'); } catch (e) {} }
}

module.exports = { GbaChild };
