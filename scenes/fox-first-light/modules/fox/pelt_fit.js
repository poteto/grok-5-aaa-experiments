import { formParams } from './form.js';
import { clamp, lerp, smoothstep as ss } from '../../engine/math.js';

function smooth(A, C, adj, n, iters, mask) {
  let a = A,
    b = new Float32Array(a.length);
  const { start, list } = adj;
  for (let it = 0; it < iters; it++) {
    for (let v = 0; v < n; v++) {
      const s0 = start[v],
        s1 = start[v + 1],
        k = s1 > s0 ? 0.6 * (mask ? mask[v] : 1) : 0;
      for (let c = 0; c < C; c++) {
        let acc = 0;
        for (let e = s0; e < s1; e++) acc += a[list[e] * C + c];
        b[v * C + c] = k ? a[v * C + c] * (1 - k) + (k * acc) / (s1 - s0) : a[v * C + c];
      }
    }
    [a, b] = [b, a];
  }
  return a;
}

export function fitPelt({ data: D, n, nv, partW, adj, trunk }) {
  let depth = new Float32Array(n),
    w = new Float32Array(n),
    core = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    const o = v * 20,
      L = D[o + 3];
    w[v] = Math.min(1, partW[v * 4] + 0.0) * ss(0.015, 0.03, L);
    if (partW[v * 4] < 0.02) continue;
    const x = D[o],
      y = D[o + 1],
      z = D[o + 2];
    const probe = (px, py, pz) => {
      let t = clamp(-trunk.env(px, py, pz), 0, 0.06);
      for (let i = 0; i < 2; i++)
        t = clamp(t - trunk.env(px + D[o + 4] * t, py + D[o + 5] * t, pz + D[o + 6] * t), 0, 0.06);
      return t;
    };
    const here = probe(x, y, z),
      dn = 0.45 * L;
    const there = probe(x + D[o + 8] * dn, y + D[o + 9] * dn, z + D[o + 10] * dn);
    depth[v] = 0.5 * (here + Math.min(there, here * 1.6 + 0.003));
    core[v] = clamp(trunk.flesh(x, y, z), 0, 0.06);
  }
  depth = smooth(depth, 1, adj, n, 10);
  w = smooth(w, 1, adj, n, 8);
  core = smooth(core, 1, adj, n, 6);
  const out = new Float32Array(nv).fill(-1),
    fill = new Float32Array(nv);
  const off = formParams().noFit;
  let errBefore = 0,
    errAfter = 0,
    cnt = 0;
  for (let v = 0; v < n; v++) {
    fill[v] = core[v] * w[v];
    if (w[v] < 0.02) continue;
    const o = v * 20,
      L0 = D[o + 3],
      tail = D[o + 15] === 4;
    const ratio = tail ? lerp(0.2, 0.42, ss(-0.22, -0.36, D[o])) : 0.17;
    const lo = tail ? 0.045 : 0.04,
      hi = tail ? 0.1 : 0.07;
    const goal = depth[v];
    const L = clamp(lerp(L0, goal / ratio, tail ? 0.25 : 0.4), Math.min(lo, L0), Math.max(hi, L0));
    const Lf = lerp(L0, L, w[v]);
    const gt = tail ? Math.max(goal * 1.0, L0 * ratio * 0.9) : goal;
    if (!off) {
      D[o + 3] = Lf;
      out[v] = lerp(Lf * ratio, gt, w[v]);
    }
    if (w[v] > 0.9) {
      errBefore += Math.abs(L0 * ratio - goal);
      errAfter += Math.abs(Lf * ratio - goal);
      cnt++;
    }
  }
  return {
    depth: out,
    fill,
    fit: {
      meanDepthErrBeforeMm: (1000 * errBefore) / (cnt || 1),
      meanDepthErrLengthOnlyMm: (1000 * errAfter) / (cnt || 1),
      count: cnt,
    },
  };
}

export function relaxFlow(D, n, adj) {
  let F = new Float32Array(n * 3);
  const M = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    for (let c = 0; c < 3; c++) F[v * 3 + c] = D[v * 20 + 8 + c];
    M[v] = ss(0.01, 0.03, D[v * 20 + 3]);
  }
  F = smooth(F, 3, adj, n, 12, M);
  for (let v = 0; v < n; v++) {
    const o = v * 20,
      nx = D[o + 4],
      ny = D[o + 5],
      nz = D[o + 6];
    let x = F[v * 3],
      y = F[v * 3 + 1],
      z = F[v * 3 + 2];
    const d = x * nx + y * ny + z * nz;
    x -= nx * d;
    y -= ny * d;
    z -= nz * d;
    const l = Math.hypot(x, y, z);
    if (l > 0.1) {
      D[o + 8] = x / l;
      D[o + 9] = y / l;
      D[o + 10] = z / l;
    }
  }
}
