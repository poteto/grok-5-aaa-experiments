const MAX = 3900;

function distinct(A, limit = 1e9) {
  const U = new Uint32Array(A.buffer, A.byteOffset, A.length);
  if (U.length / 4 <= limit) return U.length / 4;
  let cap = 1024;
  while (cap < Math.min(limit, U.length / 4) * 2) cap *= 2;
  const H = new Int32Array(cap),
    mask = cap - 1;
  let n = 0;
  for (let i = 0; i < U.length; i += 4) {
    const a = U[i],
      b = U[i + 1],
      c = U[i + 2],
      d = U[i + 3];
    if (i && a === U[i - 4] && b === U[i - 3] && c === U[i - 2] && d === U[i - 1]) continue;
    let h = Math.imul(a ^ Math.imul(b, 0x2c1b3c6d) ^ Math.imul(c, 0x297a2d39) ^ Math.imul(d, 0x1b873593), 0x9e3779b1);
    h = (h >>> 7) & mask;
    for (;;) {
      const j = H[h] - 1;
      if (j < 0) {
        H[h] = i + 1;
        if (++n > limit) return n;
        break;
      }
      if (U[j] === a && U[j + 1] === b && U[j + 2] === c && U[j + 3] === d) break;
      h = (h + 1) & mask;
    }
  }
  return n;
}

function fitWind(W0, max) {
  if (distinct(W0, max) <= max) return W0;
  let top = 1e-3,
    ftop = 1e-3;
  const ph = new Set();
  for (let i = 0; i < W0.length; i += 4) {
    if (W0[i] > top) top = W0[i];
    if (W0[i + 2] > ftop) ftop = W0[i + 2];
    if (ph.size < 64) ph.add(W0[i + 1]);
  }
  const W = new Float32Array(W0.length);
  for (let q = 256; q >= 4; q = Math.floor(q * 0.7)) {
    const f = Math.max(2, q >> 2),
      pq = ph.size > 8 ? Math.max(4, q >> 3) : 0;
    for (let i = 0; i < W0.length; i += 4) {
      const s = W0[i];
      W[i] = s > 0 ? (Math.max(1, Math.round((s / top) * q)) / q) * top : s;
      W[i + 1] = pq ? Math.floor(W0[i + 1] * pq) / pq : W0[i + 1];
      W[i + 2] = (Math.round((W0[i + 2] / ftop) * f) / f) * ftop;
      W[i + 3] = Math.round(W0[i + 3] * 16) / 16;
    }
    if (distinct(W, max) <= max) break;
  }
  return W;
}

function fitExtra(E0, leaf, max) {
  if (distinct(E0, max) <= max) return E0;
  const E = new Float32Array(E0.length);
  for (let q = 64; q >= 1; q = Math.max(1, Math.floor(q / 2))) {
    for (let i = 0; i < E0.length; i += 4) {
      let x = E0[i],
        y = E0[i + 1],
        z = E0[i + 2],
        w = E0[i + 3];
      if (leaf) {
        const m = Math.floor(x + 0.005);
        if (x - m <= 0.94) x = m + Math.min(0.94, Math.round((x - m) * q) / q);
        const t = y >= 127.5 ? 128 + 2 * Math.floor((y - 128 + 0.25) / 2) : 0;
        y = t + Math.min(1, Math.round((y - t) * q) / q);
        w = Math.round(w * q) / q;
        if (q <= 32) {
          const k = Math.floor(z + 1e-4),
            r = z - k,
            ids = q >= 8 ? 32 : q >= 4 ? 16 : q >= 2 ? 8 : 4,
            rq = Math.max(4, q * 2);
          const kk = k >= 32 ? (k & ~31) + Math.floor(((k & 31) * ids) / 32) * (32 / ids) : k;
          z = kk + (Math.min(rq - 1, Math.floor(Math.max(0, r) * rq)) + 0.5) / rq;
        }
      } else {
        y = Math.round(y * q) / q;
        z = Math.round(z * q) / q;
        w = Math.round(w * q) / q;
      }
      E[i] = x;
      E[i + 1] = y;
      E[i + 2] = z;
      E[i + 3] = w;
    }
    if (distinct(E, max) <= max || q === 1) break;
  }
  return E;
}

export function fit(parts, max = MAX) {
  if (!Array.isArray(parts)) return parts;
  return parts.map((p) => {
    const g = p?.geometry;
    if (!g?.wind || !g.extra || g.position.length / 3 <= max) return p;
    const f32 = (A) => (A instanceof Float32Array ? A : Float32Array.from(A));
    let wind = f32(g.wind),
      extra = f32(g.extra),
      color = g.color && f32(g.color);
    wind = fitWind(wind, max);
    extra = fitExtra(extra, p.mat !== 'bark', max);
    if (color)
      for (let i = 0; i < color.length; i++)
        if (color[i] < 0 || color[i] > 1) {
          color = color.slice();
          for (let j = i; j < color.length; j++) color[j] = Math.min(1, Math.max(0, color[j]));
          break;
        }
    return wind === g.wind && extra === g.extra && color === g.color
      ? p
      : { ...p, geometry: { ...g, wind, extra, color } };
  });
}
