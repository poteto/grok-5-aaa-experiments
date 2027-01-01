import { fingerSkin, FINGER_WGSL } from './finger-detail.js';

import { decodeBody, K_HORN, K_CLAW, K_EYE } from './hide-body.js';
import { unpackHide } from './hide-data.js';
import { HMAX, DMAX, MMAX } from './hide-bake.js';
import { LOOK, lookWgsl } from './hide-look.js';
import { DETAIL_WGSL, DETAIL_PREP, DETAIL_CG, DETAIL_CALL } from './detail-shade.js';
import { eyeOpening } from './hide-eye.js';
import { FACE_WGSL } from './hide-face.js';
import { BONES, BI } from './rig.js';
import { sculpt, SNOUT_WGSL } from './hide-sculpt.js';
import { keratinTex } from './hide-paint.js';

export const SKIN_FILES = ['body.bin', 'hide.bin', 'hide-tex.bin'];
export const ATLAS = 4096;
export function isClaw(body, i) {
  return body.kind[i] === K_CLAW;
}
export async function buildBody(load) {
  const [raw, hide, tex] = await Promise.all(SKIN_FILES.map(load));
  const B = await decodeBody(raw);
  B.hide = hide;
  B.tex = unpackTex(tex);
  B.eyeR = eyeRadius(B);
  return B;
}
const ZNECK = BONES[BI.neck1].head[2];
const ZHEAD = BONES[BI.head].head[2],
  HLEN = Math.hypot(...BONES[BI.head].tail.map((v, i) => v - BONES[BI.head].head[i]));
const EYE = BONES[BI.eyeR].head,
  GAZE = (() => {
    const t = BONES[BI.eyeR].tail,
      d = [t[0] - EYE[0], t[1] - EYE[1], t[2] - EYE[2]],
      l = Math.hypot(...d);
    return d.map((v) => v / l);
  })();
function eyeRadius(B) {
  const r = [];
  for (let i = B.nhide; i < B.count; i++)
    if (B.kind[i] === K_EYE)
      r.push(Math.hypot(Math.abs(B.pos[i * 3]) - EYE[0], B.pos[i * 3 + 1] - EYE[1], B.pos[i * 3 + 2] - EYE[2]));
  if (!r.length) return 0.09;
  r.sort((a, b) => a - b);
  return Math.min(0.2, Math.max(0.04, r[Math.floor(r.length * 0.8)]));
}

function unpackTex(ab) {
  const S = new Uint8Array(ab),
    N = 512 * 512,
    L = S.length / (N * 4),
    layers = [];
  for (let l = 0; l < L; l++) {
    const o = new Uint8Array(N * 4);
    for (let c = 0; c < 4; c++) {
      const s = l < 1 && c === 3 ? 4 : 3,
        base = (l * 4 + c) * N;
      let v = 0;
      for (let i = 0; i < N; i++) {
        v = (v + S[base + i]) & 255;
        o[i * 4 + c] = Math.min(255, (v << s) + (1 << (s - 1)));
      }
    }
    layers.push(o);
  }
  return layers;
}

const G = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
const BMUS = BONES.map((b) => {
  const n = b.name;
  if (n.startsWith('humerus')) return 2;
  if (n.startsWith('forearm')) return 3;
  if (n.startsWith('thigh')) return 4;
  if (n.startsWith('shin')) return 5;
  if (n === 'chest' || n === 'spine' || n === 'belly' || n === 'neck1') return 1;
  if (n.startsWith('neck')) return 6;
  return 0;
});
function muscleW(g, ax, y, z) {
  if (g === 2) return G(ax, 2.6, 0.8);
  if (g === 3) return G(ax, 4.9, 0.8);
  if (g === 4) return G(y, -1.0, 0.7);
  if (g === 5) return G(y, -2.7, 0.5);
  if (g === 1) return G(z, -2.0, 1.1) * G(y, -0.7, 0.9) * Math.min(1, ax / 0.6 + 0.2);
  if (g === 6) return G(z, -5.2, 1.4) * G(y, 0.9, 0.6);
  return 0;
}

function takeHands(S) {
  const isHand = (i) => S.attr1[i * 4] < 0.9 && (S.bones[i * 4] === BI.clawL || S.bones[i * 4] === BI.clawR);
  const weld = new Map(),
    map = new Int32Array(S.count).fill(-1),
    src = [];
  for (let i = 0; i < S.count; i++)
    if (isHand(i)) {
      const k = [0, 1, 2].map((d) => Math.round(S.pos[i * 3 + d] * 2000)).join();
      if (!weld.has(k)) {
        weld.set(k, src.length);
        src.push(i);
      }
      map[i] = weld.get(k);
    }
  const n = src.length,
    H = {
      count: n,
      nhide: n,
      pos: new Float32Array(n * 3),
      nrm: new Float32Array(n * 3),
      bones: new Uint8Array(n * 4),
      weights: new Float32Array(n * 4),
      soft: new Float32Array(n * 2),
      ch: new Float32Array(n * 13),
    },
    hi = [],
    oi = [];
  src.forEach((i, j) => {
    for (const [k, w] of [
      ['pos', 3],
      ['nrm', 3],
      ['bones', 4],
      ['weights', 4],
    ])
      H[k].set(S[k].subarray(i * w, i * w + w), j * w);
    const c = j * 13,
      up = S.nrm[i * 3 + 1];
    H.ch[c] = 0.75 + 0.2 * Math.max(0, up);
    H.ch[c + 3] = 0.5;
    H.ch[c + 4] = up;
    H.ch[c + 5] = S.attr1[i * 4 + 1];
    H.ch[c + 7] = 0.5;
    H.ch[c + 8] = 0.3;
  });
  for (let t = 0; t < S.index.length; t += 3) {
    const a = map[S.index[t]],
      b = map[S.index[t + 1]],
      c = map[S.index[t + 2]];
    if (a >= 0 && b >= 0 && c >= 0) {
      if (a !== b && b !== c && a !== c) hi.push(a, b, c);
    } else oi.push(S.index[t], S.index[t + 1], S.index[t + 2]);
  }
  H.index = Uint32Array.from(hi);
  return { H, rest: oi };
}

function sheaths(B) {
  const na = B.count - B.nhide,
    par = new Int32Array(na).map((_, i) => i),
    find = (i) => {
      while (par[i] !== i) i = par[i] = par[par[i]];
      return i;
    };
  for (let t = 0; t < B.index.length; t += 3)
    if (B.index[t] >= B.nhide) {
      const a = find(B.index[t] - B.nhide);
      par[find(B.index[t + 1] - B.nhide)] = a;
      par[find(B.index[t + 2] - B.nhide)] = a;
    }
  const g = new Map();
  for (let j = 0; j < na; j++) {
    if (B.kind[j + B.nhide] !== K_HORN) continue;
    const r = find(j),
      v = B.ch[(j + B.nhide) * 13 + 9],
      e = g.get(r) || [9, -9];
    e[0] = Math.min(e[0], v);
    e[1] = Math.max(e[1], v);
    g.set(r, e);
  }
  const out = new Uint8Array(na);
  for (let j = 0; j < na; j++) {
    const e = B.kind[j + B.nhide] === K_HORN && g.get(find(j));
    if (e && e[0] > 0.9) out[j] = 1;
  }
  return out;
}

export function buildSkin(B, S, opts) {
  return fingerSkin(buildSkin0(B, S, opts), S, opts);
}
function buildSkin0(B, S, opts) {
  const hide = unpackHide(B, { ...takeHands(S), S }, B.eyeR, ATLAS, B.hide),
    rest = hide.rest;
  const na = B.count - B.nhide,
    n = na + S.count,
    sh = sheaths(B);
  const M = {
    count: n,
    pos: new Float32Array(n * 3),
    nrm: new Float32Array(n * 3),
    bones: new Uint8Array(n * 4),
    weights: new Float32Array(n * 4),
    soft: new Float32Array(n * 2),
    attr0: new Float32Array(n * 4),
    attr1: new Float32Array(n * 4),
    attr2: new Float32Array(n * 4),
  };
  M.pos.set(B.pos.subarray(B.nhide * 3, B.count * 3), 0);
  M.nrm.set(B.nrm.subarray(B.nhide * 3, B.count * 3), 0);
  M.bones.set(B.bones.subarray(B.nhide * 4, B.count * 4), 0);
  M.weights.set(B.weights.subarray(B.nhide * 4, B.count * 4), 0);
  M.pos.set(S.pos.subarray(0, S.count * 3), na * 3);
  M.nrm.set(S.nrm.subarray(0, S.count * 3), na * 3);
  M.bones.set(S.bones.subarray(0, S.count * 4), na * 4);
  M.weights.set(S.weights.subarray(0, S.count * 4), na * 4);
  const eyes = { 1: eyeOpening(B, K_EYE, EYE, GAZE, 1), '-1': eyeOpening(B, K_EYE, EYE, GAZE, -1) };
  const bch = B.ch,
    bkind = B.kind,
    ma0 = M.attr0,
    ma1 = M.attr1,
    ma2 = M.attr2;
  for (let j = 0; j < na; j++) {
    const i = B.nhide + j,
      c = i * 13,
      j4 = j * 4,
      k = bkind[i];
    ma0[j4] = bch[c + 1];
    ma0[j4 + 1] = bch[c + 2];
    ma0[j4 + 2] = 0.2 + 0.8 * bch[c];
    ma0[j4 + 3] = sh[j] ? 16 : k;
    ma1[j4] = bch[c + 3];
    ma1[j4 + 1] = bch[c + 5];
    ma1[j4 + 2] = bch[c + 10];
    ma1[j4 + 3] = bch[c + 4];
    ma2[j4] = bch[c + 6];
    ma2[j4 + 1] = bch[c + 7];
    ma2[j4 + 2] = bch[c + 8];
    ma2[j4 + 3] = bch[c + 9];
    if (k === K_EYE) {
      const O = eyes[B.pos[i * 3] < 0 ? -1 : 1],
        q = O.proj(i);
      ma1[j4] = (q[0] - O.c[0]) * O.k;
      ma1[j4 + 1] = (q[1] - O.c[1]) * O.k;
      ma1[j4 + 2] = q[2];
      ma1[j4 + 3] = Math.min(0.5, O.h);
    }
  }
  const sa0 = S.attr0,
    sa1 = S.attr1,
    sa2 = S.attr2,
    sbn = S.bones;
  for (let q = 0; q < S.count; q++) {
    const j4 = (na + q) * 4,
      q4 = q * 4;
    const a0 = sa0[q4],
      a1 = sa0[q4 + 1],
      a2 = sa0[q4 + 2],
      a3 = sa0[q4 + 3],
      b0 = sa1[q4],
      b1 = sa1[q4 + 1];
    const seed = ((sbn[q4] * 0.618 + Math.floor(a3)) * 0.37) % 1;
    if (b0 > 0.9) {
      ma0[j4] = a2 - 9;
      ma0[j4 + 1] = a3 - Math.floor(a3);
      ma0[j4 + 2] = 0.9;
      ma0[j4 + 3] = K_CLAW;
      ma1[j4] = (a0 - 0.1) * 2;
      ma1[j4 + 1] = b1;
      ma1[j4 + 2] = seed;
      ma1[j4 + 3] = a1;
    } else {
      ma0[j4] = a2 - 7.5;
      ma0[j4 + 1] = a3;
      ma0[j4 + 2] = 0.9;
      ma0[j4 + 3] = 20;
      ma1[j4] = (a0 - 0.4) / 0.6;
      ma1[j4 + 1] = a1;
      ma1[j4 + 2] = b0;
      ma1[j4 + 3] = seed;
    }
    ma2[j4] = sa2[q4];
    ma2[j4 + 1] = sa2[q4 + 1];
    ma2[j4 + 2] = sa2[q4 + 2];
  }
  const idx = [];
  for (let t = 0; t < B.index.length; t += 3)
    if (B.index[t] >= B.nhide) idx.push(B.index[t] - B.nhide, B.index[t + 1] - B.nhide, B.index[t + 2] - B.nhide);
  for (const i of rest) idx.push(i + na);
  M.index = Uint32Array.from(idx);
  hide.bake.A.charts.forEach((C, id) => {
    hide.bake.axes[id * 8 + 3] = C.k / ATLAS;
  });
  const H = hide.mesh,
    src = hide.bake.A.src;
  H.def = new Float32Array(H.count * 4);
  H.ext = new Float32Array(H.count * 2);
  const hpos = H.pos,
    hwt = H.weights,
    hbn = H.bones,
    hdef = H.def,
    hext = H.ext,
    ha1 = H.attr1,
    ha2 = H.attr2;
  const mantle = hide.paint.mantle,
    armP = hide.paint.arm;
  const acc = new Float64Array(7),
    ordG = new Int32Array(4);
  for (let j = 0; j < H.count; j++) {
    const i = src[j];
    if (i >= B.nhide) continue;
    const j3 = j * 3,
      j4 = j * 4,
      x = hpos[j3],
      y = hpos[j3 + 1],
      z = hpos[j3 + 2],
      ax = x < 0 ? -x : x;
    let tot = 0,
      ng = 0;
    for (let k = 0; k < 4; k++) {
      const bw = hwt[j4 + k];
      if (bw <= 0) continue;
      const g = BMUS[hbn[j4 + k]];
      if (!g) continue;
      const wb = muscleW(g, ax, y, z) * bw;
      tot += wb;
      if (acc[g] === 0) ordG[ng++] = g;
      acc[g] += wb;
    }
    let bestG = 0,
      best = 0;
    for (let k = 0; k < ng; k++) {
      const gk = ordG[k],
        v = acc[gk];
      acc[gk] = 0;
      if (v > best) {
        best = v;
        bestG = gk;
      }
    }
    hdef[j4] = bestG;
    hdef[j4 + 1] = tot < 1 ? tot : 1;
    hdef[j4 + 2] = Math.max(bch[i * 13 + 8], ha2[j4]);
    hdef[j4 + 3] = x < 0 ? 0 : 1;
    hext[j * 2] = bch[i * 13 + 5];
    hext[j * 2 + 1] = mantle[i];
    ha1[j4 + 3] = armP[i];
  }
  const sc = sculpt(B, H, M, hide);
  return {
    meshes: [H, sc.M],
    tex: opts?.skipProceduralTex ? B.tex.slice(0, 2) : [...B.tex.slice(0, 2), keratinTex()],
    bake: hide.bake,
    nScales: hide.nScales,
    texPerM: hide.bake.A.texPerM,
  };
}

const f1 = (v) => (+v).toFixed(4);
const SKIN_WGSL0 =
  lookWgsl +
  FACE_WGSL +
  SNOUT_WGSL +
  DETAIL_WGSL +
  /* wgsl */ `
@in tex c_hideA; @in tex c_hideN; @in smp skinSampClamp; @in ro c_ax: array<vec4f>;
struct HideM {
  alb: vec3f, dn: vec3f, rough: f32, occ: f32, macroOcc: f32, spec: f32, thin: f32, wet: f32, shadow: f32, sheen: f32, crown: f32, dorsal: f32, glint: f32, sunK: f32, fillK: f32, rk: f32 };
fn hn(p: vec3f) -> f32 { return c_vn(p); }
fn lpS(a: f32, b: f32, x: f32) -> f32 { let t = sat((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
fn lpG(x: f32, c: f32, w: f32) -> f32 { let t = (x - c) / w; return exp(-t * t); }
fn lipY(zw: f32) -> f32 {
  var z = zw;
  if (zw < -8.75) {
    var d = -8.75 - zw; for (var i = 0; i < 4; i++) { d = (-8.75 - zw) / (1.0 - 0.1 * lpS(0.0, 0.6, d)); } z = -8.75 - d;
  }
  let t = sat((-8.08 - z) / 2.45);
  return 0.64 - 0.08 * (1.0 - lpS(-0.02, 0.30, t)) + 0.035 * lpG(z, -9.3, 0.55) - 0.05 * lpS(0.9, 1.02, t) - 0.012 * max(0.0, -8.08 - z) * lpS(-8.08, -8.68, z);
}
fn fade(size: f32, fp: f32) -> f32 { return 1.0 - smoothstep(0.2, 0.6, fp / size); }

fn dorsalW(t: f32) -> f32 { return smoothstep(0.0, 0.55, t + lk_dorsalCover()); }
fn ventralW(t: f32) -> f32 { return smoothstep(-0.3, -0.75, t); }
fn regionCol(t: f32) -> vec3f {
  return mix(max(mix(lk_flank(), lk_ventral(), ventralW(t) * lk_bellyContrast()), vec3f(0)), lk_dorsal(), dorsalW(t));
}
fn grade(c: vec3f) -> vec3f { return max(mix(vec3f(luma(c)), c, lk_saturation()), vec3f(0)) * lk_albedo(); }

fn microShadow(uv: vec2f, h0: f32, U: vec4f, V: vec3f, L: vec3f, n: vec3f, lod: f32) -> f32 {
  let nl = dot(n, L); if (nl < -0.1) { return 1.0; }
  var Lt = L - n * nl; let tl = length(Lt); if (tl < 1e-3) { return 1.0; } Lt /= tl;
  let rise = max(nl, 0.08) / max(tl, 0.2);
  let dir = vec2f(dot(Lt, U.xyz), dot(Lt, V)) * U.w;
  var occ = 0.0;
  for (var i = 0; i < 4; i++) {
    let d = 0.015 * pow(2.1, f32(i));
    let h = textureSampleLevel(c_hideN, skinSampClamp, uv + dir * d, lod).w * ${f1(HMAX)};
    occ = max(occ, sat((h - h0 - d * rise) / (0.01 + 0.5 * d)) * 0.75);
  }
  return 1.0 - occ;
}

fn hideTap(j: i32, uv: vec2f, du: vec2f, dv: vec2f, chart: f32, rk: f32) -> vec3f {
  let a = vec2f(0.75, 0.25) * select(1.0, -1.0, j > 1); let o = select(a, vec2f(-a.y, a.x), (j & 1) == 1);
  let ci = u32(chart + 0.5) * 2u;
  let s = (textureSampleGrad(c_hideN, skinSampClamp, uv + du * o.x + dv * o.y, du * 0.5, dv * 0.5).xy - 0.5) * ${f1(2 * DMAX)};
  return (c_ax[ci].xyz * s.x + c_ax[ci + 1u].xyz * s.y) * rk + g_dn;
}

@in texA c_det; @in smp skinSamp;
var<private> g_x: vec4f; var<private> g_r: f32; var<private> g_dn: vec3f;

var<private> o4: f32;
fn tri(r: vec3f, w: vec3f, s: f32, L: i32, dx: vec3f, dy: vec3f) -> vec4f {
  var o = vec4f(0); var a = 0.0; var tot = 0.0;
  if (w.x > 0.02) {
    let t = textureSampleGrad(c_det, skinSamp, r.zy * s, L, dx.zy * s, dy.zy * s); let g = t.xy * 2.0 - 1.0;
    o += w.x * vec4f(0, g.y, g.x, t.z); a += w.x * t.w; tot += w.x;
  }
  if (w.y > 0.02) {
    let t = textureSampleGrad(c_det, skinSamp, r.zx * s + 0.37, L, dx.zx * s, dy.zx * s); let g = t.xy * 2.0 - 1.0;
    o += w.y * vec4f(g.y, 0, g.x, t.z); a += w.y * t.w; tot += w.y;
  }
  if (w.z > 0.02) {
    let t = textureSampleGrad(c_det, skinSamp, r.xy * s + 0.71, L, dx.xy * s, dy.xy * s); let g = t.xy * 2.0 - 1.0;
    o += w.z * vec4f(g.x, g.y, 0, t.z); a += w.z * t.w; tot += w.z;
  }
  o4 = a / tot; return o / tot;
}
fn nz(r: vec3f, w: vec3f, s: vec3f, off: f32) -> vec4f {
  let p = r * s + off;
  return w.x * textureSampleLevel(c_det, skinSamp, p.zy, 1, 0.0) + w.y * textureSampleLevel(c_det, skinSamp, p.zx + 0.3, 1, 0.0) + w.z * textureSampleLevel(c_det, skinSamp, p.xy + 0.6, 1, 0.0);
}
var<private> g_dx: vec3f; var<private> g_dy: vec3f;

fn keratin(m0: HideM, r: vec3f, n: vec3f, T: vec3f, Bt: vec3f, au: f32, av: f32, t: f32, wear: f32, seed: f32, kind: f32, fp: f32) -> HideM {
  var m = m0; let isPlate = kind > 17.5; let isHorn = kind < 10.5;
  let k1 = fade(0.06, fp * 0.7); let k2 = fade(0.025, fp * 0.7); let k0 = fade(0.15, fp);
  let s = seed * 37.0;
  var w = pow(abs(n), vec3f(4.0)); w /= (w.x + w.y + w.z);
  let big = hn(vec3f(au * 2.5, av * 3.0, s)) * 0.6 + hn(r * 4.0 + s) * 0.4;
  let wv = av + 0.04 * (hn(vec3f(au * 2.0, av * 4.0, s)) - 0.5);
  let q1 = vec3f(au * 2.5, wv * 11.0, s); let f1 = hn(q1); let g1 = hn(q1 + vec3f(0, 0.35, 0)) - f1;
  let q2 = vec3f(au * 6.0, wv * 28.0, s + 3.0); let f2 = hn(q2); let g2 = hn(q2 + vec3f(0, 0.35, 0)) - f2;
  let stri = (f1 - 0.5) * (0.4 + 0.6 * k1) + 0.6 * (f2 - 0.5) * k2;

  let fq = select(8.0, 5.0, isHorn);
  let ph = au * fq + 3.0 * hn(vec3f(au * 1.5, s, 1.0)) + 1.2 * hn(vec3f(av * 3.0, au, s));
  let rf = fract(ph); let ring = smoothstep(0.0, 0.85, rf) * (1.0 - smoothstep(0.85, 1.0, rf));
  let ra = (1.0 - smoothstep(0.4, 0.95, t)) * fade(1.0 / fq, fp) * 0.5 * smoothstep(0.4, 0.7, hn(vec3f(floor(ph) * 3.1, av * 2.5, s)));
  let crack = (1.0 - smoothstep(0.0, 0.04, abs(hn(vec3f(au * 1.2, wv * 8.0, s + 7.0)) - 0.5))) * smoothstep(0.5, 0.7, hn(vec3f(au * 3.0, wv * 3.0, s))) * k1;

  let fuv = vec2f(au * 0.5, wv * 2.2 + 0.1 * f1) + s; let fdx = vec2f(length(g_dx)) * vec2f(0.5, 2.2);
  let F = textureSampleGrad(c_det, skinSamp, fuv, 2, fdx, fdx.yx);
  let fm = 0.6 * smoothstep(0.45, 0.75, hn(r * 3.0 + s + 11.0)); let flake = (F.z - 0.5) * fm;

  let tt = t + stri * 0.4 + (big - 0.5) * 0.45;
  let tip = smoothstep(0.55, 1.2, tt) * select(0.8, 0.4, isPlate);
  var c = mix(lk_keratin(), lk_dorsal(), select(0.5, 0.4, isHorn)) * (0.8 + 0.4 * seed) * (0.75 + 0.5 * big);
  c = mix(c, lk_tip() * (0.75 + 0.4 * seed), tip * (0.45 + 0.55 * wear));

  let scuff = smoothstep(0.6, 0.8, hn(r * 6.0 + s * 2.0) + 0.15 * wear) * smoothstep(0.2, 0.6, t);
  c = mix(c, lk_tip() * 0.7, scuff * 0.3);
  c *= (1.0 + 0.4 * stri) * (1.0 + (ring - 0.5) * 0.4 * ra) * (1.0 - 0.5 * crack) * (1.0 + 0.4 * flake);

  let Sc = tri(r + 0.03 * (vec3f(f1, big, f2) - 0.5), w, 1.5, 2, g_dx, g_dy);
  let rootw = 1.0 - smoothstep(0.0, select(select(0.4, 0.6, isPlate), 0.16, isHorn), t + (big - 0.5) * 0.25 + (o4 - 0.5) * 0.12);
  let skinC = lk_dorsal() * 1.1 * (0.75 + 0.4 * Sc.w) * (0.9 + 0.2 * o4);
  c = mix(c, skinC, rootw);
  m.alb = max(c, vec3f(0.005)) * lk_kerK();
  let polish = sat(tip + 0.3 * scuff) * (1.0 - rootw);
  m.rough = clamp(mix(0.7, 0.5, polish) + 0.12 * stri + 0.2 * crack - 0.1 * (lk_kerGloss() - 1.0), 0.4, 0.95);
  m.spec = mix(0.12, 0.4, polish) * lk_kerGloss(); m.crown = 0.1 + 0.4 * polish;
  m.glint = 0.05 * polish * k0; m.sheen = 0.0; m.dorsal = 1.0;
  m.occ = (1.0 - 0.35 * crack) * (1.0 - 0.2 * (1.0 - ring) * ra) * mix(0.75 + 0.25 * F.z * fm + 0.15 * (1.0 - fm), 0.7 + 0.3 * Sc.w, rootw);
  m.macroOcc *= 0.8;
  m.thin = 0.1 * tip; m.sunK = mix(select(select(0.7, 0.5, isHorn), 0.55, isPlate) * (0.85 + 0.3 * seed), 0.8, rootw);
  let kd = -Bt * (g1 * 1.3 * k1 + g2 * 0.9 * k2) + T * (rf - 0.5) * 0.5 * ra + (T * (F.x - 0.5) + Bt * (F.y - 0.5)) * 0.8 * fm * (1.0 - 0.6 * polish);
  m.dn = mix(kd, Sc.xyz * select(0.5, 0.25, isHorn), rootw);
  return m;
}

fn hideMat(r_in: vec3f, n: vec3f, a0: vec4f, a1: vec4f, a2: vec4f, kind: f32, fp: f32, du: vec2f, dv: vec2f, Lr: vec3f, comp: f32) -> HideM {
  let m = hideMat0(r_in, n, a0, a1, a2, kind, fp, du, dv, Lr, comp);
  if (kind < 0.5) { return fd_arm(m, r_in, n, fp, Lr); } return m;
}
fn hideMat0(r_in: vec3f, n: vec3f, a0: vec4f, a1: vec4f, a2: vec4f, kind: f32, fp: f32, du: vec2f, dv: vec2f, Lr: vec3f, comp: f32) -> HideM {
  let r = select(r_in, snoutUndo(r_in), kind < 13.5);
  var m: HideM; m.alb = lk_flank(); m.rough = 0.65; m.occ = 1.0; m.macroOcc = a0.z; m.spec = 1.0; m.shadow = 1.0;
  m.sheen = 1.0; m.crown = 0.5; m.sunK = 1.0; m.fillK = 1.0;
  if (kind < 0.5) {

    let A = textureSampleGrad(c_hideA, skinSampClamp, a0.xy, du * 0.65, dv * 0.65);
    let N = textureSampleGrad(c_hideN, skinSampClamp, a0.xy, du * 0.65, dv * 0.65);
    let lod = log2(max(sqrt(length(du) * length(dv)) * ${f1(ATLAS)}, 1e-3));
    let far = smoothstep(3.8, 5.2, lod);
    let ci = u32(a2.z + 0.5) * 2u; let U = c_ax[ci]; let V = c_ax[ci + 1u].xyz;
    let dc = A.rgb * A.rgb;

    let recede = 0.1 * smoothstep(0.015, 0.05, fp); let dist_ = smoothstep(0.015, 0.05, fp);
    let pm = mix(vec3f(mix(dc.x * ${f1(MMAX)}, a1.x, recede), dc.y * 3.0 - 1.5, dc.z), vec3f(a1.x, a1.y, smoothstep(0.4, 0.65, a1.z) * 0.9), far);
    m.dorsal = dorsalW(pm.y);
    let lo = ventralW(pm.y);
    let armr = sat(a1.w);
    let hind = lpS(0.0, 3.0, r.z); let onArm = sat(-g_x.y);

    let soft_ = max(hind, lpS(-2.5, -4.0, r.z) * lpS(-8.0, -7.2, r.z)) * (1.0 - onArm);
    let sk = max(lk_saddles(), 0.0) * mix(1.0 - 0.2 * dist_, 1.1, hind) * (1.0 - soft_ * clamp(0.25 + 0.6 * (hn(r * 1.3 + 5.0) - 0.5), 0.1, 0.45));
    let sad = sat(pm.z * sk); let fore = smoothstep(${f1(ZNECK + 1.5)}, ${f1(ZNECK - 1.5)}, r.z);
    let mac = a2.y * lk_form(); let skullW = smoothstep(${f1(ZHEAD + 0.2 * HLEN)}, ${f1(ZHEAD - 0.1 * HLEN)}, r.z);
    let form = (1.0 + select(0.35, 0.5, mac < 0.0) * mac) * mix(1.0, 0.85 + 0.4 * smoothstep(-0.6, 0.9, n.y), skullW * sat(lk_form()));
    var w = pow(abs(n), vec3f(5.0)); w /= (w.x + w.y + w.z);
    let ax = abs(r.x);
    let N0 = nz(r, w, vec3f(0.09), 0.1) - 0.5; let N1 = nz(r, w, vec3f(0.31), 0.4) - 0.5;
    let crown = sat((0.85 - N.z) / 0.4);
    let jit = pm.x - 1.0;

    var base = regionCol(pm.y);

    let mant = sat(smoothstep(0.0, 1.0, max(g_x.y, 0.0) + 0.35 * jit + 0.25 * N1.x) * lk_mantle()) * (1.0 - 0.5 * lo) * (1.0 - onArm);
    base = mix(base, lk_rust() * (luma(base) / max(luma(lk_flank()), 1e-3)), mant);

    base *= pow(vec3f(0.32, 0.31, 0.33), vec3f(min(pm.z * sk, 1.5)));

    let ext = max(max(lpS(-2.0, -4.4, r.y + 1.2 * N1.y) * step(ax, 4.0), 0.6 * lpS(3.5, 7.5, ax + 0.8 * N1.y) * onArm), 0.5 * lpS(10.0, 15.0, r.z)) * lk_extK();
    base = mix(base, lk_dorsal() * 1.2, sat(ext) * 0.7);
    base *= mix(1.0, lk_hind(), hind * (1.0 - onArm));

    base = mix(base, mix(lk_flank(), lk_dorsal(), 0.45) * vec3f(1.08, 0.98, 0.88) * (1.0 - 0.35 * sat(ext)) * (1.0 - 0.4 * sad), onArm * 0.8);

    let pmc = max(0.25, a1.x + (pm.x - a1.x) * (1.0 + lk_crisp() * dist_));
    m.alb = base * pmc * max(form, 0.35) * mix(1.0, lk_headGain(), fore);
    m.alb *= 1.0 + lk_mottle() * (0.3 * N0.w + 0.2 * N1.z) * (1.0 - 0.6 * onArm) * (1.0 - 0.5 * dist_);
    m.alb *= vec3f(1.0) + lk_huev() * (1.0 - onArm) * (N0.x * vec3f(0.2, 0.0, -0.2) + N0.y * vec3f(-0.06, 0.06, 0.0));

    let gap = sat((0.95 - pm.x) * 2.0) * (1.0 - far) * (1.0 - armr);
    m.alb *= mix(vec3f(1.0), vec3f(1.06, 0.97, 0.94), gap);

    let coat = lk_coat() * crown * (0.4 + 0.6 * armr);
    m.alb = mix(m.alb, m.alb * (1.0 - 0.6) / (1.0 - m.alb * 0.6) * 1.6 * pow(max(m.alb, vec3f(1e-3)) / max(luma(m.alb), 1e-3), vec3f(0.3)), coat);

    let rub = sat(g_x.x * (0.5 + 1.5 * N1.w) + 0.2 * sat(mac) + 0.15 * armr * crown * (0.5 + N1.z)) * (0.3 + 0.7 * crown) * lk_wear() * (1.0 - onArm) * (1.0 - 0.6 * m.dorsal);
    m.alb = mix(m.alb, m.alb * 1.4 + 0.004, sat(rub * 0.4));

    let ash = smoothstep(0.5, 0.95, n.y) * smoothstep(0.0, 0.3, N0.z + 0.5 * N1.x) * (1.0 - 0.7 * crown) * lk_wear() * lk_dust();
    m.alb = mix(m.alb, vec3f(0.10, 0.095, 0.09), sat(0.12 * ash) * (1.0 - onArm));
    g_r = 0.12 * ash - 0.06 * rub;

    let sep = lk_sep() * (0.6 + 0.6 * dist_);
    m.sunK = (1.0 - 0.2 * sad) * (1.0 - 0.25 * sat(-mac)) * (1.0 + 0.12 * sat(mac)) * max(0.3, 1.0 + sep * (0.25 * lo - 0.3 * m.dorsal * (1.0 - onArm) * (1.0 - 0.8 * skullW) - 0.1 * hind - 0.15 * onArm));
    m.fillK = (1.0 + 0.3 * sep * lo) * (1.0 - 0.5 * hind);
    let mo_ = smoothstep(0.3, 0.75, a2.w);
    m.macroOcc = mix(m.macroOcc * (1.0 - 0.35 * sat(-mac)), min(m.macroOcc, 0.6), mo_);
    m.alb = mix(m.alb, vec3f(0.07, 0.038, 0.03), mo_);
    let sl = (N.xy - 0.5) * ${f1(2 * DMAX)};

    let occ_ = mix(sat(1.0 - (1.0 - A.a) * (1.0 + 0.8 * dist_)), 0.92, far);
    let gainK = 1.0 + 0.7 * smoothstep(0.01, 0.04, fp);
    m.rk = gainK * (1.0 - far); m.dn = (U.xyz * sl.x + V * sl.y) * m.rk;
    m.occ = occ_;
    let taper = 0.5 * sat(-a2.w); m.sunK *= 1.0 - 0.35 * taper;
    let filt = smoothstep(0.0, 3.0, lod);
    m.crown = mix(sat((0.85 - N.z) / 0.4), 0.55 + 0.2 * armr, filt * 0.5) * (1.0 - 0.3 * lo);

    m.glint = sat((0.6 - N.z) / 0.24) * (1.0 - smoothstep(1.5, 3.5, lod)) * (1.0 - 0.5 * lo) * (1.0 - taper) * (0.5 + 0.6 * armr) * (1.0 - 0.3 * onArm);
    m.occ *= 1.0 - 0.15 * taper;

    m.rough = max(mix(N.z - 0.04 * filt - 0.04 * armr * lk_armGloss(), 0.55, far), mix(0.34, 0.45, lo)) + 0.05 * onArm;

    m.spec = mix(1.0, lk_dorsalSpecular(), m.dorsal) * mix(0.8, 1.0 + 0.3 * lk_armGloss(), armr) * mix(1.0, 0.8, lo) * (1.0 + 0.8 * N0.y + 0.5 * N1.w) * (1.0 - 0.5 * taper) * (1.0 - 0.35 * sad) * (1.0 - 0.3 * sat(ext)) * (1.0 - 0.45 * onArm) * (1.0 - 0.05 * dist_) * (1.0 - 0.2 * hind) * (1.0 - 0.15 * m.dorsal);
    m.wet = 0.5 * smoothstep(0.34, 0.24, N.z) * (1.0 - far) * smoothstep(0.5, 0.9, a2.w);
    m.thin = 0.25 * (1.0 - armr) * (0.4 + 0.6 * sat(g_x.z));

    m.rough = clamp(m.rough + g_r, 0.3, 1.0);

    let sqz = clamp(comp * 3.5, -1.0, 1.0) * lk_bunch();
    if (g_x.z > 0.05) {
      let amp = sat(sqz) * g_x.z; let str = sat(-sqz) * g_x.z;
      m.dn *= 1.0 + 0.3 * amp - 0.3 * str; m.rk *= 1.0 + 0.3 * amp - 0.3 * str;
      let rest = 0.12 * g_x.z * lk_bunch() * (1.0 - 0.7 * str);
      let fa = min(rest + 0.6 * amp, 0.8);
      if (fa > 0.03) {

        let ax = abs(r.x); let onArm = lpS(1.9, 2.8, ax) * step(-1.0, r.y);
        let onLeg = lpS(-0.8, -1.6, r.y) * step(ax, 4.0);
        let slide = 0.12 * sqz;
        var q = r + vec3f(0.0, 0.0, slide); var w = pow(abs(n), vec3f(5.0)); var dx = g_dx; var dy = g_dy; var mode = 0;
        if (onArm > 0.5) {
          q = vec3f(r.y, r.z, ax + slide); w = pow(abs(n.yzx), vec3f(5.0)); dx = g_dx.yzx; dy = g_dy.yzx; mode = 1;
        }
        else if (onLeg > 0.5) {
          q = vec3f(r.x, r.z, r.y + slide); w = pow(abs(n.xzy), vec3f(5.0)); dx = g_dx.xzy; dy = g_dy.xzy; mode = 2;
        }
        w /= (w.x + w.y + w.z);
        let Wk = tri(q + vec3f(0.0, 0.0, 0.15 * sin(q.y * 2.0 + q.x)), w, 0.36, 0, dx, dy);
        var dd = Wk.xyz; if (mode == 1) { dd = Wk.zxy; } else if (mode == 2) { dd = Wk.xzy; }
        let wh = (Wk.w - 0.5) * fa;
        g_dn = dd * fa * 0.7; m.dn += g_dn; m.occ *= clamp(1.0 + 0.8 * min(wh, 0.0), 0.65, 1.0);
        m.alb *= 1.0 + 0.2 * wh;
      }
    }

    ${DETAIL_PREP}let cg = ${DETAIL_CG}lk_crisp() * smoothstep(0.015, 0.04, fp) * (1.0 - smoothstep(0.07, 0.14, fp)) * (1.0 - 0.7 * skullW) * (1.0 - mo_);
    if (cg > 0.01) {
      let cs_ = 0.5;
      let Cg = tri(r * vec3f(1.0, 1.0, 1.25), w, cs_, 2, g_dx * vec3f(1.0, 1.0, 1.25) * 0.6, g_dy * vec3f(1.0, 1.0, 1.25) * 0.6);
      let cd = Cg.xyz * 0.5 * cg; g_dn += cd; m.dn += cd;
      m.alb *= max(0.4, 1.0 + cg * (0.4 * (Cg.w - 0.6) + 0.2 * (o4 - 0.5)));
      m.occ *= 1.0 - 0.25 * sat(cg) * (1.0 - Cg.w);
    }
    let ms = lk_microShadow() * (1.0 - smoothstep(2.0, 4.0, lod));
    if (ms > 0.0) {
      m.shadow = mix(1.0, microShadow(a0.xy, N.w * ${f1(HMAX)}, U, V, Lr, n, max(lod, 0.0)), sat(ms));
      if (ms > 1.0) { m.shadow = pow(m.shadow, ms); }
    }
    m.alb *= mix(vec3f(0.62, 0.6, 0.58), vec3f(1.0), sat(a0.z));
    m.sheen = (1.0 - m.wet) * m.spec * (1.0 - 0.5 * onArm) * (1.0 - 0.3 * m.dorsal);  m.dorsal *= 1.0 - mo_;
    let pale = lpS(-5.0, -7.0, r.z) * lo; m.sunK *= 1.0 - 0.2 * pale; m.fillK *= 1.0 - 0.2 * pale;
    m.sunK *= 1.0 - 0.1 * skullW - 0.25 * skullW * (1.0 - m.dorsal); m.alb *= 1.0 - 0.12 * skullW;
    m.macroOcc = mix(m.macroOcc, max(m.macroOcc, 0.85), 0.6 * skullW);

    let dry = lpS(-3.2, -4.2, r.y) * step(abs(r.x), 4.0); m.glint *= 1.0 - 0.7 * dry; m.spec *= 1.0 - 0.4 * dry;
    m.sheen *= 1.0 - 0.4 * dry; m.rough = max(m.rough, 0.65 * dry);
    if (r.z < -7.5 && r.z > -8.2 && abs(r.x) > 0.6) {
      let ee = r.yz - vec2f(0.62, -7.84);
      let ear = lpS(1.6, 0.3, length(vec2f((ee.y - 0.35 * ee.x - 0.9 * ee.x * ee.x) / 0.065, ee.x / 0.13)) + (hn(r * 14.0) - 0.5) * 0.5);
      m.alb = mix(m.alb, m.alb * vec3f(0.6, 0.52, 0.47), ear); m.spec *= 1.0 - ear; m.glint *= 1.0 - ear;
      m.sheen *= 1.0 - ear; m.sunK *= 1.0 - 0.25 * ear;
    }
    if (r.z < -7.6 && r.z > -9.1 && abs(r.x) > 0.2) {

      let fe = fcEye(r); let near = fcS(0.75, 0.55, length(fe));
      if (near > 0.0) {
        let ld = fcLid(fe) + (hn(r * 20.0) - 0.5) * 0.01; let wd = max(0.012, fp * 0.55);
        let marg = (1.0 - smoothstep(wd * 0.5, wd * 1.5, ld)) * near;
        let lidS = (1.0 - smoothstep(0.07, 0.12, ld)) * near;
        let sock = fcG(ld, 0.12, 0.07) * near * mix(0.15, 1.0, fcS(-0.08, 0.1, fe.y)) * (0.7 + 0.6 * hn(r * 8.0));
        m.alb = mix(m.alb, m.alb * vec3f(1.0, 0.94, 0.88), lidS * 0.6);
        m.alb *= 1.0 - 0.2 * sock; m.sunK *= 1.0 - 0.3 * sock; m.occ *= 1.0 - 0.3 * sock;
        m.alb = mix(m.alb, vec3f(0.025, 0.017, 0.013), marg * 0.75);
        m.glint *= 1.0 - max(marg, lidS * 0.7); m.spec *= 1.0 - 0.6 * max(marg, sock); m.sheen *= 1.0 - marg;
        m.sunK *= 1.0 - 0.45 * marg;
      }
    }
    if (r.z < -7.95) {

      let along = lpS(-8.02, -8.3, r.z); let dy = r.y - lipY(r.z) - (hn(r * 18.0) - 0.5) * 0.012;
      let wd = max(0.012 + 0.01 * hn(r * 4.0), fp * 0.8);
      let cleft = (1.0 - smoothstep(wd * 0.4, wd * 1.4, abs(dy))) * along;
      let shd = lpS(0.09, 0.0, abs(dy + 0.02)) * along;
      let jawS = lpS(0.0, -0.06, dy) * along;
      m.alb *= 1.0 - 0.08 * jawS;
      m.alb *= 1.0 - 0.1 * shd;
      m.alb = mix(m.alb, vec3f(0.05, 0.03, 0.024), cleft * (0.6 + 0.3 * hn(r * 3.0)));
      m.occ *= 1.0 - 0.45 * max(cleft, 0.5 * shd); m.sunK *= 1.0 - 0.6 * max(cleft, 0.4 * shd); m.spec *= 1.0 - shd;
      m.glint *= 1.0 - shd; m.sheen *= 1.0 - shd;
      let nd = length((vec3f(abs(r.x), r.yz) - vec3f(0.378, 1.10, -10.0)) * vec3f(1.0, 1.3, 0.8));
      let nos = lpS(0.07, 0.025, nd); m.alb = mix(m.alb, vec3f(0.02, 0.014, 0.011), nos * 0.8); m.spec *= 1.0 - nos;
      m.glint *= 1.0 - nos; m.sunK *= 1.0 - 0.7 * nos;

      let tipw = lpS(-9.2, -10.3, r.z); m.alb *= 1.0 - 0.2 * tipw; m.sunK *= 1.0 - 0.2 * tipw;
      m.glint *= 1.0 - 0.5 * tipw;
    }
    ${DETAIL_CALL}return m;
  }
  if (kind > 12.5 && kind < 13.5) {
    let e = a1.xy; let front = select(0.0, 1.0, a1.z > 0.0); let rr = length(e) + (1.0 - front);
    let an = atan2(e.y, e.x); let aa = clamp(fp * 7.0, 0.03, 0.25);
    let fib = hn(vec3f(cos(an) * 7.0, sin(an) * 7.0, rr * 3.0));
    var c = mix(vec3f(0.5, 0.28, 0.06), vec3f(0.2, 0.09, 0.025), smoothstep(0.25, 0.62, rr + (fib - 0.5) * 0.2)) * (0.65 + 0.7 * fib);
    c *= 0.6 + 0.8 * smoothstep(0.3, -0.45, e.y);
    c = mix(c, vec3f(0.02, 0.014, 0.01), smoothstep(0.58 - aa, 0.72 + aa, rr));
    let pw = max(0.13 * (1.0 - 0.5 * sat(abs(e.y) / 0.6)), aa * 0.8);
    let pup = (1.0 - smoothstep(1.0 - aa * 2.0, 1.0 + aa * 2.0, length(vec2f(e.x / pw, e.y / 0.5)))) * (1.0 - 0.4 * smoothstep(0.1, 0.25, aa));
    c = mix(c, vec3f(0.004), pup);

    let ld = fcLid(fcEye(r)); let shade = smoothstep(-0.06, 0.0, ld);
    let top = smoothstep(-0.1, 1.0, e.y / max(a1.w, 0.2));
    c *= (1.0 - 0.75 * shade) * (1.0 - 0.55 * top);
    m.alb = c; m.fillK = 1.0;
    let gr = max(0.08, aa * 0.6);
    m.glint = (1.0 - smoothstep(gr * 0.5, gr * 1.2, length(e - vec2f(0.24, 0.3 * a1.w)))) * front * (0.2 / (0.1 + gr)) * 2.0;
    m.rough = 0.1; m.wet = 1.0 - 0.7 * shade; m.spec = 1.2; m.sheen = 0.0; m.occ = 1.0; m.macroOcc = 1.0;
    return m;
  }
  let au = a0.x; let av = a0.y; let t = a1.x;
  var T = a2.xyz - n * dot(a2.xyz, n); T = T / max(length(T), 0.2); let Bt = cross(n, T);
  if (kind > 19.0) {
    return fd_finger(m, r, n, a0, a1, a2, fp, du, dv, Lr);
    let kn = min(abs(t - 0.3333), abs(t - 0.6667)); let knuckle = 1.0 - smoothstep(0.0, 0.035, kn);
    let row = mix(0.075, 0.05, t); let fd = 0.6 * fade(row, fp * 1.3) * mix(1.0, 0.5, t);
    let wob_ = hn(r * 2.5); let env = 0.45 + 0.75 * hn(r * 1.3 + 4.0);
    let uu = au / row + 1.2 * wob_; let ri = floor(uu); let rh = h21(vec2i(i32(ri), 7));
    let vv = av / (row * 1.5) * (0.8 + 0.4 * rh) + rh * 5.0; let id = h21(vec2i(i32(ri), i32(floor(vv))));
    let q = vec2f(fract(uu), fract(vv)) - 0.5 + (vec2f(id, fract(id * 7.3)) - 0.5) * 0.2;
    let dome = (1.0 - smoothstep(0.1, 0.55, length(q))) * (0.5 + 0.8 * id);
    let tq = vec3f(au * 0.7, av * 9.0, a1.w * 20.0); let s0 = hn(tq); let s1 = hn(tq + vec3f(0, 0.4, 0)) - s0;
    let upk = smoothstep(0.0, 0.8, a1.y);
    var c = mix(lk_flank() * 0.6, lk_dorsal() * 1.1, upk) * vec3f(1.0, 0.97, 0.95) * (0.8 + 0.4 * hn(r * 0.9)) * (0.85 + 0.3 * s0);
    c *= (1.0 - 0.3 * knuckle * (0.6 + 0.8 * wob_)) * mix(1.0, 0.8 + 0.35 * dome + 0.2 * (id - 0.5), fd * env);
    m.alb = mix(c, lk_dorsal() * 0.6, sat(a1.z * 1.5)); m.dorsal = upk;
    m.dn = (T * q.x + Bt * q.y) * 1.0 * dome * fd * env - Bt * s1 * 0.8 * fade(0.04, fp);
    m.occ = 1.0 - 0.12 * (1.0 - sat(dome)) * fd - 0.15 * knuckle;
    m.rough = 0.5 - 0.12 * sat(dome) * fd - 0.06 * knuckle; m.crown = 0.5 + 0.5 * sat(dome) * fd; m.thin = 0.1;
    m.spec = 0.15; m.sunK = 0.45; m.sheen = 0.0; m.macroOcc = 0.6;
    return m;
  }
  let seed = a1.z; let wear = a1.y;
  if ((kind > 16.5 && kind < 18.5) || (kind < 10.5 && a2.w > 0.5)) {
    return keratin(m, r, n, T, Bt, au, av, t, wear, seed, kind, fp);
  }
  m.sheen = 0.5; m.dorsal = select(0.5, 0.0, kind > 11.5 && kind < 12.5); m.crown = 0.7; m.spec = 1.1;
  if (kind > 11.5 && kind < 12.5) {
    let st = hn(vec3f(au * 12.0, av * 30.0, seed * 40.0));
    m.alb = mix(vec3f(0.2, 0.14, 0.08), mix(vec3f(0.33, 0.285, 0.22), vec3f(0.31, 0.23, 0.13), smoothstep(0.6, 0.9, seed)) * (0.85 + 0.25 * seed), smoothstep(0.2, 0.7, t + (st - 0.5) * 0.25));
    m.rough = 0.4; m.occ = 0.85 + 0.15 * t; m.macroOcc = max(m.macroOcc, 0.8); m.thin = 0.3; return m;
  }
  let fd = fade(0.06, fp); let fd2 = fade(0.025, fp);
  let big = hn(vec3f(au * 3.0, av * 4.0, seed * 50.0)) * 0.6 + hn(r * 6.0) * 0.4;
  let fibre = hn(vec3f(au * 1.4, av * 22.0, seed * 31.0));
  let fib2 = hn(vec3f(au * 5.0, av * 55.0, seed * 13.0 + 5.0));
  let furrow = mix(0.5, fibre * 0.65 + fib2 * 0.35, 0.3 + 0.7 * fade(0.1, fp));
  let furG = hn(vec3f(au * 1.4, av * 22.0 + 0.35, seed * 31.0)) - fibre;
  if (kind > 15.5) {
    let w = sat(wear + (big - 0.5) * 0.5);
    m.alb = mix(mix(lk_dorsal(), vec3f(luma(lk_dorsal())), 0.4) * 0.8, vec3f(0.2, 0.18, 0.155), w * 0.7) * (0.75 + 0.5 * furrow);
    m.rough = mix(0.6, 0.45, w); m.dn = Bt * furG * 1.0 * fd + T * (big - 0.5) * 0.3; m.crown = 0.5 + 0.5 * w; return m;
  }
  if (kind > 13.5 && kind < 14.5) {
    let top = sat(smoothstep(0.15, 0.75, t + (big - 0.5) * 0.4) );
    let rub = sat(wear * 1.2 + smoothstep(0.4, 0.9, t) * 0.5 + (big - 0.5) * 0.6);
    let ker = mix(vec3f(0.05, 0.043, 0.036), vec3f(0.14, 0.12, 0.095), rub * 0.6);
    let c = mix(lk_dorsal() * 0.8, ker, 0.3 + 0.6 * top) * (0.75 + 0.5 * seed) * (0.8 + 0.4 * furrow);
    m.alb = c; m.dn = Bt * furG * 0.8 * fd; m.rough = mix(0.75, 0.55, top);
    m.occ = 0.75 + 0.25 * smoothstep(0.0, 0.4, t); m.crown = 0.2 + 0.4 * top; m.spec = 0.6;
    m.sunK = select(0.7, 0.45, r.y < -4.0); return m;
  }
  let horn = kind < 10.5;

  let rfq = select(14.0, 8.0, horn);
  let ph = au * rfq + 5.0 * hn(vec3f(au * 1.8, seed * 20.0, 1.0)) + 1.5 * hn(vec3f(au * 5.0, seed * 7.0, 4.0)) + 1.2 * hn(vec3f(au * 0.8, av * 3.0, seed * 3.0)) + (big - 0.5) * 1.2 + (fibre - 0.5) * 0.5;
  let rf = fract(ph); let rid = h21(vec2i(i32(floor(ph)), i32(seed * 255.0)));
  let tone = smoothstep(0.1, 1.0, t + (furrow - 0.5) * 0.35);
  let tip = smoothstep(0.3, 1.1, t + (furrow - 0.5) * 0.3 + (big - 0.5) * 0.2);
  let seg = smoothstep(0.4, 0.7, hn(vec3f(floor(ph) * 3.7 + au, av * 5.0, seed * 9.0)));
  let ringA = (1.0 - 0.9 * tip) * (0.15 + 0.85 * rid * rid) * seg * select(0.3, 1.0, horn) * (1.0 - smoothstep(0.2, 0.5, fp * rfq));
  let ring = 0.5 - 0.5 * cos(rf * TAU);
  let groove = 1.0 - smoothstep(0.0, 0.35, min(rf, 1.0 - rf));
  let split = (1.0 - smoothstep(0.0, 0.05, abs(hn(vec3f(au * 1.2, av * 10.0, seed * 70.0)) - 0.5))) * smoothstep(0.45, 0.7, hn(vec3f(au * 2.5, av * 3.0, 7.0))) * fd;
  var c = mix(vec3f(0.04, 0.034, 0.03), vec3f(0.07, 0.06, 0.05), tone);
  c = mix(c, vec3f(0.13, 0.115, 0.095), tip * select(0.55, 0.85, horn));
  c *= (0.75 + 0.5 * furrow) * (1.0 + (ring - 0.5) * 0.22 * ringA);
  c = mix(c, vec3f(0.24, 0.21, 0.17), smoothstep(0.55, 0.85, big * 0.8 + wear * 0.5) * 0.15 * (1.0 - tip));
  c *= 1.0 - 0.5 * split;
  m.alb = c; m.rough = mix(0.68, 0.52, tone) + 0.1 * (furrow - 0.5) + 0.08 * groove * ringA; m.crown = 0.4 + 0.4 * tone;
  if (!horn && (kind < 11.5 || r.y < -4.0)) {
    m.sunK = 0.6;
    m.alb = mix(vec3f(0.03, 0.025, 0.02), vec3f(0.065, 0.055, 0.045), tone) * (0.65 + 0.7 * furrow) * (0.85 + 0.3 * seed) * (1.0 + (ring - 0.5) * 0.8 * ringA);
    m.rough = 0.72 + 0.1 * (furrow - 0.5); m.crown = 0.3; m.spec = 0.4; m.sheen = 0.2; m.dorsal = 0.0;
    m.dn = -Bt * furG * 1.6 * fd; return m;
  }
  if (horn) {
    let wv = av + 0.02 * (hn(vec3f(au * 3.0, av * 6.0, seed * 5.0)) - 0.5);
    let f1s = hn(vec3f(au * 4.0, wv * 16.0, seed * 21.0)); let f2s = hn(vec3f(au * 5.0, wv * 34.0, seed * 8.0));
    let k1 = fade(0.05, fp * 0.6); let k2 = fade(0.025, fp * 0.6);
    let stri = (f1s - 0.5) * k1 * 1.4 + (f2s - 0.5) * k2;
    let gs_ = (hn(vec3f(au * 4.0, wv * 16.0 + 0.3, seed * 21.0)) - f1s) * k1 + 0.6 * (hn(vec3f(au * 5.0, wv * 34.0 + 0.3, seed * 8.0)) - f2s) * k2;
    let fq3 = vec3f(au * 6.0 + 2.0 * f1s, wv * 12.0, seed * 3.0); let fl0 = hn(fq3);
    let flake = smoothstep(0.4, 0.7, fl0) * (1.0 - 0.6 * tip);
    let gfl = (smoothstep(0.45, 0.65, hn(fq3 + vec3f(0.25, 0, 0))) - smoothstep(0.45, 0.65, fl0)) * k1;
    let rub = smoothstep(0.45, 0.7, hn(vec3f(au * 3.5, wv * 5.0, seed * 17.0)) + wear * 0.3);
    let crack = 0.7 * (1.0 - smoothstep(0.0, 0.03, abs(hn(vec3f(au * 1.5, wv * 12.0, 4.0)) - 0.5))) * smoothstep(0.45, 0.65, hn(vec3f(au * 4.0, wv * 4.0, 2.0))) * k1;
    m.alb = max((c + vec3f(0.012, 0.01, 0.008)) * (1.0 + 0.4 * stri) * (0.88 + 0.25 * flake) * (1.0 - 0.5 * crack), vec3f(0.005));
    m.alb = mix(m.alb, vec3f(0.16, 0.14, 0.115) * (0.8 + 0.5 * (stri + 0.4)), rub * 0.2);
    m.rough = clamp(mix(0.8, 0.62, rub) - 0.15 * stri + 0.2 * crack, 0.55, 0.95); m.sunK = 0.6; m.spec *= 0.6;
    m.crown = sat(0.5 + stri + 0.3 * rub);

    let rootw = 1.0 - smoothstep(0.18, 0.4, t + (big - 0.5) * 0.12 + (furrow - 0.5) * 0.08);
    m.alb = mix(m.alb, mix(lk_dorsal(), lk_flank(), 0.35) * 1.1 * (0.8 + 0.4 * big), rootw * 0.85);
    m.occ = 1.0 - 0.4 * crack; m.thin = 0.1 * tip;
    m.dn = -Bt * gs_ * 1.4 - T * gfl * 0.6 + T * sin(rf * TAU) * 0.2 * ringA;
    return m;
  }
  m.dn = T * sin(rf * TAU) * 0.2 * ringA - Bt * furG * 1.0 * fd * (1.0 - 0.6 * tip);
  m.occ = 1.0 - 0.1 * groove * min(ringA, 1.0); m.thin = 0.1 * tip;
  return m;
}
`;

export const SKIN_WGSL = SKIN_WGSL0 + FINGER_WGSL;
