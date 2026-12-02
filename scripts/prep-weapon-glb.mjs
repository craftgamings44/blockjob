// Prepares weapon GLBs for embedding into game/index.html:
//  - optionally keeps only a whitelist of animation clips (usage:
//    --keep "Name1,Name2"; omit to keep everything)
//  - removes junk nodes by exact name (--junk "Name1,Name2", e.g. Sketchfab
//    Viewer_Cube), then prunes orphaned meshes/materials
//  - textures: normal maps → PNG resized to <=512; everything else → JPEG q80
//    (all three weapon models are OPAQUE, verified with cli inspect)
// Usage: node scripts/prep-weapon-glb.mjs <in.glb> <out.glb> [--keep a,b] [--junk c,d]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { prune as pruneDoc } from '@gltf-transform/functions';
import sharp from 'sharp';

const [inPath, outPath, ...rest] = process.argv.slice(2);
const flag = n => { const i = rest.indexOf(n); return i >= 0 ? rest[i + 1] : null; };
const keep = flag('--keep') ? flag('--keep').split(',').filter(Boolean) : null;
const junk = flag('--junk') ? flag('--junk').split(',').filter(Boolean) : [];
if (!inPath || !outPath || !existsSync(inPath)) { console.error('usage: prep-weapon-glb.mjs <in> <out> [--keep names] [--junk names]'); process.exit(1); }

const io = new NodeIO();
const doc = await io.read(inPath);
const root = doc.getRoot();

for (const name of junk) {
  for (const n of root.listNodes()) if (n.getName() === name) { n.dispose(); console.log('junk node removed:', name); }
}

if (keep) {
  const removed = [];
  for (const a of root.listAnimations()) {
    if (!keep.includes(a.getName())) { a.dispose(); removed.push(a.getName ? a.getName() : '(unnamed)'); }
  }
  console.log('kept animations:', keep.length, '| dropped:', removed.join(', ') || 'none');
}

// textures: resize normals to 512 (PNG), convert other color/orm maps to JPEG q80
const normalTex = new Set();
for (const mat of root.listMaterials()) {
  const ni = mat.getNormalTexture();
  if (!ni) continue;
  if (typeof ni.getTexture === 'function') { const t = ni.getTexture(); if (t) normalTex.add(t); }
  else if (typeof ni.getImage === 'function') normalTex.add(ni);
}
console.log('normal maps found:', normalTex.size);
let bytes = 0;
for (const tex of root.listTextures()) {
  const img = Buffer.from(tex.getImage());
  const { width = 0, height = 0, format } = await sharp(img).metadata();
  if (normalTex.has(tex)) {
    if (width <= 512 && height <= 512) continue;
    const out = await sharp(img).resize(512, 512, { fit: 'inside', kernel: 'lanczos3' }).png({ quality: 90, compressionLevel: 9 }).toBuffer();
    tex.setImage(new Uint8Array(out)); tex.setMimeType('image/png');
    bytes += out.length; console.log(`normal ${width}x${height} → 512 PNG ${Math.round(out.length / 1024)} KB`);
  } else if (format === 'jpeg') {
    continue; // already JPEG, leave untouched
  } else {
    const out = await sharp(img).jpeg({ quality: 80 }).toBuffer();
    tex.setImage(new Uint8Array(out)); tex.setMimeType('image/jpeg');
    bytes += out.length; console.log(`map ${width}x${height} → JPEG ${Math.round(out.length / 1024)} KB`);
  }
}

await pruneDoc(doc);
await io.write(outPath, doc);
const outBytes = readFileSync(outPath).length;
console.log('written', outPath, Math.round(outBytes / 1024 / 102.4) / 10, 'MB (texture bytes ' + Math.round(bytes / 1024) + ' KB)');
