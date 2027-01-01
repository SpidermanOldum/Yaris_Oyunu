/* NİTRO ROTASI — her yerde prosedürel çimen, zemin ton çeşitliliği, karda ve toprakta lastik izi */
(function () {
  'use strict';
  const touch = matchMedia('(pointer: coarse)').matches;
  const TILE = touch ? 60 : 110, SIDE = touch ? 90 : 230, MARKS = 6000;
  const U = { uCenter: { value: new THREE.Vector2() }, uMap: { value: null }, uMin: { value: new THREE.Vector2() },
    uSpan: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uSnow: { value: 0 } };
  let scene = null, marks = null, snow = 0;
  const E = NR.Environment.prototype, up = E.update;
  E.update = function (dt) { up.call(this, dt); snow = this.snowCover; };

  // Yükseklik (R) ve "çimen çıkabilir" maskesi (G)
  function bake(x0, z0, w, d, S, sample) {
    const data = new Uint16Array(S * S * 4), h = THREE.DataUtils.toHalfFloat;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const v = sample(x0 + (i + 0.5) / S * w, z0 + (j + 0.5) / S * d), k = (j * S + i) * 4;
      data[k] = h(v[0]); data[k + 1] = h(v[1]);
    }
    const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.HalfFloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    U.uMap.value = t; U.uMin.value.set(x0, z0); U.uSpan.value.set(w, d);
  }
  function grass() {
    const rnd = NR.U.rng(404), geo = new THREE.InstancedBufferGeometry(), pos = [], nor = [], off = [];
    for (let b = 0; b < 5; b++) {                       // bir öbekte 5 eğik yaprak
      const a = b * 1.26, c = Math.cos(a), s = Math.sin(a), x = c * 0.11, z = s * 0.11, hh = 0.22 + rnd() * 0.2, lean = 0.1;
      pos.push(x - s * 0.025, 0, z + c * 0.025, x + s * 0.025, 0, z - c * 0.025, x + c * lean, hh, z + s * lean);
      for (let i = 0; i < 3; i++) nor.push(0, 1, 0);
    }
    const step = TILE / SIDE;
    for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) off.push((i + rnd()) * step, (j + rnd()) * step, rnd() * 6.283, 0.6 + rnd() * 0.9);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('off', new THREE.InstancedBufferAttribute(new Float32Array(off), 4));
    geo.instanceCount = SIDE * SIDE;
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide });
    mat.onBeforeCompile = function (sh) {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = 'attribute vec4 off; uniform vec2 uCenter, uMin, uSpan; uniform sampler2D uMap; uniform float uTime, uSnow; varying float vTip; varying float vVar;\n' +
        sh.vertexShader.replace('#include <begin_vertex>', [
          'vec2 wp = uCenter + mod(off.xy - uCenter, ' + TILE.toFixed(1) + ') - ' + (TILE / 2).toFixed(1) + ';',
          'vec2 hm = texture2D(uMap, (wp - uMin) / uSpan).rg;',
          'float fade = 1.0 - smoothstep(' + (TILE * 0.34).toFixed(1) + ', ' + (TILE * 0.5).toFixed(1) + ', distance(wp, uCenter));',
          'float k = off.w * fade * step(0.9, hm.g) * (1.0 - uSnow * 0.55);',
          'float c = cos(off.z), s = sin(off.z);',
          'vTip = position.y / 0.42; vVar = 0.5 + 0.5 * sin(wp.x * 0.13) * sin(wp.y * 0.17);',
          'vec3 transformed = vec3(c * position.x - s * position.z, position.y, s * position.x + c * position.z) * k;',
          'transformed.x += sin(uTime * 2.0 + wp.x * 0.4 + wp.y * 0.3) * 0.08 * vTip * vTip * k;',
          'transformed += vec3(wp.x, hm.r - 0.02, wp.y);'
        ].join('\n'));
      sh.fragmentShader = 'uniform float uSnow; varying float vTip; varying float vVar;\n' + sh.fragmentShader
        .replace('#include <color_fragment>', 'diffuseColor.rgb = mix(vec3(0.045, 0.085, 0.02), mix(vec3(0.19, 0.27, 0.06), vec3(0.32, 0.28, 0.1), vVar), vTip);\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.8, 0.88), uSnow * vTip);')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    };
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false; m.receiveShadow = true;
    return m;
  }
  // Zemine toprak lekeleri ve ton farkı
  function ground(mat) {
    const old = mat.onBeforeCompile, key = mat.customProgramCacheKey();
    mat.onBeforeCompile = function (sh, r) {
      old.call(this, sh, r);
      sh.vertexShader = 'varying vec2 vGnd;\n' + sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\nvGnd = (modelMatrix * vec4(transformed, 1.0)).xz;');
      sh.fragmentShader = 'varying vec2 vGnd;\nfloat gh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\nfloat gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(gh(i), gh(i+vec2(1,0)), f.x), mix(gh(i+vec2(0,1)), gh(i+vec2(1,1)), f.x), f.y); }\n' +
        sh.fragmentShader.replace('#include <color_fragment>', [
          '#include <color_fragment>',
          'float big = gn(vGnd / 23.0) * 0.65 + gn(vGnd / 6.0) * 0.35;',
          'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.11, 0.06), smoothstep(0.6, 0.78, big) * 0.65);',
          'diffuseColor.rgb *= 0.78 + gn(vGnd / 1.4) * 0.3 + gn(vGnd * 6.0) * 0.18;'
        ].join('\n'));
    };
    mat.customProgramCacheKey = function () { return key + '|ground'; };
    mat.needsUpdate = true;
  }
  function makeMarks() {
    const geo = new THREE.BufferGeometry(), idx = [];
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MARKS * 12), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MARKS * 16), 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(MARKS * 12).map(function (v, i) { return i % 3 === 1 ? 1 : 0; }), 3));
    for (let i = 0; i < MARKS; i++) { const a = i * 4; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 0.85,
      side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
    mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = 2;
    return { mesh: mesh, next: 0, last: new Map() };
  }
  const v = new THREE.Vector3();
  function addMarks(game) {
    const w = game._open ? game.openWorld : null, P = marks.mesh.geometry.attributes.position, C = marks.mesh.geometry.attributes.color;
    let changed = false;
    (game.cars || []).forEach(function (car) {
      if (!car.visual) return;
      car.visual.wheels.forEach(function (wh, n) {
        if (wh.front) return;
        const key = car.visual.group.id * 8 + n;
        wh.pivot.getWorldPosition(v);
        const surf = w ? w.surfaceAt(v.x, v.z) : 0;
        const wetness = NR.RoadWeather ? NR.RoadWeather.wet.value : 0;
        const sliding = car.speed > 5 && (car.slip > 2.0 || (car.handbrake && car.speed > 4));
        let color = null;
        if (snow > 0.15) color = [0.16, 0.19, 0.25, Math.min(0.75, snow)];
        else if (surf === 1 || surf === 4) color = [0.07, 0.045, 0.025, 0.7];
        else if (surf === 2) color = [0.045, 0.05, 0.018, 0.6];
        else if (surf === 0 && sliding) color = [0.024, 0.024, 0.028, (0.32 + Math.min(0.3, car.slip * 0.03)) * (1 - wetness * 0.75)];
        if (!color || color[3] < 0.03) { marks.last.delete(key); return; }
        const gy = w ? w.heightAt(v.x, v.z) : 0, x = v.x, z = v.z, y = gy + (w ? 0.098 : 0.06), p = marks.last.get(key);
        // Off-road / toprak: arka tekerlerden toz bulutu
        if ((surf === 1 || surf === 2 || surf === 4) && !wh.front && snow < 0.4 && car.speed > 6 && Math.random() < 0.08 && game.effects && game.effects.tireSmoke) {
          game.effects.tireSmoke(x, z, car.vx, car.vz, 0.45, false, gy, 2);
        }
        if (!p) { marks.last.set(key, { x: x, y: y, z: z, l: null }); return; }
        const dx = x - p.x, dz = z - p.z, len = Math.hypot(dx, dz);
        if (len < 0.3) return;
        if (len > 4) { marks.last.set(key, { x: x, y: y, z: z, l: null }); return; }
        const sx = -dz / len * 0.16, sz = dx / len * 0.16, cur = [x + sx, y, z + sz, x - sx, y, z - sz];
        const prev = p.l || [p.x + sx, p.y, p.z + sz, p.x - sx, p.y, p.z - sz];
        const i = marks.next++ % MARKS;
        P.array.set(prev.concat(cur), i * 12);
        for (let k = 0; k < 4; k++) C.array.set(color, i * 16 + k * 4);
        marks.last.set(key, { x: x, y: y, z: z, l: cur });
        changed = true;
      });
    });
    if (changed) { P.needsUpdate = true; C.needsUpdate = true; }
  }
  function setup(game) {
    scene = game.scene;
    const w = game._open ? game.openWorld : null, t = game.track;
    if (w) {
      const H = w.boundsHalf || 1350, cb = w.cityBounds || { x0: -566, x1: -134, z0: 4, z1: 356 };
      bake(-H, -H, H * 2, H * 2, 1024, function (x, z) {
        const r = w.roadHash.nearest(x, z, 18);
        const city = x > cb.x0 && x < cb.x1 && z > cb.z0 && z < cb.z1;
        return [w.heightAt(x, z), !city && !(r && r.d < r.hw + 1.8) && w.surfaceAt(x, z) === 2 ? 1 : 0];
      });
    }
    else {
      const x0 = Math.min.apply(null, Array.from(t.px)) - 90, x1 = Math.max.apply(null, Array.from(t.px)) + 90;
      const z0 = Math.min.apply(null, Array.from(t.pz)) - 90, z1 = Math.max.apply(null, Array.from(t.pz)) + 90;
      bake(x0, z0, x1 - x0, z1 - z0, 448, function (x, z) {
        let d = 1e9;
        for (let i = 0; i < t.N; i += 3) d = Math.min(d, (x - t.px[i]) * (x - t.px[i]) + (z - t.pz[i]) * (z - t.pz[i]));
        return [0, Math.sqrt(d) > t.halfWidth + 2 ? 1 : 0];
      });
    }
    if (w || t.cfg.theme === 'circuit') scene.add(grass());
    scene.traverse(function (o) {
      const g = o.geometry && o.geometry.parameters;
      if (o.isMesh && (o.name === 'ow-terrain' || (g && g.width === 7200))) ground(o.material);
    });
    marks = makeMarks(); scene.add(marks.mesh);
  }
  const fx = NR.screenFx;
  NR.screenFx = function (game, cfg) {
    if (scene !== game.scene && game.cars && game.cars.length && (game.track || game.openWorld)) setup(game);
    if (marks) {
      U.uCenter.value.set(game.camera.position.x, game.camera.position.z);
      U.uTime.value = performance.now() / 1000; U.uSnow.value = snow;
      addMarks(game);
    }
    fx(game, cfg);
  };
})();
