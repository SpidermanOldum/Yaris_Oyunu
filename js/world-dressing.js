/* Şehir mobilyaları ve kayalık vadide doğal kümeler */
(function () {
  'use strict';
  const original=NR.addWorldDetails;
  function batch(scene,geo,mat,items,shadow) {
    if(!items.length) { geo.dispose(); mat.dispose(); return; }
    const mesh=new THREE.InstancedMesh(geo,mat,items.length), d=new THREE.Object3D(), c=new THREE.Color();
    items.forEach(function(p,i) {
      d.position.set(p.x,p.y,p.z); d.rotation.set(p.pitch||0,p.yaw||0,p.roll||0);
      d.scale.set(p.sx,p.sy,p.sz); d.updateMatrix(); mesh.setMatrixAt(i,d.matrix);
      if(p.color!==undefined) mesh.setColorAt(i,c.setHex(p.color));
    });
    mesh.castShadow=!!shadow; mesh.receiveShadow=true; mesh.computeBoundingSphere(); scene.add(mesh);
  }
  function foliage() {
    const rnd=NR.U.rng(927), p=[], uv=[], n=[], d=new THREE.Object3D();
    const card=new THREE.PlaneGeometry(.65,.72).toNonIndexed();
    for(let i=0;i<10;i++) {
      const a=i*2.39996, r=.16+Math.sqrt(rnd())*.25;
      d.position.set(Math.cos(a)*r,(rnd()-.5)*.22,Math.sin(a)*r);
      d.rotation.set((rnd()-.5)*1.5,a,(rnd()-.5)*1.2); d.updateMatrix();
      const g=card.clone().applyMatrix4(d.matrix), v=g.attributes.position;
      for(let j=0;j<v.count;j++) { p.push(v.getX(j),v.getY(j),v.getZ(j)); n.push(0,.85,.15); }
      uv.push(...g.attributes.uv.array); g.dispose();
    }
    card.dispose();
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2)); return g;
  }
  function leafMaterial() {
    const m=new THREE.MeshStandardMaterial({alphaTest:.45,side:THREE.DoubleSide,roughness:.95,emissive:0x0a1005});
    new THREE.TextureLoader().load('assets/nature/oak.png',function(t) {
      t.colorSpace=THREE.SRGBColorSpace; t.userData.worldOwned=true;
      m.map=t; m.needsUpdate=true;
    });
    return m;
  }
  function city(tr) {
    const rnd=NR.U.rng(81736), metal=[], stone=[], timber=[], details=[], leaves=[];
    function add(list,w,x,y,z,sx,sy,sz,color) {
      const co=Math.cos(w.yaw),si=Math.sin(w.yaw);
      list.push({x:w.x+co*x+si*z,y:w.y+y,z:w.z-si*x+co*z,
        sx:sx,sy:sy,sz:sz,yaw:w.yaw,color:color});
    }
    for(let s=19;s<tr.L;s+=15+rnd()*8) for(const side of [-1,1]) {
      const w=tr.worldAt(s,side*(tr.halfWidth+tr.cfg.wallOffset+1.25));
      // Kısa metal babalar ve yansıtıcı şeritler kaldırım kenarında kalır.
      add(metal,w,0,.42,0,.14,.84,.14,0x42494b);
      add(details,w,0,.68,0,.16,.09,.16,0xc4bfa4);
      if(rnd()<.55) {
        const q=tr.worldAt(s+4.6,side*(tr.halfWidth+tr.cfg.wallOffset+3.4));
        if((tr.cityFootprints||[]).some(f=>Math.hypot(f.x-q.x,f.z-q.z)<f.r+1)) continue;
        add(stone,q,0,.21,0,.85,.42,1.75,0x756d61);
        add(stone,q,0,.43,0,.94,.09,1.84,0x938777);
        for(let k=0;k<5;k++) {
          const col=[0xb4c69a,0xc3c99a,0x9daf83][Math.floor(rnd()*3)];
          add(leaves,q,(rnd()-.5)*.18,.66+rnd()*.15,(k-2)*.30,.6,.45+rnd()*.22,.55,col);
        }
      } else {
        const q=tr.worldAt(s+4,side*(tr.halfWidth+tr.cfg.wallOffset+2.6));
        add(metal,q,0,.28,0,.34,.56,.34,0x3b4549);
        add(metal,q,0,.57,0,.38,.06,.38,0x555f62);
        for(let k=-2;k<=2;k++) add(timber,q,k*.10,.31,.18,.065,.40,.04,0x78573b);
      }
    }
    const box=new THREE.BoxGeometry(1,1,1);
    batch(tr.scene,box,new THREE.MeshStandardMaterial({roughness:.48,metalness:.7}),metal,true);
    batch(tr.scene,new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({roughness:.86}),stone,true);
    batch(tr.scene,new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({roughness:.86}),timber,true);
    batch(tr.scene,new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({roughness:.45}),details,false);
    batch(tr.scene,foliage(),leafMaterial(),leaves,false);
  }
  function terrain(tr) {
    const rnd=NR.U.rng(36549), rocks=[], shrubs=[], scree=[];
    for(let s=8;s<tr.L;s+=24+rnd()*16) for(const side of [-1,1]) {
      if(rnd()<.2) continue;
      const w=tr.worldAt(s,side*(tr.halfWidth+22+rnd()*32));
      if(tr.distToCenterSq(w.x,w.z)<Math.pow(tr.halfWidth+8,2)) continue;
      const base=tr.terrainHeightAt(w.x,w.z), yaw=rnd()*6.283, scale=1.4+rnd()*2.5;
      rocks.push({x:w.x,y:base+scale*.23,z:w.z,sx:scale*1.4,sy:scale*.85,sz:scale,yaw});
      for(let k=0;k<7;k++) {
        const a=rnd()*6.283,r=scale*(.75+rnd()*1.6),x=w.x+Math.cos(a)*r,z=w.z+Math.sin(a)*r;
        if(tr.distToCenterSq(x,z)<Math.pow(tr.halfWidth+2,2)) continue;
        const y=tr.terrainHeightAt(x,z),v=.18+rnd()*.66;
        scree.push({x:x,y:y+v*.15,z:z,sx:v*1.3,sy:v*.7,sz:v,yaw:rnd()*6.283});
        if(k%2===0) shrubs.push({x:x+1,y:y+.22,z:z,sx:.7,sy:.45,sz:.75,yaw:rnd()*6.283,color:rnd()<.5?0xb4c39a:0xc3c69a});
      }
    }
    for(let s=3;s<tr.L;s+=5+rnd()*3) for(const side of [-1,1]) {
      const base=tr.worldAt(s,side*(tr.halfWidth+4+rnd()*14));
      for(let j=0;j<3;j++) {
        const x=base.x+(rnd()-.5)*3,z=base.z+(rnd()-.5)*3;
        if(tr.distToCenterSq(x,z)<Math.pow(tr.halfWidth+2,2)) continue;
        const y=tr.terrainHeightAt(x,z), k=.7+rnd()*.8;
        shrubs.push({x:x,y:y+k*.24,z:z,sx:k,sy:k*.8,sz:k,yaw:rnd()*6.283,
          color:[0xb4c39a,0xc3c69a,0x9daf83][Math.floor(rnd()*3)]});
      }
    }
    const rockMat=new THREE.MeshStandardMaterial({color:0xb8aa95,roughness:1});
    const smallMat=new THREE.MeshStandardMaterial({color:0xb8aa95,roughness:1});
    const loader=new THREE.TextureLoader();
    for(const spec of [['color','map'],['normal','normalMap'],['rough','roughnessMap']]) {
      loader.load('assets/pbr/rock_04-'+spec[0]+'-2k.jpg',function(t) {
        t.colorSpace=spec[0]==='color'?THREE.SRGBColorSpace:THREE.NoColorSpace;
        t.wrapS=t.wrapT=THREE.RepeatWrapping;
        t.userData.worldOwned=true;
        for(const m of [rockMat,smallMat]) { m[spec[1]]=t; m.needsUpdate=true; }
      });
    }
    batch(tr.scene,new THREE.DodecahedronGeometry(1,2),rockMat,rocks,true);
    batch(tr.scene,new THREE.IcosahedronGeometry(1,1),smallMat,scree,true);
    batch(tr.scene,foliage(),leafMaterial(),shrubs,false);
  }
  NR.addWorldDetails=function(tr) {
    original(tr);
    if(tr.cfg.theme==='city') city(tr);
    if(tr.cfg.theme==='terrain' && tr.terrainHeightAt) terrain(tr);
  };
})();
