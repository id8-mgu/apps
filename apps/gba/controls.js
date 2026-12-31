'use strict';
/**
 * controls.js - the iDrive controller + the on-screen buttons -> GBA keys.
 *
 * A GBA needs a D-pad, A, B, L, R, Start and Select. The iDrive has a rotary knob (push in four
 * directions, press) and a touchscreen. There is no gamepad, so two routes run together:
 *
 *   Knob (setting "knob" = "dpad", the default):
 *     push up/down/left/right   D-pad (held while pushed)
 *     press                     A (held while pressed)
 *   On-screen buttons (always): the GAME screen's buttons (app.json), drawn by main.js as a touch
 *     overlay: UP DOWN LEFT RIGHT A B L R START SELECT. Press-and-hold maps to holding the key;
 *     on a car that only reports taps, a tap pulses the key for ~160 ms.
 *
 * This mirrors apps/doom/controls.js: the controller comes in over FrontCCU.statusRotaryEncoderState
 * (and, while the game holds the controller, the renderer forwards the same events from
 * mgu-inputgate.so). The on-screen buttons are the HMI bar buttons, hidden under the full-screen game.
 */
const { KEY } = require('./gba-core');

const DEFL = { MITTELSTELLUNG: 0, NORD_KURZ_GEDRUECKT: 1, NORD_LANG_GEDRUECKT: 2, NORD_UNWIRKSAM: 3, OST_KURZ_GEDRUECKT: 4,
    OST_LANG_GEDRUECKT: 5, OST_UNWIRKSAM: 6, SUED_KURZ_GEDRUECKT: 7, SUED_LANG_GEDRUECKT: 8, SUED_UNWIRKSAM: 9,
    WEST_KURZ_GEDRUECKT: 10, WEST_LANG_GEDRUECKT: 11, WEST_UNWIRKSAM: 12, SIGNAL_UNGUELTIG: 15 };
const PUSH = { KEINE_BETAETIGUNG: 0, DREHGEBER_KURZ_GEDRUECKT: 1, DREHGEBER_LANG_GEDRUECKT: 2, UNWIRKSAM: 3, SIGNAL_UNGUELTIG: 15 };
const num = (v, names) => (typeof v === 'number' ? v : v != null && names[v] != null ? names[v] : 15);
// deflection code -> D-pad key
const DIR = { 1: KEY.UP, 2: KEY.UP, 7: KEY.DOWN, 8: KEY.DOWN, 10: KEY.LEFT, 11: KEY.LEFT, 4: KEY.RIGHT, 5: KEY.RIGHT };
// on-screen button name -> GBA key
const BTN = {
    BTN_UP: KEY.UP, BTN_DOWN: KEY.DOWN, BTN_LEFT: KEY.LEFT, BTN_RIGHT: KEY.RIGHT,
    BTN_A: KEY.A, BTN_B: KEY.B, BTN_L: KEY.L, BTN_R: KEY.R, BTN_START: KEY.START, BTN_SELECT: KEY.SELECT,
};
const TAP_MS = 160;

class Controls {
    /** game: Gba; opts: { log, knob(): 'dpad'|'off', now() } */
    constructor(game, opts) {
        this.game = game; this.o = opts; this.log = opts.log;
        this.now = opts.now || Date.now;
        this.live = false;              // controller data arriving
        this.push = null;               // D-pad key the knob is pushed to, or null
        this.pressed = false;           // knob pressed (A)
        this.lastMsg = ''; this.msgT = 0; this.same = 0; this.cyclic = false;
        this.focused = null;            // on-screen button held (press-and-hold cars)
        this.gp = new Set();            // keys currently held on a USB gamepad
        this.tk = new Set();            // keys currently held by a drawn touch button
        this.held = [];                 // keys currently down
        this.enabled = false;
        this.logged = 0;
    }

    /** a USB controller button/direction changed (gamepad.js) */
    onGamepadKey(bit, down) { if (down) this.gp.add(bit); else this.gp.delete(bit); this.apply(); }

    /** a drawn on-screen button was pressed/released (main.js touch overlay) */
    onTouchKey(bit, down) { if (bit == null) return; if (down) this.tk.add(bit); else this.tk.delete(bit); this.apply(); }
    clearTouch() { if (this.tk.size) { this.tk.clear(); this.apply(); } }
    /** let go of anything the knob was holding (the app left its own screen) */
    releaseKnob() { if (this.push != null || this.pressed) { this.push = null; this.pressed = false; this.apply(); } }

    knobOn() { return !this.o.knob || this.o.knob() !== 'off'; }

    /* ---------- controller ---------- */
    raw(v) {
        if (!v) return;
        const key = JSON.stringify(v);
        if (this.logged < 40 && key !== this.lastMsg) { this.logged++; this.log.info('controller ' + key); }
        const t = this.now();
        if (key === this.lastMsg) { if (++this.same >= 5 && !this.cyclic) { this.cyclic = true; this.log.info('controller: sent cyclically'); } } else this.same = 0;
        this.lastMsg = key; this.msgT = t;
        const pushBtn = num(v.frontRotaryEncoderPushButton, PUSH), defl = num(v.frontRotaryEncoderDeflection, DEFL);
        const valid = pushBtn !== 15 || defl !== 15;
        if (!valid) return;             // no controller behind it (the VM)
        if (!this.live) { this.live = true; this.log.info('controller: live'); }
        this.push = DIR[defl] != null ? DIR[defl] : null;
        this.pressed = pushBtn === 1 || pushBtn === 2;
        this.apply();
    }

    /* ---------- on-screen buttons (bar fallback) ---------- */
    barFocus(name, on) {
        if (on) this.focused = name; else if (this.focused === name) this.focused = null;
        this.apply();
    }
    /** a button was tapped (cars that report taps, not hold): pulse the key */
    barClick(name) {
        if (!this.enabled) return null;
        const k = BTN[name];
        if (k == null) return null;
        this.game.key(true, k);
        setTimeout(() => this.game.key(false, k), TAP_MS);
        return null;
    }

    /* ---------- keys ---------- */
    want() {
        if (!this.enabled) return [];
        const keys = [];
        if (this.knobOn() && this.live) {
            if (this.push != null) keys.push(this.push);
            if (this.pressed) keys.push(KEY.A);
        }
        // press-and-hold on an on-screen button
        if (this.focused && BTN[this.focused] != null) keys.push(BTN[this.focused]);
        // USB gamepad held keys
        this.gp.forEach((k) => { if (keys.indexOf(k) < 0) keys.push(k); });
        // drawn on-screen buttons held
        this.tk.forEach((k) => { if (keys.indexOf(k) < 0) keys.push(k); });
        return keys;
    }
    apply() {
        const keys = this.want();
        this.held.forEach((k) => { if (keys.indexOf(k) < 0) this.game.key(false, k); });
        keys.forEach((k) => { if (this.held.indexOf(k) < 0) this.game.key(true, k); });
        this.held = keys;
    }

    enable(on) { this.enabled = !!on; this.apply(); }
    status() { return { push: this.push, pressed: this.pressed, focused: this.focused, live: this.live }; }
}

module.exports = { Controls, BTN };
