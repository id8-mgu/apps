'use strict';
/** letters.js - the letters the app draws, and the sizes they are made in */
let s = ''; for (let c = 32; c < 127; c++) s += String.fromCharCode(c); for (let c = 0xa1; c < 0x180; c++) if (c !== 0xad) s += String.fromCharCode(c);
module.exports = { CHARS: s + '–—‘’‚“”„•…€™ȘșȚț', SIZES: [40, 52, 64] };
