import { H, STRIDE } from '../corals/site.js';
import { XW, plan } from './plan.js';

let env = null;
export function preloadEnvelope() {
  env ||= fetch(new URL('../../../assets/grown/envelope.bin', import.meta.url))
    .then(async (res) => {
      if (!res.ok) return new Map();
      const A = new Float32Array(
        await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
      );
      const m = new Map();
      for (let i = 0; i < A.length; i += 8) m.set(A[i] + ':' + A[i + 1], A.subarray(i + 2, i + 8));
      return m;
    })
    .catch(() => new Map());
  return env;
}
import { layoutMoved } from '../xtr-adapt.js';
export const envelope = (m, D, o) => (layoutMoved() ? undefined : m.get(D[o + H.seed] + ':' + D[o + H.x]));

export function makePlan(m, D, n, ctx, terrain) {
  const X = new Float32Array(n * XW);
  for (let i = 0; i < n; i++) {
    const e = envelope(m, D, i * STRIDE);
    if (e) X.set(e, i * XW);
    else X[i * XW] = -1;
  }
  plan(D, n, X, ctx, terrain);
  return X;
}
