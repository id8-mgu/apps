'use strict';
/** for the preview (emu.js with FAKECAR and SCENE): the pretend service, a speed, and a still picture where the video goes */
const fs = require('fs'), path = require('path'), fake = require('./fakeservice');
exports.raw = (name) => {
    const s = fake({ sock: process.env.MGU_YT_SOCKET, frames: process.env.MGU_YT_VIDEO }), o = JSON.parse(name || '{}'); let was = null;
    if (o.signed === false) s.auth = 'signed_out'; if (o.saved) s.lib = [Object.assign(fake.item(4), { ready: true }), Object.assign(fake.item(1), { ready: false, pct: 34 })];
    if (o.offline) { s.fail.feed = 'feed offline'; s.fail.channels = 'feed offline'; }
    const rec = Object.keys(require.cache).filter((f) => /kit[\\/](runtime[\\/])?record\.js$/.test(f)).map((f) => require.cache[f].exports)[0];
    if (rec) { rec.setImage(999, 320, 180, fake.scene(2)); rec.Recorder.prototype.video = function (id, x, y, w, h) { return this.picture(999, x, y, w, h, 0); }; }
    const speed = () => { try { return Number(fs.readFileSync(path.join(path.dirname(process.env.MGU_YT_SOCKET), 'speed'), 'utf8')); } catch (e) { return 0; } };
    return () => { const v = speed(), out = [['de.bmw.infotainment.vehicle.Vehicle2', 'statusCarSpeed2', { speedVehicleCentreOfGravity: v * 64 }]]; was = v; return out; };
};
