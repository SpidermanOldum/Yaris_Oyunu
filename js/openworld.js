/* NİTRO ROTASI — AÇIK DÜNYA: prosedürel açık dünya haritası, yol ağı, trafik ve etkinlikler */
(function () {
  'use strict';
  const U = NR.U;

  const HALF = 1350;                // dünya yarı boyutu (m): -1350..1350 (2.7 km × 2.7 km, 2.25× genişletilmiş!)
  const HG = 300;                   // yükseklik ızgarası (hücre ≈ 9 m)
  const LAKE = { x: 310, z: 340, r: 145, sand: 175, waterY: -0.9 };
  // Havaalanı yan gösteri şeridindeki çelik zıplama rampaları (ana pistten ayrı, çevre yoluna temiz)
  const RAMPS = [
    { sx: 80, sz: 740, tx: 1, tz: 0, len: 14, w: 9, h: 1.5 },
    { sx: 210, sz: 740, tx: 1, tz: 0, len: 14, w: 9, h: 1.5 },
    { sx: 460, sz: 740, tx: 1, tz: 0, len: 14, w: 9, h: 1.5 }
  ];
  const META = { stars: 40, traps: 8, sprints: 4 };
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

  /* ================= Yol ağı (temiz düğüm grafiği — sıfır taşma, sıfır hatalı kesişim) ================= */
  const CITY_X = [-540, -445, -350, -255, -160];
  const CITY_Z = [30, 130, 230, 330];
  const CITY_BOUNDS = { x0: CITY_X[0] - 26, x1: CITY_X[4] + 26, z0: CITY_Z[0] - 26, z1: CITY_Z[3] + 26 };

  function ringPoints() {
    const X = 960, Z = 860, R = 220;
    const pts = [];
    const a = function (cx, cz, deg) { const r = deg * Math.PI / 180; return [cx + Math.cos(r) * R, cz + Math.sin(r) * R]; };
    pts.push([-X, -420], [-X, -100], [-X, 230], [-X, 460]);
    for (let k = 0; k <= 6; k++) pts.push(a(-740, 640, 180 - 90 * k / 6));
    pts.push([-350, Z], [0, Z], [310, Z], [540, Z]);
    for (let k = 0; k <= 6; k++) pts.push(a(740, 640, 90 - 90 * k / 6));
    pts.push([X, 420], [X, 130], [X, -120], [X, -340]);
    for (let k = 0; k <= 6; k++) pts.push(a(740, -640, 0 - 90 * k / 6));
    pts.push([580, -Z], [340, -Z], [120, -Z], [-240, -Z], [-520, -Z]);
    for (let k = 0; k <= 6; k++) pts.push(a(-740, -640, -90 - 90 * k / 6));
    return pts;
  }

  function cityRoads() {
    const out = [];
    for (let i = 0; i < CITY_X.length; i++) {
      const x = CITY_X[i];
      out.push({ id: 'cv' + i, w: 14, surf: 0, straight: true, pts: [[x, CITY_Z[0]], [x, CITY_Z[1]], [x, CITY_Z[2]], [x, CITY_Z[3]]] });
    }
    for (let j = 0; j < CITY_Z.length; j++) {
      const z = CITY_Z[j];
      out.push({ id: 'ch' + j, w: 14, surf: 0, straight: true, pts: [[CITY_X[0], z], [CITY_X[1], z], [CITY_X[2], z], [CITY_X[3], z], [CITY_X[4], z]] });
    }
    return out;
  }

  function ellipsePoints(cx, cz, rx, rz, n) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
      pts.push([cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]);
    }
    return pts;
  }

  const ROADS = [
    { id: 'ring', name: 'Büyük Çevre Otoyolu', w: 18, surf: 0, closed: true, pts: ringPoints() },
    // Gün Batımı Bulvarı: Şehir doğu (-160,130) → Göl kuzeyi (310,130) → Doğu çevre (960,130)
    { id: 'boul', name: 'Gün Batımı Bulvarı', w: 17, surf: 0, straight: true, pts: [[-160, 130], [40, 130], [310, 130], [580, 130], [790, 130], [960, 130]] },
    // Göl Turu: (310,340) merkezli eliptik sahil yolu; kuzeyde (310,130) boul'a, güneyde (310,550) strip-link'e tam teğet!
    { id: 'lake', name: 'Zümrüt Göl Turu', w: 12, surf: 0, closed: true, pts: ellipsePoints(310, 340, 215, 210, 16) },
    // Dağ Yolu: Şehir kuzey (-350,30) → köy → seyir kulesi → kuzey çevre (120,-860)
    { id: 'mountain', name: 'Alp Dağ Yolu', w: 11.5, surf: 0, pts: [
      [-350, 30], [-350, -55], [-350, -140], [-330, -210], [-270, -260], [-195, -295],
      [-125, -345], [-95, -415], [-135, -485], [-210, -510], [-285, -490], [-345, -535],
      [-340, -610], [-265, -650], [-175, -630], [-100, -580], [-25, -600], [55, -655],
      [105, -730], [120, -800], [120, -860]
    ] },
    // Kuzeydoğu Toprak Ralli Parkuru: hiçbir asfaltla kazara kesişmez
    { id: 'dirt', name: 'Vadi Toprak Ralli', w: 10.5, surf: 1, closed: true, pts: ellipsePoints(580, -340, 195, 190, 12) },
    { id: 'dirt-ring', w: 9.5, surf: 1, straight: true, pts: [[775, -340], [865, -340], [960, -340]] },
    { id: 'dirt-north', w: 9.5, surf: 1, straight: true, pts: [[580, -530], [580, -700], [580, -860]] },
    { id: 'dirt-boul', w: 9.5, surf: 1, straight: true, pts: [[580, -150], [580, -10], [580, 130]] },
    // Şehir bağlantıları: tam dik, sapmasız, sıfır taşmalı
    { id: 'city-west', w: 14, surf: 0, straight: true, pts: [[-540, 230], [-700, 230], [-960, 230]] },
    { id: 'city-south', w: 14, surf: 0, straight: true, pts: [[-350, 330], [-350, 560], [-350, 670], [-350, 860]] },
    // Batı Banliyö & Sanayi Çevresi (Yeni bölge!)
    { id: 'west-sub-n', w: 12, surf: 0, straight: true, pts: [[-540, 30], [-700, 30]] },
    { id: 'west-sub-v', w: 12, surf: 0, straight: true, pts: [[-700, 30], [-700, 230], [-700, 400], [-700, 560]] },
    { id: 'west-sub-s', w: 12, surf: 0, straight: true, pts: [[-700, 560], [-525, 560], [-350, 560]] },
    // Havaalanı & Drag Pisti: şehir güneyinden (-350,670) doğu otoyoluna (955,670) 1.3 km düz asfalt!
    { id: 'strip', name: 'Havaalanı Drag Pisti', w: 18, surf: 0, straight: true, pts: [[-350, 670], [0, 670], [310, 670], [640, 670], [955, 670]] },
    { id: 'strip-link', w: 12, surf: 0, straight: true, pts: [[310, 550], [310, 670], [310, 860]] }
  ].concat(cityRoads());

  function sampleRoad(def) {
    let xs, zs, txs, tzs, L, n;
    if (def.straight && def.pts.length >= 2) {
      // Düz yollar için tam çizgisel örnekleme: sıfır salınım, jilet gibi kesişimler!
      const p0 = def.pts[0], p1 = def.pts[def.pts.length - 1];
      const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
      L = Math.hypot(dx, dz) || 1;
      n = Math.max(4, Math.ceil(L / 4));
      const cnt = n + 1, ux = dx / L, uz = dz / L;
      xs = new Float32Array(cnt); zs = new Float32Array(cnt); txs = new Float32Array(cnt); tzs = new Float32Array(cnt);
      for (let i = 0; i < cnt; i++) {
        const t = i / n;
        xs[i] = p0[0] + dx * t; zs[i] = p0[1] + dz * t; txs[i] = ux; tzs[i] = uz;
      }
    } else {
      const pts = def.pts.map(function (p) { return new THREE.Vector3(p[0], 0, p[1]); });
      const curve = new THREE.CatmullRomCurve3(pts, !!def.closed, 'centripetal', 0.5);
      curve.arcLengthDivisions = 3200;
      L = curve.getLength();
      n = Math.max(6, Math.ceil(L / 3.5));
      const cnt = n + 1;
      xs = new Float32Array(cnt); zs = new Float32Array(cnt); txs = new Float32Array(cnt); tzs = new Float32Array(cnt);
      for (let i = 0; i < cnt; i++) {
        const t = Math.min(1, i / n);
        const p = curve.getPointAt(t), tan = curve.getTangentAt(t);
        const l = Math.hypot(tan.x, tan.z) || 1;
        xs[i] = p.x; zs[i] = p.z; txs[i] = tan.x / l; tzs[i] = tan.z / l;
      }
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

  /* ================= Arazi yüksekliği (analitik — 2.7 km genişletilmiş dünya) ================= */
  function baseHeight(x, z) {
    let h = 1.6 * vnoise(x * 0.0085 + 3.1, z * 0.0085 + 7.7) - 0.5;
    // Çevre otoyolu koridoru (±960, ±860, R=220)
    const cdx = Math.max(Math.abs(x) - 740, 0), cdz = Math.max(Math.abs(z) - 640, 0);
    const ringD = Math.abs(Math.hypot(cdx, cdz) - 220);
    const ringFree = sstep(16, 150, ringD);
    // Kuzey alp dağları
    const mN = sstep(-190, -370, z) * (1 - sstep(-740, -840, z));
    if (mN > 0) {
      const ridge = 0.5 + 0.5 * vnoise(x * 0.0048 + 11.3, z * 0.0048 + 5.9);
      const body = 54 + 34 * vnoise(x * 0.011 + 2.2, z * 0.011 + 9.1);
      h += mN * ringFree * (0.22 + 0.78 * ridge) * body;
    }
    // Doğu vadi tepeleri
    const eM = sstep(220, 620, x) * (1 - sstep(-180, -340, z)) * (1 - sstep(90, 260, z));
    if (eM > 0) h += eM * ringFree * (6 + 11 * vnoise(x * 0.014 + 4.4, z * 0.014 + 1.7));
    // Dış kuşak dağ sırası (manzara)
    h += sstep(-1000, -1280, x) * (12 + 34 * vnoise(x * 0.009 + 8.8, z * 0.009 + 3.3));
    h += sstep(920, 1280, z) * (10 + 30 * vnoise(x * 0.009 + 1.5, z * 0.009 + 6.1));
    h += sstep(-900, -1280, z) * (16 + 42 * vnoise(x * 0.0085 + 5.5, z * 0.0085 + 7.2));
    h += sstep(1000, 1280, x) * (10 + 32 * vnoise(x * 0.009 + 9.4, z * 0.009 + 2.6));
    // Göl havzası
    const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
    h -= 2.4 * (1 - sstep(125, 160, dl));
    // Düzlükler: şehir merkezi, batı banliyö, tarlalar, havaalanı koridoru
    const cM = rectMask(x, z, -595, -120, -15, 390, 42);
    h = lerp(h, 0, cM * 0.96);
    const subM = rectMask(x, z, -750, -540, -10, 600, 35);
    h = lerp(h, 0.15, subM * 0.92);
    const fM = rectMask(x, z, 540, 860, 220, 560, 30);
    h = lerp(h, 0.25, fM);
    const aM = rectMask(x, z, -380, 960, 620, 790, 28);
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
    // Cephe köşeleri gerçek yarıçapla döner. Çatı ve cephe aynı sınırı paylaşır.
    const radius=Math.min(.24,sx*.035,sz*.035), ring=[];
    const corners=[[hx-radius,hz-radius,0],[-hx+radius,hz-radius,Math.PI/2],
      [-hx+radius,-hz+radius,Math.PI],[hx-radius,-hz+radius,Math.PI*1.5]];
    for(const corner of corners) for(let j=0;j<=3;j++) {
      const a=corner[2]+j*Math.PI/6;
      ring.push([corner[0]+Math.cos(a)*radius,corner[1]+Math.sin(a)*radius]);
    }
    let along=0;
    for(let i=0;i<ring.length;i++) {
      const a=ring[i], b=ring[(i+1)%ring.length], next=along+Math.hypot(b[0]-a[0],b[1]-a[1]);
      this.quad(p(a[0],y0,a[1]),p(b[0],y0,b[1]),p(b[0],y1,b[1]),p(a[0],y1,a[1]),ref,
        [[along/t,0],[next/t,0],[next/t,sy/t],[along/t,sy/t]],c);
      this.tri([cx,y1,cz],p(a[0],y1,a[1]),p(b[0],y1,b[1]),[cx,y1-1,cz],rc,
        [[.01,.01],[.02,.01],[.02,.02]]);
      along=next;
    }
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
    segs=Math.max(segs,16);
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
    lon=Math.max(lon,24); lat=Math.max(lat,14);
    const normal=new THREE.Vector3();
    const vertex = (i,j,col) => {
      const th = (i / lon) * Math.PI * 2, ph = (j / lat) * Math.PI;
      const x=Math.cos(th)*Math.sin(ph), y=Math.cos(ph), z=Math.sin(th)*Math.sin(ph);
      normal.set(x/rx,y/ry,z/rz).normalize();
      return this._v(cx+x*rx,cy+y*ry,cz+z*rz,normal.x,normal.y,normal.z,i/lon,j/lat,col);
    };
    for (let i = 0; i < lon; i++) {
      for (let j = 0; j < lat; j++) {
        const col = colFn((j + 0.5) / lat);
        const a=vertex(i,j,col), b=vertex(i+1,j,col), c=vertex(i+1,j+1,col), d=vertex(i,j+1,col);
        if(j>0) this.idx.push(a,b,c);
        if(j<lat-1) this.idx.push(a,c,d);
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

  /* ================= Yüksek çözünürlüklü prosedürel bina cephe dokuları (albedo + gece ışıklı pencere emissive!) ================= */
  function createArchFacade(style, seed) {
    const S = 512, c = document.createElement('canvas'), e = document.createElement('canvas'), r = document.createElement('canvas');
    c.width = c.height = e.width = e.height = r.width = r.height = S;
    const x = c.getContext('2d'), ex = e.getContext('2d'), rx = r.getContext('2d'), rnd = U.rng(seed);
    ex.fillStyle = '#000'; ex.fillRect(0, 0, S, S);
    if (style === 0) {
      // Modern Cam Gökdelen (perde duvar + alüminyum kayıt + gece yanan ofis katları)
      x.fillStyle = '#6d7c8e'; x.fillRect(0, 0, S, S);
      rx.fillStyle = '#404040'; rx.fillRect(0, 0, S, S);
      const cols = 4, rows = 4, cw = S / cols, ch = S / rows;
      for (let gy = 0; gy < rows; gy++) {
        const floorLit = rnd() < 0.42;
        for (let gx = 0; gx < cols; gx++) {
          const px = gx * cw, py = gy * ch;
          // Spandrel döşeme bandı
          x.fillStyle = '#2d3744'; x.fillRect(px, py, cw, 22);
          x.fillStyle = '#465363'; x.fillRect(px, py + 20, cw, 4);
          rx.fillStyle = '#909090'; rx.fillRect(px, py, cw, 24);
          // Cam panel
          const wx = px + 6, wy = py + 26, ww = cw - 12, wh = ch - 32;
          const lit = (floorLit && rnd() < 0.72) || rnd() < 0.14;
          const g = x.createLinearGradient(wx, wy, wx, wy + wh);
          if (lit) {
            const warm = rnd() < 0.65;
            g.addColorStop(0, warm ? '#8ca0b8' : '#7ba0b8');
            g.addColorStop(1, warm ? '#5b6c7d' : '#4a647a');
          } else {
            g.addColorStop(0, '#506f90');
            g.addColorStop(0.45, '#2b4059');
            g.addColorStop(1, '#1a2736');
          }
          x.fillStyle = g; x.fillRect(wx, wy, ww, wh);
          rx.fillStyle = '#181818'; rx.fillRect(wx, wy, ww, wh);
          // İç perde / ofis derinliği
          if (rnd() < 0.45) {
            x.fillStyle = 'rgba(200,215,230,0.16)';
            x.fillRect(wx, wy, ww, wh * (0.2 + rnd() * 0.35));
          }
          // Gece pencere ışığı
          if (lit) {
            const warm = rnd() < 0.68;
            const eg = ex.createLinearGradient(wx, wy, wx, wy + wh);
            if (warm) { eg.addColorStop(0, '#ffdfa0'); eg.addColorStop(1, '#e89d42'); }
            else { eg.addColorStop(0, '#d8f0ff'); eg.addColorStop(1, '#7ab8e8'); }
            ex.fillStyle = eg; ex.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
            ex.fillStyle = 'rgba(0,0,0,0.22)';
            ex.fillRect(wx + ww * 0.5 - 2, wy, 4, wh);
            if (rnd() < 0.5) ex.fillRect(wx, wy + wh * 0.55, ww, wh * 0.45);
          }
          // Cam yansıma çaprazı
          x.fillStyle = 'rgba(255,255,255,0.11)';
          x.beginPath(); x.moveTo(wx, wy); x.lineTo(wx + ww * 0.52, wy); x.lineTo(wx, wy + wh * 0.68); x.closePath(); x.fill();
          // Alüminyum dikey kayıtlar
          x.fillStyle = '#9aa6b4'; x.fillRect(px, py, 5, ch);
          x.fillStyle = '#738090'; x.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh);
        }
      }
    } else if (style === 1) {
      // Modern Apartman (sıcak sıva/taş paneller, derin pencereler, denizlik, gece sıcak daire ışıkları)
      x.fillStyle = '#dcd7ce'; x.fillRect(0, 0, S, S);
      rx.fillStyle = '#d4d4d4'; rx.fillRect(0, 0, S, S);
      for (let i = 0; i < 650; i++) {
        x.fillStyle = 'rgba(' + (rnd() > 0.5 ? '255,255,255' : '60,55,48') + ',' + (0.02 + rnd() * 0.045).toFixed(3) + ')';
        x.fillRect(rnd() * S, rnd() * S, 3 + rnd() * 18, 2 + rnd() * 10);
      }
      const cols = 3, rows = 3, cw = S / cols, ch = S / rows;
      for (let gy = 0; gy < rows; gy++) {
        // Yatay kat silme bandı
        x.fillStyle = '#beb6a8'; x.fillRect(0, gy * ch, S, 10);
        x.fillStyle = 'rgba(0,0,0,0.14)'; x.fillRect(0, gy * ch + 10, S, 5);
        for (let gx = 0; gx < cols; gx++) {
          const px = gx * cw, py = gy * ch;
          const ww = cw * 0.62, wh = ch * 0.60;
          const wx = px + (cw - ww) * 0.5, wy = py + ch * 0.22;
          // Dış gölge / pencere oyuğu
          x.fillStyle = '#8b8378'; x.fillRect(wx - 5, wy - 5, ww + 10, wh + 10);
          x.fillStyle = '#e8e3d8'; x.fillRect(wx - 9, wy + wh + 3, ww + 18, 8); // denizlik
          x.fillStyle = '#4a5058'; x.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
          const lit = rnd() < 0.34;
          const g = x.createLinearGradient(wx, wy, wx, wy + wh);
          g.addColorStop(0, '#445973'); g.addColorStop(0.55, '#263447'); g.addColorStop(1, '#18212e');
          x.fillStyle = g; x.fillRect(wx, wy, ww, wh);
          rx.fillStyle = '#1e1e1e'; rx.fillRect(wx, wy, ww, wh);
          if (lit) {
            const cozy = rnd() < 0.82;
            const eg = ex.createLinearGradient(wx, wy, wx, wy + wh);
            if (cozy) { eg.addColorStop(0, '#ffe3a6'); eg.addColorStop(1, '#e8963c'); }
            else { eg.addColorStop(0, '#d6edff'); eg.addColorStop(1, '#79aee0'); }
            ex.fillStyle = eg; ex.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);
            // Perde silüeti
            ex.fillStyle = 'rgba(20,12,6,0.32)';
            ex.fillRect(wx, wy, ww * 0.22, wh);
            ex.fillRect(wx + ww * 0.78, wy, ww * 0.22, wh);
          }
          // Pencere kayıtları
          x.fillStyle = '#d4d8dd';
          x.fillRect(wx + ww * 0.5 - 2, wy, 4, wh);
          x.fillRect(wx, wy + wh * 0.42, ww, 4);
          x.fillStyle = 'rgba(255,255,255,0.14)';
          x.beginPath(); x.moveTo(wx, wy); x.lineTo(wx + ww * 0.45, wy); x.lineTo(wx, wy + wh * 0.55); x.closePath(); x.fill();
        }
      }
    } else {
      // Klasik Tuğla / Taş Şehir Apartmanı
      x.fillStyle = '#a46b54'; x.fillRect(0, 0, S, S);
      rx.fillStyle = '#e0e0e0'; rx.fillRect(0, 0, S, S);
      for (let by = 0; by < S; by += 12) {
        const off = (Math.floor(by / 12) % 2) * 16;
        for (let bx = -16; bx < S; bx += 32) {
          const shade = 0.85 + rnd() * 0.30;
          x.fillStyle = 'rgb(' + Math.round(168 * shade) + ',' + Math.round(108 * shade) + ',' + Math.round(84 * shade) + ')';
          x.fillRect(bx + off + 1, by + 1, 30, 10);
        }
      }
      const cols = 4, rows = 3, cw = S / cols, ch = S / rows;
      for (let gy = 0; gy < rows; gy++) {
        // Taş korniş bandı
        x.fillStyle = '#d6cfc2'; x.fillRect(0, gy * ch, S, 14);
        x.fillStyle = 'rgba(0,0,0,0.22)'; x.fillRect(0, gy * ch + 14, S, 5);
        for (let gx = 0; gx < cols; gx++) {
          const px = gx * cw, py = gy * ch;
          const ww = cw * 0.54, wh = ch * 0.58;
          const wx = px + (cw - ww) * 0.5, wy = py + ch * 0.24;
          x.fillStyle = '#dcd4c4'; x.fillRect(wx - 7, wy - 9, ww + 14, wh + 18); // taş söve
          x.fillStyle = '#c2b9a8'; x.fillRect(wx - 10, wy - 14, ww + 20, 8);
          x.fillStyle = '#2e2a26'; x.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
          const lit = rnd() < 0.32;
          const g = x.createLinearGradient(wx, wy, wx, wy + wh);
          g.addColorStop(0, '#3e4e62'); g.addColorStop(1, '#18202c');
          x.fillStyle = g; x.fillRect(wx, wy, ww, wh);
          rx.fillStyle = '#202020'; rx.fillRect(wx, wy, ww, wh);
          if (lit) {
            const eg = ex.createLinearGradient(wx, wy, wx, wy + wh);
            eg.addColorStop(0, '#ffd994'); eg.addColorStop(1, '#df8d36');
            ex.fillStyle = eg; ex.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
          }
          x.fillStyle = '#d8d2c8';
          x.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh);
          x.fillRect(wx, wy + wh * 0.36, ww, 3);
        }
      }
    }
    const mkTex = function (cv, srgb) {
      const t = new THREE.CanvasTexture(cv); t.userData.worldOwned = true;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = Math.min(8, NR.maxAniso || 4);
      return t;
    };
    return { map: mkTex(c, true), emissiveMap: mkTex(e, true), roughnessMap: mkTex(r, false) };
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
      this.boundsHalf = HALF;
      this.cityBounds = CITY_BOUNDS;
      this.buildingEmissiveMats = [];
      this.lampRoads = [
        ['cv0', 44], ['cv1', 44], ['cv2', 44], ['cv3', 44], ['cv4', 44],
        ['ch0', 44], ['ch1', 44], ['ch2', 44], ['ch3', 44],
        ['ring', 68], ['boul', 52], ['lake', 62], ['mountain', 78],
        ['strip', 46], ['strip-link', 52], ['city-west', 56], ['city-south', 56],
        ['west-sub-v', 60], ['west-sub-n', 56], ['west-sub-s', 56]
      ];
      this.cell = (HALF * 2) / HG;
      this.colCell = 36; this.cols = new Map();
      this.roads = ROADS.map(sampleRoad);
      this.roadById = {};
      for (let i = 0; i < this.roads.length; i++) this.roadById[this.roads[i].id] = this.roads[i];
      this.roadHash = makeRoadHash(this.roads, 28);
      this.hg = this._buildHeightGrid();
      this.ramps = RAMPS.map(function (r) { return { sx: r.sx, sz: r.sz, tx: r.tx, tz: r.tz, vx: -r.tz, vz: r.tx, len: r.len, w: r.w, h: r.h, base: 0 }; });
      for (let i = 0; i < this.ramps.length; i++) { const r = this.ramps[i]; r.base = this._gridHeight(r.sx, r.sz); }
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
      this._buildRamps();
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

    _gridHeight(x, z) {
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

    heightAt(x, z) {
      let h = this._gridHeight(x, z);
      const ramps = this.ramps;
      for (let i = 0; i < ramps.length; i++) {
        const r = ramps[i], dx = x - r.sx, dz = z - r.sz;
        const u = dx * r.tx + dz * r.tz;
        if (u < 0 || u > r.len) continue;
        const v = dx * r.vx + dz * r.vz;
        if (v < -r.w * 0.5 || v > r.w * 0.5) continue;
        const ry = r.base + r.h * (u / r.len);
        if (ry > h) h = ry;
      }
      return h;
    }

    /* ---------- Işık, gökyüzü, sis ---------- */
    _buildLights() {
      this.scene.add(new THREE.HemisphereLight(0xb2cff0, 0x262b38, 0.65));
      this.scene.add(new THREE.AmbientLight(0x8896b8, 0.06));
      const sun = new THREE.DirectionalLight(0xffcf9e, 3.4);
      const mx = NR.shadowSize || 2048;
      sun.castShadow = true;
      sun.shadow.mapSize.set(mx, mx);
      sun.shadow.bias = -0.00035;
      sun.shadow.normalBias = 0.028;
      const sc = sun.shadow.camera;
      sc.left = -88; sc.right = 88; sc.top = 88; sc.bottom = -88; sc.near = 1; sc.far = 560;
      sc.updateProjectionMatrix();
      this.scene.add(sun);
      this.scene.add(sun.target);
      this.sun = sun;
      this.sunDir = new THREE.Vector3(-0.5, 0.62, -0.6).normalize();
      this.scene.fog = new THREE.Fog(0xf0a07c, 190, 1600);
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
      this.scene.add(mk(1460, 2250, 4, -36, 190, lo, hi, md));
      this.scene.add(mk(2050, 3400, 4, -70, 390, [hz[0] * 0.72, hz[1] * 0.72, hz[2] * 0.78], [hz[0] * 0.92, hz[1] * 0.83, hz[2] * 0.85], md));
    }

    /* ---------- Arazi ---------- */
    _buildTerrain() {
      const T = HG, S = T + 1, step = (HALF * 2) / T;
      const pos = new Float32Array(S * S * 3), col = new Float32Array(S * S * 3), uv = new Float32Array(S * S * 2);
      const idx = new Uint32Array(T * T * 6);
      for (let j = 0; j < S; j++) {
        for (let i = 0; i < S; i++) {
          const x = -HALF + i * step, z = -HALF + j * step, k = j * S + i;
          let y = this._gridHeight(x, z);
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
      tex.repeat.set(8, 8);
      const geo = new THREE.CircleGeometry(170, 48);
      const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, opacity: 0.88, roughness: 0.06, metalness: 0.45, envMapIntensity: 1.35 });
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
      const texMeters = [14, 9];
      for (let ri = 0; ri < this.roads.length; ri++) {
        const rd = this.roads[ri], B = buckets[rd.surf], vM = texMeters[rd.surf];
        const base = B.pos.length / 3;
        // Tüm asfalt yollar aynı temiz yükseklikte → sıfır basamak/bozuk dikiş izi!
        const off = rd.surf === 0 ? 0.08 : 0.065;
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
          mat = new THREE.MeshStandardMaterial({
            map: tex, roughness: 1.0, roughnessMap: NR.Tex.roadRough(), metalness: 0.05,
            envMapIntensity: 1.15, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
          });
        } else {
          mat = new THREE.MeshStandardMaterial({
            map: dirtTexture(), roughness: 0.95, metalness: 0,
            polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
          });
        }
        const mesh = new THREE.Mesh(geo, mat);
        mesh.receiveShadow = true;
        mesh.name = s === 0 ? 'ow-road-asphalt' : 'ow-road-dirt';
        this.scene.add(mesh);
      }

      // Temiz kavşak tablaları + yaya geçitleri + şehir bloklarına yüksek kaldırım ve bordür
      const asphTex = NR.Tex.asphalt();
      const padMat = new THREE.MeshStandardMaterial({
        map: asphTex, roughness: 0.92, metalness: 0.04,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
      });
      const padGeo = new THREE.PlaneGeometry(16.6, 16.6);
      padGeo.rotateX(-Math.PI / 2);
      const pads = [], crosswalks = [];
      const addJunction = (x, z, size) => pads.push([x, this.heightAt(x, z) + 0.088, z, size / 16.6]);
      for (const x of CITY_X) for (const z of CITY_Z) {
        addJunction(x, z, 16.8);
        const y = this.heightAt(x, z) + 0.105;
        for (const s of [-1, 1]) {
          for (let k = -2.5; k <= 2.5; k += 1.0) {
            crosswalks.push([x + k * 2.0, y, z + s * 8.2, 0.85, 3.0]);
            crosswalks.push([x + s * 8.2, y, z + k * 2.0, 3.0, 0.85]);
          }
        }
      }
      // Ana dış kavşak tablaları (sıfır boşluk/tırtık!)
      const junctions = [
        [310, 130, 19], [580, 130, 18], [960, 130, 20],
        [-700, 230, 16], [-960, 230, 20], [-700, 30, 15], [-700, 560, 15],
        [-350, 560, 16], [-350, 670, 20], [-350, 860, 20],
        [310, 550, 15], [310, 670, 20], [310, 860, 20], [955, 670, 20],
        [120, -860, 20], [580, -860, 19], [960, -340, 19]
      ];
      for (const j of junctions) addJunction(j[0], j[1], j[2]);

      const padMesh = new THREE.InstancedMesh(padGeo, padMat, pads.length);
      const d = this._dummy;
      pads.forEach(function (p, i) {
        d.position.set(p[0], p[1], p[2]); d.rotation.set(0, 0, 0); d.scale.set(p[3], 1, p[3]); d.updateMatrix();
        padMesh.setMatrixAt(i, d.matrix);
      });
      padMesh.receiveShadow = true; padMesh.computeBoundingSphere();
      this.scene.add(padMesh);

      const cwGeo = new THREE.PlaneGeometry(1, 1); cwGeo.rotateX(-Math.PI / 2);
      const cwMat = new THREE.MeshStandardMaterial({
        color: 0xe6e4dc, roughness: 0.85,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3
      });
      const cwMesh = new THREE.InstancedMesh(cwGeo, cwMat, crosswalks.length);
      crosswalks.forEach(function (c, i) {
        d.position.set(c[0], c[1], c[2]); d.rotation.set(0, 0, 0); d.scale.set(c[3], 1, c[4]); d.updateMatrix();
        cwMesh.setMatrixAt(i, d.matrix);
      });
      cwMesh.receiveShadow = true; cwMesh.computeBoundingSphere();
      this.scene.add(cwMesh);

      // Kaldırımlar ve bordürler: her şehir bloğunu saran beton platform
      const swGeo = new THREE.BoxGeometry(1, 1, 1);
      const swMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.9, metalness: 0.02 });
      const swList = [];
      for (let ci = 0; ci < CITY_X.length - 1; ci++) {
        for (let cj = 0; cj < CITY_Z.length - 1; cj++) {
          const x0 = CITY_X[ci] + 7.2, x1 = CITY_X[ci + 1] - 7.2;
          const z0 = CITY_Z[cj] + 7.2, z1 = CITY_Z[cj + 1] - 7.2;
          const isPark = ci === 1 && cj === 1;
          swList.push([(x0 + x1) * 0.5, 0.08, (z0 + z1) * 0.5, x1 - x0, 0.22, z1 - z0, isPark ? 0x5c7d48 : 0x9a9fa5]);
        }
      }
      const swMesh = new THREE.InstancedMesh(swGeo, swMat, swList.length);
      const col = new THREE.Color();
      swList.forEach(function (s, i) {
        d.position.set(s[0], s[1], s[2]); d.rotation.set(0, 0, 0); d.scale.set(s[3], s[4], s[5]); d.updateMatrix();
        swMesh.setMatrixAt(i, d.matrix); swMesh.setColorAt(i, col.setHex(s[6]));
      });
      swMesh.receiveShadow = true; swMesh.computeBoundingSphere();
      this.scene.add(swMesh);
    }

    _snap(x, z, maxD) {
      return this.roadHash.nearest(x, z, maxD || 30);
    }

    /* ---------- Şehir (3 farklı yüksek çözünürlüklü mimari stil + gece yanan pencereler + batı banliyö!) ---------- */
    _buildCity() {
      this._bf0 = new Builder(); // Modern cam gökdelen
      this._bf1 = new Builder(); // Çağdaş apartman
      this._bf2 = new Builder(); // Klasik tuğla/taş apartman
      this._bs = new Builder(); this._be = new Builder();
      this._extraTrees = [];
      this._det = [];
      const rnd = U.rng(7041);
      const palGlass = [0xd4e0ec, 0xb9cce0, 0xc8d8e6, 0x9fb8cf, 0xe0e8f0];
      const palApt = [0xe8e2d6, 0xd9cfc0, 0xcfd6dc, 0xe5d8c8, 0xc8c0b4, 0xd8cec2];
      const palBrick = [0xdcb9a6, 0xcca08c, 0xd8c8b6, 0xc49c88, 0xdfd2c2];
      const builders = [this._bf0, this._bf1, this._bf2];
      const palettes = [palGlass, palApt, palBrick];

      for (let ci = 0; ci < 4; ci++) {
        for (let cj = 0; cj < 3; cj++) {
          const bx0 = CITY_X[ci], bx1 = CITY_X[ci + 1], bz0 = CITY_Z[cj], bz1 = CITY_Z[cj + 1];
          const midX = (bx0 + bx1) * 0.5, midZ = (bz0 + bz1) * 0.5;
          if (ci === 0 && cj === 2) { this._buildStadium(midX, midZ); continue; }
          if (ci === 1 && cj === 1) { this._buildPark(midX, midZ); continue; }
          // Kaldırım kenarından içeride temiz yerleşim
          const x0 = bx0 + 13, x1 = bx1 - 13;
          const z0 = bz0 + 13, z1 = bz1 - 13;
          const sw = (x1 - x0) / 2, sd = (z1 - z0) / 2;
          const isDowntown = (ci === 2 && cj === 1) || (ci === 2 && cj === 2) || (ci === 3 && cj === 1);
          const tallF = isDowntown ? 1.15 : (ci === 2 || ci === 3) ? 0.85 : ci === 1 ? 0.62 : 0.52;
          for (let a = 0; a < 2; a++) {
            for (let b = 0; b < 2; b++) {
              const cx = x0 + sw * (a + 0.5) + (rnd() - 0.5) * 2.5;
              const cz = z0 + sd * (b + 0.5) + (rnd() - 0.5) * 2.5;
              const w = 22 + rnd() * 6, d = 24 + rnd() * 8;
              const h = Math.round(11 + tallF * 42 * (0.72 + rnd() * 0.52));
              // Mimari stil: merkezde cam gökdelen ağırlıklı, dışarıda apartman & tuğla
              const style = isDowntown ? (rnd() < 0.62 ? 0 : rnd() < 0.6 ? 1 : 2)
                : (rnd() < 0.22 ? 0 : rnd() < 0.58 ? 1 : 2);
              const B = builders[style], pal = palettes[style];
              const hex = pal[Math.floor(rnd() * pal.length)];
              const tile = style === 0 ? 11.5 : 9.6;

              // Podyum (zemin kat ticari kaide) + ana gövde
              if (h > 18 && style !== 2) {
                const podH = 4.6;
                B.facadeBox(cx, 0.16, cz, w + 1.4, podH, d + 1.4, style === 0 ? 0x5c6672 : 0xbcb6aa, 12, true);
                B.facadeBox(cx, podH + 0.16, cz, w, h - podH, d, hex, tile, false);
              } else {
                B.facadeBox(cx, 0.16, cz, w, h, d, hex, tile, false);
              }
              this._det.push([cx, 0.18, cz, w, h, d, style]);

              // Gökdelen kademeli üst kütle + çatı teknik kulesi + anten
              if (h > 34 && rnd() < 0.72) {
                const h2 = Math.round(8 + rnd() * 16);
                const w2 = w * (0.62 + rnd() * 0.14), d2 = d * (0.62 + rnd() * 0.14);
                B.facadeBox(cx, h + 0.16, cz, w2, h2, d2, hex, tile, false);
                this._bs.plainBox(cx, h + h2 + 0.9, cz, w2 * 0.48, 1.5, d2 * 0.48, 0, 0x4b535e, 0x3b424c);
                if (h + h2 > 48) {
                  this._bs.cylinder(cx, h + h2 + 1.6, cz, 0.2, 0.08, 11, 6, 0xb8c0ca);
                  this._be.plainBox(cx, h + h2 + 12.8, cz, 0.5, 0.5, 0.5, 0, 0xff2b20);
                }
              } else if (h > 16) {
                this._bs.plainBox(cx + (rnd() - 0.5) * w * 0.25, h + 1.15, cz + (rnd() - 0.5) * d * 0.25, w * 0.36, 2.0, d * 0.36, 0, 0x5c636e, 0x484f59);
                if (rnd() < 0.35) {
                  // Çatı su deposu
                  const tx = cx - w * 0.24, tz = cz - d * 0.24;
                  this._bs.cylinder(tx, h + 1.2, tz, 1.25, 1.25, 2.2, 8, 0x705644, 0x544032);
                  this._bs.cylinder(tx, h + 3.4, tz, 1.4, 0.1, 1.0, 8, 0x3f464f);
                }
              }
              this.addBox(cx, cz, w / 2 + 0.9, d / 2 + 0.9, 0, h + 20);
            }
          }
          // Blok köşelerine küçük kaldırım ağaçları
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
            this._extraTrees.push([midX + sx * ((bx1 - bx0) * 0.5 - 10.5), midZ + sz * ((bz1 - bz0) * 0.5 - 10.5), 0]);
          }
        }
      }

      // Batı Banliyö & Lojistik/Apartman Bölgesi (Yeni bölge!)
      const subBlocks = [
        [-665, 130, 32, 22, 14, 1], [-665, 180, 26, 20, 11, 2],
        [-665, 290, 34, 24, 9, 2],  [-665, 355, 28, 22, 13, 1],
        [-665, 420, 32, 22, 10, 1], [-665, 490, 36, 24, 8, 0],
        [-585, 85, 24, 20, 14, 1],  [-585, 175, 24, 22, 16, 2],
        [-585, 285, 26, 20, 12, 1], [-585, 385, 26, 22, 10, 2],
        [-585, 490, 30, 22, 9, 1],  [-475, 470, 32, 24, 12, 2]
      ];
      for (const sb of subBlocks) {
        const x = sb[0], z = sb[1], w = sb[2], d = sb[3], h = sb[4], st = sb[5];
        const B = builders[st], pal = palettes[st];
        const gy = this.heightAt(x, z);
        B.facadeBox(x, gy - 0.5, z, w, h + 0.5, d, pal[Math.floor(rnd() * pal.length)], 9.6, false);
        this._det.push([x, gy, z, w, h, d, st]);
        this.addBox(x, z, w / 2 + 0.4, d / 2 + 0.4, 0, h + 2);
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
        this.addCircle(px, pz, 0.7, 25);
      }
      this.addBox(cx, cz, 25, 24, 0);
      this.addBox(cx, cz - 29, 19, 7, 0);
      this.addBox(cx, cz + 29, 19, 7, 0);
    }

    _buildPark(cx, cz) {
      const fx = cx - 14, fz = cz;
      this._bs.cylinder(fx, 0.02, fz, 3.4, 3.6, 0.8, 10, 0xcfd4da, 0x9fb8c8);
      this._bs.cylinder(fx, 0.8, fz, 0.7, 0.45, 2.2, 8, 0xd8dde4, 0xaeb8c4);
      this.addCircle(fx, fz, 3.8, 1.3);
      const wx = cx + 9, wz = cz;
      this._anchors.park = [wx, wz];
      this._bs.beam([wx - 8, 0, wz], [wx - 1.0, 14.8, wz], 0.7, 0xc9ced6);
      this._bs.beam([wx + 8, 0, wz], [wx + 1.0, 14.8, wz], 0.7, 0xc9ced6);
      this._bs.beam([wx - 4.6, 7.4, wz], [wx + 4.6, 7.4, wz], 0.5, 0xb9bfc8);
      this.addBox(wx, wz, 9, 2.6, 0, 15);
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
      // Gözlem kulesi (dağ manzarası — genişletilmiş Alp dağı tepesi)
      const nv = this._snap(-135, -485, 50);
      if (nv) {
        let rx = -nv.tz, rz = nv.tx, tx = nv.x + rx * 14, tz = nv.z + rz * 14;
        const chk = this._snap(tx, tz, 16);
        if (chk && chk.d < chk.hw + 4) { tx = nv.x - rx * 14; tz = nv.z - rz * 14; }
        const gy = this.heightAt(tx, tz);
        this._bs.cylinder(tx, gy - 1.5, tz, 3.6, 2.4, 36.5, 12, 0xd7dbe0, 0xbfc5cc);
        this._bs.cylinder(tx, gy + 32.6, tz, 3.4, 5.8, 2.4, 12, 0x9aa5b4, 0xe4e8ee);
        this._bs.cylinder(tx, gy + 35.0, tz, 5.8, 5.8, 0.55, 12, 0xe4e8ee);
        this._bs.cylinder(tx, gy + 35.55, tz, 5.2, 0.5, 3.6, 12, 0xc95b3c);
        this._bs.cylinder(tx, gy + 39.0, tz, 0.22, 0.12, 10, 6, 0xcfd4da);
        this.addCircle(tx, tz, 4.4, 40);
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3b30, toneMapped: false, transparent: true }));
        beacon.position.set(tx, gy + 49.4, tz);
        this.scene.add(beacon);
        this._beacon = beacon;
        this._anchors.viewpoint = [tx, tz];
      }
      // Deniz feneri + iskele (göl kıyısı)
      const lx = LAKE.x + Math.cos(0.75) * 168, lz = LAKE.z + Math.sin(0.75) * 168;
      const lgy = this.heightAt(lx, lz);
      this._bs.cylinder(lx, lgy - 1, lz, 2.9, 2.4, 5.0, 12, 0xe8e6e0);
      this._bs.cylinder(lx, lgy + 4.0, lz, 2.35, 2.15, 3.2, 12, 0xc0392b);
      this._bs.cylinder(lx, lgy + 7.2, lz, 2.15, 1.95, 3.2, 12, 0xe8e6e0);
      this._bs.cylinder(lx, lgy + 10.4, lz, 1.95, 1.75, 3.2, 12, 0xc0392b);
      this._bs.cylinder(lx, lgy + 13.6, lz, 1.75, 1.55, 3.2, 12, 0xe8e6e0);
      this._bs.cylinder(lx, lgy + 16.8, lz, 2.6, 2.6, 0.5, 12, 0x3a4048);
      this._bs.cylinder(lx, lgy + 17.3, lz, 1.4, 1.4, 0.45, 10, 0x3a4048);
      this._be.cylinder(lx, lgy + 17.75, lz, 1.15, 1.15, 2.1, 10, 0xfff0b8, 0xfff0b8);
      this._bs.cylinder(lx, lgy + 19.85, lz, 1.6, 0.15, 1.8, 10, 0xc0392b);
      this.addCircle(lx, lz, 3.2, 22);
      this._anchors.lighthouse = [lx, lz];
      // Ahşap iskele göle uzanır
      const px0 = LAKE.x + Math.cos(0.95) * 165, pz0 = LAKE.z + Math.sin(0.95) * 165;
      const px1 = LAKE.x + Math.cos(0.95) * 120, pz1 = LAKE.z + Math.sin(0.95) * 120;
      this._bs.beam([px0, 0.05, pz0], [px1, 0.05, pz1], 0.35, 0x6e4f35, 0x5c422c);
      this._bs.plainBox((px0 + px1) * 0.5, 0.28, (pz0 + pz1) * 0.5, 4.2, 0.3, 46, Math.atan2(px1 - px0, pz1 - pz0), 0x7d5a3c, 0x8f6b4a);
      // Yel değirmenleri / rüzgar türbinleri
      const mills = [[-480, -340], [-180, -720], [320, -480], [720, -460], [-820, -420], [760, 420]];
      this._millBlades = [];
      for (let mi = 0; mi < mills.length; mi++) {
        const mx = mills[mi][0], mz = mills[mi][1];
        const near = this._snap(mx, mz, 34);
        if (near && near.d < near.hw + 10) continue;
        const gy = this.heightAt(mx, mz);
        this._bs.cylinder(mx, gy - 1.5, mz, 2.0, 1.05, 12.6, 10, 0xe8dfcc, 0xcfc4ae);
        this._bs.cylinder(mx, gy + 11.1, mz, 1.35, 0.2, 2.0, 10, 0x8a4a3a);
        this.addCircle(mx, mz, 2.4, 14);
        const grp = new THREE.Group();
        grp.position.set(mx, gy + 11.6, mz);
        grp.rotation.y = Math.atan2(-mx, -mz);
        const B = new Builder();
        B.sphere(0, 0, 0.25, 0.55, 0.55, 0.5, 8, 4, function () { return [0.3, 0.25, 0.22]; });
        for (let k = 0; k < 4; k++) {
          const a = k * Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a);
          B.beam([0, 0, 0.4], [ca * 7.2, sa * 7.2, 0.4], 0.22, 0x8a7a66);
          const nx = -sa, ny = ca;
          const p0 = [ca * 1.4 + nx * 0.35, sa * 1.4 + ny * 0.35, 0.55], p1 = [ca * 6.8 + nx * 0.35, sa * 6.8 + ny * 0.35, 0.55];
          const p2 = [ca * 6.8 + nx * 1.45, sa * 6.8 + ny * 1.45, 0.55], p3 = [ca * 1.8 + nx * 1.45, sa * 1.8 + ny * 1.45, 0.55];
          B.quad(p0, p1, p2, p3, [0, 0, -1], null, [0.93, 0.88, 0.8]);
          B.quad(p0, p1, p2, p3, [0, 0, 3], null, [0.78, 0.72, 0.64]);
        }
        const bm = B.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
        grp.add(bm);
        this.scene.add(grp);
        this._millBlades.push(bm);
      }
      // Benzin istasyonu (Gün Batımı Bulvarı)
      const st = this._snap(60, 130, 30);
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
        this.addBox(sh[0], sh[1], 5.7, 3.0, yaw, 4.5);
        // pompalar
        for (const o of [[-3.2, 0], [3.2, 0]]) {
          const q = L(o[0], o[1]);
          this._bs.plainBox(q[0], gy + 0.75, q[1], 0.9, 1.5, 0.6, yaw, 0xc0392b, 0xe0e4e8);
          this.addCircle(q[0], q[1], 0.6, 2);
        }
        this._anchors.station = [gx, gz, gy];
        // tabela direği
        const sg = L(8.2, 6.5);
        this._bs.beam([sg[0], gy, sg[1]], [sg[0], gy + 6.2, sg[1]], 0.35, 0x414954);
        this._bs.plainBox(sg[0], gy + 6.4, sg[1], 4.6, 2.0, 0.3, yaw, 0x1e3350, 0x162844);
        this.addCircle(sg[0], sg[1], 0.45, 7.4);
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
        this._bf1.facadeBox(x, gy - 1.4, z, w, h + 1.4, d, hex, 8.5, true);
        const top = gy + h, ry = top + 2.1, rc = rgb(rh);
        this._bs.quad([x - w / 2 - 0.4, top, z - d / 2 - 0.4], [x + w / 2 + 0.4, top, z - d / 2 - 0.4], [x + w / 2 + 0.4, ry, z], [x - w / 2 - 0.4, ry, z], [x, top - 1, z], null, rc);
        this._bs.quad([x + w / 2 + 0.4, top, z + d / 2 + 0.4], [x - w / 2 - 0.4, top, z + d / 2 + 0.4], [x - w / 2 - 0.4, ry, z], [x + w / 2 + 0.4, ry, z], [x, top - 1, z], null, rc);
        this._bs.tri([x - w / 2, top, z - d / 2], [x - w / 2, top, z + d / 2], [x - w / 2, ry, z], [x + 1, top, z], rc);
        this._bs.tri([x + w / 2, top, z + d / 2], [x + w / 2, top, z - d / 2], [x + w / 2, ry, z], [x - 1, top, z], rc);
        this.addBox(x, z, w / 2 + 0.3, d / 2 + 0.3, 0, h + 2.2);
      }
    }

    /* ---------- Çiftlik ve havaalanı ---------- */
    _buildFarmAirport() {
      const fields = [
        [570, 690, 250, 360, 0xb99a3e], [710, 840, 250, 360, 0x6f9a3c],
        [570, 690, 385, 510, 0x6e5334], [710, 840, 385, 510, 0xc9a94a]
      ];
      for (const f of fields) {
        const c = rgb(f[4]);
        this._bs.quad([f[0], 0.34, f[2]], [f[1], 0.34, f[2]], [f[1], 0.34, f[3]], [f[0], 0.34, f[3]], [0.5 * (f[0] + f[1]), 0, 0.5 * (f[2] + f[3])], null, c);
      }
      const barns = [[700, 372, 20, 8.0, 12], [600, 372, 14, 6.2, 9], [740, 528, 16, 6.8, 11]];
      for (const b of barns) {
        const x = b[0], z = b[1], w = b[2], h = b[3], d = b[4];
        const gy = this.heightAt(x, z), hex = 0x9c3a2e;
        this._bf2.facadeBox(x, gy - 0.8, z, w, h + 0.8, d, hex, 8, true);
        const top = gy + h, ry = top + 3.0, rc = rgb(0x4b4f58);
        this._bs.quad([x - w / 2 - 0.5, top, z - d / 2 - 0.5], [x + w / 2 + 0.5, top, z - d / 2 - 0.5], [x + w / 2 + 0.5, ry, z], [x - w / 2 - 0.5, ry, z], [x, top - 1, z], null, rc);
        this._bs.quad([x + w / 2 + 0.5, top, z + d / 2 + 0.5], [x - w / 2 - 0.5, top, z + d / 2 + 0.5], [x - w / 2 - 0.5, ry, z], [x + w / 2 + 0.5, ry, z], [x, top - 1, z], null, rc);
        this._bs.tri([x - w / 2, top, z - d / 2], [x - w / 2, top, z + d / 2], [x - w / 2, ry, z], [x + 1, top, z], rc);
        this._bs.tri([x + w / 2, top, z + d / 2], [x + w / 2, top, z - d / 2], [x + w / 2, ry, z], [x - 1, top, z], rc);
        this.addBox(x, z, w / 2 + 0.3, d / 2 + 0.3, 0);
      }
      const rnd = U.rng(5151);
      for (let i = 0; i < 12; i++) {
        const x = 580 + rnd() * 100, z = 524 + rnd() * 14;
        const y = this.heightAt(x, z);
        this._bs.cylinder(x, y - 0.1, z, 1.25, 1.25, 1.6, 10, 0xd8b24a, 0xc9a23c);
        this.addCircle(x, z, 1.35, 2);
      }
      this._anchors.farm = [660, 405];
      // Havaalanı hangarları + kontrol kulesi
      const hangars = [[-80, 636], [0, 636], [490, 636], [620, 636]];
      for (const hp of hangars) {
        const x = hp[0], z = hp[1];
        this._bs.plainBox(x, 0.3 + 4.2, z, 28, 8.4, 19, 0, 0xb8bcc2, 0x9aa0a8);
        this._bs.quad([x - 10, 0.3, z + 9.6], [x + 10, 0.3, z + 9.6], [x + 10, 0.3 + 6.4, z + 9.6], [x - 10, 0.3 + 6.4, z + 9.6], [x, 3, z + 4], null, rgb(0x2f3742));
        this.addBox(x, z, 14.3, 9.8, 0, 9);
      }
      // Kontrol kulesi
      this._bs.plainBox(110, 0.3 + 11, 634, 6.5, 22, 6.5, 0, 0xdce0e6, 0xc0c6ce);
      this._bs.plainBox(110, 23.6, 634, 9.5, 3.6, 9.5, 0, 0x263848, 0xe6e8ec);
      this._be.plainBox(110, 23.6, 638.8, 8.4, 2.2, 0.2, 0, 0xffd898);
      this.addBox(110, 634, 4.8, 4.8, 0, 26);
      // park halindeki uçaklar
      for (const pl of [[180, 646], [560, 646]]) {
        const px = pl[0], pz = pl[1], py = 0.3;
        this._bs.plainBox(px, py + 1.5, pz, 8.8, 1.7, 1.8, 0, 0xf2f3f5, 0xe6e8ec);
        this._bs.plainBox(px - 0.4, py + 1.5, pz, 12.2, 0.22, 1.6, 0, 0xf2f3f5, 0xf2f3f5);
        this._bs.plainBox(px + 3.8, py + 2.6, pz, 1.6, 1.9, 0.2, 0, 0xe5533c, 0xe5533c);
        this._bs.plainBox(px - 4.4, py + 1.5, pz, 1.0, 1.1, 1.0, 0, 0x2a3442, 0x2a3442);
        this.addBox(px, pz, 6.0, 1.4, 0, 3.5);
      }
      // rüzgar gülü
      this._bs.beam([45, 0.3, 640], [45, 7.2, 640], 0.16, 0xcfd4da);
      this._bs.beam([45, 7.0, 640], [48.2, 6.8, 640.8], 0.55, 0xff7a2b);
      this.addCircle(45, 640, 0.4);
    }

    /* ---------- Zıplama rampaları ---------- */
    _buildRamps() {
      const B = this._bs;
      for (let i = 0; i < RAMPS.length; i++) {
        const r = RAMPS[i], base = this._gridHeight(r.sx, r.sz);
        const fx = r.tx, fz = r.tz, rx = -fz, rz = fx, hw = r.w * 0.5;
        const P = function (u, v, y) { return [r.sx + fx * u + rx * v, y, r.sz + fz * u + rz * v]; };
        const center = P(r.len * 0.5, 0, base + r.h * 0.3);
        // yaklaşma + rampa + iniş koridoru: asfalt şerit, kenar çizgileri, kesikli sarı orta çizgi
        const u0 = -30, u1 = r.len + 38, hwP = hw + 3.5, padY = base + 0.04, lnY = base + 0.075;
        const below = P(r.len * 0.5, 0, base - 1);
        B.quad(P(u0, -hwP, padY), P(u1, -hwP, padY), P(u1, hwP, padY), P(u0, hwP, padY), below, null, rgb(0x3b3f46));
        const edge = rgb(0xe8e6dc);
        for (let s = -1; s <= 1; s += 2) {
          const v0 = s * (hwP - 0.38), v1 = s * (hwP - 0.16);
          B.quad(P(u0, v0, lnY), P(u1, v0, lnY), P(u1, v1, lnY), P(u0, v1, lnY), below, null, edge);
        }
        const dash = rgb(0xffcf33);
        for (let u = u0 + 2; u < u1 - 2; u += 4) {
          if (u + 2 > -1 && u < r.len + 1) continue;
          B.quad(P(u, -0.14, lnY), P(u + 2, -0.14, lnY), P(u + 2, 0.14, lnY), P(u, 0.14, lnY), below, null, dash);
        }
        const bands = 8, band = r.len / bands;
        for (let b = 0; b < bands; b++) {
          const u0 = b * band, u1 = u0 + band, y0 = base + r.h * (u0 / r.len), y1 = base + r.h * (u1 / r.len);
          const col = rgb(b % 2 ? 0x262a30 : 0xffcf33);
          B.quad(P(u0, -hw, y0), P(u0, hw, y0), P(u1, hw, y1), P(u1, -hw, y1), P(r.len * 0.5, 0, base - 0.6), null, col);
        }
        const side = rgb(0x4a5058), dark = rgb(0x30343b);
        B.tri(P(0, -hw, base), P(r.len, -hw, base), P(r.len, -hw, base + r.h), center, side);
        B.tri(P(0, hw, base), P(r.len, hw, base + r.h), P(r.len, hw, base), center, side);
        B.quad(P(r.len, -hw, base), P(r.len, hw, base), P(r.len, hw, base + r.h), P(r.len, -hw, base + r.h), P(r.len - 2, 0, base + r.h * 0.6), null, dark);
      }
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
        this.addBox(px, pz, 6.1, 0.7, th, 10);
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
        this.addCircle(x, z, 0.6, (pine ? 8.6 : 6.6) * s);
      };
      const ok = (x, z, margin) => {
        if (Math.abs(x) > HALF - 30 || Math.abs(z) > HALF - 30) return false;
        if (rectMask(x, z, CITY_BOUNDS.x0 - 4, CITY_BOUNDS.x1 + 4, CITY_BOUNDS.z0 - 4, CITY_BOUNDS.z1 + 4, 6) > 0.05) return false;
        if (rectMask(x, z, -720, -550, 20, 580, 6) > 0.05) return false;
        if (rectMask(x, z, 560, 855, 240, 545, 4) > 0.05) return false;
        if (rectMask(x, z, -365, 960, 618, 775, 4) > 0.05) return false;
        const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
        if (dl < LAKE.sand + 8) return false;
        const near = this._snap(x, z, 32);
        if (near && near.d < near.hw + margin) return false;
        return true;
      };
      const dens = (x, z) => {
        let p = 0.24;
        if (z < -120 && z > -820 && x > -840 && x < 860) p = z > -460 ? 0.85 : 0.48;
        else if (x > 360 && z > -540 && z < 160) p = 0.7;
        else if (Math.hypot(x - LAKE.x, z - LAKE.z) < 380) p = 0.42;
        else if (Math.abs(x) > 880 || Math.abs(z) > 780) p = 0.55;
        return p;
      };
      const rnd = U.rng(1207);
      let placed = 0, tries = 0;
      while (placed < 2100 && tries < 42000) {
        tries++;
        const x = (rnd() * 2 - 1) * (HALF - 30), z = (rnd() * 2 - 1) * (HALF - 30);
        if (rnd() > dens(x, z)) continue;
        if (!ok(x, z, 5.2)) continue;
        const y = this.heightAt(x, z);
        if (y > 58) continue;
        const pine = (z < -180 || y > 11) ? rnd() < 0.8 : rnd() < 0.22;
        add(x, z, pine, 0.75 + rnd() * 0.8, 0.82 + rnd() * 0.36);
        placed++;
      }
      // Yol kenarı ağaçları
      const roadIds = ['boul', 'lake', 'mountain', 'dirt', 'city-west', 'city-south', 'strip', 'dirt-boul', 'west-sub-v'];
      for (const id of roadIds) {
        const rd = this.roadById[id];
        if (!rd) continue;
        for (let i = 0; i < rd.n; i += 5) {
          if (rnd() > 0.6) continue;
          const side = rnd() < 0.5 ? 1 : -1;
          const off = rd.hw + 5.5 + rnd() * 9;
          const x = rd.xs[i] - rd.tzs[i] * side * off, z = rd.zs[i] + rd.txs[i] * side * off;
          if (!ok(x, z, 4.8)) continue;
          const y = this.heightAt(x, z);
          if (y > 58) continue;
          add(x, z, (z < -180 || y > 11) ? rnd() < 0.8 : rnd() < 0.3, 0.72 + rnd() * 0.7, 0.82 + rnd() * 0.36);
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
      for (const pair of this.lampRoads) addRoad(pair[0], pair[1]);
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
      const defs = [[-160, 108, -280], [420, 120, 80], [-560, 96, 120], [320, 94, 710], [640, 112, -460], [-740, 102, 540]];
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
      for (let i = 0; i < 16; i++) {
        const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.62 + rnd() * 0.25, depthWrite: false, fog: false });
        const sp = new THREE.Sprite(mat);
        const x = -1800 + rnd() * 3600, z = -1700 + rnd() * 3200, y = 200 + rnd() * 190;
        const w = 260 + rnd() * 240;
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
        ['boul', 0.44, 'Bulvar Hız Tuzağı'],
        ['strip', 0.50, 'Drag Pisti Hız Tuzağı'],
        ['strip', 0.78, 'Havaalanı Son Hız'],
        ['ring', -1, 'Güney Otoyol Hız Tuzağı', 0, 860],
        ['ring', -1, 'Kuzey Otoyol Hız Tuzağı', 0, -860],
        ['ring', -1, 'Batı Otoyol Hız Tuzağı', -960, 0],
        ['mountain', 0.55, 'Alp Yolu Hız Tuzağı'],
        ['lake', 0.58, 'Zümrüt Göl Hız Tuzağı']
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
      const cityRaw = [[-540, 130], [-540, 230], [-540, 330], [-350, 330], [-160, 330], [-160, 230], [-160, 130], [-350, 130], [-520, 130]];
      const cityCps = [];
      for (let i = 0; i < cityRaw.length; i++) {
        const n = this._snap(cityRaw[i][0], cityRaw[i][1], 30);
        cityCps.push({ x: n ? n.x : cityRaw[i][0], z: n ? n.z : cityRaw[i][1] });
      }
      this.sprints = [
        { id: 'city', name: 'Şehir Sprinti', limit: 68, start: { x: -540, z: 58, dx: 0, dz: 1, hw: 7 }, cps: cityCps, cooldown: 0, prev: null },
        mkRoadSprint('mountain', 'Alp Tırmanışı', 'mountain', 0.02, 0.96, 8, 132),
        mkRoadSprint('lake', 'Zümrüt Göl Turu', 'lake', 0.02, 0.94, 6, 76),
        mkRoadSprint('strip', 'Havaalanı Drag', 'strip', 0.04, 0.94, 5, 42)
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
      [0.05, 0.16, 0.27, 0.38, 0.50, 0.61, 0.72, 0.83, 0.94].forEach(function (f, i) { onRoad('ring', f, i % 2 === 0 ? 4.0 : -4.0); });
      [0.08, 0.20, 0.32, 0.44, 0.56, 0.68, 0.80, 0.92].forEach(function (f) { onRoad('mountain', f, 0); });
      [0.12, 0.34, 0.56, 0.78, 0.92].forEach(function (f) { onRoad('lake', f, 0); });
      [0.15, 0.40, 0.65, 0.90].forEach(function (f) { onRoad('dirt', f, 0); });
      [0.20, 0.50, 0.80].forEach(function (f) { onRoad('strip', f, 0); });
      [0.25, 0.65].forEach(function (f) { onRoad('boul', f, 0); });
      onRoad('west-sub-v', 0.45, 0);
      onRoad('city-south', 0.45, 0);
      list.push([-397.5, 224]);
      list.push([-492.5, 330]);
      if (this._anchors.viewpoint) list.push([this._anchors.viewpoint[0] + 6.0, this._anchors.viewpoint[1] - 3.0]);
      if (this._anchors.farm) list.push(this._anchors.farm);
      if (this._anchors.station) list.push([this._anchors.station[0], this._anchors.station[1]]);
      if (this._anchors.lighthouse) list.push([this._anchors.lighthouse[0] + 5.6, this._anchors.lighthouse[1] + 4.4]);
      onRoad('strip-link', 0.5, 0);
      onRoad('city-west', 0.5, 0);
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
      this.buildingEmissiveMats = [];
      const specs = [
        [this._bf0, 0, 1001, 0.35, 0.25, 2.2],  // Cam gökdelen: parlak, yansıtıcı, gece ofis ışıkları
        [this._bf1, 1, 2002, 0.85, 0.04, 1.9],  // Modern apartman: mat sıva, sıcak ev ışıkları
        [this._bf2, 2, 3003, 0.92, 0.03, 1.8]   // Tuğla/taş apartman: dokulu, sıcak ışıklı
      ];
      for (const sp of specs) {
        const B = sp[0];
        if (!B || !B.pos.length) continue;
        const tex = createArchFacade(sp[1], sp[2]);
        const mat = new THREE.MeshStandardMaterial({
          map: tex.map,
          roughnessMap: tex.roughnessMap,
          emissive: new THREE.Color(0xffffff),
          emissiveMap: tex.emissiveMap,
          emissiveIntensity: 0,
          vertexColors: true,
          roughness: sp[3],
          metalness: sp[4]
        });
        mat.userData.nightBoost = sp[5];
        this.buildingEmissiveMats.push(mat);
        NR.addStaticCells(this.scene, B.mesh(mat));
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
      const n = this._snap(-115, 130, 30);
      if (n) {
        const rx = -n.tz, rz = n.tx;
        this.spawn = { x: n.x + rx * 3.8, z: n.z + rz * 3.8, yaw: Math.atan2(-n.tx, -n.tz) };
      } else {
        this.spawn = { x: -115, z: 134, yaw: -Math.PI / 2 };
      }
    }

    _buildTraffic() {
      const cpts = [];
      const C = [[-540, 130], [-160, 130], [-160, 330], [-540, 330]];
      for (let i = 0; i < 4; i++) {
        const c0 = C[(i + 3) % 4], c = C[i], c1 = C[(i + 1) % 4];
        const u0x = Math.sign(c[0] - c0[0]), u0z = Math.sign(c[1] - c0[1]);
        const u1x = Math.sign(c1[0] - c[0]), u1z = Math.sign(c1[1] - c[1]);
        cpts.push([c[0] - u0x * 16, c[1] - u0z * 16], [c[0], c[1]], [c[0] + u1x * 16, c[1] + u1z * 16]);
        const mx = (c[0] + c1[0]) / 2, mz = (c[1] + c1[1]) / 2;
        if (i % 2 === 0) cpts.push([mx, (c[1] + c1[1]) / 2]);
        else cpts.push([(c[0] + c1[0]) / 2, mz]);
      }
      const cityLoop = sampleRoad({ id: 'tcity', pts: cpts, closed: true, w: 6 });
      const paths = [
        { road: this.roadById.ring, n: 8, lane: 4.0, sp: [16, 24] },
        { road: this.roadById.lake, n: 3, lane: 2.8, sp: [11, 15] },
        { road: cityLoop, n: 3, lane: 3.0, sp: [8, 11] }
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
        water: { x: LAKE.x, z: LAKE.z, r: LAKE.r + 6 },
        stars: this.stars,
        gates: this.sprintGates,
        target: this.targetMarker
      };
    }

    /* ---------- Yüzey ve yol sorguları ---------- */
    surfaceAt(x, z) {
      const ramps = this.ramps;
      if (ramps) {
        for (let i = 0; i < ramps.length; i++) {
          const r = ramps[i], dx = x - r.sx, dz = z - r.sz;
          const u = dx * r.tx + dz * r.tz;
          if (u < -30 || u > r.len + 38) continue;
          const v = dx * r.vx + dz * r.vz;
          if (Math.abs(v) <= r.w * 0.5 + 3.5) return 0;
        }
      }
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
      if (c.h === undefined) c.h = c.t === 0 ? 8 : 120;
      c.top = this.heightAt(c.x, c.z) + c.h;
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
    addCircle(x, z, r, h) { this.addCollider({ t: 0, x: x, z: z, r: r, h: h }); }
    addBox(x, z, hw, hl, rot, h) { this.addCollider({ t: 1, x: x, z: z, hw: hw, hl: hl, rot: rot || 0, h: h }); }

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
            if (car.y > c.top + 0.25) continue;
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
      if (dist > 1280) {
        const nx = -car.x / dist, nz = -car.z / dist;
        car.x += nx * (dist - 1280); car.z += nz * (dist - 1280);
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
      car.vy = 0; car.airborne = false; car.airTime = 0;
      car._visPitch = null; car._visRoll = null;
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
      car.vy = 0; car.airborne = false; car.airTime = 0;
      car._visPitch = null; car._visRoll = null;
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
          if (other === p && p.y > this.heightAt(t.x, t.z) + 1.9) continue;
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
        if (p.y > this.heightAt(t.x, t.z) + 1.7) continue;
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
          if (vn > 2.4 && game._breakDrift) game._breakDrift();
          if (game._rumble) game._rumble(Math.min(0.6, vn * 0.05), Math.min(0.3, vn * 0.025), 140);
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
        if (game._breakDrift) game._breakDrift();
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
          if (NR.Garage) NR.Garage.addCredits(100, 'Yıldız Topladın');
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
            if (NR.Garage) NR.Garage.addCredits(200, 'Hız Tuzağı Rekoru');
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
            if (NR.Garage) NR.Garage.addCredits(isBest ? 400 : 200, sp.name);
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
