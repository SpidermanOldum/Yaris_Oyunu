/* NİTRO ROTASI — görüş mesafesi: sisi yaklaştırır, sisin ardındaki nesneleri çizmez */
(function () {
  'use strict';
  // [sisin tamamen kapattığı mesafe, nesnelerin çizildiği en uzak mesafe] (metre)
  const LIMIT = { pc: [600, 560], mobile: [300, 270] };
  const c = new THREE.Vector3();
  let scene = null, list = [], frame = 0;

  function collect(game) {
    const cars = new Set();
    (game.cars || []).forEach(function (car) { if (car.visual) car.visual.group.traverse(function (o) { cars.add(o); }); });
    list = [];
    game.scene.traverse(function (o) {
      if (!o.isMesh || !o.frustumCulled || cars.has(o)) return;
      if (o.isInstancedMesh) { if (!o.boundingSphere) o.computeBoundingSphere(); }
      else if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const s = o.isInstancedMesh ? o.boundingSphere : o.geometry.boundingSphere;
      if (s && s.radius > 0 && s.radius < 450) list.push(o);   // gökyüzü, arazi ve dağlar hariç
    });
  }

  const fx = NR.screenFx;
  NR.screenFx = function (game, cfg) {
    const mobile = game.settings.mode === 'mobile', lim = LIMIT[mobile ? 'mobile' : 'pc'], fog = game.scene.fog;
    if (fog) {                                   // hava sistemi her karede yazdığı için burada sınırlanır
      fog.far = Math.min(fog.far, lim[0]);
      fog.near = Math.min(fog.near, lim[0] * 0.3);
    }
    NR.treeNear = mobile ? 16 : 40;          // tam modelli ağaç menzili
    NR.detailScale = mobile ? 0.45 : 0.75;   // çalı, çiçek, çit gibi küçük nesneler
    const grass = game.scene.getObjectByName('nr-grass');
    if (grass) grass.geometry.instanceCount = Math.round(grass.userData.full * (mobile ? 0.35 : 0.7));
    if (scene !== game.scene || frame % 180 === 0) { scene = game.scene; collect(game); }
    if (frame++ % 6 === 0) {
      const p = game.camera.position;
      for (const o of list) {
        const s = o.isInstancedMesh ? o.boundingSphere : o.geometry.boundingSphere;
        c.copy(s.center).applyMatrix4(o.matrixWorld);
        // Katman kullanılır: diğer sistemlerin visible ayarıyla çakışmaz
        if (c.distanceTo(p) - s.radius > lim[1]) o.layers.disable(0); else o.layers.enable(0);
      }
    }
    fx(game, cfg);
  };
})();
