//
import { SPECIES, albedoOf, transmitK, barkOf, barkTable } from './catalog.js';
import { SPEC, K } from './grow.js';
import * as SH from './shaders.js';
import { DOF_WGSL, SOFT0, SOFT1, blurAt } from './dof.js';

export const API = 1;
export const STRIDE = 24;
export const ELEM = {
  cx: 0,
  cy: 1,
  cz: 2,
  w: 3,
  ax: 4,
  ay: 5,
  az: 6,
  bend: 7,
  kind: 8,
  area: 9,
  tone: 10,
  flex: 11,
  phase: 12,
  limb: 13,
  parent: 14,
  nx: 15,
  ny: 16,
  nz: 17,
  ao: 18,
  count: 19,
  relief: 20,
};

const level = (L, mean) => ({ n: L.n, d: L.d, tau: L.tau, mean });

export function protoOf(B, spec, index) {
  const g = B.g,
    limbs = g.limbs || [];
  return {
    index,
    species: spec.species,
    kind: SPEC[spec.species]?.kind ?? K.WOOD,
    spec,
    hero: spec.hero != null,
    cls: spec.cls,
    form: g.form,
    charred: spec.form === 'charred',
    H: g.H,
    radius: g.Lmax,
    bound: B.R0,
    r0: g.r0,
    crownBase: g.crownBase,
    crownTop: g.crownTop,
    area: B.totalA,
    extinction: B.ext,
    bark: barkOf(g, false),
    foliage: B.F.map((L, k) => level(L, B.levels[k].mean)),
    wood: B.W.map((L) => level(L, 0)),
    limbs: limbs.map((l) => ({ x: l.x, y: l.y, z: l.z, len: l.len, phase: l.phase / 6.2832, freq: l.freq })),
    trunks: g.trunks.map((t) => ({
      pts: t.pts,
      dead: t.dead || 0,
      deadFrom: t.deadFrom,
      char: t.char || 0,
      sub: !!t.sub,
      log: !!t.log,
    })),
    gpu: { first: B.ebase, levels: B.levels.map((l) => ({ first: B.ebase + l.first, foliage: l.nf, count: l.count })) },
  };
}

export function instOf(i, o) {
  const { trees, inst, xf, F, I } = o,
    f = i * 40,
    t = trees[i],
    q = inst[i];
  const v = (k, n = 3) => Array.from(F.subarray(f + k, f + k + n));
  return {
    index: i,
    tree: t,
    proto: q.a,
    species: SPECIES[I[f + 25]],
    hero: !!t.hero,
    pos: v(0),
    scale: q.k,
    scaleXZ: q.kw,
    yaw: q.yaw,
    xf: Array.from(xf.subarray(i * 12, i * 12 + 12)),
    albedo: v(16),
    fill: F[f + 19],
    transmit: [F[f + 7], F[f + 11], F[f + 15]],
    tint: t.tint || [1, 1, 1],
    H: F[f + 20],
    radius: F[f + 21],
    seed: F[f + 22],
    windSeed: F[f + 22] * 1000,
    sunIndex: F[f + 23],
    charred: (I[f + 27] & 1) === 1,
    crownBase: F[f + 28],
    crownTop: F[f + 29],
    openness: F[f + 30],
    farSun: F[f + 31],
    neighbours: [v(32, 4), v(36, 4)],
  };
}

//
export const AGG_WGSL = /*wgsl*/ `
fn trAggPx(T: Tree, cam: vec4f) -> f32 { return T.info.x * (cam.w / max(distance(T.p.xyz + select(vec3f(0.0, T.info.x * 0.5, 0.0), vec3f(0.0), T.id.y == 5u), cam.xyz) - T.info.y * 0.5, 1.0)); }
// Projected size over the handoff size: below 1 agg draws the tree.
fn trAggRel(T: Tree, cam: vec4f, h: vec4f) -> f32 { if ((T.id.w & 2u) == 0u || h.x <= 0.0) { return 1e9; } return trAggPx(T, cam) / (h.x * (1.0 + h.z * (T.info.z * 2.0 - 1.0))); }
fn trAggTakes(T: Tree, cam: vec4f, h: vec4f) -> bool { return trAggRel(T, cam, h) < 1.0; }
// 0..1 weight of agg's picture, and of the skeleton path's
fn trAggIn(T: Tree, cam: vec4f, h: vec4f) -> f32 { let r = trAggRel(T, cam, h); if (r >= 1.0) { return 0.0; } if (h.y <= 0.0) { return 1.0; } return saturate((1.0 - r) / h.y); }
fn trAggKeep(T: Tree, cam: vec4f, h: vec4f) -> f32 { let r = trAggRel(T, cam, h); if (r >= 1.0) { return 1.0; } if (h.y <= 0.0) { return 0.0; } return saturate((r - 1.0 + h.y) / h.y); }
`;
export const REF_LOD = {
  lod: 1.4,
  sub: 2.8,
  split: 2.4,
  bias: 0.35,
  tiers: [1, 8, 32, 160],
  splitMax: 32,
  subMax: 160,
  w0: 1.4,
  w1: 1.2,
  minCount: 3,
  budget: 32e6,
  windPx: 5,
};
export function aggPx(F, I, i, cam) {
  const o = i * 40,
    H = F[o + 20],
    y = F[o + 1] + (I[o + 25] === 5 ? 0 : H * 0.5);
  return (H * cam[3]) / Math.max(Math.hypot(F[o] - cam[0], y - cam[1], F[o + 2] - cam[2]) - F[o + 21] * 0.5, 1);
}
export function aggRel(F, I, i, cam, h) {
  const o = i * 40;
  if (!(I[o + 27] & 2) || !(h[0] > 0)) return 1e9;
  return aggPx(F, I, i, cam) / (h[0] * (1 + h[2] * (F[o + 22] * 2 - 1)));
}

function blurOf(F, I, i, cam, d) {
  const f = i * 40;
  return blurAt(F[f], F[f + 1] + (I[f + 25] === 5 ? 0 : F[f + 20] * 0.5), F[f + 2], cam, d);
}

export function makeSrc(o) {
  const protos = o.built.map((B, k) => protoOf(B, o.specs[k], k));
  const users = new Int32Array(protos.length);
  for (const q of o.inst) users[q.a]++;
  protos.forEach((p, k) => {
    p.users = users[k];
  });
  let cache = null;
  const light = SH.LIGHT(false) + SH.LIGHT_ELEM(o.look);
  return {
    api: API,
    quality: o.quality,
    //
    N: o.trees.length,
    F: o.F,
    I: o.I,
    eu: o.eu,
    specs: o.specs,
    built: o.built,
    uf: o.uf,
    bufU: o.gpu.uniform,
    bufI: o.gpu.instances,
    bufE: o.gpu.elements,
    bufT: o.gpu.trunks,
    bufA: o.gpu.archs,
    bufTF: o.gpu.frames,
    frameBGL: o.gpu.frameBGL,
    frameBG: o.gpu.frameBG,
    sun: o.sun,
    sunEl: o.sunEl,
    sunAz: o.sunAz,
    stats: o.stats,
    refLod: REF_LOD,
    //
    species: SPECIES,
    kinds: K,
    stride: STRIDE,
    ELEM,
    protos,
    instance: (i) => instOf(i, o),
    get instances() {
      return cache || (cache = o.trees.map((_, i) => instOf(i, o)));
    },
    palette: { albedoOf, transmitK, barkOf, bark: barkTable() },
    light: { look: o.look, grad: o.grad },
    wind: o.wind,
    //
    //
    defocus: (fr) => {
      const d = o.dof.peek(fr);
      return { k: Math.hypot(d[0], d[1], d[2]), focus: d[3], params: d };
    },
    dof: {
      params: o.dof.d,
      soft: [SOFT0, SOFT1],
      radius: (i) => blurOf(o.F, o.I, i, o.uf, o.dof.d),
      amount: (i) => {
        const x = Math.min(1, Math.max(0, (blurOf(o.F, o.I, i, o.uf, o.dof.d) - SOFT0) / (SOFT1 - SOFT0)));
        return x * x * (3 - 2 * x);
      },
    },
    wgsl: {
      common: SH.COMMON + SH.SHARED + SH.OUTS + AGG_WGSL + DOF_WGSL,
      light,
      strand: (S) => SH.STRAND(S, false),
      trunkMove: o.wind.wgsl,
    },
  };
}
