/* NİTRO ROTASI — kaliteli bina cephe 3B ayrıntıları: kat silmeleri, balkonlar, cam korkuluk, zemin mağaza vitrini, çatı ekipmanı */
(function () {
  'use strict';
  const P = NR.OpenWorld.prototype, spawn = P._buildSpawn;
  P._buildSpawn = function () {
    spawn.call(this);
    const rnd = NR.U.rng(909), geo = new THREE.BoxGeometry(1, 1, 1), d = new THREE.Object3D(), col = new THREE.Color();
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.68, metalness: 0.16 });
    const glassRailMat = new THREE.MeshStandardMaterial({ color: 0x385872, roughness: 0.15, metalness: 0.55, transparent: true, opacity: 0.72 });
    const awningMat = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.05 });
    const scene = this.scene;
    const boxes = [], rails = [], awnings = [];
    const shopGlow = [];
    const shopColors = [0x2a4f54, 0x7c3e32, 0x2e4a3a, 0x3a4454, 0x5d4456, 0x6e5438];

    (this._det || []).forEach(function (b) {
      const cx = b[0], y0 = b[1], cz = b[2], w = b[3], h = b[4], dp = b[5], style = b[6] !== undefined ? b[6] : 1;
      const box = function (c, x, y, z, sx, sy, sz) { boxes.push([c, x, y, z, sx, sy, sz]); };
      const floors = Math.floor(h / 3.4);
      const tone = style === 0 ? 0x687482 : style === 1 ? [0xdfd8cc, 0xc9c0b2][rnd() * 2 | 0] : 0xd8d0c0;
      const trimDark = style === 0 ? 0x2c343e : 0x42464c;
      const shopCol = shopColors[rnd() * shopColors.length | 0];

      [[0, 1, w], [0, -1, w], [1, 0, dp], [-1, 0, dp]].forEach(function (f, side) {
        const nx = f[0], nz = f[1], len = f[2], half = nz ? dp / 2 : w / 2;
        const at = function (arr, c, u, y, out, su, sy, so) {
          arr.push([c, cx + nx * (half + out) + nz * u, y0 + y, cz + nz * (half + out) - nx * u, nz ? su : so, sy, nz ? so : su]);
        };

        // Çatı parapet duvarı + şapka
        at(boxes, trimDark, 0, h + 0.55, 0.14, len + 0.7, 0.9, 0.42);
        at(boxes, tone, 0, h + 1.04, 0.18, len + 0.9, 0.18, 0.56);

        // Yatay kat silmeleri (apartman ve tuğla binalarda daha belirgin)
        const stepF = style === 0 ? 2 : 1;
        for (let i = 1; i <= floors; i += stepF) {
          at(boxes, tone, 0, i * 3.4, 0.12, len + 0.36, style === 0 ? 0.22 : 0.18, style === 0 ? 0.28 : 0.32);
        }

        // Dikey cephe sütunları / pilastrlar
        const bays = Math.max(2, Math.round(len / (style === 0 ? 6.0 : 5.0)));
        for (let j = 0; j <= bays; j++) {
          at(boxes, tone, -len / 2 + j * len / bays, h / 2, 0.11, style === 0 ? 0.26 : 0.36, h, 0.26);
        }

        // Modern apartmanlarda ve tuğla binalarda gerçekçi balkon + cam korkuluk
        if (style !== 0 && h > 10 && side < 2) {
          for (let i = 1; i < floors - 0.5; i++) {
            for (let j = (i + side) % 2; j < bays; j += 2) {
              const u = -len / 2 + (j + 0.5) * len / bays;
              at(boxes, 0xbab3a6, u, i * 3.4 + 0.14, 0.78, 2.8, 0.18, 1.5);
              at(boxes, 0x2f353d, u, i * 3.4 + 1.18, 1.48, 0.08, 0.09, 0.09);
              at(rails, 0x3a5a74, u, i * 3.4 + 0.68, 1.46, 2.7, 0.92, 0.06);
              at(boxes, 0x2f353d, u - 1.38, i * 3.4 + 0.68, 0.78, 0.08, 0.96, 1.46);
              at(boxes, 0x2f353d, u + 1.38, i * 3.4 + 0.68, 0.78, 0.08, 0.96, 1.46);
            }
          }
        }

        // Zemin kat mağaza vitrini, tente ve giriş saçağı
        if (side === 0 || (side === 2 && rnd() < 0.55)) {
          const shopCount = Math.max(1, Math.floor(len / 8));
          const sw = (len - 2) / shopCount;
          for (let k = 0; k < shopCount; k++) {
            const u = -len / 2 + 1 + (k + 0.5) * sw;
            at(boxes, 0x1a222b, u, 1.75, 0.14, sw - 0.6, 3.2, 0.18);
            at(shopGlow, 0xffd592, u, 1.65, 0.24, sw - 1.1, 2.5, 0.06);
            at(awnings, shopCol, u, 3.45, 0.85, sw - 0.2, 0.24, 1.65);
            at(boxes, 0x2a3038, u, 3.85, 0.26, sw - 0.4, 0.58, 0.24);
          }
        }
      });

      // Çatı klima / havalandırma üniteleri
      const acCount = Math.min(6, Math.max(2, Math.floor(w * dp / 160)));
      for (let i = 0; i < acCount; i++) {
        const x = cx + (rnd() - 0.5) * w * 0.65, z = cz + (rnd() - 0.5) * dp * 0.65;
        box(0x8d959e, x, y0 + h + 0.65, z, 1.8, 1.15, 1.35);
        box(0x2e353d, x, y0 + h + 1.28, z, 1.1, 0.16, 0.9);
      }
    });

    function buildBatch(list, m, shadow) {
      if (!list.length) return null;
      const im = new THREE.InstancedMesh(geo, m, list.length);
      list.forEach(function (e, i) {
        d.position.set(e[1], e[2], e[3]); d.rotation.set(0, 0, 0); d.scale.set(e[4], e[5], e[6]); d.updateMatrix();
        im.setMatrixAt(i, d.matrix); im.setColorAt(i, col.setHex(e[0]));
      });
      im.computeBoundingSphere();
      im.castShadow = !!shadow;
      im.receiveShadow = true;
      scene.add(im);
      return im;
    }

    buildBatch(boxes, mat, true);
    buildBatch(rails, glassRailMat, false);
    buildBatch(awnings, awningMat, true);

    // Gece sıcak yanan mağaza vitrinleri (environment.js nightBoost ile kontrol edilir)
    if (shopGlow.length) {
      const shopMat = new THREE.MeshStandardMaterial({
        color: 0x33404c, emissive: new THREE.Color(0xffd088), emissiveIntensity: 0,
        roughness: 0.14, metalness: 0.5
      });
      shopMat.userData.nightBoost = 2.4;
      buildBatch(shopGlow, shopMat, false);
      if (this.buildingEmissiveMats) this.buildingEmissiveMats.push(shopMat);
    }
  };
})();
