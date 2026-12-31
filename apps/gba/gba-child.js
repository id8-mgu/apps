'use strict';
/**
 * gba-child.js - runs the emulator core in a separate process, on the Store's newer engine (Node 22 at
 * /var/opt/jap-node22/current/bin/node), instead of the app's own Node 8. The core (gba.wasm via gba-core.js)
 * and the frame-to-I420 conversion (videoshm.js) are the hot work; the newer engine runs them a little faster,
 * which helps heavy games. The child writes each frame straight to the shared-memory video file the car's
 * renderer already reads on its own clock, so no frame crosses the pipe. The parent (gba-remote.js) only sends
 * input and commands, and reads back speed numbers.
 *
 * Protocol (newline-delimited JSON):
 *   parent -> child: {c:'load',name,id} {c:'loadstate',slot,id} {c:'save',slot,id} {c:'key',d,b} {c:'skip',n}
 *                    {c:'reset'} {c:'pause',on} {c:'quit'}
 *   child  -> parent: {t:'ready'} {t:'frame',w,h} (first drawn frame) {t:'stat',fps,ticks} {t:'r',id,ok}
 *                     {t:'dead',m} {t:'noshm',m} {t:'log',l,m}
 *
 * It is deliberately dependency-free beyond the app's own gba-core.js and videoshm.js, so the same code runs
 * under either engine. If anything here fails, the parent falls back to running the core in-process.
 */
const path = require('path');

function send(msg) { try { process.stdout.write(JSON.stringify(msg) + '\n'); } catch (e) { /* parent gone */ } }
const log = {
    info: (m) => send({ t: 'log', l: 'info', m: String(m) }),
    warn: (m) => send({ t: 'log', l: 'warn', m: String(m) }),
    error: (m, e) => send({ t: 'log', l: 'error', m: String(m) + (e ? ' ' + (e && e.message || e) : '') }),
};

const o = JSON.parse(process.env.GBA_CHILD || '{}');     // { wasm, romDir, dataDir, video }
const { Gba } = require(path.join(__dirname, 'gba-core'));
const { VideoShm } = require(path.join(__dirname, 'videoshm'));

let shm = null, gotDims = false, fpsN = 0, fpsT = Date.now(), fps = 0, statT = Date.now();
const game = new Gba({ wasm: o.wasm, romDir: o.romDir, dataDir: o.dataDir, log });

game.onFrame = (px, w, h) => {
    fpsN++;
    const now = Date.now();
    if (now - fpsT >= 500) { fps = Math.round(fpsN * 1000 / (now - fpsT)); fpsN = 0; fpsT = now; }
    if (!gotDims) {
        gotDims = true;
        try { shm = new VideoShm(o.video, w, h); } catch (e) { send({ t: 'noshm', m: String(e && e.message || e) }); }
        send({ t: 'frame', w: w, h: h });          // tell the parent to point the renderer at the shared-memory file
    }
    if (shm) { try { shm.writeRGBA(px, w, h); } catch (e) { log.warn('frame: ' + (e && e.message || e)); try { shm.close(); } catch (_) {} shm = null; } }
    if (now - statT >= 400) { statT = now; send({ t: 'stat', fps: fps, ticks: game.ticks || 0 }); }
};
game.onDead = (e) => send({ t: 'dead', m: String(e && e.message || e) });

try { game.start(); send({ t: 'ready' }); }
catch (e) { send({ t: 'dead', m: String(e && e.message || e) }); process.exit(1); }

let quitting = false;
function quit(code) {
    if (quitting) return; quitting = true;
    try { game.save(0); } catch (e) { /* best effort */ }
    try { if (shm) shm.close(); } catch (e) { /* ignore */ }
    process.exit(code || 0);
}

let buf = '';
process.stdin.on('data', (d) => {
    buf += d.toString('utf8');
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (line) handle(line); }
});
process.stdin.on('end', () => quit(0));
process.stdin.on('error', () => quit(0));
process.on('SIGTERM', () => quit(0));
process.on('SIGINT', () => quit(0));

function handle(line) {
    let c; try { c = JSON.parse(line); } catch (e) { return; }
    switch (c && c.c) {
        case 'load': { let ok = false; try { ok = game.loadRom(c.name); } catch (e) { log.error('load', e); } send({ t: 'r', id: c.id, ok: !!ok }); break; }
        case 'loadstate': { let ok = false; try { ok = game.load(c.slot | 0); } catch (e) { log.error('loadstate', e); } send({ t: 'r', id: c.id, ok: !!ok }); break; }
        case 'save': { let ok = false; try { ok = game.save(c.slot | 0); } catch (e) { log.error('save', e); } send({ t: 'r', id: c.id, ok: !!ok }); break; }
        case 'key': try { game.key(!!c.d, c.b | 0); } catch (e) {} break;
        case 'skip': try { game.frameskip(c.n | 0); } catch (e) {} break;
        case 'reset': try { game.reset(); } catch (e) {} break;
        case 'pause': try { game.pause(!!c.on); } catch (e) {} break;     // pause(false) starts the run loop; pause(true) stops it
        case 'quit': quit(0); break;
    }
}
