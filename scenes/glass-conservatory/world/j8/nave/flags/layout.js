export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);

const un = (v) => (v >= 6 ? v - 8 : v);

function solve(A, b, n) {
  const M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
    [M[i], M[p]] = [M[p], M[i]];
    const d = M[i][i] || 1e-12;
    for (let j = 0; j < n; j++)
      if (j !== i) {
        const f = M[j][i] / d;
        for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k];
      }
  }
  return M.map((r, i) => r[n] / (r[i] || 1e-12));
}

export const bil = (q, a, b) => {
  const x0 = q[0][0] + (q[1][0] - q[0][0]) * a,
    z0 = q[0][1] + (q[1][1] - q[0][1]) * a,
    x1 = q[3][0] + (q[2][0] - q[3][0]) * a,
    z1 = q[3][1] + (q[2][1] - q[3][1]) * a;
  return [x0 + (x1 - x0) * b, z0 + (z1 - z0) * b];
};
export function inv(q, x, z) {
  let a = 0.5,
    b = 0.5;
  for (let i = 0; i < 4; i++) {
    const p = bil(q, a, b),
      ex = x - p[0],
      ez = z - p[1];
    const ax = (q[1][0] - q[0][0]) * (1 - b) + (q[2][0] - q[3][0]) * b,
      az = (q[1][1] - q[0][1]) * (1 - b) + (q[2][1] - q[3][1]) * b;
    const bx = (q[3][0] - q[0][0]) * (1 - a) + (q[2][0] - q[1][0]) * a,
      bz = (q[3][1] - q[0][1]) * (1 - a) + (q[2][1] - q[1][1]) * a;
    const det = ax * bz - az * bx;
    a += (ex * bz - ez * bx) / det;
    b += (ax * ez - az * ex) / det;
  }
  return [a, b];
}

export const CH = 9;

export function recover(g, z0, z1) {
  const { position: P, normal: N, uv: U, wind: W, color: C, extra: E, index: I } = g,
    nv = P.length / 3;
  const par = new Int32Array(nv).fill(-1),
    T = [];
  const f = (i) => {
    while (par[i] !== i) i = par[i] = par[par[i]];
    return i;
  };
  for (let t = 0; t < I.length; t += 3) {
    const v = I[t];
    if (W[v * 4] > -1003.5) continue;
    const z = P[v * 3 + 2];
    if (z < z0 - 1.2 || z > z1 + 1.2) continue;
    T.push(t);
    for (let e = 0; e < 3; e++) if (par[I[t + e]] < 0) par[I[t + e]] = I[t + e];
    const r = f(v);
    par[f(I[t + 1])] = r;
    par[f(I[t + 2])] = r;
  }
  const M = new Map();
  for (const t of T) {
    const r = f(I[t]);
    let c = M.get(r);
    if (!c) M.set(r, (c = []));
    c.push(t);
  }
  const out = [];
  for (const tris of M.values()) {
    const v0 = I[tris[0]],
      tag = W[v0 * 4],
      id = Math.floor(-tag - 4);
    const raw = [U[v0 * 2], U[v0 * 2 + 1], W[v0 * 4 + 1], W[v0 * 4 + 3]],
      cut = raw.map((v) => (v >= 6 ? 1 : 0));
    const la = un(raw[0]) + un(raw[1]),
      lb = un(raw[2]) + un(raw[3]);
    const A = [0, 1, 2, 3].map(() => [0, 0, 0, 0]),
      bx = [0, 0, 0, 0],
      bz = [0, 0, 0, 0],
      seen = new Set();
    let cx = 0,
      cz = 0,
      cnt = 0;
    for (const t of tris)
      for (let e = 0; e < 3; e++) {
        const v = I[t + e];
        if (seen.has(v)) continue;
        seen.add(v);
        const a = un(U[v * 2]) / la,
          b = un(W[v * 4 + 1]) / lb;
        if (N[v * 3 + 1] < 0.9 || Math.min(a, 1 - a) * la < 0.05 || Math.min(b, 1 - b) * lb < 0.05) continue;
        const r = [1, a, b, a * b];
        for (let i = 0; i < 4; i++) {
          for (let j = 0; j < 4; j++) A[i][j] += r[i] * r[j];
          bx[i] += r[i] * P[v * 3];
          bz[i] += r[i] * P[v * 3 + 2];
        }
        cx += P[v * 3];
        cz += P[v * 3 + 2];
        cnt++;
      }
    if (cnt < 6) continue;
    const X = solve(A, bx, 4),
      Z = solve(A, bz, 4),
      at = (a, b) => [X[0] + X[1] * a + X[2] * b + X[3] * a * b, Z[0] + Z[1] * a + Z[2] * b + Z[3] * a * b];
    const q = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)],
      c = bil(q, 0.5, 0.5);
    if (c[1] < z0 || c[1] > z1) continue;
    const nu = Math.max(8, Math.round(la / 0.02)),
      nv2 = Math.max(8, Math.round(lb / 0.02)),
      G = new Float32Array((nu + 1) * (nv2 + 1) * CH),
      has = new Uint8Array((nu + 1) * (nv2 + 1));
    const loc = (v) => inv(q, P[v * 3], P[v * 3 + 2]);
    const L = new Map();
    const lc = (v) => L.get(v) || L.set(v, lc0(v)).get(v),
      lc0 = (v) => {
        const [a, b] = loc(v);
        return [a * nu, b * nv2];
      };
    for (const t of tris) {
      const i0 = I[t],
        i1 = I[t + 1],
        i2 = I[t + 2];
      if (Math.min(N[i0 * 3 + 1], N[i1 * 3 + 1], N[i2 * 3 + 1]) < 0.97) continue;
      const [ax, ay] = lc(i0),
        [bx1, by1] = lc(i1),
        [cx1, cy1] = lc(i2),
        ux = bx1 - ax,
        uy = by1 - ay,
        vx = cx1 - ax,
        vy = cy1 - ay,
        det = ux * vy - vx * uy;
      if (Math.abs(det) < 1e-9) continue;
      for (
        let j = Math.max(0, Math.floor(Math.min(ay, by1, cy1)));
        j <= Math.min(nv2, Math.ceil(Math.max(ay, by1, cy1)));
        j++
      )
        for (
          let i = Math.max(0, Math.floor(Math.min(ax, bx1, cx1)));
          i <= Math.min(nu, Math.ceil(Math.max(ax, bx1, cx1)));
          i++
        ) {
          const px = i - ax,
            py = j - ay,
            u = (px * vy - vx * py) / det,
            w = (ux * py - px * uy) / det;
          if (u < -0.01 || w < -0.01 || u + w > 1.01) continue;
          const k = j * (nu + 1) + i,
            o = k * CH,
            m = (S, s, ch) => S[i0 * s + ch] * (1 - u - w) + S[i1 * s + ch] * u + S[i2 * s + ch] * w;
          has[k] = 1;
          G[o] = m(P, 3, 1);
          for (let ch = 0; ch < 4; ch++) G[o + 1 + ch] = m(C, 4, ch);
          G[o + 5] = -m(W, 4, 2) - 1;
          for (let ch = 0; ch < 3; ch++) G[o + 6 + ch] = m(E, 4, ch);
        }
    }
    const Wd = nu + 1;
    for (let pass = 0; pass < 12; pass++) {
      const add = [];
      for (let j = 0; j <= nv2; j++)
        for (let i = 0; i <= nu; i++) {
          const k = j * Wd + i;
          if (has[k]) continue;
          let n = 0;
          const s = new Float32Array(CH);
          for (const [di, dj] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const a = i + di,
              b = j + dj;
            if (a < 0 || b < 0 || a > nu || b > nv2 || !has[b * Wd + a]) continue;
            n++;
            for (let ch = 0; ch < CH; ch++) s[ch] += G[(b * Wd + a) * CH + ch];
          }
          if (n) {
            for (let ch = 0; ch < CH; ch++) G[k * CH + ch] = s[ch] / n;
            add.push(k);
          }
        }
      if (!add.length) break;
      for (const k of add) has[k] = 1;
    }
    let y = 0,
      wear = 0;
    for (let k = 0; k < has.length; k++) {
      y += G[k * CH];
      wear += G[k * CH + 5];
    }
    out.push({
      id,
      tag,
      age: clamp((-tag - 4.1 - id) / 0.8),
      cut,
      la,
      lb,
      q,
      c,
      tris,
      nu,
      nv: nv2,
      G,
      y: y / has.length,
      wear: wear / has.length,
      rnd: E[v0 * 4 + 3],
    });
  }
  return out.sort((a, b) => a.c[1] - b.c[1] || a.c[0] - b.c[0]);
}
export function sample(f, a, b, ch) {
  const x = clamp(a) * f.nu,
    y = clamp(b) * f.nv,
    i = Math.min(f.nu - 1, x | 0),
    j = Math.min(f.nv - 1, y | 0),
    u = x - i,
    v = y - j,
    W = f.nu + 1,
    o = (j * W + i) * CH + ch,
    G = f.G,
    o2 = o + W * CH;
  return (G[o] * (1 - u) + G[o + CH] * u) * (1 - v) + (G[o2] * (1 - u) + G[o2 + CH] * u) * v;
}
