export const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a, b, t) => a + (b - a) * t;
export const gs = (x, c, w) => {
  const d = (x - c) / w;
  return Math.exp(-d * d);
};
export const hyp = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z);
export const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
export const paleOf = (r, g, b) => {
  const mx = Math.max(r, g, b, 1e-4),
    s = (mx - Math.min(r, g, b)) / mx;
  return ss(0.25, 0.6, lum(r, g, b)) * (1 - ss(0.3, 0.65, s));
};
export function ihash(x) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}
export const hash = (x) => ihash(x | 0) / 4294967296;
export const h3 = (x, y, z, s = 0) =>
  ihash(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ Math.imul(s + 1, 2654435761));

const NT = new Float32Array(4096);
for (let i = 0; i < 4096; i++) NT[i] = hash(i * 977 + 5) * 2 - 1;
export function vn(x, y, z, s = 0) {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    iz = Math.floor(z);
  let u = x - ix,
    v = y - iy,
    w = z - iz;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = (ix * 1 + iy * 57 + iz * 113 + s * 389) & 4095;
  const g0 = NT[a],
    g1 = NT[(a + 1) & 4095],
    g2 = NT[(a + 57) & 4095],
    g3 = NT[(a + 58) & 4095],
    g4 = NT[(a + 113) & 4095],
    g5 = NT[(a + 114) & 4095],
    g6 = NT[(a + 170) & 4095],
    g7 = NT[(a + 171) & 4095];
  const p = g0 + (g1 - g0) * u,
    q = g2 + (g3 - g2) * u,
    r = g4 + (g5 - g4) * u,
    t = g6 + (g7 - g6) * u;
  const m = p + (q - p) * v,
    n = r + (t - r) * v;
  return m + (n - m) * w;
}

export function cell(x, y, z, s, out) {
  const ix = Math.floor(x - 0.5),
    iy = Math.floor(y - 0.5),
    iz = Math.floor(z - 0.5);
  let d1 = 9,
    d2 = 9;
  for (let c = 0; c < 8; c++) {
    const cx = ix + (c & 1),
      cy = iy + ((c >> 1) & 1),
      cz = iz + (c >> 2),
      h = h3(cx, cy, cz, s);
    const dx = cx + 0.1 + (0.8 * (h & 1023)) / 1023 - x,
      dy = cy + 0.1 + (0.8 * ((h >> 10) & 1023)) / 1023 - y,
      dz = cz + 0.1 + (0.8 * ((h >> 20) & 1023)) / 1023 - z;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < d1) {
      d2 = d1;
      d1 = d;
      out.id = h;
      out.dx = dx;
      out.dy = dy;
      out.dz = dz;
    } else if (d < d2) d2 = d;
  }
  out.edge = Math.sqrt(d2) - Math.sqrt(d1);
  out.d = Math.sqrt(d1);
  return out;
}

export function context(spec) {
  const m = spec.mesh,
    C = spec.coat,
    B = spec.bones,
    n = m.count || m.pos.length / 3,
    I = m.index,
    P = m.pos,
    N = m.nrm;
  const BI = {};
  B.forEach((b, i) => (BI[b.name] = i));
  const nc = C.count,
    K = C.k;
  const dom = new Uint8Array(n);
  for (let v = 0; v < n; v++) {
    let bw = -1;
    for (let j = 0; j < 4; j++)
      if (m.boneW[4 * v + j] > bw) {
        bw = m.boneW[4 * v + j];
        dom[v] = m.boneIdx[4 * v + j];
      }
  }
  const weight = (re) => {
    const on = B.map((b) => (re.test(b.name) ? 1 : 0)),
      o = new Float32Array(n);
    for (let v = 0; v < n; v++) for (let j = 0; j < 4; j++) o[v] += on[m.boneIdx[4 * v + j]] * m.boneW[4 * v + j];
    return o;
  };
  const sv = new Uint32Array(nc),
    len = new Float32Array(nc);
  for (let s = 0; s < nc; s++) {
    sv[s] = I[3 * C.tri[s]];
    let L = 0;
    const o = 3 * K * s;
    for (let i = 1; i < K; i++) {
      const q = o + 3 * i;
      L += hyp(C.pos[q] - C.pos[q - 3], C.pos[q + 1] - C.pos[q - 2], C.pos[q + 2] - C.pos[q - 1]);
    }
    len[s] = L;
  }
  const at = (A, s, c = 1, k = 0) => {
    const t = 3 * C.tri[s],
      b1 = C.bary[2 * s],
      b2 = C.bary[2 * s + 1];
    return A[c * I[t] + k] * (1 - b1 - b2) + A[c * I[t + 1] + k] * b1 + A[c * I[t + 2] + k] * b2;
  };
  const par = new Int32Array(n);
  for (let i = 0; i < n; i++) par[i] = i;
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = find(I[t]);
    par[find(I[t + 1])] = a;
    par[find(I[t + 2])] = a;
  }
  const size = new Int32Array(n);
  let body = 0;
  for (let i = 0; i < n; i++) {
    const r = (par[i] = find(i));
    if (++size[r] > size[body]) body = r;
  }
  const part = new Uint8Array(n),
    kindOf = new Map();
  for (let i = 0; i < n; i++) {
    const r = par[i];
    if (r === body) continue;
    let k = kindOf.get(r);
    if (k === undefined) {
      const id = Math.round(m.mat[4 * i]),
        nm = B[dom[i]].name;
      k = /^ear/.test(nm)
        ? 5
        : id === 3 || /^eye/.test(nm)
          ? 1
          : id === 1
            ? 3
            : (spec.eyes || []).some(
                  (e) =>
                    hyp(P[3 * i] - e.center[0], P[3 * i + 1] - e.center[1], P[3 * i + 2] - e.center[2]) <
                    e.radius * 2.2,
                )
              ? 2
              : 4;
      kindOf.set(r, k);
    }
    part[i] = k;
  }
  return { spec, m, C, B, BI, n, I, P, N, nc, K, dom, weight, sv, len, at, part };
}

function geoN(P, I, n, D) {
  const A = new Float32Array(3 * n);
  for (let t = 0; t < I.length; t += 3) {
    const a = 3 * I[t],
      b = 3 * I[t + 1],
      c = 3 * I[t + 2];
    let ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    if (D) {
      ux += D[b] - D[a];
      uy += D[b + 1] - D[a + 1];
      uz += D[b + 2] - D[a + 2];
      vx += D[c] - D[a];
      vy += D[c + 1] - D[a + 1];
      vz += D[c + 2] - D[a + 2];
    }
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    A[a] += x;
    A[a + 1] += y;
    A[a + 2] += z;
    A[b] += x;
    A[b + 1] += y;
    A[b + 2] += z;
    A[c] += x;
    A[c + 1] += y;
    A[c + 2] += z;
  }
  return A;
}

export function layer(X, name) {
  const { n, nc, K } = X;
  return {
    name,
    D: new Float32Array(3 * n),
    dN: null,
    dB: null,
    mG: null,
    sD: new Float32Array(3 * K * nc),
    sN: new Float32Array(3 * nc),
    sG: null,
    sA: null,
    sW: null,
    eyes: null,
  };
}

export function followNormals(X, L, k = 1) {
  const { n, P, N, I, nc } = X;
  const G0 = (X.G0 ||= geoN(P, I, n, null)),
    G1 = geoN(P, I, n, L.D),
    dN = (L.dN ||= new Float32Array(3 * n));
  for (let v = 0; v < n; v++) {
    const o = 3 * v;
    if (G0[o] === G1[o] && G0[o + 1] === G1[o + 1] && G0[o + 2] === G1[o + 2]) continue;
    const l0 = hyp(G0[o], G0[o + 1], G0[o + 2]),
      l1 = hyp(G1[o], G1[o + 1], G1[o + 2]);
    if (l0 < 1e-14 || l1 < 1e-14) continue;
    const sg = (G0[o] * N[o] + G0[o + 1] * N[o + 1] + G0[o + 2] * N[o + 2] < 0 ? -1 : 1) * k;
    for (let c = 0; c < 3; c++) dN[o + c] += sg * (G1[o + c] / l1 - G0[o + c] / l0);
  }
  for (let s = 0; s < nc; s++) {
    const v = 3 * X.sv[s];
    if (dN[v] || dN[v + 1] || dN[v + 2]) for (let c = 0; c < 3; c++) L.sN[3 * s + c] += X.at(dN, s, 3, c);
  }
}

export function compact(X, L, inv) {
  const { n, nc, K } = X,
    S = 3 * K,
    out = { name: L.name, eyes: L.eyes, marks: L.marks || null };
  const vi = [];
  for (let v = 0; v < n; v++) {
    const o = 3 * v;
    let on = Math.abs(L.D[o]) + Math.abs(L.D[o + 1]) + Math.abs(L.D[o + 2]) > 2e-5;
    if (!on && L.dN) on = Math.abs(L.dN[o]) + Math.abs(L.dN[o + 1]) + Math.abs(L.dN[o + 2]) > 0.004;
    if (!on && L.dB) on = L.dB[o] !== 0 || L.dB[o + 1] !== 0 || L.dB[o + 2] !== 0;
    if (!on && L.mG) on = L.mG[o] !== 1 || L.mG[o + 1] !== 1 || L.mG[o + 2] !== 1;
    if (on) vi.push(v);
  }
  const pick = (A, idx, c) => {
    if (!A) return null;
    const o = new Float32Array(idx.length * c);
    for (let j = 0; j < idx.length; j++) {
      const b = idx[j] * c;
      for (let q = 0; q < c; q++) o[j * c + q] = A[b + q];
    }
    return o;
  };
  out.vi = Uint32Array.from(vi);
  out.D = pick(L.D, vi, 3);
  out.dN = pick(L.dN, vi, 3);
  out.dB = pick(L.dB, vi, 3);
  out.mG = pick(L.mG, vi, 3);
  const si = new Uint32Array(nc);
  let cnt = 0,
    anyD = false,
    anyN = false;
  const D_ = L.sD,
    N_ = L.sN;
  for (let s = 0; s < nc; s++) {
    const e = S * s + S - 3;
    let on = false;
    if (Math.abs(D_[e]) + Math.abs(D_[e + 1]) + Math.abs(D_[e + 2]) > 5e-5) on = anyD = true;
    if (Math.abs(N_[3 * s]) + Math.abs(N_[3 * s + 1]) + Math.abs(N_[3 * s + 2]) > 0.01) on = anyN = true;
    if (!on && L.sW && L.sW[s] !== 1) on = true;
    if (on) si[cnt++] = s;
  }
  const sj = si.subarray(0, cnt);
  out.si = sj.map((s) => inv[s]);
  out.sD = null;
  out.sE = null;
  if (anyD) {
    out.sD = new Float32Array(3 * cnt);
    out.sE = new Float32Array(cnt);
    for (let j = 0; j < cnt; j++) {
      const o = S * sj[j],
        e = o + S - 3,
        m = o + 6;
      const x = D_[e],
        y = D_[e + 1],
        z = D_[e + 2],
        l2 = x * x + y * y + z * z;
      out.sD[3 * j] = x;
      out.sD[3 * j + 1] = y;
      out.sD[3 * j + 2] = z;
      out.sE[j] = l2 > 1e-12 ? cl((D_[m] * x + D_[m + 1] * y + D_[m + 2] * z) / l2, 0.05, 0.95) : 0.5;
    }
  }
  out.sN = anyN ? pick(L.sN, sj, 3) : null;
  out.sW = pick(L.sW, sj, 1);
  return out;
}
export const ones = (n) => new Float32Array(n).fill(1);
