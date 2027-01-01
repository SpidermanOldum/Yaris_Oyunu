/* Yarış bölgelerine özgü arazi, mimari ve yol kenarı düzeni */
(function () {
  'use strict';
  const D=NR.Design;
  function batch(scene,geo,mat,items,shadow) {
    if(!items.length){geo.dispose();mat.dispose();return;}
    const m=new THREE.InstancedMesh(geo,mat,items.length),d=new THREE.Object3D(),c=new THREE.Color();
    items.forEach(function(e,i){
      d.position.set(e.x,e.y,e.z);d.rotation.set(e.pitch||0,e.yaw||0,e.roll||0);
      d.scale.set(e.sx,e.sy,e.sz);d.updateMatrix();m.setMatrixAt(i,d.matrix);
      if(e.color!==undefined)m.setColorAt(i,c.setHex(e.color));
    });
    m.castShadow=!!shadow;m.receiveShadow=true;m.computeBoundingSphere();scene.add(m);
  }
  function rockGeometry() {
    const g=new THREE.IcosahedronGeometry(1,2),p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const k=1+.18*Math.sin(8*x+3*z)*Math.cos(6*y-2*x)+.09*Math.sin(15*z+5*y);
      p.setXYZ(i,x*k,y*k,z*k);
    }
    g.computeVertexNormals();return g;
  }
  NR.makePineFoliage=function() {
    const p=[],uv=[],n=[],d=new THREE.Object3D(),card=new THREE.PlaneGeometry(1,1).toNonIndexed();
    for(let layer=0;layer<5;layer++)for(let j=0;j<6;j++){
      const a=j*Math.PI/3+layer*1.1,r=(5-layer)*.19;
      d.position.set(Math.cos(a)*r*.5,1.2+layer*.78,Math.sin(a)*r*.5);
      d.rotation.set(Math.cos(a)*.45,a,Math.sin(a)*.45);
      d.scale.set(r*1.5+.45,1.5,1);d.updateMatrix();
      const g=card.clone().applyMatrix4(d.matrix),v=g.attributes.position;
      for(let i=0;i<v.count;i++){p.push(v.getX(i),v.getY(i),v.getZ(i));n.push(Math.cos(a)*.35,.8,Math.sin(a)*.35);}
      uv.push(...g.attributes.uv.array);g.dispose();
    }
    card.dispose();const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));return g;
  };
  NR.pineFoliageMaterial=function() {
    const m=new THREE.MeshStandardMaterial({alphaTest:.46,side:THREE.DoubleSide,roughness:1,emissive:0x0a1005});
    new THREE.TextureLoader().load('assets/nature/pine.png',function(t){
      t.colorSpace=THREE.SRGBColorSpace;t.userData.worldOwned=true;m.map=t;m.needsUpdate=true;
    });return m;
  };
  function rockMaterial() {
    const m=new THREE.MeshStandardMaterial({roughness:1,flatShading:false});
    const loader=new THREE.TextureLoader();
    for(const pair of [['color','map'],['normal','normalMap'],['rough','roughnessMap']])loader.load('assets/pbr/rock_04-'+pair[0]+'-2k.jpg',function(t){
      t.colorSpace=pair[0]==='color'?THREE.SRGBColorSpace:THREE.NoColorSpace;t.userData.worldOwned=true;
      m[pair[1]]=t;m.needsUpdate=true;
    });
    return m;
  }
  function facadeMaterial(style) {
    const c=document.createElement('canvas');c.width=c.height=512;
    const ctx=c.getContext('2d'),r=NR.U.rng(822);
    const styles=[
      {wall:'#a39a88',edge:'#766e60',top:'#8e9ca0',low:'#39464b',cols:5,rows:6,pad:13},
      {wall:'#8e7868',edge:'#655345',top:'#84979e',low:'#303c41',cols:7,rows:7,pad:15},
      {wall:'#536974',edge:'#394d55',top:'#91adb9',low:'#304b58',cols:8,rows:10,pad:4}
    ],s=styles[style];
    ctx.fillStyle=s.wall;ctx.fillRect(0,0,512,512);
    for(let y=0;y<s.rows;y++)for(let x=0;x<s.cols;x++){
      const w=512/s.cols,h=512/s.rows,a=x*w,b=y*h,p=s.pad;
      ctx.fillStyle=s.edge;ctx.fillRect(a,b,w,2);
      ctx.fillStyle='#3f4545';ctx.fillRect(a+p-2,b+7,w-2*p+4,h-16);
      const g=ctx.createLinearGradient(0,b+8,0,b+h-9);
      g.addColorStop(0,r()>.93?'#c5a16d':s.top);g.addColorStop(1,s.low);
      ctx.fillStyle=g;ctx.fillRect(a+p,b+9,w-2*p,h-20);
      ctx.fillStyle=s.edge;ctx.fillRect(a+w/2,b+9,2,h-20);
      ctx.fillStyle=s.wall;ctx.fillRect(a+p-3,b+h-10,w-2*p+6,3);
      if(style===1)for(let k=0;k<5;k++){ctx.fillStyle='rgba(74,54,42,.20)';ctx.fillRect(a,b+k*3,w,1);}
    }
    const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.userData.worldOwned=true;
    return new THREE.MeshStandardMaterial({map:t,roughness:.68,metalness:.08});
  }
  function pavingMaterial() {
    const c=document.createElement('canvas');c.width=c.height=512;
    const x=c.getContext('2d'),r=NR.U.rng(443);
    x.fillStyle='#72736f';x.fillRect(0,0,512,512);
    for(let j=0;j<8;j++)for(let i=-1;i<8;i++){
      const a=i*64+(j%2)*32,b=j*64,v=137+Math.floor(r()*15);
      x.fillStyle='rgb('+v+','+(v+1)+','+(v-3)+')';x.fillRect(a+1,b+1,62,62);
      for(let k=0;k<24;k++){x.fillStyle='rgba(70,65,55,.10)';x.fillRect(a+r()*62,b+r()*62,1,1);}
    }
    const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.userData.worldOwned=true;
    return new THREE.MeshStandardMaterial({map:t,roughness:.89,side:THREE.DoubleSide});
  }
  function oakFoliage() {
    const p=[],uv=[],n=[],d=new THREE.Object3D(),r=NR.U.rng(525),card=new THREE.PlaneGeometry(1,1).toNonIndexed();
    for(let i=0;i<12;i++){
      const a=i*2.39996;
      d.position.set(Math.cos(a)*.65,2.6+(i%4)*.43,Math.sin(a)*.65);
      d.rotation.set((r()-.5)*.8,a,(r()-.5)*.7);d.scale.set(2.2,2.4,1);d.updateMatrix();
      const g=card.clone().applyMatrix4(d.matrix),v=g.attributes.position;
      for(let j=0;j<v.count;j++){p.push(v.getX(j),v.getY(j),v.getZ(j));n.push(Math.cos(a)*.3,.8,Math.sin(a)*.3);}
      uv.push(...g.attributes.uv.array);g.dispose();
    }
    card.dispose();const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));return g;
  }
  function oakMaterial() {
    const m=new THREE.MeshStandardMaterial({alphaTest:.46,side:THREE.DoubleSide,roughness:1,emissive:0x0a1005});
    new THREE.TextureLoader().load('assets/nature/oak.png',function(t){
      t.colorSpace=THREE.SRGBColorSpace;t.userData.worldOwned=true;m.map=t;m.needsUpdate=true;
    });return m;
  }
  NR.buildDesignedTrack=function(tr) {
    const kind=tr.cfg.design, rnd=NR.U.rng(kind==='harbor'?581:kind==='metro'?732:914);
    const cells=new Map(),cs=32;
    for(let i=0;i<tr.N;i+=3){
      const key=Math.floor(tr.px[i]/cs)+','+Math.floor(tr.pz[i]/cs);
      if(!cells.has(key))cells.set(key,[]);cells.get(key).push(i);
    }
    function near(x,z) {
      const a=Math.floor(x/cs),b=Math.floor(z/cs);let best=55*55,idx=-1;
      for(let j=-2;j<=2;j++)for(let k=-2;k<=2;k++){
        const list=cells.get((a+k)+','+(b+j));if(!list)continue;
        for(const i of list){const d=(x-tr.px[i])**2+(z-tr.pz[i])**2;if(d<best){best=d;idx=i;}}
      }
      return {d:Math.sqrt(best),i:idx};
    }
    function groundY(x,z) {
      const n=near(x,z),base=D.trackGround(kind,x,z);
      if(n.i<0)return base;
      const t=1-D.smooth(tr.halfWidth+4,50,n.d);
      return base*(1-t)+(tr.py[n.i]-1.05)*t;
    }
    const g=new THREE.PlaneGeometry(1600,1600,144,144);g.rotateX(-Math.PI/2);
    const pos=g.attributes.position,col=new Float32Array(pos.count*3),c=new THREE.Color();
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),z=pos.getZ(i),n=D.noise(x*.018+4,z*.018+9);
      pos.setY(i,groundY(x,z));
      if(kind==='harbor')c.setHSL(.22+n*.025,.20,.35+n*.12);
      else if(kind==='metro')c.setHSL(.10,.045,.40+n*.08);
      else c.setHSL(.09+n*.035,.22,.39+n*.13);
      col.set([c.r,c.g,c.b],i*3);
    }
    g.setAttribute('color',new THREE.BufferAttribute(col,3));g.computeVertexNormals();
    const tex=kind==='metro'?null:NR.Tex.grass().clone();
    if(tex){tex.userData.worldOwned=true;tex.repeat.set(120,120);}
    const land=new THREE.Mesh(g,new THREE.MeshStandardMaterial({map:tex,vertexColors:true,roughness:1}));
    land.receiveShadow=true;land.name='designed-land';tr.scene.add(land);tr.groundMesh=land;
    // Yolun kenarını araziye bağlayan sürekli banket
    const v=[],uv=[],ix=[];
    for(const side of [-1,1]){
      const start=v.length/3;
      for(let i=0;i<=tr.N;i++){
        const j=i%tr.N;
        for(const off of [tr.halfWidth,tr.halfWidth+2.2,tr.halfWidth+10]){
          const w=tr.worldAt(i*tr.segLen,side*off);
          const h=off===tr.halfWidth?w.y-.035:off===tr.halfWidth+2.2?w.y-.18:groundY(w.x,w.z)+.06;
          v.push(w.x,h,w.z);uv.push(off/3,i*tr.segLen/3);
        }
        if(i<tr.N)for(let k=0;k<2;k++){const a=start+i*3+k;ix.push(a,a+3,a+1,a+1,a+3,a+4);}
      }
    }
    const shoulder=new THREE.BufferGeometry();shoulder.setAttribute('position',new THREE.Float32BufferAttribute(v,3));
    shoulder.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));shoulder.setIndex(ix);shoulder.computeVertexNormals();
    const sm=new THREE.Mesh(shoulder,new THREE.MeshStandardMaterial({color:kind==='alpine'?0x977e62:0x747676,roughness:1,side:THREE.DoubleSide}));
    sm.receiveShadow=true;tr.scene.add(sm);
    const boxes=[],buildings=[[],[],[]],glass=[],metal=[],rocks=[],trees=[],oaks=[],trunks=[],lights=[],paint=[],signs=[[],[],[]];
    function put(list,x,y,z,sx,sy,sz,yaw,color){list.push({x,y,z,sx,sy,sz,yaw,color});}
    function at(list,w,l,y,f,sx,sy,sz,color){
      const co=Math.cos(w.yaw),si=Math.sin(w.yaw);
      put(list,w.x+co*l+si*f,w.y+y,w.z-si*l+co*f,sx,sy,sz,w.yaw,color);
    }
    const occupied=[];
    for(let s=12;s<tr.L;s+=kind==='metro'?17:32)for(const side of [-1,1]){
      const w=tr.worldAt(s,side*(tr.halfWidth+2));
      at(metal,w,0,1.8,0,.13,3.6,.13,0x39434a);
      at(lights,w,0,3.55,0,.24,.24,.24,0xffdc9b);
      if(kind==='metro'){
        const q=tr.worldAt(s,side*(tr.halfWidth+15+rnd()*12)),sx=10+rnd()*6,sz=12+rnd()*7,r=Math.hypot(sx,sz)*.5;
        if(near(q.x,q.z).d<tr.halfWidth+r+2 || occupied.some(o=>Math.hypot(o.x-q.x,o.z-q.z)<o.r+r+2))continue;
        occupied.push({x:q.x,z:q.z,r});
        const y=groundY(q.x,q.z),style=Math.floor(rnd()*3),h=7+Math.floor(rnd()*(style===2?9:5))*3.1;
        const b={x:q.x,y,z:q.z,yaw:q.yaw};
        at(boxes,b,0,.04,0,sx+2,.18,sz+2,0x85817a);
        at(buildings[style],b,0,h/2-.5,0,sx,h+1,sz,0xffffff);
        at(boxes,b,0,h+.14,0,sx+.45,.35,sz+.45,0x494d50);
        at(boxes,b,0,h+.75,0,sx*.4,1.2,sz*.35,0x62666a);
        for(let f=2.1;f<h-1;f+=3.1) {
          at(boxes,b,0,f-.92,0,sx+.22,.19,sz+.22,0xa39682);
          if(style===1&&f>3)at(boxes,b,-side*(sx/2+.38),f-.8,0,.85,.16,sz*.7,0x87796a);
        }
        if(style===2)for(let z=-sz/2+1;z<sz/2;z+=2.5)
          at(metal,b,-side*(sx/2+.08),h/2,z,.14,h,.12,0x69747a);
        at(glass,b,0,1.3,0,sx+.05,2.25,sz+.05,0x455e69);
        at(boxes,b,-side*(sx/2+.5),3.15,0,1.25,.20,sz*.8,0x785346);
        const sign=signs[style];
        at(sign,b,-side*(sx/2+.06),3.7,0,.01,.65,sz*.65);
        const label=sign[sign.length-1];label.yaw=b.yaw-side*Math.PI/2;label.sx=sz*.65;label.sz=1;
        for(let f=2.2;f<h-1;f+=3.1) {
          at(glass,b,0,f,0,sx+.04,1.5,sz+.04,0x415765);
          at(boxes,b,0,f-.83,0,sx+.18,.15,sz+.18,0xa79c89);
        }
      } else if(kind==='harbor') {
        const q=tr.worldAt(s,side*(tr.halfWidth+9+rnd()*12));
        if(near(q.x,q.z).d>tr.halfWidth+4) {
          const y=groundY(q.x,q.z);
          if(q.z>65) {
            for(let k=0;k<2;k++){
              const b={x:q.x,y:y+k*2.55,z:q.z,yaw:q.yaw};
              const col=[0x9b4f3d,0x496b7b,0x8c8057][Math.floor(rnd()*3)];
              at(boxes,b,0,1.3,0,2.5,2.55,6,col);
              for(const side of [-1,1]){
                for(let z=-2.7;z<=2.7;z+=.45)at(metal,b,side*1.26,1.3,z,.07,2.25,.08,0x756d61);
                at(metal,b,side*1.27,.15,0,.10,.16,6.1,0x534c43);
                at(metal,b,side*1.27,2.47,0,.10,.16,6.1,0x534c43);
              }
            }
          } else {
            put(boxes,q.x,y+2.1,q.z,5,4.2,9,q.yaw,0x786c60);
            put(metal,q.x,y+4.3,q.z,5.4,.25,9.4,q.yaw,0x4c5355);
          }
        }
      } else {
        for(let k=0;k<4;k++){
          const q=tr.worldAt(s+rnd()*13,side*(tr.halfWidth+12+rnd()*39));
          const y=groundY(q.x,q.z),sz=1.4+rnd()*4;
          if(near(q.x,q.z).d<tr.halfWidth+sz+2)continue;
          put(rocks,q.x,y+sz*.18,q.z,sz*1.5,sz*(.6+rnd()),sz,rnd()*6.28,0xb5a28c);
          if(k%2===0){
            put(trunks,q.x+sz*2,y+1,q.z,.28,2,.28,0,0x5e4933);
            put(trees,q.x+sz*2,y+.9,q.z,1,1.1+rnd(),1,rnd()*6.28,0x627749);
          }
        }
      }
      if(Math.floor(s)%3===0)at(paint,w,0,.04,0,.24,.08,.7,0xd1b068);
    }
    if(kind==='harbor'){
      const sea=new THREE.Mesh(new THREE.PlaneGeometry(1600,700),new THREE.MeshStandardMaterial({color:0x397784,metalness:.35,roughness:.18,envMapIntensity:1.3}));
      sea.rotation.x=-Math.PI/2;sea.position.set(0,-.5,500);tr.scene.add(sea);
      put(boxes,0,3.25,161,520,.75,21,0,0x77766d);
      const yard=new THREE.Mesh(new THREE.PlaneGeometry(430,65),pavingMaterial());
      yard.material.map.repeat.set(215,32.5);
      yard.rotation.x=-Math.PI/2;yard.position.set(-5,4.1,-186);yard.receiveShadow=true;tr.scene.add(yard);
      for(let x=-175;x<=160;x+=65){
        put(boxes,x,8,-192,36,8,19,0,0x807d70);
        put(boxes,x,12.2,-192,37,.55,20,0,0x52595a);
        for(let k=-2;k<=2;k++){
          put(metal,x+k*6,7.2,-182.4,4.5,5.6,.18,0,0x424d50);
          put(glass,x+k*6,10.7,-182.25,4.4,1.05,.12,0,0x687f88);
          put(paint,x+k*6,4.18,-176,.12,.035,8,0,0xc5ad69);
        }
      }
      for(let x=-230;x<220;x+=38){
        const z=190,y=2.8;
        put(boxes,x,y,z,8,.55,40,0,0x716150);
        for(const dx of [-3.3,3.3])for(const dz of [-9,0,9])put(metal,x+dx,y+.2,z+dz,.3,1.2,.3,0,0x41494b);
      }
      for(const x of [-115,55]){
        const shape=new THREE.Shape();
        shape.moveTo(-12,-2.7);shape.lineTo(7,-2.7);shape.lineTo(13,0);
        shape.lineTo(7,2.7);shape.lineTo(-12,2.7);shape.closePath();
        const hull=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:1.8,bevelEnabled:true,bevelSize:.22,bevelThickness:.15,bevelSegments:1}),
          new THREE.MeshStandardMaterial({color:0x334a52,metalness:.4,roughness:.55}));
        hull.rotation.x=-Math.PI/2;hull.position.set(x,-.4,240);tr.scene.add(hull);
        put(boxes,x-7,2.8,240,5,3,4,0,0xbab7a6);
        put(glass,x-7,3.5,240,5.05,1,4.05,0,0x526c78);
        for(let k=0;k<3;k++)put(boxes,x-1+k*4.2,2.6,240,3.8,2.2,3.7,0,[0x9a5644,0x536d77,0x82744f][k]);
      }
      const steel=new THREE.MeshStandardMaterial({color:0x9a6942,metalness:.62,roughness:.52});
      function beam(group,a,b,width){
        const v=new THREE.Vector3().subVectors(b,a);
        const m=new THREE.Mesh(new THREE.BoxGeometry(width,v.length(),width),steel);
        m.position.copy(a).addScaledVector(v,.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());group.add(m);
      }
      for(const x of [-175,-30,115]){
        const group=new THREE.Group();group.position.set(x,3.4,177);
        const V=(a,b,c)=>new THREE.Vector3(a,b,c);
        for(const a of [-2,2])for(const z of [-3,3])beam(group,V(a,0,z),V(a*.6,14,z*.6),.42);
        beam(group,V(0,14,-3),V(0,19,15),.50);
        beam(group,V(0,14,-3),V(0,19,-8),.50);
        beam(group,V(0,19,-8),V(0,19,15),.24);
        beam(group,V(0,19,15),V(0,8,15),.09);
        for(let k=0;k<5;k++)beam(group,V(0,14+k*.8,-3+k*3.5),V(0,19,-3+(k+1)*3.5),.16);
        tr.scene.add(group);
      }
    }
    if(kind==='metro'){
      const v=[],uv=[],ix=[];
      for(const side of [-1,1]){
        const base=v.length/3;
        for(let i=0;i<=tr.N;i++){
          for(const off of [tr.halfWidth+.85,tr.halfWidth+6.2]){
            const w=tr.worldAt(i*tr.segLen,side*off);
            v.push(w.x,w.y-.025,w.z);uv.push(off/2,i*tr.segLen/2);
          }
          if(i<tr.N){const a=base+i*2;ix.push(a,a+2,a+1,a+1,a+2,a+3);}
        }
      }
      const walk=new THREE.BufferGeometry();walk.setAttribute('position',new THREE.Float32BufferAttribute(v,3));
      walk.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));walk.setIndex(ix);walk.computeVertexNormals();
      const pavement=new THREE.Mesh(walk,pavingMaterial());pavement.receiveShadow=true;tr.scene.add(pavement);
      for(let s=20;s<tr.L;s+=22)for(const side of [-1,1]){
        const w=tr.worldAt(s,side*(tr.halfWidth+4.8));
        at(boxes,w,0,.17,0,1.5,.38,1.5,0x65635d);
        at(trunks,w,0,1.25,0,.22,2.3,.22,0x574331);
        at(oaks,w,0,.18,0,.62,.75,.62,0xb2c395);
        if(Math.floor(s/22)%2===0) {
          at(boxes,w,0,.52,2.0,.5,.14,1.7,0x775540);
          at(metal,w,0,.27,1.4,.38,.52,.10,0x41494c);
          at(metal,w,0,.27,2.6,.38,.52,.10,0x41494c);
        }
      }
      // Uzak mahalleler, pistin yakınındaki sokaklardan ayrı bloklar
      for(let x=-490;x<=490;x+=56)for(let z=-490;z<=490;z+=56){
        const d=Math.hypot(x,z);
        if(d<345||d>540||near(x,z).d<40)continue;
        const y=groundY(x,z),h=12+Math.floor(rnd()*12)*3.1;
        put(buildings[2],x,y+h/2-3,z,18+rnd()*8,h+6,20+rnd()*8,0,0xc6c2b8);
        put(boxes,x,y+h+.2,z,25,.5,29,0,0x656a6b);
        put(boxes,x,y+h+1.4,z,9,2.2,10,0,0x777b77);
      }
    }
    if(kind==='alpine'){
      // Dağ galerisinin kolonları ve üst örtüsü
      for(let s=tr.L*.35;s<tr.L*.37;s+=5){
        const w=tr.worldAt(s,0),b={x:w.x,y:w.y,z:w.z,yaw:w.yaw};
        at(boxes,b,-tr.halfWidth-1.5,2.5,0,1.0,5.5,1.2,0x8e887b);
        at(boxes,b,tr.halfWidth+1.5,2.5,0,1.0,5.5,5.15,0x8e887b);
        at(boxes,b,0,5.5,0,tr.halfWidth*2+4,.65,5.15,0x777568);
        at(metal,b,0,5.08,0,tr.halfWidth*2+2,.18,.32,0x575b56);
      }
    }
    const standard=(rough,metalness)=>new THREE.MeshStandardMaterial({roughness:rough,metalness:metalness||0});
    batch(tr.scene,new THREE.BoxGeometry(1,1,1),standard(.83),boxes,true);
    for(let i=0;i<3;i++)if(buildings[i].length)batch(tr.scene,new THREE.BoxGeometry(1,1,1),facadeMaterial(i),buildings[i],true);
    const labels=['ATLAS KAFE','BAKIR MARKET','ATLAS BANKA'];
    signs.forEach(function(list,i){
      if(!list.length)return;
      const c=document.createElement('canvas');c.width=512;c.height=96;const x=c.getContext('2d');
      x.fillStyle=['#344d52','#715345','#34495d'][i];x.fillRect(0,0,512,96);
      x.fillStyle='#ded4b8';x.font='bold 43px sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText(labels[i],256,49,480);
      const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.userData.worldOwned=true;
      batch(tr.scene,new THREE.PlaneGeometry(1,1),new THREE.MeshStandardMaterial({map:t,roughness:.8,side:THREE.DoubleSide}),list,false);
    });
    batch(tr.scene,new THREE.BoxGeometry(1,1,1),standard(.22,.55),glass,false);
    batch(tr.scene,new THREE.BoxGeometry(1,1,1),standard(.48,.65),metal,true);
    batch(tr.scene,new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial(),lights,false);
    batch(tr.scene,new THREE.BoxGeometry(1,1,1),standard(.9),paint,false);
    if(rocks.length)batch(tr.scene,rockGeometry(),rockMaterial(),rocks,true);
    if(trees.length)batch(tr.scene,NR.makePineFoliage(),NR.pineFoliageMaterial(),trees,false);
    batch(tr.scene,new THREE.CylinderGeometry(1,1,1,7),standard(1),trunks,false);
    if(oaks.length)batch(tr.scene,oakFoliage(),oakMaterial(),oaks,false);
  };
})();
