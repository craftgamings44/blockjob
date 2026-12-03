/* replicate the in-game clip-name mapper against the actual GLB clips */
const fs = require('fs'), path = require('path');
function gltfJson(p) {
  const b = fs.readFileSync(p);
  let off = 12, len = b.readUInt32LE(off), type = b.readUInt32LE(off + 4);
  while (type !== 0x4E4F534A) { off += 8 + len; len = b.readUInt32LE(off); type = b.readUInt32LE(off + 4); }
  return JSON.parse(b.slice(off + 8, off + 8 + len).toString('utf8'));
}
function mapName(nm) { // same order as game line ~4507
  if (/dry/.test(nm) && /shoot|shot|fire/.test(nm)) return 'Dry';
  if (/after/.test(nm)) return 'After';
  if (/reload/.test(nm) && /empty|full/.test(nm)) return 'Reload_Empty';
  if (/reload/.test(nm)) return 'Reload';
  if (/shoot|shot|fire/.test(nm)) return 'Fire';
  if (/inspect|pose/.test(nm)) return null;
  if (/idle/.test(nm)) return 'Idle';
  if (/draw|show|takeout|equip|pullout/.test(nm)) return 'Draw';
  if (/holster|hide|putaway|lower/.test(nm)) return 'Holster';
  if (/walk|run/.test(nm)) return 'Walk';
  return null;
}
for (const f of ['rpg_pack.glb', 'shotgun_pack.glb', 'mp7_pack.glb']) {
  const j = gltfJson(path.join('build_assets', f));
  console.log('== ' + f);
  const got = {};
  for (const a of j.animations) { const st = mapName(a.name.toLowerCase()); console.log('  ' + a.name + '  ->  ' + (st || 'SKIPPED')); if (st) got[st] = a.name; }
  const need = ['Idle', 'Fire', 'Reload'];
  const missing = need.filter(k => !got[k] && !j.animations.length);
  console.log('  states:', Object.keys(got).join(','));
  if (missing) console.log('  MISSING REQUIRED:', missing.join(','));
}
