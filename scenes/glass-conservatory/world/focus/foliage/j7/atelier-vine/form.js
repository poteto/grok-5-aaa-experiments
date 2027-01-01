import {
  Mesh,
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  rotateAxis,
  anyPerp,
  makeRng,
} from '../../../../gen/kit.js';
import { OUTLINES, POSES } from './specimens.js';
import { tagAt } from './_core.js';
export { add, sub, scale, madd, dot, cross, len, norm, mix3, rotateAxis, anyPerp, makeRng };

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const UP = [0, 1, 0],
  DOWN = [0, -1, 0],
  TAU = Math.PI * 2,
  DEG = Math.PI / 180;
export const CLS = 13 * 32;
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const perp = (v, n) => madd(v, n, -dot(v, n));
export const curve = (K, t) => {
  if (typeof K === 'number') return K;
  if (t <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++)
    if (t <= K[i][0]) {
      const a = K[i - 1],
        b = K[i],
        u = (t - a[0]) / (b[0] - a[0] || 1);
      return a[1] + (b[1] - a[1]) * u * u * (3 - 2 * u);
    }
  return K[K.length - 1][1];
};

export const TAG0 = 1500,
  STEM_TAG = 1900;

export const TILES = [
  ['pothos', 'pothos'],
  ['pothos', 'pothos'],
  ['pothos', 'pothos'],
  ['pothosY', 'pothos'],
  ['philo', 'philo'],
  ['philo', 'philo'],
  ['philo', 'philo'],
  ['cissus', 'twiner'],
  ['cissus', 'twiner'],
  ['arrow', 'twiner'],
  ['arrow', 'twiner'],
  ['passi', 'passi'],
  ['pumila', 'pumila'],
  ['pumila', 'pumila'],
  ['lance', 'strap'],
  ['lance', 'lance'],
];
export const tileFor = (shape, v, surf) => {
  const c = [];
  TILES.forEach((t, i) => {
    if (t[0] === shape && (!surf || t[1] === surf || (surf !== 'strap' && t[1] !== 'strap'))) c.push(i);
  });
  return c.length ? c[v % c.length] : 4;
};
export const tagOfTile = (tile, v = 0) => TAG0 + 20 * tile + (v % 20);

function spline2(P, n, sharp) {
  const m = P.length,
    dense = [];
  for (let i = 0; i < m - 1; i++) {
    const a = P[Math.max(0, i - 1)],
      b = P[i],
      c = P[i + 1],
      d = P[Math.min(m - 1, i + 2)];
    for (let k = 0; k < 8; k++) {
      const u = k / 8;
      dense.push(
        sharp
          ? [mix(b[0], c[0], u), mix(b[1], c[1], u)]
          : [0, 1].map(
              (j) =>
                0.5 *
                (2 * b[j] +
                  (c[j] - a[j]) * u +
                  (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u +
                  (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u),
            ),
      );
    }
  }
  dense.push(P[m - 1]);
  const S = [0];
  for (let i = 1; i < dense.length; i++)
    S.push(S[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const out = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const s = (S[S.length - 1] * i) / n;
    while (j < S.length - 2 && S[j + 1] < s) j++;
    const u = clamp((s - S[j]) / (S[j + 1] - S[j] || 1));
    out.push([mix(dense[j][0], dense[j + 1][0], u), mix(dense[j][1], dense[j + 1][1], u)]);
  }
  return out;
}

function keyPoints(P, n) {
  const keep = new Set([0, P.length - 1]);
  while (keep.size < n + 1) {
    const K = [...keep].sort((a, b) => a - b);
    let best = -1,
      bi = -1;
    for (let k = 0; k < K.length - 1; k++) {
      const a = P[K[k]],
        b = P[K[k + 1]],
        ex = b[0] - a[0],
        ey = b[1] - a[1],
        l = Math.hypot(ex, ey) || 1;
      for (let i = K[k] + 1; i < K[k + 1]; i++) {
        const d = Math.abs((P[i][0] - a[0]) * ey - (P[i][1] - a[1]) * ex) / l + 0.02 * l;
        if (d > best) {
          best = d;
          bi = i;
        }
      }
    }
    if (bi < 0) break;
    keep.add(bi);
  }
  return [...keep].sort((a, b) => a - b).map((i) => P[i]);
}

const LEVELS = [
  [14, 3],
  [11, 2],
  [8, 1],
  [5, 1],
  [3, 1],
];
const tmplCache = new Map();

const extC = {};
export function extent(shape) {
  if (extC[shape]) return extC[shape];
  const O = OUTLINES[shape] || OUTLINES.pothos,
    sk = O.skew || 0;
  const R = spline2(O.R, 48, O.sharp).map((p) => [p[0] * (1 + sk), p[1]]),
    L = O.L ? spline2(O.L, 48, O.sharp) : spline2(O.R, 48, O.sharp).map((p) => [p[0] * (1 - sk), p[1]]);
  let wmax = 0,
    ymin = 0;
  for (const p of [...R, ...L]) {
    wmax = Math.max(wmax, p[0]);
    ymin = Math.min(ymin, p[1]);
  }
  return (extC[shape] = { wmax, ymin, R, L });
}

export function template(shape, pose, lod = 1, flip = 0) {
  const key = shape + pose + lod + flip;
  let T = tmplCache.get(key);
  if (T) return T;
  const O = OUTLINES[shape] || OUTLINES.pothos,
    Q = POSES[pose] || POSES.arch,
    [ns, na] = LEVELS[clamp(lod, 0, 4)];
  const half = (P, k) => {
    const D = spline2(P, 64, O.sharp).map((p) => [p[0] * k, p[1]]);
    if (O.sharp && ns >= 11) {
      const Q = P.map((p) => [p[0] * k, p[1]]);
      return keyPoints(Q, Math.min(Q.length - 1, ns >= 14 ? 26 : 16));
    }
    return ns <= 11 ? keyPoints(D, ns) : spline2(D, ns);
  };
  const sk = O.skew || 0;
  let R = half(O.R, 1 + sk),
    L = half(O.L || O.R, O.L ? 1 : 1 - sk);
  if (R.length !== L.length) {
    const n = Math.max(R.length, L.length) - 1;
    R = spline2(R, n, 1);
    L = spline2(L, n, 1);
  }
  if (flip) [R, L] = [L, R];
  const n = R.length - 1,
    fan = O.fan ?? 0.2;
  const { wmax, ymin } = extent(shape);
  const NS = 24,
    sp = [[0, 0, 0]];
  let ang = 0;
  for (let i = 1; i <= NS; i++) {
    const t = (i - 0.5) / NS;
    ang = curve(Q.bend, t);
    const p = sp[i - 1];
    sp.push([p[0] + Math.cos(ang) / NS, p[1] + Math.sin(ang) / NS, ang]);
  }
  const b0 = curve(Q.bend, 0.12) * 0.6,
    c0 = Math.cos(b0),
    s0 = Math.sin(b0);
  const spine = (y) => {
    if (y <= 0) return [y * c0, y * s0, b0];
    const f = clamp(y) * NS,
      i = Math.min(NS - 1, f | 0),
      u = f - i;
    return [mix(sp[i][0], sp[i + 1][0], u), mix(sp[i][1], sp[i + 1][1], u), curve(Q.bend, y)];
  };
  const fl = flip ? -1 : 1;
  const place = (x, y, a) => {
    const [sy, sz, th] = spine(y),
      t = clamp(y),
      ax = Math.abs(x);
    let h = (Q.cup || 0) * ax * (0.6 + 0.8 * a) * (1 - 0.5 * t);
    h += (Q.lobe || 0) * clamp(-y * 5 + 0.3) * a * 0.6 * (ax + 0.1);
    if (lod < 2) h += (Q.wave || 0) * Math.sin(y * 16 + (x > 0 ? 0 : 2.1)) * a * a;
    const tw = (Q.twist || 0) * fl * t,
      c = Math.cos(tw),
      s = Math.sin(tw);
    const X = x * c - h * s,
      H = x * s + h * c;
    return [X + (Q.side || 0) * fl * t * t, sy - Math.sin(th) * H, sz + Math.cos(th) * H];
  };
  const pos = [],
    uv = [],
    idx = [],
    al = [];
  const V = (x, y, a, u, v) => {
    pos.push(...place(x, y, a));
    uv.push(u, v);
    al.push(clamp(Math.hypot(x, y)));
    return pos.length / 3 - 1;
  };
  const root = R.map((p, i) => {
    const s = i / n,
      q = L[i],
      y = (p[1] + q[1]) / 2;
    if (i === 0) return 0;
    if (i === n) return 1;
    return clamp(Math.max(0, (s - fan) / (1 - fan)) * 0.5 + Math.max(0, y - 0.25 * (1 - y)) * 0.5, 0, 0.97);
  });
  for (let i = 1; i < n; i++) root[i] = Math.max(root[i], root[i - 1]);
  const vOf = (y) => clamp((y - ymin) / (1 - ymin));
  const mid = root.map((y, i) => V(0, y, 0, 0.5, vOf(y)));
  for (let i = 1; i <= n; i++) if (root[i] - root[i - 1] < 1e-4) mid[i] = mid[i - 1];
  for (const [H, sg] of [
    [R, 1],
    [L, -1],
  ]) {
    const G = [];
    for (let i = 0; i <= n; i++) {
      const row = [mid[i]];
      for (let j = 1; j <= na; j++) {
        if (i === 0 || i === n) {
          row.push(mid[i]);
          continue;
        }
        const a = j / na,
          x = H[i][0] * a * sg,
          y = mix(root[i], H[i][1], a);
        row.push(V(x, y, a, 0.5 + sg * fl * 0.5 * Math.min(1, Math.abs(x) / wmax), vOf(y)));
      }
      G.push(row);
    }
    const tri = (a, b, c) => {
      if (a === b || b === c || a === c) return;
      if (sg > 0) idx.push(a, b, c);
      else idx.push(a, c, b);
    };
    for (let i = 0; i < n; i++)
      for (let j = 0; j < na; j++) {
        const a = G[i][j],
          b = G[i][j + 1],
          c = G[i + 1][j + 1],
          d = G[i + 1][j];
        if (a === d) tri(a, b, c);
        else if (i === n - 1) tri(a, b, c);
        else if (i === 0) tri(a, c, d);
        else {
          tri(a, b, c);
          tri(a, c, d);
        }
      }
  }
  const nv = pos.length / 3,
    P = new Float32Array(pos),
    N = new Float32Array(nv * 3);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3,
      b = idx[t + 1] * 3,
      c = idx[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) {
      N[k] += nx;
      N[k + 1] += ny;
      N[k + 2] += nz;
    }
  }
  for (let i = 0; i < nv; i++) {
    const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
    if (l < 1e-9) N[i * 3 + 2] = 1;
    else for (let k = 0; k < 3; k++) N[i * 3 + k] /= l;
  }
  const tip = place(0, 1, 0),
    midp = place(0, 0.5, 0),
    edge = place(wmax, 0.35, 1);
  T = { P, N, uv: new Float32Array(uv), al: new Float32Array(al), I: idx, nv, tip, midp, edge, w: wmax };
  tmplCache.set(key, T);
  return T;
}

export function frameOf(dir, up, roll = 0) {
  const f = norm(dir);
  let x = cross(f, up);
  x = len(x) < 1e-3 ? anyPerp(f) : norm(x);
  if (roll) x = rotateAxis(x, f, roll);
  return [x, f, cross(x, f)];
}

export class Organs {
  constructor() {
    this.stems = [];
    this.leaves = [];
    this.strips = [];
  }
  stem(o) {
    if (o.pts.length > 1) this.stems.push(o);
    return o;
  }
  leaf(o) {
    this.leaves.push(o);
    return o;
  }
  strip(o) {
    this.strips.push(o);
    return o;
  }
  add(o) {
    this.stems.push(...o.stems);
    this.leaves.push(...o.leaves);
    this.strips.push(...o.strips);
    return this;
  }
}
const at = (v, t, i, n) =>
  Array.isArray(v) ? (v.length === n && n !== 2 ? v[i] : mix(v[0], v[v.length - 1], t)) : (v ?? 0);

export const rawWind = (s, ph, f, st) => [s, ph, f, st];

export function expand(O, { wind = rawWind, tagged = true, mesh } = {}) {
  const m = mesh || new Mesh(8192);
  const Y = (age, tag) => (tagged ? tagAt(age, tag) : age);
  for (const S of O.stems) {
    const P = S.pts,
      n = P.length,
      seg = S.seg || 4,
      b = m.n;
    m.ex = [3, Y(0.5, STEM_TAG + (S.kind || 0)), CLS + (S.id || 0) + 0.5, S.tr ?? 0.12];
    let T = norm(sub(P[1], P[0])),
      N = anyPerp(T);
    const ring = seg === 2 ? 2 : seg + 1;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      T = norm(sub(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]));
      let N2 = perp(N, T);
      N = len(N2) < 1e-4 ? anyPerp(T) : norm(N2);
      const B = cross(T, N);
      const r = at(S.r, t, i, n) * (S.nodes && i % S.nodes === 0 ? 1.25 : 1);
      m.col = S.col1 ? mix3(S.col, S.col1, t) : S.col;
      m.ao = at(S.ao ?? 0.8, t, i, n);
      m.wind = wind(at(S.sway ?? 0, t, i, n), S.ph || 0, 0, S.stiff ?? 0.6);
      if (seg === 2) {
        let X = S.face ? cross(T, S.face) : N;
        X = len(X) < 1e-3 ? N : norm(X);
        const F = cross(X, T);
        m.vp(madd(P[i], X, -r), F, 0.3, t);
        m.vp(madd(P[i], X, r), F, 0.7, t);
        continue;
      }
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * TAU + (S.twist || 0) * i,
          c = Math.cos(a),
          s = Math.sin(a),
          d = [N[0] * c + B[0] * s, N[1] * c + B[1] * s, N[2] * c + B[2] * s];
        const q = S.flute ? r * (1 + S.flute * Math.sin((k / seg) * TAU * 3)) : r;
        m.v(P[i][0] + d[0] * q, P[i][1] + d[1] * q, P[i][2] + d[2] * q, d[0], d[1], d[2], k / seg, t);
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < ring - 1; k++) {
        const a = b + i * ring + k;
        m.quad(a, a + 1, a + ring + 1, a + ring);
      }
  }
  for (const L of O.leaves) {
    const T = template(L.shape, L.pose, L.lod ?? 2, L.flip || 0),
      [X, F, Z] = frameOf(L.d, L.u, L.roll || 0),
      s = L.s,
      w = s * (L.wide || 1),
      p = L.p;
    const rnd = clamp(L.rnd ?? 0.5, 0.001, 0.998),
      id = CLS + ((L.id || 0) & 31);
    if (L.from) {
      const a = L.from,
        d = dist(a, p);
      if (d > 0.004) {
        const r = L.pr || clamp(s * 0.018, 0.0012, 0.006),
          k = L.knee ?? 0.25;
        const c = madd(madd(mix3(a, p, 0.5), UP, d * k), F, -d * 0.15);
        m.ex = [3, Y(0.4, STEM_TAG + 1), id + rnd, 0.15];
        m.col = L.pcol || [L.col[0] * 1.3 + 0.01, L.col[1] * 1.15 + 0.01, L.col[2] * 1.1];
        m.ao = (L.ao ?? 0.88) * 0.92;
        m.wind = wind(L.sway || 0, L.ph || 0, 0, 0.5);
        const ns = (L.lod ?? 2) <= 1 ? 3 : 1,
          b = m.n;
        let Xa = cross(sub(p, a), L.u);
        Xa = len(Xa) < 1e-6 ? X : norm(Xa);
        const seg = (L.lod ?? 2) <= 1 ? 3 : 2,
          ring = seg === 2 ? 2 : 3;
        for (let i = 0; i <= ns; i++) {
          const t = i / ns,
            q = mix3(mix3(a, c, t), mix3(c, p, t), t);
          if (seg === 2) {
            m.vp(madd(q, Xa, -r * 1.2), Z, 0.3, t);
            m.vp(madd(q, Xa, r * 1.2), Z, 0.7, t);
          } else
            for (let j = 0; j < 3; j++) {
              const an = (j * TAU) / 3,
                dd = add(scale(Xa, Math.cos(an)), scale(Z, Math.sin(an)));
              m.vp(madd(q, dd, r * (1.2 - 0.4 * t)), dd, j / 2, t);
            }
        }
        for (let i = 0; i < ns; i++)
          for (let j = 0; j < (seg === 2 ? 1 : 3); j++) {
            const a0 = b + i * ring + j,
              a1 = b + i * ring + ((j + 1) % ring);
            m.quad(a0, a1, a1 + ring, a0 + ring);
          }
      }
    }
    m.ex = [(L.mode ?? 1) + clamp(L.dmg || 0, 0, 0.9), Y(L.age ?? 0.4, L.tag ?? TAG0), id + rnd, L.tr ?? 0.65];
    const b = m.n,
      ao = L.ao ?? 0.88,
      c = L.col,
      g = L.grad ?? 0.12,
      fl = L.flut ?? 0.15,
      nb = L.nrm,
      nk = L.nk || 0;
    const w0 = wind(L.sway || 0, L.ph || 0, 0, 0.5),
      w1 = wind((L.sway || 0) + (L.sway1 || 0), L.ph || 0, fl, 0.5);
    const col = [0, 0, 0],
      ww = [0, 0, 0, 0];
    m.col = col;
    m.wind = ww;
    for (let i = 0; i < T.nv; i++) {
      const x = T.P[i * 3] * w,
        y = T.P[i * 3 + 1] * s,
        z = T.P[i * 3 + 2] * s,
        nx = T.N[i * 3],
        ny = T.N[i * 3 + 1],
        nz = T.N[i * 3 + 2],
        a = T.al[i];
      let Nx = X[0] * nx + F[0] * ny + Z[0] * nz,
        Ny = X[1] * nx + F[1] * ny + Z[1] * nz,
        Nz = X[2] * nx + F[2] * ny + Z[2] * nz;
      if (nb) {
        Nx += (nb[0] - Nx) * nk;
        Ny += (nb[1] - Ny) * nk;
        Nz += (nb[2] - Nz) * nk;
        const l = Math.hypot(Nx, Ny, Nz) || 1;
        Nx /= l;
        Ny /= l;
        Nz /= l;
      }
      const k = 1 + g * (a - 0.5);
      col[0] = c[0] * k * (1 + g * 0.5 * (a - 0.5));
      col[1] = c[1] * k;
      col[2] = c[2] * k;
      m.ao = clamp(ao * (0.95 + 0.07 * a));
      for (let j = 0; j < 4; j++) ww[j] = w0[j] + (w1[j] - w0[j]) * a;
      m.v(
        p[0] + X[0] * x + F[0] * y + Z[0] * z,
        p[1] + X[1] * x + F[1] * y + Z[1] * z,
        p[2] + X[2] * x + F[2] * y + Z[2] * z,
        Nx,
        Ny,
        Nz,
        T.uv[i * 2],
        T.uv[i * 2 + 1],
      );
    }
    for (let t = 0; t < T.I.length; t += 3) m.tri(b + T.I[t], b + T.I[t + 1], b + T.I[t + 2]);
  }
  for (const S of O.strips) {
    const P = S.pts,
      n = P.length,
      na = S.na || 2,
      b = m.n,
      i0 = m.ni;
    m.ex = [
      (S.mode ?? 0) + clamp(S.dmg || 0, 0, 0.9),
      Y(S.age ?? 0.4, S.tag ?? TAG0),
      CLS + ((S.id || 0) & 31) + clamp(S.rnd ?? 0.5, 0.001, 0.998),
      S.tr ?? 0.6,
    ];
    let N0 = S.up || UP;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1),
        T = norm(sub(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]));
      let X = cross(T, S.ups ? S.ups[i] : N0);
      X = len(X) < 1e-3 ? anyPerp(T) : norm(X);
      if (S.twist) X = rotateAxis(X, T, S.twist * t + (S.roll || 0));
      else if (S.roll) X = rotateAxis(X, T, S.roll);
      const N = cross(X, T);
      N0 = N;
      const w = S.w[i],
        cup = at(S.cup ?? 0.2, t, i, n);
      m.col = S.col1 ? mix3(S.col, S.col1, S.ct ? S.ct(t) : t) : S.col;
      m.ao = at(S.ao ?? [0.8, 0.95], t, i, n);
      m.wind = wind(at(S.sway ?? 0, t, i, n), S.ph || 0, (S.flut ?? 0.1) * t, 0.6);
      for (let j = 0; j <= na; j++) {
        const a = (j / na) * 2 - 1,
          ww = a < 0 ? (S.wl ? S.wl[i] : w) : w;
        const h =
          cup * Math.abs(a) * w * (0.5 + 0.5 * Math.abs(a)) + (S.wave ? S.wave * Math.sin(t * 30 + a * 2) * a * a : 0);
        m.vp(madd(madd(P[i], X, a * ww), N, h), N, 0.5 + a * 0.5, mix(S.v0 ?? 0, S.v1 ?? 1, t));
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let j = 0; j < na; j++) {
        const a = b + i * (na + 1) + j;
        m.quad(a, a + 1, a + na + 2, a + na + 1);
      }
    m.smooth(b, i0);
  }
  return mesh ? m : m.build();
}
