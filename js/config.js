/* NİTRO ROTASI — oyun yapılandırması ve ayar sabitleri */
window.NR = window.NR || {};

(function () {
  'use strict';

  // Görüş mesafeleri metre cinsindendir.
  NR.viewProfiles = {
    pc: { distance: 680, fogStart: 420 },
    mobile: { distance: 340, fogStart: 210 }
  };

  NR.CFG = {
    name: 'NİTRO ROTASI',
    storageKey: 'nitro-rotasi-save-v1',

    track: {
      width: 17,                 // asfalt genişliği (m)
      samples: 1500,             // pist merkez çizgisi örnek sayısı
      curbWidth: 1.0,            // bordür genişliği (m)
      wallOffset: 1.0,           // bariyerin asfalt kenarından uzaklığı (m)
      textureMeters: 14,         // asfalt dokusunun tekrar uzunluğu (m)
      lapsOptions: [2, 3, 5],
      defaultLaps: 3,
      // Kapalı devre kontrol noktaları [x, z] — saat yönünde, 1402 m
      controlPoints: [
        [0, 70], [0, 0], [0, -90], [12, -160], [52, -210], [112, -234],
        [178, -226], [234, -190], [268, -132], [284, -68], [300, -5],
        [328, 52], [342, 118], [350, 175], [332, 226], [286, 252],
        [232, 246], [178, 240], [130, 246], [90, 246], [58, 234],
        [34, 206], [20, 168], [8, 120], [2, 88]
      ],
      startLinePoint: [0, -10]   // başlangıç çizgisinin geçtiği yaklaşık nokta
    },

    physics: {
      vmaxBase: 80,              // motor üst hız parametresi (efektif son hız ~70 m/s + nitro)
      nitroTopExtra: 18,
      accelBase: 15.5,
      nitroAccel: 7.5,
      brake: 34,
      reverseAccel: 8,
      reverseMax: 11,
      coast: 0.08,
      aeroDrag: 0.00045,
      rollRes: 0.02,
      grip: 8.5,
      gripHandbrake: 1.7,
      handbrakeDecel: 9,
      yawBase: 2.35,
      yawSpeedDiv: 14,
      steerRate: 5.2,
      steerVisual: 0.42,
      wheelBase: 2.8,
      wheelRadius: 0.37,
      carHalfWidth: 0.95,
      nitroDrain: 0.30,
      nitroRegen: 0.035,
      nitroDriftRegen: 0.12,
      wallBounce: 1.2
    },

    // style: gövde tipi (coupe | wedge | rally | gt | stock), rim: jant rengi (steel | dark | white | gold | chrome)
    player: { name: 'SEN', color: 0xe8323c, accent: 0xffffff, number: '06', style: 'hyper', rim: 'steel' },

    // Yapay zekâ sürücüleri (skill: 1'e yakın = daha hızlı)
    drivers: [
      { name: 'K. TURAN', color: 0x2f7df6, accent: 0xffffff, number: '07', skill: 0.995, bias: -0.6, style: 'wedge', rim: 'dark' },
      { name: 'S. AYDIN', color: 0xf5c22b, accent: 0x1b2233, number: '12', skill: 0.985, bias: 0.5, style: 'rally', rim: 'white' },
      { name: 'M. ÇELİK', color: 0x18c29c, accent: 0xffffff, number: '23', skill: 0.975, bias: 0.8, style: 'gt', rim: 'gold' },
      { name: 'E. KOÇ', color: 0x2e9e58, accent: 0xffffff, number: '34', skill: 0.965, bias: -0.9, style: 'stock', rim: 'chrome', model: 'classic' },
      { name: 'B. ÖZTÜRK', color: 0xff8a2a, accent: 0x1b2233, number: '41', skill: 0.955, bias: 0.1, style: 'wedge', rim: 'steel' }
    ],

    difficulties: {
      easy: { label: 'KOLAY', power: 0.96, aLat: 16.0, rubberUp: 0.03, rubberDown: 0.015 },
      normal: { label: 'NORMAL', power: 1.035, aLat: 20.0, rubberUp: 0.04, rubberDown: 0.012 },
      hard: { label: 'ZOR', power: 1.09, aLat: 23.0, rubberUp: 0.045, rubberDown: 0.008 }
    },

    cameraModes: [
      { name: 'Takip', dist: 7.6, height: 3.0, lookAhead: 5.5, lookHeight: 1.15, fov: 62 },
      { name: 'Yakın', dist: 5.5, height: 2.15, lookAhead: 5.0, lookHeight: 1.05, fov: 66 },
      { name: 'Tampon', bumper: true, fov: 72 }
    ],

    // Başlangıç ızgarası (çizginin kaç metre gerisinde, yanal konum)
    grid: [
      { behind: 9, lat: -2.7 }, { behind: 9, lat: 2.7 },
      { behind: 17, lat: -2.7 }, { behind: 17, lat: 2.7 },
      { behind: 25, lat: -2.7 }, { behind: 25, lat: 2.7 }
    ]
  };
})();
