export const CU = 12,
  CV = 20,
  MID = 6,
  GW_ = CU + 1,
  GH_ = CV + 1,
  NP = GW_ * GH_;
const WM = 0.3;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const ribW = (t) => {
  const base = mix(0.035, 0.125, Math.sqrt(smooth(0.0, 0.12, t))) * mix(1, 0.55, smooth(0.16, 0.45, t));
  const rib = 0.055 * Math.pow(clamp(1 - (t - 0.36) / 0.6), 2.0) + 0.003;
  return mix(base, rib, smooth(0.3, 0.55, t));
};
const bladeW = (t) => {
  const s = clamp((t - 0.3) / 0.7);
  if (s <= 0) return 0;
  const c = 0.6;
  if (s < c) {
    const q = s / c;
    return 0.285 * (0.5 - 0.5 * Math.cos(Math.PI * Math.pow(q, 0.8)));
  }
  const q = (s - c) / (1 - c);
  return 0.285 * Math.pow(Math.max(0, 1 - q * q), 0.42);
};
export const leafW = (t) => {
  const r = ribW(t),
    b = bladeW(t) + r * (1 - smooth(0.4, 0.75, t));
  return Math.min(0.295, Math.max(r, b, 0.004));
};
export const xsOf = (u) => u * 2 - 1;

export const tOf = (v) => 0.003 + 0.994 * v;
export const uvOf = (u, v) => {
  const t = tOf(v);
  return [0.5 + ((xsOf(u) * leafW(t)) / WM) * 0.5, clamp(t, 0.003, 0.997)];
};
const TROW = Float64Array.from({ length: GH_ }, (_, j) => clamp(tOf(j / CV), 0.003, 0.997));
export function findLeaves(M, isLeaf) {
  const { P, N, UV, S, I } = M,
    nt = I.length / 3;
  const par = new Map(),
    f = (i) => {
      let r = i;
      while (par.get(r) !== r) r = par.get(r);
      while (i !== r) {
        const n = par.get(i);
        par.set(i, r);
        i = n;
      }
      return r;
    };
  const tris = [];
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3];
    if (!isLeaf(S[a])) continue;
    tris.push(t);
    for (let e = 0; e < 3; e++) if (!par.has(I[t * 3 + e])) par.set(I[t * 3 + e], I[t * 3 + e]);
    par.set(f(I[t * 3 + 1]), f(a));
    par.set(f(I[t * 3 + 2]), f(a));
  }
  const comp = new Map();
  for (const t of tris) {
    const r = f(I[t * 3]);
    let c = comp.get(r);
    if (!c) comp.set(r, (c = { tris: [], s: S[I[t * 3]], vmax: 0, vmin: 1, umin: 1 }));
    c.tris.push(t);
    for (let e = 0; e < 3; e++) {
      const v = I[t * 3 + e];
      c.vmax = Math.max(c.vmax, UV[v * 2 + 1]);
      c.vmin = Math.min(c.vmin, UV[v * 2 + 1]);
      c.umin = Math.min(c.umin, UV[v * 2]);
    }
  }
  const shells = [...comp.values()].filter((c) => c.vmax > 0.99 && c.vmin < 0.01 && c.umin < 0.1);
  for (const c of shells) sample(M, c);
  const leaves = [];
  for (let i = 0; i + 1 < shells.length; i++) {
    const a = shells[i],
      b = shells[i + 1];
    if (a.s !== b.s) continue;
    let dist = 0,
      sep = 0;
    const n = gridN(a.G);
    for (let j = 2; j < CV; j++) {
      const k = (j * GW_ + MID) * 3,
        dx = a.G[k] - b.G[k],
        dy = a.G[k + 1] - b.G[k + 1],
        dz = a.G[k + 2] - b.G[k + 2];
      dist += Math.hypot(dx, dy, dz);
      sep += dx * n[k] + dy * n[k + 1] + dz * n[k + 2];
    }
    if (dist / (CV - 2) > 0.02) continue;
    const ai = Math.abs(a.side - b.side) > 1e-6 && a.side > 0 !== b.side > 0 ? a.side > 0 : sep > 0;
    leaves.push({ inner: ai ? a : b, outer: ai ? b : a, s: a.s, id: leaves.length });
    i++;
  }
  return leaves;
}

function gpos(u, v) {
  const x = clamp(((u - 0.5) * 2 * WM) / leafW(v), -1, 1),
    s = (x + 1) / 2;
  let j = 0;
  while (j < CV - 1 && TROW[j + 1] < v) j++;
  return [s * CU, j + clamp((v - TROW[j]) / (TROW[j + 1] - TROW[j]))];
}

function sample(M, c) {
  const { P, N, UV, I } = M,
    G = new Float64Array(NP * 3),
    W = new Float64Array(NP),
    src = new Int32Array(NP).fill(-1),
    best = new Float64Array(NP).fill(1e9),
    gp = new Map(),
    tri = new Int32Array(NP * 3).fill(-1),
    bw = new Float32Array(NP * 3),
    bo = new Float64Array(NP).fill(1e9);
  let side = 0;
  for (const t of c.tris) {
    const id = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]];
    const q = id.map((v) => {
      let g = gp.get(v);
      if (!g) gp.set(v, (g = gpos(UV[v * 2], UV[v * 2 + 1])));
      return g;
    });
    const [a, b, d] = q,
      ar = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
    {
      const A = id[0] * 3,
        B = id[1] * 3,
        C = id[2] * 3,
        e1 = [P[B] - P[A], P[B + 1] - P[A + 1], P[B + 2] - P[A + 2]],
        e2 = [P[C] - P[A], P[C + 1] - P[A + 1], P[C + 2] - P[A + 2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      side += Math.sign(ar) * (n[0] * N[A] + n[1] * N[A + 1] + n[2] * N[A + 2]);
    }
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], d[0]) - 0.5)),
      x1 = Math.min(CU, Math.ceil(Math.max(a[0], b[0], d[0]) + 0.5));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], d[1]) - 0.5)),
      y1 = Math.min(CV, Math.ceil(Math.max(a[1], b[1], d[1]) + 0.5));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const k = y * GW_ + x;
        for (let e = 0; e < 3; e++) {
          const dd = (q[e][0] - x) ** 2 + (q[e][1] - y) ** 2;
          if (dd < best[k]) {
            best[k] = dd;
            src[k] = id[e];
          }
        }
        if (Math.abs(ar) < 1e-9) continue;
        let w1 = ((x - a[0]) * (d[1] - a[1]) - (y - a[1]) * (d[0] - a[0])) / ar,
          w2 = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / ar,
          w0 = 1 - w1 - w2;
        const out = Math.max(0, -w0, -w1, -w2);
        if (out > 0.6) continue;
        if (out < bo[k]) {
          bo[k] = out;
          const a0 = Math.max(0, w0),
            a1 = Math.max(0, w1),
            a2 = Math.max(0, w2),
            sm = a0 + a1 + a2;
          tri.set(id, k * 3);
          bw[k * 3] = a0 / sm;
          bw[k * 3 + 1] = a1 / sm;
          bw[k * 3 + 2] = a2 / sm;
        }
        const wt = out < 0.02 ? 1e6 : (1 / (out * out * 1e3 + 1e-3)) * 1e-3;
        if (W[k] >= 1e6) continue;
        if (wt >= 1e6) {
          W[k] = 0;
          G[k * 3] = G[k * 3 + 1] = G[k * 3 + 2] = 0;
        }
        w0 = Math.max(0, w0);
        w1 = Math.max(0, w1);
        w2 = Math.max(0, w2);
        const s = w0 + w1 + w2;
        for (let m = 0; m < 3; m++)
          G[k * 3 + m] += (wt * (P[id[0] * 3 + m] * w0 + P[id[1] * 3 + m] * w1 + P[id[2] * 3 + m] * w2)) / s;
        W[k] += wt;
      }
  }
  for (let k = 0; k < NP; k++) if (W[k] > 0) for (let m = 0; m < 3; m++) G[k * 3 + m] /= W[k];
  for (let it = 0; it < 30; it++) {
    let left = 0;
    for (let k = 0; k < NP; k++) {
      if (W[k] > 0) continue;
      const x = k % GW_,
        y = (k / GW_) | 0;
      let n = 0;
      const acc = [0, 0, 0];
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const X = x + dx,
          Y = y + dy;
        if (X < 0 || Y < 0 || X > CU || Y > CV) continue;
        const o = Y * GW_ + X;
        if (W[o] > 0) {
          n++;
          for (let m = 0; m < 3; m++) acc[m] += G[o * 3 + m];
          if (src[k] < 0) src[k] = src[o];
        }
      }
      if (n) {
        for (let m = 0; m < 3; m++) G[k * 3 + m] = acc[m] / n;
        W[k] = -1;
      } else left++;
    }
    for (let k = 0; k < NP; k++) if (W[k] < 0) W[k] = 1;
    if (!left) break;
  }
  for (let k = 0; k < NP; k++)
    if (tri[k * 3] < 0) {
      let q = k;
      while (q < NP - 1 && src[q] < 0) q++;
      while (q > 0 && src[q] < 0) q--;
      src[k] = src[q];
      tri[k * 3] = tri[k * 3 + 1] = tri[k * 3 + 2] = src[k];
      bw[k * 3] = 1;
    }
  c.G = G;
  c.src = src;
  c.side = side;
  c.tri = tri;
  c.bw = bw;
}

export function gridN(G) {
  const N = new Float64Array(NP * 3);
  for (let j = 0; j <= CV; j++)
    for (let i = 0; i <= CU; i++) {
      const a = (j * GW_ + Math.max(0, i - 1)) * 3,
        b = (j * GW_ + Math.min(CU, i + 1)) * 3,
        c = (Math.max(0, j - 1) * GW_ + i) * 3,
        d = (Math.min(CV, j + 1) * GW_ + i) * 3;
      let ux = G[b] - G[a],
        uy = G[b + 1] - G[a + 1],
        uz = G[b + 2] - G[a + 2];
      if (ux * ux + uy * uy + uz * uz < 4e-6) {
        const jj = j > CV / 2 ? j - 2 : j + 2,
          a2 = jj * GW_ * 3,
          b2 = (jj * GW_ + CU) * 3;
        ux = G[b2] - G[a2];
        uy = G[b2 + 1] - G[a2 + 1];
        uz = G[b2 + 2] - G[a2 + 2];
      }
      const vx = G[d] - G[c],
        vy = G[d + 1] - G[c + 1],
        vz = G[d + 2] - G[c + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx,
        l = Math.hypot(x, y, z) || 1,
        k = (j * GW_ + i) * 3;
      N[k] = x / l;
      N[k + 1] = y / l;
      N[k + 2] = z / l;
    }
  return N;
}

export function shapeLeaf(L) {
  const A = Float64Array.from(L.inner.G),
    B = Float64Array.from(L.outer.G),
    C = new Float64Array(NP * 3);
  for (let k = 0; k < NP * 3; k++) C[k] = (A[k] + B[k]) / 2;
  let len = 0;
  for (let j = 1; j <= CV; j++) {
    const a = ((j - 1) * GW_ + MID) * 3,
      b = a + GW_ * 3;
    len += Math.hypot(C[a] - C[b], C[a + 1] - C[b + 1], C[a + 2] - C[b + 2]);
  }
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let k = 0; k < NP * 3; k++) {
    lo[k % 3] = Math.min(lo[k % 3], A[k], B[k]);
    hi[k % 3] = Math.max(hi[k % 3], A[k], B[k]);
  }
  return Object.assign(L, { len, A, B, C, N: gridN(C), lo, hi });
}
const crw = (t) => {
  const t2 = t * t,
    t3 = t2 * t;
  return [-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1, -1.5 * t3 + 2 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2];
};
export function evalGrid(G, fi, fj, out = [0, 0, 0]) {
  const i = Math.min(CU - 1, Math.max(0, Math.floor(fi))),
    j = Math.min(CV - 1, Math.max(0, Math.floor(fj))),
    wu = crw(fi - i),
    wv = crw(fj - j);
  out[0] = out[1] = out[2] = 0;
  for (let b = 0; b < 4; b++) {
    const jj = j - 1 + b;
    for (let a = 0; a < 4; a++) {
      const ii = i - 1 + a,
        w = wu[a] * wv[b];
      const ci = Math.min(CU, Math.max(0, ii)),
        cj = Math.min(CV, Math.max(0, jj)),
        k = (cj * GW_ + ci) * 3;
      const ei = ii - ci,
        ej = jj - cj;
      if (ei || ej) {
        const k2 = ((cj - ej) * GW_ + (ci - ei)) * 3;
        for (let m = 0; m < 3; m++) out[m] += w * (2 * G[k + m] - G[k2 + m]);
      } else for (let m = 0; m < 3; m++) out[m] += w * G[k + m];
    }
  }
  return out;
}

export function leafLayout(N) {
  const w = CU * N + 1,
    h = CV * N + 1,
    g = w * h,
    nb = 2 * (w - 1) + 2 * (h - 1);
  return { w, h, g, nb, nv: 2 * g + 2 * nb, nt: 4 * (w - 1) * (h - 1) + 2 * nb };
}

export function borderAt(q, w, h) {
  if (q < h - 1) return [0, q];
  q -= h - 1;
  if (q < w - 1) return [q, h - 1];
  q -= w - 1;
  if (q < h - 1) return [w - 1, h - 1 - q];
  q -= h - 1;
  return [w - 1 - q, 0];
}

export function leafMesh(L, N, hAt) {
  const { w, h, g, nb, nv, nt } = leafLayout(N),
    P = new Float32Array(nv * 3),
    Nn = new Float32Array(nv * 3),
    UV = new Float32Array(nv * 2),
    SRC = new Int32Array(nv),
    SG = new Float32Array(nv),
    I = new Uint32Array(nt * 3);
  const a = [0, 0, 0],
    b = [0, 0, 0],
    c = [0, 0, 0],
    d = [0, 0, 0];
  const nrm = (fi, fj) => {
    const e = 0.25;
    evalGrid(L.C, Math.max(0, fi - e), fj, a);
    evalGrid(L.C, Math.min(CU, fi + e), fj, b);
    evalGrid(L.C, fi, Math.max(0, fj - e), c);
    evalGrid(L.C, fi, Math.min(CV, fj + e), d);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]],
      n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
      l = Math.hypot(...n) || 1;
    return n.map((x) => x / l);
  };
  const NN = new Float32Array(g * 3);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        fi = i / N,
        fj = j / N,
        uv = uvOf(i / (w - 1), j / (h - 1)),
        n = nrm(fi, fj),
        z = hAt(uv[0], uv[1]);
      const ck = Math.round(fj) * GW_ + Math.round(fi);
      NN.set(n, k * 3);
      for (let s = 0; s < 2; s++) {
        const o = s * g + k,
          p = evalGrid(s ? L.B : L.A, fi, fj, [0, 0, 0]);
        for (let m = 0; m < 3; m++) {
          P[o * 3 + m] = p[m] - n[m] * z;
          Nn[o * 3 + m] = s ? -n[m] : n[m];
        }
        UV[o * 2] = uv[0];
        UV[o * 2 + 1] = uv[1];
        SRC[o] = (s ? L.outer : L.inner).src[ck];
        SG[o] = s ? 1 : -1;
      }
    }
  let t = 0;
  for (let j = 0; j < h - 1; j++)
    for (let i = 0; i < w - 1; i++) {
      const p = j * w + i;
      I.set([p, p + 1, p + w + 1, p, p + w + 1, p + w], t);
      t += 6;
      const q = p + g;
      I.set([q, q + w + 1, q + 1, q, q + w, q + w + 1], t);
      t += 6;
    }
  for (let q = 0; q < nb; q++) {
    const [i, j] = borderAt(q, w, h),
      k = j * w + i,
      ki = Math.min(w - 2, Math.max(1, i)) + Math.min(h - 2, Math.max(1, j)) * w;
    let o3 = [0, 1, 2].map((m) => P[k * 3 + m] - P[ki * 3 + m]);
    const l = Math.hypot(...o3) || 1;
    o3 = o3.map((x) => x / l);
    for (let s = 0; s < 2; s++) {
      const o = 2 * g + q * 2 + s,
        f = s * g + k;
      for (let m = 0; m < 3; m++) {
        P[o * 3 + m] = P[f * 3 + m];
        Nn[o * 3 + m] = o3[m] * 0.8 + Nn[f * 3 + m] * 0.6;
      }
      UV[o * 2] = UV[ki * 2];
      UV[o * 2 + 1] = UV[ki * 2 + 1];
      SRC[o] = SRC[f];
      SG[o] = 1;
    }
    const r0 = 2 * g + q * 2,
      r1 = 2 * g + ((q + 1) % nb) * 2;
    I.set([r0, r1, r1 + 1, r0, r1 + 1, r0 + 1], t);
    t += 6;
  }
  return { P, N: Nn, UV, SRC, SG, I, nv };
}
