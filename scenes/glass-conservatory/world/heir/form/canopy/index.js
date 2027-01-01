import { L } from '../../../plan/ground.js';
import { SHOTS, cameraAt } from '../../../camera.js';
import { addMass } from '../../../../engine/light/massgain.js';
import { foliageOf, voxelize, crop, solids, solve, shape } from './volume.js';
import { KNOBS, NU, NFLY, pack, balance, fold, BINDS, GAIN } from './pass.js';
import * as bakes from '../../../../fast/bakes/index.js';

export const YIELD = { leaf: 0.35, leafWide: 0.4, leafBias: 0.08 };

function vol3(d, n, data) {
  const t = d.createTexture({
    size: n,
    dimension: '3d',
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    label: 'heir.canopy',
  });
  d.queue.writeTexture({ texture: t }, data, { bytesPerRow: n[0] * 4, rowsPerImage: n[1] }, n);
  t.v = t.createView();
  return t;
}

function flyers(engine, cam, t, d) {
  d.fill(0, 24, 24 + 4 * NFLY);
  let k = 0;
  const put = (x, y, z, r) => {
    if (k < NFLY && Number.isFinite(x + y + z)) {
      d.set([x, y, z, r], 24 + 4 * k++);
    }
  };
  const C = engine.crt;
  if (C?.position && C.act && t >= C.act.start - 0.01 && t <= C.act.start + (C.perf?.duration ?? 10) + 0.01)
    put(...C.position(t), 0.13);
  const P = engine.anim?.positions?.(t);
  if (P?.length) {
    const e = cam.position,
      f = [cam.target[0] - e[0], cam.target[1] - e[1], cam.target[2] - e[2]],
      fl = Math.hypot(...f) || 1,
      near = [];
    for (let i = 0; i + 2 < P.length; i += 3) {
      const x = P[i] - e[0],
        y = P[i + 1] - e[1],
        z = P[i + 2] - e[2],
        l = Math.hypot(x, y, z);
      if (l < 12 && (x * f[0] + y * f[1] + z * f[2]) / (fl * (l || 1)) > 0.4) near.push([l, i]);
    }
    near.sort((a, b) => a[0] - b[0]);
    for (const [, i] of near) put(P[i], P[i + 1], P[i + 2], 0.1);
  }
}

function gather(r, recs) {
  const list = foliageOf(r.objects);
  if (!list.length && !recs.length) return null;
  const cell = 0.15,
    lo = [Math.min(L.x0, L.wx0) - 0.5, -0.5, Math.min(L.z0, L.wz0) - 0.625];
  const hi = [Math.max(L.x1, L.wx1) + 0.5, Math.max(L.crown, 8), Math.max(L.z1, L.wz1) + 0.5].map(
    (v, k) => lo[k] + Math.ceil((v - lo[k]) / (cell * 4)) * cell * 4,
  );
  const V = crop(voxelize(list, recs, [lo, hi], cell));
  if (!(V.area > 1)) return null;
  const cams = [];
  for (const s of SHOTS)
    for (const u of [0.2, 0.5, 0.8]) {
      const c = cameraAt(s.t0 + (s.t1 - s.t0) * u);
      cams.push({ position: [...c.position], target: [...c.target], fovY: c.fovY });
    }
  return { V, O: solids(r.objects, V), sun: [...r.env.sunDir], cams };
}

function solveFor(job, K) {
  const pen = K.sun !== 0,
    shell = K.glow !== 0;
  return shape(job.V, solve(job.V, job.sun, job.O, { pen }), job.sun, { pen, shell }, job);
}

const stamp = (r) => {
  const l = foliageOf(r.objects);
  let s = 0;
  for (const p of l) s += p.geometry.index.length + (p.instances ? p.instances.length : 0);
  return [l.length, s, ...r.env.sunDir].join();
};

function solved(engine, r, K, S) {
  const M = S?.meta;
  if (
    !M ||
    !bakes.near(r.env.sunDir, M.sun) ||
    !bakes.same(M.knobs, K) ||
    S.vol?.length !== M.n[0] * M.n[1] * M.n[2] * 4 ||
    M.stamp !== stamp(r)
  ) {
    engine.bakes?.refuse('canopy');
    return null;
  }
  engine.bakes.use('canopy');
  engine.bakes.drop('canopy');
  return { job: { pre: true }, G: { ...M, bytes: S.vol } };
}

export function solveEarly(engine, r, recs, o = {}) {
  if (!Array.isArray(engine.modules) || !r?.objects || SHOTS.some((s) => s?.film)) return;
  engine.modules.push({
    name: 'hrform-canopy',
    res: {
      cpuOnly: true,
      noMaterialDraw: true,
      finalizeOrder: 50,
      finalize() {
        if (bakes.expect(engine, 'canopy'))
          return bakes.get(engine, 'canopy').then((S) => {
            const t0 = performance.now(),
              P = solved(engine, r, { ...KNOBS, ...o }, S);
            if (P) engine.heirCanopyEarly = { ...P, stamp: S.meta.stamp, ms: performance.now() - t0 };
            else live();
          });
        live();
      },
    },
  });
  function live() {
    try {
      const t0 = performance.now(),
        job = gather(r, recs);
      engine.heirCanopyEarly = {
        job,
        G: job && solveFor(job, { ...KNOBS, ...o }),
        stamp: stamp(r),
        ms: performance.now() - t0,
      };
    } catch (e) {
      engine.heirCanopyEarly = null;
    }
  }
}

export async function installCanopy(engine, r, recs = [], o = {}, pc = r.post) {
  if (!pc?.mk || !pc.P?.gather) return null;
  pc.heirCanopy?.dispose();
  const t0 = performance.now(),
    d = r.device;
  const early = engine.heirCanopyEarly;
  engine.heirCanopyEarly = null;
  const held =
    early && early.stamp === stamp(r)
      ? early
      : !early && bakes.expect(engine, 'canopy')
        ? solved(engine, r, { ...KNOBS, ...o }, await bakes.get(engine, 'canopy'))
        : null;
  const job = held ? held.job : gather(r, recs);
  if (!job) return null;
  let G = held ? held.G : solveFor(job, { ...KNOBS, ...o });
  const K = { buffer: d.createBuffer({ size: NU * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }) },
    data = new Float32Array(NU * 4);
  const bytes = G.bytes || new Uint8Array(G.a.length);
  let cv = null;
  const F = {
    on: true,
    set: { ...KNOBS, ...o },
    stats: { cells: G.cells, masses: G.masses, mb: +(bytes.length / 1048576).toFixed(1) },
  };
  F.update = (v = {}) => {
    Object.assign(F.set, v);
    if (G.bytes) {
      F.stats.off = G.off;
      pack(F.set, G, data);
      cv ||= vol3(d, G.n, bytes);
      return;
    }
    if ((F.set.sun !== 0 && !G.pen) || (F.set.glow !== 0 && !G.shell))
      G = solveFor(job, { sun: F.set.sun || +G.pen, glow: F.set.glow || +G.shell });
    F.stats.off = balance(F.set, G.cal);
    pack(F.set, G, data);
    fold(F.set, G, F.stats.off, bytes);
    if (cv) d.queue.writeTexture({ texture: cv }, bytes, { bytesPerRow: G.n[0] * 4, rowsPerImage: G.n[1] }, G.n);
    else cv = vol3(d, G.n, bytes);
  };
  F.update();
  F.live = () => F.on && F.set.amount > 0 && !!pc.cam && !r.skip?.gi && !pc.set.giDebug && !r.env.debugView;
  F.yield = { ...YIELD };
  const drop = await addMass(
    r,
    {
      name: 'canopy',
      fn: 'heirCanGain',
      binds: BINDS,
      wgsl: GAIN,
      res: { cv, CK: K },
      live: () => F.live(),
      frame: () => {
        flyers(engine, pc.cam, pc.t || 0, data);
        d.queue.writeBuffer(K.buffer, 0, data);
      },
      hold: () => [F.set.hold, 0.5],
    },
    pc,
  );
  const feat = { name: 'hrform-canopy', owner: 'form', dispose: () => F.dispose() };
  r.features.push(feat);
  F.dispose = () => {
    drop();
    cv.destroy();
    K.buffer.destroy();
    const i = r.features.indexOf(feat);
    if (i >= 0) r.features.splice(i, 1);
    if (pc.heirCanopy === F) pc.heirCanopy = null;
  };
  pc.heirCanopy = F;
  F.stats.ms = Math.round(performance.now() - t0 + (held?.ms || 0));
  F.stats.early = held?.ms ? Math.round(held.ms) : 0;
  return F;
}

export const canopyAmount = (t) => {
  const k = t.form_canopy ?? 0;
  return t.heir === 0 || t.h_form === 0 || !(k > 0) ? 0 : +k;
};
