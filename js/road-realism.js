/* Yol işaretleri, onarım izleri ve viraj levhaları */
(function () {
  'use strict';
  const rand = NR.U.rng(14827);
  let paint, repair, sign;
  function canvasTexture(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, NR.maxAniso || 4);
    return t;
  }
  function materials() {
    if (paint) return;
    const worn = canvasTexture(128, 512, function (ctx, w, h) {
      ctx.fillStyle = '#e5e0ce'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) {
        const x = rand()*w, y = rand()*h, v = 120 + rand()*90;
        ctx.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',.22)';
        ctx.fillRect(x, y, 1 + rand()*2, 1 + rand()*3);
      }
      ctx.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 550; i++) {
        const x = rand()<.65 ? (rand()<.5 ? rand()*9 : w-rand()*9) : rand()*w;
        ctx.beginPath(); ctx.ellipse(x, rand()*h, .5+rand()*2, .5+rand()*3, 0, 0, Math.PI*2); ctx.fill();
      }
    });
    worn.wrapS = worn.wrapT = THREE.RepeatWrapping;
    paint = new THREE.MeshStandardMaterial({map:worn, roughness:.84, metalness:0,
      alphaTest:.38, side:THREE.DoubleSide, polygonOffset:true, polygonOffsetFactor:-1});
    const patch = canvasTexture(256, 512, function (ctx, w, h) {
      const im = ctx.createImageData(w,h);
      for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
        const u=(x/w-.5)*2, v=(y/h-.5)*2, k=(y*w+x)*4;
        const edge=Math.max(Math.abs(u),Math.abs(v));
        const a=Math.max(0,Math.min(1,(.90-edge+(rand()-.5)*.14)*24));
        const g=34+rand()*24;
        im.data[k]=g; im.data[k+1]=g+1; im.data[k+2]=g+2; im.data[k+3]=a*190;
      }
      ctx.putImageData(im,0,0);
    });
    repair = new THREE.MeshStandardMaterial({map:patch, roughness:.94, transparent:true,
      depthWrite:false, side:THREE.DoubleSide, polygonOffset:true, polygonOffsetFactor:-2});
    sign = canvasTexture(256, 128, function(ctx,w,h) {
      ctx.fillStyle='#e9e5ce'; ctx.fillRect(0,0,w,h);
      ctx.fillStyle='#20252a'; ctx.fillRect(5,5,w-10,h-10);
      ctx.fillStyle='#e8bc35';
      for(let x=-10;x<w;x+=80) {
        ctx.beginPath(); ctx.moveTo(x,12); ctx.lineTo(x+32,12); ctx.lineTo(x+71,64);
        ctx.lineTo(x+32,116); ctx.lineTo(x,116); ctx.lineTo(x+39,64); ctx.closePath(); ctx.fill();
      }
    });
  }
  function bucket() { return {p:[], uv:[], ix:[]}; }
  function ribbon(b, at, start, end, left, right, lift, steps, repeat) {
    const base=b.p.length/3;
    for(let i=0;i<=steps;i++) {
      const s=start+(end-start)*i/steps;
      for(const lat of [left,right]) {
        const p=at(s,lat);
        b.p.push(p.x,p.y+lift,p.z);
        b.uv.push(lat===left?0:1, (end-start)*i/steps/repeat);
      }
      if(i<steps) {
        const a=base+i*2; b.ix.push(a,a+1,a+2,a+1,a+3,a+2);
      }
    }
  }
  function add(scene,b,mat,name) {
    if(!b.ix.length) return;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(b.p,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(b.uv,2));
    g.setIndex(b.ix); g.computeVertexNormals();
    const m=new THREE.Mesh(g,mat); m.name=name; m.receiveShadow=true;
    scene.add(m);
  }
  function markings(scene, at, length, half, kind, lift, clear, shared) {
    materials();
    const lines=shared ? shared.lines : bucket(), patches=shared ? shared.patches : bucket();
    if(kind!=='terrain') {
      for(const side of [-1,1]) {
        const x=side*(half-.34);
        for(let s=0;s<length;s+=12) {
          const e=Math.min(length,s+12);
          if(!clear || clear((s+e)/2,7)) ribbon(lines,at,s,e,x-.065,x+.065,lift,4,2);
        }
      }
      for(let s=3;s+3<length;s+=9) {
        if(!clear || clear(s+1.5,5)) ribbon(lines,at,s,s+3,-.065,.065,lift,2,2);
      }
    }
    for(let s=12+rand()*16;s+5<length;s+=26+rand()*30) {
      if(clear && !clear(s,10)) continue;
      const center=(rand()-.5)*(half*1.1), width=.35+rand()*1.05, len=1.2+rand()*3.7;
      ribbon(patches,at,s,s+len,center-width,center+width,lift-.004,3,len);
    }
    if(!shared) { add(scene,lines,paint,'road-paint'); add(scene,patches,repair,'road-repairs'); }
  }
  function instances(scene,geo,mat,transforms,name,shadow) {
    if(!transforms.length) { geo.dispose(); return; }
    const mesh=new THREE.InstancedMesh(geo,mat,transforms.length);
    const d=new THREE.Object3D();
    const color=new THREE.Color();
    transforms.forEach(function(t,i) {
      d.position.set(t.x,t.y,t.z); d.rotation.set(0,t.yaw||0,0);
      d.scale.set(t.sx,t.sy,t.sz); d.updateMatrix(); mesh.setMatrixAt(i,d.matrix);
      if(t.color!==undefined) mesh.setColorAt(i,color.setHex(t.color));
    });
    mesh.name=name; mesh.castShadow=shadow; mesh.receiveShadow=true;
    mesh.computeBoundingSphere(); scene.add(mesh);
  }
  function bendSigns(tr) {
    const posts=[], backs=[], fronts=[];
    const add=(list,p,y,sx,sy,sz,yaw)=>list.push({x:p.x,y:y,z:p.z,sx:sx,sy:sy,sz:sz,yaw:yaw});
    let last=-100;
    for(let s=20;s<tr.L;s+=12) {
      const i=Math.floor(s/tr.segLen)%tr.N, curve=tr.curvature[i];
      if(Math.abs(curve)<.012 || s-last<30) continue;
      last=s;
      const side=curve>0?-1:1;
      const p=tr.worldAt(s,side*(tr.halfWidth+tr.cfg.wallOffset+1.3));
      const y=tr.cfg.theme==='terrain' && tr.terrainHeightAt ? tr.terrainHeightAt(p.x,p.z) : p.y;
      // Levhanın ön yüzü yaklaşan sürücüye döner.
      const yaw=Math.atan2(-p.tx,-p.tz);
      for(const k of [-.38,.38]) {
        const q={x:p.x+Math.cos(yaw)*k,z:p.z-Math.sin(yaw)*k};
        add(posts,q,y+.85,.09,1.7,.09,yaw);
      }
      add(backs,p,y+1.75,1.35,.68,.09,yaw);
      // Ön yüzün yerel +Z yönünde küçük bir ayrımı vardır.
      const f={x:p.x+Math.sin(yaw)*.052,z:p.z+Math.cos(yaw)*.052};
      fronts.push({x:f.x,y:y+1.75,z:f.z,yaw:yaw+(curve<0?Math.PI:0)});
    }
    instances(tr.scene,new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:0x555b60,roughness:.65,metalness:.65}),posts,'bend-posts',true);
    instances(tr.scene,new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:0x33383c,roughness:.65}),backs,'bend-boards',true);
    materials();
    const frontsScaled=fronts.map(p=>Object.assign(p,{sx:1.27,sy:.60,sz:1}));
    instances(tr.scene,new THREE.PlaneGeometry(1,1),new THREE.MeshStandardMaterial({map:sign,roughness:.52,side:THREE.DoubleSide}),frontsScaled,'bend-reflectors',false);
  }
  function sandstone(tr) {
    if(!tr.terrainHeightAt) return;
    const rng=NR.U.rng(7721), variants=4, groups=Array.from({length:variants},()=>[]);
    function formation(seed) {
      const random=NR.U.rng(seed), sides=11, radial=[], p=[], uv=[], colors=[], index=[];
      for(let i=0;i<sides;i++) radial.push(.78+random()*.38);
      // İnce çıkıntılar ve farklı aşınma seviyeleri.
      const rings=[[0,1.05,0x8c7560],[.12,1.0,0xa48870],[.29,.91,0xb99a80],
        [.32,.98,0x96755f],[.49,.86,0xb99b82],[.52,.91,0x957660],
        [.72,.76,0xc3a48b],[.75,.79,0xa3836a],[.91,.66,0xb99b7f],[1,.48,0xc4a58a]];
      const col=new THREE.Color();
      for(let j=0;j<rings.length;j++) {
        const [y,r,c]=rings[j];
        for(let i=0;i<=sides;i++) {
          const k=i%sides, a=k/sides*Math.PI*2;
          const f=r*radial[k]*(1+.06*Math.sin(k*2.1+j*.7));
          p.push(Math.cos(a)*f+y*.12,y+Math.sin(k*2.7+seed)*.018,Math.sin(a)*f);
          uv.push(i/sides*2,y*2);
          col.setHex(c).multiplyScalar(.9+.1*radial[k]); colors.push(col.r,col.g,col.b);
          if(j && i<sides) {
            const b=(j-1)*(sides+1)+i, t=j*(sides+1)+i;
            index.push(b,t,b+1,b+1,t,t+1);
          }
        }
      }
      const top=p.length/3;
      p.push(.12,1.02,0); uv.push(.5,.5); col.setHex(0xc4a58a); colors.push(col.r,col.g,col.b);
      const base=(rings.length-1)*(sides+1);
      for(let i=0;i<sides;i++) index.push(base+i,top,base+i+1);
      let g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
      g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
      g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3)); g.setIndex(index);
      g=g.toNonIndexed(); g.computeVertexNormals(); return g;
    }
    for(let s=30;s<tr.L;s+=75+rng()*45) for(const side of [-1,1]) {
      const p=tr.worldAt(s,side*(tr.halfWidth+24+rng()*24));
      for(let k=0;k<3;k++) {
        const x=p.x+(rng()-.5)*12,z=p.z+(rng()-.5)*12;
        const radius=2.2+rng()*3.8, h=3+rng()*6;
        if(tr.distToCenterSq(x,z)<Math.pow(tr.halfWidth+radius+8,2)) continue;
        groups[Math.floor(rng()*variants)].push({x:x,y:tr.terrainHeightAt(x,z)-.65,z:z,
          sx:radius,sy:h,sz:radius*(.65+rng()*.5),yaw:rng()*Math.PI*2});
      }
    }
    const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96,side:THREE.DoubleSide});
    groups.forEach((items,i)=>instances(tr.scene,formation(30+i*71),mat,items,'sandstone-outcrops',true));
  }
  function cityFronts(tr) {
    const rng=NR.U.rng(3381), frames=[], glass=[], awnings=[], fittings=[], signs=bucket();
    const names=['KAHVE 24','MAVİ FIRIN','PARK MARKET','ATÖLYE','NOVA HOTEL','KENT ECZANE','SAHİL CAFE','GALERİ'];
    const colors=['#294c50','#854438','#38543e','#34404e','#4f4158','#3c6259','#77543b','#344e69'];
    const atlas=canvasTexture(1024,256,function(ctx) {
      for(let i=0;i<8;i++) {
        const x=(i%4)*256,y=Math.floor(i/4)*128;
        ctx.fillStyle=colors[i]; ctx.fillRect(x,y,256,128);
        ctx.strokeStyle='#bdb29a'; ctx.lineWidth=3; ctx.strokeRect(x+9,y+13,238,102);
        ctx.fillStyle='#eee4cc'; ctx.textAlign='center'; ctx.textBaseline='middle';
        ctx.font='bold 25px sans-serif'; ctx.fillText(names[i],x+128,y+64,226);
      }
    });
    function panel(b,yaw,x,y,z,w,h,tile) {
      const base=b.p.length/3, co=Math.cos(yaw), si=Math.sin(yaw);
      for(const q of [[-1,-1],[1,-1],[-1,1],[1,1]]) {
        b.p.push(x+co*q[0]*w/2,y+q[1]*h/2,z-si*q[0]*w/2);
      }
      const u=(tile%4)/4, v=1-(Math.floor(tile/4)+1)/2;
      b.uv.push(u,v,u+.25,v,u,v+.5,u+.25,v+.5);
      b.ix.push(base,base+1,base+2,base+1,base+3,base+2);
    }
    for(const b of tr.cityFootprints||[]) {
      if(!b.w || tr.distToCenterSq(b.x,b.z)>Math.pow(b.r+65,2)) continue;
      const near=tr.nearestFull(b.x,b.z), dx=tr.px[near.idx]-b.x, dz=tr.pz[near.idx]-b.z;
      const nx=Math.abs(dx)/b.w>Math.abs(dz)/b.d ? Math.sign(dx)||1 : 0;
      const nz=nx ? 0 : Math.sign(dz)||1, yaw=Math.atan2(nx,nz);
      const half=nx?b.w/2:b.d/2, span=nx?b.d:b.w, count=Math.max(2,Math.floor(span/5.5));
      const width=(span-1)/count, co=Math.cos(yaw), si=Math.sin(yaw);
      function box(list,u,y,out,w,h,d,color) {
        list.push({x:b.x+nx*(half+out)+co*u,y:y,z:b.z+nz*(half+out)-si*u,
          sx:w,sy:h,sz:d,yaw:yaw,color:color});
      }
      for(let i=0;i<count;i++) {
        const u=(i-(count-1)/2)*width, tile=Math.floor(rng()*8);
        box(frames,u,1.65,.10,width-.15,3.3,.20,0x514c45);
        box(glass,u,1.55,.22,width-.42,2.55,.09);
        for(const k of [-.5,0,.5]) box(frames,u+k*(width-.3),1.55,.30,.09,2.75,.12,0x80796c);
        box(frames,u,2.42,.30,width-.25,.08,.12,0x80796c);
        box(fittings,u+.22,1.20,.40,.05,.43,.06,0xb7ad91);
        box(frames,u,3.18,.22,width-.13,.63,.27,0x393c3b);
        const sx=b.x+nx*(half+.365)+co*u, sz=b.z+nz*(half+.365)-si*u;
        panel(signs,yaw,sx,3.18,sz,width-.35,.52,tile);
        if(tile%3===0) {
          box(awnings,u,2.78,.67,width-.12,.13,1.22,0x667762);
          box(awnings,u,2.65,1.23,width-.12,.21,.08,0x667762);
        }
      }
    }
    const boxMat=new THREE.MeshStandardMaterial({roughness:.75});
    instances(tr.scene,new THREE.BoxGeometry(1,1,1),boxMat,frames,'storefront-frames',true);
    instances(tr.scene,new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:0x48616b,roughness:.17,metalness:.48,envMapIntensity:1.4}),glass,'storefront-glass',false);
    instances(tr.scene,new THREE.BoxGeometry(1,1,1),boxMat,awnings,'storefront-awnings',true);
    instances(tr.scene,new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({roughness:.36,metalness:.7}),fittings,'door-handles',false);
    add(tr.scene,signs,new THREE.MeshStandardMaterial({map:atlas,roughness:.72,side:THREE.DoubleSide}),'storefront-signs');
  }
  const original=NR.addWorldDetails;
  NR.addWorldDetails=function(tr) {
    original(tr);
    markings(tr.scene,(s,lat)=>tr.worldAt(s,lat),tr.L,tr.halfWidth,tr.cfg.theme,.039,null);
    if(tr.cfg.theme!=='city') bendSigns(tr);
    if(tr.cfg.theme==='terrain') sandstone(tr);
    if(tr.cfg.theme==='city') cityFronts(tr);
  };
  const build=NR.OpenWorld.prototype._buildRoads;
  NR.OpenWorld.prototype._buildRoads=function() {
    build.call(this);
    const self=this, shared={lines:bucket(),patches:bucket()};
    this.roads.forEach(function(rd,ri) {
      if(rd.surf!==0) return;
      function at(s,lat) {
        const f=Math.max(0,Math.min(rd.n-0.000001,s/rd.segLen)), i=Math.floor(f), a=f-i;
        let tx=rd.txs[i]*(1-a)+rd.txs[i+1]*a, tz=rd.tzs[i]*(1-a)+rd.tzs[i+1]*a;
        const n=Math.hypot(tx,tz)||1; tx/=n; tz/=n;
        const x=rd.xs[i]*(1-a)+rd.xs[i+1]*a-tz*lat;
        const z=rd.zs[i]*(1-a)+rd.zs[i+1]*a+tx*lat;
        return {x:x,z:z,y:self.heightAt(x,z)+.082};
      }
      function clear(s,r) {
        const p=at(s,0), hash=self.roadHash, c=hash.cell, cx=Math.floor(p.x/c), cz=Math.floor(p.z/c);
        for(let z=-1;z<=1;z++) for(let x=-1;x<=1;x++) {
          const list=hash.map.get((cx+x)+','+(cz+z))||[];
          for(const q of list) if(q.rd!==rd && Math.hypot(q.x-p.x,q.z-p.z)<q.hw+r) return false;
        }
        return true;
      }
      markings(self.scene,at,rd.L,rd.hw,'road',.014,clear,shared);
    });
    add(this.scene,shared.lines,paint,'road-paint');
    add(this.scene,shared.patches,repair,'road-repairs');
  };
})();
