'use strict';
/** thumbs.js - the small pictures: asked for when they are drawn, kept in as many slots as the renderer has room for. */
const { setImage } = require('./kit/record');
const FIRST = 200, SLOTS = 56;

class Thumbs {
    constructor(model) { this.m = model; this.slots = new Map(); this.free = []; for (let i = 0; i < SLOTS; i++) this.free.push(FIRST + i); this.frame = 0; }
    begin() { this.frame++; }
    _slot() {
        if (this.free.length) return this.free.pop();
        let old = null;
        this.slots.forEach((s, id) => { if (s.frame !== this.frame && (!old || s.frame < old[1].frame)) old = [id, s]; });
        if (!old) return 0;
        this.slots.delete(old[0]);
        return old[1].id;
    }
    /** false while it is not here yet */
    draw(cv, id, x, y, w, h, r) {
        let s = this.slots.get(id);
        if (!s) {
            const t = this.m.thumbs[id];
            if (!t) { this.m.wantThumb(id); return false; }
            const n = this._slot();
            if (!n) return false;
            setImage(n, t.w, t.h, t.buf);
            delete this.m.thumbs[id];         // (the slot has it now; asked for again once the slot went to another)
            s = { id: n }; this.slots.set(id, s);
        }
        s.frame = this.frame;
        cv.picture(s.id, x, y, w, h, r);
        return true;
    }
}
module.exports = { Thumbs, SLOTS };
