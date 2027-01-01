/* NİTRO ROTASI — pist geometrisi ve prosedürel ortam */
(function () {
  'use strict';
  const U = NR.U;

  class Track {
    constructor(scene, renderer, config) {
      this.scene = scene;
      this.renderer = renderer;
      this.cfg = config || NR.CFG.track;
      this.halfWidth = this.cfg.width / 2;
      this.N = this.cfg.samples;
      this.limitLat = this.halfWidth + this.cfg.wallOffset - NR.CFG.physics.carHalfWidth;
      this.gantry = null;
      this.lightMats = [];
      this.clouds = [];
      this.sky = null;

      this._buildSamples();
      this._buildLights();
      this._buildSky();
      this._buildRoad();
      this._buildCurbs();
      if (this.cfg.theme === 'terrain') NR.buildTerrainRails(this);
      else this._buildWalls();
      this._buildStartLine();
      if (this.cfg.theme === 'circuit') this._buildGantry();
      else NR.buildThemeGantry(this);
      if (this.cfg.theme === 'circuit') this._buildGrandstands();
      if (this.cfg.theme === 'circuit') this._buildBillboards();
      if (this.cfg.theme === 'city') NR.buildCity(this);
      else if (this.cfg.theme === 'terrain') NR.buildTerrain(this);
      else {
        this._buildGround();
        NR.buildGrass(this);
        this._buildTrees();
        this._buildProps();
      }
      if (this.cfg.theme !== 'city') NR.buildRidges(this);
      this._buildClouds();
      NR.addWorldDetails(this);
    }

    /* ================= Merkez çizgi örnekleri ================= */
    _buildSamples() {
      const N = this.N;
      const pts = this.cfg.controlPoints.map(function (p) { return new THREE.Vector3(p[0], 0, p[1]); });
      const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
      curve.arcLengthDivisions = 4000;
      this.curve = curve;
      this.L = curve.getLength();
      this.segLen = this.L / N;

      this.px = new Float32Array(N);
      this.pz = new Float32Array(N);
      this.tx = new Float32Array(N);
      this.tz = new Float32Array(N);
      this.yaw = new Float32Array(N);
      this.rawCurv = new Float32Array(N);
      this.curvature = new Float32Array(N);   // sağa dönüş pozitif
      this.racingLine = new Float32Array(N);  // ideal yanal konum (m)

      for (let i = 0; i < N; i++) {
        const t = i / N;
        const p = curve.getPointAt(t);
        const tan = curve.getTangentAt(t);
        let dx = tan.x, dz = tan.z;
        const len = Math.hypot(dx, dz) || 1;
        dx /= len; dz /= len;
        this.px[i] = p.x;
        this.pz[i] = p.z;
        this.tx[i] = dx;
        this.tz[i] = dz;
        this.yaw[i] = Math.atan2(-dx, -dz);
      }
      for (let i = 0; i < N; i++) {
        const a = this.yaw[(i - 1 + N) % N], b = this.yaw[(i + 1) % N];
        this.rawCurv[i] = -U.wrapAngle(b - a) / (2 * this.segLen);
      }
      const smooth = new Float32Array(N);
      const WIN = 9;
      for (let i = 0; i < N; i++) {
        let s = 0;
        for (let k = -WIN; k <= WIN; k++) s += this.rawCurv[(i + k + N) % N];
        smooth[i] = s / (2 * WIN + 1);
      }
      this.curvature.set(smooth);

      // İdeal çizgi: virajın içine doğru yumuşak kayma
      const rawLine = new Float32Array(N);
      for (let i = 0; i < N; i++) rawLine[i] = U.clamp(smooth[i] * 185, -4.3, 4.3);
      const WIN2 = 12;
      for (let i = 0; i < N; i++) {
        let s = 0;
        for (let k = -WIN2; k <= WIN2; k++) s += rawLine[(i + k + N) % N];
        this.racingLine[i] = s / (2 * WIN2 + 1);
      }

      // Başlangıç çizgisi
      const sp = this.cfg.startLinePoint;
      let best = Infinity, bi = 0;
      for (let i = 0; i < N; i++) {
        const d = (this.px[i] - sp[0]) * (this.px[i] - sp[0]) + (this.pz[i] - sp[1]) * (this.pz[i] - sp[1]);
        if (d < best) { best = d; bi = i; }
      }
      this.startIdx = bi;
      this.sLine = bi * this.segLen;
      this.py = new Float32Array(N);
      if (this.cfg.elevation) {
        const jumps = this.cfg.jumps || [];
        for (let i = 0; i < N; i++) {
          const u = ((i - bi + N) % N) / N;
          let y = 6 * (1 - Math.cos(4 * Math.PI * u)) + 3.5 * (1 - Math.cos(10 * Math.PI * u));
          const s = ((i - bi + N) % N) * this.segLen;
          for (let j = 0; j < jumps.length; j++) {
            const jp = jumps[j], d = s - jp.at;
            if (d >= 0 && d <= jp.rise) y += jp.h * (d / jp.rise);
            else if (d > jp.rise && d <= jp.rise + jp.fall) y += jp.h * (1 - (d - jp.rise) / jp.fall);
          }
          this.py[i] = y;
        }
      }
    }

    /* ================= Sorgular ================= */
    heightAt(s) {
      const f = U.wrap(s, 0, this.L) / this.segLen;
      const i = Math.floor(f) % this.N, a = f - Math.floor(f);
      return this.py[i] + (this.py[(i + 1) % this.N] - this.py[i]) * a;
    }

    gradeAt(s) {
      return (this.heightAt(s + 1) - this.heightAt(s - 1)) / 2;
    }

    nearestSurface(x, z) {
      let best = Infinity, index = 0;
      for (let i = 0; i < this.N; i += 3) {
        const dx = x - this.px[i], dz = z - this.pz[i], d = dx * dx + dz * dz;
        if (d < best) { best = d; index = i; }
      }
      return { dist2: best, y: this.py[index], index: index };
    }

    worldAt(s, lat, out) {
      s = U.wrap(s, 0, this.L);
      const f = s / this.segLen;
      const N = this.N;
      let i0 = Math.floor(f);
      const a = f - i0;
      i0 = ((i0 % N) + N) % N;
      const i1 = (i0 + 1) % N;
      const px = this.px[i0] + (this.px[i1] - this.px[i0]) * a;
      const pz = this.pz[i0] + (this.pz[i1] - this.pz[i0]) * a;
      let tx = this.tx[i0] + (this.tx[i1] - this.tx[i0]) * a;
      let tz = this.tz[i0] + (this.tz[i1] - this.tz[i0]) * a;
      const l = Math.hypot(tx, tz) || 1;
      tx /= l; tz /= l;
      const rx = -tz, rz = tx;
      const o = out || {};
      o.x = px + rx * lat; o.y = this.heightAt(s); o.z = pz + rz * lat;
      o.yaw = Math.atan2(-tx, -tz);
      o.tx = tx; o.tz = tz; o.rx = rx; o.rz = rz;
      return o;
    }

    project(x, z, hint, out) {
      const N = this.N;
      let best = Infinity, bi = 0;
      for (let k = -50; k <= 50; k++) {
        const i = ((hint + k) % N + N) % N;
        const dx = x - this.px[i], dz = z - this.pz[i];
        const d = dx * dx + dz * dz;
        if (d < best) { best = d; bi = i; }
      }
      const dx = x - this.px[bi], dz = z - this.pz[bi];
      const tx = this.tx[bi], tz = this.tz[bi];
      const rx = -tz, rz = tx;
      const along = dx * tx + dz * tz;
      const lat = dx * rx + dz * rz;
      let s = bi * this.segLen + along;
      s = U.wrap(s, 0, this.L);
      const o = out || {};
      o.idx = bi; o.s = s; o.lat = lat; o.tx = tx; o.tz = tz; o.rx = rx; o.rz = rz; o.dist = Math.sqrt(best);
      return o;
    }

    nearestFull(x, z) {
      const N = this.N;
      let best = Infinity, bi = 0;
      for (let i = 0; i < N; i++) {
        const dx = x - this.px[i], dz = z - this.pz[i];
        const d = dx * dx + dz * dz;
        if (d < best) { best = d; bi = i; }
      }
      return this.project(x, z, bi);
    }

    distToCenterSq(x, z) {
      let best = Infinity;
      const N = this.N;
      for (let i = 0; i < N; i += 2) {
        const dx = x - this.px[i], dz = z - this.pz[i];
        const d = dx * dx + dz * dz;
        if (d < best) best = d;
      }
      return best;
    }

    /* ================= Işıklar ================= */
    _buildLights() {
      const scene = this.scene;
      const city = this.cfg.theme === 'city', terrain = this.cfg.theme === 'terrain';
      const hemi = new THREE.HemisphereLight(city ? 0xb7d9ff : terrain ? 0xffe4be : 0xffd5b8, city ? 0x46566f : 0x3b3d63, city ? 1.65 : 1.15);
      scene.add(hemi);
      const amb = new THREE.AmbientLight(0x8f9bd0, 0.22);
      scene.add(amb);

      const sun = new THREE.DirectionalLight(city ? 0xffe1bc : terrain ? 0xffda9e : 0xffcf9e, 2.9);
      sun.castShadow = true;
      const shadowRes = NR.shadowSize || 2048;
      sun.shadow.mapSize.set(shadowRes, shadowRes);
      const d = 90;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.camera.near = 1;
      sun.shadow.camera.far = 460;
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.035;
      scene.add(sun);
      scene.add(sun.target);
      this.sun = sun;
      this.sunDir = new THREE.Vector3(-0.5, 0.62, -0.6).normalize();

      scene.fog = new THREE.Fog(city ? 0xa7bad2 : terrain ? 0xd9aa81 : 0xf0a07c, 210, 1500);
    }

    updateSun(focusX, focusZ) {
      const s = this.sun;
      s.position.set(focusX + this.sunDir.x * 190, this.sunDir.y * 190, focusZ + this.sunDir.z * 190);
      s.target.position.set(focusX, 0, focusZ);
      s.target.updateMatrixWorld();
    }

    /* ================= Gökyüzü kubbesi (gün batımı shader'ı) ================= */
    _buildSky() {
      const mat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uSunDir: { value: new THREE.Vector3(-0.52, 0.10, -0.85).normalize() }
        },
        vertexShader: [
          'varying vec3 vDir;',
          'void main() {',
          '  vDir = normalize(position);',
          '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
          '}'
        ].join('\n'),
        fragmentShader: [
          'precision highp float;',
          'varying vec3 vDir;',
          'uniform vec3 uSunDir;',
          'void main() {',
          '  vec3 d = normalize(vDir);',
          '  float h = d.y;',
          '  vec3 cHorizon = vec3(1.00, 0.69, 0.42);',
          '  vec3 cLow     = vec3(1.00, 0.55, 0.46);',
          '  vec3 cMid     = vec3(0.69, 0.35, 0.55);',
          '  vec3 cHigh    = vec3(0.27, 0.22, 0.52);',
          '  vec3 cTop     = vec3(0.06, 0.09, 0.27);',
          '  vec3 col = mix(cHorizon, cLow, smoothstep(0.0, 0.07, h));',
          '  col = mix(col, cMid, smoothstep(0.055, 0.21, h));',
          '  col = mix(col, cHigh, smoothstep(0.2, 0.43, h));',
          '  col = mix(col, cTop, smoothstep(0.4, 0.88, h));',
          '  if (h < 0.0) { col = mix(cHorizon, vec3(0.22, 0.14, 0.22), smoothstep(0.0, -0.18, h)); }',
          '  vec3 sd = normalize(uSunDir);',
          '  float s = max(dot(d, sd), 0.0);',
          '  col += vec3(1.0, 0.58, 0.30) * pow(s, 7.0) * 0.32;',
          '  col += vec3(1.0, 0.78, 0.50) * pow(s, 60.0) * 0.55;',
          '  float disc = smoothstep(0.99955, 0.99982, s);',
          '  col = mix(col, vec3(1.0, 0.94, 0.78), disc);',
          '  gl_FragColor = vec4(col, 1.0);',
          '}'
        ].join('\n')
      });
      if (this.cfg.theme === 'city') {
        mat.fragmentShader = mat.fragmentShader
          .replace('vec3(1.00, 0.69, 0.42)', 'vec3(0.76, 0.80, 0.86)')
          .replace('vec3(1.00, 0.55, 0.46)', 'vec3(0.57, 0.69, 0.83)')
          .replace('vec3(0.69, 0.35, 0.55)', 'vec3(0.30, 0.50, 0.76)')
          .replace('vec3(0.27, 0.22, 0.52)', 'vec3(0.13, 0.29, 0.58)');
      } else if (this.cfg.theme === 'terrain') {
        mat.fragmentShader = mat.fragmentShader
          .replace('vec3(1.00, 0.69, 0.42)', 'vec3(0.83, 0.78, 0.66)')
          .replace('vec3(1.00, 0.55, 0.46)', 'vec3(0.72, 0.77, 0.82)')
          .replace('vec3(0.69, 0.35, 0.55)', 'vec3(0.42, 0.62, 0.78)')
          .replace('vec3(0.27, 0.22, 0.52)', 'vec3(0.18, 0.39, 0.66)')
          .replace('vec3(0.06, 0.09, 0.27)', 'vec3(0.07, 0.20, 0.43)');
      }
      mat.fragmentShader = mat.fragmentShader.replace('varying vec3 vDir;', `
        varying vec3 vDir;
        float cloudHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float cloudNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f*f*(3.0-2.0*f);
          return mix(mix(cloudHash(i), cloudHash(i+vec2(1.0,0.0)), f.x),
                     mix(cloudHash(i+vec2(0.0,1.0)), cloudHash(i+vec2(1.0)), f.x), f.y);
        }
        float cloudFbm(vec2 p) {
          float n = 0.0, a = 0.5;
          for(int i=0; i<4; i++) { n += a*cloudNoise(p); p = p*2.03+vec2(5.2,1.3); a *= 0.5; }
          return n;
        }`);
      mat.fragmentShader = mat.fragmentShader.replace('gl_FragColor = vec4(col, 1.0);', `
        float elevation = max(d.y, 0.0);
        vec2 cloudUV = d.xz / max(elevation + 0.12, 0.12) * 2.3;
        float cloudAmount = smoothstep(0.50, 0.74, cloudFbm(cloudUV));
        cloudAmount *= smoothstep(0.035, 0.16, elevation) * (1.0-smoothstep(0.65,0.95,elevation));
        col = mix(col, mix(vec3(0.82,0.83,0.86), vec3(1.0,0.91,0.79), pow(s, 12.0)), cloudAmount*0.48);
        gl_FragColor = vec4(col, 1.0);`);
      const sky = new THREE.Mesh(new THREE.SphereGeometry(3600, 32, 20), mat);
      sky.renderOrder = -100;
      sky.frustumCulled = false;
      this.scene.add(sky);
      this.sky = sky;
    }

    /* ================= Asfalt ================= */
    _buildRoad() {
      const N = this.N, hw = this.halfWidth, segLen = this.segLen;
      const pos = new Float32Array((N + 1) * 6);
      const nor = new Float32Array((N + 1) * 6);
      const uv = new Float32Array((N + 1) * 4);
      const idx = new Uint32Array(N * 6);
      for (let i = 0; i <= N; i++) {
        const j = i % N;
        const rx = -this.tz[j], rz = this.tx[j];
        const px = this.px[j], pz = this.pz[j];
        const o = i * 6;
        pos[o] = px - rx * hw; pos[o + 1] = 0.02 + this.py[j]; pos[o + 2] = pz - rz * hw;
        pos[o + 3] = px + rx * hw; pos[o + 4] = 0.02 + this.py[j]; pos[o + 5] = pz + rz * hw;
        nor[o + 1] = 1; nor[o + 4] = 1;
        const u = i * 4;
        const v = (i * segLen) / this.cfg.textureMeters;
        uv[u] = 0; uv[u + 1] = v;
        uv[u + 2] = 1; uv[u + 3] = v;
      }
      for (let i = 0; i < N; i++) {
        const a = i * 2, b = a + 1, c = (i + 1) * 2, d = c + 1;
        const o = i * 6;
        idx[o] = a; idx[o + 1] = b; idx[o + 2] = c;
        idx[o + 3] = b; idx[o + 4] = d; idx[o + 5] = c;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      if (this.cfg.elevation) geo.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        map: NR.Tex.asphalt(), roughness: 1.0, roughnessMap: NR.Tex.roadRough(), metalness: 0.05, envMapIntensity: 1.3
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      NR.applyRoadPOM(mat, this.halfWidth * 2, this.cfg.textureMeters);
      mesh.name = 'road';
      this.scene.add(mesh);
      this.roadMesh = mesh;
    }

    /* ================= Bordürler ================= */
    _buildCurbs() {
      const N = this.N, hw = this.halfWidth, cw = this.cfg.curbWidth;
      const y = 0.036;
      const red = new THREE.Color(this.cfg.theme === 'terrain' ? 0x94734f : this.cfg.theme === 'city' ? 0x707c85 : 0xd4263a);
      const white = new THREE.Color(this.cfg.theme === 'terrain' ? 0xb3966f : this.cfg.theme === 'city' ? 0xa1a7a7 : 0xf3eee2);
      const pos = [], col = [];
      function pushV(x, yy, z, c) {
        pos.push(x, yy, z); col.push(c.r, c.g, c.b);
      }
      for (let side = -1; side <= 1; side += 2) {
        for (let i = 0; i < N; i++) {
          const j = i, k = (i + 1) % N;
          const c = (Math.floor(i / 3) % 2 === 0) ? red : white;
          const innerJ = side * hw, outerJ = side * (hw + cw);
          const rxJ = -this.tz[j], rzJ = this.tx[j];
          const rxK = -this.tz[k], rzK = this.tx[k];
          const ax = this.px[j] + rxJ * innerJ, az = this.pz[j] + rzJ * innerJ;
          const bx = this.px[j] + rxJ * outerJ, bz = this.pz[j] + rzJ * outerJ;
          const cx = this.px[k] + rxK * innerJ, cz = this.pz[k] + rzK * innerJ;
          const dx = this.px[k] + rxK * outerJ, dz = this.pz[k] + rzK * outerJ;
          // Yukarı bakan sarım (iki yön için de doğru)
          if (side > 0) {
            pushV(ax, y + this.py[j], az, c); pushV(bx, y + this.py[j], bz, c); pushV(cx, y + this.py[k], cz, c);
            pushV(bx, y + this.py[j], bz, c); pushV(dx, y + this.py[k], dz, c); pushV(cx, y + this.py[k], cz, c);
          } else {
            pushV(ax, y + this.py[j], az, c); pushV(cx, y + this.py[k], cz, c); pushV(bx, y + this.py[j], bz, c);
            pushV(bx, y + this.py[j], bz, c); pushV(cx, y + this.py[k], cz, c); pushV(dx, y + this.py[k], dz, c);
          }
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.46, metalness: 0.04, envMapIntensity: 1.15, side: THREE.DoubleSide
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }

    /* ================= Bariyerler ================= */
    _buildWalls() {
      const N = this.N, hw = this.halfWidth, off = this.cfg.wallOffset;
      const wallMat = new THREE.MeshStandardMaterial({
        map: this.cfg.theme === 'city' ? null : NR.Tex.barrier(), color: this.cfg.theme === 'city' ? 0x727d87 : 0xffffff,
        side: THREE.DoubleSide, roughness: 0.62, metalness: 0.1
      });
      const railMat = new THREE.MeshStandardMaterial({
        color: this.cfg.theme === 'city' ? 0xe0b442 : 0xaab4c2, roughness: 0.35, metalness: 0.65, side: THREE.DoubleSide
      });
      for (let side = -1; side <= 1; side += 2) {
        const latW = side * (hw + off + 0.03);
        const latIn = side * (hw + off);
        const latOut = side * (hw + off + 0.30);
        // Dikey bariyer yüzeyi
        const pos = new Float32Array((N + 1) * 6);
        const uv = new Float32Array((N + 1) * 4);
        const idx = new Uint32Array(N * 6);
        for (let i = 0; i <= N; i++) {
          const j = i % N;
          const rx = -this.tz[j], rz = this.tx[j];
          const x = this.px[j] + rx * latW, z = this.pz[j] + rz * latW;
          const o = i * 6;
          pos[o] = x; pos[o + 1] = 0.02; pos[o + 2] = z;
          pos[o + 3] = x; pos[o + 4] = this.cfg.theme === 'city' ? 0.16 : 1.06; pos[o + 5] = z;
          const u = i * 4;
          const v = (i * this.segLen) / 12;
          uv[u] = 0; uv[u + 1] = v;
          uv[u + 2] = 1; uv[u + 3] = v;
        }
        for (let i = 0; i < N; i++) {
          const a = i * 2, b = a + 1, c = (i + 1) * 2, d = c + 1;
          const o = i * 6;
          if (side > 0) {
            idx[o] = a; idx[o + 1] = b; idx[o + 2] = c;
            idx[o + 3] = b; idx[o + 4] = d; idx[o + 5] = c;
          } else {
            idx[o] = a; idx[o + 1] = c; idx[o + 2] = b;
            idx[o + 3] = b; idx[o + 4] = c; idx[o + 5] = d;
          }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        geo.setIndex(new THREE.BufferAttribute(idx, 1));
        geo.computeVertexNormals();
        const wall = new THREE.Mesh(geo, wallMat);
        wall.receiveShadow = true;
        this.scene.add(wall);

        // Üst metal ray
        const rpos = new Float32Array((N + 1) * 6);
        const ridx = new Uint32Array(N * 6);
        for (let i = 0; i <= N; i++) {
          const j = i % N;
          const rx = -this.tz[j], rz = this.tx[j];
          const o = i * 6;
          rpos[o] = this.px[j] + rx * latIn; rpos[o + 1] = this.cfg.theme === 'city' ? 0.18 : 1.08; rpos[o + 2] = this.pz[j] + rz * latIn;
          rpos[o + 3] = this.px[j] + rx * latOut; rpos[o + 4] = this.cfg.theme === 'city' ? 0.18 : 1.08; rpos[o + 5] = this.pz[j] + rz * latOut;
        }
        for (let i = 0; i < N; i++) {
          const a = i * 2, b = a + 1, c = (i + 1) * 2, d = c + 1;
          const o = i * 6;
          if (side > 0) {
            ridx[o] = a; ridx[o + 1] = c; ridx[o + 2] = b;
            ridx[o + 3] = b; ridx[o + 4] = c; ridx[o + 5] = d;
          } else {
            ridx[o] = a; ridx[o + 1] = b; ridx[o + 2] = c;
            ridx[o + 3] = b; ridx[o + 4] = d; ridx[o + 5] = c;
          }
        }
        const rgeo = new THREE.BufferGeometry();
        rgeo.setAttribute('position', new THREE.BufferAttribute(rpos, 3));
        rgeo.setIndex(new THREE.BufferAttribute(ridx, 1));
        rgeo.computeVertexNormals();
        const rail = new THREE.Mesh(rgeo, railMat);
        this.scene.add(rail);
      }
    }

    /* ================= Başlangıç çizgisi ================= */
    _buildStartLine() {
      const w = this.worldAt(this.sLine, 0);
      const hw = this.halfWidth * 0.985, hl = 0.85, y = 0.058 + w.y;
      const fx = w.tx, fz = w.tz, rx = w.rx, rz = w.rz;
      const cx = w.x, cz = w.z;
      const v = [
        [cx - fx * hl - rx * hw, y, cz - fz * hl - rz * hw, 0, 0],
        [cx - fx * hl + rx * hw, y, cz - fz * hl + rz * hw, 1, 0],
        [cx + fx * hl - rx * hw, y, cz + fz * hl - rz * hw, 0, 1],
        [cx + fx * hl + rx * hw, y, cz + fz * hl + rz * hw, 1, 1]
      ];
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([
        v[0][0], v[0][1], v[0][2], v[1][0], v[1][1], v[1][2], v[2][0], v[2][1], v[2][2], v[3][0], v[3][1], v[3][2]
      ], 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute([
        v[0][3], v[0][4], v[1][3], v[1][4], v[2][3], v[2][4], v[3][3], v[3][4]
      ], 2));
      geo.setIndex([0, 1, 2, 1, 3, 2]);
      geo.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        map: NR.Tex.checker(), roughness: 0.5, metalness: 0.05, envMapIntensity: 1.15,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }

    /* ================= Başlangıç kapısı ve ışıkları ================= */
    _buildGantry() {
      const w = this.worldAt(this.sLine, 0);
      const group = new THREE.Group();
      group.position.set(w.x, w.y, w.z);
      group.rotation.y = w.yaw;

      const metal = new THREE.MeshStandardMaterial({ color: 0x1c2436, roughness: 0.45, metalness: 0.55 });
      const orange = new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.4, metalness: 0.25, emissive: 0x772200, emissiveIntensity: 0.35 });
      const towerX = this.halfWidth + this.cfg.wallOffset + 0.62;

      for (const sx of [-1, 1]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.56, 9.8, 0.56), metal);
        col.position.set(sx * towerX, 4.9, 0);
        col.castShadow = true;
        group.add(col);
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.5, 0.95), metal);
        base.position.set(sx * towerX, 0.25, 0);
        group.add(base);
        for (const yy of [1.2, 7.4, 9.3]) {
          const band = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.3, 0.62), orange);
          band.position.set(sx * towerX, yy, 0);
          group.add(band);
        }
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(towerX * 2 + 0.56, 0.62, 0.7), metal);
      beam.position.set(0, 9.6, 0);
      beam.castShadow = true;
      group.add(beam);
      const beamStripe = new THREE.Mesh(new THREE.BoxGeometry(towerX * 2 - 0.4, 0.12, 0.74), orange);
      beamStripe.position.set(0, 9.6, 0);
      group.add(beamStripe);

      // Pankart
      const backing = new THREE.Mesh(new THREE.BoxGeometry(18.9, 2.62, 0.22), metal);
      backing.position.set(0, 8.08, 0.18);
      group.add(backing);
      const bannerMat = new THREE.MeshBasicMaterial({ map: NR.Tex.banner(), toneMapped: false });
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(18.6, 2.45), bannerMat);
      banner.position.set(0, 8.08, 0.3);
      group.add(banner);

      // Işık paneli
      const panel = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.92, 0.3), new THREE.MeshStandardMaterial({ color: 0x10141f, roughness: 0.6, metalness: 0.3 }));
      panel.position.set(0, 6.18, 0.22);
      group.add(panel);
      this.lightMats = [];
      for (let i = 0; i < 3; i++) {
        const m = new THREE.MeshBasicMaterial({ color: 0x2b1e22, toneMapped: false });
        const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.29, 24), m);
        bulb.position.set((i - 1) * 1.02, 6.18, 0.38);
        group.add(bulb);
        this.lightMats.push(m);
      }
      // Askı çubukları
      for (const sx of [-1.05, 1.05]) {
        const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.08), metal);
        hanger.position.set(sx, 6.82, 0.2);
        group.add(hanger);
      }

      this.scene.add(group);
      this.gantry = group;
      this.setStartLights('off');
    }

    setStartLights(mode, count) {
      for (let i = 0; i < this.lightMats.length; i++) {
        const m = this.lightMats[i];
        if (mode === 'green') m.color.setHex(0x35ff7d);
        else if (mode === 'red' && i < (count || 0)) m.color.setHex(0xff3038);
        else m.color.setHex(0x2b1e22);
      }
    }

    /* ================= Tribünler ================= */
    _buildStand(x, z, rotY, length) {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      const L = length;
      g.userData.standLength = L;

      const crowdTex = NR.Tex.crowd();
      const slopeGeo = new THREE.BufferGeometry();
      const z0 = -L / 2, z1 = L / 2;
      const fx = 0.4, fy = 1.85, bx = 11.6, by = 7.4;
      const uRep = L / 14;
      slopeGeo.setAttribute('position', new THREE.Float32BufferAttribute([
        fx, fy, z0, bx, by, z0, fx, fy, z1, bx, by, z1
      ], 3));
      slopeGeo.setAttribute('uv', new THREE.Float32BufferAttribute([
        0, 0, 0, 1, uRep, 0, uRep, 1
      ], 2));
      slopeGeo.setIndex([0, 2, 1, 1, 2, 3]);
      slopeGeo.computeVertexNormals();
      const crowdMat = new THREE.MeshStandardMaterial({ map: crowdTex, roughness: 0.9, metalness: 0.0, side: THREE.DoubleSide });
      const slope = new THREE.Mesh(slopeGeo, crowdMat);
      slope.receiveShadow = true;
      g.add(slope);

      const dark = new THREE.MeshStandardMaterial({ color: 0x202a40, roughness: 0.7, metalness: 0.2 });
      const roofMat = new THREE.MeshStandardMaterial({ color: 0x18202f, roughness: 0.55, metalness: 0.35 });
      const orange = new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.45, metalness: 0.2, emissive: 0x662200, emissiveIntensity: 0.3 });

      const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.4, 2.1, L), dark);
      fascia.position.set(0.2, 1.05, 0); g.add(fascia);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.24, L), orange);
      stripe.position.set(0.2, 1.92, 0); g.add(stripe);

      const back = new THREE.Mesh(new THREE.BoxGeometry(0.8, 8.2, L), dark);
      back.position.set(12.0, 4.1, 0);
      g.userData.bakeStatic = true; back.userData.occluder = true; g.add(back);
      back.castShadow = true;

      const roof = new THREE.Mesh(new THREE.BoxGeometry(14.6, 0.34, L + 2.6), roofMat);
      roof.position.set(5.5, 9.65, 0); g.add(roof);
      roof.castShadow = true;
      const lip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, L + 2.6), orange);
      lip.position.set(-1.75, 9.55, 0); g.add(lip);

      const pillarMat = new THREE.MeshStandardMaterial({ color: 0x3a4864, roughness: 0.4, metalness: 0.6 });
      const pillars = Math.max(3, Math.round(L / 13));
      for (let i = 0; i <= pillars; i++) {
        const pz = -L / 2 + (L * i) / pillars;
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 9.5, 8), pillarMat);
        p.position.set(-1.5, 4.75, pz);
        g.add(p);
      }
      // Çatı altı sıcak ışık şeridi
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, L - 2), new THREE.MeshBasicMaterial({ color: 0xffe0ad, toneMapped: false }));
      strip.position.set(-0.8, 9.36, 0); g.add(strip);

      this.scene.add(g);
    }

    _buildGrandstands() {
      this._buildStand(13.8, -38, 0, 72);
      this._buildStand(-13.8, -48, Math.PI, 58);
      this._standZones = [
        { minX: 11.5, maxX: 28, minZ: -78, maxZ: 3 },
        { minX: -28, maxX: -11.5, minZ: -80, maxZ: -16 }
      ];
    }

    /* ================= Sponsor tabelaları ================= */
    _buildBillboards() {
      const defs = [
        { s: 300, side: 1, o: { title: 'NİTRO', sub: 'ENERJİ İÇECEĞİ', bg1: '#0a1c4a', bg2: '#1545a8', accent: '#3fe0ff', fg: '#ffffff' } },
        { s: 500, side: -1, o: { title: 'APEX', sub: 'PERFORMANS LASTİK', bg1: '#3a0b12', bg2: '#931523', accent: '#ffb347', fg: '#ffffff' } },
        { s: 690, side: 1, o: { title: 'TURBO+', sub: 'MOTOR YAĞLARI', bg1: '#121212', bg2: '#3a3a3a', accent: '#ffd400', fg: '#ffd400' } },
        { s: 1070, side: -1, o: { title: 'ROTA', sub: 'AKILLI TELEKOM', bg1: '#07362f', bg2: '#0f7262', accent: '#7dffcf', fg: '#ffffff' } },
        { s: 1230, side: 1, o: { title: 'VOLT', sub: 'YENİ NESİL AKÜ', bg1: '#201046', bg2: '#5723a8', accent: '#ff8a2a', fg: '#ffffff' } }
      ];
      this.billboardPoints = [];
      const legMat = new THREE.MeshStandardMaterial({ color: 0x2a3345, roughness: 0.5, metalness: 0.55 });
      const backMat = new THREE.MeshStandardMaterial({ color: 0x1a2130, roughness: 0.6, metalness: 0.3 });
      for (const d of defs) {
        const lat = d.side * (this.halfWidth + this.cfg.wallOffset + 4.6);
        const p = this.worldAt(d.s, lat);
        const c = this.worldAt(d.s, 0);
        const g = new THREE.Group();
        g.position.set(p.x, 0, p.z);
        g.lookAt(new THREE.Vector3(c.x, 0, c.z));

        const board = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 2.775), new THREE.MeshBasicMaterial({ map: NR.Tex.billboard(d.o), toneMapped: false }));
        board.position.set(0, 4.75, 0.12);
        g.add(board);
        const backing = new THREE.Mesh(new THREE.BoxGeometry(7.65, 3.0, 0.2), backMat);
        backing.position.set(0, 4.75, 0.0);
        g.add(backing);
        for (const sx of [-2.6, 2.6]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.26, 4.2, 0.26), legMat);
          leg.position.set(sx, 2.1, -0.02);
          leg.castShadow = true;
          g.add(leg);
        }
        this.scene.add(g);
        this.billboardPoints.push({ x: p.x, z: p.z });
      }
    }

    /* ================= Zemin ================= */
    _buildGround() {
      const tex = NR.Tex.grass();
      tex.repeat.set(240, 240);
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 1.0, metalness: 0.0 });
      // Zemin 32×32 parçaya bölünür: dev üçgenlerde derinlik örnekleme hatasını (yolun çimen altında kalması) önler
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(7200, 7200, 32, 32), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(150, -0.035, 0);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.groundMesh = mesh;
    }

    /* ================= Ağaçlar (InstancedMesh) ================= */
    _buildTrees() {
      const rnd = U.rng(20241);
      const half = this.halfWidth, off = this.cfg.wallOffset;
      const minClear = half + off + 5.6;
      const minClear2 = minClear * minClear;
      const self = this;

      function inStand(x, z) {
        for (const r of self._standZones) {
          if (x > r.minX - 2 && x < r.maxX + 2 && z > r.minZ - 2 && z < r.maxZ + 2) return true;
        }
        return false;
      }
      function nearBillboard(x, z) {
        for (const p of self.billboardPoints) {
          const dx = x - p.x, dz = z - p.z;
          if (dx * dx + dz * dz < 64) return true;
        }
        return false;
      }
      function isFree(x, z, margin) {
        if (x < -320 || x > 680 || z < -500 || z > 520) return false;
        if (inStand(x, z) || nearBillboard(x, z)) return false;
        const m = minClear + margin;
        return self.distToCenterSq(x, z) > m * m;
      }

      const trees = [];
      // Koruluklar
      for (let c = 0; c < 38; c++) {
        let cx = 0, cz = 0, found = false;
        for (let t = 0; t < 30; t++) {
          cx = -250 + rnd() * 860;
          cz = -420 + rnd() * 840;
          if (isFree(cx, cz, 13)) { found = true; break; }
        }
        if (!found) continue;
        const count = 4 + ((rnd() * 8) | 0);
        const rad = 9 + rnd() * 20;
        for (let k = 0; k < count; k++) {
          const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * rad;
          const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
          if (isFree(x, z, 5.9)) {
            trees.push({ x: x, z: z, s: 0.62 + rnd() * 0.55, rot: rnd() * 6.283, shade: rnd() });
          }
        }
      }
      // Tekil ağaçlar
      for (let c = 0; c < 80; c++) {
        const x = -250 + rnd() * 860, z = -420 + rnd() * 840;
        if (isFree(x, z, 6.5)) {
          trees.push({ x: x, z: z, s: 0.62 + rnd() * 0.55, rot: rnd() * 6.283, shade: rnd() });
        }
      }

      if (!trees.length) return;
      const count = trees.length;
      const dummy = new THREE.Object3D();
      const col = new THREE.Color();

      // Gövdeler
      const trunkGeo = new THREE.CylinderGeometry(0.2, 0.34, 3.0, 6);
      trunkGeo.translate(0, 1.5, 0);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a3d2a, roughness: 1.0, metalness: 0.0, flatShading: true });
      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
      trunks.castShadow = true;

      const layers = [
        { r: 2.15, h: 4.5, y: 2.1, tint: 1.0 },
        { r: 1.65, h: 3.7, y: 4.35, tint: 1.1 },
        { r: 1.1, h: 3.0, y: 6.55, tint: 1.2 }
      ];
      const palette = [0x1c4a32, 0x235a3b, 0x2a6140, 0x1f5238, 0x326a44, 0x28583d];
      const layerMeshes = [];
      for (const L of layers) {
        const geo = new THREE.ConeGeometry(L.r, L.h, 7);
        geo.translate(0, L.h / 2, 0);
        const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0.0, flatShading: true });
        const mesh = new THREE.InstancedMesh(geo, mat, count);
        mesh.castShadow = true;
        layerMeshes.push({ mesh: mesh, layer: L });
      }

      for (let i = 0; i < count; i++) {
        const t = trees[i];
        dummy.position.set(t.x, 0, t.z);
        dummy.rotation.set(0, t.rot, 0);
        dummy.scale.set(t.s, t.s, t.s);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        const base = new THREE.Color(palette[(t.shade * palette.length) | 0]);
        for (const lm of layerMeshes) {
          dummy.position.set(t.x, lm.layer.y * t.s, t.z);
          dummy.rotation.set(0, t.rot, 0);
          dummy.scale.set(t.s, t.s, t.s);
          dummy.updateMatrix();
          lm.mesh.setMatrixAt(i, dummy.matrix);
          col.copy(base).multiplyScalar(lm.layer.tint);
          lm.mesh.setColorAt(i, col);
        }
      }
      trunks.instanceMatrix.needsUpdate = true;
      this.scene.add(trunks);
      trunks.userData.oldPine = true;
      for (const lm of layerMeshes) {
        lm.mesh.userData.oldHide = true;
        lm.mesh.instanceMatrix.needsUpdate = true;
        if (lm.mesh.instanceColor) lm.mesh.instanceColor.needsUpdate = true;
        this.scene.add(lm.mesh);
      }
      this.treeCount = count;
      // Fotoskanlı nesnelerin çarpışma kontrolü için gövde noktaları
      this.treePoints = trees.map(function (t) { return { x: t.x, z: t.z, r: 1.0 * t.s + 0.4 }; });
    }

    /* ================= Prosedürel "fotoskan" kayalar, bitkiler ve pist ekipmanları =================
       Geometri ve dokular çalışma anında kod ile üretilir (NR.Props, js/props.js); dış dosya yoktur.
       Tüm nesneler varyant başına tek InstancedMesh'te birleşir (düşük çizim çağrısı).
       Bariyer 1,06 m yüksek olduğundan görünürlüğü yüksek nesnelere (kaya, kaya çıkıntısı, lastik
       kulesi, varil, çalı, fidan) ağırlık verilir. Yerleşim; bariyer dış yüzü, tribün bölgeleri,
       tabelalar, başlangıç kapısı ve ağaç gövdelerine göre çakışma kontrolünden geçer. */
    _buildProps() {
      const S = NR.Props;
      if (!S || !S.available()) return;
      const self = this;
      this._balloonMeshes = [];
      this._flagMeshes = [];
      const wallEdge = this.halfWidth + this.cfg.wallOffset + 0.32;   // bariyerin dış yüzü (~9,82 m)
      const GY = -0.035;                                              // çimen zemin kotu
      const rnd = U.rng(7319);
      const placed = [];               // { x, z, r } — yerleştirilmiş nesnelerin kaplama yarıçapları
      const buckets = {};              // varyant -> örnek dönüşümleri
      const prefixCount = {};          // önek -> örnek sayısı (bütçe sınırı için)
      const standZones = this._standZones || [];
      const billboards = this.billboardPoints || [];
      const treePoints = this.treePoints || [];
      const startW = this.worldAt(this.sLine, 0);
      const L = this.L;
      // Önek başına örnek üst sınırları (üçgen / çizim bütçesi)
      const CAPS = { rockmoss: 78, cliff: 9, jersey: 14, tyre: 112, barrel: 27, fern: 56, bush: 30, sapling: 26, branch: 14,
        cypress: 72, broadleaf: 76, deadtree: 18, tent: 12, crate: 30, flag: 22, fence: 80, chevron: 32, haybale: 28,
        lighttower: 10, balloon: 12, flowers: 220 };

      function sOff(d) { return U.wrap(self.sLine + d, 0, L); }
      function at(d, lat) { return self.worldAt(sOff(d), lat); }
      function ryAlong(w) { return Math.atan2(-w.tz, w.tx); }   // yerel +X ekseni pist yönünde

      function inStand(x, z, pad) {
        for (let i = 0; i < standZones.length; i++) {
          const r = standZones[i];
          if (x > r.minX - pad && x < r.maxX + pad && z > r.minZ - pad && z < r.maxZ + pad) return true;
        }
        return false;
      }
      function nearBillboard(x, z, pad) {
        for (let i = 0; i < billboards.length; i++) {
          const b = billboards[i];
          const dx = x - b.x, dz = z - b.z, rr = 4.8 + pad;
          if (dx * dx + dz * dz < rr * rr) return true;
        }
        return false;
      }
      function isClear(x, z, r, o) {
        const rMin = r * (o.rFactor === undefined ? 1 : o.rFactor);
        const gap = o.wallGap === undefined ? 0.22 : o.wallGap;
        const minD = wallEdge + gap + rMin;
        const d2 = self.distToCenterSq(x, z);
        if (d2 < minD * minD) return false;
        // Başlangıç kapısı kuleleri / üst kirişi
        const gx = x - startW.x, gz = z - startW.z;
        const al = gx * startW.tx + gz * startW.tz;
        const la = gx * startW.rx + gz * startW.rz;
        if (Math.abs(al) < 2.2 + r && Math.abs(la) < 11.4 + r) return false;
        if (!o.manual) {
          if (inStand(x, z, 0.8 + r * 0.25)) return false;
          if (nearBillboard(x, z, r + 0.8)) return false;
        }
        for (let i = 0; i < placed.length; i++) {
          const p = placed[i];
          const dx = x - p.x, dz = z - p.z;
          const rr = (p.r + r) * (o.overlap === undefined ? 0.82 : o.overlap);
          if (dx * dx + dz * dz < rr * rr) return false;
        }
        if (!o.foliage) {
          for (let i = 0; i < treePoints.length; i++) {
            const t = treePoints[i];
            const dx = x - t.x, dz = z - t.z, rr = t.r + r;
            if (dx * dx + dz * dz < rr * rr) return false;
          }
        }
        return true;
      }
      function add(variant, x, y, z, ry, sx, sy, sz, r, o) {
        if (!S.variantInfo(variant)) return false;
        const pre = variant.replace(/_\d+$/, '');
        if (!o.force) {
          if (CAPS[pre] !== undefined && (prefixCount[pre] || 0) >= CAPS[pre]) return false;
          if (!isClear(x, z, r, o)) return false;
        }
        let list = buckets[variant];
        if (!list) list = buckets[variant] = [];
        list.push({ x: x, y: y, z: z, ry: ry || 0, rx: o.rx || 0, rz: o.rz || 0, sx: sx, sy: sy, sz: sz, tint: o.tint || null, anim: o.anim || null });
        prefixCount[pre] = (prefixCount[pre] || 0) + 1;
        if (!o.noPlace) placed.push({ x: x, z: z, r: r });
        return true;
      }
      function pick(prefix, n) { return prefix + (1 + ((rnd() * n) | 0)); }

      /* --- Tür yardımcıları --- */
      function rockAt(d, lat, scale, o) {
        const variant = pick('rockmoss_', 7);
        const info = S.variantInfo(variant);
        if (!info) return false;
        const w = at(d, lat);
        const r = 0.5 * Math.max(info.dims[0], info.dims[2]) * scale * 0.80;
        return add(variant, w.x, GY - 0.01 - 0.05 * scale, w.z, rnd() * 6.283,
          scale * (0.92 + rnd() * 0.22), scale * (0.9 + rnd() * 0.32), scale * (0.92 + rnd() * 0.22), r,
          Object.assign({ rFactor: 0.68, overlap: 0.72, wallGap: 0.2 }, o || {}));
      }
      function fernAt(d, lat, scale, o) {
        const variant = pick('fern_', 4);
        const info = S.variantInfo(variant);
        if (!info) return false;
        const w = at(d, lat);
        const r = 0.5 * Math.max(info.dims[0], info.dims[2]) * scale * 0.75;
        return add(variant, w.x, GY, w.z, rnd() * 6.283, scale, scale, scale, r,
          Object.assign({ rFactor: 0.4, wallGap: 0.1, overlap: 0.55, foliage: true }, o || {}));
      }
      function bushAt(d, lat, scale, o) {
        const variant = pick('bush_', 4);
        const info = S.variantInfo(variant);
        if (!info) return false;
        const w = at(d, lat);
        const r = 0.5 * Math.max(info.dims[0], info.dims[2]) * scale * 0.72;
        return add(variant, w.x, GY, w.z, rnd() * 6.283, scale, scale, scale, r,
          Object.assign({ rFactor: 0.48, wallGap: 0.1, overlap: 0.62, foliage: true }, o || {}));
      }
      function saplingAt(d, lat, scale, o) {
        const variant = pick('sapling_', 4);
        const info = S.variantInfo(variant);
        if (!info) return false;
        const w = at(d, lat);
        const r = 0.5 * Math.max(info.dims[0], info.dims[2]) * scale * 0.8;
        return add(variant, w.x, GY, w.z, rnd() * 6.283, scale, scale * (0.92 + rnd() * 0.2), scale, r,
          Object.assign({ rFactor: 0.45, wallGap: 0.1, overlap: 0.5, foliage: true }, o || {}));
      }
      function branchAt(d, lat, scale, o) {
        const variant = pick('branch_', 3);
        if (!S.variantInfo(variant)) return false;
        const w = at(d, lat);
        return add(variant, w.x, GY, w.z, rnd() * 6.283, scale, scale, scale, 0.55 * scale,
          Object.assign({ rFactor: 0.5, wallGap: 0.12, overlap: 0.45, foliage: true }, o || {}));
      }
      function barrelAt(d, lat, scale, o) {
        const w = at(d, lat);
        return add('barrel', w.x, GY, w.z, rnd() * 6.283, scale, scale, scale, 0.31 * scale,
          Object.assign({ rFactor: 0.72, wallGap: 0.16, overlap: 0.6 }, o || {}));
      }
      function jerseyAt(d, lat, scale, o) {
        const w = at(d, lat);
        return add('jersey', w.x, GY, w.z, ryAlong(w), scale, scale, scale, 0.78 * scale,
          Object.assign({ rFactor: 0.45, wallGap: 0.1, overlap: 0.95 }, o || {}));
      }
      // Yatık lastik yığını (geometri tabanı y=0, kalınlık ≈0,19 m; hafif bindirmeli istif)
      function tyreStack(d, lat, n, scale, o) {
        const w = at(d, lat);
        const step = 0.152 * scale;
        const baseY = GY;
        for (let k = 0; k < n; k++) {
          const jx = k === 0 ? 0 : (rnd() - 0.5) * 0.08;
          const jz = k === 0 ? 0 : (rnd() - 0.5) * 0.08;
          const ok = add('tyre', w.x + jx, baseY + k * step, w.z + jz, rnd() * 6.283, scale, scale, scale, 0.31 * scale,
            k === 0
              ? Object.assign({ rFactor: 0.7, wallGap: 0.18, overlap: 0.7 }, o || {})
              : { force: true, noPlace: true });
          if (!ok) return false;
        }
        return true;
      }
      function cliffAt(variant, d, lat, scale, o) {
        const info = S.variantInfo(variant);
        if (!info) return false;
        for (let attempt = 0; attempt < 8; attempt++) {
          const w = at(d + (rnd() - 0.5) * 14, lat + (rnd() - 0.5) * 8);
          const r = 0.5 * Math.max(info.dims[0], info.dims[2]) * scale * 0.55;
          if (add(variant, w.x, GY - 0.14 * scale, w.z, rnd() * 6.283,
            scale * (0.95 + rnd() * 0.2), scale * (0.9 + rnd() * 0.3), scale * (0.95 + rnd() * 0.2), r,
            Object.assign({ rFactor: 0.6, wallGap: 0.5, overlap: 0.85 }, o || {}))) return true;
        }
        return false;
      }
      // Elle yerleştirilen kaya çıkıntısı (tam konum); o.wide > 1 → yayvan, alçak kütle
      function cliffExact(variant, d, lat, scale, ry, o) {
        const info = S.variantInfo(variant);
        if (!info) return false;
        const w = at(d, lat);
        const wf = (o && o.wide) || 1;
        const sy = scale / Math.sqrt(wf);
        const r = 0.5 * Math.max(info.dims[0], info.dims[2]) * scale * wf * 0.52;
        return add(variant, w.x, GY - 0.14 * sy, w.z, ry,
          scale * wf, sy * (0.94 + rnd() * 0.16), scale * wf, r,
          Object.assign({ rFactor: 0.6, wallGap: 0.5, overlap: 0.85, manual: true }, o || {}));
      }

      /* --- Yeni nesil varlık yardımcıları: ağaçlar, çit, bayrak, tabela, çadır, balon --- */
      function cypressAt(d, lat, scale, o) {
        if (!S.variantInfo('cypress_1')) return false;
        const variant = pick('cypress_', 3);
        const tries = o && o.jit ? 5 : 1;
        for (let a = 0; a < tries; a++) {
          const w = at(d + (a ? (rnd() - 0.5) * o.jit : 0), lat + (a ? (rnd() - 0.5) * o.jit * 0.7 : 0));
          if (add(variant, w.x, GY, w.z, rnd() * 6.283, scale, scale * (0.94 + rnd() * 0.14), scale, 0.95 * scale,
            Object.assign({ rFactor: 0.42, wallGap: 0.25, overlap: 0.62 }, o || {}))) return true;
        }
        return false;
      }
      function broadleafAt(d, lat, scale, o) {
        if (!S.variantInfo('broadleaf_1')) return false;
        const variant = pick('broadleaf_', 3);
        const tries = o && o.jit ? 6 : 1;
        for (let a = 0; a < tries; a++) {
          const w = at(d + (a ? (rnd() - 0.5) * o.jit : 0), lat + (a ? (rnd() - 0.5) * o.jit * 0.7 : 0));
          if (add(variant, w.x, GY, w.z, rnd() * 6.283, scale, scale * (0.92 + rnd() * 0.18), scale, 2.2 * scale,
            Object.assign({ rFactor: 0.7, wallGap: 0.55, overlap: 0.66 }, o || {}))) return true;
        }
        return false;
      }
      function deadtreeAt(d, lat, scale, o) {
        if (!S.variantInfo('deadtree_1')) return false;
        const variant = pick('deadtree_', 2);
        const tries = o && o.jit ? 5 : 1;
        for (let a = 0; a < tries; a++) {
          const w = at(d + (a ? (rnd() - 0.5) * o.jit : 0), lat + (a ? (rnd() - 0.5) * o.jit * 0.7 : 0));
          if (add(variant, w.x, GY, w.z, rnd() * 6.283, scale, scale, scale, 0.95 * scale,
            Object.assign({ rFactor: 0.45, wallGap: 0.4, overlap: 0.6 }, o || {}))) return true;
        }
        return false;
      }
      function flowerAt(d, lat, scale, o) {
        if (!S.variantInfo('flowers_1')) return false;
        const variant = rnd() < 0.55 ? 'flowers_1' : 'flowers_2';
        const w = at(d, lat);
        const tint = new THREE.Color().setHSL(0.08 + rnd() * 0.14, 0.2 + rnd() * 0.25, 0.8 + rnd() * 0.2);
        return add(variant, w.x, GY, w.z, rnd() * 6.283, scale, scale * (0.9 + rnd() * 0.25), scale, 0.36 * scale,
          Object.assign({ rFactor: 0.25, wallGap: 0.04, overlap: 0.32, foliage: true, tint: tint }, o || {}));
      }
      function fenceAt(d, lat, scale, o) {
        if (!S.variantInfo('fence')) return false;
        const w = at(d, lat);
        const ry = o && o.ry !== undefined ? o.ry : ryAlong(w);
        return add('fence', w.x, GY, w.z, ry, scale, scale, scale, 1.3 * scale,
          Object.assign({ rFactor: 0.3, wallGap: 0.2, overlap: 0.95 }, o || {}));
      }
      function fenceRun(d0, d1, lat, n, o) {
        const sc = (o && o.scale) || 1;
        for (let i = 0; i < n; i++) {
          const base = n > 1 ? d0 + (d1 - d0) * (i / (n - 1)) : d0;
          for (let a = 0; a < 4; a++) {
            const dd = base + (a ? (rnd() - 0.5) * 1.8 : 0);
            const ll = lat + (a ? (rnd() - 0.5) * 1.2 : 0);
            if (fenceAt(dd, ll, sc, o)) break;
          }
        }
      }
      function chevronAt(d, lat, o) {
        if (!S.variantInfo('chevron')) return false;
        const w = at(d, lat);
        // Tabela ön yüzü (+Z) sürücülerin geldiği yöne (–teğet) bakar; oklar sürücünün sağına (+X) işaret eder
        const ry = Math.atan2(-w.tx, -w.tz);
        return add('chevron', w.x, GY, w.z, ry, 1, 1, 1, 1.05,
          Object.assign({ rFactor: 0.42, wallGap: 0.06, overlap: 0.5, manual: true }, o || {}));
      }
      function hayAt(d, lat, ry, scale, variant, o) {
        if (!S.variantInfo('haybale_1')) return false;
        const v = variant || (rnd() < 0.5 ? 'haybale_1' : 'haybale_2');
        const tries = o && o.jit ? 5 : 1;
        for (let a = 0; a < tries; a++) {
          const w = at(d + (a ? (rnd() - 0.5) * o.jit : 0), lat + (a ? (rnd() - 0.5) * o.jit * 0.7 : 0));
          if (add(v, w.x, GY, w.z, ry, scale, scale, scale, 0.78 * scale,
            Object.assign({ rFactor: 0.55, wallGap: 0.25, overlap: 0.7 }, o || {}))) return true;
        }
        return false;
      }
      function tentAt(variant, d, lat, ry, scale, o) {
        if (!S.variantInfo(variant)) return false;
        const tries = (o && o.jit) || 7;
        for (let a = 0; a < tries; a++) {
          const w = at(d + (a ? (rnd() - 0.5) * 9 : 0), lat + (a ? (rnd() - 0.5) * 6 : 0));
          if (add(variant, w.x, GY, w.z, ry, scale, scale, scale, 3.0 * scale,
            Object.assign({ rFactor: 0.62, wallGap: 0.6, overlap: 0.8 }, o || {}))) return true;
        }
        return false;
      }
      // Ahşap sandık yığını (taban crate_2; üstte ve yanda crate_1/2)
      function crateStack(d, lat, ry, n, scale, o) {
        if (!S.variantInfo('crate_1')) return false;
        const w = at(d, lat);
        const baseRY = ry === undefined || ry === null ? ryAlong(w) + (rnd() - 0.5) * 0.6 : ry;
        const offs = [
          ['crate_2', 0.00, 0.00, 0.00, 0.10],
          ['crate_1', 0.04, 0.72, 0.02, 0.34],
          ['crate_2', 1.58, 0.00, 0.06, -0.22],
          ['crate_1', 1.55, 0.72, 0.10, -0.46],
          ['crate_1', -0.26, 0.00, 1.14, 0.62]
        ];
        const c = Math.cos(baseRY), s = Math.sin(baseRY);
        for (let k = 0; k < Math.min(n, offs.length); k++) {
          const f = offs[k];
          const lx = f[1] * scale, lz = f[3] * scale;
          const wx = w.x + lx * c + lz * s, wz = w.z - lx * s + lz * c;
          const ok = add(f[0], wx, GY + f[2] * scale, wz, baseRY + f[4], scale, scale, scale, 0.9 * scale,
            k === 0 ? Object.assign({ rFactor: 0.55, wallGap: 0.22, overlap: 0.72 }, o || {}) : { force: true, noPlace: true });
          if (!ok) break;
        }
      }
      function flagAt(d, lat, variant, scale, o) {
        if (!S.variantInfo('flag_1')) return false;
        const w = at(d, lat);
        const v = variant || (rnd() < 0.5 ? 'flag_1' : 'flag_2');
        const ry = 0.42 + (rnd() - 0.5) * 0.4;
        return add(v, w.x, GY, w.z, ry, scale, scale, scale, 1.05 * scale,
          Object.assign({ rFactor: 0.35, wallGap: 0.08, overlap: 0.6, anim: { type: 'flag', ph: rnd() * 6.28 } }, o || {}));
      }
      function lighttowerAt(d, lat, scale, o) {
        if (!S.variantInfo('lighttower_1')) return false;
        const w = at(d, lat);
        const sgn = lat < 0 ? -1 : 1;
        const ry = Math.atan2(-sgn * w.rx, -sgn * w.rz);   // ışık paneli (+Z) pist merkezine bakar
        return add('lighttower_1', w.x, GY, w.z, ry, scale, scale, scale, 2.0 * scale,
          Object.assign({ rFactor: 0.5, wallGap: 0.35, overlap: 0.7, manual: true }, o || {}));
      }
      function balloonAt(variant, x, alt, z, scale) {
        return add(variant, x, alt, z, 0, scale, scale, scale, 0, {
          force: true, noPlace: true,
          anim: {
            type: 'balloon', baseY: alt, ox: x, oz: z, baseRy: rnd() * 6.283,
            amp: 1.2 + rnd() * 1.5, sp: 0.30 + rnd() * 0.24, ph: rnd() * 6.283,
            ax: 2.0 + rnd() * 2.4, az: 1.8 + rnd() * 2.2, ryAmp: 0.28 + rnd() * 0.22
          }
        });
      }

      /* --- 1) Başlangıç düzlüğü: padok görünümü (elle yerleştirilir) --- */
      // Beton jersey bariyer sıraları (bariyerin hemen dışı)
      const jrR = [1.2, 3.35, 5.5, 7.65];
      for (let i = 0; i < jrR.length; i++) jerseyAt(jrR[i], 10.62, 1.3, { manual: true });
      const jrL = [1.6, 3.75, 5.9];
      for (let i = 0; i < jrL.length; i++) jerseyAt(jrL[i], -10.62, 1.3, { manual: true });

      // Tribün önü şeridi: lastik kuleleri (5-6'lı) + varil çiftleri + fidan/çalı
      const rfStacks = [[3.2, 5], [17.6, 6], [32.0, 5], [46.4, 6], [58.6, 5]];
      for (let i = 0; i < rfStacks.length; i++) tyreStack(rfStacks[i][0], 11.6, rfStacks[i][1], 1.72, { manual: true });
      const lfStacks = [[12.2, 5], [27.4, 6], [42.6, 5], [56.2, 6]];
      for (let i = 0; i < lfStacks.length; i++) tyreStack(lfStacks[i][0], -11.6, lfStacks[i][1], 1.72, { manual: true });
      const rfBarrels = [[7.6, 1.38], [8.55, 1.45], [21.8, 1.4], [22.75, 1.36], [37.2, 1.42], [51.4, 1.4]];
      for (let i = 0; i < rfBarrels.length; i++) barrelAt(rfBarrels[i][0], 11.2, rfBarrels[i][1], { manual: true });
      const lfBarrels = [[16.6, 1.4], [17.5, 1.36], [31.6, 1.42], [32.55, 1.38], [47.2, 1.4], [48.1, 1.36]];
      for (let i = 0; i < lfBarrels.length; i++) barrelAt(lfBarrels[i][0], -11.2, lfBarrels[i][1], { manual: true });
      // Tribün önü yeşillik (bariyerin üstünden görünen fidanlar ve çalılar)
      const rfGreen = [[9.6, 0, 0.98], [24.6, 1, 1.12], [34.8, 0, 1.06], [41.0, 1, 1.1], [53.8, 0, 1.0], [60.4, 1, 1.05]];
      for (let i = 0; i < rfGreen.length; i++) {
        const g = rfGreen[i];
        if (g[1]) bushAt(g[0], 11.9, g[2], { manual: true }); else saplingAt(g[0], 11.95, g[2], { manual: true });
      }
      const lfGreen = [[6.4, 1, 1.1], [19.8, 0, 1.02], [29.8, 1, 1.12], [38.2, 0, 1.08], [50.8, 1, 1.08], [59.4, 0, 0.96]];
      for (let i = 0; i < lfGreen.length; i++) {
        const g = lfGreen[i];
        if (g[1]) bushAt(g[0], -11.9, g[2], { manual: true }); else saplingAt(g[0], -11.95, g[2], { manual: true });
      }

      /* --- 2) Izgara arkası: menü kamerasının gördüğü sol çayır (lat<0) + sağ taraf (lat>0) --- */
      // Sol arka bahçe: menüde net görünen kaya/çıkıntı/çalı/fidan kompozisyonu
      cliffExact('cliff_b', -27.0, -29.0, 1.9, 0.7, { wide: 1.55 });
      cliffExact('cliff_a', -1.5, -36.0, 1.25, 2.2, { wide: 1.35 });
      cliffExact('cliff_b', 16.5, -27.0, 1.55, 4.0, { wide: 1.45 });
      const lbRocks = [
        [-22.5, -24.5, 2.3], [-25.2, -22.4, 1.8], [-29.8, -24.8, 2.5], [-31.6, -21.2, 1.6],
        [-17.5, -20.5, 2.0], [-14.2, -18.8, 1.5], [-12.4, -24.5, 2.2],
        [-19.4, -13.6, 1.55], [-23.8, -12.6, 1.25], [-28.4, -14.2, 1.7], [-33.8, -13.0, 1.35], [-38.6, -15.0, 1.9],
        [-8.6, -17.8, 1.8], [-5.2, -23.5, 2.1], [-1.4, -16.4, 1.5], [2.6, -26.0, 2.0], [6.4, -17.2, 1.6],
        [10.5, -23.2, 1.9], [13.5, -15.6, 1.4]
      ];
      for (let i = 0; i < lbRocks.length; i++) rockAt(lbRocks[i][0], lbRocks[i][1], lbRocks[i][2], { manual: true });
      const lbBushes = [[-24.0, -20.6, 1.25], [-19.8, -15.6, 1.1], [-14.0, -14.0, 1.05], [-30.5, -18.4, 1.2],
        [-34.4, -16.8, 1.1], [-9.8, -15.2, 1.15], [-6.0, -20.6, 1.25], [-2.8, -14.2, 1.0],
        [1.0, -20.0, 1.2], [5.8, -15.0, 1.1], [10.2, -15.6, 1.15], [13.0, -21.0, 1.2]];
      for (let i = 0; i < lbBushes.length; i++) bushAt(lbBushes[i][0], lbBushes[i][1], lbBushes[i][2], { manual: true });
      const lbSaplings = [[-26.4, -16.2, 1.0], [-21.0, -18.8, 1.08], [-16.4, -16.6, 0.95], [-11.8, -20.2, 1.05],
        [-8.0, -14.2, 0.98], [-4.2, -17.6, 1.02], [-0.6, -13.2, 1.0], [3.4, -15.8, 1.08], [7.6, -20.4, 1.0], [11.6, -18.2, 1.05]];
      for (let i = 0; i < lbSaplings.length; i++) saplingAt(lbSaplings[i][0], lbSaplings[i][1], lbSaplings[i][2], { manual: true });
      const lbFerns = [[-15.5, -12.4, 1.6], [-18.4, -14.6, 1.4], [-21.6, -12.6, 1.7], [-25.8, -13.4, 1.5],
        [-8.2, -12.6, 1.5], [-4.6, -13.8, 1.7], [-1.0, -12.5, 1.4], [2.2, -14.0, 1.6], [6.2, -12.8, 1.5], [9.0, -14.4, 1.7], [12.4, -13.4, 1.5]];
      for (let i = 0; i < lbFerns.length; i++) fernAt(lbFerns[i][0], lbFerns[i][1], lbFerns[i][2], { manual: true });
      const lbBranches = [[-20.2, -21.8, 1.9], [-12.8, -22.8, 2.2], [-5.6, -25.2, 2.0], [4.4, -20.6, 1.8], [-30.2, -23.2, 2.1]];
      for (let i = 0; i < lbBranches.length; i++) branchAt(lbBranches[i][0], lbBranches[i][1], lbBranches[i][2], { manual: true });
      barrelAt(-13.4, -11.25, 1.42, { manual: true });
      barrelAt(-14.25, -11.3, 1.38, { manual: true });
      tyreStack(-10.8, -11.65, 5, 1.72, { manual: true });

      // Sağ arka taraf (lat>0; genel görünüm ve yarış)
      const rbRocks = [[-18.2, 12.4, 1.6], [-24.4, 15.0, 1.3], [-31.6, 12.8, 2.0], [-38.4, 15.6, 1.45],
        [-45.2, 12.6, 1.8], [-9.6, 17.2, 1.5], [-2.8, 13.2, 1.2]];
      for (let i = 0; i < rbRocks.length; i++) rockAt(rbRocks[i][0], rbRocks[i][1], rbRocks[i][2], { manual: true });
      const rbBushes = [[-27.6, 13.2, 1.15], [-34.8, 17.0, 1.1], [-41.6, 13.8, 1.05], [-13.4, 13.0, 1.1], [-5.6, 15.4, 1.15]];
      for (let i = 0; i < rbBushes.length; i++) bushAt(rbBushes[i][0], rbBushes[i][1], rbBushes[i][2], { manual: true });
      const rbSaplings = [[-21.0, 14.2, 1.0], [-35.6, 13.0, 1.05], [-47.4, 15.2, 1.0], [-14.8, 16.6, 1.05], [0.8, 16.0, 1.0]];
      for (let i = 0; i < rbSaplings.length; i++) saplingAt(rbSaplings[i][0], rbSaplings[i][1], rbSaplings[i][2], { manual: true });
      const rbFerns = [[-16.0, 11.6, 1.6], [-22.4, 12.0, 1.8], [-29.4, 13.8, 1.5], [-37.2, 15.0, 1.7],
        [-43.4, 12.2, 1.5], [-8.2, 12.2, 1.6], [-2.4, 14.2, 1.5]];
      for (let i = 0; i < rbFerns.length; i++) fernAt(rbFerns[i][0], rbFerns[i][1], rbFerns[i][2], { manual: true });
      branchAt(-33.4, 16.4, 2.0, { manual: true });
      branchAt(-42.4, 16.2, 2.2, { manual: true });
      branchAt(-11.8, 19.2, 1.9, { manual: true });
      barrelAt(-15.2, 11.3, 1.42, { manual: true });
      barrelAt(-16.1, 11.35, 1.38, { manual: true });
      tyreStack(-12.0, 11.65, 6, 1.72, { manual: true });

      /* --- 3) Tribün sonrası sağ/sol şerit (yarış başında ileri doğru görünür) --- */
      const frRocks = [[75.2, 11.8, 1.8], [79.0, 13.8, 1.25], [87.4, 11.6, 1.55], [97.6, 12.8, 1.95], [102.2, 14.9, 1.3], [111.4, 11.7, 1.6], [118.6, 13.4, 1.3]];
      for (let i = 0; i < frRocks.length; i++) rockAt(frRocks[i][0], frRocks[i][1], frRocks[i][2], { manual: true });
      const frGreen = [[81.6, 12.6, 1.06, 0], [92.0, 13.5, 1.18, 1], [99.8, 15.8, 1.12, 0], [106.4, 12.4, 1.08, 1], [114.4, 15.2, 1.0, 0]];
      for (let i = 0; i < frGreen.length; i++) {
        const g = frGreen[i];
        if (g[3]) bushAt(g[0], g[1], g[2], { manual: true }); else saplingAt(g[0], g[1], g[2], { manual: true });
      }
      const frFerns = [[73.4, 11.4, 1.6], [83.2, 11.5, 1.4], [90.6, 12.2, 1.8], [95.2, 13.9, 1.5], [108.4, 13.5, 1.7], [113.0, 14.4, 1.45]];
      for (let i = 0; i < frFerns.length; i++) fernAt(frFerns[i][0], frFerns[i][1], frFerns[i][2], { manual: true });
      branchAt(85.0, 15.0, 1.9, { manual: true });
      branchAt(104.2, 13.9, 2.1, { manual: true });

      const flRocks = [[76.4, -12.0, 1.9], [80.4, -14.2, 1.35], [89.2, -11.9, 1.65], [99.6, -13.0, 2.0], [112.4, -12.2, 1.55], [116.8, -14.6, 2.1]];
      for (let i = 0; i < flRocks.length; i++) rockAt(flRocks[i][0], flRocks[i][1], flRocks[i][2], { manual: true });
      const flGreen = [[84.2, -12.7, 1.04, 0], [94.4, -12.4, 1.15, 1], [107.6, -13.7, 1.2, 1], [121.0, -13.2, 1.1, 0]];
      for (let i = 0; i < flGreen.length; i++) {
        const g = flGreen[i];
        if (g[3]) bushAt(g[0], g[1], g[2], { manual: true }); else saplingAt(g[0], g[1], g[2], { manual: true });
      }
      const flFerns = [[73.6, -11.5, 1.6], [78.6, -12.8, 1.8], [86.4, -11.4, 1.5], [92.6, -14.2, 1.7], [104.4, -12.0, 1.5], [110.4, -14.8, 1.8]];
      for (let i = 0; i < flFerns.length; i++) fernAt(flFerns[i][0], flFerns[i][1], flFerns[i][2], { manual: true });
      branchAt(82.6, -15.2, 2.0, { manual: true });
      branchAt(101.2, -15.0, 2.2, { manual: true });
      barrelAt(74.8, -11.3, 1.42, { manual: true });
      barrelAt(75.75, -11.35, 1.38, { manual: true });
      tyreStack(96.2, -11.65, 5, 1.72, { manual: true });

      /* --- 4) Viraj dışları: güvenlik ekipmanları --- */
      // Tüm virajlar sağa dönüşlü → dış (kaçış alanı) lat < 0 tarafı
      const cornerStacks = [[166.0, -11.6, 6], [189.0, -11.6, 5], [451.0, -11.6, 6], [846.0, -11.55, 6],
        [890.0, -11.6, 5], [1128.0, -11.6, 6], [1150.0, -11.55, 5], [1240.0, -11.6, 5]];
      for (let i = 0; i < cornerStacks.length; i++) {
        const st = cornerStacks[i];
        tyreStack(st[0], st[1], st[2], 1.72, { wallGap: 0.2 });
      }
      const cornerBarrels = [[170.4, -11.25], [171.35, -11.3], [191.6, -11.3], [854.0, -11.25], [855.0, -11.3],
        [894.6, -11.3], [1134.0, -11.25], [1134.95, -11.3], [1156.4, -11.3]];
      for (let i = 0; i < cornerBarrels.length; i++) barrelAt(cornerBarrels[i][0], cornerBarrels[i][1], 1.36 + (i % 3) * 0.04);
      // Viraj dışı jersey sıraları (kaçış alanı yönlendirmesi)
      const jrC = [[862.0, -10.62], [864.15, -10.62], [866.3, -10.62], [1141.0, -10.62], [1143.15, -10.62], [1145.3, -10.62]];
      for (let i = 0; i < jrC.length; i++) jerseyAt(jrC[i][0], jrC[i][1], 1.3);
      // Viraj dışı kaya + bitki öbekleri (kameranın virajda gördüğü ön plan)
      const cRock = [[151, -13.6, 1.6], [176, -14.8, 1.95], [196, -13.2, 1.3], [440, -14.2, 1.8], [462, -13.0, 1.35],
        [836, -14.0, 1.9], [872, -15.0, 1.5], [900, -13.8, 1.7], [1118, -14.2, 1.85], [1160, -13.4, 1.45], [1250, -13.8, 1.7]];
      for (let i = 0; i < cRock.length; i++) {
        const a = cRock[i];
        rockAt(a[0], a[1], a[2]);
        if (rnd() > 0.35) bushAt(a[0] + 2.4, a[1] - 1.8, 1.05 + rnd() * 0.15);
        if (rnd() > 0.4) fernAt(a[0] - 2.2, a[1] + 1.0, 1.4 + rnd() * 0.4);
      }

      /* --- 5) Pist boyu otomatik kaya / bitki saçılımı (çakışma kontrollü) --- */
      // Uzak arazi kaya çıkıntıları (silüet)
      const fieldRocks = [[95, -1, 19], [150, 1, 24], [292, 1, 20], [505, -1, 24], [598, -1, 26],
        [760, 1, 20], [1005, 1, 22], [1210, 1, 24], [1355, 1, 18]];
      for (let i = 0; i < fieldRocks.length; i++) {
        const a = fieldRocks[i];
        const variant = pick('rockmoss_', 7);
        const info = S.variantInfo(variant);
        if (!info) continue;
        const scale = 2.4 + rnd() * 1.5;
        const w = at(a[0] + (rnd() - 0.5) * 8, a[1] * (a[2] + rnd() * 10));
        const r = 0.5 * Math.max(info.dims[0], info.dims[2]) * scale * 0.8;
        add(variant, w.x, GY - 0.04 - 0.05 * scale, w.z, rnd() * 6.283, scale * 1.05, scale * (0.9 + rnd() * 0.25), scale * 1.05, r,
          { rFactor: 0.68, overlap: 0.72, wallGap: 0.6 });
      }
      const rockAnchors = [[52, 1], [116, -1], [205, -1], [262, 1], [352, -1], [424, 1], [548, 1], [642, -1],
        [716, 1], [790, -1], [902, 1], [1012, -1], [1090, 1], [1162, -1], [1262, 1], [1332, -1]];
      for (let i = 0; i < rockAnchors.length; i++) {
        const a = rockAnchors[i];
        const n = 2 + ((rnd() * 2) | 0);
        for (let k = 0; k < n; k++) rockAt(a[0] + (rnd() - 0.5) * 9, a[1] * (11.6 + rnd() * 4.6 + k * 1.7), 1.25 + rnd() * 1.0);
        for (let k = 0; k < 3; k++) fernAt(a[0] + (rnd() - 0.5) * 8, a[1] * (11.4 + rnd() * 3.4), 1.4 + rnd() * 0.6);
        if (rnd() > 0.45) bushAt(a[0] + (rnd() - 0.5) * 7, a[1] * (12.6 + rnd() * 3.2), 0.95 + rnd() * 0.35);
        if (rnd() > 0.5) saplingAt(a[0] + (rnd() - 0.5) * 7, a[1] * (12.2 + rnd() * 2.6), 0.92 + rnd() * 0.2);
        if (rnd() > 0.5) branchAt(a[0] + (rnd() - 0.5) * 6, a[1] * (11.6 + rnd() * 2.4), 1.4 + rnd() * 0.9);
      }

      /* --- 6) Prosedürel kaya çıkıntıları (uzak silüetler) --- */
      const cliffs = [
        ['cliff_a', 143, -1, 26, 2.9], ['cliff_b', 330, 1, 25, 3.4], ['cliff_a', 474, -1, 29, 3.0],
        ['cliff_b', 768, 1, 25, 3.6], ['cliff_a', 966, -1, 31, 3.1], ['cliff_b', 1188, 1, 24, 3.3],
        ['cliff_a', 1318, -1, 28, 2.8]
      ];
      for (let i = 0; i < cliffs.length; i++) {
        const c = cliffs[i];
        cliffAt(c[0], c[1], c[2] * c[3], c[4]);
      }

      /* --- 7) Yeni nesil çevre yerleşimleri --- */
      // 7a) Başlangıç alanı, sol çayır (menü kamerasının gördüğü kompozisyon)
      // Çadırlar (çizgili festival köşkleri)
      tentAt('tent_1', -17.5, -33.5, 0.92, 1.0, { manual: true });
      tentAt('tent_2', -11.4, -39.0, -0.6, 1.0, { manual: true });
      tentAt('tent_2', 6.6, -38.0, 2.2, 1.0, { manual: true });
      // Padok çiti + saman balyaları + sandık yığınları
      fenceRun(-20.5, -8.5, -29.0, 5, { scale: 1.1, manual: true });
      fenceRun(-36.0, -14.0, -15.2, 6, { scale: 1.05, manual: true });
      hayAt(-14.6, -35.4, 0.4, 1.0, 'haybale_1', { manual: true });
      hayAt(-13.55, -36.1, 1.25, 0.92, 'haybale_2', { manual: true });
      hayAt(-13.0, -33.6, 2.0, 1.0, 'haybale_1', { manual: true });
      hayAt(-19.8, -26.2, 0.2, 1.0, 'haybale_2', { manual: true });
      hayAt(-18.65, -26.6, 1.1, 0.94, 'haybale_1', { manual: true });
      hayAt(-6.9, -26.4, 0.7, 1.0, 'haybale_1', { manual: true });
      crateStack(-15.0, -30.7, 0.4, 5, 1.0, { manual: true });
      crateStack(-9.2, -24.4, 2.4, 3, 1.0, { manual: true });
      crateStack(-33.0, -31.8, 1.1, 4, 1.05, { manual: true });
      // Servi sırası (sol çayır)
      const cypL = [[-31.2, -33.0, 0.96], [-23.8, -37.6, 1.02], [-21.6, -38.6, 0.9], [-9.2, -42.5, 1.05],
        [-6.2, -41.2, 0.94], [-3.0, -43.4, 1.08], [0.6, -41.8, 0.98], [3.8, -45.5, 1.1], [-33.5, -36.4, 1.0],
        [9.5, -42.0, 1.0], [13.0, -44.5, 1.06]];
      for (let i = 0; i < cypL.length; i++) cypressAt(cypL[i][0], cypL[i][1], cypL[i][2], { manual: true, jit: 4 });
      // Geniş yapraklı ağaçlar (sol çayır + sağ çayır)
      const brL = [[-34.5, -41.5, 1.05], [-28.6, -40.0, 0.96], [-14.2, -44.5, 1.1], [-7.6, -46.8, 0.98],
        [1.5, -47.2, 1.1], [7.2, -45.2, 1.0], [-20.6, -45.5, 1.0], [-33.0, -46.2, 0.95], [12.5, -39.5, 1.02]];
      for (let i = 0; i < brL.length; i++) broadleafAt(brL[i][0], brL[i][1], brL[i][2], { manual: true, jit: 5 });
      const brR = [[-33, 27.5, 1.0], [-27, 30.5, 1.1], [-21, 26.5, 0.95], [-16.5, 33, 1.05]];
      for (let i = 0; i < brR.length; i++) broadleafAt(brR[i][0], brR[i][1], brR[i][2], { manual: true, jit: 5 });
      // Sağ çayır servileri ve başlangıç çevresi kuru ağaç/sandık/saman
      const cypR = [[-30, 16.5, 0.95], [-27.6, 20.6, 1.05], [-25, 16.8, 0.9], [-22, 24.0, 1.0], [-18.5, 18.0, 0.98], [-15.5, 22.4, 1.02]];
      for (let i = 0; i < cypR.length; i++) cypressAt(cypR[i][0], cypR[i][1], cypR[i][2], { manual: true, jit: 4 });
      deadtreeAt(-7.0, -34.0, 0.95, { manual: true, jit: 5 });
      deadtreeAt(-28.5, 13.8, 0.9, { manual: true, jit: 5 });
      crateStack(-16.0, 14.8, 1.1, 4, 1.1, { manual: true });
      hayAt(-21.5, 14.6, 0.5, 1.0, 'haybale_1', { manual: true });
      hayAt(-22.6, 15.5, 1.3, 0.95, 'haybale_2', { manual: true });

      // 7b) Kır çiçekleri: sol/sağ çayır (menü ön planı) + pist boyu
      for (let i = 0; i < 70; i++) flowerAt(-38 + rnd() * 43, -12.9 - rnd() * 16.5, 0.95 + rnd() * 0.6, { manual: true });
      for (let i = 0; i < 28; i++) flowerAt(-38 + rnd() * 43, -29.4 - rnd() * 14.5, 1.0 + rnd() * 0.65, { manual: true, wallGap: 0.6 });
      for (let i = 0; i < 26; i++) flowerAt(-38 + rnd() * 23, 13.0 + rnd() * 22, 0.95 + rnd() * 0.6, { manual: true });
      for (let i = 0; i < 130; i++) {
        const side = rnd() < 0.5 ? -1 : 1;
        flowerAt(rnd() * L, side * (11.3 + rnd() * 5.8 + (rnd() < 0.25 ? rnd() * 8 : 0)), 1.0 + rnd() * 0.6);
      }

      // 7c) Pist boyunca otomatik ağaç, çadır, saman saçılımı
      for (let c = 0; c < 16; c++) {                      // servi kümeleri
        const d0 = 30 + c * 86 + rnd() * 45;
        const side = rnd() < 0.5 ? -1 : 1;
        const lat0 = 15.5 + rnd() * 22;
        const n = 2 + ((rnd() * 3) | 0);
        for (let k = 0; k < n; k++) cypressAt(d0 + (rnd() - 0.5) * 11, side * (lat0 + (rnd() - 0.5) * 7), 0.86 + rnd() * 0.3, { jit: 5 });
      }
      for (let c = 0; c < 38; c++) {                      // geniş yapraklı ağaçlar (pist çevresi)
        const side = rnd() < 0.5 ? -1 : 1;
        broadleafAt(rnd() * L, side * (15.8 + rnd() * 26), 0.82 + rnd() * 42 / 100, { jit: 8 });
      }
      for (let c = 0; c < 14; c++) {                      // uzak çayır grupları
        const side = rnd() < 0.5 ? -1 : 1;
        broadleafAt(rnd() * L, side * (40 + rnd() * 30), 0.95 + rnd() * 0.42, { jit: 10 });
      }
      for (let c = 0; c < 12; c++) {                      // kuru ağaçlar
        deadtreeAt(rnd() * L, (rnd() < 0.5 ? -1 : 1) * (14.5 + rnd() * 20), 0.88 + rnd() * 0.34, { jit: 7 });
      }
      for (let c = 0; c < 24; c++) {                      // saman balyaları
        hayAt(rnd() * L, (rnd() < 0.5 ? -1 : 1) * (12.6 + rnd() * 11), rnd() * 6.283, 0.9 + rnd() * 0.24, null, { jit: 5 });
      }
      const campD = [128, 292, 402, 548, 742, 980, 1085, 1218];
      for (let c = 0; c < campD.length; c++) {            // çadırlar (pist çevresi)
        const side = rnd() < 0.5 ? -1 : 1;
        tentAt(c % 2 ? 'tent_2' : 'tent_1', campD[c], side * (24 + rnd() * 10), rnd() * 6.283, 0.92 + rnd() * 0.12);
      }

      // 7d) Viraj dışı güvenlik: ok tabelaları + ahşap çitler (tüm virajlar sağa dönüş → dış lat<0)
      const chevRuns = [[150, 198, 8], [436, 476, 8], [838, 878, 8], [1120, 1163, 7], [1228, 1262, 17]];
      for (let r = 0; r < chevRuns.length; r++) {
        const cr = chevRuns[r];
        for (let d = cr[0]; d <= cr[1] + 0.01; d += cr[2]) chevronAt(d, -12.6);
      }
      const fenceRuns = [[112, 137, 10], [405, 430, 10], [801, 826, 10], [1084, 1109, 10], [1296, 1321, 10]];
      for (let r = 0; r < fenceRuns.length; r++) {
        const f = fenceRuns[r];
        fenceRun(f[0], f[1], -12.6, f[2]);
      }

      // 7e) Bayraklar (başlangıç düzlüğü + viraj dışları)
      const flagR = [-6.5, 11.8, 14.0, 25.6, 28.4, 41.4, 44.0, 54.2, 61.0];
      for (let i = 0; i < flagR.length; i++) flagAt(flagR[i], 12.9, i % 2 ? 'flag_2' : 'flag_1', 1.0 + (i % 3) * 0.06, { manual: true });
      const flagL = [-8.5, -1.5, 8.6, 24.6, 36.2, 39.6, 52.0, 59.0];
      for (let i = 0; i < flagL.length; i++) flagAt(flagL[i], -12.9, i % 2 ? 'flag_1' : 'flag_2', 1.0 + (i % 3) * 0.06, { manual: true });
      flagAt(438, -12.9, 'flag_1', 1.05, { manual: true });
      flagAt(446, -12.9, 'flag_2', 1.05, { manual: true });
      flagAt(1112, -12.9, 'flag_2', 1.05, { manual: true });
      flagAt(1122, -12.9, 'flag_1', 1.05, { manual: true });

      // 7f) Işık kuleleri (tribün arkaları + viraj dışları)
      lighttowerAt(10, 29.6, 1.05, { manual: true });
      lighttowerAt(46, 29.6, 1.05, { manual: true });
      lighttowerAt(16, -28.9, 1.05, { manual: true });
      lighttowerAt(52, -28.9, 1.05, { manual: true });
      lighttowerAt(168, -15.6, 1.0);
      lighttowerAt(452, -15.6, 1.0);
      lighttowerAt(866, -15.6, 1.0);
      lighttowerAt(1140, -15.6, 1.0);
      lighttowerAt(1238, -15.7, 1.0);
      lighttowerAt(640, -16.0, 1.0);

      // 7g) Sıcak hava balonları (menü gökyüzü + pist çevresi; hafifçe süzülürler)
      const balloons = [
        ['balloon_1', -95, 9.0, -35, 1.5], ['balloon_2', -240, 30, -60, 2.0],
        ['balloon_3', -200, 29, -129, 1.8], ['balloon_4', -190, 22, -150, 1.9],
        ['balloon_2', -45, 46, -150, 1.9], ['balloon_3', 120, 62, -320, 2.0],
        ['balloon_4', 420, 58, -180, 2.0], ['balloon_1', 470, 70, 60, 2.1],
        ['balloon_2', 390, 52, 330, 1.9], ['balloon_3', 150, 66, 420, 2.0],
        ['balloon_4', -60, 75, 180, 2.0], ['balloon_1', 250, 110, -430, 2.2]
      ];
      for (let i = 0; i < balloons.length; i++) {
        const b = balloons[i];
        balloonAt(b[0], b[1], b[2], b[3], b[4]);
      }

      /* --- InstancedMesh'leri oluştur --- */
      const SHADOW = {
        jersey: true, tyre: true, barrel: true, fence: true, crate_1: true, crate_2: true,
        tent_1: true, tent_2: true, haybale_1: true, haybale_2: true, lighttower_1: true,
        cypress_1: true, cypress_2: true, cypress_3: true,
        broadleaf_1: true, broadleaf_2: true, broadleaf_3: true, deadtree_1: true, deadtree_2: true
      };
      const FOLIAGE = {
        fern_1: 1, fern_2: 1, fern_3: 1, fern_4: 1, bush_1: 1, bush_2: 1, bush_3: 1, bush_4: 1,
        sapling_1: 1, sapling_2: 1, sapling_3: 1, sapling_4: 1, flowers_1: 1, flowers_2: 1
      };
      const WHITE = new THREE.Color(1, 1, 1);
      const dummy = new THREE.Object3D();
      let meshCount = 0, instCount = 0, triCount = 0;
      for (const variant of Object.keys(buckets)) {
        const list = buckets[variant];
        if (!list.length) continue;
        const geo = S.variant(variant);
        const mat = S.material(S.variantMaterial(variant));
        if (!geo || !mat) continue;
        const mesh = new THREE.InstancedMesh(geo, mat, list.length);
        let hasTint = false;
        for (let i = 0; i < list.length; i++) { if (list[i].tint) { hasTint = true; break; } }
        const kind = list[0].anim ? list[0].anim.type : null;
        for (let i = 0; i < list.length; i++) {
          const it = list[i];
          dummy.position.set(it.x, it.y, it.z);
          dummy.rotation.set(it.rx, it.ry, it.rz);
          dummy.scale.set(it.sx, it.sy, it.sz);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
          if (hasTint) mesh.setColorAt(i, it.tint || WHITE);
        }
        if (hasTint && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        const foliage = !!FOLIAGE[variant];
        mesh.castShadow = !!SHADOW[variant];
        mesh.receiveShadow = !foliage;
        mesh.name = 'prop_' + variant;
        if (kind === 'balloon' || kind === 'flag') mesh.frustumCulled = false;
        this.scene.add(mesh);
        if (kind === 'balloon') this._balloonMeshes.push({ mesh: mesh, items: list });
        else if (kind === 'flag') this._flagMeshes.push({ mesh: mesh, items: list });
        meshCount++;
        instCount += list.length;
        triCount += (geo.index ? geo.index.count : geo.attributes.position.count) / 3 * list.length;
      }
      this.propStats = { meshes: meshCount, instances: instCount, tris: Math.round(triCount) };
    }

    /* ================= Dağlar ve tepeler =================
       Ufukta üç katmanlı Alp silueti: karlı uzak sıra, orta sırtlar ve yuvarlak etek tepeleri.
       Her katman tek birleşik BufferGeometry (vertex renkleriyle fırınlanmış gün batımı ışığı + pus) →
       toplam 3 çizim çağrısı. Sis kapalı; atmosferik derinlik renklerle verilir. */
    _buildMountains() {
      const rnd = U.rng(555);
      const self = this;
      const CX = 175, CZ = 0;
      const SUN = new THREE.Vector3(-0.5, 0.62, -0.6).normalize();
      const HAZE = new THREE.Color(0xee9c80);
      const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false });
      const cA = new THREE.Color(), cB = new THREE.Color();
      const FAR_RL = new THREE.Color(0xc892ab), FAR_RD = new THREE.Color(0x54498a);
      const SN_L = new THREE.Color(0xfff0dc), SN_D = new THREE.Color(0x9b8ec6);
      const MID_RL = new THREE.Color(0x966f92), MID_RD = new THREE.Color(0x3f3a72);
      const HILL_L = new THREE.Color(0x3f5d64), HILL_D = new THREE.Color(0x1f3248);
      function hr(n) { const v = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); }
      function sstep(t) { t = t < 0 ? 0 : (t > 1 ? 1 : t); return t * t * (3 - 2 * t); }

      // Düzensiz sırtlı, düz gölgeli kaya zirvesi (konik ızgara; tepe noktası yana kayabilir)
      function pushPeak(pos, colr, o) {
        const seg = o.seg, rings = o.rings;
        const cols = [];
        for (let j = 0; j < seg; j++) cols.push(0.7 + 0.6 * hr(o.seed + j * 13.7));
        const V = [];
        for (let i = 0; i <= rings; i++) {
          const t = i / rings;
          if (i === rings) { V.push([[o.x + o.leanX, o.y0 + o.H, o.z + o.leanZ]]); continue; }
          const prof = Math.pow(1 - t, 1.22) * (1 + 0.15 * Math.sin(t * 5.2 + o.seed));
          const tw = o.twist * t, ringX = o.x + o.leanX * t * t, ringZ = o.z + o.leanZ * t * t;
          const yb = o.y0 + o.H * Math.pow(t, 0.9);
          const ring = [];
          for (let j = 0; j < seg; j++) {
            const a = (j / seg) * Math.PI * 2 + tw;
            const jit = o.jag * (hr(i * 31.3 + j * 7.1 + o.seed) - 0.5) * Math.sin(Math.PI * t);
            const rr = o.R * prof * (cols[j] + jit);
            const yy = yb + o.H * 0.055 * (hr(i * 17.7 + j * 5.3 + o.seed) - 0.5) * Math.sin(Math.PI * t);
            ring.push([ringX + Math.cos(a) * rr * o.sx, yy, ringZ + Math.sin(a) * rr * o.sz]);
          }
          V.push(ring);
        }
        function tri(a, b, c, ft, fs) {
          let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
          let wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
          let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
          const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
          const fx = (a[0] + b[0] + c[0]) / 3, fz = (a[2] + b[2] + c[2]) / 3;
          if (nx * (fx - o.x) + nz * (fz - o.z) < 0) {
            const tmp = b; b = c; c = tmp; nx = -nx; ny = -ny; nz = -nz;
          }
          const lt = sstep(((nx * SUN.x + ny * SUN.y + nz * SUN.z) + 1) * 0.5);
          const fh = hr(fs * 1.37 + 3.1);
          cA.copy(o.rockDark).lerp(o.rockLit, lt);
          const k = 0.86 + fh * 0.26;
          cA.r *= k; cA.g *= k; cA.b *= k;
          if (o.snowLine < 1) {
            const sn = ft - o.snowLine - (fh - 0.5) * 0.17 + ny * 0.09;
            if (sn > 0) {
              cB.copy(o.snowDark).lerp(o.snowLit, lt);
              cA.lerp(cB, Math.min(1, sn / 0.065));
            }
          }
          cB.copy(HAZE).multiplyScalar(0.8 + 0.28 * lt);
          cA.lerp(cB, o.haze);
          pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
          for (let q = 0; q < 3; q++) colr.push(cA.r, cA.g, cA.b);
        }
        for (let i = 0; i < rings - 1; i++) {
          const t0 = i / rings, t1 = (i + 1) / rings;
          for (let j = 0; j < seg; j++) {
            const j1 = (j + 1) % seg;
            const a = V[i][j], b = V[i][j1], c = V[i + 1][j], d = V[i + 1][j1];
            const fs = o.seed + i * 101.3 + j * 17.9;
            tri(a, c, d, (t0 * 2 + t1) / 3, fs);
            tri(a, d, b, (t0 + t1 * 2) / 3, fs + 7.7);
          }
        }
        const apex = V[rings][0], top = V[rings - 1];
        for (let j = 0; j < seg; j++) {
          const j1 = (j + 1) % seg;
          tri(top[j], apex, top[j1], 0.95, o.seed + 900.3 + j * 3.7);
        }
      }

      // Yuvarlak etek tepesi (yarım küre; yüz başına pişirilmiş renk)
      function pushHill(pos, colr, x, z, sx, sy, sz, seed, hazeAmt) {
        const g = new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed();
        g.rotateY(seed * 1.7);
        g.scale(sx, sy, sz);
        g.translate(x, -6, z);
        const p = g.attributes.position;
        for (let f = 0; f < p.count; f += 3) {
          const a = [p.getX(f), p.getY(f), p.getZ(f)], b = [p.getX(f + 1), p.getY(f + 1), p.getZ(f + 1)], c = [p.getX(f + 2), p.getY(f + 2), p.getZ(f + 2)];
          let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
          let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
          const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
          let lt = sstep(((nx * SUN.x + ny * SUN.y + nz * SUN.z) + 1) * 0.5);
          const hfrac = Math.max(0, Math.min(1, ((a[1] + b[1] + c[1]) / 3 + 6) / sy));
          lt = Math.min(1, lt * (0.8 + 0.32 * hfrac));
          cA.copy(HILL_D).lerp(HILL_L, lt);
          const k = 0.9 + hr(f * 0.73 + seed) * 0.2;
          cA.r *= k; cA.g *= k; cA.b *= k;
          cB.copy(HAZE).multiplyScalar(0.86 + 0.2 * lt);
          cA.lerp(cB, hazeAmt);
          pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
          for (let q = 0; q < 9; q++) colr.push(cA.r, cA.g, cA.b);
        }
      }

      function makeMesh(pos, colr, name, order) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
        const m = new THREE.Mesh(g, mat);
        m.name = name; m.frustumCulled = false; m.renderOrder = order;
        m.matrixAutoUpdate = false;
        self.scene.add(m);
      }

      // 1) Karlı uzak sıra (22 ana kütle + omuz zirveleri)
      const farP = [], farC = [];
      for (let i = 0; i < 22; i++) {
        const ang = (i / 22) * Math.PI * 2 + (rnd() - 0.5) * 0.24;
        const dist = 1620 + rnd() * 360;
        const px = CX + Math.cos(ang) * dist, pz = CZ + Math.sin(ang) * dist;
        const H = 285 + rnd() * 115, R = 230 + rnd() * 130, seed = i * 7.3 + 1.7;
        pushPeak(farP, farC, {
          x: px, y0: -25, z: pz, H: H, R: R, seg: 11, rings: 6, seed: seed,
          sx: 0.9 + rnd() * 0.35, sz: 0.9 + rnd() * 0.35,
          leanX: (rnd() - 0.5) * R * 0.55, leanZ: (rnd() - 0.5) * R * 0.55,
          twist: (rnd() - 0.5) * 1.1, jag: 0.3,
          rockLit: FAR_RL, rockDark: FAR_RD, snowLit: SN_L, snowDark: SN_D,
          snowLine: 0.4 + rnd() * 0.15, haze: 0.36
        });
        const ns = 1 + (rnd() < 0.55 ? 1 : 0);
        for (let k = 0; k < ns; k++) {
          const a2 = ang + (rnd() - 0.5) * 1.5, off = R * (0.42 + rnd() * 0.3);
          pushPeak(farP, farC, {
            x: px + Math.cos(a2) * off, y0: -25, z: pz + Math.sin(a2) * off,
            H: H * (0.56 + rnd() * 0.2), R: R * (0.62 + rnd() * 0.18), seg: 9, rings: 5, seed: seed + 3.1 + k * 2.3,
            sx: 0.9 + rnd() * 0.3, sz: 0.9 + rnd() * 0.3,
            leanX: (rnd() - 0.5) * R * 0.3, leanZ: (rnd() - 0.5) * R * 0.3,
            twist: (rnd() - 0.5) * 0.9, jag: 0.28,
            rockLit: FAR_RL, rockDark: FAR_RD, snowLit: SN_L, snowDark: SN_D,
            snowLine: 0.38 + rnd() * 0.14, haze: 0.36
          });
        }
      }
      makeMesh(farP, farC, 'mountains_far', -30);

      // 2) Orta mesafe kayalık sırtlar (yer yer karlı tepeler)
      const midP = [], midC = [];
      for (let i = 0; i < 15; i++) {
        const ang = (i / 15) * Math.PI * 2 + 0.21 + (rnd() - 0.5) * 0.3;
        const dist = 1030 + rnd() * 290;
        const px = CX + Math.cos(ang) * dist, pz = CZ + Math.sin(ang) * dist;
        const H = 140 + rnd() * 110, R = 200 + rnd() * 130, seed = 100 + i * 5.9;
        const sl = 0.74 + rnd() * 0.11;
        pushPeak(midP, midC, {
          x: px, y0: -22, z: pz, H: H, R: R, seg: 9, rings: 5, seed: seed,
          sx: 0.95 + rnd() * 0.4, sz: 0.95 + rnd() * 0.4,
          leanX: (rnd() - 0.5) * R * 0.5, leanZ: (rnd() - 0.5) * R * 0.5,
          twist: (rnd() - 0.5) * 1.0, jag: 0.3,
          rockLit: MID_RL, rockDark: MID_RD, snowLit: SN_L, snowDark: SN_D,
          snowLine: sl, haze: 0.17
        });
        if (rnd() < 0.65) {
          const a2 = ang + (rnd() - 0.5) * 1.3, off = R * (0.45 + rnd() * 0.3);
          pushPeak(midP, midC, {
            x: px + Math.cos(a2) * off, y0: -22, z: pz + Math.sin(a2) * off,
            H: H * (0.55 + rnd() * 0.22), R: R * (0.6 + rnd() * 0.2), seg: 8, rings: 4, seed: seed + 4.7,
            sx: 0.95 + rnd() * 0.3, sz: 0.95 + rnd() * 0.3,
            leanX: (rnd() - 0.5) * R * 0.3, leanZ: (rnd() - 0.5) * R * 0.3,
            twist: (rnd() - 0.5) * 0.8, jag: 0.28,
            rockLit: MID_RL, rockDark: MID_RD, snowLit: SN_L, snowDark: SN_D,
            snowLine: sl + 0.06, haze: 0.17
          });
        }
      }
      makeMesh(midP, midC, 'mountains_mid', -20);

      // 3) Yuvarlak etek tepeleri (çam ormanı tonlarında)
      const hillP = [], hillC = [];
      for (let i = 0; i < 18; i++) {
        const ang = (i / 18) * Math.PI * 2 + (rnd() - 0.5) * 0.3;
        const dist = 650 + rnd() * 240;
        pushHill(hillP, hillC, CX + Math.cos(ang) * dist, CZ + Math.sin(ang) * dist,
          120 + rnd() * 140, 28 + rnd() * 36, 100 + rnd() * 115, i * 3.3 + 0.7, 0.1);
      }
      makeMesh(hillP, hillC, 'mountains_hills', -10);
      this.mountainStats = { farTris: farP.length / 9, midTris: midP.length / 9, hillTris: hillP.length / 9 };
    }

    /* ================= Bulutlar ================= */
    _buildClouds() {
      const rnd = U.rng(8881);
      const tex = NR.Tex.cloud();
      const tints = [0xffd1b3, 0xffb59e, 0xe6a3c9, 0xd2a8ff, 0xffc4a8];
      for (let i = 0; i < 12; i++) {
        const angle = rnd() * Math.PI * 2;
        const dist = 900 + rnd() * 1050;
        const mat = new THREE.SpriteMaterial({
          map: tex, color: tints[(rnd() * tints.length) | 0],
          transparent: true, opacity: 0.28 + rnd() * 0.34,
          depthWrite: false, fog: false, toneMapped: false
        });
        const sp = new THREE.Sprite(mat);
        sp.position.set(175 + Math.cos(angle) * dist, 150 + rnd() * 380, Math.sin(angle) * dist);
        sp.scale.set(260 + rnd() * 330, 75 + rnd() * 105, 1);
        sp.renderOrder = -50;
        this.scene.add(sp);
        this.clouds.push({ sp: sp, speed: (1.2 + rnd() * 2.4) * (rnd() > 0.5 ? 1 : -1) });
      }
    }

    /* ================= Her karede ortam güncellemesi ================= */
    update(dt, camera) {
      if (this.sky) this.sky.position.copy(camera.position);
      for (const c of this.clouds) {
        c.sp.position.x += c.speed * dt;
        if (c.sp.position.x > 1500) c.sp.position.x = -1100;
        if (c.sp.position.x < -1100) c.sp.position.x = 1500;
      }
      // Animasyonlu varlıklar: sıcak hava balonları süzülür, bayraklar dalgalanır
      const bal = this._balloonMeshes, flg = this._flagMeshes;
      if ((!bal || !bal.length) && (!flg || !flg.length)) return;
      this._propTime = (this._propTime || 0) + dt;
      const t = this._propTime;
      const dm = this._animDummy || (this._animDummy = new THREE.Object3D());
      // Kameradan uzak balon/bayrakların matrisleri her karede yeniden yazılmaz; fark edilmezler.
      const cam = camera ? camera.position : null;
      const cx = cam ? cam.x : 0, cz = cam ? cam.z : 0;
      const maxD2 = 320 * 320;
      if (bal) {
        for (let m = 0; m < bal.length; m++) {
          const e = bal[m], list = e.items;
          let touched = false;
          for (let i = 0; i < list.length; i++) {
            const it = list[i], a = it.anim;
            if (cam) {
              const dx = a.ox - cx, dz = a.oz - cz;
              if (dx * dx + dz * dz > maxD2) continue;
            }
            dm.position.set(
              a.ox + Math.sin(t * 0.12 + a.ph) * a.ax,
              a.baseY + Math.sin(t * a.sp + a.ph) * a.amp,
              a.oz + Math.cos(t * 0.10 + a.ph * 1.3) * a.az
            );
            dm.rotation.set(Math.sin(t * 0.21 + a.ph) * 0.035, a.baseRy + Math.sin(t * 0.11 + a.ph) * a.ryAmp, Math.cos(t * 0.19 + a.ph) * 0.035);
            dm.scale.set(it.sx, it.sy, it.sz);
            dm.updateMatrix();
            e.mesh.setMatrixAt(i, dm.matrix);
            touched = true;
          }
          if (touched) e.mesh.instanceMatrix.needsUpdate = true;
        }
      }
      if (flg) {
        for (let m = 0; m < flg.length; m++) {
          const e = flg[m], list = e.items;
          let touched = false;
          for (let i = 0; i < list.length; i++) {
            const it = list[i], a = it.anim;
            if (cam) {
              const dx = it.x - cx, dz = it.z - cz;
              if (dx * dx + dz * dz > maxD2) continue;
            }
            const sw = Math.sin(t * 1.75 + a.ph) + 0.45 * Math.sin(t * 3.1 + a.ph * 1.7);
            dm.position.set(it.x, it.y, it.z);
            dm.rotation.set(Math.sin(t * 1.3 + a.ph * 0.6) * 0.028, it.ry, sw * 0.06);
            dm.scale.set(it.sx, it.sy, it.sz);
            dm.updateMatrix();
            e.mesh.setMatrixAt(i, dm.matrix);
            touched = true;
          }
          if (touched) e.mesh.instanceMatrix.needsUpdate = true;
        }
      }
    }
  }

  NR.Track = Track;
})();




