/* Yeni bölge planları ve ortak arazi işlevleri */
(function () {
  'use strict';
  const clamp=x=>Math.max(0,Math.min(1,x));
  function smooth(a,b,x){const t=clamp((x-a)/(b-a));return t*t*(3-2*t);}
  function hash(x,z){let n=Math.imul(x|0,374761393)^Math.imul(z|0,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;}
  function noise(x,z){const a=Math.floor(x),b=Math.floor(z);let u=x-a,v=z-b;u=u*u*(3-2*u);v=v*v*(3-2*v);return (hash(a,b)*(1-u)+hash(a+1,b)*u)*(1-v)+(hash(a,b+1)*(1-u)+hash(a+1,b+1)*u)*v;}
  const lake={x:230,z:160,r:140,sand:158,waterY:-0.86};
  function lakeDistance(x,z) {
    const dx=x-lake.x,dz=z-lake.z,a=Math.atan2(dz,dx);
    const shape=1+.10*Math.sin(3*a+.5)+.055*Math.sin(5*a-1.2)+.025*Math.cos(8*a);
    return Math.hypot(dx,dz)/shape;
  }
  function height(x,z) {
    const n=noise(x*.009+18,z*.009+7), fine=noise(x*.027,z*.027);
    let h=2.8+2.2*n+0.5*fine;
    const north=smooth(-140,-510,z)*(1-smooth(-690,-860,z));
    const spine=.35+.65*noise(x*.007+3,z*.006+9);
    h+=north*spine*(65+45*noise(x*.015,z*.012));
    const east=smooth(365,690,x)*(1-smooth(-90,180,z));
    h+=east*(12+25*noise(x*.012+9,z*.012));
    const south=smooth(690,870,z)*(8+20*noise(x*.008,z*.012));
    const edge=smooth(720,890,Math.abs(x))*(9+25*noise(x*.012,z*.01));
    h+=south+edge;
    const city=smooth(-620,-560,x)*(1-smooth(-210,-155,x))*smooth(35,85,z)*(1-smooth(470,520,z));
    h=h*(1-city)+3.2*city;
    const air=smooth(-180,-130,x)*(1-smooth(420,480,x))*smooth(510,550,z)*(1-smooth(650,695,z));
    h=h*(1-air)+3.5*air;
    const d=lakeDistance(x,z);
    const bowl=1-smooth(124,158,d);
    return h*(1-bowl)+(-4+3*smooth(105,142,d))*bowl;
  }
  const tracks={
    circuit:{name:'Kordon Limanı',theme:'circuit',design:'harbor',width:16,curbWidth:.9,wallOffset:1,
      samples:1700,textureMeters:13,controlPoints:[
        [-210,-125],[-95,-125],[30,-125],[145,-125],[225,-112],[278,-76],[300,-20],
        [286,23],[245,42],[202,25],[164,31],[145,67],[159,96],[203,108],[195,125],
        [120,128],[35,120],[-55,117],[-140,115],[-215,98],[-265,55],[-277,5],[-263,-45],[-235,-76],[-218,-97]
      ],startLinePoint:[-95,-125]},
    city:{name:'Bakırşehir Sokakları',theme:'city',design:'metro',width:13,curbWidth:.65,wallOffset:.8,
      samples:1800,textureMeters:12,controlPoints:[
        [-230,-170],[-120,-170],[5,-170],[115,-170],[192,-158],[225,-125],[223,-92],
        [180,-73],[105,-73],[80,-48],[81,-5],[107,20],[180,20],[247,20],[285,48],
        [293,91],[270,127],[220,142],[105,142],[35,142],[5,122],[0,76],[-25,49],
        [-70,50],[-113,69],[-158,65],[-183,35],[-183,-15],[-208,-39],[-263,-40],
        [-295,-67],[-300,-117],[-278,-152]
      ],startLinePoint:[-120,-170]},
    terrain:{name:'Kızılçam Geçidi',theme:'terrain',design:'alpine',width:11,curbWidth:.48,wallOffset:.9,
      samples:2000,textureMeters:9,elevation:true,controlPoints:[
        [-260,115],[-180,128],[-90,111],[-28,72],[8,21],[24,-35],[-2,-67],[-52,-70],
        [-91,-101],[-87,-143],[-40,-175],[22,-182],[72,-212],[98,-255],[88,-291],
        [48,-314],[-15,-312],[-90,-290],[-150,-277],[-188,-292],[-197,-328],
        [-165,-358],[-95,-377],[-25,-395],[52,-393],[130,-375],[186,-337],
        [211,-280],[210,-216],[187,-160],[155,-107],[156,-60],[196,-20],[210,30],
        [184,79],[124,102],[38,133],[-55,158],[-160,164],[-228,151]
      ],startLinePoint:[-180,128]}
  };
  const roads=[
    {id:'ring',name:'Atlas Çevre Yolu',w:16,surf:0,closed:true,pts:[
      [-650,-350],[-620,-505],[-490,-610],[-260,-620],[-60,-650],[170,-640],[400,-605],[590,-520],
      [650,-300],[665,-50],[650,180],[600,410],[500,580],[400,620],[200,650],[0,650],
      [-220,620],[-450,570],[-610,450],[-660,230],[-670,-20]]},
    {id:'boul',name:'Liman Bulvarı',w:15,surf:0,pts:[[-230,220],[-165,220],[-90,205],[-20,177],[40,160]]},
    {id:'lake',name:'Körfez Turu',w:11,surf:0,closed:true,pts:[
      [40,160],[57,88],[102,26],[164,-20],[232,-25],[309,0],[376,65],[420,160],
      [410,235],[365,310],[300,350],[230,350],[151,330],[82,275],[45,215]]},
    {id:'mountain',name:'Kızılçam Geçidi',w:10,surf:0,pts:[
      [-450,100],[-450,25],[-405,-35],[-330,-68],[-260,-102],[-244,-145],[-272,-175],
      [-350,-188],[-390,-225],[-370,-268],[-290,-286],[-210,-286],[-170,-318],
      [-183,-355],[-255,-385],[-320,-430],[-316,-473],[-255,-510],[-220,-565],[-260,-620]]},
    {id:'dirt',name:'Kızıl Taş Ocağı',w:9,surf:1,closed:true,pts:[
      [420,160],[477,125],[542,83],[590,20],[579,-45],[535,-98],[490,-145],
      [495,-205],[554,-248],[620,-265],[650,-300],[606,-337],[535,-335],[474,-290],
      [440,-220],[445,-145],[480,-75],[510,-12],[485,65]]},
    {id:'strip',name:'Güney Havaalanı',w:12,surf:0,pts:[[-120,570],[-10,570],[110,570],[230,570],[320,585],[400,620]]},
    {id:'dirt-lake',w:8,surf:1,pts:[[230,350],[250,410],[240,480],[230,530],[230,570]]},
    {id:'city-west',w:11,surf:0,pts:[[-650,230],[-560,220],[-450,220]]},
    {id:'city-south',w:11,surf:0,pts:[[-340,460],[-300,515],[-220,620]]},
    {id:'airport-link',w:10,surf:0,pts:[[-230,460],[-180,510],[-120,570]]}
  ];
  const xs=[-560,-450,-340,-230],zs=[100,220,340,460];
  for(let i=0;i<xs.length;i++) roads.push({id:'cv'+i,w:12,surf:0,pts:zs.map(z=>[xs[i],z])});
  for(let i=0;i<zs.length;i++) roads.push({id:'ch'+i,w:12,surf:0,pts:xs.map(x=>[x,zs[i]])});
  NR.Design={smooth,noise,height,lake,lakeDistance,tracks,roads,xs,zs,
    trackElevation(kind,t) {
      const a=t*Math.PI*2;
      if(kind==='alpine') return 19+9*Math.sin(a-.6)+5*Math.sin(2*a+.3);
      if(kind==='metro') return 2.5+1.2*Math.sin(a-.4);
      return 4+1.8*Math.sin(a-.8);
    },
    trackGround(kind,x,z) {
      if(kind==='harbor') return 2.8+noise(x*.015,z*.015)*1.1-12*smooth(145,230,z)+
        smooth(350,700,Math.abs(x))*15*noise(x*.01,z*.01);
      if(kind==='metro') return 1.2+noise(x*.012,z*.012)*1.3+smooth(420,760,Math.hypot(x,z))*14;
      return 13+noise(x*.015,z*.015)*9+smooth(260,580,Math.hypot(x,z))*(18+35*noise(x*.008,z*.008));
    }};
})();
