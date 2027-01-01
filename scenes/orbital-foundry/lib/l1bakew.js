//
import { gloveKernel } from './l1glove.js';
import { pack } from './l1kern.js';

const held = new Map();
self.onmessage = ({ data: { id, base, job, n } }) => {
  try {
    if (base) held.set(id, { ...base, tmp: new Float32Array(base.np * 3) });
    const B = held.get(id),
      np = B.np,
      w = np * 2,
      map = B.map,
      P = B.tmp;
    const run = gloveKernel({
      g: B.g,
      inv: B.inv,
      cheap: B.cheap,
      all: B.all,
      grips: job.grips,
      fits: job.fits,
      states: job.states,
    });
    const [a0, a1, a2, b0, b1, b2, c0, c1, c2, t0, t1, t2] = B.X;
    const out = new Uint32Array(n * w),
      O = new Int16Array(out.buffer);
    for (let i = 0; i < n; i++) {
      const S = run(i);
      for (let c = 0, q = 0; c < np; c++, q += 3) {
        const s = map[c],
          x = S[s],
          y = S[s + 1],
          z = S[s + 2];
        P[q] = (a0 * x + b0 * y + c0 * z) * 1 + t0;
        P[q + 1] = (a1 * x + b1 * y + c1 * z) * 1 + t1;
        P[q + 2] = (a2 * x + b2 * y + c2 * z) * 1 + t2;
      }
      pack(P, B.RR, O, i * np * 4, np, B.Q);
    }
    self.postMessage({ id, out }, [out.buffer]);
  } catch (err) {
    self.postMessage({ id, err: String(err?.stack || err) });
  }
};
