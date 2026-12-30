/* NİTRO ROTASI — AÇIK DÜNYA: prosedürel açık dünya haritası, yol ağı, trafik ve etkinlikler */
(function () {
  'use strict';
  const U = NR.U;

  const HALF = 900;                 // dünya yarı boyutu (m): -900..900
  const HG = 256;                   // yükseklik ızgarası (hücre ≈ 7 m)
  const LAKE = { x: 240, z: 250, r: 118, sand: 141, waterY: -0.86 };
  const META = { stars: 30, traps: 6, sprints: 3 };
  // Yüzey türleri: hız çarpanı, tutunma, ek sürtünme, ivme çarpanı
  const SURF = [
    { vmax: 1.0, grip: 1.0, drag: 0.0, accel: 1.0 },     // 0 asfalt
    { vmax: 0.9, grip: 0.86, drag: 0.05, accel: 0.92 },  // 1 toprak
    { vmax: 0.6, grip: 0.7, drag: 0.4, accel: 0.62 },    // 2 çimen / arazi
    { vmax: 0.28, grip: 0.5, drag: 1.6, accel: 0.35 },   // 3 su
    { vmax: 0.86, grip: 0.8, drag: 0.14, accel: 0.8 }    // 4 kum
  ];

  /* ================= Yardımcılar ================= */
  function rgb(hex) {
    return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
  }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function sstep(a, b, v) {
    let t = (v - a) / (b - a);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return t * t * (3 - 2 * t);
  }
  function hash2(ix, iz) {
    let n = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }
  function vnoise(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    let fx = x - ix, fz = z - iz;
    fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
    return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
  }
  function rectMask(x, z, x0, x1, z0, z1, b) {
    return sstep(x0 - b, x0, x) * (1 - sstep(x1, x1 + b, x)) * sstep(z0 - b, z0, z) * (1 - sstep(z1, z1 + b, z));
  }

  /* ================= Yol ağı ================= */
  const CITY_X = [-405, -330, -255, -180, -105];
  const CITY_Z = [45, 140, 235, 330];

  function ringPoints() {
    const X = 620, Z = 560, R = 170;
    const pts = [];
    const a = function (cx, cz, deg) { const r = deg * Math.PI / 180; return [cx + Math.cos(r) * R, cz + Math.sin(r) * R]; };
    pts.push([-X, -200], [-X, 40], [-X, 200]);
    for (let k = 1; k <= 4; k++) pts.push(a(-450, 390, 180 - 90 * k / 4));
    pts.push([-150, Z], [150, Z]);
    for (let k = 1; k <= 4; k++) pts.push(a(450, 390, 90 - 90 * k / 4));
    pts.push([X, 160], [X, -60], [X, -240]);
    for (let k = 1; k <= 4; k++) pts.push(a(450, -390, 0 - 90 * k / 4));
    pts.push([150, -Z], [-150, -Z]);
    for (let k = 1; k <= 4; k++) pts.push(a(-450, -390, -90 - 90 * k / 4));
    pts.push([-X, -300]);
    return pts;
  }

  function cityRoads() {
    const out = [];
    for (let i = 0; i < CITY_X.length; i++) {
      const x = CITY_X[i];
      out.push({ id: 'cv' + i, w: 13, surf: 0, pts: [[x, 38.5], [x, CITY_Z[1]], [x, CITY_Z[2]], [x, 336.5]] });
    }
    for (let j = 0; j < CITY_Z.length; j++) {
      const z = CITY_Z[j];
      out.push({ id: 'ch' + j, w: 13, surf: 0, pts: [[-411.5, z], [CITY_X[1], z], [CITY_X[2], z], [CITY_X[3], z], [-98.5, z]] });
    }
    return out;
  }

  const ROADS = [
    { id: 'ring', name: 'Çevre Yolu', w: 16, surf: 0, closed: true, pts: ringPoints() },
    { id: 'boul', name: 'Gün Batımı Bulvarı', w: 16, surf: 0, pts: [[-111, 141], [-40, 132], [40, 118], [130, 96], [240, 80], [340, 50], [450, 35], [545, 25], [620, 16]] },
    { id: 'lake', name: 'Göl Turu', w: 11, surf: 0, closed: true, pts: [[240, 80], [330, 105], [410, 170], [430, 255], [400, 340], [335, 395], [245, 410], [155, 390], [85, 330], [65, 245], [105, 160], [165, 105]] },
    { id: 'mountain', name: 'Dağ Yolu', w: 10.5, surf: 0, pts: [[-255, 38], [-255, 0], [-252, -50], [-225, -100], [-185, -140], [-140, -175], [-85, -200], [-40, -235], [-10, -280], [-30, -325], [-85, -340], [-150, -330], [-215, -315], [-270, -340], [-310, -390], [-300, -440], [-235, -465], [-170, -455], [-140, -410], [-105, -435], [-40, -460], [40, -475], [130, -465], [215, -440], [300, -420], [370, -435], [420, -485], [440, -530], [420, -560]] },
    { id: 'dirt', name: 'Toprak Ralli', w: 9, surf: 1, closed: true, pts: [[330, -200], [370, -270], [450, -300], [530, -260], [560, -180], [530, -100], [450, -70], [370, -95], [320, -130]] },
    { id: 'dirt-ring', w: 8.5, surf: 1, pts: [[560, -180], [590, -165], [620, -150]] },
    { id: 'dirt-lake', w: 8, surf: 1, pts: [[450, -70], [480, -15], [480, 45], [450, 110], [410, 170]] },
    { id: 'city-west', w: 11, surf: 0, pts: [[-405, 235], [-470, 236], [-540, 228], [-600, 215], [-620, 205]] },
    { id: 'city-south', w: 11, surf: 0, pts: [[-255, 330], [-255, 410], [-250, 480], [-245, 560]] },
    { id: 'strip', name: 'Havaalanı Pisti', w: 9, surf: 0, pts: [[40, 500], [160, 500], [300, 500], [420, 500], [520, 500]] },
    { id: 'strip-loop', w: 9, surf: 0, pts: [[245, 410], [245, 455], [245, 500]] },
    { id: 'strip-ring', w: 9, surf: 0, pts: [[300, 500], [300, 530], [300, 560]] }
  ].concat(cityRoads());

  function sampleRoad(def) {
    const pts = def.pts.map(function (p) { return new THREE.Vector3(p[0], 0, p[1]); });
    const curve = new THREE.CatmullRomCurve3(pts, !!def.closed, 'centripetal', 0.5);
    curve.arcLengthDivisions = 2600;
    const L = curve.getLength();
    const n = Math.max(4, Math.ceil(L / 3));
    const cnt = n + 1;
    const xs = new Float32Array(cnt), zs = new Float32Array(cnt), txs = new Float32Array(cnt), tzs = new Float32Array(cnt);
    for (let i = 0; i < cnt; i++) {
      const t = Math.min(1, i / n);
      const p = curve.getPointAt(t), tan = curve.getTangentAt(t);
      let dx = tan.x, dz = tan.z;
      const l = Math.hypot(dx, dz) || 1;
      xs[i] = p.x; zs[i] = p.z; txs[i] = dx / l; tzs[i] = dz / l;
    }
    return {
      id: def.id, name: def.name || '', w: def.w, hw: def.w / 2, surf: def.surf || 0, closed: !!def.closed,
      L: L, n: n, segLen: L / n, xs: xs, zs: zs, txs: txs, tzs: tzs
    };
  }

  function roadAt(rd, f) {
    f = U.wrap(f, 0, 1);
    const fi = f * rd.n;
    const i = Math.min(rd.n - 1, Math.floor(fi)), a = fi - i;
    const x = rd.xs[i] + (rd.xs[i + 1] - rd.xs[i]) * a;
    const z = rd.zs[i] + (rd.zs[i + 1] - rd.zs[i]) * a;
    let tx = rd.txs[i] + (rd.txs[i + 1] - rd.txs[i]) * a;
    let tz = rd.tzs[i] + (rd.tzs[i + 1] - rd.tzs[i]) * a;
    const l = Math.hypot(tx, tz) || 1;
    return { x: x, z: z, tx: tx / l, tz: tz / l };
  }

  // Yol örneklerini hücrelere bölerek en yakın nokta sorgusunu hızlandırır.
  function makeRoadHash(roads, cell) {
    const map = new Map(), all = [];
    for (const rd of roads) {
      const cnt = rd.closed ? rd.n : rd.n + 1;
      for (let i = 0; i < cnt; i++) {
        const e = { x: rd.xs[i], z: rd.zs[i], tx: rd.txs[i], tz: rd.tzs[i], hw: rd.hw, surf: rd.surf, rd: rd, i: i };
        all.push(e);
        const k = Math.floor(e.x / cell) + ',' + Math.floor(e.z / cell);
        let list = map.get(k);
        if (!list) { list = []; map.set(k, list); }
        list.push(e);
      }
    }
    return {
      cell: cell, map: map, all: all,
      nearest: function (x, z, maxDist) {
        const R = Math.ceil(maxDist / cell);
        const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
        let best = null, bd = maxDist * maxDist;
        for (let dz = -R; dz <= R; dz++) {
          for (let dx = -R; dx <= R; dx++) {
            const list = map.get((cx + dx) + ',' + (cz + dz));
            if (!list) continue;
            for (let k = 0; k < list.length; k++) {
              const e = list[k];
              const ex = x - e.x, ez = z - e.z, d2 = ex * ex + ez * ez;
              if (d2 < bd) { bd = d2; best = e; }
            }
          }
        }
        if (!best) return null;
        return { d: Math.sqrt(bd), x: best.x, z: best.z, tx: best.tx, tz: best.tz, hw: best.hw, surf: best.surf, rd: best.rd, i: best.i };
      }
    };
  }

  /* ================= Arazi yüksekliği (analitik) ================= */
  function baseHeight(x, z) {
    let h = 1.4 * vnoise(x * 0.011 + 3.1, z * 0.011 + 7.7) - 0.5;
    // Çevre yolu koridoru (yuvarlatılmış dikdörtgen işaretli mesafe): dağlar yoldan uzakta yükselir
    const cdx = Math.max(Math.abs(x) - 450, 0), cdz = Math.max(Math.abs(z) - 390, 0);
    const ringD = Math.abs(Math.hypot(cdx, cdz) - 170);
    const ringFree = sstep(10, 120, ringD);
    // Kuzey dağları
    const mN = sstep(-160, -310, z) * (1 - sstep(-470, -555, z));
    if (mN > 0) {
      const ridge = 0.5 + 0.5 * vnoise(x * 0.006 + 11.3, z * 0.006 + 5.9);
      const body = 46 + 26 * vnoise(x * 0.014 + 2.2, z * 0.014 + 9.1);
      h += mN * ringFree * (0.2 + 0.8 * ridge) * body;
    }
    // Doğu tepeleri
    const eM = sstep(120, 380, x) * (1 - sstep(-140, -260, z)) * (1 - sstep(60, 180, z));
    if (eM > 0) h += eM * ringFree * (5 + 9 * vnoise(x * 0.018 + 4.4, z * 0.018 + 1.7));
    // Dış kuşak tepeleri (manzara)
    h += sstep(-650, -800, x) * (8 + 22 * vnoise(x * 0.012 + 8.8, z * 0.012 + 3.3));
    h += sstep(650, 800, z) * (8 + 22 * vnoise(x * 0.012 + 1.5, z * 0.012 + 6.1));
    h += sstep(-640, -800, z) * (12 + 26 * vnoise(x * 0.011 + 5.5, z * 0.011 + 7.2));
    h += sstep(640, 800, x) * (8 + 22 * vnoise(x * 0.012 + 9.4, z * 0.012 + 2.6));
    // Göl havzası
    const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
    h -= 2.25 * (1 - sstep(98, 126, dl));
    // Düzlükler: şehir, tarlalar, havaalanı
    const cM = rectMask(x, z, -462, -78, -2, 395, 34);
    h = lerp(h, 0, cM * 0.95);
    const fM = rectMask(x, z, 452, 596, 246, 380, 14);
    h = lerp(h, 0.25, fM);
    const aM = rectMask(x, z, 30, 530, 486, 540, 16);
    h = lerp(h, 0.3, aM);
    return h;
  }

  /* ================= Birleşik geometri oluşturucu ================= */
  function Builder() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; }
  Builder.prototype._v = function (x, y, z, nx, ny, nz, u, v, col) {
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.uv.push(u, v); this.col.push(col[0], col[1], col[2]);
    return this.pos.length / 3 - 1;
  };
  // Dörtgen: ref iç noktasına göre yön (sargı) otomatik düzeltilir; uv ve col çağrıya özel dizilerdir.
  Builder.prototype.quad = function (p0, p1, p2, p3, ref, uv, col) {
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
    const bx = p3[0] - p0[0], by = p3[1] - p0[1], bz = p3[2] - p0[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const fx = (p0[0] + p1[0] + p2[0] + p3[0]) * 0.25 - ref[0];
    const fy = (p0[1] + p1[1] + p2[1] + p3[1]) * 0.25 - ref[1];
    const fz = (p0[2] + p1[2] + p2[2] + p3[2]) * 0.25 - ref[2];
    if (nx * fx + ny * fy + nz * fz < 0) {
      const tp = p1; p1 = p3; p3 = tp;
      if (uv) { const tu = uv[1]; uv[1] = uv[3]; uv[3] = tu; }
      nx = -nx; ny = -ny; nz = -nz;
    }
    const u0 = uv ? uv[0] : [0, 0], u1 = uv ? uv[1] : [0, 0], u2 = uv ? uv[2] : [0, 0], u3 = uv ? uv[3] : [0, 0];
    const i0 = this._v(p0[0], p0[1], p0[2], nx, ny, nz, u0[0], u0[1], col);
    this._v(p1[0], p1[1], p1[2], nx, ny, nz, u1[0], u1[1], col);
    this._v(p2[0], p2[1], p2[2], nx, ny, nz, u2[0], u2[1], col);
    this._v(p3[0], p3[1], p3[2], nx, ny, nz, u3[0], u3[1], col);
    this.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  };
  Builder.prototype.tri = function (p0, p1, p2, ref, col, uv) {
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
    const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const fx = (p0[0] + p1[0] + p2[0]) / 3 - ref[0];
    const fy = (p0[1] + p1[1] + p2[1]) / 3 - ref[1];
    const fz = (p0[2] + p1[2] + p2[2]) / 3 - ref[2];
    if (nx * fx + ny * fy + nz * fz < 0) {
      const tp = p1; p1 = p2; p2 = tp;
      if (uv) { const tu = uv[1]; uv[1] = uv[2]; uv[2] = tu; }
      nx = -nx; ny = -ny; nz = -nz;
    }
    const u0 = uv ? uv[0] : [0, 0], u1 = uv ? uv[1] : [0, 0], u2 = uv ? uv[2] : [0, 0];
    const i0 = this._v(p0[0], p0[1], p0[2], nx, ny, nz, u0[0], u0[1], col);
    this._v(p1[0], p1[1], p1[2], nx, ny, nz, u1[0], u1[1], col);
    this._v(p2[0], p2[1], p2[2], nx, ny, nz, u2[0], u2[1], col);
    this.idx.push(i0, i0 + 1, i0 + 2);
  };
  // Eksen hizalı ya da yaw ile döndürülmüş kutu (yüzey renkleri düz)
  Builder.prototype.plainBox = function (cx, cy, cz, sx, sy, sz, yaw, hex, topHex) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const cs = Math.cos(yaw || 0), sn = Math.sin(yaw || 0);
    const P = function (lx, ly, lz) { return [cx + lx * cs + lz * sn, cy + ly, cz - lx * sn + lz * cs]; };
    const c = rgb(hex), ct = rgb(topHex == null ? hex : topHex);
    const ref = [cx, cy, cz];
    const a = P(-hx, -hy, -hz), b = P(hx, -hy, -hz), cc = P(hx, -hy, hz), d = P(-hx, -hy, hz);
    const e = P(-hx, hy, -hz), f = P(hx, hy, -hz), g = P(hx, hy, hz), h = P(-hx, hy, hz);
    this.quad(a, b, f, e, ref, null, c);
    this.quad(b, cc, g, f, ref, null, c);
    this.quad(cc, d, h, g, ref, null, c);
    this.quad(d, a, e, h, ref, null, c);
    this.quad(e, f, g, h, ref, null, ct);
    this.quad(d, cc, b, a, ref, null, c);
  };
  // Cephe dokulu bina kutusu (eksen hizalı). flat=true ise doku yerine düz renk kullanılır (baca/çatı).
  Builder.prototype.facadeBox = function (cx, baseY, cz, sx, sy, sz, hex, tile, flat) {
    const hx = sx / 2, hz = sz / 2, t = tile || 8, y0 = baseY, y1 = baseY + sy;
    const c = rgb(hex);
    const rc = [c[0] * 0.62, c[1] * 0.62, c[2] * 0.66];
    const ref = [cx, baseY + sy * 0.5, cz];
    const p = function (lx, y, lz) { return [cx + lx, y, cz + lz]; };
    if (flat) {
      const uvF = [[0.01, 0.01], [0.02, 0.01], [0.02, 0.02], [0.01, 0.02]];
      const u1 = [[0.01, 0.01], [0.02, 0.01], [0.02, 0.02], [0.01, 0.02]];
      const u2 = [[0.01, 0.01], [0.02, 0.01], [0.02, 0.02], [0.01, 0.02]];
      const u3 = [[0.01, 0.01], [0.02, 0.01], [0.02, 0.02], [0.01, 0.02]];
      const u4 = [[0.01, 0.01], [0.02, 0.01], [0.02, 0.02], [0.01, 0.02]];
      this.quad(p(-hx, y0, -hz), p(hx, y0, -hz), p(hx, y1, -hz), p(-hx, y1, -hz), ref, uvF, c);
      this.quad(p(hx, y0, hz), p(-hx, y0, hz), p(-hx, y1, hz), p(hx, y1, hz), ref, u1, c);
      this.quad(p(hx, y0, -hz), p(hx, y0, hz), p(hx, y1, hz), p(hx, y1, -hz), ref, u2, c);
      this.quad(p(-hx, y0, hz), p(-hx, y0, -hz), p(-hx, y1, -hz), p(-hx, y1, hz), ref, u3, c);
      this.quad(p(-hx, y1, -hz), p(hx, y1, -hz), p(hx, y1, hz), p(-hx, y1, hz), [cx, y1 - 1, cz], u4, rc);
      return;
    }
    const uW = sx / t, uD = sz / t, vH = sy / t;
    this.quad(p(-hx, y0, -hz), p(hx, y0, -hz), p(hx, y1, -hz), p(-hx, y1, -hz), ref, [[0, 0], [uW, 0], [uW, vH], [0, vH]], c);
    this.quad(p(hx, y0, hz), p(-hx, y0, hz), p(-hx, y1, hz), p(hx, y1, hz), ref, [[0, 0], [uD, 0], [uD, vH], [0, vH]], c);
    this.quad(p(hx, y0, -hz), p(hx, y0, hz), p(hx, y1, hz), p(hx, y1, -hz), ref, [[0, 0], [uD, 0], [uD, vH], [0, vH]], c);
    this.quad(p(-hx, y0, hz), p(-hx, y0, -hz), p(-hx, y1, -hz), p(-hx, y1, hz), ref, [[0, 0], [uD, 0], [uD, vH], [0, vH]], c);
    this.quad(p(-hx, y1, -hz), p(hx, y1, -hz), p(hx, y1, hz), p(-hx, y1, hz), [cx, y1 - 1, cz], [[0.01, 0.01], [0.02, 0.01], [0.02, 0.02], [0.01, 0.02]], rc);
  };
  // İki nokta arasında kiriş (kare kesitli)
  Builder.prototype.beam = function (p0, p1, t, hex, hex2) {
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    const ux = dx / len, uy = dy / len, uz = dz / len;
    let ax = 0, ay = 1, az = 0;
    if (Math.abs(uy) > 0.9) { ax = 1; ay = 0; az = 0; }
    let sx = uy * az - uz * ay, sy = uz * ax - ux * az, sz = ux * ay - uy * ax;
    const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
    const tx = uy * sz - uz * sy, ty = uz * sx - ux * sz, tz = ux * sy - uy * sx;
    const h = t / 2;
    const c = rgb(hex), c2 = rgb(hex2 == null ? hex : hex2);
    const mid = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2];
    const corner = function (p, s, tt) { return [p[0] + sx * h * s + tx * h * tt, p[1] + sy * h * s + ty * h * tt, p[2] + sz * h * s + tz * h * tt]; };
    const A = [corner(p0, -1, -1), corner(p0, 1, -1), corner(p1, 1, -1), corner(p1, -1, -1)];
    const B = [corner(p0, 1, -1), corner(p0, 1, 1), corner(p1, 1, 1), corner(p1, 1, -1)];
    const C = [corner(p0, 1, 1), corner(p0, -1, 1), corner(p1, -1, 1), corner(p1, 1, 1)];
    const D = [corner(p0, -1, 1), corner(p0, -1, -1), corner(p1, -1, -1), corner(p1, -1, 1)];
    this.quad(A[0], A[1], A[2], A[3], mid, null, c);
    this.quad(B[0], B[1], B[2], B[3], mid, null, c);
    this.quad(C[0], C[1], C[2], C[3], mid, null, c);
    this.quad(D[0], D[1], D[2], D[3], mid, null, c2);
    this.quad(corner(p0, -1, -1), corner(p0, 1, -1), corner(p0, 1, 1), corner(p0, -1, 1), mid, null, c);
    this.quad(corner(p1, -1, -1), corner(p1, 1, -1), corner(p1, 1, 1), corner(p1, -1, 1), mid, null, c);
  };
  // Dikey silindir / koni (r1 = 0 ise koni)
  Builder.prototype.cylinder = function (cx, baseY, cz, r0, r1, h, segs, hex, capHex) {
    const c = rgb(hex), c2 = rgb(capHex == null ? hex : capHex);
    const ref = [cx, baseY + h * 0.5, cz];
    const topRef = [cx, baseY + h - Math.max(2, h * 0.6), cz];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * r0, z0 = cz + Math.sin(a0) * r0;
      const x1 = cx + Math.cos(a1) * r0, z1 = cz + Math.sin(a1) * r0;
      if (r1 < 1e-3) {
        this.tri([x0, baseY, z0], [x1, baseY, z1], [cx, baseY + h, cz], ref, c);
      } else {
        const x2 = cx + Math.cos(a1) * r1, z2 = cz + Math.sin(a1) * r1;
        const x3 = cx + Math.cos(a0) * r1, z3 = cz + Math.sin(a0) * r1;
        this.quad([x0, baseY, z0], [x1, baseY, z1], [x2, baseY + h, z2], [x3, baseY + h, z3], ref, null, c);
        this.tri([cx, baseY + h, cz], [x3, baseY + h, z3], [x2, baseY + h, z2], topRef, c2);
      }
    }
  };
  // Küre / yumurta; colFn(t) → t=0 üst, t=1 alt renk
  Builder.prototype.sphere = function (cx, cy, cz, rx, ry, rz, lon, lat, colFn) {
    const ref = [cx, cy, cz];
    const pt = function (i, j) {
      const th = (i / lon) * Math.PI * 2, ph = (j / lat) * Math.PI;
      return [cx + Math.cos(th) * Math.sin(ph) * rx, cy + Math.cos(ph) * ry, cz + Math.sin(th) * Math.sin(ph) * rz];
    };
    for (let i = 0; i < lon; i++) {
      for (let j = 0; j < lat; j++) {
        const p00 = pt(i, j), p10 = pt(i + 1, j), p11 = pt(i + 1, j + 1), p01 = pt(i, j + 1);
        const col = colFn((j + 0.5) / lat);
        if (j === 0) this.tri(p00, p11, p01, ref, col);
        else if (j === lat - 1) this.tri(p00, p10, p01, ref, col);
        else this.quad(p00, p10, p11, p01, ref, null, col);
      }
    }
  };
  // Kalabalık dokulu eliptik duvar (stadyum)
  Builder.prototype.crowdEllipse = function (cx, cz, rx, rz, y0, y1, segs, hex) {
    const c = rgb(hex == null ? 0xffffff : hex);
    const ref = [cx, (y0 + y1) / 2, cz];
    let per = 0, prev = null;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const p = [cx + Math.cos(a) * rx, cz + Math.sin(a) * rz];
      if (prev) {
        const dx = p[0] - prev[0], dz = p[1] - prev[1], dl = Math.hypot(dx, dz);
        this.quad([prev[0], y0, prev[1]], [p[0], y0, p[1]], [p[0], y1, p[1]], [prev[0], y1, prev[1]], ref,
          [[per / 14, 0], [(per + dl) / 14, 0], [(per + dl) / 14, 1], [per / 14, 1]], c);
        per += dl;
      }
      prev = p;
    }
  };
  Builder.prototype.geometry = function () {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  };
  Builder.prototype.mesh = function (mat, shadows) {
    const m = new THREE.Mesh(this.geometry(), mat);
    if (shadows !== false) { m.castShadow = true; m.receiveShadow = true; }
    return m;
  };

  /* ================= Prosedürel dokular ================= */
  function facadeTexture() {
    const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'), rnd = U.rng(555);
    x.fillStyle = '#e2e2e2'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 200; i++) {
      x.fillStyle = 'rgba(' + (rnd() > 0.5 ? '255,255,255' : '0,0,0') + ',' + (0.02 + rnd() * 0.05).toFixed(3) + ')';
      x.fillRect(rnd() * S, rnd() * S, 2 + rnd() * 10, 2 + rnd() * 6);
    }
    for (let r = 0; r < 2; r++) {
      for (let q = 0; q < 2; q++) {
        const wx = q * 64 + 14, wy = r * 64 + 13, ww = 36, wh = 36;
        x.fillStyle = '#b9bdc2'; x.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
        const lit = rnd() < 0.2;
        const g = x.createLinearGradient(wx, wy, wx, wy + wh);
        if (lit) { g.addColorStop(0, '#ffe4a8'); g.addColorStop(1, '#f0b25c'); }
        else { g.addColorStop(0, '#62748c'); g.addColorStop(0.55, '#3d4c63'); g.addColorStop(1, '#2b3749'); }
        x.fillStyle = g; x.fillRect(wx, wy, ww, wh);
        x.fillStyle = 'rgba(222,227,234,0.85)';
        x.fillRect(wx + ww / 2 - 1, wy, 2, wh);
        x.fillRect(wx, wy + wh * 0.45, ww, 2);
        x.fillStyle = 'rgba(255,255,255,0.13)';
        x.beginPath(); x.moveTo(wx, wy); x.lineTo(wx + ww * 0.55, wy); x.lineTo(wx, wy + wh * 0.6); x.closePath(); x.fill();
      }
    }
    x.fillStyle = 'rgba(0,0,0,0.10)'; x.fillRect(0, 61, S, 4); x.fillRect(0, S - 3, S, 3);
    const t = new THREE.CanvasTexture(c); t.userData.worldOwned = true;
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(4, NR.maxAniso || 4);
    return t;
  }
  function groundTexture() {
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'), rnd = U.rng(9091);
    x.fillStyle = '#c4c4c4'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 70; i++) {
      const px = rnd() * S, py = rnd() * S, r = 12 + rnd() * 40;
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      const lum = rnd() > 0.5 ? 226 : 150;
      g.addColorStop(0, 'rgba(' + lum + ',' + lum + ',' + lum + ',0.22)');
      g.addColorStop(1, 'rgba(' + lum + ',' + lum + ',' + lum + ',0)');
      x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2);
    }
    for (let i = 0; i < 5200; i++) {
      const v = Math.floor(140 + rnd() * 100);
      x.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + (0.1 + rnd() * 0.16).toFixed(3) + ')';
      x.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2.2, 1 + rnd() * 2.2);
    }
    const t = new THREE.CanvasTexture(c); t.userData.worldOwned = true;
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(4, NR.maxAniso || 4);
    return t;
  }
  function dirtTexture() {
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'), rnd = U.rng(7311);
    x.fillStyle = '#7a5c3a'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 60; i++) {
      const px = rnd() * S, py = rnd() * S, r = 10 + rnd() * 34;
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      const light = rnd() > 0.5;
      g.addColorStop(0, light ? 'rgba(178,146,104,0.24)' : 'rgba(44,30,16,0.28)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2);
    }
    // Tekerlek izleri (boylamasına)
    for (const lx of [78, 178]) {
      const g = x.createLinearGradient(lx - 26, 0, lx + 26, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(30,20,10,0.34)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(lx - 26, 0, 52, S);
    }
    for (let i = 0; i < 4200; i++) {
      const light = rnd() > 0.5;
      x.fillStyle = light ? 'rgba(196,166,120,' + (0.08 + rnd() * 0.2).toFixed(3) + ')' : 'rgba(34,22,10,' + (0.08 + rnd() * 0.22).toFixed(3) + ')';
      const s = 0.8 + rnd() * 2.4;
      x.fillRect(rnd() * S, rnd() * S, s, s);
    }
    // Kenar çizgileri hafif
    x.fillStyle = 'rgba(210,190,150,0.55)'; x.fillRect(8, 0, 5, S); x.fillRect(S - 13, 0, 5, S);
    const t = new THREE.CanvasTexture(c); t.userData.worldOwned = true;
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(4, NR.maxAniso || 4);
    return t;
  }
  function waterTexture() {
    const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'), rnd = U.rng(8123);
    const g = x.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, '#2e7088'); g.addColorStop(0.5, '#3b86a0'); g.addColorStop(1, '#2a6680');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 26; i++) {
      const py = rnd() * S, px = rnd() * S, w = 20 + rnd() * 60;
      x.strokeStyle = rnd() > 0.35 ? 'rgba(150,208,224,' + (0.14 + rnd() * 0.22).toFixed(3) + ')' : 'rgba(18,52,70,' + (0.14 + rnd() * 0.2).toFixed(3) + ')';
      x.lineWidth = 1 + rnd() * 2.2;
      x.beginPath();
      for (let k = 0; k <= 6; k++) {
        const xx = px + (w * k) / 6, yy = py + Math.sin(k * 1.4 + i) * 3;
        if (k === 0) x.moveTo(xx, yy); else x.lineTo(xx, yy);
      }
      x.stroke();
    }
    const t = new THREE.CanvasTexture(c); t.userData.worldOwned = true;
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(4, NR.maxAniso || 4);
    return t;
  }

  /* ================= Açık dünya ================= */
  class OpenWorld {
    constructor(scene, renderer, game) {
      this.scene = scene; this.renderer = renderer; this.game = game;
      this.cell = (HALF * 2) / HG;
      this.colCell = 36; this.cols = new Map();
      this.roads = ROADS.map(sampleRoad);
      this.roadById = {};
      for (let i = 0; i < this.roads.length; i++) this.roadById[this.roads[i].id] = this.roads[i];
      this.roadHash = makeRoadHash(this.roads, 24);
      this.hg = this._buildHeightGrid();
      this._t = 0; this._dummy = new THREE.Object3D();
      this.stars = []; this.traps = []; this.sprints = []; this.sprintGates = [];
      this.active = null; this.boundaryHit = false; this.boundaryCd = 0;
      this.targetMarker = { active: false, x: 0, z: 0, y: 0 };
      this.traffic = [];
      this._anchors = {};
      // ilerleme kaydı
      if (!game.settings.open || typeof game.settings.open !== 'object') game.settings.open = {};
      const pr = game.settings.open;
      if (!Array.isArray(pr.stars)) pr.stars = [];
      if (!pr.traps || typeof pr.traps !== 'object') pr.traps = {};
      if (!pr.sprints || typeof pr.sprints !== 'object') pr.sprints = {};
      this.progress = pr;
      // inşaat
      this._buildLights();
      this._buildSky();
      this._buildRidges();
      this._buildTerrain();
      this._buildWater();
      this._buildRoads();
      this._buildCity();
      this._buildLandmarks();
      this._buildVillage();
      this._buildFarmAirport();
      this._buildBillboards();
      this._buildTrees();
      this._buildLamps();
      this._buildBalloonsClouds();
      this._buildEvents();
      this._buildSpawn();
      this._buildTraffic();
      this._buildMinimapData();
    }

    /* ---------- Yükseklik ızgarası ---------- */
    _buildHeightGrid() {
      const S = HG + 1, cell = (HALF * 2) / HG;
      const g = new Float32Array(S * S);
      for (let j = 0; j < S; j++) {
        for (let i = 0; i < S; i++) {
          g[j * S + i] = baseHeight(-HALF + i * cell, -HALF + j * cell);
        }
      }
      // Yol koridorlarını çevresine yumuşakça düzleştir
      for (let j = 0; j < S; j++) {
        for (let i = 0; i < S; i++) {
          const x = -HALF + i * cell, z = -HALF + j * cell;
          const near = this.roadHash.nearest(x, z, 36);
          if (!near) continue;
          const outer = near.hw + 15;
          if (near.d >= outer) continue;
          const t = 1 - sstep(near.hw + 2.5, outer, near.d);
          g[j * S + i] = lerp(g[j * S + i], baseHeight(near.x, near.z), t);
        }
      }
      return g;
    }

    heightAt(x, z) {
      let fx = (x + HALF) / this.cell, fz = (z + HALF) / this.cell;
      const S = HG + 1, g = this.hg;
      fx = fx < 0 ? 0 : fx > HG ? HG : fx;
      fz = fz < 0 ? 0 : fz > HG ? HG : fz;
      const ix = Math.floor(fx), iz = Math.floor(fz);
      const ix1 = ix < HG ? ix + 1 : HG, iz1 = iz < HG ? iz + 1 : HG;
      const ax = fx - ix, az = fz - iz;
      const h00 = g[iz * S + ix], h10 = g[iz * S + ix1], h01 = g[iz1 * S + ix], h11 = g[iz1 * S + ix1];
      return (h00 * (1 - ax) + h10 * ax) * (1 - az) + (h01 * (1 - ax) + h11 * ax) * az;
    }

    /* ---------- Işık, gökyüzü, sis ---------- */
    _buildLights() {
      this.scene.add(new THREE.HemisphereLight(0xffd9c0, 0x3c4066, 1.1));
      this.scene.add(new THREE.AmbientLight(0x8f9bd0, 0.2));
      const sun = new THREE.DirectionalLight(0xffcf9e, 2.9);
      const mx = NR.shadowSize || 2048;
      sun.castShadow = true;
      sun.shadow.mapSize.set(mx, mx);
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.035;
      const sc = sun.shadow.camera;
      sc.left = -74; sc.right = 74; sc.top = 74; sc.bottom = -74; sc.near = 1; sc.far = 540;
      sc.updateProjectionMatrix();
      this.scene.add(sun);
      this.scene.add(sun.target);
      this.sun = sun;
      this.sunDir = new THREE.Vector3(-0.5, 0.62, -0.6).normalize();
      this.scene.fog = new THREE.Fog(0xf0a07c, 170, 1400);
    }

    updateSun(fx, fz) {
      const d = this.sunDir;
      this.sun.position.set(fx + d.x * 190, d.y * 190, fz + d.z * 190);
      this.sun.target.position.set(fx, this.heightAt(fx, fz), fz);
      this.sun.target.updateMatrixWorld();
    }

    _buildSky() {
      const geo = new THREE.SphereGeometry(3600, 32, 16);
      const mat = new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { uSunDir: { value: new THREE.Vector3(-0.52, 0.10, -0.85).normalize() }, uTime: { value: 0 } },
        vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'uniform vec3 uSunDir; uniform float uTime; varying vec3 vDir;',
          'float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
          'float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }',
          'float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }',
          'void main() {',
          '  vec3 d = normalize(vDir);',
          '  float h = clamp(d.y, -0.2, 1.0);',
          '  vec3 col = mix(vec3(1.0, 0.69, 0.42), vec3(1.0, 0.55, 0.46), smoothstep(0.0, 0.12, h));',
          '  col = mix(col, vec3(0.69, 0.35, 0.55), smoothstep(0.08, 0.3, h));',
          '  col = mix(col, vec3(0.27, 0.22, 0.52), smoothstep(0.25, 0.55, h));',
          '  col = mix(col, vec3(0.06, 0.09, 0.27), smoothstep(0.5, 0.95, h));',
          '  float sd = max(dot(d, normalize(uSunDir)), 0.0);',
          '  col += vec3(1.0, 0.62, 0.34) * (pow(sd, 7.0) * 0.32 + pow(sd, 60.0) * 0.55);',
          '  col += vec3(1.0, 0.9, 0.75) * smoothstep(0.99955, 0.99982, sd);',
          '  if (d.y > 0.02) {',
          '    vec2 uv = d.xz / (d.y + 0.25) * 1.6 + vec2(uTime * 0.004, 0.0);',
          '    float cl = smoothstep(0.52, 0.85, fbm(uv)) * smoothstep(0.02, 0.2, d.y);',
          '    float s12 = pow(sd, 12.0);',
          '    col = mix(col, mix(vec3(0.82, 0.83, 0.86), vec3(1.0, 0.91, 0.79), s12), cl * 0.62);',
          '  }',
          '  gl_FragColor = vec4(col, 1.0);',
          '}'
        ].join('\n')
      });
      const sky = new THREE.Mesh(geo, mat);
      sky.frustumCulled = false;
      sky.renderOrder = -10;
      this.scene.add(sky);
      this.sky = sky;
    }

    _buildRidges() {
      const mk = function (rIn, rOut, rings, baseH, amp, low, high, mid) {
        const segs = 96, cols = rings + 1;
        const pos = [], col = [], idx = [];
        for (let j = 0; j < cols; j++) {
          const t = j / rings, r = lerp(rIn, rOut, t);
          for (let i = 0; i < segs; i++) {
            const a = (i / segs) * Math.PI * 2;
            const x = Math.cos(a) * r, z = Math.sin(a) * r;
            const n = 0.5 + 0.5 * vnoise(x * 0.0035 + 7.1 + r * 0.001, z * 0.0035 + 3.3);
            const n2 = 0.5 + 0.5 * vnoise(x * 0.011 + 1.9, z * 0.011 + 6.3);
            const env = Math.pow(Math.sin(Math.min(1, Math.max(0, t)) * Math.PI), 0.6);
            const y = baseH + env * amp * (0.35 + 0.65 * n) * (0.7 + 0.3 * n2);
            pos.push(x, y, z);
            const hN = Math.min(1, Math.max(0, (y - baseH) / (amp * 0.9)));
            const k = Math.min(1, t * 1.35);
            const c0 = lerp(low[0], mid[0], hN), c1 = lerp(low[1], mid[1], hN), c2 = lerp(low[2], mid[2], hN);
            const h0 = lerp(high[0], mid[0], hN), h1 = lerp(high[1], mid[1], hN), h2 = lerp(high[2], mid[2], hN);
            col.push(lerp(c0, h0, k), lerp(c1, h1, k), lerp(c2, h2, k));
          }
        }
        for (let j = 0; j < rings; j++) {
          for (let i = 0; i < segs; i++) {
            const a = j * segs + i, b = j * segs + (i + 1) % segs, c = a + segs, d = b + segs;
            idx.push(a, b, c, b, d, c);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setIndex(idx);
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
        m.frustumCulled = false;
        return m;
      };
      const hz = rgb(0xd99a86), lo = rgb(0x565c69), hi = rgb(0xc4b3aa), md = rgb(0x6e6a7c);
      this.scene.add(mk(1000, 1700, 4, -30, 150, lo, hi, md));
      this.scene.add(mk(1500, 2800, 4, -60, 320, [hz[0] * 0.72, hz[1] * 0.72, hz[2] * 0.78], [hz[0] * 0.92, hz[1] * 0.83, hz[2] * 0.85], md));
    }

    /* ---------- Arazi ---------- */
    _buildTerrain() {
      const T = 128, S = T + 1, step = (HALF * 2) / T;
      const pos = new Float32Array(S * S * 3), col = new Float32Array(S * S * 3), uv = new Float32Array(S * S * 2);
      const idx = new Uint32Array(T * T * 6);
      for (let j = 0; j < S; j++) {
        for (let i = 0; i < S; i++) {
          const x = -HALF + i * step, z = -HALF + j * step, k = j * S + i;
          let y = this.heightAt(x, z);
          const near = this.roadHash.nearest(x, z, 20);
          if (near && near.d < near.hw + 1.6) y -= 0.35;
          pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
          uv[k * 2] = x / 42; uv[k * 2 + 1] = z / 42;
          const n1 = vnoise(x * 0.02 + 3, z * 0.02 + 8), n2 = vnoise(x * 0.07 + 1, z * 0.07 + 4);
          let r = 0.3 + 0.12 * n1 + 0.04 * n2, g = 0.45 + 0.13 * n1 + 0.05 * n2, b = 0.19 + 0.06 * n1;
          // doğu tepeleri: kuru zeytin tonu
          const eM = sstep(120, 380, x) * (1 - sstep(60, 180, z)) * (1 - sstep(-140, -260, z));
          if (eM > 0) {
            const e = eM * 0.55, v = 0.8 + 0.4 * n2;
            r = lerp(r, 0.5 * v, e); g = lerp(g, 0.46 * v, e); b = lerp(b, 0.27 * v, e);
          }
          // dağ / kaya
          const mR = sstep(7, 34, y) * (0.6 + 0.4 * n1);
          if (mR > 0) {
            const v = 0.85 + 0.3 * n2;
            r = lerp(r, 0.47 * v, mR); g = lerp(g, 0.4 * v, mR); b = lerp(b, 0.31 * v, mR);
          }
          const mH = sstep(40, 64, y);
          if (mH > 0) { r = lerp(r, 0.62, mH); g = lerp(g, 0.58, mH); b = lerp(b, 0.55, mH); }
          // kıyı kumu ve sualtı
          const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
          if (dl < LAKE.sand + 10) {
            const v = 0.9 + 0.12 * n2;
            const sM = 1 - sstep(LAKE.r + 4, LAKE.sand + 4, dl);
            r = lerp(r, 0.8 * v, sM); g = lerp(g, 0.68 * v, sM); b = lerp(b, 0.45 * v, sM);
            if (dl < LAKE.r + 3) {
              const wM = 1 - sstep(LAKE.r - 10, LAKE.r + 3, dl);
              r = lerp(r, 0.16, wM); g = lerp(g, 0.28, wM); b = lerp(b, 0.27, wM);
            }
          }
          col[k * 3] = r; col[k * 3 + 1] = g; col[k * 3 + 2] = b;
        }
      }
      let ii = 0;
      for (let j = 0; j < T; j++) {
        for (let i = 0; i < T; i++) {
          const a = j * S + i, b = a + 1, c = a + S, d = c + 1;
          idx[ii++] = a; idx[ii++] = c; idx[ii++] = b;
          idx[ii++] = b; idx[ii++] = c; idx[ii++] = d;
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      const micro = NR.worldMicroMaps ? NR.worldMicroMaps() : null;
      const mat = new THREE.MeshStandardMaterial({ map: groundTexture(), vertexColors: true, roughness: 1, metalness: 0 });
      if (micro) {
        mat.normalMap = micro.normal; mat.normalScale.set(0.55, 0.55);
        mat.roughnessMap = micro.rough; mat.metalness = 0.0;
      }
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      mesh.name = 'ow-terrain';
      this.scene.add(mesh);
    }

    _buildWater() {
      const tex = waterTexture();
      tex.repeat.set(6, 6);
      const geo = new THREE.CircleGeometry(138, 40);
      const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, opacity: 0.88, roughness: 0.07, metalness: 0.42, envMapIntensity: 1.35 });
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(LAKE.x, LAKE.waterY, LAKE.z);
      m.renderOrder = 1;
      this.scene.add(m);
      this.waterY = LAKE.waterY;
      this._waterTex = tex;
    }

    /* ---------- Yol şeritleri ---------- */
    _buildRoads() {
      const buckets = [{ pos: [], uv: [], idx: [] }, { pos: [], uv: [], idx: [] }];
      const texMeters = [14, 8];
      for (let ri = 0; ri < this.roads.length; ri++) {
        const rd = this.roads[ri], B = buckets[rd.surf], vM = texMeters[rd.surf];
        const base = B.pos.length / 3;
        const off = 0.07 + (ri % 5) * 0.004;
        for (let i = 0; i <= rd.n; i++) {
          const x = rd.xs[i], z = rd.zs[i], rx = -rd.tzs[i], rz = rd.txs[i], hw = rd.hw;
          const lx = x - rx * hw, lz = z - rz * hw, rxx = x + rx * hw, rzx = z + rz * hw;
          B.pos.push(lx, this.heightAt(lx, lz) + off, lz, rxx, this.heightAt(rxx, rzx) + off, rzx);
          const v = (i * rd.segLen) / vM;
          B.uv.push(0, v, 1, v);
        }
        for (let i = 0; i < rd.n; i++) {
          const a = base + i * 2, b = a + 1, c = a + 2, d = a + 3;
          B.idx.push(a, b, c, b, d, c);
        }
      }
      for (let s = 0; s < 2; s++) {
        const B = buckets[s];
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2));
        geo.setIndex(B.idx);
        geo.computeVertexNormals();
        geo.computeBoundingSphere();
        let mat;
        if (s === 0) {
          const tex = NR.Tex.asphalt();
          tex.anisotropy = Math.min(8, NR.maxAniso || 4);
          mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 1.0, roughnessMap: NR.Tex.roadRough(), metalness: 0.05, envMapIntensity: 1.25 });
        } else {
          mat = new THREE.MeshStandardMaterial({ map: dirtTexture(), roughness: 0.95, metalness: 0 });
        }
        const mesh = new THREE.Mesh(geo, mat);
        mesh.receiveShadow = true;
        mesh.name = s === 0 ? 'ow-road-asphalt' : 'ow-road-dirt';
        this.scene.add(mesh);
      }
    }

    _snap(x, z, maxD) {
      return this.roadHash.nearest(x, z, maxD || 30);
    }

    /* ---------- Şehir ---------- */
    _buildCity() {
      this._bf = new Builder(); this._bs = new Builder(); this._be = new Builder();
      this._extraTrees = [];
      const rnd = U.rng(7041);
      const pal = [0xd9d2c4, 0xc7b8a1, 0xb9c2cc, 0xe3d9cc, 0xc98f6e, 0x9fb0c2, 0xd8c0a8, 0xb4a596, 0x8fa0b5, 0xe0d2b8];
      for (let ci = 0; ci < 4; ci++) {
        for (let cj = 0; cj < 3; cj++) {
          if (ci === 0 && cj === 2) { this._buildStadium(-367.5, 282.5); continue; }
          if (ci === 1 && cj === 1) { this._buildPark(-292.5, 187.5); continue; }
          const x0 = CITY_X[ci] + 10, x1 = CITY_X[ci + 1] - 10;
          const z0 = CITY_Z[cj] + 10, z1 = CITY_Z[cj + 1] - 10;
          const sw = (x1 - x0) / 2, sd = (z1 - z0) / 2;
          const tallF = ci === 2 ? 1 : ci === 3 ? 0.72 : ci === 1 ? 0.5 : 0.42;
          for (let a = 0; a < 2; a++) {
            for (let b = 0; b < 2; b++) {
              const cx = x0 + sw * (a + 0.5) + (rnd() - 0.5) * 3;
              const cz = z0 + sd * (b + 0.5) + (rnd() - 0.5) * 3;
              const w = 19 + rnd() * 4, d = 24 + rnd() * 8;
              const h = Math.round(8 + tallF * 34 * (0.75 + rnd() * 0.5));
              const hex = pal[Math.floor(rnd() * pal.length)];
              this._bf.facadeBox(cx, 0, cz, w, h, d, hex, 8, false); (this._det || (this._det = [])).push([cx, 0, cz, w, h, d]);
              if (h > 15 && rnd() < 0.7) this._bf.facadeBox(cx, h, cz, w * 0.45, 1.3, d * 0.45, 0x6a707a, 8, true);
              this.addBox(cx, cz, w / 2 + 0.3, d / 2 + 0.3, 0);
            }
          }
        }
      }
    }

    _buildStadium(cx, cz) {
      if (!this._bc) this._bc = new Builder();
      this._bc.crowdEllipse(cx, cz, 26, 35, 0, 11.5, 22, 0xffffff);
      const pitch = new THREE.Mesh(new THREE.CircleGeometry(1, 22), new THREE.MeshStandardMaterial({ color: 0x3f7c36, roughness: 1 }));
      pitch.rotation.x = -Math.PI / 2;
      pitch.scale.set(20, 28, 1);
      pitch.position.set(cx, 0.3, cz);
      this.scene.add(pitch);
      for (const s of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const px = cx + s[0] * 21, pz = cz + s[1] * 28;
        this._bs.beam([px, 0, pz], [px, 24, pz], 0.6, 0x8d949e);
        this._bs.plainBox(px, 24.6, pz, 4.2, 1.5, 0.9, Math.atan2(-s[0] * 21, -s[1] * 28), 0x39404c, 0x2c323c);
        this._be.plainBox(px - s[0] * 0.35, 24.1, pz - s[1] * 0.35, 3.2, 0.5, 0.3, 0, 0xfff2c8);
        this.addCircle(px, pz, 0.7);
      }
      this.addBox(cx, cz, 25, 24, 0);
      this.addBox(cx, cz - 29, 19, 7, 0);
      this.addBox(cx, cz + 29, 19, 7, 0);
    }

    _buildPark(cx, cz) {
      const fx = cx - 14, fz = cz;
      this._bs.cylinder(fx, 0.02, fz, 3.4, 3.6, 0.8, 10, 0xcfd4da, 0x9fb8c8);
      this._bs.cylinder(fx, 0.8, fz, 0.7, 0.45, 2.2, 8, 0xd8dde4, 0xaeb8c4);
      this.addCircle(fx, fz, 3.8);
      const wx = cx + 9, wz = cz;
      this._anchors.park = [wx, wz];
      this._bs.beam([wx - 8, 0, wz], [wx - 1.0, 14.8, wz], 0.7, 0xc9ced6);
      this._bs.beam([wx + 8, 0, wz], [wx + 1.0, 14.8, wz], 0.7, 0xc9ced6);
      this._bs.beam([wx - 4.6, 7.4, wz], [wx + 4.6, 7.4, wz], 0.5, 0xb9bfc8);
      this.addBox(wx, wz, 9, 2.6, 0);
      const B = new Builder();
      B.sphere(0, 0, 0, 1.15, 1.15, 1.15, 6, 3, function () { return [0.92, 0.9, 0.85]; });
      const cols = [0xff6a3c, 0xffd23c, 0x4dc3ff, 0x7de06c];
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4, ca = Math.cos(a), sa = Math.sin(a);
        B.beam([0, 0, 0], [ca * 12.6, sa * 12.6, 0], 0.24, 0xd8dde4);
        B.plainBox(ca * 12.6, sa * 12.6, 0, 2.0, 2.0, 1.8, 0, cols[k % 4]);
      }
      const wm = B.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15 }));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(12.6, 0.28, 6, 28), new THREE.MeshStandardMaterial({ color: 0xf2ede4, roughness: 0.5, metalness: 0.2 }));
      ring.castShadow = true;
      const wheel = new THREE.Group();
      wheel.add(wm); wheel.add(ring);
      wheel.position.set(wx, 15.2, wz);
      this.scene.add(wheel);
      this._wheel = wheel;
      const rnd = U.rng(4422);
      for (let i = 0; i < 12; i++) {
        const tx = cx - 24 + rnd() * 48, tz = cz - 33 + rnd() * 66;
        if (Math.hypot(tx - wx, tz - wz) < 16 || Math.hypot(tx - fx, tz - fz) < 6.5) continue;
        this._extraTrees.push([tx, tz, rnd() < 0.25 ? 1 : 0]);
      }
    }

    /* ---------- Önemli noktalar ---------- */
    _buildLandmarks() {
      // Gözlem kulesi (dağ manzarası)
      const nv = this._snap(-140, -410, 40);
      if (nv) {
        let rx = -nv.tz, rz = nv.tx, tx = nv.x + rx * 12, tz = nv.z + rz * 12;
        const chk = this._snap(tx, tz, 14);
        if (chk && chk.d < chk.hw + 3) { tx = nv.x - rx * 12; tz = nv.z - rz * 12; }
        const gy = this.heightAt(tx, tz);
        this._bs.cylinder(tx, gy - 1.5, tz, 3.4, 2.3, 32.5, 10, 0xd7dbe0, 0xbfc5cc);
        this._bs.cylinder(tx, gy + 28.6, tz, 3.2, 5.4, 2.2, 10, 0x9aa5b4, 0xe4e8ee);
        this._bs.cylinder(tx, gy + 30.8, tz, 5.4, 5.4, 0.5, 10, 0xe4e8ee);
        this._bs.cylinder(tx, gy + 31.3, tz, 5.0, 0.5, 3.4, 10, 0xc95b3c);
        this._bs.cylinder(tx, gy + 34.5, tz, 0.2, 0.12, 9, 5, 0xcfd4da);
        this.addCircle(tx, tz, 4.2);
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3b30, toneMapped: false, transparent: true }));
        beacon.position.set(tx, gy + 43.8, tz);
        this.scene.add(beacon);
        this._beacon = beacon;
        this._anchors.viewpoint = [tx, tz];
      }
      // Deniz feneri (göl kıyısı)
      const lx = LAKE.x + Math.cos(0.84) * 143, lz = LAKE.z + Math.sin(0.84) * 143;
      const lgy = this.heightAt(lx, lz);
      this._bs.cylinder(lx, lgy - 1, lz, 2.7, 2.3, 4.6, 10, 0xe8e6e0);
      this._bs.cylinder(lx, lgy + 3.6, lz, 2.25, 2.05, 3.0, 10, 0xc0392b);
      this._bs.cylinder(lx, lgy + 6.6, lz, 2.05, 1.85, 3.0, 10, 0xe8e6e0);
      this._bs.cylinder(lx, lgy + 9.6, lz, 1.85, 1.65, 3.0, 10, 0xc0392b);
      this._bs.cylinder(lx, lgy + 12.6, lz, 1.65, 1.45, 3.0, 10, 0xe8e6e0);
      this._bs.cylinder(lx, lgy + 15.6, lz, 2.4, 2.4, 0.45, 10, 0x3a4048);
      this._bs.cylinder(lx, lgy + 16.05, lz, 1.3, 1.3, 0.4, 8, 0x3a4048);
      this._be.cylinder(lx, lgy + 16.45, lz, 1.05, 1.05, 1.9, 8, 0xfff0b8, 0xfff0b8);
      this._bs.cylinder(lx, lgy + 18.35, lz, 1.5, 0.15, 1.7, 8, 0xc0392b);
      this.addCircle(lx, lz, 3.0);
      this._anchors.lighthouse = [lx, lz];
      // Yel değirmenleri
      const mills = [[-380, -290], [300, -300], [500, -330], [-540, -300]];
      this._millBlades = [];
      for (let mi = 0; mi < mills.length; mi++) {
        const mx = mills[mi][0], mz = mills[mi][1];
        const near = this._snap(mx, mz, 30);
        if (near && near.d < near.hw + 8) continue;
        const gy = this.heightAt(mx, mz);
        this._bs.cylinder(mx, gy - 1.5, mz, 2.0, 1.05, 11.6, 8, 0xe8dfcc, 0xcfc4ae);
        this._bs.cylinder(mx, gy + 10.1, mz, 1.35, 0.2, 1.9, 8, 0x8a4a3a);
        this.addCircle(mx, mz, 2.4);
        const grp = new THREE.Group();
        grp.position.set(mx, gy + 10.6, mz);
        grp.rotation.y = Math.atan2(-mx, -mz);
        const B = new Builder();
        B.sphere(0, 0, 0.25, 0.55, 0.55, 0.5, 6, 3, function () { return [0.3, 0.25, 0.22]; });
        for (let k = 0; k < 4; k++) {
          const a = k * Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a);
          B.beam([0, 0, 0.4], [ca * 6.6, sa * 6.6, 0.4], 0.22, 0x8a7a66);
          const nx = -sa, ny = ca;
          const p0 = [ca * 1.4 + nx * 0.35, sa * 1.4 + ny * 0.35, 0.55], p1 = [ca * 6.2 + nx * 0.35, sa * 6.2 + ny * 0.35, 0.55];
          const p2 = [ca * 6.2 + nx * 1.35, sa * 6.2 + ny * 1.35, 0.55], p3 = [ca * 1.8 + nx * 1.35, sa * 1.8 + ny * 1.35, 0.55];
          B.quad(p0, p1, p2, p3, [0, 0, -1], null, [0.93, 0.88, 0.8]);
          B.quad(p0, p1, p2, p3, [0, 0, 3], null, [0.78, 0.72, 0.64]);
        }
        const bm = B.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
        grp.add(bm);
        this.scene.add(grp);
        this._millBlades.push(bm);
      }
      // Benzin istasyonu (bulvar)
      const st = this._snap(165, 92, 30);
      if (st) {
        const rx = -st.tz, rz = st.tx, gx = st.x + rx * 15, gz = st.z + rz * 15;
        const gy = this.heightAt(gx, gz), yaw = Math.atan2(-st.tx, -st.tz);
        const cs = Math.cos(yaw), sn = Math.sin(yaw);
        const L = function (lx, lz) { return [gx + lx * cs + lz * sn, gz - lx * sn + lz * cs]; };
        this._bs.plainBox(gx, gy + 5.3, gz, 14, 0.55, 8.5, yaw, 0xe9ecef, 0xd8dde2);
        for (const o of [[-5, -3], [5, -3], [-5, 3], [5, 3]]) {
          const q = L(o[0], o[1]);
          this._bs.plainBox(q[0], gy + 2.5, q[1], 0.45, 5, 0.45, yaw, 0xd0d5da, 0xbfc4ca);
          this.addCircle(q[0], q[1], 0.55);
        }
        // market binası
        const sh = L(0, -7.2);
        this._bs.plainBox(sh[0], gy + 1.9, sh[1], 11, 3.8, 5.6, yaw, 0xdfe3e6, 0xc7ccd2);
        this._bs.plainBox(sh[0], gy + 3.95, sh[1], 11.4, 0.35, 6.0, yaw, 0xc0392b, 0xc0392b);
        const d0 = L(-2.4, -4.28), d1 = L(2.4, -4.28);
        this._bs.quad(
          [d0[0], gy + 0.05, d0[1]], [d1[0], gy + 0.05, d1[1]],
          [d1[0], gy + 2.6, d1[1]], [d0[0], gy + 2.6, d0[1]],
          [sh[0], gy + 1.5, sh[1]], null, rgb(0x33404e));
        this.addBox(sh[0], sh[1], 5.7, 3.0, yaw);
        // pompalar
        for (const o of [[-3.2, 0], [3.2, 0]]) {
          const q = L(o[0], o[1]);
          this._bs.plainBox(q[0], gy + 0.75, q[1], 0.9, 1.5, 0.6, yaw, 0xc0392b, 0xe0e4e8);
          this.addCircle(q[0], q[1], 0.6);
        }
        this._anchors.station = [gx, gz, gy];
        // tabela direği
        const sg = L(8.2, 6.5);
        this._bs.beam([sg[0], gy, sg[1]], [sg[0], gy + 6.2, sg[1]], 0.35, 0x414954);
        this._bs.plainBox(sg[0], gy + 6.4, sg[1], 4.6, 2.0, 0.3, yaw, 0x1e3350, 0x162844);
        this.addCircle(sg[0], sg[1], 0.45);
        this._anchors.signStation = sg;
      }
    }

    /* ---------- Dağ köyü ---------- */
    _buildVillage() {
      const rd = this.roadById.mountain, rnd = U.rng(812);
      const pal = [0xe6d6b8, 0xd9b98f, 0xc9d2d8, 0xe8e0d0, 0xd8c2a0];
      const roofPal = [0x8a4a3a, 0x5a5f6a, 0x7a3f30, 0x4f5868];
      const step = Math.max(1, Math.round(24 / rd.segLen));
      let k = 0;
      for (let i = 6; i < rd.n * 0.24 && k < 14; i += step, k++) {
        const side = (k % 2 === 0) ? -1 : 1;
        const off = rd.hw + 8.5 + rnd() * 3;
        const x = rd.xs[i] - rd.tzs[i] * side * off, z = rd.zs[i] + rd.txs[i] * side * off;
        const near = this._snap(x, z, 20);
        if (near && near.d < near.hw + 6) continue;
        const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
        if (dl < LAKE.sand + 6) continue;
        const gy = this.heightAt(x, z);
        const w = 7.5 + rnd() * 2, d = 6 + rnd() * 1.6, h = 4.4 + rnd() * 1.6;
        const hex = pal[Math.floor(rnd() * pal.length)], rh = roofPal[Math.floor(rnd() * roofPal.length)];
        this._bf.facadeBox(x, gy - 1.4, z, w, h + 1.4, d, hex, 8, false); (this._det || (this._det = [])).push([x, gy, z, w, h, d]);
        const top = gy + h, ry = top + 2.1, rc = rgb(rh);
        this._bs.quad([x - w / 2 - 0.4, top, z - d / 2 - 0.4], [x + w / 2 + 0.4, top, z - d / 2 - 0.4], [x + w / 2 + 0.4, ry, z], [x - w / 2 - 0.4, ry, z], [x, top - 1, z], null, rc);
        this._bs.quad([x + w / 2 + 0.4, top, z + d / 2 + 0.4], [x - w / 2 - 0.4, top, z + d / 2 + 0.4], [x - w / 2 - 0.4, ry, z], [x + w / 2 + 0.4, ry, z], [x, top - 1, z], null, rc);
        this._bs.tri([x - w / 2, top, z - d / 2], [x - w / 2, top, z + d / 2], [x - w / 2, ry, z], [x + 1, top, z], rc);
        this._bs.tri([x + w / 2, top, z + d / 2], [x + w / 2, top, z - d / 2], [x + w / 2, ry, z], [x - 1, top, z], rc);
        this.addBox(x, z, w / 2 + 0.3, d / 2 + 0.3, 0);
      }
    }

    /* ---------- Çiftlik ve havaalanı ---------- */
    _buildFarmAirport() {
      const fields = [
        [455, 518, 252, 308, 0xb99a3e], [524, 588, 252, 308, 0x6f9a3c],
        [455, 518, 320, 374, 0x6e5334], [524, 588, 320, 374, 0xc9a94a]
      ];
      for (const f of fields) {
        const c = rgb(f[4]);
        this._bs.quad([f[0], 0.34, f[2]], [f[1], 0.34, f[2]], [f[1], 0.34, f[3]], [f[0], 0.34, f[3]], [0.5 * (f[0] + f[1]), 0, 0.5 * (f[2] + f[3])], null, c);
      }
      const barns = [[521, 314, 18, 7.5, 11], [462, 313, 12, 5.5, 8], [530, 398, 15, 6.5, 10]];
      for (const b of barns) {
        const x = b[0], z = b[1], w = b[2], h = b[3], d = b[4];
        const gy = this.heightAt(x, z), hex = 0x9c3a2e;
        this._bf.facadeBox(x, gy - 0.8, z, w, h + 0.8, d, hex, 8, true); (this._det || (this._det = [])).push([x, gy, z, w, h, d]);
        const top = gy + h, ry = top + 3.0, rc = rgb(0x4b4f58);
        this._bs.quad([x - w / 2 - 0.5, top, z - d / 2 - 0.5], [x + w / 2 + 0.5, top, z - d / 2 - 0.5], [x + w / 2 + 0.5, ry, z], [x - w / 2 - 0.5, ry, z], [x, top - 1, z], null, rc);
        this._bs.quad([x + w / 2 + 0.5, top, z + d / 2 + 0.5], [x - w / 2 - 0.5, top, z + d / 2 + 0.5], [x - w / 2 - 0.5, ry, z], [x + w / 2 + 0.5, ry, z], [x, top - 1, z], null, rc);
        this._bs.tri([x - w / 2, top, z - d / 2], [x - w / 2, top, z + d / 2], [x - w / 2, ry, z], [x + 1, top, z], rc);
        this._bs.tri([x + w / 2, top, z + d / 2], [x + w / 2, top, z - d / 2], [x + w / 2, ry, z], [x - 1, top, z], rc);
        this.addBox(x, z, w / 2 + 0.3, d / 2 + 0.3, 0);
      }
      const rnd = U.rng(5151);
      for (let i = 0; i < 8; i++) {
        const x = 456 + rnd() * 52, z = 379 + rnd() * 9;
        const y = this.heightAt(x, z);
        this._bs.cylinder(x, y - 0.1, z, 1.15, 1.15, 1.5, 8, 0xd8b24a, 0xc9a23c);
        this.addCircle(x, z, 1.3);
      }
      this._anchors.farm = [500, 330];
      // hangarlar
      const hangars = [[120, 483], [172, 483], [420, 483]];
      for (const hp of hangars) {
        const x = hp[0], z = hp[1];
        this._bs.plainBox(x, 0.3 + 3.7, z, 24, 7.4, 17, 0, 0xb8bcc2, 0x9aa0a8);
        this._bs.quad([x - 9, 0.3, z + 8.62], [x + 9, 0.3, z + 8.62], [x + 9, 0.3 + 5.8, z + 8.62], [x - 9, 0.3 + 5.8, z + 8.62], [x, 3, z + 4], null, rgb(0x2f3742));
        this.addBox(x, z, 12.3, 8.8, 0);
      }
      // park halindeki uçak
      const px = 362, pz = 515, py = 0.3;
      this._bs.plainBox(px, py + 1.5, pz, 8.2, 1.7, 1.8, 0, 0xf2f3f5, 0xe6e8ec);
      this._bs.plainBox(px - 0.4, py + 1.5, pz, 11.5, 0.22, 1.5, 0, 0xf2f3f5, 0xf2f3f5);
      this._bs.plainBox(px + 3.6, py + 2.6, pz, 1.5, 1.8, 0.2, 0, 0xe5533c, 0xe5533c);
      this._bs.plainBox(px - 4.2, py + 1.5, pz, 1.0, 1.1, 1.0, 0, 0x2a3442, 0x2a3442);
      this.addBox(px, pz, 5.6, 1.4, 0);
      // rüzgar gülü
      this._bs.beam([92, 0.3, 484], [92, 6.5, 484], 0.16, 0xcfd4da);
      this._bs.beam([92, 6.3, 484], [95.2, 6.1, 484.8], 0.55, 0xff7a2b);
      this.addCircle(92, 484, 0.4);
    }

    /* ---------- Reklam panoları ---------- */
    _buildBillboards() {
      const defs = [
        ['ring', 0.08, 1, '#101d3a', '#2c1547', '#ff8a2b', 'NİTRO', 'AÇIK DÜNYA', '#ffffff'],
        ['ring', 0.27, -1, '#0d2b3a', '#10233d', '#35e0d0', 'GÖL TURU', 'DOĞU ÇIKIŞI', '#ffffff'],
        ['ring', 0.44, 1, '#3a1020', '#1a1030', '#ffcc33', 'DAĞ YOLU', 'VİRAJLARA HAZIR OL', '#ffffff'],
        ['ring', 0.63, -1, '#12203f', '#0c2c2c', '#ff6a3c', 'TOPRAK RALLİ', 'KUZEY BATI', '#ffffff'],
        ['ring', 0.82, 1, '#2a1440', '#101d3a', '#7de06c', 'NİTRO', 'ÇEVRE YOLU', '#ffffff'],
        ['boul', 0.32, -1, '#0f2740', '#301a3a', '#ffb347', 'GÜN BATIMI FM', '97.5 • CANLI', '#ffffff'],
        ['boul', 0.8, 1, '#10233d', '#2a1440', '#4dc3ff', 'HAVAALANI', 'DÜZ BİR PİST SENİ BEKLİYOR', '#ffffff'],
        ['lake', 0.52, 1, '#0c2c3a', '#12203f', '#35e0d0', 'GÖL TURU', 'SPRINT • 60 SN', '#ffffff'],
        ['dirt', 0.14, -1, '#2e1a0c', '#1a1024', '#f2c230', 'VADİ RALLİ', 'TOZLU AMA HIZLI', '#ffffff'],
        ['strip', 0.2, 1, '#101d3a', '#1f2a44', '#ff8a2b', 'NİTRO HAVAALANI', 'HIZ TUZAĞI • 400 M', '#ffffff']
      ];
      for (let i = 0; i < defs.length; i++) {
        const d = defs[i], rd = this.roadById[d[0]];
        if (!rd) continue;
        const s = roadAt(rd, d[1]);
        const rx = -s.tz, rz = s.tx, off = rd.hw + 5.4;
        const px = s.x + rx * d[2] * off, pz = s.z + rz * d[2] * off;
        const gy = this.heightAt(px, pz);
        const th = Math.atan2(-s.tx, -s.tz);
        const cy = gy + 7.2;
        this._bs.beam([px - rx * 3.8, gy - 0.6, pz - rz * 3.8], [px - rx * 3.8, cy + 1.5, pz - rz * 3.8], 0.42, 0x414954);
        this._bs.beam([px + rx * 3.8, gy - 0.6, pz + rz * 3.8], [px + rx * 3.8, cy + 1.5, pz + rz * 3.8], 0.42, 0x414954);
        this._bs.plainBox(px, cy, pz, 12.3, 4.8, 0.35, th, 0x2b3038, 0x3a4048);
        const tex = NR.Tex.billboard({ bg1: d[3], bg2: d[4], accent: d[5], title: d[6], sub: d[7], fg: d[8] }); tex.userData.worldOwned = true;
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(12, 4.5), new THREE.MeshBasicMaterial({ map: tex }));
        plane.position.set(px - s.tx * 0.21, cy, pz - s.tz * 0.21);
        plane.rotation.y = th;
        this.scene.add(plane);
        this.addBox(px, pz, 6.1, 0.7, th);
      }
    }

    /* ---------- Ağaçlar ---------- */
    _buildTrees() {
      const geoBroad = (function () {
        const B = new Builder();
        B.cylinder(0, -0.3, 0, 0.26, 0.2, 2.6, 5, 0x6b4a2e, 0x6b4a2e);
        B.sphere(0, 4.2, 0, 2.35, 2.1, 2.35, 6, 4, function (t) { const v = 0.62 + 0.38 * (1 - t); return [0.28 * v + 0.05, 0.5 * v + 0.06, 0.2 * v]; });
        B.sphere(1.1, 3.4, 0.6, 1.3, 1.15, 1.3, 5, 3, function (t) { const v = 0.6 + 0.4 * (1 - t); return [0.26 * v + 0.04, 0.47 * v + 0.05, 0.19 * v]; });
        return B.geometry();
      })();
      const geoPine = (function () {
        const B = new Builder();
        B.cylinder(0, -0.3, 0, 0.24, 0.18, 2.2, 4, 0x5c3f27, 0x5c3f27);
        B.cylinder(0, 1.7, 0, 2.0, 0.05, 4.0, 6, 0x2e5a34, 0x2e5a34);
        B.cylinder(0, 4.6, 0, 1.45, 0.05, 3.6, 6, 0x35653b, 0x35653b);
        return B.geometry();
      })();
      const cellsBroad = [[], [], [], [], [], [], [], [], []];
      const cellsPine = [[], [], [], [], [], [], [], [], []];
      const add = (x, z, pine, s, tint) => {
        const y = this.heightAt(x, z);
        const cx = U.clamp(Math.floor((x + HALF) / 600), 0, 2), cz = U.clamp(Math.floor((z + HALF) / 600), 0, 2);
        (pine ? cellsPine : cellsBroad)[cz * 3 + cx].push([x, y, z, s, tint]);
        this.addCircle(x, z, 0.6);
      };
      const ok = (x, z, margin) => {
        if (Math.abs(x) > 880 || Math.abs(z) > 880) return false;
        if (rectMask(x, z, -425, -88, 24, 350, 5) > 0.05) return false;
        if (rectMask(x, z, 445, 603, 240, 386, 3) > 0.05) return false;
        if (rectMask(x, z, 24, 536, 480, 546, 3) > 0.05) return false;
        const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
        if (dl < LAKE.sand + 6) return false;
        const near = this._snap(x, z, 30);
        if (near && near.d < near.hw + margin) return false;
        return true;
      };
      const dens = (x, z) => {
        let p = 0.22;
        if (z < -80 && z > -520 && x > -540 && x < 560) p = z > -300 ? 0.85 : 0.45;
        else if (x > 250 && z > -340 && z < 120) p = 0.7;
        else if (Math.hypot(x - LAKE.x, z - LAKE.z) < 280) p = 0.4;
        else if (Math.abs(x) > 560 || Math.abs(z) > 520) p = 0.5;
        return p;
      };
      const rnd = U.rng(1207);
      let placed = 0, tries = 0;
      while (placed < 1500 && tries < 30000) {
        tries++;
        const x = (rnd() * 2 - 1) * 885, z = (rnd() * 2 - 1) * 885;
        if (rnd() > dens(x, z)) continue;
        if (!ok(x, z, 5.0)) continue;
        const y = this.heightAt(x, z);
        if (y > 46) continue;
        const pine = (z < -140 || y > 9) ? rnd() < 0.8 : rnd() < 0.22;
        add(x, z, pine, 0.75 + rnd() * 0.75, 0.82 + rnd() * 0.36);
        placed++;
      }
      // Yol kenarı ağaçları
      const roadIds = ['boul', 'lake', 'mountain', 'dirt', 'city-west', 'city-south', 'strip', 'dirt-lake'];
      for (const id of roadIds) {
        const rd = this.roadById[id];
        for (let i = 0; i < rd.n; i += 5) {
          if (rnd() > 0.6) continue;
          const side = rnd() < 0.5 ? 1 : -1;
          const off = rd.hw + 5 + rnd() * 9;
          const x = rd.xs[i] - rd.tzs[i] * side * off, z = rd.zs[i] + rd.txs[i] * side * off;
          if (!ok(x, z, 4.5)) continue;
          const y = this.heightAt(x, z);
          if (y > 46) continue;
          add(x, z, (z < -140 || y > 9) ? rnd() < 0.8 : rnd() < 0.3, 0.7 + rnd() * 0.7, 0.82 + rnd() * 0.36);
        }
      }
      // Park ağaçları
      for (const e of this._extraTrees) add(e[0], e[1], e[2] === 1, 0.8 + rnd() * 0.4, 0.9 + rnd() * 0.2);
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
      NR.Props.windMaterial(mat);
      const mk = (geo, list) => {
        if (!list.length) return;
        const m = new THREE.InstancedMesh(geo, mat, list.length);
        const d = this._dummy;
        for (let i = 0; i < list.length; i++) {
          const e = list[i];
          d.position.set(e[0], e[1] - 0.05, e[2]);
          d.rotation.set(0, (i * 2.399) % 6.283, 0);
          d.scale.set(e[3], e[3] * (0.9 + (i % 5) * 0.05), e[3]);
          d.updateMatrix();
          m.setMatrixAt(i, d.matrix);
          const t = e[4];
          m.setColorAt(i, new THREE.Color(t * 0.95, t, t * 0.9));
        }
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
        m.castShadow = true; m.receiveShadow = true;
        m.userData.oldTree = { pine: geo === geoPine, list: list };
        m.computeBoundingSphere();
        this.scene.add(m);
      };
      for (const l of cellsBroad) mk(geoBroad, l);
      for (const l of cellsPine) mk(geoPine, l);
    }

    /* ---------- Sokak lambaları ---------- */
    _buildLamps() {
      const B = new Builder();
      B.cylinder(0, 0, 0, 0.12, 0.08, 7.4, 5, 0x3b424c, 0x2a3038);
      B.beam([0, 7.25, 0], [1.9, 7.6, 0], 0.15, 0x3b424c);
      B.plainBox(1.95, 7.56, 0, 0.66, 0.14, 0.3, 0, 0x23272e);
      const poleGeo = B.geometry();
      const headGeo = new THREE.BoxGeometry(0.5, 0.14, 0.26);
      headGeo.translate(1.95, 7.44, 0);
      const mats = [];
      const d = this._dummy;
      const place = (x, z, yaw) => {
        d.position.set(x, this.heightAt(x, z) - 0.04, z);
        d.rotation.set(0, yaw, 0); d.scale.set(1, 1, 1); d.updateMatrix();
        mats.push(d.matrix.clone());
        this.addCircle(x, z, 0.32);
      };
      const addRoad = (id, spacing) => {
        const rd = this.roadById[id];
        if (!rd) return;
        const step = Math.max(1, Math.round(spacing / rd.segLen));
        const lim = rd.closed ? rd.n - 1 : rd.n;
        let k = 0;
        for (let i = 2; i < lim; i += step, k++) {
          const side = (k % 2 === 0) ? 1 : -1;
          const rx = -rd.tzs[i], rz = rd.txs[i], off = rd.hw + 1.4;
          const x = rd.xs[i] + rx * side * off, z = rd.zs[i] + rz * side * off;
          place(x, z, Math.atan2(side * rz, -side * rx));
        }
      };
      for (const id of ['cv0', 'cv1', 'cv2', 'cv3', 'cv4', 'ch0', 'ch1', 'ch2', 'ch3']) addRoad(id, 42);
      addRoad('ring', 62); addRoad('boul', 55); addRoad('lake', 70); addRoad('mountain', 78);
      addRoad('strip', 42); addRoad('city-west', 60); addRoad('city-south', 60);
      if (!mats.length) return;
      const im = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.3 }), mats.length);
      const hm = new THREE.InstancedMesh(headGeo, new THREE.MeshBasicMaterial({ color: 0xffe2a8, toneMapped: false }), mats.length);
      for (let i = 0; i < mats.length; i++) { im.setMatrixAt(i, mats[i]); hm.setMatrixAt(i, mats[i]); }
      im.instanceMatrix.needsUpdate = true; hm.instanceMatrix.needsUpdate = true;
      im.castShadow = true;
      im.computeBoundingSphere(); hm.computeBoundingSphere();
      this.scene.add(im); this.scene.add(hm);
    }

    /* ---------- Balonlar ve bulutlar ---------- */
    _buildBalloonsClouds() {
      const defs = [[-120, 92, -190], [330, 108, 40], [-390, 82, 60], [270, 80, 520]];
      this._balloons = [];
      for (let i = 0; i < defs.length; i++) {
        const d = defs[i];
        const B = new Builder();
        B.sphere(0, 0, 0, 7, 8.4, 7, 9, 6, function (t) { return (Math.floor(t * 6) % 2 === 0) ? [0.88, 0.26, 0.2] : [0.95, 0.92, 0.84]; });
        B.plainBox(0, -10.6, 0, 1.7, 1.3, 1.7, 0.4, 0x6b4a2a, 0x5a3d22);
        const m = B.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), false);
        m.position.set(d[0], d[1], d[2]);
        this.scene.add(m);
        this._balloons.push({ mesh: m, y: d[1], ph: i * 2.1 });
      }
      const tex = NR.Tex.cloud(); tex.userData.worldOwned = true;
      this._clouds = [];
      const rnd = U.rng(660);
      for (let i = 0; i < 12; i++) {
        const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.62 + rnd() * 0.25, depthWrite: false, fog: false });
        const sp = new THREE.Sprite(mat);
        const x = -1300 + rnd() * 2600, z = -1200 + rnd() * 2000, y = 180 + rnd() * 170;
        const w = 220 + rnd() * 220;
        sp.scale.set(w, w * 0.42, 1);
        sp.position.set(x, y, z);
        this.scene.add(sp);
        this._clouds.push({ sprite: sp, x: x, sp: 1.6 + rnd() * 2.6 });
      }
    }

    /* ---------- Kapılar, yıldızlar, hedef işaretçileri ---------- */
    _buildGantry(g, accentHex, postHex) {
      const rx = -g.dz, rz = g.dx, off = g.hw + 1.2;
      const gyL = this.heightAt(g.x - rx * off, g.z - rz * off), gyR = this.heightAt(g.x + rx * off, g.z + rz * off);
      const topY = Math.max(gyL, gyR) + 6.4;
      const pL = [g.x - rx * off, gyL - 0.4, g.z - rz * off], pR = [g.x + rx * off, gyR - 0.4, g.z + rz * off];
      this._bs.beam(pL, [pL[0], topY, pL[2]], 0.55, postHex);
      this._bs.beam(pR, [pR[0], topY, pR[2]], 0.55, postHex);
      this._bs.beam([pL[0], topY, pL[2]], [pR[0], topY, pR[2]], 0.6, postHex);
      this._be.beam([pL[0], topY - 0.42, pL[2]], [pR[0], topY - 0.42, pR[2]], 0.24, accentHex);
      this._bs.plainBox(g.x + rx * (off - 0.4), topY - 0.9, g.z + rz * (off - 0.4), 0.7, 0.5, 0.7, 0, 0x1f2530);
      this.addCircle(pL[0], pL[2], 0.55);
      this.addCircle(pR[0], pR[2], 0.55);
    }

    _buildEvents() {
      // Hız tuzakları
      const trapDefs = [
        ['boul', 0.56, 'Bulvar Hız Tuzağı'],
        ['strip', 0.5, 'Pist Hız Tuzağı'],
        ['ring', -1, 'Güney Çevre Hız Tuzağı', 0, 560],
        ['ring', -1, 'Kuzey Çevre Hız Tuzağı', 0, -560],
        ['mountain', 0.56, 'Dağ Yolu Hız Tuzağı'],
        ['lake', 0.62, 'Göl Turu Hız Tuzağı']
      ];
      this.traps = [];
      for (let i = 0; i < trapDefs.length; i++) {
        const d = trapDefs[i], rd = this.roadById[d[0]];
        let s;
        if (d[1] < 0) {
          const n = this.roadHash.nearest(d[3], d[4], 40);
          s = n ? { x: n.x, z: n.z, tx: n.tx, tz: n.tz } : roadAt(rd, 0.5);
        } else s = roadAt(rd, d[1]);
        const g = { id: 'trap' + i, name: d[2], x: s.x, z: s.z, dx: s.tx, dz: s.tz, hw: rd.hw, prev: null };
        this.traps.push(g);
        this._buildGantry(g, 0xf2c230, 0x2c3340);
      }
      // Sprintler
      const mkRoadSprint = (id, name, roadId, from, to, n, limit) => {
        const rd = this.roadById[roadId];
        const s0 = roadAt(rd, from), cps = [];
        for (let i = 0; i < n; i++) {
          const p = roadAt(rd, from + (to - from) * ((i + 1) / n));
          cps.push({ x: p.x, z: p.z });
        }
        return { id: id, name: name, limit: limit, start: { x: s0.x, z: s0.z, dx: s0.tx, dz: s0.tz, hw: rd.hw }, cps: cps, cooldown: 0, prev: null };
      };
      const cityRaw = [[-405, 140], [-405, 235], [-405, 322], [-255, 330], [-105, 330], [-105, 235], [-105, 140], [-255, 140], [-392, 140]];
      const cityCps = [];
      for (let i = 0; i < cityRaw.length; i++) {
        const n = this._snap(cityRaw[i][0], cityRaw[i][1], 30);
        cityCps.push({ x: n ? n.x : cityRaw[i][0], z: n ? n.z : cityRaw[i][1] });
      }
      this.sprints = [
        { id: 'city', name: 'Şehir Sprinti', limit: 62, start: { x: -405, z: 62, dx: 0, dz: 1, hw: 6.5 }, cps: cityCps, cooldown: 0, prev: null },
        mkRoadSprint('mountain', 'Dağ Tırmanışı', 'mountain', 0.02, 0.96, 7, 112),
        mkRoadSprint('lake', 'Göl Turu', 'lake', 0.02, 0.94, 5, 62)
      ];
      this.sprintGates = [];
      for (const sp of this.sprints) {
        this._buildGantry(sp.start, 0x35e0d0, 0x1f3b40);
        this.sprintGates.push(sp.start);
      }
      // Hedef halkası + ışık sütunu
      const ring = new THREE.Mesh(new THREE.TorusGeometry(5.5, 0.38, 6, 22), new THREE.MeshBasicMaterial({ color: 0x4df0e0, transparent: true, opacity: 0.95, toneMapped: false, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      this.scene.add(ring);
      this.targetRing = ring;
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 18, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0x5df5e6, transparent: true, opacity: 0.3, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      beam.visible = false;
      this.scene.add(beam);
      this.targetBeam = beam;
      // Yıldız noktaları
      const list = [];
      const onRoad = (id, f, lat) => {
        const p = roadAt(this.roadById[id], f);
        list.push([p.x - p.tz * (lat || 0), p.z + p.tx * (lat || 0)]);
      };
      [0.06, 0.2, 0.33, 0.46, 0.6, 0.73, 0.87].forEach(function (f, i) { onRoad('ring', f, i % 2 === 0 ? 3.5 : -3.5); });
      [0.1, 0.22, 0.34, 0.46, 0.58, 0.7, 0.82, 0.94].forEach(function (f) { onRoad('mountain', f, 0); });
      [0.15, 0.4, 0.65, 0.9].forEach(function (f) { onRoad('lake', f, 0); });
      [0.2, 0.55, 0.88].forEach(function (f) { onRoad('dirt', f, 0); });
      [0.3, 0.72].forEach(function (f) { onRoad('strip', f, 0); });
      list.push([-292.5, 213]);
      list.push([-367.5, 330]);
      if (this._anchors.viewpoint) list.push([this._anchors.viewpoint[0] + 5.6, this._anchors.viewpoint[1] - 2.5]);
      if (this._anchors.farm) list.push(this._anchors.farm);
      if (this._anchors.station) list.push([this._anchors.station[0], this._anchors.station[1]]);
      if (this._anchors.lighthouse) list.push([this._anchors.lighthouse[0] + 5.4, this._anchors.lighthouse[1] + 4.2]);
      // Sprint kapılarının önündeki yıldızlar zaten yol üstünde; toplam 30
      this.stars = [];
      for (let i = 0; i < Math.min(list.length, META.stars); i++) {
        const x = list[i][0], z = list[i][1];
        this.stars.push({ x: x, z: z, y: this.heightAt(x, z) + 1.7, got: !!this.progress.stars[i], idx: i });
      }
      const im = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.85, 0), new THREE.MeshBasicMaterial({ color: 0xffd84a, toneMapped: false }), this.stars.length);
      im.frustumCulled = false;
      this.scene.add(im);
      this._starMesh = im;
      this._flushBuilders();
    }

    _flushBuilders() {
      if (this._bf && this._bf.pos.length) {
        const mat = new THREE.MeshStandardMaterial({ map: facadeTexture(), vertexColors: true, roughness: 0.8, metalness: 0.05 });
        NR.addStaticCells(this.scene, this._bf.mesh(mat));
      }
      if (this._bs && this._bs.pos.length) {
        const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.06 });
        NR.addStaticCells(this.scene, this._bs.mesh(mat));
      }
      if (this._be && this._be.pos.length) {
        const m = this._be.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), false);
        m.castShadow = false; m.receiveShadow = false;
        NR.addStaticCells(this.scene, m);
      }
      if (this._bc && this._bc.pos.length) {
        const mat = new THREE.MeshStandardMaterial({ map: (function () { var t = NR.Tex.crowd(); t.userData.worldOwned = true; return t; })(), vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
        const m = this._bc.mesh(mat, false);
        m.castShadow = false; m.receiveShadow = true;
        NR.addStaticCells(this.scene, m);
      }
    }

    _buildSpawn() {
      const n = this._snap(-70, 138, 30);
      if (n) {
        const rx = -n.tz, rz = n.tx;
        this.spawn = { x: n.x + rx * 3.6, z: n.z + rz * 3.6, yaw: Math.atan2(-n.tx, -n.tz) };
      } else {
        this.spawn = { x: 0, z: 100, yaw: 0 };
      }
    }

    _buildTraffic() {
      const cpts = [];
      const C = [[-405, 140], [-105, 140], [-105, 330], [-405, 330]];
      for (let i = 0; i < 4; i++) {
        const c0 = C[(i + 3) % 4], c = C[i], c1 = C[(i + 1) % 4];
        const u0x = Math.sign(c[0] - c0[0]), u0z = Math.sign(c[1] - c0[1]);
        const u1x = Math.sign(c1[0] - c[0]), u1z = Math.sign(c1[1] - c[1]);
        cpts.push([c[0] - u0x * 14, c[1] - u0z * 14], [c[0], c[1]], [c[0] + u1x * 14, c[1] + u1z * 14]);
        const mx = (c[0] + c1[0]) / 2, mz = (c[1] + c1[1]) / 2;
        if (i % 2 === 0) cpts.push([mx, (c[1] + c1[1]) / 2]);
        else cpts.push([(c[0] + c1[0]) / 2, mz]);
      }
      const cityLoop = sampleRoad({ id: 'tcity', pts: cpts, closed: true, w: 6 });
      const paths = [
        { road: this.roadById.ring, n: 6, lane: 3.6, sp: [14, 21] },
        { road: this.roadById.lake, n: 2, lane: 2.6, sp: [10, 13] },
        { road: cityLoop, n: 2, lane: 2.8, sp: [7.5, 10] }
      ];
      const palette = [0x3b6fd8, 0x2fa86a, 0xe4e7ec, 0x2a2e37, 0xe8b23a, 0x8f57d6, 0xd2493f, 0x4fb8c9, 0x6a7380, 0xc9c2b4];
      const rnd = U.rng(3355);
      let k = 0;
      this.traffic = [];
      this._buildTrafficSignals(cityLoop);
      for (const pa of paths) {
        for (let i = 0; i < pa.n; i++) {
          const base = NR.fleet[k % NR.fleet.length];
          const def = Object.assign({}, base, { color: palette[k % palette.length], accent: 0xffffff, number: String(10 + k), name: 'Trafik', traffic: true });
          const visual = NR.createCar(def, false);
          NR.optimizeCar(visual, def, false);
          this.scene.add(visual.group);
          const car = {
            visual: visual, colorHex: def.color, path: pa.road, lane: pa.lane,
            dir: (i % 2 === 0) ? 1 : -1,
            speed: pa.sp[0] + rnd() * (pa.sp[1] - pa.sp[0]),
            s: (i / pa.n) * pa.road.L + rnd() * 40,
            x: 0, z: 0, yaw: 0, bumpCd: 0, cruise: 0, braking: false, wheelSpin: 0, yieldTimer: 0
          };
          car.cruise = car.speed;
          this._placeTraffic(car);
          visual.group.position.set(car.x, this.heightAt(car.x, car.z), car.z);
          visual.group.rotation.y = car.yaw;
          this.traffic.push(car);
          k++;
        }
      }
    }

    _buildTrafficSignals(path) {
      this.trafficSignals = [];
      const poleGeo = new THREE.CylinderGeometry(0.09, 0.09, 3.4, 6);
      const caseGeo = new THREE.BoxGeometry(0.46, 1.1, 0.35);
      const bulbGeo = new THREE.SphereGeometry(0.13, 8, 6);
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x252c32, roughness: 0.6 });
      const redMat = new THREE.MeshBasicMaterial({ color: 0xff3020, toneMapped: false });
      const greenMat = new THREE.MeshBasicMaterial({ color: 0x30ff87, toneMapped: false });
      for (let i = 0; i < 2; i++) {
        const at = { path: path, s: path.L * (0.25 + i * 0.5), lane: 5.3, dir: 1 };
        this._placeTraffic(at);
        const g = new THREE.Group(); g.position.set(at.x, this.heightAt(at.x, at.z), at.z); g.rotation.y = at.yaw;
        const pole = new THREE.Mesh(poleGeo, poleMat); pole.position.y = 1.7;
        const box = new THREE.Mesh(caseGeo, poleMat); box.position.y = 3.15;
        const red = new THREE.Mesh(bulbGeo, redMat), green = new THREE.Mesh(bulbGeo, greenMat);
        red.position.set(0,3.4,0.22); green.position.set(0,2.95,0.22);
        g.add(pole,box,red,green); this.scene.add(g);
        this.trafficSignals.push({ path: path, s: at.s, phase: i, red: red, green: green });
      }
    }

    _placeTraffic(car) {
      const rd = car.path, L = rd.L;
      car.s = U.wrap(car.s, 0, L);
      const f = (car.s / L) * rd.n;
      const i = Math.min(rd.n - 1, Math.floor(f)), a = f - i;
      const x0 = rd.xs[i] + (rd.xs[i + 1] - rd.xs[i]) * a;
      const z0 = rd.zs[i] + (rd.zs[i + 1] - rd.zs[i]) * a;
      let tx = rd.txs[i] + (rd.txs[i + 1] - rd.txs[i]) * a;
      let tz = rd.tzs[i] + (rd.tzs[i + 1] - rd.tzs[i]) * a;
      const l = Math.hypot(tx, tz) || 1;
      tx /= l; tz /= l;
      car.x = x0 - tz * car.lane * car.dir;
      car.z = z0 + tx * car.lane * car.dir;
      car.yaw = Math.atan2(-tx * car.dir, -tz * car.dir);
    }

    _buildMinimapData() {
      const roads = [];
      for (const rd of this.roads) {
        const kind = rd.surf === 1 ? 1 : (rd.w >= 15 ? 2 : 0);
        const step = Math.max(1, Math.round(rd.n / 140));
        const pts = [];
        for (let i = 0; i <= rd.n; i += step) pts.push(Math.round(rd.xs[i]), Math.round(rd.zs[i]));
        roads.push({ pts: pts, kind: kind, closed: rd.closed });
      }
      this.minimap = {
        bounds: { minX: -HALF, maxX: HALF, minZ: -HALF, maxZ: HALF },
        roads: roads,
        water: { x: LAKE.x, z: LAKE.z, r: 122 },
        stars: this.stars,
        gates: this.sprintGates,
        target: this.targetMarker
      };
    }

    /* ---------- Yüzey ve yol sorguları ---------- */
    surfaceAt(x, z) {
      const n = this.roadHash.nearest(x, z, 16);
      if (n && n.d <= n.hw + 0.35) return n.surf;
      const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
      if (dl < LAKE.r) return 3;
      if (dl < LAKE.sand) return 4;
      return 2;
    }

    surfInfo(code) { return SURF[code] || SURF[2]; }

    nearestRoad(x, z) { return this.roadHash.nearest(x, z, 70); }

    /* ---------- Çarpışma ---------- */
    addCollider(c) {
      const cell = this.colCell, cols = this.cols;
      let minX, maxX, minZ, maxZ;
      if (c.t === 0) {
        minX = c.x - c.r; maxX = c.x + c.r; minZ = c.z - c.r; maxZ = c.z + c.r;
      } else {
        const cs = Math.cos(c.rot || 0), sn = Math.sin(c.rot || 0);
        const ex = Math.abs(cs) * c.hw + Math.abs(sn) * c.hl;
        const ez = Math.abs(sn) * c.hw + Math.abs(cs) * c.hl;
        minX = c.x - ex; maxX = c.x + ex; minZ = c.z - ez; maxZ = c.z + ez;
      }
      const i0 = Math.floor(minX / cell), i1 = Math.floor(maxX / cell);
      const j0 = Math.floor(minZ / cell), j1 = Math.floor(maxZ / cell);
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const k = i + ',' + j;
          let l = cols.get(k);
          if (!l) { l = []; cols.set(k, l); }
          l.push(c);
        }
      }
    }
    addCircle(x, z, r) { this.addCollider({ t: 0, x: x, z: z, r: r }); }
    addBox(x, z, hw, hl, rot) { this.addCollider({ t: 1, x: x, z: z, hw: hw, hl: hl, rot: rot || 0 }); }

    collide(car) {
      const R = 1.22, cell = this.colCell;
      let impact = 0;
      const cx = Math.floor(car.x / cell), cz = Math.floor(car.z / cell);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const list = this.cols.get((cx + dx) + ',' + (cz + dz));
          if (!list) continue;
          for (let k = 0; k < list.length; k++) {
            const c = list[k];
            let nx, nz, push;
            if (c.t === 0) {
              const ex = car.x - c.x, ez = car.z - c.z, rr = c.r + R;
              const d2 = ex * ex + ez * ez;
              if (d2 >= rr * rr) continue;
              const d = Math.sqrt(d2);
              if (d > 1e-4) { nx = ex / d; nz = ez / d; } else { nx = 1; nz = 0; }
              push = rr - d;
            } else {
              const cs = Math.cos(c.rot), sn = Math.sin(c.rot);
              const ex = car.x - c.x, ez = car.z - c.z;
              const lx = ex * cs - ez * sn, lz = ex * sn + ez * cs;
              const qx = lx < -c.hw ? -c.hw : lx > c.hw ? c.hw : lx;
              const qz = lz < -c.hl ? -c.hl : lz > c.hl ? c.hl : lz;
              const dxl = lx - qx, dzl = lz - qz;
              const d2 = dxl * dxl + dzl * dzl;
              if (d2 >= R * R) continue;
              let nlx, nlz;
              if (d2 > 1e-9) {
                const d = Math.sqrt(d2);
                nlx = dxl / d; nlz = dzl / d; push = R - d;
              } else {
                const px = c.hw - Math.abs(lx), pz = c.hl - Math.abs(lz);
                if (px < pz) { nlx = lx >= 0 ? 1 : -1; nlz = 0; push = px + R; }
                else { nlx = 0; nlz = lz >= 0 ? 1 : -1; push = pz + R; }
              }
              nx = nlx * cs + nlz * sn;
              nz = -nlx * sn + nlz * cs;
            }
            car.x += nx * push;
            car.z += nz * push;
            const vn = -(car.vx * nx + car.vz * nz);
            if (vn > 0) {
              car.vx += nx * vn * 1.3;
              car.vz += nz * vn * 1.3;
              const loss = U.clamp(1 - vn * 0.02, 0.72, 1);
              car.vx *= loss; car.vz *= loss;
              if (vn > impact) {
                impact = vn;
                car.wallContact = { x: car.x - nx * 1.18, z: car.z - nz * 1.18, nx: -nx, nz: -nz };
              }
            }
          }
        }
      }
      const dist = Math.hypot(car.x, car.z);
      if (dist > 850) {
        const nx = -car.x / dist, nz = -car.z / dist;
        car.x += nx * (dist - 850); car.z += nz * (dist - 850);
        const vn = -(car.vx * nx + car.vz * nz);
        if (vn > 0) { car.vx += nx * vn * 1.3; car.vz += nz * vn * 1.3; }
        this.boundaryHit = true;
      }
      return impact;
    }

    _cancelSprint() {
      this.active = null;
      this.targetMarker.active = false;
      for (const sp of this.sprints) sp.prev = null;
      this._infoKey = '';
    }

    respawn(car) {
      let n = this.roadHash.nearest(car.x, car.z, 70);
      if (!n) {
        let bd = Infinity;
        const all = this.roadHash.all;
        for (let i = 0; i < all.length; i++) {
          const e = all[i];
          const d2 = (car.x - e.x) * (car.x - e.x) + (car.z - e.z) * (car.z - e.z);
          if (d2 < bd) { bd = d2; n = e; }
        }
      }
      const yaw = Math.atan2(-n.tx, -n.tz);
      car.x = n.x; car.z = n.z;
      car.yaw = Math.cos(U.wrapAngle(car.yaw - yaw)) >= 0 ? yaw : Math.atan2(n.tx, n.tz);
      car.vx = 0; car.vz = 0; car.vf = 0; car.vl = 0; car.speed = 0; car.slip = 0; car.steer = 0;
      car.boost = false; car.handbrake = false; car.throttle = 0; car.braking = false;
      car.y = this.heightAt(car.x, car.z);
      car.surf = n.surf;
      car.wallContact = null;
      this._cancelSprint();
    }

    resetPlayer(car, game) {
      const sp = this.spawn;
      car.x = sp.x; car.z = sp.z; car.yaw = sp.yaw;
      car.vx = 0; car.vz = 0; car.vf = 0; car.vl = 0; car.speed = 0; car.slip = 0; car.steer = 0;
      car.nitro = 0.6; car.boost = false; car.boosting = false; car.braking = false; car.handbrake = false; car.throttle = 0;
      car.wallContact = null; car.hitSoundCooldown = 0; car.smokeAcc = 0; car.nitroAcc = 0; car.boostFx = 0;
      car._wasBoosting = false; car.roll = 0; car.pitch = 0; car.wheelSpin = 0;
      car.surf = this.surfaceAt(car.x, car.z);
      car.y = this.heightAt(car.x, car.z);
      car.s = 0; car.lat = 0; car.idx = 0; car.q = 0;
      this.active = null; this.targetMarker.active = false;
      this.boundaryHit = false; this.boundaryCd = 0;
      for (const sp2 of this.sprints) { sp2.prev = null; sp2.cooldown = 0; }
      for (const g of this.traps) g.prev = null;
      this._infoKey = '';
    }

    /* ---------- Trafik ---------- */
    updateTraffic(dt, game) {
      const p = game.player, grip = game.environment ? game.environment.grip : 1;
      const traffic = this.traffic;
      for (let i = 0; i < traffic.length; i++) {
        const t = traffic[i], fx = -Math.sin(t.yaw), fz = -Math.cos(t.yaw);
        let target = t.cruise * (0.65 + grip * 0.35);
        t.yieldTimer = Math.max(0, t.yieldTimer - dt);
        t.obstacleDistance = Infinity;
        for (let j = 0; j <= traffic.length; j++) {
          const other = j === traffic.length ? p : traffic[j];
          if (other === t) continue;
          const dx = other.x - t.x, dz = other.z - t.z;
          const ahead = dx * fx + dz * fz, lateral = Math.abs(dx * -fz + dz * fx);
          if (ahead <= 0 || ahead > 50 || lateral > 2.7) continue;
          t.obstacleDistance = Math.min(t.obstacleDistance, ahead);
          const velocity = other === p ? other.vx * fx + other.vz * fz : other.speed * Math.cos(other.yaw - t.yaw);
          const gap = Math.max(0, ahead - 5);
          const allowed = Math.min(Math.max(0, velocity) + Math.max(0, gap - t.speed * 1.3) * 0.45, Math.sqrt(2 * 4.8 * grip * gap));
          target = Math.min(target, allowed);
          if (ahead < 6.5) target = 0;
        }
        if (this.trafficSignals) for (const signal of this.trafficSignals) {
          const green = Math.floor(this._t / 12) % 2 === signal.phase;
          signal.red.visible = !green; signal.green.visible = green;
          if (green || t.path !== signal.path) continue;
          const ahead = U.wrap((signal.s - t.s) * t.dir, 0, t.path.L);
          if (ahead < 45) target = Math.min(target, Math.sqrt(2 * 4.8 * grip * Math.max(0, ahead - 3)));
        }
        if (t.yieldTimer > 0) target = 0;
        t.braking = target < 0.1 || target < t.speed - 0.3;
        t.speed += U.clamp(target - t.speed, -4.8 * grip * dt, 1.7 * dt);
        const previousYaw = t.yaw;
        t.s += t.dir * t.speed * dt;
        this._placeTraffic(t);
        const g = t.visual.group;
        g.position.set(t.x, this.heightAt(t.x, t.z), t.z); g.rotation.y = t.yaw;
        t.wheelSpin -= t.speed * dt / (t.visual.wheelRadius || 0.37);
        for (const wheel of t.visual.wheels) {
          wheel.spinner.rotation.x = t.wheelSpin;
          if (wheel.front) wheel.pivot.rotation.y = U.clamp(U.wrapAngle(t.yaw - previousYaw) * 8, -0.35, 0.35);
        }
        t.visual.tailMat.color.setHex(t.braking ? 0xff4658 : 0xc4202e);
        if (t.visual.updateLights) t.visual.updateLights(t.braking, false);
        game.audio.trafficVoice(i, t.x, t.z, t.speed, game.camera, dt);
        t.bumpCd = Math.max(0, t.bumpCd - dt);
        const dx = p.x - t.x, dz = p.z - t.z, d2 = dx * dx + dz * dz;
        if (d2 >= 7.3) continue;
        const d = Math.sqrt(d2), nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0;
        p.x += nx * (2.7 - d); p.z += nz * (2.7 - d);
        const tvx = -Math.sin(t.yaw) * t.speed, tvz = -Math.cos(t.yaw) * t.speed;
        const vn = -((p.vx - tvx) * nx + (p.vz - tvz) * nz);
        if (vn <= 0) continue;
        const impulse = vn * 1.15 / (1 / p.mass + 1 / 1500);
        p.vx += nx * impulse / p.mass; p.vz += nz * impulse / p.mass;
        t.speed = Math.max(0, t.speed - Math.abs(impulse / 1500)); t.yieldTimer = 1.4;
        if (vn > 1.6 && t.bumpCd <= 0) {
          t.bumpCd = 0.4;
          NR.VehiclePhysics.impact(game, p, vn, p.x - nx * 1.1, p.z - nz * 1.1, nx, nz);
          game.effects.sparks(p.x - nx * 1.1, p.y + 0.6, p.z - nz * 1.1, -nx, -nz, Math.min(12, 4 + Math.round(vn)), vn, [1.0, 0.7, 0.3]);
          if (p.hitSoundCooldown <= 0) { game.audio.bump(); p.hitSoundCooldown = 0.3; game.shake = Math.max(game.shake || 0, Math.min(0.45, vn * 0.03)); }
        }
      }
    }

    trafficDots() { return this.traffic; }

    updateLod(camera) {
      for (let i = 0; i < this.traffic.length; i++) {
        const v = this.traffic[i].visual;
        if (v && v.updateLod) v.updateLod(camera);
      }
    }

    /* ---------- Görsel animasyonlar ---------- */
    update(dt, camera, game) {
      this._t += dt;
      const t = this._t;
      if (this._waterTex && dt > 0) {
        this._waterTex.offset.y = (t * 0.012) % 1;
        this._waterTex.offset.x = Math.sin(t * 0.11) * 0.015;
      }
      if (this.sky && dt > 0) this.sky.material.uniforms.uTime.value = t;
      if (this._starMesh) {
        const d = this._dummy;
        for (let i = 0; i < this.stars.length; i++) {
          const s = this.stars[i];
          if (s.got) { d.position.set(s.x, -60, s.z); d.rotation.set(0, 0, 0); d.scale.setScalar(0.0001); }
          else {
            d.position.set(s.x, s.y + Math.sin(t * 2.2 + i) * 0.3, s.z);
            d.rotation.set(0, t * 1.8 + i, 0);
            d.scale.setScalar(1 + Math.sin(t * 3 + i * 1.7) * 0.08);
          }
          d.updateMatrix();
          this._starMesh.setMatrixAt(i, d.matrix);
        }
        this._starMesh.instanceMatrix.needsUpdate = true;
      }
      const tg = this.targetMarker;
      if (this.targetRing) {
        this.targetRing.visible = tg.active;
        this.targetBeam.visible = tg.active;
        if (tg.active) {
          this.targetRing.position.set(tg.x, tg.y + 1.3, tg.z);
          const sc = 1 + Math.sin(t * 5) * 0.08;
          this.targetRing.scale.set(sc, sc, 1);
          this.targetBeam.position.set(tg.x, tg.y + 9.5, tg.z);
        }
      }
      if (this._wheel) this._wheel.rotation.z = t * 0.22;
      if (this._millBlades) {
        for (let i = 0; i < this._millBlades.length; i++) this._millBlades[i].rotation.z = t * (0.7 + i * 0.13);
      }
      if (this._balloons) {
        for (let i = 0; i < this._balloons.length; i++) {
          const b = this._balloons[i];
          b.mesh.position.y = b.y + Math.sin(t * 0.35 + b.ph) * 2.2;
        }
      }
      if (this._clouds) {
        for (let i = 0; i < this._clouds.length; i++) {
          const c = this._clouds[i];
          c.sprite.position.x = ((c.x + t * c.sp + 1500) % 3000) - 1500;
        }
      }
      if (this._beacon) this._beacon.visible = (t * 1.2) % 1 < 0.55;
    }

    /* ---------- Etkinlikler ---------- */
    _countArr(a) { let n = 0; if (a) for (let i = 0; i < a.length; i++) if (a[i]) n++; return n; }
    _countObj(o) { return o ? Object.keys(o).length : 0; }

    getInfo() {
      const pr = this.progress;
      let label = 'DURUM', value = 'Serbest sürüş';
      if (this.active) {
        const sp = this.active.sp;
        label = sp.name.toUpperCase();
        const rem = Math.max(0, sp.limit - this.active.t);
        value = 'HEDEF ' + (this.active.next + 1) + '/' + sp.cps.length + ' • ' + Math.ceil(rem) + ' sn';
      }
      return {
        stars: this._countArr(pr.stars), totalStars: this.stars.length || META.stars,
        traps: this._countObj(pr.traps), totalTraps: META.traps,
        sprints: this._countObj(pr.sprints), totalSprints: META.sprints,
        label: label, value: value
      };
    }

    updateGameplay(dt, game) {
      const p = game.player, pr = this.progress, hud = game.hud, fx = game.effects, audio = game.audio;
      if (this.boundaryCd > 0) this.boundaryCd -= dt;
      if (this.boundaryHit) {
        this.boundaryHit = false;
        if (this.boundaryCd <= 0) {
          this.boundaryCd = 5;
          hud.showMessage('HARİTA SINIRI', 'Açık dünyaya geri dön', 1600);
        }
      }
      // Yıldız toplama
      for (let i = 0; i < this.stars.length; i++) {
        const s = this.stars[i];
        if (s.got) continue;
        const dx = p.x - s.x, dz = p.z - s.z;
        if (dx * dx + dz * dz < 19 && Math.abs(p.y + 1.0 - s.y) < 6) {
          s.got = true; pr.stars[i] = true;
          if (game._save) game._save();
          fx.sparks(s.x, s.y, s.z, 0.15, 0.15, 18, 6, [1.0, 0.85, 0.3]);
          audio.lapChime();
          hud.showMessage('YILDIZ +1', this._countArr(pr.stars) + ' / ' + this.stars.length + ' yıldız toplandı', 1400);
          this._infoKey = '';
        }
      }
      // Hız tuzakları
      for (let i = 0; i < this.traps.length; i++) {
        const g = this.traps[i];
        const rx = p.x - g.x, rz = p.z - g.z;
        const s = rx * g.dx + rz * g.dz;
        const lat = rx * (-g.dz) + rz * g.dx;
        if (g.prev !== null && g.prev < -0.2 && s >= 0 && s < 8 && Math.abs(lat) < g.hw + 1.5 && Math.abs(p.vf) > 5) {
          const kmh = Math.round(Math.abs(p.vf) * 3.6);
          const best = pr.traps[g.id] || 0;
          if (kmh > best) {
            pr.traps[g.id] = kmh;
            if (game._save) game._save();
            audio.bestLap();
            hud.showMessage('HIZ TUZAĞI', g.name + ' • ' + kmh + ' km/sa — YENİ REKOR!', 2400);
            this._infoKey = '';
          } else {
            hud.showMessage('HIZ TUZAĞI', g.name + ' • ' + kmh + ' km/sa (rekor ' + best + ')', 2000);
          }
        }
        g.prev = Math.abs(s) < 40 ? s : null;
      }
      // Sprintler
      let active = this.active;
      for (let i = 0; i < this.sprints.length; i++) {
        const sp = this.sprints[i];
        if (sp.cooldown > 0) sp.cooldown -= dt;
        const st = sp.start;
        const rx = p.x - st.x, rz = p.z - st.z;
        const s = rx * st.dx + rz * st.dz;
        const lat = rx * (-st.dz) + rz * st.dx;
        if (!active && sp.cooldown <= 0 && sp.prev !== null && sp.prev < -0.2 && s >= 0 && s < 9 && Math.abs(lat) < st.hw + 1.5) {
          this.active = { sp: sp, next: 0, t: 0 };
          active = this.active;
          audio.beepGo();
          hud.showMessage(sp.name, 'Hedefleri sırayla geç • ' + sp.limit + ' sn', 2000);
          this._infoKey = '';
        }
        sp.prev = Math.abs(s) < 45 ? s : null;
      }
      if (active) {
        active.t += dt;
        const sp = active.sp, cp = sp.cps[active.next];
        const cpY = this.heightAt(cp.x, cp.z);
        this.targetMarker.active = true; this.targetMarker.x = cp.x; this.targetMarker.z = cp.z; this.targetMarker.y = cpY;
        const dx = p.x - cp.x, dz = p.z - cp.z;
        if (dx * dx + dz * dz < 121) {
          active.next++;
          if (active.next >= sp.cps.length) {
            const tm = active.t, best = pr.sprints[sp.id] || 0;
            const isBest = !best || tm < best;
            if (isBest) { pr.sprints[sp.id] = +tm.toFixed(2); if (game._save) game._save(); }
            hud.showMessage('SPRINT TAMAMLANDI!', sp.name + ' • ' + U.formatTime(tm) + (isBest ? ' — YENİ REKOR!' : ' (rekor ' + U.formatTime(best) + ')'), 3200);
            audio.fanfare(true);
            fx.confettiBurst(p.x, p.y + 2.4, p.z);
            sp.cooldown = 6;
            this.active = null; this.targetMarker.active = false;
            this._infoKey = '';
          } else {
            audio.beepCount();
            fx.sparks(cp.x, cpY + 1.2, cp.z, 0.1, 0.1, 10, 5, [0.35, 0.95, 0.9]);
            this._infoKey = '';
          }
        } else if (active.t > sp.limit) {
          hud.showMessage('SÜRE DOLDU', sp.name + ' • Tekrar dene', 2200);
          audio.beepCount();
          sp.cooldown = 4;
          this.active = null; this.targetMarker.active = false;
          this._infoKey = '';
        }
      } else {
        this.targetMarker.active = false;
      }
    }
  }

  OpenWorld.META = META;
  NR.OpenWorld = OpenWorld;
})();
