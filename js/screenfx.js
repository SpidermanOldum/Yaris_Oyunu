/* NİTRO ROTASI — SSAO, SSR (ıslak zemin), uzak DoF, TAA ve göl. Ekran efektleri yalnızca bilgisayarda. */
(function () {
  'use strict';
  const touch = matchMedia('(pointer: coarse)').matches;
  const FX = { ao: 0.75, ssr: 0.5, dof: 0, taa: 0.72 };   // 0 = kapalı
  const u_proj = new THREE.Matrix4(), u_inv = new THREE.Matrix4(), size = new THREE.Vector2(), zero = new THREE.Vector2(), vp = new THREE.Matrix4(), prevVP = new THREE.Matrix4();
  let rt, frame, history, mat, quad, cam, depthMat, n = 0, fresh = true, wetness = 0, rain = 0, lastScene = null;
  const lastCamera = new THREE.Vector3();

  const E = NR.Environment.prototype, envUpdate = E.update;
  E.update = function (dt) { envUpdate.call(this, dt); wetness = this.wetness; rain = this.rain; };

  function halton(i, b) { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }

  function init() {
    depthMat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false,
      uniforms: { tFrame: { value: null }, tHist: { value: null }, tDepth: { value: null }, tMotion: { value: null }, uMotion: { value: 0 }, uShutter: { value: 0 }, uMaxMotion: { value: 0.018 }, uTaps: { value: 8 }, uTexel: { value: new THREE.Vector2() },
        uProj: { value: new THREE.Matrix4() }, uInvProj: { value: new THREE.Matrix4() }, uProj0: { value: new THREE.Matrix4() }, uReproj: { value: new THREE.Matrix4() },
        uUp: { value: new THREE.Vector3() }, uAO: { value: 0 }, uSSR: { value: 0 }, uDof: { value: 0 }, uTaa: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        uniform sampler2D tFrame, tHist, tDepth, tMotion; uniform vec2 uTexel; uniform mat4 uProj, uProj0, uInvProj, uReproj;
        uniform vec3 uUp; uniform float uAO, uSSR, uDof, uTaa, uMotion, uShutter, uMaxMotion, uTaps; varying vec2 vUv;
        vec3 viewPos(vec2 uv) { vec4 p = uInvProj * vec4(vec3(uv, texture2D(tDepth, uv).r) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
          vec3 col = texture2D(tFrame, vUv).rgb;
          float depth = texture2D(tDepth, vUv).r;
          vec3 P = viewPos(vUv);
          vec3 N = normalize(cross(dFdx(P), dFdy(P)));
          float dist = -P.z;
          vec4 hp = uReproj * vec4(P, 1.0), hc = uProj0 * vec4(P, 1.0);
          vec2 velocity = (hc.xy / max(hc.w, 0.001) - hp.xy / max(hp.w, 0.001)) * 0.5;
          if (uMotion > 0.0) {
            vec4 objectMotion = texture2D(tMotion, vUv);
            if (objectMotion.b > 0.5) velocity = (objectMotion.rg - 0.5) * 0.16;
          }
          if (uAO > 0.0 && dist < 90.0) {                    // ambient occlusion
            float occ = 0.0, a = hash(gl_FragCoord.xy) * 6.283;
            for (int i = 0; i < 12; i++) {
              float r = (float(i) + 0.5) / 12.0; a += 2.39996;
              vec2 o = vec2(cos(a), sin(a)) * r * 0.9 * vec2(uProj[0][0], uProj[1][1]) * 0.5 / dist;
              vec3 d = viewPos(vUv + o) - P; float l = length(d);
              occ += max(0.0, dot(N, d / max(l, 1e-4)) - 0.12) * (1.0 - smoothstep(0.5, 1.6, l));
            }
            col *= 1.0 - clamp(occ / 12.0 * 2.2, 0.0, 0.8) * uAO * (1.0 - smoothstep(50.0, 90.0, dist));
          }
          if (uSSR > 0.0 && depth < 1.0 && dist < 70.0 && dot(N, uUp) > 0.92) {  // ıslak zemin yansıması
            vec3 V = normalize(P), R = reflect(V, uUp); float t = 0.35;
            for (int i = 0; i < 28; i++) {
              vec3 q = P + R * t; vec4 c = uProj * vec4(q, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5;
              if (c.w <= 0.0 || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
              float gap = viewPos(uv).z - q.z;
              if (gap > 0.02 && gap < 0.4 + t * 0.15) {
                float fres = 0.12 + 0.88 * pow(1.0 - max(dot(-V, uUp), 0.0), 4.0);
                float edge = smoothstep(0.0, 0.12, min(uv.x, 1.0 - uv.x)) * (1.0 - smoothstep(0.8, 1.0, uv.y));
                col = mix(col, texture2D(tFrame, uv).rgb, clamp(uSSR * fres * edge * 2.0, 0.0, 0.7));
                break;
              }
              t *= 1.17;
            }
          }
          float blur = smoothstep(120.0, 450.0, dist) * uDof * step(depth, 0.99999);  // uzak alan derinliği
          if (blur > 0.01) {
            vec3 s = col;
            for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854; s += texture2D(tFrame, vUv + vec2(cos(a), sin(a)) * uTexel * 2.5 * blur).rgb; }
            col = mix(col, s / 9.0, blur);
          }
          if (uTaa > 0.0) {                                   // zamansal kenar yumuşatma
            vec2 huv = vUv - velocity;
            if (huv.x > 0.0 && huv.x < 1.0 && huv.y > 0.0 && huv.y < 1.0) {
              vec3 lo = texture2D(tFrame, vUv).rgb, hi = lo;
              for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
                vec3 s = texture2D(tFrame, vUv + vec2(x, y) * uTexel).rgb; lo = min(lo, s); hi = max(hi, s);
              }
              vec3 old = texture2D(tHist, huv).rgb;
              col = mix(col, clamp(old, min(lo, col), max(hi, col)), uTaa * (1.0 - smoothstep(0.002, 0.025, length(velocity)) * 0.8));
            }
          }
          if (uMotion > 0.0) {
            vec2 smear = velocity * uShutter;
            smear *= min(1.0, uMaxMotion / max(length(smear), 0.00001));
            if (length(smear) > max(uTexel.x, uTexel.y) * 0.55) {
              vec3 sum = col; float weight = 1.0;
              for (int i = 0; i < 12; i++) {
                if (float(i) >= uTaps) break;
                float t = (float(i) + 0.5) / uTaps - 0.5;
                vec2 q = clamp(vUv + smear * t, vec2(0.001), vec2(0.999));
                float dz = abs(viewPos(q).z - P.z);
                float w = 1.0 - smoothstep(0.5, 2.5 + dist * 0.02, dz);
                sum += texture2D(tFrame, q).rgb * w; weight += w;
              }
              col = sum / weight;
            }
          }
          gl_FragColor = vec4(col, 1.0);
        }` });
    quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    cam = new THREE.Camera();
  }

  NR.screenFx = function (game, cfg) {
    const r = game.renderer, scene = game.scene, camera = game.camera;
    if (scene !== lastScene || camera.position.distanceToSquared(lastCamera) > 225) {
      fresh = true; lastScene = scene;
      if (NR.motionBlur) NR.motionBlur.reset();
    }
    lastCamera.copy(camera.position);
    if (NR.updateVisualRealism) NR.updateVisualRealism(game);
    if (!cfg.grade) { if (NR.motionBlur) NR.motionBlur.reset(); r.render(scene, camera); fresh = true; return; }
    if (!mat) init();
    r.getDrawingBufferSize(size);
    if (!rt || frame.image.width !== size.x || frame.image.height !== size.y) {
      if (rt) { rt.dispose(); frame.dispose(); history.dispose(); }
      rt = new THREE.WebGLRenderTarget(size.x, size.y, { depthTexture: new THREE.DepthTexture(size.x, size.y, THREE.UnsignedIntType) });
      frame = new THREE.FramebufferTexture(size.x, size.y);
      history = new THREE.FramebufferTexture(size.x, size.y);
      history.minFilter = history.magFilter = THREE.LinearFilter;
      fresh = true;
    }
    n = n % 8 + 1;
    if (FX.taa) camera.setViewOffset(size.x, size.y, halton(n, 2) - 0.5, halton(n, 3) - 0.5, size.x, size.y);
    r.render(scene, camera);
    r.copyFramebufferToTexture(zero, frame);

    const hidden = [], override = scene.overrideMaterial, background = scene.background;
    scene.traverseVisible(function (o) {
      if (o.isPoints || o.isLine || (o.material && [].concat(o.material)[0].transparent)) hidden.push(o);
    });
    hidden.forEach(function (o) { o.visible = false; });
    scene.overrideMaterial = depthMat; scene.background = null;
    r.shadowMap.needsUpdate = false;
    // Derinlik geçişi yalnızca AO/yansımanın ulaştığı mesafeyi çizer (uzak her şey frustum dışında kalır)
    const far = camera.far;
    camera.far = 130; camera.updateProjectionMatrix();
    u_proj.copy(camera.projectionMatrix); u_inv.copy(camera.projectionMatrixInverse);
    r.setRenderTarget(rt); r.clear(); r.render(scene, camera); r.setRenderTarget(null);
    camera.far = far; camera.updateProjectionMatrix();
    scene.overrideMaterial = override; scene.background = background;
    hidden.forEach(function (o) { o.visible = true; });

    const u = mat.uniforms;
    u.uProj.value.copy(u_proj);
    u.uInvProj.value.copy(u_inv);
    u.uProj0.value.copy(u_proj);
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    u.uReproj.value.multiplyMatrices(prevVP, camera.matrixWorld);
    const motion = NR.motionBlur && !fresh ? NR.motionBlur.prepare(game, rt.depthTexture) : null;
    const ms = NR.motionBlur && NR.motionBlur.settings;
    u.tMotion.value = motion || frame;
    u.uMotion.value = motion ? 1 : 0;
    u.uShutter.value = ms ? ms.shutter : 0;
    u.uMaxMotion.value = ms ? ms.maxVelocity : 0.018;
    u.uTaps.value = ms ? Math.max(2, Math.min(12, ms.taps)) : 8;
    camera.clearViewOffset();
    u.uUp.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
    u.tFrame.value = frame; u.tHist.value = history; u.tDepth.value = rt.depthTexture;
    u.uTexel.value.set(1 / size.x, 1 / size.y);
    u.uAO.value = FX.ao; u.uDof.value = FX.dof;
    u.uSSR.value = FX.ssr * THREE.MathUtils.smoothstep(wetness, 0.2, 0.8);
    u.uTaa.value = fresh ? 0 : FX.taa;
    const auto = r.autoClear;
    r.autoClear = false;
    r.render(quad, cam);
    r.autoClear = auto;
    if (FX.taa) r.copyFramebufferToTexture(zero, history);
    prevVP.copy(vp); fresh = false;
  };
  NR.screenFx.settings = FX;
  NR.screenFxSettings = FX;

  // Göl: pistten en uzak boş noktaya; dalga, Fresnel, derinlik rengi, kıyı köpüğü, yağmur halkaları
  const grass = NR.buildGrass;
  NR.buildGrass = function (track) {
    grass(track);
    if (track.cfg.theme !== 'circuit') return;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, best = null, far = 0;
    for (let i = 0; i < track.N; i++) { x0 = Math.min(x0, track.px[i]); x1 = Math.max(x1, track.px[i]); z0 = Math.min(z0, track.pz[i]); z1 = Math.max(z1, track.pz[i]); }
    for (let x = x0; x <= x1; x += 8) for (let z = z0; z <= z1; z += 8) {
      let d = 1e9;
      for (let i = 0; i < track.N; i += 6) d = Math.min(d, Math.hypot(x - track.px[i], z - track.pz[i]));
      if (d > far) { far = d; best = [x, z]; }
    }
    const radius = Math.min(34, far - 18);
    if (!best || radius < 8) return;
    const uni = { uTime: { value: 0 }, uRain: { value: 0 } };
    const water = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), new THREE.ShaderMaterial({ uniforms: uni,
      vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `
        uniform float uTime, uRain; varying vec2 vUv; varying vec3 vW;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          vec2 p = vW.xz; vec2 g = vec2(0.0);
          for (int i = 0; i < 4; i++) {
            float f = 0.5 + float(i) * 0.55; vec2 d = vec2(cos(float(i) * 2.1), sin(float(i) * 2.1));
            g += d * cos(dot(p, d) * f + uTime * (1.1 + float(i) * 0.4) + 2.5 * sin(dot(p, d.yx) * 0.23 + float(i))) * 0.04 / (1.0 + float(i) * 0.5);
          }
          vec2 cell = floor(p), c = fract(p) - 0.5; float t = fract(uTime * 1.3 + h(cell)), l = length(c);
          g += c / max(l, 0.01) * sin((l - t * 0.5) * 40.0) * exp(-abs(l - t * 0.5) * 18.0) * (1.0 - t) * uRain * 0.35;
          vec3 N = normalize(vec3(-g.x, 1.0, -g.y)), V = normalize(cameraPosition - vW), R = reflect(-V, N);
          float fres = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
          vec3 sky = mix(vec3(0.85, 0.52, 0.42), vec3(0.16, 0.24, 0.45), clamp(R.y * 2.2, 0.0, 1.0));
          float r = length(vUv - 0.5) * 2.0;
          vec3 body = mix(vec3(0.008, 0.04, 0.055), vec3(0.09, 0.17, 0.13), smoothstep(0.4, 0.98, r));
          vec3 col = mix(body, sky, fres);
          float foam = smoothstep(0.965, 0.995, r + (sin(p.x * 0.61 + p.y * 0.37 + uTime) + sin(p.y * 1.13 - p.x * 0.29 - uTime * 0.7)) * 0.008);
          gl_FragColor = vec4(mix(col, vec3(0.75), foam * 0.7), 1.0);
        }` }));
    water.rotation.x = -Math.PI / 2;
    water.position.set(best[0], 0.07, best[1]);
    water.onBeforeRender = function () { uni.uTime.value = performance.now() / 1000; uni.uRain.value = rain; };
    track.scene.add(water);
    NR.lake = { x: best[0], z: best[1], radius: radius };
  };
})();
