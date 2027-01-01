import { VF, Mesh, xf, xd, mm, inv, norm, sub } from './kit.js';
import { buildFig, profile, FIG } from './fruit.js';
import { buildTwig, TWIG } from './twig.js';
import { layoutFrond, meshFrond, FROND } from './frond.js';
import { solvePress, poser } from './press.js';

export const LEVELS = 5;

export const FROND_ERR = [0, 0.0005, 0.0013, 0.0035, 0.008];

const edgeFloor = (err, cell, steps, k = 0.4) => err.map((e, i) => (i ? Math.max(e, cell * steps[i] * k) : 0));

const FIG_EDGE = 0.3;

function pack(name, M, err, maps, extra = {}) {
  const total = M.I.reduce((s, i) => s + i.n, 0),
    I = new Uint32Array(total),
    lv = [];
  let o = 0;
  M.I.forEach((q, l) => {
    I.set(q.a.subarray(0, q.n), o);
    lv.push({ first: o, count: q.n, err: err[l] });
    o += q.n;
  });
  return { name, V: M.V.slice(0, M.n * VF), I, lv, maps: maps || null, ...extra };
}

function place(M, F, ref, tan = true) {
  const V = M.V,
    cache = new Map();
  const of = (b) => {
    let m = cache.get(b);
    if (!m) cache.set(b, (m = mm(ref, F, b * 12, 0)));
    return m;
  };
  for (let v = 0; v < M.n; v++) {
    const o = v * VF,
      A = of(V[o + 12]),
      B = of(V[o + 13]),
      w = V[o + 14];
    const x = V[o],
      y = V[o + 1],
      z = V[o + 2];
    for (let r = 0; r < 3; r++) {
      const k = r * 4;
      V[o + r] =
        w * (A[k] * x + A[k + 1] * y + A[k + 2] * z + A[k + 3]) +
        (1 - w) * (B[k] * x + B[k + 1] * y + B[k + 2] * z + B[k + 3]);
    }
    for (const c of tan && V[o + 16] < 1.5 ? [3, 8] : [3]) {
      const a = V[o + c],
        b = V[o + c + 1],
        d = V[o + c + 2];
      for (let r = 0; r < 3; r++) {
        const k = r * 4;
        V[o + c + r] = A[k] * a + A[k + 1] * b + A[k + 2] * d;
      }
    }
  }
}

export function buildAll(Sk, D, opt = {}) {
  const t0 = performance.now(),
    ms = {},
    lap = (k, t) => {
      ms[k] = Math.round(performance.now() - t);
    };
  const W = D.bones * 12,
    ref = D.pose.subarray(0, W),
    pose = poser(Sk, D),
    pr = profile(Sk.fig);
  const toBody = (M, d) => {
    const I = inv(M);
    return norm(xd(I, d));
  };
  const eye = opt.eye || [0, 0.6, 2.4];
  const Mh = pose(Math.min(D.n - 1, 60), 1),
    Mr = pose(D.n - 1, 1);
  const fh = toBody(Mh, sub(eye, xf(Mh, [0, 0, 0]))),
    fr = toBody(Mr, sub(eye, xf(Mr, [0, 0, 0]))),
    face = norm([0, 1, 2].map((i) => fh[i] * 1.2 + fr[i]));
  const out = [];
  let t = performance.now();
  const on = { body: true, twig: true, fronds: true, ...(opt.on || {}) };
  if (on.body) {
    const K = { ...FIG, ...(opt.fig || {}) },
      fig = buildFig(Sk.fig, { rest: toBody(Mr, [0, -1, 0]), face, levels: LEVELS, K });
    for (let v = 0; v < fig.M.n; v++) fig.M.V[v * VF + 15] = -1;
    place(fig.M, Sk.M, ref);
    out.push(
      pack(
        'fig',
        fig.M,
        edgeFloor(
          fig.err,
          fig.total / fig.maps.H,
          K.steps.map((s) => s[1]),
          FIG_EDGE,
        ),
        fig.maps,
        { kind: 0, c: xf(mm(ref, Sk.M, 12, 0), [0, 0.008, 0]), r: 0.04 },
      ),
    );
  }
  lap('fig', t);
  t = performance.now();
  if (on.twig) {
    const tw = buildTwig(Sk.twig, { levels: LEVELS, K: { ...TWIG, ...(opt.twig || {}) } });
    for (let v = 0; v < tw.M.n; v++) tw.M.V[v * VF + 15] = -1;
    place(tw.M, Sk.M, ref);
    const mid = Array.from(Sk.twig.line.subarray((Sk.twig.n >> 1) * 3, (Sk.twig.n >> 1) * 3 + 3));
    out.push(
      pack('twig', tw.M, edgeFloor(tw.err, tw.total / tw.maps.H, [2, 4, 6, 8, 16], 0.3), tw.maps, {
        kind: 1,
        c: xf(Sk.M, mid),
        r: tw.total * 0.4,
      }),
    );
  }
  lap('twig', t);
  t = performance.now();
  const M0 = Sk.fronds.length ? mm(ref, Sk.M, Sk.fronds[0].b0 * 12, 0) : Sk.M,
    sun = xd(inv(M0), opt.sun || [0.743, 0.669, 0]);
  const Lo = !on.fronds ? [] : Sk.fronds.map((F, i) => layoutFrond(F, i, { ...FROND, ...(opt.frond || {}) }, sun, eye));
  Lo.forEach((L, i) => {
    const M = new Mesh(LEVELS, 1 << 15),
      areas = meshFrond(L, M, LEVELS);
    place(M, Sk.M, ref, false);
    const part = pack('frond' + i, M, FROND_ERR, null, {
      kind: 2,
      c: xf(Sk.M, L.rach(0.6)),
      r: L.F.L * 0.3,
      areas,
      shade: L.shade,
      leaves: L.pinnae.reduce((s, p) => s + p.leaves.length, 0),
    });
    part.groups = L.groups.map((g, k) => ({
      c: xf(M0, g.c),
      r: g.r,
      b: k ? L.pinnae[k - 1].g.ids[L.pinnae[k - 1].g.n >> 1] : L.F.ids[L.F.n >> 1],
      lv: g.lv.map(([a, n], l) => [part.lv[l].first + a, n]),
    }));
    out.push(part);
  });
  lap('fronds', t);
  t = performance.now();
  const P = Lo.length ? solvePress(Sk, D, Lo, pr) : null;
  let press = null;
  if (P) {
    const rec = new Float32Array(P.n * 32);
    P.st.forEach((s, i) => {
      const o = i * 32;
      rec.set([...xf(Sk.M, s.c), s.pull, ...xd(Sk.M, s.u), s.on], o);
      s.balls.forEach((b, k) => rec.set([...xf(Sk.M, b), b[3]], o + 8 + k * 4));
      rec[o + 31] = s.collar;
    });
    press = { f0: P.f0, n: P.n, rec, report: P.report };
  }
  lap('press', t);
  ms.all = Math.round(performance.now() - t0);
  return { parts: out, press, ms };
}
