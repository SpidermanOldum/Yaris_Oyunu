/* NİTRO ROTASI — Açık Dünya Canlı Sistemler:
   1) Benzin istasyonu otomatik yakıt + hasar/lastik tamiri
   2) 3B yol üstü GPS yön okları (Forza çizgisi)
   3) Polis kovalamaca modu (220+ km/sa hız tuzağı → çakarlı takip + siren + kaçış bonusu)
   4) 6 keşif bölgesi + mini harita etiketleri + kredi ödülleri */
(function () {
  'use strict';
  const U = NR.U;

  const REGIONS = [
    { id: 'city',     name: 'Şehir Merkezi',  x: -350, z: 180, r: 230 },
    { id: 'suburb',   name: 'Batı Banliyö',   x: -660, z: 300, r: 210 },
    { id: 'mountain', name: 'Alp Dağ Yolu',   x: -170, z: -480, r: 300 },
    { id: 'lake',     name: 'Zümrüt Göl',     x: 310,  z: 340, r: 250 },
    { id: 'strip',    name: 'Drag Pisti',     x: 260,  z: 670, r: 260 },
    { id: 'rally',    name: 'Toprak Ralli',   x: 580,  z: -340, r: 240 }
  ];

  function createChevronGeo() {
    const sh = new THREE.Shape();
    sh.moveTo(-1.1, -0.5); sh.lineTo(0, 0.7); sh.lineTo(1.1, -0.5);
    sh.lineTo(0.75, -0.78); sh.lineTo(0, 0.08); sh.lineTo(-0.75, -0.78);
    sh.closePath();
    const g = new THREE.ShapeGeometry(sh);
    g.rotateX(-Math.PI / 2);
    return g;
  }

  function installOpenWorldLive() {
    const P = NR.OpenWorld.prototype;
    const origEvents = P._buildEvents;
    P._buildEvents = function () {
      origEvents.call(this);
      this._initLiveSystems();
    };

    P._initLiveSystems = function () {
      this.gpsEnabled = true;
      this.discovered = new Set();
      this.currentRegion = null;
      this.servicePadActive = false;
      this.pursuit = { active: false, timer: 0, caughtTimer: 0, flash: 0, cooldown: 0 };

      // 1) Benzin istasyonu otomatik dolum & tamir alanı
      if (this._anchors && this._anchors.station) {
        const st = this._anchors.station;
        const ringGeo = new THREE.RingGeometry(5.6, 6.4, 36);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0x3ee89c, transparent: true, opacity: 0.72, side: THREE.DoubleSide,
          depthWrite: false, toneMapped: false
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(st[0], (st[2] || 0) + 0.22, st[1]);
        this.scene.add(ring);
        this._stationRing = ring;
        this._stationPos = { x: st[0], y: st[2] || 0, z: st[1] };
      }

      // 2) 3B GPS ok şeridi (8 adet yüzen ok)
      const gpsGeo = createChevronGeo();
      const gpsMat = new THREE.MeshBasicMaterial({
        color: 0x4df0e0, transparent: true, opacity: 0.76,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
      });
      this._gpsCount = 8;
      this._gpsMesh = new THREE.InstancedMesh(gpsGeo, gpsMat, this._gpsCount);
      this._gpsMesh.frustumCulled = false;
      this._gpsMesh.renderOrder = 10;
      this._gpsMesh.visible = false;
      this.scene.add(this._gpsMesh);

      // 3) Polis kovalamaca aracı (kırmızı/mavi çakarlı SUV/spor gövde + dinamik PointLight'lar)
      const base = NR.fleet[1] || NR.fleet[0];
      const def = Object.assign({}, base, { color: 0x101826, accent: 0xffffff, number: '911', name: 'POLİS', traffic: true });
      const pv = NR.createCar(def, false);
      // Tepe çakarı
      const bar = new THREE.Group();
      bar.position.set(0, 1.38, 0.0);
      const housing = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.14, 0.28), new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.4 }));
      const redMat = new THREE.MeshBasicMaterial({ color: 0xff1e2a, toneMapped: false });
      const blueMat = new THREE.MeshBasicMaterial({ color: 0x1e8aff, toneMapped: false });
      const lampR = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.24), redMat); lampR.position.x = -0.32;
      const lampB = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.24), blueMat); lampB.position.x = 0.32;
      const lightR = new THREE.PointLight(0xff1e2a, 0, 28, 1.6); lightR.position.set(-0.4, 0.45, 0);
      const lightB = new THREE.PointLight(0x1e8aff, 0, 28, 1.6); lightB.position.set(0.4, 0.45, 0);
      bar.add(housing, lampR, lampB, lightR, lightB);
      pv.body.add(bar);
      pv.group.visible = false;
      this.scene.add(pv.group);
      this.police = {
        visual: pv, redMat: redMat, blueMat: blueMat, lightR: lightR, lightB: lightB,
        x: 0, z: 0, vx: 0, vz: 0, yaw: 0, speed: 0, colorHex: 0x2d7dff, isPolice: true
      };

      // Mini haritaya bölge etiketleri ve benzin istasyonu ekle
      if (this.minimap) {
        this.minimap.regions = REGIONS;
        this.minimap.station = this._stationPos || null;
        this.minimap.police = this.police;
      }
    };

    const origUpdate = P.updateGameplay;
    P.updateGameplay = function (dt, game) {
      origUpdate.call(this, dt, game);
      if (!game || !game.player) return;
      const p = game.player, t = this._t || 0;

      // 1) Benzin istasyonu otomatik dolum & tamir
      if (this._stationPos && this._stationRing) {
        const sp = this._stationPos;
        const d = Math.hypot(p.x - sp.x, p.z - sp.z);
        const pulse = 1 + Math.sin(t * 3.4) * 0.04;
        this._stationRing.scale.set(pulse, pulse, 1);
        const need = p.fuel < 54.5 || p.damage > 0.02 || p.tireWear > 0.02;
        if (d < 9.5 && Math.abs(p.speed) < 9 && need) {
          this.servicePadActive = true;
          p.fuel = Math.min(55, p.fuel + 18 * dt);
          p.damage = Math.max(0, p.damage - 0.55 * dt);
          p.tireWear = Math.max(0, p.tireWear - 0.55 * dt);
          if (p.damage < 0.02 && NR.VehiclePhysics && NR.VehiclePhysics.repairVisual) NR.VehiclePhysics.repairVisual(p.visual);
          this._stationRing.material.color.setHex(0x5dffb8);
          this._stationRing.material.opacity = 0.95;
          if (!this._stationNotified) {
            this._stationNotified = true;
            game.hud.showCamPill('İstasyon: yakıt doluyor ve tamir ediliyor');
          }
        } else {
          this.servicePadActive = false;
          this._stationRing.material.color.setHex(need ? 0xffb84a : 0x3ee89c);
          this._stationRing.material.opacity = 0.55;
          if (d > 13) this._stationNotified = false;
        }
      }

      // 2) Bölge keşfi & kredi ödülü
      for (const reg of REGIONS) {
        const d = Math.hypot(p.x - reg.x, p.z - reg.z);
        if (d < reg.r) {
          if (this.currentRegion !== reg.id) {
            this.currentRegion = reg.id;
            if (!this.discovered.has(reg.id)) {
              this.discovered.add(reg.id);
              if (NR.Garage) NR.Garage.addCredits(150, 'Yeni Bölge: ' + reg.name);
              else game.hud.showMessage(reg.name, 'Bölge keşfedildi', 1800);
            } else {
              game.hud.showCamPill(reg.name);
            }
          }
          break;
        }
      }

      // 3) 3B GPS okları — aktif sprint hedefi > düşük yakıt istasyonu > en yakın yıldız
      if (this._gpsMesh) {
        let tx = null, tz = null, col = 0x4df0e0;
        if (this.active && this.targetMarker && this.targetMarker.active) {
          tx = this.targetMarker.x; tz = this.targetMarker.z; col = 0x4df0e0;
        } else if (p.fuel < 11 && this._stationPos) {
          tx = this._stationPos.x; tz = this._stationPos.z; col = 0x4dff9c;
        } else if (this.stars && this.stars.length) {
          let best = Infinity;
          for (const s of this.stars) {
            if (s.got) continue;
            const d2 = (s.x - p.x) * (s.x - p.x) + (s.z - p.z) * (s.z - p.z);
            if (d2 < best) { best = d2; tx = s.x; tz = s.z; col = 0xffd24a; }
          }
        }
        if (this.gpsEnabled && tx !== null) {
          const dx = tx - p.x, dz = tz - p.z, dist = Math.hypot(dx, dz);
          if (dist > 14) {
            const ux = dx / dist, uz = dz / dist;
            const yaw = Math.atan2(ux, uz);
            const mat = this._gpsMesh.material;
            mat.color.setHex(col);
            const d = this._dummy;
            this._gpsMesh.visible = true;
            for (let i = 0; i < this._gpsCount; i++) {
              const step = 10 + i * 7.5 + ((t * 14) % 7.5);
              if (step > dist - 5) {
                d.position.set(0, -100, 0); d.scale.setScalar(0.001);
              } else {
                const gx = p.x + ux * step, gz = p.z + uz * step;
                d.position.set(gx, this.heightAt(gx, gz) + 0.36, gz);
                d.rotation.set(0, yaw, 0);
                d.scale.setScalar(0.85 + Math.sin(t * 6 - i * 0.7) * 0.12);
              }
              d.updateMatrix();
              this._gpsMesh.setMatrixAt(i, d.matrix);
            }
            this._gpsMesh.instanceMatrix.needsUpdate = true;
          } else this._gpsMesh.visible = false;
        } else this._gpsMesh.visible = false;
      }

      // 4) Polis kovalamaca tetikleme & yapay zekâsı
      const pr = this.pursuit;
      if (pr.cooldown > 0) pr.cooldown -= dt;
      if (!pr.active && pr.cooldown <= 0 && this.traps) {
        const kmh = Math.abs(p.vf) * 3.6;
        if (kmh >= 215) {
          for (const g of this.traps) {
            const d = Math.hypot(p.x - g.x, p.z - g.z);
            if (d < 16) {
              this._startPursuit(p);
              game.hud.showMessage('POLİS TAKİBİ!', 'Hız sınırı aşıldı · 25 sn kaç!', 2600);
              break;
            }
          }
        }
      }
      this._updatePursuit(dt, game);
    };

    P._startPursuit = function (p) {
      const pr = this.pursuit, pol = this.police;
      if (!pol) return;
      pr.active = true; pr.timer = 25; pr.caughtTimer = 0; pr.flash = 0;
      const bx = Math.sin(p.yaw), bz = Math.cos(p.yaw);
      pol.x = p.x + bx * 48; pol.z = p.z + bz * 48;
      pol.yaw = p.yaw; pol.speed = Math.max(24, Math.abs(p.vf) * 0.9);
      pol.visual.group.visible = true;
    };

    P._updatePursuit = function (dt, game) {
      const pr = this.pursuit, pol = this.police, p = game.player;
      if (!pol) return;
      if (!pr.active) {
        pol.visual.group.visible = false;
        pol.lightR.intensity = 0; pol.lightB.intensity = 0;
        if (game.audio && game.audio.updateSiren) game.audio.updateSiren(false, 999);
        return;
      }
      pr.timer -= dt;
      pr.flash += dt * 11;
      const dx = p.x - pol.x, dz = p.z - pol.z;
      const dist = Math.hypot(dx, dz) || 1;
      const targetYaw = Math.atan2(-dx, -dz);
      pol.yaw += U.wrapAngle(targetYaw - pol.yaw) * Math.min(1, dt * 3.8);
      const wantSpeed = dist > 26 ? 58 : Math.min(54, Math.max(22, Math.abs(p.vf) + 6));
      pol.speed += (wantSpeed - pol.speed) * Math.min(1, dt * 2.4);
      pol.x += -Math.sin(pol.yaw) * pol.speed * dt;
      pol.z += -Math.cos(pol.yaw) * pol.speed * dt;
      pol.visual.group.position.set(pol.x, this.heightAt(pol.x, pol.z), pol.z);
      pol.visual.group.rotation.y = pol.yaw;
      // Kırmızı-mavi çakar animasyonu
      const onR = Math.sin(pr.flash) > 0;
      pol.redMat.color.setHex(onR ? 0xff1e2a : 0x26080a);
      pol.blueMat.color.setHex(!onR ? 0x1e8aff : 0x08162a);
      pol.lightR.intensity = onR ? 36 : 0;
      pol.lightB.intensity = !onR ? 36 : 0;
      if (game.audio && game.audio.updateSiren) game.audio.updateSiren(true, dist);

      // Çarpışma & yakalanma kontrolü
      if (dist < 3.1 && p.y < this.heightAt(pol.x, pol.z) + 2) {
        const nx = dx / dist, nz = dz / dist;
        p.vx += nx * 5.5; p.vz += nz * 5.5;
        game.shake = Math.max(game.shake || 0, 0.35);
      }
      if (dist < 13 && Math.abs(p.speed) < 3.5) {
        pr.caughtTimer += dt;
        if (pr.caughtTimer > 2.6) {
          pr.active = false; pr.cooldown = 18;
          if (NR.Garage) NR.Garage.addCredits(-100);
          game.hud.showMessage('YAKALANDIN', 'Hız cezası: -100 CR', 2400);
        }
      } else pr.caughtTimer = Math.max(0, pr.caughtTimer - dt * 1.5);

      if (pr.timer <= 0 || dist > 195) {
        pr.active = false; pr.cooldown = 16;
        if (NR.Garage) NR.Garage.addCredits(500, 'Polisten Kaçtın');
        game.hud.showMessage('TAKİP SONA ERDİ!', 'Polisten kaçtın · +500 CR', 2600);
      }
    };

    const origDots = P.trafficDots;
    P.trafficDots = function () {
      const list = origDots.call(this);
      if (this.pursuit && this.pursuit.active && this.police) return list.concat([this.police]);
      return list;
    };

    const origInfo = P.getInfo;
    P.getInfo = function () {
      const info = origInfo.call(this);
      if (this.pursuit && this.pursuit.active) {
        info.label = 'POLİS TAKİBİ';
        info.value = 'Kaçış: ' + Math.ceil(Math.max(0, this.pursuit.timer)) + ' sn';
      } else if (this.discovered) {
        info.regions = this.discovered.size + '/' + REGIONS.length;
      }
      return info;
    };
  }

  installOpenWorldLive();
})();
