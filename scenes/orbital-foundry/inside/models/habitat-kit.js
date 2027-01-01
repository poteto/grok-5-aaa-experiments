//
import * as C from './core.js';
const { add, sub, mul, madd, dot, cross, norm, len, dist, mix, perp, TAU } = C;

export function kit(b) {
  const part0 = b._part.bind(b);
  let open = false;
  b._part = (fl, ext) => {
    if (open) return b.cur;
    open = true;
    return part0(fl, ext);
  };
  const mats = {};
  const ops = new Map();
  const K = { b, lod: b.lod };
  K.L = (a, c, d) => (b.lod === 0 ? a : b.lod === 1 ? c : d);
  K.def = (key, finish, name, o = {}) => {
    mats[key] = { finish, o: { name, keep: true, age: 0.22, ...o } };
    return key;
  };
  //
  let scope = '';
  K.scope = (s) => {
    scope = s ? ':' + s : '';
  };
  K.on = (key, fn) => {
    const id = b.group + '|' + key + scope;
    let e = ops.get(id);
    if (!e) ops.set(id, (e = { key, group: b.group, scope, fns: [] }));
    e.fns.push([b.m, fn]);
  };
  K.flush = () => {
    const m0 = b.m,
      g0 = b.group;
    for (const e of ops.values()) {
      if (!mats[e.key]) throw new Error('no material ' + e.key);
      const { finish, o } = mats[e.key];
      b.group = e.group;
      b.mat(finish, { ...o, name: o.name + e.scope });
      open = false;
      for (const [m, fn] of e.fns) {
        b.m = m;
        fn(b);
      }
      open = false;
    }
    ops.clear();
    b.m = m0;
    b.group = g0;
  };
  const ensure = () => {
    if (!open) b._part(0);
  };
  //
  K.face = (P, inside) => {
    ensure();
    let n = [0, 0, 0];
    for (let i = 1; i < P.length - 1; i++) n = add(n, cross(sub(P[i], P[0]), sub(P[i + 1], P[0])));
    if (len(n) < 1e-10) return;
    n = norm(n);
    if (dot(n, sub(P[0], inside)) < 0) {
      P = P.slice().reverse();
      n = mul(n, -1);
    }
    const u = norm(sub(P[1], P[0])),
      v = cross(n, u);
    const ids = P.map((p) => {
      const d = sub(p, P[0]);
      return b._v(p, n, dot(d, u), dot(d, v), 0);
    });
    for (let i = 1; i < ids.length - 1; i++) b._t(ids[0], ids[i], ids[i + 1]);
  };
  K.quad = (P, n) => {
    //
    ensure();
    const g = cross(sub(P[2], P[0]), sub(P[3], P[1]));
    if (dot(g, n) < 0) P = [P[0], P[3], P[2], P[1]];
    const w = dist(P[0], P[1]),
      h = dist(P[1], P[2]);
    const a = b._v(P[0], n, 0, 0),
      c = b._v(P[1], n, w, 0),
      d = b._v(P[2], n, w, h),
      e = b._v(P[3], n, 0, h);
    b._t(a, c, d);
    b._t(a, d, e);
  };
  //
  K.obox = (c, X, Y, Z, skipBack = false) => {
    const V = [];
    for (let i = 0; i < 8; i++) V.push(madd(madd(madd(c, X, i & 1 ? 1 : -1), Y, i & 2 ? 1 : -1), Z, i & 4 ? 1 : -1));
    const F = [
      [0, 1, 3, 2],
      [4, 5, 7, 6],
      [0, 1, 5, 4],
      [2, 3, 7, 6],
      [0, 2, 6, 4],
      [1, 3, 7, 5],
    ];
    F.forEach((f, i) => {
      if (!(skipBack && i === 0))
        K.face(
          f.map((k) => V[k]),
          c,
        );
    });
  };
  //
  K.hex = (A, B, caps = true) => {
    const c = mul([...A, ...B].reduce(add), 1 / 8);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      K.face([A[i], A[j], B[j], B[i]], c);
    }
    if (caps || b.lod < 2) {
      K.face(A, c);
      K.face(B, c);
    }
  };
  //
  K.beam = (a, c, w, h = w, up = [0, 1, 0], caps = true) => {
    const d = norm(sub(c, a)),
      y = perp(d, up),
      x = cross(d, y);
    const R = (p) =>
      [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
      ].map(([i, j]) => madd(madd(p, x, (i * w) / 2), y, (j * h) / 2));
    K.hex(R(a), R(c), caps);
  };
  //
  K.rod = (a, c, r0, r1 = r0, n = 8, caps = false) => {
    ensure();
    const L = dist(a, c);
    if (L < 1e-6) return;
    const d = mul(sub(c, a), 1 / L),
      x = perp(d),
      y = cross(d, x),
      sl = (r0 - r1) / L;
    const base = b.ID.length;
    const A = [],
      B = [];
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * TAU,
        r = madd(mul(x, Math.cos(t)), y, Math.sin(t)),
        nn = norm(madd(r, d, sl));
      const p = madd(a, r, r0),
        q = madd(c, r, r1);
      b._v(p, nn, t * r0, 0);
      b._v(q, nn, t * r0, L);
      if (i < n) {
        A.push(p);
        B.push(q);
      }
    }
    for (let i = 0; i < n; i++) {
      const k = base + 2 * i;
      b._t(k, k + 2, k + 3);
      b._t(k, k + 3, k + 1);
    }
    if (caps || b.lod < 2) {
      const m = mix(a, c, 0.5);
      K.face(A, m);
      K.face(B, m);
    }
  };
  //
  K.slab = (O, I, crease = 0.7, far = false) => {
    ensure();
    const nj = O.length,
      ni = O[0].length;
    let sgn = 0;
    for (let jj = 0; jj < nj - 1; jj++)
      for (let ii = 0; ii < ni - 1; ii++)
        sgn += dot(
          cross(sub(O[jj + 1][ii + 1], O[jj][ii]), sub(O[jj + 1][ii], O[jj][ii + 1])),
          sub(mix(O[jj][ii], O[jj + 1][ii + 1], 0.5), mix(I[jj][ii], I[jj + 1][ii + 1], 0.5)),
        );
    b.skin(O, { flip: sgn < 0, crease });
    if (far === true) return;
    if (!far) b.skin(I, { flip: sgn >= 0, crease, merge: true, noEdge: true });
    const cell = (jj, ii) => mix(mix(O[jj][ii], O[jj + 1][ii + 1], 0.5), mix(I[jj][ii], I[jj + 1][ii + 1], 0.5), 0.5);
    for (let ii = 0; ii < ni - 1; ii++) {
      K.face([O[0][ii], O[0][ii + 1], I[0][ii + 1], I[0][ii]], cell(0, ii));
      K.face([O[nj - 1][ii], O[nj - 1][ii + 1], I[nj - 1][ii + 1], I[nj - 1][ii]], cell(nj - 2, ii));
    }
    for (let jj = 0; jj < nj - 1; jj++) {
      K.face([O[jj][0], O[jj + 1][0], I[jj + 1][0], I[jj][0]], cell(jj, 0));
      K.face([O[jj][ni - 1], O[jj + 1][ni - 1], I[jj + 1][ni - 1], I[jj][ni - 1]], cell(jj, ni - 2));
    }
  };
  //
  //
  K.lathe = (prof, n, o = {}) => {
    const q = b.q;
    b.q = 1;
    b.lathe(prof, { n, ...o });
    b.q = q;
  };
  K.rev = (a, dir, prof, n = 16, o = {}) =>
    b.on(
      a,
      dir,
      () =>
        K.lathe(
          prof.map(([s, r]) => [r, s]),
          n,
          o,
        ),
      o.z,
    );
  //
  K.grid = (f, s0, s1, t0, t1, ns, nt, off = 0) =>
    lin(ns, (x) => lin(nt, (y) => f(mix(s0, s1, x), mix(t0, t1, y), off)));
  return K;
}
export const lin = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n, i));
