/* NİTRO ROTASI — yüksek poligonlu dünya modelleri üreticisi
   Kullanım:  node tools/gen-hd-models.js
   Çıktı:     assets/models/world/*.glb  (glTF 2.0 ikili, köşe renkli, pürüzsüz normalli)
   Harici bağımlılık yoktur; geometri ve renkler bu betikte üretilir. */
'use strict';
const path = require('path');
const fs = require('fs');
const { writeGLB } = require('./hd/glb');
const N = require('./hd/models-nature');
const B = require('./hd/models-build');

const OUT = path.join(__dirname, '..', 'assets', 'models', 'world');

const JOBS = [
  /* --- kayalar: açık dünya ve pist kenarı --- */
  ['rock_a', function () { return N.rockModel('rock_a', { w: 2.36, h: 1.22, d: 1.72, seed: 3, level: 3 }); }],
  ['rock_b', function () { return N.rockModel('rock_b', { w: 2.10, h: 1.55, d: 1.90, seed: 17, level: 3 }); }],
  ['rock_c', function () { return N.rockModel('rock_c', { w: 2.72, h: 0.92, d: 2.05, seed: 41, level: 3 }); }],
  ['rock_d', function () { return N.rockModel('rock_d', { w: 2.48, h: 1.40, d: 1.95, seed: 59, level: 4 }); }],
  /* --- kaya çıkıntıları (pist kenarı) --- */
  ['cliff_a', function () {
    return N.cliffModel('cliff_a', 37, [
      { x: 0, y: 0.42, z: 0, w: 3.45, h: 1.45, d: 3.15, seed: 1.4 },
      { x: 0, y: 1.55, z: 0, w: 2.95, h: 3.45, d: 2.75, seed: 0.0 },
      { x: 1.38, y: 1.10, z: 0.46, w: 1.85, h: 2.45, d: 2.0, seed: 2.7 },
      { x: -1.42, y: 1.00, z: -0.36, w: 2.05, h: 2.05, d: 2.2, seed: 5.1 }
    ]);
  }],
  ['cliff_b', function () {
    return N.cliffModel('cliff_b', 71, [
      { x: 0, y: 0.34, z: 0, w: 2.35, h: 1.1, d: 2.25, seed: 2.2 },
      { x: 0, y: 1.05, z: 0, w: 1.95, h: 2.45, d: 1.85, seed: 0.0 },
      { x: 0.82, y: 0.75, z: 0.26, w: 1.5, h: 1.62, d: 1.5, seed: 3.3 }
    ]);
  }],
  /* --- evler (açık dünya kırsalı) --- */
  ['house_a', function () {
    return B.houseModel('house_a', { wall: 0xd9cfb8, wall2: 0xe7ddc8, roof: 0x8a3f2c, roof2: 0x9c4a34, trim: 0x3f5a48, seed: 11 });
  }],
  ['house_b', function () {
    return B.houseModel('house_b', { wall: 0xc7b08a, wall2: 0xd6c19c, roof: 0x5a4a44, roof2: 0x6a5851, trim: 0x6b3a2a, seed: 29, dormer: true, chimney: 2, w: 7.4, d: 5.8 });
  }],
  ['house_c', function () {
    return B.houseModel('house_c', { wall: 0xb9c2c4, wall2: 0xccd4d6, roof: 0x7c3428, roof2: 0x8d4030, trim: 0x2f4560, seed: 53, chimney: 2, wallH: 3.35 });
  }],
  /* --- kırsal eşyalar --- */
  ['haybale', function () { return N.hayModel('haybale', 15); }],
  ['log', function () { return N.logModel('log', 27); }],
  ['fence', function () { return N.fenceModel('fence', 31); }],
  ['bench', function () { return B.benchModel('bench', 43); }],
  ['pole', function () { return B.poleModel('pole', 57); }],
  /* --- çim tutamı --- */
  ['grass_tuft', function () { return N.grassModel('grass_tuft', 71, 112, 0.32, 0.62); }]
];

const rows = [];
let totalBytes = 0, totalTris = 0;
for (const [name, make] of JOBS) {
  const t0 = Date.now();
  const model = make();
  const file = path.join(OUT, name + '.glb');
  const info = writeGLB(file, model);
  totalBytes += info.bytes; totalTris += info.tris;
  rows.push([name, info.tris, info.verts, info.mats, (info.bytes / 1024).toFixed(1) + ' KB', (Date.now() - t0) + ' ms']);
}
const pad = function (s, n) { s = String(s); return s + ' '.repeat(Math.max(0, n - s.length)); };
console.log(pad('model', 14) + pad('üçgen', 9) + pad('köşe', 9) + pad('malzeme', 9) + pad('boyut', 11) + 'süre');
for (const r of rows) console.log(pad(r[0], 14) + pad(r[1], 9) + pad(r[2], 9) + pad(r[3], 9) + pad(r[4], 11) + r[5]);
console.log('-'.repeat(58));
console.log('toplam: ' + rows.length + ' model, ' + totalTris.toLocaleString('tr-TR') + ' üçgen, ' +
  (totalBytes / 1024).toFixed(0) + ' KB  →  ' + OUT);

/* paket listesi: oyun sonradan yeni model eklendiğinde de yükleyebilsin */
fs.writeFileSync(path.join(OUT, 'pack.json'), JSON.stringify({
  version: 1,
  models: rows.map(function (r) { return { name: r[0], tris: r[1], verts: r[2] }; })
}, null, 1) + '\n');
