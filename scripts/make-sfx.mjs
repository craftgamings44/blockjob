/* make-sfx.mjs — renders per-weapon SFX WAVs (16-bit mono 44.1kHz) into build_assets/sfx/.
   Layered recipe: transient crack (HP noise) + snap (delayed band click) + body (sine sweep + LP noise)
   + comb-feedback tail + outdoor slapback echo, soft-clipped and normalized per render.
   flame loop is crossfaded head/tail for a seamless loop. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SR = 44100;
const D = dirname(fileURLToPath(import.meta.url));
const OUT = join(D, '..', 'build_assets', 'sfx');
mkdirSync(OUT, { recursive: true });
let rnd = Math.random;

/* ---------- DSP helpers ---------- */
const secN = s => Math.round(s * SR);
function lp(x, fc) {
  const a = 1 - Math.exp(-2 * Math.PI * fc / SR); let y = 0;
  const o = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) { y += a * (x[i] - y); o[i] = y; }
  return o;
}
function hp(x, fc) { const l = lp(x, fc); const o = new Float32Array(x.length); for (let i = 0; i < x.length; i++) o[i] = x[i] - l[i]; return o; }
function bp(x, fc, q) { // Chamberlin SVF bandpass
  const f = 2 * Math.sin(Math.PI * Math.min(fc, SR * .45) / SR); const dq = 1 / q;
  let low = 0, band = 0; const o = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const hv = x[i] - low - dq * band;
    low += f * band; band += f * hv;
    o[i] = band;
  }
  return o;
}
function comb(x, dlSec, fb) {
  const o = x.slice(0); const dl = Math.max(1, Math.round(dlSec * SR));
  for (let i = dl; i < o.length; i++) o[i] += fb * (o[i - dl] + 0); // feedback line
  return o;
}
function white(n) { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = rnd() * 2 - 1; return o; }
function brown(n) { let y = 0; const o = new Float32Array(n); for (let i = 0; i < n; i++) { y = (y + .045 * (rnd() * 2 - 1)) * .996; o[i] = y; } return o; }
function sweep(sec, f0, f1, tau) { // saw-free sine sweep w/ exponential pitch bend + env decay
  const n = secN(sec), o = new Float32Array(n);
  let ph = 0, amp = 1;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const f = f0 * Math.pow(f1 / f0, t);
    ph += 2 * Math.PI * f / SR;
    amp *= Math.exp(-1 / (SR * tau));
    o[i] = Math.sin(ph) * amp;
  }
  return o;
}
function burst(sec, tau) { // exponential envelope * white
  const n = secN(sec), o = new Float32Array(n); let a = 1;
  for (let i = 0; i < n; i++) { a *= Math.exp(-1 / (SR * tau)); o[i] = (rnd() * 2 - 1) * a; }
  return o;
}
function mix(bufList, len) {
  const o = new Float32Array(secN(len));
  for (const [x, at, g] of bufList) {
    const s = Math.round(at * SR);
    for (let i = 0; i < x.length && s + i < o.length; i++) o[s + i] += x[i] * g;
  }
  return o;
}
function dcBlock(x) {
  let y = 0; const o = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) { y += .0001 * (x[i] - y); o[i] = x[i] - y; }
  return o;
}
function finish(x, peak) {
  const o = dcBlock(x);
  for (let i = 0; i < o.length; i++) o[i] = Math.tanh(o[i] * 1.6);
  let p = 0; for (const v of o) p = Math.max(p, Math.abs(v));
  const k = peak / (p || 1);
  for (let i = 0; i < o.length; i++) o[i] *= k;
  return o;
}

/* layer recipe: one gunshot — softer transient, thick body, master LP kills glassy highs */
function gunshot(c) {
  const parts = [];
  const crack = hp(burst(c.crackSec, c.crackSec / 6), c.crackFc);
  parts.push([crack, 0, (c.crackLvl !== undefined ? c.crackLvl : 1) * .62]);
  parts.push([hp(burst(c.crackSec * .7, c.crackSec / 8), c.crackFc * 2.2), 0, .3]);
  if (c.echo) parts.push([hp(burst(c.echo.sec, c.echo.sec / 8), c.echo.fct), c.echo.t, .22]);
  let body = lp(burst(c.nSec, c.nSec / 5), c.nFc);
  body = mix([[body, 0, 1], [sweep(c.bSec, c.f0, c.f1, c.bSec / 3.5), 0, 1]], c.bSec);
  parts.push([body, c.bDelay || 0, c.bLvl]);
  if (c.snap) parts.push([bp(burst(c.snap.sec, c.snap.sec / 6), c.snap.fc, 3), c.snap.t, c.snap.lvl]);
  let out = mix(parts, c.sec);
  const tailSrc = lp(white(secN(c.sec)), c.tail.fc);
  out = new Float32Array(mix([[out, 0, 1], [comb(tailSrc, c.tail.dl, c.tail.fb), 0, c.tail.lvl], [lp(burst(c.sec, c.sec / 4), c.tail.fc), 0, c.tail.lvl]], c.sec));
  return finish(lp(out, c.masterLp || 8500), c.peak || .92);
}

/* ---------- weapons ---------- */
const GUNS = {
  glock:   { sec: .5,  crackSec: .0050, crackFc: 1500, crackLvl: .75, bSec: .09,  f0: 145, f1: 42, nSec: .11, nFc: 460, bLvl: .95, bDelay: .001, snap: { t: .024, sec: .012, fc: 2500, lvl: .22 }, tail: { sec: .34, fc: 850, dl: .038, fb: .44, lvl: .38 }, echo: { t: .075, sec: .09, fct: 1600 }, masterLp: 8200 },
  smg:     { sec: .38, crackSec: .0042, crackFc: 1700, crackLvl: .62, bSec: .06,  f0: 140, f1: 55, nSec: .08, nFc: 620, bLvl: .72, snap: { t: .016, sec: .010, fc: 2900, lvl: .18 }, tail: { sec: .22, fc: 950, dl: .030, fb: .42, lvl: .32 }, echo: { t: .055, sec: .07, fct: 1800 }, masterLp: 8800 },
  mp7:     { sec: .38, crackSec: .0038, crackFc: 1800, crackLvl: .58, bSec: .055, f0: 125, f1: 60, nSec: .07, nFc: 660, bLvl: .68, snap: { t: .014, sec: .009, fc: 3100, lvl: .2 }, tail: { sec: .24, fc: 1000, dl: .032, fb: .42, lvl: .33 }, echo: { t: .060, sec: .07, fct: 1900 }, masterLp: 9200 },
  shotgun: { sec: .95, crackSec: .0072, crackFc: 1250, crackLvl: .8,  bSec: .15,  f0: 92,  f1: 28, nSec: .20, nFc: 360, bLvl: 1.1, snap: { t: .03, sec: .02, fc: 1900, lvl: .2 }, tail: { sec: .64, fc: 600, dl: .050, fb: .54, lvl: .5 }, echo: { t: .06, sec: .16, fct: 1400 }, peak: .95, masterLp: 6200 },
  rifle:   { sec: .60, crackSec: .0050, crackFc: 1550, crackLvl: .7,  bSec: .1,   f0: 130, f1: 40, nSec: .13, nFc: 480, bLvl: .9, snap: { t: .022, sec: .014, fc: 2400, lvl: .22 }, tail: { sec: .4, fc: 850, dl: .042, fb: .48, lvl: .44 }, echo: { t: .085, sec: .10, fct: 1700 }, masterLp: 8000 },
  minigun: { sec: .26, crackSec: .0032, crackFc: 1700, crackLvl: .55, bSec: .045, f0: 120, f1: 62, nSec: .055, nFc: 700, bLvl: .52, snap: { t: .010, sec: .008, fc: 3300, lvl: .24 }, tail: { sec: .18, fc: 1100, dl: .028, fb: .44, lvl: .3 }, echo: { t: .050, sec: .06, fct: 2000 }, masterLp: 9400 }
};

function rpgLaunch() {
  const L = 1.05;
  const w = white(secN(L));
  const a = bp(w, 230, 1.2), b = bp(w, 900, 1.6), c2 = bp(w, 480, 1.4), h = hp(burst(.5, .3), 2600);
  const n = secN(L), o = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const rise = Math.min(1, t / .16), decay = Math.exp(-Math.max(0, t - .18) / .28);
    const env = rise * (t < .18 ? 1 : .55 * decay + .45 * Math.exp(-t / .5));
    const bEnv = Math.max(0, 1 - Math.abs(t - .22) / .3) * .8 + .2;
    o[i] = a[i] * env + b[i] * bEnv * env * .8 + c2[i] * Math.exp(-Math.max(0, t - .45) / .3) * env * .9 + h[i] * env * .3;
  }
  const thump = sweep(.16, 90, 36, .06);
  const deb = () => Array.from({ length: 6 }, () => [bp(burst(.06, .02), 800 + rnd() * 2200, 4), .55 + rnd() * .4, .12 + rnd() * .15]);
  return finish(mix([[o, 0, .85], [thump, 0, .7], ...deb()], L), .95);
}

function explosion() {
  const L = 1.75;
  const sub = sweep(.55, 52, 17, .38);
  const blast = burst(.12, .06);
  const body2 = lp(brown(secN(L)), 260);
  let body3 = new Float32Array(body2.length);
  let a = 1;
  for (let i = 0; i < body3.length; i++) { const t = i / SR; a = Math.exp(-t / .45); body3[i] = body2[i] * a; }
  const rumble = lp(body2, 110);
  const crackles = [];
  for (let k = 0; k < 14; k++) crackles.push([bp(burst(.09, .018), 600 + rnd() * 2600, 3), .35 + rnd() * 1.1, .1 + rnd() * .18]);
  const parts = [[blast, 0, 1.05], [sub, 0, 1.2], [body3, .02, .55], [rumble, 0, .5], ...crackles];
  let out = mix(parts, L);
  out = new Float32Array(mix([[out, 0, 1], [comb(lp(white(secN(L)), 700), .085, .5), .06, .35]], L));
  return finish(out, .96);
}

function flameLoop() {
  const FULL = 3.4, XF = .45, L = FULL - XF;
  const n = secN(FULL);
  const base = lp(brown(n), 300), mid = lp(brown(n), 900);
  const crackles = [];
  for (let k = 0; k < 75; k++) {
    const t0 = rnd() * (FULL - .1);
    crackles.push([bp(burst(.03 + rnd() * .04, .006), 1200 + rnd() * 3300, 4), t0, .12 + rnd() * .3]);
  }
  let body = new Float32Array(n);
  const p1 = rnd() * 6.28, p2 = rnd() * 6.28, p3 = rnd() * 6.28;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const am = .62 + .22 * Math.sin(2 * Math.PI * .8 * t + p1) + .13 * Math.sin(2 * Math.PI * 2.7 * t + p2) + .07 * Math.sin(2 * Math.PI * 6.3 * t + p3);
    body[i] = base[i] * 1.05 * am + mid[i] * .28 * am + Math.sin(2 * Math.PI * 49 * t + p2) * .09;
  }
  const full = mix([[body, 0, 1], ...crackles], FULL);
  const out = new Float32Array(secN(L));
  for (let i = 0; i < secN(XF); i++) { const w = Math.sqrt(i / secN(XF)); out[i] = full[i] * w + full[secN(L) + i] * (1 - w); } // equal-power head/tail blend
  for (let i = secN(XF); i < out.length; i++) out[i] = full[i];
  return finish(out, .88);
}

function whoosh() { // physical swing: band-forward air rush, bands fade downward through the stroke
  const L = .38;
  const w = white(secN(L));
  const bLow = bp(w, 460, 2.0), bMid = bp(w, 980, 2.6), bDeep = bp(w, 240, 2.6);
  const n = secN(L), o = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR, c = t / L;
    const env = Math.sin(Math.PI * Math.pow(Math.min(1, c / .92), .85)); // hump, ends quiet
    const midGone = Math.max(0, 1 - c * 2.6);          // crisp band dies early
    const deepRise = Math.max(0, (c - .45) * 2.2);     // air rush body grows late
    o[i] = bLow[i] * env + bMid[i] * env * midGone * .7 + bDeep[i] * env * deepRise * .9;
  }
  return finish(dcBlock(o), .72);
}

function hitThock() { // meaty impact: low thud + LP noise crunch + tiny high crackle (no tonal click)
  const L = .14;
  const th = sweep(.09, 185, 52, .05);
  const crunch = lp(burst(.05, .016), 850);
  const crk = hp(burst(.006, .002), 2600);
  let out = mix([[th, 0, 1], [crunch, 0, .75], [crk, .0, .28]], L);
  return finish(dcBlock(out), .74);
}

/* ---------- WAV writer ---------- */
function wav(x) {
  const n = x.length;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const v = Math.max(-1, Math.min(1, x[i]));
    b.writeInt16LE(Math.round(v < 0 ? v * 32768 : v * 32767), 44 + i * 2);
  }
  return b;
}

/* ---------- render all ---------- */
for (const [name, cfg] of Object.entries(GUNS)) {
  const x = gunshot(cfg);
  writeFileSync(join(OUT, name + '.wav'), wav(x));
  console.log(name + '.wav', x.length + 'f', wav(x).length + 'B');
}
writeFileSync(join(OUT, 'rpg.wav'), wav(rpgLaunch()));
writeFileSync(join(OUT, 'explosion.wav'), wav(explosion()));
writeFileSync(join(OUT, 'flameloop.wav'), wav(flameLoop()));
writeFileSync(join(OUT, 'whoosh.wav'), wav(whoosh()));
writeFileSync(join(OUT, 'hit.wav'), wav(hitThock()));
console.log('done →', OUT);
