'use strict';
/** for the preview (emu.js with FAKECAR and SCENE): the pretend service, a speed, and a plain picture where the phone's goes.
 *  SCENE: {"state":"wait"|"code"|"on"|"nonet", "side":true} */
const fs = require('fs'), path = require('path'), fake = require('./fakeservice');
function paint(w, h) { const b = Buffer.alloc(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4, tile = x % 22 > 4 && y % 22 > 4 && y > 14; b[o] = tile ? 60 + 140 * x / w : 24; b[o + 1] = tile ? 120 : 30 + 40 * y / h; b[o + 2] = tile ? 190 - 90 * y / h : 60; b[o + 3] = 255; } return b; }
exports.raw = (name) => {
    const o = JSON.parse(name || '{}'), w = o.side ? 780 : 332, h = o.side ? 360 : 720, first = (s) => { if (o.state === 'on') s.phone(w, h); else s.set({ state: o.state || 'wait', code: o.state === 'code' ? '4072' : null, phones: o.phones ? [{ id: 'aa11', name: 'My phone' }] : [] }); };
    fake({ sock: process.env.MIRROR_SOCKET, frames: process.env.MIRROR_FRAMES, first });
    const rec = Object.keys(require.cache).filter((f) => /kit[\\/](runtime[\\/])?record\.js$/.test(f)).map((f) => require.cache[f].exports)[0], gpu = Object.keys(require.cache).filter((f) => /renderd\.js$/.test(f)).map((f) => require.cache[f].exports)[0];
    Object.keys(gpu || {}).forEach((k) => { if (gpu[k].prototype && 'canVideo' in gpu[k].prototype) Object.defineProperty(gpu[k].prototype, 'canVideo', { get: () => true }); });
    if (rec) { const k = o.side ? 2.6 : 3.6, a = Math.round(w / k), b = Math.round(h / k); rec.setImage(999, a, b, paint(a, b)); rec.Recorder.prototype.video = function (id, x, y, a, b) { return this.picture(999, x, y, a, b, 0); }; }
    const speed = () => { try { return Number(fs.readFileSync(path.join(path.dirname(process.env.MIRROR_SOCKET), 'speed'), 'utf8')); } catch (e) { return 0; } };
    return () => [['de.bmw.infotainment.vehicle.Vehicle2', 'statusCarSpeed2', { speedVehicleCentreOfGravity: speed() * 64 }]];
};
