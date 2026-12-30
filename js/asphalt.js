/* NİTRO ROTASI — gerçekçi asfalt: dünya koordinatında agrega taneleri, yamalar, çatlaklar, pürüz normali */
(function () {
  'use strict';
  let noise = null, done = null;
  function makeNoise() {
    const S = 512, rnd = NR.U.rng(77), h = new Float32Array(S * S), data = new Uint8Array(S * S * 4);
    for (let i = 0; i < 26000; i++) {                       // taş taneleri (dikişsiz)
      const x = rnd() * S | 0, y = rnd() * S | 0, r = 1 + rnd() * rnd() * 4, v = 0.35 + rnd() * 0.65, R = Math.ceil(r);
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        const q = 1 - (dx * dx + dy * dy) / (r * r);
        if (q > 0) { const k = ((y + dy + S) % S) * S + ((x + dx + S) % S); h[k] = Math.max(h[k], v * Math.min(1, q * 2)); }
      }
    }
    const low = [], N = 16;
    for (let i = 0; i < N * N; i++) low.push(rnd());
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const k = y * S + x, u = x / S * N, v = y / S * N, i = u | 0, j = v | 0;
      const a = u - i, b = v - j, at = function (p, q) { return low[(q % N) * N + (p % N)]; };
      data[k * 4] = h[k] * 255;
      data[k * 4 + 1] = Math.max(0, Math.min(255, 128 + (h[y * S + (x + 1) % S] - h[y * S + (x + S - 1) % S]) * 127));
      data[k * 4 + 2] = Math.max(0, Math.min(255, 128 + (h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x]) * 127));
      data[k * 4 + 3] = ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b) * 255;
    }
    const t = new THREE.DataTexture(data, S, S);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 16; t.needsUpdate = true;
    return t;
  }
  function patch(m) {
    const old = m.onBeforeCompile, key = m.customProgramCacheKey();
    m.onBeforeCompile = function (sh, r) {
      old.call(this, sh, r);
      sh.uniforms.asphNoise = { value: noise };
      sh.vertexShader = 'varying vec2 vAsph;\n' + sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\nvAsph = (modelMatrix * vec4(transformed, 1.0)).xz;');
      sh.fragmentShader = 'uniform sampler2D asphNoise;\nvarying vec2 vAsph;\n' + sh.fragmentShader
        .replace('void main() {', 'void main() {\nvec4 grain = texture2D(asphNoise, vAsph / 1.9);')
        .replace('#include <color_fragment>', [
          '#include <color_fragment>',
          'float patchN = texture2D(asphNoise, vAsph / 37.0).a;',
          'float crackN = texture2D(asphNoise, vAsph / 9.0).a + (texture2D(asphNoise, vAsph / 1.3).a - 0.5) * 0.16;',
          'float crack = (1.0 - smoothstep(0.004, 0.014, abs(crackN - 0.5))) * smoothstep(0.52, 0.66, texture2D(asphNoise, vAsph / 61.0 + 0.3).a);',
          'float paint = smoothstep(0.35, 0.6, dot(diffuseColor.rgb, vec3(0.333)));',   // yol çizgileri korunur
          'float tone = (0.62 + grain.r * 0.85) * (0.78 + patchN * 0.45) * (1.0 - crack * 0.65);',
          'diffuseColor.rgb *= mix(tone, 0.85 + grain.r * 0.25, paint);'
        ].join('\n'))
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * (1.06 - grain.r * 0.3), 0.05, 1.0);')
        .replace('#include <normal_fragment_maps>', [
          '#include <normal_fragment_maps>',
          'vec2 bump = (texture2D(asphNoise, vAsph / 1.9).gb * 2.0 - 1.0) * 0.75;',
          'normal = normalize(normal - (viewMatrix[0].xyz * bump.x + viewMatrix[2].xyz * bump.y));'
        ].join('\n'));
    };
    m.customProgramCacheKey = function () { return key + '|asphalt'; };
    m.needsUpdate = true;
  }
  const fx = NR.screenFx;
  NR.screenFx = function (game, cfg) {
    if (done !== game.scene && game.cars && game.cars.length) {
      if (!noise) noise = makeNoise();
      game.scene.traverse(function (o) {
        if ((o.name === 'ow-road-asphalt' || o.name === 'road') && !o.material.userData.asph) { o.material.userData.asph = true; patch(o.material); done = game.scene; }
      });
    }
    fx(game, cfg);
  };
})();
