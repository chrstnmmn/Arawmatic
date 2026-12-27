import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function renderIconPng(size) {
  const bg = [0x0b, 0x0d, 0x10]; // #0B0D10
  const panel = [0x17, 0x1c, 0x22]; // #171C22
  const amber = [0xd4, 0x84, 0x2a]; // #D4842A
  const light = [0xf1, 0xf3, 0xf6]; // #F1F3F6

  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = size / 2;
  const cy = size / 2;
  const outerR = size * 0.255;
  const innerR = size * 0.145;
  const rayStart = size * 0.315;
  const rayEnd = size * 0.385;
  const rayHalfW = Math.max(2, size * 0.026);
  const framePad = size * 0.09;
  const frameRadius = size * 0.18;

  const isInsideRoundedSquare = (x, y, pad, r) => {
    const min = pad;
    const max = size - pad;
    if (x < min || x > max || y < min || y > max) return false;
    const rx = x < min + r ? min + r - x : x > max - r ? x - (max - r) : 0;
    const ry = y < min + r ? min + r - y : y > max - r ? y - (max - r) : 0;
    return rx * rx + ry * ry <= r * r;
  };

  for (let y = 0; y < size; y++) {
    const rowOff = y * (size * 4 + 1);
    raw[rowOff] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const dx = px - cx;
      const dy = py - cy;
      const dist = Math.hypot(dx, dy);

      let col = bg;
      if (isInsideRoundedSquare(px, py, framePad, frameRadius)) {
        col = panel;
      }

      // 8 clean radial rays
      let onRay = false;
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);
        const proj = dx * cos + dy * sin;
        const perp = Math.abs(-dx * sin + dy * cos);
        if (proj >= rayStart && proj <= rayEnd && perp <= rayHalfW) {
          onRay = true;
          break;
        }
      }

      if (onRay || (dist <= outerR && dist >= innerR)) {
        col = amber;
      } else if (dist < innerR * 0.58) {
        // Inner cacao bean dot silhouette
        const beanDist = Math.hypot(dx * 1.18, dy * 0.85);
        if (beanDist <= innerR * 0.56) {
          col = light;
        }
      }

      const off = rowOff + 1 + x * 4;
      raw[off] = col[0];
      raw[off + 1] = col[1];
      raw[off + 2] = col[2];
      raw[off + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([sig, pngChunk("IHDR", ihdr), pngChunk("IDAT", idat), pngChunk("IEND", Buffer.alloc(0))]);
}

const outDir = path.resolve(process.cwd(), "public", "icons");
fs.mkdirSync(outDir, { recursive: true });

const targets = [
  ["apple-touch-icon-180.png", 180],
  ["icon-192.png", 192],
  ["icon-512.png", 512],
];

for (const [name, size] of targets) {
  fs.writeFileSync(path.join(outDir, name), renderIconPng(size));
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" fill="#0B0D10"/>
  <rect x="46" y="46" width="420" height="420" rx="92" fill="#171C22"/>
  <g stroke="#D4842A" stroke-width="26" stroke-linecap="round">
    <line x1="256" y1="68" x2="256" y2="108"/>
    <line x1="256" y1="404" x2="256" y2="444"/>
    <line x1="68" y1="256" x2="108" y2="256"/>
    <line x1="404" y1="256" x2="444" y2="256"/>
    <line x1="123" y1="123" x2="152" y2="152"/>
    <line x1="360" y1="360" x2="389" y2="389"/>
    <line x1="389" y1="123" x2="360" y2="152"/>
    <line x1="152" y1="360" x2="123" y2="389"/>
  </g>
  <circle cx="256" cy="256" r="102" fill="none" stroke="#D4842A" stroke-width="46"/>
  <ellipse cx="256" cy="256" rx="34" ry="48" fill="#F1F3F6"/>
</svg>
`;
fs.writeFileSync(path.join(outDir, "icon.svg"), svg, "utf8");
console.log("Generated PWA icons in public/icons/.");
