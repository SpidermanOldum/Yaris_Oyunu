/* NİTRO ROTASI — yüksek poligonlu dünya modelleri
   assets/models/world/*.glb (tools/gen-hd-models.js ile üretilir) yüklenir ve açık dünya ile
   pist haritalarındaki düşük poligonlu nesnelerin (kaya, ev, çit, saman, kütük, bank, direk, çim)
   yerine yakın-LOD olarak çizilir. Düşük poligonlu kopyalar uzak mesafede kalır; böylece
   üçgen bütçesi sınırlı tutulur. */
(function () {
  'use strict';
  if (!window.THREE || !THREE.GLTFLoader) return;

  const touch = matchMedia('(pointer: coarse)').matches;
  const DIR = 'assets/models/world/';
  const NAMES = ['rock_a', 'rock_b', 'rock_c', 'rock_d', 'cliff_a', 'cliff_b',
    'house_a', 'house_b', 'house_c', 'haybale', 'log', 'fence', 'bench', 'pole', 'grass_tuft'];

  /* Grup tanımları: hangi HD modeller, yakınlık yarıçapı ve eşzamanlı örnek üst sınırı */
  const DEFS = {
    rock: { models: ['rock_a', 'rock_b', 'rock_c', 'rock_d'], near: 84, cap: 24, shadow: false },
    cliff: { models: ['cliff_a', 'cliff_b'], near: 150, cap: 6, shadow: false },
    house: { models: ['house_a', 'house_b', 'house_c'], near: 190, cap: 8, shadow: true },
    haybale: { models: ['haybale'], near: 66, cap: 10, shadow: false },
    log: { models: ['log'], near: 66, cap: 12, shadow: false },
    fence: { models: ['fence'], near: 56, cap: 22, shadow: false },
    bench: { models: ['bench'], near: 70, cap: 8, shadow: true },
    pole: { models: ['pole'], near: 78, cap: 10, shadow: false },
    tuft: { models: ['grass_tuft'], near: 26, cap: 70, shadow: false }
  };

  /* Açık dünya doldurma türü -> grup */
  const FILL = { rock: 'rock', house: 'house', hay: 'haybale', log: 'log', fence: 'fence', prop: 'bench', pole: 'pole', tuft: 'tuft' };
  /* Pist eşyası adı -> grup */
  const PROP = [[/^prop_rockmoss/, 'rock'], [/^prop_cliff/, 'cliff'], [/^prop_haybale/, 'haybale'], [/^prop_fence/, 'fence']];

  const HD = {};                       // ad -> { parts:[{geo, mat, key}], tris }
  const groups = {};                   // anahtar -> { def, srcs, meshes, cap, frame, lastCam }
  for (const key in DEFS) groups[key] = { def: DEFS[key], srcs: [], meshes: null, cap: 0, frame: -999, lastCam: new THREE.Vector3(1e9, 0, 0) };
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const WHITE = new THREE.Color(1, 1, 1);
  let ready = false, scene = null, lastScene = null, frame = 0, filled = false;

  /* ---------- GLB yükleme ---------- */
  const loader = new THREE.GLTFLoader();
  const texLoader = new THREE.TextureLoader();

  function makeMaterial(src, key) {
    const m = new THREE.MeshStandardMaterial({
      color: 0xffffff, vertexColors: true,
      roughness: src.roughness === undefined ? 0.85 : src.roughness,
      metalness: src.metalness === undefined ? 0 : src.metalness,
      side: src.side, transparent: false, flatShading: false
    });
    m.name = 'hd_' + key;
    m.userData.shared = true;
    m.userData.hdKey = key;
    return m;
  }

  function loadModel(name) {
    return loader.loadAsync(DIR + name + '.glb').then(function (gltf) {
      gltf.scene.updateMatrixWorld(true);
      const parts = [];
      let tris = 0;
      gltf.scene.traverse(function (o) {
        if (!o.isMesh || !o.geometry || !o.material) return;
        const g = o.geometry;
        if (o.matrixWorld && !o.matrixWorld.equals(new THREE.Matrix4())) g.applyMatrix4(o.matrixWorld);
        const poly = g.index ? g.index.count / 3 : g.attributes.position.count / 3;
        tris += poly;
        const key = o.material.name || 'stone';
        parts.push({ geo: g, mat: makeMaterial(o.material, key), key: key });
      });
      HD[name] = { parts: parts, tris: Math.round(tris) };
    });
  }

  /* Taş / kabuk / beton yüzeylerine projenin PBR dokularını bağlar (renkler köşe renginde kalır) */
  function brightenColors(geo, k) {
    const c = geo.attributes.color;
    if (!c) return;
    for (let i = 0; i < c.count; i++) {
      c.setXYZ(i, Math.min(1, c.getX(i) * k), Math.min(1, c.getY(i) * k), Math.min(1, c.getZ(i) * k));
    }
    c.needsUpdate = true;
  }

  function loadTex(url, srgb) {
    return texLoader.loadAsync(url).then(function (t) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      return t;
    }).catch(function () { return null; });
  }

  function bindTextures() {
    const sets = {
      stone: { color: 'assets/pbr/rock_04-color-2k.jpg', normal: 'assets/pbr/rock_04-normal-2k.jpg' },
      concrete: { color: 'assets/pbr/concrete_wall_001-color-2k.jpg', normal: 'assets/pbr/concrete_wall_001-normal-2k.jpg' },
      bark: { color: 'assets/nature/bark.jpg', normal: 'assets/nature/bark_n.jpg' }
    };
    const jobs = [];
    for (const key in sets) {
      const s = sets[key];
      jobs.push(Promise.all([loadTex(s.color, true), loadTex(s.normal, false)]).then(function (t) {
        if (!t[0]) return;
        for (const name in HD) {
          for (const p of HD[name].parts) {
            if (p.key !== key) continue;
            p.mat.map = t[0];
            if (t[1]) { p.mat.normalMap = t[1]; p.mat.normalScale = new THREE.Vector2(0.85, 0.85); }
            p.mat.color.setRGB(1, 1, 1);
            p.mat.needsUpdate = true;
            brightenColors(p.geo, 1.85);
          }
        }
      }));
    }
    return Promise.all(jobs);
  }

  /* ---------- örnek listeleri ---------- */
  function itemsFromFill(list) {
    const out = [], q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      e.set(0, t[3], 0); q.setFromEuler(e);
      p.set(t[0], t[1], t[2]); s.set(t[4], t[5], t[4]);
      out.push({ mat: new THREE.Matrix4().compose(p, q, s), x: t[0], y: t[1], z: t[2], col: null });
    }
    return out;
  }

  function itemsFromMesh(mesh) {
    const out = [], mat = new THREE.Matrix4(), pos = new THREE.Vector3(), c = new THREE.Color();
    const hasCol = !!mesh.instanceColor;
    const wm = mesh.matrixWorld ? mesh.matrixWorld.clone() : new THREE.Matrix4();
    const n = mesh.count;
    for (let i = 0; i < n; i++) {
      mesh.getMatrixAt(i, mat);
      const m = mat.clone();
      if (wm) m.premultiply(wm);
      pos.setFromMatrixPosition(m);
      const scale = new THREE.Vector3().setFromMatrixScale(m);
      if (scale.x < 1e-4 || scale.y < 1e-4) continue;          // boş örnekler
      out.push({ mat: m, x: pos.x, y: pos.y, z: pos.z, col: hasCol ? mesh.getColorAt(i, c).clone() : null });
    }
    return out;
  }

  function addSource(key, mesh, items) {
    if (!items.length) return;
    const g = groups[key];
    g.srcs.push({
      m: mesh, items: items, hidden: [], hasColor: items[0].col !== null,
      bs: mesh.boundingSphere || null
    });
  }

  /* ---------- sahne bağlama ---------- */
  function ensureMeshes(key) {
    const g = groups[key];
    if (g.meshes) return;
    const def = g.def;
    g.cap = Math.max(3, Math.round(def.cap * (touch ? 0.4 : 1)));
    g.meshes = [];
    for (const name of def.models) {
      const hd = HD[name];
      if (!hd) continue;
      const parts = hd.parts.map(function (p) {
        const im = new THREE.InstancedMesh(p.geo, p.mat, g.cap);
        im.count = 0;
        im.frustumCulled = false;
        im.castShadow = !!def.shadow && !touch;
        im.receiveShadow = true;
        im.matrixAutoUpdate = false;
        im.name = 'hd_' + name;
        scene.add(im);
        return im;
      });
      g.meshes.push({ name: name, parts: parts });
    }
    if (!g.meshes.length) g.meshes = null;
  }

  function clearScene() {
    for (const key in groups) {
      const g = groups[key];
      if (g.meshes) {
        for (const v of g.meshes) for (const im of v.parts) {
          if (scene && im.parent === scene) scene.remove(im);
          if (im.dispose) im.dispose();
        }
      }
      g.meshes = null; g.srcs.length = 0; g.frame = -999;
      g.lastCam.set(1e9, 0, 0);
    }
  }

  function bindScene(game) {
    clearScene();
    scene = game.scene;
    lastScene = scene;
    scene.updateMatrixWorld(true);

    // 1) açık dünya doldurma kümeleri (kaya, ev, saman, kütük, çit, bank, direk, çim)
    const fill = NR.openFill || [];
    for (let i = 0; i < fill.length; i++) {
      const e = fill[i];
      const key = FILL[e.type];
      if (!key || !groups[key]) continue;
      if (!groups[key].meshes) ensureMeshes(key);
      if (!groups[key].meshes) continue;
      addSource(key, e.m, itemsFromFill(e.list));
    }

    // 2) pist eşyaları ve işaretlenmiş kümeler (prop_rockmoss_*, prop_cliff_*, hdModel etiketli)
    const tagged = [];
    scene.traverse(function (o) {
      if (!o.isInstancedMesh || o.name.indexOf('hd_') === 0) return;
      let key = o.userData.hdModel || null;
      if (!key) for (let i = 0; i < PROP.length; i++) if (PROP[i][0].test(o.name)) { key = PROP[i][1]; break; }
      if (!key || !groups[key]) return;
      tagged.push([key, o]);
    });
    for (const t of tagged) {
      if (!groups[t[0]].meshes) ensureMeshes(t[0]);
      if (!groups[t[0]].meshes) continue;
      addSource(t[0], t[1], itemsFromMesh(t[1]));
    }
    filled = true;
  }

  /* ---------- yakın-LOD yenileme ---------- */
  function refresh(key, cam) {
    const g = groups[key];
    if (!g.meshes || !g.srcs.length) return;
    const near2 = g.def.near * (touch ? 0.72 : 1);
    const nearR2 = near2 * near2;
    const picked = [];
    for (let s = 0; s < g.srcs.length; s++) {
      const src = g.srcs[s];
      if (src.bs && src.bs.radius > 0) {
        const dx = src.bs.center.x - cam.x, dz = src.bs.center.z - cam.z, lim = src.bs.radius + near2;
        if (dx * dx + dz * dz > lim * lim) continue;
      }
      const items = src.items;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const dx = it.x - cam.x, dz = it.z - cam.z, dy = (it.y - cam.y) * 0.4;
        const d2 = dx * dx + dz * dz + dy * dy;
        if (d2 < nearR2) picked.push({ d2: d2, src: src, i: i });
      }
    }
    picked.sort(function (a, b) { return a.d2 - b.d2; });
    if (picked.length > g.cap) picked.length = g.cap;

    // önce önceki karede gizlenen düşük poligonlu örnekleri geri aç
    for (let s = 0; s < g.srcs.length; s++) {
      const src = g.srcs[s];
      if (!src.hidden.length) continue;
      for (let h = 0; h < src.hidden.length; h++) src.m.setMatrixAt(src.hidden[h], src.items[src.hidden[h]].mat);
      src.m.instanceMatrix.needsUpdate = true;
      src.hidden.length = 0;
    }

    const counts = new Array(g.meshes.length).fill(0);
    const colors = new Array(g.meshes.length).fill(false);
    for (let k = 0; k < picked.length; k++) {
      const src = picked[k].src, i = picked[k].i, it = src.items[i];
      const v = (i * 7 + (src.items.length & 3)) % g.meshes.length;
      const slot = counts[v]++;
      const parts = g.meshes[v].parts;
      for (let p = 0; p < parts.length; p++) {
        const pm = parts[p];
        pm.setMatrixAt(slot, it.mat);
        if (it.col) { pm.setColorAt(slot, it.col); colors[v] = true; }
        else if (src.hasColor) { pm.setColorAt(slot, WHITE); colors[v] = true; }
      }
      src.m.setMatrixAt(i, ZERO);
      src.hidden.push(i);
    }
    for (let s = 0; s < g.srcs.length; s++) {
      if (g.srcs[s].hidden.length) g.srcs[s].m.instanceMatrix.needsUpdate = true;
    }
    for (let v = 0; v < g.meshes.length; v++) {
      const parts = g.meshes[v].parts;
      for (let p = 0; p < parts.length; p++) {
        const pm = parts[p];
        pm.count = counts[v];
        pm.instanceMatrix.needsUpdate = true;
        if (colors[v] && pm.instanceColor) pm.instanceColor.needsUpdate = true;
      }
    }
  }

  const INTERVAL = { rock: 10, cliff: 24, house: 14, haybale: 14, log: 14, fence: 12, bench: 16, pole: 16, tuft: 8 };
  function step(cam) {
    frame++;
    for (const key in groups) {
      const g = groups[key];
      if (!g.meshes || !g.srcs.length) continue;
      const dt = frame - g.frame;
      if (dt < (INTERVAL[key] || 12)) continue;
      const moved = g.lastCam.distanceToSquared(cam) > 1.2 * 1.2;
      if (!moved && dt < 90) continue;
      g.lastCam.copy(cam);
      g.frame = frame;
      refresh(key, cam);
    }
  }

  /* ---------- yükleme ---------- */
  Promise.all(NAMES.map(function (n) { return loadModel(n).catch(function (e) { console.warn('HD model yüklenemedi: ' + n, e); }); }))
    .then(function () { return bindTextures(); })
    .then(function () {
      ready = Object.keys(HD).length > 0;
      if (ready) console.info('HD dünya modelleri hazır: ' + Object.keys(HD).length + ' model');
    })
    .catch(function (e) { console.warn('HD dünya modelleri yüklenemedi', e); });

  NR.hdModels = HD;

  /* ---------- kare kancası ---------- */
  const fx = NR.screenFx;
  NR.screenFx = function (game, cfg) {
    if (ready && game && game.scene) {
      if (game.scene !== lastScene) bindScene(game);
      else if (filled) step(game.camera.position);
    }
    fx(game, cfg);
  };
})();
