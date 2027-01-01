/* NİTRO ROTASI — tamamen kod ile üretilen "fotoskan" çevre varlıkları
   (kaya, kaya çıkıntısı, lastik, varil, beton bariyer, eğrelti, çalı, fidan, kuru dal).
   Tüm dokular çalışma anında canvas ile, tüm geometriler kod ile üretilir;
   harici dosya, indirilmiş varlık veya ağ erişimi yoktur.
   Arayüz: NR.Props.available(), variantInfo(ad), variant(ad), variantMaterial(ad), material(ad) */
(function () {
  'use strict';
  const P = NR.Props = {};
  const U = NR.U;
  NR.vegetationTime = { value: 0 };
  NR.vegetationWind = { value: 0.1 };
  NR.vegetationPlayer = { value: new THREE.Vector2(100000, 100000) };

  /* ================= Gürültü yardımcıları ================= */
  function hash2(ix, iy, seed) {
    let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }
  function vnoise(x, y, period, seed) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const w = function (a) { return ((a % period) + period) % period; };
    const a = hash2(w(x0), w(y0), seed), b = hash2(w(x0 + 1), w(y0), seed);
    const c = hash2(w(x0), w(y0 + 1), seed), d = hash2(w(x0 + 1), w(y0 + 1), seed);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
  function fbm(x, y, period, seed, oct) {
    let amp = 0.5, f = 1, s = 0, n = 0;
    for (let i = 0; i < oct; i++) {
      s += amp * vnoise(x * f, y * f, period * f, seed + i * 131);
      n += amp; amp *= 0.5; f *= 2;
    }
    return s / n;
  }
  function smooth(e0, e1, v) {
    const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  }
  function clamp255(v) { return v < 0 ? 0 : (v > 255 ? 255 : Math.round(v)); }
  function rgb(r, g, b) { return 'rgb(' + clamp255(r) + ',' + clamp255(g) + ',' + clamp255(b) + ')'; }

  /* ================= Canvas / doku yardımcıları ================= */
  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  function canvasTex(c, opts) {
    opts = opts || {};
    const t = new THREE.CanvasTexture(c); t.userData.worldOwned = true;
    t.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.wrapS = opts.wrapS || THREE.RepeatWrapping;
    t.wrapT = opts.wrapT || THREE.RepeatWrapping;
    t.anisotropy = Math.min(opts.aniso || 4, NR.maxAniso || 4);
    return t;
  }
  // Lathe profili gibi v ∈ [0,1] bantları için: v=0 canvas tabanı, v=1 canvas tepesi
  function band(ctx, H, v0, v1, color) {
    const y = H * (1 - v1), h = Math.max(1, H * (v1 - v0));
    ctx.fillStyle = color;
    ctx.fillRect(0, y, 4096, h);
  }

  /* ================= Kaya dokuları (diffuse + normal) ================= */
  function rockField(kind, seed) {
    return function (u, v) {
      const big = fbm(u * 4, v * 4, 4, seed, 4);
      const med = fbm(u * 8 + 3.1, v * 8 + 1.7, 8, seed + 57, 3);
      let h = big * 0.62 + med * 0.38;
      const ridge = Math.abs(fbm(u * 6 + 5.3, v * 6 + 2.9, 6, seed + 211, 3) - 0.5);
      const crack = 1 - smooth(0.0, 0.045, ridge);
      h -= crack * 0.30;
      if (kind === 'cliff') {
        const col = Math.abs(fbm(u * 14, v * 2.2, 14, seed + 97, 2) - 0.5);
        h -= (1 - smooth(0.0, 0.05, col)) * 0.18;
      }
      if (h < 0) h = 0; else if (h > 1) h = 1;
      return { h: h, crack: crack, big: big };
    };
  }

  function paintRock(kind, seed) {
    const N = 256, c = makeCanvas(N, N), ctx = c.getContext('2d');
    const field = rockField(kind, seed);
    const img = ctx.createImageData(N, N), d = img.data;
    for (let y = 0; y < N; y++) {
      const v = y / N;
      for (let x = 0; x < N; x++) {
        const u = x / N;
        const f = field(u, v);
        const h = f.h;
        let r, g, b;
        if (kind === 'moss') {
          const k = 0.56 + 0.74 * h;
          r = 138 * k; g = 129 * k; b = 114 * k;
          const m = smooth(0.36, 0.58, fbm(u * 5 + 7.7, v * 5 + 3.3, 5, seed + 401, 4)) * (0.45 + 0.55 * f.big);
          const mk = 0.72 + 0.45 * h;
          r = r * (1 - m * 0.86) + 78 * mk * m * 0.86;
          g = g * (1 - m * 0.86) + 108 * mk * m * 0.86;
          b = b * (1 - m * 0.86) + 52 * mk * m * 0.86;
        } else {
          const strata = Math.sin((v * 5 + f.big * 2.4) * Math.PI * 2) * 0.05;
          const k = 0.56 + 0.68 * h + strata;
          r = 152 * k; g = 147 * k; b = 139 * k;
          const m = smooth(0.56, 0.72, fbm(u * 4 + 2.7, v * 4 + 9.1, 4, seed + 500, 3)) * 0.34;
          r = r * (1 - m) + 88 * m; g = g * (1 - m) + 102 * m; b = b * (1 - m) + 62 * m;
        }
        const cr = 1 - f.crack * 0.42;
        r *= cr; g *= cr; b *= cr;
        const sp = (hash2(x, y, seed + 7) - 0.5) * 22;
        const o = (y * N + x) * 4;
        d[o] = clamp255(r + sp); d[o + 1] = clamp255(g + sp); d[o + 2] = clamp255(b + sp); d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return { canvas: c, field: field };
  }

  function normalFromField(field, N, strength) {
    const H = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) H[y * N + x] = field(x / N, y / N).h;
    const c = makeCanvas(N, N), ctx = c.getContext('2d');
    const img = ctx.createImageData(N, N), d = img.data;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const xm = (x - 1 + N) % N, xp = (x + 1) % N, ym = (y - 1 + N) % N, yp = (y + 1) % N;
        const dx = (H[y * N + xp] - H[y * N + xm]) * strength;
        const dy = (H[yp * N + x] - H[ym * N + x]) * strength;
        let nx = -dx, ny = dy, nz = 1;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        const o = (y * N + x) * 4;
        d[o] = Math.round((nx * 0.5 + 0.5) * 255);
        d[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        d[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  /* ================= Yaprak / bitki dokuları (alfa kanallı) ================= */
  function drawLeaf(x, cx, cy, ang, len, wid, c1, c2, vein) {
    x.save();
    x.translate(cx, cy); x.rotate(ang);
    const g = x.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, c1); g.addColorStop(1, c2);
    x.fillStyle = g;
    x.beginPath();
    x.moveTo(0, 0);
    x.bezierCurveTo(len * 0.22, -wid, len * 0.72, -wid * 0.82, len, 0);
    x.bezierCurveTo(len * 0.72, wid * 0.82, len * 0.22, wid, 0, 0);
    x.closePath(); x.fill();
    if (vein) {
      x.strokeStyle = vein; x.lineWidth = Math.max(0.8, wid * 0.09);
      x.beginPath(); x.moveTo(2, 0); x.lineTo(len * 0.9, 0); x.stroke();
    }
    x.restore();
  }

  // Eğrelti yaprağı (64×128): gövde + çift sıra yaprakçık
  function makeFrondTexture(seed) {
    const W = 64, H = 128, c = makeCanvas(W, H), x = c.getContext('2d');
    const rnd = U.rng(seed);
    const curve = (rnd() - 0.5) * 14;
    x.strokeStyle = 'rgb(72,98,46)'; x.lineWidth = 2.4; x.lineCap = 'round';
    x.beginPath(); x.moveTo(32, 127); x.quadraticCurveTo(32 + curve, 70, 32 + curve * 0.45, 7); x.stroke();
    const pairs = 17;
    for (let i = 0; i < pairs; i++) {
      const t = i / (pairs - 1);
      const y = 117 - t * 106;
      const sx = (1 - t) * (1 - t) * 32 + 2 * (1 - t) * t * (32 + curve) + t * t * (32 + curve * 0.45);
      const len = (24 * (1 - t * 0.72) + 4) * (0.86 + rnd() * 0.24);
      const wid = 1.5 + 3.6 * (1 - t * 0.45);
      const r = 46 + t * 32 + (rnd() - 0.5) * 12;
      const g = 92 + t * 42 + (rnd() - 0.5) * 16;
      const b = 32 + t * 16;
      for (let s = -1; s <= 1; s += 2) {
        x.save();
        x.translate(sx, y);
        x.rotate(s * (1.16 - t * 0.34));
        const gr = x.createLinearGradient(0, 0, len, 0);
        gr.addColorStop(0, rgb(r - 10, g - 14, b));
        gr.addColorStop(0.6, rgb(r, g, b));
        gr.addColorStop(1, rgb(r + 26, g + 30, b + 8));
        x.fillStyle = gr;
        x.beginPath();
        x.moveTo(0, 0);
        x.quadraticCurveTo(len * 0.45, -wid, len, 0.4);
        x.quadraticCurveTo(len * 0.45, wid, 0, 0);
        x.fill();
        x.restore();
      }
    }
    drawLeaf(x, 32 + curve * 0.45, 8, -Math.PI / 2, 11, 3.2, rgb(70, 108, 46), rgb(122, 162, 80), null);
    return canvasTex(c, { aniso: 4 });
  }

  // Çalı yaprak kümesi (128×128): A = geniş yapraklar, B = ince uzun yapraklar
  function makeLeafClusterTexture(seed, kind) {
    const S = 128, c = makeCanvas(S, S), x = c.getContext('2d');
    const rnd = U.rng(seed);
    const n = kind === 'A' ? 18 : 30;
    const items = [];
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const rr = Math.pow(rnd(), 0.62) * (kind === 'A' ? 19 : 25);
      const t = rnd();
      items.push({
        cx: S / 2 + Math.cos(a) * rr, cy: S * 0.52 + Math.sin(a) * rr * 0.9,
        ang: a + (rnd() - 0.5) * 1.1 + (rnd() > 0.55 ? Math.PI : 0),
        rr: rr, t: t, j: rnd()
      });
    }
    items.sort(function (p, q) { return q.rr - p.rr; });
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      let r = 50 + it.t * 44, g = 92 + it.t * 48, b = 34 + it.t * 16;
      if (it.j < 0.14) { r += 22; g += 10; }
      const dark = rgb(r * 0.64, g * 0.66, b * 0.72);
      const lite = rgb(r + 22, g + 28, b + 8);
      const len = (kind === 'A' ? 30 : 25) * (0.82 + it.j * 0.34);
      const wid = (kind === 'A' ? 13.5 : 6.4) * (0.85 + it.j * 0.3);
      drawLeaf(x, it.cx, it.cy, it.ang, len, wid, dark, lite, 'rgba(212,230,158,0.42)');
    }
    return canvasTex(c, { aniso: 4 });
  }

  // Fidan dalı (64×128): 4 ince dal + sık yapraklar (yaprak öbeği görünümü)
  function makeSprayTexture(seed) {
    const W = 64, H = 128, c = makeCanvas(W, H), x = c.getContext('2d');
    const rnd = U.rng(seed);
    for (let b = 0; b < 4; b++) {
      const bx = 32 + (b - 1.5) * 6 + (rnd() - 0.5) * 4;
      const tx = 32 + (b - 1.5) * 11 + (rnd() - 0.5) * 8;
      const ty = 6 + rnd() * 14;
      const midx = (bx + tx) / 2 + (rnd() - 0.5) * 10;
      x.strokeStyle = 'rgb(94,78,52)'; x.lineWidth = 2.6 - b * 0.3; x.lineCap = 'round';
      x.beginPath(); x.moveTo(bx, 127); x.quadraticCurveTo(midx, 72, tx, ty); x.stroke();
      const nl = 11 + ((rnd() * 3) | 0);
      for (let i = 0; i < nl; i++) {
        const t = 0.12 + 0.88 * (i / (nl - 1));
        const px = (1 - t) * (1 - t) * bx + 2 * (1 - t) * t * midx + t * t * tx;
        const py = (1 - t) * (1 - t) * 127 + 2 * (1 - t) * t * 72 + t * t * ty;
        const side = i % 2 === 0 ? 1 : -1;
        const len = 10 + rnd() * 7, wid = 3.4 + rnd() * 1.8;
        const ang = -Math.PI / 2 + side * (0.7 + rnd() * 0.45);
        const r = 50 + rnd() * 34, g = 92 + rnd() * 44, b = 34 + rnd() * 18;
        drawLeaf(x, px, py, ang, len, wid, rgb(r * 0.68, g * 0.7, b * 0.74), rgb(r + 24, g + 30, b + 8), null);
      }
      drawLeaf(x, tx, ty, -Math.PI / 2 + (rnd() - 0.5) * 0.8, 12 + rnd() * 5, 4.0 + rnd() * 1.2, rgb(78, 118, 52), rgb(134, 170, 88), null);
    }
    return canvasTex(c, { aniso: 4 });
  }

  /* ================= Ekipman dokuları ================= */
  function makeTyreTexture() {
    const W = 128, H = 64, c = makeCanvas(W, H), x = c.getContext('2d');
    const rnd = U.rng(611);
    band(x, H, 0.0, 0.1429, '#141517');        // alt iç disk
    band(x, H, 0.1429, 0.2857, '#17181a');     // alt bilezik
    band(x, H, 0.2857, 0.4286, '#2c2f34');     // alt yanak
    band(x, H, 0.4286, 0.5714, '#24262a');     // sırt (alt yarı)
    band(x, H, 0.5714, 0.7143, '#24262a');     // sırt (üst yarı)
    band(x, H, 0.7143, 0.8571, '#2c2f34');     // üst yanak
    band(x, H, 0.8571, 1.0, '#17181a');        // üst bilezik
    // yanak halkaları
    function ringLine(v, col, lw) {
      x.fillStyle = col; x.fillRect(0, H * (1 - v) - lw / 2, W, lw);
    }
    ringLine(0.36, 'rgba(92,98,108,0.55)', 2.2);
    ringLine(0.78, 'rgba(92,98,108,0.55)', 2.2);
    // lastik sırtı blok dişleri (iki yarıda kaydırılmış)
    for (let k = 0; k < 16; k++) {
      const px = k * 8;
      x.fillStyle = 'rgba(8,9,10,0.85)';
      if (k % 2 === 0) { x.fillRect(px, H * (1 - 0.565), 3.4, H * 0.115); x.fillRect(px + 4, H * (1 - 0.70), 3.4, H * 0.10); }
      else { x.fillRect(px, H * (1 - 0.70), 3.4, H * 0.115); x.fillRect(px + 4, H * (1 - 0.555), 3.4, H * 0.10); }
      x.fillStyle = 'rgba(140,146,156,0.10)';
      x.fillRect(px + 3.8, H * (1 - 0.70), 1.2, H * 0.26);
    }
    // yanak üzerinde küçük işaretler
    for (let k = 0; k < 22; k++) {
      x.fillStyle = 'rgba(122,128,138,0.30)';
      x.fillRect(rnd() * W, H * (1 - 0.795) + rnd() * 6, 2.5, 1.4);
      x.fillRect(rnd() * W, H * (1 - 0.375) + rnd() * 6, 2.5, 1.4);
    }
    return canvasTex(c, { aniso: 4 });
  }

  function makeBarrelTexture() {
    const W = 128, H = 66, c = makeCanvas(W, H), x = c.getContext('2d');
    const rnd = U.rng(733);
    // Lathe profili 12 nokta → 11 eşit v dilimi (aşağıdan yukarıya)
    const segCol = [
      '#383a3d', // 0 alt kapak
      '#7d3e2e', // 1 alt pah (paslı)
      '#a6332b', // 2 alt gövde
      '#7a2823', // 3 alt kaburga (dış)
      '#8d2a24', // 4 alt kaburga (iç)
      '#e6dfd0', // 5 orta beyaz bant
      '#8d2a24', // 6 üst kaburga (dış)
      '#792722', // 7 üst kaburga (iç)
      '#9f2f28', // 8 üst gövde
      '#7d3e2e', // 9 üst pah (paslı)
      '#3c3e41'  // 10 üst kapak
    ];
    for (let i = 0; i < 11; i++) band(x, H, i / 11, (i + 1) / 11, segCol[i]);
    // kaburga gölgeleri / vurguları
    function hline(v, lw, col) { x.fillStyle = col; x.fillRect(0, H * (1 - v) - lw / 2, W, lw); }
    hline(3 / 11, 1.8, 'rgba(40,12,10,0.55)'); hline(4 / 11, 1.8, 'rgba(255,190,150,0.18)');
    hline(5 / 11, 1.8, 'rgba(40,12,10,0.45)'); hline(6 / 11, 1.8, 'rgba(40,12,10,0.45)');
    hline(7 / 11, 1.8, 'rgba(255,190,150,0.18)'); hline(8 / 11, 1.8, 'rgba(40,12,10,0.55)');
    hline(2 / 11, 1.6, 'rgba(30,14,10,0.4)'); hline(9 / 11, 1.6, 'rgba(30,14,10,0.4)');
    // dikey pas akıntıları ve aşınma
    for (let i = 0; i < 26; i++) {
      const px = rnd() * W, top = rnd() > 0.5;
      const y0 = top ? H * 0.14 : H * 0.62;
      const len = 6 + rnd() * 16;
      x.fillStyle = 'rgba(78,46,28,' + (0.18 + rnd() * 0.3).toFixed(2) + ')';
      x.fillRect(px, y0, 1.6 + rnd() * 2.4, len);
    }
    for (let i = 0; i < 16; i++) {
      x.fillStyle = 'rgba(20,16,14,0.16)';
      x.fillRect(rnd() * W, H * (0.2 + rnd() * 0.6), 2 + rnd() * 5, 1 + rnd() * 3);
    }
    return canvasTex(c, { aniso: 4 });
  }

  function makeConcreteTexture() {
    const S = 128, c = makeCanvas(S, S), x = c.getContext('2d');
    const img = x.createImageData(S, S), d = img.data;
    for (let py = 0; py < S; py++) {
      const v = py / S;
      for (let px = 0; px < S; px++) {
        const u = px / S;
        const n = fbm(u * 6, v * 6, 6, 91, 4);
        let k = 0.80 + n * 0.34;
        const st = fbm(u * 16, v * 1.5, 16, 33, 3);          // dikey yağmur izleri
        if (st < 0.42) k *= 0.86 + (st / 42) * 0.14;
        k *= 0.80 + 0.20 * smooth(0.0, 0.22, v);            // taban kiri (v=0 → canvas alt)
        k *= 1.0 + 0.06 * smooth(0.86, 1.0, v);             // tepe aydınlığı
        const sp = (hash2(px, py, 5) - 0.5) * 0.10;
        const val = clamp255(204 * (k + sp));
        const o = (py * S + px) * 4;
        d[o] = val; d[o + 1] = clamp255(val - 4); d[o + 2] = clamp255(val - 13); d[o + 3] = 255;
      }
    }
    x.putImageData(img, 0, 0);
    const rnd = U.rng(404);
    x.strokeStyle = 'rgba(58,54,48,0.36)'; x.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      let px = 10 + rnd() * (S - 20), py = 20 + rnd() * (S - 40);
      x.beginPath(); x.moveTo(px, py);
      for (let k2 = 0; k2 < 4; k2++) { px += (rnd() - 0.5) * 14; py += 6 + rnd() * 14; x.lineTo(px, py); }
      x.stroke();
    }
    return canvasTex(c);
  }

  /* ================= Geometri yardımcıları ================= */
  function normalizeBase(geo) {
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
    geo.translate(-cx, -bb.min.y, -cz);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }

  function mergeGeos(list) {
    const parts = [];
    let total = 0;
    for (let i = 0; i < list.length; i++) {
      const ng = list[i].index ? list[i].toNonIndexed() : list[i];
      parts.push(ng);
      total += ng.attributes.position.count;
    }
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
    let o = 0;
    for (let i = 0; i < parts.length; i++) {
      const g = parts[i];
      pos.set(g.attributes.position.array, o * 3);
      if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
      o += g.attributes.position.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return out;
  }

  function xf(geo, x, y, z, ry) {
    if (ry) geo.rotateY(ry);
    geo.translate(x, y, z);
    return geo;
  }

  /* ---------- Kayalar: düzensiz çok yüzlü bloklar ---------- */
  // UV dikişlerinde de aynı konumdaki köşelerin normallerini birleştirir.
  function smoothSurface(g, amount) {
    g.computeVertexNormals();
    const p=g.attributes.position,n=g.attributes.normal, sums=new Map(), keys=[];
    const v=new THREE.Vector3();
    for(let i=0;i<p.count;i++) {
      const key=[p.getX(i),p.getY(i),p.getZ(i)].map(x=>Math.round(x*10000)).join(',');
      keys.push(key);
      if(!sums.has(key)) sums.set(key,new THREE.Vector3());
      sums.get(key).add(v.set(n.getX(i),n.getY(i),n.getZ(i)));
    }
    sums.forEach(x=>x.normalize());
    for(let i=0;i<p.count;i++) {
      const a=sums.get(keys[i]);
      v.set(n.getX(i),n.getY(i),n.getZ(i)).lerp(a,amount).normalize();
      n.setXYZ(i,v.x,v.y,v.z);
    }
    n.needsUpdate=true;
  }
  function buildRock(dims, seed, detail) {
    const g = new THREE.IcosahedronGeometry(1, detail);
    const pos = g.attributes.position;
    const ph1 = seed * 1.37, ph2 = seed * 2.11, ph3 = seed * 0.73, ph4 = seed * 1.91;
    const pts = [];
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const l = Math.hypot(x, y, z) || 1;
      const nx = x / l, ny = y / l, nz = z / l;
      const f = 0.78 + 0.20 * Math.sin(nx * 2.2 + ph1) * Math.cos(nz * 2.6 + ph2)
        + 0.14 * Math.sin(ny * 3.1 + ph3) + 0.10 * Math.sin((nx + nz) * 4.6 + ph4)
        + 0.07 * Math.sin(nx * 7.3 + ny * 5.9 + ph2);
      const sy = dims[1] / 2;
      let py = ny * f * sy;
      const base = -sy * 0.55;
      if (py < base) py = base + (py - base) * 0.18;   // tabanı düzleştir
      pts.push(nx * f * (dims[0] / 2), py, nz * f * (dims[2] / 2));
      if (py < minY) minY = py; if (py > maxY) maxY = py;
    }
    for (let i = 0; i < pos.count; i++) {
      pos.setXYZ(i, pts[i * 3], pts[i * 3 + 1] - minY, pts[i * 3 + 2]);
    }
    const uv = g.attributes.uv;
    if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2.0, uv.getY(i) * 1.4);
    smoothSurface(g,.86);
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }

  /* ---------- Kaya çıkıntıları: düzensiz sivri kaya kütleleri ---------- */
  function buildPeak(w, h, d, seed, segRad, segH) {
    const g = new THREE.SphereGeometry(1, segRad*2, segH*2, 0, Math.PI * 2, 0, Math.PI * 0.6);
    const pos = g.attributes.position, uv = g.attributes.uv;
    const ph = seed * 1.63;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const th = Math.atan2(z, x);
      const disp = 1 + 0.24 * Math.sin(th * 3 + ph) + 0.17 * Math.sin(th * 5 + ph * 1.7 + y * 2.0)
        + 0.11 * Math.sin(th * 8 + y * 5.0 + ph * 0.6) + 0.09 * Math.sin(y * 9.0 + th * 2.0 + ph);
      const yy = Math.pow(Math.max(0, y), 1.15) * h;
      pos.setXYZ(i, x * disp * (w / 2), yy, z * disp * (d / 2));
      if (uv) uv.setXY(i, (th / (Math.PI * 2) + 0.5) * 2.2, 0.12 + (yy / h) * 1.35);
    }
    smoothSurface(g,.75);
    return g;
  }

  /* ---------- Lastik (yatık, taban y=0) ---------- */
  function buildTyre() {
    const prof = [[0.0, 0.0], [0.20, 0.0], [0.24, 0.0], [0.285, 0.035], [0.30, 0.095], [0.285, 0.155], [0.24, 0.19], [0.20, 0.19]];
    const v2 = prof.map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    const g = new THREE.LatheGeometry(v2, 32);
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }

  /* ---------- Varil ---------- */
  function buildBarrel() {
    const prof = [[0.0, 0.0], [0.27, 0.0], [0.29, 0.03], [0.29, 0.27], [0.305, 0.30], [0.29, 0.33], [0.29, 0.55],
      [0.305, 0.58], [0.29, 0.61], [0.29, 0.85], [0.27, 0.88], [0.0, 0.88]];
    const v2 = prof.map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    const g = new THREE.LatheGeometry(v2, 28);
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }

  /* ---------- Beton jersey bariyeri (profil ekstrüzyonu) ---------- */
  function buildJersey() {
    const L = 1.54, hx = L / 2;
    // (z, y) profili: taban → yan eğim → boyun → tepe → simetrik iniş
    const prof = [[-0.30, 0.0], [-0.30, 0.07], [-0.17, 0.30], [-0.10, 0.82], [0.10, 0.82], [0.17, 0.30], [0.30, 0.07], [0.30, 0.0]];
    const n = prof.length;
    const pos = [], uv = [];
    let total = 0; const cum = [0];
    for (let i = 0; i < n; i++) {
      const a = prof[i], b = prof[(i + 1) % n];
      total += Math.hypot(b[0] - a[0], b[1] - a[1]);
      cum.push(total);
    }
    function tri(ax, ay, az, au, av, bx, by, bz, bu, bv, cx, cy, cz, cu, cv) {
      pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      uv.push(au, av, bu, bv, cu, cv);
    }
    for (let i = 0; i < n; i++) {
      const a = prof[i], b = prof[(i + 1) % n];
      const va = cum[i] / total, vb = cum[i + 1] / total;
      tri(-hx, a[1], a[0], 0, va, -hx, b[1], b[0], 0, vb, hx, b[1], b[0], 1, vb);
      tri(-hx, a[1], a[0], 0, va, hx, b[1], b[0], 1, vb, hx, a[1], a[0], 1, va);
    }
    for (let s = 0; s < 2; s++) {
      const sx = s === 0 ? -hx : hx;
      for (let i = 1; i < n - 1; i++) {
        const a = prof[0], b = prof[i], c = prof[i + 1];
        const ua = 0.08 + (a[0] + 0.30) / 0.60 * 0.2, ub = 0.08 + (b[0] + 0.30) / 0.60 * 0.2, uc = 0.08 + (c[0] + 0.30) / 0.60 * 0.2;
        tri(sx, a[1], a[0], ua, a[1] / 0.82, sx, b[1], b[0], ub, b[1] / 0.82, sx, c[1], c[0], uc, c[1] / 0.82);
      }
    }
    // Sarım yönünü dışa doğru düzelt (katı cismin merkezine göre)
    const P3 = pos.length / 3;
    const nor = new Float32Array(pos.length);
    const cx0 = 0, cy0 = 0.36, cz0 = 0;
    for (let t = 0; t < P3; t += 3) {
      const o = t * 3;
      const ax = pos[o], ay = pos[o + 1], az = pos[o + 2];
      const bx = pos[o + 3], by = pos[o + 4], bz = pos[o + 5];
      const cx = pos[o + 6], cy = pos[o + 7], cz = pos[o + 8];
      let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
      let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      const mx = (ax + bx + cx) / 3 - cx0, my = (ay + by + cy) / 3 - cy0, mz = (az + bz + cz) / 3 - cz0;
      if (nx * mx + ny * my + nz * mz < 0) {
        // 1. ve 2. köşeyi takas et (sarımı dışa çevir)
        for (let k = 0; k < 3; k++) { const tmp = pos[o + 3 + k]; pos[o + 3 + k] = pos[o + 6 + k]; pos[o + 6 + k] = tmp; }
        const u1 = uv[t * 2 + 2], v1 = uv[t * 2 + 3], u2 = uv[t * 2 + 4], v2 = uv[t * 2 + 5];
        uv[t * 2 + 2] = u2; uv[t * 2 + 3] = v2; uv[t * 2 + 4] = u1; uv[t * 2 + 5] = v1;
        nx = -nx; ny = -ny; nz = -nz;
      }
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      // düz yüzey normali: üç köşeye de aynı vektör
      for (let k = 0; k < 3; k++) { nor[o + k * 3] = nx; nor[o + k * 3 + 1] = ny; nor[o + k * 3 + 2] = nz; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return normalizeBase(g);
  }

  /* ---------- Bitki kartları ---------- */
  function cardGeo(w, h, mat4) {
    const g = new THREE.PlaneGeometry(w, h, 1, 1);
    g.translate(0, h / 2, 0);
    g.applyMatrix4(mat4);
    return g;
  }
  // Dönüşüm matrisi: kart boyutu PlaneGeometry'de zaten w×h olduğundan ölçek 1'dir
  function makeMat4(yaw, tiltX, w, h, ox, oz) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, yaw, 0, 'YXZ'));
    m.compose(new THREE.Vector3(ox || 0, 0, oz || 0), q, new THREE.Vector3(1, 1, 1));
    return m;
  }

  // Eğrelti: merkezden dışa yayılan yaprak kartları
  function buildFern(nF, L, seed, tilt) {
    const rnd = U.rng(seed);
    const list = [];
    const fw = L * 0.5;   // 64×128 doku oranı
    for (let i = 0; i < nF; i++) {
      const yaw = (i / nF) * Math.PI * 2 + (rnd() - 0.5) * 0.5;
      const tl = tilt + (rnd() - 0.5) * 0.22;
      const sc = 0.82 + rnd() * 0.34;
      const m = makeMat4(yaw, tl, fw * sc, L * sc, 0, 0);
      list.push(cardGeo(fw * sc, L * sc, m));
    }
    return normalizeBase(mergeGeos(list));
  }

  // Çalı / fidan: çapraz dik kartlar (hafif dışa eğimli)
  function buildCards(nCards, W, H, seed, lean) {
    const rnd = U.rng(seed);
    const list = [];
    for (let i = 0; i < nCards; i++) {
      const yaw = (i / nCards) * Math.PI + (rnd() - 0.5) * 0.35;
      const cd = 0.2 + rnd() * 0.3;
      const tl = cd * lean;
      const wq = W * (0.86 + rnd() * 0.2), hq = H * (0.9 + rnd() * 0.16);
      const m = makeMat4(yaw, tl, wq, hq, 0, 0);
      list.push(cardGeo(wq, hq, m));
    }
    return normalizeBase(mergeGeos(list));
  }

  // Kuru dallar: yerde yayılan ince budaklar
  function buildBranch(limbs, spread, seed) {
    const rnd = U.rng(seed);
    const list = [];
    for (let i = 0; i < limbs; i++) {
      const a = (i / limbs) * Math.PI * 2 + (rnd() - 0.5) * 0.8;
      const len = spread * (0.5 + rnd() * 0.5);
      const up = 0.05 + rnd() * 0.28;
      const r0 = 0.03 + rnd() * 0.014;
      const g = new THREE.CylinderGeometry(r0 * 0.35, r0, len, 4, 1, true);
      g.translate(0, len / 2, 0);
      // +Y eksenini +Z'ye çevir (hafif yukarı eğimli), sonra a açısıyla döndür:
      // yön v = (sin a, sin up, cos a)
      g.rotateX(Math.PI / 2 - up);
      g.rotateY(a);
      const rad = 0.12 + rnd() * 0.22;
      const dx = Math.sin(a), dz = Math.cos(a);
      g.translate(dx * rad, 0.02, dz * rad);
      list.push(g);
      // çatal: birincil dalın orta noktasından ayrılan ince dal
      if (rnd() > 0.25) {
        const l2 = len * (0.35 + rnd() * 0.3), a2 = a + (rnd() > 0.5 ? 0.5 : -0.5) + (rnd() - 0.5) * 0.4;
        const g2 = new THREE.CylinderGeometry(0.006, r0 * 0.5, l2, 4, 1, true);
        g2.translate(0, l2 / 2, 0);
        g2.rotateX(Math.PI / 2 - up - 0.15);
        g2.rotateY(a2);
        const t2 = len * 0.5;
        g2.translate(dx * (rad + t2 * Math.cos(up)), 0.02 + t2 * Math.sin(up), dz * (rad + t2 * Math.cos(up)));
        list.push(g2);
      }
    }
    return normalizeBase(mergeGeos(list));
  }

  /* ================= Yeni nesil çevre varlıkları ================= */

  function colorize(geo, fn) {
    const pos = geo.attributes.position;
    const arr = new Float32Array(pos.count * 3), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      fn(c, i, pos.getX(i), pos.getY(i), pos.getZ(i));
      arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return geo;
  }

  // Renk öznitelikli parçaları tek BufferGeometry'de birleştirir (tek malzeme → tek çizim çağrısı)
  function mergeColored(parts) {
    let total = 0;
    const list = [];
    for (let i = 0; i < parts.length; i++) {
      const ng = parts[i].index ? parts[i].toNonIndexed() : parts[i];
      if (!ng.attributes.normal) ng.computeVertexNormals();
      list.push(ng);
      total += ng.attributes.position.count;
    }
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
    let o = 0;
    for (let i = 0; i < list.length; i++) {
      const g = list[i], n = g.attributes.position.count;
      pos.set(g.attributes.position.array, o * 3);
      if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
      if (g.attributes.color) col.set(g.attributes.color.array, o * 3);
      else for (let k = 0; k < n * 3; k++) col[o * 3 + k] = 1;
      o += n;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return out;
  }

  /* ---------- Sıcak hava balonu (zarf + halat + sepet tek geometri, tek doku atlası) ---------- */
  function makeBalloonTexture(cols, band, seed) {
    const W = 256, H = 256, c = makeCanvas(W, H), x = c.getContext('2d');
    const rnd = U.rng(seed);
    const bodyH = Math.round(H * 0.68);       // zarf bölgesi: v 0.32..1
    const n = 8, sw = W / n;
    for (let i = 0; i < n; i++) {
      x.fillStyle = cols[i % cols.length];
      x.fillRect(i * sw, 0, sw + 1, bodyH);
    }
    for (let i = 0; i <= n; i++) {
      x.fillStyle = 'rgba(0,0,0,0.16)';
      x.fillRect(i * sw - 1, 0, 2.5, bodyH);
    }
    // yatay zikzak bant
    const by = bodyH * 0.55, bh = bodyH * 0.09;
    x.fillStyle = band;
    x.beginPath();
    for (let px = 0; px <= W; px += 8) {
      const py = by + (((px / 8) | 0) % 2 === 0 ? 0 : bh * 0.75);
      if (px === 0) x.moveTo(px, py); else x.lineTo(px, py);
    }
    for (let px = W; px >= 0; px -= 8) {
      const py = by + bh + (((px / 8) | 0) % 2 === 0 ? 0 : bh * 0.75);
      x.lineTo(px, py);
    }
    x.closePath(); x.fill();
    // üst aydınlık / alt gölge
    const gTop = x.createLinearGradient(0, 0, 0, bodyH * 0.3);
    gTop.addColorStop(0, 'rgba(255,255,255,0.24)'); gTop.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gTop; x.fillRect(0, 0, W, bodyH * 0.3);
    const gBot = x.createLinearGradient(0, bodyH * 0.68, 0, bodyH);
    gBot.addColorStop(0, 'rgba(0,0,0,0)'); gBot.addColorStop(1, 'rgba(12,8,22,0.58)');
    x.fillStyle = gBot; x.fillRect(0, bodyH * 0.68, W, bodyH * 0.32);
    // ağız gölgesi + halat kuşağı (v ~0.29..0.32)
    x.fillStyle = '#2a1f1c'; x.fillRect(0, bodyH, W, 26);
    x.fillStyle = '#1d1410'; x.fillRect(0, bodyH + 2, W, 6);
    // sepet bölgesi: v 0..0.22 (canvas y 200..256)
    const by0 = Math.round(H * 0.781);
    x.fillStyle = '#8a6238'; x.fillRect(0, by0, W, H - by0);
    const rows = 8, rh = (H - by0) / rows;
    for (let r = 0; r < rows; r++) {
      const yy = by0 + r * rh;
      x.fillStyle = r % 2 ? 'rgba(58,36,18,0.5)' : 'rgba(214,168,104,0.32)';
      x.fillRect(0, yy, W, 2.2);
      for (let k = 0; k < 32; k++) {
        x.fillStyle = 'rgba(40,24,12,' + (0.16 + rnd() * 0.28).toFixed(2) + ')';
        x.fillRect(k * 8 + (r % 2) * 4, yy + 2, 2, rh - 2);
      }
    }
    return canvasTex(c);
  }

  function buildBalloon() {
    // zarf profili (taban → tepe); y aşağıda sepet tabanı 0
    const prof = [[0.0, 3.22], [1.12, 3.30], [1.95, 3.72], [3.10, 4.55], [4.05, 5.55], [4.52, 6.65],
      [4.46, 7.75], [3.95, 8.75], [3.00, 9.75], [1.85, 10.50], [0.85, 10.98], [0.0, 11.15]];
    const v2 = prof.map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    const env = new THREE.LatheGeometry(v2, 14);
    const euv = env.attributes.uv;
    for (let i = 0; i < euv.count; i++) euv.setY(i, 0.32 + euv.getY(i) * 0.68);
    const box = new THREE.BoxGeometry(1.24, 1.12, 1.24);
    box.translate(0, 0.56, 0);
    const buv = box.attributes.uv;
    for (let i = 0; i < buv.count; i++) buv.setXY(i, 0.04 + buv.getX(i) * 0.92, 0.028 + buv.getY(i) * 0.17);
    const parts = [env, box];
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + k * Math.PI / 2;
      const bx = Math.cos(a) * 0.55, bz = Math.sin(a) * 0.55;
      const tx = Math.cos(a) * 1.02, tz = Math.sin(a) * 1.02;
      const dx = tx - bx, dy = 3.36 - 1.08, dz = tz - bz;
      const len = Math.hypot(dx, dy, dz);
      const rope = new THREE.CylinderGeometry(0.035, 0.035, len, 4, 1);
      const ruv = rope.attributes.uv;
      for (let i = 0; i < ruv.count; i++) ruv.setXY(i, 0.5, 0.296);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize());
      rope.applyQuaternion(q);
      rope.translate((bx + tx) / 2, 1.08 + dy / 2, (bz + tz) / 2);
      parts.push(rope);
    }
    return normalizeBase(mergeGeos(parts));
  }

  /* ---------- Ahşap çit ---------- */
  function makeWoodTexture(seed) {
    const W = 64, H = 128, c = makeCanvas(W, H), x = c.getContext('2d');
    const rnd = U.rng(seed);
    x.fillStyle = '#7b5c3c'; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 90; i++) {
      const px = rnd() * W, w = 1 + rnd() * 2.2, k = rnd();
      x.fillStyle = k < 0.5 ? 'rgba(52,36,22,' + (0.10 + rnd() * 0.25).toFixed(2) + ')' : 'rgba(202,170,122,' + (0.08 + rnd() * 0.16).toFixed(2) + ')';
      x.fillRect(px, rnd() * H * 0.2, w, H * (0.5 + rnd() * 0.5));
    }
    for (let i = 0; i < 5; i++) {
      x.strokeStyle = 'rgba(44,30,18,0.42)'; x.lineWidth = 1.2;
      x.beginPath(); x.ellipse(rnd() * W, 14 + rnd() * (H - 28), 3 + rnd() * 3, 5 + rnd() * 5, 0, 0, Math.PI * 2); x.stroke();
    }
    return canvasTex(c);
  }

  function buildFence() {
    const parts = [];
    function post(x) { const g = new THREE.BoxGeometry(0.16, 1.52, 0.16); g.translate(x, 0.76, 0); parts.push(g); }
    post(-1.2); post(1.2);
    for (const y of [0.42, 0.86, 1.30]) {
      const r = new THREE.BoxGeometry(2.56, 0.13, 0.055);
      r.translate(0, y, 0.085); parts.push(r);
    }
    // arka destek çaprazı
    const br = new THREE.BoxGeometry(2.2, 0.09, 0.05);
    br.rotateZ(0.36); br.translate(0, 0.62, -0.085); parts.push(br);
    return normalizeBase(mergeGeos(parts));
  }

  /* ---------- Bayrak (direk + dalgalı kumaş, tek atlas) ---------- */
  function makeFlagTexture(kind) {
    const W = 256, H = 128, c = makeCanvas(W, H), x = c.getContext('2d');
    const CW = Math.round(W * 0.74);
    if (kind === 1) {
      x.fillStyle = '#f26a1b'; x.fillRect(0, 0, CW, H);
      x.fillStyle = '#ffffff';
      x.beginPath(); x.moveTo(CW * 0.30, 0); x.lineTo(CW * 0.52, 0); x.lineTo(CW * 0.24, H); x.lineTo(CW * 0.02, H); x.closePath(); x.fill();
      x.fillStyle = '#14213d';
      x.beginPath(); x.moveTo(CW * 0.64, 0); x.lineTo(CW * 0.82, 0); x.lineTo(CW * 0.54, H); x.lineTo(CW * 0.36, H); x.closePath(); x.fill();
      x.fillStyle = '#14213d'; x.fillRect(0, H * 0.76, CW, H * 0.24);
      x.fillStyle = '#ffffff'; x.font = 'bold 23px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('NITRO', CW * 0.5, H * 0.885);
    } else {
      const cols = 8, rows = 4, cw = CW / cols, ch = H / rows;
      for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
        x.fillStyle = ((r + q) % 2 === 0) ? '#f4f1e8' : '#16181d';
        x.fillRect(q * cw, r * ch, cw + 0.6, ch + 0.6);
      }
      x.fillStyle = '#ff7a1a'; x.fillRect(0, 0, CW, 7); x.fillRect(0, H - 7, CW, 7);
    }
    // kumaş kırışıklıkları
    for (let i = 0; i < 9; i++) {
      const px = (i + 0.5) * CW / 9;
      const gr = x.createLinearGradient(px - 6, 0, px + 6, 0);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(30,18,10,0.20)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = gr; x.fillRect(px - 6, 0, 12, H);
    }
    // direk şeridi
    x.fillStyle = '#a9b2bd'; x.fillRect(CW, 0, W - CW, H);
    const gp = x.createLinearGradient(CW, 0, W, 0);
    gp.addColorStop(0, 'rgba(255,255,255,0.45)'); gp.addColorStop(0.45, 'rgba(255,255,255,0)'); gp.addColorStop(1, 'rgba(0,0,0,0.42)');
    x.fillStyle = gp; x.fillRect(CW, 0, W - CW, H);
    return canvasTex(c);
  }

  function buildFlag() {
    const parts = [];
    const pole = new THREE.CylinderGeometry(0.055, 0.08, 5.8, 6, 1);
    pole.translate(0, 2.9, 0);
    const puv = pole.attributes.uv;
    for (let i = 0; i < puv.count; i++) puv.setXY(i, 0.86, 0.5);
    parts.push(pole);
    const cloth = new THREE.PlaneGeometry(2.15, 1.2, 10, 3);
    const cpos = cloth.attributes.position, cuv = cloth.attributes.uv;
    for (let i = 0; i < cpos.count; i++) {
      const lx = cpos.getX(i) + 1.075, ly = cpos.getY(i), k = lx / 2.15;
      const wz = Math.sin(lx * 3.0 + ly * 1.2) * 0.17 * k + Math.sin(lx * 6.3 - ly * 0.6) * 0.05 * k;
      const wy = 5.12 + ly - 0.10 * k * k + Math.sin(lx * 2.4) * 0.06 * k;
      cpos.setXYZ(i, 0.055 + lx, wy, wz);
      cuv.setXY(i, 0.015 + cuv.getX(i) * 0.70, 0.04 + cuv.getY(i) * 0.92);
    }
    cloth.computeVertexNormals();
    parts.push(cloth);
    const ball = new THREE.SphereGeometry(0.09, 6, 4); ball.translate(0, 5.86, 0);
    const buv = ball.attributes.uv;
    for (let i = 0; i < buv.count; i++) buv.setXY(i, 0.9, 0.5);
    parts.push(ball);
    return normalizeBase(mergeGeos(parts));
  }

  /* ---------- Viraj oku tabelası ---------- */
  function makeChevronTexture() {
    const W = 256, H = 128, c = makeCanvas(W, H), x = c.getContext('2d');
    const bh = 102;
    x.fillStyle = '#f2c218'; x.fillRect(0, 0, W, bh);
    x.fillStyle = 'rgba(70,50,10,0.16)'; x.fillRect(0, 0, W, 4); x.fillRect(0, bh - 4, W, 4);
    x.strokeStyle = '#c2201c'; x.lineWidth = 6; x.strokeRect(3, 3, W - 6, bh - 6);
    x.fillStyle = '#15161a';
    for (let i = 0; i < 4; i++) {
      const cx = 30 + i * 52;
      x.beginPath();
      x.moveTo(cx, bh * 0.15); x.lineTo(cx + 21, bh * 0.15); x.lineTo(cx + 50, bh * 0.5);
      x.lineTo(cx + 21, bh * 0.85); x.lineTo(cx, bh * 0.85); x.lineTo(cx + 27, bh * 0.5);
      x.closePath(); x.fill();
    }
    x.fillStyle = '#8f98a3'; x.fillRect(0, bh, W, H - bh);
    const g = x.createLinearGradient(0, bh, 0, H);
    g.addColorStop(0, 'rgba(255,255,255,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0.35)');
    x.fillStyle = g; x.fillRect(0, bh, W, H - bh);
    return canvasTex(c);
  }

  function buildChevron() {
    const parts = [];
    const board = new THREE.PlaneGeometry(1.9, 0.66, 1, 1);
    const bpos = board.attributes.position, buv = board.attributes.uv;
    for (let i = 0; i < bpos.count; i++) {
      buv.setXY(i, 0.02 + buv.getX(i) * 0.96, 0.21 + buv.getY(i) * 0.74);
      bpos.setY(i, bpos.getY(i) + 1.16);
    }
    parts.push(board);
    for (const sx of [-0.62, 0.62]) {
      const p = new THREE.CylinderGeometry(0.045, 0.055, 1.12, 5, 1);
      p.translate(sx, 0.56, -0.03);
      const uv = p.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.11);
      parts.push(p);
    }
    const b = new THREE.BoxGeometry(1.92, 0.05, 0.05); b.translate(0, 1.16, -0.03);
    const uv2 = b.attributes.uv;
    for (let i = 0; i < uv2.count; i++) uv2.setXY(i, 0.5, 0.11);
    parts.push(b);
    return normalizeBase(mergeGeos(parts));
  }

  /* ---------- Saman balyası ---------- */
  function makeHayTexture(seed) {
    const W = 256, H = 128, c = makeCanvas(W, H), x = c.getContext('2d');
    const rnd = U.rng(seed);
    x.fillStyle = '#c49a45'; x.fillRect(0, 0, W / 2, H);
    for (let i = 0; i < 420; i++) {
      const px = rnd() * (W / 2), py = rnd() * H, len = 8 + rnd() * 26, k = rnd();
      x.strokeStyle = k < 0.4 ? 'rgba(92,64,20,' + (0.25 + rnd() * 0.3).toFixed(2) + ')'
        : (k < 0.8 ? 'rgba(238,208,126,' + (0.25 + rnd() * 0.3).toFixed(2) + ')' : 'rgba(160,120,44,0.5)');
      x.lineWidth = 0.8 + rnd() * 1.3;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + (rnd() - 0.5) * 4, py + len); x.stroke();
    }
    const cx = W * 0.75, cy = H / 2, R = H / 2 - 2;
    x.fillStyle = '#b98f3c'; x.fillRect(W / 2, 0, W / 2, H);
    for (let k = 0; k < 260; k++) {
      const a = rnd() * Math.PI * 2, rr = 6 + rnd() * (R - 6);
      const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
      x.strokeStyle = rnd() < 0.5 ? 'rgba(240,210,128,0.35)' : 'rgba(96,66,22,0.32)';
      x.lineWidth = 1 + rnd() * 1.4;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a + 1.5) * 8, py + Math.sin(a + 1.5) * 8); x.stroke();
    }
    x.strokeStyle = 'rgba(72,48,16,0.55)'; x.lineWidth = 2;
    for (let rr = 10; rr < R; rr += 9) {
      x.beginPath();
      for (let a = 0; a <= Math.PI * 2 + 0.1; a += 0.25) {
        const r2 = rr + Math.sin(a * 3 + rr) * 2.2;
        const px = cx + Math.cos(a) * r2, py = cy + Math.sin(a) * r2;
        if (a === 0) x.moveTo(px, py); else x.lineTo(px, py);
      }
      x.stroke();
    }
    x.fillStyle = 'rgba(30,20,8,0.35)'; x.fillRect(W / 2 - 1, 0, 2, H);
    return canvasTex(c);
  }

  function buildHay(r, len) {
    const g = new THREE.CylinderGeometry(r, r, len, 14, 1, false);
    const nor = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(nor.getY(i)) > 0.9) uv.setXY(i, 0.5 + uv.getX(i) * 0.5, uv.getY(i));
      else uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i));
    }
    g.rotateZ(Math.PI / 2);
    return normalizeBase(g);
  }

  /* ---------- Çadır (çizgili piramit tente + direkler) ---------- */
  function makeTentTexture(c1, c2, seed) {
    const W = 256, H = 256, c = makeCanvas(W, H), x = c.getContext('2d');
    const roofH = Math.round(H * 0.86);   // v 0.14..1
    const stripes = 8, sw = W / stripes;
    for (let i = 0; i < stripes; i++) {
      x.fillStyle = i % 2 === 0 ? c1 : c2;
      x.fillRect(i * sw, 0, sw + 1, roofH);
    }
    for (let i = 0; i <= stripes; i++) {
      x.fillStyle = 'rgba(0,0,0,0.14)'; x.fillRect(i * sw - 1, 0, 2, roofH);
    }
    const g = x.createLinearGradient(0, 0, 0, roofH);
    g.addColorStop(0, 'rgba(255,255,255,0.16)'); g.addColorStop(0.55, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(20,10,20,0.30)');
    x.fillStyle = g; x.fillRect(0, 0, W, roofH);
    const rnd = U.rng(seed);
    for (let i = 0; i < 26; i++) {
      x.fillStyle = 'rgba(30,18,22,' + (0.04 + rnd() * 0.06).toFixed(2) + ')';
      x.fillRect(rnd() * W, rnd() * roofH, 10 + rnd() * 40, 2 + rnd() * 3);
    }
    x.fillStyle = '#8e97a2'; x.fillRect(0, roofH, W, H - roofH);
    const gp = x.createLinearGradient(0, roofH, 0, H);
    gp.addColorStop(0, 'rgba(255,255,255,0.25)'); gp.addColorStop(1, 'rgba(0,0,0,0.4)');
    x.fillStyle = gp; x.fillRect(0, roofH, W, H - roofH);
    return canvasTex(c);
  }

  function buildTent() {
    const parts = [];
    const roof = new THREE.ConeGeometry(3.85, 1.78, 4, 1, true);
    roof.rotateY(Math.PI / 4);
    roof.translate(0, 2.24 + 0.89, 0);
    const ruv = roof.attributes.uv;
    for (let i = 0; i < ruv.count; i++) ruv.setXY(i, ruv.getX(i), 0.14 + ruv.getY(i) * 0.86);
    parts.push(roof);
    const skirt = new THREE.CylinderGeometry(3.86, 3.86, 0.34, 4, 1, true);
    skirt.rotateY(Math.PI / 4);
    skirt.translate(0, 2.24 - 0.17, 0);
    const suv = skirt.attributes.uv;
    for (let i = 0; i < suv.count; i++) suv.setXY(i, suv.getX(i), 0.015 + suv.getY(i) * 0.105);
    parts.push(skirt);
    const cs = 3.85 / Math.SQRT2 - 0.12;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const p = new THREE.CylinderGeometry(0.06, 0.06, 2.26, 5, 1);
      p.translate(sx * cs, 1.13, sz * cs);
      const uv = p.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.3, 0.06);
      parts.push(p);
    }
    const fin = new THREE.CylinderGeometry(0.035, 0.035, 0.6, 4, 1);
    fin.translate(0, 4.32, 0);
    const fuv = fin.attributes.uv;
    for (let i = 0; i < fuv.count; i++) fuv.setXY(i, 0.3, 0.06);
    parts.push(fin);
    return normalizeBase(mergeGeos(parts));
  }

  /* ---------- Ahşap sandık ---------- */
  function makeCrateTexture() {
    const S = 128, c = makeCanvas(S, S), x = c.getContext('2d');
    const rnd = U.rng(919);
    x.fillStyle = '#a9834f'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 5; i++) {
      const y0 = 10 + i * 22;
      x.fillStyle = 'rgba(60,38,16,0.35)'; x.fillRect(8, y0 + 20, S - 16, 2);
      for (let k = 0; k < 14; k++) {
        x.fillStyle = rnd() < 0.5 ? 'rgba(70,46,20,0.22)' : 'rgba(232,204,148,0.22)';
        x.fillRect(10 + rnd() * (S - 40), y0 + rnd() * 18, 14 + rnd() * 26, 1.2);
      }
    }
    x.fillStyle = '#6e4f2c';
    x.fillRect(0, 0, S, 11); x.fillRect(0, S - 11, S, 11); x.fillRect(0, 0, 11, S); x.fillRect(S - 11, 0, 11, S);
    x.save(); x.translate(S / 2, S / 2); x.rotate(Math.PI / 4);
    x.fillStyle = '#7d5a33'; x.fillRect(-S * 0.62, -7, S * 1.24, 14);
    x.strokeStyle = 'rgba(40,24,10,0.45)'; x.lineWidth = 1.5; x.strokeRect(-S * 0.62, -7, S * 1.24, 14);
    x.restore();
    x.fillStyle = '#2e2a26';
    for (const px of [5.5, S - 5.5]) for (const py of [5.5, S - 5.5]) { x.beginPath(); x.arc(px, py, 2.4, 0, Math.PI * 2); x.fill(); }
    const g = x.createLinearGradient(0, 0, S, 0);
    g.addColorStop(0, 'rgba(255,230,180,0.10)'); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.16)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    return canvasTex(c);
  }

  function buildCrate(w, h, d) {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(0, h / 2, 0);
    return normalizeBase(g);
  }

  /* ---------- Kır çiçekleri (alfa kartlar) ---------- */
  function makeFlowerTexture(seed, kind) {
    const S = 128, c = makeCanvas(S, S), x = c.getContext('2d');
    const rnd = U.rng(seed);
    const nStems = kind === 1 ? 9 : 10;
    const sets = kind === 1
      ? [['#fbf7ea', '#f7d84a'], ['#fff3c2', '#f2b33a'], ['#ffd9e6', '#ffe27a'], ['#ffffff', '#ffd23f']]
      : [['#b28cff', '#ffe08a'], ['#7f6bff', '#fff2b0'], ['#ff9f4a', '#ffe27a'], ['#f5f0ff', '#f9d24c']];
    for (let i = 0; i < nStems; i++) {
      const bx = 20 + rnd() * (S - 40), top = 14 + rnd() * (S * 0.46);
      const bend = (rnd() - 0.5) * 24;
      x.strokeStyle = 'rgb(58,104,46)'; x.lineWidth = 2.4; x.lineCap = 'round';
      x.beginPath(); x.moveTo(bx, S - 2); x.quadraticCurveTo(bx + bend * 0.4, (S + top) / 2, bx + bend, top); x.stroke();
      for (let l = 0; l < 2; l++) {
        const t = 0.25 + rnd() * 0.45;
        const lx = bx + bend * t * t, ly = S - 2 + (top - S + 2) * t;
        drawLeaf(x, lx, ly, (l === 0 ? 1 : -1) * (0.5 + rnd() * 0.5), 12 + rnd() * 8, 2.6 + rnd() * 1.6, 'rgb(48,96,40)', 'rgb(118,160,72)', null);
      }
      const pal = sets[(rnd() * sets.length) | 0];
      const fx = bx + bend, fy = top, R = 7 + rnd() * 5.5;
      x.fillStyle = pal[0];
      const petals = 5 + ((rnd() * 2) | 0);
      for (let p = 0; p < petals; p++) {
        const a = (p / petals) * Math.PI * 2 + rnd() * 0.15;
        x.beginPath(); x.ellipse(fx + Math.cos(a) * R * 0.62, fy + Math.sin(a) * R * 0.62, R * 0.48, R * 0.30, a, 0, Math.PI * 2); x.fill();
      }
      x.fillStyle = pal[1]; x.beginPath(); x.arc(fx, fy, R * 0.28, 0, Math.PI * 2); x.fill();
    }
    return canvasTex(c, { aniso: 4 });
  }

  /* ---------- Işık kulesi ---------- */
  function makeLightTowerTexture() {
    const W = 128, H = 128, c = makeCanvas(W, H), x = c.getContext('2d');
    const lh = 94;
    x.fillStyle = '#23262d'; x.fillRect(0, 0, W, lh);
    x.strokeStyle = '#3f454f'; x.lineWidth = 5; x.strokeRect(2.5, 2.5, W - 5, lh - 5);
    for (let r = 0; r < 2; r++) for (let q = 0; q < 6; q++) {
      const lx = 10 + q * 18.6, ly = 12 + r * 38, lw = 14.5, lhgt = 30;
      const g = x.createRadialGradient(lx + lw / 2, ly + lhgt / 2, 1, lx + lw / 2, ly + lhgt / 2, 16);
      g.addColorStop(0, '#fffdf2'); g.addColorStop(0.55, '#ffe7b0'); g.addColorStop(1, '#c99a4a');
      x.fillStyle = g; x.fillRect(lx, ly, lw, lhgt);
      x.strokeStyle = 'rgba(20,18,16,0.55)'; x.lineWidth = 1.5; x.strokeRect(lx, ly, lw, lhgt);
    }
    const gm = x.createLinearGradient(0, lh, 0, H);
    gm.addColorStop(0, '#8c96a3'); gm.addColorStop(0.5, '#6b7480'); gm.addColorStop(1, '#4b525c');
    x.fillStyle = gm; x.fillRect(0, lh, W, H - lh);
    return canvasTex(c);
  }

  function buildLightTower() {
    const parts = [];
    function remap(g, u, v) {
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, u, v);
      return g;
    }
    const pole = new THREE.CylinderGeometry(0.13, 0.30, 15.2, 6, 1); pole.translate(0, 7.6, 0); parts.push(remap(pole, 0.3, 0.06));
    const base = new THREE.CylinderGeometry(0.42, 0.52, 0.5, 6, 1); base.translate(0, 0.25, 0); parts.push(remap(base, 0.3, 0.06));
    const frame = new THREE.BoxGeometry(3.5, 0.18, 0.22); frame.translate(0, 14.5, 0.12); parts.push(remap(frame, 0.3, 0.06));
    const panel = new THREE.BoxGeometry(3.5, 1.12, 0.34); panel.translate(0, 15.25, 0.28);
    const pn = panel.attributes.normal, puv = panel.attributes.uv;
    for (let i = 0; i < puv.count; i++) {
      if (pn.getZ(i) > 0.5) puv.setXY(i, 0.02 + puv.getX(i) * 0.96, 0.27 + puv.getY(i) * 0.70);
      else puv.setXY(i, 0.3, 0.06);
    }
    parts.push(panel);
    const hood = new THREE.BoxGeometry(3.6, 0.08, 0.5); hood.translate(0, 15.86, 0.34); parts.push(remap(hood, 0.3, 0.06));
    return normalizeBase(mergeGeos(parts));
  }

  /* ---------- Servi (Akdeniz servisi): ince, uzun, koyu yeşil ---------- */
  function makeCypressTexture(seed) {
    const W = 64, H = 128, c = makeCanvas(W, H), x = c.getContext('2d');
    const rnd = U.rng(seed);
    x.fillStyle = '#1f3a26'; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) {
      const px = rnd() * W, py = rnd() * H, len = 6 + rnd() * 16, k = rnd();
      const col = k < 0.45 ? 'rgba(14,30,20,' + (0.3 + rnd() * 0.3).toFixed(2) + ')'
        : (k < 0.82 ? 'rgba(58,96,50,' + (0.25 + rnd() * 0.3).toFixed(2) + ')' : 'rgba(104,138,72,' + (0.22 + rnd() * 0.25).toFixed(2) + ')');
      x.strokeStyle = col; x.lineWidth = 1.5 + rnd() * 1.8; x.lineCap = 'round';
      const dx = (rnd() - 0.5) * 5;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + dx, py + len); x.stroke();
      if (px < 8) { x.beginPath(); x.moveTo(px + W, py); x.lineTo(px + W + dx, py + len); x.stroke(); }
      if (px > W - 8) { x.beginPath(); x.moveTo(px - W, py); x.lineTo(px - W + dx, py + len); x.stroke(); }
    }
    return canvasTex(c, { aniso: 2 });
  }

  function buildCypress(h, w, seed) {
    const k = w / 1.72;
    const prof = [[0.0, 0.0], [0.26, 0.0], [0.44, h * 0.07], [0.66, h * 0.19], [0.82, h * 0.34], [0.86, h * 0.50],
      [0.76, h * 0.66], [0.58, h * 0.80], [0.32, h * 0.92], [0.10, h * 0.985], [0.0, h]];
    const v2 = prof.map(function (p) { return new THREE.Vector2(p[0] * k, p[1]); });
    const g = new THREE.LatheGeometry(v2, 18);
    const pos = g.attributes.position;
    const ph = seed * 1.31;
    for (let i = 0; i < pos.count; i++) {
      const x0 = pos.getX(i), y0 = pos.getY(i), z0 = pos.getZ(i);
      const t = y0 / h, th = Math.atan2(z0, x0);
      const d = 1 + 0.10 * Math.sin(th * 3 + ph + t * 6.0) + 0.07 * Math.sin(th * 5 - ph * 1.7 + t * 11.0) + 0.05 * Math.sin(t * 23 + ph);
      const bend = Math.sin(t * 2.2 + ph) * 0.10 * t;
      pos.setXYZ(i, x0 * d + bend, y0, z0 * d + bend * 0.6);
    }
    g.computeVertexNormals();
    return normalizeBase(g);
  }

  /* ---------- Geniş yapraklı ağaç (meşe/çınar): gövdeli, yaprak kütleli ---------- */
  function buildBroadleaf(seed, opt) {
    const parts = [];
    // gövde
    const trunk = new THREE.CylinderGeometry(opt.tw * 0.7, opt.tw, opt.th + 1.0, 6, 1, true);
    trunk.translate(0, (opt.th + 1.0) / 2, 0);
    colorize(trunk, function (c, i, x, y) {
      const k = 0.72 + 0.3 * Math.min(1, y / (opt.th + 1));
      c.setHex(0x5b4531).multiplyScalar(k * (0.9 + hash2(i, 3, seed) * 0.2));
    });
    parts.push(trunk);
    // iki ana dal
    for (let b = 0; b < 2; b++) {
      const a = (b === 0 ? 0.7 : 2.7) + seed * 0.13;
      const len = opt.th * (0.62 + 0.12 * b);
      const br = new THREE.CylinderGeometry(opt.tw * 0.28, opt.tw * 0.5, len, 5, 1, true);
      br.translate(0, len / 2, 0);
      br.rotateZ(0.62 + b * 0.1);
      br.rotateY(a);
      br.translate(0, opt.th * (0.72 + 0.1 * b), 0);
      colorize(br, function (c, i) { c.setHex(0x54402d).multiplyScalar(0.8 + hash2(i, 5, seed + b) * 0.3); });
      parts.push(br);
    }
    // yaprak kütleleri
    const blobCols = [0x28532a, 0x31622d, 0x3b6f30, 0x487d36, 0x234c2a, 0x2d5c31];
    for (let k = 0; k < opt.blobs.length; k++) {
      const b = opt.blobs[k];
      const g = new THREE.IcosahedronGeometry(1, 2);
      const pos = g.attributes.position;
      const ph = seed * 0.7 + k * 1.9;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const d = 1 + 0.17 * Math.sin(x * 3.1 + ph) * Math.cos(z * 2.7 + ph * 1.3)
          + 0.12 * Math.sin(y * 4.2 + x * 2.0 + ph) + 0.07 * Math.sin(z * 6.1 + y * 3.3 + ph);
        pos.setXYZ(i, x * d, y * d * 0.86, z * d);
      }
      g.scale(b[3], b[3], b[3]);
      g.translate(b[0], b[1], b[2]);
      smoothSurface(g,.95);
      colorize(g, function (c, i, x, y) {
        const face = (i / 3) | 0;
        const f = hash2(face, 11, seed + k * 17);
        const idx = Math.min(blobCols.length - 1, (f * blobCols.length) | 0);
        const top = 0.76 + 0.36 * Math.max(0, Math.min(1, (y - (b[1] - b[3])) / (b[3] * 1.7)));
        c.setHex(blobCols[idx]).multiplyScalar((0.8 + f * 0.3) * top * (0.72 + 0.5 * b[4]));
      });
      parts.push(g);
    }
    return normalizeBase(mergeColored(parts));
  }

  /* ---------- Kuru ağaç: budaklı, yapraksız gövde ---------- */
  function buildDeadTree(seed, h) {
    const rnd = U.rng(seed);
    const parts = [];
    function colFn(c, i, x, y) {
      c.setHex(0x7b7064).multiplyScalar(0.72 + hash2(i, 9, seed) * 0.4 + 0.1 * Math.min(1, y / h));
    }
    function limb(x0, y0, z0, dirX, dirY, dirZ, len, r0, r1, sides) {
      const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1, true);
      g.translate(0, len / 2, 0);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dirX, dirY, dirZ).normalize());
      g.applyQuaternion(q);
      g.translate(x0, y0, z0);
      colorize(g, colFn);
      parts.push(g);
    }
    const h1 = h * 0.55, h2 = h * 0.42;
    limb(0, 0, 0, 0.06, 1, 0.03, h1, 0.34, 0.22, 6);
    limb(0.06 * h1, h1, 0.03 * h1, -0.05, 1, 0.04, h2, 0.22, 0.10, 6);
    const nB = 5;
    for (let b = 0; b < nB; b++) {
      const a = (b / nB) * Math.PI * 2 + rnd() * 0.7;
      const by = h * (0.42 + rnd() * 0.36);
      const tilt = 0.55 + rnd() * 0.45;
      const len = h * (0.28 + rnd() * 0.2);
      const dx = Math.cos(a) * Math.sin(tilt), dz = Math.sin(a) * Math.sin(tilt), dy = Math.cos(tilt);
      const x0 = Math.cos(a) * 0.05, z0 = Math.sin(a) * 0.05;
      limb(x0, by, z0, dx, dy, dz, len, 0.12, 0.045, 5);
      const a2 = a + (rnd() > 0.5 ? 0.7 : -0.7);
      const t2 = tilt * 0.8;
      limb(x0 + dx * len * 0.62, by + dy * len * 0.62, z0 + dz * len * 0.62,
        Math.cos(a2) * Math.sin(t2), Math.cos(t2) + 0.4, Math.sin(a2) * Math.sin(t2), len * 0.55, 0.045, 0.018, 4);
    }
    return normalizeBase(mergeColored(parts));
  }

  /* ================= Kayıt / malzemeler ================= */
  let ready = false;
  const mats = {}, geos = {}, info = {}, vmat = {};

  P.windMaterial = function (mat) {
    if (!mat.userData.wind) {
      mat.userData.wind = true;
      mat.onBeforeCompile = shader => {
        shader.uniforms.vegetationTime = NR.vegetationTime;
        shader.uniforms.vegetationWind = NR.vegetationWind;
        shader.vertexShader = 'uniform float vegetationTime, vegetationWind;\n' + shader.vertexShader.replace('#include <begin_vertex>', [
          '#include <begin_vertex>',
          'vec4 vegetationRoot = vec4(0.0,0.0,0.0,1.0);',
          '#ifdef USE_INSTANCING',
          'vegetationRoot = instanceMatrix * vegetationRoot;',
          '#endif',
          'vegetationRoot = modelMatrix * vegetationRoot;',
          'float sway = sin(vegetationTime*1.6+vegetationRoot.x*0.09+vegetationRoot.z*0.12);',
          'transformed.x += sway*(0.015+vegetationWind*0.06)*min(position.y*position.y,8.0);',
          'transformed.z += sway*vegetationWind*0.02*min(position.y*position.y,8.0);'
        ].join('\n'));
      };
      mat.customProgramCacheKey = () => 'vegetation-wind';
    }
  };

  function reg(name, matName, geo) {
    if (/^(fern|bush|sapling|flowers|cypress|broadleaf|flag)/.test(matName)) P.windMaterial(mats[matName]);
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    geos[name] = geo;
    vmat[name] = matName;
    info[name] = {
      mat: matName,
      dims: [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z],
      tris: Math.round((geo.index ? geo.index.count : geo.attributes.position.count) / 3)
    };
  }

  function init() {
    if (ready) return;
    ready = true;

    /* --- Kaya dokuları --- */
    const mr = paintRock('moss', 11), cr = paintRock('cliff', 37);
    mats.rock = new THREE.MeshStandardMaterial({
      map: canvasTex(mr.canvas), normalMap: canvasTex(normalFromField(mr.field, 128, 6.5), { linear: true }),
      normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.95, metalness: 0.0, flatShading: false
    });
    mats.cliff = new THREE.MeshStandardMaterial({
      map: canvasTex(cr.canvas), normalMap: canvasTex(normalFromField(cr.field, 128, 6.0), { linear: true }),
      normalScale: new THREE.Vector2(1.15, 1.15), roughness: 0.96, metalness: 0.0, flatShading: false
    });

    /* --- Ekipman dokuları --- */
    mats.tyre = new THREE.MeshStandardMaterial({ map: makeTyreTexture(), roughness: 0.92, metalness: 0.0 });
    mats.barrel = new THREE.MeshStandardMaterial({ map: makeBarrelTexture(), roughness: 0.58, metalness: 0.32 });
    mats.jersey = new THREE.MeshStandardMaterial({ map: makeConcreteTexture(), roughness: 0.86, metalness: 0.02 });

    /* --- Bitki malzemeleri (alfa testli, çift yüzlü) --- */
    function leafMat(texture) {
      return new THREE.MeshStandardMaterial({
        map: texture, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.9, metalness: 0.0
      });
    }
    mats.fernA = leafMat(makeFrondTexture(5));
    mats.fernB = leafMat(makeFrondTexture(9));
    mats.bushA = leafMat(makeLeafClusterTexture(21, 'A'));
    mats.bushB = leafMat(makeLeafClusterTexture(29, 'B'));
    mats.saplingA = leafMat(makeSprayTexture(51));
    mats.saplingB = leafMat(makeSprayTexture(57));
    mats.branch = new THREE.MeshStandardMaterial({ color: 0x6b5138, roughness: 1.0, metalness: 0.0 });

    /* --- Kayalar (7 varyant) --- */
    const rockDims = [
      [1.20, 0.52, 0.97], [1.63, 0.60, 1.01], [1.58, 0.73, 1.42], [2.08, 1.25, 1.12],
      [2.19, 0.76, 1.54], [1.94, 1.29, 1.52], [1.69, 0.74, 1.20]
    ];
    for (let i = 0; i < 7; i++) reg('rockmoss_' + (i + 1), 'rock', buildRock(rockDims[i], 3 + i * 7, 4));

    /* --- Kaya çıkıntıları (2 varyant, çok loblu) --- */
    const ca = mergeGeos([
      buildPeak(2.9, 3.45, 2.7, 3, 10, 6),
      xf(buildPeak(1.9, 2.45, 2.0, 7, 9, 5), 1.35, 0, 0.45, 0.7),
      xf(buildPeak(2.1, 2.0, 2.2, 11, 9, 5), -1.4, 0, -0.35, 2.1)
    ]);
    reg('cliff_a', 'cliff', normalizeBase(ca));
    const cb = mergeGeos([
      buildPeak(1.9, 2.45, 1.8, 17, 9, 6),
      xf(buildPeak(1.5, 1.6, 1.5, 23, 8, 4), 0.8, 0, 0.25, 0.5)
    ]);
    reg('cliff_b', 'cliff', normalizeBase(cb));

    /* --- Ekipmanlar --- */
    reg('jersey', 'jersey', buildJersey());
    reg('tyre', 'tyre', buildTyre());
    reg('barrel', 'barrel', buildBarrel());

    /* --- Eğreltiler --- */
    reg('fern_1', 'fernA', buildFern(7, 0.68, 101, 1.02));
    reg('fern_2', 'fernB', buildFern(6, 0.62, 202, 1.00));
    reg('fern_3', 'fernA', buildFern(6, 0.48, 303, 1.08));
    reg('fern_4', 'fernB', buildFern(8, 0.44, 404, 1.12));

    /* --- Çalılar --- */
    reg('bush_1', 'bushA', buildCards(4, 1.25, 1.62, 111, 0.14));
    reg('bush_2', 'bushB', buildCards(4, 1.08, 1.45, 222, 0.16));
    reg('bush_3', 'bushA', buildCards(5, 1.72, 1.30, 333, 0.2));
    reg('bush_4', 'bushB', buildCards(3, 1.05, 1.22, 444, 0.14));

    /* --- Fidanlar --- */
    reg('sapling_1', 'saplingA', buildCards(4, 0.93, 1.86, 555, 0.08));
    reg('sapling_2', 'saplingB', buildCards(4, 0.98, 1.96, 666, 0.1));
    reg('sapling_3', 'saplingA', buildCards(3, 0.88, 1.76, 777, 0.09));
    reg('sapling_4', 'saplingB', buildCards(4, 0.84, 1.66, 888, 0.12));

    /* --- Kuru dallar --- */
    reg('branch_1', 'branch', buildBranch(4, 0.95, 31));
    reg('branch_2', 'branch', buildBranch(5, 1.1, 47));
    reg('branch_3', 'branch', buildBranch(6, 1.35, 63));

    /* ================= Yeni nesil çevre varlıkları ================= */
    /* --- Ahşap, saman, çadır, tabela, bayrak, ışık kulesi --- */
    mats.wood = new THREE.MeshStandardMaterial({ map: makeWoodTexture(71), roughness: 0.95, metalness: 0.0 });
    mats.crate = new THREE.MeshStandardMaterial({ map: makeCrateTexture(), roughness: 0.9, metalness: 0.0 });
    mats.hayA = new THREE.MeshStandardMaterial({ map: makeHayTexture(15), roughness: 1.0, metalness: 0.0 });
    mats.hayB = new THREE.MeshStandardMaterial({ map: makeHayTexture(29), roughness: 1.0, metalness: 0.0 });
    mats.tentA = new THREE.MeshStandardMaterial({ map: makeTentTexture('#e4572e', '#f6efe2', 31), roughness: 0.86, metalness: 0.0, side: THREE.DoubleSide });
    mats.tentB = new THREE.MeshStandardMaterial({ map: makeTentTexture('#2a7fb8', '#f2f4f6', 37), roughness: 0.86, metalness: 0.0, side: THREE.DoubleSide });
    mats.chevron = new THREE.MeshStandardMaterial({ map: makeChevronTexture(), roughness: 0.7, metalness: 0.1, side: THREE.DoubleSide });
    mats.flagA = new THREE.MeshStandardMaterial({ map: makeFlagTexture(1), roughness: 0.86, metalness: 0.0, side: THREE.DoubleSide });
    mats.flagB = new THREE.MeshStandardMaterial({ map: makeFlagTexture(2), roughness: 0.86, metalness: 0.0, side: THREE.DoubleSide });
    const ltTex = makeLightTowerTexture();
    mats.lighttower = new THREE.MeshStandardMaterial({
      map: ltTex, roughness: 0.55, metalness: 0.3, emissive: 0xffe2b5, emissiveMap: ltTex, emissiveIntensity: 0.34
    });
    const balDefs = [
      { cols: ['#d93a2e', '#f6ead6', '#f0a127', '#f6ead6'], band: '#3b2456', seed: 11 },
      { cols: ['#1f6fbf', '#e9f4ff', '#20b7c9', '#e9f4ff'], band: '#ffd23f', seed: 23 },
      { cols: ['#7b2fbf', '#ff7a2f', '#f7d24a', '#ff7a2f'], band: '#2c1845', seed: 35 },
      { cols: ['#1f9d6b', '#f2f0d8', '#ffcf33', '#f2f0d8'], band: '#b4283a', seed: 47 }
    ];
    for (let i = 0; i < 4; i++) {
      mats['balloon' + 'ABCD'[i]] = new THREE.MeshStandardMaterial({
        map: makeBalloonTexture(balDefs[i].cols, balDefs[i].band, balDefs[i].seed), roughness: 0.72, metalness: 0.0
      });
    }
    mats.flowersA = leafMat(makeFlowerTexture(17, 1));
    mats.flowersB = leafMat(makeFlowerTexture(29, 2));

    /* --- Yeni ağaç türleri --- */
    mats.cypress = new THREE.MeshStandardMaterial({ map: makeCypressTexture(3), roughness: 0.95, metalness: 0.0, flatShading: true });
    mats.broadleaf = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.0, flatShading: true });
    mats.deadwood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1.0, metalness: 0.0, flatShading: true });

    // Balonlar
    const balloonGeo = buildBalloon();
    reg('balloon_1', 'balloonA', balloonGeo); reg('balloon_2', 'balloonB', balloonGeo);
    reg('balloon_3', 'balloonC', balloonGeo); reg('balloon_4', 'balloonD', balloonGeo);
    // Çit, tabela, bayrak, ışık kulesi
    reg('fence', 'wood', buildFence());
    reg('chevron', 'chevron', buildChevron());
    const flagGeo = buildFlag();
    reg('flag_1', 'flagA', flagGeo); reg('flag_2', 'flagB', flagGeo);
    reg('lighttower_1', 'lighttower', buildLightTower());
    // Saman balyaları
    reg('haybale_1', 'hayA', buildHay(0.66, 1.3));
    reg('haybale_2', 'hayB', buildHay(0.58, 1.12));
    // Çadırlar
    const tentGeo = buildTent();
    reg('tent_1', 'tentA', tentGeo); reg('tent_2', 'tentB', tentGeo);
    // Sandıklar
    reg('crate_1', 'crate', buildCrate(0.94, 0.86, 0.94));
    reg('crate_2', 'crate', buildCrate(1.26, 0.72, 0.86));
    // Kır çiçekleri
    reg('flowers_1', 'flowersA', buildCards(3, 0.72, 0.50, 401, 0.2));
    reg('flowers_2', 'flowersB', buildCards(3, 0.68, 0.52, 402, 0.22));
    // Servi (3 boy)
    reg('cypress_1', 'cypress', buildCypress(8.6, 1.72, 11));
    reg('cypress_2', 'cypress', buildCypress(9.8, 1.86, 23));
    reg('cypress_3', 'cypress', buildCypress(7.2, 1.66, 37));
    // Geniş yapraklı ağaçlar (3 varyant)
    reg('broadleaf_1', 'broadleaf', buildBroadleaf(11, {
      th: 3.0, tw: 0.36, blobs: [[0, 4.9, 0, 2.35, 0.95], [1.55, 4.35, 0.55, 1.65, 0.8], [-1.45, 4.5, -0.75, 1.7, 0.85],
        [0.25, 6.0, -0.25, 1.6, 1.0], [-0.3, 4.2, 1.5, 1.5, 0.75], [0.6, 4.0, -1.5, 1.35, 0.72]]
    }));
    reg('broadleaf_2', 'broadleaf', buildBroadleaf(47, {
      th: 3.6, tw: 0.40, blobs: [[0, 5.7, 0, 2.2, 1.0], [1.25, 5.0, 0.4, 1.65, 0.82], [-1.2, 5.2, -0.5, 1.7, 0.88],
        [0.35, 6.9, 0.1, 1.65, 1.0], [-0.25, 4.5, 1.25, 1.5, 0.76], [0.3, 8.0, -0.2, 1.15, 1.05]]
    }));
    reg('broadleaf_3', 'broadleaf', buildBroadleaf(83, {
      th: 2.6, tw: 0.38, blobs: [[0, 4.6, 0, 2.5, 0.92], [2.2, 4.3, 0.3, 1.7, 0.82], [-2.1, 4.4, -0.4, 1.75, 0.86],
        [0.4, 5.8, 0.5, 1.55, 1.0], [-0.6, 4.1, 1.9, 1.45, 0.76], [0.5, 4.2, -2.0, 1.4, 0.7]]
    }));
    // Kuru ağaçlar (2 varyant)
    reg('deadtree_1', 'deadwood', buildDeadTree(5, 5.6));
    reg('deadtree_2', 'deadwood', buildDeadTree(19, 4.6));
  }

  P.available = function () { init(); return true; };
  P.variantInfo = function (name) { init(); return info[name] || null; };
  P.variantMaterial = function (name) { init(); return vmat[name] || null; };
  P.variant = function (name) { init(); return geos[name] || null; };
  P.material = function (matName) { init(); return mats[matName] || null; };
  P.variantNames = function () { init(); return Object.keys(geos); };
})();
