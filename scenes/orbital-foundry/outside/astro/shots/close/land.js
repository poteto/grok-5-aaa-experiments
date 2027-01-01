//
//
//
//
//
//
import { sub, mul, norm, len, clamp, smooth, smoother, reject, qslerp, xinv, xmul, mat } from '../../math.js';
import { topOf, meshesOf, groupsOf } from './rest.js';

const DIG = ['thumb', 'index', 'middle', 'ring', 'little'];
const LEN = [6, 5, 5, 5, 5];

/*                                                                           */
export const LAND = {
  from: -0.8,
  to: 0,
  over: -0.1,
  turn: -0.2,
  lift: 0.045,
  most: 0.07,
  gap: 0.007,
  crest: 0.42,
  until: -0.16,
  //
  thumb: [16, 18, -6, -12, -16, 0],
  open: [-0.5, -0.6, -0.65, -0.8],
  late: 0.08,
  shape: [-0.8, -0.48, -0.32, -0.1],
  thumbShape: [-0.8, -0.5, -0.26, -0.04],
  //
  tuck: [0, -22, 40, 25, 0],
  tuckBy: [0.6, 1, 0.8, 0.3],
  tuckAt: [-0.32, -0.13, 0.02, 0.15],
};

export function landSwitch(o, cfg) {
  const G = globalThis.__cfg || {};
  return o.land ?? cfg.land ?? G.land ?? G.outside?.land;
}

//
const herm = (p0, v0, p1, T, u) => {
  u = clamp(u);
  const u3 = u * u * u,
    u4 = u3 * u,
    u5 = u4 * u;
  return p0 + (p1 - p0) * (10 * u3 - 15 * u4 + 6 * u5) + v0 * T * (u - 6 * u3 + 8 * u4 - 3 * u5);
};
//
const bump = (u, c) => {
  if (u <= 0 || u >= 1) return 0;
  return Math.sin(Math.PI * u ** (Math.log(0.5) / Math.log(c))) ** 2;
};

/*                                                         */
export function landLayer({ sample: base, solveArm, side: s, unit, grip, handle, opt = {} }) {
  const C = { ...LAND, ...opt },
    N = s ? 'R' : 'L',
    BONES = ['scye', 'uarm', 'farm', 'cuff', 'hand'].map((n) => n + N);
  const t0 = grip + C.from,
    t1 = grip + C.to,
    th = grip + C.over,
    tq = grip + C.turn;
  const tEnd = grip + Math.max(C.to, C.shape[3] + C.late, C.thumbShape[3], C.tuckAt[3]);
  const handIn = (r, t) => xmul(xinv(unit(t)), xmul(r.T, r.P.B['hand' + N]));
  let fit = null,
    tick = 0;
  const cache = new Map(),
    report = { on: false, from: t0, to: t1 };
  const pathAt = (F, t) => {
    const u = (t - t0) / (t1 - t0),
      h = (t - t0) / (th - t0);
    return [
      herm(F.p0[0], F.v0[0], F.p1[0], th - t0, h),
      herm(F.p0[1], F.v0[1], F.p1[1], t1 - t0, u) + F.lift * bump(u, C.crest),
      herm(F.p0[2], F.v0[2], F.p1[2], th - t0, h),
    ];
  };
  const turnAt = (F, t, q) => qslerp(q, F.q1, smoother(t0, tq, t));
  const sample = (t) => {
    const r = base(t);
    if (!fit || t <= t0 || t >= t1) return r;
    const hit = cache.get(t);
    if (hit && hit.r === r) return hit.out;
    const H0 = handIn(r, t),
      H = { q: turnAt(fit, t, H0.q), p: pathAt(fit, t) };
    const L = xmul(xinv(r.T), xmul(unit(t), H)),
      A = r.P.arm[s];
    const pole = norm(reject(sub(A.el, A.sh), norm(sub(A.wr, A.sh))));
    const Q = solveArm(s, L.p, L.q, pole, A);
    const out = { T: r.T, P: { ...r.P, B: { ...r.P.B }, arm: r.P.arm.slice() } };
    for (const n of BONES) out.P.B[n] = Q.B[n];
    out.P.arm[s] = Q.arm[s];
    if (cache.size > 4000) cache.clear();
    cache.set(t, { r, out });
    return out;
  };
  const env = (S, t) => {
    const u = t - grip;
    return smooth(S[0], S[1], u) * (1 - smooth(S[2], S[3], u));
  };
  const drive = (t, inp) => {
    if (!fit || t <= t0 || t >= tEnd) return inp;
    const w = env(C.shape, t),
      wt = env(C.thumbShape, t),
      wk = env(C.tuckAt, t);
    const wl = env([C.shape[0], C.shape[1], C.shape[2] + C.late, C.shape[3] + C.late], t);
    if (w <= 0 && wt <= 0 && wk <= 0 && wl <= 0) return inp;
    const f = {};
    for (let k = 0; k < 5; k++) {
      const v = inp.fingers?.[DIG[k]] ?? inp.fingers?.[k],
        a = new Array(LEN[k]).fill(0);
      const curl = (e) => {
        if (k === 0) {
          a[3] += e * 25;
          a[4] += e * 35;
          a[1] += e * 10;
        } else {
          a[1] += e * 35;
          a[2] += e * 40;
          a[3] += e * 25;
        }
      };
      if (typeof v === 'number') curl(v);
      else if (Array.isArray(v)) v.forEach((x, j) => (a[j] += x));
      if (k === 0) for (let j = 0; j < 6; j++) a[j] += C.thumb[j] * wt;
      else {
        curl(C.open[k - 1] * (k === 4 ? wl : w));
        for (let j = 0; j < 5; j++) a[j] += C.tuck[j] * C.tuckBy[k - 1] * wk;
      }
      f[DIG[k]] = a;
    }
    return { ...inp, fingers: f };
  };
  function refit(S, body) {
    const ms = Date.now(),
      W = body?.gloves,
      g = W?.gloves?.[N];
    const it = S?.byId?.get?.('soft.cargo') || S?.items?.find?.((i) => /(^|\/)soft\.cargo$/.test(i.id));
    if (!g?.pose || !g.parts || !it) {
      report.why = 'no glove or unit mesh';
      return;
    }
    fit = null;
    cache.clear();
    const flush = () => {
      for (let i = 0; i < 4; i++) body.state(-80 - ++tick);
      g.flush?.();
      cache.clear();
    };
    const A = handIn(base(t0), t0),
      A1 = handIn(base(t0 + 0.02), t0 + 0.02),
      E = handIn(base(t1), t1);
    const F = { p0: A.p, v0: mul(sub(A1.p, A.p), 50), p1: E.p, q1: E.q, lift: C.lift };
    fit = F;
    flush();
    if (opt.lift == null) {
      const top = topOf(
        meshesOf(it, t1, S.duration || 5),
        handle[0] - 0.25,
        handle[2] - 0.2,
        handle[0] + 0.35,
        handle[2] + 0.25,
        0.002,
      );
      const K = groupsOf(g),
        vs = [];
      for (let i = 0; i < K.length; i++) if (K[i] >= 0 && K[i] < 6) vs.push(i);
      const st = Math.max(1, Math.floor(vs.length / 1500)),
        V = vs.filter((_, i) => i % st === 0);
      //
      let need = 0;
      for (let t = t0 + 1 / 30; t <= grip + C.until + 1e-6; t += 1 / 30) {
        const b = bump((t - t0) / (t1 - t0), C.crest);
        if (b < 0.4) continue;
        const P = g.pose(W.input(t, N)).positions,
          H = handIn(base(t), t),
          p = pathAt({ ...F, lift: 0 }, t),
          M = mat(turnAt(F, t, H.q), p);
        let m = -1;
        for (const v of V) {
          const i = v * 3,
            x = P[i],
            y = P[i + 1],
            z = P[i + 2];
          const d =
            top.top(M[12] + M[0] * x + M[4] * y + M[8] * z, M[14] + M[2] * x + M[6] * y + M[10] * z) -
            (M[13] + M[1] * x + M[5] * y + M[9] * z);
          if (d > m) m = d;
        }
        need = Math.max(need, (m + C.gap) / b);
      }
      report.need = need;
      F.lift = clamp(need, C.lift, C.most);
    }
    flush();
    let shift = 0,
      load = 0,
      peak = 0,
      prev = F.p0;
    for (let t = t0 + 1 / 30; t <= t1 + 1e-6; t += 1 / 30) {
      const r = sample(t),
        p = handIn(r, t).p;
      shift = Math.max(shift, len(sub(p, handIn(base(t), t).p)));
      load = Math.max(load, r.P.arm[s].wrist.load);
      peak = Math.max(peak, len(sub(p, prev)) * 30);
      prev = p;
    }
    Object.assign(report, { on: true, lift: F.lift, shift, load, peak, ms: Date.now() - ms });
  }
  const attach = (ctx, crew) => {
    if (!ctx || !(ctx.later !== undefined || ctx.outside)) return null;
    (ctx.later ||= []).push((q, _, S) => {
      try {
        refit(S || ctx, crew?.B);
      } catch (e) {
        fit = null;
        cache.clear();
        report.why = String(e?.stack || e);
        console.warn('[close] landing layer skipped:', e?.message || e);
      }
    });
    return null;
  };
  return { sample, drive, attach, report, refit };
}
