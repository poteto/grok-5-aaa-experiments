export const fastPackOn = (() => {
  try {
    const v = new URLSearchParams(globalThis.location?.search || '').get('t.spd_pack');
    return v == null || +v !== 0;
  } catch {
    return true;
  }
})();

const isF = (a, n) => a instanceof Float32Array && a.length >= n;

export function plain(g) {
  const P = g.position;
  if (!(P instanceof Float32Array) || P.length % 3) return false;
  const n = P.length / 3;
  return isF(g.normal, n * 3) && isF(g.uv, n * 2) && isF(g.color, n * 4) && isF(g.wind, n * 4) && isF(g.extra, n * 4);
}

export function interleave(g, out) {
  const P = g.position,
    N = g.normal,
    U = g.uv,
    C = g.color,
    W = g.wind,
    E = g.extra,
    n = P.length / 3;
  for (let i = 0, o = 0, a = 0, b = 0, c = 0; i < n; i++, o += 20, a += 3, b += 2, c += 4) {
    out[o] = P[a];
    out[o + 1] = P[a + 1];
    out[o + 2] = P[a + 2];
    out[o + 3] = N[a];
    out[o + 4] = N[a + 1];
    out[o + 5] = N[a + 2];
    out[o + 6] = U[b];
    out[o + 7] = U[b + 1];
    out[o + 8] = C[c];
    out[o + 9] = C[c + 1];
    out[o + 10] = C[c + 2];
    out[o + 11] = C[c + 3];
    out[o + 12] = W[c];
    out[o + 13] = W[c + 1];
    out[o + 14] = W[c + 2];
    out[o + 15] = W[c + 3];
    out[o + 16] = E[c];
    out[o + 17] = E[c + 1];
    out[o + 18] = E[c + 2];
    out[o + 19] = E[c + 3];
  }
  return out;
}

export const fastPack = (g) => (plain(g) ? interleave(g, new Float32Array((g.position.length / 3) * 20)) : null);

let scratch = null;
export function scratchPack(g) {
  if (!plain(g)) return null;
  const len = (g.position.length / 3) * 20;
  if (!scratch || scratch.length < len) scratch = new Float32Array(Math.max(len, 1 << 20));
  return interleave(g, scratch.subarray(0, len));
}
export function dropPack() {
  scratch = null;
}

export function fastVarying(E, I, stop = 4) {
  let mask = 0;
  if (!E) return 0;
  const n = I.length;
  let bits = 0;
  for (let t = 0; t < n; t += 3) {
    const a = I[t] * 4,
      b = I[t + 1] * 4,
      c = I[t + 2] * 4;
    for (let k = 0; k < 4; k++) {
      if (mask & (1 << k)) continue;
      const v = E[a + k];
      if (v !== E[b + k] || v !== E[c + k]) {
        mask |= 1 << k;
        if (++bits >= stop) return mask;
      }
    }
  }
  return mask;
}
