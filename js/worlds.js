/* NİTRO ROTASI — yarış bölgeleri ve araç seçimi */
(function () {
  'use strict';
  NR.maps = {
    circuit: { name: 'Gün Batımı Pisti', theme: 'circuit' },
    city: { name: 'Şehir Merkezi', theme: 'city', width: 12.5, curbWidth: 0.65, wallOffset: 0.75,
      samples: 1800, textureMeters: 11, controlPoints: [
      [-180,120],[-180,25],[-180,-90],[-177,-127],[-153,-145],
      [-65,-145],[45,-145],[145,-145],[177,-133],[185,-105],
      [185,-20],[185,55],[200,86],[231,95],[300,95],[330,106],
      [340,135],[340,198],[330,225],[300,235],[205,235],[95,235],
      [-30,235],[-78,222],[-100,195],[-100,158],[-128,130]
    ], startLinePoint: [-180,0] },
    terrain: { name: 'Kayalık Vadi', theme: 'terrain', width: 10, curbWidth: 0.45, wallOffset: 0.8,
      samples: 2400, textureMeters: 9, elevation: true, jumps: [
      { at: 80, rise: 8, fall: 24, h: 0.8 },
      { at: 1653, rise: 8, fall: 22, h: 0.65 }
    ], controlPoints: [
      [0,100],[-35,30],[-100,-15],[-155,-65],[-150,-120],[-100,-145],
      [-45,-130],[0,-175],[15,-245],[75,-285],[145,-270],[178,-220],
      [160,-165],[120,-135],[140,-95],[200,-75],[260,-115],[310,-110],
      [355,-65],[350,0],[300,40],[255,55],[240,100],[275,150],
      [325,175],[340,225],[305,270],[230,285],[160,245],[100,220],
      [50,235],[0,205],[-20,160]
    ], startLinePoint: [-35,30] }
  };
  NR.fleet = [
    { id: 'hyper', name: 'Ateş GT', type: 'Hiper spor', color: 0xe8323c, accent: 0xffffff, style: 'hyper', rim: 'steel', number: '06' },
    { id: 'wedge', name: 'Mavi Kama', type: 'Süper spor', color: 0x2f7df6, accent: 0xffffff, style: 'wedge', rim: 'dark', number: '07' },
    { id: 'rally', name: 'Vadi Ralli', type: 'Ralli', color: 0xf5c22b, accent: 0x1b2233, style: 'rally', rim: 'white', number: '12' },
    { id: 'gt', name: 'Zümrüt GT', type: 'Grand tourer', color: 0x18c29c, accent: 0xffffff, style: 'gt', rim: 'gold', number: '23' },
    { id: 'stock', name: 'Efsane Klasik', type: 'Klasik yarış', color: 0x2e9e58, accent: 0xffffff, style: 'stock', rim: 'chrome', number: '34', model: 'classic' }
  ];
  NR.mapConfig = function (id) {
    return Object.assign({}, NR.CFG.track, NR.maps[id] || NR.maps.circuit);
  };
})();
