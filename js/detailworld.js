/* NİTRO ROTASI — pist çevresi ayrıntıları ve yüzey malzemeleri */
(function () {
  'use strict';
  function hash(x,y) {
    let n=Math.imul(x+41,374761393)^Math.imul(y+19,668265263);
    n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;
  }
  function noise(x,y,n) {
    const a=Math.floor(x),b=Math.floor(y);
    let u=x-a,v=y-b;u=u*u*(3-2*u);v=v*v*(3-2*v);
    const h=(i,j)=>hash((i%n+n)%n,(j%n+n)%n);
    return (h(a,b)*(1-u)+h(a+1,b)*u)*(1-v)+(h(a,b+1)*(1-u)+h(a+1,b+1)*u)*v;
  }
  let micro=null,contact=null;
  function owned(t) {t.userData.worldOwned=true;return t;}
  function dataTex(data,n,color) {
    const t=owned(new THREE.DataTexture(data,n,n,THREE.RGBAFormat));
    t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;
    t.generateMipmaps=true;t.anisotropy=NR.maxAniso||8;if(color)t.colorSpace=THREE.SRGBColorSpace;t.needsUpdate=true;return t;
  }
  function surface() {
    if(micro)return micro;
    const n=256,h=new Float32Array(n*n), normal=new Uint8Array(n*n*4),rough=new Uint8Array(n*n*4),stone=new Uint8Array(n*n*4);
    for(let y=0;y<n;y++)for(let x=0;x<n;x++) {
      const i=y*n+x,k=i*4, fine=hash(x,y),mid=noise(x/4,y/4,64),large=noise(x/32,y/32,8);
      h[i]=fine*.35+mid*.5+large*.15;
      const stratum=.5+.5*Math.sin(y/n*Math.PI*32+noise(x/32,y/32,8)*3);
      const c=mid*.42+large*.30+fine*.18+stratum*.10;
      stone[k]=83+c*91;stone[k+1]=68+c*72;stone[k+2]=52+c*58;stone[k+3]=255;
      rough[k]=rough[k+1]=rough[k+2]=Math.round(155+80*h[i]);rough[k+3]=255;
    }
    const at=(x,y)=>h[((y+n)%n)*n+(x+n)%n];
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const a=(at(x-1,y)-at(x+1,y))*1.7,b=(at(x,y-1)-at(x,y+1))*1.7,l=Math.hypot(a,b,1),k=(y*n+x)*4;
      normal[k]=(a/l*.5+.5)*255;normal[k+1]=(b/l*.5+.5)*255;normal[k+2]=(1/l*.5+.5)*255;normal[k+3]=255;
    }
    micro={normal:dataTex(normal,n,false),rough:dataTex(rough,n,false),stone:dataTex(stone,n,true)};
    return micro;
  }
  function contactMat() {
    if(contact)return contact;
    const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');
    const g=x.createRadialGradient(64,64,8,64,64,62);g.addColorStop(0,'rgba(12,10,8,0.48)');g.addColorStop(.55,'rgba(12,10,8,0.23)');g.addColorStop(1,'rgba(12,10,8,0)');
    x.fillStyle=g;x.fillRect(0,0,128,128);
    const tex=owned(new THREE.CanvasTexture(c));
    contact=new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,opacity:.75,polygonOffset:true,polygonOffsetFactor:-1});
    return contact;
  }
  function batch(scene,geo,mat,items,shadow) {
    if(!items.length)return;
    const m=new THREE.InstancedMesh(geo,mat,items.length),d=new THREE.Object3D();
    for(let i=0;i<items.length;i++){
      const p=items[i];d.position.set(p.x,p.y,p.z);d.rotation.set(p.rx||0,p.yaw||0,p.rz||0);
      d.scale.set(p.sx===undefined?1:p.sx,p.sy===undefined?1:p.sy,p.sz===undefined?1:p.sz);
      d.updateMatrix();m.setMatrixAt(i,d.matrix);
      if(p.color!==undefined)m.setColorAt(i,new THREE.Color(p.color));
    }
    m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;
    m.castShadow=!!shadow;m.receiveShadow=true;m.computeBoundingSphere();scene.add(m);return m;
  }
  function place(w,x,y,z,sx,sy,sz,extra) {
    const co=Math.cos(w.yaw),si=Math.sin(w.yaw);
    return Object.assign({x:w.x+co*x+si*z,y:w.y+y,z:w.z-si*x+co*z,sx:sx,sy:sy,sz:sz,yaw:w.yaw},extra||{});
  }
  function plane() {const g=new THREE.PlaneGeometry(1,1);g.rotateX(-Math.PI/2);return g;}
  function paving() {
    const c=document.createElement('canvas');c.width=c.height=512;const ctx=c.getContext('2d');
    ctx.fillStyle='#575b5e';ctx.fillRect(0,0,512,512);
    for(let y=0;y<4;y++)for(let x=0;x<4;x++){
      const v=136+Math.floor(hash(x,y)*24);
      ctx.fillStyle='rgb('+v+','+(v+2)+','+(v+3)+')';ctx.fillRect(x*128+2,y*128+2,125,125);
      ctx.fillStyle='rgba(235,235,225,.24)';ctx.fillRect(x*128+3,y*128+3,123,2);
    }
    for(let i=0;i<24000;i++){
      const x=hash(i,4)*512,y=hash(i,8)*512;
      ctx.fillStyle=i%2?'rgba(35,38,40,.12)':'rgba(235,235,225,.14)';ctx.fillRect(x,y,1,1);
    }
    const t=owned(new THREE.CanvasTexture(c));t.colorSpace=THREE.SRGBColorSpace;
    t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=NR.maxAniso||8;return t;
  }
  function shopSign(label,bg) {
    const c=document.createElement('canvas');c.width=512;c.height=96;const ctx=c.getContext('2d');
    ctx.fillStyle=bg;ctx.fillRect(0,0,512,96);ctx.strokeStyle='#b3b5ac';ctx.lineWidth=3;ctx.strokeRect(4,4,504,88);
    ctx.fillStyle='#eee6cf';ctx.font='bold 47px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(label,256,50,470);
    const t=owned(new THREE.CanvasTexture(c));t.colorSpace=THREE.SRGBColorSpace;return t;
  }
  function streetFacade() {
    const c=document.createElement('canvas');c.width=256;c.height=512;const x=c.getContext('2d');
    x.fillStyle='#c4bfb5';x.fillRect(0,0,256,512);
    for(let i=0;i<18000;i++){
      x.fillStyle=i%2?'rgba(35,32,29,.10)':'rgba(245,239,226,.13)';
      x.fillRect(hash(i,13)*256,hash(i,22)*512,1,1);
    }
    for(let row=0;row<7;row++){
      const y=10+row*72;
      x.fillStyle='#8b8880';x.fillRect(0,y+60,256,3);
      for(let col=0;col<4;col++){
        const xx=col*64+10,v=hash(col,row);
        x.fillStyle='#555a5b';x.fillRect(xx-2,y-2,48,53);
        const g=x.createLinearGradient(0,y,0,y+48);
        g.addColorStop(0,v>.87?'#bfa57d':'#7894a4');g.addColorStop(1,v>.87?'#78634e':'#344653');
        x.fillStyle=g;x.fillRect(xx,y,44,48);
        x.fillStyle='#899395';x.fillRect(xx+21,y,2,48);x.fillRect(xx,y+32,44,2);
        x.fillStyle='#a5a198';x.fillRect(xx-3,y+49,50,3);
      }
    }
    const t=owned(new THREE.CanvasTexture(c));t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=NR.maxAniso||8;return t;
  }
  function fenceTexture() {
    const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');
    x.strokeStyle='#829098';x.lineWidth=1.7;
    for(let i=-128;i<=256;i+=16){x.beginPath();x.moveTo(i,0);x.lineTo(i+128,128);x.stroke();x.beginPath();x.moveTo(i,0);x.lineTo(i-128,128);x.stroke();}
    const t=owned(new THREE.CanvasTexture(c));t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(2,1);t.colorSpace=THREE.SRGBColorSpace;return t;
  }
  function trackWear(tr) {
    const pos=[],idx=[];
    for(let s=0;s<tr.L;s+=19) {
      const k=Math.floor(s/tr.segLen)%tr.N;
      if(Math.abs(tr.curvature[k])<.008)continue;
      for(const side of [-1,1]) {
        const start=pos.length/3;
        for(let j=0;j<=10;j++) {
          const d=s+j*.85,lat=tr.racingLine[(Math.floor(d/tr.segLen))%tr.N]+side*.74;
          for(const edge of [-.065,.065]){const w=tr.worldAt(d,lat+edge);pos.push(w.x,w.y+.043,w.z);}
          if(j<10){const a=start+j*2;idx.push(a,a+1,a+2,a+1,a+3,a+2);}
        }
      }
    }
    if(!pos.length)return;
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
    const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:0x1e1d1c,roughness:.68,transparent:true,opacity:.28,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1}));
    tr.scene.add(m);
  }
  function gravelRuts(tr) {
    const c=document.createElement('canvas');c.width=128;c.height=256;const ctx=c.getContext('2d');
    for(let y=0;y<256;y++)for(let x=0;x<128;x++){
      const edge=Math.max(0,1-Math.pow((x-63.5)/63.5,2));
      const a=edge*(.38+.32*noise(x/8,y/16,16)+.30*hash(x,y));
      ctx.fillStyle='rgba(65,47,32,'+(a*.43)+')';ctx.fillRect(x,y,1,1);
    }
    const tex=owned(new THREE.CanvasTexture(c));tex.colorSpace=THREE.SRGBColorSpace;
    tex.wrapT=THREE.RepeatWrapping;tex.anisotropy=NR.maxAniso||8;
    const p=[],uv=[],idx=[];
    for(const side of [-1,1]){
      const base=p.length/3;
      for(let i=0;i<=tr.N;i++){
        const d=i*tr.segLen,k=i%tr.N,lat=tr.racingLine[k]*.6+side*.85;
        for(const e of [-.34,.34]){const w=tr.worldAt(d,lat+e);p.push(w.x,w.y+.038,w.z);}
        uv.push(0,d/3,1,d/3);
        if(i<tr.N){const a=base+i*2;idx.push(a,a+1,a+2,a+1,a+3,a+2);}
      }
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
    tr.scene.add(new THREE.Mesh(g,new THREE.MeshStandardMaterial({map:tex,transparent:true,depthWrite:false,roughness:1,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1})));
  }
  function city(tr) {
    const scene=tr.scene,rnd=NR.U.rng(71923),m=surface();
    const concrete=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.86,normalMap:m.normal,normalScale:new THREE.Vector2(.14,.14),roughnessMap:m.rough});
    const facade=new THREE.MeshStandardMaterial({map:streetFacade(),roughness:.58,metalness:.12});
    const trim=new THREE.MeshStandardMaterial({color:0x424b53,roughness:.46,metalness:.65,envMap:NR.surfaceEnvironment()});
    const glass=new THREE.MeshPhysicalMaterial({color:0x42667a,metalness:.48,roughness:.17,clearcoat:.85,envMap:NR.surfaceEnvironment(),envMapIntensity:1.2});
    const warm=new THREE.MeshStandardMaterial({color:0xffd69d,emissive:0xb86a27,emissiveIntensity:.55,roughness:.4});
    const wood=new THREE.MeshStandardMaterial({color:0x715540,roughness:.85});
    const leaf=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.95,flatShading:true});
    const boxes=[],bands=[],panes=[],lit=[],awn=[],planters=[],trees=[],trunks=[],benches=[],shadows=[],drains=[],signs=[[],[],[],[]];
    if(tr.sidewalkMesh){tr.sidewalkMesh.material.color.set(0xffffff);tr.sidewalkMesh.material.map=paving();tr.sidewalkMesh.material.needsUpdate=true;}
    const occupied=[];
    // Mevcut binaların konumları ön cephe yerleşiminde hesaba katılır.
    for(const e of tr.cityFootprints||[])occupied.push(e);
    for(let s=8;s<tr.L;s+=23)for(const side of [-1,1]) {
      const depth=8+rnd()*4,len=13+rnd()*6,base=tr.halfWidth+tr.cfg.wallOffset+6+depth/2;
      const w=tr.worldAt(s,side*base),radius=Math.hypot(depth,len)/2;
      if(tr.distToCenterSq(w.x,w.z)<Math.pow(tr.halfWidth+depth/2+1.5,2))continue;
      if(occupied.some(o=>Math.hypot(o.x-w.x,o.z-w.z)<o.r+radius+1))continue;
      occupied.push({x:w.x,z:w.z,r:radius});
      const floors=3+Math.floor(rnd()*5),height=3.1*floors+2.9;
      const tint=[0x8c8981,0x8e796b,0x687582,0xa09b90][Math.floor(rnd()*4)];
      boxes.push(place(w,0,height/2-.04,0,depth,height,len,{color:tint}));
      shadows.push(place(w,0,.015,0,depth*1.6,1,len*1.4));
      const face=-side*(depth/2+.035);
      for(let f=0;f<floors;f++){
        const y=3.1+f*3.1;
        panes.push(place(w,face,y+1.05,0,.07,1.85,len-.9));
        bands.push(place(w,face-side*.12,y-.04,0,.32,.15,len+.25));
        for(let z=-len/2+1.5;z<len/2-.4;z+=2.2)bands.push(place(w,face-side*.08,y+1.05,z,.11,2,.055));
        if(rnd()<.22)lit.push(place(w,face-side*.045,y+1.05,(rnd()-.5)*(len-3),.03,1.55,.8));
      }
      bands.push(place(w,0,height+.06,0,depth+.35,.2,len+.35));
      panes.push(place(w,face,1.25,0,.08,2.3,len-1.1));
      awn.push(place(w,face-side*.48,2.55,0,1.05,.12,len-.6,{color:rnd()<.5?0x335e70:0x995b47}));
      signs[Math.floor(rnd()*4)].push(place(w,face-side*.10,2.88,0,len*.66,.52,1,{yaw:w.yaw-side*Math.PI/2}));
      bands.push(place(w,face-side*.07,1.18,0,.13,2.3,.07));
      // Sokak ağacı ve oturma elemanları
      const t=tr.worldAt(s,side*(tr.halfWidth+tr.cfg.wallOffset+2.4));
      planters.push(place(t,0,.22,0,1.2,.44,1.2));
      trunks.push(place(t,0,1.5,0,.16,2.4,.16));
      const leafColor=rnd()<.5?0x48663c:0x57734a;
      trees.push(place(t,0,3.05,0,.75,1.05,.75,{color:leafColor}));
      for(let j=0;j<6;j++){
        const a=j*Math.PI/3+rnd()*.3;
        trees.push(place(t,Math.cos(a)*.62,2.8+rnd()*.8,Math.sin(a)*.62,.48+rnd()*.2,.55+rnd()*.35,.48+rnd()*.2,{color:leafColor}));
      }
      benches.push(place(t,0,.52,2.2,.52,.12,1.55));
      drains.push(place(tr.worldAt(s,side*(tr.halfWidth-.24)),0,.043,0,.32,.018,1.05));
    }
    const box=new THREE.BoxGeometry(1,1,1);
    batch(scene,box,facade,boxes.map(b=>Object.assign({},b,{color:0xd4d0c8})),true);batch(scene,box,trim,bands,false);batch(scene,box,glass,panes,false);
    batch(scene,box,warm,lit,false);batch(scene,box,concrete,awn,true);batch(scene,box,trim,planters,true);
    batch(scene,new THREE.CylinderGeometry(1,1,1,8),wood,trunks,true);
    batch(scene,new THREE.IcosahedronGeometry(1,2),leaf,trees,true);
    batch(scene,box,wood,benches,true);batch(scene,box,trim,drains,false);
    batch(scene,plane(),contactMat(),shadows,false);
    const labels=['KAFE','OTEL','MÜZİK','MARKET'],colors=['#344d55','#604638','#423f58','#3e5140'];
    signs.forEach((list,i)=>batch(scene,new THREE.PlaneGeometry(1,1),new THREE.MeshStandardMaterial({
      map:shopSign(labels[i],colors[i]),roughness:.55,emissive:0x282318,side:THREE.DoubleSide
    }),list,false));
  }
  function sandstone() {
    const geo=new THREE.BufferGeometry(),p=[],uv=[],col=[],idx=[],rings=9,n=13;
    for(let j=0;j<rings;j++)for(let i=0;i<=n;i++){
      const a=(i%n)/n*Math.PI*2,t=j/(rings-1),v=hash(i%n,j);
      const r=(.88+.12*Math.sin(a*3+1.4)+.09*Math.cos(a*5+t*3)+v*.07)*(1-.42*t);
      p.push(Math.cos(a)*r,t*2-1+Math.sin(a*3)*.07*t,Math.sin(a)*r);
      uv.push(i/n*2,t*2);
      const b=.70+.23*(j%3)/2+.07*v;col.push(b,b*.94,b*.86);
      if(j<rings-1&&i<n){const k=j*(n+1)+i;idx.push(k,k+n+1,k+1,k+1,k+n+1,k+n+2);}
    }
    const top=p.length/3;p.push(0,1.02,0);uv.push(.5,.5);col.push(.86,.81,.74);
    for(let i=0;i<n;i++){const k=(rings-1)*(n+1)+i;idx.push(k,top,k+1);}
    geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));geo.setIndex(idx);geo.computeVertexNormals();return geo;
  }
  function tuft() {
    const p=[],c=[],idx=[];
    for(let i=0;i<9;i++){
      const a=i*2.3999,dx=Math.cos(a),dz=Math.sin(a),h=.30+hash(i,4)*.42,r=.12+hash(i,6)*.22;
      const k=p.length/3;p.push(-dz*.028,0,dx*.028,dz*.028,0,-dx*.028,dx*r,h,dz*r);
      c.push(.30,.34,.18,.30,.34,.18,.74,.72,.39);idx.push(k,k+1,k+2);
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));g.setIndex(idx);g.computeVertexNormals();return g;
  }
  function terrain(tr) {
    const scene=tr.scene,rnd=NR.U.rng(91772),m=surface(),cliffs=[],stones=[],grass=[],shrubs=[],shadows=[];
    gravelRuts(tr);
    const rock=new THREE.MeshStandardMaterial({map:m.stone,normalMap:m.normal,normalScale:new THREE.Vector2(.7,.7),roughnessMap:m.rough,roughness:1,vertexColors:true,flatShading:true});
    const rockSmall=new THREE.MeshStandardMaterial({map:m.stone,normalMap:m.normal,normalScale:new THREE.Vector2(.6,.6),roughness:1,flatShading:true});
    for(let s=0;s<tr.L;s+=19)for(const side of [-1,1]){
      if(rnd()<.22)continue;
      const off=tr.halfWidth+13+rnd()*27,w=tr.worldAt(s,side*off),near=tr.nearestSurface(w.x,w.z);
      const y=tr.terrainHeightAt(w.x,w.z);
      const radius=2.2+rnd()*5.5,height=2+rnd()*6;
      if(Math.sqrt(near.dist2)>tr.halfWidth+radius+2) {
        cliffs.push({x:w.x,y:y+height*.32,z:w.z,sx:radius,sy:height*.55,sz:radius*(.65+rnd()*.6),yaw:rnd()*6.28});
        shadows.push({x:w.x,y:y+.05,z:w.z,sx:radius*2.6,sy:1,sz:radius*2.6});
      }
      for(let j=0;j<4;j++){
        const x=w.x+(rnd()-.5)*8,z=w.z+(rnd()-.5)*8;
        if(tr.distToCenterSq(x,z)<Math.pow(tr.halfWidth+2,2))continue;
        const h=tr.terrainHeightAt(x,z),r=.18+rnd()*.8;
        stones.push({x:x,y:h+r*.18,z:z,sx:r*1.3,sy:r*.65,sz:r,yaw:rnd()*6.28});
      }
    }
    for(let s=0;s<tr.L;s+=1.3)for(const side of [-1,1])for(let j=0;j<5;j++){
      const w=tr.worldAt(s+rnd()*1.3,side*(tr.halfWidth+2.1+rnd()*17));
      if(tr.distToCenterSq(w.x,w.z)<Math.pow(tr.halfWidth+1.6,2))continue;
      const y=tr.terrainHeightAt(w.x,w.z),k=.55+rnd()*.9;
      grass.push({x:w.x,y:y,z:w.z,sx:k,sy:k,sz:k,yaw:rnd()*6.28,color:rnd()<.5?0xb4a473:0x979e62});
      if(j===0&&rnd()<.34)shrubs.push({x:w.x,y:y+.28,z:w.z,sx:k*.65,sy:k*.48,sz:k*.7,yaw:rnd()*6.28,color:rnd()<.5?0x617045:0x798253});
    }
    batch(scene,sandstone(),rock,cliffs,true);
    batch(scene,new THREE.IcosahedronGeometry(1,1),rockSmall,stones,true);
    var tuftMesh=batch(scene,tuft(),new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:1}),grass,false);
    if(tuftMesh){tuftMesh.userData.worldDetail=true;tuftMesh.name='detail-grass-tufts';}
    batch(scene,new THREE.IcosahedronGeometry(1,1),new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,flatShading:true}),shrubs,true);
    // Eğimli yüzeyde düz gölge lekeleri kullanılmaz.
  }
  function circuit(tr) {
    const scene=tr.scene,rnd=NR.U.rng(3359),m=surface();
    const metal=new THREE.MeshStandardMaterial({color:0x77838b,metalness:.65,roughness:.4});
    const fenceMat=new THREE.MeshStandardMaterial({map:fenceTexture(),alphaTest:.38,side:THREE.DoubleSide,roughness:.65,metalness:.45});
    const panels=[],posts=[],tires=[],caps=[],lights=[],towers=[];
    for(let s=0;s<tr.L;s+=4)for(const side of [-1,1]){
      const w=tr.worldAt(s,side*(tr.halfWidth+tr.cfg.wallOffset+.42));
      posts.push(place(w,0,1.8,0,.075,1.7,.075));
      const mid=tr.worldAt(s+2,side*(tr.halfWidth+tr.cfg.wallOffset+.42));
      panels.push(place(mid,0,1.95,0,4.02,1.45,1,{yaw:mid.yaw+Math.PI/2}));
      if(Math.abs(tr.curvature[Math.floor(s/tr.segLen)%tr.N])>.012&&Math.floor(s/4)%2===0){
        const q=tr.worldAt(s,side*(tr.halfWidth+tr.cfg.wallOffset+1.1));
        for(let k=0;k<3;k++)tires.push(place(q,0,.20+k*.29,0,1,1,1));
        caps.push(place(q,0,1.0,0,.65,.10,.65,{color:rnd()<.5?0xe44436:0xe7dfcd}));
      }
    }
    const pg=new THREE.PlaneGeometry(1,1);
    batch(scene,pg,fenceMat,panels,false);
    batch(scene,new THREE.BoxGeometry(1,1,1),metal,posts,true);
    const tire=new THREE.TorusGeometry(.34,.12,8,16);tire.rotateX(Math.PI/2);
    var detailMesh=batch(scene,tire,new THREE.MeshStandardMaterial({color:0x202326,roughness:.95,normalMap:m.normal,normalScale:new THREE.Vector2(.1,.1)}),tires,true);
    if(detailMesh){detailMesh.userData.worldDetail=true;detailMesh.name='detail-tires';}
    detailMesh=batch(scene,new THREE.CylinderGeometry(1,1,1,12),new THREE.MeshStandardMaterial({color:0xffffff,roughness:.7}),caps,true);
    if(detailMesh){detailMesh.userData.worldDetail=true;detailMesh.name='detail-caps';}
    for(let s=75;s<tr.L;s+=100){
      const w=tr.worldAt(s,(Math.floor(s/100)%2?1:-1)*(tr.halfWidth+7));
      towers.push(place(w,0,5,0,.20,10,.20));
      for(let j=-2;j<=2;j++)lights.push(place(w,j*.65,9.5,0,.54,.46,.25));
    }
    batch(scene,new THREE.CylinderGeometry(1,1,1,8),metal,towers,true);
    batch(scene,new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:0xffdfac,emissive:0xffb65b,emissiveIntensity:1}),lights,false);
    const seats=[],backs=[],people=[],heads=[];
    scene.updateMatrixWorld(true);
    for(const g of scene.children.slice())if(g.userData.standLength){
      const len=g.userData.standLength;
      function local(x,y,z,sx,sy,sz,color){
        const v=new THREE.Vector3(x,y,z).applyMatrix4(g.matrixWorld);
        return {x:v.x,y:v.y,z:v.z,sx:sx,sy:sy,sz:sz,yaw:g.rotation.y,color:color};
      }
      for(let row=0;row<9;row++)for(let z=-len/2+1;z<len/2-1;z+=.82){
        if(Math.floor((z+len/2)/6)%7===0)continue;
        const x=1.1+row*1.14,y=1.85+(x-.4)/11.2*5.55+.18;
        const color=[0xb94838,0x3d638a,0xbaa36d][Math.floor(rnd()*3)];
        seats.push(local(x,y,z,.43,.09,.48,color));backs.push(local(x+.20,y+.22,z,.075,.42,.48,color));
        if(rnd()<.38){
          const shirt=[0x71839b,0x9f5441,0xb9a983,0x435367][Math.floor(rnd()*4)];
          people.push(local(x-.02,y+.31,z,.30,.52,.34,shirt));heads.push(local(x-.03,y+.68,z,.13,.15,.13,0xc09876));
        }
      }
    }
    const seatMat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.8});
    ['detail-seats','detail-backs','detail-people','detail-heads'].forEach(function(nm,k){var dm=batch(scene,k===3?new THREE.IcosahedronGeometry(1,1):new THREE.BoxGeometry(1,1,1),seatMat,[seats,backs,people,heads][k],true);if(dm){dm.name=nm;dm.userData.worldDetail=true;}});
  }
  NR.worldMicroMaps=surface;
  NR.resetWorldDetailCache=function(){
    if(micro){micro.normal.dispose();micro.rough.dispose();micro.stone.dispose();micro=null;}
    if(contact){if(contact.map)contact.map.dispose();contact.dispose();contact=null;}
  };
  NR.buildRidges=function(tr){
    const desert=tr.cfg.theme==='terrain', scene=tr.scene;
    const low=new THREE.Color(desert?0x80674e:0x53605c);
    const high=new THREE.Color(desert?0xc29a73:0xa2a1a0);
    const haze=new THREE.Color(desert?0xc5a18a:0xc18e91);
    const sun=new THREE.Vector3(-.5,.62,-.6).normalize(), nrm=new THREE.Vector3(), c=new THREE.Color();
    for(let layer=0;layer<2;layer++){
      const p=[],idx=[],segments=360,rings=32,inner=layer?1000:650,outer=layer?1510:1050;
      for(let j=0;j<=rings;j++)for(let i=0;i<=segments;i++){
        const t=j/rings,a=i/segments*Math.PI*2,r=inner+(outer-inner)*t;
        const x=80+Math.cos(a)*r,z=Math.sin(a)*r;
        const broad=noise((x+2000)/220,(z+2000)/220,256);
        const mid=noise((x+2000)/83,(z+2000)/83,256);
        const fine=noise((x+2000)/29,(z+2000)/29,256);
        const envelope=Math.pow(Math.max(0,Math.sin(Math.PI*t)),1.25);
        const h=-24+envelope*(layer?95+190*broad+55*mid+18*fine:38+100*broad+35*mid+12*fine);
        p.push(x,h,z);
        if(j<rings&&i<segments){const k=j*(segments+1)+i;idx.push(k,k+1,k+segments+1,k+1,k+segments+2,k+segments+1);}
      }
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setIndex(idx);g.computeVertexNormals();
      const pos=g.attributes.position,n=g.attributes.normal,colors=new Float32Array(pos.count*3);
      for(let i=0;i<pos.count;i++){
        nrm.fromBufferAttribute(n,i);const h=pos.getY(i),x=pos.getX(i),z=pos.getZ(i);
        const detail=noise((x+2000)/35,(z+2000)/35,256);
        c.copy(low).lerp(high,Math.max(0,Math.min(1,h/220+detail*.16)));
        c.multiplyScalar(.48+.56*Math.max(0,nrm.dot(sun))+.08*detail);
        c.lerp(haze,layer?.48:.23);
        colors[i*3]=c.r;colors[i*3+1]=c.g;colors[i*3+2]=c.b;
      }
      g.setAttribute('color',new THREE.BufferAttribute(colors,3));
      scene.add(new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,fog:false,toneMapped:false,side:THREE.DoubleSide})));
    }
  };
  NR.addWorldDetails=function(tr){
    if(tr.cfg.theme==='city'){
      const m=surface(),normal=owned(m.normal.clone()),rough=owned(m.rough.clone());
      normal.repeat.set(3,1);rough.repeat.set(3,1);
      const road=tr.roadMesh.material;
      road.normalMap=normal;road.normalScale=new THREE.Vector2(.32,.32);
      road.roughnessMap=rough;road.roughness=.88;road.needsUpdate=true;
    }
    trackWear(tr);
    if(tr.cfg.theme==='city')city(tr);
    else if(tr.cfg.theme==='terrain')terrain(tr);
    else circuit(tr);
  };
})();
