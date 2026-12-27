/* NİTRO ROTASI — god rays: parlak gökyüzünü güneşten dışa doğru saçar; cisimler ışını keser */
(function () {
  'use strict';
  const RAY = { strength: 0.85, threshold: 0.42, taps: 48 }; // güç, parlaklık eşiği, örnek sayısı
  const SUN = new THREE.Vector3(-0.52, 0.10, -0.85).normalize();
  NR.godRayDirection = SUN;
  NR.godRayPower = 1;
  const size = new THREE.Vector2(), zero = new THREE.Vector2(), v = new THREE.Vector3(), f = new THREE.Vector3();
  let tex = null, quad, cam, mat;

  // Örnek sayısı değişince adım aralığı, sönüm ve toplam normalizasyon aynı görünümü koruyacak şekilde ayarlanır.
  function rayTaps(n) {
    n = Math.max(4, Math.min(48, n | 0));
    const decay = Math.pow(0.975, 48 / n);
    const sumAll = (1 - Math.pow(0.975, 48)) / (1 - 0.975);
    const sumNow = (1 - Math.pow(decay, n)) / (1 - decay);
    RAY.taps = n;
    if (mat) {
      mat.uniforms.uTaps.value = n;
      mat.uniforms.uDecay.value = decay;
      mat.uniforms.uNorm.value = 12.0 * (sumNow / sumAll);
    }
  }
  NR.setGodRaySamples = function (n) { rayTaps(n); };

  NR.godRays = function (renderer, camera) {
    camera.getWorldDirection(f);
    const facing = THREE.MathUtils.smoothstep(f.dot(SUN), 0.25, 0.75);
    if (facing <= 0 || NR.godRayPower <= 0.01) return;
    renderer.getDrawingBufferSize(size);
    if (!mat) {
      mat = new THREE.ShaderMaterial({
        transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { tFrame: { value: null }, uSun: { value: new THREE.Vector2() }, uAspect: { value: 1 },
          uPower: { value: 0 }, uThresh: { value: RAY.threshold },
          uTaps: { value: 48 }, uDecay: { value: 0.975 }, uNorm: { value: 12 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `
          uniform sampler2D tFrame; uniform vec2 uSun; uniform float uAspect, uPower, uThresh, uTaps, uDecay, uNorm;
          varying vec2 vUv;
          void main() {
            vec2 stepV = (uSun - vUv) / uTaps;
            vec2 p = vUv + stepV * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
            float sum = 0.0, weight = 1.0;
            for (int i = 0; i < 48; i++) {
              if (float(i) >= uTaps) break;
              if (p.x > 0.0 && p.x < 1.0 && p.y > 0.0 && p.y < 1.0) {
                vec3 c = texture2D(tFrame, p).rgb;
                vec2 d = (p - uSun) * vec2(uAspect, 1.0);
                sum += smoothstep(uThresh, uThresh + 0.4, dot(c, vec3(0.299, 0.587, 0.114))) * exp(-dot(d, d) * 14.0) * weight;
              }
              weight *= uDecay;
              p += stepV;
            }
            gl_FragColor = vec4(vec3(1.0, 0.72, 0.45) * sum / uNorm, uPower);
          }` });
      quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
      quad.frustumCulled = false;
      cam = new THREE.Camera();
      rayTaps(RAY.taps);
    }
    if (!tex || tex.image.width !== size.x || tex.image.height !== size.y) {
      if (tex) tex.dispose();
      tex = new THREE.FramebufferTexture(size.x, size.y);
      mat.uniforms.tFrame.value = tex;
    }
    v.copy(camera.position).addScaledVector(SUN, 1000).project(camera);
    mat.uniforms.uSun.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
    mat.uniforms.uAspect.value = size.x / size.y;
    mat.uniforms.uPower.value = RAY.strength * facing * NR.godRayPower;
    renderer.copyFramebufferToTexture(zero, tex);
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(quad, cam);
    renderer.autoClear = auto;
  };
})();
