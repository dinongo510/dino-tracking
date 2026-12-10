// Sinh lại coach/img/logo-pixel.svg và coach/img/logo-pixel-512.png từ pixelArt.js (không dependency ngoài).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { buildFullPixelLogoSvg, DINO_ICON_ROWS, PX_PALETTE } from '../coach/js/lib/pixelArt.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function hexToRgba(hex) {
  const c = hex.replace('#', '');
  return [
    parseInt(c.slice(0, 2), 16),
    parseInt(c.slice(2, 4), 16),
    parseInt(c.slice(4, 6), 16),
    255,
  ];
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodeRgbaPng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function buildMarkPng512() {
  const size = 512;
  const gridH = DINO_ICON_ROWS.length;
  const gridW = DINO_ICON_ROWS[0].length;
  const cell = Math.floor(size / Math.max(gridW, gridH));
  const padX = Math.floor((size - gridW * cell) / 2);
  const padY = Math.floor((size - gridH * cell) / 2);
  const buf = Buffer.alloc(size * size * 4);

  for (let gy = 0; gy < gridH; gy++) {
    const row = DINO_ICON_ROWS[gy];
    for (let gx = 0; gx < gridW; gx++) {
      const hex = PX_PALETTE[row[gx]];
      if (!hex) continue;
      const [r, g, b, a] = hexToRgba(hex);
      const x0 = padX + gx * cell;
      const y0 = padY + gy * cell;
      for (let dy = 0; dy < cell; dy++) {
        for (let dx = 0; dx < cell; dx++) {
          const i = ((y0 + dy) * size + (x0 + dx)) * 4;
          buf[i] = r;
          buf[i + 1] = g;
          buf[i + 2] = b;
          buf[i + 3] = a;
        }
      }
    }
  }
  return encodeRgbaPng(size, size, buf);
}

const svgOut = path.join(ROOT, 'coach/img/logo-pixel.svg');
const pngOut = path.join(ROOT, 'coach/img/logo-pixel-512.png');
fs.writeFileSync(svgOut, buildFullPixelLogoSvg(), 'utf8');
fs.writeFileSync(pngOut, buildMarkPng512());
console.log('Generated:', svgOut, pngOut);
