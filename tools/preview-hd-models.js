/* NİTRO ROTASI — HD model önizleme sayfası üreticisi (geliştirme aracı)
   Kullanım: node tools/preview-hd-models.js
   assets/models/world/*.glb dosyalarını yazılımsal rasterleyip tek bir PNG sayfaya dizer. */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');

function readGLB(file) {
  const b = fs.readFileSync(file);
  const jlen = b.readUInt32LE(12);
  const json = JSON.parse(b.slice(20, 20 + jlen).toString('utf8'));
  const binStart = 20 + jlen + 8;
  const bin = b.slice(binStart);
  const acc = function (i) {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView];
    const off = v.byteOffset || 0;
    const n = a.count * { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    if (a.componentType === 5126) return new Float32Array(bin.buffer, bin.byteOffset + off, n);
    if (a.componentType === 5125) return new Uint32Array(bin.buffer, bin.byteOffset + off, n);
    return new Uint16Array(bin.buffer, bin.byteOffset + off, n);
  };
  const prims = [];
  for (const p of json.meshes[0].primitives) {
    prims.push({
      pos: acc(p.attributes.POSITION), col: p.attributes.COLOR_0 !== undefined ? acc(p.attributes.COLOR_0) : null,
      idx: acc(p.indices)
    });
  }
  return { prims: prims };
}

function writePNG(file, w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const chunk = function (type, data) {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0, 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  fs.writeFileSync(file, Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))
  ]));
}
let crcTable = null;
function crc32(buf) {
  if (!crcTable) {
    crcTable = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c;
    }
  }
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return c ^ -1;
}

function render(glb, W, H, yaw, pitch, zoom) {
  const img = Buffer.alloc(W * H * 3, 0);
  for (let i = 0; i < W * H; i++) { img[i * 3] = 226; img[i * 3 + 1] = 231; img[i * 3 + 2] = 238; }
  const zb = new Float32Array(W * H).fill(Infinity);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of glb.prims) for (let i = 0; i < p.pos.length; i += 3) for (let k = 0; k < 3; k++) {
    const v = p.pos[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v;
  }
  const c = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  let rad = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) * 0.5;
  if (zoom) rad /= zoom;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const R = function (x, y, z) {
    const X = x * cy - z * sy, Z = x * sy + z * cy;
    return [X, y * cp - Z * sp, y * sp + Z * cp];
  };
  const dist = rad * 3.2, f = H * 1.15;
  const proj = function (p) {
    const q = R(p[0] - c[0], p[1] - c[1], p[2] - c[2]);
    const d = dist - q[2];
    return [W / 2 + q[0] * f / d, H / 2 - q[1] * f / d, d];
  };
  const L = [0.42, 0.78, 0.46];
  for (const p of glb.prims) {
    for (let i = 0; i < p.idx.length; i += 3) {
      const ia = p.idx[i], ib = p.idx[i + 1], ic = p.idx[i + 2];
      const A = [p.pos[ia * 3], p.pos[ia * 3 + 1], p.pos[ia * 3 + 2]];
      const B = [p.pos[ib * 3], p.pos[ib * 3 + 1], p.pos[ib * 3 + 2]];
      const C = [p.pos[ic * 3], p.pos[ic * 3 + 1], p.pos[ic * 3 + 2]];
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
      const vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      const rn = R(nx, ny, nz);
      const lit = Math.max(0, rn[0] * L[0] + rn[1] * L[1] + rn[2] * L[2]);
      const sh = 0.42 + lit * 0.9;
      const pa = proj(A), pb = proj(B), pc = proj(C);
      const minx = Math.max(0, Math.floor(Math.min(pa[0], pb[0], pc[0]))), maxx = Math.min(W - 1, Math.ceil(Math.max(pa[0], pb[0], pc[0])));
      const miny = Math.max(0, Math.floor(Math.min(pa[1], pb[1], pc[1]))), maxy = Math.min(H - 1, Math.ceil(Math.max(pa[1], pb[1], pc[1])));
      const area = (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pc[0] - pa[0]) * (pb[1] - pa[1]);
      if (Math.abs(area) < 1e-9) continue;
      const ca = p.col ? [p.col[ia * 3], p.col[ia * 3 + 1], p.col[ia * 3 + 2]] : [0.6, 0.6, 0.6];
      const cb = p.col ? [p.col[ib * 3], p.col[ib * 3 + 1], p.col[ib * 3 + 2]] : ca;
      const cc = p.col ? [p.col[ic * 3], p.col[ic * 3 + 1], p.col[ic * 3 + 2]] : ca;
      for (let y = miny; y <= maxy; y++) {
        for (let x = minx; x <= maxx; x++) {
          const px = x + 0.5, py = y + 0.5;
          const w0 = ((pb[0] - px) * (pc[1] - py) - (pc[0] - px) * (pb[1] - py)) / area;
          const w1 = ((pc[0] - px) * (pa[1] - py) - (pa[0] - px) * (pc[1] - py)) / area;
          const w2 = 1 - w0 - w1;
          if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const d = w0 * pa[2] + w1 * pb[2] + w2 * pc[2];
          const o = y * W + x;
          if (d >= zb[o]) continue;
          zb[o] = d;
          for (let k = 0; k < 3; k++) {
            const lin = (w0 * ca[k] + w1 * cb[k] + w2 * cc[k]) * sh;
            img[o * 3 + k] = Math.max(0, Math.min(255, Math.round(255 * Math.pow(Math.min(1, lin), 1 / 2.2))));
          }
        }
      }
    }
  }
  return img;
}

const DIR = path.join(__dirname, '..', 'assets', 'models', 'world');
const files = fs.readdirSync(DIR).filter(function (f) { return f.endsWith('.glb'); }).sort();
const cols = 4, TW = 330, TH = 300, rows = Math.ceil(files.length / cols);
const W = cols * TW, H = rows * TH;
const page = Buffer.alloc(W * H * 3, 255);
files.forEach(function (f, i) {
  const glb = readGLB(path.join(DIR, f));
  const img = render(glb, TW, TH, 0.72, 0.34, 1);
  const ox = (i % cols) * TW, oy = Math.floor(i / cols) * TH;
  for (let y = 0; y < TH; y++) img.copy(page, ((oy + y) * W + ox) * 3, y * TW * 3, (y + 1) * TW * 3);
});
const out = path.join(__dirname, '..', '.freepi', 'screenshots', 'hd-models-sheet.png');
fs.mkdirSync(path.dirname(out), { recursive: true });
writePNG(out, W, H, page);
console.log(files.map(function (f, i) { return (i + 1) + ': ' + f.replace('.glb', ''); }).join('  '));
console.log('önizleme: ' + out);
