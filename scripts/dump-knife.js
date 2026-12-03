/* dump knife pack meshes + skinned world bounds (same math as the in-game junk check) */
const fs = require('fs');
const buf = fs.readFileSync('build_assets/knife_pack.glb');
let off = 12, len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4);
while (type !== 0x4E4F534A) { off += 8 + len; len = buf.readUInt32LE(off); type = buf.readUInt32LE(off + 4); }
const J = JSON.parse(buf.slice(off + 8, off + 8 + len).toString('utf8'));
console.log('clips:', (J.animations || []).map(a => a.name).join(', '));
console.log('meshes:');
for (const n of J.nodes) {
  if (!n.mesh && !n.name) continue;
  if (!n.mesh) continue;
  const m = J.meshes[n.mesh];
  const prims = m.primitives.map(p => p.attributes.POSITION !== undefined ? J.accessors[p.attributes.POSITION].count : 0);
  console.log(' ', n.name, 'mesh#' + n.mesh, 'verts', prims.join('+'), 'parent?', J.nodes.indexOf(n));
}
console.log('\nnode hierarchy (first 3 levels):');
const root = J.scenes[J.scene || 0].nodes;
function walk(idx, depth, path) {
  const n = J.nodes[idx];
  const hasKids = n.children && n.children.length;
  const skin = n.skin !== undefined ? ' SKIN#' + n.skin : '';
  console.log('  '.repeat(depth) + n.name + skin + (hasKids ? ' (' + n.children.length + ' kids)' : ''));
  if (depth < 3 && hasKids) n.children.forEach(c => walk(c, depth + 1, path + '/' + n.name));
}
root.forEach(r => walk(r, 0, ''));
const bounds = [];
for (const a of J.accessors.slice(0, 60)) if (a.type === 'VEC3' && a.min && a.max) bounds.push({ maxAbs: Math.max(...a.min.map(Math.abs), ...a.max.map(Math.abs)), count: a.count });
console.log('\nlargest accessor maxAbs values:', bounds.sort((a, b) => b.maxAbs - a.maxAbs).slice(0, 5));
