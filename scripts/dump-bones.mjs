// Dumps world-space transforms + per-mesh bboxes for named nodes/materials.
// Usage: node scripts/dump-bones.mjs <file.glb> [namePrefix1 namePrefix2 ...]
import { readFileSync } from 'node:fs';

const [file, ...wantPrefixes] = process.argv.slice(2);
const buf = readFileSync(file);
const total = buf.readUInt32LE(8);
let off = 12, json = null, bin = null;
while (off < total) {
  const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4);
  const body = buf.subarray(off + 8, off + 8 + len);
  if (type === 0x4e4f534a) json = JSON.parse(body.toString('utf8'));
  else if (type === 0x004e4942) bin = body;
  off += 8 + len;
}
const nodes = json.nodes || [];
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
function apply(m, p) { return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]]; }
const R4 = v => Math.round(v * 1000) / 1000;
const world = new Map();
function walk(i, parent) {
  const local = nodeLocal(nodes[i]);
  const m = parent ? mul(parent, local) : local;
  world.set(i, m);
  for (const c of nodes[i].children || []) walk(c, m);
}
for (const i of json.scenes[(json.scene || 0)].nodes) walk(i, null);

console.log('==', file.split(/[\\/]/).pop(), '==');
if (wantPrefixes.length) {
  nodes.forEach((n, i) => {
    if (!n.name) return;
    const hit = wantPrefixes.some(pre => n.name.startsWith(pre));
    if (!hit) return;
    const m = world.get(i);
    if (!m) return;
    const pos = [m[12], m[13], m[14]];
    // forward-ish: -Z column mapped, and +Y column
    const fwd = [apply(m, [0, 0, -1]), apply(m, [0, 1, 0]) - undefined];
    console.log(`node ${n.name}: pos=(${R4(pos[0])},${R4(pos[1])},${R4(pos[2])}) -Z=((${R4(m[8])},${R4(m[9])},${R4(m[10])})) +Y=(${R4(m[4])},${R4(m[5])},${R4(m[6])}) scale~(${R4(Math.hypot(m[0], m[1], m[2]))},${R4(Math.hypot(m[4], m[5], m[6]))},${R4(Math.hypot(m[8], m[9], m[10]))})`);
  });
}
// per-mesh bboxes (bind pose, world space)
nodeScan: {
  const CTf = { 5126: 'FloatLE', 5125: 'UInt32LE', 5123: 'UInt16LE' };
  const NC = { VEC3: 3, VEC2: 2, VEC4: 4, SCALAR: 1 };
  const acc = i => {
    const a = json.accessors[i], bv = json.bufferViews[a.bufferView];
    const stride = bv.byteStride || NC[a.type] * 4;
    const base = (bv.byteOffset || 0) + (a.byteOffset || 0);
    return { n: a.count, c: NC[a.type], get(o) { const r = []; for (let k = 0; k < NC[a.type]; k++) r.push(bin['read' + CTf[a.componentType]](base + o * stride + k * 4)); return r; } };
  };
  for (const mesh of json.meshes) {
    const bb = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] };
    for (const prim of mesh.primitives) {
      const p = acc(prim.attributes.POSITION);
      for (let i = 0; i < p.n; i++) { const v = p.get(i); for (let k = 0; k < 3; k++) { if (v[k] < bb.min[k]) bb.min[k] = v[k]; if (v[k] > bb.max[k]) bb.max[k] = v[k]; } }
    }
    const dims = bb.max.map((v, k) => R4(v - bb.min[k]));
    console.log(`mesh ${mesh.name}: min=(${bb.min.map(R4)}) max=(${bb.max.map(R4)}) dims=(${dims})`);
  }
}
