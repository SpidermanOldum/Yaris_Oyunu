/* NİTRO ROTASI — atmosferik perspektif, zeminde kar örtüsü, taş ve çalı yoğunluğu */
(function () {
  'use strict';
  const touch = matchMedia('(pointer: coarse)').matches;

  // 1) Yükseklik sisi + mesafeyle soğuyan hava perspektifi (fog kullanan tüm malzemeler)
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying float vFogY;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\n vFogDepth = -mvPosition.z;\n vFogY = cameraPosition.y + dot(vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y), mvPosition.xyz);\n#endif';
  C.fog_pars_fragment += '\n#ifdef USE_FOG\n varying float vFogY;\n#endif';
  C.fog_fragment = [
    '#ifdef USE_FOG',
    ' float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);',
    ' float low = exp(-max(vFogY, 0.0) * 0.09) * (1.0 - exp(-max(vFogDepth - 100.0, 0.0) * 0.0018)) * 0.22;',
    ' fogFactor = 1.0 - (1.0 - fogFactor) * (1.0 - low);',
    ' vec3 air = mix(fogColor, fogColor * vec3(0.82, 0.92, 1.15), smoothstep(150.0, 900.0, vFogDepth));',
    ' gl_FragColor.rgb = mix(gl_FragColor.rgb, air, fogFactor);',
    '#endif'
  ].join('\n');

  // 2) Kar örtüsü: yukarı bakan yüzeyler Environment.snowCover ile beyazlar
  const snow = { value: 0 };
  function patchSnow(game) {
    const skip = new Set();
    (game.cars || []).forEach(function (c) {
      if (c.visual) c.visual.group.traverse(function (o) { [].concat(o.material || []).forEach(function (m) { skip.add(m); }); });
    });
    game.scene.traverse(function (o) {
      [].concat(o.material || []).forEach(function (m) {
        if (!m.isMeshStandardMaterial || m.transparent || skip.has(m) || m.userData.snowy) return;
        m.userData.snowy = true;
        const old = m.onBeforeCompile, key = m.customProgramCacheKey();
        m.onBeforeCompile = function (sh, r) {
          old.call(this, sh, r);
          sh.uniforms.aaaSnow = snow;
          sh.fragmentShader = 'uniform float aaaSnow;\n' + sh.fragmentShader.replace('#include <lights_physical_fragment>', [
            'float snowUp = dot(normal, viewMatrix[1].xyz);',
            'float snowAmt = clamp(aaaSnow * 1.1, 0.0, 0.82) * smoothstep(0.45, 0.9, snowUp);',
            'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.82, 0.9), snowAmt);',
            'roughnessFactor = mix(roughnessFactor, 0.72, snowAmt);',
            'metalnessFactor *= 1.0 - snowAmt;',
            '#include <lights_physical_fragment>'
          ].join('\n'));
        };
        m.customProgramCacheKey = function () { return key + '|snow'; };
        m.needsUpdate = true;
      });
    });
  }
  const E = NR.Environment.prototype, update = E.update;
  E.update = function (dt) {
    update.call(this, dt);
    if (!this._snowPatched && this.game.cars && this.game.cars.length) { this._snowPatched = true; patchSnow(this.game); }
    snow.value = this.snowCover;
  };

  // 3) Pist kenarına düzensiz taşlar, çakıllar ve çalılar (yalnızca düz pist haritası)
  function rough(geo, amount, seed) {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {   // aynı köşe aynı miktarda oynar, yüzey yırtılmaz
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = 1 + Math.sin(x * 7.1 + y * 11.3 + z * 5.7 + seed) * amount;
      p.setXYZ(i, x * n, y * n, z * n);
    }
    geo.computeVertexNormals();
    return geo;
  }
  const grass = NR.buildGrass;
  NR.buildGrass = function (track) {
    grass(track);
    if (track.cfg.theme !== 'circuit') return;
    const N = track.N, rnd = NR.U.rng(5150), min = track.halfWidth + 2.2;
    function free(x, z) {
      for (let i = 0; i < N; i += 4) {
        const a = x - track.px[i], b = z - track.pz[i];
        if (a * a + b * b < min * min) return false;
      }
      return true;
    }
    const kinds = [   // [geometri, adet/parça, boyMin, boyMax, ton, doygunluk, parlaklık, yassılık]
      [rough(new THREE.IcosahedronGeometry(1, 1), 0.28, 1), 14, 0.2, 0.85, 0.08, 0.1, 0.3, 0.65],
      [rough(new THREE.DodecahedronGeometry(1, 0), 0.2, 4), 90, 0.04, 0.14, 0.07, 0.12, 0.34, 0.7],
      [rough(new THREE.IcosahedronGeometry(1, 2), 0.3, 9), 16, 0.35, 0.95, 0.26, 0.45, 0.17, 0.8]
    ];
    const d = new THREE.Object3D(), col = new THREE.Color(), CHUNKS = 24;
    kinds.forEach(function (k) {
      const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true });
      const per = touch ? Math.ceil(k[1] * 0.45) : k[1];
      for (let c = 0; c < CHUNKS; c++) {
        const mesh = new THREE.InstancedMesh(k[0], mat, per);
        let n = 0;
        for (let t = 0; t < per * 3 && n < per; t++) {
          const i = Math.floor((c + rnd()) * N / CHUNKS) % N;
          const off = (rnd() > 0.5 ? 1 : -1) * (min + rnd() * rnd() * 20);
          const x = track.px[i] - track.tz[i] * off, z = track.pz[i] + track.tx[i] * off;
          if (!free(x, z)) continue;
          const s = k[2] + rnd() * rnd() * (k[3] - k[2]);
          d.position.set(x, s * k[7] * 0.45, z);
          d.rotation.set(rnd() * 0.5, rnd() * 6.28, rnd() * 0.5);
          d.scale.set(s * (0.8 + rnd() * 0.6), s * k[7], s * (0.8 + rnd() * 0.6));
          d.updateMatrix();
          mesh.setMatrixAt(n, d.matrix);
          mesh.setColorAt(n, col.setHSL(k[4] + (rnd() - 0.5) * 0.05, k[5], k[6] * (0.75 + rnd() * 0.5)));
          n++;
        }
        mesh.count = n;
        mesh.name = 'grass_detail';
        mesh.userData.grassChunk = true;
        mesh.computeBoundingSphere();
        mesh.receiveShadow = true;
        track.scene.add(mesh);
      }
    });
  };
})();
