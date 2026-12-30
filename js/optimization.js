/* NİTRO ROTASI — statik sahne, araç ayrıntı seviyeleri ve görünürlük */
(function () {
  'use strict';
  const options = { cellSize: 90, occlusion: true, bakeLights: false, highDistance: 38, billboardDistance: 105 };
  const vec = new THREE.Vector3(), normal = new THREE.Vector3(), Y_AXIS = new THREE.Vector3(0, 1, 0);
  const atlasCache = new Map();

  // Aynı malzemeli, sabit ve doğrudan çocuk ağları tek çizimde birleştirir.
  function batchChildren(parent, quantize) {
    const groups = new Map();
    for (const m of parent.children.slice()) {
      if (!m.isMesh || m.isInstancedMesh || m.children.length || Array.isArray(m.material) ||
          m.material.transparent || m.userData.occluder || m.userData.noBatch || !m.visible || !m.geometry.attributes.position ||
          !m.geometry.attributes.normal || m.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) continue;
      const key = m.material.uuid + '/' + m.castShadow + '/' + m.receiveShadow;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(m);
    }
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      const pos = [], nor = [], uv = [];
      for (const m of list) {
        m.updateMatrix();
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        g.applyMatrix4(m.matrix);
        const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
        for (let i = 0; i < p.count; i++) {
          pos.push(p.getX(i), p.getY(i), p.getZ(i));
          nor.push(n.getX(i), n.getY(i), n.getZ(i));
          uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
        }
        g.dispose();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      const mesh = new THREE.Mesh(geo, list[0].material);
      mesh.castShadow = list[0].castShadow;
      mesh.receiveShadow = list[0].receiveShadow;
      if (quantize && mesh.material.onBeforeCompile === THREE.Material.prototype.onBeforeCompile) quantizeMesh(mesh);
      for (const m of list) parent.remove(m);
      parent.add(mesh);
    }
  }

  // Birim aralığına kodlanan konumlar GPU'da mesh dönüşümüyle geri açılır.
  function quantizeMesh(mesh) {
    const g = mesh.geometry;
    g.computeBoundingBox();
    const box = g.boundingBox, extent = box.getSize(new THREE.Vector3());
    const scale = Math.max(extent.x, extent.y, extent.z);
    if (scale < 0.00001) return;
    const p = g.attributes.position, n = g.attributes.normal;
    const qp = new Uint16Array(p.count * 3), qn = new Int16Array(n.count * 3);
    for (let i = 0; i < p.count; i++) {
      qp[i * 3] = Math.round((p.getX(i) - box.min.x) / scale * 65535);
      qp[i * 3 + 1] = Math.round((p.getY(i) - box.min.y) / scale * 65535);
      qp[i * 3 + 2] = Math.round((p.getZ(i) - box.min.z) / scale * 65535);
      qn[i * 3] = Math.round(Math.max(-1, Math.min(1, n.getX(i))) * 32767);
      qn[i * 3 + 1] = Math.round(Math.max(-1, Math.min(1, n.getY(i))) * 32767);
      qn[i * 3 + 2] = Math.round(Math.max(-1, Math.min(1, n.getZ(i))) * 32767);
    }
    mesh.position.copy(box.min);
    mesh.scale.setScalar(scale);
    g.setAttribute('position', new THREE.BufferAttribute(qp, 3, true));
    g.setAttribute('normal', new THREE.BufferAttribute(qn, 3, true));
    g.boundingBox = null;
    g.boundingSphere = null;
    g.computeBoundingSphere();
  }

  // Sabit tribün yüzeylerinin yönlü ve ortam ışığını köşe renklerine işler.
  function bakeStand(group, sunDir) {
    batchChildren(group, false);
    group.updateWorldMatrix(true, true);
    const mats = new Map();
    const sky = new THREE.Color(0xffd5b8), ground = new THREE.Color(0x3b3d63);
    const sun = new THREE.Color(0xffcf9e), ambient = new THREE.Color(0x8f9bd0);
    const c = new THREE.Color(), light = new THREE.Color(), sunLight = new THREE.Color(), nm = new THREE.Matrix3();
    ambient.multiplyScalar(0.22);
    group.traverse(function (m) {
      if (!m.isMesh || Array.isArray(m.material) || !m.material.isMeshStandardMaterial || !m.geometry.attributes.normal) return;
      const old = m.material;
      const g = m.geometry.clone(), n = g.attributes.normal;
      const colors = new Float32Array(n.count * 3);
      nm.getNormalMatrix(m.matrixWorld);
      for (let i = 0; i < n.count; i++) {
        normal.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
        const hemi = normal.y * 0.5 + 0.5, direct = Math.max(0, normal.dot(sunDir)) * 2.9;
        light.copy(ground).lerp(sky, hemi);
        sunLight.copy(sun).multiplyScalar(direct);
        c.copy(light).add(ambient).add(sunLight);
        c.multiplyScalar(1 / Math.PI).multiply(old.color);
        colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      m.geometry = g;
      if (!mats.has(old)) mats.set(old, new THREE.MeshBasicMaterial({
        color: 0xffffff, map: old.map, vertexColors: true, side: old.side,
        fog: old.fog, transparent: old.transparent, alphaTest: old.alphaTest
      }));
      m.material = mats.get(old);
    });
  }

  // Büyük instance kümelerini dünya konumuna göre böler. Three.js her hücreyi ayrı eler.
  function splitInstances(mesh) {
    if (mesh.count < 80 || !mesh.frustumCulled || !mesh.parent) return [];
    mesh.computeBoundingSphere();
    if (mesh.boundingSphere.radius < options.cellSize * 0.7) return [];
    const matrix = new THREE.Matrix4(), color = new THREE.Color(), cells = new Map();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      const e = matrix.elements;
      const key = Math.floor(e[12] / options.cellSize) + ',' + Math.floor(e[14] / options.cellSize);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(i);
    }
    if (cells.size < 2) return [];
    const out = [], parent = mesh.parent;
    for (const indices of cells.values()) {
      const part = new THREE.InstancedMesh(mesh.geometry, mesh.material, indices.length);
      part.position.copy(mesh.position); part.quaternion.copy(mesh.quaternion); part.scale.copy(mesh.scale);
      part.castShadow = mesh.castShadow; part.receiveShadow = mesh.receiveShadow;
      part.onBeforeRender = mesh.onBeforeRender;
      part.name = mesh.name + '_cell';
      indices.forEach(function (src, dst) {
        mesh.getMatrixAt(src, matrix); part.setMatrixAt(dst, matrix);
        if (mesh.instanceColor) { mesh.getColorAt(src, color); part.setColorAt(dst, color); }
      });
      part.instanceMatrix.needsUpdate = true;
      if (part.instanceColor) part.instanceColor.needsUpdate = true;
      part.computeBoundingSphere(); part.computeBoundingBox();
      parent.add(part); out.push(part);
    }
    parent.remove(mesh);
    mesh.dispose();
    return out;
  }

  // Kamera ile kutunun sekiz köşesi arasındaki parçalar aynı katı kutudan geçmelidir.
  function segmentHits(a, b, box) {
    let lo = 0, hi = 1;
    for (const axis of ['x', 'y', 'z']) {
      const d = b[axis] - a[axis];
      if (Math.abs(d) < 1e-8) {
        if (a[axis] < box.min[axis] || a[axis] > box.max[axis]) return false;
      } else {
        let t0 = (box.min[axis] - a[axis]) / d, t1 = (box.max[axis] - a[axis]) / d;
        if (t0 > t1) { const t = t0; t0 = t1; t1 = t; }
        lo = Math.max(lo, t0); hi = Math.min(hi, t1);
        if (lo > hi) return false;
      }
    }
    return lo > 0.0001 && lo < 0.999;
  }

  NR.optimizeTrack = function (track) {
    const scene = track.scene, occluders = [], candidates = [];
    const animated = new Set([...(track._balloonMeshes || []), ...(track._flagMeshes || [])].map(function (e) { return e.mesh; }));
    const stands = [], instances = [];
    scene.traverse(function (m) {
      if (m.userData.bakeStatic) stands.push(m);
      if (m.isInstancedMesh && !animated.has(m)) instances.push(m);
    });
    for (const g of stands) {
      if (options.bakeLights) bakeStand(g, track.sunDir);
      else batchChildren(g, false);
    }
    for (const m of instances) {
      const parts = splitInstances(m);
      for (const part of (parts.length ? parts : [m])) {
        if (!part.castShadow && part.frustumCulled && part.count >= 80) candidates.push({ mesh: part, box: new THREE.Box3() });
      }
    }
    scene.updateMatrixWorld(true);
    scene.traverse(function (m) {
      if (m.userData.occluder) {
        // Yalnızca tribünün dolu arka duvarları örtücü olarak kullanılır.
        const box = new THREE.Box3().setFromObject(m);
        box.expandByScalar(-0.06);
        occluders.push(box);
      }
    });
    for (const c of candidates) c.box.setFromObject(c.mesh).expandByScalar(0.5);
    // Hareketsiz sahne nesnelerinin dünya matrisleri dondurulur: her karede yeniden hesaplanmaz.
    // Işıklar, gökyüzü kubbesi, bulutlar ve animasyonlu balon/bayrak kümeleri hariç tutulur.
    const dynamic = new Set([track.sky, track.sun, track.sun && track.sun.target]);
    for (const c of (track.clouds || [])) dynamic.add(c.sp);
    for (const e of (track._balloonMeshes || [])) dynamic.add(e.mesh);
    for (const e of (track._flagMeshes || [])) dynamic.add(e.mesh);
    scene.traverse(function (m) {
      if (m === scene || m.isLight || m.isSprite || dynamic.has(m)) return;
      m.matrixAutoUpdate = false;
    });
    const corner = new THREE.Vector3(), hidden = [];
    const frustum = new THREE.Frustum(), projectionView = new THREE.Matrix4();
    return {
      restore: function () { for (const m of hidden) m.visible = true; hidden.length = 0; },
      update: function (camera) {
        if (!options.occlusion || !occluders.length) return;
        camera.updateMatrixWorld();
        projectionView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        frustum.setFromProjectionMatrix(projectionView);
        for (const c of candidates) {
          if (!c.mesh.visible || !frustum.intersectsBox(c.box) || c.box.containsPoint(camera.position)) continue;
          for (const wall of occluders) {
            if (wall.containsPoint(camera.position)) continue;
            let covered = true;
            for (let i = 0; i < 8; i++) {
              corner.set(i & 1 ? c.box.max.x : c.box.min.x, i & 2 ? c.box.max.y : c.box.min.y, i & 4 ? c.box.max.z : c.box.min.z);
              if (!segmentHits(camera.position, corner, wall)) { covered = false; break; }
            }
            if (covered) { c.mesh.visible = false; hidden.push(c.mesh); break; }
          }
        }
      }
    };
  };

  // Dünya koordinatlarında oluşturulan birleşik geometriyi uzamsal hücrelere ayırır.
  // Hücreler aynı köşe verisini paylaşır ve yalnızca kendi üçgenlerini çizer.
  NR.addStaticCells = function (scene, mesh) {
    const src = mesh.geometry, p = src.getAttribute('position'), ix = src.getIndex();
    const count = ix ? ix.count : p.count, cells = new Map(), size = 180;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < count; i += 3) {
      const ia = ix ? ix.getX(i) : i, ib = ix ? ix.getX(i + 1) : i + 1, ic = ix ? ix.getX(i + 2) : i + 2;
      a.fromBufferAttribute(p, ia); b.fromBufferAttribute(p, ib); c.fromBufferAttribute(p, ic);
      const key = Math.floor((a.x + b.x + c.x) / (3 * size)) + ',' + Math.floor((a.z + b.z + c.z) / (3 * size));
      let cell = cells.get(key);
      if (!cell) { cell = { indices: [], box: new THREE.Box3() }; cells.set(key, cell); }
      cell.indices.push(ia, ib, ic);
      cell.box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
    }
    for (const cell of cells.values()) {
      const geo = new THREE.BufferGeometry();
      for (const name of Object.keys(src.attributes)) geo.setAttribute(name, src.attributes[name]);
      geo.setIndex(cell.indices);
      geo.boundingBox = cell.box;
      geo.boundingSphere = cell.box.getBoundingSphere(new THREE.Sphere());
      const part = new THREE.Mesh(geo, mesh.material);
      part.castShadow = mesh.castShadow; part.receiveShadow = mesh.receiveShadow;
      part.userData.distanceStatic = true;
      scene.add(part);
    }
  };

  // Sabit kümeleri tamamen görüş sınırı dışına çıktıklarında çizimden çıkarır.
  NR.makeDistanceCuller = function (scene, split) {
    const instances = [], cells = [], hidden = [];
    // Doğa modellerinin yükseltme listeleri bu nesneleri doğrudan kullanır.
    const managed = new Set((NR.openFill || []).map(function (e) { return e.m; }));
    scene.traverse(function (m) {
      if (m.isInstancedMesh && m.frustumCulled && m.visible) instances.push(m);
      if (m.userData.distanceStatic && m.geometry.boundingSphere) {
        cells.push({ mesh: m, sphere: m.geometry.boundingSphere.clone() });
      }
    });
    for (const m of instances) {
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      if (!mats.every(function (mat) { return mat && mat.fog !== false && !mat.transparent; })) continue;
      const parts = split && !m.userData.oldTree && !managed.has(m) ? splitInstances(m) : [];
      for (const part of (parts.length ? parts : [m])) {
        if (!part.boundingSphere) part.computeBoundingSphere();
        if (part.boundingSphere) cells.push({ mesh: part, sphere: part.boundingSphere.clone() });
      }
    }
    scene.updateMatrixWorld(true);
    for (const cell of cells) cell.sphere.applyMatrix4(cell.mesh.matrixWorld);
    return {
      restore: function () { for (const m of hidden) if (!m.userData.photoReplaced) m.visible = true; hidden.length = 0; },
      update: function (camera, distance) {
        if (!Number.isFinite(distance)) return;
        for (const cell of cells) {
          const m = cell.mesh, s = cell.sphere, limit = distance + s.radius + 12;
          if (m.visible && camera.position.distanceToSquared(s.center) > limit * limit) {
            m.visible = false; hidden.push(m);
          }
        }
      }
    };
  };

  // Sekiz yönden çizilen küçük araç atlası çalışma anında üretilir.
  function carAtlas(def) {
    const key = def.color + '/' + def.accent;
    if (atlasCache.has(key)) return atlasCache.get(key);
    const canvas = document.createElement('canvas'), tile = 128;
    canvas.width = tile * 8; canvas.height = tile;
    const ctx = canvas.getContext('2d');
    const hex = '#' + def.color.toString(16).padStart(6, '0');
    function box(x, y, z, w, h, d, color, faces) {
      const p = [];
      for (let i = 0; i < 8; i++) p.push([x + (i & 1 ? w : -w) / 2, y + (i & 2 ? h : -h) / 2, z + (i & 4 ? d : -d) / 2]);
      const f = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 2, 6, 4], [1, 5, 7, 3], [2, 3, 7, 6]];
      for (const face of f) faces.push({ p: face.map(function (i) { return p[i]; }), color: color });
    }
    for (let t = 0; t < 8; t++) {
      const faces = [], a = t * Math.PI / 4, co = Math.cos(a), si = Math.sin(a);
      box(0, 0.57, 0, 1.9, 0.62, 4.5, hex, faces);
      box(0, 0.99, 0.25, 1.45, 0.42, 1.8, '#263b50', faces);
      box(0, 1.22, 0.3, 1.38, 0.08, 1.5, hex, faces);
      for (const x of [-0.91, 0.91]) for (const z of [-1.4, 1.4]) box(x, 0.35, z, 0.27, 0.6, 0.65, '#16191e', faces);
      for (const x of [-0.62, 0.62]) {
        box(x, 0.65, 2.27, 0.45, 0.15, 0.05, '#ff3535', faces);
        box(x, 0.65, -2.27, 0.45, 0.13, 0.05, '#e7f7ff', faces);
      }
      function project(p) {
        const x = p[0] * co - p[2] * si, z = p[0] * si + p[2] * co;
        return [tile / 2 + x * 21, 73 - (p[1] - 0.55) * 21 + z * 4.6, z];
      }
      const projected = faces.map(function (f) {
        const p = f.p.map(project);
        return { p: p, color: f.color, depth: p.reduce(function (s, v) { return s + v[2]; }, 0) / 4 };
      }).sort(function (a, b) { return a.depth - b.depth; });
      ctx.save(); ctx.translate(t * tile, 0); ctx.beginPath(); ctx.rect(0, 0, tile, tile); ctx.clip();
      for (const f of projected) {
        ctx.beginPath(); ctx.moveTo(f.p[0][0], f.p[0][1]);
        for (let i = 1; i < 4; i++) ctx.lineTo(f.p[i][0], f.p[i][1]);
        ctx.closePath(); ctx.fillStyle = f.color; ctx.fill();
        ctx.strokeStyle = f.color; ctx.lineWidth = 0.7; ctx.stroke();
      }
      ctx.restore();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    atlasCache.set(key, tex);
    return tex;
  }

  NR.makeCarSprite = function (def) {
    const tex = carAtlas(def).clone();
    tex.repeat.set(1 / 8, 1); tex.needsUpdate = true; tex.userData.worldOwned = true;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, alphaTest: 0.4, depthWrite: true, transparent: false }));
    sprite.position.y = 0.65; sprite.scale.set(6.1, 6.1, 1);
    return sprite;
  };

  NR.optimizeCar = function (visual, def, isPlayer) {
    if (visual.preOptimized) return;
    batchChildren(visual.body, true);
    for (const wheel of visual.wheels) batchChildren(wheel.spinner, true);
    if (isPlayer) return;
    const root = visual.group, high = root.children.slice();
    const low = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.35, metalness: 0.35 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x263b50, roughness: 0.22 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x171a20, roughness: 0.9 });
    function box(w, h, d, x, y, z, mat) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); low.add(m);
    }
    box(1.9, 0.62, 4.5, 0, 0.57, 0, paint);
    box(1.45, 0.42, 1.8, 0, 0.99, 0.25, glass);
    box(1.38, 0.08, 1.5, 0, 1.22, 0.3, paint);
    for (const x of [-0.91, 0.91]) for (const z of [-1.4, 1.4]) box(0.27, 0.6, 0.65, x, 0.35, z, rubber);
    batchChildren(low, true);
    const sprite = NR.makeCarSprite(def), tex = sprite.material.map;
    root.add(low, sprite);
    low.visible = false; sprite.visible = false;
    const rel = new THREE.Vector3();
    visual.updateLod = function (camera) {
      rel.copy(camera.position).sub(root.position);
      const dist = rel.length();
      // Eşik çevresinde küçük bir pay, ardışık karelerde seviye değişimini azaltır.
      const prev = visual.lodLevel || 0;
      const near = options.highDistance + (prev === 0 ? 3 : -3);
      const far = options.billboardDistance + (prev === 2 ? -5 : 5);
      const level = dist < near ? 0 : dist < far ? 1 : 2;
      if (level !== prev) {
        for (const m of high) m.visible = level === 0;
        low.visible = level === 1; sprite.visible = level === 2;
        visual.lodLevel = level;
      }
      if (level === 2) {
        rel.applyAxisAngle(Y_AXIS, -root.rotation.y);
        const angle = Math.atan2(rel.x, rel.z);
        const tile = (Math.round(angle / (Math.PI / 4)) + 8) % 8;
        tex.offset.x = tile / 8;
      }
    };
  };
  NR.optimization = options;
})();

