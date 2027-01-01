import { add, mul, mad, cross, norm, mix, mix3, clamp, sstep, perp, qRot, qConj, TAU, UP } from './util.js';

export function localGround(F, org, field = F.sub) {
  const inv = qConj(org.rot),
    s = org.scale || 1;
  const X = qRot(org.rot, [1, 0, 0]),
    Y = qRot(org.rot, [0, 1, 0]),
    Z = qRot(org.rot, [0, 0, 1]);
  const q = [0, 0, 0];
  const sdf = (p) => {
    for (let a = 0; a < 3; a++) q[a] = org.pos[a] + (X[a] * p[0] + Y[a] * p[1] + Z[a] * p[2]) * s;
    return field(q) / s;
  };
  const grad = (p, e = 0.03) =>
    norm([
      sdf([p[0] + e, p[1], p[2]]) - sdf([p[0] - e, p[1], p[2]]),
      sdf([p[0], p[1] + e, p[2]]) - sdf([p[0], p[1] - e, p[2]]),
      sdf([p[0], p[1], p[2] + e]) - sdf([p[0], p[1], p[2] - e]),
    ]);
  const offset = (p, n, lim) => {
    let t = 0;
    for (let i = 0; i < 5; i++) {
      const d = sdf(mad(p, n, t));
      if (Math.abs(d) < 0.0015) break;
      t = clamp(t - d, -lim, lim);
    }
    return t;
  };
  const project = (p, n, lim) => mad(p, n, offset(p, n, lim));
  return { sdf, grad, offset, project, toLocal: (d) => qRot(inv, d) };
}

export function holdfast(mb, G, o) {
  const { c, n, r } = o;
  const up = o.up || UP;
  const spread = o.spread || 1.8,
    h = o.h || r * 1.5;
  const sides = o.sides || 12;
  const x = perp(n),
    z = cross(n, x);
  const ux = norm(mad(x, up, -(x[0] * up[0] + x[1] * up[1] + x[2] * up[2]))),
    uz = cross(up, ux);
  const ph = (o.seed || 0) * TAU;
  const K = o.lite ? 3 : 6;
  const dirs = [],
    udirs = [],
    rad = [];
  let off = [];
  for (let j = 0; j < sides; j++) {
    const a = (j / sides) * TAU,
      ca = Math.cos(a),
      sa = Math.sin(a);
    dirs.push(add(mul(x, ca), mul(z, sa)));
    udirs.push(add(mul(ux, ca), mul(uz, sa)));
    rad.push(r * spread * (1 + 0.12 * Math.sin(a * 3 + ph) + 0.06 * Math.sin(a * 5 + ph * 2.3)));
    off.push(G.offset(mad(c, dirs[j], rad[j]), n, r * 1.2));
  }
  for (let it = 0; it < 3; it++)
    off = off.map((v, j) => 0.5 * v + 0.25 * (off[(j + 1) % sides] + off[(j + sides - 1) % sides]));
  const v0 = mb.count,
    i0 = mb.idx.length;
  const sk = { node: o.node };
  const ao0 = o.ao ?? 0.6;
  for (let i = 0; i <= K; i++) {
    const t = i / K;
    const fl = Math.pow(t, 2.2);
    const hh = i === K ? -(r * 0.5 + 0.005) : h * (1 - t / (1 - 0.5 / K)) ** 1.3;
    const bend = sstep(0.2, 1, t);
    for (let j = 0; j < sides; j++) {
      const rr = mix(r * 0.8, rad[j], fl);
      const onStem = mad(mad(c, up, hh), udirs[j], rr);
      const onRock = mad(mad(c, dirs[j], rr), n, hh + off[j] * Math.min(rr / rad[j], 1));
      const d = norm(mix3(udirs[j], dirs[j], bend));
      mb.v(mix3(onStem, onRock, bend), norm(mix3(d, n, 0.1 + 0.6 * t)), sk, {
        along: (o.along ?? 0) * (o.ramp ? 1 - t : 1),
        ao: ao0 * mix(1, 0.7, t),
        var: 0.5,
        radMM: o.radMM ?? 8,
        mat: o.mat,
        uv: [j / sides, t],
      });
    }
  }
  for (let i = 0; i < K; i++)
    for (let j = 0; j < sides; j++) {
      const a = v0 + i * sides + j,
        b = v0 + i * sides + ((j + 1) % sides);
      mb.quad(a, a + sides, b + sides, b);
    }
  mb.fixWinding(i0);
  mb.smoothNormals(v0, i0);
}

export function contactAO(G, reach, depth = 0.45) {
  const N = 6,
    half = reach * 1.6,
    st = (2 * half) / (N - 1),
    D = new Float32Array(N * N * N);
  for (let k = 0; k < N; k++)
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) D[(k * N + j) * N + i] = G.sdf([i * st - half, j * st - half, k * st - half]);
  const f = (x, y, z) => {
    const fx = (x + half) / st,
      fy = (y + half) / st,
      fz = (z + half) / st;
    if (fx < 0 || fy < 0 || fz < 0 || fx >= N - 1 || fy >= N - 1 || fz >= N - 1) return 1;
    const i = fx | 0,
      j = fy | 0,
      k = fz | 0,
      u = fx - i,
      v = fy - j,
      w = fz - k,
      b = (k * N + j) * N + i,
      S = N * N;
    const l0 = mix(mix(D[b], D[b + 1], u), mix(D[b + N], D[b + N + 1], u), v);
    const l1 = mix(mix(D[b + S], D[b + S + 1], u), mix(D[b + S + N], D[b + S + N + 1], u), v);
    return mix(depth, 1, sstep(-0.1 * reach, reach, mix(l0, l1, w)));
  };
  f.lim = half;
  return f;
}
