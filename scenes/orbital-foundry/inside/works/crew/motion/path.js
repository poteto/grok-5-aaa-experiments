import { add, sub, mul, madd, herm, len, qmul, qlog, qexp, qinv, qslerp, clamp, smooth } from './math.js';
/* 
                                                          
                                                                                             
                                                                 
 */
export function path(marks) {
  const M = marks.map((k) => ({ ...k }));
  for (let i = 0; i < M.length - 1; i++)
    if (M[i].fly) {
      const v = mul(sub(M[i + 1].p, M[i].p), 1 / (M[i + 1].t - M[i].t));
      M[i].v = v;
      M[i + 1].v = v;
      M[i].fv = v;
    }
  for (let i = 0; i < M.length; i++)
    if (!M[i].v) {
      if (i === 0 || i === M.length - 1) M[i].v = [0, 0, 0];
      else M[i].v = mul(sub(M[i + 1].p, M[i - 1].p), 1 / (M[i + 1].t - M[i - 1].t));
    }
  const seg = (t) => {
    let i = 0;
    while (i < M.length - 2 && t > M[i + 1].t) i++;
    return i;
  };
  const at = (t) => {
    if (t <= M[0].t) return M[0].p;
    if (t >= M[M.length - 1].t) return M[M.length - 1].p;
    const i = seg(t),
      a = M[i],
      b = M[i + 1];
    if (a.fly) return madd(a.p, a.fv, t - a.t);
    if (a.fn) return a.fn(t - a.t, b.t - a.t, a, b);
    return herm(a.p, a.v, b.p, b.v, b.t - a.t, t - a.t);
  };
  at.vel = (t) => mul(sub(at(t + 0.005), at(t - 0.005)), 100);
  at.flying = (t) => {
    const i = seg(t);
    return !!M[i].fly && t > M[i].t && t < M[i + 1].t;
  };
  at.flights = M.map((k, i) => (k.fly ? { t0: k.t, t1: M[i + 1].t, v: k.fv, speed: len(k.fv) } : null)).filter(Boolean);
  at.marks = M;
  return at;
}
/* 
                                                                                            
                                                                                 
 */
export function spin(keys) {
  const K = keys.map((k) => ({ ...k }));
  const rel = (a, b) => qlog(qmul(b, qinv(a)));
  for (let i = 0; i < K.length - 1; i++)
    if (K[i].fly) {
      K[i].w = mul(rel(K[i].q, K[i + 1].q), 1 / (K[i + 1].t - K[i].t));
      K[i + 1].w = K[i].w;
    }
  for (let i = 0; i < K.length; i++)
    if (!K[i].w)
      K[i].w =
        i === 0 || i === K.length - 1
          ? [0, 0, 0]
          : mul(rel(K[i - 1].q, K[i + 1].q), (K[i].k ?? 0.8) / (K[i + 1].t - K[i - 1].t));
  return (t) => {
    if (t <= K[0].t) return K[0].q;
    if (t >= K[K.length - 1].t) return K[K.length - 1].q;
    let i = 0;
    while (t > K[i + 1].t) i++;
    const a = K[i],
      b = K[i + 1],
      T = b.t - a.t;
    if (a.fly) return qmul(qexp(mul(a.w, t - a.t)), a.q);
    const r = herm([0, 0, 0], a.w, rel(a.q, b.q), b.w, T, t - a.t);
    return qmul(qexp(r), a.q);
  };
}
/*                                                                           */
export function follow(fn, T, f = 1.2, z = 0.6, hz = 120, t0 = 0) {
  const n = Math.ceil((T - t0) * hz) + 2,
    out = [];
  let x = fn(t0).slice(),
    v = x.map(() => 0);
  const w = 2 * Math.PI * f,
    dt = 1 / hz;
  for (let i = 0; i < n; i++) {
    out.push(x.slice());
    const g = fn(t0 + i * dt);
    for (let j = 0; j < x.length; j++) {
      v[j] += (w * w * (g[j] - x[j]) - 2 * z * w * v[j]) * dt;
      x[j] += v[j] * dt;
    }
  }
  return (t) => {
    const u = clamp((t - t0) * hz, 0, n - 1.001),
      i = Math.floor(u),
      k = u - i;
    return out[i].map((a, j) => a + (out[i + 1][j] - a) * k);
  };
}
/*                                                                                                          */
export const pushSeg = (t, T, a, b) => madd(a.p, sub(b.p, a.p), (t / T) ** 2);
/*                                                                                          */
export const brakeSeg = (t, T, a, b) => {
  const u = t / T;
  return madd(a.p, sub(b.p, a.p), 1 - (1 - u) ** 2);
};
