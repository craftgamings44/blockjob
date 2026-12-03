/* print clip + node names for the prepped weapon packs */
const fs = require('fs'), path = require('path');
function gltfJson(p) {
  const b = fs.readFileSync(p);
  if (b.readUInt32LE(0) !== 0x46546C67) throw new Error('not glb');
  let off = 12, len = b.readUInt32LE(off), type = b.readUInt32LE(off + 4);
  while (off < b.length && type !== 0x4E4F534A) { off += 8 + len; len = b.readUInt32LE(off); type = b.readUInt32LE(off + 4); }
  return JSON.parse(b.slice(off + 8, off + 8 + len).toString('utf8'));
}
const dir = 'build_assets';
for (const f of ['rpg_pack.glb', 'shotgun_pack.glb', 'mp7_pack.glb', 'knife_pack.glb']) {
  const j = gltfJson(path.join(dir, f));
  console.log('==', f, 'clips: ' + (j.animations || []).length);
  for (const a of (j.animations || [])) {
    const ts = a.channels.map(c => c.target.node).filter(x => x !== undefined).length;
    console.log('  ' + a.name, '[' + a.channels.length + 'ch,' + ts + ' nodes]');
  }
  console.log('   nodes:', j.nodes.filter(n => n.name).map(n => n.name).slice(0, 24).join(', '));
}
