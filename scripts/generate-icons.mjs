import fs from 'node:fs';
import zlib from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function drawKittyPng(size) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  const setPixel = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const idx = y * (1 + size * 4) + 1 + x * 4;
    raw[idx] = r;
    raw[idx + 1] = g;
    raw[idx + 2] = b;
    raw[idx + 3] = a;
  };

  for (let y = 0; y < size; y += 1) {
    raw[y * (1 + size * 4)] = 0;
    for (let x = 0; x < size; x += 1) {
      const nx = x / size;
      const ny = y / size;
      // Pastel pink background #f8c8dc
      let [r, g, b] = [248, 200, 220];

      // White kitty head oval centered at (0.5, 0.56)
      const dx = (nx - 0.5) / 0.31;
      const dy = (ny - 0.56) / 0.24;
      const inHead = dx * dx + dy * dy <= 1.0;
      // Left & right triangle ears
      const inLeftEar = ny >= 0.2 && ny <= 0.44 && nx >= 0.21 + (ny - 0.2) * 0.12 && nx <= 0.24 + (ny - 0.2) * 0.7;
      const inRightEar = ny >= 0.2 && ny <= 0.44 && nx <= 0.79 - (ny - 0.2) * 0.12 && nx >= 0.76 - (ny - 0.2) * 0.7;

      if (inHead || inLeftEar || inRightEar) {
        [r, g, b] = [255, 250, 244];
      }

      // Cocoa eyes #654b50
      const le = ((nx - 0.37) / 0.028) ** 2 + ((ny - 0.55) / 0.04) ** 2 <= 1;
      const re = ((nx - 0.63) / 0.028) ** 2 + ((ny - 0.55) / 0.04) ** 2 <= 1;
      if (le || re) [r, g, b] = [101, 75, 80];

      // Cute golden nose
      const nose = ((nx - 0.5) / 0.04) ** 2 + ((ny - 0.62) / 0.025) ** 2 <= 1;
      if (nose) [r, g, b] = [229, 179, 94];

      // Cherry pink bow on right ear #e87598
      const bowL = ((nx - 0.64) / 0.065) ** 2 + ((ny - 0.31) / 0.055) ** 2 <= 1;
      const bowR = ((nx - 0.76) / 0.065) ** 2 + ((ny - 0.31) / 0.055) ** 2 <= 1;
      const bowC = ((nx - 0.7) / 0.032) ** 2 + ((ny - 0.31) / 0.032) ** 2 <= 1;
      if (bowL || bowR) [r, g, b] = [232, 117, 152];
      if (bowC) [r, g, b] = [248, 200, 220];

      setPixel(x, y, r, g, b, 255);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

fs.writeFileSync('public/icon-192.png', drawKittyPng(192));
fs.writeFileSync('public/icon-512.png', drawKittyPng(512));
fs.writeFileSync('public/apple-touch-icon.png', drawKittyPng(180));
console.log('Generated PNG PWA icons in public/');
