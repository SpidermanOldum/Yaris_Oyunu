(function () {
  'use strict';
  const U = NR.U;
  const presets = {
    clear: [0, 0, 0, 0.1], rain: [1, 0, 0.78, 0.55],
    storm: [1, 0, 1, 1], snow: [0, 1, 0.88, 0.28]
  };
  const names = { clear: 'Açık', rain: 'Yağmur', storm: 'Fırtına', snow: 'Kar' };

  class Environment {
    constructor(game) {
      this.game = game; this.scene = game.scene;
      this.hour = game.settings.timeOfDay === 'cycle' ? 17.2 : Number(game.settings.timeOfDay);
      this.elapsed = 0; this.rain = 0; this.snow = 0; this.cloud = 0.1;
      this.wind = 0.1; this.wetness = 0.12; this.snowCover = 0; this.grip = 1;
      this.daylight = 1; this.lightning = 0; this.nextLightning = 7; this.refresh = 0;
      this.exposure = 1.1; this.skyVariant = 'sunset';
      NR.RoadWeather = { wet: { value: 0.12 }, rain: { value: 0 }, time: { value: 0 } };
      NR.speedFX = NR.speedFX || { value: 0 };
      NR.leafSun = NR.leafSun || { value: new THREE.Color(1, 0.9, 0.75) };
      NR.leafRim = NR.leafRim || { value: new THREE.Color(0.3, 0.4, 0.55) };
      NR.mountainAtmos = NR.mountainAtmos || { tint: { value: new THREE.Color(1, 1, 1) }, haze: { value: 0.42 }, hazeColor: { value: new THREE.Color(0x9fb4c8) } };
      NR.exposure = this.exposure; NR.exposureACES = 0.95; NR.nightFactor = 0; NR.skyVariant = this.skyVariant;
      this.sunDir = new THREE.Vector3(); this.colors = [new THREE.Color(), new THREE.Color(), new THREE.Color(0x8595a6)];
      NR.sunDirUniform = { value: this.sunDir };
      this._sunWarm=new THREE.Color(0xffa462); this._sunDay=new THREE.Color(0xfff5e8);
      this._moon=new THREE.Color(0x4a669c); this._skyDay=new THREE.Color(0xb2cff0);
      this._skyNight=new THREE.Color(0x132038); this._skyDawn=new THREE.Color(0x3a2d44);
      this._gndDay=new THREE.Color(0x282d38); this._gndNight=new THREE.Color(0x04060b);
      this._right = new THREE.Vector3(); this._up = new THREE.Vector3(); this._focus = new THREE.Vector3();
      this._statusTime = 0; this._statusEl = document.getElementById('environment-status');
      this.materials = []; this.lights = [];
      const materials = new Set();
      this.scene.traverse(o => {
        if (o.isHemisphereLight || o.isAmbientLight) this.lights.push(o);
        if (!o.material || o.userData.fx) return;
        for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
          if (!m.isMeshStandardMaterial || materials.has(m)) continue;
          materials.add(m);
          if (m.userData.climateEnv === undefined) m.userData.climateEnv = m.envMapIntensity;
          this.materials.push({ m: m, env: m.userData.climateEnv });
        }
      });
      this.wetUniform = { value: this.wetness };
      const roads = new Set();
      this.scene.traverse(o => {
        const m = o.material;
        if (!m || Array.isArray(m) || !m.isMeshStandardMaterial || m.roughnessMap !== NR.Tex.roadRough() || roads.has(m)) return;
        roads.add(m);
        const before = m.onBeforeCompile, key = m.customProgramCacheKey();
        m.onBeforeCompile = shader => {
          before.call(m, shader);
          shader.uniforms.uRoadWetness = this.wetUniform;
          shader.fragmentShader = 'uniform float uRoadWetness;\n' + shader.fragmentShader;
          shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>',
            '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.94, max(0.08, roughnessFactor * 0.65), uRoadWetness);');
        };
        m.customProgramCacheKey = () => key + '|weather-road';
        m.needsUpdate = true;
      });
      const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
        uniforms: { uSun: { value: this.sunDir }, uDay: { value: 1 }, uCloud: { value: 0.1 }, uTime: { value: 0 }, uFlash: { value: 0 } },
        vertexShader: 'varying vec3 vDir; void main(){vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader: `
          varying vec3 vDir;
          uniform vec3 uSun;
          uniform float uDay,uCloud,uTime,uFlash;
          float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
          float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.0),f.x),f.y);}
          void main(){
            vec3 d=normalize(vDir);float h=max(0.0,d.y);
            float sunset=1.0-smoothstep(0.0,0.48,uSun.y);
            float sunAz=max(dot(normalize(vec3(d.x,0.001,d.z)),normalize(vec3(uSun.x,0.001,uSun.z))),0.0);
            vec3 top=mix(vec3(0.10,0.32,0.68),vec3(0.08,0.06,0.24),sunset);
            vec3 mid=mix(vec3(0.34,0.58,0.86),vec3(0.55,0.30,0.42),sunset);
            vec3 horizon=mix(vec3(0.72,0.84,0.93),vec3(1.0,0.54,0.26),sunset*0.9);
            horizon+=vec3(0.30,0.15,0.04)*sunAz*sunset;
            vec3 day=mix(horizon,mid,smoothstep(0.0,0.28,h));
            day=mix(day,top,smoothstep(0.22,0.62,h));
            vec3 nightTop=vec3(0.002,0.004,0.012), nightHor=mix(vec3(0.006,0.010,0.024),vec3(0.012,0.018,0.038),sunAz*0.5);
            vec3 night=mix(nightHor,nightTop,smoothstep(0.0,0.55,h));
            vec3 col=mix(night,day,uDay);
            vec2 p=d.xz/(h+0.18)*2.0+vec2(uTime*0.012,0.0);
            float n=noise(p)*0.58+noise(p*2.03)*0.28+noise(p*4.07)*0.14;
            float cloud=smoothstep(0.70-uCloud*0.5,0.84-uCloud*0.35,n)*smoothstep(0.0,0.15,h);
            vec3 clCol=mix(vec3(0.022,0.03,0.05),mix(vec3(0.77-uCloud*0.30),vec3(0.88,0.86,0.84),sunset*0.4),uDay);
            clCol+=vec3(0.45,0.22,0.07)*sunAz*sunset*uDay*0.6;
            col=mix(col,clCol,cloud);
            col=mix(col,mix(vec3(0.012,0.018,0.034),vec3(0.35,0.40,0.46),uDay),uCloud*0.55*step(0.0,h));
            float sun=dot(d,uSun);
            col+=vec3(1.0,0.66,0.30)*pow(max(sun,0.0),32.0)*0.45*uDay*(1.0-uCloud);
            col+=vec3(1.0,0.68,0.32)*pow(max(sun,0.0),160.0)*uDay*(1.0-uCloud);
            col+=vec3(1.0,0.92,0.74)*smoothstep(0.9996,0.99985,sun)*uDay*(1.0-cloud);
            float moon=smoothstep(0.99955,0.99985,dot(d,-uSun));
            col+=vec3(0.65,0.76,1.0)*moon*(1.0-uDay)*(1.0-cloud);
            float star=step(0.9982,hash(floor(d.xz/(h+0.15)*650.0)));
            col+=star*smoothstep(0.05,0.35,h)*(1.0-uDay)*(1.0-uCloud)*(0.6+0.4*sin(uTime*2.0+h*40.0));
            gl_FragColor=vec4(col+uFlash*vec3(0.55,0.62,0.75),1.0);
            #include <colorspace_fragment>
          }`
      });
      this.sky = new THREE.Mesh(new THREE.SphereGeometry(3300, 24, 16), skyMat);
      this.sky.frustumCulled = false; this.sky.renderOrder = -100;
      this.scene.add(this.sky);
      const count = 850;
      const positions = new Float32Array(count * 6), rainY = new Float32Array(count * 2);
      for (let i = 0; i < count; i++) {
        const k = i * 6, x = Math.random() * 70 - 35, y = Math.random() * 45, z = Math.random() * 70 - 35;
        positions.set([x, y, z, x + 0.14, y + 1.3, z], k);
        rainY[i * 2] = y; rainY[i * 2 + 1] = y;
      }
      const rainGeo = new THREE.BufferGeometry();
      rainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      rainGeo.setAttribute('rainY', new THREE.BufferAttribute(rainY, 1));
      const rainMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, fog: false,
        uniforms: { uTime: { value: 0 }, uWind: { value: 0 }, uAlpha: { value: 0 } },
        vertexShader: 'attribute float rainY; uniform float uTime,uWind; void main(){vec3 p=position; p.y=mod(rainY-uTime*26.0,45.0)-12.0+position.y-rainY; p.x=mod(p.x+uTime*uWind*8.0+35.0,70.0)-35.0; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);}',
        fragmentShader: 'uniform float uAlpha; void main(){gl_FragColor=vec4(0.63,0.76,0.9,uAlpha);}'
      });
      this.rainMesh = new THREE.LineSegments(rainGeo, rainMat);
      this.rainMesh.frustumCulled = false; this.scene.add(this.rainMesh);
      const snowGeo = new THREE.BufferGeometry();
      const flakes = new Float32Array(count * 3);
      for (let i = 0; i < flakes.length; i += 3) flakes.set([Math.random()*70-35,Math.random()*40,Math.random()*70-35],i);
      snowGeo.setAttribute('position', new THREE.BufferAttribute(flakes, 3));
      const snowMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uDpr: { value: game.renderer.getPixelRatio() } },
        vertexShader: 'uniform float uTime,uDpr; void main(){vec3 p=position; p.y=mod(p.y-uTime*2.2,40.0)-10.0; p.x+=sin(uTime+position.y)*1.5; vec4 mv=modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=clamp(70.0*uDpr/max(1.0,-mv.z),1.0,7.0*uDpr);}',
        fragmentShader: 'uniform float uAlpha; void main(){float a=1.0-smoothstep(0.12,0.5,length(gl_PointCoord-0.5));gl_FragColor=vec4(0.92,0.96,1.0,a*uAlpha);}'
      });
      this.snowMesh = new THREE.Points(snowGeo, snowMat);
      this.snowMesh.frustumCulled = false; this.scene.add(this.snowMesh);
      this.update(0);
    }

    registerCars() {
      this.materials = [];
      const known = new Set();
      this.scene.traverse(o => {
        if (!o.material || o.userData.fx) return;
        for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
          if (m.isMeshStandardMaterial && !known.has(m)) {
            known.add(m);
            if (m.userData.climateEnv === undefined) m.userData.climateEnv = m.envMapIntensity;
            this.materials.push({ m: m, env: m.userData.climateEnv });
          }
        }
      });
      this.refresh = 0;
    }

    setTime(value) {
      this.game.settings.timeOfDay = value;
      if (value !== 'cycle') this.hour = Number(value);
      this.update(0); this.game._needsRender = true; this.game._save();
    }

    setWeather(value) {
      this.game.settings.weather = value;
      this.update(0); this.game._needsRender = true; this.game._save();
    }

    update(dt) {
      const game = this.game, world = game._open ? game.openWorld : game.track;
      this.elapsed += dt;
      if (game.settings.timeOfDay === 'cycle') this.hour = (this.hour + dt * 24 / 480) % 24;
      const mode = game.settings.weather === 'auto' ? ['clear','rain','storm','clear','snow'][Math.floor(this.elapsed / 85) % 5] : game.settings.weather;
      this.mode = mode;
      const p = presets[mode];
      this.rain = U.damp(this.rain,p[0],0.7,dt); this.snow = U.damp(this.snow,p[1],0.7,dt);
      this.cloud = U.damp(this.cloud,p[2],0.45,dt); this.wind = U.damp(this.wind,p[3],0.4,dt);
      this.wetness = U.clamp(this.wetness + dt*(this.rain*0.13-(1-this.rain)*0.009),0,1);
      this.snowCover = U.clamp(this.snowCover + dt*(this.snow*0.02-(1-this.snow)*0.008),0,1);
      this.grip = U.clamp(1-this.wetness*0.30-this.snowCover*0.38,0.35,1);
      const angle = (this.hour-6)/24*Math.PI*2;
      this.sunDir.set(-Math.cos(angle)*0.55,Math.sin(angle),-Math.cos(angle)*0.84).normalize();
      // Şafak ve alacakaranlıkta nesneler gerçekten karanlık kalsın: geçiş daha geç ve yumuşak
      this.daylight = THREE.MathUtils.smoothstep(this.sunDir.y,-0.04,0.28);
      const dawnBand = Math.exp(-Math.pow((this.sunDir.y - 0.04) / 0.14, 2));
      world.sunDir.copy(this.sunDir);
      if (this.sunDir.y <= 0) world.sunDir.negate();
      const sunHigh=THREE.MathUtils.smoothstep(this.sunDir.y,0.06,0.50);
      // Güçlü güneş ışığı vs koyu ay ışığı → net, derin ve kuru hissettirmeyen gölgeler
      world.sun.intensity = (3.45*this.daylight + 0.11*(1-this.daylight)) * (1-this.cloud*(0.72-0.16*(1-this.daylight)));
      world.sun.color.copy(this._sunWarm).lerp(this._sunDay,sunHigh).lerp(this._moon,1-this.daylight);
      world.sun.shadow.radius = 1.6 + this.cloud*1.8;
      // Gökyüzü çeşidi: HDRI ortam (IBL) ve yansımalar için saat/hava seçimi
      const stormy = mode === 'rain' || mode === 'storm' || mode === 'snow';
      let variant;
      if (this.daylight < 0.34) variant = 'night';
      else if (this.cloud > 0.48 || stormy) variant = 'overcast';
      else if (this.sunDir.y < 0.40) variant = 'sunset';
      else variant = 'day';
      this.skyVariant = variant; NR.skyVariant = variant;
      // Pozlama: gece ARTMAZ, aksine karanlık atmosferi koruyup farların/lambaların parlamasını sağlar
      const night = 1 - this.daylight;
      const expTarget = U.lerp(1.06, 0.86, night) * (1 - dawnBand * 0.08) * (1 + this.cloud * 0.08 * this.daylight);
      this.exposure = dt > 0 ? U.damp(this.exposure, expTarget, 1.4, dt) : expTarget;
      NR.exposure = this.exposure;
      NR.exposureACES = this.exposure * 0.88;
      NR.nightFactor = night;
      const ground = game.player ? game._groundOf(game.player) : 0;
      const focus = game.player || { x: 0, z: 0 };
      // Gölge kamerasını doku pikseline kilitle: kenarlar sürerken titremez
      const sc=world.sun.shadow.camera, texel=(sc.right-sc.left)/world.sun.shadow.mapSize.x;
      const L=world.sunDir, R=this._right.set(0,1,0).cross(L).normalize(), U2=this._up.crossVectors(L,R);
      const f=this._focus.set(focus.x,ground,focus.z), a=f.dot(R), b=f.dot(U2);
      f.addScaledVector(R,Math.round(a/texel)*texel-a).addScaledVector(U2,Math.round(b/texel)*texel-b);
      const snapped={x:f.x,z:f.z,y:f.y};
      world.sun.position.set(snapped.x+world.sunDir.x*190,snapped.y+world.sunDir.y*190,snapped.z+world.sunDir.z*190);
      world.sun.target.position.set(snapped.x,snapped.y,snapped.z); world.sun.target.updateMatrixWorld();
      for (const l of this.lights) {
        l.intensity = l.isHemisphereLight ? 0.055+this.daylight*(0.58-this.cloud*0.26) : 0.015+this.daylight*0.045;
        if (l.isHemisphereLight) {
          l.color.copy(this._skyNight).lerp(this._skyDawn, dawnBand * 0.65).lerp(this._skyDay,this.daylight);
          l.groundColor.copy(this._gndNight).lerp(this._gndDay,this.daylight);
        }
      }
      this.lightning = Math.max(0,this.lightning-dt*4);
      if (mode === 'storm') {
        this.nextLightning -= dt;
        if (this.nextLightning <= 0) { this.lightning = 1; this.nextLightning = 6+Math.random()*10; if (game.audio && game.audio.ready) game.audio.thunder(); }
      }
      world.sun.intensity += this.lightning*4;
      this.scene.background = null;
      if (world.sky) world.sky.visible = false;
      this.sky.position.copy(game.camera.position);
      const u = this.sky.material.uniforms;
      u.uDay.value=this.daylight;u.uCloud.value=this.cloud;u.uTime.value=this.elapsed;u.uFlash.value=this.lightning;
      const fog = this.scene.fog;
      if (fog) {
        this.colors[0].copy(this._sunWarm).lerp(this._skyDay,THREE.MathUtils.smoothstep(this.sunDir.y,0.02,0.32));
        this.colors[1].setHex(0x050812);
        fog.color.copy(this.colors[1]).lerp(this.colors[0],this.daylight).lerp(this.colors[2],this.cloud*this.daylight*0.7);
        const view = NR.viewProfiles[game._profile] || NR.viewProfiles.pc;
        const vscale = (game._profile !== 'mobile' && game._viewScale) ? game._viewScale : 1;
        const fogDist = view.distance * vscale * U.lerp(0.68, 1.0, this.daylight), fogStart = view.fogStart * vscale * U.lerp(0.45, 1.0, this.daylight);
        fog.near = U.lerp(fogStart,22,this.cloud);
        fog.far = U.lerp(fogDist,Math.min(280,fogDist),this.cloud);
      }
      this.refresh -= dt;
      if (this.refresh <= 0) {
        this.refresh = 0.25;
        const env = (0.06+this.daylight*0.66)*(1-this.cloud*0.34);
        for (const item of this.materials) item.m.envMapIntensity = item.env*env;
      }
      this.wetUniform.value = this.wetness;
      if (NR.RoadWeather) {
        NR.RoadWeather.wet.value = this.wetness;
        NR.RoadWeather.rain.value = this.rain;
        NR.RoadWeather.time.value = this.elapsed;
      }
      // Dağlar: saat/hava ile uyumlu ışık tonu ve atmosferik pus (gündüz nötr, gün batımı sıcak, gece mavi-koyu)
      const sunYNow = this.sunDir.y, sunsetK = (1 - THREE.MathUtils.smoothstep(sunYNow, 0.0, 0.40)) * this.daylight;
      const MA = NR.mountainAtmos;
      if (MA) {
        const tint = MA.tint.value;
        tint.setRGB(1.02, 1.03, 1.08);
        tint.lerp(this._mtnNight || (this._mtnNight = new THREE.Color(0.20, 0.26, 0.46)), 1 - this.daylight);
        tint.lerp(this._mtnSunset || (this._mtnSunset = new THREE.Color(1.28, 0.86, 0.66)), sunsetK * 0.9);
        tint.multiplyScalar(1 - this.cloud * 0.38);
        MA.haze.value = 0.40 + this.cloud * 0.18;
        if (fog) MA.hazeColor.value.copy(fog.color);
      }
      // Yapraklar için güneş ışığı ve gökyüzü çevre tonu
      if (NR.leafSun) {
        NR.leafSun.value.copy(world.sun.color).multiplyScalar(Math.min(2.4, Math.max(0.2, world.sun.intensity)) * (0.28 + 0.34 * (1 - this.cloud)));
        const rimC = this._leafRimTmp || (this._leafRimTmp = new THREE.Color());
        rimC.copy(this._skyNight).lerp(this._skyDay, this.daylight).multiplyScalar(0.22 + this.daylight * 0.36);
        NR.leafRim.value.copy(rimC);
      }
      // Bulut spriteları: gündüz beyaz, gün batımı sıcak, gece koyu mavi ve daha saydam
      const ct = this._cloudTint || (this._cloudTint = new THREE.Color());
      ct.setRGB(0.88, 0.90, 0.95).lerp(this._cloudNight || (this._cloudNight = new THREE.Color(0.05, 0.07, 0.12)), 1 - this.daylight);
      ct.lerp(this._cloudSunset || (this._cloudSunset = new THREE.Color(1.05, 0.78, 0.62)), sunsetK * 0.8);
      ct.multiplyScalar(1 - this.cloud * 0.25);
      const cloudAlpha = 0.22 + 0.78 * this.daylight;
      const applyClouds = arr => {
        if (!arr) return;
        for (const c of arr) {
          const m = (c.sprite && c.sprite.material) || (c.sp && c.sp.material);
          if (!m) continue;
          if (m.userData.baseOpacity === undefined) m.userData.baseOpacity = m.opacity;
          m.color.copy(ct);
          m.opacity = m.userData.baseOpacity * cloudAlpha;
        }
      };
      applyClouds(world.clouds); applyClouds(world._clouds);
      // 2D hız çizgileri tamamen kaldırıldı
      if (NR.speedFX) NR.speedFX.value = 0;
      NR.vegetationWind.value = this.wind;
      NR.vegetationTime.value = this.elapsed;
      if (game.player) NR.vegetationPlayer.value.set(game.player.x, game.player.z);
      if (this.particleProfile !== game._profile) {
        this.particleProfile = game._profile;
        const count = game._profile === 'mobile' ? 220 : this.snowMesh.geometry.attributes.position.count;
        this.rainMesh.geometry.setDrawRange(0, count * 2);
        this.snowMesh.geometry.setDrawRange(0, count);
      }
      this.rainMesh.position.copy(game.camera.position);this.snowMesh.position.copy(game.camera.position);
      this.rainMesh.visible=this.rain>0.015;this.snowMesh.visible=this.snow>0.015;
      this.rainMesh.material.uniforms.uTime.value=this.elapsed;this.rainMesh.material.uniforms.uWind.value=this.wind;
      this.rainMesh.material.uniforms.uAlpha.value=this.rain*(0.22+this.daylight*0.18);
      this.snowMesh.material.uniforms.uTime.value=this.elapsed;this.snowMesh.material.uniforms.uAlpha.value=this.snow*0.8;
      this.snowMesh.material.uniforms.uDpr.value=game.renderer.getPixelRatio();
      NR.daylight = this.daylight;
      const nightOn = 1 - THREE.MathUtils.smoothstep(this.daylight, 0.04, 0.72);
      if (world.buildingEmissiveMats) {
        for (const bm of world.buildingEmissiveMats) {
          bm.emissiveIntensity = nightOn * (bm.userData.nightBoost || 1.6);
        }
      }
      for (const car of game.cars) {
        const visual = car.visual;
        const dmgOk = 1 - (car.damage || 0) * 0.65;
        if (visual.headLight) visual.headLight.intensity = nightOn * 290 * dmgOk;
        if (visual.headLightR) visual.headLightR.intensity = nightOn * 290 * dmgOk;
        if (visual.headGlow) {
          visual.headGlow.visible = nightOn > 0.04;
          if (visual.headGlow.material) visual.headGlow.material.opacity = nightOn * 0.95;
        }
        if (visual.lightPool) {
          visual.lightPool.visible = nightOn > 0.03;
          if (visual.lightPool.material) visual.lightPool.material.opacity = nightOn * 0.92;
        }
        if (visual.headBeams) {
          const beamOp = nightOn * (0.14 + this.rain * 0.14 + this.cloud * 0.05) * dmgOk;
          for (const hb of visual.headBeams) {
            hb.visible = nightOn > 0.08;
            if (hb.material) hb.material.opacity = beamOp;
          }
        }
      }
      if (game.openWorld && game.openWorld.traffic) {
        for (const tr of game.openWorld.traffic) {
          const v = tr.visual;
          if (!v) continue;
          if (v.headGlow) v.headGlow.visible = nightOn > 0.05;
          if (v.lightPool) {
            v.lightPool.visible = nightOn > 0.05;
            if (v.lightPool.material) v.lightPool.material.opacity = nightOn * 0.55;
          }
        }
      }
      NR.godRayDirection.copy(this.sunDir); NR.godRayPower = this.daylight*(1-this.cloud)*0.7;
      this._statusTime -= dt;
      if (this._statusTime <= 0 || dt === 0) {
        this._statusTime = 0.25;
        const el = this._statusEl;
        const text = String(Math.floor(this.hour)).padStart(2,'0')+':'+String(Math.floor(this.hour%1*60)).padStart(2,'0')+' · '+names[mode]+' · Tutuş '+Math.round(this.grip*100)+'%';
        if (el && el.textContent !== text) el.textContent = text;
      }
      if (game.audio && game.audio.ready) game.audio.updateWeather(this.rain,this.wind,game.state==='RACING');
    }
  }
  NR.Environment = Environment;
})();
