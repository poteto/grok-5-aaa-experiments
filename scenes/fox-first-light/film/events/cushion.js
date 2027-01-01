import { add, sub, mul, ma, dot, len, nrm, cross, cl, ss, sat, vn3, perp, UP } from './util.js';
import { SNOW } from './snow.js';

export function fuse(list) {
  let c = [0, 0, 0],
    vol = 0;
  for (const q of list) {
    c = ma(c, q.c, q.vol);
    vol += q.vol;
  }
  c = mul(c, 1 / vol);
  const V = [],
    I = [],
    C = [];
  const N = list.every((q) => q.N) ? [] : null;
  for (const q of list) {
    const o = V.length;
    V.push(...q.V);
    C.push(...q.C);
    if (N) N.push(...q.N);
    for (const i of q.I) I.push(i + o);
  }
  const f = list[0];
  let ext = 0;
  for (const v of V) ext = Math.max(ext, Math.abs(dot(sub(v, c), f.T)));
  return {
    ...f,
    c,
    vol,
    m: vol * SNOW.rho,
    len: ext * 2,
    h: Math.max(...list.map((q) => q.h)),
    w: Math.max(...list.map((q) => q.w)),
    V,
    I,
    C,
    N,
  };
}

const smax = (a, b, k) => {
  const h = sat(0.5 + (0.5 * (a - b)) / k);
  return b + (a - b) * h + k * h * (1 - h);
};
const smin = (a, b, k) => -smax(-a, -b, k);
export function clod(R, c, ax, size, o = {}) {
  const T = nrm(ax);
  let X = cross(T, UP);
  X = len(X) < 0.1 ? perp(T) : nrm(X);
  let U = nrm(cross(X, T));
  if (dot(U, o.U || UP) < 0) U = mul(U, -1);
  const nu = o.nu || 14,
    nv = o.nv || 10,
    seed = R() * 100,
    rough = o.rough ?? 1;
  const lobes = [{ c: [R.g(0.06), 0, 0], r: 0.76 }],
    nl = o.lobes ?? 3 + ((R() * 3) | 0);
  for (let i = 0; i < nl; i++) {
    const a = (i / nl) * 6.283 + R.r(-0.6, 0.6);
    const d = nrm([Math.cos(a) * 1.2, R.g(0.5) + 0.1, Math.sin(a)]);
    lobes.push({ c: mul(d, R.r(0.32, 0.46)), r: R.r(0.5, 0.66) });
  }
  const cuts = [];
  for (let i = 0; i < (o.cuts ?? 2); i++)
    cuts.push({ n: nrm(i ? R.dir() : [R() < 0.5 ? -1 : 1, R.g(0.4), R.g(0.5)]), d: R.r(0.64, 0.8) });
  const sk = R.v(0.1),
    taper = R.r(-0.22, 0.22),
    bow = R.r(-0.18, 0.18);
  const V = [],
    I = [],
    C = [],
    N = [],
    P = [],
    th_ = Math.max(0.008, size[1] * 1.6);
  let vol = 0;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i < (j === 0 || j === nv ? 1 : nu); i++) {
      const th = (j / nv) * Math.PI,
        ph = ((i + (j & 1) * 0.5) / nu) * Math.PI * 2;
      const d = [Math.cos(th), Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph)];
      let r = 0,
        hard = 0,
        second = 0;
      for (const l of lobes) {
        const b = dot(d, l.c),
          q = b * b - dot(l.c, l.c) + l.r * l.r;
        if (q <= 0) continue;
        const t = b + Math.sqrt(q);
        if (t > hard) {
          second = hard;
          hard = t;
        } else if (t > second) second = t;
        r = r ? smax(r, t, 0.2) : t;
      }
      const crease = second > 0 ? sat(1 - (hard - second) / 0.16) : 0;
      let fr = 0;
      for (const k of cuts) {
        const dd = dot(d, k.n);
        if (dd > 0.2) {
          const lim = k.d / dd,
            nr = smin(r, lim, 0.2);
          fr = Math.max(fr, sat((r - nr) / 0.1));
          r = nr;
        }
      }
      const n1 = vn3(d[0] * 1.5 + seed, d[1] * 1.5, d[2] * 1.5) - 0.5,
        n2 = vn3(d[0] * 3.2 + seed, d[1] * 3.2, d[2] * 3.2) - 0.5;
      r *= 1.05 * (1 + (n1 * 0.22 + n2 * (0.05 + 0.12 * fr)) * rough);
      vol += r * r * r * Math.sin(th);
      const tp = 1 + taper * d[0];
      const q = [d[0] * r + sk[0] * d[1], d[1] * r * tp + bow * (d[0] * d[0] - 0.3), d[2] * r * tp + sk[2] * d[0]];
      if (o.flat && q[1] < 0) q[1] *= o.flat;
      P.push(add(c, add(add(mul(T, q[0] * size[0]), mul(U, q[1] * size[1])), mul(X, q[2] * size[2]))));
      C.push([
        cl(1 - 0.2 * crease - 0.06 * fr - (o.occ || 0) * ss(0.3, -0.8, d[1]), 0.55, 1),
        th_,
        cl((o.torn ?? 0.15) + 0.8 * Math.max(fr, crease * 0.6), 0, 1),
      ]);
    }
  vol *= (4.19 * size[0] * size[1] * size[2]) / (nu * (1 / Math.tan(Math.PI / nv / 2)));
  const id = (j, i) => (j === 0 ? 0 : j === nv ? P.length - 1 : 1 + (j - 1) * nu + (i % nu));
  for (let i = 0; i < nu; i++) {
    I.push(0, id(1, i), id(1, i + 1));
    I.push(id(nv, 0), id(nv - 1, i + 1), id(nv - 1, i));
  }
  for (let j = 1; j < nv - 1; j++)
    for (let i = 0; i < nu; i++) {
      const a = id(j, i),
        b = id(j, i + 1),
        e = id(j + 1, i),
        f = id(j + 1, i + 1);
      if (j & 1) I.push(a, e, f, a, f, b);
      else I.push(a, e, b, b, e, f);
    }
  {
    const a = P[I[nu * 9]],
      b = P[I[nu * 9 + 1]],
      e = P[I[nu * 9 + 2]];
    if (dot(cross(sub(b, a), sub(e, a)), sub(a, c)) < 0)
      for (let k = 0; k < I.length; k += 3) [I[k + 1], I[k + 2]] = [I[k + 2], I[k + 1]];
  }
  for (let k = 0; k < P.length; k++) N.push([0, 0, 0]);
  for (let k = 0; k < I.length; k += 3) {
    const n = cross(sub(P[I[k + 1]], P[I[k]]), sub(P[I[k + 2]], P[I[k]]));
    for (let m = 0; m < 3; m++) {
      const q = N[I[k + m]];
      q[0] += n[0];
      q[1] += n[1];
      q[2] += n[2];
    }
  }
  for (let k = 0; k < P.length; k++) {
    V.push(P[k]);
    N[k] = nrm(N[k]);
  }
  return {
    c: c.slice(),
    vol,
    m: vol * SNOW.rho,
    h: size[1] * 1.6,
    w: size[2] * 0.85,
    len: size[0] * 1.6,
    T,
    X,
    U,
    p: c.slice(),
    V,
    I,
    C,
    N,
    idx: 0,
    seed: R(),
    lump: true,
  };
}
