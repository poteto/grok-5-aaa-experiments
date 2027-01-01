import { spent as __spent } from '../join-trim/spent.js';

import { createLighting as createCore, precompileKernels, precompileBake, LOOK } from './core.js';
import { expectBake, noteGeometry } from './baked.js';
import { BAKE } from './baked-index.js';
import { intake, arrangeAhead } from './layout.js';
import { createShadows, shadowCode } from './gi/save/shadows.js';
import { luminance } from './lamps.js';
import { slideLights } from './steady.js';
import { gradeCode, gradeParams, exposureFrom as exposure } from './grade.js';
import { resolveLook } from './look.js';
import { attachFinish, finishHooks, finishGrade } from '../layers/engine/finish.js';
import { planWork, workAt } from './work.js';
import { closeShot, closeLook, fieldAxis, nearMelt } from './clean.js';
import { yardLights } from './yardlight.js';
import { RISE, riseOf, riseAt, riseTrims, packRise } from './rise.js';
import { yardLookOf, yardTrims, yardClose } from './yardlook.js';
import { isFlood, makeRig, rigTrims, capTrims, packRig } from './rig.js';
import { attachShotKernels } from './specialize.js';
import { leanEngine as giSaveLean } from './gi/save/engine.js';
const K = 6;
const nm = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const E = (binding, x) => ({ binding, visibility: 4, ...x });
const FT = { texture: {} },
  UT = { texture: { sampleType: 'unfilterable-float' } },
  IT = { texture: { sampleType: 'uint' } };
let ACTIVE = null;

export const CLEAN_REFLECTIONS = true;

export const STEADY_SLOTS = true;
const GNAMES = ['normal', 'albedo', 'emission', 'depth', 'id'];
const hostCode = (N, shared, src) =>
  (shared
    ? /* wgsl */ `
fn hostInst(px: vec2i) -> u32 { ${src ? 'return select(0u, textureLoad(gt_source, px, 0).a, (textureLoad(gt_id, px, 0).x & 255u) >= 32u);' : 'return 0u;'} }
fn hostD(px: vec2i) -> f32 { return g_depth(px); }
fn hostG(px: vec2i) -> LtG { let g = g_load(px); return LtG(g.depth, g.n, g.rough, g.albedo, g.metal, g.emit * ${K}.0, g.occl, 1.0 - g.selfShadow, false); }
`
    : /* wgsl */ `
@group(0) @binding(16) var hN: texture_2d<f32>;
@group(0) @binding(17) var hA: texture_2d<f32>;
@group(0) @binding(18) var hE: texture_2d<f32>;
@group(0) @binding(19) var hD: texture_2d<f32>;
@group(0) @binding(20) var hI: texture_2d<u32>;
@group(0) @binding(25) var<storage, read> hAnchor: array<u32>;
${src ? '@group(0) @binding(26) var hSrc: texture_2d<u32>;\nfn hostInst(px: vec2i) -> u32 { return select(0u, textureLoad(hSrc, px, 0).a, (textureLoad(hI, px, 0).x & 255u) >= 32u); }' : 'fn hostInst(px: vec2i) -> u32 { return 0u; }'}
fn hostD(px: vec2i) -> f32 { return textureLoad(hD, px, 0).x; }
fn hostG(px: vec2i) -> LtG {
  let A = textureLoad(hN, px, 0); let B = textureLoad(hA, px, 0); let C = textureLoad(hE, px, 0); let I = textureLoad(hI, px, 0).x; let k = I & 255u; let m = I >> 16u;
  var mv = m != 0u || (k > 1u && k <= 16u) || k >= 33u;
  //                                                                      
  if (k == 33u && m < arrayLength(&hAnchor) && hAnchor[m] != 0u) { mv = false; }
  return LtG(hostD(px), normalize(A.xyz + vec3f(0, 1e-7, 0)), A.w, B.rgb * B.rgb, B.a, C.rgb * ${K}.0, C.a, 1.0 - f32((I >> 8u) & 255u) / 255.0, mv);
}
`) + shadowCode(N, 21);
const FALLBACK = /* wgsl */ `
fn of_brdf(g: G, V: vec3f, L: vec3f, lr: f32) -> vec3f { return ltBrdf(g.n, V, L, g.albedo * (1.0 - g.metal), g.metal, mix(vec3f(g.f0), g.albedo, g.metal), clamp(g.rough * g.rough + min(lr / 3.0, 0.3), 0.02, 1.0)); }
fn of_ambient(g: G, V: vec3f, irr: vec3f, env: vec3f) -> vec3f { let nv = max(dot(g.n, V), 1e-3); return g.albedo * (1.0 - g.metal) * irr * g.occl * (1.0 - ltEnvBrdf(vec3f(0.04), g.rough, nv).x) + env * ltEnvBrdf(mix(vec3f(g.f0), g.albedo, g.metal), g.rough, nv) * mix(0.35, 1.0, g.occl); }`;

const lean = (src) =>
  src.replace(/var<private>\s+(\w+)\s*:\s*(array<[^>]*>)\s*=/g, (m, n, t) =>
    new RegExp(n + '\\s*(\\[[^\\]]*\\])?\\s*[-+*/]?=[^=]|&' + n).test(src.replace(m, '')) ? m : `const ${n}: ${t} =`,
  );
const hooks = (code) =>
  code +
  /* wgsl */ `
@group(0) @binding(24) var hS: texture_storage_2d<rgba16float, write>;
var<private> hkG: G;
fn hkBegin(px: vec2i) { hkG = g_load(px); hkG.rough = clamp(hkG.rough * ltF.k1.z, 0.0, 1.0); }
fn hkDirect(n: vec3f, v: vec3f, l: vec3f, a: f32, lr: f32) -> vec3f { if (!ltClean()) { return min(of_brdf(hkG, v, l, lr), vec3f(200.0)); }
  let k = ltK6(4); var g = hkG; g.aniso *= 1.0 - k.x; var o = min(of_brdf(g, v, l, select(lr, lr + k.y, lr < 0.01)), vec3f(200.0));
  if (k.z > 0.0 && lr < 0.01) { let d = g.albedo * ((1.0 - g.metal) * max(dot(n, l), 0.0) * 0.3); o += max(o - d, vec3f(0)) * k.z; }
  return o; }
fn hkIndirect(E: vec3f, env: vec3f, ao: f32) -> vec3f { var g = hkG; g.occl = ao; return of_ambient(g, g.V, E, env * ltF.k1.w); }
fn hkOut(px: vec2i, c: vec3f, sh: f32, ao: f32) {
  var o = c / ${K}.0;
  //                                                         
  if (all(abs(o) < vec3f(1e30))) { o = clamp(o, vec3f(0), vec3f(8000.0)); }
  textureStore(out_, px, vec4f(o, 1.0)); textureStore(hS, px, vec4f(sh, ao, 0, 1));
}`;

function framed(info) {
  const f = info.focus,
    c = info.camera;
  if (!c) return f;
  const seen = dist(c.position, f.center) * Math.tan((c.fovY * Math.PI) / 360) * 1.8;
  return { center: f.center, radius: Math.max(f.radius, Math.min(seen, f.radius * 4)) };
}
function hostOf(ctx, C, N) {
  const omit = ['motion'];
  const entries = [
    E(16, FT),
    E(17, FT),
    E(18, FT),
    E(19, UT),
    E(20, IT),
    E(21, { buffer: {} }),
    E(22, { texture: { sampleType: 'depth', viewDimension: '2d-array' } }),
    E(23, { sampler: { type: 'comparison' } }),
    E(25, { buffer: { type: 'read-only-storage' } }),
  ];
  const gw = ctx.wgsl(1, { omit }),
    src = !!ctx.formats?.source && /gt_source/.test(gw) && /gt_id/.test(gw);
  if (src) entries.push(E(26, IT));
  const useOwn = C.brdf === false || !ctx.brdf;
  const host = {
    trace: hostCode(N, false, src),
    shade: hostCode(N, true, src),
    hooks: { decl: finishHooks(hooks(gw + '\n' + (useOwn ? FALLBACK : lean(ctx.brdf))), ctx.config) },
    traceEntries: entries,
    shadeEntries: [...entries.slice(5, 8), E(24, { storageTexture: { format: 'rgba16float' } })],
    sky: 'textureStore(out_, px, vec4f(0)); textureStore(hS, px, vec4f(1));',
    skyGroupLayout: ctx.layout(omit),
  };
  giReflHost(host);
  return { omit, src, useOwn, host };
}

const AHEAD = new WeakMap();
const shotList = ({ shots, film }) =>
  shots.map((info, i) => ({
    info,
    shot: info.shot || film.shots[i],
    i,
    t: (info.t0 + info.t1) / 2,
    dir: nm(info.sunDir),
    focus: info.focus,
    area: framed(info),
    rot: info.skyRotation || (info.shot || film.shots[i]).planet?.rotation || null,
  }));
async function intakeScene(scene, C, shots) {
  const b = scene.bounds;
  const regions = [];
  for (const s of shots.slice().sort((p, q) => p.area.radius - q.area.radius)) {
    const f = s.area;
    let r = regions.find((r) => dist(r.center, f.center) < r.half * 0.5 && f.radius < r.half * 1.3);
    if (!r) {
      if (f.radius > (dist(b.min, b.max) / 2) * 0.45 && !C.regions) continue;
      if (regions.length >= 7) continue;
      r = { center: [...f.center], half: f.radius, cell: f.radius / (C.cells || 20) };
      regions.push(r);
    }
    s.region = r;
  }
  if (!regions.length) {
    const f = shots[0].area;
    regions.push({ center: [...f.center], half: f.radius, cell: f.radius / 30 });
  }
  const regs = C.regions || regions,
    big = regs[regs.length - 1];
  let merged = giSaveOff
    ? null
    : await scene.geometry({
        lod: C.lod ?? 2,
        ...(C.prefer ? { prefer: C.prefer } : {}),
        ...(C.skinColor ? { skinColor: true } : {}),
      });
  if (C.regions)
    for (const s of shots)
      s.region = { center: C.regions[0].center, half: [].concat(C.regions[0].half)[0], cell: C.regions[0].cell };
  const insts = scene.instances || [],
    anchor = new Uint32Array(insts.length + 4);
  const times = shots.flatMap((s) => [s.info.t0 + 0.05, s.t, s.info.t1 - 0.05]);
  const same = (A, B, tol) => A.every((v, k) => Math.abs(v - B[k]) < (k >= 12 && k < 15 ? tol : 0.01));
  const meshes = [],
    anchored = new Set();
  const inMerged = new Set((merged?.ranges || []).map((r) => r.id));
  if (!giSaveOff && scene.poseAt && scene.visibleAt)
    for (const [ix, I] of insts.entries()) {
      if (!I.moving || !I.model?.mesh) continue;
      if (inMerged.has(I.id)) {
        anchor[(I.index ?? ix) + 1] = 1;
        anchored.add(I.id);
        continue;
      }
      if (I.shots || I.spec?.variantOf != null) continue;
      const size = dist(I.bounds.min, I.bounds.max),
        tol = Math.max(0.05, size * 0.01);
      if (size < 20) continue;
      try {
        const m0 = Array.from(scene.poseAt(I.id, times[0]));
        if (!times.every((t) => scene.visibleAt(I.id, t) && same(m0, Array.from(scene.poseAt(I.id, t)), tol))) continue;
        const m = (I.lods || []).filter(Boolean).pop() || I.model;
        const still = new Set(
          (I.groups || ['root']).filter((g) => {
            const g0 = Array.from(scene.poseAt(I.id, times[0], g));
            return times.every((t) => same(g0, Array.from(scene.poseAt(I.id, t, g)), tol * 2));
          }),
        );
        const own = (I.model.lights || []).length > 0,
          parts = (m.parts || [])
            .filter((p) => still.has(p.group || 'root') && p.role !== 'melt')
            .map((p) => (p.emit ? { ...p, noFixture: own || p.role !== 'lamp' } : p));
        if (!parts.length) continue;
        meshes.push({
          mesh: m.mesh,
          parts,
          doubleSided: !!m.doubleSided,
          transform: Array.from(scene.poseAt(I.id, times[0], [...still][0])),
        });
        anchor[(I.index ?? ix) + 1] = 1;
        anchored.add(I.id);
      } catch (e) {
        /*               */
      }
    }
  if (!merged?.positions?.length) merged = null;
  else {
    merged = { ...merged, emitScale: K };
    for (const r of merged.ranges || [])
      if (scene.get?.(r.id)?.model?.doubleSided)
        (merged.two ||= new Uint8Array(merged.indices.length / 3)).fill(1, r.start / 3, (r.start + r.count) / 3);
  }
  const sol = scene.solids || {};
  const pal = (sol.materials || [[0.35, 0.35, 0.35, 0.5, 0.1]]).map((m) =>
    m[5] ? [...m.slice(0, 5), m[5].map((v) => v * K)] : m,
  );
  const bc = b.min.map((v, k) => (v + b.max[k]) / 2),
    bh = Math.max(...b.min.map((v, k) => (b.max[k] - v) / 2));
  const probes = [
    bh < 2500 && big.half < bh * 0.3
      ? { center: bc, half: bh * 1.05, n: 8 }
      : { center: big.center, half: big.half * 1.8, n: 10 },
  ];
  const order = shots
    .slice()
    .sort((p, q) => (q.shot.buildFirst ? 1 : 0) - (p.shot.buildFirst ? 1 : 0) || p.area.radius - q.area.radius);
  for (const s of order) {
    const f = s.area;
    let j = probes.findIndex((p, i) => i > 0 && dist(p.center, f.center) < p.half * 0.5 && f.radius < p.half * 1.2);
    if (j < 0 && probes.length < 6 && f.radius * 1.5 < probes[0].half * 0.6) {
      j = probes.length;
      probes.push({ center: [...f.center], half: f.radius * 1.4, n: 7 });
    }
    s.probes = j > 0 ? [j, 0] : [0, -1];
  }
  if (C.bayProbes) {
    probes.length = 0;
    probes.push(...C.bayProbes);
    for (const s of shots) s.probes = s.shot.look?.dom ? [1, 0] : [0, -1];
  }
  return {
    b,
    regs,
    big,
    meshes,
    merged,
    sol,
    pal,
    anchor,
    anchored,
    probes,
    marks: shots.map((s) => [s.region, s.probes]),
  };
}
const shape = (L) => ({
  solids: L.sol.data?.length ? L.sol.data : null,
  count: L.sol.count,
  materials: L.pal,
  meshes: L.meshes,
  merged: L.merged,
  meshEmitScale: K / Math.PI,
  bounds: L.b,
  regions: L.regs,
  focus: L.regs.map((r) => ({ center: r.center, radius: r.half })),
  probes: L.probes,
});

const fastLayout = (config) => ({ ...config?.perfConfig, ...globalThis.__cfg?.perfConfig }).fastLayout !== false;
let giSaveOff = false;
export function prepareScene(ctx) {
  giSaveOff = giSaveLean(ctx);
  const C = resolveLook(ctx.config);
  if (C.ahead === false || typeof Worker === 'undefined') return;
  const fast = fastLayout(ctx.config);
  const p = intakeScene(ctx.scene, C, shotList(ctx)).then((L) => {
    /*defer-gi*/ if (giSaveOff && !C.keep && !globalThis.__lightBake && ctx.film?.shots?.length) {
      expectBake(ctx, C);
      return L;
    }
    const regs = L.regs,
      d = shape(L),
      G = intake(d),
      n = C.entries || Math.min(110000, 40000 + 10000 * regs.length);
    let job = fast ? arrangeAhead(G, d, n) : null;
    const early = expectBake(ctx, C);
    if (!noteGeometry(G, d) && early) precompileBake(ctx.device);
    job ||= arrangeAhead(G, d, n, false);
    L.ahead = () => job;
    return L;
  });
  p.catch(() => {});
  AHEAD.set(ctx.shots, p);
}
async function layoutFor(ctx, C, shots) {
  giSaveOff = giSaveLean(ctx);
  const p = AHEAD.get(ctx.shots);
  AHEAD.delete(ctx.shots);
  const L = p && (await p.catch(() => null));
  if (!L) return intakeScene(ctx.scene, C, shots);
  shots.forEach((s, i) => {
    const [region, probes] = L.marks[i];
    if (region) s.region = region;
    s.probes = probes;
  });
  return L;
}

export const EARLY_START = true;
export async function precompile(ctx) {
  const C = resolveLook(ctx.config),
    n = ctx.film?.shots?.length || 1;
  const defer = expectBake(ctx, C) || ctx.early || giSaveLean(ctx);
  const first = precompileKernels(ctx.device, null, defer);
  const brdf = (await ctx.materials)?.brdf || null;
  await Promise.all([
    first,
    precompileKernels(
      ctx.device,
      Object.assign(hostOf({ ...ctx, brdf }, C, C.shadowSize || (n > 3 ? 2048 : 4096)).host, {
        giSave: giSaveLean(ctx),
      }),
      defer,
    ),
  ]);
}

export function precompileEarly(ctx) {
  const C = resolveLook(ctx.config);
  if (!BAKE || C.baked === false || C.keep || globalThis.__lightBake) return;
  precompile({ ...ctx, early: true }).catch(() => {});
}
export async function createLighting(ctx) {
  if (ctx.ready) await ctx.ready.sky;
  const C = resolveLook(ctx.config),
    { device, scene, film, sky } = ctx;
  ACTIVE = { C };
  const shots = ctx.shots.map((info, i) => ({
    info,
    shot: info.shot || film.shots[i],
    i,
    t: (info.t0 + info.t1) / 2,
    dir: nm(info.sunDir),
    focus: info.focus,
    area: framed(info),
    rot: info.skyRotation || (info.shot || film.shots[i]).planet?.rotation || null,
  }));
  const suns = [],
    tint = C.sunTint || [1, 1, 1],
    sunGain = K * (C.sunScale ?? 1);
  for (const s of shots) {
    const irr = s.info.irradiance;
    let j = suns.findIndex(
      (q) => dist(q.dir, s.dir) < 0.01 && dist(q.irr, irr) < 0.05 && (C.oneSun || String(q.rot) === String(s.rot)),
    );
    if (j < 0) {
      j = suns.length;
      suns.push({
        dir: s.dir,
        irr: [...irr],
        color: irr.map((v, k) => v * tint[k] * sunGain),
        rot: s.rot,
        envTint: C.envTint || [1, 1, 1],
        envGain: K * Math.max(0.25, s.info.strength ?? 1),
        shot: s.i,
      });
    }
    s.sun = j;
  }
  const ssets = [];
  for (const s of shots) {
    let w = s.info.shadow.slice().sort((p, q) => q.half - p.half);
    while (w.length < 3) w.unshift(w[0]);
    w = [w[0], w[w.length - 2], w[w.length - 1]];
    if (w[0].half === w[2].half && !C.keepShadow) {
      const sub = s.info.camera?.subject || s.focus.center,
        h = w[0].half;
      w = [
        w[0],
        { center: [...sub], half: h * 0.55 },
        {
          center: [...sub],
          half: Math.min(h * 0.28, Math.max(h * 0.12, (s.shot.animation?.focus?.radius || 0) * 1.3)),
        },
      ];
    }
    const mw = s.info.moverShadow || w[1];
    let j = ssets.findIndex(
      (q) => q.sun === s.sun && dist(q.windows[2].center, w[2].center) < 1e-3 && q.windows[2].half === w[2].half,
    );
    if (j < 0) {
      j = ssets.length;
      ssets.push({
        sun: s.sun,
        dir: s.dir,
        windows: w,
        moving: mw,
        shot: s.i,
        lit: s.info.irradiance.some((x) => x > 1e-3) || s.info.bakeSun > 1e-3,
      });
    }
    s.set = j;
  }
  const __n0 = ssets.length;
  {
    const q = shots.find((s) => s.shot.id === 'wide'),
      k = q && shots.find((s) => s !== q && s.sun === q.sun && s.set !== q.set);
    if (k && !shots.some((s) => s !== q && s.set === q.set)) {
      const gone = q.set,
        to = k.set;
      ssets.splice(gone, 1);
      for (const s of shots) {
        if (s === q) s.set = to;
        if (s.set > gone) s.set--;
      }
    }
  }
  const b = scene.bounds,
    ext = dist(b.min, b.max) / 2;
  const N = C.shadowSize || (__n0 > 3 ? 2048 : 4096);
  const shP = createShadows(device, ctx, ssets, {
    N,
    depthR: Math.min(30000, Math.max(2000, ext * 4)),
    moving: ctx.hasMovers ?? true,
  });
  shP.catch(() => {});
  const L = await layoutFor(ctx, C, shots),
    { regs, big, anchor, anchored } = L;
  const ab = device.createBuffer({ size: anchor.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(ab, 0, anchor);
  const planKind = new Map((ctx.plan?.lights || []).map((l, i) => [l.id ?? 'plan' + i, l.kind]));
  const fxOn = ctx.config?.fx === 'next';
  let meltTrim = 1;
  const fromFx = (l, fromPlan) => fxOn && !fromPlan && !l.source && /^(melt|weld|plume|debris):/.test(String(l.id));
  const YL = yardLights(scene, shots, C, K, L);
  const convert = (l, i) => {
    if (YL) {
      const y = YL.convert(l);
      if (y !== undefined) return y;
    }
    const fromPlan = l.source ? l.source === 'plan' : planKind.has(l.id),
      kind =
        (fromPlan && (!l.kind || l.kind === 'practical') && planKind.get(l.id)) ||
        l.kind ||
        (l.end ? 'melt' : 'practical');
    let g = C.gain[kind] ?? 1;
    if (g <= 0) return null;
    const r0 = l.radius ?? 0.5,
      range = l.range || 10;
    let col = Array.from(l.color);
    const y = luminance(col);
    if (!(y > 0)) return null;
    const fx = fromFx(l, fromPlan);
    const sat = (C.sat[kind] ?? 1) * (fx && kind === 'melt' ? 0.85 : 1);
    if (sat !== 1) col = col.map((v) => Math.max(0, y + (v - y) * sat));
    const hue = C.tint[kind];
    if (hue && !fromPlan) {
      const c2 = col.map((v, k) => v * hue[k]),
        y2 = luminance(c2) || 1,
        y1 = luminance(col);
      col = c2.map((v) => (v * y1) / y2);
    }
    const soft = fromPlan
      ? r0 * (kind === 'melt' ? (C.planSoft ?? 1) : kind === 'weld' ? (C.planSoftWeld ?? 1) : 1)
      : Math.max(r0, range * (C.soften[kind] ?? 0));
    const stop = kind === 'melt' ? (fromPlan ? r0 * 0.6 : r0 * (C.meltStop ?? 3.5)) : fromPlan ? r0 * 0.3 : r0 * 1.5;
    const outer = Array.isArray(l.cone) ? l.cone[1] : l.cone;
    g *= K * (fromPlan ? (C.planGain?.[kind] ?? 1) : fx ? (kind === 'melt' ? meltTrim : (C.fxGain?.[kind] ?? 1)) : 1);
    return {
      id: l.id ?? 'i' + i,
      group: l.group,
      kind,
      r0,
      fx,
      pos: l.position || l.pos,
      end: l.end || null,
      color: col.map((v) => v * g),
      radius: soft,
      range: range * Math.max(1, Math.sqrt(C.gain[kind] ?? 1)) * (C.reachK[kind] ?? 1),
      stop,
      dir: l.direction && outer ? l.direction : null,
      cone: l.direction && outer ? Math.cos(outer) : null,
      spillR: fromPlan && kind === 'melt' ? r0 * (C.planSpill ?? 0.8) : 0,
      priority: l.priority || 0,
      flood: fromPlan && C.rig !== false && isFlood({ kind, end: l.end, dir: l.direction, range }),
      fixed:
        l.static === true || (l.static === false && kind === 'lamp' && anchored.has(String(l.id).replace(/:\d+$/, ''))),
    };
  };
  const memo = new Map();
  const raw = (t) => {
    let v = memo.get(t);
    if (!v) memo.set(t, (v = (scene.lightsAt(t) || []).map(convert).filter(Boolean)));
    return v;
  };
  const liveKind = (k) => k === 'melt' || k === 'weld' || k === 'plume';
  const baked = [],
    bakedIds = new Set();
  const sample = [];
  for (const s of shots) for (let k = 0; k < 6; k++) sample.push(s.info.t0 + ((s.info.t1 - s.info.t0) * (k + 0.5)) / 6);
  const seen = [];
  let promote;
  const sampleLights = () => {
    if (fxOn && C.fxMelt) {
      let peak = 0;
      for (const t of sample)
        peak = Math.max(
          peak,
          raw(t).reduce((a, l) => a + (l.fx && l.kind === 'melt' ? luminance(l.color) / K / (l.r0 * 10) ** 2 : 0), 0),
        );
      if (peak > 0) {
        meltTrim = Math.min(3, Math.max(1, (C.fxMelt * (C.gain.melt ?? 1)) / peak));
        memo.clear();
      }
    }
    if (YL) {
      YL.prepare(sample);
      memo.clear();
    }
    for (const t of sample) for (const l of raw(t)) seen.push(l);
    const steady = new Map();
    for (const l of seen) if (l.fixed && !l.flood && !liveKind(l.kind) && !steady.has(l.id)) steady.set(l.id, l);
    const weight = (l) =>
      Math.max(...shots.map((s) => luminance(l.color) / ((dist(l.pos, s.focus.center) + l.range) ** 2 + 1e-3)));
    promote = new Set(
      [...steady.values()]
        .sort((p, q) => weight(q) - weight(p))
        .slice(0, C.liveLamps ?? (C.close !== false ? 6 : 3))
        .map((l) => l.id),
    );
    for (const l of steady.values())
      if (!promote.has(l.id)) {
        baked.push(l);
        bakedIds.add(l.id);
      }
    authored.push(...new Map(seen.map((l) => [l.id, l])).values());
  };
  const live = (t) => raw(t).filter((l) => !bakedIds.has(l.id));
  const chains = [];
  const chainOf = (l) => {
    if (l.group != null) return l.group;
    if (l.kind !== 'melt' || !l.end) return l.id;
    const m = l.pos.map((v, k) => (v + l.end[k]) / 2),
      r = Math.max(dist(l.pos, l.end), l.radius) * 3;
    let c = chains.find((c) => dist(c.m, m) < Math.max(r, c.r));
    if (!c) chains.push((c = { m, r, id: 'chain' + chains.length }));
    return c.id;
  };
  const tagged = (l) => ({ ...l, group: chainOf(l) });
  const close = shots.some((s) => s.area.radius < 300);
  const solved = (t) => {
    const k = Math.min(sample.length - 1, Math.floor(t)),
      s = shots[Math.floor(k / 6)];
    return raw(sample[k])
      .filter(
        (l) =>
          l.kind === 'melt' ||
          (l.kind === 'weld' &&
            (!close || (s.area.radius < 300 && dist(l.pos, s.area.center) < s.area.radius * 2 + 20))),
      )
      .map(tagged);
  };
  function join(L) {
    const out = [],
      at = new Map();
    for (const l of L) {
      if (l.kind !== 'melt' || !l.end || l.dir) {
        out.push(l);
        continue;
      }
      const j = at.get(l.group);
      if (!j) {
        const q = { ...l, color: l.color.slice(), end: [...l.end] };
        at.set(l.group, q);
        out.push(q);
        continue;
      }
      if (dist(j.end, l.pos) > dist(j.pos, l.end) * 0.5 + j.radius) {
        out.push(l);
        continue;
      }
      j.end = [...l.end];
      j.color = j.color.map((v, k) => v + l.color[k]);
      j.range = Math.max(j.range, l.range);
    }
    return out;
  }
  const authored = [];
  const covered = (f) =>
    authored.some(
      (l) =>
        dist(l.pos, f.pos) < Math.max(l.radius * 1.5, l.range * 0.25) || (l.end && dist(l.end, f.pos) < l.range * 0.25),
    );
  const F = C.fixtures;
  const fixtures = F && {
    gain: F.gain,
    merge: F.merge ?? 30,
    max: F.max ?? 250,
    sat: F.sat ?? 0.8,
    soft: 1.2,
    skipBands: true,
    cutoff: 0.01,
    far: 20,
    maxI: (F.maxI * K) / 6,
    weight: (f) => {
      const e = f.emit;
      if (f.role) return covered(f) ? 0 : (F.mesh ?? 0.15);
      if (covered(f) || (e[0] > (10 * K) / 6 && e[1] < e[0] * 0.2) || e[1] > e[0] * 3) return 0;
      return e[0] > 10 ? (F.lamp ?? 3) : e[1] < e[0] * 0.4 ? (F.ember ?? 0.5) : (F.window ?? 0);
    },
  };
  let SH;
  const { omit, src, useOwn, host } = hostOf(ctx, C, N);
  giReflArm();
  const nq = Math.min(1, (C.sunBudget ?? 2.5) / suns.length);
  host.giInA = { shots, scene };
  host.traceBind = (g, s) => [
    ...GNAMES.map((n, i) => [16 + i, g.v[n]]),
    [21, SH.sets[s.set].buf],
    [22, SH.view],
    [23, SH.smp],
    [25, ab],
    ...(src ? [[26, g.v.source]] : []),
  ];
  host.shadeBind = (g, s) => [...host.traceBind(g, s), [24, g.v.shadow]].filter(([n]) => n >= 21 && n <= 24);
  const refl = globalThis.__reflect?.attach(device, host, shots.length);
  let sampled = false;
  const late = async () => {
    await ctx.ready?.lights;
    if (!sampled) {
      sampled = true;
      sampleLights();
    }
    SH = await shP;
    return { lamps: baked };
  };
  const desc = {
    ...shape(L),
    ahead: L.ahead,
    giSave: giSaveOff,
    keepIn: C.keepIn,
    flow: C.flow !== false,
    yard: YL,
    suns,
    variants: ssets.map((q) => q.sun),
    late,
    fixtures: fixtures || false,
    emitBounce: C.emitBounce ?? 0,
    sunScale: K,
    debug: !!globalThis.__cfg?.lightDebug,
    keep: !!C.keep,
    bake: expectBake(ctx, C) || 'skip',
    emitters: solved,
    span: [0, sample.length],
    groups: { n: sample.length, radius: big.half / 12, byId: true, active: true },
    look: {
      ...C,
      quality: C.quality.map((q) => Math.max(8, Math.round(q * nq))),
      entries: C.entries || Math.min(110000, 40000 + 10000 * regs.length),
    },
    env: { sky, prepare: (i) => (ctx.captureEnv ? ctx.captureEnv(suns[i].shot) : null) },
  };
  let core;
  try {
    core = await (
      globalThis.__shadowFx
        ? globalThis.__shadowFx.wrap(createCore, host, { ctx, C, N, shots, ssets, suns, shP })
        : createCore
    )(device, desc, host);
  } catch (err) {
    if (useOwn || !/^shade_/.test(err.message)) throw err;
    console.warn('lighting: brdf rejected, using built-in. ' + err.message);
    host.hooks = { decl: hooks(ctx.wgsl(1, { omit }) + '\n' + FALLBACK) };
    core = await createCore(device, desc, host);
  }
  if (ctx.captureEnv) ctx.captureEnv(0);
  const probeWords = C.close !== false || C.rig !== false ? await core.readProbes().catch(() => null) : null;
  const fieldOf = (s) => {
    const P = core.probes,
      l = P?.[s.probes?.[0]];
    if (!probeWords || !l) return null;
    const o = (l.off - P[0].off) * 12;
    return fieldAxis(probeWords[s.sun].subarray(o, o + l.dim[0] * l.dim[1] * l.dim[2] * 12));
  };
  for (const s of shots) {
    const e0 = s.shot.look?.exposure ?? s.info.look?.exposure;
    if (e0 > 0) s.ex0 = e0 >= 3 ? e0 / 5 : e0;
    const c = s.info.camera,
      f = nm(c.target.map((v, k) => v - c.position[k])),
      d = f.reduce((a, v, k) => a + v * s.dir[k], 0);
    const ss = (x, a, b) => {
      x = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return x * x * (3 - 2 * x);
    };
    const m = await core.meter(s.sun, c, live(s.t));
    s.open = m.open;
    s.view = d;
    s.back = ss(d, 0.6, 0.92) * ss(m.open, 0.1, 0.4) * Math.min(1, luminance(s.info.irradiance) / 0.4);
    s.ex = s.ex0 ?? exposure(m, C.meter) * (1 - (C.backExpose ?? 0.08) * s.back);
    if (C.rig !== false) {
      const fl = new Map();
      for (let k = 0; k < 6; k++) for (const l of raw(sample[s.i * 6 + k])) if (l.flood) fl.set(l.id, l);
      s.rig = makeRig(s, ctx, [...fl.values()], C.rig);
      if (s.rig && !src) s.rig.S.inst = 0;
      if (s.rig) {
        s.rigF = (o, at, sun) => packRig(o, at, s.rig, s.T, at_cam, K, sun);
      }
    }
    if (YL) s.ylook = yardLookOf(s, C);
    if (s.shot.look?.rise?.own && s.rig) s.rise = riseOf(s) || { a: 0, b: 2.4 };
    else if (
      s.ylook?.rise &&
      s.rig &&
      C.rise !== false &&
      s.shot.look?.rise !== false &&
      !s.shot.look?.yardFree &&
      !s.shot.look?.rig?.free &&
      !s.rig.L.length
    )
      s.rise = riseOf(s);
    s.field = fieldOf(s);
    const keep = ctx.config?.closeLook;
    if (C.close === false && keep && !s.rig && s.area.radius < 250) s.info.look = { ...keep, ...s.info.look };
    if (!s.rig && s.area.radius < 500 && C.close !== false) {
      s.close = closeShot(s, ctx, f, m, s.field);
      if (!src) {
        s.close.hero = [];
        s.close.src = false;
      }
      if (s.shot.look?.lit != null) s.close.lit = s.shot.look.lit;
      if (s.shot.look?.dom?.length === 3 && Math.hypot(...s.shot.look.dom) > 0) s.close.dom = nm(s.shot.look.dom);
      s.stream =
        (scene.sites || []).find(
          (x) =>
            x?.source === 'event' &&
            x.kind === 'melt' &&
            x.gap?.a &&
            x.gap.radius > 0 &&
            dist(x.gap.a, s.area.center) < s.area.radius * 1.5,
        )?.gap.radius || 0;
    }
  }
  if (C.work !== false) planWork(shots, scene, raw, K, C.work || {});
  let at_cam = null;
  const trims = (s) =>
    (s.T = capTrims(
      s.ylook
        ? yardTrims(s, rigTrims(s.rig, s, core.look), s.shot.look?.rig)
        : { ...rigTrims(s.rig, s, core.look), ...s.shot.look?.rig },
    ));
  const mayEase = seen.some((l) => l.kind === 'weld' || l.kind === 'plume');
  memo.clear();
  if (C.holdLamps !== false)
    for (const s of shots)
      if (s.close) {
        const S = Array.from({ length: 16 }, (_, k) => {
          const t = s.info.t0 + ((s.info.t1 - s.info.t0) * (k + 0.5)) / 16;
          return workAt(
            s,
            scene
              .lightsAt(t)
              .map(convert)
              .filter((l) => l && !bakedIds.has(l.id) && l.kind !== 'melt'),
            t,
          ).L;
        });
        s.hold = { samples: () => S };
      }
  const eases = (l) => l.kind === 'weld' || l.kind === 'plume';
  const taps = C.easeTaps ?? 3,
    grid = new Map();
  let gb = null,
    cur = 0;
  const sPost = { g: null };
  const idx = (f) => f?.shotIndex ?? cur;
  const runtimeLook = (s) => {
    const q = s.shot.look || s.info.look;
    if (!q) return null;
    s.rl ||= Object.fromEntries(
      Object.entries({ ...s.info.look, ...s.shot.look }).filter(
        ([k, v]) =>
          typeof v === 'number' &&
          k !== 'exposure' &&
          k in LOOK &&
          !['sky', 'bounce', 'lamps', 'sunGain', 'div', 'fill', 'debug'].includes(k),
      ),
    );
    return s.rl;
  };
  const shotLook0 = (s) =>
    s.ylook && s.close ? yardClose(s, plainLook(s), runtimeLook(s), core.look.close) : plainLook(s);
  const shotLook = (s) => {
    const b = shotLook0(s),
      o = s.shot.look?.over;
    if (!o) return b;
    if (s.ov?.b === b && s.ov.o === o) return s.ov.v;
    const v = { ...b, ...o };
    s.ov = { b, o, v };
    return v;
  };
  const plainLook = (s) => {
    if (s.close) {
      const c = closeLook(s.close, core.look),
        r = runtimeLook(s);
      if (!r) return c;
      if (c.merged?.c === c && c.merged.r === r) return c.merged.v;
      const v = { ...c, ...r };
      for (const k of c.owns || []) v[k] = c[k];
      c.merged = { c, r, v };
      return v;
    }
    if (!s.rig) return runtimeLook(s);
    const o = { ...s.T.work };
    for (const k of [
      'warm',
      'rake',
      'ao',
      'ind',
      'contrast',
      'shape',
      'specSky',
      'cool',
      'glow',
      'back',
      'sunGain',
      'planet',
      'planetSat',
    ])
      if (s.T[k] != null) o[k] = s.T[k];
    if (s.T.restSun != null) o.restSun = (s.T.restSun + s.T.subjSun) / 2;
    return { ...o, ...runtimeLook(s) };
  };
  const self = {
    postNow() {
      return sPost.g;
    },
    gradeOwns(f) {
      const s = shots[idx(f)];
      return (
        !!(s.close && shotLook(s).owns) || !!(s.ylook && s.rig && !s.shot.look?.yardFree && !s.shot.look?.rig?.free)
      );
    },
    gradeAt(f) {
      const s = shots[idx(f)];
      if (s.close) return shotLook(s).grade || null;
      if (s.ylook && s.rig && self.gradeOwns(f))
        return { ...trims(s).grade, ...f?.shot?.look?.grade, ...s.ylook.grade };
      return s.rig ? trims(s).grade : null;
    },
    stats: {
      ...core.info,
      suns: suns.length,
      anchored: anchored.size,
      live: promote.size,
      ex: shots.map((s) => +s.ex.toFixed(2)),
      back: shots.map((s) => +s.back.toFixed(2)),
    },
    core,
    resize(w, h, t) {
      gb = ctx.bind(t, omit);
      core.resize(w, h, { v: t.views, out: t.views.hdr });
    },
    onShot(shot, info) {
      cur = info?.index ?? 0;
    },
    exposure(f) {
      const s = shots[idx(f)];
      return (
        C.baseExposure *
        (core.look.exK ?? 1) *
        (core.look.ex?.[s.i] ??
          s.ex * (s.rig && s.ex0 == null ? trims(s).ex : s.close && s.ex0 == null ? (shotLook(s).ex ?? 1) : 1))
      );
    },
    prepare(frame) {
      SH.prepare(frame.encoder, shots[idx(frame)].set, frame);
    },
    encode(frame) {
      const s = shots[idx(frame)],
        c = frame.camera;
      let L = frame.lights.map(convert).filter((l) => l && !bakedIds.has(l.id));
      if (s.close && C.meltNear !== false) L = L.map((l) => nearMelt(l, C.meltNear, s.stream));
      if (s.rig) {
        trims(s);
        at_cam = c.position;
        L = L.filter((l) => !s.rig.ids.has(l.id));
      }
      let rig2 = null,
        furnaceK = null,
        lk = shotLook(s);
      sPost.g = s.ylook && s.rig ? self.gradeAt({ shotIndex: idx(frame), shot: frame.shot || s.shot }) : null;
      if (s.rise) {
        const Rr = { ...RISE, ...s.ylook.rise, ...(C.rise || {}), ...s.shot.look?.rise },
          x = riseAt(s, frame.t, Rr);
        s.T = riseTrims(s.T, x, Rr);
        furnaceK = 1 + (Rr.glowOn - 1) * x;
        lk = { ...lk, glow: (lk.glow ?? core.look.glow) * s.T.riseK[0] };
        rig2 = (F, o) =>
          (Rr.own || packRise)(F, o, s.rig, c.position, K, x, Rr, (frame.t - s.info.t0) / (s.info.t1 - s.info.t0));
      }
      if (taps > 1 && (L.some(eases) || mayEase)) {
        const near = (q) => {
          const key = q + s.i * 1e6;
          let v = grid.get(key);
          if (!v) {
            if (grid.size > 4000) grid.clear();
            grid.set(
              key,
              (v = scene
                .lightsAt(Math.min(s.info.t1 - 0.01, Math.max(s.info.t0, q / 20)))
                .map(convert)
                .filter((l) => l && eases(l))),
            );
          }
          return v;
        };
        L = [...L.filter((l) => !eases(l)), ...slideLights(L.filter(eases), near, frame.t, { keep: C.flicker ?? 0.3 })];
      }
      const r = s.region || { half: s.area.radius, cell: s.area.radius / 20 };
      const wk = workAt(s, join(L.map(tagged)), frame.t);
      core.update({
        giT: frame.t,
        giI: s.i,
        hold: s.hold,
        glow: wk.glow,
        sun: s.set,
        cam: c.position,
        right: c.right,
        up: c.up,
        fwd: c.forward,
        tanY: c.tanHalfY,
        jitter: [(-c.jitter[0] * 2) / frame.width, (c.jitter[1] * 2) / frame.height],
        frame: frame.frameIndex % 64,
        exposure: frame.exposure,
        emitters: wk.L,
        sunColor: frame.sun.irradiance.map((v, k) => v * tint[k] * sunGain),
        rig: s.rigF,
        rig2,
        furnaceK,
        look: frame.debugView === 'shadow' ? { ...lk, debug: 10 } : lk,
        probes: s.probes,
        focus: s.area,
        back: s.back,
        dom: s.close?.dom,
        fieldTone: s.field?.tone,
        hero: s.close?.hero,
        lift: Math.max(0.005, r.cell * 0.03),
        reach: Math.min(2500, Math.max(60, r.half * (C.reflReach ?? 2.5))),
        unit: r.cell,
      });
      refl?.frame(s, frame.exposure);
      core.encode(frame.encoder, gb);
    },
    reset() {},
    dispose() {
      if (ACTIVE?.self === self) ACTIVE.self = null;
      core.dispose();
      SH.dispose();
      ab.destroy();
      refl?.dispose();
    },
  };
  attachShotKernels(self, ctx, shots, {
    isolate() {
      const nch = chains.length,
        undo = YL?.mark(),
        keep = shots.map((s) => s.T),
        c0 = cur;
      return () => {
        chains.length = nch;
        undo?.();
        grid.clear();
        sPost.g = null;
        at_cam = null;
        cur = c0;
        shots.forEach((s, i) => {
          s.T = keep[i];
        });
      };
    },
  });
  ACTIVE.self = self;
  if (refl) await refl.setup({ ctx, core, shots, shotLook, exposure: self.exposure, sunOf: (s) => suns[s.sun].color });
  if (globalThis.__cfg?.lightDebug) globalThis.__lighting = Object.assign(self, { desc, ctx, shots });
  attachFinish(self, ctx, shots, GRADE);
  if (!YL && !C.keep)
    __spent('lighting layout', () => {
      L.merged = L.meshes = L.ahead = null;
      return 0;
    });
  return self;
}
export const GRADE = {
  get bloom() {
    return { strength: ACTIVE?.self?.postNow?.()?.bloom ?? (ACTIVE?.C || resolveLook()).grade.bloom, threshold: 0 };
  },
  get glare() {
    return ACTIVE?.self?.postNow?.()?.glare ?? (ACTIVE?.C || resolveLook()).grade.glare;
  },
  get wgsl() {
    return finishGrade(gradeCode((ACTIVE?.C || resolveLook()).grade));
  },
  params(f) {
    const g = (ACTIVE?.C || resolveLook()).grade,
      own = ACTIVE?.self?.gradeOwns?.(f),
      mine = ACTIVE?.self?.gradeAt(f);
    return gradeParams({
      ...g,
      ...(own ? f?.shot?.look?.grade : mine),
      ...globalThis.__lighting?.core.look.g,
      ...(own ? mine : f?.shot?.look?.grade),
    });
  },
};
import { giReflHost, giReflArm } from './gi/in-refl/index.js';
