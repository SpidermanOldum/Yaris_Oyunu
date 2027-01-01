/* NİTRO ROTASI — prosedürel, rüzgârda sallanan çimen (instancing; parçalı olduğu için görünmeyen kısım çizilmez) */
(function () {
  'use strict';
  const CHUNKS = 60, PER_CHUNK = 1400;   // FPS düşerse PER_CHUNK'ı azalt
  const time = { value: 0 };

  NR.buildGrass = function (track) {
    const N = track.N, rnd = NR.U.rng(2026), minD = track.halfWidth + 2.0;
    const blade = new THREE.BufferGeometry();   // uca doğru incelen 2 parçalı yaprak
    blade.setAttribute('position', new THREE.Float32BufferAttribute([-0.035, 0, 0, 0.035, 0, 0, -0.024, 0.2, 0.02, 0.024, 0.2, 0.02, 0, 0.42, 0.08], 3));
    blade.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    blade.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide });
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.grassTime = time;
      sh.uniforms.grassWind = NR.vegetationWind;
      sh.uniforms.grassPlayer = NR.vegetationPlayer;
      sh.vertexShader = 'uniform float grassTime, grassWind;\nuniform vec2 grassPlayer;\nvarying float vH;\n' + sh.vertexShader.replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        'vH = position.y / 0.42;',
        'vec2 root = instanceMatrix[3].xz;',
        'float wind = sin(grassTime * 2.1 + root.x * 0.35 + root.y * 0.27) + 0.5 * sin(grassTime * 4.3 + root.x * 1.3);',
        'transformed.x += wind * (0.025 + grassWind * 0.12) * vH * vH;',
        'transformed.z += wind * (0.015 + grassWind * 0.07) * vH * vH;',
        'vec2 away = root - grassPlayer;',
        'float bend = 1.0 - smoothstep(0.6, 2.4, length(away));',
        'transformed.xz += away / max(0.1, length(away)) * bend * vH * 0.32;',
        'transformed.y *= 1.0 - bend * 0.62;'
      ].join('\n'));
      sh.fragmentShader = 'varying float vH;\n' + sh.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb *= 0.45 + 0.85 * vH;')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    };

    // Yol örneklerini hücrelere ayırarak yakınlık sorgularını hızlandırır.
    const roadCells = new Map(), cell = minD;
    for (let i = 0; i < N; i += 4) {
      const key = Math.floor(track.px[i] / cell) + ',' + Math.floor(track.pz[i] / cell);
      if (!roadCells.has(key)) roadCells.set(key, []);
      roadCells.get(key).push(i);
    }
    function onRoad(x, z) {
      const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        const list = roadCells.get((cx + dx) + ',' + (cz + dz));
        if (!list) continue;
        for (const i of list) {
          const a = x - track.px[i], b = z - track.pz[i];
          if (a * a + b * b < minD * minD) return true;
        }
      }
      return false;
    }
    const d = new THREE.Object3D(), col = new THREE.Color();
    for (let c = 0; c < CHUNKS; c++) {
      const mesh = new THREE.InstancedMesh(blade, mat, PER_CHUNK);
      let n = 0;
      for (let t = 0; n < PER_CHUNK && t < PER_CHUNK / 3; t++) {   // her denemede bir öbek
        const i = Math.floor((c + rnd()) * N / CHUNKS) % N, side = rnd() > 0.5 ? 1 : -1;
        const off = side * (minD + rnd() * rnd() * 12);
        const x = track.px[i] - track.tz[i] * off, z = track.pz[i] + track.tx[i] * off;
        if (onRoad(x, z)) continue;
        for (let k = 0; k < 7 && n < PER_CHUNK; k++) {
          d.position.set(x + (rnd() - 0.5) * 0.7, 0, z + (rnd() - 0.5) * 0.7);
          d.rotation.set((rnd() - 0.5) * 0.4, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.4);
          d.scale.setScalar(1.2 + rnd() * 1.1);
          d.updateMatrix();
          mesh.setMatrixAt(n, d.matrix);
          mesh.setColorAt(n, col.setHSL(0.2 + rnd() * 0.09, 0.5, 0.22 + rnd() * 0.12));
          n++;
        }
      }
      mesh.count = n;
      mesh.name = 'grass_chunk';
      mesh.userData.grassChunk = true;
      mesh.computeBoundingSphere();
      mesh.onBeforeRender = function () { time.value = performance.now() / 1000; };
      track.scene.add(mesh);
    }
  };
})();
