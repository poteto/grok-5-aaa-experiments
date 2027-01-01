import { add, sub, mul, mad, dot, cross, norm, mix, sat, ss, rand, JOINTS, Mesh } from './kit.js';
export function rng(seed) {
  const R = rand(seed);
  R.r = (a, b) => a + (b - a) * R();
  R.g = () => (R() + R() + R() - 1.5) * 1.15;
  return R;
}
const jit = (R, n, a) => norm(n.map((v) => v + R.g() * a));
const sgn = (R) => (R() < 0.5 ? -1 : 1);
function cube(e) {
  const c = (i) => [0, 1, 2].map((a) => ((i >> a) & 1 ? e : -e));
  return [
    [1, 3, 7, 5],
    [0, 4, 6, 2],
    [2, 6, 7, 3],
    [0, 1, 5, 4],
    [4, 5, 7, 6],
    [0, 2, 3, 1],
  ].map((q, i) => ({ v: q.map(c), n: [0, 1, 2].map((a) => (a === i >> 1 ? 1 - 2 * (i & 1) : 0)), t: 0.5 }));
}
function clip(F, n, d, t) {
  const out = [],
    cap = [];
  for (const f of F) {
    const v = f.v,
      o = [];
    v.forEach((a, i) => {
      const b = v[(i + 1) % v.length],
        da = dot(n, a) - d,
        db = dot(n, b) - d;
      if (da <= 0) o.push(a);
      if (da * db < 0) {
        const p = mad(a, sub(b, a), da / (da - db));
        o.push(p);
        if (!cap.some((q) => Math.hypot(...sub(q, p)) < 1e-4)) cap.push(p);
      }
    });
    if (o.length > 2) out.push({ ...f, v: o });
  }
  if (cap.length > 2) {
    const c = mul(cap.reduce(add), 1 / cap.length),
      u = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
      w = cross(n, u);
    const an = (p) => Math.atan2(dot(sub(p, c), w), dot(sub(p, c), u));
    out.push({ v: cap.sort((p, q) => an(p) - an(q)), n, t });
  }
  return out;
}
const pts = (F) => F.flatMap((f) => f.v);
const support = (F, n) => Math.max(...pts(F).map((p) => dot(n, p)));
const [JA, JB, JC, JD] = JOINTS.map((j) => j.n),
  FZ = norm(mad(JA, JC, -dot(JA, JC))),
  FX = cross(JC, FZ);
const [SA, SB, SD] = [JA, JB, JD].map((n) => norm([dot(n, FX), dot(n, JC) * 0.7, dot(n, FZ)]));
function piece(seed, e, cuts, kind, o = [0, 0, 0]) {
  const R = rng(seed);
  let F = cube(4);
  const cut = (n, d) => {
    F = clip(F, jit(R, n, 0.12), d * R.r(0.9, 1.08), R());
  };
  const chip = (n, k) => {
    F = clip(F, n, support(F, n) * k, R());
  };
  const both = (n, d) => {
    cut(n, d);
    cut(mul(n, -1), d);
  };
  both([0, 1, 0], e[1]);
  both(SA, e[2]);
  const cb = e[0] * Math.max(0.55, Math.abs(SB[0]));
  both(SB, cb);
  if (kind === 2) chip(jit(R, [0.6 * sgn(R), 0.8, 0.2], 0.15), 0.68);
  else if (kind || R() < 0.45) chip(mul(SD, sgn(R)), R.r(0.75, 0.9));
  const P = pts(F),
    lo = [0, 1, 2].map((a) => Math.min(...P.map((p) => p[a]))),
    hi = [0, 1, 2].map((a) => Math.max(...P.map((p) => p[a])));
  const c = mul(add(lo, hi), 0.5),
    h = mul(sub(hi, lo), 0.5),
    k = h.map((v, a) => mix(e[0] / Math.max(h[0], h[2]), e[a] / v, 0.65));
  for (let i = 0; i < cuts; i++) {
    const d = [sgn(R) * R.r(0.5, 1.2), (R() < 0.8 ? 1 : -1) * R.r(0.5, 1.2), sgn(R) * R.r(0.5, 1.2)],
      q = (R() * 3) | 0,
      fold = i > 2 && i < 6;
    if (fold) for (let a = 0; a < 3; a++) d[a] = a === q ? (q === 1 ? 1 : Math.sign(d[a])) : d[a] * 0.25;
    else if (R() < 0.55) d[q] *= 0.15;
    chip(norm(d.map((v, a) => v / e[a])), i < 2 ? R.r(0.7, 0.82) : fold ? R.r(0.9, 0.95) : R.r(0.86, 0.95));
  }
  return F.map((f) => ({
    t: f.t,
    n: norm(f.n.map((v, a) => v / k[a])),
    v: f.v.map((p) => p.map((v, a) => (v - c[a]) * k[a] + o[a])),
  }));
}
const SHAPES = [
  [0.62, 0.75, 0],
  [0.75, 0.85, 0],
  [0.42, 0.7, 1],
  [0.5, 0.65, 1],
  [0.68, 0.75, 2],
  [0.58, 0.7, 2],
  [0.52, 0.55, 0],
  [0.6, 0.62, 0],
  [0.55, 0.8, 0],
  [0.38, 0.75, 1],
];
export const NS = SHAPES.length;
export function makeKit() {
  const kit = [];
  const model = (parts, cuts) => {
    const lods = cuts.map((c, l) => parts.flatMap(([s, e, k, o], i) => piece(s, e, c[i ? 1 : 0], k, o)));
    const P = pts(lods[0]);
    kit.push({ lods, ext: [0, 1, 2].map((a) => Math.max(...P.map((p) => Math.abs(p[a])))) });
  };
  SHAPES.forEach(([y, z, k], i) => model([[100 + i * 7, [1, y, z], k]], [[6], [1]]));
  for (let i = 0; i < 6; i++) {
    const R = rng(500 + i * 13),
      [y, z, k] = SHAPES[[0, 4, 6, 1, 5, 3][i]],
      sd = sgn(R);
    const P = [
      [700 + i, [0.95, y * 1.05, z], k],
      [
        900 + i,
        [R.r(0.4, 0.6), y * 0.6, z * 0.7],
        0,
        i % 2 ? [sd * 0.6, -y * 0.35, R.r(-0.15, 0.15)] : [R.r(-0.3, 0.3), y * 0.7, sd * z * 0.3],
      ],
    ];
    model(P, [
      [10, 5],
      [3, 1],
    ]);
  }
  for (let i = 0; i < kit.length; i++) {
    const M = kit[i];
    M.worn = [weather(M.lods[0], M.ext, 50 + i), cobble(M.ext, 90 + i, 8, 5)];
    M.soft = cobble(M.ext, 90 + i, 6, 3);
  }
  return kit;
}
function weather(F, e, seed) {
  const R = rng(seed),
    out = [],
    ph = R() * 9;
  const rad = (p) => norm([p[0] / e[0], p[1] / e[1], p[2] / e[2]]);
  const nick = (p) => 1 + 0.06 * Math.sin(p[0] * 7 + ph) * Math.sin(p[1] * 6 + p[2] * 5 + ph);
  for (const f of F) {
    const c = mul(f.v.reduce(add), 1 / f.v.length),
      m = f.v.length,
      k = R.r(0.72, 0.88);
    const rim = f.v.map((p) => mul(p, nick(p) * 0.97)),
      inn = f.v.map((p) => mad(mad(c, sub(p, c), k), f.n, 0.05 * e[1]));
    const cc = mad(c, f.n, R.r(0.04, 0.12) * e[1]);
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m,
        n = norm(add(f.n, rad(mul(add(rim[i], rim[j]), 0.5))));
      out.push({
        n,
        t: f.t,
        v: [rim[i], rim[j], inn[j], inn[i]],
        vn: [rad(rim[i]), rad(rim[j]), f.n, f.n].map((u) => norm(add(u, n))),
        g: 0.3,
      });
      out.push({
        n: f.n,
        t: f.t,
        v: [cc, inn[i], inn[j]],
        vn: [norm(mad(f.n, rad(cc), 0.3)), norm(mad(f.n, rad(inn[i]), 0.35)), norm(mad(f.n, rad(inn[j]), 0.35))],
        g: R() - 0.5,
      });
    }
  }
  return out;
}
function cobble(e, seed, nu, nv) {
  const R = rng(seed),
    ph = R() * 9,
    out = [],
    P = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const a = (i / nu) * 6.2832,
        b = (j / nv) * 3.1416 - 1.5708,
        d = [Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)];
      const k = 1 + 0.16 * Math.sin(d[0] * 3 + ph + d[2] * 2) * Math.cos(d[1] * 3 + ph),
        sq = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.62);
      P.push({ p: d.map((v, q) => sq(v) * e[q] * k * (q === 1 ? 1.1 : 1)), n: norm(d.map((v, q) => v / e[q])) });
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i,
        q = [P[a], P[a + nu + 1], P[a + nu + 2], P[a + 1]];
      out.push({
        n: norm(q.reduce((s, v) => add(s, v.n), [0, 0, 0])),
        t: 0.3 + (0.1 * j) / nv,
        v: q.map((v) => v.p),
        vn: q.map((v) => v.n),
        g: (R() - 0.5) * 0.5,
      });
    }
  return out;
}
const b8 = (v) => (sat(v) * 255 + 0.5) | 0,
  s8 = (v) => (v * 127) & 255;
const pk = (a, b, c, d) => (b8(a) | (b8(b) << 8) | (b8(c) << 16) | (b8(d) << 24)) >>> 0,
  n8 = (x, y, z, w) => (s8(x) | (s8(y) << 8) | (s8(z) << 16) | (w << 24)) >>> 0;
export function bakeBlocks(G, kit, B, K = {}, T = 24) {
  const M = new Mesh(1 << 17),
    tiles = new Map(),
    L = G.light,
    ct = K.contrast ?? 1,
    grain = K.grain ?? 1;
  const tile = (x, z) => {
    const key = Math.floor(x / T) * 4096 + Math.floor(z / T);
    return tiles.get(key) || tiles.set(key, { I: [[], []], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }).get(key);
  };
  const grow = (t, p, r) => {
    for (let e = 0; e < 3; e++) {
      t.lo[e] = Math.min(t.lo[e], p[e] - r);
      t.hi[e] = Math.max(t.hi[e], p[e] + r);
    }
  };
  let W = new Uint32Array(M.buf);
  const room = (n) => {
    while (M.nv + n > M.cap) {
      M.alloc(M.cap * 2);
      W = new Uint32Array(M.buf);
    }
  };
  for (const { V, nr, fresh } of B.skins) {
    const w = nr + 1,
      m = V[V.length >> 1],
      bn = n8(...L.broad(m[0], m[2]), 0),
      t = tile(m[0], m[2]),
      v0 = M.nv,
      id = rand((m[0] * 100) | 0)();
    room(V.length);
    V.forEach((p, i) => {
      const a = V[i % w ? i - 1 : i],
        b = V[i % w < nr ? i + 1 : i],
        c = V[i >= w ? i - w : i],
        d = V[i + w < V.length ? i + w : i];
      const o = M.nv++ * 8;
      M.F[o] = p[0];
      M.F[o + 1] = p[1];
      M.F[o + 2] = p[2];
      W[o + 3] = n8(...norm([a[1] - b[1], 1, c[1] - d[1]]), 0);
      W[o + 4] = bn;
      W[o + 5] = pk((0.85 + 0.15 * sat(p[3])) * (1 - 0.15 * ct), L.sky(p[0], p[2]) * 1.5 + 0.2, 1, 0.4);
      W[o + 6] = pk(fresh * (0.75 + 0.25 * sat(p[3])), 0.7, 0, 0.35 + p[3] * 2);
      W[o + 7] = pk(0, id, 1, 0);
      if (p[3]) grow(t, p, 1);
    });
    const tri = (a, b, c) => {
      const A = V[a],
        B = V[b],
        C = V[c];
      if (A[3] + B[3] + C[3] > 0 && Math.max(A[1], B[1], C[1]) - Math.min(A[1], B[1], C[1]) < 3)
        for (const I of t.I) I.push(v0 + a, v0 + b, v0 + c);
    };
    for (let i = 0; i < nr; i++)
      for (let j = 0; j < nr; j++) {
        const a = i * w + j,
          b = a + 1,
          c = a + w,
          d = c + 1;
        tri(a, c, b);
        tri(b, c, d);
      }
  }
  for (const b of B.list) {
    const t = tile(b.x, b.z),
      top = b.y + b.hh,
      bn = L.broad(b.x, b.z),
      { ax, up, az, sc } = b,
      bw = n8(bn[0], bn[1], bn[2], 0),
      KM = kit[b.m];
    const ao = 0.8 + 0.2 * L.ao(b.x, top, b.z, 0, 1, 0),
      sky = sat(L.sky(b.x, b.z) * 1.4 + 0.1),
      sun = L.sun(b.x, top + 0.3, b.z);
    const X = mul(ax, sc[0]),
      Y = mul(up, sc[1]),
      Z = mul(az, sc[2]),
      ih = 1 / (0.2 + b.hh);
    const worn = (b.seed * 7.31) % 1 < (K.round ?? 0.4) * (b.r > 1.2 ? 0.4 : 1) ? 1 : 0,
      fine = b.r > (K.fine ?? 0.6) && b.near;
    const dmg = grain && (fine || worn) ? 1 : b.dmg,
      ed = b.r > 1 ? 60 : 30;
    grow(t, [b.x, b.y, b.z], b.r);
    for (let l = 0; l < (b.r > 0.45 ? 2 : 1); l++)
      for (const f of l ? KM.lods[1] : fine ? KM.worn[worn] : worn ? KM.soft : b.grit ? KM.lods[1] : KM.lods[0]) {
        const q0 = f.n[0] / sc[0],
          q1 = f.n[1] / sc[1],
          q2 = f.n[2] / sc[2];
        let nx = ax[0] * q0 + up[0] * q1 + az[0] * q2,
          ny = ax[1] * q0 + up[1] * q1 + az[1] * q2,
          nz = ax[2] * q0 + up[2] * q1 + az[2] * q2;
        const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        nx /= nl;
        ny /= nl;
        nz /= nl;
        if (ny < -0.75) continue;
        const ft = (f.t + b.seed * 3.7) % 1,
          gr = (f.g || 0) * grain;
        const key = (sat(0.45 + 0.6 * ny + 0.6 * (nx * bn[0] + nz * bn[2])) - 0.5) * ct * (2 - sun);
        const fresh =
          (b.fresh > 0.4 ? (ft > 0.8 ? 0.1 : b.fresh * (0.75 + 0.3 * ft)) : ft > 0.9 ? 0.5 : b.fresh * ft) +
          key * 0.2 +
          gr * 0.25;
        const a0 = b8(ao * (0.7 + 0.3 * sat(ny + 0.6)) * (1 + key * 0.6 + gr * 0.3)),
          w3 = n8(nx, ny, nz, ed),
          w5 = pk(0, sky + 0.2 * ct * (1 - sun) + key * 0.5, sun, 0.4);
        const w6 = pk(fresh, dmg, 0, 0),
          w7 = pk(0, (b.seed + ft * 0.37) % 1, b.tone + (ft - 0.5) * 0.5 + key * 0.5 + gr * 0.8, 0),
          v0 = M.nv;
        room(f.v.length);
        for (let i = 0; i < f.v.length; i++) {
          const p = f.v[i],
            dx = X[0] * p[0] + Y[0] * p[1] + Z[0] * p[2],
            dy = X[1] * p[0] + Y[1] * p[1] + Z[1] * p[2],
            dz = X[2] * p[0] + Y[2] * p[1] + Z[2] * p[2],
            o = M.nv++ * 8;
          const h = ss(-0.2, 1.1, (b.y + dy - b.g - b.gx * dx - b.gz * dz) * ih);
          M.F[o] = b.x + dx;
          M.F[o + 1] = b.y + dy;
          M.F[o + 2] = b.z + dz;
          W[o + 4] = bw;
          if (f.vn) {
            const u = f.vn[i],
              r0 = u[0] / sc[0],
              r1 = u[1] / sc[1],
              r2 = u[2] / sc[2],
              mx = ax[0] * r0 + up[0] * r1 + az[0] * r2,
              my = ax[1] * r0 + up[1] * r1 + az[1] * r2,
              mz = ax[2] * r0 + up[2] * r1 + az[2] * r2,
              ml = 1 / (Math.sqrt(mx * mx + my * my + mz * mz) || 1);
            W[o + 3] = n8(mx * ml, my * ml, mz * ml, ed);
          } else W[o + 3] = w3;
          W[o + 5] = w5 | ((a0 * (0.4 + 0.6 * h)) | 0);
          W[o + 6] = w6;
          W[o + 7] = w7 | (b8((1 - h) * 0.4 * ct - key * 0.7) << 24);
        }
        for (let i = 1; i < f.v.length - 1; i++) t.I[l].push(v0, v0 + i, v0 + i + 1);
      }
  }
  const out = [];
  let ni = 0;
  for (const t of tiles.values()) {
    const c = mul(add(t.lo, t.hi), 0.5),
      [a, f] = t.I;
    if (!a.length) continue;
    out.push({ c, r: Math.hypot(...sub(t.hi, c)) + 0.5, i0: ni, n0: a.length, i1: ni + a.length, n1: f.length });
    ni += a.length + f.length;
  }
  const ib = new Uint32Array(ni);
  let o = 0;
  for (const t of tiles.values())
    for (const a of t.I) {
      ib.set(a, o);
      o += a.length;
    }
  return { vb: M.buf.slice(0, M.nv * 32), ib, tiles: out, tris: out.reduce((s, t) => s + t.n0 / 3, 0) };
}
