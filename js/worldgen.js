/* NİTRO ROTASI — şehir ve kayalık vadi için prosedürel çevre */
(function () {
  'use strict';
  function grain(x, y) {
    let n = Math.imul(x + 13, 374761393) ^ Math.imul(y + 37, 668265263);
    n = Math.imul(n ^ n >>> 13, 1274126177);
    return ((n ^ n >>> 16) >>> 0) / 4294967295;
  }
  function smooth(x, y, period) {
    const ix = Math.floor(x), iy = Math.floor(y);
    let a = x - ix, b = y - iy;
    a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
    const h = (u, v) => grain((u % period + period) % period, (v % period + period) % period);
    return (h(ix, iy) * (1-a) + h(ix+1, iy)*a)*(1-b) + (h(ix,iy+1)*(1-a)+h(ix+1,iy+1)*a)*b;
  }
  function gravel() {
    const n=256, color=new Uint8Array(n*n*4), norm=new Uint8Array(n*n*4), h=new Float32Array(n*n);
    for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
      const i=y*n+x, fine=grain(x,y), stone=smooth(x/3.999999,y/3.999999,64);
      h[i]=fine*0.35+stone*0.65;
      const c=0.65*stone+0.35*fine, k=i*4;
      color[k]=Math.round(103+68*c);color[k+1]=Math.round(79+57*c);color[k+2]=Math.round(55+48*c);color[k+3]=255;
    }
    const at=(x,y)=>h[((y+n)%n)*n+(x+n)%n];
    for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
      const dx=(at(x-1,y)-at(x+1,y))*1.8, dy=(at(x,y-1)-at(x,y+1))*1.8, l=Math.hypot(dx,dy,1), i=(y*n+x)*4;
      norm[i]=(dx/l*0.5+0.5)*255;norm[i+1]=(dy/l*0.5+0.5)*255;norm[i+2]=(1/l*0.5+0.5)*255;norm[i+3]=255;
    }
    function tex(data, colorSpace) {
      const t=new THREE.DataTexture(data,n,n,THREE.RGBAFormat);
      t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;
      t.generateMipmaps=true;t.anisotropy=Math.min(NR.maxAniso||4,8);t.repeat.set(4,1);
      if(colorSpace) t.colorSpace=THREE.SRGBColorSpace;
      t.userData.worldOwned=true;t.needsUpdate=true;return t;
    }
    return {map:tex(color,true),normal:tex(norm,false)};
  }
  function instances(scene, geometry, material, entries, shadows) {
    if (!entries.length) return;
    const mesh=new THREE.InstancedMesh(geometry,material,entries.length), d=new THREE.Object3D();
    entries.forEach(function(e,i) {
      d.position.set(e.x,e.y,e.z);d.rotation.set(0,e.rot||0,0);d.scale.set(e.sx||1,e.sy||1,e.sz||1);
      d.updateMatrix();mesh.setMatrixAt(i,d.matrix);
      if(e.color) mesh.setColorAt(i,new THREE.Color(e.color));
    });
    mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    mesh.castShadow=!!shadows;mesh.receiveShadow=true;mesh.computeBoundingSphere();scene.add(mesh);return mesh;
  }
  function facade(seed) {
    const c=document.createElement('canvas');c.width=256;c.height=512;
    const x=c.getContext('2d');
    const glow=document.createElement('canvas');glow.width=256;glow.height=512;
    const gx=glow.getContext('2d');gx.fillStyle='#000';gx.fillRect(0,0,256,512);
    x.fillStyle=['#68747b','#8b7669','#56646e','#777875'][seed%4];x.fillRect(0,0,256,512);
    for(let r=0;r<16;r++) for(let col=0;col<8;col++) {
      const g=grain(col+seed*31,r), xx=col*32+3, yy=r*32+5;
      const grad=x.createLinearGradient(0,yy,0,yy+23);
      grad.addColorStop(0,g>0.92?'#e9bb78':'#7893a0');
      grad.addColorStop(1,g>0.92?'#926644':'#263b49');
      x.fillStyle=grad;x.fillRect(xx,yy,26,23);
      if(g>0.92){gx.fillStyle='#dfb67b';gx.fillRect(xx,yy,26,22);}
      x.fillStyle='rgba(205,218,222,.23)';x.fillRect(xx+12,yy,1,23);
      x.fillStyle='rgba(15,24,30,.35)';x.fillRect(xx,yy+22,26,2);
    }
    const t=new THREE.CanvasTexture(c);t.userData.worldOwned=true;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=NR.maxAniso||8;
    const light=new THREE.CanvasTexture(glow);light.colorSpace=THREE.SRGBColorSpace;light.userData.worldOwned=true;
    t.wrapS=t.wrapT=light.wrapS=light.wrapT=THREE.RepeatWrapping;
    return {map:t,glow:light};
  }
  NR.buildThemeGantry = function (tr) {
    const w=tr.worldAt(tr.sLine,0), city=tr.cfg.theme==='city';
    const g=new THREE.Group();g.position.set(w.x,w.y,w.z);g.rotation.y=w.yaw;
    const frame=new THREE.MeshStandardMaterial({color:city?0x344654:0x66513d,metalness:city?0.65:0.12,roughness:0.55});
    const accent=new THREE.MeshStandardMaterial({color:city?0x40d6f5:0xe6a552,emissive:city?0x126779:0x6a310d,emissiveIntensity:0.6});
    function box(x,y,z,a,b,c,mat) {
      const m=new THREE.Mesh(new THREE.BoxGeometry(a,b,c),mat);m.position.set(x,y,z);m.castShadow=true;g.add(m);return m;
    }
    function beam(a,b,r,mat) {
      const v=new THREE.Vector3().subVectors(b,a);
      const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,v.length(),8),mat);
      m.position.copy(a).addScaledVector(v,0.5);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());g.add(m);
    }
    const half=tr.halfWidth+tr.cfg.wallOffset+0.7;
    for(const k of [-1,1]) {
      box(k*half,0.25,0,1.3,0.5,1.5,frame);
      box(k*half,3.6,0,city?0.7:0.38,7.2,city?0.85:0.38,frame);
      box(k*half,3.8,0.45,0.12,6.6,0.08,accent);
    }
    box(0,7.2,0,half*2+1,0.32,0.65,frame);
    box(0,8.35,0,half*2+1,0.3,0.65,frame);
    for(let i=0;i<8;i++) {
      const x=-half+2*half*i/8, xx=-half+2*half*(i+1)/8;
      beam(new THREE.Vector3(x, i%2?8.35:7.2,0),new THREE.Vector3(xx,i%2?7.2:8.35,0),0.09,frame);
    }
    const c=document.createElement('canvas');c.width=1024;c.height=128;
    const ctx=c.getContext('2d');ctx.fillStyle=city?'#102b3a':'#513a26';ctx.fillRect(0,0,1024,128);
    ctx.fillStyle=city?'#49dfff':'#efb463';ctx.fillRect(0,0,1024,7);ctx.fillRect(0,121,1024,7);
    ctx.font='italic 900 62px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff3dc';
    ctx.fillText(city?'ŞEHİR ETABI':'VADİ ETABI',512,64);
    const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;tex.userData.worldOwned=true;
    const sign=new THREE.Mesh(new THREE.PlaneGeometry(half*1.5,1.35),new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide}));
    sign.position.set(0,7.8,0.38);g.add(sign);
    box(0,6.45,0,2.9,0.8,0.28,frame);
    tr.lightMats=[];
    for(let i=0;i<3;i++){
      const m=new THREE.MeshBasicMaterial({color:0x2b1e22,toneMapped:false});
      const bulb=new THREE.Mesh(new THREE.CircleGeometry(0.25,24),m);bulb.position.set((i-1)*0.9,6.45,0.16);g.add(bulb);tr.lightMats.push(m);
    }
    tr.gantry=g;tr.scene.add(g);tr.setStartLights('off');
  };

  NR.buildTerrainRails = function (tr) {
    const railMat=new THREE.MeshStandardMaterial({color:0x8c9497,metalness:0.68,roughness:0.38,side:THREE.DoubleSide});
    const posts=[],reflectors=[];
    for(const side of [-1,1]) {
      for(const level of [0.48,0.88]) {
        const pos=[],idx=[];
        for(let i=0;i<=tr.N;i++) {
          const j=i%tr.N,w=tr.worldAt(j*tr.segLen,side*(tr.halfWidth+tr.cfg.wallOffset));
          pos.push(w.x,w.y+level-0.11,w.z,w.x,w.y+level+0.11,w.z);
          if(i<tr.N){const a=i*2;idx.push(a,a+1,a+2,a+1,a+3,a+2);}
        }
        const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
        const m=new THREE.Mesh(g,railMat);m.receiveShadow=true;tr.scene.add(m);
      }
      for(let s=0;s<tr.L;s+=4.5) {
        const w=tr.worldAt(s,side*(tr.halfWidth+tr.cfg.wallOffset+0.12));
        posts.push({x:w.x,y:w.y+0.48,z:w.z,sx:0.15,sy:1.25,sz:0.15});
        if(Math.floor(s/4.5)%3===0)reflectors.push({x:w.x,y:w.y+1.1,z:w.z,sx:0.22,sy:0.16,sz:0.22});
      }
    }
    instances(tr.scene,new THREE.BoxGeometry(1,1,1),railMat,posts,false);
    instances(tr.scene,new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial({color:0xffbd55}),reflectors,false);
  };

  function roadsideSign(tr, s, side, texture) {
    const w=tr.worldAt(s,side*(tr.halfWidth+tr.cfg.wallOffset+1.6));
    const group=new THREE.Group();group.position.set(w.x,w.y,w.z);group.rotation.y=w.yaw;
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.055,0.07,2.1,8),
      new THREE.MeshStandardMaterial({color:0x626c70,metalness:0.65,roughness:0.4}));
    pole.position.y=1.05;group.add(pole);
    const back=new THREE.Mesh(new THREE.BoxGeometry(1.25,0.72,0.08),
      new THREE.MeshStandardMaterial({color:0x394147,roughness:0.55,metalness:0.45}));
    back.position.y=2;group.add(back);
    const front=new THREE.Mesh(new THREE.PlaneGeometry(1.18,0.65),new THREE.MeshBasicMaterial({map:texture}));
    front.position.set(0,2,0.045);group.add(front);tr.scene.add(group);
  }
  function signTexture(label, arrow) {
    const c=document.createElement('canvas');c.width=256;c.height=144;const x=c.getContext('2d');
    x.fillStyle=arrow?'#e5ae42':'#153e57';x.fillRect(0,0,256,144);
    x.strokeStyle=arrow?'#362719':'#b7e4f0';x.lineWidth=6;x.strokeRect(5,5,246,134);
    x.fillStyle=arrow?'#2e2418':'#e8f5ff';x.textAlign='center';x.textBaseline='middle';
    x.font=arrow?'900 92px sans-serif':'700 27px sans-serif';x.fillText(label,128,74);
    const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.userData.worldOwned=true;return t;
  }
  NR.buildThemeSigns = function (tr) {
    if(tr.cfg.theme==='terrain') {
      const left=signTexture('‹‹',true),right=signTexture('››',true);
      let last=-100;
      for(let s=0;s<tr.L;s+=8) {
        const i=Math.floor(s/tr.segLen)%tr.N,curve=tr.curvature[i];
        if(Math.abs(curve)>0.025 && s-last>23) {
          roadsideSign(tr,s,-Math.sign(curve),curve>0?right:left);last=s;
        }
      }
    } else {
      const labels=['MERKEZ 01','KULELER 02','LİMAN 03','BATI 04'];
      for(let i=0;i<labels.length;i++) roadsideSign(tr,tr.L*(i+0.3)/labels.length,i%2?1:-1,signTexture(labels[i],false));
    }
  };

  NR.buildCity = function (tr) {
    const scene=tr.scene, rnd=NR.U.rng(8543);
    tr.cityFootprints=[];
    // Kent yolu için koyu, derzli asfalt yüzeyi
    const roadCanvas=document.createElement('canvas');roadCanvas.width=roadCanvas.height=512;
    const rc=roadCanvas.getContext('2d');rc.fillStyle='#343b42';rc.fillRect(0,0,512,512);
    for(let i=0;i<42000;i++){
      const x=rnd()*512,y=rnd()*512,c=35+Math.floor(rnd()*45);
      rc.fillStyle='rgb('+c+','+(c+4)+','+(c+8)+')';rc.fillRect(x,y,1.4,1.4);
    }
    rc.fillStyle='rgba(16,22,28,.45)';rc.fillRect(0,0,2,512);rc.fillRect(0,0,512,2);
    const roadTex=new THREE.CanvasTexture(roadCanvas);roadTex.colorSpace=THREE.SRGBColorSpace;
    roadTex.wrapS=roadTex.wrapT=THREE.RepeatWrapping;roadTex.repeat.set(3,1);roadTex.anisotropy=NR.maxAniso||8;roadTex.userData.worldOwned=true;
    tr.roadMesh.material=new THREE.MeshStandardMaterial({map:roadTex,roughness:0.72,metalness:0.05});
    const groundTex=NR.Tex.asphalt().clone();groundTex.userData.worldOwned=true;groundTex.wrapS=groundTex.wrapT=THREE.RepeatWrapping;groundTex.repeat.set(160,160);
    const ground=new THREE.Mesh(new THREE.PlaneGeometry(5000,5000),new THREE.MeshStandardMaterial({map:groundTex,color:0x888d92,roughness:0.88}));
    ground.rotation.x=-Math.PI/2;ground.position.y=-0.04;ground.receiveShadow=true;scene.add(ground);tr.groundMesh=ground;
    // Kaldırım şeritleri yol sınırına paralel ilerler.
    const pos=[],uv=[],idx=[], N=tr.N;
    for(const side of [-1,1]) {
      const base=pos.length/3;
      for(let i=0;i<=N;i++) {
        const j=i%N, rx=-tr.tz[j], rz=tr.tx[j];
        for(const off of [tr.halfWidth+tr.cfg.wallOffset+0.4,tr.halfWidth+tr.cfg.wallOffset+4.8]) {
          pos.push(tr.px[j]+rx*off*side,0.045,tr.pz[j]+rz*off*side);uv.push(off/3,i*tr.segLen/3);
        }
      }
      for(let i=0;i<N;i++){const a=base+i*2;idx.push(a,a+1,a+2,a+1,a+3,a+2);}
    }
    const walk=new THREE.BufferGeometry();walk.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    walk.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));walk.setIndex(idx);walk.computeVertexNormals();
    const sidewalk=new THREE.Mesh(walk,new THREE.MeshStandardMaterial({color:0x9b9992,roughness:0.9,side:THREE.DoubleSide}));
    sidewalk.receiveShadow=true;scene.add(sidewalk);tr.sidewalkMesh=sidewalk;
    const sets=[[],[],[],[]], roofs=[], caps=[];
    for(let gx=-7;gx<=15;gx++) for(let gz=-10;gz<=10;gz++) {
      const x=gx*43+7,z=gz*43+9, w=19+rnd()*11,d=19+rnd()*11;
      const radius=Math.hypot(w,d)/2+tr.halfWidth+10;
      if(tr.distToCenterSq(x,z)<radius*radius || rnd()<0.20)continue;
      const height=10+Math.pow(rnd(),1.8)*65;
      tr.cityFootprints.push({x:x,z:z,r:Math.hypot(w,d)/2,w:w,d:d,h:height});
      sets[Math.floor(rnd()*4)].push({x,y:height/2-0.02,z,sx:w,sy:height,sz:d});
      caps.push({x,y:height+0.07,z,sx:w+0.2,sy:0.18,sz:d+0.2});
      roofs.push({x,y:height+0.9,z,sx:w*0.48,sy:1.8,sz:d*0.48});
    }
    sets.forEach(function(list,i) {
      const f=facade(i);
      const mat=new THREE.MeshStandardMaterial({
        map:f.map,emissiveMap:f.glow,emissive:0xffffff,emissiveIntensity:0.8,roughness:0.48,metalness:0.18
      });
      // Pencere aralıkları bina boyutundan bağımsız, metre cinsinden sabittir.
      mat.onBeforeCompile=function(sh) {
        sh.vertexShader=sh.vertexShader.replace('#include <uv_vertex>', [
          '#include <uv_vertex>',
          'vec3 buildingSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));',
          'vec3 faceN = abs(normal);',
          'float across = faceN.z > faceN.x ? position.x * buildingSize.x : position.z * buildingSize.z;',
          'vec2 facadeUv = faceN.y > 0.8 ? vec2(0.002, 0.998) : vec2(across / 24.0, (position.y + 0.5) * buildingSize.y / 51.2);',
          '#ifdef USE_MAP',
          'vMapUv = facadeUv;',
          '#endif',
          '#ifdef USE_EMISSIVEMAP',
          'vEmissiveMapUv = facadeUv;',
          '#endif'
        ].join('\n'));
      };
      mat.customProgramCacheKey=()=> 'city-facade-metre';
      instances(scene,NR.beveledBox(.012),mat,list,true);
    });
    instances(scene,new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:0x535960,roughness:0.85}),roofs,true);
    instances(scene,new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:0x74787a,roughness:0.95}),caps,false);
    const markings=[];
    for(let s=0;s<tr.L;s+=11){const w=tr.worldAt(s,0);markings.push({x:w.x,y:0.032,z:w.z,sx:0.12,sy:0.012,sz:3.7,rot:w.yaw});}
    instances(scene,new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:0xc9c4ac,roughness:0.9}),markings,false);
    const poles=[],arms=[],lamps=[];
    for(let s=0;s<tr.L;s+=24) for(const side of [-1,1]) {
      const w=tr.worldAt(s,side*(tr.halfWidth+tr.cfg.wallOffset+3.4));
      poles.push({x:w.x,y:3.2,z:w.z,sx:0.11,sy:6.4,sz:0.11});
      arms.push({x:w.x,y:6.4,z:w.z,sx:0.8,sy:0.18,sz:0.5});
      lamps.push({x:w.x,y:6.28,z:w.z,sx:0.65,sy:0.08,sz:0.4});
    }
    instances(scene,new THREE.CylinderGeometry(1,1,1,8),new THREE.MeshStandardMaterial({color:0x414952,metalness:0.7,roughness:0.3}),poles,true);
    instances(scene,new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:0x40464e,metalness:0.65,roughness:0.3}),arms,false);
    instances(scene,new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial({color:0xffe5b4}),lamps,false);
    NR.buildThemeSigns(tr);
  };

  NR.buildTerrain = function (tr) {
    tr._buildGround();
    const scene=tr.scene,rnd=NR.U.rng(4518), g=gravel();
    tr.roadMesh.material=new THREE.MeshStandardMaterial({map:g.map,normalMap:g.normal,normalScale:new THREE.Vector2(0.65,0.65),roughness:0.98});
    function height(x,z,d2,roadY) {
      const d=Math.sqrt(d2), t=Math.max(0,Math.min(1,(d-32)/70)), blend=Math.max(0,Math.min(1,(d-14)/48));
      const fade=t*t*(3-2*t), follow=1-blend*blend*(3-2*blend);
      return roadY*follow + fade * (3 + 13*smooth((x+900)/130,(z+900)/130,32) + 8*smooth((x+900)/55,(z+900)/55,64));
    }
    tr.terrainHeightAt=function(x,z) {
      const near=tr.nearestSurface(x,z);
      return height(x,z,near.dist2,near.y)-0.18;
    };
    const geo=new THREE.PlaneGeometry(1800,1800,180,180);geo.rotateX(-Math.PI/2);
    const p=geo.attributes.position, colors=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i)+150,z=p.getZ(i),near=tr.nearestSurface(x,z),h=height(x,z,near.dist2,near.y);
      p.setXYZ(i,x,h-0.18,z);
      const c=new THREE.Color().setHSL(0.095+0.025*smooth(x/75,z/75,32),0.23,0.50+0.10*smooth(x/55,z/55,32));
      colors.set([c.r,c.g,c.b],i*3);
    }
    geo.setAttribute('color',new THREE.BufferAttribute(colors,3));geo.computeVertexNormals();geo.computeBoundingSphere();
    const soil=g.map.clone();soil.userData.worldOwned=true;soil.repeat.set(120,120);
    const land=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map:soil,vertexColors:true,roughness:1}));
    land.receiveShadow=true;scene.add(land);
    const rocks=[],trunks=[],crowns=[];
    for(let i=0;i<1150;i++) {
      const x=-420+rnd()*1200,z=-520+rnd()*1050,near=tr.nearestSurface(x,z);
      if(near.dist2<225)continue;
      const y=height(x,z,near.dist2,near.y)-0.12;
      if(rnd()<0.54) {
        const s=0.45+rnd()*2.4;
        rocks.push({x,y:y+s*0.22,z,sx:s*(0.8+rnd()),sy:s*(0.45+rnd()*0.6),sz:s,rot:rnd()*6.28,color:rnd()<0.5?0x756654:0x8c7960});
      } else {
        const s=0.7+rnd()*0.85;
        trunks.push({x,y:y+1.2*s,z,sx:s,sy:2.4*s,sz:s});
        crowns.push({x,y:y+4.2*s,z,sx:s,sy:1.25*s,sz:s,rot:rnd()*6.28,color:rnd()<0.5?0x354a32:0x465a39});
      }
    }
    const rockGeo=new THREE.IcosahedronGeometry(1,2), rp=rockGeo.attributes.position;
    for(let i=0;i<rp.count;i++) {
      const x=rp.getX(i),y=rp.getY(i),z=rp.getZ(i);
      const k=1+0.16*Math.sin(9*x+4*z)*Math.cos(7*y-3*x)+0.07*Math.sin(18*z+5*y);
      rp.setXYZ(i,x*k,y*k,z*k);
    }
    rockGeo.computeVertexNormals();
    const profile=[[0.12,-2.1],[1.5,-1.8],[1.05,-1.05],[1.3,-0.95],[0.8,-0.1],
      [1.0,0],[0.55,0.85],[0.7,0.95],[0.03,2.1]].map(p=>new THREE.Vector2(p[0],p[1]));
    const pineGeo=new THREE.LatheGeometry(profile,9);
    instances(scene,rockGeo,new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,flatShading:true}),rocks,true);
    instances(scene,new THREE.CylinderGeometry(0.17,0.24,1,6),new THREE.MeshStandardMaterial({color:0x54402e,roughness:1}),trunks,true);
    instances(scene,pineGeo,new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,flatShading:true}),crowns,true);
    NR.buildThemeSigns(tr);
  };
})();
