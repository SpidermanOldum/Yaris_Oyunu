/* NİTRO ROTASI — detaylı süper araba ('hyper' stili). createCar'ı sarar; diğer stiller aynen kalır. */
(function () {
  'use strict';
  const base = NR.createCar;
  let env = null;

  // HDR stüdyo/gökyüzü yansıması: 1'den parlak ışıklar gerçek metal parlaması verir
  function envTex() {
    if (env) return env;
    const W = 512, H = 256, data = new Uint16Array(W * H * 4), half = THREE.DataUtils.toHalfFloat;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = (y / (H - 1) - 0.5) * 180, u = x / W; // v: yükseklik açısı
      let c;
      if (v < 0) { const k = 0.02 + 0.12 * Math.min(1, -v / 60); c = [k, k, k * 1.1]; } // koyu zemin
      else { const s = Math.min(1, v / 55); c = [1.3 - 1.15 * s, 1.35 - 1.0 * s, 1.45 - 0.55 * s]; } // parlak ufuk → mavi gök
      const box = v > 22 && v < 38 && (u * 4) % 1 < 0.3;          // yan ışık kutuları
      const strip = v > 62 && v < 72;                              // tepe ışık şeridi
      const sun = Math.hypot((u - 0.62) * 360, v - 45) < 7;        // güneş
      const add = sun ? 18 : box ? 4 : strip ? 2.5 : 0;
      const i = (y * W + x) * 4;
      for (let n = 0; n < 3; n++) data[i + n] = half(c[n] + add);
      data[i + 3] = half(1);
    }
    env = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
    env.mapping = THREE.EquirectangularReflectionMapping;
    env.magFilter = env.minFilter = THREE.LinearFilter;
    env.needsUpdate = true;
    return env;
  }

  // Metalik pul: yalnızca taban katmanın normalini bozar, üstteki vernik (clearcoat) pürüzsüz kalır
  const FLAKE = { flakeScale: { value: 150 }, flakeStrength: { value: 0.16 } }; // pul sıklığı (1/m), eğim miktarı
  function addFlakes(mat) {
    mat.onBeforeCompile = function (sh) {
      Object.assign(sh.uniforms, FLAKE);
      sh.vertexShader = 'varying vec3 vFlakePos;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvFlakePos = position;');
      sh.fragmentShader = [
        'uniform mat3 normalMatrix;', 'uniform float flakeScale;', 'uniform float flakeStrength;', 'varying vec3 vFlakePos;',
        'vec3 flakeHash(vec3 p) {',
        '  p = fract(p * vec3(0.1031, 0.1030, 0.0973));',
        '  p += dot(p, p.yxz + 33.33);',
        '  return fract((p.xxy + p.yxx) * p.zyx);',
        '}'
      ].join('\n') + '\n' + sh.fragmentShader.replace('#include <normal_fragment_maps>', [
        '#include <normal_fragment_maps>',
        'vec3 fp = vFlakePos * flakeScale;',
        'vec3 fr = flakeHash(floor(fp) + 200.0);',
        '// uzakta pul pikselden küçülünce söndür (titreşimi önler)',
        'float fade = 1.0 - smoothstep(1.0, 2.6, length(fwidth(fp)));',
        'normal = normalize(normal + normalMatrix * (fr * 2.0 - 1.0) * flakeStrength * fade);',
        'diffuseColor.rgb *= 1.0 + (fr.x - 0.5) * 0.25 * fade;'
      ].join('\n'));
    };
    mat.customProgramCacheKey = function () { return 'nr-flake'; };
  }

  // Her gövde tipi: st = [z, yarıGenişlik, altY, çamurlukY, ortaY], cab = [z, genişlik, tepeY]
  const mk = function (w, f, c) {
    return [-2.32,-2.18,-1.85,-1.4,-0.95,-0.3,0.3,0.9,1.42,1.9,2.28].map(function (z, i) {
      return [z, w[i], [0.27,0.23,0.22,0.22,0.22,0.22,0.22,0.22,0.23,0.28,0.34][i], f[i], c[i]];
    });
  };
  const VARIANTS = {
    wedge: { wing: 'high', roof: [0.45, 0.7],
      st: mk([0.55,0.82,0.96,1.02,0.96,0.9,0.92,1.02,1.06,1.02,0.9], [0.34,0.45,0.64,0.83,0.8,0.76,0.8,0.94,0.99,0.95,0.84], [0.35,0.41,0.52,0.64,0.74,0.83,0.87,0.93,0.95,0.91,0.84]),
      cab: [[-1.1,0.76,0.78],[-0.5,0.74,1.06],[0,0.68,1.18],[0.45,0.64,1.19],[1.0,0.56,1.08],[1.7,0.4,0.9]] },
    rally: { wing: 'roof', roof: [0.25, 0.8],
      st: mk([0.66,0.86,0.95,1.01,0.96,0.93,0.93,0.97,1.02,0.98,0.9], [0.5,0.66,0.84,0.93,0.91,0.88,0.89,0.93,0.97,0.95,0.86], [0.52,0.63,0.76,0.85,0.91,0.93,0.94,0.95,0.95,0.92,0.87]),
      cab: [[-1.05,0.78,0.86],[-0.55,0.77,1.33],[0,0.76,1.47],[0.8,0.74,1.47],[1.5,0.7,1.34],[2.15,0.62,0.9]] },
    gt: { wing: 'duck', roof: [0.3, 0.72],
      st: mk([0.5,0.78,0.93,0.99,0.95,0.9,0.91,0.98,1.03,0.97,0.82], [0.4,0.57,0.77,0.9,0.89,0.82,0.82,0.92,0.98,0.93,0.82], [0.42,0.55,0.7,0.82,0.89,0.9,0.89,0.9,0.91,0.88,0.82]),
      cab: [[-0.55,0.74,0.84],[0,0.74,1.17],[0.45,0.71,1.29],[0.9,0.66,1.27],[1.4,0.56,1.11],[2.0,0.42,0.89]] },
    stock: { wing: 'duck', roof: [0.28, 0.74],
      st: mk([0.82,0.92,0.97,1.0,0.98,0.96,0.96,0.98,1.01,0.98,0.93], [0.6,0.72,0.82,0.9,0.89,0.87,0.88,0.91,0.95,0.93,0.87], [0.6,0.72,0.82,0.88,0.91,0.92,0.93,0.94,0.95,0.93,0.88]),
      cab: [[-0.85,0.8,0.86],[-0.4,0.79,1.32],[0.1,0.77,1.4],[0.75,0.76,1.39],[1.15,0.73,1.26],[1.6,0.66,0.91]] }
  };

  // Yükseklik çiziminden teğet uzayı normal map üretir
  function normalMap(size, strength, draw, rx, ry) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d');
    x.fillStyle = '#808080'; x.fillRect(0, 0, size, size);
    draw(x, size);
    const h = x.getImageData(0, 0, size, size).data, out = new Uint8Array(size * size * 4);
    const at = function (i, j) { return h[(((j + size) % size) * size + ((i + size) % size)) * 4] / 255; };
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const nx = (at(i - 1, j) - at(i + 1, j)) * strength, ny = (at(i, j - 1) - at(i, j + 1)) * strength;
      const l = Math.hypot(nx, ny, 1), o = (j * size + i) * 4;
      out[o] = (nx / l * 0.5 + 0.5) * 255; out[o + 1] = (ny / l * 0.5 + 0.5) * 255; out[o + 2] = (1 / l * 0.5 + 0.5) * 255; out[o + 3] = 255;
    }
    const t = new THREE.DataTexture(out, size, size);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  }
  let maps = null;
  function getMaps() {
    if (maps) return maps;
    maps = {
      panel: normalMap(1024, 2.5, function (x, S) {   // u: burun→kuyruk, v: sağ alt → tavan → sol alt
        x.strokeStyle = '#202020'; x.lineWidth = 4;
        const u = function (z) { return (z + 2.32) / 4.6 * S; };
        [[0, 0.33], [0.67, 1]].forEach(function (v) {   // kapı kesikleri
          [-0.72, 0.42].forEach(function (z) { x.beginPath(); x.moveTo(u(z), v[0] * S); x.lineTo(u(z), v[1] * S); x.stroke(); });
        });
        [-1.95, 1.75].forEach(function (z) { x.beginPath(); x.moveTo(u(z), 0.36 * S); x.lineTo(u(z), 0.64 * S); x.stroke(); });
        [0.36, 0.64].forEach(function (v) { x.beginPath(); x.moveTo(u(-1.95), v * S); x.lineTo(u(-0.9), v * S); x.stroke(); });
      }, 1, 1),
      carbon: normalMap(64, 1.2, function (x) {
        for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
          const g = (i + j) % 2 ? x.createLinearGradient(i * 16, 0, i * 16 + 16, 0) : x.createLinearGradient(0, j * 16, 0, j * 16 + 16);
          g.addColorStop(0, '#404040'); g.addColorStop(0.5, '#c0c0c0'); g.addColorStop(1, '#404040');
          x.fillStyle = g; x.fillRect(i * 16, j * 16, 16, 16);
        }
      }, 6, 3),
      tread: normalMap(128, 2.5, function (x) {       // u: çevre, v: lastik genişliği
        x.strokeStyle = '#101010'; x.lineWidth = 7;
        [50, 78].forEach(function (y) { x.beginPath(); x.moveTo(0, y); x.lineTo(128, y); x.stroke(); });
        for (let i = 0; i < 128; i += 32) { x.beginPath(); x.moveTo(i, 24); x.lineTo(i + 18, 50); x.moveTo(i + 18, 78); x.lineTo(i, 104); x.stroke(); }
      }, 14, 1)
    };
    return maps;
  }

  NR.createCar = function (def, isPlayer) {
    const variant = VARIANTS[def.style];
    if (def.style !== 'hyper' && !variant) return base(def, isPlayer);
    const wing = variant ? variant.wing : 'gt', N = getMaps();
    const group = new THREE.Group(), body = new THREE.Group();
    group.add(body);
    const std = function (o) { o.envMap = envTex(); return new THREE.MeshStandardMaterial(o); };
    const paint = new THREE.MeshPhysicalMaterial({ color: def.color, metalness: 1.0, roughness: 0.24, envMapIntensity: 1.0,
      clearcoat: 0.7, clearcoatRoughness: 0.03,
      normalMap: N.panel, clearcoatNormalMap: N.panel, envMap: envTex() });
    addFlakes(paint);
    const carbon = std({ color: 0x15181e, metalness: 0.6, roughness: 0.35, normalMap: N.carbon });
    const dark = std({ color: 0x07080a, metalness: 0.1, roughness: 0.8 });
    const rubber = std({ color: 0x101114, roughness: 0.93, envMapIntensity: 0.2, normalMap: N.tread });
    const accent = std({ color: def.accent, metalness: 0.5, roughness: 0.35 });
    const glass = std({ color: 0x0d1a27, metalness: 0.9, roughness: 0.04 });
    const chrome = std({ color: 0xdfe5ee, metalness: 1, roughness: 0.12 });
    const rimMat = std({ color: { dark: 0x3a404a, white: 0xeef1f4, gold: 0xd0a63c, chrome: 0xdde3ec }[def.rim] || 0x9aa3b0, metalness: 0.95, roughness: 0.25 });
    const caliper = std({ color: 0xffc400, metalness: 0.4, roughness: 0.35 });
    const lamp = new THREE.MeshBasicMaterial({ color: 0xeaf6ff, toneMapped: false });
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xc4202e, toneMapped: false });

    function add(geo, mat, x, y, z, parent) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      (parent || body).add(m);
      return m;
    }
    function box(w, h, d, x, y, z, mat, rx, ry) {
      const m = add(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
      m.rotation.set(rx || 0, ry || 0, 0);
      return m;
    }
    // İstasyonlar: [z, yarıGenişlik, altY, çamurlukY, ortaY]
    const ST = variant ? variant.st : [[-2.32,0.5,0.27,0.4,0.42],[-2.18,0.8,0.23,0.55,0.51],[-1.85,0.95,0.22,0.76,0.62],[-1.4,1.02,0.22,0.9,0.72],
      [-0.95,0.97,0.22,0.86,0.82],[-0.3,0.9,0.22,0.77,0.84],[0.3,0.9,0.22,0.78,0.86],[0.9,0.98,0.22,0.9,0.92],
      [1.42,1.04,0.23,0.97,0.93],[1.9,0.99,0.28,0.92,0.89],[2.28,0.86,0.34,0.82,0.83]];
    function spline(T, z) {
      let i = 0; while (i < T.length - 2 && z > T[i + 1][0]) i++;
      const a = T[Math.max(0, i - 1)], b = T[i], c = T[i + 1], d = T[Math.min(T.length - 1, i + 2)];
      const u = Math.min(1, Math.max(0, (z - b[0]) / (c[0] - b[0])));
      return b.map(function (v, j) {
        return 0.5 * (2 * v + (c[j] - a[j]) * u + (2 * a[j] - 5 * v + 4 * c[j] - d[j]) * u * u + (3 * v - a[j] - 3 * c[j] + d[j]) * u * u * u);
      });
    }
    function section(z) {
      const s = spline(ST, z), w = s[1], yf = s[3], yc = s[4];
      let yb = s[2];
      [-1.4, 1.42].forEach(function (a) { const d = Math.abs(z - a); if (d < 0.46) yb = Math.max(yb, 0.37 + Math.sqrt(0.2116 - d * d)); });
      const h = Math.max(0.02, yf - yb);
      return [[w * 0.94, yb], [w * 0.99, yb + h * 0.18], [w, yb + h * 0.5], [w * 0.975, yb + h * 0.8],
        [w * 0.91, yf - 0.015], [w * 0.77, yf + 0.025], [w * 0.6, (yf + yc) / 2], [w * 0.36, yc], [0, yc + 0.015]];
    }
    function width(z) { return spline(ST, z)[1]; }
    function topY(x, z) {
      const q = section(z);
      for (let i = 4; i < q.length - 1; i++) {
        if (x >= q[i + 1][0]) return q[i + 1][1] + (q[i][1] - q[i + 1][1]) * (x - q[i + 1][0]) / (q[i][0] - q[i + 1][0]);
      }
      return q[4][1];
    }
    // Halkaları ör; mat(i, j) yüzün malzeme grubunu seçer
    function loft(z0, z1, n, sec, mats, mat, caps) {
      const rings = [];
      for (let i = 0; i <= n; i++) {
        const z = z0 + (z1 - z0) * i / n, half = sec(z);
        const full = half.concat(half.slice(0, -1).reverse().map(function (p) { return [-p[0], p[1]]; }));
        rings.push(full.map(function (p) { return [p[0], p[1], z]; }));
      }
      const R = rings[0].length, pos = [], idx = mats.map(function () { return []; });
      const uv = [];
      rings.forEach(function (r, i) { r.forEach(function (p, j) { pos.push(p[0], p[1], p[2]); uv.push(i / n, j / (R - 1)); }); });
      for (let i = 0; i < n; i++) for (let j = 0; j < R - 1; j++) {
        const a = i * R + j, c = a + R;
        idx[mat(i / n, Math.min(j, R - 2 - j))].push(a, c, a + 1, a + 1, c, c + 1);
      }
      if (caps) [0, n].forEach(function (i) {
        for (let j = 1; j < R - 1; j++) {
          const a = i * R, b = a + j, c = b + 1;
          if (i === 0) idx[0].push(a, b, c); else idx[0].push(a, c, b);
        }
      });
      const g = new THREE.BufferGeometry(), all = [];
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      idx.forEach(function (list, m) { g.addGroup(all.length, list.length, m); list.forEach(function (v) { all.push(v); }); });
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(all);
      g.computeVertexNormals();
      mats.forEach(function (m) { m.side = THREE.DoubleSide; });
      return add(g, mats, 0, 0, 0);
    }
    loft(-2.32, 2.28, 110, section, [paint], function () { return 0; }, true);
    box(1.4, 0.36, 3.1, 0, 0.4, 0.05, dark);

    const CAB = variant ? variant.cab : [[-1.02,0.74,0.79],[-0.5,0.75,1.07],[0,0.7,1.25],[0.45,0.66,1.27],[1.0,0.58,1.14],[1.75,0.42,0.9]];
    const roofU = variant ? variant.roof : [0.45, 0.72];
    loft(CAB[0][0], CAB[CAB.length - 1][0], 50, function (z) {
      const s = spline(CAB, z), w = s[1], t = s[2], y = 0.74, h = t - y;
      return [[w, y], [w * 0.95, y + h * 0.45], [w * 0.83, y + h * 0.77], [w * 0.68, t - h * 0.06], [w * 0.36, t], [0, t + 0.008]];
    }, [glass, paint], function (u, j) { return (u > roofU[0] && u < roofU[1] && j >= 3) || j === 2 && u > 0.2 ? 1 : 0; }, true);

    [1, -1].forEach(function (k) {
      [-1.4, 1.42].forEach(function (z) {
        add(new THREE.TorusGeometry(0.465, 0.022, 8, 32, Math.PI), carbon, k * (width(z) * 0.95), 0.37, z).rotation.y = Math.PI / 2;
      });
    });

    [1, -1].forEach(function (k) {
      // Ön: yüzeye oturan far camı ve LED çizgisi
      [[dark, 0.07, 0.012], [lamp, 0.028, 0.058]].forEach(function (q) {
        const pts = [[0.34, -2.17], [0.55, -2.05], [0.72, -1.9], [0.8, -1.72]].map(function (p) {
          return new THREE.Vector3(k * p[0], topY(p[0], p[1]) + q[2], p[1]);
        });
        add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, q[1] * 0.6, 8), q[0], 0, 0, 0);
      });
      box(0.24, 0.13, 0.08, k * 0.47, 0.37, -2.29, dark, 0, k * 0.3);
      // Yan: hava girişi, marşpiyel
      box(0.04, 0.19, 0.4, k * (width(0.66) - 0.01), 0.52, 0.66, dark, -0.3);
      box(0.07, 0.03, 0.5, k * (width(0.66) + 0.01), 0.67, 0.66, carbon, -0.3);
      box(0.12, 0.07, 1.8, k * 0.9, 0.23, 0.01, carbon);
      box(0.22, 0.035, 0.06, k * 0.9, 0.91, -0.55, carbon);
      box(0.2, 0.1, 0.14, k * 1.05, 0.95, -0.55, paint);
      box(0.17, 0.075, 0.012, k * 1.05, 0.95, -0.475, chrome);
      const num = add(new THREE.PlaneGeometry(0.42, 0.42), new THREE.MeshBasicMaterial({
        map: NR.Tex.numberPlate(def.number), transparent: true, depthWrite: false, toneMapped: false }),
        k * (width(-0.2) + 0.008), 0.52, -0.2);
      num.rotation.y = k * Math.PI / 2;
      // Kanat ayakları ve yan plakalar
      if (wing === 'gt' || wing === 'high') {
        const up = wing === 'high' ? 0.13 : 0;
        box(0.05, 0.28 + up, 0.13, k * 0.5, 1.02 + up / 2, 2.02, carbon, 0.2);
        box(0.035, 0.18, 0.42, k * 0.93, 1.19 + up, 2.08, accent);
      }
      box(0.014, 0.035, 1.5, k * 0.975, 0.31, 0.01, accent);
    });
    box(0.66, 0.11, 0.06, 0, 0.38, -2.31, dark);
    for (let i = -1; i <= 1; i++) box(0.66, 0.012, 0.02, 0, 0.38 + i * 0.033, -2.345, chrome);
    box(1.42, 0.035, 0.26, 0, 0.22, -2.2, carbon);             // splitter
    if (wing === 'gt') box(1.88, 0.04, 0.38, 0, 1.18, 2.08, carbon, 0.08);
    if (wing === 'high') box(1.95, 0.045, 0.44, 0, 1.31, 2.08, carbon, 0.1);
    if (wing === 'duck') box(1.6, 0.05, 0.24, 0, 0.93, 2.16, paint, -0.25);
    if (wing === 'roof') {
      box(1.3, 0.04, 0.34, 0, 1.43, 1.65, carbon, 0.06);
      [-0.45, 0.45].forEach(function (x) { box(0.05, 0.26, 0.1, x, 1.3, 1.67, carbon); });
      [-0.4, -0.13, 0.13, 0.4].forEach(function (x) { add(new THREE.SphereGeometry(0.085, 14, 10), lamp, x, 1.52, -0.25); });
    }
    for (let i = 0; i < (variant ? 0 : 5); i++) box(0.7, 0.014, 0.035, 0, topY(0, 1.78) + 0.012 - i * 0.002, 1.78 + i * 0.07, carbon, -0.06); // motor panjuru
    box(1.62, 0.2, 0.06, 0, 0.72, 2.28, dark);
    box(1.52, 0.028, 0.03, 0, 0.77, 2.315, tailMat);
    [-0.62, -0.46, 0.46, 0.62].forEach(function (x) { box(0.11, 0.045, 0.03, x, 0.69, 2.315, tailMat); });
    box(1.55, 0.14, 0.28, 0, 0.34, 2.17, carbon, -0.2);       // difüzör
    [-0.6, -0.36, -0.12, 0.12, 0.36, 0.6].forEach(function (x) { box(0.022, 0.17, 0.34, x, 0.29, 2.22, carbon, -0.2); });

    // Her gövdeye özgü kaput ve aero ayrıntıları
    function hoodStripe(x0, x1, z0, z1, material) {
      const p = [], uv = [], ix = [];
      for (let i = 0; i <= 32; i++) {
        const z = z0 + (z1 - z0) * i / 32;
        for (const x of [x0, x1]) { p.push(x, topY(Math.abs(x), z) + 0.009, z); uv.push(x === x0 ? 0 : 1, i / 32); }
        if (i < 32) { const a = i * 2; ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(ix); g.computeVertexNormals(); add(g, material, 0, 0, 0);
    }
    if (def.style === 'stock') {
      const stripe = new THREE.MeshStandardMaterial({ color: def.accent, roughness: 0.36, metalness: 0.35, side: THREE.DoubleSide });
      hoodStripe(-0.30, -0.08, -2.1, -1.08, stripe);
      hoodStripe(0.08, 0.30, -2.1, -1.08, stripe);
      box(0.53, 0.18, 0.43, 0, topY(0, -1.45) + 0.09, -1.45, chrome);
      box(0.46, 0.08, 0.04, 0, topY(0, -1.45) + 0.12, -1.68, dark);
    } else if (def.style === 'gt') {
      for (const k of [-1, 1]) for (let i = 0; i < 5; i++) {
        const z = -1.72 + i * 0.105, x = k * 0.39;
        box(0.23, 0.018, 0.048, x, topY(Math.abs(x), z) + 0.015, z, carbon, -0.06);
      }
    } else if (def.style === 'rally') {
      box(0.52, 0.11, 0.42, 0, 1.48, 0.18, paint);
      box(0.40, 0.05, 0.025, 0, 1.49, -0.04, dark);
      for (const k of [-1, 1]) {
        box(0.27, 0.31, 0.045, k * 0.9, 0.32, 1.82, rubber);
        box(0.055, 0.065, 1.35, k * 0.51, 1.48, 0.38, carbon);
      }
      box(1.25, 0.055, 0.38, 0, 0.26, -2.05, chrome, -0.12);
    } else if (def.style === 'wedge' || def.style === 'hyper') {
      for (const k of [-1, 1]) {
        const fin = box(0.24, 0.028, 0.47, k * 0.82, 0.36, -2.12, carbon, -0.06, k * 0.28);
        fin.rotation.z = k * 0.10;
        for (let i = 0; i < 3; i++) box(0.18, 0.02, 0.038, k * 0.62, topY(0.62, -1.65 + i * 0.09) + 0.012, -1.65 + i * 0.09, carbon);
      }
    }

    // Egzoz + nitro
    const flames = [], cone = new THREE.ConeGeometry(0.11, 0.95, 10);
    cone.translate(0, 0.475, 0);
    const fire = function (color) { return new THREE.MeshBasicMaterial({ color: color, transparent: true,
      opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }); };
    [1, -1].forEach(function (k) {
      add(new THREE.TorusGeometry(0.085, 0.022, 10, 20), chrome, k * 0.24, 0.52, 2.31);
      add(new THREE.CircleGeometry(0.08, 20), dark, k * 0.24, 0.52, 2.3);
      const fg = new THREE.Group();
      fg.position.set(k * 0.24, 0.52, 2.34);
      [fire(0x4fd8ff), fire(0xfff1c4)].forEach(function (m) { add(cone, m, 0, 0, 0, fg).rotation.x = Math.PI / 2; });
      fg.visible = false;
      body.add(fg);
      flames.push(fg);
    });

    // Tekerlekler: lastik, çift kollu jant, disk, sabit kaliper
    const tireGeo = new THREE.LatheGeometry([[0.27, -0.15], [0.33, -0.158], [0.36, -0.13], [0.372, -0.08],
      [0.372, 0.08], [0.36, 0.13], [0.33, 0.158], [0.27, 0.15]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 40);
    tireGeo.rotateZ(Math.PI / 2);
    const wheels = [];
    [[1, -1.4, true], [-1, -1.4, true], [1, 1.42, false], [-1, 1.42, false]].forEach(function (w) {
      const k = w[0], pivot = new THREE.Group(), spin = new THREE.Group();
      pivot.position.set(k * 0.9, 0.37, w[1]);
      pivot.add(spin); group.add(pivot);
      add(tireGeo, rubber, 0, 0, 0, spin);
      add(new THREE.TorusGeometry(0.262, 0.018, 10, 40), chrome, k * 0.15, 0, 0, spin).rotation.y = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 32), rimMat, k * 0.04, 0, 0, spin).rotation.z = Math.PI / 2;
      for (let i = 0; i < 10; i++) {
        const a = Math.floor(i / 2) * Math.PI * 0.4 + (i % 2 ? 0.14 : -0.14);
        add(new THREE.BoxGeometry(0.035, 0.23, 0.033), rimMat, k * 0.14, Math.cos(a) * 0.145, Math.sin(a) * 0.145, spin).rotation.x = a;
      }
      add(new THREE.CylinderGeometry(0.055, 0.065, 0.06, 16), carbon, k * 0.15, 0, 0, spin).rotation.z = -k * Math.PI / 2;
      add(new THREE.BoxGeometry(0.05, 0.1, 0.18), caliper, k * 0.085, 0.1, 0.12, pivot).rotation.x = 0.85;
      wheels.push({ pivot: pivot, spinner: spin, front: w[2] });
    });

    // Çevreyi araç konumundan altı yüzlü HDR dokuya kaydeder.
    let reflect = null, rt = null, cube = null, face = -1, cycle = 0;
    const reflectionMaterials = [paint, carbon, glass, chrome, rimMat];
    const fallbackMaps = reflectionMaterials.map(function (m) { return m.envMap; });
    reflect = function (renderer, scene) {
      if (!rt) {
        rt = new THREE.WebGLCubeRenderTarget(isPlayer ? (NR.cubeSizeP || 512) : (NR.cubeSizeAI || 256), { type: THREE.HalfFloatType });
        cube = new THREE.CubeCamera(0.3, 5000, rt);
        cube.position.y = 1.0;
        group.add(cube);
        cube.coordinateSystem = renderer.coordinateSystem;
        cube.updateCoordinateSystem();
        face = 0;
      }
      const shadows = renderer.shadowMap.autoUpdate, needs = renderer.shadowMap.needsUpdate;
      const visible = group.visible, oldTarget = renderer.getRenderTarget();
      renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
      group.visible = false;
      try {
        group.updateMatrixWorld(true);
        renderer.setRenderTarget(rt, face);
        renderer.clear();
        renderer.render(scene, cube.children[face]);
        face = (face + 1) % 6;
        // PMREM yalnızca tamamlanan küplerde yenilenir.
        if (face === 0) {
          if (cycle === 0) {
            for (const m of reflectionMaterials) { m.envMap = rt.texture; m.needsUpdate = true; }
          }
          if ((cycle++ % (NR.pmremEvery || 2)) === 0) rt.texture.needsPMREMUpdate = true;
        }
      } finally {
        renderer.setRenderTarget(oldTarget);
        group.visible = visible;
        renderer.shadowMap.autoUpdate = shadows; renderer.shadowMap.needsUpdate = needs;
      }
    };
    reflect.dispose = function () {
      if (rt) {
        reflectionMaterials.forEach(function (m, i) { m.envMap = fallbackMaps[i]; m.needsUpdate = true; });
      }
      if (rt) { rt.dispose(); rt = null; }
      if (cube) { group.remove(cube); cube = null; }
      face = -1;
      cycle = 0;
    };

    return { reflect: reflect, def: def, isPlayer: !!isPlayer, style: def.style, group: group, body: body,
      wheels: wheels, flames: flames, tailMat: tailMat, paintMat: paint };
  };
})();

