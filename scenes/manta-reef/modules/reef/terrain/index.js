import { createBuffer } from '../../../engine/gpu.js';
import { baseSandHeight } from '../lib/sandfield.js';
import * as bakeLib from '../lib/bake.js';
import { REGION, NCX, NCZ, sstep } from './common.js';
import { makeQuery } from './query.js';
import { makeFar, buildFar } from './far.js';
import { packVerts, VBYTES } from './gen.js';
import { bakeRelief, macroVolume } from './relief.js';
import { MATERIAL, SHADOW, TBASE, GBASE, MAXI, LOD } from './material.js';
import { smoothNormals, calmCreases } from './prep.js';
import { buildLibrary, AWORDS, GEND } from './growth.js';
import { growthEnv, settleChunk, unpackGrowth } from './settle.js';
import { stainGround } from '../lib/habitat-shade.js';
import { shadeFloor, packPlain } from './canopy.js';
import { coloniesOf, shadeWalls } from '../monument/land-shade.js';
import { seatField } from '../lib/seatfield.js';
import { startMonument, MONUMENT } from '../monument/index.js';
import { rockWGSL, plainWGSL } from '../monument/rock.js';
import { bakeRock, prefetchRock } from '../monument/land-rock.js';
import { bakeCrust } from '../cover-crust.js';

async function generate(seed, keep = false) {
  const t0 = performance.now();
  const n = Math.max(2, Math.min(5, (navigator.hardwareConcurrency || 4) - 1));
  const ws = Array.from({ length: n }, () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }));
  const call = (w, msg, tr = []) =>
    new Promise((ok, bad) => {
      w.onmessage = (e) => (e.data.error ? bad(new Error(e.data.error)) : ok(e.data));
      w.onerror = (e) => bad(new Error(e.message || 'terrain worker failed'));
      w.postMessage(msg, tr);
    });
  try {
    ws.slice(1).forEach((w) => w.postMessage({ warm: seed }));
    const { plan: P } = await call(ws[0], { plan: seed });
    const planMs = performance.now() - t0;
    ws.slice(1).forEach((w) => w.postMessage({ set: P }));
    const ids = P.chunks
      .filter((c) => !c.empty)
      .sort((a, b) => a.level - b.level || a.id - b.id)
      .map((c) => c.id);
    const res = [];
    let next = 0;
    await Promise.all(
      ws.map(async (w) => {
        while (next < ids.length) {
          const k = [1, 2, 6][P.chunks[ids[next]].level];
          const batch = ids.slice(next, next + k);
          next += k;
          res.push(...(await call(w, { ids: batch })).res);
        }
      }),
    );
    res.sort((a, b) => a.id - b.id);
    if (!keep) return { P, res, workers: n, planMs };
    const pool = ws.splice(0);
    const prep = (verts, idx, nv) => call(pool[0], { prep: { verts, idx, nv } }, [verts, idx.buffer]);
    return { P, res, workers: n, planMs, prep, pool };
  } finally {
    ws.forEach((w) => w.terminate());
  }
}

const seedOf = (ctx) => (ctx.options?.seed ?? 1) >>> 0;

export function preloadTerrain(ctx) {
  const device = ctx.device || ctx.engine?.device;
  const job = generate(seedOf(ctx), !!bakeLib.deferBake);
  job.catch(() => {});
  startMonument(ctx);
  prefetchRock();
  return { job, bake: device ? bakeRelief(device) : null };
}
const prepared = new WeakMap();
export function prepareTerrain(ctx) {
  const device = ctx.device || ctx.engine.device;
  if (!prepared.has(device)) prepared.set(device, makePipes(ctx.engine, device));
}

function planes(m, out) {
  const row = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const r = [row(0), row(1), row(2), row(3)];
  const set = (k, a, s) => {
    const p = r[3].map((v, i) => v + s * a[i]);
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    for (let i = 0; i < 4; i++) out[k * 4 + i] = p[i] / l;
  };
  set(0, r[0], 1);
  set(1, r[0], -1);
  set(2, r[1], 1);
  set(3, r[1], -1);
  set(4, r[2], -1);
  out.set([0, 0, 0, 1], 20);
}
function visible(pl, b) {
  for (let k = 0; k < 20; k += 4) {
    const x = pl[k] > 0 ? b[3] : b[0],
      y = pl[k + 1] > 0 ? b[4] : b[1],
      z = pl[k + 2] > 0 ? b[5] : b[2];
    if (pl[k] * x + pl[k + 1] * y + pl[k + 2] * z + pl[k + 3] < 0) return false;
  }
  return true;
}

function makePipes(engine, device) {
  const VF_ = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
    V_ = GPUShaderStage.VERTEX;
  const entries = [0, 1, 2, 3, 4].map((binding) => ({ binding, visibility: VF_, texture: {} }));
  entries.push({ binding: 5, visibility: VF_, texture: { viewDimension: '3d' } });
  for (const binding of [6, 7, 8]) entries.push({ binding, visibility: V_, buffer: { type: 'read-only-storage' } });
  for (const binding of [9, 10, 11, 12, 13])
    entries.push({ binding, visibility: GPUShaderStage.FRAGMENT, texture: {} });
  const bgl = device.createBindGroupLayout({ entries });
  const pipe = engine.createPipeline({
    label: 'reef.terrain',
    wgsl: plainWGSL(MATERIAL),
    buffers: [],
    bindGroupLayouts: [bgl],
  });
  const mpipe = MONUMENT.on
    ? engine.createPipeline({
        label: 'reef.monument',
        wgsl: rockWGSL(MATERIAL, MONUMENT.lean),
        buffers: [],
        bindGroupLayouts: [bgl],
      })
    : null;
  const spipe = engine.createShadowPipeline({
    label: 'reef.terrain.shadow',
    wgsl: SHADOW,
    buffers: [{ arrayStride: VBYTES, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }],
  });
  return { bgl, pipe, spipe, mpipe };
}

function lodAt(d, cell) {
  return Math.min(Math.log2(cell / Math.max(LOD.smin, d * LOD.k)), LOD.maxL, (LOD.end - d) * 0.5);
}

function templates() {
  const all = [],
    ranges = [null];
  for (let K = 1; K <= LOD.maxL; K++) {
    const N = 1 << K,
      first = all.length,
      id = (i, j) => TBASE + (K << 16) + (i << 8) + j;
    for (let j = 0; j < N; j++)
      for (let i = 0; i + j < N; i++) {
        all.push(id(i, j), id(i + 1, j), id(i, j + 1));
        if (i + j < N - 1) all.push(id(i + 1, j), id(i + 1, j + 1), id(i, j + 1));
      }
    ranges.push({ first, count: all.length - first });
  }
  return { all: Uint32Array.from(all), ranges };
}

export async function createTerrain(ctx, pre, onFloor) {
  const t0 = performance.now();
  const { engine, device, layout } = ctx;
  const job = pre?.job || generate(seedOf(ctx));
  const bake = pre?.bake || bakeRelief(device);
  const pipes = prepared.get(device) || makePipes(engine, device);
  prepared.delete(device);
  const { P, res, workers, planMs, prep, pool = [] } = await job;
  const genMs = performance.now() - t0;
  const far = makeFar(P);
  const fm = buildFar(P, far);
  let nv = fm.nv,
    ni = fm.I.length,
    ns = 0,
    area = 0;
  for (const r of res) {
    nv += r.nv;
    ni += r.idx.length;
    ns += r.samples.length;
    area += r.area;
  }
  const samples = new Float32Array(ns),
    grids = new Array(P.chunks.length).fill(null);
  let so = 0;
  for (const r of res) {
    const c = P.chunks[r.id];
    grids[r.id] = { ...r.query, x0: c.x0, z0: c.z0 };
    samples.set(r.samples, so);
    so += r.samples.length;
  }
  const sandHeight = (x, z) => baseSandHeight(layout, x, z);
  const Q = makeQuery(P, grids, sandHeight, far.height);
  const count = ns / 12;
  const floor = {
    bounds: { ...REGION },
    samples,
    sampleCount: count,
    sampleArea: count ? area / count : 0.1,
    sdf: Q.sdf,
    rockSdf: Q.rockSdf,
    surfaceAt: Q.surfaceAt,
    sandHeight,
    raycast: Q.raycast,
    habitat: P.hab,
  };
  const growing = startMonument(ctx);
  if (onFloor) await onFloor(floor);
  const mon = await growing;
  let monV = 0,
    monI = 0;
  if (mon)
    for (const r of mon.list) {
      monV += r.nv;
      monI += r.idx.length;
    }
  nv += monV;
  ni += monI;
  const tpl = templates();
  const lib = buildLibrary(seedOf(ctx));
  const gvo = nv,
    gio = ni + tpl.all.length;
  let vb = new Uint8Array(nv * VBYTES + lib.V.byteLength),
    ib = new Uint32Array(gio + lib.I.length);
  let vf = new Float32Array(vb.buffer),
    vs8 = new Int8Array(vb.buffer);
  ib.set(tpl.all, ni);
  vb.set(new Uint8Array(lib.V.buffer), gvo * VBYTES);
  for (let k = 0; k < lib.I.length; k++) ib[gio + k] = GBASE + gvo + lib.I[k];
  const draws = [];
  let vo = 0,
    io = 0;
  const tm = [0, 0, 0],
    lvTris = [0, 0, 0];
  const put = (verts, n, idx) => {
    vb.set(new Uint8Array(verts), vo * VBYTES);
    for (let k = 0; k < idx.length; k++) ib[io + k] = idx[k] + vo;
    const d = { first: io, count: idx.length, v0: vo, nv: n };
    vo += n;
    io += idx.length;
    return d;
  };
  for (const r of res) {
    const c = P.chunks[r.id];
    r.tm.forEach((v, i) => (tm[i] += v));
    if (!r.idx.length) continue;
    lvTris[c.level] += r.idx.length / 3;
    draws.push({
      ...put(r.verts, r.nv, r.idx),
      box: r.box,
      d: 0,
      cl: r.cl,
      cell: c.cell,
      gr: null,
      id: r.id,
      dc: c.dc ?? 0,
    });
  }
  const deferred = !!(pre && bakeLib.deferBake);
  let prepDone = null;
  const nvRock = vo,
    niRock = io;
  const prepHere = () => {
    smoothNormals(vf, vs8, nvRock);
    calmCreases(vf, vs8, nvRock, ib, niRock);
  };
  if (prep)
    prepDone = prep(vb.buffer.slice(0, vo * VBYTES), ib.slice(0, io), vo).then(
      ({ verts }) => vb.set(new Uint8Array(verts), 0),
      prepHere,
    );
  else prepHere();
  const farD = put(packVerts(fm.V, fm.nv), fm.nv, fm.I);
  packPlain(vb, farD.v0, farD.v0 + farD.nv);
  const monD = mon
    ? mon.list
        .map((r, i) => (r.idx.length ? { ...put(r.verts, r.nv, r.idx), box: r.box, only: mon.sites[i].only } : null))
        .filter(Boolean)
    : [];
  const vbuf = createBuffer(
    device,
    vb,
    GPUBufferUsage.VERTEX | GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    'terrain.v',
  );
  const ibuf = createBuffer(device, ib, GPUBufferUsage.INDEX | GPUBufferUsage.STORAGE, 'terrain.i');
  const MAXG = 16000;
  const instBuf = device.createBuffer({
    size: (MAXI + MAXG * AWORDS) * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    label: 'terrain.inst',
  });
  const instList = new Uint32Array(MAXI),
    gList = new Uint32Array(MAXG * AWORDS);
  const gBuckets = lib.ranges.map(() => []);
  const NF = lib.ranges.length / 2;
  const { bgl, pipe, spipe, mpipe } = pipes;
  let settled = false;
  if (deferred) {
    bakeLib.deferBake(device, bake.done);
    if (prepDone)
      bakeLib.deferBake(
        device,
        prepDone.then(() => {
          if (!settled) device.queue.writeBuffer(vbuf, 0, vb, 0, nvRock * VBYTES);
        }),
      );
  } else await bake.done;
  const macro = macroVolume(device, seedOf(ctx));
  const rockT = [...bakeRock(device), ...bakeCrust(device)];
  const bg = device.createBindGroup({
    layout: bgl,
    entries: [
      ...[...bake.tex, macro].map((t, binding) => ({ binding, resource: t.createView() })),
      ...[vbuf, ibuf, instBuf].map((buffer, k) => ({ binding: 6 + k, resource: { buffer } })),
      ...rockT.map((t, k) => ({ binding: 9 + k, resource: t.createView() })),
    ],
  });
  let seats = null;
  const seatFree = (near, x, y, z) => {
    let k = 1;
    for (const s of near) k = Math.min(k, sstep(s[3], s[3] + 0.25, Math.hypot(x - s[0], y - s[1], z - s[2])));
    return k;
  };
  const applySeats = () => {
    seats = [];
    const reef = ctx.shared?.reef,
      orgs = ctx.shared?.soft?.kit?.orgs;
    const SEAT = { whip: 0.36, crinoid: 0.15 };
    if (Array.isArray(orgs))
      for (const o of orgs)
        if (o.pos && !o.disabled)
          seats.push([
            o.pos[0],
            o.pos[1],
            o.pos[2],
            o.kind === 'anemone' ? Math.min(0.6, (o.radius || 0.3) * (o.scale || 1) * 0.8) : SEAT[o.kind] || 0.12,
          ]);
        else if (reef?.attachPoints)
          for (const a of reef.attachPoints)
            seats.push([a.pos[0], a.pos[1], a.pos[2], a.kind === 'anemone' ? a.size * 0.5 : 0.12]);
    for (const d of draws) {
      const b = d.box,
        C = d.cl;
      const mine = seats.filter((s) => {
        const e = s[3] + 0.3;
        return (
          s[0] > b[0] - e && s[0] < b[3] + e && s[1] > b[1] - e && s[1] < b[4] + e && s[2] > b[2] - e && s[2] < b[5] + e
        );
      });
      if (!mine.length) continue;
      let lo = 1e9,
        hi = -1;
      for (let c = 0, o = 0; o < C.length; c++, o += 6) {
        const near = mine.filter(
          (s) => Math.hypot(s[0] - C[o + 2], s[1] - C[o + 3], s[2] - C[o + 4]) < C[o + 5] + s[3] + 0.3,
        );
        if (!near.length) continue;
        const G = d.gr[c],
          U = G.n ? new Uint8Array(G.W.buffer, G.W.byteOffset, G.W.byteLength) : null;
        for (let k = 0; k < G.n; k++) {
          const w = k * AWORDS,
            f = seatFree(near, G.F[w], G.F[w + 1], G.F[w + 2]);
          if (f < 0.6) G.F[w + 7] = 0;
          else if (f < 1) U[w * 4 + 27] = Math.min(U[w * 4 + 27], Math.round(f * 255));
        }
        for (let e = d.first + C[o] * 3, e1 = e + C[o + 1] * 3; e < e1; e++) {
          const v = ib[e],
            k = Math.round(seatFree(near, vf[v * 8], vf[v * 8 + 1], vf[v * 8 + 2]) * 255);
          if (k < vb[v * VBYTES + 22]) {
            vb[v * VBYTES + 22] = k;
            if (v < lo) lo = v;
            if (v > hi) hi = v;
          }
        }
      }
      if (hi >= 0) device.queue.writeBuffer(vbuf, lo * VBYTES, vb, lo * VBYTES, (hi - lo + 1) * VBYTES);
    }
    vb = ib = vf = vs8 = null;
  };
  const stats = {
    tris: (ni - fm.I.length - monI) / 3,
    monTris: monI / 3,
    monMs: mon?.ms,
    farTris: fm.I.length / 3,
    verts: nv,
    chunks: draws.length,
    lvTris,
    genMs: Math.round(genMs),
    planMs: Math.round(planMs),
    ms: 0,
    drawnTris: 0,
    fineTris: 0,
    workers,
    stageMs: tm.map(Math.round),
    samples: count,
    growth: P.counts,
  };
  const tp = new Float32Array(Math.ceil(niRock / 3) * 4);
  const planesOf = (t0, n) => {
    for (let t = t0; t < t0 + n; t++) {
      const a = ib[t * 3] * 8,
        b = ib[t * 3 + 1] * 8,
        c = ib[t * 3 + 2] * 8;
      const ux = vf[b] - vf[a],
        uy = vf[b + 1] - vf[a + 1],
        uz = vf[b + 2] - vf[a + 2],
        vx = vf[c] - vf[a],
        vy = vf[c + 1] - vf[a + 1],
        vz = vf[c + 2] - vf[a + 2];
      let nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      tp[t * 4] = nx;
      tp[t * 4 + 1] = ny;
      tp[t * 4 + 2] = nz;
      tp[t * 4 + 3] = nx * vf[a] + ny * vf[a + 1] + nz * vf[a + 2];
    }
  };
  const pl = new Float32Array(24),
    vis = [];
  const buckets = Array.from({ length: LOD.maxL + 1 }, () => []);
  const coarse = [];
  const sphereVis = (x, y, z, r) => {
    for (let k = 0; k < 20; k += 4) if (pl[k] * x + pl[k + 1] * y + pl[k + 2] * z + pl[k + 3] < -r) return false;
    return true;
  };
  const stopPool = () => {
    while (pool.length) pool.pop().terminate();
  };
  let env = null;
  const makeEnv = (field) => (env = growthEnv(vb, ib, Q.rockSdf, field, bake.colonies, macro.data, seedOf(ctx)));
  const take = (d, r) => {
    d.gr = unpackGrowth(r);
    for (let v = 0; v < d.nv; v++) vb[(d.v0 + v) * VBYTES + 22] = r.free[v];
  };
  let canopy = null,
    gone = false;
  const settle = (packed) => {
    if (!vb) return;
    canopy = packed;
    makeEnv(seatField(packed));
    const order = draws.slice().sort((p, q) => p.dc - q.dc || p.id - q.id),
      NW = pool.length;
    pool.slice().forEach((wk, w) => {
      const mine = order.filter((_, i) => i % NW === w);
      const end = () => {
        wk.terminate();
        const i = pool.indexOf(wk);
        if (i >= 0) pool.splice(i, 1);
      };
      if (!mine.length) {
        end();
        return;
      }
      let nv = 0,
        ni = 0;
      for (const d of mine) {
        nv += d.nv;
        ni += d.count;
      }
      const verts = new Uint8Array(nv * VBYTES),
        idx = new Uint32Array(ni),
        near = new Array(grids.length).fill(null),
        jobs = [];
      let v0 = 0,
        i0 = 0;
      for (const d of mine) {
        verts.set(vb.subarray(d.v0 * VBYTES, (d.v0 + d.nv) * VBYTES), v0 * VBYTES);
        for (let e = 0; e < d.count; e++) idx[i0 + e] = ib[d.first + e] - d.v0 + v0;
        jobs.push({ id: d.id, v0, nv: d.nv, first: i0, cl: d.cl });
        v0 += d.nv;
        i0 += d.count;
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++) {
            const x = (d.id % NCX) + i,
              z = Math.floor(d.id / NCX) + j;
            if (x >= 0 && z >= 0 && x < NCX && z < NCZ) near[z * NCX + x] = grids[z * NCX + x];
          }
      }
      wk.onerror = (e) => {
        e.preventDefault?.();
        end();
      };
      wk.onmessage = ({ data }) => {
        if (settled) return;
        if (!data.out) {
          console.warn('terrain worker:', data.error);
          end();
          return;
        }
        data.out.forEach((r, i) => take(mine[data.k + i], r));
        if (data.k + data.out.length >= mine.length) {
          end();
          if (!pool.length && draws.every((d) => d.gr))
            setTimeout(() => {
              if (!settled && !gone) {
                try {
                  finish();
                } catch (e) {
                  console.warn('terrain settle:', e?.message || e);
                }
              }
            }, 0);
        }
      };
      wk.postMessage(
        {
          settle: {
            verts: verts.buffer,
            ib: idx,
            draws: jobs,
            grids: near,
            seats: packed,
            colonies: bake.colonies,
            macro: macro.data,
            seed: seedOf(ctx),
          },
        },
        [verts.buffer, idx.buffer],
      );
    });
  };
  const finish = () => {
    stopPool();
    if (!env) makeEnv(ctx.shared?.reef?.coralSdf || (() => 0.14));
    let here = 0;
    for (const d of draws)
      if (!d.gr) {
        take(d, settleChunk(env, d));
        here++;
      }
    stats.settledHere = here;
    if (canopy) shadeFloor(vb, vf, nvRock, canopy, ctx.options?.canopy ?? 0.85);
    else packPlain(vb, 0, nvRock);
    if (monD.length) {
      const t1 = performance.now(),
        O = coloniesOf(mon.list);
      shadeWalls(vb, vf, monD, O);
      device.queue.writeBuffer(vbuf, monD[0].v0 * VBYTES, vb, monD[0].v0 * VBYTES, monV * VBYTES);
      stats.wallShade = [O.length / 8, Math.round(performance.now() - t1)];
    }
    stainGround(vb, vf, nvRock, canopy?.tint);
    canopy = null;
    planesOf(0, niRock / 3);
    device.queue.writeBuffer(vbuf, 0, vb, 0, nvRock * VBYTES);
    env = null;
    settled = true;
  };
  const terrain = {
    ...floor,
    stats,
    settle,
    monument: mon,
    drawOpaque(pass, state) {
      if (!settled) finish();
      if (!seats) applySeats();
      planes(engine.viewProj, pl);
      const cp = (state?.camera || engine.camera).position;
      vis.length = 0;
      coarse.length = 0;
      for (const b of buckets) b.length = 0;
      for (const b of gBuckets) b.length = 0;
      let ng = 0;
      for (const d of draws) {
        if (!visible(pl, d.box)) continue;
        const b = d.box;
        d.d = Math.hypot(
          Math.max(b[0] - cp[0], 0, cp[0] - b[3]),
          Math.max(b[1] - cp[1], 0, cp[1] - b[4]),
          Math.max(b[2] - cp[2], 0, cp[2] - b[5]),
        );
        vis.push(d);
      }
      vis.sort((a, b) => a.d - b.d);
      let total = 0;
      for (const d of vis) {
        if (lodAt(d.d, d.cell) <= 0) {
          coarse.push(d.first, d.count);
          continue;
        }
        const C = d.cl;
        let run = -1,
          runN = 0;
        for (let c = 0, o = 0; o < C.length; c++, o += 6) {
          const x = C[o + 2],
            y = C[o + 3],
            z = C[o + 4],
            r = C[o + 5];
          const first = d.first + C[o] * 3,
            n = C[o + 1];
          if (!sphereVis(x, y, z, r + 0.15)) continue;
          const cd = Math.hypot(x - cp[0], y - cp[1], z - cp[2]) - r,
            K = Math.ceil(lodAt(Math.max(0, cd), d.cell));
          if (K <= 0 || total + n > MAXI) {
            if (run >= 0 && run + runN === first) runN += n * 3;
            else {
              if (run >= 0) coarse.push(run, runN);
              run = first;
              runN = n * 3;
            }
            continue;
          }
          buckets[K].push(first / 3, n);
          total += n;
          const G = cd < GEND ? d.gr[c] : null;
          if (G && G.n) {
            for (let k = 0; k < G.n; k++) {
              if (ng >= MAXG) break;
              const w = k * AWORDS;
              if (!sphereVis(G.F[w], G.F[w + 1], G.F[w + 2], G.F[w + 3] * 1.6 + 0.1)) continue;
              const gd = Math.hypot(G.F[w] - cp[0], G.F[w + 1] - cp[1], G.F[w + 2] - cp[2]);
              if (gd >= G.F[w + 7]) continue;
              const nw = G.W[w + 4],
                facing =
                  (((nw << 24) >> 24) * (cp[0] - G.F[w]) +
                    ((nw << 16) >> 24) * (cp[1] - G.F[w + 1]) +
                    ((nw << 8) >> 24) * (cp[2] - G.F[w + 2])) /
                  127 /
                  gd;
              if (facing < -0.6) continue;
              const lod = G.F[w + 3] / gd > 0.035 ? 0 : 1;
              gBuckets[lod * NF + G.form[k]].push(G.W, w);
              ng++;
            }
          }
        }
        if (run >= 0) coarse.push(run, runN);
      }
      let at = 0;
      const starts = [0];
      for (let K = 1; K <= LOD.maxL; K++) {
        starts[K] = at;
        const b = buckets[K];
        for (let k = 0; k < b.length; k += 2)
          for (let t = b[k], e = t + b[k + 1]; t < e; t++) {
            const f = t * 4;
            if (tp[f] * cp[0] + tp[f + 1] * cp[1] + tp[f + 2] * cp[2] - tp[f + 3] < -0.6) continue;
            instList[at++] = t;
          }
      }
      starts[LOD.maxL + 1] = at;
      if (at) device.queue.writeBuffer(instBuf, 0, instList, 0, at);
      let ga = 0;
      for (const b of gBuckets)
        for (let k = 0; k < b.length; k += 2) {
          const W = b[k],
            w = b[k + 1];
          for (let q = 0; q < AWORDS; q++) gList[ga + q] = W[w + q];
          ga += AWORDS;
        }
      if (ga) device.queue.writeBuffer(instBuf, MAXI * 4, gList, 0, ga);
      pass.setPipeline(pipe);
      pass.setBindGroup(2, bg);
      pass.setIndexBuffer(ibuf, 'uint32');
      let fine = 0,
        gs = 0,
        gt = 0;
      gBuckets.forEach((b, k) => {
        const n = b.length / 2;
        if (!n) return;
        const R = lib.ranges[k];
        pass.drawIndexed(R.count, n, gio + R.first, 0, gs);
        gs += n;
        gt += (n * R.count) / 3;
      });
      stats.growthN = ng;
      stats.growthTris = gt;
      for (let K = LOD.maxL; K >= 1; K--) {
        const n = starts[K + 1] - starts[K];
        if (!n) continue;
        pass.drawIndexed(tpl.ranges[K].count, n, ni + tpl.ranges[K].first, 0, starts[K]);
        fine += (n * tpl.ranges[K].count) / 3;
      }
      let n = 0;
      for (let k = 0; k < coarse.length; k += 2) {
        pass.drawIndexed(coarse[k + 1], 1, coarse[k]);
        n += coarse[k + 1];
      }
      pass.drawIndexed(farD.count, 1, farD.first);
      if (monD.length) {
        pass.setPipeline(mpipe);
        const shot = engine.shotIndex ? engine.shotIndex(engine.time, !!engine.cameraIsOverride) : -1;
        for (const d of monD)
          if ((!d.only || d.only.includes(shot)) && visible(pl, d.box)) pass.drawIndexed(d.count, 1, d.first, 0, 1);
      }
      stats.drawnTris = n / 3;
      stats.fineTris = fine;
    },
    drawShadow(pass, cascade) {
      const sm = engine.shadowMats?.[cascade];
      if (sm) planes(sm.mat, pl);
      pass.setPipeline(spipe);
      pass.setVertexBuffer(0, vbuf);
      pass.setIndexBuffer(ibuf, 'uint32');
      for (const d of draws) if (!sm || visible(pl, d.box)) pass.drawIndexed(d.count, 1, d.first);
      if (MONUMENT.shadow)
        for (const d of monD) if (!d.only && (!sm || visible(pl, d.box))) pass.drawIndexed(d.count, 1, d.first);
    },
    drawLiveShadow(pass, cascade) {
      if (!MONUMENT.shadow || !monD.some((d) => d.only)) return;
      const shot = engine.shotIndex ? engine.shotIndex(engine.time, !!engine.cameraIsOverride) : -1,
        sm = engine.shadowMats?.[cascade];
      if (sm) planes(sm.mat, pl);
      let set = false;
      for (const d of monD)
        if (d.only && d.only.includes(shot) && (!sm || visible(pl, d.box))) {
          if (!set) {
            pass.setPipeline(spipe);
            pass.setVertexBuffer(0, vbuf);
            pass.setIndexBuffer(ibuf, 'uint32');
            set = true;
          }
          pass.drawIndexed(d.count, 1, d.first);
        }
    },
    dispose() {
      gone = true;
      stopPool();
      vbuf.destroy();
      ibuf.destroy();
      instBuf.destroy();
      macro.destroy();
      bake.tex.forEach((t) => t.destroy());
      rockT.forEach((t) => t.destroy());
    },
  };
  stats.ms = Math.round(performance.now() - t0);
  return terrain;
}
