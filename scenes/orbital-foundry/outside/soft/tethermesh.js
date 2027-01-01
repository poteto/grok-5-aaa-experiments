import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  dist,
  norm,
  mix,
  lerp,
  clamp,
  smooth,
  perp,
  anyPerp,
  rot,
  TAU,
} from './math.js';
import { Mesh, deformer } from './mesh.js';
import { finish, LINE, METAL, WEB, PLAIN } from './fabric.js';
import { HOOK } from './tether.js';
/*                                                              */
function curve(rec, f0, u, m, out) {
  const n = rec.n,
    P = rec.pos,
    a = f0 * (n + 1) * 3,
    b = a + (n + 1) * 3;
  const g = (i, c) => {
    i = i < 0 ? 0 : i > n ? n : i;
    const q = i * 3 + c;
    return P[a + q] + (P[b + q] - P[a + q]) * u;
  };
  for (let j = 0; j <= m; j++) {
    const x = (j / m) * n,
      i = Math.min(n - 1, x | 0),
      t = x - i,
      t2 = t * t,
      t3 = t2 * t;
    for (let c = 0; c < 3; c++) {
      const p0 = g(i - 1, c),
        p1 = g(i, c),
        p2 = g(i + 1, c),
        p3 = g(i + 2, c);
      out[j * 3 + c] =
        0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3);
    }
  }
  return out;
}
/*                                                                                                               */
function hook(M, key, lod, s = 1) {
  const k = { hook: key },
    n = lod ? 4 : 6,
    L = HOOK * s;
  const ring = [];
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * TAU;
    ring.push([Math.sin(a) * 0.022 * s * (0.8 + 0.3 * Math.cos(a)), 0, (0.045 - Math.cos(a) * 0.045) * s]);
  }
  M.tube('metal', ring, 0.0065 * s, n, () => k, { up: [0, 1, 0] });
  M.tube(
    'gate',
    [
      [0.02 * s, 0, 0.03 * s],
      [0.024 * s, 0, 0.075 * s],
    ],
    0.008 * s,
    n,
    () => k,
  );
  M.lathe(
    'metal',
    [0, 0, 0.085 * s],
    [0, 0, 1],
    [
      [0, 0],
      [0, 0.011 * s],
      [0.025 * s, 0.012 * s],
      [0.03 * s, 0.008 * s],
      [0.03 * s, 0],
    ],
    8,
    k,
  );
  const eye = [];
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * TAU;
    eye.push([Math.cos(a) * 0.02 * s, 0, L - 0.005 * s + Math.sin(a) * 0.012 * s]);
  }
  M.tube('metal', eye, 0.005 * s, 4, () => k, { up: [0, 1, 0] });
}
/* 
                                                                                             
                                         
 */
export function tetherMesh(rec, attA, attB, o = {}) {
  const cab = !!o.cable,
    lod = o.lod ?? 0,
    s = o.scale ?? 1,
    w = (o.width ?? 0.032) / 2,
    th = cab ? w : (o.thick ?? 0.0045),
    M = new Mesh();
  const origin = o.origin || attA(0);
  M.look(
    'line',
    cab
      ? finish(PLAIN, o.color || [0.36, 0.36, 0.37], { rough: 0.55, v: 1, e: [0.1, 0, 0, 0] })
      : finish(LINE, o.color || [0.78, 0.76, 0.7], { rough: 0.8, v: o.variant ?? 0, e: [w, 1, 0, rec.L || 1] }),
  );
  M.look('metal', finish(METAL, [0.66, 0.66, 0.68], { rough: 0.32 }));
  M.look('gate', finish(METAL, [0.85, 0.62, 0.25], { rough: 0.35 }));
  M.look('pack', finish(WEB, o.packColor || [0.55, 0.52, 0.46], { rough: 0.85, e: [0.03, 0.08, 0, 0] }));
  const m = cab
    ? rec.n * (lod ? 1 : 2)
    : rec.web
      ? rec.n * (lod ? 1 : 3)
      : Math.min(lod ? 48 : 96, Math.max(24, Math.round(rec.L / (lod ? 0.1 : 0.05))));
  const ns = lod ? 4 : 6,
    prof = o.oval
      ? Array.from({ length: 11 }, (_, i) => [Math.cos((i / 10) * TAU), Math.sin((i / 10) * TAU)])
      : cab
        ? Array.from({ length: ns + 1 }, (_, i) => [Math.cos((i / ns) * TAU), Math.sin((i / ns) * TAU)])
        : lod
          ? [
              [-1, 0],
              [0, 1],
              [1, 0],
              [0, -1],
              [-1, 0],
            ]
          : [
              [-1, 0],
              [-0.75, 1],
              [0.75, 1],
              [1, 0],
              [0.75, -1],
              [-0.75, -1],
              [-1, 0],
            ];
  const C = new Float32Array((m + 1) * 3),
    Fr = new Float32Array((m + 1) * 6);
  const up0 = o.up || [0, 1, 0],
    twist = cab ? 0 : (o.twist ?? 2.2);
  const framesAt = (t) => {
    const x = clamp(t * rec.hz, 0, rec.frames - 1),
      f0 = Math.min(rec.frames - 2, x | 0),
      u = x - f0;
    curve(rec, f0, u, m, C);
    const ten = lerp(rec.tension[f0], rec.tension[f0 + 1], u);
    let a = up0;
    for (let j = 0; j <= m; j++) {
      const i0 = Math.max(0, j - 1) * 3,
        i1 = Math.min(m, j + 1) * 3,
        T = norm([C[i1] - C[i0], C[i1 + 1] - C[i0 + 1], C[i1 + 2] - C[i0 + 2]]);
      a = o.face ? norm(cross(T, o.face), a) : norm(perp(a, T), anyPerp(T));
      const q = j / m,
        ang = twist * (1 - 0.8 * ten) * Math.sin(Math.PI * q) * (0.6 + 0.4 * Math.sin(q * 7 + (o.seed || 0)));
      const A = rot(a, T, ang),
        B = cross(T, A);
      Fr.set([A[0], A[1], A[2], B[0], B[1], B[2]], j * 6);
    }
    return { f0, u, ten };
  };
  const ends = (f0, u) => {
    const pa = mix(attA(f0), attA(f0 + 1), u),
      pb = mix(attB(f0), attB(f0 + 1), u);
    const mk = (p, q) => {
      const z = norm(sub(q, p)),
        x = norm(perp(up0, z), anyPerp(z));
      return { p, x, y: cross(z, x), z };
    };
    return [mk(pa, [C[0], C[1], C[2]]), mk(pb, [C[m * 3], C[m * 3 + 1], C[m * 3 + 2]])];
  };
  const t0 = (rec.frames - 1) / rec.hz / 2,
    st0 = framesAt(t0),
    E0 = ends(st0.f0, st0.u);
  const strip = (look, j0, j1, W, T) =>
    M.grid(look, prof.length - 1, j1 - j0, (i, jj) => {
      const j = j0 + jj,
        [x, y] = prof[i];
      const ww = W * (look === 'pack' && (jj === 0 || j === j1) ? 0.6 : 1),
        tt = T * (look === 'pack' && (jj === 0 || j === j1) ? 0.5 : 1);
      const key = { j, x: x * ww, y: y * tt, nx: cab || o.oval || Math.abs(x) === 1 ? x : x * 0.35, ny: y };
      const q = j * 6,
        p = [0, 1, 2].map((c) => C[j * 3 + c] - origin[c] + Fr[q + c] * key.x + Fr[q + 3 + c] * key.y),
        nn = norm([0, 1, 2].map((c) => Fr[q + c] * key.nx + Fr[q + 3 + c] * key.ny));
      return [p, nn, x * W, (j / m) * rec.L, key];
    });
  strip('line', 0, m, w, th);
  if (o.pack) {
    const j1 = m - Math.max(1, Math.round((0.08 / rec.L) * m)),
      j0 = Math.max(1, j1 - Math.max(2, Math.round((0.16 / rec.L) * m)));
    strip('pack', j0, j1, w * (rec.web ? 1.3 : 1.7), rec.web ? 0.013 : 0.016);
  }
  const H = new Mesh();
  if (!o.bare) {
    if (!o.reel) hook(H, 0, lod, s);
    hook(H, 1, lod, s);
  }
  if (cab) {
    const L = o.hookLen ?? HOOK * s,
      r = Math.max(w * 1.7, 0.008);
    H.lathe(
      'metal',
      [0, 0, L - 0.01],
      [0, 0, 1],
      [
        [0, 0],
        [0, r],
        [0.035, r],
        [0.045, w],
        [0.045, 0],
      ],
      8,
      { hook: 1 },
    );
  }
  for (const g of H.b.values()) {
    const G = M.g(g.name),
      base = G.K.length;
    for (let v = 0; v < g.K.length; v++) {
      const k = g.K[v],
        F = E0[k.hook],
        p = g.P.slice(v * 3, v * 3 + 3),
        nn = g.N.slice(v * 3, v * 3 + 3);
      const tw = (d, t) =>
        [0, 1, 2].map((c) => F.x[c] * d[0] + F.y[c] * d[1] + F.z[c] * d[2] + (t ? F.p[c] - origin[c] : 0));
      M.v(G, tw(p, 1), tw(nn, 0), g.U[v * 2], g.U[v * 2 + 1], { hook: k.hook, p, n: nn });
    }
    for (const i of g.I) G.I.push(i + base);
  }
  const extF = (f0, u, E) => {
    const p = mix(o.ring(f0), o.ring(f0 + 1), u),
      d = sub(E[1].p, p),
      l = len(d) || 1e-3,
      z = mul(d, 1 / l),
      x = norm(perp(up0, z), anyPerp(z));
    return { p, x, y: cross(z, x), z: mul(z, l) };
  };
  if (o.ring) {
    const F = extF(st0.f0, st0.u, E0),
      pr = [
        [-1, 0],
        [0, 1],
        [1, 0],
        [0, -1],
        [-1, 0],
      ];
    M.grid('pack', 4, 1, (i, j) => {
      const p = [pr[i][0] * 0.011, pr[i][1] * 0.004, j],
        nn = norm([pr[i][0], pr[i][1], 0]);
      const tw = (d, t) =>
        [0, 1, 2].map((c) => F.x[c] * d[0] + F.y[c] * d[1] + F.z[c] * d[2] + (t ? F.p[c] - origin[c] : 0));
      return [tw(p, 1), tw(nn, 0), p[0], j * 0.14, { hook: 2, p, n: nn }];
    });
  }
  const built = M.build(o.name || 'soft-tether'),
    { keys, count } = built;
  const pose = (t, P, N) => {
    const st = framesAt(t),
      E = ends(st.f0, st.u);
    if (o.ring) E.push(extF(st.f0, st.u, E));
    for (let v = 0; v < count; v++) {
      const k = keys[v],
        i = v * 3;
      if (k.j != null) {
        const q = k.j * 6,
          c = k.j * 3;
        let l = 0;
        for (let d = 0; d < 3; d++) {
          P[i + d] = C[c + d] - origin[d] + Fr[q + d] * k.x + Fr[q + 3 + d] * k.y;
          const nn = Fr[q + d] * k.nx + Fr[q + 3 + d] * k.ny;
          N[i + d] = nn;
          l += nn * nn;
        }
        l = 1 / (Math.sqrt(l) || 1);
        N[i] *= l;
        N[i + 1] *= l;
        N[i + 2] *= l;
      } else {
        const F = E[k.hook];
        for (let d = 0; d < 3; d++) {
          P[i + d] = F.p[d] - origin[d] + F.x[d] * k.p[0] + F.y[d] * k.p[1] + F.z[d] * k.p[2];
          N[i + d] = F.x[d] * k.n[0] + F.y[d] * k.n[1] + F.z[d] * k.n[2];
        }
      }
    }
    return 0;
  };
  /*                                                                                                   */
  const hookAt = (i, hk) => (t) => {
    const x = clamp(t * rec.hz, 0, rec.frames - 1),
      f0 = Math.min(rec.frames - 2, x | 0),
      u = x - f0,
      n = rec.n,
      q = (i ? n : 0) * 3,
      a = f0 * (n + 1) * 3 + q,
      b = a + (n + 1) * 3;
    const att = i ? attB : attA,
      p = mix(att(f0), att(f0 + 1), u),
      e = [0, 1, 2].map((c) => rec.pos[a + c] + (rec.pos[b + c] - rec.pos[a + c]) * u);
    const Y = norm(sub(p, e)),
      X = norm(perp(up0, Y), anyPerp(Y)),
      Z = cross(X, Y);
    const o2 = [0, 1, 2].map((c) => p[c] - (X[c] * hk.catch[0] + Y[c] * hk.catch[1] + Z[c] * hk.catch[2]));
    return new Float32Array([...X, 0, ...Y, 0, ...Z, 0, ...o2, 1]);
  };
  return { model: built.model, origin, pose, hookAt, deform: deformer(built.model, pose) };
}
/*                                                   */
export function anchorMesh(p, n, along = [1, 0, 0]) {
  const M = new Mesh();
  M.look('metal', finish(METAL, [0.6, 0.6, 0.62], { rough: 0.4 }));
  M.look('mark', finish(PLAIN, [0.8, 0.55, 0.08], { rough: 0.5 }));
  const x = norm(perp(along, n), anyPerp(n)),
    y = cross(n, x);
  M.lathe(
    'metal',
    p,
    n,
    [
      [-0.01, 0.07],
      [0.012, 0.07],
      [0.02, 0.055],
      [0.02, 0],
    ],
    16,
  );
  M.lathe(
    'mark',
    p,
    n,
    [
      [0.012, 0.071],
      [0.016, 0.066],
    ],
    16,
  );
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI;
    pts.push(mad(mad(p, x, Math.cos(a) * 0.04), n, 0.015 + Math.sin(a) * 0.085));
  }
  M.tube('metal', pts, 0.009, 6, () => null, { up: y });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.785;
    M.lathe(
      'metal',
      mad(mad(mad(p, x, Math.cos(a) * 0.05), y, Math.sin(a) * 0.05), n, 0.015),
      n,
      [
        [0, 0.008],
        [0.01, 0.008],
        [0.01, 0],
      ],
      6,
    );
  }
  return M.build('soft-anchor').model;
}
/*                                                                                             */
export function reelMesh(p, n, dir, h = 0.1) {
  const M = new Mesh();
  M.look('metal', finish(METAL, [0.55, 0.55, 0.57], { rough: 0.42 }));
  M.look('drum', finish(PLAIN, [0.3, 0.3, 0.31], { rough: 0.5 }));
  M.look('mark', finish(PLAIN, [0.7, 0.5, 0.1], { rough: 0.5 }));
  const x = norm(perp(dir, n), anyPerp(n)),
    y = cross(n, x),
    c = mad(mad(p, n, h), x, -0.075),
    R = 0.075,
    hw = 0.03;
  M.lathe(
    'metal',
    mad(p, x, -0.075),
    n,
    [
      [-0.01, 0.09],
      [0.012, 0.09],
      [0.018, 0.08],
      [0.018, 0],
    ],
    16,
  );
  M.lathe(
    'drum',
    c,
    y,
    [
      [-hw, 0],
      [-hw, R * 0.9],
      [-hw + 0.008, R],
      [hw - 0.008, R],
      [hw, R * 0.9],
      [hw, 0],
    ],
    20,
  );
  for (const k of [-1, 1]) {
    M.lathe(
      'metal',
      mad(c, y, k * hw),
      mul(y, k),
      [
        [0, R * 0.75],
        [0.008, R * 0.7],
        [0.008, 0.03],
        [0.016, 0.022],
        [0.016, 0],
      ],
      16,
    );
    M.tube('metal', [mad(c, y, k * (hw + 0.01)), mad(mad(p, x, -0.075), y, k * (hw + 0.015))], 0.012, 6);
  }
  M.lathe(
    'mark',
    c,
    y,
    [
      [-0.006, R + 0.001],
      [0.006, R + 0.001],
    ],
    20,
  );
  M.lathe(
    'metal',
    mad(mad(p, n, h), x, -0.03),
    x,
    [
      [0, 0.022],
      [0.03, 0.016],
      [0.035, 0.018],
      [0.035, 0],
    ],
    10,
  );
  return M.build('soft-reel').model;
}
