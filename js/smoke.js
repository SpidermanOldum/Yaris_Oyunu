/* NİTRO ROTASI — tek çizim çağrılı havuzlanmış lastik dumanı / toz (yumuşak zemin kesişimi, prosedürel gürültü) */
(function () {
  'use strict';
  const MAX = 192;
  let uSteps = { value: 8 };
  // Eski hacimsel sisteme API uyumu: kalite ayarı adım sayısını değiştirir; parçacık bütçesini ölçekler
  NR.setSmokeSteps = function (n) { uSteps.value = Math.max(4, Math.min(16, n | 0)); };

  const VERT = `
    attribute vec3 iPos;
    attribute vec4 iData;   // x: boyut, y: alfa, z: tohum, w: zemin yüksekliği
    attribute float iMode;  // 0: beyaz duman, 1: koyu duman, 2: toz
    varying vec2 vUv;
    varying float vAlpha, vSeed, vGround, vDepth, vMode;
    varying vec3 vWorld;
    void main() {
      vUv = uv; vAlpha = iData.y; vSeed = iData.z; vGround = iData.w; vMode = iMode;
      vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
      vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      float a = iData.z * 6.2831853 + iPos.x * 0.37 + iPos.z * 0.23;
      float ca = cos(a), sa = sin(a);
      vec2 q = vec2(position.x * ca - position.y * sa, position.x * sa + position.y * ca);
      vec3 wp = iPos + (right * q.x + up * q.y) * iData.x;
      vWorld = wp;
      vec4 mv = viewMatrix * vec4(wp, 1.0);
      vDepth = -mv.z;
      gl_Position = projectionMatrix * mv;
    }`;
  const FRAG = `
    precision highp float;
    uniform float uTime;
    uniform vec3 uSmokeTint;
    varying vec2 vUv;
    varying float vAlpha, vSeed, vGround, vDepth, vMode;
    varying vec3 vWorld;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    void main() {
      vec2 p = vUv * 2.0 - 1.0;
      float r = length(p);
      if (r > 1.0) discard;
      vec2 sp = p * 1.85 + vec2(vSeed * 9.1, vSeed * 4.7);
      float drift = uTime * 0.35;
      float n = noise(sp + drift) * 0.55 + noise(sp * 2.3 - drift * 0.6 + vSeed) * 0.3 + noise(sp * 4.9) * 0.15;
      float shape = smoothstep(1.0, 0.22, r + (n - 0.5) * 0.6);
      float soft = smoothstep(vGround + 0.04, vGround + 0.95, vWorld.y);
      float nearFade = smoothstep(0.45, 2.0, vDepth);
      float a = shape * vAlpha * soft * nearFade;
      if (a < 0.004) discard;
      vec3 base = uSmokeTint;
      if (vMode > 0.5 && vMode < 1.5) base *= vec3(0.52, 0.53, 0.58);
      else if (vMode >= 1.5) base *= vec3(0.98, 0.78, 0.52);
      vec3 col = base * (0.80 + n * 0.42);
      gl_FragColor = vec4(col, a);
    }`;

  function build(scene) {
    const base = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.attributes.position);
    geo.setAttribute('uv', base.attributes.uv);
    const aPos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const aData = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const aMode = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', aPos); geo.setAttribute('iData', aData); geo.setAttribute('iMode', aMode);
    geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: true,
      uniforms: { uTime: { value: 0 }, uSmokeTint: { value: new THREE.Color(0.72, 0.74, 0.78) } }
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.renderOrder = 21; mesh.visible = false;
    scene.add(mesh);
    const list = [];
    for (let i = 0; i < MAX; i++) list.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size0: 1, size1: 2, alpha: 0, ground: 0, mode: 0, seed: 0 });
    return { mesh: mesh, geo: geo, aPos: aPos, aData: aData, aMode: aMode, list: list, next: 0, active: false, n: 0 };
  }

  const P = NR.Effects.prototype, oldUpdate = P.update;
  P.tireSmoke = function (x, z, vx, vz, strength, dark, groundY, mode) {
    const v = this.volume || (this.volume = build(this.smoke.points.parent));
    const rnd = Math.random;
    const p = v.list[v.next++ % MAX];
    p.life = p.max = 1.05 + rnd() * 0.55;
    p.x = x + (rnd() - 0.5) * 0.35; p.z = z + (rnd() - 0.5) * 0.35;
    p.ground = groundY || 0;
    p.y = p.ground + 0.24 + rnd() * 0.2;
    p.vx = vx * 0.16 + (rnd() - 0.5) * 1.15;
    p.vy = 0.42 + rnd() * 0.85;
    p.vz = vz * 0.16 + (rnd() - 0.5) * 1.15;
    p.size0 = 0.75; p.size1 = 2.7 + strength * 1.25 + rnd() * 0.4;
    p.alpha = Math.min(0.9, 0.4 + strength * 0.42);
    p.mode = mode === 2 ? 2 : (dark ? 1 : 0);
    p.seed = rnd();
  };
  P.update = function (dt, camera, renderer) {
    oldUpdate.call(this, dt, camera, renderer);
    const v = this.volume;
    if (!v) return;
    let n = 0, anyAlive = false;
    const pos = v.aPos.array, dat = v.aData.array, mod = v.aMode.array;
    const day = NR.daylight === undefined ? 1 : NR.daylight, night = NR.nightFactor === undefined ? 0 : NR.nightFactor;
    const tint = v.mesh.material.uniforms.uSmokeTint.value;
    tint.setRGB(0.74, 0.75, 0.79).lerp(v._night || (v._night = new THREE.Color(0.10, 0.13, 0.20)), night);
    tint.multiplyScalar(0.35 + 0.65 * day);
    v.mesh.material.uniforms.uTime.value = performance.now() * 0.001;
    for (const p of v.list) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) continue;
      anyAlive = true;
      const age = 1 - p.life / p.max;
      const drag = Math.exp(-1.6 * dt);
      p.vx *= drag; p.vz *= drag; p.vy *= Math.exp(-0.9 * dt);
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const size = p.size0 + (p.size1 - p.size0) * age;
      const alpha = p.alpha * Math.min(1, age * 7) * (1 - age) * (1 - age * 0.35);
      const k = n++;
      pos[k * 3] = p.x; pos[k * 3 + 1] = p.y; pos[k * 3 + 2] = p.z;
      dat[k * 4] = size; dat[k * 4 + 1] = alpha; dat[k * 4 + 2] = p.seed; dat[k * 4 + 3] = p.ground;
      mod[k] = p.mode;
    }
    v.geo.instanceCount = n;
    v.mesh.visible = n > 0;
    if (n > 0 || v.active) {
      v.aPos.needsUpdate = true; v.aData.needsUpdate = true; v.aMode.needsUpdate = true;
    }
    v.active = n > 0;
  };
})();
