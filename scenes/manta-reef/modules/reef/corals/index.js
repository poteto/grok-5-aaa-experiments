import { ftSurvey } from '../finetex/index.js';
import { LAYERS as FT_L, LIKE as FT_K, SKIN0 as FT_S } from '../material/coral/relief.js';
import { lodBegin, lodBuild, lodStored, LOD_WORKERS } from '../lod/index.js';
import { getPool } from '../lib/pool.js';
import { frustumPlanes } from '../lib/instancer.js';
import { createBuffer } from '../../../engine/gpu.js';
import { readable } from '../../../engine/seen-lists.js';
import { growCommunity, growCommunityInSlices } from './community.js';
import { SPECIES } from './species.js';
import { H, STRIDE } from './site.js';
import { LAYOUT, VB } from './mesh.js';
import { SHADOW } from './shader.js';
import { Rng, clamp, hash } from './util.js';
import * as TM from '../material/coral/index.js';
import { TUNE as MAT_TUNE } from '../material/coral/tissue.js';
import { canopyTune, fuseCanopy, sharedDraw, legacyTissue, legacyTune, legacyOpt } from '../lib/habitat-canopy.js';
import { pigment } from '../lib/habitat-stands.js';
import { planGiants, GIANT_WORKER } from '../giants/index.js';
import * as XTRA from '../xtr-adapt.js';
import { clearForGrowth } from '../../life-growth/clear.js';
import { PATCHES as GROWTH } from '../../life-growth/patches.js';

import { GROWN } from '../grown/config.js';
import { preloadEnvelope, makePlan } from '../grown/load.js';
import { XW } from '../grown/plan.js';
import { LW, applyLooks } from '../grown/looks.js';
import { cover, COVER } from '../grown/cover.js';
import { infill, INFILL } from '../grown/infill.js';
import { MONUMENT } from '../monument/sites.js';
import { hiddenPerShot } from '../monument/field.js';
import { FILM } from '../monument/film.js';
import { paintRecords } from '../monument/cover-stands.js';
import { NEAR, refineNear, filmView } from '../monument/cover-near.js';
import { paintStands } from '../cover-pigment.js';
import { LOD, LOD2, lighten, farSeen } from '../cover-lod.js';
import { CANOPY, solveCanopyIn } from '../cover-canopy.js';
const FAR_URL = new URL('../../fast/far.worker.js', import.meta.url).href;
import { refineHeads } from '../cover-form.js';
import { planHabits } from '../cover-habit.js';
import { LIMB_PIXEL } from '../grown/common-look.js';
import { OPEN, HELD, openFloor, pathRoom, clearPaths, filmShow } from '../cover-open.js';
import { GONE, LEAD } from '../cover-heads.js';
import { planStations, paintStations, offCrown } from '../cover-station.js';

const GROW_URL = new URL('./grow.worker.js', import.meta.url).href;
export const WORKERS = [
  GROW_URL,
  GIANT_WORKER,
  FAR_URL,
  new URL('../cover-canopy.js', import.meta.url).href,
  ...TM.CORAL_MAT_WORKERS,
  ...LOD_WORKERS,
];
const IW = 6;

function putIndices(IA, io, I, vo) {
  for (let e = 0, n = I.length; e < n; e++) IA[io + e] = I[e] + vo;
}
function shiftIds(W, k) {
  for (let e = 7, n = W.length; e < n; e += 8) W[e] = (W[e] + k) >>> 0;
}
function shiftSites(B, k, n) {
  for (let m = 0; m < n; m++) B[(k + m) * STRIDE + H.id] = k + m;
}
function dropGone(W, I, gone) {
  let k = 0;
  for (let e = 0; e < I.length; e += 3) {
    if (gone.has(W[I[e] * 8 + 7] & 0xffff)) continue;
    I[k++] = I[e];
    I[k++] = I[e + 1];
    I[k++] = I[e + 2];
  }
  return I.subarray(0, k);
}

export async function preloadCorals(ctx) {
  const tex = TM.preloadTissue();
  preloadEnvelope();
  return { tex };
}

const pipes = new WeakMap();
function makePipes(engine, device) {
  let p = pipes.get(device);
  if (p) return p;
  const T = TM.prepareTissue({ engine, device }, legacyTissue(TM) ? legacyTune : canopyTune(MAT_TUNE));
  p = {
    bgl: T.bgl,
    pipe: T.pipe,
    spipe: engine.createShadowPipeline({
      label: 'reef.corals.shadow',
      wgsl: SHADOW,
      buffers: [{ arrayStride: VB, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }],
    }),
  };
  pipes.set(device, p);
  return p;
}
export async function prepareCorals(ctx) {
  makePipes(ctx.engine, ctx.device || ctx.engine.device);
}

export function settleCorals(ctx, terrain, slices) {
  XTRA.setup(ctx);
  return (slices ? growCommunityInSlices : growCommunity)(ctx, terrain, ctx.options?.corals || {});
}

export async function createCorals(ctx, terrain, pre, settled) {
  const { engine } = ctx,
    device = ctx.device || engine.device;
  const t0 = performance.now();
  pre = pre || (await preloadCorals(ctx));
  const P = makePipes(engine, device);
  const opt = ctx.options?.corals || {};
  const com = settled || settleCorals(ctx, terrain);
  const cut = ctx.shared?.cut,
    L0 = ctx.layout;
  const bodies =
    cut?.bodies || ((t) => [{ pos: L0.mantaAt(t / FILM.DURATION).position, span: L0.MANTA_DISC_WIDTH || 3.6 }]);
  const room0 = pathRoom(FILM, bodies),
    head = XTRA.headroom;
  const room = typeof head === 'function' ? (x, y, z, r) => Math.min(room0(x, y, z, r), head(x, y, z, r)) : room0;
  const view = filmView(FILM),
    show = filmShow(FILM, terrain);
  const keep = ctx.options?.lifeGrowth === false ? [] : [...(ctx.options?.growthPatches || GROWTH)];
  const stations = OPEN.on && GROWN.on ? planStations(cut, { T: terrain, film: FILM, bodies, room, view }) : [];
  for (const e of cut?.events || [])
    if (e.kind === 'station' && e.pos && !stations.some((s) => Math.hypot(s.x - e.pos[0], s.z - e.pos[2]) < 2))
      keep.push([e.pos[0], e.pos[1], e.pos[2], 2.5]);
  let giants = await planGiants(
    ctx,
    terrain,
    com,
    OPEN.on ? { ...opt, bodies: { room, film: FILM, view, show, keep, stations } } : opt,
  );
  XTRA.refine(com.D, giants.n);
  const t1 = performance.now();
  const D0 = com.D,
    count0 = com.count;
  let X = GROWN.on ? makePlan(await preloadEnvelope(), D0, giants.n, ctx, terrain) : null;
  let DG = X && COVER.on ? cover(D0, giants.n, X, XTRA.viewLayout(ctx.layout)) : D0;
  const nearOn = NEAR.on && MONUMENT.on && DG !== D0;
  if (nearOn && !OPEN.on) refineNear(DG, giants.n, FILM);
  let opened = null;
  if (X && OPEN.on) {
    if (DG === D0) DG = D0.slice();
    const field = terrain.monument?.field;
    opened = openFloor(terrain, DG, giants.n, X, {
      attach: com.attach,
      anchors: ctx.clearance?.anchors,
      room,
      blocked: giants.blocked,
      canyon: field ? (x, y, z) => field.sdf(x, y, z) : null,
      view,
      show,
      clears: giants.clears,
      keep,
      stations,
    });
    opened.stations = stations.map((s) => ({
      p: [s.x, s.y, s.z].map((v) => +v.toFixed(2)),
      R: +s.R.toFixed(2),
      H: +s.H.toFixed(2),
      top: +(s.top || 0).toFixed(2),
      face: +s.face.toFixed(2),
      d: +s.d.toFixed(1),
      tris: s.tris,
    }));
  }
  const habits = opened
    ? planHabits(DG, giants.n, X, {
        view,
        show,
        room,
        rock: terrain.rockSdf || terrain.sdf,
        spare: opened.spare,
        kept: (x, y, z, r) =>
          HELD.some((q) => Math.hypot(q[0] - x, q[1] - y, q[2] - z) < q[3] + r) ||
          keep.some((q) => Math.hypot(q[0] - x, q[1] - y, q[2] - z) < q[3] + r) ||
          giants.blocked(x, y, z, r, 0.3),
      })
    : null;
  if (opened && opened.spare) opened.spare();
  if (habits) opened.habits = habits;
  const fillO = nearOn ? { ...INFILL, ...NEAR.fill, film: FILM } : INFILL;
  const fill =
    !X || !INFILL.on
      ? null
      : opened
        ? infill(
            XTRA.viewCtx(ctx),
            terrain,
            DG,
            giants.n,
            X,
            XW,
            com.attach,
            (x, y, z, r, h) =>
              (terrain.monument?.field && terrain.monument.field.sdf(x, y + 0.2, z) < 0.1) ||
              giants.blocked(x, y, z, r, h) ||
              (giants.clears && giants.clears(x, y, z, r, h)) ||
              (opened.holds && opened.holds(x, y, z, r)) ||
              (habits && habits.holds && habits.holds(x, y, z, r)),
            { ...fillO, skip: (i) => X[i * XW + 15] === GONE, room: room0 },
          )
        : infill(XTRA.viewCtx(ctx), terrain, D0, giants.n, X, XW, com.attach, giants.blocked, fillO);
  let D = D0;
  const count1 = count0 + (fill ? fill.n : 0);
  const mon = terrain.monument,
    monN = mon ? mon.list.reduce((a, r) => a + r.n, 0) : 0,
    count = count1 + monN;
  if (fill) {
    const join = (A) => {
      const B = new Float32Array(count * STRIDE);
      B.set(A);
      B.set(fill.E, count0 * STRIDE);
      shiftSites(B, count0, fill.n);
      return B;
    };
    D = join(D0);
    DG = DG === D0 ? D : join(DG);
    const X2 = new Float32Array(count * XW);
    X2.set(X);
    fill.list.forEach((c, m) => {
      const o = (count0 + m) * XW,
        src = c.from >= 0 ? c.from * XW : -1;
      X2.set(
        [
          Math.min(c.hh, 0.25),
          c.ox,
          c.oy,
          c.oz,
          c.R * 1.2,
          0,
          -1,
          src >= 0 ? X[src + 7] : (hash(c.clone || c.seed, 811, 3) & 0xffff) / 65536,
          src >= 0 ? X[src + 8] : 0.3,
          c.clone ? 1 : 0,
          0,
          1,
          src >= 0 ? X[src + 12] : 0,
          0.8,
          0.5,
          -2,
        ],
        o,
      );
    });
    X = X2;
    if (opened && opened.was && nearOn && NEAR.ease)
      for (let m = 0; m < fill.n; m++) {
        const i = count0 + m,
          d0 = DG[i * STRIDE + H.dist];
        opened.was.set(i, d0);
        DG[i * STRIDE + H.dist] = Math.max(d0 * NEAR.ease[0], NEAR.ease[1]);
      }
  }
  if (monN) {
    const add = (A) => {
      const B = new Float32Array(count * STRIDE);
      B.set(A);
      let k = count1;
      for (const r of mon.list) {
        if (!r.n) continue;
        B.set(r.D, k * STRIDE);
        shiftSites(B, k, r.n);
        k += r.n;
      }
      return B;
    };
    const D2 = add(D);
    DG = DG === D ? D2 : add(DG);
    D = D2;
  }
  const CH = 4;
  const keyOf = (i) => {
    const o = i * STRIDE;
    return (
      (Math.floor(D[o] / CH) + 64) * 4096 + (Math.floor(D[o + 2] / CH) + 64) * 16 + Math.floor((D[o + 1] + 40) / 6)
    );
  };
  const order = Array.from({ length: giants.n }, (_, i) => i)
    .concat(fill ? fill.list.map((_, m) => count0 + m) : [])
    .sort((a, b) => keyOf(a) - keyOf(b) || a - b);
  const jobs = [];
  let cur = null;
  for (const i of order) {
    const k = keyOf(i);
    if (!cur || cur.k !== k || cur.list.length >= 48) jobs.push((cur = { k, list: [], cost: 0 }));
    cur.list.push(i);
    const o = i * STRIDE;
    cur.cost += (D[o + H.R] / Math.max(2, D[o + H.dist])) ** 2 + 1e-4;
  }
  const pool = getPool();
  const res = new Array(jobs.length);
  await Promise.all(
    jobs
      .map((j, q) => q)
      .sort((a, b) => jobs[b].cost - jobs[a].cost)
      .map(async (q) => {
        const L = jobs[q].list,
          sub = new Float32Array(L.length * STRIDE);
        L.forEach((i, m) => sub.set(DG.subarray(i * STRIDE, (i + 1) * STRIDE), m * STRIDE));
        if (X) {
          const sx = new Float32Array(L.length * XW);
          L.forEach((i, m) => sx.set(X.subarray(i * XW, (i + 1) * XW), m * XW));
          res[q] = await pool.run(GROW_URL, { D: sub, X: sx }, [sub.buffer, sx.buffer]);
          return;
        }
        res[q] = await pool.run(GROW_URL, sub, [sub.buffer]);
      }),
  );
  if (opened && opened.was) for (const [i, d0] of opened.was) DG[i * STRIDE + H.dist] = d0;
  const gcol = [],
    gtint = [];
  giants.add(jobs, res, gcol, gtint);
  XTRA.clear(jobs, res, D);
  clearForGrowth(jobs, res, D, giants.n, STRIDE, ctx);
  let monTris = 0,
    buried = 0;
  if (mon && MONUMENT.cull)
    res.forEach((r, q) => {
      const L = jobs[q].list;
      if (!L.length || !r.i.length) return;
      const f0 = r.info;
      if (
        mon.field.sdf(f0[1], f0[2], f0[3]) > 3.9 &&
        mon.field.sdf(f0[f0.length - 5], f0[f0.length - 4], f0[f0.length - 3]) > 3.9
      )
        return;
      const gone = new Set();
      L.forEach((i, m) => {
        if (mon.field.sdf(r.info[m * 6 + 1], r.info[m * 6 + 2], r.info[m * 6 + 3]) < -r.info[m * 6 + 4] * 0.8 - 0.3)
          gone.add(i);
      });
      if (!gone.size) return;
      buried += gone.size;
      r.i = dropGone(new Uint32Array(r.v), r.i, gone);
    });
  if (monN) {
    let k = count1;
    for (const [ri, r] of mon.list.entries()) {
      for (const c of r.chunks) {
        shiftIds(new Uint32Array(c.r.v), k);
        jobs.push({ k: 0, list: c.list.map((i) => i + k), cost: 0, mon: c.n || [0, 0, 0], only: mon.sites[ri].only });
        res.push(c.r);
        monTris += c.r.i.length / 3;
      }
      k += r.n;
    }
  }
  if (opened)
    opened.cleared = clearPaths(
      jobs,
      res,
      FILM,
      bodies,
      (i, j) => !!j.mon || (i >= count0 && i < count1) || (i < giants.n && X[i * XW + 15] >= LEAD),
      { cam: 1.0, drop: 0.8, over: 0.6, span: 0.5 },
    );
  const t2 = performance.now();
  let canopy = {};
  {
    const cams = [];
    for (let i = 0; i < 48; i++) cams.push(...FILM.cameraAt(((i + 0.5) / 48) * FILM.DURATION).position);
    const refined = refineHeads(res, cams, (i) => SPECIES[DG[i * STRIDE + H.sp]]?.form);
    canopy = await solveCanopyIn(
      pool,
      res,
      cams,
      engine.sunDirWater ? engine.sunDirWater() : [0, 1, 0],
      CANOPY.on ? CANOPY : { ...CANOPY, reach: -10 },
    );
    canopy.refined = refined;
    if (opened) opened.canopy = canopy;
  }
  await lodStored(pre.tex);
  const LB = lodBegin(ctx, { res, jobs, DG, X, count0, count1, count, giantsN: giants.n }, pre.tex);
  let nv = 0,
    ni = 0;
  for (const r of res) {
    nv += r.v.byteLength / VB;
    ni += r.i.length;
  }
  const full = ni;
  if (LB) {
    ni += LB.fast ? LB.fast.need : LB.extra;
    LB.vo = new Map();
  }
  const far = new Map(),
    far2 = new Map();
  if (opened && LOD.on) {
    const tl = performance.now(),
      want = farSeen(FILM),
      want2 = farSeen(FILM, LOD2);
    let of = 0,
      of2 = 0,
      n2 = 0;
    const cut = pool.ok && pool.n > 1 && new Set(res.map((r) => r.v)).size === res.length ? new Map() : null,
      again = new Set();
    if (cut) {
      const todo = [];
      let tot = 0;
      res.forEach((r, q) => {
        if (r.i.length < LOD2.minTris * 3) return;
        const F = new Float32Array(r.v),
          v = r.i[r.i.length >> 1] * 8,
          w1 = want(F[v], F[v + 1], F[v + 2]),
          w2 = !!(LOD2.on && want2(F[v], F[v + 1], F[v + 2]));
        if (!w1 && !w2) return;
        let skip = null;
        if (w2) for (const i of jobs[q].list) if (D[i * STRIDE + H.R] < LOD2.small) (skip ||= []).push(i);
        todo.push({ q, w1, w2, skip });
        tot += r.i.length;
      });
      const parts = [];
      let cur = [],
        acc = 0;
      for (const t of todo) {
        cur.push(t);
        acc += res[t.q].i.length;
        if (acc > tot / (pool.n * 3)) {
          parts.push(cur);
          cur = [];
          acc = 0;
        }
      }
      if (cur.length) parts.push(cur);
      await Promise.all(
        parts.map(async (g) => {
          const list = g.map((t) => ({ v: res[t.q].v, i: res[t.q].i, w1: t.w1, w2: t.w2, skip: t.skip }));
          const out = await pool
            .run(
              FAR_URL,
              list,
              list.map((x) => x.v),
              undefined,
              'first',
              undefined,
              true,
            )
            .catch((e) => {
              if (!e.back || e.back.length !== g.length) throw e;
              return e.back.map((v) => ({ v, again: true }));
            });
          out.forEach((x, k) => {
            res[g[k].q].v = x.v;
            if (!x.again) cut.set(g[k].q, x);
            else again.add(g[k].q);
          });
        }),
      );
    }
    res.forEach((r, q) => {
      if (r.i.length < LOD2.minTris * 3) return;
      if (cut && !again.has(q)) {
        const x = cut.get(q);
        if (!x) return;
        const { c, c2 } = x;
        if (c) {
          far.set(q, c);
          nv += c.v.byteLength / VB;
          ni += c.i.length;
          of += r.i.length;
        }
        if (c2) {
          far2.set(q, c2);
          nv += c2.v.byteLength / VB;
          ni += c2.i.length;
          of2 += r.i.length;
          n2 += c2.i.length;
        }
        return;
      }
      const F = new Float32Array(r.v),
        v = r.i[r.i.length >> 1] * 8;
      const c = want(F[v], F[v + 1], F[v + 2]) ? lighten(r) : null;
      if (c) {
        far.set(q, c);
        nv += c.v.byteLength / VB;
        ni += c.i.length;
        of += r.i.length;
      }
      if (LOD2.on && want2(F[v], F[v + 1], F[v + 2])) {
        let skip = null;
        for (const i of jobs[q].list) if (D[i * STRIDE + H.R] < LOD2.small) (skip ||= new Set()).add(i);
        const c2 = lighten(r, LOD2, skip);
        if (c2 && c2.i.length < (c ? c.i.length : r.i.length) * 0.9) {
          far2.set(q, c2);
          nv += c2.v.byteLength / VB;
          ni += c2.i.length;
          of2 += r.i.length;
          n2 += c2.i.length;
        }
      }
    });
    opened.copies = {
      n: far.size,
      tris: (ni - full - n2) / 3,
      of: of / 3,
      n2: far2.size,
      tris2: n2 / 3,
      of2: of2 / 3,
      ms: Math.round(performance.now() - tl),
    };
  }
  if (LB)
    for (const M of [far, far2])
      for (const [q, c] of M)
        if (LB.fast ? LB.fast.qs.has(q) : res[q].lodNear) {
          ni += c.i.length;
        }
  if (LB?.fast) ni = Math.ceil(ni / 192) * 192 + 192;
  const vbuf = device.createBuffer({
    label: 'corals.v',
    size: Math.max(32, nv * VB),
    usage: GPUBufferUsage.VERTEX,
    mappedAtCreation: true,
  });
  const ibuf = device.createBuffer({
    label: 'corals.i',
    size: Math.max(16, ni * 4),
    usage: GPUBufferUsage.INDEX | (engine.vshade && readable(device, ni * 4) ? GPUBufferUsage.STORAGE : 0),
    mappedAtCreation: true,
  });
  engine.seenSource = ibuf;
  const VA = new Uint8Array(vbuf.getMappedRange()),
    IA = new Uint32Array(ibuf.getMappedRange());
  const CD = new Float32Array(Math.max(1, count) * 24);
  const tint = [];
  const chunks = [],
    colonies = [],
    ms = {},
    forms = {};
  let vo = 0,
    io = 0;
  const looks = new Float32Array(Math.max(1, count) * LW);
  res.forEach((r, q) => {
    VA.set(new Uint8Array(r.v), vo * VB);
    if (LB) LB.vo.set(q, vo);
    putIndices(IA, io, r.i, vo);
    const b = jobs[q].giant || [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (const k in r.ms) ms[k] = Math.round((ms[k] || 0) + r.ms[k]);
    jobs[q].list.forEach((i, m) => {
      const o = i * STRIDE,
        g0 = (k) => D[o + H[k]],
        F0 = SPECIES[g0('sp')];
      const mark = opened && i < giants.n ? X[i * XW + 15] : 0,
        g = mark >= LEAD ? (k) => DG[o + H[k]] : g0,
        F = mark >= LEAD ? SPECIES[g('sp')] : F0;
      const [h0, cx0, cy0, cz0, rad0, foot] = r.info.subarray(m * IW, m * IW + IW);
      const [h, cx, cy, cz, rad] = r.seen ? r.seen.subarray(m * IW, m * IW + IW) : [h0, cx0, cy0, cz0, rad0];
      if (r.looks) looks.set(r.looks.subarray(m * LW, m * LW + LW), i * LW);
      forms[F.form] = (forms[F.form] || 0) + 1;
      const c = [cx, cy, cz];
      for (let a = 0; a < 3; a++) {
        b[a] = Math.min(b[a], c[a] - rad);
        b[a + 3] = Math.max(b[a + 3], c[a] + rad);
      }
      const isTable = F.form === 'table',
        R = g('R');
      const rng = new Rng(g('seed') + 99),
        far = clamp((g('dist') - 6) / 10, 0, 1);
      const cl = g('clone'),
        fam = new Rng(cl ? hash(cl, 977, 3) : hash(Math.floor(g('x') / 3), Math.floor(g('z') / 3), g('sp') + 7));
      const pal = pigment(F, fam, opt.drain === 0 ? 0 : clamp((g('dist') - 5) / 12, 0, 1));
      const tone = isTable
        ? 0.9
        : F.form === 'crust'
          ? 0.82 - 0.1 * far
          : F.form === 'branch'
            ? 0.88 - 0.1 * far
            : F.form === 'hispid'
              ? 0.9 - 0.1 * far
              : F.form === 'shelf' || F.form === 'whorl'
                ? 0.95 - 0.06 * far
                : F.form === 'massive'
                  ? 0.92 - 0.1 * far
                  : F.form === 'corymb'
                    ? 0.86 - 0.06 * far
                    : 0.88 - 0.03 * far;
      const lum = rng.range(0.94, 1.06) * (0.85 + 0.15 * g('light')) * (opt.gain ?? 1.3) * tone;
      const hue = [1, 1, 1];
      const sc = (v, k = 1) => v.map((x, a) => Math.min(0.64, x * lum * hue[a] * k));
      CD.set(
        [
          cx,
          cy,
          cz,
          rad,
          ...sc(pal.b),
          pal.f * (F.form === 'massive' ? 0.35 : 0.5),
          ...sc(pal.a),
          F.id === 'platygyra' ? 0.6 : 0.8,
          ...sc(pal.e, 0.84 - 0.04 * far),
          isTable ? 0.4 : 0.75 - 0.15 * far,
          g('ax'),
          g('ay'),
          g('az'),
          (0.4 + 0.65 * g('ao')) * (0.82 + 0.18 * g('light')),
          g('x') - g('ax') * (R * 0.7 - h * 0.6),
          g('y') - g('ay') * (R * 0.7 - h * 0.6),
          g('z') - g('az') * (R * 0.7 - h * 0.6),
          Math.max(0.05, R * 0.7 + h * 0.35),
        ],
        i * 24,
      );
      if (i < count1 && !isTable && R > 0.08 && F.form !== 'shelf' && mark !== GONE)
        tint.push(g('x'), g('y'), g('z'), R, CD[i * 24 + 4], CD[i * 24 + 5], CD[i * 24 + 6]);
      {
        const g = g0,
          F = F0,
          R = g('R'),
          isTable = F.form === 'table';
        if (i < count0 && g('dist') < 26 && R > 0.12) {
          const base = [g('x'), g('y'), g('z')],
            axis = [g('ax'), g('ay'), g('az')];
          if (isTable) {
            const lift = g('lift');
            colonies.push({
              base: [base[0], base[1] - lift, base[2]],
              axis,
              slabs: [
                [0, lift - 0.06, foot * 1.1],
                [lift - 0.06, lift + 0.12, R * 0.8],
              ],
              solid: F.solid,
            });
          } else if (F.form === 'shelf') {
            colonies.push({ base: [cx0, cy0 - 0.05, cz0], axis, slabs: [[0, 0.1, R * 0.7]], solid: F.solid });
          } else if (F.form === 'massive') {
            colonies.push({
              base,
              axis,
              slabs: [
                [-0.05, h0 * 0.55, R * 0.85],
                [h0 * 0.55, h0, R * 0.6],
              ],
              solid: 1,
            });
          } else
            colonies.push({
              base,
              axis,
              slabs: [[-0.05, Math.max(0.04, h0), R * (F.form === 'crust' ? 0.9 : 0.75)]],
              solid: F.solid,
            });
        }
      }
    });
    if (r.i.length)
      chunks.push({
        q,
        mon: jobs[q].mon,
        only: jobs[q].only,
        first: io,
        count: r.i.length,
        b,
        c: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2],
      });
    vo += r.v.byteLength / VB;
    io += r.i.length;
  });
  for (const ch of chunks) {
    const j = 0.94 + 0.12 * (((ch.q * 2654435761) >>> 0) / 4294967296);
    let r = far.get(ch.q);
    if (r) {
      VA.set(new Uint8Array(r.v), vo * VB);
      putIndices(IA, io, r.i, vo);
      ch.lf = io;
      ch.lc = r.i.length;
      ch.ld = LOD.far * j;
      vo += r.v.byteLength / VB;
      io += r.i.length;
    }
    r = far2.get(ch.q);
    if (r) {
      VA.set(new Uint8Array(r.v), vo * VB);
      putIndices(IA, io, r.i, vo);
      ch.mf = io;
      ch.mc = r.i.length;
      ch.md = LOD2.far * j;
      vo += r.v.byteLength / VB;
      io += r.i.length;
    }
  }
  for (const c of gcol) colonies.push(c);
  for (const t of gtint) tint.push(t);
  ftSurvey(ctx, VA, vo * VB, FT_L, FT_K, FT_S);
  vbuf.unmap();
  if (LB) {
    LB.IA = IA;
    LB.io = io;
  } else ibuf.unmap();
  const recs = sharedDraw(TM, DG, count, CD, legacyTissue(TM) ? legacyOpt : {});
  fuseCanopy(opened ? DG : D, count, CD, recs, TM.CW || 32, opt.canopy);
  giants.records(recs, TM);
  giants.looks?.(looks, LW);
  const morph = new Float32Array(Math.max(1, count) * 4);
  if (monN) paintRecords(recs, morph, D, count1, count, STRIDE, TM.CW || 32, (k) => SPECIES[k].form);
  if (DG !== D) giants.mark?.(DG);
  if ((TM.CW || 32) === 32)
    paintStands(
      recs,
      DG,
      giants.n,
      count0,
      count,
      undefined,
      morph,
      (i) => (i < giants.n ? (habits ? habits.group[i] : 0) : i < count0 && giants.partOf ? giants.partOf(i) : 0),
      undefined,
      count1,
    );
  if ((TM.CW || 32) === 32) paintStations(stations, recs, morph, DG, giants.n, count0, count);
  if (ctx.shared && stations.length)
    ctx.shared.coverStations = {
      inside: (p, r = 0) =>
        stations.some((s) => p[1] > s.y - 1.5 && p[1] < s.y + s.H + 1 && offCrown(s, p[0], p[2]) < r),
    };
  const looked = applyLooks(recs, looks, morph);
  looked.canopy = canopy;
  if (opened && habits) canopy.habits = habits;
  if (engine.vshade?.o && LIMB_PIXEL) engine.vshade.o.dist = Math.max(engine.vshade.o.dist, LIMB_PIXEL);
  const mat = await TM.createTissue(ctx, P, pre.tex, looked);
  const bg = mat.bg;
  let LODS = null;
  if (LB) {
    try {
      LODS = await lodBuild(ctx, LB, { recs: looked, mat, P, tex: pre.tex, terrain, chunks, vbuf, ibuf, far, far2 });
    } finally {
      LB.IA = null;
      ibuf.unmap();
    }
  }
  res.length = 0;
  jobs.length = 0;
  far.clear();
  far2.clear();
  D = DG = X = null;
  pre = null;
  giants = { stats: giants.stats, swim: giants.swim };
  if (opened) {
    delete opened.holds;
    delete opened.spare;
  }
  if (habits) delete habits.holds;
  const pl = new Float32Array(24),
    vis = [],
    nearFirst = (a, b) => a.d - b.d || a.first - b.first;
  const seen = (b) => {
    for (let k = 0; k < 20; k += 4) {
      const x = pl[k] > 0 ? b[3] : b[0],
        y = pl[k + 1] > 0 ? b[4] : b[1],
        z = pl[k + 2] > 0 ? b[5] : b[2];
      if (pl[k] * x + pl[k + 1] * y + pl[k + 2] * z + pl[k + 3] < 0) return false;
    }
    return true;
  };
  const stats = {
    colonies: count,
    settled: com.settled,
    tried: com.tried,
    tris: full / 3,
    verts: nv,
    chunks: chunks.length,
    simMs: Math.round(t1 - t0),
    growMs: Math.round(t2 - t1),
    ms: Math.round(performance.now() - t0),
    cpu: ms,
    forms,
    attach: com.attach.length,
    opened,
    mon: {
      n: monN,
      tris: monTris,
      buried,
      cpu: mon ? Math.round(mon.list.reduce((a, r) => a + r.ms + r.growMs, 0)) : 0,
    },
    giants: giants.stats,
    infill: fill && { n: fill.n, ms: fill.ms, cand: fill.cand, est: fill.spent },
  };
  const frame = { tris: 0, draws: 0 };
  const cuts = FILM.cuts;
  const hid =
    mon && MONUMENT.cull
      ? hiddenPerShot(
          mon.fields || mon.field,
          FILM,
          cuts,
          chunks.map((c) => c.b),
        )
      : null;
  chunks.forEach((c, i) => (c.i = i));
  stats.mon.hidden = hid ? hid.map((h) => h.reduce((a, v, i) => a + (v ? chunks[i].count / 3 : 0), 0)) : [];
  return {
    setBody: mat.set,
    canopy,
    lod: LODS,
    update(enc, state) {
      mat.ft?.update(enc, state);
      LODS?.update(enc, state);
    },
    tint,
    colonies,
    swim: giants.swim ? [...colonies.slice(0, colonies.length - gcol.length), ...giants.swim] : null,
    attachPoints: com.attach,
    stats,
    frame,
    sites: D0,
    drawShadow(pass, c) {
      if (globalThis.__hide) return;
      frustumPlanes(engine.shadowMats[c].mat, pl);
      pass.setPipeline(P.spipe);
      pass.setVertexBuffer(0, vbuf);
      pass.setIndexBuffer(ibuf, 'uint32');
      const dense = LODS?.casts?.();
      for (const ch of chunks)
        if ((!ch.mon || (MONUMENT.coralShadow && !ch.only)) && seen(ch.b)) {
          if (dense && ch.lod) {
            if (ch.lod.count) pass.drawIndexed(ch.lod.count, 1, ch.lod.first);
            if (LODS.dropped)
              for (const g of ch.lod.groups)
                if (g.count && LODS.dropped.has(g.id)) pass.drawIndexed(g.count, 1, g.first);
          } else pass.drawIndexed(ch.count, 1, ch.first);
        }
      if (dense) LODS.drawShadow(pass, pl);
    },
    drawOpaque(pass, state) {
      if (globalThis.__hide) return;
      frustumPlanes(engine.viewProj, pl);
      const cp = state.camera.position;
      vis.length = 0;
      const shot = engine.shotIndex ? engine.shotIndex(engine.time, !!engine.cameraIsOverride) : -1,
        sh = hid ? hid[shot] : null;
      for (const ch of chunks) {
        if (sh && sh[ch.i]) continue;
        if (ch.mon) {
          if (ch.only && !ch.only.includes(shot)) continue;
          if (!seen(ch.b)) continue;
          ch.d = Math.hypot(ch.c[0] - cp[0], ch.c[1] - cp[1], ch.c[2] - cp[2]);
          if (ch.d > MONUMENT.drawFar) continue;
          const n = ch.mon;
          if (((cp[0] - ch.c[0]) * n[0] + (cp[1] - ch.c[1]) * n[1] + (cp[2] - ch.c[2]) * n[2]) / ch.d < MONUMENT.back)
            continue;
          vis.push(ch);
        } else if (seen(ch.b)) {
          ch.d = Math.hypot(ch.c[0] - cp[0], ch.c[1] - cp[1], ch.c[2] - cp[2]);
          if (ch.d < 60) vis.push(ch);
        }
      }
      vis.sort(nearFirst);
      pass.setPipeline(P.pipe);
      pass.setBindGroup(2, bg);
      pass.setVertexBuffer(0, vbuf);
      pass.setIndexBuffer(ibuf, 'uint32');
      let n = 0;
      for (const ch of vis) {
        let fi = 0;
        if (ch.mon) {
          const b = ch.b;
          fi =
            ch.d < NEAR.pixel + 12 &&
            Math.hypot(
              Math.max(b[0] - cp[0], 0, cp[0] - b[3]),
              Math.max(b[1] - cp[1], 0, cp[1] - b[4]),
              Math.max(b[2] - cp[2], 0, cp[2] - b[5]),
            ) < NEAR.pixel
              ? 0
              : 1;
        }
        if (ch.lod?.draw) {
          const R = ch.lod.draw(state);
          for (let k = 0; k < R.length; k += 2)
            if (R[k + 1]) {
              pass.drawIndexed(R[k + 1], 1, R[k], 0, fi);
              n += R[k + 1];
            }
        } else if (ch.mc && ch.d > ch.md) {
          pass.drawIndexed(ch.mc, 1, ch.mf, 0, fi);
          n += ch.mc;
        } else if (ch.lc && ch.d > ch.ld) {
          pass.drawIndexed(ch.lc, 1, ch.lf, 0, fi);
          n += ch.lc;
        } else {
          pass.drawIndexed(ch.count, 1, ch.first, 0, fi);
          n += ch.count;
        }
      }
      frame.tris = n / 3;
      frame.draws = vis.length;
      LODS?.hostFrame?.(frame);
    },
    dispose() {
      if (engine.seenSource === ibuf) engine.seenSource = null;
      LODS?.dispose();
      vbuf.destroy();
      ibuf.destroy();
      mat.dispose();
    },
  };
}
