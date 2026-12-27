/* NİTRO ROTASI — nesne ve kamera hareketinden ekran uzayında hareket bulanıklığı */
(function () {
  'use strict';

  const settings = { enabled: true, shutter: 0.7, max: 0.045, taps: 12, interval: 1 };
  const size = new THREE.Vector2();
  const origin = new THREE.Vector2();
  const vp = new THREE.Matrix4();
  const clear = new THREE.Color();
  const frustum = new THREE.Frustum();
  const history = new WeakMap();
  const changed = [];   // her karede yeniden doldurulur, tahsis yok
  const active = [];
  let velocity, composite, target, frame, quad, screenCamera;
  let lastTime = 0, serial = 0, runFrame = 0;

  function init() {
    velocity = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uPrev: { value: new THREE.Matrix4() },
        uScale: { value: 1 },
        uRange: { value: settings.max },
        uMap: { value: null },
        uAlphaMap: { value: null },
        uUseMap: { value: false },
        uUseAlphaMap: { value: false },
        uAlphaTest: { value: 0 }
      },
      vertexShader: `
        uniform mat4 uPrev;
        varying vec4 vNow, vOld;
        varying vec2 vUv;
        void main() {
          vec4 p = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            p = instanceMatrix * p;
          #endif
          vNow = projectionMatrix * modelViewMatrix * p;
          vOld = uPrev * p;
          vUv = uv;
          gl_Position = vNow;
        }`,
      fragmentShader: `
        uniform float uScale, uRange, uAlphaTest;
        uniform sampler2D uMap, uAlphaMap;
        uniform bool uUseMap, uUseAlphaMap;
        varying vec4 vNow, vOld;
        varying vec2 vUv;
        void main() {
          float alpha = 1.0;
          if (uUseMap) alpha *= texture2D(uMap, vUv).a;
          if (uUseAlphaMap) alpha *= texture2D(uAlphaMap, vUv).g;
          if (alpha < uAlphaTest) discard;
          vec2 v = vec2(0.0);
          if (vOld.w > 0.001 && vNow.w > 0.001) {
            v = (vNow.xy / vNow.w - vOld.xy / vOld.w) * 0.5 * uScale;
            v *= min(1.0, uRange / max(length(v), 0.000001));
          }
          gl_FragColor = vec4(vec2(128.0 / 255.0) + v / uRange * (127.0 / 255.0), 0.0, 1.0);
        }`
    });
    composite = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: {
        tFrame: { value: null }, tVelocity: { value: null },
        uRange: { value: settings.max }, uTexel: { value: new THREE.Vector2() }, uTaps: { value: 12 }
      },
      vertexShader: `varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        uniform sampler2D tFrame, tVelocity;
        uniform float uRange, uTaps;
        uniform vec2 uTexel;
        varying vec2 vUv;
        vec2 decodeVelocity(vec4 c) {
          return (c.xy - vec2(128.0 / 255.0)) * (255.0 / 127.0) * uRange;
        }
        void main() {
          vec4 center = texture2D(tVelocity, vUv);
          vec2 v = decodeVelocity(center);
          vec3 original = texture2D(tFrame, vUv).rgb;
          if (center.a < 0.5 || length(v / uTexel) < 1.0) {
            gl_FragColor = vec4(original, 1.0);
            return;
          }
          vec3 sum = vec3(0.0);
          float weight = 0.0;
          for (int i = 0; i < 12; i++) {
            if (float(i) >= uTaps) break;
            float t = float(i) / max(uTaps - 1.0, 1.0) - 0.5;
            vec2 uvSample = clamp(vUv + v * t, uTexel * 0.5, 1.0 - uTexel * 0.5);
            vec4 s = texture2D(tVelocity, uvSample);
            vec2 sv = decodeVelocity(s);
            // Farklı hareket yönlerindeki yüzeylerin renklerini karıştırma.
            float w = s.a * (1.0 - smoothstep(uRange * 0.12, uRange * 0.45, length(sv - v)));
            sum += texture2D(tFrame, uvSample).rgb * w;
            weight += w;
          }
          gl_FragColor = vec4(weight > 0.001 ? sum / weight : original, 1.0);
        }`
    });
    target = new THREE.WebGLRenderTarget(1, 1, {
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
      depthBuffer: true, stencilBuffer: false
    });
    quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), composite);
    quad.frustumCulled = false;
    screenCamera = new THREE.Camera();
  }

  NR.motionBlur = function (renderer, camera, scene) {
    const now = performance.now();
    if (!settings.enabled) { lastTime = now; return; }
    if (!velocity) init();
    renderer.getDrawingBufferSize(size);
    if (size.x < 1 || size.y < 1) return;
    let resized = false;
    if (!frame || frame.image.width !== size.x || frame.image.height !== size.y) {
      if (frame) frame.dispose();
      frame = new THREE.FramebufferTexture(size.x, size.y);
      target.setSize(Math.max(1, Math.ceil(size.x / 2)), Math.max(1, Math.ceil(size.y / 2)));
      resized = true;
    }
    // interval > 1: hız (geometri) geçişi yalnızca belirli karelerde çizilir, bileşim her karede sürer.
    const every = Math.max(1, settings.interval | 0);
    const doVelocity = resized || every === 1 || (runFrame++ % every) === 0;
    const dt = lastTime ? (now - lastTime) / 1000 : 0;
    if (doVelocity) { lastTime = now; serial++; }

    if (doVelocity) {
      velocity.uniforms.uScale.value = dt > 0.001 && dt < 0.1
        ? Math.min(2, settings.shutter / (60 * dt)) : 0;
      velocity.uniforms.uRange.value = Math.max(0.001, settings.max);
      composite.uniforms.uRange.value = velocity.uniforms.uRange.value;
      camera.updateMatrixWorld();
      vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(vp);

      const oldTarget = renderer.getRenderTarget();
      const auto = renderer.autoClear;
      const shadowUpdate = renderer.shadowMap.autoUpdate;
      const shadowNeedsUpdate = renderer.shadowMap.needsUpdate;
      const alpha = renderer.getClearAlpha();
      renderer.getClearColor(clear);
      const background = scene.background;
      const override = scene.overrideMaterial;
      changed.length = 0;
      active.length = 0;

      try {
        renderer.copyFramebufferToTexture(origin, frame);
        renderer.shadowMap.autoUpdate = false;
        renderer.shadowMap.needsUpdate = false;
        scene.background = null;
        scene.traverseVisible(function (obj) {
          if (!obj.material) return;
          const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
          if (!obj.isMesh || materials.some(function (m) { return m.transparent || m.depthWrite === false; })) {
            changed.push({ obj: obj, visible: obj.visible });
            obj.visible = false;
            return;
          }
          if (obj.frustumCulled && !frustum.intersectsObject(obj)) return;
          let h = history.get(obj);
          if (!h) {
            h = { previous: new THREE.Matrix4(), current: new THREE.Matrix4(), serial: -1 };
            history.set(obj, h);
          }
          h.current.multiplyMatrices(vp, obj.matrixWorld);
          if (h.serial !== serial - 1 || dt >= 0.1 || dt <= 0.001) h.previous.copy(h.current);
          const callback = obj.onBeforeRender;
          changed.push({ obj: obj, callback: callback });
          active.push(h);
          obj.onBeforeRender = function (r, s, c, geometry, material, group) {
            const original = materials[group && group.materialIndex != null ? group.materialIndex : 0] || materials[0];
            const u = velocity.uniforms;
            u.uPrev.value.copy(h.previous);
            u.uAlphaTest.value = original.alphaTest || 0;
            u.uUseMap.value = !!(original.map && original.alphaTest);
            u.uUseAlphaMap.value = !!(original.alphaMap && original.alphaTest);
            u.uMap.value = original.map || null;
            u.uAlphaMap.value = original.alphaMap || null;
            velocity.uniformsNeedUpdate = true;
          };
        });
        scene.overrideMaterial = velocity;
        renderer.setRenderTarget(target);
        renderer.setClearColor(0x000000, 0);
        renderer.autoClear = true;
        renderer.render(scene, camera);
        for (const h of active) {
          h.previous.copy(h.current);
          h.serial = serial;
        }
      } finally {
        scene.overrideMaterial = override;
        scene.background = background;
        for (const item of changed) {
          if ('callback' in item) item.obj.onBeforeRender = item.callback;
          else item.obj.visible = item.visible;
        }
        renderer.setRenderTarget(oldTarget);
        renderer.setClearColor(clear, alpha);
        renderer.autoClear = auto;
        renderer.shadowMap.autoUpdate = shadowUpdate;
        renderer.shadowMap.needsUpdate = shadowNeedsUpdate;
      }
    } else {
      // Hız geçişi atlanan kare: güncel kareyi kopyala, önceki hız dokusuyla bileş.
      renderer.copyFramebufferToTexture(origin, frame);
    }

    composite.uniforms.tFrame.value = frame;
    composite.uniforms.tVelocity.value = target.texture;
    composite.uniforms.uTexel.value.set(1 / size.x, 1 / size.y);
    composite.uniforms.uTaps.value = Math.max(2, Math.min(12, settings.taps | 0));
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    try { renderer.render(quad, screenCamera); }
    finally { renderer.autoClear = auto; }
  };

  NR.motionBlur.settings = settings;
})();

