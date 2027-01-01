/* Açık dünya için bölgesel yerleşim, yollar ve etkinlikler */
(function () {
  'use strict';
  function batch(scene,geo,mat,items,shadow,distance) {
    if(!items.length){geo.dispose();mat.dispose();return;}
    const cells=new Map(),d=new THREE.Object3D(),c=new THREE.Color();
    for(const e of items){
      const key=Math.floor(e.x/130)+','+Math.floor(e.z/130);
      if(!cells.has(key))cells.set(key,[]);cells.get(key).push(e);
    }
    for(const list of cells.values()){
      const m=new THREE.InstancedMesh(geo,mat,list.length);
      list.forEach(function(e,i){
        d.position.set(e.x,e.y,e.z);d.rotation.set(e.pitch||0,e.yaw||0,0);
        d.scale.set(e.sx,e.sy,e.sz);d.updateMatrix();m.setMatrixAt(i,d.matrix);
        if(e.color!==undefined)m.setColorAt(i,c.setHex(e.color));
      });
      m.castShadow=!!shadow;m.receiveShadow=true;
      if(distance)m.userData.detailDistance=distance;
      m.computeBoundingSphere();scene.add(m);
    }
  }
  function entry(x,y,z,sx,sy,sz,yaw,color){return {x,y,z,sx,sy,sz,yaw,color};}
  function leafGeometry() {
    const p=[],uv=[],n=[],r=NR.U.rng(902),d=new THREE.Object3D(),g=new THREE.PlaneGeometry(2.5,3).toNonIndexed();
    for(let i=0;i<9;i++){
      const a=i*2.39996;
      d.position.set(Math.cos(a)*.6,2.9+(i%3)*.8,Math.sin(a)*.6);
      d.rotation.set((r()-.5)*.8,a,(r()-.5)*.7);d.updateMatrix();
      const t=g.clone().applyMatrix4(d.matrix),v=t.attributes.position;
      for(let j=0;j<v.count;j++){p.push(v.getX(j),v.getY(j),v.getZ(j));n.push(Math.cos(a)*.3,.8,Math.sin(a)*.3);}
      uv.push(...t.attributes.uv.array);t.dispose();
    }
    g.dispose();const out=new THREE.BufferGeometry();
    out.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    out.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
    out.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));return out;
  }
  function leafMat() {
    const m=new THREE.MeshStandardMaterial({alphaTest:.46,side:THREE.DoubleSide,roughness:1,emissive:0x0b1206});
    new THREE.TextureLoader().load('assets/nature/oak.png',function(t){
      t.colorSpace=THREE.SRGBColorSpace;t.userData.worldOwned=true;m.map=t;m.needsUpdate=true;
    });return m;
  }
  function reeds() {
    const p=[],n=[],r=NR.U.rng(338);
    for(let i=0;i<10;i++){
      const a=i*2.39996,x=Math.cos(a)*.12,z=Math.sin(a)*.12,h=.55+r()*.65;
      p.push(x-z*.13,0,z+x*.13,x+z*.13,0,z-x*.13,x*2.5,h,z*2.5);
      for(let j=0;j<3;j++)n.push(0,1,0);
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));return g;
  }
  NR.installDesignedOpenWorld=function(OpenWorld,lib) {
    const P=OpenWorld.prototype,D=NR.Design,{Builder,sampleRoad,roadAt,rgb,LAKE,META}=lib;
    P.designedWorld=true;
    P._buildRidges=function() {};
    P._buildWater=function() {
      const uniforms={uTime:{value:0},uSun:{value:this.sunDir},uDay:{value:1},uCenter:{value:new THREE.Vector2(LAKE.x,LAKE.z)}};
      const mat=new THREE.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
        vertexShader:`varying vec3 vWorld;
          void main(){vec4 w=modelMatrix*vec4(position,1.0);vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
        fragmentShader:`
          uniform float uTime,uDay;uniform vec3 uSun;uniform vec2 uCenter;varying vec3 vWorld;
          void main(){
            vec2 p=vWorld.xz;float d=distance(cameraPosition,vWorld);
            float detail=1.0-smoothstep(55.0,190.0,d);
            vec2 grad=vec2(0.0);
            for(int i=0;i<4;i++){
              float a=float(i)*1.71+0.6,f=0.32+float(i)*0.39;
              vec2 dir=vec2(cos(a),sin(a));
              grad+=dir*cos(dot(p,dir)*f+uTime*(0.7+float(i)*0.24)+sin(p.y*0.13))*0.035/(1.0+float(i)*0.4);
            }
            vec3 N=normalize(vec3(grad.x*detail,1.0,grad.y*detail));
            vec3 V=normalize(cameraPosition-vWorld),R=reflect(-V,N);
            float fres=0.025+0.975*pow(1.0-max(dot(N,V),0.0),5.0);
            vec3 sky=mix(vec3(0.53,0.66,0.72),vec3(0.12,0.29,0.49),clamp(R.y*1.8,0.0,1.0));
            sky=mix(vec3(0.045,0.065,0.11),sky,uDay);
            vec2 lp=p-uCenter;float angle=atan(lp.y,lp.x);
            float shape=1.0+0.10*sin(3.0*angle+0.5)+0.055*sin(5.0*angle-1.2)+0.025*cos(8.0*angle);
            float shore=smoothstep(108.0,142.0,length(lp)/shape);
            vec3 body=mix(vec3(0.018,0.12,0.15),vec3(0.13,0.25,0.20),shore)*mix(0.28,1.0,uDay);
            vec3 col=mix(body,sky,clamp(fres*0.77,0.0,0.88));
            col+=vec3(1.0,0.76,0.43)*pow(max(dot(R,normalize(uSun)),0.0),150.0)*uDay*0.85;
            float foam=smoothstep(0.89,0.98,shore+sin(p.x*1.8+p.y*1.1+uTime)*0.025);
            col=mix(col,vec3(0.54,0.64,0.59),foam*0.42);
            gl_FragColor=vec4(col,0.96);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`});
      const water=new THREE.Mesh(new THREE.CircleGeometry(LAKE.sand*1.2+3,128),mat);
      water.rotation.x=-Math.PI/2;water.position.set(LAKE.x,LAKE.waterY,LAKE.z);water.renderOrder=1;
      water.onBeforeRender=()=>{uniforms.uTime.value=performance.now()*.001;uniforms.uDay.value=this.game.environment?this.game.environment.daylight:1;};
      this.scene.add(water);this.waterY=LAKE.waterY;this._waterTex=null;
    };
    P._buildTerrain=function() {
      const T=192,S=T+1,pos=new Float32Array(S*S*3),uv=new Float32Array(S*S*2),colors=new Float32Array(S*S*3),idx=new Uint32Array(T*T*6);
      const c=new THREE.Color();
      for(let j=0;j<=T;j++)for(let i=0;i<=T;i++){
        const x=-900+i/T*1800,z=-900+j/T*1800,k=j*S+i,y=this.heightAt(x,z);
        const near=this.roadHash.nearest(x,z,20),n=D.noise(x*.018+3,z*.018+7);
        pos.set([x,y-(near && near.d<near.hw+1.5?.35:0),z],k*3);uv.set([x/42,z/42],k*2);
        const shore=1-D.smooth(LAKE.r,LAKE.sand+5,D.lakeDistance(x,z));
        const rock=D.smooth(18,65,y);
        const city=x>-590&&x<-200&&z>75&&z<485;
        if(city)c.setHSL(.10,.06,.39+n*.07);
        else if(shore>.1)c.setHSL(.105,.28,.42+shore*.13);
        else c.setHSL(.23-n*.035-rock*.10,.23-rock*.07,.30+n*.14+rock*.10);
        colors.set([c.r,c.g,c.b],k*3);
      }
      let t=0;for(let j=0;j<T;j++)for(let i=0;i<T;i++){const a=j*S+i;idx.set([a,a+S,a+1,a+1,a+S,a+S+1],t);t+=6;}
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));
      g.setAttribute('uv',new THREE.BufferAttribute(uv,2));g.setAttribute('color',new THREE.BufferAttribute(colors,3));
      g.setIndex(new THREE.BufferAttribute(idx,1));g.computeVertexNormals();g.computeBoundingSphere();
      const m=new THREE.MeshStandardMaterial({map:NR.Tex.grass(),vertexColors:true,roughness:1});
      const land=new THREE.Mesh(g,m);land.name='ow-terrain';land.receiveShadow=true;this.scene.add(land);
    };
    function roof(b,x,y,z,w,d,h,color){
      const a=[x-w/2-.3,y,z-d/2-.3],c=[x+w/2+.3,y,z-d/2-.3],e=[x+w/2+.3,y+h,z],f=[x-w/2-.3,y+h,z];
      b.quad(a,c,e,f,[x,y-1,z],null,rgb(color));
      b.quad([x+w/2+.3,y,z+d/2+.3],[x-w/2-.3,y,z+d/2+.3],f,e,[x,y-1,z],null,rgb(color));
      b.tri(a,[x-w/2-.3,y,z+d/2+.3],f,[x+1,y,z],rgb(color));
      b.tri(c,e,[x+w/2+.3,y,z+d/2+.3],[x-1,y,z],rgb(color));
    }
    P._buildCity=function() {
      this._bf=new Builder();this._bs=new Builder();this._be=new Builder();this._bc=new Builder();this._det=[];this._parkTrees=[];
      const rnd=NR.U.rng(7109),xs=D.xs,zs=D.zs,pal=[0xad9c87,0x9a8270,0x8c999f,0xc1af95,0x837e76];
      for(let i=0;i<xs.length-1;i++)for(let j=0;j<zs.length-1;j++){
        const x0=xs[i]+11,z0=zs[j]+11,w=xs[i+1]-xs[i]-22,d=zs[j+1]-zs[j]-22;
        const y=this.heightAt(x0+w/2,z0+d/2);
        this._bs.plainBox(x0+w/2,y-.02,z0+d/2,w+5,.20,d+5,0,0x77766d);
        if(i===1&&j===1){
          this._bs.plainBox(x0+w/2,y+.12,z0+d/2,w-5,.18,d-5,0,0x5d734b);
          for(let k=0;k<4;k++)this._bs.plainBox(x0+12+k*18,y+.24,z0+d/2,2,.10,d-9,0,0xaaa18a);
          const px=x0+w/2,pz=z0+d/2;
          this._bs.cylinder(px,y+.2,pz,5,5,.55,20,0x9e9888,0xa9a496);
          this._bs.cylinder(px,y+.76,pz,4.4,4.4,.06,20,0x4b7780,0x4b7780);
          this._bs.cylinder(px,y+.8,pz,.65,.38,2.1,10,0x928b7c,0xb3ac9c);
          for(const dx of [-1,1])for(let k=-2;k<=2;k++){
            this._parkTrees.push([px+dx*(w/2-5),y+.22,pz+k*8]);
            this._bs.plainBox(px+dx*8,y+.55,pz+k*8,1.8,.16,.55,Math.PI/2,0x785b42);
          }
          continue;
        }
        for(let a=0;a<2;a++)for(let b=0;b<2;b++){
          const x=x0+w*(a+.5)/2,z=z0+d*(b+.5)/2,bw=w/2-5,bd=d/2-6;
          const h=7+Math.floor(rnd()*5+(i===2?3:0))*3.1,hex=pal[Math.floor(rnd()*pal.length)];
          this._bf.facadeBox(x,y-.5,z,bw,h+.5,bd,hex,8,false);
          this._det.push([x,y,z,bw,h,bd]);
          this._bs.plainBox(x,y+h+.15,z,bw+.6,.4,bd+.6,0,0x514e48);
          this._bs.plainBox(x,y+h+.9,z,bw*.40,1.4,bd*.35,0,0x686762);
          for(let f=3.2;f<h-1;f+=3.1)this._bs.plainBox(x,y+f,z,bw+.22,.15,bd+.22,0,0x9b8e7c);
          this.addBox(x,z,bw/2+.2,bd/2+.2,0);
        }
      }
    };
    P._buildVillage=function() {
      const rd=this.roadById.mountain,r=NR.U.rng(58);
      for(let f=.12;f<.91;f+=.046){
        const p=roadAt(rd,f),side=Math.floor(f*100)%2?1:-1,off=rd.hw+12+r()*5;
        const x=p.x-p.tz*side*off,z=p.z+p.tx*side*off;
        const near=this.roadHash.nearest(x,z,22);if(near&&near.d<near.hw+6)continue;
        const y=this.heightAt(x,z),w=7+r()*3,d=6+r()*2,h=4.5+r()*2;
        this._bf.facadeBox(x,y-1.2,z,w,h+1.2,d,0xbaa58b,8,false);
        roof(this._bs,x,y+h,z,w,d,2.1, r()<.5?0x81503b:0x625c50);
        this._bs.plainBox(x+w*.28,y+h+1.6,z,.7,2,.7,0,0x655b50);
        this._det.push([x,y,z,w,h,d]);this.addBox(x,z,w/2+.2,d/2+.2,0);
      }
    };
    P._buildFarmAirport=function() {
      const y=3.5;
      // Apron, pist işaretleri ve hangarlar
      this._bs.plainBox(100,y+.02,600,470,.20,72,0,0x686c6b);
      for(let x=-110;x<320;x+=15)this._bs.plainBox(x,y+.15,600,6,.035,.35,0,0xd1c8a7);
      for(const x of [-80,5,90,175]){
        this._bs.plainBox(x,y+4.2,636,25,8.4,16,0,0x858c8d);
        this._bs.plainBox(x,y+3.2,627.8,20,6,.25,0,0x41494c);
        this._bs.plainBox(x,y+8.5,636,26,.45,17,0,0x545e62);
        this.addBox(x,636,12.5,8,0);
      }
      this._anchors.airport=[90,600];
      const x=250,z=635;
      this._bs.cylinder(x,y,z,3.5,2.3,16,10,0xa0a09a,0x898c89);
      this._bs.cylinder(x,y+16,z,4.4,4.4,3,10,0x536b72,0x3d505b);
      this._bs.cylinder(x,y+19,z,4.8,3,1,10,0x4a5155,0x4a5155);
      this.addCircle(x,z,3.5);
      // Tarım terasları ve ambarlar
      this._fields=[];
      for(const [cx,cz] of [[-525,-95],[-95,385],[-55,475]]) {
        const w=46,d=35,n=this.roadHash.nearest(cx,cz,40);
        if(n && n.d<n.hw+23)continue;
        this._fields.push([cx,cz,w/2+5,d/2+5]);
        for(let row=0;row<12;row++){
          const x0=cx-w/2+row*w/12,x1=x0+w/12*.72;
          for(let j=0;j<5;j++){
            const z0=cz-d/2+j*d/5,z1=z0+d/5;
            const p=(x,z)=>[x,this.heightAt(x,z)+.24,z];
            this._bs.quad(p(x0,z0),p(x1,z0),p(x1,z1),p(x0,z1),[cx,-100,cz],null,rgb(row%3===0?0x827447:0x657444));
          }
        }
        const bx=cx-w/2-4,bz=cz,by=this.heightAt(bx,bz);
        this._bf.facadeBox(bx,by-1,bz,6,6,9,0x9b7560,8,false);
        roof(this._bs,bx,by+5,bz,6,9,2.1,0x595750);
        this.addBox(bx,bz,3,4.5,0);
      }
      // Taş ocağının basamakları ve taşıma bandı
      const qx=540,qz=-170,qy=this.heightAt(qx,qz),near=this.roadHash.nearest(qx,qz,45);
      if(!near || near.d>near.hw+27){
        this._bs.cylinder(qx,qy-4,qz,25,24,6,16,0x8c7760,0x99836a);
        this._bs.cylinder(qx,qy+2,qz,20,19,5,16,0x9a8166,0xa18a6e);
        this._bs.cylinder(qx,qy+7,qz,14,13,4,16,0x91765f,0xa38b70);
        this._bs.beam([qx-8,qy+1,qz+14],[qx+5,qy+13,qz+2],.65,0x4c5558);
        this._bs.plainBox(qx+4,qy+12,qz+2,5,2.2,5,0,0x716b5b);
        this.addCircle(qx,qz,24);
      }
    };
    P._buildLandmarks=function() {
      const x=385,z=226,y=this.heightAt(x,z);
      this._bs.cylinder(x,y-.8,z,3.1,2.1,15,12,0xc2b8a4,0xb5aa96);
      this._bs.cylinder(x,y+14.2,z,3.3,3.3,.5,12,0x444a48,0x444a48);
      this._be.cylinder(x,y+14.7,z,1.9,1.9,2.1,10,0xffd68a,0xffd68a);
      this._bs.cylinder(x,y+16.8,z,2.9,.2,2.0,12,0x88533b,0x88533b);
      this.addCircle(x,z,3.2);this._anchors.lighthouse=[x,z];
      const px=230,pz=305,py=this.heightAt(px,pz);
      this._bs.plainBox(px,py+.15,pz,7,.5,23,0,0x78634c);
      for(let k=0;k<7;k++)this._bs.plainBox(px,py+.43,pz-10+k*3.1,7,.08,.10,0,0x514330);
      this._anchors.pier=[px,pz];
      const wy=LAKE.waterY;
      for(let x=70;x<104;x+=3){
        const t=(x-70)/34,y=this.heightAt(70,160)*(1-t)+(wy+.65)*t;
        this._bs.plainBox(x,y+.15,160,3.1,.45,4,0,0x78634c);
      }
      this._bs.plainBox(132,wy+.65,160,58,.5,4,0,0x78634c);
      for(let x=104;x<=160;x+=4){
        this._bs.plainBox(x,wy+.93,160,.10,.04,4.05,0,0x51412f);
        if(x%8===0){
          this._bs.cylinder(x,wy-1,158,.19,.19,2.8,7,0x554737,0x554737);
          this._bs.cylinder(x,wy-1,162,.19,.19,2.8,7,0x554737,0x554737);
        }
      }
      for(const [sx,sz] of [[165,127],[198,106],[250,102],[285,128],[279,188],[195,201]]){
        this._bs.plainBox(sx,wy+.25,sz,5.8,.62,1.7,0,0x485d65);
        this._bs.plainBox(sx-.5,wy+.68,sz,2.3,.35,1.25,0,0xbab9aa);
        this._bs.beam([sx,wy+.5,sz],[sx,wy+6.8,sz],.11,0xa9a8a0);
        this._bs.tri([sx,wy+6.5,sz],[sx,wy+1.5,sz],[sx+2.8,wy+1.5,sz],[sx,wy+3,sz-1],rgb(0xe0d9c5));
        this._bs.tri([sx,wy+6.1,sz],[sx-2.1,wy+1.4,sz],[sx,wy+1.4,sz],[sx,wy+3,sz+1],rgb(0xd1c7b1));
      }
      const tx=-255,tz=195,ty=this.heightAt(tx,tz);
      const near=this.roadHash.nearest(tx,tz,20);
      if(!near||near.d>near.hw+5){
        this._bs.cylinder(tx,ty-.5,tz,3.5,2.3,24,10,0x928b7f,0x716b61);
        this._bs.cylinder(tx,ty+23,tz,4.5,4.5,2,10,0x53636a,0x53636a);
        this.addCircle(tx,tz,3.5);
      }
    };
    P._buildTrees=function() {
      const r=NR.U.rng(9013),trees=[],pines=[],trunks=[],rocks=[],grass=[],rush=[];
      for(const [x,y,z] of this._parkTrees||[]){
        trees.push(entry(x,y,z,1,1,1,r()*6.28,0xc2ca9d));
        trunks.push(entry(x,y+1.35,z,.22,2.8,.22,0,0x594633));
      }
      const free=(x,z,margin)=>{
        if(Math.abs(x)>820||Math.abs(z)>820)return false;
        const n=this.roadHash.nearest(x,z,margin+12);
        if(n&&n.d<n.hw+margin)return false;
        if(D.lakeDistance(x,z)<LAKE.sand+3)return false;
        if(x>-590&&x<-200&&z>70&&z<490)return false;
        if(x>-155&&x<445&&z>540&&z<660)return false;
        if((this._fields||[]).some(f=>Math.abs(x-f[0])<f[2]&&Math.abs(z-f[1])<f[3]))return false;
        const cs=this.cols.get(Math.floor(x/this.colCell)+','+Math.floor(z/this.colCell))||[];
        return !cs.some(c=>Math.hypot(x-c.x,z-c.z)<(c.t===0?c.r:Math.hypot(c.hw,c.hl))+margin*.5);
      };
      for(let cluster=0;cluster<380;cluster++){
        const cx=(r()-.5)*1550,cz=(r()-.5)*1550;
        const forest=cz< -180 || (cx< -590) || (cz>450&&cx< -160);
        const count=forest?12:5,rad=forest?20:12;
        for(let j=0;j<count;j++){
          const a=r()*6.283,dist=Math.sqrt(r())*rad,x=cx+Math.cos(a)*dist,z=cz+Math.sin(a)*dist;
          if(!free(x,z,4))continue;
          const y=this.heightAt(x,z),s=.65+r()*.85,yaw=r()*6.283;
          (forest && r()<.7?pines:trees).push(entry(x,y-.15,z,s,s,s,yaw,r()<.5?0xb0bd87:0x9aaa80));
          trunks.push(entry(x,y+1.35*s,z,.22*s,2.8*s,.22*s,yaw,0x594633));
        }
      }
      for(let i=0;i<2300;i++){
        const x=(r()-.5)*1540,z=(r()-.5)*1540;if(!free(x,z,2))continue;
        const y=this.heightAt(x,z),s=.3+r()*2.2;
        rocks.push(entry(x,y+s*.12,z,s*1.3,s*.7,s,r()*6.28,r()<.5?0x827463:0x93816b));
        if(i%2===0)grass.push(entry(x+1,y-.7,z, .55,.45,.55,r()*6.28,0x9caa76));
      }
      for(let i=0;i<250;i++){
        const a=i/250*Math.PI*2,shape=1+.10*Math.sin(3*a+.5)+.055*Math.sin(5*a-1.2)+.025*Math.cos(8*a);
        const rad=(LAKE.r-4+r()*18)*shape,x=LAKE.x+Math.cos(a)*rad,z=LAKE.z+Math.sin(a)*rad;
        const near=this.roadHash.nearest(x,z,12);if(near&&near.d<near.hw+2)continue;
        const y=this.heightAt(x,z);
        for(let j=0;j<3;j++){
          const xx=x+(r()-.5)*2,zz=z+(r()-.5)*2;
          rush.push(entry(xx,this.heightAt(xx,zz)-.08,zz,.8, .7+r()*.6,.8,r()*6.28,r()<.5?0x89965b:0x6c8048));
        }
        if(i%4===0)rocks.push(entry(x,y+.12,z,1+r()*1.4,.5+r()*.5,1+r(),r()*6.28,0x897c6b));
      }
      batch(this.scene,leafGeometry(),leafMat(),trees,false,420);
      batch(this.scene,NR.makePineFoliage(),NR.pineFoliageMaterial(),pines,false,420);
      batch(this.scene,new THREE.CylinderGeometry(1,1,1,7),new THREE.MeshStandardMaterial({roughness:1}),trunks,true);
      const rockMat=new THREE.MeshStandardMaterial({roughness:1});
      const loader=new THREE.TextureLoader();
      for(const pair of [['color','map'],['normal','normalMap'],['rough','roughnessMap']])loader.load('assets/pbr/rock_04-'+pair[0]+'-2k.jpg',function(t){
        t.colorSpace=pair[0]==='color'?THREE.SRGBColorSpace:THREE.NoColorSpace;t.userData.worldOwned=true;
        rockMat[pair[1]]=t;rockMat.needsUpdate=true;
      });
      batch(this.scene,new THREE.IcosahedronGeometry(1,2),rockMat,rocks,true);
      batch(this.scene,leafGeometry(),leafMat(),grass,false,135);
      batch(this.scene,reeds(),new THREE.MeshStandardMaterial({roughness:1,side:THREE.DoubleSide}),rush,false,130);
    };
    P._buildBillboards=function() {};
    P._buildLamps=function() {
      const poles=[],heads=[];
      for(const rd of this.roads) {
        if(rd.surf || (!/^c[hv]/.test(rd.id)&&rd.id!=='boul'&&rd.id!=='ring'))continue;
        const step=Math.max(1,Math.round(48/rd.segLen));
        for(let i=3;i<rd.n;i+=step){
          const side=(Math.floor(i/step)%2?1:-1),x=rd.xs[i]-rd.tzs[i]*side*(rd.hw+1.7),z=rd.zs[i]+rd.txs[i]*side*(rd.hw+1.7);
          const y=this.heightAt(x,z),yaw=Math.atan2(rd.tzs[i]*side,rd.txs[i]*side);
          poles.push(entry(x,y+3.1,z,.14,6.2,.14,yaw,0x42494b));
          heads.push(entry(x+Math.cos(yaw)*.7,y+6.2,z-Math.sin(yaw)*.7,1.5,.15,.45,yaw,0xf3d6a3));
        }
      }
      batch(this.scene,new THREE.CylinderGeometry(1,1,1,6),new THREE.MeshStandardMaterial({roughness:.65,metalness:.5}),poles,true);
      batch(this.scene,new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial(),heads,false);
    };
    P._buildBalloonsClouds=function(){this._balloons=[];this._clouds=[];};
    P._buildSpawn=function(){
      const p=roadAt(this.roadById.boul,.26),off=3;
      this.spawn={x:p.x-p.tz*off,z:p.z+p.tx*off,yaw:Math.atan2(-p.tx,-p.tz)};
    };
    P._buildEvents=function() {
      const gate=(id,f,name,index)=>{
        const rd=this.roadById[id],p=roadAt(rd,f);
        return {id:index,name,x:p.x,z:p.z,dx:p.tx,dz:p.tz,hw:rd.hw,prev:null};
      };
      this.traps=[['boul',.55],['strip',.35],['ring',.12],['ring',.59],['mountain',.52],['lake',.70]].map((v,i)=>gate(v[0],v[1],'Hız Tuzağı '+(i+1),'trap'+i));
      for(const g of this.traps)this._buildGantry(g,0xf2c230,0x2c3340);
      const sprint=(id,name,road,from,to,count,limit)=>{
        const rd=this.roadById[road],p=roadAt(rd,from),cps=[];
        for(let i=1;i<=count;i++){const q=roadAt(rd,from+(to-from)*i/count);cps.push({x:q.x,z:q.z});}
        return {id,name,limit,start:{x:p.x,z:p.z,dx:p.tx,dz:p.tz,hw:rd.hw},cps,cooldown:0,prev:null};
      };
      this.sprints=[sprint('city','Bakırşehir Sprinti','boul',.02,.97,5,55),
        sprint('mountain','Geçit Tırmanışı','mountain',.02,.97,8,130),
        sprint('lake','Körfez Turu','lake',.02,.96,7,100)];
      this.sprintGates=this.sprints.map(s=>s.start);
      for(const g of this.sprintGates)this._buildGantry(g,0x35e0d0,0x1f3b40);
      const ring=new THREE.Mesh(new THREE.TorusGeometry(5.5,.38,6,22),new THREE.MeshBasicMaterial({color:0x4df0e0,transparent:true,opacity:.95,toneMapped:false,depthWrite:false}));
      ring.rotation.x=-Math.PI/2;ring.visible=false;this.scene.add(ring);this.targetRing=ring;
      const beam=new THREE.Mesh(new THREE.CylinderGeometry(.4,.4,18,8,1,true),new THREE.MeshBasicMaterial({color:0x5df5e6,transparent:true,opacity:.3,toneMapped:false,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide}));
      beam.visible=false;this.scene.add(beam);this.targetBeam=beam;
      const spots=[];
      for(const id of ['ring','boul','lake','mountain','dirt','strip']){
        const rd=this.roadById[id];
        for(const f of (id==='boul'||id==='strip'?[.25,.72,.9]:[.12,.32,.55,.82])){
          const p=roadAt(rd,f);spots.push([p.x-p.tz*2,p.z+p.tx*2]);
        }
      }
      spots.push(...D.xs.slice(0,3).map(x=>[x,220]),this._anchors.lighthouse,this._anchors.airport);
      for(const f of [.24,.44,.76]){
        const p=roadAt(this.roadById.mountain,f);spots.push([p.x-p.tz*2,p.z+p.tx*2]);
      }
      this.stars=spots.slice(0,META.stars).map((p,i)=>({x:p[0],z:p[1],y:this.heightAt(p[0],p[1])+1.7,got:!!this.progress.stars[i],idx:i}));
      this._starMesh=new THREE.InstancedMesh(new THREE.OctahedronGeometry(.85,0),new THREE.MeshBasicMaterial({color:0xffd84a,toneMapped:false}),this.stars.length);
      this._starMesh.frustumCulled=false;this.scene.add(this._starMesh);this._flushBuilders();
    };
    P._buildTraffic=function() {
      const rnd=NR.U.rng(734),city=sampleRoad({id:'city-loop',w:12,closed:true,pts:[
        [-560,122],[-560,438],[-556,456],[-538,460],[-252,460],[-234,456],
        [-230,438],[-230,122],[-234,104],[-252,100],[-538,100],[-556,104]]});
      const paths=[['ring',6,3.4,15],['lake',2,2.4,11],['city-loop',3,2.5,8]];
      this.traffic=[];this.trafficSignals=[];
      let k=0;for(const [id,count,lane,speed] of paths)for(let i=0;i<count;i++){
        const rd=id==='city-loop'?city:this.roadById[id],base=NR.fleet[k%NR.fleet.length],def=Object.assign({},base,{name:'Trafik',traffic:true});
        const visual=NR.createCar(def,false);NR.optimizeCar(visual,def,false);this.scene.add(visual.group);
        const car={visual,colorHex:def.color,path:rd,lane,dir:i%2? -1:1,s:rd.L*i/count+rnd()*15,
          speed:speed+rnd()*4,x:0,z:0,yaw:0,bumpCd:0,braking:false,wheelSpin:0,yieldTimer:0};
        car.cruise=car.speed;this._placeTraffic(car);visual.group.position.set(car.x,this.heightAt(car.x,car.z),car.z);
        visual.group.rotation.y=car.yaw;this.traffic.push(car);k++;
      }
    };
  };
})();
