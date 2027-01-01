import { buildDrive, N } from './drive.js';
import { packTable } from './table.js';
import { toHalf } from './flow.js';

function replay(R) {
  let i = 0,
    j = 0;
  const next = (n, a, b, c) => {
    const A = R.args;
    if (
      i >= A.length ||
      !Object.is(A[i], a) ||
      (n > 1 && !Object.is(A[i + 1], b)) ||
      (n > 2 && !Object.is(A[i + 2], c))
    )
      throw new Error('order');
    i += n;
  };
  return {
    one: (a) => {
      next(1, a);
      return R.vals[j++];
    },
    two: (a, b) => {
      next(2, a, b);
      return R.vals[j++];
    },
    sample: (x, z, t, o) => {
      next(3, x, z, t);
      for (let k = 0; k < o.length; k++) o[k] = R.vals[j++];
    },
    done: () => i === R.args.length && j === R.vals.length,
  };
}

self.onmessage = (e) => {
  try {
    const { src, opt, R, fns } = e.data,
      t = performance.now(),
      P = replay(R);
    if (fns.outAt) src.outAt = P.two;
    src.sample = P.sample;
    if (fns.hl) src.hostLine.x = P.one;
    const D = buildDrive(src, P.two, opt);
    if (!P.done()) throw new Error('order');
    const ms = Math.round(performance.now() - t);
    if (!D || !D.out || !D.info) throw new Error('shape');
    const half = toHalf(D.out);
    D.out = null;
    const table = packTable(half, N * N);
    const move = new Set([half.buffer, table.buffer]);
    for (const v of Object.values(D)) if (ArrayBuffer.isView(v)) move.add(v.buffer);
    self.postMessage({ D, half, table, ms }, [...move]);
  } catch (err) {
    self.postMessage({ error: String(err?.message || err) });
  }
};
