'use strict';
/**
 * tailnet.js - can an app use a Tailscale running on the head unit? Read-only, and nothing leaves the head unit:
 * the open ports and routes come from /proc, and only a proxy at 127.0.0.2 is spoken to: the SOCKS5 greeting, never a request.
 */
const fs = require('fs'), net = require('net'), os = require('os');
const R = process.env.CAR_LAB_ROOT || '', AT = '127.0.0.2', USUAL = [1055, 1080], MAX = 8;
const read = (f) => { try { return fs.readFileSync(R + f, 'utf8'); } catch (e) { return null; } };
/** '0200007F' (words of four bytes, last byte first) as bytes */
const bytes = (h) => (h.match(/.{8}/g) || []).reduce((a, w) => a.concat(w.match(/../g).reverse().map((b) => parseInt(b, 16))), []);
/** where a port listens. A network's own address is not kept, only that it is one */
function where(h) {
    let b = bytes(h);
    if (b.length === 16 && b.slice(0, 10).every((v) => !v) && b[10] === 255 && b[11] === 255) b = b.slice(12);
    if (b.every((v) => !v)) return 'everywhere';
    if (b.length === 4) return b[0] === 127 ? b.join('.') : shared(b) ? 'a Tailscale address' : 'a network address';
    return b.slice(0, 15).every((v) => !v) && b[15] === 1 ? '::1' : 'a network address';
}
/** the shared range Tailscale takes its addresses from (some mobile networks use it too) */
const shared = (b) => b[0] === 100 && (b[1] & 0xc0) === 64;
function ports() {
    const out = [], seen = {}; let any = false;
    ['/proc/net/tcp', '/proc/net/tcp6'].forEach((f) => {
        const s = read(f); if (s === null) return; any = true;
        s.split('\n').slice(1).forEach((l) => {
            const p = l.trim().split(/\s+/); if (p[3] !== '0A') return;
            const a = p[1].split(':'), o = { port: parseInt(a[1], 16), at: where(a[0]), uid: Number(p[7]) }, k = o.port + o.at;
            if (!seen[k]) { seen[k] = 1; out.push(o); }
        });
    });
    return any ? out.sort((a, b) => a.port - b.port) : null;
}
/** without a network device for the tailnet, or a route to it, an app cannot reach it directly: no need to try */
function direct() {
    const s = read('/proc/net/route');
    const routes = s === null ? null : s.split('\n').slice(1).map((l) => l.trim().split(/\s+/)).filter((p) => p.length > 2 && shared(bytes(p[1]))).map((p) => p[0]);
    let device = null; try { device = Object.keys(os.networkInterfaces()).some((n) => /^tailscale/.test(n)); } catch (e) { /* not allowed to look */ }
    return { device, routes };
}
/** connects, says the SOCKS5 greeting, hangs up */
const greet = (port) => new Promise((done) => {
    const o = { port, connects: false, socks5: false }, s = net.connect({ host: AT, port }); let over = false;
    const end = (why) => { if (over) return; over = true; clearTimeout(t); if (why) o.why = why; s.destroy(); done(o); };
    const t = setTimeout(() => end('no answer'), 1500);
    s.on('connect', () => { o.connects = true; s.write(Buffer.from([5, 1, 0])); });
    s.on('data', (d) => { o.socks5 = d.length > 1 && d[0] === 5 && d[1] === 0; if (!o.socks5) o.reply = d.slice(0, 2).toString('hex'); end(); });
    s.on('error', (e) => end(e.code || 'error')); s.on('close', () => end('closed'));
});
async function look() {
    const l = ports(), mine = l && l.filter((p) => p.at === AT).map((p) => p.port), proxy = [];
    for (const p of (mine || USUAL).slice(0, MAX)) proxy.push(await greet(p));
    const ok = proxy.find((p) => p.socks5);
    return { uid: process.getuid ? process.getuid() : null, listening: l, proxy, direct: direct(),
        verdict: ok ? 'SOCKS5 answers on port ' + ok.port : proxy.some((p) => p.connects) ? 'Connects, no SOCKS5' : 'No proxy found' };
}
module.exports = { look, where, ports };
