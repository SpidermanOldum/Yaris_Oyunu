/* NİTRO ROTASI — açık dünya doldurma: orman, çalı, çim, çiçek, kaya, ev, çit, şehir eşyası */
(function () {
  'use strict';
  const touch = matchMedia('(pointer: coarse)').matches, k = touch ? 0.35 : 1;
  const culled = [];

  // Parçaları tek geometride, köşe renkleriyle birleştirir: [geo, renk, x, y, z, sx, sy, sz]
  function merge(parts) {
    const pos = [], nor = [], col = [], c = new THREE.Color();
    parts.forEach(function (p) {
      const g = p[0].index ? p[0].toNonIndexed() : p[0].clone();
      g.scale(p[5] || 1, p[6] || 1, p[7] || 1); g.translate(p[2], p[3], p[4]); g.computeVertexNormals();
      c.set(p[1]);
      const P = g.attributes.position.array, N = g.attributes.normal.array;
      for (let i = 0; i < P.length; i += 3) {
        const shade = 0.85 + 0.3 * Math.abs(Math.sin(P[i] * 12.9 + P[i + 1] * 78.2 + P[i + 2] * 37.7));
        pos.push(P[i], P[i + 1], P[i + 2]); nor.push(N[i], N[i + 1], N[i + 2]); col.push(c.r * shade, c.g * shade, c.b * shade);
      }
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return out;
  }
  // Ayrıntılı ev: beşik çatı + kiremit sıraları, çerçeveli pencereler, panjur, veranda, baca, oluk
  function house(wall, roofC, trim) {
    const B = new THREE.BoxGeometry(1, 1, 1), p = [];
    const box = function (c, x, y, z, w, h, d, rx, ry) {
      let g = B;
      if (rx || ry) { g = B.clone(); g.scale(w, h, d); g.rotateX(rx || 0); g.rotateY(ry || 0); w = h = d = 1; }
      p.push([g, c, x, y, z, w, h, d]);
    };
    box(0x7d776d, 0, 0.25, 0, 7.3, 0.6, 5.8);                                   // taş temel
    for (let i = 0; i < 24; i++) box(i % 3 ? 0x8d877c : 0x666159, -3.4 + (i % 12) * 0.62, 0.3, i < 12 ? 2.93 : -2.93, 0.55, 0.38, 0.06);
    box(wall, 0, 2.05, 0, 7, 3, 5.5);
    const tri = new THREE.CylinderGeometry(1, 1, 1, 3, 1); tri.rotateZ(Math.PI / 2); tri.rotateX(-Math.PI / 2);
    p.push([tri, wall, 0, 4.22, 0, 6.98, 1.33, 3.17]);                            // üçgen alınlık
    const slope = Math.atan2(2.0, 3.2);
    [1, -1].forEach(function (s) {
      box(roofC, 0, 4.58, s * 1.56, 7.7, 0.14, 3.75, s * slope);
      for (let i = 0; i < 9; i++) {                                               // kiremit sıraları
        const u = i / 9, y = 3.62 + u * 2.0, z = s * (3.1 - u * 3.1);
        box(i % 2 ? roofC : 0x6e3022, 0, y + 0.08, z, 7.72, 0.07, 0.2, s * slope);
      }
      box(0x4a4f55, 0, 3.53, s * 3.14, 7.7, 0.1, 0.14);                            // oluk
      box(0x4a4f55, 3.6, 1.85, s * 2.82, 0.09, 3.3, 0.09);
    });
    box(0x5b2a20, 0, 5.72, 0, 7.75, 0.16, 0.3);                                   // mahya
    function win(x, y, z, ry, shutters) {
      const q = function (c, dx, dy, dz, w, h, d) {
        const co = Math.cos(ry), si = Math.sin(ry);
        box(c, x + dx * co + dz * si, y + dy, z - dx * si + dz * co, w, h, d, 0, ry || 1e-6);
      };
      q(0xf0ece2, 0, 0, 0, 1.32, 1.24, 0.08); q(0x1d2b38, 0, 0, 0.04, 1.12, 1.04, 0.04);
      q(0xf0ece2, 0, 0, 0.07, 0.06, 1.04, 0.03); q(0xf0ece2, 0, 0, 0.07, 1.12, 0.06, 0.03);
      q(0x9a948a, 0, -0.68, 0.09, 1.5, 0.1, 0.24); q(0xb9b2a4, 0, 0.7, 0.05, 1.46, 0.14, 0.14);
      if (shutters) [-0.92, 0.92].forEach(function (dx) {
        q(trim, dx, 0, 0.04, 0.42, 1.2, 0.07);
        for (let i = -4; i <= 4; i++) q(0x2c2a27, dx, i * 0.12, 0.085, 0.34, 0.025, 0.01);
      });
    }
    [-2.25, 2.25].forEach(function (x) { win(x, 2.0, 2.78, 0, true); win(x, 2.0, -2.78, Math.PI, true); });
    [-1.3, 1.3].forEach(function (z) { win(3.53, 2.0, z, Math.PI / 2); win(-3.53, 2.0, z, -Math.PI / 2); });
    win(3.53, 4.15, 0, Math.PI / 2); win(-3.53, 4.15, 0, -Math.PI / 2);
    box(0xf0ece2, 0, 1.67, 2.78, 1.4, 2.3, 0.08); box(trim, 0, 1.62, 2.83, 1.15, 2.15, 0.06);
    [1.2, 2.1].forEach(function (y) { box(0x2a2a28, 0, y, 2.87, 0.8, 0.6, 0.02); box(trim, 0, y, 2.89, 0.68, 0.48, 0.02); });
    box(0xd4af52, 0.4, 1.6, 2.91, 0.1, 0.1, 0.08);
    box(0x8d877c, 0, 0.42, 3.45, 2.6, 0.2, 1.3); box(0x7d776d, 0, 0.16, 4.25, 2.0, 0.22, 0.4); // veranda + basamak
    [-1.18, 1.18].forEach(function (x) { box(0xf0ece2, x, 1.75, 3.95, 0.14, 2.5, 0.14); });
    box(roofC, 0, 3.12, 3.5, 2.9, 0.12, 1.55, 0.22);
    box(0x8a5040, 2.1, 5.3, -0.9, 0.7, 1.7, 0.7); box(0x6e6a64, 2.1, 6.2, -0.9, 0.9, 0.14, 0.9);
    for (let i = 0; i < 6; i++) box(0xb07a66, 2.1, 4.75 + i * 0.24, -0.9, 0.72, 0.03, 0.72);
    return merge(p);
  }
  function models() {
    const B = new THREE.BoxGeometry(1, 1, 1), cyl = new THREE.CylinderGeometry(0.7, 1, 1, 6), cone = new THREE.ConeGeometry(1, 1, 8),
      blob = new THREE.IcosahedronGeometry(1, 1), rock = new THREE.DodecahedronGeometry(1, 0), roof = new THREE.ConeGeometry(1, 1, 4);
    roof.rotateY(Math.PI / 4);
    const blade = new THREE.ConeGeometry(0.07, 1, 3), tuft = [];
    for (let i = 0; i < 6; i++) tuft.push([blade, i % 2 ? 0x6f8a3a : 0x8c9a48, Math.cos(i * 2.4) * 0.22, 0.25, Math.sin(i * 2.4) * 0.22, 1, 0.45 + (i % 3) * 0.15, 1]);
    return {
      pine: merge([[cyl, 0x4a3526, 0, 1, 0, 0.22, 2, 0.22], [cone, 0x2c4a2e, 0, 2.8, 0, 1.7, 2.6, 1.7], [cone, 0x34572f, 0, 4.1, 0, 1.3, 2.3, 1.3], [cone, 0x3f6434, 0, 5.3, 0, 0.85, 1.9, 0.85]]),
      oak: merge([[cyl, 0x554031, 0, 1.3, 0, 0.3, 2.6, 0.3], [blob, 0x4c6b2e, 0, 3.6, 0, 1.8, 1.5, 1.8], [blob, 0x5b7a33, 1.1, 3.1, 0.4, 1.2, 1, 1.2], [blob, 0x43602a, -1, 3.3, -0.5, 1.3, 1.1, 1.3], [blob, 0x678438, 0.2, 4.6, -0.2, 1.1, 0.9, 1.1]]),
      bush: merge([[blob, 0x46602b, 0, 0.4, 0, 0.7, 0.55, 0.7], [blob, 0x577234, 0.5, 0.3, 0.2, 0.5, 0.4, 0.5], [blob, 0x3b5326, -0.4, 0.3, -0.2, 0.55, 0.45, 0.55]]),
      rock: merge([[rock, 0x7b746a, 0, 0.3, 0, 1, 0.6, 0.85], [rock, 0x67625a, 0.9, 0.15, 0.3, 0.45, 0.35, 0.45]]),
      tuft: merge(tuft),
      flower: merge([[blade, 0x5d7a35, 0, 0.2, 0, 1, 0.4, 1], [rock, 0xd8b84a, 0, 0.42, 0, 0.09, 0.05, 0.09], [rock, 0xc96a6a, 0.3, 0.3, 0.1, 0.08, 0.05, 0.08], [rock, 0xe6e2d6, -0.22, 0.34, -0.18, 0.08, 0.05, 0.08]]),
      house: house(0xd9cfb8, 0x8a3f2c, 0x3f5a48), house2: house(0xc7b08a, 0x5a4a44, 0x6b3a2a), house3: house(0xb9c2c4, 0x7c3428, 0x2f4560),
      fence: merge([[B, 0x6e5640, 0, 0.55, 0, 0.14, 1.1, 0.14], [B, 0x83694d, 0, 0.85, 1.5, 0.07, 0.1, 3], [B, 0x83694d, 0, 0.5, 1.5, 0.07, 0.1, 3]]),
      hay: merge([[cyl.clone().rotateZ(Math.PI / 2), 0xc9a64e, 0, 0.75, 0, 1.3, 0.8, 0.8], [cyl.clone().rotateZ(Math.PI / 2), 0x9c7c35, 0, 0.75, 0, 1.34, 0.3, 0.3]]),
      log: merge([[cyl.clone().rotateZ(Math.PI / 2), 0x6a4b32, 0, 0.28, 0, 3.2, 0.3, 0.3], [cyl, 0x8a6a48, 1.4, 0.35, 0.8, 0.35, 0.7, 0.35], [blob, 0x4f6d30, -0.8, 0.45, 0.2, 0.5, 0.25, 0.4]]),
      pole: merge([[cyl, 0x5c4632, 0, 3.5, 0, 0.17, 7, 0.17], [B, 0x5c4632, 0, 6.6, 0, 1.7, 0.12, 0.12], [B, 0x2c2c2c, 0.7, 6.8, 0, 0.1, 0.25, 0.1], [B, 0x2c2c2c, -0.7, 6.8, 0, 0.1, 0.25, 0.1]]),
      prop: merge([[B, 0x6b4a32, 0, 0.45, 0, 1.8, 0.1, 0.5], [B, 0x6b4a32, 0, 0.8, -0.24, 1.8, 0.4, 0.08], [B, 0x2b2f33, -0.75, 0.22, 0, 0.1, 0.45, 0.45], [B, 0x2b2f33, 0.75, 0.22, 0, 0.1, 0.45, 0.45], [cyl, 0x3d5a48, 1.45, 0.45, 0, 0.3, 0.9, 0.3], [B, 0x8a8478, -1.7, 0.3, 0, 0.8, 0.6, 0.8], [blob, 0x4f6d30, -1.7, 0.85, 0, 0.5, 0.45, 0.5]])
    };
  }

  const P = NR.OpenWorld.prototype, spawn = P._buildSpawn;
  P._buildSpawn = function () {
    spawn.call(this);
    const w = this, M = models(), rnd = NR.U.rng(8117), mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true });
    const cellSize = 150, chunks = new Map();
    culled.length = 0;

    const half = (w.boundsHalf || 900) - 25;
    const cb = w.cityBounds || { x0: -566, x1: -134, z0: 4, z1: 356 };
    function free(x, z, clear) {
      if (Math.abs(x) > half || Math.abs(z) > half) return false;
      const n = w.roadHash.nearest(x, z, 22);
      if (n && n.d < n.hw + clear) return false;
      if (w.surfaceAt(x, z) !== 2) return false;
      const list = w.cols.get(Math.floor(x / w.colCell) + ',' + Math.floor(z / w.colCell)) || [];
      return !list.some(function (c) { return Math.hypot(x - c.x, z - c.z) < (c.t === 0 ? c.r : Math.hypot(c.hw, c.hl)) + clear * 0.6; });
    }
    function put(type, x, z, yaw, s, sy) {
      const key = type + ':' + Math.floor(x / cellSize) + ':' + Math.floor(z / cellSize);
      if (!chunks.has(key)) chunks.set(key, []);
      chunks.get(key).push([x, w.heightAt(x, z) - (type === 'rock' ? 0.35 * s : type === 'hay' ? 0.15 : 0.05), z, yaw, s, sy || s]);
    }
    // [tür, hedef, açıklık, boyMin, boyMax, yol kenarında mı, çarpışma yarıçapı]
    [['house', 360, 7, 0.85, 1.15, true, 0], ['hay', 900, 3, 0.8, 1.2, true, 1], ['log', 1100, 3, 0.7, 1.4, false, 0], ['oak', 5400, 4, 0.8, 1.6, false, 0.45], ['pine', 6800, 4, 0.8, 1.7, false, 0.45],
     ['rock', 5200, 2.5, 0.3, 1.8, false, 0], ['bush', 12000, 2, 0.6, 1.5, false, 0], ['flower', 16000, 1.2, 0.7, 1.4, true, 0],
     ['tuft', 52000, 0.8, 0.6, 1.5, true, 0]].forEach(function (r) {
      const want = Math.round(r[1] * (r[0] === 'house' ? 1 : k));
      for (let t = 0, n = 0; t < want * 14 && n < want; t++) {
        const x = (rnd() - 0.5) * half * 2, z = (rnd() - 0.5) * half * 2;
        if (x > cb.x0 - 15 && x < cb.x1 + 15 && z > cb.z0 - 15 && z < cb.z1 + 15) continue;            // şehir ayrı doldurulur
        if (x > -725 && x < -545 && z > 15 && z < 580) continue;                                         // batı banliyö
        if (r[5] && !w.roadHash.nearest(x, z, r[0] === 'house' ? 50 : 30)) continue;
        if (!free(x, z, r[2])) continue;
        const s = r[3] + rnd() * (r[4] - r[3]), yaw = rnd() * 6.283;
        put(r[0], x, z, yaw, s);
        if (r[0] === 'house') w.addBox(x, z, 3.8 * s, 3.1 * s, -yaw);
        else if (r[6]) w.addCircle(x, z, r[6] * s);
        n++;
      }
    });
    // Yol boyu çitler (kırsal) ve kaldırım eşyaları (şehir)
    this.roads.forEach(function (road) {
      const pts = Array.from(road.xs, function (x, i) { return { x: x, z: road.zs[i] }; });
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1;
        const city = a.x > cb.x0 && a.x < cb.x1 && a.z > cb.z0 && a.z < cb.z1;
        if (!city && i % 14 === 0) {
          const px = a.x - dz / L * (road.hw + 6), pz = a.z + dx / L * (road.hw + 6);
          if (free(px, pz, 2)) put('pole', px, pz, Math.atan2(dx, dz), 1);
        }
        if (i % (city ? 4 : 1) || (!city && Math.floor(i / 25) % 3)) continue;
        [1, -1].forEach(function (side) {
          const off = road.hw + (city ? 2.2 : 3), x = a.x - dz / L * off * side, z = a.z + dx / L * off * side;
          if (free(x, z, 1.5)) put(city ? 'prop' : 'fence', x, z, Math.atan2(dx, dz) + (city ? Math.PI / 2 * side : 0), 1);
        });
      }
    });
    const d = new THREE.Object3D();
    chunks.forEach(function (list, key) {
      const type = key.split(':')[0], mesh = new THREE.InstancedMesh(type === 'house' ? [M.house, M.house2, M.house3][chunks.size % 3 === 0 ? 0 : Math.abs(Math.round(list[0][0] + list[0][2])) % 3] : M[type], mat, list.length);
      list.forEach(function (e, i) {
        d.position.set(e[0], e[1], e[2]); d.rotation.set(0, e[3], 0); d.scale.set(e[4], e[5], e[4]); d.updateMatrix();
        mesh.setMatrixAt(i, d.matrix);
      });
      mesh.computeBoundingSphere();
      mesh.castShadow = !touch && /oak|pine|house/.test(type);
      mesh.receiveShadow = true;
      w.scene.add(mesh);
      const far = { tuft: 170, flower: 170, bush: 420, fence: 350, prop: 300, rock: 600 }[type];
      culled.push({ m: mesh, far: far || 1e9, h: type === 'oak' || type === 'pine' ? 12 : 6, type: type, list: list });
      NR.openFill = culled;
    });
  };
  // Küçük nesneleri uzakta gizle
  // Arazi occlusion culling: parçanın üst noktalarının hiçbiri tepelerin ardından görünmüyorsa çizilmez
  function seen(w, c, x, y, z) {
    for (let i = 1; i < 14; i++) {
      const t = i / 14;
      if (w.heightAt(c.x + (x - c.x) * t, c.z + (z - c.z) * t) > c.y + (y - c.y) * t + 0.5) return false;
    }
    return true;
  }
  let turn = 0;
  const fx = NR.screenFx;
  NR.screenFx = function (game, cfg) {
    const c = game.camera.position, w = game.openWorld;
    turn++;
    for (let i = 0; i < culled.length; i++) {
      const e = culled[i], s = e.m.boundingSphere, d = c.distanceTo(s.center);
      if (i % 8 === turn % 8 && w) {                       // her karede parçaların 1/8'i sınanır
        const r = s.radius * 0.7, y = s.center.y + e.h;
        e.hidden = d > s.radius + 60 && ![[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(function (o) {
          return seen(w, c, s.center.x + o[0], w.heightAt(s.center.x + o[0], s.center.z + o[1]) + e.h, s.center.z + o[1]);
        });
      }
      e.m.visible = !e.hidden && d < e.far + s.radius;
    }
    fx(game, cfg);
  };
})();
