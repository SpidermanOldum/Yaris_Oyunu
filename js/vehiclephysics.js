(function () {
  'use strict';
  const U = NR.U, P = NR.CFG.physics;
  const ratios = [3.45, 2.32, 1.72, 1.34, 1.08, 0.88];
  // [ağırlık, motor torku, sürükleme alanı, tutuş çarpanı]
  const profiles = {
    hyper: [1420, 570, 0.32, 1.02], wedge: [1360, 540, 0.30, 1.00],
    rally: [1250, 455, 0.38, 1.07], gt: [1620, 590, 0.34, 1.00], stock: [1550, 490, 0.44, 0.97]
  };
  const carInfo = {
    hyper: { desc: 'Dengeli hiper spor: yüksek son hız, güçlü fren ve kontrollü viraj.' },
    wedge: { desc: 'En hızlı düz çizgi: hafif gövde, çevik direksiyon, düşük ağırlık.' },
    rally: { desc: 'En yüksek yol tutuşu: yağmur, kar ve toprakta fark yaratır.' },
    gt: { desc: 'Uzun yol canavarı: yüksek tork, stabil ve konforlu hızlı sürüş.' },
    stock: { desc: 'Klasik yarış efsanesi: ağırdır ama sürüşü öngörülebilir.' }
  };

  // Menüdeki araç kartı için 0-100 arası görsel puanlar (fizik profilinden türetilir)
  NR.carStats = function (style) {
    const p = profiles[style] || profiles.hyper;
    const pw = p[1] / p[0], top = pw / (p[2] * 2.1);
    return {
      speed: Math.round(U.clamp(18 + (top - 0.30) / (0.66 - 0.30) * 78, 12, 100)),
      accel: Math.round(U.clamp(12 + (pw - 0.30) / (0.42 - 0.30) * 83, 12, 100)),
      grip: Math.round(U.clamp(15 + (p[3] - 0.95) / (1.09 - 0.95) * 84, 12, 100)),
      desc: (carInfo[style] || carInfo.hyper).desc
    };
  };

  // Hıza ve lastik tutuşuna bağlı direksiyon ile yanal hız modeli.
  function playerHandling(car, initialVf, finalVf, initialVl, mu, speed, hb, dt) {
    const wb = P.wheelBase, lr = wb * 0.57;
    const count = Math.max(1, Math.ceil(dt * 120)), h = dt / count;
    let vf = initialVf, vl = initialVl, yaw = car.yaw, omega = -car.yawVelocity;
    let lateral = 0;
    const dv = (finalVf - initialVf) / count;
    const longG = Math.min(0.8, Math.abs(finalVf - initialVf) / dt / (9.81 * mu * 1.2));
    const circle = Math.sqrt(1 - longG * longG);
    let steerAngle = 0;
    for (let i = 0; i < count; i++) {
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const v = Math.abs(vf);
      const grip = 9.81 * mu * (2.15 + Math.min(0.40, v * v * 0.00008)) * circle;
      const wheelAngle = car.steer * 0.72;
      const kinematicRate = v * Math.tan(0.72) / wb;
      const gripRate = grip / Math.max(2.5, v);
      const rate = kinematicRate / Math.sqrt(1 + Math.pow(kinematicRate / gripRate, 2));
      const targetOmega = Math.sign(vf) * car.steer * rate * (hb ? 1.18 : 1.02);
      const nextOmega = omega + (targetOmega - omega) * (1 - Math.exp(-(hb ? 9 : 18) * h));
      // El freni arka aksın yanal tutuşunu azaltır. Normal sürüşte kayma bastırılır.
      const drift = Math.min(1, v / 12) * (hb ? 0.20 : 0.035);
      const targetVl = nextOmega * lr - Math.sign(nextOmega) * v * drift;
      const ay = U.clamp(nextOmega * vf + (targetVl - vl) * (hb ? 4 : 9), -grip, grip);
      lateral = ay;
      steerAngle = wheelAngle * (1 - 0.72 * U.clamp(v / 55, 0, 1));
      let wx = fx * (vf + dv) + rx * (vl + ay * h), wz = fz * (vf + dv) + rz * (vl + ay * h);
      // Yanal lastik kuvveti tek başına aracın kinetik enerjisini artırmasın.
      const maxSpeed = Math.max(0, Math.hypot(vf, vl) + Math.abs(vf + dv) - Math.abs(vf));
      const actualSpeed = Math.hypot(wx, wz);
      if (actualSpeed > maxSpeed && actualSpeed > 0) {
        wx *= maxSpeed / actualSpeed; wz *= maxSpeed / actualSpeed;
      }
      yaw -= nextOmega * h;
      const nx = -Math.sin(yaw), nz = -Math.cos(yaw);
      vf = wx * nx + wz * nz;
      vl = wx * Math.cos(yaw) - wz * Math.sin(yaw);
      omega = nextOmega;
      car.x += wx * h; car.z += wz * h;
      car.vx = wx; car.vz = wz;
    }
    car.yaw = yaw; car.yawVelocity = -omega;
    car.vf = vf; car.vl = vl; car.speed = Math.hypot(car.vx, car.vz);
    car.slip = Math.abs(vl);
    car.lateralAcceleration = lateral;
    car.steerAngle = steerAngle;
  }

  function reset(car) {
    const p = profiles[car.def.style] || profiles.hyper;
    car.mass = p[0]; car.engineTorque = p[1]; car.dragArea = p[2] * 2.1; car.gripMul = p[3] || 1;
    car.gear = 1; car.rpm = 900; car.shiftTimer = 0; car.fuel = 55;
    car.damage = 0; car.tireWear = 0; car.damageCooldown = 0;
    car.acceleration = 0; car.lateralAcceleration = 0; car.yawVelocity = 0;
    car.steerAngle = 0; car.pedalGas = 0; car.pedalBrake = 0; car.reverseHold = 0;
    car.suspension = { heave: 0, velocity: 0, pitch: 0, pitchV: 0, roll: 0, rollV: 0 };
    car.vy = 0; car.airborne = false; car.airTime = 0;
    car._visPitch = null; car._visRoll = null;
    repairVisual(car.visual);
  }

  function step(game, car, inp, dt) {
    if (dt <= 0) return;
    const fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw);
    const rx = Math.cos(car.yaw), rz = -Math.sin(car.yaw);
    let vf = car.vx * fx + car.vz * fz, vl = car.vx * rx + car.vz * rz;
    const before = vf, speed = Math.abs(vf);
    const surface = game._open ? game.openWorld.surfInfo(car.surf || 0) : null;
    const dirt = surface ? surface.grip : game.track.cfg.theme === 'terrain' ? 0.72 : 1;
    const climate = game.environment;
    const weatherGrip = climate ? climate.grip : 1;
    const mu = Math.max(0.25, dirt * weatherGrip * (1 - car.tireWear * 0.25));
    car.traction = mu;
    // Araç kimliği: oyuncunun lastik tutuşu seçtiği araca göre hafifçe değişir.
    const muDrive = car.isPlayer ? Math.min(1.08, mu * (car.gripMul || 1)) : mu;
    // Oyuncu direksiyonu arcade ayarlı; rakiplerin sürüşü değişmez
    const H = car.isPlayer ? { rate: 10, base: 3.2, div: 28, corner: 1.6, response: 14, grip: 1.45 }
      : { rate: P.steerRate, base: P.yawBase, div: P.yawSpeedDiv, corner: 1, response: 8, grip: 1 };
    const steerRate = car.isPlayer ? (Math.abs(inp.steer || 0) < Math.abs(car.steer) ? 28 : 22) : H.rate;
    car.steer += U.clamp((inp.steer || 0) - car.steer, -steerRate * dt, steerRate * dt);
    car.shiftTimer = Math.max(0, car.shiftTimer - dt);
    car.damageCooldown = Math.max(0, car.damageCooldown - dt);
    const wheelR = car.visual.wheelRadius || P.wheelRadius;
    let throttle = car.fuel > 0 ? U.clamp(inp.throttle || 0, 0, 1) : 0;
    let brake = U.clamp(inp.brake || 0, 0, 1);
    const hb = !!inp.handbrake;
    if (car.isPlayer) {
      car.pedalGas = U.damp(car.pedalGas || 0, throttle, throttle ? 12 : 18, dt);
      car.pedalBrake = U.damp(car.pedalBrake || 0, brake, brake ? 16 : 22, dt);
      if (car.pedalGas < 0.002 && !throttle) car.pedalGas = 0;
      if (car.pedalBrake < 0.002 && !brake) car.pedalBrake = 0;
      car.reverseHold = brake > 0.5 && vf < 0.5 ? (car.reverseHold || 0) + dt : 0;
      throttle = car.fuel > 0 ? car.pedalGas : 0; brake = car.pedalBrake;
    }
    // Havadayken tekerlek tutunamaz: motor/fren kuvveti yok, yalnızca hava direnci ve hafif aerodinamik yönelim.
    if (car.airborne) {
      const ad = 0.5 * 1.225 * car.dragArea / car.mass;
      const sp = Math.hypot(car.vx, car.vz);
      if (sp > 0.001) {
        const k = Math.max(0, sp - ad * sp * sp * dt) / sp;
        car.vx *= k; car.vz *= k;
      }
      const spN = Math.hypot(car.vx, car.vz);
      const yawRate = -car.steer * Math.min(0.55, spN * 0.012) * (car.isPlayer ? 1.25 : 0.7);
      car.yawVelocity = U.damp(car.yawVelocity || 0, yawRate, 2.2, dt);
      car.yaw += car.yawVelocity * dt;
      car.x += car.vx * dt; car.z += car.vz * dt;
      const nfx = -Math.sin(car.yaw), nfz = -Math.cos(car.yaw);
      const nrx = Math.cos(car.yaw), nrz = -Math.sin(car.yaw);
      car.vf = car.vx * nfx + car.vz * nfz;
      car.vl = car.vx * nrx + car.vz * nrz;
      car.speed = Math.hypot(car.vx, car.vz);
      car.slip = Math.abs(car.vl) * 0.25;
      car.acceleration = 0; car.lateralAcceleration = 0;
      car.braking = false; car.handbrake = false; car.throttle = 0;
      car.steerAngle = car.steer * 0.18;
      car.rpm = U.damp(car.rpm, Math.min(7200, 1400 + throttle * Math.max(0, 1 - car.speed / 40) * 2600 + car.speed * 25), 2.5, dt);
      return;
    }
    let rpm = Math.max(900, speed / wheelR * 9.5493 * ratios[car.gear - 1] * 3.4);
    if (car.shiftTimer === 0) {
      if (rpm > 6900 && car.gear < 6) { car.gear++; car.shiftTimer = 0.18; }
      else if (rpm < 2400 && car.gear > 1) { car.gear--; car.shiftTimer = 0.14; }
    }
    rpm = Math.max(900 + throttle * Math.max(0, 1 - speed / 6) * 1900,
      speed / wheelR * 9.5493 * ratios[car.gear - 1] * 3.4);
    car.rpm = U.damp(car.rpm, Math.min(7800, rpm), 12, dt);
    const torqueCurve = U.clamp(1 - Math.pow((car.rpm - 4500) / 5600, 2), 0.45, 1);
    const driveForce = car.engineTorque * torqueCurve * ratios[car.gear - 1] * 3.4 * 0.88 / wheelR;
    const engineHealth = 1 - car.damage * 0.68;
    const power = car.power || 1;
    let drive = car.shiftTimer > 0 ? 0 : driveForce / car.mass * throttle * power * engineHealth;
    if (car.rpm > 7550) drive *= 0.2;
    const limit = 9.81 * muDrive * (1.15 + speed * speed * 0.00008);
    drive = Math.min(drive, limit);
    if (car.boost && throttle > 0) drive = Math.min(limit * 1.22, drive + P.nitroAccel * engineHealth);
    if (throttle && vf < -0.3) vf = Math.min(0, vf + 22 * mu * dt);
    else vf += drive * dt;
    if (brake) {
      if (vf > 0.3) vf = Math.max(0, vf - Math.min(30 * (1 - car.damage * 0.3), limit * 1.9) * brake * dt);
      else if (!throttle && car.fuel > 0 && (!car.isPlayer || car.reverseHold > 0.22)) {
        vf = Math.max(-P.reverseMax, vf - P.reverseAccel * brake * engineHealth * dt);
      }
    }
    if (hb) vf -= Math.sign(vf) * Math.min(Math.abs(vf), P.handbrakeDecel * mu * dt);
    let grade = 0;
    if (game._open) grade = (game.openWorld.heightAt(car.x + fx * 2.5, car.z + fz * 2.5) - car.y) / 2.5;
    else grade = game.track.gradeAt(car.s) * Math.cos(U.wrapAngle(car.yaw - game.track.yaw[car.idx]));
    const aero = 0.5 * 1.225 * car.dragArea * vf * Math.abs(vf) / car.mass;
    const rolling = Math.sign(vf) * Math.min(Math.abs(vf) / dt, 0.14 + (surface ? surface.drag * speed : 0));
    vf -= (aero + rolling + (throttle === 0 ? 0.024 * vf : 0) + 9.81 * grade) * dt;
    if (!throttle && !brake && Math.abs(vf) < 0.14) vf = 0;
    if (car.isPlayer) {
      playerHandling(car, before, vf, vl, muDrive, speed, hb, dt);
      car.acceleration = (car.vf - before) / dt;
      car.braking = brake > 0.1 && car.vf > 0.3 || hb && speed > 0.8;
      car.handbrake = hb; car.throttle = throttle;
      car.fuel = Math.max(0, car.fuel - dt * (0.0005 + throttle * (car.rpm / 7000) * 0.011 + (car.boost ? 0.014 : 0)));
      car.tireWear = Math.min(1, car.tireWear + dt * (0.000025 + Math.abs(car.slip) * speed * 0.0000075 + (hb && speed > 4 ? 0.00045 : 0)));
      return;
    }
    const friction = (hb ? P.gripHandbrake : P.grip * H.grip) * mu;
    vl *= Math.exp(-friction * dt);
    const wantedYaw = -car.steer * H.base / (1 + speed / H.div) * Math.min(1, speed / 5) * Math.sign(vf);
    const maxYaw = limit * H.corner / Math.max(2, speed);
    const yaw = U.clamp(wantedYaw * (hb ? 1.28 : 1), -maxYaw, maxYaw);
    car.yawVelocity = U.damp(car.yawVelocity, yaw, H.response * mu, dt);
    car.yaw += car.yawVelocity * dt;
    car.vx = fx * vf + rx * vl; car.vz = fz * vf + rz * vl;
    car.x += car.vx * dt; car.z += car.vz * dt;
    car.vf = vf; car.vl = vl; car.speed = Math.hypot(car.vx, car.vz);
    car.slip = Math.abs(vl) + Math.max(0, Math.abs(wantedYaw) * speed - limit * H.corner) * 0.45;
    car.acceleration = (vf - before) / dt;
    car.lateralAcceleration = car.yawVelocity * vf;
    car.braking = brake > 0.1 && vf > 0.3 || hb && speed > 0.8;
    car.handbrake = hb; car.throttle = throttle;
    car.fuel = Math.max(0, car.fuel - dt * (0.0005 + throttle * (car.rpm / 7000) * 0.011 + (car.boost ? 0.014 : 0)));
    car.tireWear = Math.min(1, car.tireWear + dt * (0.000025 + Math.abs(car.slip) * speed * 0.0000075 + (hb && speed > 4 ? 0.00045 : 0)));
  }

  function spring(s, key, velocityKey, target, stiffness, damping, dt) {
    s[velocityKey] += ((target - s[key]) * stiffness - s[velocityKey] * damping) * dt;
    s[key] += s[velocityKey] * dt;
  }

  function suspend(car, ground, time, dt, snap, rough) {
    const s = car.suspension, v = car.visual;
    if (snap) { s.heave = 0; s.velocity = 0; s.pitch = 0; s.pitchV = 0; s.roll = 0; s.rollV = 0; }
    else {
      const h = rough * Math.sin(car.x * 1.7 + car.z * 2.3) * Math.min(1, car.speed / 12);
      const sub = Math.max(1, Math.ceil(dt / 0.012)), d = dt / sub;
      for (let i = 0; i < sub; i++) {
        spring(s, 'heave', 'velocity', h, 120, 14, d);
        spring(s, 'pitch', 'pitchV', U.clamp(car.acceleration * 0.0035, -0.085, 0.06), 85, 11, d);
        spring(s, 'roll', 'rollV', U.clamp(car.lateralAcceleration * 0.004, -0.09, 0.09), 95, 12, d);
      }
    }
    v.body.position.y = s.heave;
    v.body.rotation.x = s.pitch; v.body.rotation.z = s.roll;
    for (const w of v.wheels) {
      if (w.restY === undefined) w.restY = w.pivot.position.y;
      const travel = -s.heave + (w.front ? -1 : 1) * s.pitch * 1.25 + Math.sign(w.pivot.position.x) * s.roll * 0.8;
      w.pivot.position.y = w.restY + U.clamp(travel, -0.12, 0.12);
    }
  }

  function repairVisual(v) {
    if (!v) return;
    if (v.damageMeshes) for (const m of v.damageMeshes) {
      m.geometry.attributes.position.array.set(m.userData.undamaged);
      m.geometry.attributes.position.needsUpdate = true;
      m.geometry.computeVertexNormals();
      m.geometry.computeBoundingSphere();
    }
    if (v.paintMat && v.paintRoughness !== undefined) v.paintMat.roughness = v.paintRoughness;
  }

  function impact(game, car, speed, x, z, nx, nz) {
    if (speed < 3 || car.damageCooldown > 0) return;
    car.damageCooldown = 0.22;
    car.damage = Math.min(1, car.damage + (speed - 2) * (speed - 2) * 0.00028);
    car.suspension.velocity += Math.min(1.2, speed * 0.028);
    if (!car.isPlayer) return;
    const v = car.visual;
    if (!v.damageMeshes) {
      v.damageMeshes = [];
      for (const m of v.body.children) {
        if (!m.isMesh || !m.material.isMeshStandardMaterial || m.material.transparent || !m.geometry.attributes.position) continue;
        if (v.glb === 'gt' && !/paint/i.test(m.material.name || '') && m.material !== v.paintMat) continue;
        m.geometry = m.geometry.clone(); m.geometry.userData.shared = false;
        m.userData.undamaged = new Float32Array(m.geometry.attributes.position.array);
        v.damageMeshes.push(m);
        if (!v.ownedGeos) v.ownedGeos = [];
        v.ownedGeos.push(m.geometry);
      }
      if (v.paintMat) v.paintRoughness = v.paintMat.roughness;
    }
    v.group.updateMatrixWorld(true);
    const world = new THREE.Vector3(x, game._groundOf(car) + 0.65, z);
    const push = new THREE.Vector3(nx, 0, nz), q = new THREE.Quaternion();
    const dent = Math.min(0.32, speed * 0.009);
    for (const m of v.damageMeshes) {
      const local = m.worldToLocal(world.clone());
      m.getWorldQuaternion(q); q.invert();
      const direction = push.clone().applyQuaternion(q);
      const a = m.geometry.attributes.position, original = m.userData.undamaged;
      for (let i = 0; i < a.count; i++) {
        const k = i * 3, dx = a.array[k] - local.x, dy = a.array[k + 1] - local.y, dz = a.array[k + 2] - local.z;
        const falloff = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy + dz * dz) / 1.65);
        if (!falloff) continue;
        const amount = dent * falloff * falloff;
        a.array[k] = U.clamp(a.array[k] + direction.x * amount, original[k] - 0.65, original[k] + 0.65);
        a.array[k + 1] = U.clamp(a.array[k + 1] + direction.y * amount, original[k + 1] - 0.3, original[k + 1] + 0.3);
        a.array[k + 2] = U.clamp(a.array[k + 2] + direction.z * amount, original[k + 2] - 0.65, original[k + 2] + 0.65);
      }
      a.needsUpdate = true; m.geometry.computeVertexNormals(); m.geometry.computeBoundingSphere();
    }
    if (v.paintMat) v.paintMat.roughness = U.lerp(v.paintRoughness, 0.65, car.damage);
  }

  NR.VehiclePhysics = { reset: reset, step: step, suspend: suspend, impact: impact, repairVisual: repairVisual };
})();
