/* Sokak aydınlatması — gerçek dinamik SpotLight + tüm lambalar için zemin ışık havuzları ve ışık halesi */
(function () {
  'use strict';
  const scenes = new WeakMap(), dummy = new THREE.Object3D();

  function bevelBox(radius) {
    const g = new THREE.BoxGeometry(1, 1, 1, 4, 4, 4), p = g.attributes.position, n = g.attributes.normal;
    const v = new THREE.Vector3(), q = new THREE.Vector3(), d = new THREE.Vector3(), h = 0.5 - radius;
    function remap(x) { return Math.abs(x) > 0.49 ? x : Math.abs(x) > 0.1 ? Math.sign(x) * h : 0; }
    for (let i = 0; i < p.count; i++) {
      v.set(remap(p.getX(i)), remap(p.getY(i)), remap(p.getZ(i)));
      q.set(THREE.MathUtils.clamp(v.x, -h, h), THREE.MathUtils.clamp(v.y, -h, h), THREE.MathUtils.clamp(v.z, -h, h));
      d.copy(v).sub(q).normalize(); v.copy(q).addScaledVector(d, radius);
      p.setXYZ(i, v.x, v.y, v.z); n.setXYZ(i, d.x, d.y, d.z);
    }
    g.computeBoundingSphere(); return g;
  }
  NR.beveledBox = bevelBox;

  function batch(scene, geo, mat, items, name, shadow) {
    if (!items.length) return null;
    const m = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach(function (e, i) {
      dummy.position.copy(e.p); dummy.quaternion.copy(e.q || new THREE.Quaternion());
      dummy.scale.set(...e.s); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
    });
    m.name = name; m.castShadow = shadow; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m);
    return m;
  }

  function contactTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 8, 64, 64, 63);
    g.addColorStop(0, 'rgba(0,0,0,.85)'); g.addColorStop(0.38, 'rgba(0,0,0,.46)');
    g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  function lampPoolTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,226,162,0.85)');
    g.addColorStop(0.28, 'rgba(255,198,118,0.48)');
    g.addColorStop(0.62, 'rgba(255,172,92,0.16)');
    g.addColorStop(1, 'rgba(255,155,75,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  let contactMat = null, poolTex = null;

  function install(scene, lamps) {
    if (!lamps.length) return;
    const bases = [], bolts = [], hoods = [], lenses = [], arms = [], shadows = [], pools = [], halos = [];
    const up = new THREE.Vector3(0, 1, 0);
    const lensMat = new THREE.MeshStandardMaterial({ color: 0xeae4cc, emissive: 0xffd592, emissiveIntensity: 0, roughness: 0.22 });
    const flatRot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);

    for (const l of lamps) {
      const p = new THREE.Vector3(l.x, l.y, l.z), dir = new THREE.Vector3(Math.cos(l.yaw), 0, -Math.sin(l.yaw));
      const q = new THREE.Quaternion().setFromAxisAngle(up, l.yaw);
      const head = p.clone().addScaledVector(dir, l.arm); head.y += l.h;
      l.head = head;
      bases.push({ p: p.clone().addScaledVector(up, 0.12), s: [0.46, 0.24, 0.46], q: q });
      for (const dx of [-0.15, 0.15]) for (const dz of [-0.15, 0.15]) {
        bolts.push({ p: p.clone().add(new THREE.Vector3(dx, 0.255, dz)), s: [0.036, 0.048, 0.036] });
      }
      const a = p.clone().addScaledVector(up, l.h - 0.48), b = head.clone(); b.y -= 0.08;
      const axis = b.clone().sub(a), len = axis.length();
      if (len > 0.001) arms.push({ p: a.clone().lerp(b, 0.5), s: [0.08, len, 0.08],
        q: new THREE.Quaternion().setFromUnitVectors(up, axis.normalize()) });
      hoods.push({ p: head.clone().addScaledVector(up, 0.09), s: [0.96, 0.19, 0.42], q: q });
      lenses.push({ p: head.clone().addScaledVector(up, -0.02), s: [0.78, 0.04, 0.34], q: q });
      shadows.push({ p: p.clone().addScaledVector(up, 0.022), s: [1.55, 1.55, 1], q: flatRot });

      // Her sokak lambasının altında sıcak zemin ışık havuzu + aşağı süzülen yumuşak konik hale
      pools.push({ p: new THREE.Vector3(head.x, l.y + 0.16, head.z), s: [19, 19, 1], q: flatRot });
      const ch = Math.max(3, l.h - 0.15);
      halos.push({ p: new THREE.Vector3(head.x, l.y + ch * 0.5 + 0.08, head.z), s: [5.4, ch, 5.4] });
    }

    const metal = new THREE.MeshStandardMaterial({ color: 0x454d56, metalness: 0.68, roughness: 0.42 });
    batch(scene, bevelBox(0.10), metal, bases, 'lamp-bases', true);
    batch(scene, new THREE.CylinderGeometry(1, 1, 1, 8), metal, bolts, 'lamp-bolts', false);
    batch(scene, new THREE.CylinderGeometry(1, 1, 1, 10), metal, arms, 'lamp-arms', true);
    batch(scene, bevelBox(0.13), metal, hoods, 'lamp-housings', true);
    batch(scene, bevelBox(0.12), lensMat, lenses, 'lamp-lenses', false);

    if (!contactMat) contactMat = new THREE.MeshBasicMaterial({
      map: contactTexture(), transparent: true, opacity: 0.62, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1, side: THREE.DoubleSide
    });
    batch(scene, new THREE.PlaneGeometry(1, 1), contactMat, shadows, 'lamp-contact-shadows', false);

    // Tüm lambaların zemine düşen sıcak ışık havuzları (tek InstancedMesh = çok ucuz, tüm şehir parlar!)
    if (!poolTex) poolTex = lampPoolTexture();
    const poolMat = new THREE.MeshBasicMaterial({
      map: poolTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
      depthWrite: false, fog: true, toneMapped: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    });
    const poolMesh = batch(scene, new THREE.PlaneGeometry(1, 1), poolMat, pools, 'lamp-ground-pools', false);
    if (poolMesh) { poolMesh.castShadow = false; poolMesh.receiveShadow = false; poolMesh.renderOrder = 2; }

    // Lambadan aşağı süzülen yumuşak hacimsel ışık konileri
    const coneGeo = new THREE.ConeGeometry(1, 1, 12, 1, true);
    const haloMat = new THREE.ShaderMaterial({
      uniforms: { uOpacity: { value: 0 }, uColor: { value: new THREE.Color(0xffd28e) } },
      vertexShader: [
        'varying vec2 vUv; varying vec3 vN, vV;',
        'void main() {',
        '  vUv = uv;',
        '  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);',
        '  vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);',
        '  vV = normalize(-mv.xyz);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uOpacity; uniform vec3 uColor;',
        'varying vec2 vUv; varying vec3 vN, vV;',
        'void main() {',
        '  float v = pow(vUv.y, 1.8) * smoothstep(0.0, 0.35, vUv.y);',
        '  float fres = pow(abs(dot(normalize(vN), normalize(vV))), 1.35);',
        '  float a = v * fres * uOpacity;',
        '  if (a < 0.002) discard;',
        '  gl_FragColor = vec4(uColor, a);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide, fog: true, toneMapped: false
    });
    const haloMesh = batch(scene, coneGeo, haloMat, halos, 'lamp-volumetric-cones', false);
    if (haloMesh) { haloMesh.castShadow = false; haloMesh.receiveShadow = false; haloMesh.renderOrder = 3; }

    scenes.set(scene, {
      lamps: lamps, spots: [], lens: lensMat,
      poolMat: poolMat, poolMesh: poolMesh,
      haloMat: haloMat, haloMesh: haloMesh,
      next: 0
    });
  }

  const details = NR.addWorldDetails;
  NR.addWorldDetails = function (tr) {
    details(tr);
    if (tr.cfg.theme !== 'city') return;
    const lamps = [];
    for (let s = 0; s < tr.L; s += 24) for (const side of [-1, 1]) {
      const w = tr.worldAt(s, side * (tr.halfWidth + tr.cfg.wallOffset + 3.4));
      lamps.push({ x: w.x, y: 0.05, z: w.z, yaw: Math.atan2(side * w.rz, -side * w.rx), h: 6.35, arm: 1.4 });
    }
    install(tr.scene, lamps);
  };

  const build = NR.OpenWorld.prototype._buildLamps;
  NR.OpenWorld.prototype._buildLamps = function () {
    build.call(this);
    const lamps = [], self = this;
    function road(id, spacing) {
      const rd = self.roadById[id]; if (!rd) return;
      const step = Math.max(1, Math.round(spacing / rd.segLen)), lim = rd.closed ? rd.n - 1 : rd.n;
      let k = 0;
      for (let i = 2; i < lim; i += step, k++) {
        const side = k % 2 === 0 ? 1 : -1, rx = -rd.tzs[i], rz = rd.txs[i], off = rd.hw + 1.4;
        const x = rd.xs[i] + rx * side * off, z = rd.zs[i] + rz * side * off;
        lamps.push({ x: x, y: self.heightAt(x, z) - 0.04, z: z, yaw: Math.atan2(side * rz, -side * rx), h: 7.44, arm: 1.95 });
      }
    }
    const list = this.lampRoads || [
      ['cv0', 42], ['cv1', 42], ['cv2', 42], ['cv3', 42], ['cv4', 42],
      ['ch0', 42], ['ch1', 42], ['ch2', 42], ['ch3', 42],
      ['ring', 60], ['boul', 50], ['lake', 62], ['mountain', 74],
      ['strip', 40], ['city-west', 56], ['city-south', 56]
    ];
    for (const pair of list) road(pair[0], pair[1]);
    install(this.scene, lamps);
  };

  const fx = NR.screenFx;
  NR.screenFx = function (game, cfg) {
    const data = scenes.get(game.scene), env = game.environment;
    if (data && env) {
      const dark = 1 - THREE.MathUtils.smoothstep(env.daylight, 0.04, 0.72);
      data.lens.emissiveIntensity = dark * 5.6;
      if (data.poolMat) {
        data.poolMat.opacity = dark * 0.68;
        data.poolMesh.visible = dark > 0.03;
      }
      if (data.haloMat) {
        data.haloMat.uniforms.uOpacity.value = dark * (0.095 + (env.rain || 0) * 0.09 + (env.cloud || 0) * 0.03);
        data.haloMesh.visible = dark > 0.05;
      }
      const maxBudget = (game.settings && game.settings.gfx && typeof game.settings.gfx.lampBudget === 'number')
        ? game.settings.gfx.lampBudget : 8;
      const autoCap = NR.autoLampCap !== undefined ? NR.autoLampCap : maxBudget;
      const count = dark > 0.04 ? Math.max(0, Math.min(game._profile === 'mobile' ? 4 : maxBudget, autoCap)) : 0;
      while (data.spots.length < count) {
        const l = new THREE.SpotLight(0xffcb78, 0, 40, Math.PI * 0.44, 0.72, 1.45);
        game.scene.add(l); game.scene.add(l.target); data.spots.push(l);
      }
      for (let i = 0; i < data.spots.length; i++) data.spots[i].intensity = 0;
      const now = performance.now();
      if (now >= data.next || !data.nearest || data.nearest.length !== count) {
        const ref = game.player ? { x: game.player.x, y: game.player.y || 0, z: game.player.z } : game.camera.position;
        data.nearest = data.lamps.slice().sort(function (a, b) {
          const dax = a.head.x - ref.x, daz = a.head.z - ref.z;
          const dbx = b.head.x - ref.x, dbz = b.head.z - ref.z;
          return (dax * dax + daz * daz) - (dbx * dbx + dbz * dbz);
        }).slice(0, count);
        data.next = now + 250;
      }
      for (let i = 0; i < count; i++) {
        const lamp = data.nearest[i], light = data.spots[i];
        light.position.copy(lamp.head); light.position.y -= 0.08;
        light.target.position.set(lamp.head.x, lamp.y, lamp.head.z);
        light.intensity = 165 * dark;
      }
    }
    fx(game, cfg);
  };
  NR.screenFx.settings = fx.settings || NR.screenFxSettings;
})();
