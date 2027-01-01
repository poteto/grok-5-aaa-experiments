//
//
//
//
//
//
import { add, sub, mul, norm, clamp, reject, qrot } from '../../math.js';

/*                                                                                                               */
export const CLEAR = {
  dir: [0, 0, 1],
  peak: 0.065,
  rest: 0.026,
  from: 0.18,
  full: 0.94,
  ease: [0.2, 0.5],
  back: 0.825,
  settled: 2.05,
};

const glide = (u, a, b) => {
  u = clamp(u);
  const v = 1 / (1 - (a + b) / 2);
  if (u < a) return v * (u / 2 - (a / (2 * Math.PI)) * Math.sin((Math.PI * u) / a));
  if (u > 1 - b) {
    const w = 1 - u;
    return 1 - v * (w / 2 - (b / (2 * Math.PI)) * Math.sin((Math.PI * w) / b));
  }
  return v * (u - a / 2);
};

/*                                                                     */
export function clearSwitch(o, cfg) {
  const G = globalThis.__cfg || {};
  return o.toolClear ?? cfg.toolClear ?? G.toolClear ?? G.outside?.toolClear;
}

/*                                                          */
export function clearLayer({ sample: base, solveArm, side: s, stop, pole, sw }) {
  const C = { ...CLEAR, ...(sw && typeof sw === 'object' ? sw : {}) },
    k = typeof sw === 'number' ? sw : (C.scale ?? 1);
  const dir = norm(C.dir),
    N = s ? 'R' : 'L',
    BONES = ['scye', 'uarm', 'farm', 'cuff', 'hand'].map((n) => n + N);
  const size = (t) => {
    const u = t - stop;
    if (u <= C.from) return 0;
    return (
      k *
      (C.peak * glide((u - C.from) / (C.full - C.from), C.ease[0], C.ease[1]) -
        (C.peak - C.rest) * glide((u - C.back) / (C.settled - C.back), 0.4, 0.5))
    );
  };
  /*                       */
  const shift = (t) => {
    const m = size(t);
    return m > 0 ? qrot(base(t).T.q, mul(dir, m)) : null;
  };
  const cache = new Map();
  const sample = (t) => {
    const r = base(t),
      m = size(t);
    if (!(m > 0)) return r;
    const hit = cache.get(t);
    if (hit && hit.r === r) return hit.out;
    const A = r.P.arm[s],
      w = add(A.wr, mul(dir, m));
    const Q = solveArm(s, w, A.hq, pole ? pole(t, w) : norm(reject(sub(A.el, A.sh), norm(sub(A.wr, A.sh)))), A);
    const out = { T: r.T, P: { ...r.P, B: { ...r.P.B }, arm: r.P.arm.slice() } };
    for (const n of BONES) out.P.B[n] = Q.B[n];
    out.P.arm[s] = Q.arm[s];
    if (cache.size > 4000) cache.clear();
    cache.set(t, { r, out });
    return out;
  };
  return { sample, shift, size, report: { ...C, scale: k, start: stop + C.from } };
}
