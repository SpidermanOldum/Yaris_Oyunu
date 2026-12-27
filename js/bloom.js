/* NİTRO ROTASI — bloom: parlak bölgelerden yumuşak ışık taşması (bilgisayar modu) */
(function () {
  'use strict';
  const settings = { enabled: true, strength: 0.6, threshold: 0.66, knee: 0.22, taps: 6 };
  const size = new THREE.Vector2(), zero = new THREE.Vector2();
  let frame = null, rtA = null, rtB = null, quad = null, cam = null, matBright = null, matBlur = null, matComp = null;

  function init() {
    const vs = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    matBright = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { tFrame: { value: null }, uTexel: { value: new THREE.Vector2() }, uThresh: { value: settings.threshold }, uKnee: { value: settings.knee } },
      vertexShader: vs,
      fragmentShader: `
        uniform sampler2D tFrame; uniform vec2 uTexel; uniform float uThresh, uKnee; varying vec2 vUv;
        void main() {
          vec3 c = texture2D(tFrame, vUv + uTexel * vec2(-0.5, -0.5)).rgb + texture2D(tFrame, vUv + uTexel * vec2(0.5, -0.5)).rgb
                 + texture2D(tFrame, vUv + uTexel * vec2(-0.5, 0.5)).rgb + texture2D(tFrame, vUv + uTexel * vec2(0.5, 0.5)).rgb;
          c *= 0.25;
          float l = dot(c, vec3(0.299, 0.587, 0.114));
          gl_FragColor = vec4(c * smoothstep(uThresh, uThresh + uKnee, l), 1.0);
        }`
    });
    matBlur = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } },
      vertexShader: vs,
      fragmentShader: `
        uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
        void main() {
          vec3 c = texture2D(tSrc, vUv).rgb * 0.227027;
          c += (texture2D(tSrc, vUv + uDir * 1.3846).rgb + texture2D(tSrc, vUv - uDir * 1.3846).rgb) * 0.316216;
          c += (texture2D(tSrc, vUv + uDir * 3.2308).rgb + texture2D(tSrc, vUv - uDir * 3.2308).rgb) * 0.070270;
          gl_FragColor = vec4(c, 1.0);
        }`
    });
    matComp = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { tBloom: { value: null }, uStrength: { value: settings.strength } },
      vertexShader: vs,
      fragmentShader: 'uniform sampler2D tBloom; uniform float uStrength; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(tBloom, vUv).rgb * uStrength, 1.0); }'
    });
    quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), matBright);
    quad.frustumCulled = false;
    cam = new THREE.Camera();
  }

  NR.bloom = function (renderer) {
    if (!settings.enabled) return;
    renderer.getDrawingBufferSize(size);
    if (size.x < 2 || size.y < 2) return;
    if (!quad) init();
    if (!frame || frame.image.width !== size.x || frame.image.height !== size.y) {
      if (frame) frame.dispose();
      frame = new THREE.FramebufferTexture(size.x, size.y);
      const w = Math.max(1, Math.ceil(size.x / 4)), h = Math.max(1, Math.ceil(size.y / 4));
      const opt = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false };
      if (rtA) { rtA.dispose(); rtB.dispose(); }
      rtA = new THREE.WebGLRenderTarget(w, h, opt);
      rtB = new THREE.WebGLRenderTarget(w, h, opt);
    }
    renderer.copyFramebufferToTexture(zero, frame);
    const oldTarget = renderer.getRenderTarget();
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    try {
      matBright.uniforms.tFrame.value = frame;
      matBright.uniforms.uTexel.value.set(1 / size.x, 1 / size.y);
      matBright.uniforms.uThresh.value = settings.threshold;
      matBright.uniforms.uKnee.value = settings.knee;
      quad.material = matBright;
      renderer.setRenderTarget(rtA);
      renderer.clear();
      renderer.render(quad, cam);
      const bw = 1 / rtA.width, bh = 1 / rtA.height, rounds = Math.max(1, Math.min(8, settings.taps | 0));
      quad.material = matBlur;
      for (let i = 0; i < rounds; i++) {
        const s = 1 + i * 0.85;
        matBlur.uniforms.tSrc.value = rtA.texture; matBlur.uniforms.uDir.value.set(bw * s, 0);
        renderer.setRenderTarget(rtB); renderer.render(quad, cam);
        matBlur.uniforms.tSrc.value = rtB.texture; matBlur.uniforms.uDir.value.set(0, bh * s);
        renderer.setRenderTarget(rtA); renderer.render(quad, cam);
      }
      matComp.uniforms.tBloom.value = rtA.texture;
      matComp.uniforms.uStrength.value = settings.strength;
      quad.material = matComp;
      renderer.setRenderTarget(null);
      renderer.render(quad, cam);
    } finally {
      renderer.setRenderTarget(oldTarget);
      renderer.autoClear = auto;
    }
  };
  NR.bloom.settings = settings;
})();
