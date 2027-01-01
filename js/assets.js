/* NİTRO ROTASI — harici varlıklar: HDRI gökyüzü + GLB araç modelleri (yükleme, birleştirme, boyama) */
(function () {
  'use strict';

  const A = NR.Assets = {
    ready: false, loading: false, failed: false, lowPower: false, progress: 0,
    hdrTex: null, envTex: null, templates: {}, hdri: {}, envCache: {}, currentVariant: 'sunset',
    bgIntensity: 0.88, fogColor: 0xd9b99a, envGain: 0.6
  };

  // Poly Haven CC0 HDRI çeşitleri: saat ve havaya göre ortam ışığı + araç yansımaları
  const HDR_VARIANTS = [
    { key: 'sunset', url: 'assets/sky/sunset.hdr', gain: 0.62, weight: 4491067 },
    { key: 'day', url: 'assets/sky/day.hdr', gain: 0.60, weight: 5451493 },
    { key: 'night', url: 'assets/sky/night.hdr', gain: 0.92, weight: 5461210 },
    { key: 'overcast', url: 'assets/sky/overcast.hdr', gain: 0.74, weight: 4335717 }
  ];
  const HDR_URL = 'assets/sky/sunset.hdr';
  const MODELS = [
    { key: 'gt', url: 'assets/models/car_gt.glb', kind: 'gt', lod: false, weight: 5193336 },
    { key: 'gtLod', url: 'assets/models/car_gt_lod.glb', kind: 'gt', lod: true, weight: 4129632 },
    { key: 'classic', url: 'assets/models/car_classic.glb', kind: 'classic', lod: false, weight: 2533128 },
    { key: 'classicLod', url: 'assets/models/car_classic_lod.glb', kind: 'classic', lod: true, weight: 1909356 }
  ];
  const HDR_WEIGHT = 4611459;
  const Y_AXIS = new THREE.Vector3(0, 1, 0);
  const GT_TAIL = 0xc4202e;

  /* ---------- geometri birleştirme ---------- */
  // Bir malzemeye ait parçaları tek BufferGeometry'de toplar (position, normal, uv).
  function mergeParts(list) {
    let total = 0;
    for (const e of list) total += e.geo.index ? e.geo.index.count : e.geo.attributes.position.count;
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2), uv1 = new Float32Array(total * 2);
    let o = 0;
    for (const e of list) {
      const g = e.geo, p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv, t1 = g.attributes.uv1 || t, idx = g.index;
      const me = e.matrix ? e.matrix.elements : null, ne = e.normal ? e.normal.elements : null;
      const cnt = idx ? idx.count : p.count;
      for (let i = 0; i < cnt; i++) {
        const j = idx ? idx.getX(i) : i, k = o + i;
        let x = p.getX(j), y = p.getY(j), z = p.getZ(j);
        if (me) {
          const ax = me[0] * x + me[4] * y + me[8] * z + me[12];
          const ay = me[1] * x + me[5] * y + me[9] * z + me[13];
          const az = me[2] * x + me[6] * y + me[10] * z + me[14];
          x = ax; y = ay; z = az;
        }
        pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
        if (n) {
          let nx = n.getX(j), ny = n.getY(j), nz = n.getZ(j);
          if (ne) {
            const tx = ne[0] * nx + ne[3] * ny + ne[6] * nz, ty = ne[1] * nx + ne[4] * ny + ne[7] * nz, tz = ne[2] * nx + ne[5] * ny + ne[8] * nz;
            const l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
            nx = tx / l; ny = ty / l; nz = tz / l;
          }
          nor[k * 3] = nx; nor[k * 3 + 1] = ny; nor[k * 3 + 2] = nz;
        } else nor[k * 3 + 1] = 1;
        if (t) { uv[k * 2] = t.getX(j); uv[k * 2 + 1] = t.getY(j); }
        if (t1) { uv1[k * 2] = t1.getX(j); uv1[k * 2 + 1] = t1.getY(j); }
      }
      o += cnt;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    geo.userData.shared = true;
    return geo;
  }

  function entry(geo, matrix) {
    return { geo: geo, matrix: matrix, normal: matrix ? new THREE.Matrix3().getNormalMatrix(matrix) : null };
  }

  /* ---------- malzemeler ---------- */
  // Cam: pahalı kırılma (transmission) yerine hafif saydam, yansımalı cam
  function makeGlass(tint) {
    const g = new THREE.MeshPhysicalMaterial({
      color: tint || 0x16262f, metalness: 0.05, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.03,
      transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.8
    });
    g.name = 'Glass';
    g.userData.shared = true;
    return g;
  }
  function makeTailTemplate() {
    const m = new THREE.MeshBasicMaterial({ color: GT_TAIL, toneMapped: false });
    m.name = 'Brakelight';
    m.userData.shared = true;
    return m;
  }

  /* ---------- GT (CarConcept) şablonu ---------- */
  function buildGTTemplate(gltf) {
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const wheelRe = /^Wheel(Front|Rear)(L|R)$/;
    const wheelNodes = [];
    root.traverse(function (o) { if (wheelRe.test(o.name)) wheelNodes.push(o); });
    const wheelByMesh = new Map(), wheels = [];
    for (const wn of wheelNodes) {
      let rim = null;
      wn.traverse(function (o) { if (o.isMesh && o.material && o.material.name === 'Rim1') rim = o; });
      const box = new THREE.Box3();
      if (rim) box.setFromObject(rim); else box.setFromObject(wn);
      const c = box.getCenter(new THREE.Vector3());
      // Model +Z'ye bakar; oyun araçları -Z yönüne baktığı için 180° döndürülür.
      // Tekerlek alt parçaları dingil düğümüne göre kendi yerel ölçek/konumlarıyla saklanır.
      const info = { front: /Front/.test(wn.name), center: new THREE.Vector3(-c.x, c.y, -c.z), radius: 0.384, spin: new Map(), caliper: new Map(), inv: wn.matrixWorld.clone().invert() };
      wn.traverse(function (o) { if (o.isMesh) wheelByMesh.set(o, info); });
      wheels.push(info);
    }
    const bodyMap = new Map();
    const add = function (map, mat, geo, matrix) {
      if (!map.has(mat.uuid)) map.set(mat.uuid, { mat: mat, name: mat.name || ('mat' + map.size), list: [] });
      map.get(mat.uuid).list.push(entry(geo, matrix));
    };
    const flip = new THREE.Matrix4().makeRotationY(Math.PI);
    const tmp = new THREE.Matrix4();
    root.traverse(function (o) {
      if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
      const wi = wheelByMesh.get(o);
      if (wi) {
        // Tekerlek geometrisi dingil merkezli, X dingil eksenli kendi yerel çerçevesinde saklanır.
        const target = /BrakePad/.test(o.name) ? wi.caliper : wi.spin;
        // Dingil düğümü dönüşümü (yönlendirme) hariç, alt düğümün lastik/jant ölçek ve ofseti uygulanır.
        const local = new THREE.Matrix4().multiplyMatrices(wi.inv, o.matrixWorld);
        add(target, o.material, o.geometry, local);
      } else {
        tmp.multiplyMatrices(flip, o.matrixWorld);
        add(bodyMap, o.material, o.geometry, tmp.clone());
      }
    });
    const tuned = new Map();
    const tune = function (m) {
      if (tuned.has(m.uuid)) return tuned.get(m.uuid);
      let r = m;
      if (m.name === 'Glass') r = makeGlass();
      else if (m.name === 'Brakelight') r = makeTailTemplate();
      else {
        m.userData.shared = true;
        if (m.name === 'Headlight') { m.emissive.setHex(0xd2e8ff); m.emissiveIntensity = 3.0; }
        else if (m.name === 'Signallight') m.emissiveIntensity = 1.3;
        else if (m.name === 'Dashboard') m.emissiveIntensity = 2.0;
        if (m.isMeshStandardMaterial) m.envMapIntensity = m.metalness >= 0.5 ? 1.3 : 1.0;
      }
      tuned.set(m.uuid, r);
      return r;
    };
    const finish = function (map) {
      const out = [];
      for (const b of map.values()) out.push({ mat: tune(b.mat), name: b.name, geo: mergeParts(b.list) });
      return out;
    };
    const body = finish(bodyMap);
    const wheelDefs = wheels.map(function (wi) {
      return { front: wi.front, center: wi.center, radius: wi.radius, spin: finish(wi.spin), caliper: finish(wi.caliper) };
    });
    const tpl = { kind: 'gt', body: body, wheels: wheelDefs, paint: null, paint2: null, interior: null, tail: null };
    for (const p of body) {
      if (p.name === 'Paint 1 Carmine') tpl.paint = p.mat;
      else if (p.name === 'Paint 2 Carmine') tpl.paint2 = p.mat;
      else if (p.name === 'Interior 3 Carmine') tpl.interior = p.mat;
      else if (p.name === 'Brakelight') tpl.tail = p.mat;
    }
    return tpl;
  }

  /* ---------- Klasik (ToyCar) şablonu ---------- */
  function buildClassicTemplate(gltf) {
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const meshes = [];
    root.traverse(function (o) { if (o.isMesh && o.material && !Array.isArray(o.material) && o.material.name !== 'Fabric') meshes.push(o); });
    // Sahne örtüsü (Fabric) atılır; kalan gövde 4.34 m uzunluğa ölçeklenir.
    const box = new THREE.Box3();
    const tb = new THREE.Box3();
    for (const o of meshes) box.expandByObject(o);
    const size = box.getSize(new THREE.Vector3());
    const scale = 4.34 / Math.max(size.x, size.z);
    const yaw = Math.PI; // model +Z'ye bakıyorsa -Z'ye çevir (test ile doğrulandı)
    const base = new THREE.Matrix4().makeRotationY(yaw).multiply(new THREE.Matrix4().makeScale(scale, scale, scale));
    tb.copy(box).applyMatrix4(base);
    const M = new THREE.Matrix4().makeTranslation(-(tb.min.x + tb.max.x) / 2, -tb.min.y, -(tb.min.z + tb.max.z) / 2).multiply(base);
    const map = new Map(), tmp = new THREE.Matrix4();
    for (const o of meshes) {
      tmp.multiplyMatrices(M, o.matrixWorld);
      const m = o.material;
      if (!map.has(m.uuid)) map.set(m.uuid, { mat: m, name: m.name || 'mat', list: [] });
      map.get(m.uuid).list.push(entry(o.geometry, tmp.clone()));
    }
    const out = [];
    for (const b of map.values()) {
      let mat = b.mat;
      if (mat.name === 'Glass') mat = makeGlass(0x1a2c22);
      else {
        mat.userData.shared = true;
        if (mat.isMeshStandardMaterial) mat.envMapIntensity = mat.metalness >= 0.5 ? 1.2 : 1.0;
      }
      out.push({ mat: mat, name: b.name, geo: mergeParts(b.list) });
    }
    return { kind: 'classic', body: out, wheels: [], paint: null, paint2: null, interior: null, tail: null };
  }

  /* ---------- nitro alevleri ---------- */
  function makeFlames(parent, positions, scale, owned) {
    const out = [];
    const s = scale || 1;
    const cone = new THREE.ConeGeometry(0.11 * s, 0.95 * s, 10);
    cone.translate(0, 0.475 * s, 0);
    owned.geos.push(cone);
    const fire = function (color) {
      const m = new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
      owned.mats.push(m);
      return m;
    };
    const m1 = fire(0x4fd8ff), m2 = fire(0xfff1c4);
    for (const p of positions) {
      const fg = new THREE.Group();
      fg.position.set(p[0], p[1], p[2]);
      const a = new THREE.Mesh(cone, m1), b = new THREE.Mesh(cone, m2);
      a.rotation.x = b.rotation.x = Math.PI / 2;
      fg.add(a, b);
      fg.visible = false;
      parent.add(fg);
      out.push(fg);
    }
    return out;
  }

  /* ---------- araç görseli kurulumu ---------- */
  function buildGT(def, isPlayer) {
    const hi = A.templates.gt, lo = A.templates.gtLod;
    // Tam model yalnızca oyuncunun bilgisayar modundaki aracında; rakipler ve telefon modu LOD modelini kullanır.
    const tpl = isPlayer && !A.lowPower ? (hi || lo) : (lo || hi);
    if (!tpl) return null;
    const base = tpl;
    const group = new THREE.Group(), body = new THREE.Group();
    group.add(body);
    const owned = { mats: [], texs: [], geos: [] };
    // Gövde boyası: şablon malzemelerin araç başına kopyası
    let paint = null, paint2 = null, interior = null, tailMat;
    if (base.paint) {
      paint = base.paint.clone();
      paint.color.setHex(def.color);
      paint.metalness = 0.7; paint.roughness = 0.24; paint.clearcoat = 1; paint.clearcoatRoughness = 0.05; paint.envMapIntensity = 1.5;
      owned.mats.push(paint);
    }
    if (base.paint2) {
      paint2 = base.paint2.clone();
      paint2.color.copy(new THREE.Color(def.color)).multiplyScalar(0.16);
      paint2.metalness = 0.65; paint2.roughness = 0.34; paint2.envMapIntensity = 1.1;
      owned.mats.push(paint2);
    }
    if (base.interior) {
      interior = base.interior.clone();
      interior.color.copy(new THREE.Color(def.color)).multiplyScalar(0.4);
      interior.envMapIntensity = 0.7;
      owned.mats.push(interior);
    }
    tailMat = (base.tail || makeTailTemplate()).clone();
    owned.mats.push(tailMat);
    const pick = function (p) {
      if (p.name === 'Paint 1 Carmine' && paint) return paint;
      if (p.name === 'Paint 2 Carmine' && paint2) return paint2;
      if (p.name === 'Interior 3 Carmine' && interior) return interior;
      if (p.name === 'Brakelight') return tailMat;
      return p.mat;
    };
    const wheels = [];
    const parts = [body];
    for (const p of tpl.body) {
      const m = new THREE.Mesh(p.geo, pick(p));
      m.castShadow = true;
      body.add(m);
    }
    for (const w of tpl.wheels) {
      const pivot = new THREE.Group(), spinner = new THREE.Group();
      pivot.position.copy(w.center);
      pivot.add(spinner);
      for (const p of w.spin) { const m = new THREE.Mesh(p.geo, pick(p)); m.castShadow = true; spinner.add(m); }
      for (const p of w.caliper) { const m = new THREE.Mesh(p.geo, pick(p)); m.castShadow = false; pivot.add(m); }
      group.add(pivot);
      parts.push(pivot);
      wheels.push({ pivot: pivot, spinner: spinner, front: w.front });
    }
    const flames = makeFlames(body, [[-0.27, 0.46, 2.0], [0.27, 0.46, 2.0]], 0.85, owned);
    const visual = {
      def: def, isPlayer: !!isPlayer, style: def.style, glb: 'gt', preOptimized: true, shared: true,
      group: group, body: body, wheels: wheels, flames: flames, tailMat: tailMat, paintMat: paint,
      wheelRadius: 0.384, ownedMats: owned.mats, ownedTexs: owned.texs, ownedGeos: owned.geos, updateLod: null
    };
    if (!isPlayer) {
      // Rakipler: ~105 m ötesinde tamamen sprite'a geçer (gölge ve çizim çağrısı maliyeti sıfırlanır).
      const sprite = NR.makeCarSprite(def);
      sprite.visible = false;
      group.add(sprite);
      owned.mats.push(sprite.material); owned.texs.push(sprite.material.map);
      const tex = sprite.material.map, rel = new THREE.Vector3();
      visual.updateLod = function (camera) {
        rel.copy(camera.position).sub(group.position);
        const far = 105 + ((visual.lodLevel === 2) ? -6 : 6);
        const lvl = rel.length() < far ? 0 : 2;
        if ((visual.lodLevel || 0) !== lvl) {
          for (const o of parts) o.visible = lvl === 0;
          sprite.visible = lvl === 2;
          visual.lodLevel = lvl;
        }
        if (lvl === 2) {
          rel.applyAxisAngle(Y_AXIS, -group.rotation.y);
          tex.offset.x = ((Math.round(Math.atan2(rel.x, rel.z) / (Math.PI / 4)) + 8) % 8) / 8;
        }
      };
    }
    return visual;
  }

  function buildClassic(def, isPlayer) {
    const hi = A.templates.classic, lo = A.templates.classicLod;
    if (!hi && !lo) return null;
    const lowPower = !!A.lowPower;
    const tpl = isPlayer ? (lowPower ? (lo || hi) : (hi || lo)) : (lo || hi);
    const group = new THREE.Group(), body = new THREE.Group();
    group.add(body);
    for (const p of tpl.body) {
      const m = new THREE.Mesh(p.geo, p.mat);
      m.castShadow = true;
      body.add(m);
    }
    const owned = { mats: [], texs: [], geos: [] };
    const tailMat = new THREE.MeshBasicMaterial({ color: GT_TAIL, toneMapped: false });
    owned.mats.push(tailMat);
    const flames = makeFlames(body, [[-0.55, 0.32, 2.18], [0.55, 0.32, 2.18]], 0.85, owned);
    const sprite = NR.makeCarSprite({ color: 0x2e9e58, accent: 0xffffff });
    sprite.visible = false;
    group.add(sprite);
    owned.mats.push(sprite.material); owned.texs.push(sprite.material.map);
    const visual = {
      def: def, isPlayer: !!isPlayer, style: def.style, glb: 'classic', preOptimized: true, shared: true,
      group: group, body: body, wheels: [], flames: flames, tailMat: tailMat, paintMat: null,
      wheelRadius: 0.37, ownedMats: owned.mats, ownedTexs: owned.texs, ownedGeos: owned.geos, updateLod: null
    };
    const tex = sprite.material.map, rel = new THREE.Vector3();
    visual.updateLod = function (camera) {
      rel.copy(camera.position).sub(group.position);
      const far = 105 + ((visual.lodLevel === 2) ? -6 : 6);
      const lvl = rel.length() < far ? 0 : 2;
      if ((visual.lodLevel || 0) !== lvl) { body.visible = lvl === 0; sprite.visible = lvl === 2; visual.lodLevel = lvl; }
      if (lvl === 2) {
        rel.applyAxisAngle(Y_AXIS, -group.rotation.y);
        tex.offset.x = ((Math.round(Math.atan2(rel.x, rel.z) / (Math.PI / 4)) + 8) % 8) / 8;
      }
    };
    return visual;
  }

  A.buildGT = buildGT;
  A.buildClassic = buildClassic;

  /* ---------- gökyüzü ---------- */
  // HDRI'nin ortam aydınlatması için karartılmış kopyası (sahne ışıklarıyla dengeli dolgu ışığı).
  function dimEnvSource(hdrTex, gain) {
    const img = hdrTex && hdrTex.image, d = img && img.data;
    if (!d || !THREE.DataUtils) return hdrTex;
    const c = new Uint16Array(d.length);
    for (let i = 0; i < d.length; i += 4) {
      c[i] = THREE.DataUtils.toHalfFloat(THREE.DataUtils.fromHalfFloat(d[i]) * gain);
      c[i + 1] = THREE.DataUtils.toHalfFloat(THREE.DataUtils.fromHalfFloat(d[i + 1]) * gain);
      c[i + 2] = THREE.DataUtils.toHalfFloat(THREE.DataUtils.fromHalfFloat(d[i + 2]) * gain);
      c[i + 3] = d[i + 3];
    }
    const t = new THREE.DataTexture(c, img.width, img.height, THREE.RGBAFormat, THREE.HalfFloatType);
    t.mapping = THREE.EquirectangularReflectionMapping;
    t.colorSpace = hdrTex.colorSpace;
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  }

  A.envFor = function (key, renderer) {
    const v = HDR_VARIANTS.find(function (x) { return x.key === key; });
    const k = v ? v.key : 'sunset';
    if (A.envCache[k]) return A.envCache[k];
    const tex = A.hdri[k] || (k === 'sunset' ? A.hdrTex : null);
    if (!tex || !renderer) return null;
    try {
      const pm = new THREE.PMREMGenerator(renderer);
      const gain = (v ? v.gain : A.envGain);
      const src = dimEnvSource(tex, gain);
      const env = pm.fromEquirectangular(src).texture;
      if (src !== tex) src.dispose();
      pm.dispose();
      A.envCache[k] = env;
      if (k === 'sunset') A.envTex = env;
    } catch (e) { console.warn('PMREM üretilemedi: ' + k, e); }
    return A.envCache[k] || null;
  };

  A.applySky = function (scene, world, renderer, variant) {
    if (!A.hdrTex && !A.hdri.sunset) return false;
    const key = variant || 'sunset';
    const env = A.envFor(key, renderer);
    if (!env) return false;
    A.currentVariant = key;
    scene.environment = env;
    scene.background = null;   // görünür gökyüzü prosedürel gök küresi + HDRI ortam ışığı
    if (scene.backgroundIntensity !== undefined) scene.backgroundIntensity = 0;
    if (world) world.hdri = true;
    return true;
  };

  function makeGLTFLoader() {
    const l = new THREE.GLTFLoader();
    if (THREE.MeshoptDecoder && l.setMeshoptDecoder) l.setMeshoptDecoder(THREE.MeshoptDecoder);
    return l;
  }

  /* ---------- yükleme ---------- */
  A.load = function (onProgress) {
    if (A._promise) return A._promise;
    A.loading = true;
    const weights = { hdr: HDR_WEIGHT };
    let totalW = HDR_WEIGHT;
    for (const m of MODELS) { weights[m.key] = m.weight; totalW += m.weight; }
    const prog = {};
    const report = function () {
      let s = 0;
      for (const k in weights) s += weights[k] * (prog[k] || 0);
      A.progress = s / totalW;
      if (onProgress) { try { onProgress(A.progress); } catch (e) {} }
    };
    const tracked = function (key, loader, url) {
      return new Promise(function (resolve) {
        try {
          loader.load(url, function (res) { prog[key] = 1; report(); resolve(res); },
            function (ev) { if (ev && ev.lengthComputable && ev.total) { prog[key] = Math.min(0.95, ev.loaded / ev.total); report(); } },
            function () { prog[key] = 1; report(); resolve(null); });
        } catch (e) { prog[key] = 1; report(); resolve(null); }
      });
    };
    if (!window.THREE || !THREE.RGBELoader || !THREE.GLTFLoader) {
      A.loading = false; A.failed = true; A._promise = Promise.resolve(false);
      return A._promise;
    }
    A._promise = new Promise(function (resolve) {
      const jobs = [];
      const loadHdr = function (v) {
        return tracked('hdr_' + v.key, new THREE.RGBELoader(), v.url).then(function (tex) {
          if (tex) {
            tex.mapping = THREE.EquirectangularReflectionMapping;
            A.hdri[v.key] = tex;
            if (v.key === 'sunset') A.hdrTex = tex;
          }
        });
      };
      jobs.push(loadHdr(HDR_VARIANTS[0]));
      // Diğer HDRI çeşitleri ana yükleme bitince arka planda gelir (gece/gündüz/bulutlu ortam ışığı)
      const loadRest = function () {
        for (let i = 1; i < HDR_VARIANTS.length; i++) loadHdr(HDR_VARIANTS[i]);
      };
      for (const m of MODELS) {
        jobs.push(tracked(m.key, makeGLTFLoader(), m.url).then(function (gltf) {
          if (!gltf) return;
          try {
            A.templates[m.key] = m.kind === 'gt' ? buildGTTemplate(gltf) : buildClassicTemplate(gltf);
          } catch (e) { console.warn('Model hazırlanamadı: ' + m.url, e); }
        }));
      }
      Promise.all(jobs).then(function () {
        A.loading = false;
        A.ready = !!(A.hdrTex || A.templates.gt || A.templates.gtLod || A.templates.classic || A.templates.classicLod);
        A.failed = !A.ready;
        loadRest();
        resolve(A.ready);
      });
    });
    return A._promise;
  };
})();
