// Rasterizes a GLB (bind pose) to orthographic PNG views for headless orientation
// checks: +Z, -Z, +X, -X views, tinted per material index, z-buffered.
// Usage: node scripts/raster-glb.mjs <file.glb> <outdir>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const [file, outdir] = process.argv.slice(2);
if (!file || !outdir) { console.error('usage: raster-glb.mjs <glb> <outdir>'); process.exit(1); }
mkdirSync(outdir, { recursive: true });

const buf = readFileSync(file);
if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not GLB');
const total = buf.readUInt32LE(8);
let off = 12, json = null, bin = null;
while (off < total) {
  const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4);
  const body = buf.subarray(off + 8, off + 8 + len);
  if (type === 0x4e4f534a) json = JSON.parse(body.toString('utf8'));
  else if (type === 0x004e4942) bin = body;
  off += 8 + len;
}

const CT = { 5126: () => (o) => bin.readFloatLE(o), 5125: () => (o) => bin.readUInt32LE(o), 5123: () => (o) => bin.readUInt16LE(o), 5121: () => (o) => bin.readUInt8(o) };
const NCOMP = { VEC3: 3, VEC2: 2, VEC4: 4, SCALAR: 1, MAT4: 16 };
function accessor(i) {
  const a = json.accessors[i];
  const bv = json.bufferViews[a.bufferView];
  const stride = bv.byteStride || NCOMP[a.type] * 4;
  const base = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const read = CT[a.componentType]();
  const n = (a.count);
  const c = NCOMP[a.type];
  const out = { count: n, c, get(o) { const r = []; for (let k = 0; k < c; k++) r.push(read(base + o * stride + k * 4)); return r; } };
  return out;
}
function nodeLocal(n) {
  if (n.matrix) return n.matrix.slice();
  const t = n.translation || [0, 0, 0], r = n.rotation || [0, 0, 0, 1], s = n.scale || [1, 1, 1];
  const [x, y, z, w] = r;
  return [
    (1 - 2 * y * y - 2 * z * z) * s[0], (2 * x * y + 2 * z * w) * s[0], (2 * x * z - 2 * y * w) * s[0], 0,
    (2 * x * y - 2 * z * w) * s[1], (1 - 2 * x * x - 2 * z * z) * s[1], (2 * y * z + 2 * x * w) * s[1], 0,
    (2 * x * z + 2 * y * w) * s[2], (2 * y * z - 2 * x * w) * s[2], (1 - 2 * x * x - 2 * y * y) * s[2], 0,
    t[0], t[1], t[2], 1];
}
function mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let v = 0; for (let k = 0; k < 4; k++) v += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = v; } return o; }
function apply(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
}
// world matrices for every node (scene 0 traversal = raw json order with parents)
const world = new Map();
const nodes = json.nodes || [];
function walk(i, parent) {
  const n = nodes[i];
  const m = parent ? mul(parent, nodeLocal(n)) : nodeLocal(n);
  world.set(i, m);
  for (const c of n.children || []) walk(c, m);
}
// find top-level nodes of first scene
const sceneN = json.scenes[(json.scene || 0)].nodes;
for (const i of sceneN) walk(i, null);

const tris = []; // {p:[x,y,z]x3, ref (material idx per mesh)}
const PAL = [[255, 90, 90], [90, 170, 255], [255, 204, 70], [90, 255, 120], [255, 110, 255], [170, 170, 170], [90, 255, 220], [220, 130, 60]];
for (const n of nodes) {
  if (!n.mesh || !n.mesh !== undefined) { }
  if (n.mesh === undefined) continue;
  const mesh = json.meshes[n.mesh];
  const m = world.get(json.nodes.indexOf(n));
  if (json.nodes.indexOf(n) < 0) continue;
  // material index = first primitive's material
  const ref = (mesh.primitives[0].material ?? 7) % 8;
  for (const prim of mesh.primitives) {
    const pos = accessor(prim.attributes.POSITION), idxA = accessor(prim.indices);
    const P = []; for (let i = 0; i < pos.count; i++) P.push(apply(m, pos.get(i)));
    for (let t = 0; t < idxA.count; t += 3) {
      const i0 = idxA.get(t)[0], i1 = idxA.get(t + 1)[0], i2 = idxA.get(t + 2)[0];
      tris.push([P[i0], P[i1], P[i2], ref]);
    }
  }
}

const SZ = 480;

function drawTri(P, ref, zbuf, img) {
  const col = PAL[ref];
  const [a, b, c] = P;
  const minx = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), maxx = Math.min(SZ - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
  const miny = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), maxy = Math.min(SZ - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (Math.abs(area) < 1e-9) return;
  for (let y = miny; y <= maxy; y++) for (let x = minx; x <= maxx; x++) {
    const w0 = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area;
    const w1 = ((c[0] - b[0]) * (y - b[1]) - (c[1] - b[1]) * (x - b[0])) / area;
    const w2 = ((a[0] - c[0]) * (y - c[1]) - (a[1] - c[1]) * (x - c[0])) / area;
    if (w0 < 0 || w1 < 0 || w2 < 0) continue;
    const z = w0 * a[2] + w1 * b[2] + w2 * c[2];
    const i = y * SZ + x;
    if (z < zbuf[i]) { zbuf[i] = z; const o = i * 3; img[o] = col[0]; img[o + 1] = col[1]; img[o + 2] = col[2]; }
  }
}

// CRC32 for PNG chunks
const CRCT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  let crc = 0xffffffff; for (const b of body) crc = CRCT[(crc ^ b) & 0xff] ^ (crc >>> 8);
  crc = (crc ^ 0xffffffff) >>> 0;
  const cb = Buffer.alloc(4); cb.writeUInt32BE(crc, 0);
  return Buffer.concat([len, body, cb]);
}
function writePng(file, w, h, rgb) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  const out = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  writeFileSync(file, out);
}

// views: (p) => [px, py, depth]  — depth axis points AWAY from viewer
const views = {
  fromPlusZ: p => [p[0], p[1], -p[2]], // camera at +Z looking -Z
  fromMinusZ: p => [-p[0], p[1], p[2]],
  fromPlusX: p => [p[2], p[1], -p[0]],
  fromMinusX: p => [-p[2], p[1], p[0]],
};
for (const [name, f] of Object.entries(views)) {
  let mn = [1e9, 1e9], mx = [-1e9, -1e9];
  for (const t of tris) for (const p of t.slice(0, 3)) {
    const v = f(p); mn[0] = Math.min(mn[0], v[0]); mn[1] = Math.min(mn[1], v[1]); mx[0] = Math.max(mx[0], v[0]); mx[1] = Math.max(mx[1], v[1]);
  }
  const w = mx[0] - mn[0] || 1, h = mx[1] - mn[1] || 1, S = Math.min(SZ / w, SZ / h) * .92;
  const ox = SZ / 2 - (mn[0] + w / 2) * S, oy = SZ / 2 + (mn[1] + h / 2) * S;
  const zbuf = new Float32Array(SZ * SZ).fill(Infinity);
  const img = Buffer.alloc(SZ * SZ * 3, 18);
  for (const t of tris) {
    const P = t.slice(0, 3).map(p => { const v = f(p); return [v[0] * S + ox, oy - v[1] * S, v[2]]; });
    drawTri(P, t[3], zbuf, img);
  }
  writePng(path.join(outdir, name + '.png'), SZ, SZ, img);
}
console.log('rendered 4 views of', file.split(/[\\/]/).pop(), '-', tris.length, 'triangles');
