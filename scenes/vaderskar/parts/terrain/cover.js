import { sat, clamp, mix, ss, rng, boxBlur } from './util.js';

function table(n, seed, base, oct, gain = 0.55, ridge = false) {
  const R = rng(seed),
    T = new Float32Array(n * n);
  let amp = 1,
    tot = 0;
  for (let o = 0, c = base; o < oct && c <= n; o++, c *= 2) {
    const L = new Float32Array(c * c);
    for (let i = 0; i < c * c; i++) L[i] = R() * 2 - 1;
    const s = c / n;
    for (let j = 0; j < n; j++) {
      const fy = j * s,
        y0 = fy | 0,
        y1 = (y0 + 1) % c;
      let v = fy - y0;
      v = v * v * (3 - 2 * v);
      for (let i = 0; i < n; i++) {
        const fx = i * s,
          x0 = fx | 0,
          x1 = (x0 + 1) % c;
        let u = fx - x0;
        u = u * u * (3 - 2 * u);
        const a = L[y0 * c + x0],
          b = L[y0 * c + x1],
          d = L[y1 * c + x0],
          e = L[y1 * c + x1];
        let q = a + (b - a) * u;
        q += (d + (e - d) * u - q) * v;
        if (ridge) q = 0.35 - Math.abs(q) * 1.6;
        T[j * n + i] += q * amp;
      }
    }
    tot += amp;
    amp *= gain;
  }
  let m = 0,
    s2 = 0;
  for (let i = 0; i < n * n; i++) m += T[i];
  m /= n * n;
  for (let i = 0; i < n * n; i++) {
    T[i] -= m;
    s2 += T[i] * T[i];
  }
  const k = 1 / Math.sqrt(s2 / (n * n));
  for (let i = 0; i < n * n; i++) T[i] *= k;
  const M = n - 1;
  return (x, y) => {
    x += 65536;
    y += 65536;
    const i = x | 0,
      j = y | 0,
      u = x - i,
      v = y - j,
      a = i & M,
      b = (i + 1) & M,
      r0 = (j & M) * n,
      r1 = ((j + 1) & M) * n;
    const p = T[r0 + a] + (T[r0 + b] - T[r0 + a]) * u,
      q = T[r1 + a] + (T[r1 + b] - T[r1 + a]) * u;
    return p + (q - p) * v;
  };
}

let TABLES = null;
export function coverTables() {
  if (!TABLES)
    TABLES = {
      broad: table(512, 101, 4, 5, 0.55),
      fine: table(512, 202, 16, 4, 0.55),
      ridge: table(512, 303, 8, 5, 0.6, true),
      zone: table(256, 404, 4, 4, 0.5),
    };
  return TABLES;
}

export function coverField(x0, z0, size, n, base, grain, opt = {}) {
  const t = size / n,
    N2 = n * n,
    R = rng(opt.seed || 77),
    TB = coverTables();
  const rr = (a, b) => a + (b - a) * R(),
    gs = () => (R() + R() + R() + R() - 2) * 1.7;
  const CV = new Float32Array(N2),
    SEAM = new Float32Array(N2),
    LICH = new Float32Array(N2);
  const NT = new Float32Array(4096);
  for (let i = 0; i < 4096; i++) NT[i] = R() * 2 - 1;
  const n1 = (x) => {
    x += 8192;
    const i = x | 0,
      f = x - i,
      a = NT[i & 4095];
    return a + (NT[(i + 1) & 4095] - a) * f;
  };
  let cnt = 0;
  for (let k = 0; k < N2; k++) if (base[k] > -1.5) cnt++;
  const root = new Int32Array(cnt);
  cnt = 0;
  for (let k = 0; k < N2; k++) if (base[k] > -1.5) root[cnt++] = k;
  const AX = new Float64Array(n);
  for (let i = 0; i < n; i++) AX[i] = i * t;
  const sh = (n & (n - 1)) === 0 ? 31 - Math.clz32(n) : 0,
    lo1 = n - 1;
  const X = sh ? (k) => AX[k & lo1] : (k) => AX[k % n],
    Z = sh ? (k) => AX[k >>> sh] : (k) => AX[(k / n) | 0];
  const spare = new Int32Array(cnt);
  const sets = [
    [grain, 2.1],
    [grain + 1.35, 0.9],
    [grain + 0.65, 0.45],
    [grain - 0.8, 0.35],
  ];
  const U = new Float32Array(N2),
    Sx = new Float32Array(N2);
  const minW = Math.max(1.1, t * 4);
  const split = (Ls, val, lich, turn, depth) => {
    const m = Ls.length;
    if (!m) return;
    const sz = Math.sqrt(m) * t,
      st = Math.max(1, m >> 7);
    let bs = -1,
      A0 = 0,
      lo = 0,
      hi = 0,
      si = 0;
    for (let s = 0; s < 4; s++) {
      const a = sets[s][0] + turn + gs() * 0.16,
        nx = -Math.sin(a),
        nz = Math.cos(a);
      let l = 1e9,
        h = -1e9;
      for (let q = 0; q < m; q += st) {
        const k = Ls[q],
          u = X(k) * nx + Z(k) * nz;
        if (u < l) l = u;
        if (u > h) h = u;
      }
      const sc = sets[s][1] * (h - l) * (0.5 + R());
      if (sc > bs) {
        bs = sc;
        A0 = a;
        lo = l;
        hi = h;
        si = s;
      }
    }
    const span = hi - lo;
    if (m < 24 || span < minW * 2 || sz < 2.2 * Math.exp(gs() * 0.7) + t * 3) {
      let cx = 0,
        cz = 0,
        c = 0;
      for (let q = 0; q < m; q += st) {
        cx += X(Ls[q]);
        cz += Z(Ls[q]);
        c++;
      }
      cx /= c;
      cz /= c;
      const a = R() * 6.283,
        g = rr(0.2, 1.0) / Math.max(sz, 1),
        gx = Math.cos(a) * g,
        gz = Math.sin(a) * g;
      for (let q = 0; q < m; q++) {
        const k = Ls[q];
        CV[k] += val + (X(k) - cx) * gx + (Z(k) - cz) * gz;
        LICH[k] = lich;
      }
      return;
    }
    const dx = Math.cos(A0),
      dz = Math.sin(A0),
      nx = -dz,
      nz = dx;
    const c = lo + span * rr(0.25, 0.75),
      ph = R() * 3000;
    let smin = 1e9,
      smax = -1e9;
    for (let q = 0; q < m; q += st) {
      const k = Ls[q],
        s = X(k) * dx + Z(k) * dz;
      if (s < smin) smin = s;
      if (s > smax) smax = s;
    }
    const clen = Math.max(smax - smin, t),
      wob = Math.min(span * 0.14, 3),
      wl = Math.min(span * 0.6 + 3, 14);
    const LA = Ls,
      LB = spare;
    let na = 0,
      nb = 0;
    const seamOn = sz < 60 && R() < (si === 0 ? 0.75 : 0.5);
    const sA = rr(-0.4, 0.6),
      sB = sA + rr(0.4, 1.3);
    const sw = clamp(sz * rr(0.06, 0.2), 0.25, 3.5),
      sd = rr(0.5, 1.3) * clamp(0.5 + sz / 12, 0.5, 1.3);
    const asym = rr(0.4, 2.2),
      reach = sw * 3 * Math.max(asym, 1 / asym);
    for (let q = 0; q < m; q++) {
      const k = Ls[q],
        x = X(k),
        z = Z(k),
        s = x * dx + z * dz;
      const u = x * nx + z * nz - c - wob * n1(s / wl + ph) - 0.25 * Math.min(1, wob) * n1(s / 2.3 + ph + 900);
      if (u < 0) LA[na++] = k;
      else LB[nb++] = k;
      if (seamOn) {
        const ad = u < 0 ? -u * asym : u / asym;
        if (ad < reach) {
          const f = (s - smin) / clen;
          const e = sat(Math.min((f - sA) / 0.3, (sB - f) / 0.3));
          if (e > 0) {
            const w = sw * e * (0.55 + 0.6 * sat(0.5 + 0.8 * n1(s / (sw * 3 + 1.5) + ph + 1700))) + 1e-3;
            const r = ad / w;
            CV[k] -= sd * e * (r < 1 ? 1.2 - 0.5 * r : 0.7 * Math.exp(-(r - 1) * 1.3));
            const core = (1 - ss(0.1, 0.6, r)) * e * sat(sd);
            if (core > SEAM[k]) SEAM[k] = core;
          }
        }
      }
    }
    for (let q = 0; q < nb; q++) Ls[na + q] = LB[q];
    if (!na || !nb) {
      for (let q = 0; q < m; q++) {
        CV[Ls[q]] += val;
        LICH[Ls[q]] = lich;
      }
      return;
    }
    const inc = clamp(sz / 14, 0.35, 1) * (sz > 50 ? 0.15 : 0.4);
    const li = sz > 6 ? 0.5 : 0.15;
    split(LA.subarray(0, na), val + gs() * inc, lich + gs() * li, turn + gs() * (sz > 30 ? 0.12 : 0.05), depth + 1);
    split(Ls.subarray(na, m), val + gs() * inc, lich + gs() * li, turn + gs() * (sz > 30 ? 0.12 : 0.05), depth + 1);
  };
  split(root, 0, 0, 0, 0);
  const CVs = boxBlur(CV, n, Math.max(1, 0.5 / t), 1);
  const ca = Math.cos(grain),
    sa = Math.sin(grain);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (base[k] <= -1.5) continue;
      const x = x0 + (i + 0.5) * t,
        z = z0 + (j + 0.5) * t,
        u = x * ca + z * sa,
        v = -x * sa + z * ca;
      const broad = TB.broad(u * 3.2, v * 6.5);
      const streak = TB.ridge(u * 4.0 + 100, v * 11);
      const rag = TB.fine(u * 9 + 37, v * 14 + 11);
      CV[k] = mix(CV[k], CVs[k], 0.7) * 0.9 + broad * 0.5 + streak * 0.2 + rag * 0.24;
    }
  const W = new Float32Array(N2);
  for (let k = 0; k < N2; k++) W[k] = base[k] > -1.5 ? 1 : 0;
  const lo = boxBlur(CV, n, 14 / t, 2),
    wl = boxBlur(W, n, 14 / t, 2);
  for (let k = 0; k < N2; k++) if (W[k]) CV[k] -= (0.8 * lo[k]) / Math.max(wl[k], 0.05);
  return { CV, SEAM, LICH, x0, z0, n, cell: t };
}
