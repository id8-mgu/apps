'use strict';
/** fakeservice.js - a stand-in for phone-mirror-d on its socket, with an invented phone. It answers slowly. */
const net = require('net'), fs = require('fs');
/** o: { sock, frames, slow (ms), first: what the state is once the app asks } */
module.exports = function fake(o) {
    const slow = o.slow === undefined ? 100 : o.slow, s = { got: [], st: { ev: 'state', version: '0.3.0', state: 'off', name: 'BMW 12345', code: null, phone: null, phones: [], video: null, error: null } };
    let c = null; const put = (m, ms) => setTimeout(() => { if (c && !c.destroyed) c.write(JSON.stringify(m) + '\n'); }, ms);
    s.set = (x) => { Object.assign(s.st, x); put(s.st, 5); };
    /** the phone's picture, w x h; null: none */
    s.phone = (w, h, more) => { try { fs.unlinkSync(o.frames); } catch (e) { /* none */ } if (w) fs.writeFileSync(o.frames, 'MGVF'); s.set(Object.assign(w ? { state: 'on', code: null, phone: 'My phone', phones: [{ id: 'aa11', name: 'My phone' }], video: { w, h, path: o.frames } } : { state: 'wait', phone: null, video: null }, more)); };
    const on = {
        on: (m) => { if (!m.on) s.phone(0, 0, { state: 'off' }); else if (s.st.state === 'off') { s.set({ state: 'starting' }); setTimeout(() => { if (o.first) o.first(s); else s.set({ state: 'wait' }); }, slow * 2); } },
        drop: () => setTimeout(() => s.phone(0), slow), forget: (m) => setTimeout(() => s.phone(0, 0, { phones: s.st.phones.filter((p) => p.id !== m.id) }), slow),
        diag: () => put({ ev: 'diag', lines: ['Service 0.3.0, ' + s.st.state, "Network: the car's Wi-Fi", 'Firewall: open, 4 chains', 'Name found: yes', 'Phones known: 1', 'Picture: ok, 332 x 720, 58.2 a second, 3402 shown, 0 failed'] }, slow),
    };
    const server = net.createServer((k) => { c = k; let b = ''; k.setEncoding('utf8'); put(s.st, 5); k.on('error', () => {}); k.on('data', (d) => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { const m = JSON.parse(b.slice(0, i)); b = b.slice(i + 1); s.got.push(m); on[m.cmd](m); } }); });
    try { fs.unlinkSync(o.sock); } catch (e) { /* none */ } server.listen(o.sock);
    s.close = () => { server.close(); if (c) c.destroy(); }; return s;
};
