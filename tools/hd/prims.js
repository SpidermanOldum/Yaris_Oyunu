/* NİTRO ROTASI — HD model üretici: yüksek poligonlu temel geometriler */
'use strict';
const { mixc, clamp } = require('./geo');

/* Yüzey ızgarası: fn(i,j) -> [x,y,z,nx,ny,nz], sargı yönü normalize göre otomatik seçilir */
function addSurface(P, nu, nv, fn, colFn, uvFn, wrapU, wrapV) {
  const cu = wrapU ? nu : nu + 1, cv = wrapV ? nv : nv + 1;
  const V = [];
  for (let i = 0; i < cu; i++) {
    for (let j = 0; j < cv; j++) {
      const s = fn(i, j);
      const c = colFn ? colFn(i, j, s) : [0.5, 0.5, 0.5];
      const uv = uvFn ? uvFn(i, j, s) : [i / nu, j / nv];
      V.push(P.v(s[0], s[1], s[2], s[3], s[4], s[5], uv[0], uv[1], c));
    }
  }
  const at = function (i, j) { return V[(i % cu) * cv + (j % cv)]; };
  const cpos = function (i, j) { return fn(i, j); };
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
      // yön kontrolü: yüzey normali ile geometrik normal aynı yöne bakmalı
      const A = cpos(i, j), B = cpos(i + 1, j), C = cpos(i + 1, j + 1);
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
      const vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
      const gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
      const dot = gx * A[3] + gy * A[4] + gz * A[5];
      if (dot >= 0) P.quad(a, b, c, d); else P.quad(a, d, c, b);
    }
  }
}

/* Düz gölgeli kutu (keskin kenarlar) */
function flatBox(P, cx, cy, cz, w, h, d, col, ry, colTop) {
  const hx = w / 2, hy = h / 2, hz = d / 2;
  const co = Math.cos(ry || 0), si = Math.sin(ry || 0);
  const R = function (x, y, z) { return [cx + x * co + z * si, cy + y, cz - x * si + z * co]; };
  const F = [
    [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], [0, 0, 1]],
    [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1], [0, 0, -1]],
    [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1], [1, 0, 0]],
    [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, 0, 0]],
    [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1], [0, 1, 0]],
    [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1], [0, -1, 0]]
  ];
  for (const f of F) {
    const n = [f[4][0] * co + f[4][2] * si, f[4][1], -f[4][0] * si + f[4][2] * co];
    const pts = [];
    for (let k = 0; k < 4; k++) {
      const p = R(f[k][0] * hx, f[k][1] * hy, f[k][2] * hz);
      pts.push(P.v(p[0], p[1], p[2], n[0], n[1], n[2], f[k][0] * 0.5 + 0.5, f[k][2] * 0.5 + 0.5,
        (f[4][1] > 0 && colTop) ? colTop : col));
    }
    P.quad(pts[0], pts[1], pts[2], pts[3]);
  }
}

/* Yuvarlatılmış kutu: pürüzsüz normal, gerçek yuvarlak kenarlar */
function roundBox(P, cx, cy, cz, w, h, d, r, seg, col, ry, uvScale, colFn) {
  const hx = w / 2, hy = h / 2, hz = d / 2;
  const rr = Math.min(r, Math.min(hx, Math.min(hy, hz)) * 0.98);
  const ix = Math.max(0, hx - rr), iy = Math.max(0, hy - rr), iz = Math.max(0, hz - rr);
  const co = Math.cos(ry || 0), si = Math.sin(ry || 0);
  const us = uvScale || 1;
  const faces = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]
  ];
  const n = seg || 3;
  for (const f of faces) {
    const ax = f[0], ua = f[1], va = f[2];
    addSurface(P, n, n, function (i, j) {
      const u = i / n * 2 - 1, v = j / n * 2 - 1;
      const p = [
        (ax[0] + u * ua[0] + v * va[0]) * hx,
        (ax[1] + u * ua[1] + v * va[1]) * hy,
        (ax[2] + u * ua[2] + v * va[2]) * hz
      ];
      const inner = [clamp(p[0], -ix, ix), clamp(p[1], -iy, iy), clamp(p[2], -iz, iz)];
      let nx = p[0] - inner[0], ny = p[1] - inner[1], nz = p[2] - inner[2];
      let l = Math.hypot(nx, ny, nz);
      if (l < 1e-6) { nx = ax[0]; ny = ax[1]; nz = ax[2]; l = 1; }
      nx /= l; ny /= l; nz /= l;
      const x = inner[0] + nx * rr, y = inner[1] + ny * rr, z = inner[2] + nz * rr;
      return [cx + x * co + z * si, cy + y, cz - x * si + z * co,
        nx * co + nz * si, ny, -nx * si + nz * co];
    }, colFn ? function (i, j, s) { return colFn(s[0] - cx, s[1] - cy, s[2] - cz, s); } : function () { return col; },
      function (i, j, s) { return [s[0] * us, s[1] * us]; });
  }
}

/* İkosahedron küre: `level` 0..4 (20, 80, 320, 1280, 5120 üçgen) */
function icosphere(level) {
  const t = (1 + Math.sqrt(5)) / 2;
  let pos = [
    -1, t, 0, 1, t, 0, -1, -t, 0, 1, -t, 0, 0, -1, t, 0, 1, t, 0, -1, -t, 0, 1, -t,
    t, 0, -1, t, 0, 1, -t, 0, -1, -t, 0, 1
  ];
  let idx = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
    3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
  const norm = function (a) { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
  let P3 = [];
  for (let i = 0; i < pos.length; i += 3) { const n = norm([pos[i], pos[i + 1], pos[i + 2]]); P3.push(n); }
  let tri = [];
  for (let i = 0; i < idx.length; i += 3) tri.push([idx[i], idx[i + 1], idx[i + 2]]);
  for (let l = 0; l < level; l++) {
    const cache = new Map(), ntri = [];
    const mid = function (a, b) {
      const key = a < b ? a + '_' + b : b + '_' + a;
      if (cache.has(key)) return cache.get(key);
      const m = norm([P3[a][0] + P3[b][0], P3[a][1] + P3[b][1], P3[a][2] + P3[b][2]]);
      P3.push(m); cache.set(key, P3.length - 1); return P3.length - 1;
    };
    for (const f of tri) {
      const a = mid(f[0], f[1]), b = mid(f[1], f[2]), c = mid(f[2], f[0]);
      ntri.push([f[0], a, c], [f[1], b, a], [f[2], c, b], [a, b, c]);
    }
    tri = ntri;
  }
  return { dirs: P3, tri: tri };
}

/* Düzensizleştirilmiş kaya kütlesi; dispFn(dir, i) -> yarıçap çarpanı */
function blob(P, cx, cy, cz, sx, sy, sz, level, dispFn, colFn, uvScale) {
  const ico = icosphere(level);
  const dirs = ico.dirs;
  const out = [];
  for (let i = 0; i < dirs.length; i++) {
    const d = dirs[i], k = dispFn ? dispFn(d, i) : 1;
    out.push([d[0] * k, d[1] * k, d[2] * k]);
  }
  // pürüzsüz normaller: komşu yüzeylerin ortalaması
  const nor = out.map(function () { return [0, 0, 0]; });
  const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0];
  const faceN = function (f) {
    for (let k = 0; k < 3; k++) { A[k] = out[f[0]][k] * (k === 0 ? sx : k === 1 ? sy : sz); B[k] = out[f[1]][k] * (k === 0 ? sx : k === 1 ? sy : sz); C[k] = out[f[2]][k] * (k === 0 ? sx : k === 1 ? sy : sz); }
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
    const vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  };
  for (const f of ico.tri) {
    const n = faceN(f);
    for (const k of f) { nor[k][0] += n[0]; nor[k][1] += n[1]; nor[k][2] += n[2]; }
  }
  const us = uvScale || 0.5;
  const V = [];
  for (let i = 0; i < dirs.length; i++) {
    let nx = nor[i][0], ny = nor[i][1], nz = nor[i][2];
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const x = out[i][0] * sx, y = out[i][1] * sy, z = out[i][2] * sz;
    const c = colFn ? colFn(dirs[i], [x, y, z], [nx, ny, nz]) : [0.5, 0.5, 0.5];
    const u = (Math.atan2(z, x) / (Math.PI * 2) + 0.5) * 2 + x * us, v = y * us + z * us * 0.5;
    V.push(P.v(cx + x, cy + y, cz + z, nx, ny, nz, u, v, c));
  }
  for (const f of ico.tri) P.tri(V[f[0]], V[f[1]], V[f[2]]);
}

/* Dönel cisim (lathe): profile [[r,y],...], eksen X ise ax='x' */
function lathe(P, cx, cy, cz, profile, seg, colFn, uvScale, ax) {
  const us = uvScale || 1;
  addSurface(P, seg, profile.length - 1, function (i, j) {
    const a = i / seg * Math.PI * 2;
    const p = profile[Math.min(j, profile.length - 2)], q = profile[Math.min(j + 1, profile.length - 1)];
    let tr = q[0] - p[0], ty = q[1] - p[1];
    const l = Math.hypot(tr, ty) || 1; tr /= l; ty /= l;
    const nr = ty, ny = -tr;
    const ca = Math.cos(a), sa = Math.sin(a);
    if (ax === 'x') return [cx + p[1], cy + p[0] * sa, cz + p[0] * ca, ny, nr * sa, nr * ca];
    if (ax === 'z') return [cx + p[0] * ca, cy + p[0] * sa, cz + p[1], nr * ca, nr * sa, ny];
    return [cx + p[0] * ca, cy + p[1], cz + p[0] * sa, nr * ca, ny, nr * sa];
  }, colFn ? function (i, j) { const pr = profile[Math.min(j, profile.length - 1)]; return colFn(i / seg * Math.PI * 2, pr[1], pr[0], j); } : function () { return [0.5, 0.5, 0.5]; },
    function (i, j) {
      const p = profile[Math.min(j, profile.length - 1)];
      return [i / seg * 2 * us, p[1] * us];
    }, true, false);
}

/* Boru: yol noktaları boyunca değişen yarıçaplı tüp */
function tube(P, pts, radii, sides, colFn, caps) {
  const n = pts.length - 1;
  const frames = [];
  for (let i = 0; i <= n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n, i + 1)];
    let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(t[0], t[1], t[2]) || 1; t = [t[0] / l, t[1] / l, t[2] / l];
    let up = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let nx = t[1] * up[2] - t[2] * up[1], ny = t[2] * up[0] - t[0] * up[2], nz = t[0] * up[1] - t[1] * up[0];
    let nl = Math.hypot(nx, ny, nz) || 1;
    frames.push({ t: t, n: [nx / nl, ny / nl, nz / nl] });
  }
  for (let i = 0; i <= n; i++) {
    const f = frames[i], t = f.t, nn = f.n;
    const bn = [t[1] * nn[2] - t[2] * nn[1], t[2] * nn[0] - t[0] * nn[2], t[0] * nn[1] - t[1] * nn[0]];
    frames[i].b = bn;
  }
  addSurface(P, sides, n, function (i, j) {
    const a = i / sides * Math.PI * 2, f = frames[j];
    const ca = Math.cos(a), sa = Math.sin(a);
    const r = (radii[Math.min(j, radii.length - 1)]);
    const nx = f.n[0] * ca + f.b[0] * sa, ny = f.n[1] * ca + f.b[1] * sa, nz = f.n[2] * ca + f.b[2] * sa;
    const p = pts[j];
    return [p[0] + nx * r, p[1] + ny * r, p[2] + nz * r, nx, ny, nz];
  }, colFn ? function (i, j) { return colFn(i / sides * Math.PI * 2, j / n, j); } : function () { return [0.5, 0.5, 0.5]; },
    function (i, j) { return [i / sides * 2, j * 0.5]; }, true, false);
  if (caps) {
    for (const end of [0, 1]) {
      const j = end ? n : 0, f = frames[j], p = pts[j], r = radii[Math.min(j, radii.length - 1)];
      const t = f.t, sgn = end ? 1 : -1;
      const c0 = colFn ? colFn(0, end, j) : [0.5, 0.5, 0.5];
      const center = P.v(p[0], p[1], p[2], t[0] * sgn, t[1] * sgn, t[2] * sgn, 0.5, 0.5, c0);
      const ring = [];
      for (let i = 0; i < sides; i++) {
        const a = i / sides * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const nx = f.n[0] * ca + f.b[0] * sa, ny = f.n[1] * ca + f.b[1] * sa, nz = f.n[2] * ca + f.b[2] * sa;
        ring.push(P.v(p[0] + nx * r, p[1] + ny * r, p[2] + nz * r, t[0] * sgn, t[1] * sgn, t[2] * sgn,
          0.5 + nx * 0.4, 0.5 + nz * 0.4, c0));
      }
      for (let i = 0; i < sides; i++) {
        const a = ring[i], b = ring[(i + 1) % sides];
        if (end) P.tri(center, a, b); else P.tri(center, b, a);
      }
    }
  }
}

/* Çim yaprağı: kavisli şerit (2 şerit × parça sayısı) */
function blade(P, x, y, z, h, w, bend, yaw, colBase, colTip, segs) {
  const n = segs || 4, co = Math.cos(yaw), si = Math.sin(yaw);
  const rows = [];
  for (let j = 0; j <= n; j++) {
    const t = j / n, ww = w * (1 - t * 0.88), hh = h * t;
    const bx = Math.sin(t * Math.PI * 0.5) * bend * h, by = hh - Math.abs(Math.sin(t * Math.PI)) * bend * h * 0.25;
    rows.push([bx, by, ww]);
  }
  const V = [];
  for (let j = 0; j <= n; j++) {
    const r = rows[j], t = j / n;
    const c = mixc(colBase, colTip, t);
    const px = x + r[0] * co, pz = z + r[0] * si;
    const lx = -si * r[2] * 0.5, lz = co * r[2] * 0.5;
    const nx = si * 0.35, nz = -co * 0.35;
    V.push([P.v(px - lx, y + r[1], pz - lz, nx, 0.9, nz, 0, t, c),
      P.v(px + lx, y + r[1], pz + lz, nx, 0.9, nz, 1, t, c)]);
  }
  for (let j = 0; j < n; j++) {
    const a = V[j][0], b = V[j][1], c = V[j + 1][1], d = V[j + 1][0];
    P.quad(a, b, c, d);
  }
}

/* Düz üçgen yardımcısı (havuz metodunun kısa yolu) */
function flatTri(P, ax, ay, az, bx, by, bz, cx, cy, cz, ca, cb, cc) {
  return P.flatTri(ax, ay, az, bx, by, bz, cx, cy, cz, ca, cb, cc);
}

module.exports = { addSurface, flatBox, roundBox, icosphere, blob, lathe, tube, blade, flatTri };
