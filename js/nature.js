/* NİTRO ROTASI — dokulu doğa modelleri (ez-tree, MIT; kabuk dokusu ambientCG CC0) */
(function () {
  'use strict';
  const touch = matchMedia('(pointer: coarse)').matches, NEAR = touch ? 30 : 75, CAP = touch ? 12 : 60;
  const DIR = 'assets/nature/', models = {};
  let ready = false, trees = null, tick = 0, scene = null;

  const tl = new THREE.TextureLoader(), gl = new THREE.GLTFLoader();
  const tex = function (f, srgb) {
    return tl.loadAsync(DIR + f).then(function (t) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    });
  };
  // GLB'yi tek boyuta getirir: taban y=0, en büyük ölçü = size
  function glb(name, size) {
    return gl.loadAsync(DIR + name + '.glb').then(function (g) {
      g.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g.scene), s = box.getSize(new THREE.Vector3()), k = size / Math.max(s.x, s.y, s.z);
      const c = box.getCenter(new THREE.Vector3()), parts = [];
      g.scene.traverse(function (o) {
        if (!o.isMesh) return;
        const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
        geo.translate(-c.x, -box.min.y, -c.z); geo.scale(k, k, k);
        const m = o.material; m.transparent = false; m.alphaTest = 0.45; m.side = THREE.DoubleSide;
        parts.push([geo, m]);
      });
      models[name] = parts;
    });
  }
  Promise.all([tex('bark.jpg', true), tex('bark_n.jpg'), tex('oak.png', true), tex('pine.png', true),
    glb('grass', 0.8), glb('rock1', 1.8), glb('rock2', 1.8), glb('flower_white', 0.6)]).then(function (t) {
    models.tex = t; ready = true;
  }).catch(function (e) { console.warn('Doğa modelleri yüklenemedi:', (e && e.target && e.target.src) || e.message || e); });

  // Yaprak malzemesi: arka ışık geçirgenliği (translucency) + kenar ışığı (rim)
  function foliage(mat, rim) {
    if (!mat || mat.userData.foliage) return;
    mat.userData.foliage = true;
    mat.onBeforeCompile = function (s) {
      s.uniforms.uLeafSun = NR.leafSun || { value: new THREE.Color(1, 0.9, 0.75) };
      s.uniforms.uLeafRim = NR.leafRim || { value: new THREE.Color(0.3, 0.4, 0.55) };
      s.uniforms.uLeafSunDir = NR.sunDirUniform || { value: new THREE.Vector3(0, 1, 0) };
      s.fragmentShader = 'uniform vec3 uLeafSun, uLeafRim, uLeafSunDir;\n' + s.fragmentShader.replace('#include <lights_fragment_end>', [
        '#include <lights_fragment_end>',
        'vec3 leafV = normalize(vViewPosition);',
        'vec3 leafL = normalize((viewMatrix * vec4(uLeafSunDir, 0.0)).xyz);',
        'float leafBack = pow(max(dot(leafL, leafV), 0.0), 2.5);',
        'float leafRimF = pow(1.0 - clamp(abs(dot(normalize(normal), leafV)), 0.0, 1.0), 3.0);',
        'totalEmissiveRadiance += diffuseColor.rgb * (uLeafSun * leafBack * 0.85 + uLeafRim * leafRimF * 0.22);'
      ].join('\n'));
    };
    mat.customProgramCacheKey = function () { return 'foliage-v31'; };
    mat.needsUpdate = true;
  }

  function buildTree(preset, leafMap, seed, height) {
    const random=NR.U.rng(seed*113+51), wood=[], leaves=[];
    const pine=preset.indexOf('Pine')===0, up=new THREE.Vector3(0,1,0);
    function geometry(parts) {
      const p=[],n=[],uv=[],ix=[];
      parts.forEach(function(g) {
        const base=p.length/3;
        p.push(...g.attributes.position.array); n.push(...g.attributes.normal.array);
        uv.push(...g.attributes.uv.array);
        if(g.index) for(const i of g.index.array) ix.push(base+i);
        else for(let i=0;i<g.attributes.position.count;i++) ix.push(base+i);
        g.dispose();
      });
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
      g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
      g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2)); g.setIndex(ix);
      g.computeBoundingSphere(); return g;
    }
    function limb(a,b,r0,r1,bend,steps,sides) {
      const mid=a.clone().lerp(b,.5).add(bend);
      const curve=new THREE.QuadraticBezierCurve3(a,mid,b);
      const frames=curve.computeFrenetFrames(steps,false), p=[],n=[],uv=[],ix=[];
      for(let j=0;j<=steps;j++) {
        const t=j/steps, c=curve.getPoint(t), r=r0*(1-t)+r1*t;
        for(let i=0;i<=sides;i++) {
          const q=i/sides*Math.PI*2;
          const v=frames.normals[j].clone().multiplyScalar(Math.cos(q))
            .addScaledVector(frames.binormals[j],Math.sin(q));
          const rr=r*(1+.055*Math.sin(q*3+t*5+seed));
          p.push(c.x+v.x*rr,c.y+v.y*rr,c.z+v.z*rr); n.push(v.x,v.y,v.z);
          uv.push(i/sides*2,t*a.distanceTo(b)*.65);
          if(j<steps && i<sides) {
            const k=j*(sides+1)+i; ix.push(k,k+1,k+sides+1,k+1,k+sides+2,k+sides+1);
          }
        }
      }
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
      g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
      g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2)); g.setIndex(ix); wood.push(g);
      return curve;
    }
    const V=(x,y,z)=>new THREE.Vector3(x,y,z);
    function spray(base,dir,scale) {
      const g=new THREE.PlaneGeometry(scale*.86,scale,2,3);
      const p=g.attributes.position;
      for(let i=0;i<p.count;i++) {
        const x=p.getX(i), y=p.getY(i);
        p.setZ(i,Math.sin((y/scale+.5)*Math.PI)*scale*.13-Math.abs(x)*.16);
        p.setY(i,y+scale*.5);
      }
      g.computeVertexNormals();
      const q=new THREE.Quaternion().setFromUnitVectors(up,dir.clone().normalize());
      const spin=new THREE.Quaternion().setFromAxisAngle(up,random()*Math.PI*2);
      g.applyQuaternion(q.multiply(spin)); g.translate(base.x,base.y,base.z); leaves.push(g);
    }
    const trunk=limb(V(0,-.18,0),V(.22,height*.87,-.12),height*.043,height*.008,V(-.20,0,.12),10,12);
    for(let k=0;k<6;k++) {
      const a=k*1.047+random()*.25;
      limb(V(0,.35,0),V(Math.cos(a)*height*.12,-.16,Math.sin(a)*height*.12),
        height*.023,height*.006,V(0,.04,0),3,7);
    }
    const branches=pine?17:11;
    for(let k=0;k<branches;k++) {
      const t=pine ? .24+k/branches*.69 : .36+k/branches*.53;
      const a=k*2.39996+random()*.45, base=trunk.getPoint(t);
      const len=height*(pine?(.29*(1-t)+.05):(.19+random()*.12));
      const end=base.clone().add(V(Math.cos(a)*len,height*(pine ? .035 : .12+random()*.08),Math.sin(a)*len));
      const branch=limb(base,end,height*.014*(1-t*.5),height*.004,V(0,-height*.035,0),5,8);
      for(let j=0;j<3;j++) {
        const b=branch.getPoint(.48+j*.23), ang=a+(j-1)*.85+(random()-.5)*.3;
        const tip=b.clone().add(V(Math.cos(ang)*len*.46,height*(pine ? .025 : .07),Math.sin(ang)*len*.46));
        const twig=limb(b,tip,height*.005,height*.0015,V(0,.05,0),3,5);
        for(let m=0;m<3;m++) {
          const q=twig.getPoint(.36+m*.31), aa=ang+(m-1)*.9;
          spray(q,V(Math.cos(aa)*.7,.35+random()*.65,Math.sin(aa)*.7),height*(pine ? .115 : .16)*(.8+random()*.35));
        }
      }
    }
    spray(trunk.getPoint(.95),V(.05,1,0),height*.14);
    const bark = new THREE.MeshStandardMaterial({ map: models.tex[0], normalMap: models.tex[1], roughness: 0.95 });
    const leaf = new THREE.MeshStandardMaterial({ map: leafMap, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85,
      color: pine ? 0x9fb78e : 0xd5dfa8 });
    leaf.forceSinglePass=true; foliage(leaf);
    return [[geometry(wood),bark],[geometry(leaves),leaf]];
  }
  // Uzak ağaçlar: modelin fotoğrafını çıkarıp çapraz iki düzleme kaplar (4 üçgen)
  function impostor(renderer, parts, height) {
    const s = new THREE.Scene(), w = height * 0.9;
    parts.forEach(function (p) {
      s.add(new THREE.Mesh(p[0], new THREE.MeshBasicMaterial({ map: p[1].map, color: p[1].color, alphaTest: p[1].alphaTest, side: THREE.DoubleSide })));
    });
    const cam = new THREE.OrthographicCamera(-w / 2, w / 2, height, 0, 0.1, 100);
    cam.position.set(0, 0, 40);
    const rt = new THREE.WebGLRenderTarget(256, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const old = renderer.getRenderTarget(), color = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(rt); renderer.setClearColor(0x34451f, 0); renderer.clear(); renderer.render(s, cam);
    renderer.setRenderTarget(old); renderer.setClearColor(color, alpha);
    const a = new THREE.PlaneGeometry(w, height); a.translate(0, height / 2, 0);
    const b = a.clone(); b.rotateY(Math.PI / 2);
    const geo = new THREE.BufferGeometry(), pos = [], uv = [], nor = [], idx = [];
    [a, b].forEach(function (g, n) {
      pos.push.apply(pos, g.attributes.position.array); uv.push.apply(uv, g.attributes.uv.array);
      for (let i = 0; i < 4; i++) nor.push(0, 1, 0);
      g.index.array.forEach(function (i) { idx.push(i + n * 4); });
    });
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setIndex(idx);
    const mat = new THREE.MeshStandardMaterial({ map: rt.texture, color: 0xc8d2c0, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1 });
    mat.forceSinglePass = true;
    foliage(mat, false);
    return [geo, mat];
  }

  function swap(mesh, parts) {
    mesh.geometry = parts[0][0]; mesh.material = parts[0][1];
    parts.slice(1).forEach(function (p) {
      const extra = new THREE.InstancedMesh(p[0], p[1], mesh.count);
      extra.instanceMatrix = mesh.instanceMatrix; extra.boundingSphere = mesh.boundingSphere; extra.receiveShadow = true;
      mesh.add(extra);
    });
    mesh.boundingSphere.radius += 6;
  }
  // Yarım küre içine dağıtılmış yaprak kartları (boy ≈ 1)
  function leafCluster() {
    const rnd = NR.U.rng(31), pos = [], uv = [], nor = [], card = new THREE.PlaneGeometry(0.55, 0.55).toNonIndexed(), d = new THREE.Object3D();
    for (let i = 0; i < 46; i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 0.65, y = 0.15 + rnd() * 0.75 * (1 - r * 0.6);
      d.position.set(Math.cos(a) * r, y, Math.sin(a) * r); d.rotation.set(rnd() * 2 - 1, rnd() * 6.283, rnd() * 2 - 1); d.updateMatrix();
      const g = card.clone().applyMatrix4(d.matrix), p = g.attributes.position.array;
      for (let j = 0; j < p.length; j += 3) { pos.push(p[j], p[j + 1], p[j + 2]); nor.push(Math.cos(a) * r, 0.8, Math.sin(a) * r); }
      uv.push.apply(uv, g.attributes.uv.array);
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    return out;
  }
  function upgrade(game) {
    const list = game._open ? NR.openFill : [];
    scene = game.scene;
    const defs = { oak: [['Oak Medium', 2, 11, 7.5], ['Oak Small', 2, 29, 6]], pine: [['Pine Medium', 3, 5, 8.5], ['Pine Small', 3, 17, 7]] };
    trees = [];
    const variants = {};
    Object.keys(defs).forEach(function (type) {
      variants[type] = defs[type].map(function (d) {
        const parts = buildTree(d[0], models.tex[d[1]], d[2], d[3]);
        const near = parts.map(function (p) {
          const m = new THREE.InstancedMesh(p[0], p[1], CAP);
          m.count = 0; m.frustumCulled = false; m.castShadow = !touch; m.receiveShadow = true;
          scene.add(m); return m;
        });
        return { near: near, far: impostor(game.renderer, parts, d[3] * 1.05) };
      });
    });
    // v8'den kalan düşük poligonlu ağaçları gizleyip aynı yerlere yeni modelleri diker
    const cells = new Map(), old = [];
    scene.traverse(function (o) { if (o.userData.oldTree) old.push(o); });
    // Pist: koni ağaçlar ile top ağaç / selvi proplarını da aynı modellere çevir
    const M4 = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), eu = new THREE.Euler();
    scene.traverse(function (o) {
      if (o.userData.oldHide) { o.visible = false; o.userData.photoReplaced = true; }
      if (!o.isInstancedMesh) return;
      const m = /^prop_(broadleaf|cypress|sapling)/.exec(o.name), pine = o.userData.oldPine || (m && m[1] === 'cypress');
      if (!m && !o.userData.oldPine) return;
      o.visible = false; o.userData.photoReplaced = true;
      o.geometry.computeBoundingBox();
      const tall = o.userData.oldPine ? 9.5 : o.geometry.boundingBox.max.y;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, M4); M4.decompose(P, Q, S); eu.setFromQuaternion(Q, 'YXZ');
        const type = pine ? 'pine' : 'oak', s = S.y * tall / (pine ? 8.5 : 7.5), key = type + Math.floor(P.x / 150) + ':' + Math.floor(P.z / 150);
        if (!cells.has(key)) cells.set(key, { type: type, far: 1e9, h: 12, list: [] });
        cells.get(key).list.push([P.x, P.y, P.z, eu.y, s, s]);
      }
    });
    old.forEach(function (o) {
      o.visible = false; o.userData.photoReplaced = true;
      o.userData.oldTree.list.forEach(function (e, i) {
        const type = o.userData.oldTree.pine ? 'pine' : 'oak', key = type + Math.floor(e[0] / 150) + ':' + Math.floor(e[2] / 150);
        if (!cells.has(key)) cells.set(key, { type: type, far: 1e9, h: 12, list: [] });
        cells.get(key).list.push([e[0], e[1] - 0.05, e[2], (i * 2.399) % 6.283, e[3], e[3]]);
      });
    });
    cells.forEach(function (cell) {
      const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial(), cell.list.length);
      cell.list.forEach(function (t, i) {
        d.position.set(t[0], t[1], t[2]); d.rotation.set(0, t[3], 0); d.scale.set(t[4], t[5], t[4]); d.updateMatrix();
        m.setMatrixAt(i, d.matrix);
      });
      m.computeBoundingSphere(); scene.add(m);
      cell.m = m; list.push(cell);
    });
    const leaves = leafCluster(), leafMat = new THREE.MeshStandardMaterial({ map: models.tex[2], alphaTest: 0.5, side: THREE.DoubleSide,
      color: 0xb4c48a, emissive: 0x121a08, roughness: 0.9 });
    leafMat.forceSinglePass = true; foliage(leafMat);
    scene.traverse(function (o) {
      if (!o.isInstancedMesh || !/^prop_bush/.test(o.name)) return;
      o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox, k = Math.max(b.max.y, 0.6), g = leaves.clone(); g.scale(k, k, k);
      o.geometry = g; o.material = leafMat;
    });
    list.filter(function (e) { return e.type === 'bush'; }).forEach(function (e) { swap(e.m, [[leaves, leafMat]]); });
    let n = 0;
    list.forEach(function (e) {
      if (variants[e.type]) { const v = variants[e.type][n++ % 2]; swap(e.m, [v.far]); e.m.castShadow = false; e.v = v; trees.push(e); }
      else if (e.type === 'rock') swap(e.m, models[n++ % 2 ? 'rock1' : 'rock2']);
      else if (e.type === 'tuft') swap(e.m, models.grass);
      else if (e.type === 'flower') swap(e.m, models.flower_white);
    });
    trees.variants = [].concat(variants.oak, variants.pine);
    const canvas=document.createElement('canvas'); canvas.width=canvas.height=128;
    const ctx=canvas.getContext('2d'), grad=ctx.createRadialGradient(64,64,4,64,64,63);
    grad.addColorStop(0,'rgba(0,0,0,.75)'); grad.addColorStop(.32,'rgba(0,0,0,.48)');
    grad.addColorStop(.72,'rgba(0,0,0,.15)'); grad.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=grad; ctx.fillRect(0,0,128,128);
    const plane=new THREE.PlaneGeometry(1,1); plane.rotateX(-Math.PI/2);
    const sm=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,
      opacity:.55,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
    trees.shadows=new THREE.InstancedMesh(plane,sm,250);
    trees.shadows.name='tree-contact-shadows'; trees.shadows.count=0;
    trees.shadows.frustumCulled=false; scene.add(trees.shadows);
  }

  const d = new THREE.Object3D(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  function refresh(cam,game) {   // yakındaki ağaçlar tam modele, uzaklar fotoğrafa döner
    trees.variants.forEach(function (v) { v.n = 0; });
    trees.forEach(function (e) {
      const s = e.m.boundingSphere, close = cam.distanceTo(s.center) < NEAR + s.radius;
      if (!close && !e.close) return;
      e.close = close;
      e.list.forEach(function (t, i) {
        d.position.set(t[0], t[1], t[2]); d.rotation.set(0, t[3], 0); d.scale.set(t[4], t[5], t[4]); d.updateMatrix();
        const near = close && e.v.n < CAP && Math.hypot(t[0] - cam.x, t[2] - cam.z) < NEAR;
        if (near) { e.v.near.forEach(function (m) { m.setMatrixAt(e.v.n, d.matrix); }); e.v.n++; }
        e.m.setMatrixAt(i, near ? zero : d.matrix);
      });
      e.m.instanceMatrix.needsUpdate = true;
    });
    trees.variants.forEach(function (v) { v.near.forEach(function (m) { m.count = v.n; m.instanceMatrix.needsUpdate = true; }); });
    let count=0;
    for(const e of trees) {
      for(const t of e.list) {
        if(count>=250 || Math.hypot(t[0]-cam.x,t[2]-cam.z)>55) continue;
        const height=(x,z)=>game._open ? game.openWorld.heightAt(x,z) :
          game.track && game.track.terrainHeightAt ? game.track.terrainHeightAt(x,z) : t[1];
        const dx=(height(t[0]+.5,t[2])-height(t[0]-.5,t[2]));
        const dz=(height(t[0],t[2]+.5)-height(t[0],t[2]-.5));
        const normal=new THREE.Vector3(-dx,1,-dz).normalize();
        d.position.set(t[0],t[1]+.09,t[2]);
        d.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),normal);
        d.scale.set(2.8*t[4],1,2.8*t[4]); d.updateMatrix();
        trees.shadows.setMatrixAt(count++,d.matrix);
      }
    }
    trees.shadows.count=count; trees.shadows.instanceMatrix.needsUpdate=true;
  }

  const fx = NR.screenFx;
  NR.screenFx = function (game, cfg) {
    if (ready && scene !== game.scene && game.cars && game.cars.length && (!game._open || (game.openWorld && NR.openFill))) upgrade(game);
    if (trees) {
      if (tick++ % 15 === 0) refresh(game.camera.position,game);
    }
    fx(game, cfg);
  };
})();
