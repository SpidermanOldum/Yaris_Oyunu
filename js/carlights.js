/* NİTRO ROTASI — araç ışıkları ve zemin efektleri: güçlü farlar, hacimsel huzme, yola düşen ışık, temas gölgesi */
(function () {
  'use strict';
  const U = NR.U;
  let glowTex = null, poolTex = null, blobTex = null, planeGeo = null, beamGeo = null;
  let headMatBase = null, tailShared = null, poolMatBase = null, blobMat = null;

  function glowTexture() {
    if (glowTex) return glowTex;
    const W = 256, H = 128, R = 56, c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d');
    for (const cx of [W * 0.25, W * 0.75]) {
      const g = x.createRadialGradient(cx, H / 2, 0, cx, H / 2, R);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.18, 'rgba(255,248,232,0.78)');
      g.addColorStop(0.45, 'rgba(255,238,205,0.28)');
      g.addColorStop(0.75, 'rgba(255,226,185,0.06)');
      g.addColorStop(1, 'rgba(255,220,175,0)');
      x.fillStyle = g;
      x.fillRect(cx - R, H / 2 - R, R * 2, R * 2);
    }
    glowTex = new THREE.CanvasTexture(c);
    glowTex.colorSpace = THREE.SRGBColorSpace;
    return glowTex;
  }

  // Uzun menzilli çift far yol aydınlatma deseni (önümüzdeki 38m yolu aydınlatır)
  function poolTexture() {
    if (poolTex) return poolTex;
    const W = 256, H = 512, c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
    x.globalCompositeOperation = 'lighter';
    const beam = function (cx, cy, rx, ry, a, col) {
      x.save(); x.translate(cx, cy); x.scale(rx, ry);
      const g = x.createRadialGradient(0, 0, 0.02, 0, 0, 1);
      g.addColorStop(0, 'rgba(' + col + ',' + a + ')');
      g.addColorStop(0.32, 'rgba(255,240,210,' + (a * 0.62).toFixed(3) + ')');
      g.addColorStop(0.68, 'rgba(255,225,180,' + (a * 0.24).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(255,215,165,0)');
      x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, Math.PI * 2); x.fill(); x.restore();
    };
    // İki uzak ana far lobu + geniş yakın aydınlatma
    beam(86, 468, 72, 420, 0.72, '255,250,235');
    beam(170, 468, 72, 420, 0.72, '255,250,235');
    beam(128, 456, 124, 185, 0.50, '255,242,216');
    beam(128, 488, 92, 62, 0.60, '255,255,245');
    poolTex = new THREE.CanvasTexture(c);
    poolTex.colorSpace = THREE.SRGBColorSpace;
    return poolTex;
  }

  // Güçlü, yumuşak temas gölgesi: aracın altına oturmasını sağlar
  function blobTexture() {
    if (blobTex) return blobTex;
    const S = 128, c = document.createElement('canvas');
    c.width = S; c.height = S;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(S / 2, S / 2, S * 0.14, S / 2, S / 2, S * 0.5);
    g.addColorStop(0, 'rgba(0,0,0,0.92)');
    g.addColorStop(0.50, 'rgba(0,0,0,0.74)');
    g.addColorStop(0.78, 'rgba(0,0,0,0.34)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    blobTex = new THREE.CanvasTexture(c);
    return blobTex;
  }

  function createBeamGeo() {
    // İleri (-Z) uzanan açık konik far huzmesi; tepe noktası farda, ağzı ileride
    const g = new THREE.CylinderGeometry(0.16, 2.35, 16, 14, 1, true);
    g.translate(0, -8, 0);
    g.rotateX(Math.PI / 2);
    return g;
  }

  function makeBeamMaterial() {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0xfff1d4) },
        uOpacity: { value: 0 }
      },
      vertexShader: [
        'varying vec2 vUv;',
        'varying vec3 vN, vV;',
        'void main() {',
        '  vUv = uv;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  vN = normalize(normalMatrix * normal);',
        '  vV = normalize(-mv.xyz);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uColor;',
        'uniform float uOpacity;',
        'varying vec2 vUv;',
        'varying vec3 vN, vV;',
        'void main() {',
        '  float along = vUv.y;', // 1 = far ucu, 0 = uzak uç
        '  float fade = pow(along, 1.75) * smoothstep(0.0, 0.25, along);',
        '  float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.45);',
        '  float a = fade * edge * uOpacity;',
        '  if (a < 0.002) discard;',
        '  gl_FragColor = vec4(uColor, a);',
        '}'
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: false
    });
  }

  function resources() {
    if (headMatBase) return;
    headMatBase = new THREE.SpriteMaterial({
      map: glowTexture(), color: 0xfff5e0, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false
    });
    tailShared = new THREE.SpriteMaterial({
      map: glowTexture(), color: 0xff221c, transparent: true, opacity: 0.65,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false
    });
    poolMatBase = new THREE.MeshBasicMaterial({
      map: poolTexture(), transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    });
    blobMat = new THREE.MeshBasicMaterial({
      map: blobTexture(), color: 0x020306, transparent: true, opacity: 0.82,
      depthWrite: false, fog: false,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    });
    planeGeo = new THREE.PlaneGeometry(1, 1);
    planeGeo.rotateX(-Math.PI / 2);
    beamGeo = createBeamGeo();
  }

  function mark(o, noBatch) {
    o.userData.fx = true;
    if (noBatch) o.userData.noBatch = true;
    return o;
  }

  function bodyBounds(body) {
    const box = new THREE.Box3(), tmp = new THREE.Box3();
    let found = false;
    for (const m of body.children) {
      if (!m.isMesh || !m.geometry || !m.geometry.attributes.position) continue;
      m.updateMatrix();
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      tmp.copy(m.geometry.boundingBox).applyMatrix4(m.matrix);
      if (tmp.isEmpty()) continue;
      if (!found) { box.copy(tmp); found = true; } else box.union(tmp);
    }
    if (!found || !(box.max.x - box.min.x > 0.4)) return { x0: -1, x1: 1, y0: 0.2, y1: 1.25, z0: -2.3, z1: 2.3 };
    return { x0: box.min.x, x1: box.max.x, y0: box.min.y, y1: box.max.y, z0: box.min.z, z1: box.max.z };
  }

  function lampBounds(body, test) {
    const box = new THREE.Box3(), tmp = new THREE.Box3(), out = { box: box, size: new THREE.Vector3(), center: new THREE.Vector3() };
    let found = false;
    for (const m of body.children) {
      if (!m.isMesh || !m.geometry || !m.material || Array.isArray(m.material) || !test(m.material)) continue;
      m.updateMatrix();
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      tmp.copy(m.geometry.boundingBox).applyMatrix4(m.matrix);
      if (tmp.isEmpty()) continue;
      if (!found) { box.copy(tmp); found = true; } else box.union(tmp);
    }
    if (!found) return null;
    box.getCenter(out.center); box.getSize(out.size);
    return out;
  }

  function isHeadMat(mat) {
    if (/head/i.test(mat.name || '')) return true;
    return !!(mat.isMeshBasicMaterial && mat.toneMapped === false && !mat.transparent && mat.blending === THREE.NormalBlending &&
      mat.color && mat.color.r > 0.85 && mat.color.g > 0.85 && mat.color.b > 0.75);
  }

  function attach(visual, def, isPlayer) {
    if (!visual || visual.carlights || !visual.group || !visual.body) return;
    const group = visual.group, body = visual.body;
    resources();
    visual.carlights = true;
    const A = NR.Assets, low = !!(A && A.lowPower), traffic = !!(def && def.traffic);
    const b = bodyBounds(body);
    const w = U.clamp(b.x1 - b.x0, 1.4, 2.8), h = U.clamp(b.y1 - b.y0, 0.5, 2.2), l = U.clamp(b.z1 - b.z0, 3.2, 5.6);
    const cx = (b.x0 + b.x1) / 2;
    const fx = mark(new THREE.Group());
    fx.name = 'carFx';
    if (!visual.ownedMats) visual.ownedMats = [];

    // Stop lambası parıltısı
    const tailMat = tailShared.clone();
    visual.ownedMats.push(tailMat);
    const tb = lampBounds(body, function (m) { return m === visual.tailMat; });
    let tx = cx, ty = b.y0 + h * 0.45, tz = b.z1 + 0.06, tWid = w * 0.72;
    if (tb) { tx = tb.center.x; ty = tb.center.y; tz = tb.box.max.z + 0.05; tWid = Math.max(tb.size.x, 0.3); }
    const tSize = tWid * 1.65, tH = tSize * 0.5;
    const tail = mark(new THREE.Sprite(tailMat), true);
    tail.scale.set(tSize, tH, 1);
    tail.position.set(tx, ty, tz);
    fx.add(tail);

    // Güçlü temas gölgesi (tüm araçlar)
    const blob = mark(new THREE.Mesh(planeGeo, blobMat), true);
    blob.scale.set(w * 1.44, 1, l * 1.12);
    blob.position.set(cx, 0.09, (b.z0 + b.z1) / 2 + 0.04);
    blob.renderOrder = 1;
    fx.add(blob);

    // Far parıltısı + uzun yol aydınlatma havuzu + hacimsel huzmeler
    const hb = lampBounds(body, isHeadMat);
    let hx = cx, hy = b.y0 + h * 0.46, hz = b.z0 - 0.04, hWid = w * 0.68;
    if (hb) { hx = hb.center.x; hy = hb.center.y; hz = Math.min(hb.box.min.z, b.z0) - 0.04; hWid = Math.max(hb.size.x, 0.3); }

    if (!low || isPlayer) {
      const hMat = headMatBase.clone();
      visual.ownedMats.push(hMat);
      const hSize = hWid * (traffic ? 1.45 : 1.75);
      const head = mark(new THREE.Sprite(hMat), true);
      head.scale.set(hSize, hSize * 0.5, 1);
      head.position.set(hx, hy, hz);
      fx.add(head);

      const pMat = poolMatBase.clone();
      visual.ownedMats.push(pMat);
      const pl = traffic ? 18 : (isPlayer ? 40 : 26);
      const pw = traffic ? w * 2.1 : (isPlayer ? w * 5.2 : w * 3.0);
      const pool = mark(new THREE.Mesh(planeGeo, pMat), true);
      pool.scale.set(pw, 1, pl);
      pool.position.set(cx, 0.14, b.z0 - pl * 0.48);
      pool.renderOrder = 2;
      fx.add(pool);
      visual.headGlow = head; visual.lightPool = pool;

      // Oyuncu ve rakip yarış araçlarına hacimsel far huzmesi
      if (!traffic && (isPlayer || !low)) {
        const beamMat = makeBeamMaterial();
        visual.ownedMats.push(beamMat);
        // ShaderMaterial'da opacity uniform senkronu için proxy getter/setter
        Object.defineProperty(beamMat, 'opacity', {
          get: function () { return beamMat.uniforms.uOpacity.value; },
          set: function (v) { beamMat.uniforms.uOpacity.value = v; }
        });
        const sep = Math.max(0.45, Math.min(0.82, hWid * 0.48));
        visual.headBeams = [];
        for (const s of [-1, 1]) {
          const bm = mark(new THREE.Mesh(beamGeo, beamMat), true);
          bm.position.set(hx + s * sep, hy, hz - 0.05);
          bm.rotation.x = -0.065; // hafifçe yola eğik
          bm.rotation.y = s * -0.025; // çok hafif dışa açık
          bm.scale.set(isPlayer ? 1.0 : 0.72, isPlayer ? 1.0 : 0.72, isPlayer ? 1.35 : 0.9);
          bm.renderOrder = 3;
          fx.add(bm);
          visual.headBeams.push(bm);
        }
      }
    }

    visual.updateLights = function (brakeOn, boost) {
      if (brakeOn) { tailMat.color.setHex(0xff3830); tailMat.opacity = 0.98; }
      else if (boost) { tailMat.color.setHex(0xff6a28); tailMat.opacity = 0.88; }
      else { tailMat.color.setHex(0xff201a); tailMat.opacity = 0.72; }
      const day = NR.daylight === undefined ? 1 : NR.daylight;
      tailMat.opacity *= 1 - day * 0.58;
      let s = brakeOn ? 1.48 : boost ? 1.25 : 1.05;
      if (boost && !brakeOn) s *= 0.92 + Math.random() * 0.16;
      tail.scale.set(tSize * s, tH * s, 1);
    };

    // Gerçek dinamik çift far (oyuncu aracı) — uzun menzil, düşük sönüm, gerçekten yolu aydınlatır!
    if (isPlayer) {
      const sep = Math.max(0.5, Math.min(0.85, hWid * 0.48));
      const headLight = mark(new THREE.SpotLight(0xfff4e0, 0, low ? 80 : 135, Math.PI * 0.23, 0.58, 1.42));
      headLight.position.set(hx - sep, Math.max(0.65, hy), b.z0 - 0.15);
      const tL = mark(new THREE.Object3D()); tL.position.set(hx - sep * 0.4, -0.55, b.z0 - 44);
      fx.add(headLight, tL); headLight.target = tL;
      visual.headLight = headLight;

      if (!low) {
        const headLightR = mark(new THREE.SpotLight(0xfff4e0, 0, 135, Math.PI * 0.23, 0.58, 1.42));
        headLightR.position.set(hx + sep, Math.max(0.65, hy), b.z0 - 0.15);
        const tR = mark(new THREE.Object3D()); tR.position.set(hx + sep * 0.4, -0.55, b.z0 - 44);
        fx.add(headLightR, tR); headLightR.target = tR;
        visual.headLightR = headLightR;
      }
    }
    group.add(fx);

    const origLod = visual.updateLod;
    if (origLod) {
      visual.updateLod = function (camera) {
        origLod(camera);
        fx.visible = (visual.lodLevel || 0) === 0;
      };
    }
    if (visual.updateLights) visual.updateLights(false, false);
    visual.carFx = fx;
  }

  const base = NR.createCar;
  NR.createCar = function (def, isPlayer) {
    const v = base(def, isPlayer);
    try { attach(v, def, isPlayer); } catch (e) { console.warn('Araç ışıkları eklenemedi', e); }
    return v;
  };
  NR.carLights = { attach: attach };
})();
