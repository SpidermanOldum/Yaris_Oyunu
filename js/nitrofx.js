/* NİTRO ROTASI — gelişmiş nitro görsel efektleri: renkli şok elmaslı plazma shader alevi, vites backfire patlaması, egzoz ışığı */
(function () {
  'use strict';
  let glowTex = null, flameGeo = null, flameCoreGeo = null;

  function exhaustGlowTex() {
    if (glowTex) return glowTex;
    const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S * 0.48);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.22, 'rgba(210,245,255,0.9)');
    g.addColorStop(0.55, 'rgba(130,180,255,0.38)');
    g.addColorStop(0.82, 'rgba(80,100,255,0.08)');
    g.addColorStop(1, 'rgba(40,40,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    glowTex = new THREE.CanvasTexture(c);
    glowTex.colorSpace = THREE.SRGBColorSpace;
    return glowTex;
  }

  function makeFlameShader(isCore) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPower: { value: 1 },
        uIgnite: { value: 0 },
        uCore: { value: isCore ? 1.0 : 0.0 },
        uTint: { value: new THREE.Color(0x2ec8ff) },
        uTail: { value: new THREE.Color(0x224aff) }
      },
      vertexShader: [
        'uniform float uTime, uPower, uCore;',
        'varying vec2 vUv;',
        'varying vec3 vN, vV;',
        'void main() {',
        '  vUv = uv;',
        '  vec3 p = position;',
        '  float t = clamp(uv.y, 0.0, 1.0);',
        '  float wob = sin(uTime * 42.0 + t * 14.0) * 0.04 + cos(uTime * 67.0 + t * 23.0) * 0.025;',
        '  p.x *= (1.0 + wob * t);',
        '  p.z *= (1.0 - wob * t * 0.7);',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  vN = normalize(normalMatrix * normal);',
        '  vV = normalize(-mv.xyz);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime, uPower, uIgnite, uCore;',
        'uniform vec3 uTint, uTail;',
        'varying vec2 vUv;',
        'varying vec3 vN, vV;',
        'float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'float noise(vec2 p) {',
        '  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);',
        '}',
        'void main() {',
        '  float t = 1.0 - clamp(vUv.y, 0.0, 1.0);',
        '  float n = noise(vec2(vUv.x * 6.0, t * 7.5 - uTime * 28.0));',
        '  float diamonds = pow(abs(sin(t * 16.0 - uTime * 26.0)), 3.0) * (1.0 - t * 0.7);',
        '  float rim = pow(max(0.0, abs(dot(normalize(vN), normalize(vV)))), 0.75);',
        '  float fade = smoothstep(0.0, 0.08, t) * pow(max(0.0, 1.0 - t), uCore > 0.5 ? 1.25 : 1.05);',
        '  vec3 hot = mix(vec3(1.0, 1.0, 1.0), vec3(1.0, 0.80, 0.36), uIgnite * 0.85);',
        '  vec3 mid = mix(uTint, vec3(1.0, 0.42, 0.10), uIgnite * 0.72);',
        '  vec3 tail = mix(uTail, vec3(0.92, 0.22, 0.06), uIgnite * 0.65);',
        '  vec3 col = mix(hot, mid, smoothstep(0.06, 0.46, t));',
        '  col = mix(col, tail, smoothstep(0.45, 0.95, t));',
        '  col += mix(uTint, vec3(1.0, 0.9, 0.6), 0.45) * diamonds * 0.68 * uCore;',
        '  col *= 1.85 + 0.55 * n + uCore * 1.15;',
        '  float alpha = fade * rim * (0.65 + 0.45 * n) * uPower * (uCore > 0.5 ? 1.05 : 0.85);',
        '  if (alpha < 0.005) discard;',
        '  gl_FragColor = vec4(col, alpha);',
        '}'
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: false
    });
  }

  const COLOR_MAP = {
    cyan:   { tint: 0x2ec8ff, tail: 0x224aff, light: 0x3ec6ff },
    violet: { tint: 0xb85cff, tail: 0x5218cc, light: 0xb04aff },
    orange: { tint: 0xff7b28, tail: 0xc91e0c, light: 0xff6e20 },
    green:  { tint: 0x38f28c, tail: 0x0ca85c, light: 0x32e884 },
    white:  { tint: 0xe6f2ff, tail: 0x82b4f2, light: 0xdceeff }
  };

  function setNitroColor(visual, colorKey) {
    if (!visual) return;
    const c = COLOR_MAP[colorKey] || COLOR_MAP.cyan;
    visual._nitroColorKey = colorKey;
    visual._nitroPalette = c;
    if (visual._nitroMats) {
      for (const m of visual._nitroMats) {
        m.uniforms.uTint.value.setHex(c.tint);
        m.uniforms.uTail.value.setHex(c.tail);
      }
    }
  }

  function triggerBackfire(visual) {
    if (!visual || !visual.nitroEnhanced) return;
    visual._backfire = 1.0;
  }

  function enhance(visual, def, isPlayer) {
    if (!visual || !visual.flames || !visual.flames.length || visual.nitroEnhanced) return;
    visual.nitroEnhanced = true;
    if (!flameGeo) {
      flameGeo = new THREE.ConeGeometry(0.145, 1.85, 14, 6, true);
      flameGeo.translate(0, 0.925, 0);
      flameCoreGeo = new THREE.ConeGeometry(0.082, 1.28, 12, 4, true);
      flameCoreGeo.translate(0, 0.64, 0);
    }
    if (!visual.ownedMats) visual.ownedMats = [];
    const outerMat = makeFlameShader(false);
    const coreMat = makeFlameShader(true);
    const spriteMat = new THREE.SpriteMaterial({
      map: exhaustGlowTex(), color: 0x70e2ff, transparent: true, opacity: 0.92,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false
    });
    visual.ownedMats.push(outerMat, coreMat, spriteMat);
    visual._nitroMats = [outerMat, coreMat];
    visual._nitroSpriteMat = spriteMat;
    visual._nitroIgnite = 0;
    visual._backfire = 0;
    visual._nitroPalette = COLOR_MAP.cyan;

    let avgZ = 0, avgY = 0;
    for (const fg of visual.flames) {
      while (fg.children.length) fg.remove(fg.children[0]);
      const outer = new THREE.Mesh(flameGeo, outerMat);
      outer.rotation.x = Math.PI / 2;
      outer.userData.fx = true; outer.userData.noBatch = true;
      const core = new THREE.Mesh(flameCoreGeo, coreMat);
      core.rotation.x = Math.PI / 2;
      core.userData.fx = true; core.userData.noBatch = true;
      const glow = new THREE.Sprite(spriteMat);
      glow.scale.set(0.68, 0.68, 1);
      glow.position.set(0, 0, 0.08);
      glow.userData.fx = true; glow.userData.noBatch = true;
      fg.add(outer, core, glow);
      fg.visible = false;
      avgZ += fg.position.z;
      avgY += fg.position.y;
    }
    avgZ /= visual.flames.length;
    avgY /= visual.flames.length;

    if (isPlayer) {
      const nl = new THREE.PointLight(0x3ec6ff, 0, 22, 1.55);
      nl.position.set(0, Math.max(0.55, avgY + 0.15), avgZ + 0.85);
      nl.userData.fx = true;
      visual.body.add(nl);
      visual.nitroLight = nl;
    }

    const prevLights = visual.updateLights;
    visual.updateLights = function (brakeOn, boost, car) {
      if (prevLights) prevLights(brakeOn, boost, car);
      const t = performance.now() * 0.001;
      const active = !!boost && (!car || car.throttle > 0);
      if (active && !visual._wasNitroGlow) visual._nitroIgnite = 1.0;
      visual._wasNitroGlow = active;
      visual._nitroIgnite = Math.max(0, visual._nitroIgnite - 0.08);
      visual._backfire = Math.max(0, (visual._backfire || 0) - 0.12);
      const bf = visual._backfire > 0.05;
      const pal = visual._nitroPalette || COLOR_MAP.cyan;

      const showFlame = active || bf;
      const power = active ? (0.95 + Math.random() * 0.15) : (bf ? visual._backfire * 1.15 : 0);
      const ignite = active ? visual._nitroIgnite : (bf ? 0.98 : 0);
      const pulse = showFlame ? (0.95 + Math.sin(t * 48) * 0.12) : 0;

      for (const m of visual._nitroMats) {
        m.uniforms.uTime.value = t;
        m.uniforms.uPower.value = power;
        m.uniforms.uIgnite.value = ignite;
      }
      if (visual._nitroSpriteMat) {
        visual._nitroSpriteMat.opacity = showFlame ? (active ? 0.85 + Math.random() * 0.15 : visual._backfire) : 0;
        visual._nitroSpriteMat.color.setHex(ignite > 0.35 ? 0xffa858 : pal.light);
      }
      if (visual.nitroLight) {
        visual.nitroLight.intensity = showFlame ? (active ? 24 + visual._nitroIgnite * 18 : visual._backfire * 28) * pulse : 0;
        visual.nitroLight.color.setHex(ignite > 0.35 ? 0xff8c38 : pal.light);
      }
    };
  }

  const base = NR.createCar;
  NR.createCar = function (def, isPlayer) {
    const v = base(def, isPlayer);
    try { enhance(v, def, isPlayer); } catch (e) { console.warn('Nitro efekti eklenemedi', e); }
    return v;
  };
  NR.nitroFx = { enhance: enhance, setColor: setNitroColor, triggerBackfire: triggerBackfire, colors: COLOR_MAP };
})();
