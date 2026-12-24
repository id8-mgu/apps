'use strict';
/**
 * knob.js - the iDrive knob from the car's FrontCCU messages: turned (steps, + is to the right), pressed, pushed right or left.
 * The head unit gets the same messages, and may close the app on a push to the left. So nothing in the app needs that push.
 */
const PRESS = { DREHGEBER_KURZ_GEDRUECKT: 1, DREHGEBER_LANG_GEDRUECKT: 2 };
const TILT = { OST_KURZ_GEDRUECKT: 'right', OST_LANG_GEDRUECKT: 'right', 4: 'right', 5: 'right', WEST_KURZ_GEDRUECKT: 'left', WEST_LANG_GEDRUECKT: 'left', 10: 'left', 11: 'left' };
/** a value comes as a number, a name, or { name, value } */
const plain = (v) => (v && typeof v === 'object' ? (v.name !== undefined ? v.name : v.value) : v);
const down = (v) => { const p = plain(v); return p === 1 || p === 2 || !!PRESS[p]; };

class Knob {
    /** o: { turn(steps), press(), push('left' or 'right') } */
    constructor(o) { this.o = o; this.last = null; }
    /** live: false while the app is not in front. The state is still followed, so that nothing old is acted on later */
    feed(v, live) {
        if (!v) return;
        const n = Number(plain(v.frontRotaryEncoderOperation)), was = this.last;
        const now = { n: isFinite(n) ? n : was ? was.n : NaN, down: down(v.frontRotaryEncoderPushButton), way: TILT[plain(v.frontRotaryEncoderDeflection)] || '' };
        this.last = now;
        if (!was || !live) return;                      // the first message only says where the knob is
        let d = ((now.n - was.n + 32768) & 0xffff) - 32768;
        if (!isFinite(now.n) || !isFinite(was.n) || Math.abs(d) > 64) d = 0;       // (a count that starts again)
        if (d) this.o.turn(d);
        if (now.down && !was.down) this.o.press();
        if (now.way && now.way !== was.way) this.o.push(now.way);
    }
}
module.exports = { Knob };
