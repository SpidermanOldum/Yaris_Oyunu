/* NİTRO ROTASI — bina cephelerine 3B ayrıntı: kat silmeleri, pervazlar, balkon, saçak, giriş, çatı ekipmanı */
(function () {
  'use strict';
  const P = NR.OpenWorld.prototype, spawn = P._buildSpawn;
  P._buildSpawn = function () {
    spawn.call(this);
    const rnd = NR.U.rng(909), geo = new THREE.BoxGeometry(1, 1, 1), d = new THREE.Object3D(), col = new THREE.Color();
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.1 });
    const scene = this.scene;
    (this._det || []).forEach(function (b) {
      const cx = b[0], y0 = b[1], cz = b[2], w = b[3], h = b[4], dp = b[5], list = [];
      const box = function (c, x, y, z, sx, sy, sz) { list.push([c, x, y, z, sx, sy, sz]); };
      const floors = Math.floor(h / 3.2), tone = [0xd8d2c6, 0x9c968c, 0x6e747c][rnd() * 3 | 0];
      // dört cephe: [normal x, normal z, cephe genişliği]
      [[0, 1, w], [0, -1, w], [1, 0, dp], [-1, 0, dp]].forEach(function (f, side) {
        const nx = f[0], nz = f[1], len = f[2], half = nz ? dp / 2 : w / 2;
        const at = function (c, u, y, out, su, sy, so) {
          box(c, cx + nx * (half + out) + nz * u, y0 + y, cz + nz * (half + out) - nx * u, nz ? su : so, sy, nz ? so : su);
        };
        for (let i = 1; i <= floors; i++) at(tone, 0, i * 3.2, 0.12, len + 0.3, 0.18, 0.3);
        const bays = Math.max(2, Math.round(len / 4));
        for (let j = 0; j <= bays; j++) at(tone, -len / 2 + j * len / bays, h / 2, 0.1, 0.34, h, 0.22);
        at(0x55524d, 0, h + 0.45, 0.15, len + 0.6, 0.7, 0.35);                       // parapet
        if (side < 2 && h > 9) for (let i = 1; i < floors; i++) for (let j = (i + side) % 2; j < bays; j += 2) {
          const u = -len / 2 + (j + 0.5) * len / bays;
          at(0x8d8980, u, i * 3.2 + 0.12, 0.65, 2.4, 0.16, 1.2);                     // balkon döşemesi
          at(0x2c3136, u, i * 3.2 + 1.15, 1.22, 2.4, 0.08, 0.08);                    // korkuluk
          for (let k = -4; k <= 4; k++) at(0x2c3136, u + k * 0.28, i * 3.2 + 0.66, 1.22, 0.05, 0.95, 0.05);
        }
        if (side === 0) {                                                            // giriş
          at(0x1c252e, 0, 1.4, 0.08, 3, 2.8, 0.12); at(tone, 0, 3.0, 0.8, 4.4, 0.22, 1.6);
          [-1.55, 0, 1.55].forEach(function (u) { at(0xb9b2a4, u, 1.4, 0.18, 0.14, 2.8, 0.14); });
        }
      });
      for (let i = 0; i < 5; i++) {                                                  // klima / havalandırma
        const x = cx + (rnd() - 0.5) * w * 0.75, z = cz + (rnd() - 0.5) * dp * 0.75;
        box(0x9aa0a6, x, y0 + h + 0.55, z, 1.6, 1.0, 1.2); box(0x3b4148, x, y0 + h + 1.12, z, 1.0, 0.14, 0.8);
      }
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach(function (e, i) {
        d.position.set(e[1], e[2], e[3]); d.scale.set(e[4], e[5], e[6]); d.updateMatrix();
        m.setMatrixAt(i, d.matrix); m.setColorAt(i, col.setHex(e[0]));
      });
      m.computeBoundingSphere();
      m.receiveShadow = true;
      scene.add(m);
    });
  };
})();
