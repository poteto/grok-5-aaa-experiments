//
//
import { clamp, mix, ss, rng, norm, cross } from './util.js';
import { fragment, fracture, rest } from './stone.js';

//
function bake(r, F, roll, tilt, rich) {
  const S = rest(r, F, 1, 0, 0, () => 0, { roll, tilt: [r.g() * tilt, r.g() * tilt], sink: 0 });
  const parts = rich > 1 ? fracture(r, S.F, rich) : [S.F];
  const V = [],
    Fc = []; //
  for (const part of parts)
    for (const f of part) {
      const n = f.n,
        P = f.P;
      if (n[1] < -0.75) continue;
      let top = -1e9;
      for (const q of P) top = Math.max(top, q[1]);
      if (top < 0.08) continue;
      Fc.push(V.length / 3, P.length, n[0], n[1], n[2], f.tag, r.range(0.9, 1.1));
      for (const q of P) V.push(q[0], q[1], q[2]);
    }
  return { V: Float32Array.from(V), F: Float32Array.from(Fc), h: S.top - S.bot };
}

//
export function unpackKit(kit) {
  const o = {};
  for (const k in kit)
    o[k] = kit[k].map((t) => ({
      h: t.h,
      mesh: true,
      tall: k === 'hero' ? 0.85 : 0,
      V: Float32Array.from(t.v, (x) => x / 16000),
      N: Float32Array.from(t.n, (x) => x / 127),
      A: Float32Array.from(t.a, (x) => (x / 255) * 1.3),
      I: t.i,
    }));
  return o;
}
//
export function blockKit(seed = 5, baked = null) {
  const r = rng(seed),
    K = { small: [], mid: [], big: [], flat: [], hero: [] },
    kinds = ['block', 'wedge', 'slab', 'block', 'wedge', 'block'];
  const base = Array.from({ length: 24 }, (_, i) => fragment(r, kinds[i % 6], 0.4, i < 12 ? 0 : 1));
  for (let i = 0; i < 36; i++) K.small.push(bake(r, base[i % 12], 0.35, 0.3, 0));
  for (let i = 0; i < 24; i++) K.flat.push(bake(r, fragment(r, i % 3 ? 'slab' : 'block', 0.4, 1), 0.05, 0.12, 0));
  for (let i = 0; i < 48; i++) K.mid.push(bake(r, base[12 + (i % 12)], 0.35, 0.3, 0));
  K.chip = K.mid;
  if (baked && baked.hero && baked.hero.length) Object.assign(K, unpackKit(baked));
  else {
    for (let i = 0; i < 28; i++) K.big.push(bake(r, fragment(r, kinds[i % 6], 0.4, 2), 0.3, 0.22, 2 + (i % 2)));
    K.hero = K.big;
  }
  return K;
}

const tmp = new Float32Array(3 * 4096),
  map = new Int32Array(65536);
//
//
export function lay(G, r, T, x, y, z, R, yaw, gx, gz, col, old, k, occ, sink = 0.3) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    V = T.V,
    F = T.F,
    nv = V.length / 3;
  //
  const up = norm([-gx, 1, -gz]),
    ax = norm([up[1], -up[0], 0]),
    az = cross(ax, up);
  const Q = T.vary,
    sx = R * r.range(0.92, 1.08) * (Q ? Q[0] : 1),
    sy = R * (T.tall || r.range(0.95, 1.2)) * (Q ? Q[1] : 1),
    sz = R * r.range(0.92, 1.08) * (Q ? Q[2] : 1);
  if (T.mesh) {
    const L = G.L,
      B0 = G.bent0,
      H = T.h,
      cut = H * (sink - 0.1),
      span = 1 / (H * (1 - sink)),
      N = T.N,
      A = T.A,
      I = T.I,
      deep = T.deep ?? 0.3;
    G.u = r() * 7;
    G.w = r() * 7;
    for (let i = 0; i < nv; i++) {
      const hy = V[i * 3 + 1];
      if (hy < cut - 0.25) {
        map[i] = -1;
        continue;
      }
      const a = V[i * 3] * sx,
        b = hy * sy,
        d = V[i * 3 + 2] * sz,
        p = a * c - d * s,
        q = a * s + d * c;
      const X = x + ax[0] * p + up[0] * b + az[0] * q,
        Y = y + ax[1] * p + up[1] * b + az[1] * q,
        Z = z + ax[2] * p + up[2] * b + az[2] * q;
      const na = N[i * 3] / sx,
        nb = N[i * 3 + 1] / sy,
        nd = N[i * 3 + 2] / sz,
        np = na * c - nd * s,
        nq = na * s + nd * c;
      let nx = ax[0] * np + up[0] * nb + az[0] * nq,
        ny = ax[1] * np + up[1] * nb + az[1] * nq,
        nz = ax[2] * np + up[2] * nb + az[2] * nq;
      const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      nx *= l;
      ny *= l;
      nz *= l;
      const w = Math.min(ss(0.0, 0.6, (hy - H * sink) * span), occ ? occ(X, Y, Z) : 1),
        ao = A[i * 2];
      const kk = k * A[i * 2 + 1] * ao * mix(0.55, 1.0, ss(-0.2, 0.9, ny)) * (1 + 0.4 * (nx * L[0] + nz * L[2]));
      G.bn[0] = B0[0] * 0.2 + nx * 0.8;
      G.bn[1] = B0[1] * 0.2 + ny * 0.8;
      G.bn[2] = B0[2] * 0.2 + nz * 0.8;
      G.cav = mix(0.5, 1, w) * clamp(ao + 0.1, 0.4, 1);
      map[i] = G.v(X, Y, Z, nx, ny, nz, col, kk * mix(deep, 1, w), mix(0.6, 1, w), 1);
    }
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t],
        b = I[t + 1],
        d = I[t + 2];
      if (V[a * 3 + 1] < cut && V[b * 3 + 1] < cut && V[d * 3 + 1] < cut) continue;
      if (map[a] < 0 || map[b] < 0 || map[d] < 0) continue;
      G.t(map[a], map[b], map[d]);
    }
    G.cav = -1;
    return;
  }
  for (let i = 0; i < nv; i++) {
    const a = V[i * 3] * sx,
      b = V[i * 3 + 1] * sy,
      d = V[i * 3 + 2] * sz,
      p = a * c - d * s,
      q = a * s + d * c;
    tmp[i * 3] = x + ax[0] * p + up[0] * b + az[0] * q;
    tmp[i * 3 + 1] = y + ax[1] * p + up[1] * b + az[1] * q;
    tmp[i * 3 + 2] = z + ax[2] * p + up[2] * b + az[2] * q;
  }
  const L = G.L,
    B0 = G.bent0,
    H = T.h,
    cut = H * (sink - 0.12),
    span = 1 / (H * (1 - sink));
  G.u = r() * 7;
  G.w = r() * 7;
  for (let f = 0; f < F.length; f += 7) {
    const o = F[f],
      m = F[f + 1];
    let hi = -1e9;
    for (let i = o; i < o + m; i++) if (V[i * 3 + 1] > hi) hi = V[i * 3 + 1];
    if (hi < cut) continue;
    const a = F[f + 2] / sx,
      b = F[f + 3] / sy,
      d = F[f + 4] / sz,
      p = a * c - d * s,
      q = a * s + d * c;
    let nx = ax[0] * p + up[0] * b + az[0] * q,
      ny = ax[1] * p + up[1] * b + az[1] * q,
      nz = ax[2] * p + up[2] * b + az[2] * q;
    const l = 1 / (Math.hypot(nx, ny, nz) || 1);
    nx *= l;
    ny *= l;
    nz *= l;
    const tag = F[f + 5],
      cc = tag === 0 ? old : col;
    const kk =
      k * F[f + 6] * (tag === 3 ? 0.35 : mix(0.6, 1.05, ss(-0.2, 0.9, ny)) * (1 + 0.22 * (nx * L[0] + nz * L[2])));
    G.bn[0] = B0[0] * 0.2 + nx * 0.8;
    G.bn[1] = B0[1] * 0.2 + ny * 0.8;
    G.bn[2] = B0[2] * 0.2 + nz * 0.8;
    const v0 = G.n;
    for (let i = o; i < o + m; i++) {
      const X = tmp[i * 3],
        Y = tmp[i * 3 + 1],
        Z = tmp[i * 3 + 2];
      const w = Math.min(ss(0.0, 0.7, (V[i * 3 + 1] - H * sink) * span), occ ? occ(X, Y, Z) : 1);
      G.cav = mix(0.5, 1, w);
      G.v(X, Y, Z, nx, ny, nz, cc, kk * mix(0.35, 1, w), mix(0.65, 1, w), 1);
    }
    for (let i = 1; i < m - 1; i++) G.t(v0, v0 + i, v0 + i + 1);
  }
  G.cav = -1;
}
