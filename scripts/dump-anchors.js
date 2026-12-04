/* dump rig anchors: find camera/eye-ish nodes in the knife pack, with rest world position + anim channel ranges */
const fs = require('fs');
function gltfJson(p) {
  const b = fs.readFileSync(p);
  let off = 12, len = b.readUInt32LE(off), type = b.readUInt32LE(off + 4);
  while (type !== 0x4E4F534A) { off += 8 + len; len = b.readUInt32LE(off); type = b.readUInt32LE(off + 4); }
  return JSON.parse(b.slice(off + 8, off + 8 + len).toString('utf8'));
}
const J = gltfJson(process.argv[2] || 'build_assets/knife_pack.glb');
console.log('== all node names ==');
console.log(J.nodes.map((n, i) => i + ':' + n.name).join('\n'));
const byName = {};
J.nodes.forEach((n, i) => byName[n.name] = i);
function restWorld(idx) {
  const chain = [];
  let cur = idx;
  while (cur !== undefined) { chain.push(cur); cur = J.nodes[cur].parent !== undefined ? J.nodes[cur].parent : (J.nodes.findIndex(n => (n.children || []).includes(cur)) >= 0 ? J.nodes.findIndex(n => (n.children || []).includes(cur)) : undefined); if (chain.length > 40) break; }
  chain.reverse();
  const m = new Array(16).fill(0); m[0] = m[5] = m[10] = m[15] = 1;
  const mul = (a, b) => { const o = new Array(16).fill(0); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) o[r * 4 + c] += a[r * 4 + k] * b[k * 4 + c]; return o; };
  const trs = n => { let x = n.matrix; if (x) return x.slice(); const q = n.rotation || [0, 0, 0, 1], t = n.translation || [0, 0, 0], sc = n.scale || [1, 1, 1];
    const [xx, yy, zz, ww] = q, x2 = xx + xx, y2 = yy + yy, z2 = zz + zz;
    const xx2 = xx * x2, yy2 = yy * y2, zz2 = zz * z2, xy2 = xx * y2, xz2 = xx * z2, yz2 = yy * z2, wx2 = ww * x2, wy2 = ww * y2, wz2 = ww * z2;
    return [ (1 - (yy2 + zz2)) * sc[0], (xy2 + wz2) * sc[0], (xz2 - wy2) * sc[0], 0,
             (xy2 - wz2) * sc[1], (1 - (xx2 + zz2)) * sc[1], (yz2 + wx2) * sc[1], 0,
             (xz2 + wy2) * sc[2], (yz2 - wx2) * sc[2], (1 - (xx2 + yy2)) * sc[2], 0,
             t[0], t[1], t[2], 1 ]; };
  let cur_m = m;
  for (const id of chain) cur_m = mul(cur_m, trs(J.nodes[id]));
  return { pos: [cur_m[12], cur_m[13], cur_m[14]], chain };
}
for (const n of J.nodes) {
  if (/cam|eye|head/i.test(n.name || '')) {
    const w = restWorld(J.nodes.indexOf(n));
    console.log('\nanchor:', n.name, 'rest world pos', w.pos.map(v => v.toFixed(3)).join(', '), 'chain', w.chain.join('>'));
  }
}
console.log('\n== animation channels (per target node: path count + accessor ranges) ==');
const acc = i => J.accessors[i];
const seen = {};
for (const c of (J.animations[0] ? J.animations[0].channels : [])) {
  const t = J.nodes[c.target.node] ? J.nodes[c.target.node].name : '#' + c.target.node;
  if (!/cam|eye|head|root_01|Object_4|Object_6|Object_7/i.test(t)) continue;
  const s = J.animations[0].samplers[c.sampler], a = acc(s.input);
  const o = acc(s.output);
  const key = t + '.' + c.target.path;
  if (seen[key]) { seen[key]++; continue; } seen[key] = 1;
  let rng = '';
  if (o.min && o.componentType !== undefined && c.target.path === 'translation') rng = ' out[' + o.min.map(v => +v.toFixed(2)) + ' .. ' + o.max.map(v => +v.toFixed(2)) + ']';
  console.log(' ', key, 'times', (+a.min[0]).toFixed(2), '..', (+a.max[0]).toFixed(2), rng);
}
