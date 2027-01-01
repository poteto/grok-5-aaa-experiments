import { fur } from './furlib.js';
import { reorder, bend } from './lod-order.js';
import { startMesh, buildMesh, warmMesh } from './lod-mesh.js';

export const DEF = {
  cap: 600000,
  budget: 220000,
  close: 560000,
  full: 0.85,
  gain: 3.0,
  wide: 1.05,
  tight: 0.88,
  gamma: 1.3,
  ref: 1000,
  floor: 0.06,
  head: 1.7,
  face: 3.0,
  ear: 1.4,
  tail: 1.4,
  leg: 0.7,
  body: 1,
  rim: 0.35,
  griz: 0.5,
  comp: 1.0,
  tailComp: 1.1,
  tailKeep: 0.4,
  rimComp: 1.0,
  bandSeg: 0.25,
  seg: 1.0,
  smooth: 0.9,
  smoothMax: 16000,
  hq: 60,
  fade: 0.25,
  mesh: 1,
  dense1: 3.0,
  dense2: 4.6,
  tau: 0.4,
  order: 1,
  patch: 3000,
  keepUnder: 0.92,
  keepGuard: 1.06,
  keepStray: 1.3,
  keepTick: 1.08,
  keepOpen: 0.1,
  locks: 1,
  relief: 1,
  round: 0.6,
  thin: 1,
  shareMem: 128,
};
export const COATS = { a: {}, b: { cap: 700000, budget: 260000, close: 680000, full: 1.0, smoothMax: 30000 } };

export const warm = (O) => warmMesh({ ...DEF, ...O });

export function build(ctx) {
  const F = fur(ctx);
  if (!F) return;
  const O = { ...DEF, ...COATS[F.coat], ...(ctx.P.lod || {}) };
  ctx.lod = { O };
  ctx.fx.lod = { v: 2, coat: F.coat, O };
}

export function early(ctx) {
  const G = ctx.lod;
  if (!G || !G.O.mesh || G.job) return;
  try {
    G.job = startMesh(ctx, G.O);
    if (G.job.catch) G.job.catch(() => {});
  } catch (e) {
    (ctx.fx.info.err ||= []).push('lod.mesh: ' + (e?.stack || e));
  }
}

export function first(ctx, P) {
  const G = ctx.lod;
  if (!G || !ctx.fur || !G.O.order || !P?.clusters?.length) return;
  const n0 = P.clusters.length;
  G.laid = reorder(ctx, P, G.O);
  if (G.laid) G.laid.from = n0;
}

export function late(ctx, P) {
  const G = ctx.lod;
  if (!G || !ctx.fur || !P?.clusters) return;
  measure(ctx, P);
  if (P.mesh && !G.job) early(ctx);
  if (!G.job || !P.mesh) return;
  const t0 = performance.now();
  return buildMesh(G.job, P).then(
    (M) => {
      if (M && M.n + M.ne < 200000) {
        P.lodMesh = M;
        ctx.fx.info.lod.mesh = {
          head: [...M.headFar.slice().reverse(), ...M.head].map((l) => l.idx.length / 3),
          body: M.body.map((l) => l.idx.length / 3),
          extra: M.ne,
          poses: M.poses,
          ms: M.ms,
          ...(M.aside ? { aside: 1, waited: Math.round(performance.now() - t0) } : {}),
        };
      }
    },
    (e) => {
      (ctx.fx.info.err ||= []).push('lod.mesh: ' + (e?.stack || e));
    },
  );
}

function measure(ctx, P) {
  const G = ctx.lod,
    F = ctx.fur;
  if (!G || !F || !P?.clusters) return;
  const O = G.O,
    info = (ctx.fx.info.lod = {
      generated: P.nc,
      cap: Math.min(P.nc, O.cap),
      budget: O.budget,
      close: O.close,
      clusters: P.clusters.length,
      cover: +(P.cover || 0).toFixed(2),
    });
  if (G.laid) info.split = G.laid.from;
  if (P.order && ctx.C) {
    const { m, C } = ctx,
      I = m.index,
      X = m.pos,
      nt = I.length / 3,
      R = F.rec;
    const area = new Float32Array(nt),
      cnt = new Uint32Array(nt);
    for (let t = 0; t < nt; t++) {
      const a = 3 * I[3 * t],
        b = 3 * I[3 * t + 1],
        c = 3 * I[3 * t + 2];
      const ux = X[b] - X[a],
        uy = X[b + 1] - X[a + 1],
        uz = X[b + 2] - X[a + 2],
        vx = X[c] - X[a],
        vy = X[c + 1] - X[a + 1],
        vz = X[c + 2] - X[a + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      area[t] = 0.5 * Math.sqrt(x * x + y * y + z * z);
    }
    const CT = C.tri,
      CW = C.width,
      CN = C.nrm,
      ord = P.order,
      RZ = R.zone || new Uint8Array(C.count),
      RG = R.griz || new Float32Array(C.count);
    for (let s = 0; s < C.count; s++) if (CW[s] > 0) cnt[CT[s]]++;
    let total = 0;
    for (const c of P.clusters) {
      let A = 0,
        g = 0,
        nx = 0,
        ny = 0,
        nz = 0;
      const z = [0, 0, 0, 0, 0];
      for (let i = c.start; i < c.start + c.count; i++) {
        const s = ord[i],
          t = CT[s];
        if (cnt[t] && CW[s] > 0) A += area[t] / cnt[t];
        const q = RZ[s] || 0;
        z[q] = (z[q] || 0) + 1;
        g += RG[s] || 0;
        nx += CN[3 * s];
        ny += CN[3 * s + 1];
        nz += CN[3 * s + 2];
      }
      const l = Math.hypot(nx, ny, nz) || 1;
      c.lodArea = A;
      c.lodZone = z.indexOf(Math.max(...z));
      total += A;
      c.lod = [
        +(g / c.count).toFixed(3),
        nx / l,
        ny / l,
        nz / l,
        l / c.count,
        ...(P.K === 5 ? bend(ctx, P, c) : [1, 1, 0]),
        +(c.lodTick || 0).toFixed(3),
      ];
      delete c.lodTick;
    }
    ctx.fx.lod.area = total;
    ctx.fx.lod.nc = P.nc;
    info.areaCm2 = Math.round(total * 1e4);
  }
}
