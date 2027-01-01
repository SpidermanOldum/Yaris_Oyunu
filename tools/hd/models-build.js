/* NİTRO ROTASI — HD model üretici: yapılar ve eşyalar (evler, bank, direk) */
'use strict';
const { Model, lin, mixc, mulc, fbm, clamp, rng } = require('./geo');
const { addSurface, roundBox, flatBox, lathe, tube, blob, flatTri, blade } = require('./prims');

/* ---------- Ev ---------- */
function houseModel(name, o) {
  const M = new Model(name);
  const P = M.pool('paint');       // duvar, çatı, ahşap, taş (renk köşe renginden)
  const G = M.pool('glass');
  const T = M.pool('metal');
  const seed = o.seed;
  const W = o.w || 7.0, D = o.d || 5.5, HW = o.wallH || 3.05;
  const base = 0.62;
  const wallC = lin(o.wall), roofC = lin(o.roof), trimC = lin(o.trim);
  const stoneC = lin(0x8d877b), stoneD = lin(0x6b665d), woodC = lin(0x5a3d2b);
  const glassC = lin(0x1b2b36);

  /* taş temel */
  roundBox(P, 0, base * 0.5, 0, W + 0.34, base, D + 0.34, 0.05, 2, stoneC, 0, 0.7, function (x, y, z) {
    const b = fbm(x * 2.2, y * 5.5, z * 2.2, seed, 3);
    const course = Math.sin(y * 34) * 0.5 + 0.5;
    return mulc(mixc(stoneD, stoneC, clamp(0.4 + b * 0.7, 0, 1)), 0.86 + course * 0.2);
  });

  /* ana gövde */
  const wallY = base + HW * 0.5;
  roundBox(P, 0, wallY, 0, W, HW, D, 0.055, 3, wallC, 0, 0.55, function (x, y, z) {
    const g = fbm(x * 1.3, y * 2.6 + seed, z * 1.3, seed + 3, 3);
    const streak = fbm(x * 0.7, y * 0.5, z * 0.7, seed + 11, 2);
    return mulc(mixc(wallC, lin(o.wall2 || o.wall), clamp(streak * 0.5 + 0.5, 0, 1)), 0.93 + g * 0.09);
  });

  /* köşe taşları (quoin) */
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    roundBox(P, sx * (W / 2 - 0.03), wallY, sz * (D / 2 - 0.03), 0.16, HW, 0.16, 0.03, 1, mixc(trimC, lin(0x8d877b), 0.45), 0, 0.8);
  }

  /* alınlık duvarları (beşik çatı altı) */
  const eaveY = base + HW, ridgeY = eaveY + D * 0.5 * 0.72;
  for (const sx of [-1, 1]) {
    const x = sx * (W / 2 - 0.02);
    const zc = D / 2 - 0.02;
    const c = mixc(wallC, lin(o.wall2 || o.wall), 0.25);
    if (sx > 0) {
      flatTri(P, x, eaveY, -zc, x, ridgeY, 0, x, eaveY, zc, c, c, c);
    } else {
      flatTri(P, x, eaveY, zc, x, ridgeY, 0, x, eaveY, -zc, c, c, c);
    }
  }

  /* çatı: kiremit kabartmalı iki eğim */
  const OH = 0.42, RX = W / 2 + OH;
  for (const s of [-1, 1]) {
    const zRidge = 0, zEave = s * (D / 2 + OH);
    const yRidge = ridgeY + 0.14, yEave = eaveY - 0.22;
    const cols = 30, rows = 11;
    const surf = function (u, t) {
      const x = -RX + u * RX * 2;
      const z = zRidge + (zEave - zRidge) * t;
      const yb = yRidge + (yEave - yRidge) * t;
      // kiremit sıraları (t boyunca) + oluklar (x boyunca)
      const rowWave = Math.cos(t * Math.PI * 2 * rows) * 0.5 + 0.5;
      const colWave = Math.sin(x * Math.PI * 2 * 6.5);
      const y = yb + rowWave * 0.055 + colWave * 0.022 * (0.4 + rowWave * 0.6) + 0.02;
      return [x, y, z];
    };
    const fn = function (i, j) {
      const u = i / cols, t = j / rows;
      const p = surf(u, t);
      const e = 0.01;
      const pu = surf(Math.min(1, u + e), t), pv = surf(u, Math.min(1, t + e));
      const a = [pu[0] - p[0], pu[1] - p[1], pu[2] - p[2]];
      const b = [pv[0] - p[0], pv[1] - p[1], pv[2] - p[2]];
      let nx = a[1] * b[2] - a[2] * b[1], ny = a[2] * b[0] - a[0] * b[2], nz = a[0] * b[1] - a[1] * b[0];
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      return [p[0], p[1], p[2], nx, ny, nz];
    };
    addSurface(P, cols, rows, fn, function (i, j) {
      const u = i / cols, t = j / rows;
      const rowWave = Math.cos(t * Math.PI * 2 * rows) * 0.5 + 0.5;
      const tone = fbm(u * 9, t * 14, seed * 0.7, seed + 17, 2);
      let c = mixc(lin(0x000000), roofC, 0.72 + rowWave * 0.34);
      c = mixc(c, lin(o.roof2 || o.roof), clamp(tone * 0.5 + 0.5, 0, 1) * 0.5);
      c = mulc(c, 0.9 + fbm(u * 31, t * 26, 0, seed + 5, 2) * 0.12);
      return c;
    }, function (i, j) { return [i / cols * 6, j / rows * 3]; });
    // saçak alnı (fascia) + oluk
    roundBox(P, 0, yEave - 0.02, zEave - s * 0.05, RX * 2, 0.2, 0.13, 0.03, 1, mixc(trimC, lin(0xffffff), 0.3), 0, 1);
    tube(T, [[-RX, yEave - 0.18, zEave - s * 0.12], [RX, yEave - 0.18, zEave - s * 0.12]], [0.072, 0.072], 8,
      function () { return lin(0x565b62); }, true);
    // saçak altı tahtaları (mertekler)
    for (let k = 0; k < 9; k++) {
      const x = -RX + 0.3 + k * (RX * 2 - 0.6) / 8;
      roundBox(P, x, yEave - 0.12, (zEave + s * (D / 2 - 0.1)) / 2 + s * 0.05, 0.09, 0.16, Math.abs(zEave - s * D / 2) + 0.3, 0.02, 1, woodC, 0, 1);
    }
  }
  // mahya kaplaması
  tube(P, [[-RX - 0.05, ridgeY + 0.17, 0], [RX + 0.05, ridgeY + 0.17, 0]], [0.115, 0.115], 12,
    function (ang, t) { return mulc(mixc(roofC, lin(0x000000), 0.25), 0.85 + Math.abs(Math.sin(t * 26)) * 0.3); }, true);
  // mahya tepelikleri
  for (const sx of [-1, 1]) {
    lathe(P, sx * (RX + 0.04), ridgeY + 0.17, 0, [[0.09, 0], [0.11, 0.05], [0.06, 0.16], [0, 0.2]], 10,
      function () { return mixc(roofC, lin(0x000000), 0.15); }, 1);
  }
  // yağmur iniş borusu
  for (const sx of [-1, 1]) {
    const x = sx * (W / 2 - 0.12), z = D / 2 + 0.14;
    tube(T, [[x, eaveY - 0.2, z], [x, eaveY - 0.55, z + 0.02], [x, base + 0.15, z + 0.02], [x + sx * 0.16, base + 0.02, z + 0.02]],
      [0.055, 0.055, 0.055, 0.055], 8, function () { return lin(0x4d5259); }, true);
    for (const y of [eaveY - 0.6, eaveY * 0.55, base + 0.5]) {
      lathe(T, x, y, z + 0.02, [[0.062, -0.05], [0.075, -0.045], [0.075, 0.045], [0.062, 0.05]], 10,
        function () { return lin(0x3d4249); }, 1);
    }
  }

  /* pencere */
  function windowAt(wx, wy, wz, ry, ww, wh, shutters, box) {
    const co = Math.cos(ry), si = Math.sin(ry);
    const at = function (dx, dy, dz) { return [wx + dx * co + dz * si, wy + dy, wz - dx * si + dz * co]; };
    const frameC = lin(0xf0ece2), frameS = mixc(trimC, lin(0xffffff), 0.35);
    const t = 0.075;
    // dış çerçeve
    roundBox(P, ...at(0, wh / 2 + t * 0.5, 0.02), ww + t * 2, t * 1.4, 0.13, 0.025, 1, frameC, ry, 1);
    roundBox(P, ...at(0, -wh / 2 - t * 0.5, 0.02), ww + t * 2.4, t * 1.4, 0.16, 0.025, 1, frameS, ry, 1);
    for (const s of [-1, 1]) roundBox(P, ...at(s * (ww / 2 + t * 0.5), 0, 0.02), t * 1.3, wh, 0.13, 0.025, 1, frameC, ry, 1);
    // orta kayıt ve kanat bölmeleri
    roundBox(P, ...at(0, 0, 0.04), 0.05, wh - 0.02, 0.07, 0.015, 1, frameC, ry, 1);
    roundBox(P, ...at(0, 0.06, 0.04), ww, 0.045, 0.07, 0.015, 1, frameC, ry, 1);
    // cam (hafif içeride)
    const g = at(0, 0, -0.01);
    flatBox(G, g[0], g[1], g[2], ww - 0.02, wh - 0.02, 0.03, [1, 1, 1], ry);
    // denizlik
    roundBox(P, ...at(0, -wh / 2 - t * 1.6, 0.1), ww + t * 3, 0.1, 0.26, 0.028, 1, mixc(trimC, lin(0xcfc9bc), 0.5), ry, 1);
    if (shutters) {
      for (const s of [-1, 1]) {
        const sx0 = s * (ww / 2 + t + 0.22);
        roundBox(P, ...at(sx0, 0, 0.09), 0.42, wh + 0.06, 0.06, 0.02, 1, trimC, ry, 1, function (x, y) {
          return mulc(trimC, 0.86 + Math.abs(Math.sin(y * 26)) * 0.22);
        });
        for (let k = -4; k <= 4; k++) {
          roundBox(P, ...at(sx0, k * wh / 10, 0.125), 0.34, 0.018, 0.02, 0.008, 0, mulc(trimC, 0.55), ry, 1);
        }
        lathe(T, ...at(sx0 - s * 0.2, 0, 0.12), [[0.022, -0.02], [0.03, 0], [0.022, 0.02]], 8, function () { return lin(0x3c4148); }, 1);
      }
    }
    if (box) {
      roundBox(P, ...at(0, -wh / 2 - 0.42, 0.16), ww * 0.86, 0.2, 0.24, 0.03, 1, lin(0x6a4a34), ry, 1);
      const b = at(0, -wh / 2 - 0.3, 0.16);
      for (let k = 0; k < 5; k++) {
        const px = b[0] + ((k - 2) / 2.6) * ww * 0.7 * co, pz = b[2] - ((k - 2) / 2.6) * ww * 0.7 * si;
        blob(P, px, b[1], pz, 0.11, 0.1, 0.11, 1, function (d) { return 0.8 + 0.3 * Math.sin(d[0] * 5 + k); },
          function () { return mixc(lin(0x3f6130), lin(0x8fae4d), (k % 3) / 3); }, 0.6);
      }
    }
  }

  const zf = D / 2, xs = W / 2;
  // ön cephe (z = +D/2) : iki pencere + kapı + veranda
  windowAt(-2.05, base + HW * 0.52, zf + 0.02, 0, 1.12, 1.18, true, true);
  windowAt(2.05, base + HW * 0.52, zf + 0.02, 0, 1.12, 1.18, true, false);
  // yan ve arka cepheler
  for (const s of [-1, 1]) {
    windowAt(s * (xs + 0.02), base + HW * 0.52, 1.25, s * Math.PI / 2, 1.0, 1.12, false, false);
    windowAt(s * (xs + 0.02), base + HW * 0.52, -1.25, s * Math.PI / 2, 1.0, 1.12, true, false);
    windowAt(s * (xs + 0.02), base + HW + 0.62, 0, s * Math.PI / 2, 0.72, 0.72, false, false);
    windowAt(s * 1.75, base + HW * 0.52, -zf - 0.02, Math.PI, 1.05, 1.1, false, false);
  }
  // çatı katı penceresi (ön alınlık)
  roundBox(P, 0, eaveY + 0.62, zf - 0.02, 0.78, 0.78, 0.1, 0.02, 1, mixc(trimC, lin(0xffffff), 0.4), 0, 1);

  /* kapı + veranda */
  const dx0 = 0, dz0 = zf + 0.03, dy0 = base + 1.08;
  roundBox(P, dx0, dy0, dz0, 1.34, 2.3, 0.12, 0.03, 1, lin(0xf0ece2), 0, 1);
  roundBox(P, dx0, dy0 - 0.02, dz0 + 0.05, 1.06, 2.08, 0.09, 0.03, 1, trimC, 0, 1, function (x, y) {
    return mulc(trimC, 0.9 + Math.sin(y * 40) * 0.05);
  });
  for (const yy of [-0.48, 0.42]) {
    roundBox(P, dx0, dy0 + yy, dz0 + 0.09, 0.72, 0.72, 0.04, 0.02, 1, mulc(trimC, 0.72), 0, 1);
  }
  roundBox(G, dx0, dy0 + 0.62, dz0 + 0.1, 0.42, 0.34, 0.02, 0.01, 1, [1, 1, 1], 0, 1);
  lathe(T, dx0 + 0.4, dy0 - 0.1, dz0 + 0.14, [[0.03, 0], [0.045, 0.03], [0.03, 0.07]], 8,
    function () { return lin(0x9a8348); }, 1, 'z');
  // sundurma
  for (const s of [-1, 1]) {
    tube(P, [[s * 1.24, base, dz0 + 1.05], [s * 1.24, base + 2.5, dz0 + 1.05]], [0.062, 0.062], 10,
      function (ang, t) { return mulc(lin(0xf0ece2), 0.9 + Math.sin(t * 22) * 0.06); }, true);
    tube(P, [[s * 1.24, base + 2.2, dz0 + 1.05], [s * 1.24, base + 2.62, dz0 + 0.02]], [0.045, 0.045], 8,
      function () { return lin(0xe9e4d8); }, true);
  }
  roundBox(P, 0, base + 2.62, dz0 + 0.55, 2.96, 0.12, 1.42, 0.03, 2, mixc(roofC, lin(0x000000), 0.1), 0, 1.1);
  roundBox(P, 0, base - 0.16, dz0 + 0.5, 2.7, 0.22, 1.2, 0.04, 2, stoneC, 0, 0.8);
  roundBox(P, 0, base - 0.44, dz0 + 1.15, 2.0, 0.22, 0.5, 0.04, 2, stoneD, 0, 0.8);

  /* baca */
  const chx = o.chimney === 2 ? -2.15 : 2.1, chz = -1.05;
  roundBox(P, chx, eaveY + 1.55, chz, 0.78, 3.0, 0.78, 0.03, 2, lin(0x8d5a44), 0, 0.9, function (x, y) {
    const b = Math.abs(Math.sin(y * 26)) > 0.82 ? 0.78 : 1;
    return mulc(lin(0x95513c), b * (0.92 + fbm(x * 6, y * 9, 0, seed, 2) * 0.14));
  });
  roundBox(P, chx, eaveY + 3.12, chz, 0.94, 0.16, 0.94, 0.03, 1, lin(0x6f6a63), 0, 1);
  for (const s of [-1, 1]) {
    lathe(P, chx + s * 0.2, eaveY + 3.2, chz, [[0.14, 0], [0.15, 0.1], [0.13, 0.26], [0.155, 0.28], [0.12, 0.3], [0.1, 0.16], [0, 0.14]], 12,
      function () { return lin(0xa9613f); }, 1);
  }
  if (o.chimney === 2) {
    roundBox(P, 2.0, eaveY + 1.2, 0.9, 0.66, 2.2, 0.66, 0.03, 2, lin(0x8d5a44), 0, 0.9);
    roundBox(P, 2.0, eaveY + 2.36, 0.9, 0.8, 0.14, 0.8, 0.03, 1, lin(0x6f6a63), 0, 1);
  }
  /* çatı penceresi (dormer) */
  if (o.dormer) {
    const dy = ridgeY - 0.62;
    roundBox(P, 0, dy, 0.5, 1.5, 1.1, 1.5, 0.04, 2, wallC, 0, 0.7);
    for (const s of [-1, 1]) {
      const zc = 0.5, szc = 0.75;
      const c = mulc(roofC, 1.05);
      if (s > 0) flatTri(P, -0.85, dy + 0.55, zc + 0.8, 0.85, dy + 0.55, zc + 0.8, 0, dy + 1.15, zc - 0.35, c, c, c);
      else flatTri(P, 0.85, dy + 0.55, zc + 0.8, -0.85, dy + 0.55, zc + 0.8, 0, dy + 1.15, zc - 0.35, c, c, c);
    }
    windowAt(0, dy - 0.05, 1.27, 0, 0.78, 0.72, false, false);
    tube(P, [[-0.9, dy + 0.56, 1.32], [0.9, dy + 0.56, 1.32]], [0.08, 0.08], 8, function () { return mixc(roofC, lin(0x000000), 0.15); }, true);
  }
  return M;
}

/* ---------- Park bankı + çöp kutusu + saksı (X ekseninde 1.8 m) ---------- */
function benchModel(name, seed) {
  const M = new Model(name);
  const P = M.pool('wood');
  const T = M.pool('metal');
  const S = M.pool('concrete');
  const rnd = rng(seed);
  const woodC = lin(0x9a6f42), woodD = lin(0x6b4a2c), ironC = lin(0x2c3339);
  // döküm ayaklar
  for (const sx of [-0.74, 0.74]) {
    const leg = [
      [sx, 0.03, 0.26], [sx, 0.42, 0.3], [sx, 0.45, 0.08], [sx, 0.62, -0.18], [sx, 0.86, -0.26], [sx, 0.94, -0.28]
    ];
    tube(T, leg, [0.05, 0.045, 0.042, 0.04, 0.036, 0.03], 8, function () { return ironC; }, true);
    tube(T, [[sx, 0.44, 0.28], [sx, 0.06, -0.24], [sx, 0.03, -0.3]], [0.042, 0.04, 0.036], 8, function () { return ironC; }, true);
    // kol dayama
    tube(T, [[sx, 0.9, -0.24], [sx, 0.98, -0.06], [sx, 0.96, 0.14], [sx, 0.86, 0.26]], [0.032, 0.03, 0.03, 0.03], 8,
      function () { return mixc(ironC, lin(0x4a545c), 0.5); }, true);
    // taban plakası
    for (const z of [0.26, -0.28]) roundBox(T, sx, 0.02, z, 0.14, 0.045, 0.16, 0.012, 1, ironC, 0, 1);
  }
  // oturak çıtaları
  for (let k = 0; k < 5; k++) {
    const z = -0.18 + k * 0.115;
    roundBox(P, 0, 0.455, z, 1.78, 0.05, 0.095, 0.016, 2, woodC, 0, 1.4, function (x, y, zz) {
      const g = fbm(x * 5, y * 9, zz * 9, seed + k, 3);
      return mulc(mixc(woodD, woodC, clamp(0.45 + g * 0.7, 0, 1)), 0.95 + Math.sin(x * 30 + k) * 0.05);
    });
  }
  // sırtlık çıtaları
  for (let k = 0; k < 4; k++) {
    const y = 0.6 + k * 0.115, z = -0.2 - k * 0.028;
    roundBox(P, 0, y, z, 1.78, 0.085, 0.045, 0.016, 2, mixc(woodC, woodD, 0.2 + k * 0.12), -0.08, 1.4, function (x, yy) {
      const g = fbm(x * 5, yy * 12, k, seed + 30 + k, 2);
      return mulc(mixc(woodD, woodC, clamp(0.5 + g * 0.6, 0, 1)), 0.95);
    });
  }
  // çöp kutusu (x = +1.45)
  const bx = 1.45;
  lathe(T, bx, 0, 0, [[0.2, 0], [0.29, 0.04], [0.31, 0.1], [0.3, 0.52], [0.32, 0.86], [0.34, 0.9], [0.33, 0.94], [0.3, 0.94], [0.29, 0.86], [0.27, 0.1], [0, 0.06]], 20,
    function (ang, y) {
      const rib = Math.abs(Math.sin(ang * 12)) > 0.86 ? 0.78 : 1;
      return mulc(mixc(lin(0x2b3238), lin(0x4c565f), clamp(y * 0.9, 0, 1)), rib);
    }, 1);
  lathe(T, bx, 0.95, 0, [[0.36, 0], [0.38, 0.03], [0.35, 0.07], [0.12, 0.12], [0, 0.13]], 20,
    function () { return lin(0x3a4148); }, 1);
  // saksı (x = -1.7)
  const px = -1.7;
  roundBox(S, px, 0.3, 0, 0.86, 0.6, 0.86, 0.05, 2, lin(0x8d8478), 0, 1, function (x, y, z) {
    const b = fbm(x * 4, y * 6, z * 4, seed + 61, 3);
    return mulc(mixc(lin(0x6f6a61), lin(0x9c9487), clamp(0.4 + b * 0.8, 0, 1)), 0.95);
  });
  roundBox(S, px, 0.64, 0, 0.94, 0.12, 0.94, 0.03, 2, lin(0x7d766c), 0, 1);
  for (let k = 0; k < 4; k++) {
    const a = k * 1.57 + rnd();
    blob(P, px + Math.cos(a) * 0.2, 0.82 + rnd() * 0.12, Math.sin(a) * 0.2, 0.3, 0.26, 0.3, 2, function (d) {
      return 0.82 + 0.35 * Math.sin(d[0] * 4 + k) + 0.2 * Math.sin(d[1] * 6 + k);
    }, function (d, p, n) {
      return mixc(lin(0x33501f), lin(0x7d9c41), clamp(n[1] * 0.5 + 0.5, 0, 1));
    }, 0.6);
  }
  for (let i = 0; i < 8; i++) {
    const a = rnd() * 6.283, r = rnd() * 0.26;
    blade(P, px + Math.cos(a) * r, 0.66, Math.sin(a) * r, 0.34 + rnd() * 0.22, 0.03, 0.4, a, lin(0x3a5a22), lin(0x93ad4f), 3);
  }
  return M;
}

/* ---------- Elektrik direği (7.4 m) ---------- */
function poleModel(name, seed) {
  const M = new Model(name);
  const P = M.pool('wood');
  const T = M.pool('metal');
  const woodC = lin(0x6d5540), woodD = lin(0x453425), woodL = lin(0x8d7154);
  const H = 7.4;
  const prof = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    prof.push([0.175 - t * 0.075 + Math.sin(t * 11 + seed) * 0.004, t * H]);
  }
  lathe(P, 0, 0, 0, prof, 18, function (ang, y) {
    const g = fbm(Math.cos(ang) * 2.4, y * 1.7, Math.sin(ang) * 2.4, seed, 3);
    const crack = Math.abs(Math.sin(ang * 7 + y * 1.2 + seed)) > 0.93 ? 0.72 : 1;
    return mulc(mixc(woodD, woodC, clamp(0.5 + g * 0.75, 0, 1)), (0.94 + g * 0.1) * crack);
  }, 0.7);
  // tepe şapkası
  lathe(P, 0, H, 0, [[0.12, 0], [0.1, 0.05], [0.05, 0.1], [0, 0.12]], 12, function () { return woodD; }, 1);
  // travers
  roundBox(P, 0, 6.62, 0, 1.9, 0.11, 0.12, 0.022, 2, mixc(woodC, woodL, 0.35), 0, 1.2);
  for (const s of [-1, 1]) {
    tube(T, [[s * 0.42, 6.42, 0.02], [s * 1.02, 6.56, 0.02]], [0.022, 0.022], 6, function () { return lin(0x4a5057); }, true);
  }
  // izolatörler
  for (const x of [-0.82, 0, 0.82]) {
    const y = 6.68;
    lathe(P, x, y, 0, [[0.055, 0], [0.075, 0.045], [0.055, 0.06], [0.085, 0.1], [0.06, 0.12], [0.09, 0.16], [0.055, 0.19], [0.03, 0.2], [0, 0.2]], 12,
      function (ang, yy) { return mulc(lin(0xd8d3c6), 0.85 + Math.abs(Math.sin(yy * 24)) * 0.2); }, 1);
    lathe(T, x, y + 0.19, 0, [[0.016, 0], [0.014, 0.05], [0, 0.06]], 8, function () { return lin(0x9aa0a6); }, 1);
  }
  // demir kuşaklar
  for (const y of [6.5, 5.05]) {
    lathe(T, 0, y, 0, [[0.19, -0.05], [0.205, -0.045], [0.205, 0.045], [0.19, 0.05]], 18,
      function () { return lin(0x4b5158); }, 1);
  }
  // trafo kutusu + kablo kutusu
  const tb = [0, 5.05, 0.24];
  roundBox(T, tb[0], tb[1], tb[2], 0.44, 0.62, 0.42, 0.03, 2, lin(0x6d757d), 0, 1, function (x, y) {
    const rib = Math.abs(Math.sin(y * 34)) > 0.8 ? 0.86 : 1;
    return mulc(lin(0x77808a), rib);
  });
  lathe(T, -0.23, 5.16, 0.24, [[0.05, 0], [0.055, 0.03], [0.05, 0.08]], 8, function () { return lin(0x4b5158); }, 1, 'z');
  lathe(T, 0.23, 5.16, 0.24, [[0.05, 0], [0.055, 0.03], [0.05, 0.08]], 8, function () { return lin(0x4b5158); }, 1, 'z');
  roundBox(P, 0, 3.1, 0.14, 0.2, 0.34, 0.12, 0.02, 1, lin(0x8d9298), 0, 1);
  return M;
}

module.exports = { houseModel, benchModel, poleModel };
