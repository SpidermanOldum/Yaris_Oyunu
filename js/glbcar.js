/* NİTRO ROTASI — GLB araç görselleri: modeller hazır olduğunda prosedürel araçların yerini alır */
(function () {
  'use strict';
  const base = NR.createCar;
  NR.createCar = function (def, isPlayer) {
    const A = NR.Assets;
    if (A && A.ready) {
      try {
        const v = def.model === 'classic' ? A.buildClassic(def, isPlayer) : A.buildGT(def, isPlayer);
        if (v) return v;
      } catch (e) { console.warn('GLB araç oluşturulamadı, prosedürel kullanılıyor', e); }
    }
    return base(def, isPlayer);
  };
  NR.createCar.formalBase = base;
})();
