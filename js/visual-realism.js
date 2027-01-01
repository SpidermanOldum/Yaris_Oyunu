/* Sahneye bağlı gökyüzü aydınlatması (HDRI çeşitleri + yedek prosedürel IBL) ve oyuncu araç yansımaları */
(function () {
  'use strict';
  let sceneRef = null, skyTarget = null, pm = null, lastSun = new THREE.Vector3(9, 9, 9);
  let lastCloud = -1, lastDay = -1, lastTime = -1e9, lastVisual = null;
  const checked = new WeakSet(), skyPosition = new THREE.Vector3(), skyScale = new THREE.Vector3();
  let skyMesh = null;
  function smooth(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function skyTexture(env) {
    const w = 128, h = 64, data = new Uint16Array(w * h * 4), sun = env.sunDir, day = env.daylight, cloud = env.cloud;
    const sunset = 1 - smooth(0, 0.48, sun.y);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const lat = ((y + 0.5) / h - 0.5) * Math.PI, lon = ((x + 0.5) / w - 0.5) * Math.PI * 2;
      const dy = Math.sin(lat), dx = Math.cos(lat) * Math.cos(lon), dz = Math.cos(lat) * Math.sin(lon);
      const elev = Math.max(0, dy), t = Math.pow(elev, 0.55), dot = dx * sun.x + dy * sun.y + dz * sun.z;
      const glow = Math.pow(Math.max(0, dot), 80) * day * (1 - cloud) * 2.0;
      const disk = smooth(0.9992, 0.9999, dot) * day * (1 - cloud) * 8;
      const cloudNoise = 0.5 + 0.25 * Math.sin(dx * 18 + dz * 9) + 0.25 * Math.sin(dz * 27 - dx * 12);
      const c = smooth(0.72 - cloud * 0.5, 0.88 - cloud * 0.35, cloudNoise) * smooth(0, 0.15, elev) * 0.65;
      const top = [0.12, 0.38 * (1 - sunset) + 0.08 * sunset, 0.76 * (1 - sunset) + 0.28 * sunset];
      const horizon = [0.70 * (1 - sunset) + sunset, 0.84 * (1 - sunset) + 0.52 * sunset, 0.94 * (1 - sunset) + 0.23 * sunset];
      const night = [0.08 * (1 - elev) + 0.012 * elev, 0.11 * (1 - elev) + 0.02 * elev, 0.18 * (1 - elev) + 0.055 * elev];
      const g = [1, 0.68, 0.32], s = [1, 0.92, 0.74], k = (y * w + x) * 4;
      for (let j = 0; j < 3; j++) {
        let v = (horizon[j] * (1 - t) + top[j] * t) * day + night[j] * (1 - day);
        v = v * (1 - c) + (0.1 * (1 - day) + (0.77 - cloud * 0.3) * day) * c;
        v = v * (1 - cloud * 0.55) + (0.035 * (1 - day) + 0.37 * day) * cloud * 0.55;
        v += g[j] * glow + s[j] * disk;
        if (dy < 0) { const f = smooth(0, 0.18, -dy); v = v * (1 - f) + [0.09, 0.08, 0.065][j] * f; }
        data[k + j] = THREE.DataUtils.toHalfFloat(v);
      }
      data[k + 3] = THREE.DataUtils.toHalfFloat(1);
    }
    const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.LinearSRGBColorSpace;
    tex.needsUpdate = true; return tex;
  }
  function clearLegacy(scene) {
    const seen = new Set();
    scene.traverse(function (o) {
      if (!o.material) return;
      for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
        if (!m.isMeshStandardMaterial || seen.has(m)) continue;
        seen.add(m);
        if (m.envMap && m.envMap.mapping === THREE.EquirectangularReflectionMapping) {
          m.envMap = null; m.needsUpdate = true;
        }
      }
    });
  }
  function addReflection(v) {
    if (!v || !v.glb || v.reflect) return;
    const clones = new Map(), mats = [];
    v.group.traverse(function (o) {
      if (!o.isMesh || Array.isArray(o.material)) return;
      const m = o.material;
      if (!m.isMeshStandardMaterial || m.transparent || (m.metalness < 0.4 && !(m.clearcoat > 0))) return;
      if (!clones.has(m)) {
        const n = m.clone(); n.onBeforeCompile = m.onBeforeCompile; n.customProgramCacheKey = m.customProgramCacheKey;
        n.envMap = null; clones.set(m, n); mats.push(n); v.ownedMats.push(n);
      }
      o.material = clones.get(m);
      if (v.paintMat === m) v.paintMat = o.material;
    });
    if (!mats.length) return;
    let rt = null, cube = null, face = 0, cycles = 0;
    const group = v.group, position = new THREE.Vector3();
    v.reflect = function (renderer, scene) {
      if (!rt) {
        const type = renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
        const mobile = matchMedia('(pointer: coarse)').matches;
        const resolution = mobile ? 128 : 256;
        rt = new THREE.WebGLCubeRenderTarget(resolution, { type: type, generateMipmaps: false });
        cube = new THREE.CubeCamera(0.3, 350, rt);
        cube.coordinateSystem = renderer.coordinateSystem; cube.updateCoordinateSystem();
      }
      group.getWorldPosition(position); cube.position.copy(position); cube.position.y += 1; cube.updateMatrixWorld(true);
      const old = renderer.getRenderTarget(), active = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
      const auto = renderer.shadowMap.autoUpdate, needs = renderer.shadowMap.needsUpdate, visible = group.visible;
      const sky = skyMesh && skyMesh.parent === scene ? skyMesh : null;
      if (sky) {
        skyPosition.copy(sky.position); skyScale.copy(sky.scale);
        sky.position.copy(position); sky.scale.setScalar(0.06);
      }
      renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false; group.visible = false;
      try {
        renderer.setRenderTarget(rt, face); renderer.clear(); renderer.render(scene, cube.children[face]);
        face = (face + 1) % 6;
        if (face === 0) {
          if (cycles === 0) for (const m of mats) { m.envMap = rt.texture; m.needsUpdate = true; }
          if (cycles % 2 === 0) rt.texture.needsPMREMUpdate = true;
          cycles++;
        }
      } finally {
        renderer.setRenderTarget(old, active, mip); group.visible = visible;
        if (sky) { sky.position.copy(skyPosition); sky.scale.copy(skyScale); sky.updateMatrixWorld(true); }
        renderer.shadowMap.autoUpdate = auto; renderer.shadowMap.needsUpdate = needs;
      }
    };
    v.reflect.dispose = function () {
      for (const m of mats) { m.envMap = null; m.needsUpdate = true; }
      if (rt) rt.dispose(); rt = null; cube = null; face = 0; cycles = 0;
    };
  }
  NR.updateVisualRealism = function (game) {
    const scene = game.scene, env = game.environment, renderer = game.renderer;
    if (!env || !env.sunDir) return;
    skyMesh = env.sky;
    const now = performance.now();
    if (scene !== sceneRef) {
      if (sceneRef && skyTarget && sceneRef.environment === skyTarget.texture) sceneRef.environment = null;
      if (skyTarget) { skyTarget.dispose(); skyTarget = null; }
      sceneRef = scene; lastVisual = null; lastTime = -1e9; clearLegacy(scene);
    }
    // Oyuncu aracı: bilgisayar modunda gerçek sahne yansıması (küp kamera); AI araçları HDRI ortam ışığını kullanır
    const v = game.player && game.player.visual;
    if (v !== lastVisual) {
      lastVisual = v;
      if (v && game._profile !== 'mobile' && !game._isTouch) addReflection(v);
    }
    // HDRI çeşitleriyle ortam ışığı (gündüz / gün batımı / gece / bulutlu)
    const A = NR.Assets, variant = env.skyVariant || 'sunset';
    if (A && ((A.hdri && A.hdri[variant]) || A.hdrTex)) {
      const key = (A.hdri && A.hdri[variant]) ? variant : 'sunset';
      const e = A.envFor(key, renderer);
      if (e) {
        if (scene.environment !== e) scene.environment = e;
        A.currentVariant = key;
        lastTime = now;
        return;   // HDRI aktif: prosedürel PMREM üretilmez
      }
    }
    // Yedek: prosedürel gök PMREM
    if (!pm) pm = new THREE.PMREMGenerator(renderer);
    const interval = game._profile === 'mobile' ? 20000 : 8000;
    if (!skyTarget || (now - lastTime > interval &&
        (lastSun.dot(env.sunDir) < 0.9995 || Math.abs(lastCloud - env.cloud) > 0.06 || Math.abs(lastDay - env.daylight) > 0.04))) {
      const tex = skyTexture(env);
      try {
        const next = pm.fromEquirectangular(tex);
        if (skyTarget) skyTarget.dispose(); skyTarget = next;
        lastSun.copy(env.sunDir); lastCloud = env.cloud; lastDay = env.daylight; lastTime = now;
      } finally { tex.dispose(); }
    }
    if (skyTarget) scene.environment = skyTarget.texture;
  };
})();
