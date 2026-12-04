/* FK sampler: compute world positions of key nodes at anim time for the knife pack (or any pack) */
const fs = require('fs');
function gltfJson(p) {
  const b = fs.readFileSync(p);
  let off = 12, len = b.readUInt32LE(off), type = b.readUInt32LE(off + 4);
  while (type !== 0x4E4F534A) { off += 8 + len; len = b.readUInt32LE(off); type = b.readUInt32LE(off + 4); }
  return JSON.parse(b.slice(off + 8, off + 8 + len).toString('utf8'));
}
const J = gltfJson(process.argv[2] || 'build_assets/knife_pack.glb');
const parentOf = i => { const r = J.nodes.findIndex(n => (n.children || []).includes(i)); return r < 0 ? undefined : r; };
function trs(n, t) { // TRS matrix at rest (t unused here; anim handled separately)
  let x = n.matrix; if (x) return x.slice();
  const q = n.rotation || [0, 0, 0, 1], T = n.translation || [0, 0, 0], sc = n.scale || [1, 1, 1];
  const [xx, yy, zz, ww] = q, x2 = xx + xx, y2 = yy + yy, z2 = zz + zz;
  const xx2 = xx * x2, yy2 = yy * y2, zz2 = zz * z2, xy2 = xx * y2, xz2 = xx * z2, yz2 = yy * z2, wx2 = ww * x2, wy2 = ww * y2, wz2 = ww * z2;
  return [(1 - (yy2 + zz2)) * sc[0], (xy2 + wz2) * sc[0], (xz2 - wy2) * sc[0], 0,
          (xy2 - wz2) * sc[1], (1 - (xx2 + zz2)) * sc[1], (yz2 + wx2) * sc[1], 0,
          (xz2 + wy2) * sc[2], (yz2 - wx2) * sc[2], (1 - (xx2 + yy2)) * sc[2], 0,
          T[0], T[1], T[2], 1];
}
const mul = (a, b) => { const o = new Array(16).fill(0); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) o[r * 4 + c] += a[r * 4 + k] * b[k * 4 + c]; return o; };
function quatSlerp(a, b, t) { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; let bb = b; if (d < 0) { d = -d; bb = b.map(v => -v); } if (d > .9995) return a.map((v, i) => v + t * (bb[i] - v));
  const th = Math.acos(d), s = Math.sin(th); const w0 = Math.sin((1 - t) * th) / s, w1 = Math.sin(t * th) / s;
  return a.map((v, i) => v * w0 + bb[i] * w1); }
const trsAt = (n, ti, anim) => { let x = n.matrix; if (x) return x.slice();
  const T = n.translation || [0, 0, 0], q = n.rotation || [0, 0, 0, 1], sc = n.scale || [1, 1, 1];
  if (anim) for (const c of anim.channels) {
    if (c.target.node !== J.nodes.indexOf(n)) continue;
    const sm = anim.samplers[c.sampler], tin = accArr(sm.input, 'f32'), tout = accArr(sm.output, c.target.path === 'rotation' ? 'f32' : 'f32');
    let i = 0; while (i < tin.length - 1 && tin[i + 1] < ti) i++;
    const t0 = tin[i], t1 = tin[Math.min(i + 1, tin.length - 1)];
    const f = t1 > t0 ? clamp((ti - t0) / (t1 - t0), 0, 1) : 0;
    if (c.target.path === 'translation') { const a = readVec(sm.output, i, 3), b = readVec(sm.output, Math.min(i + 1, tin.length - 1), 3); T[0] = a[0] + (b[0] - a[0]) * f; T[1] = a[1] + (b[1] - a[1]) * f; T[2] = a[2] + (b[2] - a[2]) * f; }
    else if (c.target.path === 'rotation') { const a = readVec(sm.output, i, 4), b = readVec(sm.output, Math.min(i + 1, tin.length - 1), 4); const s = quatSlerp(a, b, f); q[0] = s[0]; q[1] = s[1]; q[2] = s[2]; q[3] = s[3]; }
    else if (c.target.path === 'scale') { const a = readVec(sm.output, i, 3), b = readVec(sm.output, Math.min(i + 1, tin.length - 1), 3); sc[0] = a[0] + (b[0] - a[0]) * f; sc[1] = a[1] + (b[1] - a[1]) * f; sc[2] = a[2] + (b[2] - a[2]) * f; }
  }
  return trs({ translation: T, rotation: q, scale: sc });
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let BIN = null;
{ const b = fs.readFileSync(process.argv[2] || 'build_assets/knife_pack.glb'); let off = 12, len = b.readUInt32LE(off), type = b.readUInt32LE(off + 4);
  while (type !== 0x004E4942) { off += 8 + len; len = b.readUInt32LE(off); type = b.readUInt32LE(off + 4); }
  BIN = b.slice(off + 8 + 0, off + 8 + len); }
const compType = { 5120: 'i8', 5121: 'u8', 5122: 'i16', 5123: 'u16', 5125: 'u32', 5126: 'f32' }[undefined] || null;
const N = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
function accBytes(ai) { const a = J.accessors[ai], bv = J.bufferViews[a.bufferView]; const stride = bv.byteStride || (N[a.componentType].BYTES_PER_ELEMENT * ({ SCALAR: 1, VEC3: 3, VEC4: 4 })[a.type]);
  return { view: BIN, off: (bv.byteOffset || 0) + (a.byteOffset || 0), stride, count: a.count, comp: N[a.componentType], ncomp: { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type] }; }
function readVec(ai, idx, ncomp) { const A = accBytes(ai); const o = A.off + idx * A.stride; const out = []; for (let k = 0; k < ncomp; k++) out.push(A.comp.call === undefined ? 0 : new A.comp(A.view.buffer.slice(A.view.byteOffset + o, A.view.byteOffset + o + 4).buffer, 0)[0] === undefined ? 0 : new DataView(A.view.buffer).getFloat32(A.view.byteOffset + o + k * 4, true)); return out; }
function accArr(ai) { return null; } // times handled through readVec
const timeAt = ai => { const A = accBytes(ai); const out = []; for (let i = 0; i < A.count; i++) { const o = A.off + i * A.stride; out.push(new DataView(A.view.buffer).getFloat32(A.view.byteOffset + o, true)); } return out; };
const anim = (J.animations || [])[0];
// build per-node channel map
const CH = {};
for (const c of (anim ? anim.channels : [])) (CH[c.target.node] = CH[c.target.node] || {})[c.target.path] = anim.samplers[c.sampler];
function worldAt(idx, ti) {
  const chain = []; let cur = idx;
  while (cur !== undefined) { chain.push(cur); cur = parentOf(cur); if (chain.length > 60) break; }
  chain.reverse(); let m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const id of chain) {
    const n = J.nodes[id], M = { translation: n.translation, rotation: n.rotation, scale: n.scale };
    let T = null;
    if (CH[id]) { // sample channels at ti
      const S = CH[id];
      const trsData = { translation: M.translation || [0, 0, 0], rotation: M.rotation || [0, 0, 0, 1], scale: M.scale || [1, 1, 1] };
      if (S.translation) { const tin = timeAt(S.translation.input); const v = sampleVec(S.translation, tin, ti, 3); trsData.translation = v; }
      if (S.rotation) { const tin = timeAt(S.rotation.input); const v = sampleVec(S.rotation, tin, ti, 4); trsData.rotation = v; }
      if (S.scale) { const tin = timeAt(S.scale.input); const v = sampleVec(S.scale, tin, ti, 3); trsData.scale = v; }
      T = trs(trsData);
    } else T = trs(n);
    m = mul(m, T);
  }
  return [m[12], m[13], m[14]];
}
function sampleVec(sm, tin, ti, nc) {
  let i = 0; while (i < tin.length - 1 && tin[i + 1] < ti) i++;
  const t0 = tin[i], t1 = tin[Math.min(i + 1, tin.length - 1)];
  const f = t1 > t0 ? clamp((ti - t0) / (t1 - t0), 0, 1) : 0;
  const a = readVec(sm.output, i, nc), b = readVec(sm.output, Math.min(i + 1, tin.length - 1), nc);
  if (nc === 4) return quatSlerp(a, b, f);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}
const nameToIdx = {}; J.nodes.forEach((n, i) => nameToIdx[n.name] = i);
const targets = ['root_01', 'L_wrist_04', 'R_wrist_027', 'L_palm_016', 'R_palm_040', 'knife', 'L_arm_02', 'R_arm_025'];
console.log('t=0.00  t=0.70 (mid-idle)  t=4.8 (attack end)   -- world positions');
for (const t of [0, .7, 4.8]) {
  console.log('--- t=' + t);
  for (const nm of targets) { const i = nameToIdx[nm]; if (i === undefined) { console.log(' ', nm, 'MISSING'); continue; }
    const p = worldAt(i, t); console.log(' ', nm, p.map(v => v.toFixed(2)).join(', ')); }
}
