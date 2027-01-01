import { clamp, sat, mix, sstep } from '../../range/rutil.js';
const F32 = (n) => new Float32Array(n);
export function keyOf(C, L, P) {
  const { U, V, N } = C.F,
    dot = (a) => a[0] * L[0] + a[1] * L[1] + a[2] * L[2];
  let u = dot(U),
    v = dot(V),
    n = dot(N);
  const side = C.S.side ?? (u >= 0 ? 1 : -1),
    rake = C.S.rake ?? P.rake;
  u = side * Math.max(Math.abs(u) * (Math.sign(u) === side ? 1 : 0), rake);
  v = clamp(v, -0.1, 0.5) + P.lift;
  n = 1;
  const l = Math.hypot(u, v, n);
  return [u / l, v / l, n / l];
}
export function bake(C, G, M, api, P, mask) {
  const { nu, nv, NN, cell } = C;
  const [a, b, n] = keyOf(C, api.sunDir, P);
  const dl = Math.hypot(a * P.diff, b * P.diff, n),
    da = (a * P.diff) / dl,
    db = (b * P.diff) / dl,
    dn = n / dl;
  const hl = Math.hypot(a, b),
    du = a / hl,
    dv = b / hl,
    rise = (n / hl) * cell;
  const E = F32(NN).fill(1),
    ao = F32(NN).fill(1),
    vis = F32(NN).fill(1),
    sky = F32(NN);
  const steps = [];
  for (let s = 1; s * cell < P.reach * (C.S.scale || 1); s = s * (cell < 0.8 ? 1.4 : 1.3) + 0.6) steps.push(s);
  const so = steps.map((t) => [Math.round(du * t), Math.round(dv * t)]),
    ns = so.length;
  const off = Int32Array.from(so, ([x, y]) => y * nu + x),
    rs = Float32Array.from(steps, (t) => rise * t),
    inv = Float32Array.from(steps, (t) => 1 / (t * cell));
  const sc = C.S.scale || 1;
  const dirs = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1.7],
    [0, -1, 0.5],
    [0.7, 0.7, 1.3],
    [-0.7, 0.7, 1.3],
  ];
  const rad = [1.5, 3.5, 7, 14, 26].map((s) => Math.max(1, Math.round((s * sc) / cell)));
  const ao_o = [],
    ao_i = [];
  let wsum = 0;
  for (const [x, y, w] of dirs) {
    wsum += w;
    for (const s of rad) {
      const ox = Math.round(x * s),
        oy = Math.round(y * s);
      ao_o.push(oy * nu + ox);
      ao_i.push(1 / ((Math.hypot(ox, oy) || 1) * cell));
    }
  }
  const ex = P.exag,
    mx = P.macro - 1,
    i2 = 1 / (2 * cell),
    mb = Math.max(1, Math.round(3 / cell));
  const vy = C.F.V[1],
    ny = C.F.N[1];
  const pad = Math.ceil(Math.max(...steps, ...rad)) + 1;
  const W = nu + 2 * pad,
    Gp = F32(W * (nv + 2 * pad));
  for (let j = -pad; j < nv + pad; j++) {
    const sj = clamp(j, 0, nv - 1) * nu,
      o = (j + pad) * W;
    Gp.fill(G[sj], o, o + pad);
    Gp.set(G.subarray(sj, sj + nu), o + pad);
    Gp.fill(G[sj + nu - 1], o + pad + nu, o + W);
  }
  for (let s = 0; s < ns; s++) off[s] = so[s][1] * W + so[s][0];
  {
    let q = 0;
    for (const [x, y] of dirs) for (const s of rad) ao_o[q++] = Math.round(y * s) * W + Math.round(x * s);
  }
  const half = cell < 0.8;
  const AO = Int32Array.from(ao_o),
    AI = Float32Array.from(ao_i),
    AW = dirs.map((d) => d[2]);
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const k = j * nu + i;
      if (mask && mask[k] <= 0) continue;
      const p = (j + pad) * W + i + pad,
        h0 = Gp[p];
      let m = 1e9;
      for (let s = 0; s < ns; s++) {
        const cl = (h0 + rs[s] - Gp[p + off[s]]) * inv[s];
        if (cl < m) {
          m = cl;
          if (m < -0.08) break;
        }
      }
      const v = sstep(-0.05, 0.07, m + 0.015);
      vis[k] = v;
      let gx = (Gp[p + 1] - Gp[p - 1]) * i2 * ex,
        gy = (Gp[p + W] - Gp[p - W]) * i2 * ex;
      if (M) {
        const l = i >= mb ? k - mb : k,
          r = i < nu - mb ? k + mb : k,
          d = j >= mb ? k - mb * nu : k,
          t = j < nv - mb ? k + mb * nu : k,
          f = mx / (2 * mb * cell);
        gx += clamp((M[r] - M[l]) * f, -1.2, 1.2);
        gy += clamp((M[t] - M[d]) * f, -1, 1);
      }
      const il = 1 / Math.sqrt(gx * gx + gy * gy + 1);
      const nl = (-gx * da - gy * db + dn) * il;
      E[k] =
        ((P.toe ? (nl > 0.3 ? nl + 0.1 : 0.4 * Math.exp((nl - 0.3) / 0.4)) : Math.max(0, nl + 0.1)) / (dn + 0.1)) *
        (P.floor + (1 - P.floor) * v);
      sky[k] = (-gy * vy + ny) * il - ny;
      if (half && (i ^ j) & 1 && i > 0) {
        ao[k] = ao[k - 1];
        continue;
      }
      let acc = 0;
      for (let d = 0, q = 0; d < 6; d++) {
        let mm = 0;
        for (let s = 0; s < 5; s++, q++) {
          const t = (Gp[p + AO[q]] - h0) * AI[q];
          if (t > mm) mm = t;
        }
        acc += AW[d] / (1 + mm * mm);
      }
      ao[k] = acc / wsum;
    }
  return { E, vis, ao, sky, key: [a, b, n] };
}
