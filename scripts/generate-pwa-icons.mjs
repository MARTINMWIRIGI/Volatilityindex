import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const publicDir = path.resolve(process.cwd(), 'public');
fs.mkdirSync(publicDir, { recursive: true });

// CRC32 table for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createCanvas(size) {
  const buf = Buffer.alloc(size * size * 4);
  // Fill #060B14 background
  for (let i = 0; i < size * size; i++) {
    buf[i * 4] = 6;
    buf[i * 4 + 1] = 11;
    buf[i * 4 + 2] = 20;
    buf[i * 4 + 3] = 255;
  }

  const blendPixel = (x, y, r, g, b, a) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= size || iy < 0 || iy >= size || a <= 0) return;
    const idx = (iy * size + ix) * 4;
    const alpha = Math.min(1, Math.max(0, a));
    buf[idx] = Math.round(buf[idx] * (1 - alpha) + r * alpha);
    buf[idx + 1] = Math.round(buf[idx + 1] * (1 - alpha) + g * alpha);
    buf[idx + 2] = Math.round(buf[idx + 2] * (1 - alpha) + b * alpha);
    buf[idx + 3] = 255;
  };

  const fillRect = (x0, y0, w, h, r, g, b, a = 1) => {
    const xStart = Math.max(0, Math.floor(x0));
    const yStart = Math.max(0, Math.floor(y0));
    const xEnd = Math.min(size - 1, Math.ceil(x0 + w));
    const yEnd = Math.min(size - 1, Math.ceil(y0 + h));
    for (let y = yStart; y <= yEnd; y++) {
      for (let x = xStart; x <= xEnd; x++) {
        blendPixel(x, y, r, g, b, a);
      }
    }
  };

  const fillRoundedRect = (x0, y0, w, h, rad, r, g, b, a = 1) => {
    const xStart = Math.max(0, Math.floor(x0));
    const yStart = Math.max(0, Math.floor(y0));
    const xEnd = Math.min(size - 1, Math.ceil(x0 + w));
    const yEnd = Math.min(size - 1, Math.ceil(y0 + h));
    for (let y = yStart; y <= yEnd; y++) {
      for (let x = xStart; x <= xEnd; x++) {
        const cx = Math.max(x0 + rad, Math.min(x0 + w - rad, x));
        const cy = Math.max(y0 + rad, Math.min(y0 + h - rad, y));
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= rad * rad) {
          blendPixel(x, y, r, g, b, a);
        }
      }
    }
  };

  const strokeRoundedRect = (x0, y0, w, h, rad, thickness, r, g, b, a = 1) => {
    const xStart = Math.max(0, Math.floor(x0 - thickness));
    const yStart = Math.max(0, Math.floor(y0 - thickness));
    const xEnd = Math.min(size - 1, Math.ceil(x0 + w + thickness));
    const yEnd = Math.min(size - 1, Math.ceil(y0 + h + thickness));
    for (let y = yStart; y <= yEnd; y++) {
      for (let x = xStart; x <= xEnd; x++) {
        const cx = Math.max(x0 + rad, Math.min(x0 + w - rad, x));
        const cy = Math.max(y0 + rad, Math.min(y0 + h - rad, y));
        const dist = Math.hypot(x - cx, y - cy);
        if (dist >= rad - thickness && dist <= rad) {
          blendPixel(x, y, r, g, b, a);
        }
      }
    }
  };

  return { buf, fillRect, fillRoundedRect, strokeRoundedRect };
}

function drawTerminalArtwork(size, padded) {
  const c = createCanvas(size);
  const pad = padded ? size * 0.16 : size * 0.06;
  const inner = size - pad * 2;
  const x0 = pad;
  const y0 = pad;

  // Inner subtle surface card for non-maskable or subtle glow
  c.fillRoundedRect(x0, y0, inner, inner, inner * 0.16, 12, 19, 34, 1);
  c.strokeRoundedRect(x0, y0, inner, inner, inner * 0.16, Math.max(2, size * 0.01), 30, 41, 59, 1);

  // Subtle horizontal OTE Fibonacci band (62% - 79%)
  c.fillRect(x0 + inner * 0.12, y0 + inner * 0.50, inner * 0.76, inner * 0.16, 56, 189, 248, 0.16);
  c.fillRect(x0 + inner * 0.12, y0 + inner * 0.50, inner * 0.76, Math.max(1.5, size * 0.008), 56, 189, 248, 0.75);
  c.fillRect(x0 + inner * 0.12, y0 + inner * 0.66, inner * 0.76, Math.max(1.5, size * 0.008), 45, 212, 191, 0.75);

  // Three crisp institutional candlesticks: Bearish sweep, Bullish displacement, Bullish expansion
  const wickW = Math.max(2, inner * 0.03);
  const bodyW = inner * 0.13;

  // Candle 1: SSL Sweep (Rose)
  const c1x = x0 + inner * 0.27;
  c.fillRect(c1x - wickW / 2, y0 + inner * 0.42, wickW, inner * 0.36, 244, 63, 94, 1);
  c.fillRoundedRect(c1x - bodyW / 2, y0 + inner * 0.48, bodyW, inner * 0.19, inner * 0.025, 244, 63, 94, 1);

  // Candle 2: Bullish Displacement (Sky/Emerald)
  const c2x = x0 + inner * 0.50;
  c.fillRect(c2x - wickW / 2, y0 + inner * 0.25, wickW, inner * 0.48, 16, 185, 129, 1);
  c.fillRoundedRect(c2x - bodyW / 2, y0 + inner * 0.31, bodyW, inner * 0.33, inner * 0.025, 16, 185, 129, 1);

  // Candle 3: Continuation / BSL Expansion (Emerald)
  const c3x = x0 + inner * 0.73;
  c.fillRect(c3x - wickW / 2, y0 + inner * 0.18, wickW, inner * 0.36, 56, 189, 248, 1);
  c.fillRoundedRect(c3x - bodyW / 2, y0 + inner * 0.22, bodyW, inner * 0.24, inner * 0.025, 56, 189, 248, 1);

  // Top amber MSS/BSL line
  c.fillRect(x0 + inner * 0.14, y0 + inner * 0.22, inner * 0.44, Math.max(2, size * 0.01), 245, 158, 11, 0.9);

  return encodePng(size, size, c.buf);
}

fs.writeFileSync(path.join(publicDir, 'pwa-192x192.png'), drawTerminalArtwork(192, false));
fs.writeFileSync(path.join(publicDir, 'pwa-512x512.png'), drawTerminalArtwork(512, false));
fs.writeFileSync(path.join(publicDir, 'pwa-maskable-512x512.png'), drawTerminalArtwork(512, true));
fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), drawTerminalArtwork(180, false));

const svgIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#060B14"/>
  <rect x="32" y="32" width="448" height="448" rx="72" fill="#0C1322" stroke="#1E293B" stroke-width="6"/>
  <rect x="86" y="256" width="340" height="72" fill="#38BDF8" fill-opacity="0.16"/>
  <line x1="86" y1="256" x2="426" y2="256" stroke="#38BDF8" stroke-width="4" stroke-dasharray="10 8"/>
  <line x1="86" y1="328" x2="426" y2="328" stroke="#2DD4BF" stroke-width="4" stroke-dasharray="10 8"/>
  <line x1="94" y1="130" x2="296" y2="130" stroke="#F59E0B" stroke-width="5"/>
  <rect x="146" y="218" width="14" height="162" fill="#F43F5E"/>
  <rect x="124" y="246" width="58" height="86" rx="10" fill="#F43F5E"/>
  <rect x="249" y="144" width="14" height="214" fill="#10B981"/>
  <rect x="227" y="170" width="58" height="148" rx="10" fill="#10B981"/>
  <rect x="352" y="112" width="14" height="162" fill="#38BDF8"/>
  <rect x="330" y="130" width="58" height="108" rx="10" fill="#38BDF8"/>
</svg>
`;
fs.writeFileSync(path.join(publicDir, 'icon.svg'), svgIcon);
console.log('Generated PWA icons in public/');
