/* embed-sfx.mjs — injects the rendered SFX WAVs into game/index.html as
   <script type="application/octet-stream" id="sfxXxxWAV">BASE64</script> tags,
   replacing an existing tag if present (idempotent). Runs after scripts/make-sfx.mjs. */
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const D = dirname(fileURLToPath(import.meta.url));
const HTML = join(D, '..', 'game', 'index.html');
const SFX = join(D, '..', 'build_assets', 'sfx');

const GLO = {
  sfxGlockWAV: 'glock.wav',
  sfxSmgWAV: 'smg.wav',
  sfxMp7WAV: 'mp7.wav',
  sfxShotgunWAV: 'shotgun.wav',
  sfxRifleWAV: 'rifle.wav',
  sfxMiniWAV: 'minigun.wav',
  sfxRpgWAV: 'rpg.wav',
  sfxBoomWAV: 'explosion.wav',
  sfxFlameWAV: 'flameloop.wav',
  sfxWhooshWAV: 'whoosh.wav',
  sfxHitWAV: 'hit.wav'
};

let html = readFileSync(HTML, 'utf8');
const ANCHOR = '<script type="application/octet-stream" id="reloadMP3">';
if (html.includes(ANCHOR) === false) { console.error('anchor reloadMP3 not found'); process.exit(1); }

for (const [id, f] of Object.entries(GLO)) {
  const p = join(SFX, f);
  if (!existsSync(p)) { console.error('missing', p); process.exit(1); }
  const b64 = readFileSync(p).toString('base64');
  const tagRe = new RegExp('<script type="application/octet-stream" id="' + id + '">[^<]*</script>');
  const tag = '<script type="application/octet-stream" id="' + id + '">' + b64 + '</script>';
  if (tagRe.test(html)) { html = html.replace(tagRe, tag); console.log(id, 'updated', Math.round(b64.length * 3 / 4 / 1024) + 'KB'); }
  else { html = html.replace(ANCHOR, tag + '\n' + ANCHOR); console.log(id, 'embedded', Math.round(b64.length * 3 / 4 / 1024) + 'KB'); }
}
writeFileSync(HTML, html);
console.log('game/index.html now', Math.round(html.length / 1024 / 1024 * 10) / 10 + 'MB');
