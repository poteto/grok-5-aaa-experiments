import { staged, cullVP } from '../../../core/eng/open-spread-cull.js';
/*bk:*/ import * as __br from '../../../core/eng/brisk-forest-remnant.js';
/*kb*/ import { trimCull } from '../swift-trim.js';
//
import { buildTree, EW } from './build.js';
import {
  makeCatalog,
  picker,
  albedoOf,
  hash1,
  SPECIES,
  classOf,
  setPalette,
  transmitK,
  barkTable,
  weather,
  setTintCentre,
} from './catalog.js';
import * as SH from './shaders.js';
import * as shots from '../../../vista/stage.js';
import { makeProxy } from './proxy.js';
import { loadWind } from './wind.js';
import { makeGrain, GN, GLAYERS, GMIPS } from './grain.js';
import { makeSrc, aggPx, aggRel, AGG_WGSL } from './src.js';
import { lensBlur, DOF_WGSL } from './dof.js';
import * as CP from './compact.js';
import { STRIP_VERTS } from './card.js';
import { loadHidden, treeKeys } from './hidden.js';
import * as AGG from './agg/index.js';
import { makeHold, faceView, viewOf } from '../fir/near/hold.js';
import { builds } from '../fir/near/arch.js';
import { closeSet } from '../fir/set.js';

const tiers = (L, tri) => L.map((S, i) => ({ S, tri: tri && i > 0, idx: 64 * S * (tri && i > 0 ? 3 : 6) }));
const TRCAP = 32768;

//
//
export function farHint(ctx) {
  return {
    larch: { albedo: [0.2533, 0.1773, 0.0374], tinted: true, gain: [1.02, 0.94, 1.04], width: 0.97 },
    fir: { albedo: [0.0474, 0.0736, 0.0313], tinted: true, gain: [1.12, 0.97, 1.07], width: 1 },
  };
}

export async function initTrees(ctx, treesIn, pool = null) {
  const t0 = performance.now();
  const W0t = treesIn.whole ? weather(treesIn.whole) : null;
  const trees = W0t
    ? W0t.filter((t, i) => !treesIn.gone.has(treesIn.whole[i]))
    : weather(treesIn.filter((t) => !t.skip && t.height > 0));
  if (!trees.length) return {};
  setTintCentre(W0t || trees);
  const L = ctx.layout,
    sun = L.SUN_DIR,
    sunEl = Math.asin(sun[1]),
    sunAz = Math.atan2(sun[2], sun[0]);
  const ref = ctx.quality === 'ref';
  //
  const GP = (k, d) => +(ctx.param?.(k, d) ?? d);
  const card = !ref && GP('treeCard', 1) > 0;
  const TIERS = ref
      ? tiers([1, 8, 32, 160], true)
      : card
        ? tiers([1, 4, 24, 64], false).map((t, i) =>
            i === 1 || i === 2 ? { S: i * 10 + 4, tri: true, idx: 64 * (i * 10 + 4) * 3, lim: i === 1 ? 4 : 7 } : t,
          )
        : tiers([1, 6, 14, 64], true),
    SPL = ref ? 32 : card ? 4 : 6,
    W0 = ref ? 1.4 : card ? 1.5 : 2,
    W1 = ref ? 1.2 : card ? 1.4 : 3;
  try {
    const M = await import('../../../lib/materials/index.js');
    setPalette(M);
  } catch {}
  //
  const cat = makeCatalog(),
    pick = picker(cat);
  const which = new Int32Array(trees.length);
  //
  let heroes = 0;
  const cams = [];
  try {
    for (const S of shots.SHOTS || [])
      for (const f of [0.2, 0.5, 0.8]) {
        const c = shots.shotCamera(S.t0 + (S.t1 - S.t0) * f);
        if (c?.position && c.target) cams.push(c);
      }
  } catch {}
  //
  const seen = cams.slice();
  try {
    if (typeof shots.filmCamera === 'function')
      for (const S of shots.FILM_SHOTS || shots.SHOTS || [])
        for (const f of [0.2, 0.5, 0.8]) {
          const c = shots.filmCamera(S.t0 + (S.t1 - S.t0) * f);
          if (c?.position && c.target) seen.push(c);
        }
  } catch {}
  trees.forEach((t, i) => {
    if (
      (t.hero || (t.framing && t.species === 'larch')) &&
      heroes < 10 &&
      SPECIES.includes(t.species) &&
      SPECIES.indexOf(t.species) < 4 &&
      t.form !== 'charred' &&
      t.form !== 'flagged'
    ) {
      const n = heroes++,
        id = (t.id ?? i) | 0;
      cat.push({
        species: t.species,
        cls: classOf(t),
        age: t.age ?? 0.85,
        H: t.height,
        crowd: Math.min(0.6, t.crowd ?? 0.3),
        form: t.form || 'normal',
        vigor: 0.95,
        seed: 9000 + id,
        var: id,
        hero: i,
        heroId: id,
        fine: 1.3,
        R: (t.radius || 0) * 0.75,
        face: 1,
        fam: [0, 1, 4, 0][n % 4],
        fork: false,
        turn: acrossView(cams, t, n),
      });
      which[i] = cat.length - 1;
    } else which[i] = pick(t);
  });
  //
  const midOf = new Map();
  if (card && !ctx.baking && cams.length) {
    const first = [],
      later = [];
    try {
      (shots.SHOTS || []).forEach((S, j) => {
        for (const f of [0.1, 0.5, 0.9]) {
          const c = shots.shotCamera(S.t0 + (S.t1 - S.t0) * f);
          if (c?.position && c.target) (j === 0 ? first : later).push(c);
        }
      });
    } catch {}
    trees.forEach((t, i) => {
      const S = cat[which[i]];
      if (
        S.hero != null ||
        S.cls !== 'tree' ||
        !['larch', 'fir', 'spruce'].includes(S.species) ||
        t.hero ||
        t.framing ||
        t.sheds ||
        t.seat
      )
        return;
      const id = (t.id ?? i) | 0,
        j = 0.9 + 0.2 * hash1(id + 91);
      const p1 = seenPx(first, t);
      if (p1 > 270 * j) return;
      const p2 = seenPx(later, t);
      let mode = 1;
      //
      if (p2 > 250 * j) {
        if (S.species === 'larch' || p1 > 0) return;
        mode = 2;
      }
      const r = which[i],
        key = r * 4 + mode;
      if (!midOf.has(key)) {
        midOf.set(key, cat.length);
        cat.push({ ...cat[r], mid: mode });
      }
      which[i] = midOf.get(key);
    });
  }
  //
  //
  const inSet = card && !ctx.baking && GP('treeArch', 1) > 0 ? closeSet(ctx, shots) : () => false;
  let archOn = 0,
    framed = 0;
  trees.forEach((t, i) => {
    const S = cat[which[i]],
      hero = S.hero != null;
    if (archOn >= 10 || !(hero || t.framing) || !builds(S) || !inSet(t)) return;
    archOn++;
    which[i] = cat.length;
    cat.push(
      S.species === 'larch'
        ? { ...S, arch: 1, view: viewOf(shots, t, S.turn) }
        : {
            ...S,
            arch: 1,
            frame: ++framed,
            seed: S.seed + (cat.some((c) => c.frame && c.seed === S.seed) ? 101 * framed : 0),
            ...faceView(shots, t, framed),
          },
    );
  });
  const used = [...new Set(which)].sort((a, b) => a - b);
  //
  const par = pool && !(typeof AGG.initAgg === 'function' && !AGG.STUB && GP('agg', 0) > 0) ? pool : null;
  const built = par
    ? await par.start(
        used.map((i) => ({ k: 'tree', spec: cat[i], sunEl })),
        true,
      )()
    : used.map((i) => buildTree(cat[i], sunEl));
  const remap = new Map(used.map((i, k) => [i, k]));
  //
  const N = trees.length;
  const wind = L.WIND || [0, 0, 1],
    windAz = Math.atan2(wind[2] || 0, wind[0] || 1e-3);
  const xf = new Float32Array(N * 12),
    inst = [];
  const Ter = ctx.terrain;
  trees.forEach((t, i) => {
    const a = remap.get(which[i]),
      B = built[a],
      S = cat[used[a]],
      g = B.g,
      id = (t.id ?? i) | 0;
    //
    let yaw = -(t.yaw ?? hash1(id) * 6.283);
    if (S.face && S.turn != null) yaw = S.turn;
    if (S.frame && S.turn != null) yaw = S.turn;
    else if (S.edge && Number.isFinite(t.openYaw)) yaw = -t.openYaw + (hash1(id + 3) - 0.5) * 0.5;
    //
    else if (
      S.hero == null &&
      B.totalA > 0 &&
      S.H > 3 &&
      S.species !== 'pine' &&
      t.form !== 'flagged' &&
      hash1(id + 4) < 0.9
    ) {
      const tw = acrossView(seen, t, hash1(id + 6) < 0.5 ? 0 : 1);
      if (tw != null) yaw = tw + (hash1(id + 7) - 0.5) * 0.9;
    }
    //
    const free = S.hero == null && B.totalA > 0 && !t.hero && !t.framing && !t.sheds && !t.seat && t.height > 6;
    const k =
      (t.height / S.H) *
      (free
        ? 0.88 +
          0.24 * hash1(id + 12) +
          0.07 * (0.6 * Math.sin(t.x * 0.11 + t.z * 0.07 + 1.3) + 0.4 * Math.sin(t.x * -0.05 + t.z * 0.13 + 4.1))
        : 1);
    let kw = S.hero != null ? k : k * (0.9 + 0.18 * hash1(id + 9));
    //
    if (t.radius > 0 && S.hero == null && B.totalA > 0)
      kw = k * Math.min(1.08, Math.max(0.76, Math.sqrt(t.radius / (g.Lmax * k)) * (0.8 + 0.34 * hash1(id + 9))));
    if (S.mid === 2) kw = k * 0.95;
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    let X = [c * kw, 0, s * kw],
      Y = [0, k, 0],
      Z = [-s * kw, 0, c * kw],
      y = t.y;
    if (g.species === 'log') {
      const hl = t.height * 0.45,
        hA = Ter.heightAt(t.x - c * hl, t.z - s * hl),
        hB = Ter.heightAt(t.x + c * hl, t.z + s * hl);
      let dy = hB - hA;
      if (!isFinite(dy)) dy = 0;
      dy = Math.max(-hl, Math.min(hl, dy));
      const l = Math.hypot(2 * hl, dy);
      X = [((c * 2 * hl) / l) * k, (dy / l) * k, ((s * 2 * hl) / l) * k];
      const zl = Math.hypot(Z[0], Z[2]);
      Z = [Z[0] / zl, 0, Z[2] / zl];
      Y = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]];
      Z = Z.map((v) => v * k);
      if (isFinite(hA + hB)) y = Math.min(t.y, (hA + hB) / 2);
    } else if (S.hero == null) {
      //
      const q = hash1(id + 23),
        amt =
          (0.005 + 0.06 * q * q) *
          (0.7 + 0.5 * Math.min(1, t.lean ?? 0.5)) *
          (g.species === 'spruce' ? 0.7 : 1) *
          (t.height < 5 ? 1.3 : 1);
      const an = hash1(id + 21) * 6.283,
        drift = Math.sin(t.x * 0.031 + t.z * 0.017) * 0.012;
      const lx = Math.cos(an) * amt + drift,
        lz = Math.sin(an) * amt;
      const [gx, gz] = g.leanK || [0, 0],
        ex = lx + c * gx - s * gz,
        ez = lz + s * gx + c * gz,
        el = Math.min(1, (g.form === 'flagged' ? 0.08 : 0.07) / (Math.hypot(ex, ez) || 1));
      Y = [ex * el * k, k, ez * el * k];
    }
    xf.set([...X, ...Y, ...Z, t.x, y, t.z], i * 12);
    inst.push({ a, yaw, k, kw });
  });
  const set = { built, trees, inst, xf };
  const bakeInput = () => makeProxy(set, 'bake');
  const traceInput = (t) => {
    let eye = null;
    try {
      eye = shots.shotCamera?.(t ?? 0, ctx.train)?.position;
    } catch {}
    return makeProxy(set, 'trace', eye);
  };
  if (ctx.baking) return { bakeInput, traceInput };
  //
  const dev = ctx.device,
    U = GPUBufferUsage;
  let nE = 0,
    nT = 0;
  for (const B of built) {
    B.ebase = nE;
    B.tbase = nT;
    nE += B.total;
    nT += B.ntr;
  }
  const eb = new ArrayBuffer(Math.max(1, nE) * 64),
    eu = new Uint32Array(eb);
  const tb = new Uint8Array(nT * 108 * 4);
  const ab = new ArrayBuffer(built.length * 96),
    af = new Float32Array(ab),
    au = new Uint32Array(ab);
  built.forEach((B, k) => {
    eu.set(new Uint32Array(B.buf, 0, B.total * 16), B.ebase * 16);
    for (let e = 0; e < B.total; e++) {
      const o = (B.ebase + e) * 16 + 12;
      if (eu[o] !== 0xffffffff) eu[o] += B.ebase;
    }
    tb.set(new Uint8Array(B.tbuf), B.tbase * 432);
    B.levels.forEach((l, j) => {
      au[k * 24 + j * 4] = B.ebase + l.first;
      au[k * 24 + j * 4 + 1] = l.count;
      af[k * 24 + j * 4 + 2] = l.mean;
      au[k * 24 + j * 4 + 3] = B.F[j].n;
    });
    af.set([B.g.H, B.R0, 0, 0], k * 24 + 20);
  });
  const nb = neighbourhood(trees, inst, built, sun),
    ov = overlaps(trees, inst, built);
  const ib = new ArrayBuffer(N * 160),
    F = new Float32Array(ib),
    I = new Uint32Array(ib);
  const TK = Object.fromEntries(SPECIES.slice(0, 4).map((s) => [s, transmitK(s)]));
  trees.forEach((t, i) => {
    const { a, yaw, k, kw } = inst[i],
      B = built[a],
      S = cat[used[a]],
      g = B.g,
      x = i * 12,
      o = i * 40;
    const col = albedoOf(t),
      vig = t.vigor ?? 0.8;
    //
    if (S.mid === 2) {
      const y = 0.2126 * col[0] + 0.7152 * col[1] + 0.0722 * col[2],
        w3 = [0.8, 1.1, 0.42],
        y3 = 0.2126 * w3[0] + 0.7152 * w3[1] + 0.0722 * w3[2];
      for (let q = 0; q < 3; q++) col[q] = (w3[q] / y3) * Math.min(y, 0.052);
    }
    F.set([xf[x + 9], xf[x + 10], xf[x + 11], k], o);
    const tk = TK[S.species] || [0, 0, 0];
    for (let r = 0; r < 3; r++) F.set([xf[x + r], xf[x + 3 + r], xf[x + 6 + r], tk[r]], o + 4 + r * 4);
    //
    F.set(
      [...col, Math.min(1.4, Math.max(0.6, 0.55 + 0.6 * vig + (hash1(((t.id ?? i) | 0) + 61) - 0.5) * 0.4))],
      o + 16,
    );
    let li = ((sunAz - yaw) / (Math.PI * 2)) * 8;
    li = ((li % 8) + 8) % 8;
    const isLog = g.species === 'log';
    const H = isLog ? t.height : g.H * k;
    F.set([H, (isLog ? 1 : g.Lmax * 1.05) * kw, hash1(((t.id ?? i) | 0) + 77), li], o + 20);
    I[o + 24] = a;
    I[o + 25] = SPECIES.indexOf(S.species);
    I[o + 26] = (B.tbase | (B.ntr << 24)) >>> 0;
    I[o + 27] = t.form === 'charred' ? 1 : 0;
    if (
      S.hero == null &&
      B.totalA > 0 &&
      B.ntr === 1 &&
      S.H > 5 &&
      S.species !== 'pine' &&
      g.form !== 'flagged' &&
      !t.hero &&
      !t.framing &&
      !t.sheds &&
      !t.seat
    ) {
      const id = (t.id ?? i) | 0,
        b8 = (n) => Math.min(255, Math.floor(hash1(id + n) * 256));
      I[o + 27] = (((b8(81) | 1) << 8) | (b8(82) << 16) | (b8(83) << 24)) >>> 0;
    }
    if (S.mid) I[o + 27] |= S.mid === 2 ? 8 : 4;
    if (g.arch) I[o + 27] |= 16;
    F.set(
      isLog ? [0.2, 0.8, 0.85, nb[i * 2 + 1]] : [g.crownBase * k, g.crownTop * k, nb[i * 2], nb[i * 2 + 1]],
      o + 28,
    );
    F.set(ov.subarray(i * 8, i * 8 + 8), o + 32);
  });
  const bufE = ctx.buffer(eu, U.STORAGE),
    bufT = ctx.buffer(tb, U.STORAGE),
    bufA = ctx.buffer(au, U.STORAGE),
    bufI = ctx.buffer(F, U.STORAGE | U.COPY_DST);
  const genMs = performance.now() - t0;
  const stats = (ctx.treeStats = {
    trees: N,
    archetypes: built.length,
    elements: nE,
    genMs,
    gpuMB: (nE * 64 + N * 272) / 1e6,
  });
  //
  let aggMod = null;
  if (typeof AGG.initAgg === 'function' && !AGG.STUB && GP('agg', 0) > 0) aggMod = AGG;
  const drop = () =>
    built.forEach((B) => {
      B.buf = null;
      B.g.out = null;
      B.g.limbs = null;
      for (const l of [...B.F, ...B.W]) l.tau = null;
    });
  if (!aggMod) drop();
  let frameState = null,
    agg = null;
  const hooks = {
    bakeInput,
    traceInput,
    lateInit: async () => {
      const s0 = performance.now();
      frameState = await setup();
      if (aggMod) drop();
      stats.setupMs = performance.now() - s0;
    },
    update: (t, fr) => frameState?.update(t, fr),
    prepare: (e, fr) => frameState?.prepare(e, fr),
  };
  if (aggMod) for (const k of ['post', 'resize', 'dispose']) hooks[k] = (...a) => agg?.[k]?.(...a);
  /*bk:%20%20return%20hooks%3B%0A%0A%20%20async%20function%20setup()%20%7B*/ const __rm = __br.plan(
    ctx,
    card,
    !!aggMod,
    built,
    inst,
    eu,
    I,
  );
  if (__rm) hooks.lean = 1;
  return hooks;
  async function setup() {
    /*kb*/
    const ts0 = performance.now();
    /*bk:%20%20%20%20const%20W%20%3D%20await%20loadWind(ctx%2C%207)%3B%0A%20%20%20%20stats.wind%20%3D%20W.name%3B%0A*/ if (
      __rm
    ) {
      const P = (k, d) => ctx.param(k, d);
      const CK = card
        ? [P('tcS0', 1.4), P('tcS1', 0.76), P('tcL0', 0.92), P('tcL1', 0.97), P('tcC', 0.9), P('tcG', 1.3)]
        : null;
      const __s = await __rm({
        SH,
        P,
        stats,
        CK,
        tiers: TIERS,
        wind: () => loadWind(ctx, 7),
        lens: () => lensBlur(ctx),
        dof: DOF_WGSL,
        casters: CP.SHADOW_EXPAND,
        bark: barkTable,
        planes,
        hidden: () => loadHidden(ctx, treeKeys(F, N, 40, 20), 't'),
        I: bufI,
        E: bufE,
        A: bufA,
        T: bufT,
        F,
      });
      if (__s) return __s;
    }
    const W = await loadWind(ctx, 7);
    stats.wind = W.name;
    /*kb*/ const P = (k, d) => ctx.param(k, d);
    const C = GPUShaderStage.COMPUTE,
      V = GPUShaderStage.VERTEX;
    const bt = (k) => ({ type: k === 'u' ? 'uniform' : k === 'r' ? 'read-only-storage' : 'storage' });
    const layout = (vis, kinds, wind, more = []) =>
      dev.createBindGroupLayout({
        entries: [
          ...kinds.map((k, binding) => ({ binding, visibility: vis, buffer: bt(k) })),
          ...(wind ? W.bindings : []).map((b) => ({ visibility: vis, ...b.layout, binding: b.binding })),
          ...more.map((k, j) => ({ binding: 8 + j, visibility: vis, buffer: bt(k) })),
        ],
      });
    const group = (l, bufs) =>
      dev.createBindGroup({
        layout: l,
        entries: [
          ...bufs.map((b, binding) => ({ binding, resource: { buffer: b } })),
          ...(l && windL.has(l) ? W.bindings : []).map((b) => ({ binding: b.binding, resource: b.resource })),
        ],
      });
    const mk = (size, usage) => dev.createBuffer({ size, usage });
    const head = ctx.commonWGSL + SH.COMMON;
    const cullL = layout(C, ['u', 'r', 'r', 'w', 'w', 'w'], 1);
    const expL = layout(C, ['u', 'r', 'r', 'r', 'r', 'w', 'u'], 1);
    const argL = layout(C, ['u', 'r', 'w']);
    const plainL = layout(V, ['u', 'r', 'u']);
    let drawL = plainL,
      dgroup = (b) => group(drawL, b);
    const listL = layout(V, ['u', 'r', 'r']),
      expKL = layout(C, ['u', 'r', 'r', 'r', 'r', 'w', 'u'], 1, ['w']);
    if (card) {
      const tex = dev.createTexture({
        size: [GN, GN, GLAYERS],
        format: 'rgba8unorm',
        mipLevelCount: GMIPS,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
      const mips = pool?.grain || makeGrain();
      if (pool) pool.grain = null;
      mips.forEach((d, m) => {
        const n = GN >> m;
        dev.queue.writeTexture({ texture: tex, mipLevel: m }, d, { bytesPerRow: n * 4, rowsPerImage: n }, [
          n,
          n,
          GLAYERS,
        ]);
      });
      const tv = tex.createView({ dimension: '2d-array' });
      drawL = dev.createBindGroupLayout({
        entries: [
          ...['uniform', 'read-only-storage', 'uniform'].map((type, binding) => ({
            binding,
            visibility: V,
            buffer: { type },
          })),
          { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: '2d-array' } },
          { binding: 4, visibility: V, buffer: bt('r') },
        ],
      });
      dgroup = (b, list) =>
        dev.createBindGroup({
          layout: drawL,
          entries: [...b, tv, list].map((r, binding) => ({ binding, resource: binding === 3 ? r : { buffer: r } })),
        });
    }
    const trL = layout(V, ['u', 'r', 'r', 'r', 'r', 'u'], !W.trunkBare);
    const windL = new Set([expKL, ...(W.trunkBare ? [cullL, expL] : [cullL, expL, trL])]);
    const UB = 224,
      handoff = [0, 0, 0, 0];
    const mainU = mk(UB, U.UNIFORM | U.COPY_DST),
      mainData = new ArrayBuffer(UB),
      tfMain = mk(N * 112, U.STORAGE);
    const look = [P('treeAmb', 0.92), P('treeTr', 1), P('treeK', 0.65), P('treeMs', 1.2)],
      grad = P('treeGrad', 0.35),
      windGain = P('treeWind', W.gain);
    const lens = lensBlur(ctx);
    if (aggMod) {
      let src = null;
      try {
        src = makeSrc({
          built,
          specs: used.map((i) => cat[i]),
          trees,
          inst,
          xf,
          F,
          I,
          eu,
          uf: new Float32Array(mainData),
          quality: ctx.quality,
          sun,
          sunEl,
          sunAz,
          look,
          grad,
          stats,
          dof: lens,
          gpu: {
            uniform: mainU,
            instances: bufI,
            elements: bufE,
            trunks: bufT,
            archs: bufA,
            frames: tfMain,
            frameBGL: ctx.frameBGL,
            frameBG: () => ctx.engine.mainView.bg,
          },
          wind: { name: W.name, gain: windGain, wgsl: W.trunk },
        });
        agg = (await aggMod.initAgg(ctx, src)) || null;
      } catch (e) {
        console.error('trees: agg failed, keeping the skeleton path', e);
        stats.aggError = String(e?.message || e);
        agg = null;
      }
      if (src) src.eu = null;
      if (agg && agg.active === false) agg = null;
      if (agg) {
        //
        handoff[0] = Math.min(1e8, Math.max(0, +P('aggPx', Math.min(1e8, agg.px ?? 120))));
        handoff[1] = Math.min(0.9, Math.max(0, +P('aggBand', agg.band ?? 0)));
        handoff[2] = Math.min(0.5, Math.max(0, agg.jitter ?? 0));
        handoff[3] = agg.keepTrunks ? 1 : 0;
        const take = built.map((B, a) => (agg.takes ? !!agg.takes(a) : B.totalA > 0));
        let n = 0;
        for (let i = 0; i < N; i++)
          if (take[inst[i].a]) {
            I[i * 40 + 27] |= 2;
            n++;
          }
        dev.queue.writeBuffer(bufI, 0, ib);
        stats.agg = { trees: n, px: handoff[0] };
        src.handoff = {
          params: handoff,
          px: (i, cam) => aggPx(F, I, i, cam),
          rel: (i, cam) => aggRel(F, I, i, cam, handoff),
          takes: (i, cam) => aggRel(F, I, i, cam, handoff) < 1,
        };
        if (agg.start) await agg.start(src.handoff);
      }
    }
    const CK = card
      ? [P('tcS0', 1.4), P('tcS1', 0.76), P('tcL0', 0.92), P('tcL1', 0.97), P('tcC', 0.9), P('tcG', 1.3)]
      : null;
    const pipe = async (code, entry, ls, label) =>
      dev.createComputePipelineAsync({
        label,
        layout: dev.createPipelineLayout({ bindGroupLayouts: ls }),
        compute: { module: await ctx.shader(code, label), entryPoint: entry },
      });
    const CAPS = ref ? [24000, 16000, 72000, 16000] : card ? [14000, 4000, 2500, 0] : [10000, 6000, 2500, 0];
    //
    let KS = null;
    if (card) {
      const tot = CAPS[0] + CAPS[1] + CAPS[2],
        bases = [0, CAPS[0], CAPS[0] + CAPS[1]],
        L = [0, CAPS[0] * 64, CAPS[0] * 64 + CAPS[1] * 64 * TIERS[1].S];
      KS = {
        caps: CAPS,
        bases,
        L,
        rec: tot + 2 * TRCAP,
        O: tot,
        E: 2 * tot,
        strip: STRIP_VERTS,
        tr: TRCAP,
        scr: (2 * tot + tot * 64) * 4,
        lists: [L[1], L[2] - L[1], CAPS[2] * 64 * 32].map((n) => n * 4),
      };
    }
    const hid = KS && !agg ? await loadHidden(ctx, treeKeys(F, N, 40, 20), 't') : null,
      hidW = Math.ceil(N / 128) * 4,
      hidB = hid && new Uint32Array(hidW);
    let hidAt = -1;
    const cullCode = (rec) =>
      head +
      SH.SHARED +
      DOF_WGSL +
      (agg ? AGG_WGSL : '') +
      SH.CULL(
        TRCAP,
        TIERS.map((t) => t.lim || t.S),
        SPL,
        W0,
        W1,
        card,
        !!agg,
        rec,
      ) +
      W.cull;
    const expSL = layout(C, ['u', 'r', 'r', 'r', 'r', 'w', 'u']);
    const alL = layout(C, ['w', 'w']),
      scL = layout(C, ['w', 'r', 'w']),
      stL = layout(C, ['r', 'w', 'u']);
    const [cullP, expP, argP, cullK, alP, scP, stP, expS] = await Promise.all([
      trimCull(ctx, !!KS, cullCode(0), (c) => pipe(c, 'cull', [ctx.frameBGL, cullL], 'tree-cull')),
      pipe(
        head +
          SH.SHARED +
          SH.OUTS +
          (agg && handoff[1] > 0 ? AGG_WGSL : '') +
          SH.EXPAND(CK, !!agg && handoff[1] > 0, KS) +
          '\n' +
          W.expand,
        'expand',
        [ctx.frameBGL, KS ? expKL : expL],
        'tree-expand',
      ),
      pipe(SH.ARGS(TIERS, TRCAP), 'main', [argL], 'tree-args'),
      ...(KS
        ? [
            pipe(cullCode(KS.rec), 'cull', [ctx.frameBGL, cullL], 'tree-cull-live'),
            pipe(CP.ALLOC(N, KS.rec, CAPS, TRCAP, !!hid), 'main', [alL], 'tree-alloc'),
            pipe(CP.SCAN_PASS(KS), 'main', [scL], 'tree-scan'),
            pipe(CP.SCATTER(KS), 'main', [stL], 'tree-scatter'),
            pipe(head + SH.SHARED + SH.OUTS + CP.SHADOW_EXPAND, 'expand', [ctx.frameBGL, expSL], 'tree-shadow-expand'),
          ]
        : []),
    ]);
    const frameBG = () => ctx.engine.mainView.bg;
    const quadIdx = (n) => {
      const idx = new Uint32Array(n);
      for (let q = 0, o = 0; o < n; q += 4, o += 6) {
        idx[o] = q;
        idx[o + 1] = q + 1;
        idx[o + 2] = q + 2;
        idx[o + 3] = q + 1;
        idx[o + 4] = q + 3;
        idx[o + 5] = q + 2;
      }
      return ctx.buffer(idx, U.INDEX);
    };
    const ibuf = quadIdx(Math.max(...TIERS.filter((t, i) => !t.tri && (ref || i < 3)).map((t) => t.idx))),
      kidx = KS ? quadIdx(KS.L[1] * 6) : null;
    function makeSet(caps, shared) {
      const bases = [];
      let tot = 0;
      for (const c of caps) {
        bases.push(tot);
        tot += c;
      }
      const u = shared ? mainU : mk(UB, U.UNIFORM | U.COPY_DST),
        data = shared ? mainData : new ArrayBuffer(UB),
        uf = new Float32Array(data),
        uu = new Uint32Array(data);
      uu.set([0, 0, tot, 0], 28);
      uu.set(caps, 32);
      uu.set(bases, 36);
      const tf = shared ? tfMain : mk(N * 112, U.STORAGE),
        K = shared && KS,
        ch = mk((tot + 2 * TRCAP + (K ? N + hidW / 4 : 0)) * 16, U.STORAGE | (K ? U.COPY_DST | U.COPY_SRC : 0)),
        cnt = mk(32, U.STORAGE | U.COPY_DST | U.COPY_SRC),
        args = mk(512, U.STORAGE | U.INDIRECT | U.COPY_SRC);
      const lit = mk(tot * 64 * 64, U.STORAGE);
      const tierU = caps.map((_, i) =>
        ctx.buffer(new Uint32Array([bases[i], i, 0, K ? (i === 2 ? 32 : TIERS[i].S) : 0]), U.UNIFORM),
      );
      const scr = K && mk(K.scr, U.STORAGE),
        list = K && K.lists.map((n) => mk(n, U.STORAGE));
      const egroup = (b) =>
        dev.createBindGroup({
          layout: expKL,
          entries: [
            ...b.map((buffer, binding) => ({ binding, resource: { buffer } })),
            ...W.bindings.map((b) => ({ binding: b.binding, resource: b.resource })),
            { binding: 8, resource: { buffer: scr } },
          ],
        });
      const S = {
        u,
        uf,
        uu,
        caps,
        args,
        cnt,
        cull: group(cullL, [u, bufI, bufA, tf, ch, cnt]),
        arg: group(argL, [u, cnt, args]),
        exp: caps.map((c, i) =>
          c
            ? K
              ? egroup([u, bufI, bufE, tf, ch, lit, tierU[i]])
              : group(KS ? expSL : expL, [u, bufI, bufE, tf, ch, lit, tierU[i]])
            : null,
        ),
        draw: caps.map((c, i) =>
          K
            ? !c
              ? null
              : i
                ? group(listL, [u, lit, list[i]])
                : dgroup([u, lit, tierU[i]], list[i])
            : CK
              ? i
                ? null
                : dgroup([u, lit, tierU[i]], cnt)
              : group(plainL, [u, lit, tierU[i]]),
        ),
        tr: [0, 1].map((i) =>
          group(trL, [u, bufI, tf, ch, bufT, ctx.buffer(new Uint32Array([tot + i * TRCAP, 0, 0, 0]), U.UNIFORM)]),
        ),
        bufs: [tf, ch, lit],
      };
      const alG = K && group(alL, [ch, cnt]),
        scG = K && group(scL, [scr, cnt, args]);
      const stG =
        K &&
        [0, 1, 2].map((i) => group(stL, [scr, list[i], ctx.buffer(new Uint32Array([bases[i], i, 0, 0]), U.UNIFORM)]));
      S.encode = (e) => {
        e.clearBuffer(cnt);
        const p = e.beginComputePass();
        p.setPipeline(K ? cullK : cullP);
        p.setBindGroup(0, frameBG());
        p.setBindGroup(1, S.cull);
        const wg = Math.ceil(N / 64);
        p.dispatchWorkgroups(Math.min(wg, 65535), Math.ceil(wg / 65535));
        if (K) {
          p.setPipeline(alP);
          p.setBindGroup(0, alG);
          p.dispatchWorkgroups(1);
        }
        p.setPipeline(argP);
        p.setBindGroup(0, S.arg);
        p.dispatchWorkgroups(1);
        p.setPipeline(KS && !K ? expS : expP);
        p.setBindGroup(0, frameBG());
        caps.forEach((c, i) => {
          if (c) {
            p.setBindGroup(1, S.exp[i]);
            p.dispatchWorkgroupsIndirect(args, 256 + i * 16);
          }
        });
        if (K) {
          p.setPipeline(scP);
          p.setBindGroup(0, scG);
          p.dispatchWorkgroups(1);
          p.setPipeline(stP);
          stG.forEach((g, i) => {
            p.setBindGroup(0, g);
            p.dispatchWorkgroupsIndirect(args, 256 + i * 16);
          });
        }
        p.end();
      };
      return S;
    }
    const fill = (S, shadow, texel) => {
      S.uf.set([P('treeLod', ref ? 0.8 : card ? 10.5 : 12), P('treeSub', ref ? 3.6 : card ? 1.5 : 2.6), 0, 0], 24);
      S.uf.set([shadow ? 0 : windGain, shadow ? 1 : 0, texel, N], 40);
      if (!shadow) S.uf.set(handoff, 52);
      S.uf.set(look, 44);
      S.uf.set(
        [grad, P('treeSplit', ref ? 3.4 : card ? 1 : 2.2), TIERS[ref ? 3 : 2].lim || TIERS[ref ? 3 : 2].S, 0],
        48,
      );
    };
    const main = makeSet(CAPS, true);
    fill(main, false, 0);
    const windPx = ref ? 5 : 10;
    main.uu[31] = windPx;
    main.uf[28] = main.uf[24];
    //
    const baseLod = main.uf[24],
      subK = main.uf[25],
      subMax = main.uf[50],
      split = main.uf[49],
      limitD = ref ? 60e6 : card ? 0.55e6 : 0.75e6;
    const step = Math.max(1, Math.floor(N / 1500)),
      smp = [],
      smw = [];
    for (let i = 0; i < N; i++) {
      const own = cat[which[i]].hero != null;
      if (own || ((i * 2654435761) >>> 0) / 4294967296 < 1 / step) {
        smp.push(i);
        smw.push(own ? 1 : step);
      }
    }
    const bias = P('treeBias', ref ? 0.45 : card ? 0.55 : 0.55);
    main.uf[51] = bias;
    const need = [0, 0, 0, 0];
    //
    //
    const limit0 = +P('treeBudget', limitD),
      given =
        !!(ctx.engine.params?.q?.has?.('treeBudget') || ctx.engine.params?.over?.has?.('treeBudget')) ||
        limit0 !== limitD;
    const shareBy = agg && agg.budgetShare != null && !given ? agg.budgetShare : null;
    let curLimit = limit0;
    const demand = (u, tg0) => {
      let n = 0;
      need.fill(0);
      const limit = limit0;
      for (let q0 = 0; q0 < smp.length; q0++) {
        const i = smp[q0];
        const o = i * 40,
          x = F[o],
          y = F[o + 1] + F[o + 20] / 2,
          z = F[o + 2],
          rad = F[o + 20] / 2 + F[o + 21];
        let vis = true;
        for (let q = 4; q < 20; q += 4)
          if (u[q] * x + u[q + 1] * y + u[q + 2] * z + u[q + 3] < -rad) {
            vis = false;
            break;
          }
        if (!vis || (agg && aggRel(F, I, i, u, handoff) < 1 - handoff[1])) continue;
        const px = u[3] / Math.max(Math.hypot(x - u[0], y - u[1], z - u[2]) - F[o + 21] / 2, 1),
          B = built[I[o + 24]],
          lv = B.levels,
          s2 = (px * F[o + 3]) ** 2,
          q9 = Math.min(1, Math.max(0, (F[o + 20] * px - 350) / 450)),
          hp = F[o + 20] * px;
        let tg = tg0;
        if (card) {
          const e9 = Math.min(1, Math.max(0, (hp - 250) / 350));
          tg = tg0 + (Math.min(tg0, Math.max(tg0 * 0.5, baseLod * 1.2)) - tg0) * 0.7 * e9 * e9 * (3 - 2 * e9);
        }
        tg = tg * Math.pow(Math.max(0.5, 30 / px), bias) * (1 - (card ? 0.55 : 0.45) * q9 * q9 * (3 - 2 * q9));
        if (card && I[o + 25] === 0) tg *= 0.5;
        let l = 4;
        while (l > 0 && lv[l].mean * s2 > tg * 2 * split) l--;
        let w =
            l === 0 || split > 1
              ? Math.min(l ? SPL : subMax, (lv[l].mean * s2 * subK) / (card ? Math.max(tg, baseLod * 1.18) : tg))
              : 1,
          ti = w > (TIERS[2].lim || TIERS[2].S) ? 3 : w > (TIERS[1].lim || TIERS[1].S) ? 2 : w > W0 ? 1 : 0,
          T = TIERS[ti].S;
        const f0 = lv[l].nf;
        w = Math.max(w, 3);
        need[ti] += smw[q0] * (ti ? (f0 + 32) / 64 : (lv[l].count + 32) / 64);
        if (ti) need[0] += (smw[q0] * (lv[l].count - f0)) / 64;
        n +=
          smw[q0] *
          (f0 *
            (card
              ? (l < 2 ? 0.8 : 1) * (T === 1 ? 1 : 1.5 + 0.12 * T)
              : T === 1
                ? 1
                : ref
                  ? (T + 2 * w) / 3
                  : 1.2 + 0.3 * T) +
            lv[l].count -
            f0 +
            (lv[l].hid || 0));
      }
      for (let i = 1; i < 4; i++) if (main.caps[i]) n = Math.max(n, (limit * need[i]) / (main.caps[i] * 0.8));
      if (curLimit !== limit0) n *= limit0 / curLimit;
      return n;
    };
    const limit = limit0;
    let lastKey = '',
      lastS = 1,
      lastSlack = 0;
    const budget = (u) => {
      const key = Array.from(u.subarray(0, 12)).join() + curLimit;
      if (key === lastKey) return lastS;
      lastKey = key;
      let s = 1;
      const d0 = demand(u, baseLod);
      lastSlack = Math.min(1, Math.max(0, (0.6 - d0 / limit) / 0.25));
      if (d0 > limit) {
        let lo = 1,
          hi = Math.min(12, (d0 / limit) ** 1.3 + 0.2);
        for (let it = 0; it < 7; it++) {
          const m = Math.sqrt(lo * hi);
          if (demand(u, baseLod * m) > limit) lo = m;
          else hi = m;
        }
        s = hi;
      }
      return (lastS = s);
    };
    //
    const { lookAt, ortho, mmul } = await import('../../../core/util.js');
    //
    const __V = __live.FILM_VIEWS?.stage && __live.FILM_VIEWS.slots?.FILM_SHOTS,
      __L = __live.FILM_SHOTS;
    const __R =
      __V &&
      __L &&
      !(
        __L.length === __live.FILM_VIEWS.stage.FILM_SHOTS.length &&
        __L.every((S, i) => S === __live.FILM_VIEWS.stage.FILM_SHOTS[i])
      );
    const FS = __R
        ? [...__V.slice(0, 4), ...__L.filter((S) => !__V.slice(0, 4).includes(S))]
        : shots.FILM_SHOTS || shots.SHOTS || [],
      __M = __R ? __live : shots;
    const hold =
      KS && archOn
        ? makeHold(FS.length, (i, f) =>
            (__M.filmCamera || __M.shotCamera)(FS[i].t0 + (FS[i].t1 - FS[i].t0 - 0.01) * f, ctx.train),
          )
        : null;
    const holdOn = GP('treeHold', 1) > 0 ? 8 : 0;
    const cm = await import('../../../core/common.js');
    const sh = (cm.SM || [{ half: 160 }, { half: 560 }]).slice(0, 2).map((s, i) => {
      const texel = (2 * s.half) / (cm.SM_N || 4096);
      const set = makeSet([12000, 0, 0, 0]);
      fill(set, true, texel);
      set.uf[24] = i ? 60 : 40;
      const m =
        ctx.engine.sm?.[i]?.m ||
        mmul(
          ortho(-s.half, s.half, -s.half, s.half, 0, 3000),
          lookAt(
            sun.map((v) => v * 1500),
            [0, 0, 0],
          ),
        );
      set.uf.set(planes(m, 30).flat(), 4);
      //
      set.texel = texel;
      return set;
    });
    for (const s of sh) {
      //
      let need = 0;
      const tgt = s.uf[24];
      const est = (tg) => {
        let n = 0;
        for (let i = 0; i < N; i++) {
          const B = built[inst[i].a],
            s2 = (inst[i].k / s.texel) ** 2;
          const px = trees[i].x,
            py = trees[i].y,
            pz = trees[i].z;
          let inside = true;
          for (let q = 0; q < 4; q++) {
            const o = 4 + q * 4;
            if (s.uf[o] * px + s.uf[o + 1] * py + s.uf[o + 2] * pz + s.uf[o + 3] < -20) inside = false;
          }
          if (!inside) continue;
          let l = 4;
          while (l > 0 && B.levels[l].mean * s2 > tg * 2) l--;
          n += B.levels[l].count / 64 + 1;
        }
        return n;
      };
      while ((need = est(s.uf[24])) > s.caps[0] * 0.9 && s.uf[24] < 5000) s.uf[24] *= 1.5;
      dev.queue.writeBuffer(s.u, 0, s.uf);
      const e = dev.createCommandEncoder();
      s.encode(e);
      dev.queue.submit([e.finish()]);
    }
    TIERS.forEach((t, i) => {
      if (!main.caps[i]) return;
      ctx.addDrawable({
        label: 'trees' + i,
        code:
          SH.COMMON +
          SH.SHARED +
          SH.OUTS +
          (!!t.lim ? SH.DRAW(i === 2 ? 32 : t.S, true, true, null, true) : SH.DRAW(t.S, t.tri, !ref, CK, !!CK)),
        bindGroupLayout: !!t.lim ? listL : drawL,
        bindGroup: main.draw[i],
        castsStaticShadow: i === 0,
        draw: (p, v) => {
          const S = v.kind === 'main' ? main : sh[v.level || 0];
          if (!S || (stats.off && S === main)) return;
          if (KS && S === main) {
            if (i === 0) {
              p.setIndexBuffer(kidx, 'uint32');
              p.drawIndexedIndirect(S.args, 0);
            } else p.drawIndirect(S.args, i * 32);
            return;
          }
          if (S !== main) p.setBindGroup(1, S.draw[0]);
          if (t.tri) {
            p.drawIndirect(S.args, i * 32);
            return;
          }
          p.setIndexBuffer(ibuf, 'uint32');
          p.drawIndexedIndirect(S.args, i * 32);
        },
      });
    });
    [
      [16, 8],
      [6, 4],
    ].forEach(([nr, ns], i) => {
      const strip = card && i === 1;
      ctx.addDrawable({
        label: 'trunks' + i,
        code: SH.COMMON + SH.SHARED + (strip ? SH.STRIPS(barkTable()) : SH.TRUNK(nr, ns, barkTable())) + W.trunk,
        bindGroupLayout: trL,
        bindGroup: main.tr[i],
        castsStaticShadow: true,
        draw: (p, v) => {
          const S = v.kind === 'main' ? main : sh[v.level || 0];
          if (!S || (stats.off && S === main)) return;
          if (strip && S === main) {
            p.drawIndirect(S.args, 6 * 32);
            return;
          }
          if (S !== main) p.setBindGroup(1, S.tr[i]);
          p.drawIndirect(S.args, (4 + i) * 32);
        },
      });
    });
    if (KS)
      globalThis.__hiddenProbe?.('t', {
        N,
        keys: treeKeys(F, N, 40, 20),
        chunks: main.bufs[1],
        cnt: main.cnt,
        KS,
        TRCAP,
      });
    stats.read = async () => {
      const b = mk(32, U.MAP_READ | U.COPY_DST),
        e = dev.createCommandEncoder();
      e.copyBufferToBuffer(main.cnt, 0, b, 0, 32);
      dev.queue.submit([e.finish()]);
      await b.mapAsync(GPUMapMode.READ);
      const r = Array.from(new Uint32Array(b.getMappedRange()));
      b.destroy();
      return r;
    };
    return {
      update(t, fr) {
        W.update(t, fr);
        const u = main.uf,
          fov = ((fr.lens?.fovY || fr.cam.fovY || 40) * Math.PI) / 180;
        u.set(
          [
            fr.camPos[0],
            fr.camPos[1],
            fr.camPos[2],
            fr.pxScale || (fr.outHeight || fr.height) / (2 * Math.tan(fov / 2)),
          ],
          0,
        );
        u.set(planes(cullVP(fr), 0).flat(), 4);
        u[26] = t;
        u[27] = fr.prevT ?? t;
        if (card) {
          u.set(lens.update(fr), 20);
          stats.blur = +lens.k().toFixed(2);
        }
        if (shareBy != null) {
          const k = +(typeof shareBy === 'function' ? shareBy.call(agg, t, u) : shareBy),
            sh2 = Number.isFinite(k) ? Math.min(1, Math.max(0.05, k)) : 1;
          curLimit = limit0 * sh2;
          stats.share = +sh2.toFixed(3);
        }
        u[24] = baseLod * budget(u);
        stats.scale = +(u[24] / baseLod).toFixed(2);
        if (card) u[42] = lastSlack; //
        if (hold) {
          const sh = hold(staged(fr).cam);
          main.uu[29] = sh < 0 ? 0 : Math.min(5, sh + 1) | (sh < 4 ? holdOn : 0);
        }
        dev.queue.writeBuffer(main.u, 0, u);
        if (hid) {
          //
          const m = hid.at(fr);
          if (hid.cell !== hidAt) {
            hidAt = hid.cell;
            hidB.fill(0);
            if (m) for (let i = 0; i < N; i++) if (m[i]) hidB[i >> 5] |= 1 << (i & 31);
            dev.queue.writeBuffer(main.bufs[1], (KS.rec + N) * 16, hidB);
          }
        }
        agg?.update?.(t, fr, u);
      },
      prepare(e, fr) {
        if (!stats.off) {
          main.encode(e);
          agg?.prepare?.(e, fr);
        }
      },
    };
  }
}

function planes(m, pad) {
  const r = (i) => [m[i], m[i + 4], m[i + 8], m[i + 12]],
    R = [r(0), r(1), r(2), r(3)];
  const c = (a, b, s) => {
    const p = a.map((v, i) => v + s * b[i]);
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    const q = p.map((v) => v / l);
    q[3] += pad;
    return q;
  };
  return [c(R[3], R[0], 1), c(R[3], R[0], -1), c(R[3], R[1], 1), c(R[3], R[1], -1), [0, 0, 0, 1e9]];
}

//
function neighbourhood(trees, inst, built, sun) {
  const out = new Float32Array(trees.length * 2),
    C = 4,
    top = new Map();
  const key = (i, j) => (i + 32768) * 65536 + (j + 32768);
  trees.forEach((t, n) => {
    if (t.height < 3 || t.species === 'log' || t.species === 'snag') return;
    const k = key(Math.floor(t.x / C), Math.floor(t.z / C)),
      h = t.y + t.height,
      B = built[inst[n].a];
    const v = top.get(k);
    const den = (!B.totalA ? 0 : B.g.species === 'larch' ? 0.45 : 0.8) * Math.min(1, (B.g.Lmax * inst[n].kw) / 3);
    if (!v) top.set(k, [h, den, t.y + B.g.crownBase * inst[n].k]);
    else {
      v[0] = Math.max(v[0], h);
      v[1] = Math.min(1.5, v[1] + den);
      v[2] = Math.min(v[2], t.y + B.g.crownBase * inst[n].k);
    }
  });
  const lh = Math.hypot(sun[0], sun[2]) || 1,
    dx = sun[0] / lh,
    dz = sun[2] / lh,
    rise = sun[1] / lh;
  trees.forEach((t, n) => {
    const ci = Math.floor(t.x / C),
      cj = Math.floor(t.z / C),
      mid = t.y + t.height * 0.6;
    let o = 0;
    for (let a = -2; a <= 2; a++)
      for (let b = -2; b <= 2; b++) {
        if (!a && !b) continue;
        const v = top.get(key(ci + a, cj + b));
        if (v) o += v[1] * Math.min(1, Math.max(0, (v[0] - mid) / 12 + 0.4));
      }
    out[n * 2] = 1 - 0.3 * Math.min(1, o / 8);
    let tau = 0;
    for (let d = 6; d < 120; d += C) {
      const v = top.get(key(Math.floor((t.x + dx * d) / C), Math.floor((t.z + dz * d) / C)));
      const y = mid + d * rise;
      if (v && y < v[0] && y > v[2] - 3) {
        tau += v[1] * 1.1;
        if (tau > 4) break;
      }
    }
    out[n * 2 + 1] = Math.exp(-tau);
  });
  return out;
}

//
function overlaps(trees, inst, built) {
  const out = new Float32Array(trees.length * 8),
    C = 8,
    cells = new Map(),
    R = new Float32Array(trees.length);
  const key = (i, j) => (i + 32768) * 65536 + (j + 32768);
  trees.forEach((t, n) => {
    const B = built[inst[n].a];
    if (!(B.totalA > 0) || t.height < 4) return;
    R[n] = B.g.Lmax * inst[n].kw;
    const k = key(Math.floor(t.x / C), Math.floor(t.z / C));
    const l = cells.get(k);
    if (l) l.push(n);
    else cells.set(k, [n]);
  });
  trees.forEach((t, n) => {
    if (!R[n]) return;
    const ci = Math.floor(t.x / C),
      cj = Math.floor(t.z / C);
    let b0 = -1,
      b1 = -1,
      s0 = 0.3,
      s1 = 0.3;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const m of cells.get(key(ci + a, cj + b)) || []) {
          if (m === n) continue;
          const q = trees[m],
            s = R[n] + R[m] - Math.hypot(q.x - t.x, q.z - t.z);
          if (s <= s1 || q.y + q.height < t.y + t.height * 0.6) continue;
          if (s > s0) {
            b1 = b0;
            s1 = s0;
            b0 = m;
            s0 = s;
          } else {
            b1 = m;
            s1 = s;
          }
        }
    [b0, b1].forEach((m, j) => {
      if (m < 0) return;
      const q = trees[m];
      out.set(
        [q.x, q.y + q.height, q.z, R[m] * 0.9 * (built[inst[m].a].g.species === 'larch' ? -1 : 1)],
        n * 8 + j * 4,
      );
    });
  });
  return out;
}

//
function acrossView(cams, t, n) {
  let best = 0,
    out = null;
  for (const c of cams) {
    const x = t.x - c.position[0],
      z = t.z - c.position[2],
      fx = c.target[0] - c.position[0],
      fz = c.target[2] - c.position[2],
      fl = Math.hypot(fx, fz) || 1;
    const d = (x * fx + z * fz) / fl,
      th = (Math.tan(((c.fovY || 30) * Math.PI) / 360) * 16) / 9,
      side = (x * -fz + z * fx) / fl / (d * th);
    if (d < 1 || Math.abs(side) > 1.1) continue;
    const s = t.height / (d * th);
    if (s > best) {
      best = s;
      const sg = Math.abs(side) > 0.3 ? -Math.sign(side) : n % 2 ? 1 : -1;
      out = Math.atan2(z, x) + sg * 1.35;
    }
  }
  return out;
}

//
function seenPx(cams, t) {
  let best = 0;
  for (const c of cams) {
    const x = t.x - c.position[0],
      z = t.z - c.position[2],
      fx = c.target[0] - c.position[0],
      fz = c.target[2] - c.position[2],
      fl = Math.hypot(fx, fz) || 1;
    const d = (x * fx + z * fz) / fl;
    if (d < 1) continue;
    const th = Math.tan(((c.fovY || 30) * Math.PI) / 360),
      s = (t.height / (d * th)) * 540;
    if (s <= best) continue;
    const side = (x * -fz + z * fx) / fl / ((d * th * 16) / 9);
    if (Math.abs(side) < 1.1 + s / 2000) best = s;
  }
  return best;
}

import * as __live from './livefilm.js';
