import { rng, norm, cross, sub, dot, add, mul, vnoise } from '../solver/common.js';

function icosphere(sub_) {
  const t = (1 + Math.sqrt(5)) / 2;
  let V = [
    [-1, t, 0],
    [1, t, 0],
    [-1, -t, 0],
    [1, -t, 0],
    [0, -1, t],
    [0, 1, t],
    [0, -1, -t],
    [0, 1, -t],
    [t, 0, -1],
    [t, 0, 1],
    [-t, 0, -1],
    [-t, 0, 1],
  ].map((v) => norm(v));
  let F = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 3],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];
  for (let s = 0; s < sub_; s++) {
    const m = new Map(),
      N = [],
      mid = (a, b) => {
        const k = Math.min(a, b) * 5000 + Math.max(a, b);
        if (!m.has(k)) {
          m.set(k, V.length);
          V.push(norm(add(V[a], V[b])));
        }
        return m.get(k);
      };
    for (const [a, b, c] of F) {
      const x = mid(a, b),
        y = mid(b, c),
        z = mid(c, a);
      N.push([a, x, z], [b, y, x], [c, z, y], [x, y, z]);
    }
    F = N;
  }
  return { V, F };
}
const ICO = [0, 1, 2].map(icosphere);

export function hullOf(P, count = 14) {
  const out = [],
    seen = new Set(),
    n = P.length / 3;
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count,
      r = Math.sqrt(1 - y * y),
      a = i * 2.39996,
      d = [Math.cos(a) * r, y, Math.sin(a) * r];
    let best = -1e9,
      bi = 0;
    for (let k = 0; k < n; k++) {
      const v = P[k * 3] * d[0] + P[k * 3 + 1] * d[1] + P[k * 3 + 2] * d[2];
      if (v > best) {
        best = v;
        bi = k;
      }
    }
    if (!seen.has(bi)) {
      seen.add(bi);
      out.push(P[bi * 3], P[bi * 3 + 1], P[bi * 3 + 2]);
    }
  }
  return Float32Array.from(out);
}

function shapeFn(kind, seed) {
  const R = rng(seed * 31 + 7),
    o = R() * 50,
    n3 = (d, f) => vnoise(d[0] * f + o + d[1] * f * 0.7, d[2] * f + d[1] * f * 1.3 - o);
  if (kind === 'bomb') {
    const L = [1.25 + 0.3 * R(), 0.7 + 0.15 * R(), 0.8 + 0.1 * R()],
      tw = (R() - 0.5) * 1.2;
    return (d) => {
      const k = 1 + 0.12 * n3(d, 1.8) + 0.06 * n3(d, 5);
      const taper = 1 - 0.45 * d[0] * d[0];
      const a = d[0] * tw,
        y = d[1] * Math.cos(a) - d[2] * Math.sin(a),
        z = d[1] * Math.sin(a) + d[2] * Math.cos(a);
      return [d[0] * L[0] * k, y * L[1] * k * (0.4 + 0.6 * taper), z * L[2] * k * (0.4 + 0.6 * taper)];
    };
  }
  const planes = [],
    np = kind === 'clinker' ? 7 : 9 + Math.floor(R() * 4),
    ax = [1.05, 0.5 + 0.3 * R(), 0.7 + 0.25 * R()];
  for (let i = 0; i < np; i++) {
    const y = 1 - (2 * (i + 0.5)) / np,
      r = Math.sqrt(1 - y * y),
      a = i * 2.4 + R() * 1.2;
    planes.push([
      norm([Math.cos(a) * r + (R() - 0.5) * 0.5, y + (R() - 0.5) * 0.4, Math.sin(a) * r + (R() - 0.5) * 0.5]),
      0.62 + 0.35 * R(),
    ]);
  }
  const bump = kind === 'clinker' ? 0.28 : kind === 'cinder' ? 0.14 : 0.06,
    cap = kind === 'cinder' ? 1.3 : 1.6;
  return (d) => {
    let r = cap;
    for (const [n, off] of planes) {
      const c = dot(d, n);
      if (c > 0.1) r = Math.min(r, off / c);
    }
    r *= 1 + bump * n3(d, 2.3) + bump * 0.5 * n3(d, 5.1);
    if (kind === 'clinker') r *= 1 + 0.25 * Math.abs(n3(d, 3.3));
    return [d[0] * r * ax[0], d[1] * r * ax[1], d[2] * r * ax[2]];
  };
}

function build(kind, seed, level) {
  const fn = shapeFn(kind, seed),
    { V, F } = ICO[level],
    P = V.map(fn);
  const c = mul(P.reduce(add, [0, 0, 0]), 1 / P.length),
    Q = P.map((p) => sub(p, c));
  const FN = F.map(([a, b, d]) => cross(sub(Q[b], Q[a]), sub(Q[d], Q[a]))),
    UN = FN.map((n) => norm(n));
  const adj = Q.map(() => []);
  F.forEach((f, i) => f.forEach((v) => adj[v].push(i)));
  const crease = kind === 'bomb' ? 0.2 : kind === 'stone' ? 0.82 : 0.6,
    out = [];
  F.forEach((f, i) =>
    f.forEach((v) => {
      let n = [0, 0, 0],
        wear = 0;
      for (const j of adj[v]) {
        const k = dot(UN[i], UN[j]);
        if (k > crease) n = add(n, FN[j]);
        wear = Math.max(wear, 1 - k);
      }
      out.push(...Q[v], Math.min(1, wear * 1.5), ...norm(n), 0);
    }),
  );
  return { data: Float32Array.from(out), Q };
}

export function makeShape(kind, seed, lod = [2, 1]) {
  const hi = build(kind, seed, lod[0]),
    lo = build(kind, seed, lod[1]);
  return { hi: hi.data, lo: lo.data, hull: hullOf(hi.Q.flat()) };
}

function expand(m, c, k) {
  const P = m.positions,
    I = m.indices || Uint32Array.from({ length: P.length / 3 }, (_, i) => i);
  const nrm = m.normals?.length === P.length ? m.normals : null,
    at4 = m.attrs?.length === (P.length / 3) * 4 ? m.attrs : null;
  const out = new Float32Array(I.length * 8),
    g = (v) => [(P[v * 3] - c[0]) * k, (P[v * 3 + 1] - c[1]) * k, (P[v * 3 + 2] - c[2]) * k];
  let vol = 0,
    agree = 0;
  for (let i = 0; i + 2 < I.length; i += 3) {
    const a = g(I[i]),
      b = g(I[i + 1]),
      d = g(I[i + 2]),
      fn = norm(cross(sub(b, a), sub(d, a)));
    vol += dot(a, cross(b, d));
    for (let j = 0; j < 3; j++) {
      const v = I[i + j],
        n = nrm ? [nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]] : fn;
      agree += dot(n, fn);
      out.set([j ? (j === 1 ? b : d) : a, at4 ? at4[v * 4] : 0.3, ...n, 0].flat(), (i + j) * 8);
    }
  }
  if (nrm ? agree < 0 : vol < 0)
    for (let i = 0; i + 23 < out.length; i += 24) {
      const t = out.slice(i + 8, i + 16);
      out.copyWithin(i + 8, i + 16, i + 24);
      out.set(t, i + 16);
      if (!nrm) for (let j = 4; j < 21; j += j === 6 ? 6 : 1) out[i + j] *= -1;
    }
  return out;
}

function proxy(S, level, flat) {
  const { V, F } = ICO[level],
    step = Math.max(1, Math.floor(S.length / 3000)) * 3;
  const Q = V.map((d) => {
    let best = -1e9,
      o = 0;
    for (let i = 0; i < S.length; i += step) {
      const v = S[i] * d[0] + S[i + 1] * d[1] + S[i + 2] * d[2];
      if (v > best) {
        best = v;
        o = i;
      }
    }
    return [S[o], S[o + 1], S[o + 2]];
  });
  const out = new Float32Array(F.length * 24);
  let w = 0;
  for (const f of F) {
    const [a, b, c] = f.map((i) => Q[i]),
      n = norm(cross(sub(b, a), sub(c, a)));
    for (const i of f) {
      out.set([...Q[i], 0.3, ...(flat ? n : norm(add(Q[i], [V[i][0] * 0.1, V[i][1] * 0.1, V[i][2] * 0.1]))), 0], w);
      w += 8;
    }
  }
  return out;
}

export function adoptShape(m0) {
  const lods = (Array.isArray(m0.lods) ? m0.lods : [m0]).filter((l) => l?.positions?.length >= 9);
  const cnt = (l) => (l.indices ? l.indices.length : l.positions.length / 3);
  const m = lods.find((l) => cnt(l) <= 9000) || lods[lods.length - 1],
    P = m.positions;
  const lo3 = [1e9, 1e9, 1e9],
    hi3 = [-1e9, -1e9, -1e9];
  for (let i = 0; i < P.length; i++) {
    const c = i % 3;
    if (P[i] < lo3[c]) lo3[c] = P[i];
    if (P[i] > hi3[c]) hi3[c] = P[i];
  }
  const c = lo3.map((v, i) => (v + hi3[i]) / 2),
    ext = Math.max(...hi3.map((v, i) => v - c[i])) || 1,
    k = 1 / ext;
  const S = Float32Array.from(P, (v, i) => (v - c[i % 3]) * k);
  const small = lods[lods.length - 1];
  const hi = cnt(m) <= 9000 ? expand(m, c, k) : proxy(S, 2, true);
  const lo = cnt(small) <= 960 ? (small === m ? hi : expand(small, c, k)) : null;
  return { hi, lo: lo || hi, shadow: lo || proxy(S, 1), adopted: true, hull: hullOf(S), unit: ext * 2 };
}
