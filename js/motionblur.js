/* Kamera ve araç hareketinden ekran uzayında hız tamponu */
(function () {
  'use strict';
  const settings = { enabled: false, taps: 6, interval: 1, shutter: 0.16, maxVelocity: 0.009 };
  let target = null, material = null, proxyScene = null, sceneRef = null, frame = 0, valid = false;
  let worlds = new WeakMap(), proxies = new WeakMap();
  const prevVP = new THREE.Matrix4(), currentVP = new THREE.Matrix4(), prevMVP = new THREE.Matrix4();
  const size = new THREE.Vector2(), clearColor = new THREE.Color(), camPos = new THREE.Vector3(), lastPos = new THREE.Vector3();
  function init() {
    proxyScene = new THREE.Scene();
    material = new THREE.ShaderMaterial({
      depthTest: true, depthWrite: true, side: THREE.DoubleSide, blending: THREE.NoBlending,
      uniforms: { uPrevMVP: { value: prevMVP }, uDepth: { value: null }, uSize: { value: size } },
      vertexShader: `
        uniform mat4 uPrevMVP;
        varying vec4 vNow, vPrev;
        void main() {
          vNow = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          vPrev = uPrevMVP * vec4(position, 1.0);
          gl_Position = vNow;
        }`,
      fragmentShader: `
        uniform sampler2D uDepth; uniform vec2 uSize;
        varying vec4 vNow, vPrev;
        void main() {
          vec2 uv = gl_FragCoord.xy / uSize;
          if (gl_FragCoord.z > texture2D(uDepth, uv).r + 0.00012) discard;
          vec2 vel = (vNow.xy / max(vNow.w, 0.001) - vPrev.xy / max(vPrev.w, 0.001)) * 0.5;
          gl_FragColor = vec4(clamp(vel / 0.16 + 0.5, 0.0, 1.0), 1.0, 1.0);
        }`
    });
  }
  function reset() {
    valid = false; frame = 0; worlds = new WeakMap(); proxies = new WeakMap();
    if (proxyScene) proxyScene.clear();
  }
  function prepare(game, depth) {
    if (!settings.enabled || game.state !== 'RACING') { reset(); return null; }
    if (!material) init();
    const r = game.renderer, camera = game.camera;
    r.getDrawingBufferSize(size);
    const w = Math.max(2, Math.floor(size.x * 0.5)), h = Math.max(2, Math.floor(size.y * 0.5));
    if (!target || target.width !== w || target.height !== h) {
      if (target) target.dispose();
      target = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      reset();
    }
    camera.getWorldPosition(camPos);
    if (sceneRef !== game.scene || (valid && camPos.distanceToSquared(lastPos) > 225)) {
      sceneRef = game.scene; reset();
    }
    currentVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!valid) prevVP.copy(currentVP);
    size.set(w, h); material.uniforms.uDepth.value = depth;
    proxyScene.clear();
    const visuals = game.cars.map(function (c) { return c.visual; });
    if (game.openWorld) for (const c of game.openWorld.traffic) visuals.push(c.visual);
    for (const visual of visuals) {
      if (!visual || !visual.group.visible) continue;
      visual.group.getWorldPosition(camPos);
      if (camPos.distanceToSquared(camera.position) > 6400) continue;
      visual.group.traverseVisible(function (o) {
        if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.userData.fx ||
            Array.isArray(o.material) || o.material.transparent) return;
        let proxy = proxies.get(o);
        if (!proxy) {
          proxy = new THREE.Mesh(o.geometry, material);
          proxy.matrixAutoUpdate = false; proxy.frustumCulled = false;
          proxy.onBeforeRender = function () {
            prevMVP.multiplyMatrices(prevVP, proxy.userData.previousWorld);
            material.uniformsNeedUpdate = true;
          };
          proxy.userData.previousWorld = new THREE.Matrix4();
          proxies.set(o, proxy);
        }
        const old = worlds.get(o);
        proxy.userData.previousWorld.copy(old || o.matrixWorld);
        if (!old) { const m = new THREE.Matrix4().copy(o.matrixWorld); worlds.set(o, m); }
        else old.copy(o.matrixWorld);
        proxy.matrix.copy(o.matrixWorld); proxy.matrixWorldNeedsUpdate = true;
        proxyScene.add(proxy);
      });
    }
    const oldTarget = r.getRenderTarget(), auto = r.autoClear, shadows = r.shadowMap.autoUpdate;
    const needs = r.shadowMap.needsUpdate, alpha = r.getClearAlpha();
    r.getClearColor(clearColor);
    const far = camera.far;
    try {
      camera.far = 130; camera.updateProjectionMatrix();
      r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false;
      r.setRenderTarget(target); r.setClearColor(0, 0); r.autoClear = true;
      r.render(proxyScene, camera);
    } finally {
      camera.far = far; camera.updateProjectionMatrix();
      r.setRenderTarget(oldTarget); r.setClearColor(clearColor, alpha);
      r.autoClear = auto; r.shadowMap.autoUpdate = shadows; r.shadowMap.needsUpdate = needs;
    }
    prevVP.copy(currentVP); camera.getWorldPosition(lastPos); valid = true; frame++;
    return target.texture;
  }
  NR.motionBlur = { settings: settings, prepare: prepare, reset: reset };
})();
