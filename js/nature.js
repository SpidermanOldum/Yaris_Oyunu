/* NİTRO ROTASI — dokulu doğa modelleri (ez-tree, MIT; kabuk dokusu ambientCG CC0) */
(function () {
  'use strict';
  const touch = matchMedia('(pointer: coarse)').matches, NEAR = touch ? 30 : 75, CAP = touch ? 12 : 60;
  const DIR = 'assets/nature/', models = {};
  let ready = false, trees = null, tick = 0, scene = null;

  const tl = new THREE.TextureLoader(), gl = new THREE.GLTFLoader();
  const tex = function (f, srgb) {
    return tl.loadAsync(DIR + f).then(function (t) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    });
  };
  // GLB'yi tek boyuta getirir: taban y=0, en büyük ölçü = size
  function glb(name, size) {
    return gl.loadAsync(DIR + name + '.glb').then(function (g) {
      g.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g.scene), s = box.getSize(new THREE.Vector3()), k = size / Math.max(s.x, s.y, s.z);
      const c = box.getCenter(new THREE.Vector3()), parts = [];
      g.scene.traverse(function (o) {
        if (!o.isMesh) return;
        const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
        geo.translate(-c.x, -box.min.y, -c.z); geo.scale(k, k, k);
        const m = o.material; m.transparent = false; m.alphaTest = 0.45; m.side = THREE.DoubleSide;
        parts.push([geo, m]);
      });
      models[name] = parts;
    });
  }
  Promise.all([tex('bark.jpg', true), tex('bark_n.jpg'), tex('oak.png', true), tex('pine.png', true),
    glb('grass', 0.8), glb('rock1', 1.8), glb('rock2', 1.8), glb('flower_white', 0.6)]).then(function (t) {
    models.tex = t; ready = true;
  }).catch(function (e) { console.warn('Doğa modelleri yüklenemedi:', (e && e.target && e.target.src) || e.message || e); });

  function buildTree(preset, leafMap, seed, height) {
    const tree = new window.NREZ();
    tree.loadPreset(preset); tree.options.seed = seed; tree.generate();
    const bark = new THREE.MeshStandardMaterial({ map: models.tex[0], normalMap: models.tex[1], roughness: 0.95 });
    const leaf = new THREE.MeshStandardMaterial({ map: leafMap, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85,
      color: preset.indexOf('Pine') === 0 ? 0x8faa7a : 0xc4d49a, emissive: 0x141c0a });
    const geos = [tree.branchesMesh.geometry, tree.leavesMesh.geometry];
    geos[0].computeBoundingBox(); geos[1].computeBoundingBox();
    const k = height / Math.max(geos[0].boundingBox.max.y, geos[1].boundingBox.max.y);
    geos.forEach(function (g) { g.scale(k, k, k); });
    return [[geos[0], bark], [geos[1], leaf]];
  }
  // Uzak ağaçlar: modelin fotoğrafını çıkarıp çapraz iki düzleme kaplar (4 üçgen)
  function impostor(renderer, parts, height) {
    const s = new THREE.Scene(), w = height * 0.9;
    parts.forEach(function (p) {
      s.add(new THREE.Mesh(p[0], new THREE.MeshBasicMaterial({ map: p[1].map, color: p[1].color, alphaTest: p[1].alphaTest, side: THREE.DoubleSide })));
    });
    const cam = new THREE.OrthographicCamera(-w / 2, w / 2, height, 0, 0.1, 100);
    cam.position.set(0, 0, 40);
    const rt = new THREE.WebGLRenderTarget(256, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const old = renderer.getRenderTarget(), color = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(rt); renderer.setClearColor(0x34451f, 0); renderer.clear(); renderer.render(s, cam);
    renderer.setRenderTarget(old); renderer.setClearColor(color, alpha);
    const a = new THREE.PlaneGeometry(w, height); a.translate(0, height / 2, 0);
    const b = a.clone(); b.rotateY(Math.PI / 2);
    const geo = new THREE.BufferGeometry(), pos = [], uv = [], nor = [], idx = [];
    [a, b].forEach(function (g, n) {
      pos.push.apply(pos, g.attributes.position.array); uv.push.apply(uv, g.attributes.uv.array);
      for (let i = 0; i < 4; i++) nor.push(0, 1, 0);
      g.index.array.forEach(function (i) { idx.push(i + n * 4); });
    });
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setIndex(idx);
    const mat = new THREE.MeshStandardMaterial({ map: rt.texture, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1 });
    mat.forceSinglePass = true;
    return [geo, mat];
  }

  function swap(mesh, parts) {
    mesh.geometry = parts[0][0]; mesh.material = parts[0][1];
    parts.slice(1).forEach(function (p) {
      const extra = new THREE.InstancedMesh(p[0], p[1], mesh.count);
      extra.instanceMatrix = mesh.instanceMatrix; extra.boundingSphere = mesh.boundingSphere; extra.receiveShadow = true;
      mesh.add(extra);
    });
    mesh.boundingSphere.radius += 6;
  }
  // Yarım küre içine dağıtılmış yaprak kartları (boy ≈ 1)
  function leafCluster() {
    const rnd = NR.U.rng(31), pos = [], uv = [], nor = [], card = new THREE.PlaneGeometry(0.55, 0.55).toNonIndexed(), d = new THREE.Object3D();
    for (let i = 0; i < 46; i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 0.65, y = 0.15 + rnd() * 0.75 * (1 - r * 0.6);
      d.position.set(Math.cos(a) * r, y, Math.sin(a) * r); d.rotation.set(rnd() * 2 - 1, rnd() * 6.283, rnd() * 2 - 1); d.updateMatrix();
      const g = card.clone().applyMatrix4(d.matrix), p = g.attributes.position.array;
      for (let j = 0; j < p.length; j += 3) { pos.push(p[j], p[j + 1], p[j + 2]); nor.push(Math.cos(a) * r, 0.8, Math.sin(a) * r); }
      uv.push.apply(uv, g.attributes.uv.array);
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    return out;
  }
  function upgrade(game) {
    const list = game._open ? NR.openFill : [];
    scene = game.scene;
    const defs = { oak: [['Oak Medium', 2, 11, 7.5], ['Oak Small', 2, 29, 6]], pine: [['Pine Medium', 3, 5, 8.5], ['Pine Small', 3, 17, 7]] };
    trees = [];
    const variants = {};
    Object.keys(defs).forEach(function (type) {
      variants[type] = defs[type].map(function (d) {
        const parts = buildTree(d[0], models.tex[d[1]], d[2], d[3]);
        const near = parts.map(function (p) {
          const m = new THREE.InstancedMesh(p[0], p[1], CAP);
          m.count = 0; m.frustumCulled = false; m.castShadow = !touch; m.receiveShadow = true;
          scene.add(m); return m;
        });
        return { near: near, far: impostor(game.renderer, parts, d[3] * 1.05) };
      });
    });
    // v8'den kalan düşük poligonlu ağaçları gizleyip aynı yerlere yeni modelleri diker
    const cells = new Map(), old = [];
    scene.traverse(function (o) { if (o.userData.oldTree) old.push(o); });
    // Pist: koni ağaçlar ile top ağaç / selvi proplarını da aynı modellere çevir
    const M4 = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), eu = new THREE.Euler();
    scene.traverse(function (o) {
      if (o.userData.oldHide) { o.visible = false; o.userData.photoReplaced = true; }
      if (!o.isInstancedMesh) return;
      const m = /^prop_(broadleaf|cypress|sapling)/.exec(o.name), pine = o.userData.oldPine || (m && m[1] === 'cypress');
      if (!m && !o.userData.oldPine) return;
      o.visible = false; o.userData.photoReplaced = true;
      o.geometry.computeBoundingBox();
      const tall = o.userData.oldPine ? 9.5 : o.geometry.boundingBox.max.y;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, M4); M4.decompose(P, Q, S); eu.setFromQuaternion(Q, 'YXZ');
        const type = pine ? 'pine' : 'oak', s = S.y * tall / (pine ? 8.5 : 7.5), key = type + Math.floor(P.x / 150) + ':' + Math.floor(P.z / 150);
        if (!cells.has(key)) cells.set(key, { type: type, far: 1e9, h: 12, list: [] });
        cells.get(key).list.push([P.x, P.y, P.z, eu.y, s, s]);
      }
    });
    old.forEach(function (o) {
      o.visible = false; o.userData.photoReplaced = true;
      o.userData.oldTree.list.forEach(function (e, i) {
        const type = o.userData.oldTree.pine ? 'pine' : 'oak', key = type + Math.floor(e[0] / 150) + ':' + Math.floor(e[2] / 150);
        if (!cells.has(key)) cells.set(key, { type: type, far: 1e9, h: 12, list: [] });
        cells.get(key).list.push([e[0], e[1] - 0.05, e[2], (i * 2.399) % 6.283, e[3], e[3]]);
      });
    });
    cells.forEach(function (cell) {
      const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial(), cell.list.length);
      cell.list.forEach(function (t, i) {
        d.position.set(t[0], t[1], t[2]); d.rotation.set(0, t[3], 0); d.scale.set(t[4], t[5], t[4]); d.updateMatrix();
        m.setMatrixAt(i, d.matrix);
      });
      m.computeBoundingSphere(); scene.add(m);
      cell.m = m; list.push(cell);
    });
    const leaves = leafCluster(), leafMat = new THREE.MeshStandardMaterial({ map: models.tex[2], alphaTest: 0.5, side: THREE.DoubleSide,
      color: 0xb4c48a, emissive: 0x121a08, roughness: 0.9 });
    scene.traverse(function (o) {
      if (!o.isInstancedMesh || !/^prop_bush/.test(o.name)) return;
      o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox, k = Math.max(b.max.y, 0.6), g = leaves.clone(); g.scale(k, k, k);
      o.geometry = g; o.material = leafMat;
    });
    list.filter(function (e) { return e.type === 'bush'; }).forEach(function (e) { swap(e.m, [[leaves, leafMat]]); });
    let n = 0;
    list.forEach(function (e) {
      if (variants[e.type]) { const v = variants[e.type][n++ % 2]; swap(e.m, [v.far]); e.m.castShadow = false; e.v = v; trees.push(e); }
      else if (e.type === 'rock') swap(e.m, models[n++ % 2 ? 'rock1' : 'rock2']);
      else if (e.type === 'tuft') swap(e.m, models.grass);
      else if (e.type === 'flower') swap(e.m, models.flower_white);
    });
    trees.variants = [].concat(variants.oak, variants.pine);
  }

  const d = new THREE.Object3D(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  function refresh(cam) {   // yakındaki ağaçlar tam modele, uzaklar fotoğrafa döner
    trees.variants.forEach(function (v) { v.n = 0; });
    trees.forEach(function (e) {
      const s = e.m.boundingSphere, close = cam.distanceTo(s.center) < NEAR + s.radius;
      if (!close && !e.close) return;
      e.close = close;
      e.list.forEach(function (t, i) {
        d.position.set(t[0], t[1], t[2]); d.rotation.set(0, t[3], 0); d.scale.set(t[4], t[5], t[4]); d.updateMatrix();
        const near = close && e.v.n < CAP && Math.hypot(t[0] - cam.x, t[2] - cam.z) < NEAR;
        if (near) { e.v.near.forEach(function (m) { m.setMatrixAt(e.v.n, d.matrix); }); e.v.n++; }
        e.m.setMatrixAt(i, near ? zero : d.matrix);
      });
      e.m.instanceMatrix.needsUpdate = true;
    });
    trees.variants.forEach(function (v) { v.near.forEach(function (m) { m.count = v.n; m.instanceMatrix.needsUpdate = true; }); });
  }

  const fx = NR.screenFx;
  NR.screenFx = function (game, cfg) {
    if (ready && scene !== game.scene && game.cars && game.cars.length && (!game._open || (game.openWorld && NR.openFill))) upgrade(game);
    if (trees) {
      if (tick++ % 15 === 0) refresh(game.camera.position);
    }
    fx(game, cfg);
  };
})();
