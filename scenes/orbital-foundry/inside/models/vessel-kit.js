//
import * as C from './core.js';
export const { add, sub, mul, madd, norm, cross, dot, dist, mix, clamp, smooth, perp } = C;
export const TAU = Math.PI * 2;
export const AX = [1, 0, 0],
  UP = [0, 1, 0];
export const lin = (n, f) => {
  const o = [];
  for (let i = 0; i <= n; i++) o.push(f(i / n, i));
  return o;
};
export const radial = (a) => [0, Math.cos(a), Math.sin(a)];
export const tangent = (a) => [0, -Math.sin(a), Math.cos(a)];
export const polar = (x, r, a) => [x, r * Math.cos(a), r * Math.sin(a)];
export const polarA = (x, r, a, t = 0) => [x, r * Math.cos(a) - t * Math.sin(a), r * Math.sin(a) + t * Math.cos(a)];

//
const Iprof = (t) => {
  const a = 1,
    c = t,
    f = 1 - 2 * t * 0.6;
  return [
    [a, -a],
    [a, -f],
    [c, -f],
    [c, f],
    [a, f],
    [a, a],
    [-a, a],
    [-a, f],
    [-c, f],
    [-c, -f],
    [-a, -f],
    [-a, -a],
  ];
};
const Tprof = [
  [1, 0.45],
  [1, 1],
  [-1, 1],
  [-1, 0.45],
  [-0.3, 0.45],
  [-0.3, -1],
  [0.3, -1],
  [0.3, 0.45],
];
export const RECT = [
  [1, 1],
  [-1, 1],
  [-1, -1],
  [1, -1],
];
const CHAMF = [
  [1, -0.65],
  [1, 0.65],
  [0.65, 1],
  [-0.65, 1],
  [-1, 0.65],
  [-1, -0.65],
  [-0.65, -1],
  [0.65, -1],
];
const circ = (n) =>
  Array.from({ length: n }, (_, i) => [Math.cos(((i + 0.5) / n) * TAU), Math.sin(((i + 0.5) / n) * TAU)]);

export function makeKit(b, lod, k = 1) {
  const L = Math.min(lod, 2);
  const pick = (a, c, d) => [a, c, d][L],
    X_ = (m) => m * k;
  const K = { b, lod: L, k, pick, X: (m) => m * k };
  K.I = L === 0 ? Iprof(0.28) : RECT;
  K.T = L === 0 ? Tprof : RECT;
  K.CH = L === 0 ? CHAMF : RECT;
  const SMOOTH = new Set();
  const mk = (n) => {
    const c = circ(n);
    SMOOTH.add(c);
    return c;
  };
  K.C6 = mk(pick(6, 5, 4));
  K.C8 = mk(pick(10, 6, 4));
  K.C12 = mk(pick(16, 10, 6));
  K.C20 = mk(pick(28, 16, 8));
  if (L) {
    SMOOTH.delete(K.C6);
  }
  //
  let open = null;
  K.use = (fin, name, fn, o = {}) => {
    const prev = b.def,
      prevOpen = open;
    const tint = o.tint ?? (fin === 'paint-white' && !o.role ? [0.84, 0.83, 0.81] : undefined); //
    b.mat(fin, { name, age: 0.28, ...o, ...(tint ? { tint } : {}) });
    open = null;
    fn();
    b.def = prev;
    open = prevOpen;
  };
  const part = () => {
    if (!open || b.cur !== open) {
      open = b._part(0, [0, 0]);
    }
  };
  function tri(p, q, r, n, ia, ib, ic) {
    const ux = q[0] - p[0],
      uy = q[1] - p[1],
      uz = q[2] - p[2],
      vx = r[0] - p[0],
      vy = r[1] - p[1],
      vz = r[2] - p[2];
    const d = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
    if (d >= 0) b._t(ia, ib, ic);
    else b._t(ia, ic, ib);
  }
  K.quad = (A, B, Cc, D, n, w = 1, h = 1) => {
    part();
    const a = b._v(A, n, 0, 0, 0),
      bb = b._v(B, n, w, 0, 0),
      c = b._v(Cc, n, w, h, 0),
      d = b._v(D, n, 0, h, 0);
    tri(A, B, Cc, n, a, bb, c);
    tri(A, Cc, D, n, a, c, d);
  };
  //
  K.face = (A, B, Cc, D, ref) => {
    let n = cross(sub(Cc, A), sub(D, B));
    const l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-10) return;
    n = mul(n, 1 / l);
    if (dot(n, sub(mix(A, Cc, 0.5), ref)) < 0) n = mul(n, -1);
    K.quad(A, B, Cc, D, n, dist(A, B), dist(A, D));
  };
  //
  function tubeRings(R, Cs, S, closed = false, caps = true) {
    part();
    const n = S.length,
      m = R.length,
      segs = closed ? m : m - 1,
      sm = SMOOTH.has(S);
    const tf = (i) => norm(sub(Cs[(i + 1) % m], Cs[i]));
    const t0 = tf(0);
    let area = 0;
    for (let j = 0; j < n; j++) area += dot(cross(sub(R[0][j], Cs[0]), sub(R[0][(j + 1) % n], Cs[0])), t0);
    const sgn = area < 0 ? -1 : 1;
    let v = 0;
    for (let i = 0; i < segs; i++) {
      const i2 = (i + 1) % m,
        A = R[i],
        B = R[i2],
        t = tf(i),
        seg = dist(Cs[i], Cs[i2]);
      if (sm) {
        for (let j = 0; j < n; j++) {
          const j2 = (j + 1) % n;
          const n0 = norm(sub(A[j], Cs[i])),
            n1 = norm(sub(A[j2], Cs[i])),
            n2 = norm(sub(B[j2], Cs[i2])),
            n3 = norm(sub(B[j], Cs[i2]));
          const q0 = b._v(A[j], n0, j, v, 100),
            q1 = b._v(A[j2], n1, j + 1, v, 100),
            q2 = b._v(B[j2], n2, j + 1, v + seg, 100),
            q3 = b._v(B[j], n3, j, v + seg, 100);
          tri(A[j], A[j2], B[j2], n0, q0, q1, q2);
          tri(A[j], B[j2], B[j], n3, q0, q2, q3);
        }
      } else {
        let u = 0;
        for (let j = 0; j < n; j++) {
          const j2 = (j + 1) % n,
            e = sub(A[j2], A[j]),
            w = Math.hypot(e[0], e[1], e[2]);
          const nn = mul(norm(cross(e, t)), sgn);
          let fn = norm(cross(sub(B[j2], A[j]), sub(B[j], A[j2])));
          if (dot(fn, nn) < 0) fn = mul(fn, -1);
          const q0 = b._v(A[j], fn, u, v, 0),
            q1 = b._v(A[j2], fn, u + w, v, 0),
            q2 = b._v(B[j2], fn, u + w, v + seg, 0),
            q3 = b._v(B[j], fn, u, v + seg, 0);
          tri(A[j], A[j2], B[j2], nn, q0, q1, q2);
          tri(A[j], B[j2], B[j], fn, q0, q2, q3);
          u += w;
        }
      }
      v += seg;
    }
    if (!closed && caps)
      for (const [i, s] of [
        [0, -1],
        [m - 1, 1],
      ]) {
        const nn = mul(tf(s < 0 ? 0 : m - 2), s),
          ids = R[i].map((p, j) => b._v(p, nn, S[j][0], S[j][1]));
        if (S === K.I && L === 0) {
          //
          for (const Q of [
            [0, 1, 10, 11],
            [2, 3, 8, 9],
            [4, 5, 6, 7],
          ]) {
            tri(R[i][Q[0]], R[i][Q[1]], R[i][Q[2]], nn, ids[Q[0]], ids[Q[1]], ids[Q[2]]);
            tri(R[i][Q[0]], R[i][Q[2]], R[i][Q[3]], nn, ids[Q[0]], ids[Q[2]], ids[Q[3]]);
          }
        } else if (S === Tprof) {
          for (const Q of [
            [0, 1, 2, 3],
            [7, 4, 5, 6],
          ]) {
            tri(R[i][Q[0]], R[i][Q[1]], R[i][Q[2]], nn, ids[Q[0]], ids[Q[1]], ids[Q[2]]);
            tri(R[i][Q[0]], R[i][Q[2]], R[i][Q[3]], nn, ids[Q[0]], ids[Q[2]], ids[Q[3]]);
          }
        } else {
          const c = b._v(Cs[i], nn, 0, 0, 0);
          for (let j = 0; j < n; j++) tri(Cs[i], R[i][j], R[i][(j + 1) % n], nn, c, ids[j], ids[(j + 1) % n]);
        }
      }
  }
  //
  K.sweep = (P, w, h, up, S = K.CH, o = {}) => {
    const m = P.length,
      R = [];
    for (let i = 0; i < m; i++) {
      const A = P[o.closed ? (i + m - 1) % m : Math.max(0, i - 1)],
        B = P[o.closed ? (i + 1) % m : Math.min(m - 1, i + 1)];
      const t = norm(sub(B, A)),
        v = perp(t, typeof up === 'function' ? up(P[i], i) : up),
        u = cross(v, t);
      const s = o.s ? o.s(i / (m - 1), i) : 1;
      //
      let mit = 1,
        md = null;
      if (o.closed || (i > 0 && i < m - 1)) {
        const d0 = norm(sub(P[i], A)),
          cs = dot(d0, t);
        if (cs < 0.99999) {
          md = perp(t, d0);
          mit = 1 / Math.max(cs, 0.6) - 1;
        }
      }
      R.push(
        S.map(([a, c]) => {
          let q = add(mul(u, a * w * s), mul(v, c * h * s));
          if (md) q = madd(q, md, dot(q, md) * mit);
          return add(P[i], q);
        }),
      );
    }
    tubeRings(R, P, S, !!o.closed, o.caps !== false);
  };
  K.beam = (p, q, w, h, up = AX, S = K.CH, k1 = 1, caps = true) => {
    const d = sub(q, p),
      l = Math.hypot(d[0], d[1], d[2]);
    if (l < 1e-6) return;
    const t = mul(d, 1 / l),
      v = perp(t, up),
      u = cross(v, t);
    const ring = (c, s) =>
      S.map(([a, e]) => [
        c[0] + (u[0] * a * w + v[0] * e * h) * s,
        c[1] + (u[1] * a * w + v[1] * e * h) * s,
        c[2] + (u[2] * a * w + v[2] * e * h) * s,
      ]);
    tubeRings([ring(p, 1), ring(q, k1)], [p, q], S, false, caps);
  };
  K.rod = (p, q, r, S = K.C8, r1 = r, caps = true) => K.beam(p, q, r, r, [0.3, 1, 0.2], S, r1 / r, caps);
  //
  K.obox = (c, x, y, hx, hy, hz, S = RECT) => {
    const z = cross(x, y),
      P = (s) =>
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([i, j]) => add(c, add(mul(x, i * hx), add(mul(y, j * hy), mul(z, s * hz)))));
    const A = P(-1),
      B = P(1);
    if (S !== RECT) return K.beam(madd(c, x, -hx), madd(c, x, hx), hz, hy, y, S);
    const sl = [
      [A, mul(z, -1), hx, hy],
      [B, z, hx, hy],
    ];
    for (const [Q, n, w, h] of sl) K.quad(Q[0], Q[1], Q[2], Q[3], n, 2 * w, 2 * h);
    const ns = [mul(y, -1), x, y, mul(x, -1)],
      ws = [hx, hy, hx, hy];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      K.quad(A[i], A[j], B[j], B[i], ns[i], 2 * ws[i], 2 * hz);
    }
  };
  K.box = (c, hx, hy, hz, bev = false) => K.obox(c, AX, UP, hx, hy, hz, bev ? K.CH : RECT);
  //
  K.hex = (Q) => {
    let c = [0, 0, 0];
    for (const p of Q) c = madd(c, p, 0.125);
    const [a, bb, cc, d, e, f, g, h] = Q;
    K.face(a, bb, cc, d, c);
    K.face(e, f, g, h, c);
    K.face(a, bb, f, e, c);
    K.face(bb, cc, g, f, c);
    K.face(cc, d, h, g, c);
    K.face(d, a, e, h, c);
  };
  //
  K.gusset = (A, B, Cc, th) => {
    const n = norm(cross(sub(B, A), sub(Cc, A))),
      lo = [A, B, Cc].map((p) => madd(p, n, -th / 2)),
      hi = [A, B, Cc].map((p) => madd(p, n, th / 2)),
      c = mul(add(add(A, B), Cc), 1 / 3);
    part();
    for (const [T, nn] of [
      [hi, n],
      [lo, mul(n, -1)],
    ]) {
      const ids = T.map((p, i) => b._v(p, nn, i, 0, 0));
      tri(T[0], T[1], T[2], nn, ...ids);
    }
    for (let i = 0; i < 3; i++) K.face(lo[i], lo[(i + 1) % 3], hi[(i + 1) % 3], hi[i], c);
  };
  //
  K.patch = (f, g, nu, nv, o = {}) => {
    if (o.own) open = null;
    part();
    if (o.flags !== undefined) b.cur.flags = o.flags;
    const G = lin(nv, (v) => lin(nu, (u) => f(u, v))),
      H = lin(nv, (v) => lin(nu, (u) => g(u, v)));
    const p = f(0.5, 0.5);
    const sg = dot(cross(sub(f(0.6, 0.5), p), sub(f(0.5, 0.6), p)), sub(p, g(0.5, 0.5))) < 0 ? -1 : 1;
    const U = [0],
      V = [0];
    for (let i = 0; i < nu; i++) U.push(U[i] + dist(G[0][i], G[0][i + 1]));
    for (let j = 0; j < nv; j++) V.push(V[j] + dist(G[j][0], G[j + 1][0]));
    if (o.own) b.cur.extent = [U[nu], V[nv]];
    const emit = (S, s) => {
      const id = S.map((row, j) =>
        row.map((q, i) => {
          const n = mul(
            norm(
              cross(
                sub(row[Math.min(nu, i + 1)], row[Math.max(0, i - 1)]),
                sub(S[Math.min(nv, j + 1)][i], S[Math.max(0, j - 1)][i]),
              ),
            ),
            s,
          );
          return b._v(q, n, U[i], V[j], Math.min(U[i], U[nu] - U[i], V[j], V[nv] - V[j]));
        }),
      );
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const a = id[j][i],
            bb = id[j][i + 1],
            c = id[j + 1][i + 1],
            d = id[j + 1][i];
          if (s > 0) {
            b._t(a, bb, c);
            b._t(a, c, d);
          } else {
            b._t(a, c, bb);
            b._t(a, d, c);
          }
        }
    };
    emit(G, sg);
    emit(H, -sg);
    for (let i = 0; i < nu; i++) {
      K.face(G[0][i], G[0][i + 1], H[0][i + 1], H[0][i], G[1][i]);
      K.face(G[nv][i], G[nv][i + 1], H[nv][i + 1], H[nv][i], G[nv - 1][i]);
    }
    for (let j = 0; j < nv; j++) {
      K.face(G[j][0], G[j + 1][0], H[j + 1][0], H[j][0], G[j][1]);
      K.face(G[j][nu], G[j + 1][nu], H[j + 1][nu], H[j][nu], G[j][nu - 1]);
    }
    if (o.own) open = null;
  };
  //
  //
  K.tile = (f, top, nu = 1, nv = 1, rim = 0, nrm = null) => {
    part();
    const p0 = f(0.5, 0.5, 0),
      out = norm(sub(f(0.5, 0.5, 1), p0));
    const sg = dot(cross(sub(f(0.6, 0.5, 0), p0), sub(f(0.5, 0.6, 0), p0)), out) < 0 ? -1 : 1;
    const lu = dist(f(0, 0, 0), f(1, 0, 0)),
      lv = dist(f(0, 0, 0), f(0, 1, 0)),
      e = 0.02;
    const G = lin(nv, (v) => lin(nu, (u) => f(u, v, top)));
    const id = G.map((row, j) =>
      row.map((q, i) => {
        const u = i / nu,
          v = j / nv;
        const n = nrm
          ? nrm(u, v)
          : mul(norm(cross(sub(f(u + e, v, top), f(u - e, v, top)), sub(f(u, v + e, top), f(u, v - e, top)))), sg);
        return b._v(q, n, u * lu, v * lv, Math.min(u, 1 - u, v, 1 - v) * Math.min(lu, lv) + 1);
      }),
    );
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = id[j][i],
          c = id[j][i + 1],
          d = id[j + 1][i + 1],
          g = id[j + 1][i];
        if (sg > 0) {
          b._t(a, c, d);
          b._t(a, d, g);
        } else {
          b._t(a, d, c);
          b._t(a, g, d);
        }
      }
    if (!rim) return;
    const ctr = madd(p0, out, top - 1),
      lo = (u, v) => f(u, v, top - rim);
    for (const j of [0, nv])
      for (let i = 0; i < nu; i++) K.face(G[j][i], G[j][i + 1], lo((i + 1) / nu, j / nv), lo(i / nu, j / nv), ctr);
    for (const i of [0, nu])
      for (let j = 0; j < nv; j++) K.face(G[j][i], G[j + 1][i], lo(i / nu, (j + 1) / nv), lo(i / nu, j / nv), ctr);
  };
  //
  K.batch = () => {
    const G = new Map();
    return {
      put: (g, fn) => {
        let L2 = G.get(g);
        if (!L2) G.set(g, (L2 = []));
        L2.push(fn);
      },
      flush: (M) => {
        for (const [g, L2] of G) {
          const [fin, name, o] = M[g];
          K.use(fin, name, () => L2.forEach((fn) => fn()), o);
        }
        G.clear();
      },
    };
  };
  //
  K.node = (p, dirs, r, len = r * 2.4) => {
    for (const d of dirs) {
      const t = norm(d);
      K.rod(madd(p, t, -r * 0.5), madd(p, t, len), r, L ? K.C6 : K.C8, r * 0.6, !L);
    }
  };
  //
  K.rev = (prof, o = {}, c = [0, 0, 0]) =>
    b.with(() => {
      b.move(c);
      b.turn([0, 0, 1], -Math.PI / 2);
      b.lathe(
        prof.map(([x, r]) => [r * k, x * k]),
        { crease: 0.5, n: 48, ...o },
      );
    });
  K.hoop = (x, r, w, d, c = 0.25) => {
    const e = Math.min(w, d) * c;
    return [
      [x - w / 2, r - d / 2 + e],
      [x - w / 2, r + d / 2 - e],
      [x - w / 2 + e, r + d / 2],
      [x + w / 2 - e, r + d / 2],
      [x + w / 2, r + d / 2 - e],
      [x + w / 2, r - d / 2 + e],
      [x + w / 2 - e, r - d / 2],
      [x - w / 2 + e, r - d / 2],
      [x - w / 2, r - d / 2 + e],
    ];
  };
  K.latheAt = (p, dir, prof, o = {}) => b.on(p, dir, () => b.lathe(prof, { crease: 0.5, ...o }));
  //
  //
  K.tank = (x0, x1, r, c, fin = 'mli-silver', name = 'tank', o = {}) => {
    const n = o.n ?? 32,
      dm = Math.min(r * (o.dome ?? 0.6), (x1 - x0) * 0.3),
      nd = pick(6, 3, 1),
      tone = o.tint ?? [0.82, 0.82, 0.82];
    const seedI = Math.abs(Math.round(x0 * 7 + c[1] * 3 + c[2]));
    const F1 = fin === 'mli-silver' ? 'anodised' : fin === 'paint-white' ? 'anodised' : fin;
    const head = (sg, rr = r) => {
      const P = [];
      for (let i = 0; i <= nd; i++) {
        const a = ((i / nd) * Math.PI) / 2;
        P.push([sg < 0 ? x0 + dm * (1 - Math.cos(a)) : x1 - dm * (1 - Math.cos(a)), rr * Math.sin(a)]);
      }
      return sg < 0 ? P : P.reverse();
    };
    const a0 = x0 + dm,
      a1 = x1 - dm,
      len = a1 - a0;
    const fr = [
      [0, 0.28, 0.66, 1],
      [0, 0.4, 0.58, 1],
      [0, 0.22, 0.5, 0.8, 1],
    ][seedI % 3];
    const at = (x, rr, a) => [X_(x), c[1] + X_(rr) * Math.cos(a), c[2] + X_(rr) * Math.sin(a)];
    K.use(
      F1,
      name,
      () => {
        if (L === 2) {
          K.rev([...head(-1), ...head(1)], { n, crease: 1.2 }, c);
          return;
        }
        K.rev(head(-1), { n, crease: 1.2 }, c);
        for (let i = 0; i < fr.length - 1; i++)
          if (i % 2 === 0)
            K.rev(
              [
                [mix(a0, a1, fr[i]), r],
                [mix(a0, a1, fr[i + 1]), r],
              ],
              { n, crease: 1.2 },
              c,
            );
      },
      { age: o.age ?? 0.25, tint: tone },
    );
    if (L < 2) {
      K.use(
        F1,
        name + '-courses',
        () => {
          K.rev(head(1), { n, crease: 1.2 }, c);
          for (let i = 1; i < fr.length - 1; i += 2)
            K.rev(
              [
                [mix(a0, a1, fr[i]), r],
                [mix(a0, a1, fr[i + 1]), r],
              ],
              { n, crease: 1.2 },
              c,
            );
        },
        { age: (o.age ?? 0.25) + 0.1, tint: tone.map((v, i) => v * [0.86, 0.85, 0.83][i]) },
      );
      //
      if (L < 2)
        K.use(
          'steel',
          name + '-seams',
          () => {
            if (L === 0)
              for (const f of fr) {
                const x = mix(a0, a1, f);
                K.rev(
                  [
                    [x - 0.18, r * 0.99],
                    [x - 0.1, r + 0.07],
                    [x + 0.1, r + 0.07],
                    [x + 0.18, r * 0.99],
                  ],
                  { n },
                  c,
                );
              }
            for (let i = 0; i < fr.length - 1; i++)
              for (let j = 0; j < (L ? 3 : 6); j++) {
                const a = ((j + i * 0.37 + seedI * 0.1) / (L ? 3 : 6)) * TAU;
                K.beam(
                  at(mix(a0, a1, fr[i]), r, a),
                  at(mix(a0, a1, fr[i + 1]), r, a),
                  pick(0.13, 0.2, 0.2),
                  pick(0.06, 0.12, 0.1),
                  radial(a),
                  RECT,
                  1,
                  false,
                );
              }
            //
            if (L === 0)
              for (const sg of [-1, 1]) {
                const H = head(sg, r - 0.02);
                for (let j = 0; j < 12; j++) {
                  const a = ((j + 0.5) / 12) * TAU;
                  K.sweep(
                    H.filter((_, q) => (sg < 0 ? q : nd - q) >= 2).map(([x, rr]) => at(x, rr + 0.03, a)),
                    0.07,
                    0.05,
                    radial(a),
                    RECT,
                    { caps: false },
                  );
                }
              }
          },
          { tint: [0.9, 0.88, 0.86], age: 0.3 },
        );
      //
      K.use(
        'anodised',
        name + '-heads',
        () => {
          for (const sg of [-1, 1]) {
            const e = sg < 0 ? x0 : x1,
              m = Math.max(0.9, r * 0.24),
              hx = (f) => e - sg * dm * (1 - Math.sqrt(1 - f * f));
            const ord = (P) => {
              const Q = P.map(([d, rr]) => [e + sg * d, rr]);
              return sg < 0 ? Q.reverse() : Q;
            };
            K.rev(
              ord([
                [-dm * 0.3, m],
                [0.25, m],
                [0.25, m + 0.3],
                [0.6, m + 0.3],
                [0.6, m * 0.7],
                [0.9, m * 0.6],
                [0.9, 0],
              ]),
              { n: 16 },
              c,
            );
            if (L === 0)
              for (let j = 0; j < 10; j++) {
                const a = (j / 10) * TAU;
                K.beam(at(e + sg * 0.55, m + 0.15, a), at(e + sg * 0.72, m + 0.15, a), 0.06, 0.06, radial(a), RECT);
              }
            const a = ((seedI % 8) / 8) * TAU + (sg > 0 ? 2 : 0),
              f = 0.62;
            K.rod(at(hx(f) - sg * 0.6, r * f, a), at(hx(f) + sg * 0.9, r * f, a), Math.max(0.3, r * 0.08), K.C6);
            K.rod(at(hx(f) + sg * 0.9, r * f, a), at(hx(f) + sg * 0.9, r * 0.95, a), Math.max(0.2, r * 0.05), K.C6);
            K.rev(
              [
                [hx(f) - sg * 0.2, r * f],
                [hx(f), r * f + 0.12],
                [hx(f) + sg * 0.2, r * f],
              ].sort((p, q) => p[0] - q[0]),
              { n },
              c,
            );
            if (o.lines !== false && sg < 0)
              K.rod(at(hx(f) + sg * 0.9, r * 0.95, a), at(mix(a0, a1, 0.5), r + 0.5, a), Math.max(0.2, r * 0.05), K.C6);
          }
        },
        { tint: [0.8, 0.8, 0.82], contact: 0.3 },
      );
      //
      if (o.wrap && len > 6) {
        {
          const ci = seedI % 2 ? 0 : fr.length - 2,
            wa = mix(a0, a1, fr[ci]) + 0.4,
            wb = mix(a0, a1, fr[ci + 1]) - 0.4,
            ng = L ? 6 : 10;
          const gold = o.wrap === 'gold',
            W2 = K.batch(),
            fin2 = gold ? 'mli-gold' : 'mli-silver';
          for (let j = 0; j < ng; j++) {
            const t0 = (j / ng) * TAU + 0.12 / r,
              t1 = ((j + 1) / ng) * TAU - 0.12 / r,
              A_ = (u) => mix(t0, t1, u);
            W2.put((j * 3 + seedI) % 4 === 0 ? 1 : 0, () =>
              K.tile(
                (u, v, h) => at(mix(wa, wb, v), r + h / k, A_(u)),
                X_(L ? 0.25 : 0.16),
                3,
                1,
                L ? 0 : X_(0.3),
                (u) => radial(A_(u)),
              ),
            );
          }
          const tb = gold ? [0.8, 0.76, 0.72] : [0.78, 0.78, 0.79];
          W2.flush([
            [fin2, name + '-wrap', { tint: tb, age: 0.35 }],
            [fin2, name + '-wrap-b', { tint: tb.map((v) => v * 0.9), age: 0.4 }],
          ]);
        }
      }
      K.use(
        o.band ?? 'steel',
        name + '-bands',
        () => {
          for (const f of [0.2, 0.78]) {
            const x = mix(a0, a1, f),
              w = Math.max(0.3, r * 0.065);
            K.rev(
              L
                ? [
                    [x - w, r + 0.3],
                    [x + w, r + 0.3],
                  ]
                : K.hoop(x, r + 0.1, 2 * w, 0.5),
              { n },
              c,
            );
          }
        },
        { age: 0.2 },
      );
    }
  };
  //
  const wins = { lit: [], dark: [], frame: [] };
  K.windows = (c, along, across, n, cols, rows, dx = 2.2, dy = 3.4, litP = 0.3, lite = false) => {
    if (L > 1) return;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const p = madd(madd(c, along, (i - (cols - 1) / 2) * dx), across, (j - (rows - 1) / 2) * dy);
        const lit = b.r() < litP;
        //
        if (L === 1) {
          if (i % 2 === 0) (lit || b.r() < 0.3 ? wins.lit : wins.dark).push([p, along, across, n]);
          continue;
        }
        if (!lite) wins.frame.push([p, along, across, n]);
        (lit ? wins.lit : wins.dark).push([p, along, across, n]);
      }
    }
  };
  K.flushWindows = () => {
    const slab = ([p, a, c, n], w, h, d0, d1) => {
      const Q = (d) =>
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([i, j]) => madd(madd(madd(p, a, (i * w) / 2), c, (j * h) / 2), n, d));
      K.hex([...Q(d0), ...Q(d1)]);
    };
    if (wins.frame.length)
      K.use('anodised', 'window-frames', () => wins.frame.forEach((w) => slab(w, 0.58, 0.8, -0.15, 0.05)));
    if (L === 1) {
      const pane = ([p, a, c2, n]) => {
        const q = madd(p, n, 0.12),
          w = 0.36,
          h = 0.42;
        K.quad(
          madd(madd(q, a, -w), c2, -h),
          madd(madd(q, a, w), c2, -h),
          madd(madd(q, a, w), c2, h),
          madd(madd(q, a, -w), c2, h),
          n,
        );
      };
      if (wins.dark.length)
        K.use('paint-black', 'glazing', () => wins.dark.forEach(pane), { role: 'glass', keep: true });
      if (wins.lit.length)
        K.use('paint-black', 'lit-glazing', () => wins.lit.forEach(pane), {
          role: 'window',
          emit: [1.6, 1.2, 0.8],
          keep: true,
        });
    } else {
      if (wins.dark.length)
        K.use('paint-black', 'glazing', () => wins.dark.forEach((w) => slab(w, 0.4, 0.6, -0.1, 0.08)), {
          role: 'glass',
        });
      if (wins.lit.length)
        K.use('paint-black', 'lit-glazing', () => wins.lit.forEach((w) => slab(w, 0.4, 0.6, -0.1, 0.08)), {
          role: 'window',
          emit: [1.6, 1.2, 0.8],
        });
    }
    wins.frame = [];
    wins.lit = [];
    wins.dark = [];
  };
  //
  K.port = (p, dir, r = 2.2, up = AX) => {
    K.use('paint-grey', 'dock-collar', () =>
      K.latheAt(
        p,
        dir,
        [
          [r * 1.5, -1.5],
          [r * 1.5, 0.4],
          [r * 1.05, 1.2],
          [r, 2.6],
          [0, 2.6],
        ],
        { n: 24 },
      ),
    );
    K.use(
      'anodised',
      'dock-ring',
      () =>
        K.latheAt(
          p,
          dir,
          [
            [r * 0.95, 2.3],
            [r * 1.2, 2.4],
            [r * 1.2, 3.2],
            [r * 0.8, 3.2],
            [r * 0.8, 2.7],
            [0, 2.7],
          ],
          { n: 24 },
        ),
      { contact: 0.6 },
    );
    if (L === 0) {
      const s = norm(cross(dir, perp(dir, up))),
        t = cross(s, dir);
      K.use('paint-safety', 'dock-marking', () => {
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * TAU,
            d = add(mul(s, Math.cos(a)), mul(t, Math.sin(a)));
          K.beam(madd(madd(p, d, r * 1.05), dir, 3.2), madd(madd(p, d, r * 1.05), dir, 3.7), 0.25, 0.1, d);
        }
      });
      K.use(
        'anodised-gold',
        'handrail',
        () => {
          for (const sg of [-1, 1]) {
            const o = madd(p, s, sg * (r * 1.5 + 1.2));
            K.rod(madd(madd(o, t, -1.5), dir, 0.15), madd(madd(o, t, 1.5), dir, 0.15), 0.04, K.C6);
            for (const e of [-1.5, 0, 1.5])
              K.rod(madd(madd(o, t, e), dir, -0.2), madd(madd(o, t, e), dir, 0.15), 0.04, K.C6);
          }
        },
        { contact: 1 },
      );
      K.use(
        'paint-white',
        'dock-lamp',
        () => {
          for (const sg of [-1, 1]) K.obox(madd(madd(p, t, sg * r * 1.35), dir, 0.6), s, t, 0.25, 0.15, 0.15);
        },
        { role: 'lamp', emit: [4, 4, 3.6] },
      );
    }
    return madd(p, dir, 3.2);
  };
  //
  K.rcs = (name, p, out, ex) => {
    const s = norm(cross(ex, out));
    K.use('paint-grey', 'rcs-pod', () => K.obox(madd(p, out, 0.8 * k), ex, out, 2.2 * k, 1.6 * k, 1.6 * k, K.CH));
    const tip = madd(madd(p, out, 1.4 * k), ex, 3.6 * k);
    if (L < 2)
      K.use(
        'furnace-alloy',
        'rcs-nozzle',
        () => {
          K.rod(madd(tip, ex, -1.6 * k), tip, 0.5 * k, K.C8, 0.9 * k);
          K.rod(
            madd(madd(p, out, 1.2 * k), s, 1.4 * k),
            madd(madd(p, out, 1.2 * k), s, 2.6 * k),
            0.4 * k,
            K.C8,
            0.7 * k,
          );
          K.rod(
            madd(madd(p, out, 1.2 * k), s, -1.4 * k),
            madd(madd(p, out, 1.2 * k), s, -2.6 * k),
            0.4 * k,
            K.C8,
            0.7 * k,
          );
        },
        { age: 0.3 },
      );
    b.socket(name, 'thruster', tip, ex, out, 0.9 * k);
  };
  //
  K.berth = (name, p, out) => {
    const x = perp(out, AX);
    K.use('paint-grey', 'berth-pad', () => K.obox(madd(p, out, 0.5 * k), x, out, 3.5 * k, 1.5 * k, 3 * k, K.CH), {
      contact: 0.5,
    });
    K.use(
      'anodised',
      'berth-pin',
      () => {
        K.rod(madd(p, out, 1.5 * k), madd(p, out, 4 * k), 1.3 * k, K.C12, 1.0 * k);
        K.rod(madd(p, out, 4 * k), madd(p, out, 4.6 * k), 1.6 * k);
      },
      { contact: 0.8 },
    );
    if (L < 2)
      K.use('paint-safety', 'berth-marking', () => {
        for (const s of [-1, 1]) K.obox(madd(madd(p, out, 2.02 * k), x, s * 2.8 * k), x, out, 0.25 * k, 0.06, 1.2 * k);
      });
    b.socket(name, 'grapple', madd(p, out, 4.6 * k), out, x, 1.6 * k);
    b.zone('handling', p, 10 * k, 0.8);
  };
  return K;
}
