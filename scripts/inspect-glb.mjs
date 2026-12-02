// Inspects every animation clip + rig inside a GLB's JSON chunk (no textures decoded).
// Usage: node scripts/inspect-glb.mjs <file.glb> [file2.glb ...]
import { readFileSync } from 'node:fs';

function parseGlbJson(file) {
  const buf = readFileSync(file);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB (magic)');
  const total = buf.readUInt32LE(8);
  let off = 12;
  let json = null, binLen = 0;
  while (off < Math.min(total, buf.length)) {
    const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4);
    const body = buf.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(body.toString('utf8'));
    else if (type === 0x004e4942) binLen = len;
    off += 8 + len;
  }
  return { json, binLen, total };
}

const args = process.argv.slice(2);
if (!args.length) { console.error('no file given'); process.exit(1); }
for (const file of args) {
  const { json, binLen, total } = parseGlbJson(file);
  const out = {
    file: file.split(/[\\/]/).pop(),
    bytes: total, jsonBytes: total - binLen, binBytes: binLen,
    generator: json.asset && json.asset.generator,
    materials: (json.materials || []).length,
    textures: (json.textures || []).length,
    images: (json.images || []).map(i => i.mimeType || '?'),
    nodes: (json.nodes || []).length,
    nodeNames: (json.nodes || []).map(n => n.name).filter(Boolean),
    meshes: (json.meshes || []).map(m => m.name).filter(Boolean),
    skins: (json.skins || []).length,
    extensionsRequired: json.extensionsRequired || [],
    animations: (json.animations || []).map(a => {
      // duration = max sampler.input accessor max
      let dur = 0;
      for (const s of a.samplers || []) {
        const acc = (json.accessors || [])[s.input];
        if (acc && acc.max && acc.max[0] > dur) dur = acc.max[0];
      }
      return { name: a.name, channels: (a.channels || []).length, samplers: (a.samplers || []).length, duration: Math.round(dur * 1000) / 1000 };
    }),
  };
  console.log(JSON.stringify(out, null, 1));
}
