import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePNG(width: number, height: number, rgba: Uint8Array): Buffer {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0; // filter: None
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, rowStart + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

type Pt = [number, number];

function pointInPoly(x: number, y: number, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

// Normalized coordinates in [0, 1] x [0, 1] for the APEX GP racing "A" emblem
const OUTER_LEFT_RED: Pt[] = [
  [0.18, 0.72],
  [0.425, 0.255],
  [0.575, 0.255],
  [0.575, 0.325],
  [0.465, 0.325],
  [0.275, 0.72],
];

const OUTER_RIGHT_RED: Pt[] = [
  [0.425, 0.255],
  [0.575, 0.255],
  [0.82, 0.72],
  [0.725, 0.72],
  [0.535, 0.325],
  [0.425, 0.325],
];

const INNER_SILVER_CHEVRON: Pt[] = [
  [0.295, 0.72],
  [0.46, 0.315],
  [0.54, 0.315],
  [0.705, 0.72],
  [0.655, 0.72],
  [0.5, 0.365],
  [0.345, 0.72],
];

const INNER_RED_APEX: Pt[] = [
  [0.365, 0.72],
  [0.5, 0.405],
  [0.635, 0.72],
  [0.57, 0.72],
  [0.5, 0.535],
  [0.43, 0.72],
];

const CROSSBAR_RED: Pt[] = [
  [0.415, 0.615],
  [0.585, 0.615],
  [0.6, 0.66],
  [0.4, 0.66],
];

const SPEED_BAR_WHITE: Pt[] = [
  [0.22, 0.768],
  [0.695, 0.768],
  [0.68, 0.802],
  [0.205, 0.802],
];

const SPEED_BAR_AMBER: Pt[] = [
  [0.715, 0.768],
  [0.80, 0.768],
  [0.785, 0.802],
  [0.70, 0.802],
];

function sampleEmblem(nx: number, ny: number, scale: number): [number, number, number] {
  // Subtle dark carbon-fiber radial vignette background
  const dx = nx - 0.5;
  const dy = ny - 0.48;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const glow = Math.max(0, 1 - dist / 0.55);

  const weave =
    ((Math.floor(nx * 64) + Math.floor(ny * 64)) & 1) === 0 ? 5 : 0;
  let r = 8 + glow * 16 + weave * glow;
  let g = 10 + glow * 20 + weave * glow;
  let b = 15 + glow * 32 + weave * glow;

  // Soft crimson ambient halo behind the emblem
  const ex = (nx - 0.5) / scale;
  const ey = (ny - 0.5) / scale;
  const haloDist = Math.sqrt(ex * ex + (ey + 0.02) * (ey + 0.02));
  const halo = Math.max(0, 1 - haloDist / 0.38);
  r += halo * halo * 46;
  g += halo * halo * 10;
  b += halo * halo * 16;

  // Transform into scaled emblem space
  const sx = 0.5 + (nx - 0.5) / scale;
  const sy = 0.5 + (ny - 0.5) / scale;

  // Subtle diagonal racing sheen on background
  const diag = sx * 0.85 + sy * 0.5;
  if (diag > 0.38 && diag < 0.46) {
    r += 8;
    g += 10;
    b += 14;
  }

  // Paint layers back-to-front
  const redGrad = Math.max(0, Math.min(1, (sy - 0.24) / 0.52));
  const paintRed = (): [number, number, number] => [
    244 - redGrad * 44,
    56 - redGrad * 28,
    72 - redGrad * 26,
  ];

  const silverSheen = Math.max(0, Math.min(1, 0.5 + 0.5 * Math.sin((sx - 0.35) * 14 + (sy - 0.3) * 6)));
  const paintSilver = (): [number, number, number] => [
    190 + silverSheen * 58,
    198 + silverSheen * 54,
    210 + silverSheen * 44,
  ];

  if (
    pointInPoly(sx, sy, OUTER_LEFT_RED) ||
    pointInPoly(sx, sy, OUTER_RIGHT_RED) ||
    pointInPoly(sx, sy, INNER_RED_APEX) ||
    pointInPoly(sx, sy, CROSSBAR_RED)
  ) {
    [r, g, b] = paintRed();
  }
  if (pointInPoly(sx, sy, INNER_SILVER_CHEVRON)) {
    [r, g, b] = paintSilver();
  }
  if (pointInPoly(sx, sy, SPEED_BAR_WHITE)) {
    r = 246;
    g = 248;
    b = 252;
  }
  if (pointInPoly(sx, sy, SPEED_BAR_AMBER)) {
    r = 245;
    g = 158;
    b = 11;
  }

  return [
    Math.max(0, Math.min(255, Math.round(r))),
    Math.max(0, Math.min(255, Math.round(g))),
    Math.max(0, Math.min(255, Math.round(b))),
  ];
}

export function renderApexIconPNG(size: number, emblemScale: number): Buffer {
  const rgba = new Uint8Array(size * size * 4);
  const samples = [
    [0.25, 0.25],
    [0.75, 0.25],
    [0.25, 0.75],
    [0.75, 0.75],
  ];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let rr = 0;
      let gg = 0;
      let bb = 0;
      for (const [ox, oy] of samples) {
        const [r, g, b] = sampleEmblem((x + ox) / size, (y + oy) / size, emblemScale);
        rr += r;
        gg += g;
        bb += b;
      }
      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round(rr / 4);
      rgba[idx + 1] = Math.round(gg / 4);
      rgba[idx + 2] = Math.round(bb / 4);
      rgba[idx + 3] = 255;
    }
  }
  return encodePNG(size, size, rgba);
}

const ICON_SPECS = [
  { name: 'pwa-192x192.png', size: 192, scale: 0.96 },
  { name: 'pwa-512x512.png', size: 512, scale: 0.96 },
  { name: 'pwa-maskable-512x512.png', size: 512, scale: 0.7 },
  { name: 'apple-touch-icon.png', size: 180, scale: 0.92 },
] as const;

export function ensurePwaIcons(publicDir: string, force = false): string[] {
  fs.mkdirSync(publicDir, { recursive: true });
  const written: string[] = [];
  for (const spec of ICON_SPECS) {
    const outPath = path.join(publicDir, spec.name);
    if (force || !fs.existsSync(outPath)) {
      fs.writeFileSync(outPath, renderApexIconPNG(spec.size, spec.scale));
      written.push(spec.name);
    }
  }
  return written;
}
