export function spread(G, ID, w, h, n = 6) {
  const N = w * h,
    V = new Uint8Array(N);
  let front = [];
  for (let k = 0; k < N; k++) if (ID[k] >= 0) V[k] = 1;
  const take = (k, s, out) => {
    if (V[k]) return;
    V[k] = 1;
    G[k * 3] = G[s * 3];
    G[k * 3 + 1] = G[s * 3 + 1];
    G[k * 3 + 2] = G[s * 3 + 2];
    out.push(k);
  };
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      if (ID[k] >= 0) continue;
      const s =
        i > 0 && ID[k - 1] >= 0
          ? k - 1
          : i < w - 1 && ID[k + 1] >= 0
            ? k + 1
            : j > 0 && ID[k - w] >= 0
              ? k - w
              : j < h - 1 && ID[k + w] >= 0
                ? k + w
                : -1;
      if (s >= 0) take(k, s, front);
    }
  for (let it = 1; it < n && front.length; it++) {
    const next = [];
    for (const k of front) {
      const i = k % w;
      if (i > 0) take(k - 1, k, next);
      if (i < w - 1) take(k + 1, k, next);
      if (k >= w) take(k - w, k, next);
      if (k < N - w) take(k + w, k, next);
    }
    front = next;
  }
}

export function gains(G, s) {
  const E = new Float32Array(G.length);
  for (let i = 0; i < G.length; i++) E[i] = Math.exp(G[i] * s);
  return E;
}

export function lay(dst, src, E, ID, max, { room = 1, lift = 0, seen = null, p = 0.8, trim = null, s = 1 } = {}) {
  const n = ID.length,
    inv = 1 / room,
    s0 = [0, 0, 0],
    s1 = [0, 0, 0];
  const step = n > 20000 ? 3 : 1;
  for (let k = 0; k < n; k += step) {
    if (ID[k] < 0 || (seen && !seen[k])) continue;
    for (let a = 0; a < 3; a++) {
      const i = k * 3 + a;
      let v = src[i];
      v = (v < 0 ? 0 : v > max ? max : v) * inv;
      s0[a] += v;
      s1[a] += v * E[i];
    }
  }
  if (s0[0] + s0[1] + s0[2] <= 1e-6) {
    for (let i = 0; i < n * 3; i++) dst[i] = src[i] * inv;
    return;
  }
  const f = s0.map((v, a) => (s1[a] > 0 ? v / s1[a] : 1));
  let q0 = 0,
    q1 = 0,
    over = false;
  const c = (v) => (v < 0 ? 0 : v > max ? max : v) * inv;
  for (let k = 0; k < n; k += step * 2) {
    if (ID[k] < 0 || (seen && !seen[k])) continue;
    const i = k * 3,
      r = c(src[i]),
      g = c(src[i + 1]),
      b = c(src[i + 2]);
    const r1 = r * E[i] * f[0],
      g1 = g * E[i + 1] * f[1],
      b1 = b * E[i + 2] * f[2];
    if (r1 > max * 0.9 || g1 > max * 0.9 || b1 > max * 0.9) over = true;
    q0 += Math.pow(0.2126 * r + 0.7152 * g + 0.0722 * b, p);
    q1 += Math.pow(0.2126 * r1 + 0.7152 * g1 + 0.0722 * b1, p);
  }
  const want = (q1 > 0 ? Math.pow(q0 / q1, 1 / p) : 1) * (1 + lift);
  for (let a = 0; a < 3; a++) {
    const wa = want * (trim ? 1 + trim[a] * s : 1);
    f[a] *= wa;
    if (!over) continue;
    const goal = s0[a] * wa;
    for (let it = 0; it < 4 && goal > 0; it++) {
      let s2 = 0;
      for (let k = 0; k < n; k += step)
        if (ID[k] >= 0 && (!seen || seen[k])) {
          const i = k * 3 + a,
            v = c(src[i]) * E[i] * f[a];
          s2 += v > max ? max : v;
        }
      if (Math.abs(s2 / goal - 1) < 0.001) break;
      f[a] *= goal / s2;
    }
  }
  const f0 = f[0],
    f1 = f[1],
    f2 = f[2];
  for (let i = 0; i < n * 3; i += 3) {
    let r = src[i],
      g = src[i + 1],
      b = src[i + 2];
    r = (r < 0 ? 0 : r > max ? max : r) * inv * E[i] * f0;
    g = (g < 0 ? 0 : g > max ? max : g) * inv * E[i + 1] * f1;
    b = (b < 0 ? 0 : b > max ? max : b) * inv * E[i + 2] * f2;
    dst[i] = r > max ? max : r;
    dst[i + 1] = g > max ? max : g;
    dst[i + 2] = b > max ? max : b;
  }
}
