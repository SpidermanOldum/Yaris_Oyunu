/* NİTRO ROTASI — sinematik son işlem: keskinleştirme, renk düzenleme, vinyet, kromatik sapma, film greni (bilgisayar modu) */
(function () {
  'use strict';
  const settings = {
    enabled: true,
    sharpen: 0.22,
    saturation: 1.04,
    contrast: 1.02,
    vignette: 0.12,
    aberration: 0,
    grain: 0,
    warm: 0.25
  };
  const size = new THREE.Vector2(), zero = new THREE.Vector2();
  let tex = null, quad = null, cam = null, mat = null;

  function init() {
    mat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: {
        tFrame: { value: null }, uTexel: { value: new THREE.Vector2() }, uTime: { value: 0 },
        uSharpen: { value: settings.sharpen }, uSat: { value: settings.saturation }, uContrast: { value: settings.contrast },
        uVig: { value: settings.vignette }, uCA: { value: settings.aberration }, uGrain: { value: settings.grain },
        uWarm: { value: settings.warm }
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        uniform sampler2D tFrame;
        uniform vec2 uTexel;
        uniform float uTime, uSharpen, uSat, uContrast, uVig, uCA, uGrain, uWarm;
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
          vec2 dir = vUv - 0.5;
          float r2 = dot(dir, dir);
          // Kromatik sapma: merkezden uzaklaştıkça kırmızı/mavi kanallar hafifçe ayrılır.
          vec2 ca = dir * r2 * uCA * 0.014;
          vec3 c;
          c.r = texture2D(tFrame, vUv + ca).r;
          c.g = texture2D(tFrame, vUv).g;
          c.b = texture2D(tFrame, vUv - ca).b;
          // Keskinleştirme (unsharp mask)
          vec3 nb = texture2D(tFrame, vUv + vec2(uTexel.x, 0.0)).rgb + texture2D(tFrame, vUv - vec2(uTexel.x, 0.0)).rgb
                  + texture2D(tFrame, vUv + vec2(0.0, uTexel.y)).rgb + texture2D(tFrame, vUv - vec2(0.0, uTexel.y)).rgb;
          c += (c - nb * 0.25) * uSharpen;
          // Kontrast + doygunluk
          c = clamp(c, 0.0, 1.5);
          c = (c - 0.5) * uContrast + 0.5;
          float l = dot(clamp(c, 0.0, 1.0), vec3(0.299, 0.587, 0.114));
          c = mix(vec3(l), c, uSat);
          // Sinema tonu: gölgeler soğuk (mavi), ışıklar sıcak (turuncu)
          float sh = (1.0 - smoothstep(0.0, 0.55, l)) * uWarm;
          float hi = smoothstep(0.42, 1.0, l) * uWarm;
          c.r += hi * 0.050 - sh * 0.020;
          c.g += hi * 0.014 + sh * 0.008;
          c.b += sh * 0.046 - hi * 0.050;
          // Vinyet
          float vd = length(dir * vec2(1.0, 0.92));
          c *= 1.0 - uVig * smoothstep(0.30, 0.78, vd);
          // Film greni (yavaşça titrer)
          float g = hash(floor(vUv / uTexel) + floor(uTime * 24.0) * 0.137) - 0.5;
          c += g * uGrain * (1.0 - 0.5 * l);
          gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
        }`
    });
    quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    cam = new THREE.Camera();
  }

  NR.postFx = function (renderer) {
    if (!settings.enabled) return;
    renderer.getDrawingBufferSize(size);
    if (size.x < 2 || size.y < 2) return;
    if (!quad) init();
    if (!tex || tex.image.width !== size.x || tex.image.height !== size.y) {
      if (tex) tex.dispose();
      tex = new THREE.FramebufferTexture(size.x, size.y);
      mat.uniforms.tFrame.value = tex;
    }
    mat.uniforms.uTexel.value.set(1 / size.x, 1 / size.y);
    mat.uniforms.uTime.value = performance.now() * 0.001;
    mat.uniforms.uSharpen.value = settings.sharpen;
    mat.uniforms.uSat.value = settings.saturation;
    mat.uniforms.uContrast.value = settings.contrast;
    mat.uniforms.uVig.value = settings.vignette;
    mat.uniforms.uCA.value = settings.aberration;
    mat.uniforms.uGrain.value = settings.grain;
    mat.uniforms.uWarm.value = settings.warm;
    renderer.copyFramebufferToTexture(zero, tex);
    const oldTarget = renderer.getRenderTarget();
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    try {
      renderer.setRenderTarget(null);
      renderer.render(quad, cam);
    } finally {
      renderer.setRenderTarget(oldTarget);
      renderer.autoClear = auto;
    }
  };
  NR.postFx.settings = settings;
})();
