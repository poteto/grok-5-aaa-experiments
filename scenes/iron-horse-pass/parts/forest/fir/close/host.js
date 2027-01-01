import { offsets, fieldOn } from '../../../../core/eng/open-spread-cull.js';
//
//
import { valleyTree } from '../../valleylook.js';
import { landHidden } from '../../valleyhide.js';
import { seamWGSL } from '../../trees/seamfit.js';
import { standPack } from '../../../../core/x/leaf/trees.js';
import { EW, hsh, clamp, sat } from './kit.js';
import { MODS, closeJob } from './mods.js';
import { keptOf, takeEarly } from './early.js';
import { ascHold, ascPark, ascRelease } from '../../ascent/cap.js';
import { ascReady, ascStored } from '../../ascent/stored.js';
import { standOf, compose, farScale } from './stand.js';
import { loadPaths, shotOf, shotView, allPaths } from './shots.js';
import { closeSet, speciesOf, earlyViews, pxIn, SET } from '../set.js';
import { weather } from '../../trees/catalog.js';
import * as SHOTS from '../../../../vista/stage.js';
import { sliceAtlas, sliceSize, sliceDraw, LAYERS, SLICE_K } from './slices.js';

const RAMP = [
  [0.238, 0.202, 0.05],
  [0.292, 0.205, 0.05],
  [0.295, 0.186, 0.051],
  [0.275, 0.166, 0.052],
  [0.25, 0.148, 0.053],
];
const CONI = { spruce: [0.05, 0.076, 0.046], fir: [0.05, 0.079, 0.049], pine: [0.058, 0.077, 0.045] };
const swell = (t) => 0.6 * Math.sin(t.x * 0.11 + t.z * 0.07 + 1.3) + 0.4 * Math.sin(t.x * -0.05 + t.z * 0.13 + 4.1);

const COMMON = /*wgsl*/ `
struct S2T { p: vec4f, r: vec4f, ln: vec4f, col: vec4f, nb: vec4f, nb2: vec4f };
struct S2E { c: vec4f, a: vec4f, l: vec4u, d: vec4u };
struct S2F { amb: vec4f, lo: vec4f, dir: vec4f, sh0: vec4f, sh1: vec4f, sh2: vec4f };
`;
//
let VIEWS = null,
  CACHEP = null;
async function views() {
  if (VIEWS) return VIEWS;
  VIEWS = [];
  try {
    const m = await import('../../../../vista/stage.js'),
      cam = m.filmCamera || m.shotCamera;
    (m.FILM_SHOTS || m.SHOTS).forEach((S, i) => {
      for (let k = 0; k < 5; k++) {
        const c = cam(S.t0 + 0.05 + ((S.t1 - S.t0 - 0.1) * k) / 4);
        if (!c?.position) continue;
        const p = Array.from(c.position),
          q = Array.from(c.target);
        let f = q.map((v, j) => v - p[j]);
        const l = Math.hypot(...f);
        f = f.map((v) => v / l);
        const rl = Math.hypot(f[0], f[2]) || 1,
          r = [-f[2] / rl, 0, f[0] / rl],
          up = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
        VIEWS.push({ i, t0: S.t0, p, f, r, up, th: Math.tan(((c.fovY || 40) * Math.PI) / 360) });
      }
    });
  } catch {}
  return VIEWS;
}
function seen(t) {
  let px = 0,
    late = 0,
    face = t.s2face ?? 0,
    shot = -1,
    sx = 0;
  for (const c of VIEWS || []) {
    const dx = t.x - c.p[0],
      dy = t.y + t.height / 2 - c.p[1],
      dz = t.z - c.p[2],
      d = dx * c.f[0] + dy * c.f[1] + dz * c.f[2];
    if (d < 1) continue;
    const x = dx * c.r[0] + dz * c.r[2],
      y = dx * c.up[0] + dy * c.up[1] + dz * c.up[2],
      m = t.height / 2;
    if (Math.abs(x) > (d * c.th * 16) / 9 + m || Math.abs(y) > d * c.th + m) continue;
    const s = ((t.height / d) * 540) / c.th;
    if (c.t0 < 16) {
      if (s > px) {
        px = s;
        face = Math.atan2(-dz, -dx);
        shot = c.i;
        sx = x / ((d * c.th * 16) / 9);
      }
    } else late = Math.max(late, s);
  }
  return { px, late, face, shot, sx };
}

//
export function split(ctx, trees) {
  const rest = [],
    own = {},
    mine = closeSet(ctx, SHOTS);
  for (const t of trees) {
    const k = speciesOf(t);
    if (MODS[k]?.ON && mine(t)) (own[k] ||= []).push(t);
    else rest.push(t);
  }
  //
  let alone = 0;
  for (const t of rest) if (t.dress && t.height > 8 && ++alone > 500) break;
  return { rest, own, alone: alone > 500 };
}

//
//
export function routeClose(ctx, A, B) {
  const lim = (k) => +(ctx.param?.('fcmove_' + k, SET.move[k]) ?? 0),
    M = { larch: lim('larch'), conifer: lim('conifer') };
  if (!(M.larch > 0 || M.conifer > 0) || ctx.baking || !ctx.device) return;
  const mine = closeSet(ctx, SHOTS),
    V = earlyViews(SHOTS),
    whole = B.filter((t) => t.height > 0),
    W = weather(whole),
    gone = new Set();
  let m = 0;
  whole.forEach((t, i) => {
    const k = speciesOf(t);
    if (
      M[k] > 0 &&
      MODS[k]?.ON &&
      W[i] === t &&
      !t.hero &&
      !t.framing &&
      !t.seat &&
      !t.sheds &&
      mine(t) &&
      V.every((c) => pxIn(c, t) < M[k])
    ) {
      A.push(t);
      gone.add(t);
    } else B[m++] = t;
  });
  B.length = m;
  if (gone.size) {
    B.whole = whole;
    B.gone = gone;
  }
}

function grid(all) {
  const C = 8,
    cells = new Map(),
    key = (i, j) => (i + 8192) * 16384 + j + 8192;
  for (const t of all) {
    if (!(t.height > 4) || t.skip || t.scrub || t.species === 'log' || t.species === 'snag') continue;
    const k = key(Math.floor(t.x / C), Math.floor(t.z / C));
    let l = cells.get(k);
    if (!l) cells.set(k, (l = []));
    l.push(t);
  }
  return (x, z, R, fn) => {
    const n = Math.ceil(R / C),
      ci = Math.floor(x / C),
      cj = Math.floor(z / C);
    for (let a = -n; a <= n; a++)
      for (let b = -n; b <= n; b++) for (const o of cells.get(key(ci + a, cj + b)) || []) fn(o);
  };
}

function plan(ctx, k, trees) {
  const M = MODS[k],
    sunEl = Math.asin(ctx.layout.SUN_DIR[1]);
  const near = grid(ctx.forest?.trees || trees);
  const sites = trees.map((t, i) => {
    const id = (t.id ?? i) | 0,
      s = { id, r: hsh(id * 13 + 5), ...seen(t), near };
    //
    let cw = 0,
      ox = 0,
      oz = 0,
      top = 0,
      tw = 0;
    near(t.x, t.z, 12, (o) => {
      if (o === t) return;
      const dx = o.x - t.x,
        dz = o.z - t.z,
        d = Math.hypot(dx, dz);
      if (d < 0.01 || d > 12) return;
      const w = (1 - d / 12) * Math.min(1.5, o.height / t.height);
      cw += w;
      ox -= (dx / d) * w;
      oz -= (dz / d) * w;
      top += (o.y + o.height) * w;
      tw += w;
    });
    //
    let occ = 0;
    const fx = Math.cos(s.face),
      fz = Math.sin(s.face);
    if (s.px > 0)
      for (let q = 4; q <= 28; q += 8)
        near(t.x + fx * q, t.z + fz * q, 6, (o) => {
          if (o === t) return;
          const dx = o.x - t.x,
            dz = o.z - t.z,
            al = dx * fx + dz * fz;
          if (al < q - 4 || al >= q + 4) return;
          const pe = Math.abs(dx * fz - dz * fx),
            r = o.height * 0.13 + t.height * 0.08;
          if (pe > r) return;
          const up = sat((o.y + o.height - t.y - t.height * 0.3) / (t.height * 0.6));
          occ += (1 - pe / r) * up * (1 - al / 40);
        });
    s.occ = sat(occ * 0.8);
    s.crowd = sat(cw / 4);
    s.open = Math.atan2(oz, ox);
    s.openK = sat((Math.hypot(ox, oz) / Math.max(cw, 0.5)) * 1.5);
    s.expo = tw > 0.2 ? clamp((t.y + t.height - top / tw) / t.height, -1, 1) : 0.5;
    return s;
  });
  M.prepare?.(ctx, trees, sites);
  const pick = trees.map((t, i) => clamp(M.pick(t, sites[i]) | 0, 0, M.MODELS.length - 1));
  const ascHeld = ascHold(M, pick);
  //
  const cap = +(ctx.param?.('fcmax', M.CFG.max ?? 16) ?? 16),
    use = new Map(),
    kept = cap === (M.CFG.max ?? 16) && keptOf(k);
  pick.forEach((p, i) => use.set(p, (use.get(p) || 0) + 1 + (sites[i].px / 150) ** 2));
  ascPark(ascHeld, pick, use);
  if (kept ? pick.some((p) => !kept.includes(p)) : use.size > cap) {
    const rank = [...use.keys()].sort((a, b) => use.get(b) - use.get(a) || a - b),
      keep = [],
      to = new Map(),
      MD = M.MODELS;
    const cost = (a, b) => {
      const A = MD[a],
        B = MD[b];
      return (
        (A.id === B.id ? 0 : 1) +
        Math.abs(A.w - B.w) * 20 +
        Math.abs((A.base || 0) - (B.base || 0)) * 4 +
        Math.abs((A.dens ?? 1) - (B.dens ?? 1)) * 3 +
        (!!A.dead !== !!B.dead ? 5 : 0) +
        (A.fir !== B.fir ? 0.5 : 0)
      );
    };
    const near = (p) => {
      let best = keep[0],
        bc = 1e9;
      for (const q of keep) {
        const c = cost(p, q);
        if (c < bc) {
          bc = c;
          best = q;
        }
      }
      return [best, bc];
    };
    //
    if (kept) keep.push(...kept);
    else
      for (const lim of [1.2, 0.6, -1])
        for (const p of rank)
          if (keep.length < cap && !keep.includes(p) && (!keep.length || near(p)[1] > lim)) keep.push(p);
    for (const p of rank) if (!keep.includes(p)) to.set(p, near(p)[0]);
    for (let i = 0; i < pick.length; i++)
      if (to.has(pick[i])) {
        const q = to.get(pick[i]);
        sites[i].fw = clamp(Math.sqrt(MD[pick[i]].w / MD[q].w), 0.85, 1.15);
        pick[i] = q;
      }
  }
  ascRelease(ascHeld, pick, ctx);
  const ids = [...new Set(pick)].sort((a, b) => a - b);
  return { k, M, trees, sites, pick, ids, jobs: ids.map((i) => ({ k: 'close', m: k, i, sunEl })) };
}

//
const knobNames = () => [
  ...new Set([...Object.keys(SLICE_K), ...Object.values(MODS).flatMap((M) => Object.keys(M.KNOBS || {}))]),
  'fcmask',
];
const knobRoom = (KN) => Math.max(4, Math.ceil(KN.length / 4) * 4);
//
export function lightPipe(ctx, cache) {
  const dev = ctx.device;
  if (!CACHEP || CACHEP.dev !== dev) {
    const l3 = dev.createBindGroupLayout({
      entries: [0, 1].map((binding) => ({
        binding,
        visibility: GPUShaderStage.COMPUTE,
        buffer: { type: binding ? 'storage' : 'read-only-storage' },
      })),
    });
    CACHEP = {
      dev,
      l3,
      list: [],
      p: ctx
        .shader(ctx.commonWGSL + cache, 's2-light')
        .then((module) =>
          dev.createComputePipelineAsync({
            label: 's2-light',
            layout: dev.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL, l3] }),
            compute: { module, entryPoint: 'main' },
          }),
        ),
    };
    CACHEP.p.catch(() => {});
  }
  return CACHEP;
}
//
function pipes(ctx, M, cache) {
  const dev = ctx.device,
    P = lightPipe(ctx, cache);
  if (P.d1 && ctx.engine?.drawables?.includes(P.d1) !== false) return P;
  const KN = knobNames(),
    NK = knobRoom(KN),
    C = M.CFG || {};
  const kn = (s) =>
    s.replace(/\$(\w+)/g, (m, k) => {
      const i = KN.indexOf(k);
      if (i < 0) throw new Error(`no knob ${k}`);
      return `fcD[${i >> 2}].${'xyzw'[i & 3]}`;
    });
  const K = {
    k0: 1.6,
    k1: 2.2,
    g0: 1.65,
    g1: 1.15,
    ms: 0.16,
    a0: 0.9,
    a1: 0.5,
    fl: 0.28,
    low: 0.4,
    cap: 0.34,
    fm: 0.75,
    ...(C.K || {}),
    seam: seamWGSL(ctx),
    nk: NK / 4,
    kn,
  };
  const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const ent = [0, 1, 2, 3, 4].map((binding) => ({ binding, visibility: VF, buffer: { type: 'read-only-storage' } }));
  ent.push(
    { binding: 5, visibility: VF, texture: { viewDimension: '2d-array' } },
    { binding: 6, visibility: VF, sampler: {} },
  );
  P.l1 = dev.createBindGroupLayout({ entries: ent });
  P.list = [];
  P.d1 = ctx.addDrawable({
    label: 'close-trees',
    code: sliceDraw(K, COMMON),
    bindGroupLayout: P.l1,
    castsStaticShadow: true,
    draw(p, v) {
      for (const o of P.list) o(p, v);
    },
  });
  return P;
}

export async function prebuildClose(ctx, trees, pool, cache) {
  const S = split(ctx, trees),
    ks = Object.keys(S.own);
  const P = ks.length && ctx.frameBGL && ctx.device && !ctx.baking ? pipes(ctx, MODS[ks[0]], cache) : null;
  await views();
  await loadPaths();
  await ascReady(ctx);
  S.plans = ks.map((k) => ({ ...plan(ctx, k, S.own[k]), alone: S.alone, cache, P }));
  const ascBack = ascStored(S.plans, pool);
  for (const p of S.plans) if (pool) p.wait = takeEarly(p.jobs, pool);
  ascBack();
  return S;
}
export async function initClose(ctx, S) {
  const hs = await Promise.all(S.plans.map((p) => initOne(ctx, p)));
  const all = hs.map((o) => o.stand).filter(Boolean),
    sk = +(ctx.param?.('fcstand', 1) ?? 1),
    T = all.length && sk > 0 && allPaths().find((s) => standOf(s) === 1);
  if (T) compose(T, all, sk).forEach((a, j) => all[j].put(a));
  const h = {
    lateInit: async (c) => {
      await Promise.all(hs.map((o) => o.lateInit?.(c)));
    },
    bakeInput: () => ({ meshes: hs.flatMap((o) => o.bakeInput?.().meshes || []) }),
  };
  for (const k of ['update', 'prepare'])
    h[k] = (...a) => {
      for (const o of hs) o[k]?.(...a);
    };
  return h;
}

async function initOne(ctx, { k: name, M, trees, sites, pick, ids, jobs, wait, alone, cache, P }) {
  ctx.treeStats ||= {};
  const N = trees.length,
    t0 = performance.now(),
    C = M.CFG || {},
    lar = name === 'larch';
  const G = (k, d) => +(ctx.param?.(k, d) ?? d);
  const sun = ctx.layout.SUN_DIR,
    sunAz = Math.atan2(sun[2], sun[0]);
  const lh = Math.hypot(sun[0], sun[2]) || 1,
    sdx = sun[0] / lh,
    sdz = sun[2] / lh,
    rise = sun[1] / lh;
  const SPECS = M.MODELS.map((s) => ({ kind: name, w: 0.26, base: 0.1, dead: 0, dens: 1, ...s }));
  const tintC = [1.05, 1.02, 0.88],
    csat = 1.02,
    tintL = [1.03, 1.04, 0.82];
  const colOf = (t, i) => {
    const id = (t.id ?? i) | 0,
      S = SPECS[pick[i]],
      v = S.kind === 'larch' ? 0.82 + 0.3 * hsh(id + 17) : 0.76 + 0.5 * hsh(id + 17);
    if (S.kind === 'larch') {
      let h =
        0.4 +
        Math.max(-0.12, Math.min(0.12, ((t.hue ?? 0.45) - 0.45) * 0.4)) +
        (hsh(id + 5) + hsh(id + 8) * 0.5 - 0.75) * 0.6 +
        0.08 * Math.sin(t.x * 0.07 - t.z * 0.09);
      if (h > 0.6) h = 0.6 + (h - 0.6) * 0.5;
      const x = Math.max(0, Math.min(3.999, h * 4)),
        a = x | 0;
      return RAMP[a].map((c, j) => (c + (RAMP[a + 1][j] - c) * (x - a)) * v * tintL[j]);
    }
    if (S.kind === 'scrub') return (hsh(id + 3) < 0.5 ? [0.085, 0.08, 0.045] : [0.13, 0.085, 0.045]).map((c) => c * v);
    if (S.kind === 'snag') return [0.15, 0.14, 0.13];
    const w = Math.max(-0.5, Math.min(0.5, (t.hue ?? 0.5) - 0.5)) * 0.5 + (hsh(id + 6) - 0.3) * 0.9,
      gr = hsh(id + 61);
    const cc = (CONI[t.species] || CONI.fir).map((c, j) => c * v * (1 + [0.2, 0.02, -0.18][j] * w) * tintC[j]),
      cy = 0.2126 * cc[0] + 0.7152 * cc[1] + 0.0722 * cc[2];
    return cc.map((c) => Math.max(0.002, cy + (c - cy) * (0.75 + 0.5 * gr) * csat));
  };
  //
  const wk = trees.map(
    (t, i) =>
      (0.82 + 0.46 * hsh(((t.id ?? i) | 0) + 9)) *
      (t.height > 8
        ? SPECS[pick[i]].kind === 'conifer'
          ? 0.95
          : 1.03 * Math.min(1, (0.26 / SPECS[pick[i]].w) * 0.6 + 0.4)
        : 1) *
      (1 + (SPECS[pick[i]].kind === 'larch' ? 0.15 : 0.14) * (t.s2w || 0)) *
      (t.s2 === 2 ? 1.08 : 1) *
      (SPECS[pick[i]].kind === 'scrub' ? 1 : Math.min(1.1, Math.max(0.92, 1.15 - 0.01 * (t.height - 4)))),
  );
  const radOf = (i) => trees[i].height * SPECS[pick[i]].w * 0.5 * wk[i];
  const bakeInput = () => {
    const pos = [];
    for (let k = 0; k < 3; k++) {
      const a = k * 1.0472,
        x = Math.cos(a),
        z = Math.sin(a);
      pos.push(-x, 0.25, -z, x, 0.25, z, 0, 1, 0);
    }
    const X = new Float32Array(N * 12);
    trees.forEach((t, i) => {
      const r = radOf(i);
      X.set([r, 0, 0, 0, t.height, 0, 0, 0, r, t.x, t.y, t.z], i * 12);
    });
    const c = lar ? [0.28, 0.19, 0.052] : CONI.fir;
    return {
      meshes: [
        {
          positions: new Float32Array(pos),
          indices: Uint32Array.from({ length: 9 }, (_, i) => i),
          albedo: c,
          rough: 0.7,
          transforms: X,
          transmit: c.map((v) => v * 0.6),
          coverage: lar ? 0.55 : 0.75,
        },
      ],
    };
  };
  const hooks = { bakeInput };
  if (ctx.baking || !ctx.device) return hooks;
  const got = wait ? await wait() : jobs.map(closeJob),
    built = [];
  let tot = 0,
    maxN = 0;
  for (const b of got) {
    b.at = tot;
    tot += b.n;
    maxN = Math.max(maxN, b.n);
  }
  const eu = new Uint32Array((tot + 1) * EW);
  ids.forEach((id, j) => {
    built[id] = got[j];
    eu.set(new Uint32Array(got[j].buf), got[j].at * EW);
  });
  //
  const NC = 6,
    cells = new Map(),
    key = (i, j) => (i + 8192) * 16384 + j + 8192;
  for (const t of ctx.forest?.trees || trees) {
    if (t.height < 3 || t.species === 'log' || t.species === 'snag' || t.specimen === 'B1') continue;
    if (!t.s2 && (t.x < -900 || t.x > 900 || t.z < -900 || t.z > 600)) continue;
    const k = key(Math.floor(t.x / NC), Math.floor(t.z / NC));
    let l = cells.get(k);
    if (!l) cells.set(k, (l = []));
    l.push(t);
  }
  const crow = (o) => ({
    o,
    r: o.height * 0.15,
    top: o.y + o.height,
    base: o.y + o.height * 0.2,
    d: o.species === 'larch' ? 0.65 : 0.9,
  });
  for (const [k, l] of cells) cells.set(k, l.map(crow));
  const nbLight = (t, r) => {
    const res = [0, 0, 0, 1],
      near = [],
      ci = Math.floor(t.x / NC),
      cj = Math.floor(t.z / NC),
      seen = new Set();
    for (let d = 0; d < 90; d += NC / 2) {
      const i0 = Math.floor((t.x + sdx * d) / NC),
        j0 = Math.floor((t.z + sdz * d) / NC);
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) {
          const k = key(i0 + a, j0 + b);
          if (seen.has(k)) continue;
          seen.add(k);
          for (const c of cells.get(k) || []) if (c.o !== t) near.push(c);
        }
    }
    let cover = 0;
    for (let a = -2; a <= 2; a++)
      for (let b = -2; b <= 2; b++)
        for (const c of cells.get(key(ci + a, cj + b)) || []) {
          if (c.o === t) continue;
          const d = Math.hypot(c.o.x - t.x, c.o.z - t.z),
            up = c.top - (t.y + t.height * 0.4);
          if (d < 12 && up > 0) cover += ((c.r * c.r * c.d) / (d * d + 8)) * Math.min(1, up / 8);
        }
    res[3] = 0.25 + 0.75 / (1 + cover * 5);
    for (let q = 0; q < 3; q++) {
      const y0 = t.y + t.height * [0.3, 0.6, 0.9][q];
      let v = 0;
      for (const off of [-0.6, 0, 0.6]) {
        const x0 = t.x - sdz * r * off,
          z0 = t.z + sdx * r * off;
        let tau = 0;
        for (const c of near) {
          const dx = c.o.x - x0,
            dz = c.o.z - z0,
            al = dx * sdx + dz * sdz;
          if (al < 0.5) continue;
          const pe = Math.abs(dx * sdz - dz * sdx);
          if (pe > c.r) continue;
          const y = y0 + al * rise;
          if (y > c.top || y < c.base) continue;
          const re = c.r * Math.min(1, 0.25 + (c.top - y) / (c.o.height * 0.6));
          if (pe > re) continue;
          tau += c.d * 2.2 * Math.sqrt(1 - (pe / re) ** 2);
          if (tau > 5) break;
        }
        v += Math.exp(-tau) / 3;
      }
      res[q] = v;
    }
    return res;
  };
  const KN = knobNames(M),
    NK = knobRoom(KN);
  //
  const KV = C.slices
    ? { ...SLICE_K, ...(M.KNOBS || {}), isl: lar ? 1 : 0, cast: C.cast ?? 1 }
    : { ...(M.KNOBS || {}) };
  if (alone && lar && C.slices) {
    KV.fgold = (KV.fgold + KV.gold) / 2 - 0.2;
    KV.fsat = (KV.fsat + KV.sat) / 2;
    KV.fgain *= 0.9;
  }
  const D = new Float32Array(NK + N * 12);
  KN.forEach((k, i) => (D[i] = G(`${name}.${k}`, KV[k] ?? 0)));
  const F = new Float32Array(N * 24),
    AREA = new Float32Array(N),
    CNT = new Float32Array(N);
  trees.forEach((t, i) => {
    const id = (t.id ?? i) | 0,
      s = pick[i],
      S = SPECS[s],
      B = built[s],
      site = sites[i];
    const H =
      t.height * (t.height > 6 && !t.hero && !t.framing && !t.seat ? 0.88 + 0.26 * hsh(id + 12) + 0.08 * swell(t) : 1);
    let yaw = (t.s2face ?? 0) + Math.PI / 2 + (hsh(id + 31) < 0.5 ? 0 : Math.PI) + (hsh(id + 32) - 0.5) * 1.0;
    if (Number.isFinite(t.openYaw) && (S.id === 'L5' || (t.edge ?? 0) > 0.5) && hsh(id + 33) < 0.6)
      yaw = -t.openYaw + (hsh(id + 3) - 0.5) * 0.6;
    const lq = hsh(id + 23),
      lean = t.s2
        ? Math.min(0.14, Math.max(0, Math.abs(t.lean ?? 0.025 * hsh(id + 21))))
        : Math.min(0.07, (0.005 + 0.06 * lq * lq) * (0.7 + 0.5 * Math.min(1, t.lean ?? 0.5))),
      la = Number.isFinite(t.leanYaw) ? t.leanYaw : hsh(id + 22) * 6.283;
    const nl = nbLight(t, radOf(i));
    if (t.s2w) for (let q = 0; q < 3; q++) nl[q] += (1 - nl[q]) * 0.3 * t.s2w;
    const R = {
      H,
      w: wk[i],
      yaw,
      lean: [Math.cos(la) * lean, Math.sin(la) * lean],
      col: colOf(t, i),
      nb: nl,
      shape: C.shape === false ? 0 : 1 + Math.floor(hsh(id + 71) * 254) + 0.02 + 0.96 * hsh(id + 72),
      X: [site.crowd, site.expo, site.openK, hsh(id + 77)],
      Y: [site.px, 0, 0, 0],
      lod: 1,
    };
    M.place?.(t, site, S, R);
    if (site.fw) R.w *= site.fw;
    const sc = R.H * R.w,
      r = t.height * S.w * 0.5 * R.w;
    let li = (sunAz - R.yaw) / (Math.PI / 4);
    li = ((li % 8) + 8) % 8;
    F.set(
      [
        t.x,
        t.y,
        t.z,
        R.H,
        Math.cos(R.yaw) * sc,
        Math.sin(R.yaw) * sc,
        r,
        B.at,
        R.lean[0],
        R.lean[1],
        1 - S.dead + 0.01,
        B.base ?? S.base,
        ...R.col,
        li,
        R.nb[0],
        R.nb[1],
        R.nb[2],
        lar ? standPack(t, S) : 1,
        R.nb[3] + (1 - R.nb[3]) * 0.4 * (t.s2w || 0),
        t.s2w || 0,
        t.s2cal || 0,
        R.shape,
      ],
      i * 24,
    );
    valleyTree(F, i * 24, t);
    D.set(R.X, NK + i * 12);
    D.set(R.Y, NK + i * 12 + 4);
    D[NK + i * 12] = D[NK + i * 12 + 6] = D[NK + i * 12 + 7] = 0;
    D.set(
      [0, farScale(R.H, lar, alone ? 0 : G('fcfar', 1)), hsh(id + 78), C.slices ? ids.indexOf(s) * LAYERS : 0],
      NK + i * 12 + 8,
    );
    AREA[i] = B.A * sc * R.H * R.lod;
    CNT[i] = B.n;
  });
  const dev = ctx.device,
    U = GPUBufferUsage;
  const bufT = ctx.buffer(F, U.STORAGE),
    bufE = ctx.buffer(eu, U.STORAGE);
  const bufV = dev.createBuffer({ size: N * 32, usage: U.STORAGE | U.COPY_DST }),
    bufF = dev.createBuffer({ size: N * 96, usage: U.STORAGE });
  const bufD = dev.createBuffer({ size: D.byteLength, usage: U.STORAGE | U.COPY_DST });
  dev.queue.writeBuffer(bufD, 0, D);
  (globalThis.__close ||= {})[name] = {
    sites,
    trees,
    pick,
    F,
    stats: null,
    set(o) {
      for (const k in o) {
        const i = KN.indexOf(k);
        if (i >= 0) D[i] = o[k];
        else console.log('noknob ' + k);
      }
      dev.queue.writeBuffer(bufD, 0, D, 0, NK);
    },
    get: () => Object.fromEntries(KN.map((k, i) => [k, D[i]])),
  };
  let tex = null;
  if (C.slices) {
    const A = sliceSize(got.length);
    tex = dev.createTexture({
      size: [A.w, A.h, A.layers],
      format: 'rgba8unorm',
      mipLevelCount: A.mips,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    sliceAtlas(got, tex, dev.queue);
    for (const b of got) b.mips = null;
  }
  const stats = { trees: N, models: ids.length, maxN, genMs: performance.now() - t0, MB: eu.byteLength / 1e6 };
  (ctx.treeStats.close ||= {})[name] = stats;
  globalThis.__close[name].stats = stats;
  const vb = new ArrayBuffer(N * 32),
    fade = new Float32Array(N),
    vF = new Float32Array(vb),
    vU = new Uint32Array(vb);
  const tier = new Int8Array(N),
    dist = new Float32Array(N);
  let cacheP = null,
    cacheG = null,
    cached = 0;
  const hidden = await landHidden(ctx, F);
  await loadPaths();
  //
  const fixOn = G('fcfix', 1) > 0 && ctx.engine?.mode !== 1,
    fixed = new Map();
  hooks.stand = {
    F,
    trees,
    lar,
    slim: (i) => !!SPECS[pick[i]].hab,
    put(a) {
      for (let i = 0; i < N; i++) {
        const o = NK + i * 12;
        D[o] = a[i * 4];
        D[o + 6] = a[i * 4 + 1];
        D[o + 7] = a[i * 4 + 2];
      }
      dev.queue.writeBuffer(bufD, 0, D);
    },
  };
  const sk = G('fcstand', 1);
  const viewOf = (S) => {
    let v = fixed.get(S);
    if (!v) {
      v = shotView(S, F, hidden);
      fixed.set(S, v);
      v.mode = standOf(S, v);
      if (v.mode === 1 && !(sk > 0)) v.mode = 0;
    }
    return v;
  };
  //
  const owO = offsets(F, N, 24);
  const inView = (i, pl) => {
    const ow = owO(),
      o = i * 24,
      H = F[o + 3],
      x = F[o] + ow[i * 3],
      y = F[o + 1] + H / 2 + ow[i * 3 + 1],
      z = F[o + 2] + ow[i * 3 + 2],
      rad = H / 2 + F[o + 6] + 1;
    for (let q = 0; q < 4; q++) {
      const p = pl[q];
      if (p[0] * x + p[1] * y + p[2] * z + p[3] < -rad) return false;
    }
    return true;
  };
  const emit = (V, pl, out) => {
    let n = 0;
    V.ranges.forEach((r, k) => {
      const s = n;
      for (let j = r[0]; j < r[0] + r[1]; j++)
        if (inView(V.u[j * 4], pl)) {
          vU.set(V.u.subarray(j * 4, j * 4 + 4), n * 4);
          n++;
        }
      out[k] = [s, n - s, r[2]];
    });
    if (n) dev.queue.writeBuffer(bufV, 0, vb, 0, n * 16);
    stats.vis = n;
  };
  const shotNow = (fr) =>
    fixOn && !globalThis.__close[name].q
      ? shotOf(fr, ctx.engine?.train?.vehicles ? ctx.engine.train : undefined)
      : null;
  if (C.slices) {
    const NF = new Float32Array(N),
      NT = new Float32Array(N);
    trees.forEach((t, i) => {
      NF[i] = built[pick[i]].nFar;
      NT[i] = built[pick[i]].nTop || 0;
    });
    const near0 = G(name + '.near', C.near ?? 90);
    const sr = [
        [0, 0, 0],
        [0, 0, 0],
      ],
      ord = [];
    hooks.lateInit = async () => {
      const Q = P || pipes(ctx, M, cache);
      const res = [bufT, bufE, bufV, bufF, bufD].map((buffer, binding) => ({ binding, resource: { buffer } }));
      res.push(
        { binding: 5, resource: tex.createView({ dimension: '2d-array' }) },
        {
          binding: 6,
          resource: dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' }),
        },
      );
      const bg = dev.createBindGroup({ layout: Q.l1, entries: res });
      Q.d1.bindGroup ||= bg;
      Q.list.push((p, v) => {
        if (v.kind === 'shadow') {
          p.setBindGroup(1, bg);
          p.draw(6, N);
          return;
        }
        if (v.kind !== 'main' || ctx.treeStats?.off || stats.off || !(sr[0][1] || sr[1][1])) return;
        p.setBindGroup(1, bg);
        for (const r of sr) if (r[1]) p.draw(r[2] * 6, r[1], 0, r[0]);
      });
      cacheG = dev.createBindGroup({
        layout: Q.l3,
        entries: [bufT, bufF].map((buffer, binding) => ({ binding, resource: { buffer } })),
      });
      cacheP = await Q.p;
      await Q.d1.job;
    };
    if (P) {
      const job = hooks.lateInit();
      job.catch(() => {});
      hooks.lateInit = () => job;
    }
    let maxF = 0,
      maxNr = 0;
    for (const b of got) {
      maxF = Math.max(maxF, b.nFar);
      maxNr = Math.max(maxNr, b.n - b.nFar - (b.nTop || 0));
    }
    //
    const over = (i, c) => {
      const b = i * 24,
        dy = c[1] - F[b + 1] - F[b + 3] / 2;
      return dy > 0 && dy > 0.45 * Math.hypot(c[0] - F[b], dy, c[2] - F[b + 2]) ? NT[i] : 0;
    };
    hooks.update = (t, fr) => {
      const m = fr.viewProj,
        c = fr.camPos,
        r = (i) => [m[i], m[i + 4], m[i + 8], m[i + 12]],
        R3 = r(3),
        pl = [];
      for (const [a, s] of [
        [r(0), 1],
        [r(0), -1],
        [r(1), 1],
        [r(1), -1],
      ]) {
        const p = a.map((v, i) => R3[i] + s * v),
          l = Math.hypot(p[0], p[1], p[2]) || 1;
        pl.push(p.map((v) => v / l));
      }
      const ps = fr.pxScale || 1400,
        hid = hidden && !fieldOn() ? hidden.at(fr) : null,
        ow = owO();
      ord.length = 0;
      const nearPx = globalThis.__close[name].near ?? near0;
      const S = fieldOn() ? null : shotNow(fr),
        hh = (fr.outHeight || fr.height || 1080) / 2;
      if (S) {
        const V = viewOf(S);
        if (V.hh !== hh + nearPx * 1e4) {
          V.hh = hh + nearPx * 1e4;
          const L = [];
          for (let i = 0; i < N; i++) if (V.k[i]) L.push(i);
          const lim = S.late ? nearPx * (C.lateK ?? 1.8) : nearPx,
            tr = (i) => (F[i * 24 + 3] * V.k[i] * hh > lim ? 0 : 1);
          L.sort((a, b) => tr(a) - tr(b) || V.dist[a] - V.dist[b]);
          const ab = new ArrayBuffer(Math.max(1, L.length) * 16),
            f = new Float32Array(ab),
            u = new Uint32Array(ab);
          let n0 = 0,
            m0 = maxNr,
            m1 = maxF;
          const C0 = S.cams[S.cams.length >> 1].p,
            v0 = V.mode;
          L.forEach((i, k) => {
            const up = S.late ? 0 : over(i, C0);
            u[k * 4] = i;
            f[k * 4 + 3] = up ? -1 : 1;
            if (tr(i) === 0) {
              f[k * 4 + 1] = CNT[i];
              f[k * 4 + 2] = NF[i] + NT[i] - up;
              m0 = Math.max(m0, maxNr + up);
              n0++;
            } else {
              f[k * 4 + 1] = NF[i] + up;
              f[k * 4 + 2] = 0;
              m1 = Math.max(m1, maxF + up);
            }
            f[k * 4 + 2] += 4096 * v0;
          });
          V.u = u;
          V.ranges = [
            [0, n0, m0],
            [n0, L.length - n0, m1],
          ];
        }
        emit(V, pl, sr);
        stats.fine = sr[0][1];
        stats.drawn = sr[0][1] * maxNr + sr[1][1] * maxF;
        stats.shot = S.i;
        return;
      }
      stats.shot = -1;
      //
      const far = [];
      for (let i = 0; i < N; i++) {
        const o = i * 24,
          H = F[o + 3],
          x = F[o],
          y = F[o + 1] + H / 2,
          z = F[o + 2],
          rad = H / 2 + F[o + 6] + 1;
        let ok = !(hid && hid[i]);
        for (let q = 0; ok && q < 4; q++) {
          const p = pl[q];
          if (p[0] * (x + ow[i * 3]) + p[1] * (y + ow[i * 3 + 1]) + p[2] * (z + ow[i * 3 + 2]) + p[3] < -rad)
            ok = false;
        }
        if (!ok) continue;
        dist[i] = Math.max(1, Math.hypot(x - c[0], y - c[1], z - c[2]));
        const w = (fade[i] = clamp((((H / dist[i]) * ps) / nearPx - 0.9) / 0.2, 0, 1));
        if (w > 0) ord.push(i);
        if (w < 1) far.push(i);
      }
      ord.sort((a, b) => dist[a] - dist[b]);
      far.sort((a, b) => dist[a] - dist[b]);
      let n0 = ord.length,
        m0 = maxNr,
        m1 = maxF;
      ord.forEach((i, k) => {
        const o = k * 4,
          up = over(i, c),
          w = 1 + (fade[i] < 1 ? Math.max(0.01, fade[i]) : 0);
        vU[o] = i;
        vF[o + 3] = up ? -w : w;
        vF[o + 1] = CNT[i];
        vF[o + 2] = NF[i] + NT[i] - up;
        m0 = Math.max(m0, maxNr + up);
      });
      far.forEach((i, k) => {
        const o = (n0 + k) * 4,
          up = over(i, c),
          w = fade[i] > 0 ? 3 + fade[i] : 1;
        vU[o] = i;
        vF[o + 3] = up ? -w : w;
        vF[o + 1] = NF[i] + up;
        vF[o + 2] = 0;
        m1 = Math.max(m1, maxF + up);
      });
      const nv = n0 + far.length;
      sr[0] = [0, n0, m0];
      sr[1] = [n0, far.length, m1];
      stats.vis = nv;
      stats.fine = n0;
      stats.drawn = n0 * maxNr + far.length * maxF;
      if (nv) dev.queue.writeBuffer(bufV, 0, vb, 0, nv * 16);
    };
  }
  hooks.prepare = (e) => {
    if (!cacheP || cached > 2) return;
    cached++;
    const p = e.beginComputePass();
    p.setPipeline(cacheP);
    p.setBindGroup(0, ctx.engine.mainView.bg);
    p.setBindGroup(1, cacheG);
    p.dispatchWorkgroups(Math.ceil(N / 64));
    p.end();
  };
  return hooks;
}
