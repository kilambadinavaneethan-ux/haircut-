const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function crc32(buf) {
  let crc = -1;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ -1) >>> 0;
}

function writePngChunk(type, data) {
  const len = data.length;
  const chunk = Buffer.alloc(12 + len);
  chunk.writeUInt32BE(len, 0);
  chunk.write(type, 4, 4, 'ascii');
  data.copy(chunk, 8);
  const typeAndData = chunk.subarray(4, 8 + len);
  chunk.writeUInt32BE(crc32(typeAndData), 8 + len);
  return chunk;
}

function createPng(width, height, colorFn) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8;
  ihdrData[9] = 6; // RGBA
  ihdrData[10] = 0;
  ihdrData[11] = 0;
  ihdrData[12] = 0;
  const ihdrChunk = writePngChunk('IHDR', ihdrData);

  const rowSize = 1 + width * 4;
  const rawData = Buffer.alloc(rowSize * height);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * rowSize;
    rawData[rowOffset] = 0;
    for (let x = 0; x < width; x++) {
      const pixelOffset = rowOffset + 1 + x * 4;
      const [r, g, b, a] = colorFn(x, y, width, height);
      rawData[pixelOffset] = r;
      rawData[pixelOffset + 1] = g;
      rawData[pixelOffset + 2] = b;
      rawData[pixelOffset + 3] = a;
    }
  }

  const compressed = zlib.deflateSync(rawData);
  const idatChunk = writePngChunk('IDAT', compressed);
  const iendChunk = writePngChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

// Trimmly Theme Colors: Dark Brown (#3C2415), Premium Gold (#C8A96E), Cream (#FAF7F2)
const DARK_BROWN = [60, 36, 21, 255];
const DEEP_ESPRESSO = [42, 24, 13, 255];
const GOLD = [200, 169, 110, 255];
const CREAM = [250, 247, 242, 255];

function isInsideMonogramT(dx, dy, scale) {
  const topBar = dy >= -scale * 0.34 && dy <= -scale * 0.2 && Math.abs(dx) <= scale * 0.3;
  const stem = dy >= -scale * 0.22 && dy <= scale * 0.36 && Math.abs(dx) <= scale * 0.085;
  return topBar || stem;
}

function trimlyIconShader(accentRing) {
  return function (x, y, w, h) {
    const cx = w / 2;
    const cy = h / 2;
    const dx = x - cx;
    const dy = y - cy;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const scale = Math.min(w, h) * 0.5;

    if (Math.abs(dist - scale * 0.78) < scale * 0.045) {
      return accentRing;
    }

    if (isInsideMonogramT(dx, dy, scale)) {
      return GOLD;
    }

    if (dist < scale * 0.74) {
      return DEEP_ESPRESSO;
    }

    return DARK_BROWN;
  };
}

function trimlySplashShader(x, y, w, h) {
  const cx = w / 2;
  const cy = h / 2;
  const dx = x - cx;
  const dy = y - cy;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const scale = Math.min(w, h) * 0.28;

  if (Math.abs(dist - scale * 0.85) < scale * 0.045) {
    return GOLD;
  }
  if (dist < scale * 0.81) {
    return isInsideMonogramT(dx, dy, scale) ? GOLD : DARK_BROWN;
  }

  return CREAM;
}

// Targets to generate
const targets = [
  { name: 'Root Launcher', dir: path.resolve(__dirname, '../assets'), ring: GOLD },
  {
    name: 'Customer (Trimmly)',
    dir: path.resolve(__dirname, '../apps/customer/assets'),
    ring: GOLD
  },
  {
    name: 'Staff (Trimmly Staff)',
    dir: path.resolve(__dirname, '../apps/staff/assets'),
    ring: GOLD
  },
  {
    name: 'Owner (Trimmly Owner)',
    dir: path.resolve(__dirname, '../apps/owner/mobile/assets'),
    ring: GOLD
  },
  {
    name: 'Admin (Trimmly Admin)',
    dir: path.resolve(__dirname, '../apps/admin/mobile/assets'),
    ring: GOLD
  }
];

for (const target of targets) {
  if (!fs.existsSync(target.dir)) {
    fs.mkdirSync(target.dir, { recursive: true });
  }

  const shader = trimlyIconShader(target.ring);

  console.log(`Generating Trimmly monogram assets in ${target.dir}...`);

  fs.writeFileSync(path.join(target.dir, 'icon.png'), createPng(512, 512, shader));
  fs.writeFileSync(path.join(target.dir, 'adaptive-icon.png'), createPng(512, 512, shader));
  fs.writeFileSync(path.join(target.dir, 'splash.png'), createPng(600, 1000, trimlySplashShader));
  fs.writeFileSync(path.join(target.dir, 'favicon.png'), createPng(48, 48, shader));

  console.log(`✓ All assets created successfully for ${target.name}.`);
}
