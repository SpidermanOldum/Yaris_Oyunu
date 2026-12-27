/* NİTRO ROTASI — tamamen kod ile üretilen dokular (hiçbir harici görsel yok) */
(function () {
  'use strict';
  const T = {};

  function make(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function toTexture(canvas, opts) {
    opts = opts || {};
    const tex = new THREE.CanvasTexture(canvas); tex.userData.worldOwned = true;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = opts.wrapS === undefined ? THREE.RepeatWrapping : opts.wrapS;
    tex.wrapT = opts.wrapT === undefined ? THREE.RepeatWrapping : opts.wrapT;
    tex.anisotropy = Math.min(8, NR.maxAniso || 4);
    if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
    return tex;
  }

  /* ---------- Asfalt: kenar çizgileri ve kesikli orta çizgi dahil ---------- */
  T.asphalt = function () {
    const W = 512, H = 1024;
    const c = make(W, H), x = c.getContext('2d');
    const rnd = NR.U.rng(1337);
    x.fillStyle = '#2d3139';
    x.fillRect(0, 0, W, H);

    // Geniş ton lekeleri
    for (let i = 0; i < 26; i++) {
      const px = rnd() * W, py = rnd() * H, r = 50 + rnd() * 150;
      const light = rnd() > 0.5;
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, light ? 'rgba(190,200,215,0.055)' : 'rgba(0,0,0,0.10)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      x.fillRect(px - r, py - r, r * 2, r * 2);
    }

    // Lastik aşınma şeritleri (boylamasına)
    const lanes = [150, 205, 305, 362];
    for (const lx of lanes) {
      const g = x.createLinearGradient(lx - 36, 0, lx + 36, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.5, 'rgba(8,10,14,0.14)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      x.fillRect(lx - 36, 0, 72, H);
    }

    // Agrega taneleri
    for (let i = 0; i < 15000; i++) {
      const px = rnd() * W, py = rnd() * H;
      const s = 0.6 + rnd() * 1.8;
      const bright = rnd();
      x.fillStyle = bright > 0.55
        ? 'rgba(200,208,220,' + (0.03 + rnd() * 0.10).toFixed(3) + ')'
        : 'rgba(0,0,0,' + (0.05 + rnd() * 0.14).toFixed(3) + ')';
      x.fillRect(px, py, s, s);
    }

    // İnce çatlaklar
    x.strokeStyle = 'rgba(8,10,14,0.35)';
    x.lineWidth = 1.1;
    for (let i = 0; i < 9; i++) {
      let px = 40 + rnd() * (W - 80), py = rnd() * H;
      x.beginPath(); x.moveTo(px, py);
      for (let k = 0; k < 5; k++) {
        px += (rnd() - 0.5) * 38; py += 8 + rnd() * 30;
        x.lineTo(px, py);
      }
      x.stroke();
    }

    // Kenar çizgileri
    x.fillStyle = 'rgba(236,238,232,0.92)';
    x.fillRect(16, 0, 7, H);
    x.fillRect(W - 23, 0, 7, H);

    // Kesikli orta çizgi
    x.fillStyle = 'rgba(236,238,232,0.86)';
    x.fillRect(W / 2 - 3.5, 0, 7, 432);
    // Çizgi aşınması
    x.fillStyle = 'rgba(45,49,57,0.35)';
    for (let i = 0; i < 55; i++) {
      const py = rnd() * 432, px = W / 2 - 3.5 + rnd() * 7;
      x.fillRect(px, py, 2 + rnd() * 3, 1 + rnd() * 4);
    }
    // Kenar çizgilerinde hafif aşınma
    x.fillStyle = 'rgba(45,49,57,0.4)';
    for (let i = 0; i < 120; i++) {
      const py = rnd() * H, side = rnd() > 0.5 ? 16 : W - 23;
      x.fillRect(side + rnd() * 7, py, 2 + rnd() * 4, 1 + rnd() * 5);
    }
    return toTexture(c, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.RepeatWrapping });
  };

  /* ---------- Çimen ---------- */
  T.grass = function () {
    const S = 512;
    const c = make(S, S), x = c.getContext('2d');
    const rnd = NR.U.rng(4242);
    x.fillStyle = '#41692f';
    x.fillRect(0, 0, S, S);
    // Geniş renk adaları
    for (let i = 0; i < 46; i++) {
      const px = rnd() * S, py = rnd() * S, r = 30 + rnd() * 90;
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      const pal = rnd() > 0.5 ? '92,130,62' : '44,78,40';
      g.addColorStop(0, 'rgba(' + pal + ',0.28)');
      g.addColorStop(1, 'rgba(' + pal + ',0)');
      x.fillStyle = g;
      x.fillRect(px - r, py - r, r * 2, r * 2);
    }
    // Çim tutamları
    for (let i = 0; i < 9000; i++) {
      const px = rnd() * S, py = rnd() * S;
      const len = 2 + rnd() * 5;
      const shade = rnd();
      x.strokeStyle = shade > 0.66 ? 'rgba(126,160,80,0.5)' : (shade > 0.33 ? 'rgba(74,112,52,0.6)' : 'rgba(38,70,34,0.55)');
      x.lineWidth = 1;
      x.beginPath();
      x.moveTo(px, py);
      x.lineTo(px + (rnd() - 0.5) * 3, py - len);
      x.stroke();
    }
    // Küçük sarı kır çiçekleri (çok seyrek)
    for (let i = 0; i < 70; i++) {
      x.fillStyle = 'rgba(236,206,94,0.55)';
      x.fillRect(rnd() * S, rnd() * S, 1.6, 1.6);
    }
    return toTexture(c);
  };

  /* ---------- Damalı başlangıç çizgisi ---------- */
  T.checker = function () {
    const W = 512, H = 64;
    const c = make(W, H), x = c.getContext('2d');
    const cols = 16, rows = 2, cw = W / cols, ch = H / rows;
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < cols; k++) {
        x.fillStyle = (r + k) % 2 === 0 ? '#f2f2ee' : '#111318';
        x.fillRect(k * cw, r * ch, cw, ch);
      }
    }
    return toTexture(c, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  };

  /* ---------- Bariyer: kırmızı/beyaz bloklar (12 m'de bir tekrar) ---------- */
  T.barrier = function () {
    const W = 256, H = 64;
    const c = make(W, H), x = c.getContext('2d');
    // Sol yarı kırmızı, sağ yarı beyaz
    x.fillStyle = '#e03945'; x.fillRect(0, 0, W / 2, H);
    x.fillStyle = '#f0ece1'; x.fillRect(W / 2, 0, W / 2, H);
    // Hafif ışık-gölge
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(255,255,255,0.14)');
    g.addColorStop(0.45, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.30)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    // Üst metal ray ve alt gölge
    x.fillStyle = '#8f99a8'; x.fillRect(0, 0, W, 6);
    x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(0, H - 5, W, 5);
    // Panel ek yerleri
    x.fillStyle = 'rgba(15,18,25,0.35)';
    x.fillRect(0, 0, 2, H); x.fillRect(W / 2 - 1, 0, 2, H); x.fillRect(W - 2, 0, 2, H);
    // Aşınma çizikleri
    const rnd = NR.U.rng(77);
    for (let i = 0; i < 28; i++) {
      x.fillStyle = 'rgba(0,0,0,0.10)';
      x.fillRect(rnd() * W, 12 + rnd() * (H - 24), 6 + rnd() * 22, 1 + rnd() * 2);
    }
    return toTexture(c);
  };

  /* ---------- Tribün seyirci dokusu ---------- */
  T.crowd = function () {
    const W = 512, H = 128;
    const c = make(W, H), x = c.getContext('2d');
    const rnd = NR.U.rng(909);
    x.fillStyle = '#1b2233'; x.fillRect(0, 0, W, H);
    const palette = ['#f2f2f2', '#e63946', '#ffd166', '#4ea8de', '#2ec4b6', '#ff8c42', '#f78fb3', '#9b5de5', '#e9ecef', '#f4a261'];
    x.font = 'bold 9px "Segoe UI", Arial, sans-serif';
    x.textAlign = 'center';
    const rows = 8, rh = H / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      // Basamak / koltuk sırası
      x.fillStyle = r % 2 === 0 ? '#27314a' : '#222b41';
      x.fillRect(0, y + rh - 4, W, 4);
      x.fillStyle = 'rgba(0,0,0,0.25)';
      x.fillRect(0, y, W, 2);
      // İnsanlar
      for (let px = 4; px < W; px += 8) {
        // Merdiven boşlukları
        if ((px % 128) < 12) continue;
        if (rnd() < 0.12) continue; // boş koltuk
        const col = palette[(rnd() * palette.length) | 0];
        const bodyH = 6 + rnd() * 4;
        x.fillStyle = col;
        x.fillRect(px + ((rnd() - 0.5) * 2), y + rh - 4 - bodyH, 5 + rnd() * 2, bodyH);
        // kafa
        x.fillStyle = rnd() > 0.5 ? '#f1c7a6' : '#d9a682';
        x.fillRect(px + 1.5, y + rh - 8 - bodyH, 4, 4);
      }
      // Merdivenler
      x.fillStyle = 'rgba(205,214,228,0.32)';
      for (let s = 0; s < W; s += 128) x.fillRect(s, y, 9, rh);
    }
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(10,14,30,0.35)');
    g.addColorStop(0.4, 'rgba(10,14,30,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.18)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    return toTexture(c);
  };

  /* ---------- Bulut (sprite) ---------- */
  T.cloud = function () {
    const W = 256, H = 128;
    const c = make(W, H), x = c.getContext('2d');
    const rnd = NR.U.rng(31337);
    const puffs = 16;
    for (let i = 0; i < puffs; i++) {
      const px = 40 + rnd() * (W - 80);
      const py = 58 + (rnd() - 0.5) * 36 - Math.sin((px / W) * Math.PI) * 14;
      const r = 18 + rnd() * 30;
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, 'rgba(255,255,255,0.55)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.26)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g;
      x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
    }
    return toTexture(c, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  };

  /* ---------- Parçacıklar için yumuşak yuvarlak ---------- */
  T.softCircle = function () {
    const S = 64;
    const c = make(S, S), x = c.getContext('2d');
    const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.8)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.25)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    const tex = new THREE.CanvasTexture(c); tex.userData.worldOwned = true;
    tex.colorSpace = THREE.NoColorSpace;
    return tex;
  };

  /* ---------- Jant yüzü ---------- */
  T.wheelFace = function () {
    const S = 128;
    const c = make(S, S), x = c.getContext('2d');
    x.fillStyle = '#0b0d11'; x.fillRect(0, 0, S, S);
    x.translate(S / 2, S / 2);
    // dış metal çember
    x.strokeStyle = '#c9d1dc'; x.lineWidth = 6;
    x.beginPath(); x.arc(0, 0, 54, 0, Math.PI * 2); x.stroke();
    x.fillStyle = '#171b22';
    x.beginPath(); x.arc(0, 0, 49, 0, Math.PI * 2); x.fill();
    // kaliper (kırmızı)
    x.strokeStyle = '#e03945'; x.lineWidth = 5;
    x.beginPath(); x.arc(0, 0, 38, 0.25, 1.15); x.stroke();
    // 5 çift kollu jant teli
    for (let i = 0; i < 5; i++) {
      x.save();
      x.rotate((i * Math.PI * 2) / 5);
      const g = x.createLinearGradient(0, -12, 0, -46);
      g.addColorStop(0, '#dfe5ee'); g.addColorStop(1, '#9aa5b5');
      x.fillStyle = g;
      x.beginPath();
      x.moveTo(-6, -11); x.lineTo(-12, -45); x.lineTo(-3, -47); x.lineTo(2, -14);
      x.closePath(); x.fill();
      x.beginPath();
      x.moveTo(6, -11); x.lineTo(12, -45); x.lineTo(3, -47); x.lineTo(-2, -14);
      x.closePath(); x.fill();
      x.restore();
    }
    // göbek
    x.fillStyle = '#cfd6e0';
    x.beginPath(); x.arc(0, 0, 14, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#303844';
    x.beginPath(); x.arc(0, 0, 6, 0, Math.PI * 2); x.fill();
    return toTexture(c, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  };

  /* ---------- Kapı numarası Yuvarlağı ---------- */
  T.numberPlate = function (num) {
    const S = 128;
    const c = make(S, S), x = c.getContext('2d');
    x.clearRect(0, 0, S, S);
    x.translate(S / 2, S / 2);
    x.fillStyle = '#f3efe3';
    x.beginPath(); x.arc(0, 0, 56, 0, Math.PI * 2); x.fill();
    x.strokeStyle = '#12151c'; x.lineWidth = 7;
    x.beginPath(); x.arc(0, 0, 55, 0, Math.PI * 2); x.stroke();
    x.fillStyle = '#12151c';
    x.font = 'italic 900 58px Bahnschrift, "Arial Narrow", "Segoe UI", Arial, sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(String(num), 0, 4);
    return toTexture(c, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  };

  /* ---------- Başlangıç kapısı pankartı ---------- */
  T.banner = function () {
    const W = 1024, H = 160;
    const c = make(W, H), x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, '#101830'); g.addColorStop(0.5, '#1d2a4d'); g.addColorStop(1, '#101830');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    // turuncu vurgu bantları
    x.fillStyle = '#ff6a1a';
    x.beginPath(); x.moveTo(150, 0); x.lineTo(200, 0); x.lineTo(168, H); x.lineTo(118, H); x.closePath(); x.fill();
    x.beginPath(); x.moveTo(W - 200, 0); x.lineTo(W - 150, 0); x.lineTo(W - 118, H); x.lineTo(W - 168, H); x.closePath(); x.fill();
    // damalı uçlar
    const cell = 16;
    for (let sy = 0; sy < H / cell; sy++) {
      for (let sx = 0; sx < 10; sx++) {
        for (const ox of [0, W - 10 * cell]) {
          x.fillStyle = (sx + sy) % 2 === 0 ? '#f2f2ee' : '#0e1118';
          x.fillRect(ox + sx * cell, sy * cell, cell, cell);
        }
      }
    }
    // yazı
    x.font = 'italic 900 72px Bahnschrift, "Arial Narrow", "Segoe UI", Arial, sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = 'rgba(255,106,26,0.85)';
    x.fillText('NİTRO ROTASI', W / 2 + 4, 68 + 4);
    x.fillStyle = '#ffffff';
    x.fillText('NİTRO ROTASI', W / 2, 68);
    x.font = '700 22px Bahnschrift, "Segoe UI", Arial, sans-serif';
    x.fillStyle = '#ffc78a';
    x.fillText('S T A R T   •   F İ N İ Ş', W / 2, 126);
    return toTexture(c, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  };

  /* ---------- Sponsor tabelaları ---------- */
  T.billboard = function (opt) {
    const W = 512, H = 192;
    const c = make(W, H), x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, opt.bg1); g.addColorStop(1, opt.bg2);
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    // dekoratif daireler / çizgiler
    x.fillStyle = 'rgba(255,255,255,0.07)';
    x.beginPath(); x.arc(W - 60, H / 2, 150, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.arc(W - 60, H / 2, 95, 0, Math.PI * 2); x.fill();
    x.fillStyle = opt.accent;
    x.fillRect(0, 0, 16, H);
    x.fillRect(0, H - 10, W, 10);
    x.fillStyle = opt.accent;
    x.font = '700 20px Bahnschrift, "Segoe UI", Arial, sans-serif';
    x.textBaseline = 'middle'; x.textAlign = 'left';
    x.fillText(opt.sub, 42, 42);
    x.fillStyle = opt.fg || '#ffffff';
    x.font = 'italic 900 82px Bahnschrift, "Arial Narrow", "Segoe UI", Arial, sans-serif';
    x.fillText(opt.title, 38, 110);
    // hafif çerçeve
    x.strokeStyle = 'rgba(255,255,255,0.25)'; x.lineWidth = 4;
    x.strokeRect(2, 2, W - 4, H - 4);
    return toTexture(c, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  };

  /* ---------- Islak asfalt pürüzlülük haritası (gün batımı sonrası yol: su birikintileri gökyüzünü yansıtır) ---------- */
  // Dünyalar arasında paylaşılır (worldOwned değil); ilk kullanımda üretilip önbellekte kalır.
  let roadRoughCache = null;
  T.roadRough = function () {
    if (roadRoughCache) return roadRoughCache;
    const W = 256, H = 1024, c = make(W, H), x = c.getContext('2d');
    const rnd = NR.U.rng(20261);
    x.fillStyle = 'rgb(200,200,200)';
    x.fillRect(0, 0, W, H);
    // Geniş ıslak/kuru lekeler (dikeyde dikişsiz: ±H kopyaları)
    for (let i = 0; i < 30; i++) {
      const px = rnd() * W, py = rnd() * H, rx = 18 + rnd() * 50, ry = 40 + rnd() * 120;
      const wet = rnd() > 0.35;
      const v = wet ? 124 + Math.floor(rnd() * 56) : 210 + Math.floor(rnd() * 18);
      for (const oy of [-H, 0, H]) {
        x.save(); x.translate(px, py + oy); x.scale(rx, ry);
        const g = x.createRadialGradient(0, 0, 0.15, 0, 0, 1);
        g.addColorStop(0, 'rgba(' + v + ',' + v + ',' + v + ',0.55)');
        g.addColorStop(1, 'rgba(' + v + ',' + v + ',' + v + ',0)');
        x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, Math.PI * 2); x.fill(); x.restore();
      }
    }
    // Lastik izleri boyunca ince ıslak parlaklık
    for (const lx of [66, 104, 152, 190]) {
      const g = x.createLinearGradient(lx - 26, 0, lx + 26, 0);
      g.addColorStop(0, 'rgba(150,150,150,0)'); g.addColorStop(0.5, 'rgba(138,138,138,0.5)'); g.addColorStop(1, 'rgba(150,150,150,0)');
      x.fillStyle = g; x.fillRect(lx - 26, 0, 52, H);
    }
    // Belirgin su birikintileri: düşük pürüzlülük → yumuşak gökyüzü yansıması
    for (let i = 0; i < 13; i++) {
      const px = 26 + rnd() * (W - 52), py = rnd() * H, rx = 14 + rnd() * 26, ry = 44 + rnd() * 96;
      const v = 48 + Math.floor(rnd() * 38);
      for (const oy of [-H, 0, H]) {
        x.save(); x.translate(px, py + oy); x.scale(rx, ry);
        const g = x.createRadialGradient(0, 0, 0.2, 0, 0, 1);
        g.addColorStop(0, 'rgba(' + v + ',' + v + ',' + v + ',0.85)');
        g.addColorStop(0.6, 'rgba(' + v + ',' + v + ',' + v + ',0.56)');
        g.addColorStop(1, 'rgba(' + v + ',' + v + ',' + v + ',0)');
        x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, Math.PI * 2); x.fill(); x.restore();
      }
    }
    // İnce asfalt taneleri (parlaklık kırılması)
    for (let i = 0; i < 9000; i++) {
      const px = rnd() * W, py = rnd() * H, s = 1 + rnd() * 2.2;
      const v = 180 + Math.floor(rnd() * 60);
      x.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.35)';
      x.fillRect(px, py, s, s * 1.6);
    }
    // Kenar olukları: bordüre yakın ıslak bant
    const eg = x.createLinearGradient(0, 0, W, 0);
    eg.addColorStop(0, 'rgba(86,86,86,0.85)'); eg.addColorStop(0.1, 'rgba(86,86,86,0)');
    eg.addColorStop(0.9, 'rgba(86,86,86,0)'); eg.addColorStop(1, 'rgba(86,86,86,0.85)');
    x.fillStyle = eg; x.fillRect(0, 0, W, H);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(8, NR.maxAniso || 4);
    t.repeat.set(1, 0.5);   // desen 28 m'de bir tekrarlanır (asfalt dokusu 14 m)
    roadRoughCache = t;
    return t;
  };

  NR.Tex = T;
})();
