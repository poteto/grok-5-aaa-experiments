import { LAYOUT as L, workAt } from '../../teams/geometry/share.js';
import { MAT, clamp, mix, ss, n2, n3, attr, poly, cubeHull, clip } from './quay-kit.js';

const G = L.geo || { X: [0.8809, 0.3194, -0.3492], N: [-0.2469, 0.9397, 0.2366], Z: [0.4037, -0.1223, 0.9067] };
const clearOfStair = (x, z, r) => workAt(x, z).d + 0.9 - r;

export function fragment(g, R, x, z, top, lo, rx, rz, tilt = 0.3) {
  let H = cubeHull(1);
  const yaw = R.r(-0.35, 0.35) * (0.5 + tilt * 2),
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  const lean = R.g() * tilt,
    lean2 = R.g() * tilt,
    sy = Math.max(0.15, (top - lo) / 2),
    yc = top - sy;
  const cuts = rx > 0.7 ? 8 : 4;
  for (let i = 0; i < cuts; i++) H = clip(H, [R.g(), R.r(-0.2, 1), R.g()], i < 3 ? R.r(0.75, 1.05) : R.r(1.0, 1.35));
  const X = (p) => {
    const a = p[0] * c - p[2] * s,
      b = p[0] * s + p[2] * c,
      u = a * rx,
      w = b * rz,
      v = p[1] * sy + u * lean + w * lean2;
    return [
      x + G.X[0] * u + G.N[0] * v + G.Z[0] * w,
      yc + G.X[1] * u + G.N[1] * v + G.Z[1] * w,
      z + G.X[2] * u + G.N[2] * v + G.Z[2] * w,
    ];
  };
  for (const f of H) {
    if (f.n[1] < -0.9) continue;
    const P = f.pts.map(X);
    let m = [0, 0, 0];
    for (const p of P) {
      m[0] += p[0] / P.length;
      m[1] += p[1] / P.length;
      m[2] += p[2] / P.length;
    }
    attr(g, MAT.ROCK, 0.5, f.n[1] > 0.6 ? 0.4 : 0.25, 0, mix(0.8, 1, clamp((m[1] - lo) / (top - lo + 1e-3) + 0.3)));
    poly(g, P, [m[0] - x, m[1] - yc, m[2] - z]);
  }
}

function bedded(x, y, z, k) {
  const off = (G.N[0] * x + G.N[2] * z) / G.N[1],
    w = 0.9 + 0.9 * clamp(0.5 + n2(x * 0.15 + 4, z * 0.15)),
    q = (y + off) / w;
  const i = Math.floor(q),
    f = q - i;
  return mix(y, (i + ss(0.55, 0.85, f)) * w - off, k);
}

function skin(g, R, ni, nj, cell, y) {
  const V = [];
  for (let i = 0; i <= ni; i++)
    for (let j = 0; j <= nj; j++) {
      const edge = i === 0 || j === 0 || i === ni || j === nj,
        [x, z] = cell(i + (edge ? 0 : R.r(-0.3, 0.3)), j + (edge ? 0 : R.r(-0.3, 0.3)));
      const [h, g0] = y(x, z, i, j);
      const on = !edge || (j === 0 && i > 0 && i < ni);
      V.push({ p: [x, on && h > g0 + 0.03 ? h : g0 - 0.25, z], on: on && h > g0 + 0.03 });
    }
  const at = (i, j) => V[i * (nj + 1) + j];
  for (let i = 0; i < ni; i++)
    for (let j = 0; j < nj; j++) {
      const a = at(i, j),
        b = at(i + 1, j),
        c = at(i + 1, j + 1),
        d = at(i, j + 1);
      if (!(a.on || b.on || c.on || d.on)) continue;
      attr(g, MAT.ROCK, 0.5, 0.3, 0.05, 0.9);
      if ((i + j) & 1) {
        poly(g, [a.p, b.p, c.p], [0, 1, 0]);
        poly(g, [a.p, c.p, d.p], [0, 1, 0]);
      } else {
        poly(g, [a.p, b.p, d.p], [0, 1, 0]);
        poly(g, [b.p, c.p, d.p], [0, 1, 0]);
      }
    }
}

export function wedge(C, R, line, len, o = {}) {
  const rock = C.rock,
    g = C.g,
    deck = o.deck ?? 6.5,
    Wd = o.width ?? 3.2,
    run = o.run ?? 5.5;
  const rk = (u, d) => rock(...line(u, d, 4));
  let u0 = -1;
  for (let u = 0; u < len - 1; u += 0.25) {
    if (rk(u, 0.8) > deck - 2.2) u0 = u;
    else if (u0 >= 0 && rk(u, 0.8) < deck - 3.2) break;
  }
  if (u0 < 0 || u0 > len - 1.5) return null;
  const H0 = Math.min(deck + 0.4, Math.max(rk(u0 - 0.8, 0.8), deck - 1.0)),
    k = o.k ?? 0;
  const crest = (u) =>
    H0 + 0.1 - ((H0 + 4) * Math.max(0, u - u0 + 0.4)) / run - (u < u0 - 1.5 ? (u0 - 1.5 - u) * 1.2 : 0);
  const fill = (u, d, x, z) =>
    crest(u) - (d * d) / (Wd * 0.9) - d * 0.35 + 0.7 * n2(x * 0.35 + k, z * 0.35) + 0.2 * n3(x * 1.3, 1, z * 1.3);
  const a = Math.max(0, u0 - 2.5),
    b = Math.min(len, u0 + run + 0.5),
    st = C.lodStep ?? 0.42;
  const ni = Math.ceil((b - a) / st),
    nj = Math.ceil((Wd * 1.6) / st);
  const U = (i) => mix(a, b, i / ni),
    D = (j) => mix(-0.5, Wd * 1.7, j / nj);
  skin(
    g,
    R,
    ni,
    nj,
    (i, j) => line(U(i), D(j), 4),
    (x, z, i, j) => {
      const g0 = rock(x, z);
      return [bedded(x, fill(U(i), Math.max(0, D(j)), x, z), z, 0.75), j === 0 ? g0 - 3 : g0];
    },
  );
  const n = Math.round((o.count ?? 16) * (C.dens ?? 1));
  for (let i = 0; i < n; i++) {
    const big = i < 4,
      f = big ? R.r(0.15, 0.6) : R.r(-0.2, 0.8),
      u = u0 + f * run,
      d = big ? R.r(0.7, 2.2) : R.r(0.3, Wd * 1.05);
    const [x, z] = line(Math.min(u, len - 0.5), d, 4),
      g0 = rock(x, z),
      h = bedded(x, fill(u, d, x, z), z, 0.75);
    const r = big ? R.r(0.9, 1.5) : mix(0.25, 0.75, R() ** 2);
    const base = Math.max(h, g0);
    if (base < -2 || base > deck + 0.8) continue;
    const top = Math.min(deck + 0.5, base + r * (big ? 0.8 : 0.5));
    const lo = Math.min(top - r * 1.2, Math.max(g0, top - 6) - 0.8);
    fragment(g, R, x, z, top, lo, r * R.r(1.1, 1.6), r * R.r(0.75, 1.1), big ? 0.25 : 0.4);
  }
  return crest;
}

export function drift(C, R, line, len, deckAt, o = {}) {
  const rock = C.rock,
    g = C.g,
    k = o.k ?? 0,
    reach = o.reach ?? 0.9;
  const ns = Math.max(2, Math.ceil(len / 0.5)),
    C0 = [],
    A0 = [];
  for (let i = 0; i <= ns; i++) {
    const u = (len * i) / ns;
    let c = null;
    for (let d = -1.5; d <= (o.out ?? 3); d += 0.2) {
      const [x, z] = line(u, d);
      if (rock(x, z) > deckAt(x, z) + 0.05) {
        c = d;
        break;
      }
    }
    C0.push(c);
  }
  for (let i = 0; i <= ns; i++) {
    const u = (len * i) / ns,
      [x, z] = line(u, C0[i] ?? 0);
    const nz = clamp(0.75 + 1.3 * n2(u * 0.28 + k, 3.3)),
      ends = ss(0, 1.5, u) * ss(len, len - 1.5, u);
    A0.push(
      C0[i] === null
        ? 0
        : nz * ends * ss(1.7, 3.2, clearOfStair(...line(u, 0), 0)) * ss(1.7, 3.2, clearOfStair(x, z, 0)),
    );
  }
  const smp = (A, u, dflt) => {
    const t = clamp(u / len) * ns,
      i = Math.min(ns - 1, Math.floor(t)),
      p = A[i] ?? A[i + 1] ?? dflt,
      q = A[i + 1] ?? p;
    return mix(p, q, t - i);
  };
  const fillAt = (u, d, x, z) => {
    const c = smp(C0, u, 1),
      a = smp(A0, u, 0),
      dk = deckAt(x, z),
      r = reach * (0.3 + a);
    const up = 1.1 * a + 0.1;
    return dk - 0.12 + (up + 0.1) * clamp((d - (c - r)) / (r + 0.6)) - (a < 0.12 ? 1 : 0);
  };
  const st = (C.lodStep ?? 0.42) * 0.8,
    ni = Math.ceil(len / st),
    nj = 7;
  const U = (i) => (len * i) / ni,
    D = (i, j) => smp(C0, U(i), 1) + mix(-1.5, 1.3, j / nj);
  skin(
    g,
    R,
    ni,
    nj,
    (i, j) => line(U(i), D(i, j)),
    (x, z, i, j) => {
      const dk = deckAt(x, z),
        r0 = rock(x, z),
        gr = j === 0 ? dk : Math.max(r0, dk - 0.05);
      return [fillAt(U(i), D(i, j), x, z) + 0.12 * n2(x * 1.7, z * 1.7), gr];
    },
  );
  const n = Math.round(len * 1.5 * (C.dens ?? 1));
  let placed = 0;
  for (let i = 0; i < n * 2 && placed < n; i++) {
    const u = R() * len,
      a = smp(A0, u, 0);
    if (a < 0.3 || R() > a * 1.2) continue;
    const big = R() < 0.18,
      r = big ? R.r(0.55, 0.9) : mix(0.15, 0.45, R() ** 1.6);
    const c = smp(C0, u, 1),
      d = c + (big ? R.r(0.1, 0.7) : R.r(-reach * a - 0.5, 0.4)),
      [x, z] = line(u, d);
    if (clearOfStair(x, z, r) < 1.6) continue;
    const base = Math.max(deckAt(x, z), rock(x, z), fillAt(u, d, x, z) - 0.05),
      h = r * R.r(0.55, 0.9);
    fragment(
      g,
      R,
      x,
      z,
      base + h,
      base - Math.max(0.6, h) - (d > 0.3 ? 1 : 0),
      r * R.r(1.1, 1.7),
      r * R.r(0.6, 1.0),
      big ? 0.15 : 0.45,
    );
    placed++;
  }
}
