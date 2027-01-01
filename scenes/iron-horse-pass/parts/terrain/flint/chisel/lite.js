//
//
//
//
//
//
import { restore, assemble, makeSet } from './index.js';
import { bakeAtlas } from './atlas.js';
import { decStream, decIdx } from './pack.js';
import { wearJob, wearMove, wearFinish } from './chasm-wear.js';
import { crownOpen, crownApply, crownFinish } from './flint-crown-sculpt.js';

const RAWU = [
  (v) => (v / 255) ** 2,
  (v) => (v / 255) ** 2,
  (v) => (v / 255) ** 2,
  (v) => v / 255,
  (v) => v / 255,
  (v) => v / 255,
  (v) => v / 100,
  (v) => v / 100,
];

export function open(Z) {
  const n = Z.n,
    faces = Z.faces.map((f) => f && { ...f });
  for (const f of faces) if (f) for (const k in f) if (f[k] && f[k].$f !== undefined) f[k] = faces[f[k].$f];
  const P = decStream(Z.pos),
    qf = Int32Array.from(decIdx(Z.qf));
  const M = { P, nv: P.length / 3, quad: Int32Array.from(decIdx(Z.quad)), nq: qf.length, qf, h: Z.h };
  const raw = new Float32Array(n * 8),
    lit = new Uint8Array(n * 4),
    col = new Uint8Array(n * 4),
    bent = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 8; c++) raw[i * 8 + c] = RAWU[c](Z.raw[c * n + i]);
    lit[i * 4] = Z.lit[i];
    lit[i * 4 + 1] = Z.lit[n + i];
    lit[i * 4 + 2] = 255;
    col[i * 4 + 3] = Z.lit[2 * n + i] | 8;
    for (let c = 0; c < 3; c++) bent[i * 4 + c] = Z.bent[c * n + i];
  }
  const job = restore({
    faces,
    M,
    seen: Z.seen,
    A: { raw, lit, col, bent, aux: new Uint8Array(n * 4), ...(Z.more || {}) },
    o: Z.o,
    body: Z.body,
  });
  if (job.S.n !== n) throw new Error('chisel lite: charts changed since packing');
  job.cover = Z.cover;
  job.Z = Z;
  wearJob(job);
  crownOpen(job);
  return job;
}
const run = (j, part) => bakeAtlas(j.B, j.L, j.M, j.S, j.A, { ...j.o, part });

export const early = (job, Z) => ({
  role: 'close',
  cover: Z.cover,
  pieces: [{ name: 'outline', pos: job.S.pos, idx: job.S.idx }],
});

export function plan(job) {
  return run(job, { want: () => false, take: true }).charts.map((C) => ({ id: C.id, cost: C.w * C.h }));
}

export function fill(job, ids) {
  const want = new Set(ids),
    R = run(job, { want: (C) => want.has(C.id), local: true });
  const cs = job.S.charts.filter((C) => want.has(C.id));
  let T = 0,
    V = 0;
  for (const C of cs) {
    T += C.w * C.h * 4;
    V += C.v1 - C.v0;
  }
  const img = [0, 1, 2].map(() => new Uint8Array(T)),
    per = [new Float32Array(V)];
  let t = 0,
    v = 0;
  R.forEach((X) => {
    img[0].set(X.col, t);
    img[1].set(X.lit, t);
    img[2].set(X.nr, t);
    per[0].set(X.disp, v);
    t += X.col.length;
    v += X.disp.length;
  });
  return { ids: cs.map((C) => C.id), img, per };
}

export function close(job, parts) {
  const K = run(job, {
    want: () => false,
    give: (st) => {
      for (const p of parts) {
        let t = 0,
          v = 0;
        for (const id of p.ids) {
          const C = st.charts[id];
          [st.col, st.lit, st.nr].forEach((A, k) => {
            for (let y = 0; y < C.h; y++)
              A.set(p.img[k].subarray(t + y * C.w * 4, t + (y + 1) * C.w * 4), ((C.y + y) * st.W + C.x) * 4);
          });
          st.per.forEach((a, k) => {
            const m = a.length / job.S.n;
            a.set(p.per[k].subarray(v * m, (v + C.v1 - C.v0) * m), C.v0 * m);
          });
          t += C.w * C.h * 4;
          v += C.v1 - C.v0;
        }
      }
    },
  });
  const g = assemble({ ...job, K });
  g.cover = job.cover;
  wearMove(g);
  crownApply(g, job);
  return crownFinish(wearFinish(makeSet(g, null), g), g, job);
}
