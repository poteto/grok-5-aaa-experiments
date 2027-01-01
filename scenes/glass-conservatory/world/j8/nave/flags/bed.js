import { clamp, mix, ss, rng, vn } from './noise.js';
import { Buf } from './mesh.js';
import { holdD, openAt } from './model.js';

export const gritAt = (x, z, w) => clamp(0.25 + 0.6 * w + 0.5 * (vn(x * 6 + 3, z * 6) - 0.5) - openAt(x, z) * 25);

export function bedTiles(M, G) {
  const tiles = [];
  for (const p of M.pieces) {
    const { ring, OUT, P, f } = p,
      R = ring.length,
      buf = new Buf(2048),
      lv = [[], [], []];
    const fine = f.hero ? 0.005 : 0.008;
    const S = [];
    let acc = 1;
    for (let r = 0; r < R; r++) {
      const k = ring[r] * 3,
        k2 = ring[(r + 1) % R] * 3;
      if (acc >= fine) {
        S.push(r);
        acc = 0;
      }
      acc += Math.hypot(P[k2] - P[k], P[k2 + 2] - P[k + 2]);
    }
    const n = S.length,
      rows = [-0.008, 0, 0.005, 0.011, 0.018, 0.03, 0.05, 0.08];
    const m = rows.length,
      base = buf.n,
      live = new Uint8Array(n);
    const D = new Float32Array(n * 2),
      sm = Math.max(2, Math.round(0.012 / fine));
    for (let i = 0; i < n; i++) {
      let x = 0,
        z = 0;
      for (let t = -sm; t <= sm; t++) {
        const r = S[(i + t + n) % n];
        x += OUT[r * 2];
        z += OUT[r * 2 + 1];
      }
      const l = Math.hypot(x, z) || 1;
      D[i * 2] = x / l;
      D[i * 2 + 1] = z / l;
    }
    const reach = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const k = ring[S[i]] * 3;
      let d = 0.004;
      for (; d < 0.075; d += 0.003) {
        const q = G.idx(P[k] + D[i * 2] * d, P[k + 2] + D[i * 2 + 1] * d);
        if (q < 0) break;
        if (G.SD[q] > 0 && G.ID[q] !== p.i && d > 0.006) break;
      }
      reach[i] = d;
    }
    for (let i = 0; i < n; i++) {
      const k = ring[S[i]] * 3,
        ox = D[i * 2],
        oz = D[i * 2 + 1];
      let rr = 0;
      for (let t = -sm; t <= sm; t++) rr = Math.max(rr, reach[(i + t + n) % n]);
      const q = G.idx(P[k] + ox * (reach[i] + 0.004), P[k + 2] + oz * (reach[i] + 0.004)),
        nb = q >= 0 ? G.ID[q] : -1;
      const other = nb >= 0 && nb !== p.i ? M.pieces[nb] : null;
      const own = !other || f.step < other.f.step || (f.step === other.f.step && p.i < other.i);
      const lim = own ? Math.min(0.08, rr + 0.008) : Math.min(0.08, rr * 0.5 + 0.008);
      live[i] = own ? 2 : 1;
      const w = G.at(G.WR, P[k], P[k + 2]);
      for (let j = 0; j < m; j++) {
        const d = Math.min(rows[j], lim + (j - m) * 0.0002),
          x = P[k] + ox * d,
          z = P[k + 2] + oz * d;
        const sd = d < 0.003 ? -d : Math.max(G.at(G.SD, x, z), -d);
        const y = G.bed(x, z, sd) - (own ? 0 : 0.0005),
          e = 0.003;
        const gx = (G.bed(x + e, z, sd) - G.bed(x - e, z, sd)) / (2 * e),
          gz = (G.bed(x, z + e, sd) - G.bed(x, z - e, sd)) / (2 * e),
          l = Math.hypot(gx, 1, gz);
        const sx = P[k] + ox * Math.max(d, 0.003),
          sz = P[k + 2] + oz * Math.max(d, 0.003);
        const cv = G.at(G.CV, sx, sz),
          sh = G.at(G.SH, sx, sz),
          dp = G.depth(x, z),
          g = gritAt(x, z, w);
        buf.v(x, y, z, -gx / l, 1 / l, -gz / l, x, z, 1, 1, 1, 1, -100, dp, -cv, sh, 0, g, w, ss(0.01, 0.015, dp));
      }
    }
    const A = buf.A.position,
      a = (base + 2) * 3,
      b = (base + m + 2) * 3,
      c = (base + m + 3) * 3;
    const up = (A[b + 2] - A[a + 2]) * (A[c] - A[a]) - (A[b] - A[a]) * (A[c + 2] - A[a + 2]) > 0;
    [1, 2, 4].forEach((s, L) => {
      const cols = [];
      for (let i = 0; i < n; i += s) cols.push(i);
      cols.push(0);
      const rs =
        L === 0
          ? rows.map((_, j) => j)
          : L === 1
            ? rows.map((_, j) => j).filter((j) => j % 2 === 0 || j === m - 1)
            : [0, 2, m >> 1, m - 1];
      for (let i = 0; i < cols.length - 1; i++)
        for (let j = 0; j < rs.length - 1; j++) {
          const a0 = base + cols[i] * m + rs[j],
            b0 = base + cols[i + 1] * m + rs[j],
            c0 = base + cols[i + 1] * m + rs[j + 1],
            d0 = base + cols[i] * m + rs[j + 1];
          if (up) lv[L].push(a0, b0, c0, a0, c0, d0);
          else lv[L].push(a0, c0, b0, a0, d0, c0);
        }
    });
    const I = lv.map((l) => Uint32Array.from(l));
    tiles.push({
      geometry: buf.geo(I[0]),
      levels: [
        { index: I[0], error: 0 },
        { index: I[1], error: 0.0008 },
        { index: I[2], error: 0.002 },
      ],
    });
  }
  {
    const buf = new Buf(1024),
      I = [],
      s = 0.05,
      nx = Math.ceil((G.x1 - G.x0) / s),
      nz = Math.ceil((G.z1 - G.z0) / s),
      id = new Int32Array((nx + 1) * (nz + 1)).fill(-1);
    const V = (i, j) => {
      const k = j * (nx + 1) + i;
      if (id[k] >= 0) return id[k];
      const x = G.x0 + i * s,
        z = G.z0 + j * s,
        w = M.lane(x, z);
      return (id[k] = buf.v(
        x,
        G.level(x, z) - 0.024,
        z,
        0,
        1,
        0,
        x,
        z,
        1,
        1,
        1,
        1,
        -100,
        0.02,
        -0.8,
        0.8,
        0,
        gritAt(x, z, w),
        w,
        1,
      ));
    };
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        let near = false;
        for (const [a, b] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
          [0.5, 0.5],
        ]) {
          const q = G.idx(G.x0 + (i + a) * s, G.z0 + (j + b) * s);
          if (q >= 0 && G.MINE[q] * G.c < 0.04) near = true;
        }
        if (!near) continue;
        const a = V(i, j),
          b = V(i + 1, j),
          c = V(i + 1, j + 1),
          d = V(i, j + 1);
        I.push(a, c, b, a, d, c);
      }
    tiles.push({ geometry: buf.geo(Uint32Array.from(I)), levels: [{ index: Uint32Array.from(I), error: 0 }] });
  }
  return tiles;
}

function shape(seed, seg, rings) {
  const R = rng(seed * 977 + 5),
    kind = seed % 3,
    P = [],
    I = [];
  const cuts = [];
  for (let i = 0; i < (kind === 1 ? 7 : kind === 0 ? 2 : 4); i++) {
    const a = R() * 6.283,
      y = R.r(-0.3, 1),
      l = Math.hypot(1, y);
    cuts.push([Math.cos(a) / l, y / l, Math.sin(a) / l, R.r(0.55, 0.8)]);
  }
  const sq = kind === 1 ? R.r(0.3, 0.42) : R.r(0.55, 0.8),
    el = R.r(0.65, 1),
    ph = R() * 50;
  for (let j = 0; j <= rings; j++) {
    const th = (j / rings) * 2.1;
    for (let i = 0; i < (j ? seg : 1); i++) {
      const a = ((i + (j & 1) * 0.5) / seg) * 6.2832;
      let x = Math.sin(th) * Math.cos(a),
        y = Math.cos(th),
        z = Math.sin(th) * Math.sin(a);
      let r = 1 + (kind === 2 ? 0.3 : 0.12) * (vn(x * 2 + ph, z * 2 + y * 1.7) - 0.5);
      for (const c of cuts) {
        const d = x * c[0] + y * c[1] + z * c[2];
        if (d * r > c[3]) r = kind === 1 ? c[3] / d : mix(r, c[3] / d, 0.6);
      }
      P.push(x * r, y * r * sq, z * r * el);
    }
  }
  const at = (j, i) => (j === 0 ? 0 : 1 + (j - 1) * seg + (i % seg));
  for (let i = 0; i < seg; i++) I.push(0, at(1, i + 1), at(1, i));
  for (let j = 1; j < rings; j++)
    for (let i = 0; i < seg; i++) {
      const a = at(j, i),
        b = at(j, i + 1),
        c = at(j + 1, i + 1),
        d = at(j + 1, i);
      I.push(a, b, c, a, c, d);
    }
  const N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3],
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    for (const q of [a, b, c]) {
      N[q] += nx;
      N[q + 1] += ny;
      N[q + 2] += nz;
    }
  }
  for (let q = 0; q < N.length; q += 3) {
    const l = Math.hypot(N[q], N[q + 1], N[q + 2]) || 1;
    N[q] /= l;
    N[q + 1] /= l;
    N[q + 2] /= l;
  }
  return { P, N, I, kind };
}
const TINT = [
  [0.2, 0.18, 0.15],
  [0.17, 0.155, 0.13],
  [0.075, 0.058, 0.042],
  [0.12, 0.11, 0.1],
  [0.24, 0.2, 0.15],
  [0.1, 0.08, 0.06],
];

export function pebbleTiles(M, G) {
  const fine = [],
    low = [];
  for (let s = 0; s < 12; s++) {
    fine.push(shape(s * 3 + 1, 6, 2));
    low.push(shape(s * 3 + 1, 5, 2));
  }
  const R = rng(4711),
    buf = new Buf(4096),
    lv = [[], []];
  let count = 0;
  const sites = [];
  for (const f of M.flags) {
    for (const c of f.D.corners || []) sites.push([c[0], c[1], c[2] * 0.8, 4]);
  }
  for (const [sx, sz, rad, n] of sites) {
    let got = 0;
    for (let t = 0; t < n * 30 && got < n; t++) {
      const x = sx + R.g() * rad * 0.6,
        z = sz + R.g() * rad * 0.6,
        k = G.idx(x, z);
      if (k < 0 || G.SD[k] > -0.006 || G.MINE[k] * G.c > 0.06 || holdD(x, z) < 0.12) continue;
      const u = R(),
        r = Math.min(0.002 + 0.006 * u * u, -G.SD[k] + 0.003);
      if (r < 0.0018) continue;
      got++;
      const s = (R() * 12) | 0,
        y = G.bed(x, z, G.SD[k]) - r * 0.1,
        an = R() * 6.283,
        ca = Math.cos(an),
        sa = Math.sin(an),
        tx = R.g() * 0.15,
        tz = R.g() * 0.15;
      const T = TINT[s % 6],
        v = R.r(0.7, 1.1),
        cv = G.CV[k],
        sh = G.SH[k];
      [fine[s], low[s]].forEach((S, L) => {
        const b0 = buf.n;
        for (let q = 0; q < S.P.length; q += 3) {
          const px = S.P[q] * ca - S.P[q + 2] * sa,
            pz = S.P[q] * sa + S.P[q + 2] * ca,
            py = S.P[q + 1] + px * tx + pz * tz;
          let nx = S.N[q] * ca - S.N[q + 2] * sa - tx * S.N[q + 1],
            nz = S.N[q] * sa + S.N[q + 2] * ca - tz * S.N[q + 1],
            ny = S.N[q + 1];
          const l = Math.hypot(nx, ny, nz),
            h = clamp(S.P[q + 1] * 1.4 + 0.3);
          buf.v(
            x + px * r,
            y + py * r,
            z + pz * r,
            nx / l,
            ny / l,
            nz / l,
            x + px * r,
            z + pz * r,
            T[0] * v,
            T[1] * v,
            T[2] * v,
            1,
            -100,
            0,
            -clamp(cv * (1 - 0.3 * h) + (1 - h) * 0.3),
            sh * (1 - 0.3 * h),
            1,
            h,
            0,
            0,
          );
        }
        for (const i of S.I) lv[L].push(b0 + i);
      });
      count++;
    }
  }
  const I = lv.map((l) => Uint32Array.from(l));
  const tiles = count
    ? [
        {
          geometry: buf.geo(I[0]),
          levels: [
            { index: I[0], error: 0 },
            { index: I[1], error: 0.0007 },
            { index: new Uint32Array(0), error: 0.003 },
          ],
        },
      ]
    : [];
  return { tiles, count };
}
