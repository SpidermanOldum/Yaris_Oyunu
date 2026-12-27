/* NİTRO ROTASI — asfalt için Parallax Occlusion Mapping (prosedürel çakıl yükseklik haritası) */
(function () {
  'use strict';
  const POM = {
    pomDepth: { value: 0.025 },  // derinlik (m)
    pomTile: { value: 1.6 },     // yükseklik dokusunun tekrar boyu (m)
    pomFar: { value: 26 }        // efektin söndüğü mesafe (m)
  };

  let heightCache = null, noiseCache = null;
  function heightTex() {
    if (heightCache) return heightCache;
    const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'), rnd = NR.U.rng(4242);
    x.fillStyle = '#202020'; x.fillRect(0, 0, S, S);
    x.globalCompositeOperation = 'lighten';
    for (let i = 0; i < 3800; i++) {
      const px = rnd() * S, py = rnd() * S, r = 3 + rnd() * rnd() * 10, h = Math.floor(150 + rnd() * 105);
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {   // kenarlarda dikişsiz
        if (px + ox < -r || px + ox > S + r || py + oy < -r || py + oy > S + r) continue;
        const g = x.createRadialGradient(px + ox, py + oy, r * 0.5, px + ox, py + oy, r);
        g.addColorStop(0, 'rgb(' + h + ',' + h + ',' + h + ')'); g.addColorStop(1, '#202020');
        x.fillStyle = g;
        x.beginPath(); x.arc(px + ox, py + oy, r, 0, 7); x.fill();
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    heightCache = t;
    return t;
  }

  // Kademeli (cascaded) normal map: aynı gürültü üç ölçekte, her biri kendi mesafesinde söner
  const CASCADE = {
    cascScale: { value: new THREE.Vector3(0.45, 2.7, 13) },        // her kademenin tekrar boyu (m)
    cascStrength: { value: new THREE.Vector3(0.45, 0.22, 0.10) },  // eğim gücü: ince, orta, geniş
    cascFar: { value: new THREE.Vector3(14, 55, 220) }             // sönme mesafesi (m)
  };
  function noiseNormalTex() {
    if (noiseCache) return noiseCache;
    const S = 256, rnd = NR.U.rng(917), h = new Float32Array(S * S);
    [[8, 0.5], [16, 0.3], [32, 0.2]].forEach(function (o) {        // dikişsiz değer gürültüsü
      const n = o[0], g = [];
      for (let i = 0; i < n * n; i++) g.push(rnd());
      const at = function (i, j) { return g[(j % n) * n + (i % n)]; };
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const u = x / S * n, v = y / S * n, i = u | 0, j = v | 0;
        let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
        h[y * S + x] += o[1] * ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b);
      }
    });
    const data = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const dx = (h[y * S + (x + 1) % S] - h[y * S + (x + S - 1) % S]) * 6;
      const dy = (h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x]) * 6;
      data[i] = Math.max(0, Math.min(255, 127.5 + dx * 127.5));
      data[i + 1] = Math.max(0, Math.min(255, 127.5 + dy * 127.5));
      data[i + 3] = 255;
    }
    const t = new THREE.DataTexture(data, S, S);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    noiseCache = t;
    return t;
  }

  NR.applyRoadPOM = function (mat, widthM, lengthM) {
    const uniforms = Object.assign({ pomMap: { value: heightTex() },
      pomSize: { value: new THREE.Vector2(widthM, lengthM) }, cascMap: { value: noiseNormalTex() } }, POM, CASCADE);
    mat.onBeforeCompile = function (sh) {
      Object.assign(sh.uniforms, uniforms);
      let f = sh.fragmentShader;
      f = f.replace('void main() {', [
        'uniform sampler2D pomMap;', 'uniform sampler2D cascMap;', 'uniform vec3 cascScale;', 'uniform vec3 cascStrength;', 'uniform vec3 cascFar;', 'uniform vec2 pomSize;', 'uniform float pomDepth;', 'uniform float pomTile;', 'uniform float pomFar;',
        'void main() {'
      ].join('\n'));
      f = f.replace('#include <map_fragment>', [
        'vec2 meters = vMapUv * pomSize;',
        'vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition);',
        'vec2 du1 = dFdx(meters), du2 = dFdy(meters);',
        'float det = du1.x * du2.y - du2.x * du1.y;',
        'float sgn = det < 0.0 ? -1.0 : 1.0;',
        'vec3 T = normalize((dp1 * du2.y - dp2 * du1.y) * sgn);',
        'vec3 B = normalize((dp2 * du1.x - dp1 * du2.x) * sgn);',
        'vec3 V = normalize(vViewPosition);',
        'vec3 vt = vec3(dot(V, T), dot(V, B), max(dot(V, normalize(vNormal)), 0.0));',
        'float fade = 1.0 - smoothstep(pomFar * 0.5, pomFar, length(vViewPosition));',
        'vec2 st = meters / pomTile, gx = du1 / pomTile, gy = du2 / pomTile;',
        'float h = textureGrad(pomMap, st, gx, gy).r;',
        'if (fade > 0.0) {',
        '  float steps = floor(mix(28.0, 8.0, vt.z));',
        '  float layer = 1.0 / steps;',
        '  vec2 delta = vt.xy / max(vt.z, 0.22) * pomDepth * fade / pomTile * layer;',
        '  float d = 0.0, hd = 1.0 - h, prev = hd;',
        '  for (int i = 0; i < 28; i++) {',
        '    if (d >= hd) break;',
        '    prev = hd; st -= delta; d += layer;',
        '    hd = 1.0 - textureGrad(pomMap, st, gx, gy).r;',
        '  }',
        '  float after = hd - d, before = prev - d + layer;',
        '  st += delta * clamp(after / (after - before - 1e-5), 0.0, 1.0);',
        '  h = textureGrad(pomMap, st, gx, gy).r;',
        '}',
        'vec2 shifted = vMapUv + (st * pomTile - meters) / pomSize;',
        'diffuseColor *= textureGrad(map, shifted, dFdx(vMapUv), dFdy(vMapUv));',
        'diffuseColor.rgb *= mix(1.0, 0.45 + 0.85 * h, fade);',
        'float e = 1.0 / 512.0;',
        'vec2 slope = vec2(textureGrad(pomMap, st + vec2(e, 0.0), gx, gy).r - h,',
        '  textureGrad(pomMap, st + vec2(0.0, e), gx, gy).r - h) * pomDepth / (e * pomTile) * fade;'
      ].join('\n'));
      f = f.replace('#include <normal_fragment_maps>', [
        'float dist = length(vViewPosition);',
        'vec3 w = (1.0 - smoothstep(cascFar * 0.4, cascFar, vec3(dist))) * cascStrength;',
        'vec2 casc = (texture2D(cascMap, meters / cascScale.x).rg * 2.0 - 1.0) * w.x',
        '  + (texture2D(cascMap, meters / cascScale.y + 0.37).rg * 2.0 - 1.0) * w.y',
        '  + (texture2D(cascMap, meters / cascScale.z + 0.71).rg * 2.0 - 1.0) * w.z;',
        'slope += casc;',
        'normal = normalize(normal - T * slope.x - B * slope.y);'
      ].join('\n'));
      sh.fragmentShader = f;
    };
    mat.customProgramCacheKey = function () { return 'nr-pom'; };
  };
})();
