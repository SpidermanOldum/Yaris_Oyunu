/* NİTRO ROTASI — fotoğraf tabanlı PBR yüzeyler */
(function () {
  'use strict';
  const cache = new Map(), originals = new WeakMap(), loader = new THREE.TextureLoader();
  let lastScene = null, lastProfile = '';
  function loadSet(id, resolution) {
    const key = id + '-' + resolution;
    if (!cache.has(key)) {
      cache.set(key, Promise.all(['color', 'normal', 'rough'].map(function (channel) {
        return new Promise(function (resolve, reject) {
          loader.load('assets/pbr/' + id + '-' + channel + '-' + resolution + '.jpg', function (t) {
            t.colorSpace = channel === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
            t.wrapS = t.wrapT = THREE.RepeatWrapping;
            t.anisotropy = Math.min(8, NR.maxAniso || 4);
            resolve(t);
          }, undefined, reject);
        });
      })).then(function (a) { return { color: a[0], normal: a[1], rough: a[2] }; }));
    }
    return cache.get(key);
  }
  function instance(tex, u, v) {
    const t = tex.clone();
    t.repeat.set(u, v); t.userData.worldOwned = true; t.userData.photoInstance = true;
    t.needsUpdate = true;
    return t;
  }
  function maps(m, set, u, v, strength) {
    const previous = m.map;
    if (previous && previous.userData.worldOwned && !previous.userData.photoInstance) {
      m.addEventListener('dispose', function () { previous.dispose(); });
    }
    for (const k of ['map', 'normalMap', 'roughnessMap']) {
      if (m[k] && m[k].userData.photoInstance) m[k].dispose();
    }
    m.map = instance(set.color, u, v);
    m.normalMap = instance(set.normal, u, v);
    m.roughnessMap = instance(set.rough, u, v);
    m.normalScale.set(strength, strength);
    m.roughness = 1; m.needsUpdate = true;
  }
  function original(m) {
    if (!originals.has(m)) originals.set(m, {
      compile: m.onBeforeCompile, key: m.customProgramCacheKey(), paint: m.map
    });
    return originals.get(m);
  }
  function road(m, set, u, v, paint, wet) {
    const old = original(m);
    maps(m, set, u, v, 0.55); m.color.setHex(0xffffff);
    m.userData.asph = true;
    m.onBeforeCompile = function (s) {
      s.uniforms.photoWet = wet;
      s.fragmentShader = 'uniform float photoWet;\n' + s.fragmentShader.replace('#include <map_fragment>', [
        'vec4 roadA = texture2D(map, vMapUv);',
        'vec4 roadB = texture2D(map, vMapUv + vec2(0.37, 0.61));',
        'float roadBlend = smoothstep(-0.5, 0.5, sin(vMapUv.y * 0.73 + sin(vMapUv.x * 0.51)) * cos(vMapUv.x * 0.47 - vMapUv.y * 0.23));',
        'diffuseColor *= mix(roadA, roadB, roadBlend * 0.65);',
        'float roadPatch = smoothstep(0.32, 0.85, sin(vMapUv.y * 0.39 + sin(vMapUv.x * 0.72)) * cos(vMapUv.x * 0.62 + vMapUv.y * 0.21));',
        'diffuseColor.rgb *= 1.0 - 0.13 * roadPatch;'
      ].join('\n'));
      if (paint && old.paint) {
        s.uniforms.photoPaint = { value: old.paint };
        s.vertexShader = 'varying vec2 vPhotoUv;\n' + s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvPhotoUv = uv;');
        s.fragmentShader = 'uniform sampler2D photoPaint; varying vec2 vPhotoUv;\n' + s.fragmentShader.replace('#include <color_fragment>', [
          '#include <color_fragment>',
          'float tireLane = fract(vPhotoUv.x * 3.0);',
          'float tireA = 1.0 - smoothstep(0.025, 0.095, abs(tireLane - 0.28));',
          'float tireB = 1.0 - smoothstep(0.025, 0.095, abs(tireLane - 0.72));',
          'float wear = 0.65 + 0.35 * sin(vPhotoUv.y * 72.0 + sin(vPhotoUv.y * 31.0));',
          'diffuseColor.rgb *= 1.0 - max(tireA, tireB) * wear * 0.17;',
          'vec3 lineSample = texture2D(photoPaint, vPhotoUv).rgb;',
          'float lineMask = smoothstep(0.32, 0.65, min(min(lineSample.r, lineSample.g), lineSample.b));',
          'diffuseColor.rgb = mix(diffuseColor.rgb, lineSample, lineMask);'
        ].join('\n'));
      }
      s.fragmentShader = s.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(1.0, 0.74, photoWet);')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= mix(1.0, 0.52, photoWet);');
    };
    m.customProgramCacheKey = function () { return 'photo-road-' + (paint ? 'lines' : 'plain'); };
    m.needsUpdate = true;
  }
  function ground(m, set, u, v, blend) {
    const old = original(m);
    maps(m, set, u, v, 0.55);
    if (blend) {
      m.onBeforeCompile = function (s, r) {
        old.compile.call(this, s, r);
        s.uniforms.photoRock = { value: blend.rock.color };
        s.uniforms.photoEarth = { value: blend.earth.color };
        s.fragmentShader = 'uniform sampler2D photoRock; uniform sampler2D photoEarth;\n' + s.fragmentShader.replace('#include <map_fragment>', [
          'vec4 groundSample = texture2D(map, vMapUv);',
          'float rockWeight = smoothstep(-0.10, 0.07, vColor.r - vColor.g);',
          'float shoreWeight = smoothstep(0.64, 0.80, vColor.r);',
          'groundSample.rgb = mix(groundSample.rgb, texture2D(photoRock, vMapUv).rgb, rockWeight);',
          'groundSample.rgb = mix(groundSample.rgb, texture2D(photoEarth, vMapUv).rgb, shoreWeight);',
          'diffuseColor *= groundSample;'
        ].join('\n'));
      };
      m.customProgramCacheKey = function () { return old.key + '|photo-biomes'; };
    }
    m.needsUpdate = true;
  }
  function facade(m, set) {
    const old = original(m);
    if (m.normalMap && m.normalMap.userData.photoInstance) return;
    m.normalMap = instance(set.normal, 4, 4); m.normalScale.set(0.22, 0.22);
    m.roughnessMap = instance(set.rough, 4, 4);
    m.onBeforeCompile = function (s, r) {
      old.compile.call(this, s, r);
      s.uniforms.photoWall = { value: set.color };
      s.fragmentShader = 'uniform sampler2D photoWall;\n' + s.fragmentShader.replace('#include <map_fragment>',
        '#include <map_fragment>\ndiffuseColor.rgb *= mix(vec3(1.0), texture2D(photoWall, vMapUv * 4.0).rgb * 1.7, 0.32);');
    };
    m.customProgramCacheKey = function () { return old.key + '|photo-facade'; };
    m.needsUpdate = true;
  }
  function smoothRock(g) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal');
    if (!p || !n || g.userData.photoSmooth) return;
    const sums = new Map(), keys = [];
    for (let i = 0; i < p.count; i++) {
      const key = [p.getX(i), p.getY(i), p.getZ(i)].map(function (v) { return Math.round(v * 10000); }).join(',');
      keys.push(key);
      if (!sums.has(key)) sums.set(key, new THREE.Vector3());
      sums.get(key).add(new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i)));
    }
    sums.forEach(function (v) { v.normalize(); });
    for (let i = 0; i < p.count; i++) {
      const v = sums.get(keys[i]); n.setXYZ(i, v.x, v.y, v.z);
    }
    n.needsUpdate = true; g.userData.photoSmooth = true;
  }
  function mountain(m, set) {
    const old = original(m);
    m.onBeforeCompile = function (s, r) {
      old.compile.call(this, s, r);
      s.uniforms.photoMountain = { value: set.color };
      s.vertexShader = 'varying vec2 vMountain;\n' + s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvMountain = (modelMatrix * vec4(position, 1.0)).xz / 24.0;');
      s.fragmentShader = 'uniform sampler2D photoMountain; varying vec2 vMountain;\n' + s.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(1.0), texture2D(photoMountain, vMountain).rgb * 1.7, 0.48);');
    };
    m.customProgramCacheKey = function () { return old.key + '|photo-mountain'; };
    m.needsUpdate = true;
  }
  function houseMaterial(base, set) {
    const m = base.clone(), old = original(base);
    m.onBeforeCompile = function (s, r) {
      old.compile.call(this, s, r);
      s.uniforms.photoWall = { value: set.color };
      s.vertexShader = 'varying vec3 vHousePos; varying vec3 vHouseNormal;\n' +
        s.vertexShader.replace('#include <begin_vertex>', [
          '#include <begin_vertex>',
          'vHousePos = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz / 2.0;',
          'vHouseNormal = normalize(mat3(instanceMatrix) * normal);'
        ].join('\n'));
      s.fragmentShader = 'uniform sampler2D photoWall; varying vec3 vHousePos; varying vec3 vHouseNormal;\n' +
        s.fragmentShader.replace('#include <color_fragment>', [
          '#include <color_fragment>',
          'vec3 blendW = pow(abs(normalize(vHouseNormal)), vec3(4.0));',
          'blendW /= max(0.001, blendW.x + blendW.y + blendW.z);',
          'vec3 plaster = texture2D(photoWall, vHousePos.zy).rgb * blendW.x +',
          '  texture2D(photoWall, vHousePos.xz).rgb * blendW.y + texture2D(photoWall, vHousePos.xy).rgb * blendW.z;',
          'diffuseColor.rgb *= mix(vec3(1.0), plaster * 1.7, 0.4);'
        ].join('\n'));
    };
    m.customProgramCacheKey = function () { return old.key + '|photo-house'; };
    m.needsUpdate = true;
    return m;
  }
  function applyScene(game) {
    const scene = game.scene, profile = game._profile;
    const asphaltRes = profile === 'pc' && (navigator.deviceMemory || 8) >= 8 ? '4k' : '2k';
    const jobs = [];
    function use(id, res, fn) {
      jobs.push(loadSet(id, res).then(function (set) {
        if (game.scene === scene && game._profile === profile) fn(set);
      }).catch(function (e) { console.warn('PBR yüzeyi yüklenemedi:', id, e); }));
    }
    const track = game.track, theme = track && track.cfg.theme;
    const wet = game.environment.wetUniform || { value: 0 };
    const roads = [];
    scene.traverse(function (o) {
      if (o.isMesh && (o.name === 'road' || o.name === 'ow-road-asphalt' || o.name === 'ow-road-dirt')) roads.push(o);
    });
    for (const o of roads) {
      const dirt = o.name === 'ow-road-dirt' || theme === 'terrain';
      const width = track ? track.halfWidth * 2 : 12;
      const length = track ? track.cfg.textureMeters : 14;
      use(dirt ? 'gravel_road' : 'asphalt_02', dirt ? '2k' : asphaltRes, function (set) {
        road(o.material, set, width / 3, length / 3, !dirt && theme !== 'city', wet);
      });
    }
    if (track && track.sidewalkMesh) use('concrete_pavement', '2k', function (set) {
      maps(track.sidewalkMesh.material, set, 1, 1, 0.5); track.sidewalkMesh.material.color.setHex(0xffffff);
    });
    if (track && track.groundMesh) {
      const id = theme === 'city' ? 'concrete_pavement' : theme === 'terrain' ? 'ground037' : 'grass_ground';
      use(id, '2k', function (set) {
        const g = track.groundMesh, width = g.geometry.parameters.width || 7200;
        ground(g.material, set, width / 3, width / 3);
      });
    }
    const openGround = scene.getObjectByName('ow-terrain');
    if (openGround) {
      jobs.push(Promise.all([loadSet('grass_ground', '2k'), loadSet('rock_04', '2k'), loadSet('ground037', '2k')])
        .then(function (sets) {
          if (game.scene === scene && game._profile === profile) ground(openGround.material, sets[0], 14, 14, { rock: sets[1], earth: sets[2] });
        }).catch(function (e) { console.warn('Arazi PBR yüklenemedi', e); }));
    }
    const walls = new Set(), rocks = new Set(), mountains = new Set(), land = [];
    scene.traverse(function (o) {
      if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
      const m = o.material, type = o.geometry.type, p = o.geometry.parameters;
      if (o.isInstancedMesh && m.emissiveMap && m.map) walls.add(m);
      if (o.userData.distanceStatic && o.castShadow && m.map && m.vertexColors) walls.add(m);
      if (o.isInstancedMesh && /^(IcosahedronGeometry|DodecahedronGeometry)$/.test(type) && m.flatShading) {
        rocks.add(m); smoothRock(o.geometry);
      }
      if (!o.isInstancedMesh && m.isMeshBasicMaterial && m.vertexColors && m.fog === false &&
          !o.geometry.getAttribute('uv') && o.geometry.getAttribute('position').count > 300) mountains.add(m);
      if (theme === 'terrain' && p && p.width === 1800 && m.vertexColors) land.push(m);
    });
    if (walls.size) use('concrete_wall_001', '2k', function (set) { walls.forEach(function (m) { facade(m, set); }); });
    if (game._open && NR.openFill) use('concrete_wall_001', '2k', function (set) {
      const houseMats = new Map();
      NR.openFill.filter(function (e) { return e.type === 'house'; }).forEach(function (e) {
        const base = e.m.material;
        if (base.userData.photoHouse) return;
        if (!houseMats.has(base)) {
          const m = houseMaterial(base, set); m.userData.photoHouse = true; houseMats.set(base, m);
        }
        e.m.material = houseMats.get(base);
      });
    });
    if (rocks.size) use('rock_04', '2k', function (set) {
      rocks.forEach(function (m) { m.flatShading = false; maps(m, set, 1, 1, 0.65); });
      mountains.forEach(function (m) { mountain(m, set); });
    });
    if (!rocks.size && mountains.size) use('rock_04', '2k', function (set) {
      mountains.forEach(function (m) { mountain(m, set); });
    });
    if (land.length) use('ground037', '2k', function (set) {
      land.forEach(function (m) { ground(m, set, 600, 600); });
    });
  }
  const fx = NR.screenFx;
  NR.screenFx = function (game, cfg) {
    if (lastScene !== game.scene || lastProfile !== game._profile) {
      lastScene = game.scene; lastProfile = game._profile;
      if (game.environment) applyScene(game);
    }
    fx(game, cfg);
  };
  NR.screenFx.settings = NR.screenFxSettings;
})();
