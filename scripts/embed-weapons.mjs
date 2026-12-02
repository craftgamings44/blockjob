// Embeds the three weapon GLBs into game/index.html as <script id="XGLB"> base64,
// right after the rifleGLB block (same pattern as rifleGLB/c4GLB).
// Idempotent: skips weapons whose <GLB> tag already exists.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const proj = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const htmlPath = path.join(proj, 'game', 'index.html');
let html = readFileSync(htmlPath, 'utf8');

const GLO = { knife: 'knife_pack.glb', sg: 'shotgun_pack.glb', rpg: 'rpg_pack.glb', mp7: 'mp7_pack.glb' };
// insert after the </script> that closes the rifleGLB tag
const anchor = html.indexOf('id="rifleGLB"');
if (anchor < 0) { console.error('rifleGLB anchor not found'); process.exit(1); }
const at = (n, s) => { const i = s.indexOf(n); return i < 0 ? -1 : i; };
const e = at('</script>', html.slice(anchor));
if (e < 0) { console.error('rifleGLB </script> not found'); process.exit(1); }
const insertAt = anchor + e + '</script>'.length;

const parts = ['\n'];
for (const [id, file] of Object.entries(GLO)) {
  if (html.includes(`id="${id}GLB"`)) { console.log(id + 'GLB already embedded, skipping'); continue; }
  const b64 = readFileSync(path.join(proj, 'build_assets', file)).toString('base64');
  parts.push(`<script type="application/octet-stream" id="${id}GLB">${b64}</script>\n`);
  console.log(id + 'GLB embedded:', Math.round(b64.length / 1024 / 102.4) / 10, 'MB b64 from', file);
}
if (parts.length === 1) { console.log('nothing to embed'); process.exit(0); }
writeFileSync(htmlPath, html.slice(0, insertAt) + parts.join('') + html.slice(insertAt), 'utf8');
console.log('game/index.html updated');
