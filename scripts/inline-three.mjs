// Inlines the vendored three.js r128 build into game/index.html so the packaged
// desktop app runs fully offline. The game file keeps its CDN <script src> tag;
// this script swaps it for the local copy from node_modules.
// Idempotent: run again after dropping in a fresh prototype HTML.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
const proj = path.dirname(root);
const htmlPath = path.join(proj, 'game', 'index.html');
const threePath = path.join(proj, 'node_modules', 'three', 'build', 'three.min.js');

const CDN_TAG =
  '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>';
const MARKER = '/* three.js r128 inlined for offline desktop build */';

const html = readFileSync(htmlPath, 'utf8');

if (!html.includes(CDN_TAG)) {
  if (html.includes(MARKER)) {
    console.log('three.js already inlined — nothing to do.');
  } else {
    console.error('CDN tag not found and no inline marker — is game/index.html the right file?');
    process.exit(1);
  }
} else {
  let three = readFileSync(threePath, 'utf8');
  if (three.includes('</script')) {
    console.error('three.min.js contains </script — would break HTML parsing; aborting.');
    process.exit(1);
  }
  const tag =
    '\n' + MARKER +
    '\n<script>\n' + three + '\n</script>\n';
  const out = html.replace(CDN_TAG, tag);
  writeFileSync(htmlPath, out, 'utf8');
  console.log('Inlined three.js r128 into', htmlPath, '(' + Math.round(three.length / 1024) + ' KB script)');
}
