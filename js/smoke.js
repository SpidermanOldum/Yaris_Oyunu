/* NİTRO ROTASI — hacimli (ray-march) lastik dumanı. Effects.tireSmoke'un yerine geçer. */
(function () {
  'use strict';
  const COUNT = 40, STEPS = 14;   // STEPS: gölgelendiricinin üst sınırı; gerçek adım sayısı uSteps ile ayarlanır
  const uSteps = { value: STEPS };
  NR.setSmokeSteps = function (n) { uSteps.value = Math.max(4, Math.min(STEPS, n | 0)); };

  const VERT = `
    varying vec3 vLocal; varying vec3 vCam;
    void main() {
      vLocal = position;
      vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`;
  const FRAG = `
    uniform float uAlpha, uSeed, uAge, uY, uSize, uSteps;
    uniform vec3 uColor;
    varying vec3 vLocal; varying vec3 vCam;
    float hash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float noise(vec3 p) {
      vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
    }
    float density(vec3 p) {
      float shape = 1.0 - length(p) * 2.0;                       // küre
      if (shape <= 0.0) return 0.0;
      vec3 q = p * 5.0 + uSeed - vec3(0.0, uAge * 1.6, 0.0);     // yukarı kıvrılan gürültü
      float n = noise(q) * 0.65 + noise(q * 2.3) * 0.35;
      float ground = smoothstep(0.0, 0.25, uY + p.y * uSize);    // zeminde yumuşak kesiş
      return max(0.0, shape * 1.6 + n * 1.5 - 1.05) * ground;
    }
    void main() {
      vec3 rd = normalize(vLocal - vCam);
      float b = dot(vCam, rd), disc = b * b - dot(vCam, vCam) + 0.25;
      if (disc <= 0.0) discard;
      float t = max(-b - sqrt(disc), 0.0), t1 = -b + sqrt(disc);
      float ds = (t1 - t) / max(uSteps, 1.0);
      t += ds * hash(vec3(gl_FragCoord.xy, uSeed));              // bantlaşmayı kır
      float trans = 1.0, light = 0.0;
      for (int i = 0; i < ${STEPS}; i++) {
        if (float(i) >= uSteps) break;
        vec3 p = vCam + rd * t;
        float d = density(p);
        if (d > 0.001) {
          float lit = clamp(0.75 + (d - density(p + vec3(0.08, 0.14, 0.05))) * 1.4, 0.35, 1.25); // öz gölge
          float a = 1.0 - exp(-d * ds * 7.0);
          light += trans * a * lit;
          trans *= 1.0 - a;
        }
        t += ds;
      }
      float alpha = 1.0 - trans;
      if (alpha < 0.01) discard;
      gl_FragColor = vec4(uColor * light / alpha, alpha * uAlpha);
    }`;

  function build(scene) {
    const geo = new THREE.BoxGeometry(1, 1, 1), list = [];
    for (let i = 0; i < COUNT; i++) {
      const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
        uniforms: { uAlpha: { value: 0 }, uSeed: { value: i * 7.13 }, uAge: { value: 0 }, uY: { value: 0 },
          uSize: { value: 1 }, uColor: { value: new THREE.Color() }, uSteps: uSteps } });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false; m.renderOrder = 21;
      scene.add(m);
      list.push({ m: m, life: 0, max: 1, vx: 0, vz: 0, alpha: 1, size0: 1, size1: 3 });
    }
    return { list: list, next: 0, skip: 0 };
  }

  const P = NR.Effects.prototype, oldUpdate = P.update;
  P.tireSmoke = function (x, z, vx, vz, strength, dark, groundY) {
    const v = this.volume || (this.volume = build(this.smoke.points.parent));
    if (v.skip++ % 2) return;
    const p = v.list[v.next++ % COUNT];
    p.life = p.max = 1.1 + Math.random() * 0.6;
    p.vx = vx * 0.18 + (Math.random() - 0.5) * 1.2;
    p.vz = vz * 0.18 + (Math.random() - 0.5) * 1.2;
    p.alpha = Math.min(0.85, 0.4 + strength * 0.45);
    p.size0 = 0.9; p.size1 = 2.6 + strength * 1.2;
    p.m.position.set(x, (groundY || 0) + 0.45, z);
    p.m.material.uniforms.uColor.value.setScalar(dark ? 0.42 : 0.68);
  };
  P.update = function (dt, camera, renderer) {
    oldUpdate.call(this, dt, camera, renderer);
    if (!this.volume) return;
    for (const p of this.volume.list) {
      p.life -= dt;
      p.m.visible = p.life > 0;
      if (!p.m.visible) continue;
      const age = 1 - p.life / p.max, size = p.size0 + (p.size1 - p.size0) * age, u = p.m.material.uniforms;
      const drag = Math.exp(-1.8 * dt);
      p.vx *= drag; p.vz *= drag;
      p.m.position.x += p.vx * dt; p.m.position.z += p.vz * dt; p.m.position.y += 0.6 * dt;
      p.m.scale.setScalar(size);
      u.uSize.value = size; u.uY.value = p.m.position.y; u.uAge.value = age;
      u.uAlpha.value = p.alpha * Math.min(1, age * 8) * (1 - age);
    }
  };
})();
