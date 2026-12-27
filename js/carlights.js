/* NİTRO ROTASI — araç ışıkları ve zemin efektleri: far/stop parıltısı, farların yola düşen ışığı, temas gölgesi */
(function () {
  'use strict';
  const U = NR.U;
  let glowTex = null, poolTex = null, blobTex = null, planeGeo = null;
  let headMat = null, tailShared = null, poolMat = null, blobMat = null;

  // İki dar ışık lekesi yan yana (tek sprite, tek çizim çağrısı)
  function glowTexture() {
    if (glowTex) return glowTex;
    const W = 256, H = 128, R = 50, c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d');
    for (const cx of [W * 0.25, W * 0.75]) {
      const g = x.createRadialGradient(cx, H / 2, 0, cx, H / 2, R);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.16, 'rgba(255,250,240,0.6)');
      g.addColorStop(0.42, 'rgba(255,244,228,0.18)');
      g.addColorStop(0.72, 'rgba(255,240,220,0.04)');
      g.addColorStop(1, 'rgba(255,240,220,0)');
      x.fillStyle = g;
      x.fillRect(cx - R, H / 2 - R, R * 2, R * 2);
    }
    glowTex = new THREE.CanvasTexture(c);
    glowTex.colorSpace = THREE.SRGBColorSpace;
    return glowTex;
  }

  // Farların zemine düşen huzmesi: aracın hemen önünde parlak, ileride sönümlenen iki lob
  function poolTexture() {
    if (poolTex) return poolTex;
    const W = 128, H = 256, c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
    x.globalCompositeOperation = 'lighter';
    const beam = function (cx, cy, rx, ry, a) {
      x.save(); x.translate(cx, cy); x.scale(rx, ry);
      const g = x.createRadialGradient(0, 0, 0.05, 0, 0, 1);
      g.addColorStop(0, 'rgba(255,246,224,' + a + ')');
      g.addColorStop(0.45, 'rgba(255,232,190,' + (a * 0.5).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(255,225,180,0)');
      x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, Math.PI * 2); x.fill(); x.restore();
    };
    beam(40, 238, 34, 120, 0.62);
    beam(88, 238, 34, 120, 0.62);
    beam(64, 236, 62, 70, 0.34);
    poolTex = new THREE.CanvasTexture(c);
    poolTex.colorSpace = THREE.SRGBColorSpace;
    return poolTex;
  }

  // Temas gölgesi: aracın altına yayılan yumuşak koyu leke
  function blobTexture() {
    if (blobTex) return blobTex;
    const S = 128, c = document.createElement('canvas');
    c.width = S; c.height = S;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(S / 2, S / 2, S * 0.12, S / 2, S / 2, S * 0.5);
    g.addColorStop(0, 'rgba(0,0,0,0.74)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.58)');
    g.addColorStop(0.82, 'rgba(0,0,0,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    blobTex = new THREE.CanvasTexture(c);
    return blobTex;
  }

  function resources() {
    if (headMat) return;
    headMat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xfff1d6, transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    tailShared = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xff221c, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    poolMat = new THREE.MeshBasicMaterial({ map: poolTexture(), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    blobMat = new THREE.MeshBasicMaterial({ map: blobTexture(), color: 0x04060a, transparent: true, opacity: 0.64, depthWrite: false, fog: false });
    planeGeo = new THREE.PlaneGeometry(1, 1);
    planeGeo.rotateX(-Math.PI / 2);   // yatay düzlem: doku üstü (v=1) öne (-Z) bakar
  }

  function mark(o, noBatch) {
    o.userData.fx = true;
    if (noBatch) o.userData.noBatch = true;
    return o;
  }

  // Gövde sınır kutusu (doğrudan mesh çocuklarından; tüm araç stilleri için ortak)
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

  // Verilen malzeme koşuluna uyan lamba mesh'lerinin birleşik sınır kutusu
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

    // Stop lambası parıltısı (her araçta; fren/nitroda büyür, rengi değişir)
    const tailMat = tailShared.clone();
    if (!visual.ownedMats) visual.ownedMats = [];
    visual.ownedMats.push(tailMat);
    const tb = lampBounds(body, function (m) { return m === visual.tailMat; });
    let tx = cx, ty = b.y0 + h * 0.45, tz = b.z1 + 0.06, tWid = w * 0.72;
    if (tb) { tx = tb.center.x; ty = tb.center.y; tz = tb.box.max.z + 0.05; tWid = Math.max(tb.size.x, 0.3); }
    const tSize = tWid * 1.6, tH = tSize * 0.5;
    const tail = mark(new THREE.Sprite(tailMat), true);
    tail.scale.set(tSize, tH, 1);
    tail.position.set(tx, ty, tz);
    fx.add(tail);

    // Temas gölgesi (tüm araçlar)
    const blob = mark(new THREE.Mesh(planeGeo, blobMat), true);
    blob.scale.set(w * 1.36, 1, l * 1.08);
    blob.position.set(cx, 0.10, (b.z0 + b.z1) / 2 + 0.03);
    blob.renderOrder = 1;
    fx.add(blob);

    // Far parıltısı + yola düşen ışık: trafikte ve telefon modunda atlanır (dolgu maliyeti)
    if (!traffic && (!low || isPlayer)) {
      const hb = lampBounds(body, isHeadMat);
      let hx = cx, hy = b.y0 + h * 0.46, hz = b.z0 - 0.04, hWid = w * 0.68;
      if (hb) { hx = hb.center.x; hy = hb.center.y; hz = Math.min(hb.box.min.z, b.z0) - 0.04; hWid = Math.max(hb.size.x, 0.3); }
      const hSize = hWid * 1.6;
      const head = mark(new THREE.Sprite(headMat), true);
      head.scale.set(hSize, hSize * 0.5, 1);
      head.position.set(hx, hy, hz);
      fx.add(head);
      const pl = low ? 14 : 10;
      const pool = mark(new THREE.Mesh(planeGeo, poolMat), true);
      pool.scale.set(w * 1.75, 1, pl);
      pool.position.set(cx, 0.13, b.z0 - pl * 0.45);
      pool.renderOrder = 2;
      fx.add(pool);
      visual.headGlow = head; visual.lightPool = pool;
    }

    {
      visual.updateLights = function (brakeOn, boost) {
        if (brakeOn) { tailMat.color.setHex(0xff4038); tailMat.opacity = 0.92; }
        else if (boost) { tailMat.color.setHex(0xff5a26); tailMat.opacity = 0.8; }
        else { tailMat.color.setHex(0xff221c); tailMat.opacity = 0.6; }
        tailMat.opacity *= 1 - (NR.daylight === undefined ? 1 : NR.daylight) * 0.65;
        let s = brakeOn ? 1.38 : boost ? 1.22 : 1.0;
        if (boost && !brakeOn) s *= 0.92 + Math.random() * 0.16;
        tail.scale.set(tSize * s, tH * s, 1);
      };
    }

    if (isPlayer && !low) {
      const headLight = mark(new THREE.SpotLight(0xffeed4, 0, 42, Math.PI / 5, 0.65, 2));
      headLight.position.set(cx, 0.65, b.z0);
      const target = mark(new THREE.Object3D()); target.position.set(cx, 0, b.z0 - 18);
      fx.add(headLight, target); headLight.target = target;
      visual.headLight = headLight;
    }
    group.add(fx);
    // GLB görselleri kendi updateLod'unu kullanır; sprite LOD'una geçince yardımcılar da gizlenir.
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
