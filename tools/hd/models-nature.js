/* NİTRO ROTASI — HD model üretici: doğa ve kırsal varlıklar (kaya, uçurum, çim, saman, kütük, çit) */
'use strict';
const { Model, lin, mixc, mulc, fbm, vnoise, clamp, rng } = require('./geo');
const { blob, lathe, tube, blade, roundBox, flatBox } = require('./prims');

const ROCK_BASE = lin(0x8e8679), ROCK_LIGHT = lin(0xb3aa9a), ROCK_DARK = lin(0x565049),
  ROCK_MOSS = lin(0x6c7d46), ROCK_WARM = lin(0x9c8570);

/* ---------- Kayalar: düzensiz, katmanlı, yosunlu yüksek poligonlu bloklar ---------- */
function rockModel(name, o) {
  const M = new Model(name);
  const P = M.pool('stone');
  const sx = o.w / 2 * 0.47, sy = o.h / 2 * 0.47, sz = o.d / 2 * 0.47, seed = o.seed;
  blob(P, 0, 0, 0, sx, sy, sz, o.level || 3, function (d) {
    const n1 = fbm(d[0] * 1.5 + seed, d[1] * 1.5 + seed * 0.7, d[2] * 1.5, seed, 3);
    const n2 = fbm(d[0] * 4.1, d[1] * 3.7 + seed, d[2] * 4.1, seed + 9, 3);
    const strata = Math.sin(d[1] * 6.4 + n1 * 2.4) * 0.075;
    const ridge = Math.abs(vnoise(d[0] * 2.6 + seed, d[1] * 2.2, d[2] * 2.6, seed + 21) * 2 - 1) * 0.13;
    return 1.06 + n1 * 0.26 + n2 * 0.10 + strata - ridge;
  }, function (d, p, n) {
    const dist = Math.hypot(p[0] / sx, p[1] / sy, p[2] / sz);
    const t = clamp((dist - 0.72) / 0.5, 0, 1);
    let c = mixc(ROCK_DARK, ROCK_BASE, clamp(0.35 + t * 0.8, 0, 1));
    c = mixc(c, ROCK_LIGHT, clamp(n[1] * 0.55 + 0.12, 0, 1) * 0.5);
    c = mixc(c, ROCK_WARM, clamp(fbm(p[0] * 0.9, p[1] * 0.9, p[2] * 0.9, seed + 3, 2) * 0.5 + 0.5, 0, 1) * 0.35);
    const mossMask = clamp((n[1] - 0.28) * 2.2, 0, 1) * clamp(fbm(p[0] * 1.3, p[1] * 0.6, p[2] * 1.3, seed + 41, 3) * 1.6 + 0.35, 0, 1);
    c = mixc(c, ROCK_MOSS, mossMask * 0.62);
    const cr = Math.abs(fbm(p[0] * 2.9, p[1] * 2.9, p[2] * 2.9, seed + 77, 2));
    c = mulc(c, 0.78 + clamp(1 - cr * 3.4, 0, 1) * 0.3);
    return c;
  }, 0.42);
  // tabanı düzleştir, boyutları hedefe oturt ve y=0'a indir
  const bb = bounds(P);
  const base = bb.min[1] + (bb.max[1] - bb.min[1]) * 0.24;
  clampBottom(P, base);
  const b2 = bounds(P);
  scalePool(P, o.w / (b2.max[0] - b2.min[0]), o.h / (b2.max[1] - b2.min[1]), o.d / (b2.max[2] - b2.min[2]));
  centerPool(P, true);
  return M;
}

/* ---------- Uçurum / kaya çıkıntısı: çok loblu, katmanlı kütle ---------- */
function cliffModel(name, seed, lobes) {
  const M = new Model(name);
  const P = M.pool('stone');
  for (const L of lobes) {
    const s = L.s || 1;
    blob(P, L.x, L.y, L.z, L.w * 0.5, L.h * 0.5, L.d * 0.5, 3, function (d) {
      const th = Math.atan2(d[2], d[0]);
      const ph = seed * 1.63 + L.seed;
      const disp = 1 + 0.20 * Math.sin(th * 3 + ph) + 0.13 * Math.sin(th * 5 + ph * 1.7 + d[1] * 2.2)
        + 0.09 * Math.sin(th * 8 + d[1] * 5.4 + ph * 0.6) + 0.07 * Math.sin(d[1] * 11 + th * 2 + ph);
      const strata = Math.sin(d[1] * 9.5 + ph * 0.4) * 0.05;
      const rough = fbm(d[0] * 2.8, d[1] * 2.8, d[2] * 2.8, seed + L.seed, 3) * 0.14;
      const top = d[1] > 0.25 ? 1 - (d[1] - 0.25) * 0.12 : 1;
      return (disp + strata + rough) * top * s;
    }, function (d, p, n) {
      const rel = clamp((p[1] / (L.h * 0.5)), -1, 1);
      let c = mixc(ROCK_DARK, ROCK_BASE, clamp(0.45 + rel * 0.35, 0, 1));
      c = mixc(c, ROCK_LIGHT, clamp(n[1] * 0.5 + 0.2, 0, 1) * 0.45);
      const band = clamp(Math.abs(Math.sin(p[1] * 2.6 + seed)), 0, 1);
      c = mulc(c, 0.86 + band * 0.22);
      const mossMask = clamp((n[1] - 0.42) * 2.6, 0, 1) * clamp(fbm(p[0] * 0.8, p[1] * 0.4, p[2] * 0.8, seed + 5, 3) * 1.5 + 0.4, 0, 1);
      c = mixc(c, ROCK_MOSS, mossMask * 0.55);
      return c;
    }, 0.34);
  }
  const bb = bounds(P);
  clampBottom(P, bb.min[1] + (bb.max[1] - bb.min[1]) * 0.06);
  centerPool(P, true);
  return M;
}

/* ---------- Çim tutamı: gerçek yaprak geometrisi ---------- */
function grassModel(name, seed, count, hMin, hMax) {
  const M = new Model(name);
  const P = M.pool('foliage');
  const rnd = rng(seed);
  const cBase = lin(0x2f4a1c), cMid = lin(0x5c7d2c), cTip = lin(0xa9bf58);
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2, r = Math.pow(rnd(), 0.7) * 0.24;
    const h = hMin + rnd() * (hMax - hMin);
    const cb = mixc(cBase, cMid, rnd() * 0.6), ct = mixc(cMid, cTip, 0.35 + rnd() * 0.65);
    blade(P, Math.cos(a) * r, 0, Math.sin(a) * r, h, 0.030 + rnd() * 0.024,
      0.28 + rnd() * 0.5, rnd() * Math.PI * 2, cb, ct, 4);
  }
  return M;
}

/* ---------- Saman balyası (yuvarlak, X ekseninde) ---------- */
function hayModel(name, seed) {
  const M = new Model(name);
  const P = M.pool('hay');
  const rnd = rng(seed);
  const hw = 0.65, R = 0.76;
  const prof = [];
  // yuvarlatılmış silindir + saman liflerinin kabarttığı yüzey
  const steps = 22;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, y = -hw + t * 2 * hw;
    const edge = Math.min(1, Math.min(y + hw, hw - y) / 0.11);
    const ease = 0.87 + 0.13 * Math.sqrt(Math.max(0, edge * (2 - edge)));
    const bump = 1 + 0.018 * Math.sin(t * 37 + seed) + 0.012 * Math.sin(t * 71 + seed * 2);
    const band = 1 + 0.022 * (Math.exp(-Math.pow((y + 0.26) / 0.05, 2)) + Math.exp(-Math.pow((y - 0.26) / 0.05, 2)));
    prof.push([R * ease * bump * band, y]);
  }
  const cStraw = lin(0xc9a94f), cLight = lin(0xe0c470), cDark = lin(0x8c7031), cTwine = lin(0x5c4a2a);
  lathe(P, 0, 0.75, 0, prof, 30, function (ang, y, r, j) {
    const fib = fbm(Math.cos(ang) * 3, y * 6, Math.sin(ang) * 3, seed, 3);
    let c = mixc(cDark, cStraw, clamp(0.55 + fib * 0.8, 0, 1));
    c = mixc(c, cLight, clamp(fib * 0.6 + 0.25, 0, 1) * 0.5);
    if (Math.abs(Math.abs(y) - 0.26) < 0.035) c = mixc(c, cTwine, 0.8);
    return c;
  }, 0.8, 'x');
  // uç yüzler (spiral saman) + gölgelendirme
  for (const s of [-1, 1]) {
    const x = s * (hw - 0.005);
    const prof2 = [];
    for (let i = 0; i <= 8; i++) prof2.push([R * 0.865 * i / 8, 0]);
    if (s > 0) prof2.reverse();
    lathe(P, x, 0.75, 0, prof2, 24, function (ang, y, r) {
      const ring = Math.sin(r * 26 + seed) * 0.5 + 0.5;
      return mixc(cDark, cStraw, 0.35 + ring * 0.55);
    }, 0.7, 'x');
  }
  // lifler: yüzeyden dışarı taşan ince saman sapları
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2, y = -hw + 0.1 + rnd() * (2 * hw - 0.2);
    const rr = R * 0.99;
    const p0 = [y, 0.75 + Math.sin(a) * rr, Math.cos(a) * rr];
    const tang = [0, Math.cos(a), -Math.sin(a)];
    const len = 0.1 + rnd() * 0.16;
    const p1 = [p0[0] + (rnd() - 0.5) * 0.18, p0[1] + tang[1] * len * 0.6 + (rnd() - 0.5) * 0.05, p0[2] + tang[2] * len * 0.6 + (rnd() - 0.5) * 0.05];
    tube(P, [p0, p1], [0.008, 0.003], 4, function () { return mixc(cStraw, cLight, rnd() * 0.6); }, false);
  }
  return M;
}

/* ---------- Devrilmiş kütük (X ekseninde, 3.2 m) ---------- */
function logModel(name, seed) {
  const M = new Model(name);
  const P = M.pool('bark');
  const n = 26, pts = [], radii = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = -1.6 + t * 3.2;
    const bow = Math.sin(t * Math.PI) * 0.05;
    pts.push([x, 0.31 + bow * 0.35, bow]);
    const taper = 0.30 - 0.045 * t;
    radii.push(taper * (1 + 0.035 * Math.sin(t * 33 + seed) + 0.02 * fbm(x * 3, 0, 0, seed, 2)));
  }
  const cBark = lin(0x5a4733), cBarkD = lin(0x3a2d21), cBarkL = lin(0x7b6549);
  tube(P, pts, radii, 18, function (ang, t, j) {
    const g = fbm(Math.cos(ang) * 2.4, t * 12, Math.sin(ang) * 2.4, seed, 3);
    const ridge = Math.abs(Math.sin(ang * 6 + t * 9 + seed));
    let c = mixc(cBarkD, cBark, clamp(0.45 + g * 0.75, 0, 1));
    c = mixc(c, cBarkL, clamp(ridge * ridge * 0.7 - 0.1, 0, 1));
    return c;
  }, true);
  // uç yüzler: yıllık halkalar
  const cWood = lin(0xb08b5c), cWoodD = lin(0x7c5f3c);
  for (const end of [0, 1]) {
    const j = end ? n : 0, p = pts[j], r = radii[j];
    const rows = 8;
    for (let k = 0; k < rows; k++) {
      const r0 = r * k / rows, r1 = r * (k + 1) / rows;
      const c = mixc(cWoodD, cWood, (k % 2 ? 0.35 : 0.85));
      const dir = end ? 1 : -1;
      const ringA = [], ringB = [];
      for (let i = 0; i < 20; i++) {
        const a = i / 20 * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        ringA.push(P.v(p[0] + dir * 0.002, p[1] + sa * r0, p[2] + ca * r0, dir, 0, 0, 0.5, 0.5, c));
        ringB.push(P.v(p[0] + dir * 0.002, p[1] + sa * r1, p[2] + ca * r1, dir, 0, 0, 0.5, 0.5, c));
      }
      for (let i = 0; i < 20; i++) {
        const a = ringA[i], b = ringA[(i + 1) % 20], c2 = ringB[(i + 1) % 20], d = ringB[i];
        if (end) P.quad(a, b, c2, d); else P.quad(a, d, c2, b);
      }
    }
    const cCap = P.v(p[0] + (end ? 0.004 : -0.004), p[1], p[2], end ? 1 : -1, 0, 0, 0.5, 0.5, cWoodD);
    for (let i = 0; i < 20; i++) {
      const a = i / 20 * Math.PI * 2, b = (i + 1) / 20 * Math.PI * 2;
      const ra = P.v(p[0] + (end ? 0.004 : -0.004), p[1] + Math.sin(a) * r * 0.16, p[2] + Math.cos(a) * r * 0.16, end ? 1 : -1, 0, 0, 0.5, 0.5, cWoodD);
      const rb = P.v(p[0] + (end ? 0.004 : -0.004), p[1] + Math.sin(b) * r * 0.16, p[2] + Math.cos(b) * r * 0.16, end ? 1 : -1, 0, 0, 0.5, 0.5, cWoodD);
      if (end) P.tri(cCap, rb, ra); else P.tri(cCap, ra, rb);
    }
  }
  // budak dallar
  const branch = [[0.95, 0.42, 0.16], [1.16, 0.62, 0.3], [1.3, 0.76, 0.42]];
  const bp = [[0.62, 0.44, 0.16], [0.98, 0.52, 0.2], [1.26, 0.74, 0.32]];
  tube(P, bp, [0.07, 0.055, 0.02], 9, function (ang, t) {
    return mixc(cBarkD, cBark, 0.35 + fbm(Math.cos(ang) * 3, t * 6, Math.sin(ang) * 3, seed + 4, 2) * 0.5);
  }, true);
  tube(P, [[-0.35, 0.5, -0.2], [-0.6, 0.66, -0.34], [-0.78, 0.78, -0.46]], [0.055, 0.04, 0.016], 8, function () {
    return mixc(cBarkD, cBark, 0.5);
  }, true);
  return M;
}

/* ---------- Ahşap çit (Z ekseninde 0..3 m, yükseklik ~1.15 m) ---------- */
function fenceModel(name, seed) {
  const M = new Model(name);
  const P = M.pool('wood');
  const rnd = rng(seed);
  const cA = lin(0x8b6f4e), cB = lin(0x6f5540), cC = lin(0xa08461);
  const posts = [0.09, 1.5, 2.91];
  for (const z of posts) {
    const h = 1.06 + rnd() * 0.05;
    roundBox(P, 0, h / 2, z, 0.15, h, 0.15, 0.022, 2, mixc(cB, cA, rnd()), 0, 1.2);
    // direk başlığı (kırma konik)
    lathe(P, 0, h, z, [[0.1, 0], [0.085, 0.045], [0.035, 0.085], [0, 0.1]], 10, function () { return mixc(cA, cC, rnd() * 0.5); }, 1.2);
  }
  for (const y of [0.42, 0.84]) {
    for (const seg of [[0.06, 1.5], [1.5, 2.98]]) {
      const len = seg[1] - seg[0];
      roundBox(P, 0, y + (rnd() - 0.5) * 0.012, (seg[0] + seg[1]) / 2, 0.055, 0.13, len - 0.02, 0.014, 2,
        mixc(cA, cC, rnd() * 0.45), 0, 1.3, function (x, yy, z) {
          const g = fbm(x * 4, yy * 8, z * 6, seed, 3);
          return mulc(mixc(cA, cB, clamp(g * 0.6 + 0.5, 0, 1)), 0.92 + g * 0.16);
        });
    }
  }
  // çivi başları
  for (const z of posts) for (const y of [0.42, 0.84]) {
    lathe(P, 0.052, y, z, [[0.016, 0], [0.014, 0.008], [0, 0.011]], 8, function () { return lin(0x54585e); }, 1, 'z');
    lathe(P, -0.052, y, z, [[0.016, 0], [0.014, 0.008], [0, 0.011]], 8, function () { return lin(0x54585e); }, 1, 'z');
  }
  return M;
}

/* ---------- yardımcılar ---------- */
function bounds(P) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.pos.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = P.pos[i + k];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
  }
  return { min: min, max: max };
}
function scalePool(P, sx, sy, sz) {
  for (let i = 0; i < P.pos.length; i += 3) { P.pos[i] *= sx; P.pos[i + 1] *= sy; P.pos[i + 2] *= sz; }
  for (let i = 0; i < P.nor.length; i += 3) {
    const nx = P.nor[i] / sx, ny = P.nor[i + 1] / sy, nz = P.nor[i + 2] / sz;
    const l = Math.hypot(nx, ny, nz) || 1;
    P.nor[i] = nx / l; P.nor[i + 1] = ny / l; P.nor[i + 2] = nz / l;
  }
}
function clampBottom(P, y) {
  for (let i = 1; i < P.pos.length; i += 3) if (P.pos[i] < y) P.pos[i] = y - (y - P.pos[i]) * 0.08;
}
function centerPool(P, drop) {
  const bb = bounds(P);
  const cx = (bb.min[0] + bb.max[0]) / 2, cz = (bb.min[2] + bb.max[2]) / 2;
  const dy = drop ? bb.min[1] : 0;
  for (let i = 0; i < P.pos.length; i += 3) { P.pos[i] -= cx; P.pos[i + 1] -= dy; P.pos[i + 2] -= cz; }
}

module.exports = {
  rockModel, cliffModel, grassModel, hayModel, logModel, fenceModel, bounds
};
