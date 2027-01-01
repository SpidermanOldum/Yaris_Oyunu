/* NİTRO ROTASI — HD model üretici: geometri havuzu, renk ve gürültü yardımcıları */
'use strict';

/* ---------- renk: sRGB hex -> doğrusal (glTF COLOR_0 doğrusaldır) ---------- */
function s2l(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function lin(hex) {
  const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
  return [s2l(r / 255), s2l(g / 255), s2l(b / 255)];
}
function mixc(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
function mulc(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }

/* ---------- değer gürültüsü (3B) ---------- */
function hash3(x, y, z, s) {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 13.37) * 43758.5453123;
  return h - Math.floor(h);
}
function sstep(t) { return t * t * (3 - 2 * t); }
function vnoise(x, y, z, s) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = sstep(xf), v = sstep(yf), w = sstep(zf);
  const c = function (i, j, k) { return hash3(xi + i, yi + j, zi + k, s); };
  const x00 = c(0, 0, 0) + (c(1, 0, 0) - c(0, 0, 0)) * u;
  const x10 = c(0, 1, 0) + (c(1, 1, 0) - c(0, 1, 0)) * u;
  const x01 = c(0, 0, 1) + (c(1, 0, 1) - c(0, 0, 1)) * u;
  const x11 = c(0, 1, 1) + (c(1, 1, 1) - c(0, 1, 1)) * u;
  const y0 = x00 + (x10 - x00) * v, y1 = x01 + (x11 - x01) * v;
  return y0 + (y1 - y0) * w;
}
function fbm(x, y, z, s, oct, gain) {
  let a = 0.5, f = 1, sum = 0, norm = 0;
  const n = oct || 4, g = gain === undefined ? 0.5 : gain;
  for (let i = 0; i < n; i++) { sum += a * (vnoise(x * f, y * f, z * f, s + i * 3.1) * 2 - 1); norm += a; a *= g; f *= 2.03; }
  return sum / norm;
}
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function rng(seed) {
  let s = seed >>> 0;
  return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/* ---------- malzeme grupları: her grup ayrı bir glTF primitive'i olur ---------- */
class Model {
  constructor(name) { this.name = name; this.pools = new Map(); }
  pool(mat) {
    let p = this.pools.get(mat);
    if (!p) { p = new Pool(); this.pools.set(mat, p); }
    return p;
  }
}

class Pool {
  constructor() {
    this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = [];
    this.map = new Map();
  }
  // Tekil köşe (aynı konum+normal+renk birleştirilir)
  v(x, y, z, nx, ny, nz, u, vv, c) {
    const k = (Math.round(x * 4096) + ',' + Math.round(y * 4096) + ',' + Math.round(z * 4096) + ',' +
      Math.round(nx * 64) + ',' + Math.round(ny * 64) + ',' + Math.round(nz * 64) + ',' +
      Math.round(c[0] * 96) + ',' + Math.round(c[1] * 96) + ',' + Math.round(c[2] * 96) + ',' +
      Math.round(u * 256) + ',' + Math.round(vv * 256));
    const hit = this.map.get(k);
    if (hit !== undefined) return hit;
    const i = this.pos.length / 3;
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.uv.push(u, vv); this.col.push(c[0], c[1], c[2]);
    this.map.set(k, i);
    return i;
  }
  tri(a, b, c) { if (a !== b && b !== c && a !== c) this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  // Ham üçgen (kendi normali hesaplanır) — koyu/keskin yüzey detayları için
  flatTri(ax, ay, az, bx, by, bz, cx, cy, cz, ca, cb, cc, uv) {
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const s = uv || [0.5, 0.5];
    const A = this.v(ax, ay, az, nx, ny, nz, s[0], s[1], ca);
    const B = this.v(bx, by, bz, nx, ny, nz, s[0], s[1], cb || ca);
    const C = this.v(cx, cy, cz, nx, ny, nz, s[0], s[1], cc || ca);
    this.tri(A, B, C);
  }
  get tris() { return this.idx.length / 3; }
}

module.exports = { s2l, lin, mixc, mulc, hash3, sstep, vnoise, fbm, clamp, rng, Model, Pool };
