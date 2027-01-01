//
import { bench } from '../forest/chasm-wild-bench.js';
import { MAT, SHAPE, add, sub, mul, mad, nrm, mix, len, clamp, UP, up, flat, side, turn } from './chasm-wild-kit.js';

export function buildBench(K) {
  const S = K.S,
    B = bench(S, K.ctx);
  if (!B) return null;
  const R = K.seed('bench', B.s0 + 15),
    st = { eyes: B.eyes };
  K.H = B.H;
  const lie = (c, d, L, r, lift = 0) => K.lie(mad(c, d, -L / 2), d, L, r, lift);
  const on = (p) => {
    const t = S.track(p[0], p[2]);
    return B.free(t.s, t.lat);
  };
  for (const it of B.items) {
    K.s = it.s;
    st[it.kind] = (st[it.kind] || 0) + 1;
    const p = it.p,
      U = B.along(it.s),
      V = side(U);
    if (it.kind === 'log') {
      //
      const d = flat(sub(it.b, it.a)),
        L = len(sub(it.b, it.a)),
        r = it.rad,
        o = { young: R.r(0.3, 0.45), patina: 1, age: 1, rot: 0.2, wet: 0.1, taper: 0.45 };
      const [a, b] = K.lie(it.a, d, L, r, 0.05);
      a[1] += 0.2;
      K.log(a, b, r, o);
      const X = side(d);
      for (let i = 0; i < 5; i++) {
        const c = mix(a, b, R.r(0.35, 0.92)),
          an = R.r(0.2, 2.9),
          rd = nrm(add(add(mul(X, Math.cos(an)), [0, Math.sin(an) * 0.7, 0]), mul(d, 0.8)));
        K.log(c, mad(c, rd, R.r(0.6, 1.3)), r * 0.22, { ...o, taper: 0.7, shadow: false });
      }
      for (let i = 0; i < 3; i++) {
        const q = mad(mad(mix(a, b, R()), X, (i % 2 ? 1 : -1) * R.r(1, 2)), d, 0);
        if (on(q)) {
          const [e, g] = lie(q, turn(d, R.s(1)), R.r(1.5, 2.8), 0.1);
          K.log(e, g, R.r(0.08, 0.13), { ...o, taper: 0.6, shadow: false });
        }
      }
    } else if (it.kind === 'rock') {
      //
      const one = (c, h, k = 1) => {
        //
        const a = R() * 6.283,
          ax = nrm([Math.cos(a), R.s(0.25), Math.sin(a)]),
          hy = h * 1.05,
          l = h * R.r(1.7, 2.3) * k,
          g = B.H(c[0], c[2]);
        K.part(
          SHAPE.LUMP,
          MAT.ROCK,
          mad([c[0], g + h - hy * 0.8, c[2]], ax, -l / 2),
          ax,
          [R.s(0.3), 1, R.s(0.3)],
          l,
          hy,
          h * R.r(0.9, 1.15),
          { gnd: g - 0.4, tone: R.r(0.75, 0.95), wear: 0.8 },
        );
      };
      one(p, it.size);
      const e = R() < 0.5 ? 1 : -1;
      for (const [du, dv, k] of [
        [e * 1.3, 0.2, 0.62],
        [-e * 1.15, -0.4, 0.5],
        [e * 0.4, 1.1, 0.32],
      ]) {
        const q = mad(mad(p, U, du * it.size), V, dv * it.size);
        if (on(q)) one(q, it.size * k);
      }
    }
  }
  K.H = S.H;
  return st;
}
