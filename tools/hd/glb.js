/* NİTRO ROTASI — HD model üretici: glTF 2.0 ikili (.glb) yazıcı */
'use strict';
const fs = require('fs');
const path = require('path');

/* Malzeme kütüphanesi: renkler köşe renginden (COLOR_0) gelir */
const MATS = {
  stone:    { metallicFactor: 0.0, roughnessFactor: 0.95 },
  concrete: { metallicFactor: 0.0, roughnessFactor: 0.88 },
  bark:     { metallicFactor: 0.0, roughnessFactor: 0.96 },
  wood:     { metallicFactor: 0.0, roughnessFactor: 0.82 },
  paint:    { metallicFactor: 0.0, roughnessFactor: 0.72 },
  roof:     { metallicFactor: 0.0, roughnessFactor: 0.78 },
  metal:    { metallicFactor: 0.88, roughnessFactor: 0.34 },
  glass:    { metallicFactor: 0.15, roughnessFactor: 0.05, baseColorFactor: [0.05, 0.075, 0.09, 1] },
  hay:      { metallicFactor: 0.0, roughnessFactor: 1.0 },
  foliage:  { metallicFactor: 0.0, roughnessFactor: 0.86, doubleSided: true },
  plastic:  { metallicFactor: 0.0, roughnessFactor: 0.55 },
  rubber:   { metallicFactor: 0.0, roughnessFactor: 0.92, baseColorFactor: [0.06, 0.06, 0.065, 1] }
};

function writeGLB(file, model) {
  const parts = [];
  const bufferViews = [], accessors = [], primitives = [], materials = [];
  const matIdx = new Map();
  let offset = 0;

  function addView(buf, target) {
    const pad = (4 - (offset % 4)) % 4;
    if (pad) { parts.push(Buffer.alloc(pad)); offset += pad; }
    const view = { buffer: 0, byteOffset: offset, byteLength: buf.length };
    if (target) view.target = target;
    bufferViews.push(view);
    parts.push(buf); offset += buf.length;
    return bufferViews.length - 1;
  }
  function addAccessor(arr, type, comps, componentType, target, minmax) {
    const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    const view = addView(buf, target);
    const acc = { bufferView: view, componentType: componentType, count: arr.length / comps, type: type };
    if (minmax) { acc.min = minmax[0]; acc.max = minmax[1]; }
    accessors.push(acc);
    return accessors.length - 1;
  }

  for (const [matName, pool] of model.pools) {
    if (!pool.idx.length) continue;
    if (!matIdx.has(matName)) {
      const def = MATS[matName] || MATS.stone;
      materials.push({
        name: matName,
        pbrMetallicRoughness: {
          baseColorFactor: def.baseColorFactor || [1, 1, 1, 1],
          metallicFactor: def.metallicFactor,
          roughnessFactor: def.roughnessFactor
        },
        doubleSided: !!def.doubleSided
      });
      matIdx.set(matName, materials.length - 1);
    }
    const pos = new Float32Array(pool.pos), nor = new Float32Array(pool.nor),
      uv = new Float32Array(pool.uv), col = new Float32Array(pool.col);
    const idx = new Uint32Array(pool.idx);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const v = pos[i + k];
        if (v < min[k]) min[k] = v;
        if (v > max[k]) max[k] = v;
      }
    }
    const pAcc = addAccessor(pos, 'VEC3', 3, 5126, 34962, [min, max]);
    const nAcc = addAccessor(nor, 'VEC3', 3, 5126, 34962);
    const uAcc = addAccessor(uv, 'VEC2', 2, 5126, 34962);
    const cAcc = addAccessor(col, 'VEC3', 3, 5126, 34962);
    const iAcc = addAccessor(idx, 'SCALAR', 1, 5125, 34963);
    primitives.push({
      attributes: { POSITION: pAcc, NORMAL: nAcc, TEXCOORD_0: uAcc, COLOR_0: cAcc },
      indices: iAcc, material: matIdx.get(matName), mode: 4
    });
  }

  const bin = Buffer.concat(parts);
  const json = {
    asset: { version: '2.0', generator: 'NITRO ROTASI HD model generator' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: model.name, mesh: 0 }],
    meshes: [{ name: model.name, primitives: primitives }],
    materials: materials,
    accessors: accessors,
    bufferViews: bufferViews,
    buffers: [{ byteLength: bin.length }]
  };
  let jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
  const jpad = (4 - (jsonBuf.length % 4)) % 4;
  if (jpad) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jpad, 0x20)]);
  const bpad = (4 - (bin.length % 4)) % 4;
  const binBuf = bpad ? Buffer.concat([bin, Buffer.alloc(bpad, 0)]) : bin;
  const total = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546C67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(total, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(jsonBuf.length, 0); jh.writeUInt32LE(0x4E4F534A, 4);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(binBuf.length, 0); bh.writeUInt32LE(0x004E4942, 4);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([head, jh, jsonBuf, bh, binBuf]));
  let tris = 0, verts = 0;
  for (const [name, pool] of model.pools) { tris += pool.tris; verts += pool.pos.length / 3; }
  return { tris: tris, verts: verts, bytes: total, mats: materials.length };
}

module.exports = { writeGLB, MATS };
