/* NİTRO ROTASI — prosedürel PBR araç yüzeyleri */
(function () {
  'use strict';
  const S = 256, count = S * S, height = new Float32Array(count);
  const packedPaint = new Uint8Array(count * 4), packedMetal = new Uint8Array(count * 4);
  const albedo = new Uint8Array(count * 4), normal = new Uint8Array(count * 4);
  const done = new WeakSet();
  let maps = null, environment = null;

  function hash(x, y) {
    let n = Math.imul(x + 17, 374761393) ^ Math.imul(y + 29, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }
  function noise(x, y, px, py) {
    const ix = Math.floor(x), iy = Math.floor(y);
    let u = x - ix, v = y - iy;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const h = function (a, b) { return hash((a % px + px) % px, (b % py + py) % py); };
    const a = h(ix, iy) * (1 - u) + h(ix + 1, iy) * u;
    const b = h(ix, iy + 1) * (1 - u) + h(ix + 1, iy + 1) * u;
    return a * (1 - v) + b * v;
  }
  function texture(data) {
    const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  }
  function surfaceMaps() {
    if (maps) return maps;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const j = y * S + x, i = j * 4;
      const grain = hash(x, y), cloud = noise(x / 32, y / 32, 8, 8);
      const brush = noise(x / 32, y / 2, 8, 128) * 0.75 + grain * 0.25;
      height[j] = brush;
      const pr = Math.round(166 + 46 * cloud + 20 * grain);
      const mr = Math.round(112 + 95 * brush + 18 * cloud);
      packedPaint.set([255, pr, Math.round(242 + 13 * grain), 255], i);
      packedMetal.set([255, mr, 255, 255], i);
      const c = Math.round(248 + cloud * 5 + grain * 2);
      albedo.set([c, c, c, 255], i);
    }
    function h(x, y) { return height[((y + S) % S) * S + (x + S) % S]; }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const nx = (h(x - 1, y) - h(x + 1, y)) * 0.6;
      const ny = (h(x, y - 1) - h(x, y + 1)) * 0.6;
      const d = Math.hypot(nx, ny, 1), i = (y * S + x) * 4;
      normal.set([Math.round((nx / d * 0.5 + 0.5) * 255), Math.round((ny / d * 0.5 + 0.5) * 255),
        Math.round((1 / d * 0.5 + 0.5) * 255), 255], i);
    }
    maps = { paint: texture(packedPaint), metal: texture(packedMetal), color: texture(albedo), normal: texture(normal) };
    return maps;
  }
  function env() {
    if (environment) return environment;
    const w = 256, h = 128, data = new Uint16Array(w * h * 4), half = THREE.DataUtils.toHalfFloat;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = (y / (h - 1) - 0.5) * Math.PI, u = x / w;
      const horizon = Math.exp(-Math.abs(v) * 7);
      const ridge = 0.025 + 0.018 * Math.sin(u * Math.PI * 22) + 0.012 * Math.sin(u * Math.PI * 46);
      const sun = Math.exp(-Math.pow((u - 0.62) * 65, 2) - Math.pow((v - 0.36) * 15, 2)) * 14;
      let r, g, b;
      if (v < ridge && v > -0.12) { r = 0.12; g = 0.105; b = 0.09; }
      else if (v < 0) {
        const k = 0.035 + 0.035 * (0.5 + 0.5 * Math.cos(u * Math.PI * 16));
        r = k * 1.15; g = k; b = k * 0.9;
      } else {
        const k = Math.min(1, v / 1.2);
        r = 0.42 - 0.30 * k + horizon * 0.9;
        g = 0.57 - 0.30 * k + horizon * 0.45;
        b = 0.82 - 0.28 * k + horizon * 0.12;
      }
      const i = (y * w + x) * 4;
      data[i] = half(r + sun); data[i + 1] = half(g + sun * 0.78);
      data[i + 2] = half(b + sun * 0.52); data[i + 3] = half(1);
    }
    environment = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
    environment.mapping = THREE.EquirectangularReflectionMapping;
    environment.magFilter = environment.minFilter = THREE.LinearFilter;
    environment.needsUpdate = true;
    return environment;
  }
  function enhance(mat, hasUv) {
    if (!mat || done.has(mat) || !mat.isMeshStandardMaterial || mat.transparent) return;
    done.add(mat);
    const m = surfaceMaps(), paint = mat.isMeshPhysicalMaterial && mat.clearcoat > 0;
    if (paint) {
      mat.metalness = 0.86; mat.roughness = 0.28;
      mat.clearcoat = 1; mat.clearcoatRoughness = 0.055;
      if (hasUv) {
        mat.roughnessMap = m.paint; mat.metalnessMap = m.paint;
        if (!mat.map) mat.map = m.color;
      }
      if (mat.normalScale) mat.normalScale.set(0.34, 0.34);
      if (mat.clearcoatNormalScale) mat.clearcoatNormalScale.set(0.08, 0.08);
    } else if (mat.metalness >= 0.65 && mat.roughness >= 0.08) {
      if (hasUv) {
        mat.roughnessMap = m.metal; mat.metalnessMap = m.metal;
        if (!mat.normalMap) { mat.normalMap = m.normal; mat.normalScale.set(0.12, 0.12); }
      }
      mat.roughness = Math.min(0.5, Math.max(0.19, mat.roughness * 1.25));
    }
    if (mat.metalness >= 0.45) {
      // Sabit prosedürel envMap yerine sahnenin HDRI ortamı (scene.environment) kullanılır;
      // böylece araç yansımaları gündüz / gün batımı / gece / bulutlu havayla otomatik değişir.
      if (mat.envMap && mat.envMap === environment) mat.envMap = null;
      mat.envMapIntensity = paint ? Math.max(1.5, mat.envMapIntensity || 1) : Math.max(1.3, mat.envMapIntensity || 1);
    }
    mat.needsUpdate = true;
  }
  NR.surfaceEnvironment = env;
  const create = NR.createCar;
  NR.createCar = function (def, isPlayer) {
    const car = create(def, isPlayer);
    car.group.traverse(function (obj) {
      if (!obj.isMesh) return;
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of materials) enhance(mat, !!obj.geometry.attributes.uv);
    });
    return car;
  };
})();
