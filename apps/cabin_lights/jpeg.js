'use strict';
/** jpeg.js - a JPEG file (Buffer) -> { width, height, data: r, g, b bytes }. The reader is jpeg-js 0.4.4, unchanged, in jpegjs.js */
const read = require('./jpegjs');
exports.decode = (buf) => read(buf, { useTArray: true, formatAsRGBA: false, maxMemoryUsageInMB: 64 });
