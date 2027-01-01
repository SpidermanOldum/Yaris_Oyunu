/* NİTRO ROTASI — GPU parçacık sistemi: lastik dumanı, kıvılcım ve nitro izleri */
(function () {
  'use strict';

  class ParticlePool {
    constructor(scene, capacity, texture, blending) {
      this.cap = capacity;
      this.free = []; this.recycle = 0;
      this.live = [];
      this.active = 0;
      this.parts = [];
      for (let i = 0; i < capacity; i++) {
        this.free.push(capacity - 1 - i);
        this.parts.push({
          life: 0, maxLife: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
          size0: 1, size1: 1, alpha: 1, r: 1, g: 1, b: 1, gravity: 0, drag: 0, bounce: false
        });
      }
      this.aPos = new Float32Array(capacity * 3);
      this.aCol = new Float32Array(capacity * 3);
      this.aSize = new Float32Array(capacity);
      this.aAlpha = new Float32Array(capacity);

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(this.aPos, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('aColor', new THREE.BufferAttribute(this.aCol, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('aSize', new THREE.BufferAttribute(this.aSize, 1).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.aAlpha, 1).setUsage(THREE.DynamicDrawUsage));
      geo.setDrawRange(0, 0);
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
      this.geo = geo;

      this.mat = new THREE.ShaderMaterial({
        uniforms: {
          uTex: { value: texture },
          uScale: { value: 800 }
        },
        vertexShader: [
          'attribute float aSize;',
          'attribute float aAlpha;',
          'attribute vec3 aColor;',
          'uniform float uScale;',
          'varying float vAlpha;',
          'varying vec3 vColor;',
          'void main() {',
          '  vAlpha = aAlpha;',
          '  vColor = aColor;',
          '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
          '  gl_PointSize = aSize * uScale / max(0.15, -mv.z);',
          '  gl_Position = projectionMatrix * mv;',
          '}'
        ].join('\n'),
        fragmentShader: [
          'precision mediump float;',
          'uniform sampler2D uTex;',
          'varying float vAlpha;',
          'varying vec3 vColor;',
          'void main() {',
          '  vec4 t = texture2D(uTex, gl_PointCoord);',
          '  float a = t.a * vAlpha;',
          '  if (a < 0.003) discard;',
          '  gl_FragColor = vec4(vColor, a);',
          '}'
        ].join('\n'),
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: blending
      });

      this.points = new THREE.Points(geo, this.mat);
      this.points.frustumCulled = false;
      this.points.renderOrder = 20;
      scene.add(this.points);
    }

    spawn(o) {
      // Boş parçacığı sabit zamanda al. Havuz doluysa bir etkin yuvayı yeniden kullan.
      let index;
      if (this.free.length) {
        index = this.free.pop();
        this.live.push(index);
      } else {
        index = this.live[this.recycle++ % this.live.length];
      }
      const p = this.parts[index];
      p.life = p.maxLife = o.life;
      p.x = o.x; p.y = o.y; p.z = o.z;
      p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0;
      p.size0 = o.size0 === undefined ? 1 : o.size0;
      p.size1 = o.size1 === undefined ? p.size0 : o.size1;
      p.alpha = o.alpha === undefined ? 1 : o.alpha;
      p.r = o.r; p.g = o.g; p.b = o.b;
      p.gravity = o.gravity || 0;
      p.drag = o.drag || 0;
      p.bounce = !!o.bounce;
    }

    update(dt) {
      if (!this.live.length && !this.active) return;
      const parts = this.parts;
      let n = 0;
      for (let i = 0; i < this.live.length;) {
        const index = this.live[i], p = parts[index];
        p.life -= dt;
        if (p.life <= 0) {
          p.life = 0; this.free.push(index);
          this.live[i] = this.live[this.live.length - 1]; this.live.pop();
          continue;
        }
        i++;
        const d = Math.exp(-p.drag * dt);
        p.vx *= d; p.vy *= d; p.vz *= d;
        p.vy -= p.gravity * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.bounce && p.y < 0.04) { p.y = 0.04; p.vy = Math.abs(p.vy) * 0.3; p.vx *= 0.7; p.vz *= 0.7; }
        const t = p.life / p.maxLife;       // 1 -> 0
        const age = 1 - t;
        this.aPos[n * 3] = p.x; this.aPos[n * 3 + 1] = p.y; this.aPos[n * 3 + 2] = p.z;
        this.aCol[n * 3] = p.r; this.aCol[n * 3 + 1] = p.g; this.aCol[n * 3 + 2] = p.b;
        this.aSize[n] = p.size0 + (p.size1 - p.size0) * age;
        let a = p.alpha * Math.pow(t, 0.8);
        if (age < 0.08) a *= age / 0.08;
        this.aAlpha[n] = a;
        n++;
      }
      this.active = n;
      this.geo.setDrawRange(0, n);
      if (n) {
        for (const name of ['position', 'aColor', 'aSize', 'aAlpha']) {
          const attr = this.geo.attributes[name];
          attr.clearUpdateRanges();
          attr.addUpdateRange(0, n * attr.itemSize);
          attr.needsUpdate = true;
        }
      }
    }
  }

  class Effects {
    constructor(scene) {
      const tex = NR.Tex.softCircle();
      this.smoke = new ParticlePool(scene, 360, tex, THREE.NormalBlending);
      this.spark = new ParticlePool(scene, 320, tex, THREE.AdditiveBlending);
    }

    update(dt, camera, renderer) {
      const h = renderer.domElement.height;
      const scale = h / (2 * Math.tan((camera.fov * Math.PI) / 360));
      this.smoke.mat.uniforms.uScale.value = scale;
      this.spark.mat.uniforms.uScale.value = scale;
      this.smoke.update(dt);
      this.spark.update(dt);
    }

    // Lastik dumanı
    tireSmoke(x, z, vx, vz, strength, dark, groundY) {
      const rnd = Math.random;
      const g = dark ? 0.5 : 0.78;
      this.smoke.spawn({
        x: x + (rnd() - 0.5) * 0.4, y: (groundY || 0) + 0.18 + rnd() * 0.15, z: z + (rnd() - 0.5) * 0.4,
        vx: vx * 0.16 + (rnd() - 0.5) * 1.2,
        vy: 0.5 + rnd() * 1.1,
        vz: vz * 0.16 + (rnd() - 0.5) * 1.2,
        size0: 0.4 + rnd() * 0.25,
        size1: 1.7 + rnd() * (0.8 + strength * 0.5),
        life: 0.55 + rnd() * 0.5,
        alpha: 0.22 + strength * 0.16,
        r: g, g: g * 0.985, b: g * 0.97 + 0.01,
        gravity: -0.55, drag: 1.5
      });
    }

    // Çarpışma kıvılcımları
    sparks(x, y, z, nx, nz, count, strength, color) {
      const rnd = Math.random;
      const r = color ? color[0] : 1.0, g = color ? color[1] : 0.62, b = color ? color[2] : 0.22;
      for (let i = 0; i < count; i++) {
        const sp = (2.5 + rnd() * 7) * (0.5 + strength * 0.06);
        const tx = -nz, tz = nx;
        const dirT = (rnd() - 0.5) * 2;
        this.spark.spawn({
          x: x + (rnd() - 0.5) * 0.7, y: y + rnd() * 0.35, z: z + (rnd() - 0.5) * 0.7,
          vx: nx * sp * (0.3 + rnd() * 0.7) + tx * sp * dirT,
          vy: 1.2 + rnd() * 4.2,
          vz: nz * sp * (0.3 + rnd() * 0.7) + tz * sp * dirT,
          size0: 0.13 + rnd() * 0.17, size1: 0.02,
          life: 0.22 + rnd() * 0.38,
          alpha: 1, r: r, g: g * (0.8 + rnd() * 0.3), b: b,
          gravity: 15.0, drag: 0.9, bounce: true
        });
      }
    }

    // Nitro egzoz plazma ve kıvılcım izleri
    nitroTrail(x, y, z, vx, vz) {
      const rnd = Math.random;
      for (let i = 0; i < 3; i++) {
        const hot = i === 0;
        this.spark.spawn({
          x: x + (rnd() - 0.5) * 0.16, y: y + (rnd() - 0.5) * 0.12, z: z + (rnd() - 0.5) * 0.16,
          vx: vx * 0.38 + (rnd() - 0.5) * 1.4,
          vy: 0.15 + rnd() * 0.85,
          vz: vz * 0.38 + (rnd() - 0.5) * 1.4,
          size0: hot ? 0.34 + rnd() * 0.18 : 0.22 + rnd() * 0.22,
          size1: hot ? 0.04 : 0.06,
          life: hot ? 0.14 + rnd() * 0.12 : 0.20 + rnd() * 0.22,
          alpha: hot ? 1.0 : 0.78,
          r: hot ? 0.75 : 0.22 + rnd() * 0.25,
          g: hot ? 0.96 : 0.58 + rnd() * 0.28,
          b: 1.0,
          gravity: -0.6, drag: 1.3
        });
      }
    }

    // Parıltı / kıvılcım patlaması (ör. bitiş)
    confettiBurst(x, y, z) {
      const rnd = Math.random;
      const cols = [[1, 0.3, 0.3], [1, 0.8, 0.25], [0.35, 0.8, 1], [0.5, 1, 0.55], [0.8, 0.5, 1]];
      for (let i = 0; i < 80; i++) {
        const c = cols[(rnd() * cols.length) | 0];
        const a = rnd() * Math.PI * 2, sp = 3 + rnd() * 7;
        this.spark.spawn({
          x: x, y: y + 1.2, z: z,
          vx: Math.cos(a) * sp, vy: 3 + rnd() * 7, vz: Math.sin(a) * sp,
          size0: 0.22 + rnd() * 0.2, size1: 0.08,
          life: 0.9 + rnd() * 1.1, alpha: 1,
          r: c[0], g: c[1], b: c[2], gravity: 7.5, drag: 0.6
        });
      }
    }
  }

  NR.Effects = Effects;
})();

