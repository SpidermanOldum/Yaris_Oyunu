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
      this.sunDir = new THREE.Vector3(); this.colors = [new THREE.Color(), new THREE.Color(), new THREE.Color(0x8595a6)];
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
            vec3 top=mix(vec3(0.12,0.38,0.76),vec3(0.12,0.08,0.28),sunset);
            vec3 horizon=mix(vec3(0.70,0.84,0.94),vec3(1.0,0.52,0.23),sunset);
            vec3 day=mix(horizon,top,pow(h,0.55));
            vec3 night=mix(vec3(0.08,0.11,0.18),vec3(0.012,0.02,0.055),h);
            vec3 col=mix(night,day,uDay);
            vec2 p=d.xz/(h+0.18)*2.0+vec2(uTime*0.012,0.0);
            float n=noise(p)*0.58+noise(p*2.03)*0.28+noise(p*4.07)*0.14;
            float cloud=smoothstep(0.70-uCloud*0.5,0.84-uCloud*0.35,n)*smoothstep(0.0,0.15,h);
            col=mix(col,mix(vec3(0.10,0.13,0.19),vec3(0.77-uCloud*0.30),uDay),cloud);
            col=mix(col,mix(vec3(0.035,0.05,0.075),vec3(0.35,0.40,0.46),uDay),uCloud*0.55);
            float sun=dot(d,uSun);
            col+=vec3(1.0,0.68,0.32)*pow(max(sun,0.0),80.0)*uDay*(1.0-uCloud);
            col+=vec3(1.0,0.92,0.74)*smoothstep(0.9996,0.99985,sun)*uDay*(1.0-cloud);
            float moon=smoothstep(0.99955,0.99985,dot(d,-uSun));
            col+=vec3(0.65,0.76,1.0)*moon*(1.0-uDay)*(1.0-cloud);
            float star=step(0.9982,hash(floor(d.xz/(h+0.15)*650.0)));
            col+=star*smoothstep(0.05,0.35,h)*(1.0-uDay)*(1.0-uCloud)*0.7;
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
      this.daylight = THREE.MathUtils.smoothstep(this.sunDir.y,-0.12,0.22);
      world.sunDir.copy(this.sunDir);
      if (this.sunDir.y <= 0) world.sunDir.negate();
      world.sun.intensity = (this.sunDir.y > 0 ? 2.9*this.daylight : 0.24) * (1-this.cloud*0.78);
      world.sun.color.setHex(this.sunDir.y > 0 ? (this.sunDir.y < 0.32 ? 0xffc28a : 0xfff4e7) : 0x8faaff);
      world.sun.shadow.radius = 2.5 + this.cloud*2;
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
        l.intensity = l.isHemisphereLight ? 0.20+this.daylight*(1.0-this.cloud*0.38) : 0.035+this.daylight*0.13;
        if (l.isHemisphereLight) { l.color.setHex(this.daylight > 0.4 ? 0xb7d3ee : 0x516d9e); l.groundColor.setHex(0x252b36); }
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
        this.colors[0].setHex(this.sunDir.y > 0.1 ? 0xacc8de : 0xdca179);
        this.colors[1].setHex(0x151f34);
        fog.color.copy(this.colors[1]).lerp(this.colors[0],this.daylight).lerp(this.colors[2],this.cloud*this.daylight*0.7);
        const view = NR.viewProfiles[game._profile] || NR.viewProfiles.pc;
        fog.near = U.lerp(view.fogStart,25,this.cloud);
        fog.far = U.lerp(view.distance,Math.min(280,view.distance),this.cloud);
      }
      this.refresh -= dt;
      if (this.refresh <= 0) {
        this.refresh = 0.25;
        const env = (0.05+this.daylight*0.95)*(1-this.cloud*0.55);
        for (const item of this.materials) item.m.envMapIntensity = item.env*env;
      }
      this.wetUniform.value = this.wetness;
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
      for (const car of game.cars) {
        const visual = car.visual;
        if (visual.headLight) visual.headLight.intensity = (1-this.daylight)*150*(1-car.damage*0.7);
        if (visual.headGlow) visual.headGlow.visible = this.daylight < 0.85;
        if (visual.lightPool) visual.lightPool.visible = this.daylight < 0.85;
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
