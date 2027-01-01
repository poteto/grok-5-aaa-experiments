import { clamp, sat } from './kit.js';
export const NTOP = 8,
  TS = 128;
let ZB, IB;
export function bakeTop(d, n, V, O, ext, fk, B, NC, TW, TH, col, hard = 0) {
  const SS = 2,
    W = TS * SS,
    N = W * W;
  const hist = new Float32Array(128);
  let tot = 0,
    vx = 0,
    vz = 0;
  for (let i = 0; i < n; i += 3) {
    const p = i * 12;
    if (d[p + 8]) continue;
    const y = (d[p + 1] + d[p + 4]) / 2,
      a = (Math.hypot(d[p + 3] - d[p], d[p + 5] - d[p + 2]) + 0.004) * (d[p + 6] + d[p + 7]);
    hist[clamp((y * 128) | 0, 0, 127)] += a;
    tot += a;
    vx += d[p] * d[p];
    vz += d[p + 2] * d[p + 2];
  }
  const zk = clamp(Math.sqrt(vx / (vz || 1)), 1, 1.4);
  const lay = new Uint8Array(128);
  let acc = 0;
  for (let i = 0; i < 128; i++) {
    const h = sat((i / 128 - O.base) / Math.max(0.1, O.top - O.base));
    lay[i] = Math.min(NTOP - 1, (((0.5 * acc) / (tot || 1) + 0.5 * h) * NTOP) | 0);
    acc += hist[i];
  }
  const L_ = (i) => lay[clamp((((d[i * 12 + 1] + d[i * 12 + 4]) / 2) * 128) | 0, 0, 127)];
  const E = new Float32Array(NTOP).fill(0.03);
  for (let i = 0; i < n; i += 3) {
    const p = i * 12;
    if (d[p + 8]) continue;
    const L = L_(i);
    E[L] = Math.max(E[L], Math.abs(d[p + 3]) + 0.006, Math.abs(d[p + 5] * zk) + 0.006);
  }
  for (let L = 0; L < NTOP; L++) E[L] = Math.min(E[L], ext * 1.1);
  const zb = (ZB ||= new Float32Array(N * NTOP)),
    ib = (IB ||= new Int32Array(N * NTOP));
  zb.fill(-1e9);
  ib.fill(-1);
  const ys = new Float64Array(NTOP),
    yw = new Float64Array(NTOP);
  let hs = 777;
  const every = Math.max(1, n / 3500),
    grow = Math.sqrt(every) * 0.9 + 0.1;
  for (let ii = 0; ii < n; ii += every) {
    const i = ii | 0,
      p = i * 12,
      kind = d[p + 8],
      y = (d[p + 1] + d[p + 4]) / 2;
    if (kind && d[p + 2] === 0 && d[p + 5] === 0) continue;
    const L = L_(i),
      off = L * N,
      e = E[L],
      sc = W / (2 * e);
    const x0 = (d[p] + e) * sc,
      z0 = (d[p + 2] * zk + e) * sc,
      x1 = (d[p + 3] + e) * sc,
      z1 = (d[p + 5] * zk + e) * sc;
    const rk = (kind ? 0.8 : fk * (hard ? 0.6 : 0.95) * grow) * sc,
      r0 = d[p + 6] * rk,
      r1 = d[p + 7] * rk;
    const len = Math.sqrt((x1 - x0) * (x1 - x0) + (z1 - z0) * (z1 - z0)),
      steps = Math.max(1, Math.ceil(len / Math.max(2, Math.min(r0, r1) * 2)));
    if (!kind) {
      ys[L] += y * (len + 1);
      yw[L] += len + 1;
    }
    for (let s = 0; s <= steps; s++) {
      const f = s / steps,
        cx = x0 + (x1 - x0) * f,
        cy = z0 + (z1 - z0) * f,
        h = d[p + 1] + (d[p + 4] - d[p + 1]) * f,
        r = r0 + (r1 - r0) * f;
      if (r < 0.75) {
        hs = (Math.imul(hs, 1664525) + 1013904223) >>> 0;
        if ((hs >>> 8) / 16777216 > r * 2.2) continue;
        const X = cx | 0,
          Y = cy | 0;
        if (cx >= 0 && cy >= 0 && X < W && Y < W) {
          const q = off + Y * W + X;
          if (h > zb[q]) {
            zb[q] = h;
            ib[q] = i;
          }
        }
        continue;
      }
      const ya = Math.max(0, Math.ceil(cy - r - 0.5)),
        yb = Math.min(W - 1, Math.floor(cy + r - 0.5));
      for (let Y = ya; Y <= yb; Y++) {
        const ey = Y + 0.5 - cy,
          hw = Math.sqrt(Math.max(0, r * r - ey * ey)),
          xa = Math.max(0, Math.ceil(cx - hw - 0.5)),
          xb = Math.min(W - 1, Math.floor(cx + hw - 0.5));
        for (let q = off + Y * W + xa, qe = off + Y * W + xb; q <= qe; q++)
          if (h > zb[q]) {
            zb[q] = h;
            ib[q] = i;
          }
      }
    }
  }
  const G = 48,
    GE = ext * 1.2,
    cov = new Float32Array(G * G),
    at = (v) => clamp((((v / GE) * 0.5 + 0.5) * G) | 0, 0, G - 1);
  const out = [];
  for (let L = NTOP - 1; L >= 0; L--) {
    if (!yw[L]) continue;
    const ox = (L & 1) * TS,
      oy = (L >> 1) * TS,
      ym = ys[L] / yw[L],
      e = E[L],
      cxm = O.cx(ym),
      add = new Float32Array(G * G),
      up = L / (NTOP - 1);
    for (let y = 1; y < TS - 1; y++)
      for (let x = 1; x < TS - 1; x++) {
        const k0 = L * N + y * 2 * W + x * 2;
        if ((ib[k0] & ib[k0 + 1] & ib[k0 + W] & ib[k0 + W + 1]) < 0) continue;
        const b = ((col * TH + oy + y) * TW + ox + x) * NC;
        let c = 0,
          loc = 0;
        for (let q = 0; q < 4; q++) {
          const k = L * N + (y * 2 + (q >> 1)) * W + x * 2 + (q & 1),
            i = ib[k];
          if (i < 0) continue;
          c++;
          for (let m = 0; m < 5; m++) B[b + 1 + m] += V[i * 5 + m];
          B[b + 6] += zb[k];
          loc += d[i * 12 + 10];
        }
        if (!c) continue;
        B[b] = c / 4;
        for (let m = 1; m < 7; m++) B[b + m] /= c;
        const X = (((x + 0.5) / TS) * 2 - 1) * e,
          Z = (((y + 0.5) / TS) * 2 - 1) * e,
          rad = Math.min(1.2, Math.hypot(X - cxm, Z) / e);
        const rel = clamp((B[b + 6] - ym) / (hard ? 0.015 : 0.035), -1, 1),
          g = at(Z) * G + at(X);
        const sky = Math.exp(-cov[g] * 0.5),
          sunv = Math.exp(-cov[at(Z) * G + at(X - 0.03)] * 0.6);
        const side = -(X - cxm) / e,
          lc = clamp(loc / c, -1, 1);
        const s = sat(
          (0.08 + 0.62 * (0.5 + 0.75 * side) * (0.3 + 0.7 * sunv) + 0.25 * rel + 0.15 * lc + 0.1 * rad) *
            (0.7 + 0.4 * up),
        );
        const tr = (B[b + 1] + B[b + 2]) / 2;
        B[b + 1] = B[b + 2] = hard
          ? sat(0.45 + 0.35 * side + 0.3 * rel + 0.3 * lc + 0.25 * (rad - 0.5) + 0.3 * (sunv - 0.6))
          : sat(0.7 * s + 0.3 * tr);
        B[b + 3] = sat(0.1 + 0.5 * sky + 0.3 * rad + 0.25 * rel + (hard ? 0.25 : 0.1) * lc);
        if (hard) B[b + 4] = sat(0.5 + 0.3 * B[b + 4]);
        B[b + 6] = 0;
        add[g] += (c / 4) * (((e / GE) * G) / TS) ** 2;
      }
    for (let k = 0; k < G * G; k++) cov[k] += add[k] * 1.5;
    out.push({ L, y: ym, e });
  }
  const mean = (a, b) => {
    const m = [0, 0, 0, 0];
    for (let i = a * TW * TH; i < b * TW * TH; i += 11) {
      const c = B[i * NC];
      if (!c) continue;
      m[0] += c;
      for (let k = 1; k < 4; k++) m[k] += B[i * NC + k] * c;
    }
    return m.map((v) => v / (m[0] || 1));
  };
  const ms = mean(col - 1, col),
    mt = mean(col, col + 1),
    ks = clamp((ms[1] + ms[2]) / Math.max(0.05, mt[1] + mt[2]), 0.5, 2),
    ka = clamp(ms[3] / Math.max(0.05, mt[3]), 0.6, 1.6);
  if (hard) {
    const g = Math.log(Math.max(0.05, (ms[1] + ms[2]) / 2)) / Math.log(clamp((mt[1] + mt[2]) / 2, 0.1, 0.9));
    for (let i = col * TW * TH * NC; i < (col + 1) * TW * TH * NC; i += NC)
      if (B[i]) {
        B[i + 1] = B[i + 2] = Math.pow(B[i + 1], g);
        B[i + 3] = sat(B[i + 3] * ka);
      }
    return out;
  }
  for (let i = col * TW * TH * NC; i < (col + 1) * TW * TH * NC; i += NC)
    if (B[i]) {
      B[i + 1] = sat(B[i + 1] * ks);
      B[i + 2] = sat(B[i + 2] * ks);
      B[i + 3] = sat(B[i + 3] * ka);
    }
  return out;
}
