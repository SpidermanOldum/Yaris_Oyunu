/* NİTRO ROTASI — araç altı temas gölgesi ve fareyle serbest kamera */
(function () {
  'use strict';
  let shadowMat = null, geo = null;
  function blobMat() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 8, 64, 64, 64);
    g.addColorStop(0, 'rgba(0,0,0,0.92)'); g.addColorStop(0.55, 'rgba(0,0,0,0.7)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  }
  const make = NR.createCar;
  NR.createCar = function (def, isPlayer) {
    const car = make(def, isPlayer);
    if (!shadowMat) { shadowMat = blobMat(); geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2); geo.userData.shared = true; shadowMat.userData.shared = true; }
    const add = function (x, z, w, l) {
      const m = new THREE.Mesh(geo, shadowMat);
      m.position.set(x, 0.035, z); m.scale.set(w, 1, l); m.renderOrder = 1; m.userData.fx = true;
      car.group.add(m);
    };
    add(0, 0, 2.7, 5.4);                                       // gövde altı
    car.wheels.forEach(function (w) { add(w.pivot.position.x, w.pivot.position.z, 0.75, 1.05); });  // lastik teması
    return car;
  };
  NR.createCar.formalBase = make.formalBase;

  // Fare: sürükle = etrafa bak, tekerlek = yakınlaş, çift tık = sıfırla. Sürerken 2.5 sn sonra arkaya döner.
  let yaw = 0, pitch = 0, zoom = 1, drag = false, idle = 0, last = performance.now();
  const blocked = 'button, select, input, a, .screen.active, #touch';
  addEventListener('pointerdown', function (e) {
    if (e.pointerType !== 'mouse' || (e.target.closest && e.target.closest(blocked))) return;
    drag = true; e.preventDefault();
  });
  addEventListener('pointerup', function () { drag = false; });
  addEventListener('blur', function () { drag = false; });
  addEventListener('pointermove', function (e) {
    if (!drag) return;
    yaw -= e.movementX * 0.006;
    pitch = Math.max(-0.25, Math.min(1.1, pitch + e.movementY * 0.004));
    idle = 0;
  });
  addEventListener('wheel', function (e) {
    if (e.target.closest && e.target.closest('.screen.active, select')) return;
    zoom = Math.max(0.6, Math.min(2.5, zoom * (e.deltaY > 0 ? 1.1 : 0.9)));
  }, { passive: true });
  addEventListener('dblclick', function () { yaw = pitch = 0; zoom = 1; });
  addEventListener('contextmenu', function (e) { if (!e.target.closest('.screen.active')) e.preventDefault(); });

  const basePos = new THREE.Vector3(), baseQ = new THREE.Quaternion(), applied = new THREE.Vector3(), target = new THREE.Vector3(), off = new THREE.Vector3();
  let moved = false;
  const fx = NR.screenFx;
  NR.screenFx = function (game, cfg) {
    const cam = game.camera, p = game.player, now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (moved && cam.position.equals(applied)) { cam.position.copy(basePos); cam.quaternion.copy(baseQ); }  // oyun kamerayı güncellemediyse geri al
    moved = false;
    if (document.getElementById('screen-menu').classList.contains('active')) { yaw = pitch = 0; zoom = 1; }
    else if (p && p.visual) {
      idle += dt;
      if (!drag && idle > 2.5 && Math.abs(p.speed || 0) > 4) {
        const back = Math.exp(-2.5 * dt);
        yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw)) * back; pitch *= back;
      }
      if (yaw || pitch || zoom !== 1) {
        basePos.copy(cam.position); baseQ.copy(cam.quaternion);
        target.copy(p.visual.group.position); target.y += 1;
        off.copy(cam.position).sub(target);
        const r = Math.max(3, off.length()) * zoom;
        const a = Math.atan2(off.x, off.z) + yaw;
        const e = Math.max(0.03, Math.min(1.35, Math.asin(off.y / Math.max(0.01, off.length())) + pitch));
        cam.position.set(target.x + Math.sin(a) * Math.cos(e) * r, target.y + Math.sin(e) * r, target.z + Math.cos(a) * Math.cos(e) * r);
        cam.lookAt(target);
        cam.updateMatrixWorld();
        applied.copy(cam.position); moved = true;
      }
    }
    fx(game, cfg);
  };
})();
