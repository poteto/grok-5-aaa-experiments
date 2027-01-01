import { bakeBend } from './respond.js';

export function bendShot(own, cutAt, vel, axis, eye, focal, o, fn = bakeBend) {
  const run = (N) => fn(N, vel, axis, eye, focal, o);
  if (!own.length) return { data: new Float32Array(0), rod: new Float32Array(0), W: 64, NF: 2, each: [], stats: {} };
  if (cutAt === own.length || !cutAt) return run(own);
  const A = run(own.slice(0, cutAt)),
    B = run(own.slice(cutAt)),
    wa = cutAt * A.W,
    wb = (own.length - cutAt) * A.W,
    data = new Float32Array(A.data.length + B.data.length),
    rod = new Float32Array(A.rod.length + B.rod.length);
  for (let k = 0; k < A.NF; k++) {
    data.set(A.data.subarray(k * wa, (k + 1) * wa), k * (wa + wb));
    data.set(B.data.subarray(k * wb, (k + 1) * wb), k * (wa + wb) + wa);
  }
  rod.set(A.rod);
  rod.set(B.rod, A.rod.length);
  return { data, rod, W: A.W, NF: A.NF, each: [...A.each, ...B.each], stats: A.stats };
}
