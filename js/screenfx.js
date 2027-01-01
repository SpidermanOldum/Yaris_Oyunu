/* NİTRO ROTASI — HDR RenderPipeline v2 (WebGL2)
   Tek sahne geçişi + derinlik dokusu (ek derinlik çizimi ve framebuffer kopyaları yok):
   HDR bloom (1/4 çözünürlük), yarım çözünürlüklü güneş ışınları, ekran uzayı AO / SSGI / ıslak zemin SSR,
   TAA, hareket bulanıklığı ve AgX ton eşleme + renk düzenleme tek çözümleme (resolve) ve tek son geçişte.
   Telefon modunda ek geçiş yok: doğrudan ACES çizimi. */
(function () {
  'use strict';
  const FX = { ao: 1.0, ssr: 0.55, dof: 0, taa: 0, ssgi: 0.14, bloom: 0.36, rays: 12, mb: 0 };
  const u_proj = new THREE.Matrix4(), u_inv = new THREE.Matrix4(), vp = new THREE.Matrix4(), prevVP = new THREE.Matrix4(), m4 = new THREE.Matrix4();
  const size = new THREE.Vector2(), v = new THREE.Vector3(), fwd = new THREE.Vector3();
  const lastCamera = new THREE.Vector3();
  let W = 0, H = 0, n = 0, fresh = true, wetness = 0, rain = 0, lastScene = null, hdr = null;
  let sceneRT = null, sceneDepth = null, bloomA = null, bloomB = null, raysRT = null, resolveRT = null, histRT = null;
  let quad = null, cam = null, mats = null, raysOn = false;

  const E = NR.Environment.prototype, envUpdate = E.update;
  E.update = function (dt) { envUpdate.call(this, dt); wetness = this.wetness; rain = this.rain; };

  function halton(i, b) { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }
  function smooth(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function halfRT(w, h, opt) {
    return new THREE.WebGLRenderTarget(w, h, Object.assign({
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type: THREE.HalfFloatType,
      depthBuffer: false, stencilBuffer: false
    }, opt || {}));
  }
  function disposeTargets() {
    for (const t of [sceneRT, bloomA, bloomB, raysRT, resolveRT, histRT]) if (t) t.dispose();
    sceneRT = sceneDepth = bloomA = bloomB = raysRT = resolveRT = histRT = null;
  }

  const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

  function init() {
    const common = { depthTest: false, depthWrite: false, blending: THREE.NoBlending };
    mats = {};

    mats.prefilter = new THREE.ShaderMaterial(Object.assign({
      uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThresh: { value: 1.0 }, uKnee: { value: 0.5 } },
      vertexShader: VS,
      fragmentShader: `
        uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThresh, uKnee; varying vec2 vUv;
        void main() {
          vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb
                 + texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
          c = min(c * 0.25, vec3(28.0));
          float br = max(c.r, max(c.g, c.b));
          float soft = clamp(br - uThresh + uKnee, 0.0, 2.0 * uKnee);
          soft = soft * soft / (4.0 * uKnee + 1e-4);
          float contrib = max(soft, br - uThresh) / max(br, 1e-4);
          gl_FragColor = vec4(c * contrib, 1.0);
        }`
    }, common));

    mats.blur = new THREE.ShaderMaterial(Object.assign({
      uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } },
      vertexShader: VS,
      fragmentShader: `
        uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
        void main() {
          vec3 c = texture2D(tSrc, vUv).rgb * 0.227027;
          c += (texture2D(tSrc, vUv + uDir * 1.3846).rgb + texture2D(tSrc, vUv - uDir * 1.3846).rgb) * 0.316216;
          c += (texture2D(tSrc, vUv + uDir * 3.2308).rgb + texture2D(tSrc, vUv - uDir * 3.2308).rgb) * 0.070270;
          gl_FragColor = vec4(c, 1.0);
        }`
    }, common));

    mats.rays = new THREE.ShaderMaterial(Object.assign({
      uniforms: { tScene: { value: null }, tDepth: { value: null }, uSun: { value: new THREE.Vector2() }, uAspect: { value: 1 },
        uTaps: { value: 12 }, uDecay: { value: 0.95 }, uNorm: { value: 10 }, uStrength: { value: 0 }, uThresh: { value: 0.9 } },
      vertexShader: VS,
      fragmentShader: `
        uniform sampler2D tScene, tDepth; uniform vec2 uSun; uniform float uAspect, uTaps, uDecay, uNorm, uStrength, uThresh;
        varying vec2 vUv;
        void main() {
          vec2 stepV = (uSun - vUv) / uTaps;
          vec2 p = vUv + stepV * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
          vec3 sum = vec3(0.0); float w = 1.0;
          for (int i = 0; i < 16; i++) {
            if (float(i) >= uTaps) break;
            if (p.x > 0.0 && p.x < 1.0 && p.y > 0.0 && p.y < 1.0) {
              float dpt = texture2D(tDepth, p).r;
              vec3 c = texture2D(tScene, p).rgb;
              float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
              vec2 d = (p - uSun) * vec2(uAspect, 1.0);
              sum += c * smoothstep(uThresh, uThresh + 0.9, lum) * step(0.9995, dpt) * exp(-dot(d, d) * 9.0) * w;
            }
            w *= uDecay;
            p += stepV;
          }
          gl_FragColor = vec4(min(sum / uNorm, vec3(6.0)) * uStrength, 1.0);
        }`
    }, common));

    mats.resolve = new THREE.ShaderMaterial(Object.assign({
      uniforms: {
        tScene: { value: null }, tDepth: { value: null }, tMotion: { value: null }, tHist: { value: null },
        uTexel: { value: new THREE.Vector2() }, uProj: { value: new THREE.Matrix4() }, uInvProj: { value: new THREE.Matrix4() },
        uProj0: { value: new THREE.Matrix4() }, uReproj: { value: new THREE.Matrix4() }, uUp: { value: new THREE.Vector3() },
        uAO: { value: 0 }, uAOq: { value: 8 }, uSSR: { value: 0 }, uSSRq: { value: 12 }, uSSGI: { value: 0 },
        uDof: { value: 0 }, uTaa: { value: 0 }, uMotion: { value: 0 }, uShutter: { value: 0.32 }, uMaxMotion: { value: 0.018 },
        uTaps: { value: 8 }, uWet: { value: 0 }, uRain: { value: 0 }, uTime: { value: 0 }, uFrame: { value: 0 }
      },
      vertexShader: VS,
      fragmentShader: `
        uniform sampler2D tScene, tDepth, tMotion, tHist;
        uniform vec2 uTexel; uniform mat4 uProj, uProj0, uInvProj, uReproj;
        uniform vec3 uUp;
        uniform float uAO, uAOq, uSSR, uSSRq, uSSGI, uDof, uTaa, uMotion, uShutter, uMaxMotion, uTaps, uWet, uRain, uTime, uFrame;
        varying vec2 vUv;
        vec3 viewPos(vec2 uv) { float d = texture2D(tDepth, uv).r; vec4 p = uInvProj * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
          vec3 base = texture2D(tScene, vUv).rgb;
          vec3 col = base;
          float depth = texture2D(tDepth, vUv).r;
          vec3 P = viewPos(vUv);
          float dist = -P.z;
          bool sky = depth > 0.99999;
          vec3 N = sky ? vec3(0.0, 1.0, 0.0) : normalize(cross(dFdx(P), dFdy(P)));

          vec4 hp = uReproj * vec4(P, 1.0), hc = uProj0 * vec4(P, 1.0);
          vec2 velocity = (hc.xy / max(hc.w, 0.001) - hp.xy / max(hp.w, 0.001)) * 0.5;
          if (uMotion > 0.0) {
            vec4 om = texture2D(tMotion, vUv);
            if (om.b > 0.5) velocity = (om.rg - 0.5) * 0.16;
          }

          // Ekran uzayı ortam örtüklemesi (zengin ve doğal temas gölgeleri)
          if (uAO > 0.0 && !sky && dist < 95.0) {
            float occ = 0.0; float a = hash(gl_FragCoord.xy + uFrame * 17.0) * 6.28318;
            vec2 vscale = vec2(uProj[0][0], uProj[1][1]) * 0.5;
            for (int i = 0; i < 8; i++) {
              if (float(i) >= uAOq) break;
              float r = (float(i) + 0.5) / uAOq; a += 2.39996;
              vec2 o = vec2(cos(a), sin(a)) * r * 1.15 * vscale / dist;
              vec3 dq = viewPos(clamp(vUv + o, vec2(0.001), vec2(0.999))) - P;
              float l = length(dq);
              occ += max(0.0, dot(N, dq / max(l, 1e-4)) - 0.10) * (1.0 - smoothstep(0.45, 2.2, l));
            }
            float ao = clamp(occ / uAOq * 3.15, 0.0, 0.88) * uAO * (1.0 - smoothstep(45.0, 95.0, dist));
            col *= 1.0 - ao;
          }

          // SSGI hafif: yakındaki parlak yüzeylerden renkli sıçrama + dikey yüzeylere gök dolgusu
          if (uSSGI > 0.0 && !sky && dist < 140.0) {
            vec3 bsum = vec3(0.0); float bw = 0.0;
            float ang = hash(gl_FragCoord.xy * 1.37 + 11.0) * 6.28318;
            float as = uTexel.y / uTexel.x;
            for (int i = 0; i < 5; i++) {
              float fi = float(i);
              float a2 = ang + fi * 1.2566;
              float rr = 0.035 + 0.028 * fi;
              vec2 uv2 = clamp(vUv + vec2(cos(a2) * as, sin(a2)) * rr, vec2(0.002), vec2(0.998));
              float dd = texture2D(tDepth, uv2).r;
              vec3 sc = min(texture2D(tScene, uv2).rgb, vec3(4.0));
              float lum = dot(sc, vec3(0.2126, 0.7152, 0.0722));
              float w = smoothstep(0.25, 1.5, lum);
              if (dd > 0.99999) w *= (1.0 - smoothstep(0.3, 0.8, N.y)) * 0.5;
              else w *= 1.0 - smoothstep(70.0, 130.0, -viewPos(uv2).z);
              bsum += sc * w; bw += w;
            }
            if (bw > 0.001) col += min(bsum / bw, vec3(2.5)) * uSSGI * 0.17;
          }

          // Islak zemin yansıması: HDR tampondan ekran uzayı ışın yürüyüşü
          if (uSSR > 0.0 && !sky && dist < 60.0 && dot(N, uUp) > 0.85) {
            vec3 V = normalize(P);
            vec3 nn = normalize(mix(N, uUp, 0.65));
            vec3 R = reflect(V, nn);
            if (R.y > 0.01) {
              float t = 0.3;
              for (int i = 0; i < 16; i++) {
                if (float(i) >= uSSRq) break;
                vec3 q = P + R * t;
                vec4 c = uProj * vec4(q, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5;
                if (c.w <= 0.0 || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
                float gap = viewPos(uv).z - q.z;
                if (gap > 0.03 && gap < 0.45 + t * 0.17) {
                  vec3 hit = texture2D(tScene, uv).rgb;
                  float fres = 0.05 + 0.95 * pow(1.0 - max(dot(-V, nn), 0.0), 4.0);
                  float edge = smoothstep(0.0, 0.07, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
                  float fade = exp(-t * 0.06);
                  col = mix(col, hit, clamp(uSSR * fres * edge * fade * (0.6 + 0.4 * uWet), 0.0, 0.86));
                  break;
                }
                t *= 1.16;
              }
            }
          }

          // Uzak alan derinliği (isteğe bağlı)
          float blur = smoothstep(120.0, 450.0, dist) * uDof * (sky ? 0.0 : 1.0);
          if (blur > 0.01) {
            vec3 s = col;
            for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854; s += texture2D(tScene, vUv + vec2(cos(a), sin(a)) * uTexel * 2.5 * blur).rgb; }
            col = mix(col, s / 9.0, blur);
          }

          // Zamansal kenar yumuşatma (hareket vektörüyle geri yansıtma + mahalle kırpma)
          if (uTaa > 0.0) {
            vec2 huv = vUv - velocity;
            if (huv.x > 0.001 && huv.x < 0.999 && huv.y > 0.001 && huv.y < 0.999) {
              vec3 lo = base, hi = base;
              for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
                vec3 s = texture2D(tScene, clamp(vUv + vec2(float(x), float(y)) * uTexel, vec2(0.001), vec2(0.999))).rgb;
                lo = min(lo, s); hi = max(hi, s);
              }
              vec3 old = texture2D(tHist, huv).rgb;
              float motionFade = 1.0 - smoothstep(0.001, 0.015, length(velocity)) * 0.96;
              col = mix(col, clamp(old, lo, hi), min(uTaa, 0.55) * motionFade);
            }
          }

          // Kamera/araç hareket bulanıklığı
          if (uMotion > 0.0) {
            vec2 smear = velocity * uShutter;
            smear *= min(1.0, uMaxMotion / max(length(smear), 0.00001));
            if (length(smear) > max(uTexel.x, uTexel.y) * 0.5) {
              vec3 sum = col; float wt = 1.0;
              for (int i = 0; i < 8; i++) {
                if (float(i) >= uTaps) break;
                float t = (float(i) + 0.5) / uTaps - 0.5;
                vec2 q = clamp(vUv + smear * t, vec2(0.001), vec2(0.999));
                float dz = abs(viewPos(q).z - P.z);
                float wq = 1.0 - smoothstep(0.5, 2.5 + dist * 0.02, dz);
                sum += texture2D(tScene, q).rgb * wq; wt += wq;
              }
              col = sum / wt;
            }
          }
          gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
        }`
    }, common));

    mats.final = new THREE.ShaderMaterial(Object.assign({
      uniforms: {
        tColor: { value: null }, tBloom: { value: null }, tRays: { value: null }, uTexel: { value: new THREE.Vector2() },
        uTime: { value: 0 }, uExposure: { value: 1.2 }, uBloom: { value: 0.3 }, uRays: { value: 0 }, uNight: { value: 0 },
        uSharpen: { value: 0.22 }, uSat: { value: 1.08 }, uContrast: { value: 1.04 }, uVig: { value: 0.12 }, uGrain: { value: 0 }, uWarm: { value: 0.25 }, uSpeed: { value: 0 }
      },
      vertexShader: VS,
      fragmentShader: `
        uniform sampler2D tColor, tBloom, tRays;
        uniform vec2 uTexel;
        uniform float uTime, uExposure, uBloom, uRays, uNight, uSharpen, uSat, uContrast, uVig, uGrain, uWarm, uSpeed;
        varying vec2 vUv;
        const mat3 LINEAR_REC2020_TO_LINEAR_SRGB = mat3(
          vec3(1.6605, -0.1246, -0.0182),
          vec3(-0.5876, 1.1329, -0.1006),
          vec3(-0.0728, -0.0083, 1.1187)
        );
        const mat3 LINEAR_SRGB_TO_LINEAR_REC2020 = mat3(
          vec3(0.6274, 0.0691, 0.0164),
          vec3(0.3293, 0.9195, 0.0880),
          vec3(0.0433, 0.0113, 0.8956)
        );
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        vec3 agxContrast(vec3 x) {
          vec3 x2 = x * x, x4 = x2 * x2;
          return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
        }
        vec3 AgX(vec3 color) {
          const mat3 AgXInsetMatrix = mat3(
            vec3(0.856627153315983, 0.137318972929847, 0.11189821299995),
            vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903),
            vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859)
          );
          const mat3 AgXOutsetMatrix = mat3(
            vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826),
            vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294),
            vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405)
          );
          const float AgxMinEv = -12.47393;
          const float AgxMaxEv = 4.026069;
          color = LINEAR_SRGB_TO_LINEAR_REC2020 * color;
          color *= uExposure;
          color = AgXInsetMatrix * color;
          color = max(color, vec3(1e-10));
          color = log2(color);
          color = clamp((color - AgxMinEv) / (AgxMaxEv - AgxMinEv), 0.0, 1.0);
          color = agxContrast(color);
          // AgX "punchy" görünüm: gölgeleri ezmeden kontrast ve renk canlılığı
          color = pow(max(vec3(0.0), color), vec3(1.18));
          float l0 = dot(color, vec3(0.2126, 0.7152, 0.0722));
          color = mix(vec3(l0), color, 1.34);
          color = AgXOutsetMatrix * color;
          color = pow(max(vec3(0.0), color), vec3(2.2));
          color = LINEAR_REC2020_TO_LINEAR_SRGB * color;
          return max(color, vec3(0.0));
        }
        vec3 toSRGB(vec3 c) {
          return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
        }
        void main() {
          vec3 c = texture2D(tColor, vUv).rgb;
          vec3 nb = texture2D(tColor, vUv + vec2(uTexel.x, 0.0)).rgb + texture2D(tColor, vUv - vec2(uTexel.x, 0.0)).rgb
                  + texture2D(tColor, vUv + vec2(0.0, uTexel.y)).rgb + texture2D(tColor, vUv - vec2(0.0, uTexel.y)).rgb;
          c += (c - nb * 0.25) * uSharpen * 0.55;
          c += texture2D(tBloom, vUv).rgb * uBloom;
          if (uRays > 0.0) c += texture2D(tRays, vUv).rgb * uRays;
          c = toSRGB(clamp(AgX(c), 0.0, 1.0));
          // sinematik renk düzenleme (sRGB uzayında, eski postFx ile aynı anlam)
          c = (c - 0.5) * uContrast + 0.5;
          float l = dot(clamp(c, 0.0, 1.0), vec3(0.299, 0.587, 0.114));
          c = mix(vec3(l), c, uSat);
          float sh = (1.0 - smoothstep(0.0, 0.55, l)) * uWarm;
          float hi = smoothstep(0.42, 1.0, l) * uWarm;
          c.r += hi * 0.045 - sh * 0.018;
          c.g += hi * 0.012 + sh * 0.008;
          c.b += sh * 0.042 - hi * 0.048;
          // gece: sadece en ezilmiş siyahlara çok hafif derinlik ver (gökyüzü ve gölgeler gerçekten karanlık kalsın)
          c += vec3(0.0012, 0.0018, 0.0036) * uNight * (1.0 - smoothstep(0.0, 0.22, l));
          vec2 dir = vUv - 0.5;
          c *= 1.0 - uVig * smoothstep(0.30, 0.78, length(dir * vec2(1.0, 0.92)));
          float g = hash(floor(vUv / uTexel) + floor(uTime * 24.0) * 0.137) - 0.5;
          c += g * uGrain * (1.0 - 0.5 * l);
          gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
        }`
    }, common));

    quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mats.prefilter);
    quad.frustumCulled = false;
    cam = new THREE.Camera();
  }

  function hdrReady(r) {
    if (hdr === null || hdr.renderer !== r) {
      hdr = { renderer: r, ok: !!(r.capabilities && r.capabilities.isWebGL2 &&
        (r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float'))) };
    }
    return hdr.ok;
  }

  function ensureTargets() {
    if (sceneRT && W === sceneRT.width && H === sceneRT.height) return;
    disposeTargets();
    sceneDepth = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
    sceneDepth.minFilter = sceneDepth.magFilter = THREE.NearestFilter;
    sceneRT = halfRT(W, H, { depthBuffer: true, depthTexture: sceneDepth });
    resolveRT = halfRT(W, H);
    histRT = halfRT(W, H);
    const bw = Math.max(1, Math.ceil(W / 4)), bh = Math.max(1, Math.ceil(H / 4));
    bloomA = halfRT(bw, bh);
    bloomB = halfRT(bw, bh);
    raysRT = halfRT(bw, bh);
    fresh = true;
  }

  NR.screenFx = function (game, cfg) {
    const r = game.renderer, scene = game.scene, camera = game.camera;
    if (scene !== lastScene || camera.position.distanceToSquared(lastCamera) > 900) {
      fresh = true; lastScene = scene;
      if (NR.motionBlur) NR.motionBlur.reset();
    }
    lastCamera.copy(camera.position);
    if (NR.updateVisualRealism) NR.updateVisualRealism(game);

    if (!cfg.grade || !hdrReady(r)) {
      if (NR.motionBlur) NR.motionBlur.reset();
      if (r.toneMapping !== THREE.ACESFilmicToneMapping) r.toneMapping = THREE.ACESFilmicToneMapping;
      r.toneMappingExposure = (NR.exposureACES !== undefined ? NR.exposureACES : 1.0);
      r.setRenderTarget(null);
      r.render(scene, camera);
      fresh = true; n = 0;
      return;
    }
    if (r.toneMapping !== THREE.NoToneMapping) r.toneMapping = THREE.NoToneMapping;
    if (!quad) init();
    r.getDrawingBufferSize(size);
    W = Math.max(1, Math.floor(size.x)); H = Math.max(1, Math.floor(size.y));
    if (W < 4 || H < 4) return;
    ensureTargets();

    const ms = NR.motionBlur && NR.motionBlur.settings;
    const motionOn = !!(ms && ms.enabled && FX.mb);
    const taaOn = FX.taa > 0.01;
    const prevTarget = r.getRenderTarget();
    const auto = r.autoClear;

    // 1) Tek sahne geçişi: HDR doğrusal hedef + derinlik dokusu (TAA için yarım piksel kaydırma)
    n = n % 16 + 1;
    if (taaOn) camera.setViewOffset(W, H, (halton(n, 2) - 0.5) * 0.65, (halton(n, 3) - 0.5) * 0.65, W, H);
    r.autoClear = true;
    r.setRenderTarget(sceneRT);
    r.render(scene, camera);
    u_proj.copy(camera.projectionMatrix); u_inv.copy(camera.projectionMatrixInverse);
    camera.clearViewOffset();
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    r.setRenderTarget(null);
    r.autoClear = false;

    // 2) Nesne hareket vektörleri (yalnızca açıksa; proxy sahne geçişi)
    const motion = motionOn ? NR.motionBlur.prepare(game, sceneRT.depthTexture) : null;

    // 3) HDR bloom: 1/4 çözünürlükte eşik + ayrık Gauss (2 tur)
    const t = performance.now() * 0.001;
    const bw = bloomA.width, bh = bloomA.height;
    let m = mats.prefilter;
    m.uniforms.tSrc.value = sceneRT.texture;
    m.uniforms.uTexel.value.set(1 / W, 1 / H);
    m.uniforms.uThresh.value = 1.0; m.uniforms.uKnee.value = 0.5;
    quad.material = m; r.setRenderTarget(bloomA); r.render(quad, cam);

    m = mats.blur;
    for (let round = 0; round < 2; round++) {
      const spread = round === 0 ? 1.0 : 2.15;
      m.uniforms.tSrc.value = bloomA.texture; m.uniforms.uDir.value.set(spread / bw, 0);
      quad.material = m; r.setRenderTarget(bloomB); r.render(quad, cam);
      m.uniforms.tSrc.value = bloomB.texture; m.uniforms.uDir.value.set(0, spread / bh);
      r.setRenderTarget(bloomA); r.render(quad, cam);
    }

    // 4) Güneş ışınları: 1/4 çözünürlük, sadece güneşe bakarken ve gündüz
    raysOn = false;
    const rayPower = NR.godRayPower || 0;
    if (FX.rays > 0 && rayPower > 0.015) {
      camera.getWorldDirection(fwd);
      const facing = THREE.MathUtils.smoothstep(fwd.dot(NR.godRayDirection), 0.2, 0.75);
      const strength = rayPower * facing;
      if (strength > 0.01) {
        v.copy(camera.position).addScaledVector(NR.godRayDirection, 1000).project(camera);
        const taps = Math.max(4, Math.min(16, FX.rays | 0));
        const decay = Math.pow(0.95, 16 / taps);
        const norm = (1 - Math.pow(decay, taps)) / (1 - decay);
        m = mats.rays;
        m.uniforms.tScene.value = sceneRT.texture; m.uniforms.tDepth.value = sceneRT.depthTexture;
        m.uniforms.uSun.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
        m.uniforms.uAspect.value = W / H;
        m.uniforms.uTaps.value = taps; m.uniforms.uDecay.value = decay; m.uniforms.uNorm.value = norm;
        m.uniforms.uStrength.value = strength * 2.2;
        quad.material = m; r.setRenderTarget(raysRT); r.render(quad, cam);
        raysOn = true;
      }
    }

    // 5) Çözümleme: AO + SSGI + SSR + DoF + TAA + hareket bulanıklığı (geçmiş tamponla ping-pong)
    m = mats.resolve;
    const u = m.uniforms;
    u.tScene.value = sceneRT.texture; u.tDepth.value = sceneRT.depthTexture;
    u.tHist.value = histRT.texture; u.tMotion.value = motion || sceneRT.depthTexture;
    u.uTexel.value.set(1 / W, 1 / H);
    u.uProj.value.copy(u_proj); u.uInvProj.value.copy(u_inv); u.uProj0.value.copy(u_proj);
    u.uReproj.value.multiplyMatrices(prevVP, camera.matrixWorld);
    u.uUp.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
    const aoTaps = FX.ao >= 0.7 ? 8 : FX.ao >= 0.45 ? 6 : 4;
    u.uAO.value = FX.ao; u.uAOq.value = aoTaps;
    u.uSSR.value = FX.ssr * smooth(0.15, 0.75, wetness);
    u.uSSRq.value = FX.ssr >= 0.7 ? 16 : FX.ssr >= 0.45 ? 12 : 8;
    u.uSSGI.value = FX.ssgi; u.uDof.value = FX.dof;
    u.uTaa.value = (taaOn && !fresh) ? FX.taa : 0;
    u.uMotion.value = motion ? 1 : 0;
    u.uShutter.value = ms ? ms.shutter : 0.16;
    u.uMaxMotion.value = ms ? ms.maxVelocity : 0.009;
    u.uTaps.value = ms ? Math.max(2, Math.min(8, ms.taps)) : 6;
    u.uWet.value = wetness; u.uRain.value = rain; u.uTime.value = t; u.uFrame.value = n;
    quad.material = m; r.setRenderTarget(resolveRT); r.render(quad, cam);

    // 6) Son geçiş: bloom + ışın + AgX + renk düzenleme + sRGB kodlama
    const pf = (NR.postFx && NR.postFx.settings) || null;
    m = mats.final;
    const f = m.uniforms;
    f.tColor.value = resolveRT.texture; f.tBloom.value = bloomA.texture; f.tRays.value = raysRT.texture;
    f.uTexel.value.set(1 / W, 1 / H);
    f.uTime.value = t;
    f.uExposure.value = (NR.exposure !== undefined ? NR.exposure : 1.2);
    f.uBloom.value = FX.bloom * (pf ? 1.0 : 1.0);
    f.uRays.value = raysOn ? 1.0 : 0.0;
    f.uNight.value = NR.nightFactor !== undefined ? NR.nightFactor : 0;
    f.uSharpen.value = pf ? pf.sharpen : 0.22;
    f.uSat.value = pf ? pf.saturation * 1.06 : 1.10;
    f.uContrast.value = pf ? pf.contrast * 1.02 : 1.04;
    f.uVig.value = pf ? pf.vignette : 0.12;
    f.uGrain.value = pf ? pf.grain : 0;
    f.uWarm.value = pf ? pf.warm : 0.25;
    f.uSpeed.value = NR.speedFX ? NR.speedFX.value : 0;
    quad.material = m;
    r.setRenderTarget(null);
    r.render(quad, cam);

    r.setRenderTarget(prevTarget);
    r.autoClear = auto;
    const tmp = histRT; histRT = resolveRT; resolveRT = tmp;
    prevVP.copy(vp);
    fresh = false;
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
    const uni = { uTime: { value: 0 }, uRain: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uDay: { value: 1 } };
    const water = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), new THREE.ShaderMaterial({ uniforms: uni,
      vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `
        uniform float uTime, uRain, uDay; uniform vec3 uSun; varying vec2 vUv; varying vec3 vW;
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
          vec3 sunC = mix(vec3(0.85, 0.52, 0.42), vec3(0.35, 0.42, 0.55), uDay);
          vec3 zen = mix(vec3(0.05, 0.08, 0.16), vec3(0.16, 0.30, 0.55), uDay);
          float sl = pow(max(dot(R, normalize(uSun)), 0.0), 90.0);
          vec3 sky = mix(sunC, zen, clamp(R.y * 2.2, 0.0, 1.0)) + vec3(1.0, 0.85, 0.7) * sl * uDay * 1.5;
          float r = length(vUv - 0.5) * 2.0;
          vec3 body = mix(vec3(0.008, 0.04, 0.055), vec3(0.09, 0.17, 0.13), smoothstep(0.4, 0.98, r));
          vec3 col = mix(body, sky, fres);
          float foam = smoothstep(0.965, 0.995, r + (sin(p.x * 0.61 + p.y * 0.37 + uTime) + sin(p.y * 1.13 - p.x * 0.29 - uTime * 0.7)) * 0.008);
          gl_FragColor = vec4(mix(col, vec3(0.75), foam * 0.7), 1.0);
        }` }));
    water.rotation.x = -Math.PI / 2;
    water.position.set(best[0], 0.07, best[1]);
    water.onBeforeRender = function () {
      uni.uTime.value = performance.now() / 1000; uni.uRain.value = rain;
      if (NR.godRayDirection) uni.uSun.value.copy(NR.godRayDirection);
      uni.uDay.value = NR.daylight !== undefined ? NR.daylight : 1;
    };
    track.scene.add(water);
    NR.lake = { x: best[0], z: best[1], radius: radius };
  };
})();
