/* NİTRO ROTASI — prosedürel yarış otomobilleri (5 ayrı gövde stili; harici model/doku yok)
   Stiller: coupe (klasik spor kupası), wedge (süper otomobil),
            rally (ralli hatchback), gt (uzun kaputlu GT), stock (klasik kaslı stok otomobil)
   Gövdeler kesit (loft) yöntemiyle üretilir: yumuşak hatlı kaporta, cam kabin, tavan paneli,
   sütunlar, çamurluk kemerleri, kapı yuvarlağı (kavisli), jantlar ve stile özel ayrıntılar.
   Tüm stiller aynı aks açıklığı / tekerlek konumlarını kullanır (fizik değişmez). */
(function () {
  'use strict';

  let shared = null;

  function getShared() {
    if (shared) return shared;
    // Lastik: yuvarlatılmış omuzlu profil (Lathe) — ekseni X'e çevrilir
    const prof = [
      [0.262, -0.150], [0.318, -0.156], [0.354, -0.128], [0.371, -0.065],
      [0.371, 0.065], [0.354, 0.128], [0.318, 0.156], [0.262, 0.150]
    ].map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    const tireGeo = new THREE.LatheGeometry(prof, 24);
    tireGeo.rotateZ(Math.PI / 2);

    // Çamurluk kemeri (üst yarım halka, YZ düzleminde)
    const arc = Math.PI * 1.08;
    const archGeo = new THREE.TorusGeometry(0.452, 0.05, 5, 16, arc);
    archGeo.rotateZ(Math.PI / 2 - arc / 2);
    archGeo.rotateY(Math.PI / 2);

    shared = {
      dark: new THREE.MeshStandardMaterial({ color: 0x14171d, roughness: 0.72, metalness: 0.18 }),
      carbon: new THREE.MeshStandardMaterial({ color: 0x1b2029, roughness: 0.32, metalness: 0.62 }),
      rubber: new THREE.MeshStandardMaterial({ color: 0x101216, roughness: 0.92, metalness: 0.05 }),
      glass: new THREE.MeshStandardMaterial({
        color: 0x2c4d6c, roughness: 0.06, metalness: 0.45,
        emissive: 0x0c1d2e, emissiveIntensity: 0.75
      }),
      chrome: new THREE.MeshStandardMaterial({ color: 0xdfe5ee, roughness: 0.08, metalness: 1.0 }),
      exhaust: new THREE.MeshStandardMaterial({ color: 0x9aa4b2, roughness: 0.24, metalness: 0.92 }),
      headlight: new THREE.MeshBasicMaterial({ color: 0xfff3cf, toneMapped: false }),
      amber: new THREE.MeshBasicMaterial({ color: 0xffa63a, toneMapped: false }),
      flameOuter: new THREE.MeshBasicMaterial({
        color: 0x4fd8ff, transparent: true, opacity: 0.88,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
      }),
      flameInner: new THREE.MeshBasicMaterial({
        color: 0xfff1c4, transparent: true, opacity: 0.95,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
      }),
      tireGeo: tireGeo,
      archGeo: archGeo,
      rimGeo: new THREE.CylinderGeometry(0.262, 0.262, 0.30, 20),
      rimMats: {
        steel: new THREE.MeshStandardMaterial({ color: 0x8a94a2, roughness: 0.34, metalness: 0.82 }),
        dark: new THREE.MeshStandardMaterial({ color: 0x30363f, roughness: 0.30, metalness: 0.85 }),
        white: new THREE.MeshStandardMaterial({ color: 0xeef1f4, roughness: 0.40, metalness: 0.30 }),
        gold: new THREE.MeshStandardMaterial({ color: 0xd0a63c, roughness: 0.28, metalness: 0.88 }),
        chrome: new THREE.MeshStandardMaterial({ color: 0xdde3ec, roughness: 0.10, metalness: 0.96 })
      },
      rimFaceMat: null,
      flameGeo: null
    };
    shared.rimFaceMat = new THREE.MeshStandardMaterial({
      map: NR.Tex.wheelFace(), metalness: 0.55, roughness: 0.32
    });
    shared.flameGeo = new THREE.ConeGeometry(0.11, 0.95, 8);
    shared.flameGeo.translate(0, 0.475, 0);
    return shared;
  }

  /* ================= Kesit (loft) yardımcıları ================= */
  const BODY_SX = [0.76, 0.93, 0.985, 1.0, 1.0, 0.975, 0.86];
  const BODY_SY = [0.0, 0.09, 0.24, 0.46, 0.68, 0.86, 1.0];

  // Gövde halkası: [z, w, yb, yt, crown] → 16 nokta (ön→arka sıralı halkalar için)
  function bodyRing(st) {
    const z = st[0], w = st[1], yb = st[2], yt = st[3], cr = st[4], h = yt - yb;
    const pts = [[0, yb, z]];
    for (let k = 0; k < 7; k++) pts.push([BODY_SX[k] * w, yb + BODY_SY[k] * h, z]);
    pts.push([0, yt + cr, z]);
    for (let k = 6; k >= 0; k--) pts.push([-BODY_SX[k] * w, yb + BODY_SY[k] * h, z]);
    return pts;
  }

  // Kabin halkası: [z, wBase, wTop, yb, yt, crown] → 12 nokta
  function cabinRing(st) {
    const z = st[0], w = st[1], wt = st[2], yb = st[3], yt = st[4], cr = st[5], h = yt - yb;
    const pts = [
      [0, yb, z],
      [0.86 * w, yb, z],
      [w, yb + 0.22 * h, z],
      [wt + 0.34 * (w - wt), yb + 0.55 * h, z],
      [wt + 0.08 * (w - wt), yb + 0.85 * h, z],
      [wt, yt, z],
      [0, yt + cr, z]
    ];
    for (let k = 5; k >= 1; k--) pts.push([-pts[k][0], pts[k][1], z]);
    return pts; // 12
  }

  // Halkaları birleştirip yumuşak normalli ağ üretir; uçlar isteğe bağlı kapatılır
  function loftMesh(rings, mat, capFront, capBack, noShadow) {
    const R = rings[0].length;
    const pos = [];
    for (let i = 0; i < rings.length; i++) {
      for (let j = 0; j < R; j++) { const p = rings[i][j]; pos.push(p[0], p[1], p[2]); }
    }
    const idx = [];
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < R; j++) {
        const j1 = (j + 1) % R;
        const a = i * R + j, b = i * R + j1, c = (i + 1) * R + j, d = (i + 1) * R + j1;
        idx.push(a, b, c, b, d, c);
      }
    }
    // Yön doğrulama: sağ yan örneği dışa (+x) bakmalı
    {
      const a = rings[1][3], b = rings[1][4], c = rings[2][3];
      const uy = b[1] - a[1], uz = b[2] - a[2], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy;
      if (nx < 0) for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
    }
    function addCap(ringIndex, dirZ, bulge, capMat) {
      const ring = rings[ringIndex];
      let cy = 0, cz = 0, cx = 0;
      for (let j = 0; j < R; j++) { cy += ring[j][1]; cz += ring[j][2]; cx += ring[j][0]; }
      cy /= R; cz /= R; cx /= R;
      const ci = pos.length / 3;
      const C = [0, cy, cz + dirZ * bulge];
      pos.push(C[0], C[1], C[2]);
      const base = ringIndex * R;
      for (let j = 0; j < R; j++) {
        const j1 = (j + 1) % R;
        const A = ring[j], B = ring[j1];
        const nz = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
        if (nz * dirZ >= 0) idx.push(ci, base + j, base + j1); else idx.push(ci, base + j1, base + j);
      }
    }
    if (capFront) addCap(0, -1, capFront);
    if (capBack) addCap(rings.length - 1, 1, capBack);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = !noShadow; m.receiveShadow = false;
    return m;
  }

  function sampleSt(st, z) {
    const n = st.length;
    if (z <= st[0][0]) return st[0];
    if (z >= st[n - 1][0]) return st[n - 1];
    for (let i = 0; i < n - 1; i++) {
      if (z <= st[i + 1][0]) {
        const a = st[i], b = st[i + 1], t = (z - a[0]) / ((b[0] - a[0]) || 1);
        return [z, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t, a[4] + (b[4] - a[4]) * t];
      }
    }
    return st[n - 1];
  }
  // Üst yüzey yüksekliği (x konumunda, kubbe yaklaşımı)
  function surfY(st, z, x) {
    const s = sampleSt(st, z), w = s[1], yt = s[3], cr = s[4];
    const f = Math.min(1, Math.abs(x) / (0.86 * w + 1e-4));
    return yt + cr * Math.cos(f * Math.PI / 2);
  }

  function makeStripesMesh(st, ranges, k0, k1, mat) {
    const pos = [];
    for (let s = -1; s <= 1; s += 2) {
      for (let r = 0; r < ranges.length; r++) {
        const z0 = ranges[r][0], z1 = ranges[r][1];
        const n = Math.max(2, Math.ceil((z1 - z0) / 0.12));
        const rows = [];
        for (let i = 0; i <= n; i++) {
          const z = z0 + (z1 - z0) * (i / n);
          const ss = sampleSt(st, z), w = ss[1], yt = ss[3], cr = ss[4];
          const a = k0 * w, b = k1 * w;
          const ya = yt + cr * Math.cos(Math.min(1, k0 / 0.86) * Math.PI / 2) + 0.017;
          const yb = yt + cr * Math.cos(Math.min(1, k1 / 0.86) * Math.PI / 2) + 0.017;
          rows.push([[s * a, ya, z], [s * b, yb, z]]);
        }
        for (let i = 0; i < n; i++) {
          const p00 = rows[i][0], p01 = rows[i][1], p10 = rows[i + 1][0], p11 = rows[i + 1][1];
          if (s > 0) {
            pos.push(p00[0], p00[1], p00[2], p10[0], p10[1], p10[2], p01[0], p01[1], p01[2]);
            pos.push(p01[0], p01[1], p01[2], p10[0], p10[1], p10[2], p11[0], p11[1], p11[2]);
          } else {
            pos.push(p00[0], p00[1], p00[2], p01[0], p01[1], p01[2], p10[0], p10[1], p10[2]);
            pos.push(p01[0], p01[1], p01[2], p11[0], p11[1], p11[2], p10[0], p10[1], p10[2]);
          }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = false; m.receiveShadow = false;
    return m;
  }

  /* ================= Stil tanımları ================= */
  // st: [z, yarıGenişlik, altY, üstY(kemer), taç]; ön (-z) → arka (+z)
  function specCoupe() {
    return {
      name: 'coupe',
      st: [
        [-2.27, 0.44, 0.50, 0.57, 0.015], [-2.16, 0.74, 0.40, 0.665, 0.03], [-2.00, 0.89, 0.30, 0.775, 0.04],
        [-1.72, 0.95, 0.26, 0.84, 0.05], [-1.40, 0.98, 0.25, 0.86, 0.05], [-1.05, 0.955, 0.24, 0.875, 0.05],
        [-0.55, 0.95, 0.23, 0.885, 0.05], [0.00, 0.955, 0.23, 0.895, 0.05], [0.55, 0.965, 0.24, 0.90, 0.05],
        [1.05, 0.995, 0.25, 0.91, 0.05], [1.42, 1.005, 0.26, 0.92, 0.05], [1.80, 0.975, 0.27, 0.915, 0.045],
        [2.04, 0.945, 0.29, 0.90, 0.04], [2.26, 0.86, 0.33, 0.86, 0.03]
      ],
      cab: [
        [-0.66, 0.76, 0.70, 0.855, 0.875, 0.01], [-0.40, 0.79, 0.54, 0.855, 1.13, 0.02],
        [-0.05, 0.80, 0.52, 0.855, 1.305, 0.03], [0.36, 0.80, 0.51, 0.855, 1.325, 0.03],
        [0.74, 0.80, 0.50, 0.855, 1.27, 0.025], [1.22, 0.79, 0.52, 0.855, 1.06, 0.02],
        [1.78, 0.76, 0.68, 0.87, 0.90, 0.01]
      ],
      roof: [2, 4], pillars: 'ac', pilW: 0.055, pilD: 0.05, cabMat: null,
      plateY: 0.615, stripes: [[-1.96, -0.78], [1.84, 2.13]], stripeK: [0.24, 0.42], roofStripes: true,
      exh: { x: 0.45, y: 0.35, z: 2.255, extra: [] },
      mirror: [0.985, 0.935, -0.47]
    };
  }

  function specWedge() {
    return {
      name: 'wedge',
      st: [
        [-2.30, 0.50, 0.36, 0.45, 0.012], [-2.18, 0.80, 0.27, 0.525, 0.02], [-1.98, 0.93, 0.22, 0.605, 0.025],
        [-1.64, 0.955, 0.20, 0.685, 0.03], [-1.40, 0.975, 0.19, 0.73, 0.03], [-1.05, 0.945, 0.19, 0.785, 0.035],
        [-0.55, 0.94, 0.19, 0.82, 0.035], [0.00, 0.96, 0.19, 0.845, 0.035], [0.55, 1.00, 0.20, 0.865, 0.035],
        [1.05, 1.012, 0.21, 0.885, 0.04], [1.42, 1.008, 0.22, 0.90, 0.04], [1.82, 0.98, 0.24, 0.90, 0.04],
        [2.06, 0.955, 0.27, 0.88, 0.035], [2.28, 0.86, 0.32, 0.82, 0.025]
      ],
      cab: [
        [-0.86, 0.77, 0.72, 0.79, 0.815, 0.01], [-0.56, 0.79, 0.52, 0.80, 1.06, 0.02],
        [-0.18, 0.80, 0.50, 0.81, 1.175, 0.025], [0.22, 0.80, 0.49, 0.82, 1.195, 0.025],
        [0.58, 0.80, 0.50, 0.83, 1.14, 0.02], [0.95, 0.79, 0.55, 0.84, 0.97, 0.015],
        [1.24, 0.77, 0.66, 0.85, 0.885, 0.01]
      ],
      roof: [2, 4], pillars: 'ac', pilW: 0.055, pilD: 0.05, cabMat: null,
      plateY: 0.60, stripes: [[-2.02, -0.98]], stripeK: [0.26, 0.38], roofStripes: false,
      exh: { x: 0.36, y: 0.42, z: 2.30, extra: [] },
      mirror: [0.985, 0.86, -0.58]
    };
  }

  function specRally() {
    return {
      name: 'rally',
      st: [
        [-2.10, 0.50, 0.40, 0.50, 0.02], [-2.01, 0.80, 0.31, 0.64, 0.03], [-1.84, 0.91, 0.27, 0.79, 0.035],
        [-1.58, 0.95, 0.25, 0.86, 0.04], [-1.40, 0.975, 0.25, 0.885, 0.04], [-1.05, 0.945, 0.25, 0.90, 0.04],
        [-0.55, 0.935, 0.25, 0.915, 0.04], [0.00, 0.94, 0.25, 0.925, 0.04], [0.58, 0.95, 0.26, 0.935, 0.04],
        [1.05, 0.99, 0.27, 0.945, 0.04], [1.42, 1.0, 0.27, 0.95, 0.04], [1.78, 0.975, 0.29, 0.945, 0.035],
        [2.00, 0.94, 0.31, 0.92, 0.03], [2.10, 0.88, 0.34, 0.88, 0.025]
      ],
      cab: [
        [-1.00, 0.77, 0.72, 0.895, 0.915, 0.01], [-0.72, 0.80, 0.62, 0.895, 1.29, 0.02],
        [-0.40, 0.81, 0.585, 0.895, 1.415, 0.03], [0.05, 0.81, 0.58, 0.895, 1.445, 0.03],
        [0.52, 0.81, 0.575, 0.90, 1.445, 0.03], [0.98, 0.805, 0.57, 0.905, 1.40, 0.025],
        [1.50, 0.79, 0.58, 0.91, 1.10, 0.02], [1.92, 0.77, 0.68, 0.90, 0.935, 0.01]
      ],
      roof: [2, 5], pillars: 'abc', pilW: 0.06, pilD: 0.05, cabMat: null,
      plateY: 0.63, stripes: [[-1.82, -1.02], [1.86, 2.07]], stripeK: [0.24, 0.40], roofStripes: true,
      exh: { x: 0.46, y: 0.36, z: 2.12, extra: [] },
      mirror: [0.99, 1.04, -0.72]
    };
  }

  function specGt() {
    return {
      name: 'gt',
      st: [
        [-2.26, 0.44, 0.48, 0.55, 0.015], [-2.15, 0.75, 0.38, 0.645, 0.03], [-1.98, 0.90, 0.29, 0.76, 0.04],
        [-1.68, 0.955, 0.25, 0.825, 0.045], [-1.40, 0.975, 0.24, 0.85, 0.05], [-1.00, 0.955, 0.23, 0.865, 0.05],
        [-0.50, 0.945, 0.23, 0.88, 0.05], [0.00, 0.955, 0.23, 0.89, 0.05], [0.55, 0.975, 0.24, 0.905, 0.05],
        [1.05, 1.005, 0.25, 0.92, 0.05], [1.42, 1.01, 0.26, 0.93, 0.05], [1.82, 0.975, 0.27, 0.925, 0.045],
        [2.06, 0.945, 0.29, 0.905, 0.04], [2.28, 0.86, 0.33, 0.855, 0.03]
      ],
      cab: [
        [-0.72, 0.76, 0.70, 0.855, 0.875, 0.01], [-0.46, 0.79, 0.54, 0.855, 1.10, 0.02],
        [-0.12, 0.80, 0.51, 0.855, 1.265, 0.03], [0.30, 0.80, 0.50, 0.855, 1.295, 0.03],
        [0.72, 0.80, 0.50, 0.855, 1.25, 0.025], [1.24, 0.79, 0.52, 0.855, 1.05, 0.02],
        [1.80, 0.76, 0.68, 0.87, 0.90, 0.01]
      ],
      roof: [2, 4], pillars: 'ac', pilW: 0.055, pilD: 0.05, cabMat: null,
      plateY: 0.615, stripes: [[-1.98, -0.84], [1.86, 2.15]], stripeK: [0.24, 0.40], roofStripes: true,
      exh: { x: 0.44, y: 0.36, z: 2.275, extra: [[0.64, 0.36, 2.275], [-0.64, 0.36, 2.275]] },
      mirror: [0.985, 0.935, -0.50]
    };
  }

  function specStock() {
    return {
      name: 'stock',
      st: [
        [-2.22, 0.66, 0.34, 0.54, 0.015], [-2.14, 0.87, 0.29, 0.67, 0.02], [-1.96, 0.935, 0.26, 0.78, 0.025],
        [-1.60, 0.955, 0.25, 0.83, 0.03], [-1.40, 0.97, 0.25, 0.855, 0.03], [-1.05, 0.95, 0.25, 0.875, 0.03],
        [-0.55, 0.95, 0.25, 0.895, 0.03], [0.00, 0.955, 0.25, 0.905, 0.03], [0.60, 0.96, 0.26, 0.915, 0.03],
        [1.05, 0.985, 0.27, 0.925, 0.03], [1.42, 0.99, 0.27, 0.925, 0.03], [1.82, 0.965, 0.28, 0.915, 0.03],
        [2.04, 0.94, 0.31, 0.895, 0.03], [2.24, 0.88, 0.35, 0.855, 0.025]
      ],
      cab: [
        [-0.80, 0.77, 0.72, 0.88, 0.90, 0.01], [-0.56, 0.80, 0.62, 0.88, 1.24, 0.015],
        [-0.36, 0.81, 0.615, 0.88, 1.375, 0.02], [0.10, 0.81, 0.615, 0.88, 1.395, 0.02],
        [0.58, 0.81, 0.61, 0.88, 1.385, 0.02], [0.98, 0.80, 0.59, 0.885, 1.26, 0.015],
        [1.42, 0.78, 0.62, 0.89, 0.95, 0.01]
      ],
      roof: [2, 4], pillars: 'abc', pilW: 0.075, pilD: 0.055, cabMat: null,
      plateY: 0.635, stripes: [[-1.92, -0.86], [1.46, 2.12]], stripeK: [0.22, 0.40], roofStripes: true,
      exh: { x: 0.46, y: 0.36, z: 2.245, extra: [] },
      mirror: [1.0, 0.99, -0.50]
    };
  }

  /* ================= Araç oluşturucu ================= */
  function createCar(def, isPlayer) {
    const S = getShared();
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);

    const style = def.style || 'coupe';
    const paint = new THREE.MeshStandardMaterial({ color: def.color, metalness: 0.55, roughness: 0.25 });
    const accent = new THREE.MeshStandardMaterial({ color: def.accent, metalness: 0.35, roughness: 0.4 });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: def.accent, metalness: 0.35, roughness: 0.42,
      side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    });
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xc4202e, toneMapped: false });
    const rimSide = S.rimMats[def.rim] || S.rimMats.steel;

    let spec;
    if (style === 'wedge') spec = specWedge();
    else if (style === 'rally') spec = specRally();
    else if (style === 'gt') spec = specGt();
    else if (style === 'stock') spec = specStock();
    else spec = specCoupe();

    const st = spec.st;
    const cab = spec.cab;

    // --- küçük yardımcılar ---
    function addBox(w, h, d, x, y, z, mat, o) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z);
      if (o) {
        if (o.rx) mesh.rotation.x = o.rx;
        if (o.ry) mesh.rotation.y = o.ry;
        if (o.rz) mesh.rotation.z = o.rz;
      }
      mesh.castShadow = !o || o.shadow !== false;
      mesh.receiveShadow = false;
      body.add(mesh);
      return mesh;
    }
    function addCyl(rTop, rBot, h, seg, x, y, z, mat, o) {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat);
      mesh.position.set(x, y, z);
      if (o) {
        if (o.rx) mesh.rotation.x = o.rx;
        if (o.ry) mesh.rotation.y = o.ry;
        if (o.rz) mesh.rotation.z = o.rz;
      }
      mesh.castShadow = !o || o.shadow !== false;
      mesh.receiveShadow = false;
      body.add(mesh);
      return mesh;
    }
    function addBeam(x1, y1, z1, x2, y2, z2, bw, bd, mat, noShadow) {
      const dx = x2 - x1, dy = y2 - y1, dz = z2 - z1;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.001;
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, len + 0.03, bd), mat);
      m.position.set((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / len, dy / len, dz / len));
      m.castShadow = !noShadow; m.receiveShadow = false;
      body.add(m);
      return m;
    }

    // --- 1) Kaporta (loft) ---
    const bodyRings = st.map(bodyRing);
    const bodyMesh = loftMesh(bodyRings, paint,
      style === 'stock' ? 0.03 : 0.028,
      style === 'rally' ? 0.018 : 0.02, false);
    body.add(bodyMesh);

    // --- 2) Cam kabin + tavan paneli + sütunlar ---
    const cabRings = cab.map(cabinRing);
    const glassMesh = loftMesh(cabRings, S.glass, 0.004, 0.004, false);
    body.add(glassMesh);

    const rF = spec.roof[0], rR = spec.roof[1];
    const roofRings = [];
    for (let i = rF; i <= rR; i++) {
      const c = cab[i];
      roofRings.push(cabinRing([c[0], c[1] + 0.018, c[2] + 0.016, c[4] - 0.075, c[4] + 0.016, c[5] + 0.004]));
    }
    const roofMesh = loftMesh(roofRings, paint, 0.016, 0.016, false);
    body.add(roofMesh);

    // A ve C sütunları (boya) + varsa B sütunu (koyu)
    const c0 = cab[0], cF = cab[rF], cR = cab[rR], cN = cab[cab.length - 1];
    for (const sg of [1, -1]) {
      addBeam(sg * c0[1] * 0.88, c0[3] + 0.03, c0[0] + 0.03, sg * cF[2], cF[4] + 0.012, cF[0] + 0.01,
        spec.pilW, spec.pilD, paint, false);
      addBeam(sg * cR[2], cR[4] + 0.012, cR[0] - 0.01, sg * cN[1] * 0.88, cN[3] + 0.03, cN[0] - 0.03,
        spec.pilW * 1.05, spec.pilD, paint, false);
      if (spec.pillars.indexOf('b') >= 0) {
        const zB = (cF[0] + cR[0]) * 0.5 + 0.06;
        let wB = cF[2], ytB = cF[4];
        for (let i = rF; i <= rR; i++) { if (cab[i][0] <= zB) { wB = cab[i][2]; ytB = cab[i][4]; } }
        addBeam(sg * cF[1] * 0.93, cF[3] + 0.02, zB, sg * wB * 1.01, ytB + 0.012, zB,
          spec.pilW * 0.85, 0.035, S.dark, false);
      }
    }

    // Tavan şeritleri
    if (spec.roofStripes) {
      const zA = cF[0] + 0.16, zB = cR[0] - 0.16;
      const roofY = Math.max(cF[4], cR[4]) + 0.028;
      if (zB - zA > 0.3) {
        for (const sx of [0.22, -0.22]) {
          addBox(0.17, 0.014, zB - zA, sx, roofY, (zA + zB) / 2, stripeMat, { shadow: false });
        }
      }
    }

    // --- 3) Kaput / bagaj şeritleri ---
    if (spec.stripes && spec.stripes.length) {
      body.add(makeStripesMesh(st, spec.stripes, spec.stripeK[0], spec.stripeK[1], stripeMat));
    }

    // --- 4) Tekerlekler + çamurluk kemerleri ---
    const wheels = [];
    const wheelDefs = [
      { x: 0.9, z: -1.4, front: true }, { x: -0.9, z: -1.4, front: true },
      { x: 0.9, z: 1.42, front: false }, { x: -0.9, z: 1.42, front: false }
    ];
    for (const wd of wheelDefs) {
      const pivot = new THREE.Group();
      pivot.position.set(wd.x, 0.37, wd.z);
      group.add(pivot);
      const spinner = new THREE.Group();
      pivot.add(spinner);
      const tire = new THREE.Mesh(S.tireGeo, S.rubber);
      tire.castShadow = true;
      spinner.add(tire);
      const rim = new THREE.Mesh(S.rimGeo, [rimSide, S.rimFaceMat, S.rimFaceMat]);
      rim.castShadow = true;
      spinner.add(rim);
      wheels.push({ pivot: pivot, spinner: spinner, front: wd.front });
      // kemer
      const aw = sampleSt(st, wd.z)[1] - 0.006;
      const arch = new THREE.Mesh(S.archGeo, S.dark);
      arch.position.set(wd.x > 0 ? aw : -aw, 0.37, wd.z);
      arch.castShadow = false; arch.receiveShadow = false;
      body.add(arch);
    }

    // --- 5) Kapı numarası yuvarlağı (kavisli yüzey) ---
    const numTex = NR.Tex.numberPlate(def.number);
    const numMat = new THREE.MeshBasicMaterial({
      map: numTex, transparent: true, toneMapped: false, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    });
    const numR = sampleSt(st, 0.2)[1] + 0.018;
    const halfA = 0.30; // radyan yarım açı (~0.29 m yarıçap)
    for (const sg of [1, -1]) {
      const g = new THREE.CylinderGeometry(numR, numR, 0.56, 10, 1, true, sg * Math.PI / 2 - halfA, halfA * 2);
      const m = new THREE.Mesh(g, numMat);
      m.position.set(0, spec.plateY, 0.2);
      body.add(m);
    }

    // --- 6) Egzozlar + nitro alevleri ---
    const exGeo = new THREE.CylinderGeometry(0.062, 0.062, 0.20, 10);
    const exList = [[spec.exh.x, spec.exh.y, spec.exh.z], [-spec.exh.x, spec.exh.y, spec.exh.z]].concat(spec.exh.extra || []);
    for (const e of exList) {
      const ex = new THREE.Mesh(exGeo, S.exhaust);
      ex.rotation.x = Math.PI / 2;
      ex.position.set(e[0], e[1], e[2]);
      body.add(ex);
    }
    const flames = [];
    for (const sg of [1, -1]) {
      const fg = new THREE.Group();
      fg.position.set(sg * spec.exh.x, spec.exh.y + 0.02, spec.exh.z + 0.08);
      const outer = new THREE.Mesh(S.flameGeo, S.flameOuter); outer.rotation.x = Math.PI / 2;
      const inner = new THREE.Mesh(S.flameGeo, S.flameInner); inner.rotation.x = Math.PI / 2;
      inner.scale.set(0.55, 0.72, 0.55);
      fg.add(outer); fg.add(inner);
      fg.visible = false;
      body.add(fg);
      flames.push(fg);
    }

    // --- 7) Aynalar ---
    const mm = spec.mirror;
    const mw = sampleSt(st, mm[2])[1];
    for (const sg of [1, -1]) {
      addBox(0.10, 0.03, 0.05, sg * (mm[0] - 0.06), mm[1] - 0.02, mm[2] + 0.03, S.dark, { shadow: false });
      addBox(0.17, 0.085, 0.11, sg * mm[0], mm[1], mm[2], paint);
      addBox(0.02, 0.058, 0.085, sg * (mm[0] + 0.088), mm[1], mm[2] - 0.004, S.glass, { shadow: false });
    }

    /* ================= Stile özel ayrıntılar ================= */
    if (style === 'coupe') {
      // Yuvarlak farlar (krom çerçeveli)
      for (const sg of [1, -1]) {
        addCyl(0.128, 0.128, 0.05, 14, sg * 0.60, 0.655, -2.155, S.chrome, { rx: Math.PI / 2 });
        addCyl(0.102, 0.102, 0.074, 14, sg * 0.60, 0.655, -2.165, S.headlight, { rx: Math.PI / 2, shadow: false });
      }
      // Ön ızgara + krom tamponlar
      addBox(0.78, 0.11, 0.05, 0, 0.50, -2.205, S.dark, { shadow: false });
      addBox(1.42, 0.065, 0.09, 0, 0.385, -2.22, S.chrome);
      addBox(1.5, 0.06, 0.09, 0, 0.40, 2.285, S.chrome);
      // Kaput havalandırmaları
      for (const sg of [1, -1]) {
        addBox(0.20, 0.014, 0.44, sg * 0.30, surfY(st, -1.34, 0.30) + 0.006, -1.34, S.carbon, { rx: -0.10, shadow: false });
      }
      // Arka panel + stop lambaları
      addBox(1.46, 0.17, 0.06, 0, 0.735, 2.245, S.dark);
      for (const sg of [1, -1]) {
        addBox(0.46, 0.085, 0.09, sg * 0.47, 0.745, 2.255, tailMat, { shadow: false });
        addBox(0.14, 0.085, 0.09, sg * 0.15, 0.745, 2.255, S.amber, { shadow: false });
      }
      addBox(0.62, 0.035, 0.07, 0, 0.605, 2.25, S.carbon);
      // Ördek kuyruğu
      addBox(1.42, 0.045, 0.24, 0, 0.965, 2.15, paint, { rx: -0.20 });
      addBox(1.46, 0.03, 0.07, 0, 0.995, 2.265, S.carbon, { rx: -0.20, shadow: false });
    } else if (style === 'wedge') {
      // Kama burun: splitter, alt ızgara, ince farlar
      addBox(1.94, 0.05, 0.36, 0, 0.205, -2.11, S.carbon);
      addBox(1.10, 0.10, 0.08, 0, 0.345, -2.215, S.dark);
      addBox(0.42, 0.05, 0.07, 0, 0.47, -2.215, S.dark);
      for (const sg of [1, -1]) {
        const y = surfY(st, -2.02, 0.56) + 0.004;
        addBox(0.36, 0.04, 0.075, sg * 0.56, y, -2.02, S.dark, { rx: -0.30, shadow: false });
        addBox(0.30, 0.032, 0.05, sg * 0.55, y + 0.022, -2.025, S.headlight, { rx: -0.30, shadow: false });
      }
      // Yan hava girişleri
      const zw = 0.78, ww = sampleSt(st, zw)[1];
      for (const sg of [1, -1]) {
        addBox(0.035, 0.20, 0.52, sg * (ww + 0.004), 0.645, zw, S.dark, { shadow: false });
        addBox(0.03, 0.035, 0.55, sg * (ww + 0.022), 0.545, zw, accent, { shadow: false });
        addBox(0.03, 0.03, 0.55, sg * (ww + 0.02), 0.752, zw, accent, { shadow: false });
      }
      // Arka ızgara paneli + tam genişlik stop çubuğu + ızgara
      addBox(1.44, 0.20, 0.06, 0, 0.68, 2.255, S.dark);
      for (let k = -3; k <= 3; k++) addBox(0.022, 0.17, 0.03, k * 0.18, 0.68, 2.29, S.carbon, { shadow: false });
      addBox(1.30, 0.05, 0.06, 0, 0.685, 2.295, tailMat, { shadow: false });
      addBox(1.5, 0.10, 0.10, 0, 0.34, 2.28, S.carbon);
      // Dev arka kanat (kova boynu)
      for (const sg of [1, -1]) {
        addBox(0.065, 0.38, 0.20, sg * 0.42, 1.08, 2.04, S.carbon, { rx: 0.32 });
        addBox(0.05, 0.26, 0.56, sg * 1.0, 1.285, 2.045, accent, { rx: 0.10 });
      }
      addBox(2.04, 0.055, 0.56, 0, 1.28, 2.04, S.carbon, { rx: 0.10 });
      for (const sg of [1, -1]) addBox(0.05, 0.10, 0.02, sg * 0.50, 1.33, 2.075, accent, { shadow: false });
    } else if (style === 'rally') {
      // Ön: geniş splitter, ızgara, sis farları, kaput havalandırması
      addBox(1.92, 0.07, 0.26, 0, 0.245, -2.02, S.carbon);
      addBox(0.86, 0.12, 0.05, 0, 0.53, -2.085, S.dark, { shadow: false });
      for (const sg of [1, -1]) {
        const y = surfY(st, -1.94, 0.56);
        addBox(0.34, 0.085, 0.06, sg * 0.56, y - 0.015, -1.945, S.dark, { rx: -0.3, shadow: false });
        addBox(0.28, 0.06, 0.07, sg * 0.56, y + 0.005, -1.95, S.headlight, { rx: -0.3, shadow: false });
        addCyl(0.065, 0.065, 0.06, 10, sg * 0.58, 0.42, -2.05, S.headlight, { rx: Math.PI / 2, shadow: false });
        addCyl(0.082, 0.082, 0.04, 10, sg * 0.58, 0.42, -2.03, S.dark, { rx: Math.PI / 2, shadow: false });
      }
      // Kaput scoop
      addBox(0.52, 0.07, 0.46, 0, surfY(st, -1.35, 0) + 0.02, -1.35, S.dark, { rx: -0.08 });
      addBox(0.40, 0.035, 0.05, 0, surfY(st, -1.56, 0) + 0.04, -1.565, S.carbon, { shadow: false });
      // Tavan scoop + 4'lü ışık barı
      addBox(0.46, 0.085, 0.40, 0, 1.505, -0.12, S.dark, { shadow: false });
      addBox(1.14, 0.05, 0.07, 0, 1.478, -0.46, S.carbon, { shadow: false });
      for (const lx of [-0.40, -0.135, 0.135, 0.40]) {
        addCyl(0.095, 0.095, 0.09, 10, lx, 1.487, -0.50, S.carbon, { rx: Math.PI / 2, shadow: false });
        addCyl(0.072, 0.072, 0.02, 10, lx, 1.487, -0.55, S.headlight, { rx: Math.PI / 2, shadow: false });
      }
      // Büyük ralli kanadı
      for (const sg of [1, -1]) {
        addBox(0.065, 0.40, 0.16, sg * 0.58, 1.28, 1.93, S.carbon, { rx: 0.18 });
        addBox(0.045, 0.24, 0.46, sg * 0.90, 1.51, 1.95, accent, { rx: 0.10 });
      }
      addBox(1.84, 0.055, 0.46, 0, 1.505, 1.95, S.carbon, { rx: 0.10 });
      // Çamurluk sürtme önleyici (mudflap) + marşpiyel
      for (const sg of [1, -1]) {
        addBox(0.30, 0.24, 0.035, sg * 0.90, 0.27, -0.93, S.dark, { shadow: false });
        addBox(0.30, 0.24, 0.035, sg * 0.91, 0.27, 1.90, S.dark, { shadow: false });
        addBox(0.07, 0.10, 1.30, sg * 0.872, 0.26, 0.20, S.carbon, { shadow: false });
      }
      // Dikey stop lambaları + arka panel
      for (const sg of [1, -1]) {
        addBox(0.20, 0.30, 0.07, sg * 0.66, 0.74, 2.075, tailMat, { shadow: false });
        addBox(0.10, 0.10, 0.075, sg * 0.36, 0.70, 2.085, S.amber, { shadow: false });
      }
      addBox(1.0, 0.13, 0.05, 0, 0.70, 2.075, S.dark);
      addBox(1.1, 0.11, 0.09, 0, 0.33, 2.13, S.carbon);
    } else if (style === 'gt') {
      // Uzun kaput: oval ızgara, ince farlar, kaput menfezleri
      addBox(0.92, 0.15, 0.06, 0, 0.50, -2.19, S.dark);
      addBox(0.98, 0.022, 0.03, 0, 0.575, -2.225, S.chrome, { shadow: false });
      addBox(0.98, 0.022, 0.03, 0, 0.50, -2.225, S.chrome, { shadow: false });
      addBox(0.98, 0.022, 0.03, 0, 0.425, -2.225, S.chrome, { shadow: false });
      addBox(1.5, 0.055, 0.08, 0, 0.30, -2.19, S.carbon);
      for (const sg of [1, -1]) {
        const y = surfY(st, -2.03, 0.58);
        addBox(0.38, 0.07, 0.07, sg * 0.58, y - 0.006, -2.03, S.dark, { rx: -0.36, shadow: false });
        addBox(0.32, 0.045, 0.06, sg * 0.58, y + 0.008, -2.045, S.headlight, { rx: -0.36, shadow: false });
        // kaput menfezleri
        addBox(0.24, 0.016, 0.52, sg * 0.34, surfY(st, -1.20, 0.34) + 0.008, -1.20, S.carbon, { rx: -0.10, shadow: false });
        for (let k = 0; k < 3; k++) addBox(0.20, 0.012, 0.035, sg * 0.34, surfY(st, -1.06 - k * 0.13, 0.34) + 0.022, -1.06 - k * 0.13, S.dark, { rx: -0.10, shadow: false });
        // ön çamurluk arkası havalandırma + aksan
        addBox(0.03, 0.16, 0.44, sg * 0.956, 0.655, -0.80, S.dark, { shadow: false });
        addBox(0.028, 0.035, 0.46, sg * 0.971, 0.565, -0.80, accent, { shadow: false });
      }
      // Krom pencere çerçevesi alt çizgisi
      // Arka: geniş stop lambaları + krom çubuk + ördek kuyruğu + 4 egzoz
      addBox(1.50, 0.15, 0.06, 0, 0.765, 2.255, S.dark);
      for (const sg of [1, -1]) {
        addBox(0.48, 0.075, 0.09, sg * 0.49, 0.775, 2.265, tailMat, { shadow: false });
        addBox(0.10, 0.075, 0.09, sg * 0.20, 0.775, 2.265, S.amber, { shadow: false });
      }
      addBox(1.54, 0.028, 0.03, 0, 0.70, 2.30, S.chrome, { shadow: false });
      addBox(1.56, 0.05, 0.30, 0, 0.955, 2.14, paint, { rx: -0.24 });
      addBox(1.56, 0.028, 0.10, 0, 1.015, 2.27, S.carbon, { rx: -0.24, shadow: false });
      addBox(1.5, 0.08, 0.10, 0, 0.345, 2.27, S.carbon);
    } else if (style === 'stock') {
      // Klasik: krom tamponlar, büyük ızgara, 4 yuvarlak far, kaput scoop
      addBox(1.74, 0.13, 0.20, 0, 0.395, -2.20, S.chrome);
      addBox(1.76, 0.13, 0.20, 0, 0.395, 2.235, S.chrome);
      addBox(0.78, 0.19, 0.06, 0, 0.545, -2.185, S.dark);
      addBox(0.86, 0.028, 0.035, 0, 0.605, -2.215, S.chrome, { shadow: false });
      addBox(0.86, 0.028, 0.035, 0, 0.545, -2.215, S.chrome, { shadow: false });
      addBox(0.86, 0.028, 0.035, 0, 0.485, -2.215, S.chrome, { shadow: false });
      for (const lx of [-0.70, -0.53, 0.53, 0.70]) {
        addCyl(0.098, 0.098, 0.06, 12, lx, 0.535, -2.155, S.chrome, { rx: Math.PI / 2 });
        addCyl(0.080, 0.080, 0.07, 12, lx, 0.535, -2.165, S.headlight, { rx: Math.PI / 2, shadow: false });
      }
      // Kaput scoop + bel çizgisi
      addBox(0.44, 0.075, 0.62, 0, surfY(st, -1.32, 0) + 0.022, -1.32, S.dark, { rx: -0.06 });
      addBox(0.30, 0.03, 0.05, 0, surfY(st, -1.58, 0) + 0.045, -1.605, S.carbon, { shadow: false });
      for (const sg of [1, -1]) {
        addBox(0.018, 0.055, 3.3, sg * (sampleSt(st, 0.0)[1] - 0.028), 0.775, 0.05, accent, { shadow: false });
        // yan egzoz
        addCyl(0.048, 0.048, 2.0, 8, sg * 0.893, 0.325, 0.35, S.chrome, { rx: Math.PI / 2 });
      }
      // Arka panel + stop lambaları
      addBox(1.44, 0.15, 0.05, 0, 0.71, 2.215, S.dark);
      for (const sg of [1, -1]) {
        addBox(0.46, 0.085, 0.075, sg * 0.47, 0.72, 2.235, tailMat, { shadow: false });
        addBox(0.46, 0.085, 0.075, -sg * 0.47, 0.72, 2.235, tailMat, { shadow: false });
      }
      addBox(0.28, 0.04, 0.07, 0, 0.72, 2.245, S.amber, { shadow: false });
      // Ördek kuyruğu
      addBox(1.62, 0.055, 0.28, 0, 0.945, 2.10, paint, { rx: -0.22 });
      addBox(1.66, 0.028, 0.09, 0, 0.99, 2.235, S.chrome, { rx: -0.22, shadow: false });
    }

    return {
      def: def,
      isPlayer: !!isPlayer,
      style: style,
      group: group,
      body: body,
      wheels: wheels,
      flames: flames,
      tailMat: tailMat,
      paintMat: paint
    };
  }

  NR.createCar = createCar;
})();
