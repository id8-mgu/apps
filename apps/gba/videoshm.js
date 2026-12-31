'use strict';
/**
 * videoshm.js - publish the game's frames to a shared-memory file the car's renderer reads by itself.
 *
 * The renderer (mgu-render / idrive7-renderd with CAP_VIDEO) draws a video from a file
 * /dev/shm/mgu-video-<name> and redraws its newest frame on its own clock, so the picture keeps real
 * speed without the app sending (and the screen acknowledging) a frame each time. That round trip is
 * what otherwise throttles a full-screen game to a few frames a second.
 *
 * The file is a 64-byte header (kit/renderd/src/proto.h, struct mgu_video_head) then `nslot` frames of
 * w*h*3/2 bytes each in I420 (the Y plane, then U, then V; rows without padding). To publish a frame we
 * fill the next slot, set `slot`, then bump `seq` - a reader that sees the new seq always sees the
 * matching slot. With 3 slots the writer stays two frames ahead of the one being read, so no tearing.
 *
 * Colours: BT.601, full range (matrix 0, full 1), matching the fixed-point conversion below.
 */
const fs = require('fs');

const MAGIC = 0x4656474d;   // "MGVF"
const HEAD = 64;

class VideoShm {
    constructor(path, w, h, opts) {
        opts = opts || {};
        this.path = path;
        this.w = w & ~1; this.h = h & ~1;                      // the renderer wants even dimensions
        this.nslot = Math.min(4, Math.max(2, opts.nslot || 3));
        this.ySize = this.w * this.h;
        this.cSize = (this.w >> 1) * (this.h >> 1);
        this.frameSize = this.ySize + this.cSize * 2;          // = w*h*3/2
        this.seq = 0; this.slot = 0;
        this.plane = Buffer.allocUnsafe(this.frameSize);       // one frame, reused
        this._w4 = Buffer.allocUnsafe(4);

        const head = Buffer.alloc(HEAD);
        head.writeUInt32LE(MAGIC, 0);
        head.writeUInt32LE(1, 4);          // version
        head.writeUInt32LE(this.w, 8);
        head.writeUInt32LE(this.h, 12);
        head.writeUInt32LE(0, 16);         // seq
        head.writeUInt32LE(0, 20);         // slot
        head.writeUInt32LE(this.nslot, 24);
        head.writeUInt32LE(0, 28);         // matrix: 0 = BT.601
        head.writeUInt32LE(1, 32);         // full: 1 = full range

        this.fd = fs.openSync(path, 'w+');                     // owned by this app (the renderer checks the owner)
        fs.ftruncateSync(this.fd, HEAD + this.nslot * this.frameSize);
        fs.writeSync(this.fd, head, 0, HEAD, 0);
    }

    /** Convert an RGBA framebuffer (w*h*4, bytes R,G,B,A) to I420 and publish it as the newest frame. */
    writeRGBA(px, w, h) {
        if (w !== this.w || h !== this.h) return false;
        const next = (this.slot + 1) % this.nslot;
        this._toI420(px);
        fs.writeSync(this.fd, this.plane, 0, this.frameSize, HEAD + next * this.frameSize);
        // publish: slot first, then seq
        this.slot = next;
        this._w4.writeUInt32LE(this.slot, 0); fs.writeSync(this.fd, this._w4, 0, 4, 20);
        this.seq = (this.seq + 1) >>> 0;
        this._w4.writeUInt32LE(this.seq, 0); fs.writeSync(this.fd, this._w4, 0, 4, 16);
        return true;
    }

    _toI420(px) {
        const w = this.w, h = this.h, plane = this.plane, cw = w >> 1;
        const uOff = this.ySize, vOff = this.ySize + this.cSize;
        // Y, full-range BT.601 (77+150+29 = 256)
        for (let i = 0, p = 0; i < this.ySize; i++, p += 4) {
            plane[i] = (77 * px[p] + 150 * px[p + 1] + 29 * px[p + 2]) >> 8;
        }
        // U, V: one sample per 2x2 block, averaged
        for (let y = 0; y < h; y += 2) {
            const r0 = y * w, r1 = r0 + w, cy = (y >> 1) * cw;
            for (let x = 0; x < w; x += 2) {
                const a = (r0 + x) << 2, b = (r0 + x + 1) << 2, c = (r1 + x) << 2, d = (r1 + x + 1) << 2;
                const R = (px[a] + px[b] + px[c] + px[d]) >> 2;
                const G = (px[a + 1] + px[b + 1] + px[c + 1] + px[d + 1]) >> 2;
                const B = (px[a + 2] + px[b + 2] + px[c + 2] + px[d + 2]) >> 2;
                let U = ((-43 * R - 85 * G + 128 * B) >> 8) + 128;
                let V = ((128 * R - 107 * G - 21 * B) >> 8) + 128;
                U = U < 0 ? 0 : U > 255 ? 255 : U;
                V = V < 0 ? 0 : V > 255 ? 255 : V;
                const ci = cy + (x >> 1);
                plane[uOff + ci] = U;
                plane[vOff + ci] = V;
            }
        }
    }

    close() {
        try { fs.closeSync(this.fd); } catch (e) { /* ignore */ }
        try { fs.unlinkSync(this.path); } catch (e) { /* ignore */ }
        this.fd = null;
    }
}

module.exports = { VideoShm };
