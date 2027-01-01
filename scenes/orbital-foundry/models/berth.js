//
//
//
import * as C from './core.js';
const {
  Builder,
  keys,
  spline,
  fillet,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  dist,
  norm,
  mix,
  clamp,
  smooth,
  perp,
  TAU,
} = C;
const PI = Math.PI,
  H = PI / 2;

export const VARIANTS = ['clamp-a', 'clamp-b', 'node-a', 'node-b', 'span', 'service-a', 'service-b', 'service-c'];
export const PARAMS = {
  variant: 'clamp-a',
  length: 60, //
  height: 1, //
  spread: 1, //
  bays: 1, //
  bend: 0, //
  heavy: 0, //
  sill: 0, //
  deck: 0, //
  weathering: 0, //
};
//
export const KIT = {
  girderDepth: 5.4,
  girderWidth: 3.8,
  chordGauge: 1.95,
  gauge: [1.6, 2.4],
  frame: 5.1,
  nodeReach: 9,
  socketSize: 2.6,
};

const AGE = {
  'clamp-a': 0.36,
  'clamp-b': 0.41,
  'node-a': 0.43,
  'node-b': 0.39,
  span: 0.35,
  'service-a': 0.31,
  'service-b': 0.37,
  'service-c': 0.33,
};

let b, K, Q, R; //

//
//
const LIGHT = [0.72, 0.735, 0.76],
  CAST = [0.58, 0.6, 0.63],
  OCHRE = [0.85, 0.95, 1];
const soft = (o) => (o.contact === undefined ? o : { ...o, contact: +(o.contact * 0.6).toFixed(2) });
const M = {
  cast: (n = 'casting', o = {}) => b.mat('paint-white', { name: n, contact: 0.08, tint: CAST, ...soft(o) }),
  gird: (n = 'girder', o = {}) => b.mat('paint-white', { name: n, contact: 0.06, tint: LIGHT, ...soft(o) }),
  mach: (n = 'machined', o = {}) => b.mat('anodised', { name: n, contact: 0.2, age: A(-0.06), ...soft(o) }),
  wear: (n = 'bearing', o = {}) => b.mat('brushed', { name: n, contact: 0.45, age: A(-0.08), ...soft(o) }),
  safe: (n = 'hazard', o = {}) => b.mat('paint-safety', { name: n, contact: 0.3, tint: OCHRE, ...soft(o) }),
  pad: (n = 'pad', o = {}) =>
    b.mat('paint-grey', { name: n, contact: 0.6, tint: [0.62, 0.62, 0.64], flags: 2, ...soft(o) }),
  dark: (n = 'housing', o = {}) =>
    b.mat('paint-grey', { name: n, contact: 0.08, tint: [0.85, 0.86, 0.88], ...soft(o) }),
  white: (n = 'shell', o = {}) => b.mat('paint-white', { name: n, contact: 0.05, age: A(-0.04), ...soft(o) }),
};
let base = 0.37;
const A = (d) => +clamp(base + d * 0.6, 0.3, 0.45).toFixed(3);
const lodk = (a, c, d) => [a, c, d][Q];
const keep = (fn) => {
  const d = b.def;
  fn();
  b.def = d;
};

//
//
function sect(w, h, c = 0.2) {
  //
  const a = w / 2,
    e = h / 2,
    k = Math.min(a, e) * c;
  if (Q === 2)
    return [
      [a, -e],
      [a, e],
      [-a, e],
      [-a, -e],
    ];
  if (Q === 1 || k < 0.05)
    return [
      [a, -e + k],
      [a, e - k],
      [a - k, e],
      [-a + k, e],
      [-a, e - k],
      [-a, -e + k],
      [-a + k, -e],
      [a - k, -e],
    ];
  const o = [],
    C4 = [
      [1, -1],
      [1, 1],
      [-1, 1],
      [-1, -1],
    ];
  C4.forEach(([sx, sy], i) => {
    for (let j = 0; j < 3; j++) {
      const t = (i - 1 + j / 2) * H;
      o.push([sx * (a - k) + k * Math.cos(t), sy * (e - k) + k * Math.sin(t)]);
    }
  });
  return o;
}
//
function gsect(w, h, o = {}) {
  const a = w / 2,
    e = h / 2;
  if (Q === 2 || (Q === 1 && h < 1.5))
    return [
      [a, -e],
      [a, e],
      [-a, e],
      [-a, -e],
    ];
  const t = o.t ?? clamp(h * 0.07, 0.07, 0.24),
    c = o.web ?? clamp(w * 0.08, 0.06, 0.2);
  return [
    [-a, -e],
    [a, -e],
    [a, -e + t],
    [c, -e + t],
    [c, e - t],
    [a, e - t],
    [a, e],
    [-a, e],
    [-a, e - t],
    [-c, e - t],
    [-c, -e + t],
    [-a, -e + t],
  ];
}
const rect = (w, h) => [
  [w / 2, -h / 2],
  [w / 2, h / 2],
  [-w / 2, h / 2],
  [-w / 2, -h / 2],
];
const tee = (w, h, t = 0.22) => {
  const a = w / 2,
    e = h / 2,
    f = h * t,
    c = (w * t) / 2;
  return Q
    ? rect(w * 0.8, h * 0.8)
    : [
        [-c, -e],
        [c, -e],
        [c, e - f],
        [a, e - f],
        [a, e],
        [-a, e],
        [-a, e - f],
        [-c, e - f],
      ];
};

//
//
function limb(P, size, o = {}) {
  const n = o.n ?? 6;
  if (o.poly) {
    P = fillet(P, o.poly, 2);
    o = { ...o, raw: true };
  }
  const coarse =
    o.poly && Q === 2 && P.length > 3 ? P.filter((_, i) => i === 0 || i === P.length - 1 || i % 3 === 2) : null;
  const path = coarse ?? (o.raw ? P : spline(P, Math.max(1, Math.round(n * lodk(1, 0.5, 0.25)))));
  const ref = o.raw || Q === 0 ? (o.raw ? P : path) : spline(P, Math.max(2, n));
  const side = o.side ?? [0, 0, 1],
    sz = typeof size === 'function' ? size : keys(size);
  const prof = o.prof ?? ((w, h) => gsect(w, h, o));
  const frames = (pts) => {
    const S = [0];
    for (let i = 1; i < pts.length; i++) S.push(S[i - 1] + dist(pts[i], pts[i - 1]));
    const L = S[S.length - 1];
    return {
      L,
      fr: pts.map((p, i) => {
        const T = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)])),
          X = perp(T, side),
          t = S[i] / L,
          [w, h] = sz(t);
        return { p, T, X, Y: cross(X, T), t, w, h };
      }),
    };
  };
  const { L, fr: rf } = frames(ref),
    fr = ref === path ? rf : frames(path).fr; //
  const at = (t) => {
    let i = 0;
    while (i < rf.length - 2 && rf[i + 1].t < t) i++;
    const A0 = rf[i],
      B0 = rf[i + 1],
      u = clamp((t - A0.t) / (B0.t - A0.t || 1));
    const [w, h] = sz(t);
    const T = norm(mix(A0.T, B0.T, u)),
      X = perp(T, side);
    return { p: mix(A0.p, B0.p, u), T, X, Y: cross(X, T), t, w, h };
  };
  const ring = (f, pr) => pr.map(([x, y]) => add(f.p, add(mul(f.X, x), mul(f.Y, y))));
  if (o.build !== false)
    b.loft(
      fr.map((f) => ring(f, prof(f.w, f.h, f.t))),
      { crease: o.crease ?? 0.55, caps: o.caps },
    );
  const sw = (t0, t1, pf, oo = {}) => {
    //
    const cnt = Math.max(1, Math.ceil((t1 - t0) * (o.poly ? (Q === 2 ? 1 : 5) : fr.length - 1)));
    const rr = [];
    let ts = [...Array(cnt + 1)].map((_, i) => mix(t0, t1, i / cnt));
    if (o.poly) {
      ts = ts.filter((t) => fr.every((f) => Math.abs(f.t - t) > 0.01 || t === t0 || t === t1));
      for (const f of fr) if (f.t > t0 + 0.005 && f.t < t1 - 0.005) ts.push(f.t);
      ts.sort((p, q) => p - q);
    }
    for (const t of ts) {
      const f = at(t);
      rr.push(ring(f, pf(f.w, f.h, (t - t0) / (t1 - t0), f)));
    }
    b.loft(rr, { crease: 0.55, ...oo });
  };
  return {
    fr,
    at,
    L,
    sw,
    ring,
    pt: (t, x, y) => {
      const f = at(t);
      return add(f.p, add(mul(f.X, x), mul(f.Y, y)));
    },
  };
}
//
function onLimb(l, t, fn) {
  const f = l.at(t);
  b.with(() => {
    basisTo(f.p, f.X, f.Y, f.T);
    fn(f);
  });
}
//
function basisTo(p, X, Y, Z) {
  if (dot(cross(X, Y), Z) < 0) X = mul(X, -1);
  //
  b.frame(p, Y, Z);
}
//
function stiffen(l, t0, t1, pitch = 1.6, o = {}) {
  if (Q) return;
  const n = Math.max(1, Math.round(((t1 - t0) * l.L) / pitch));
  batch(() => {
    for (let i = 0; i <= n; i++) {
      const f = l.at(mix(t0, t1, i / n)),
        t = o.t ?? clamp(f.h * 0.07, 0.07, 0.24);
      member(madd(f.p, f.Y, -f.h / 2 + t), madd(f.p, f.Y, f.h / 2 - t), rect(f.w * 0.9, o.th ?? 0.09), f.T);
    }
  });
}

//
function collar(l, t, lenM, grow = 0.3, c = 0.25) {
  l.sw(clamp(t - lenM / 2 / l.L), clamp(t + lenM / 2 / l.L), (w, h) => sect(w + grow, h + grow, c));
}

//
function stack(st, o = {}) {
  const rings = st.map(([y, w, d, cx = 0, cz = 0]) =>
    (o.prof ? o.prof(w, d) : sect(w, d, o.c ?? 0.3)).map(([x, z]) => [cx + x, y, cz + z]),
  );
  b.loft(rings, { crease: o.crease ?? 0.6, caps: o.caps });
}
//
const rev = (c, ax, prof, o) => b.on(c, ax, () => b.lathe(prof, o));
const disc = (c, ax, r, len2, o = {}) =>
  rev(
    c,
    ax,
    [
      [0, -len2 / 2],
      [r, -len2 / 2],
      [r, len2 / 2],
      [0, len2 / 2],
    ],
    { round: Q ? 0 : Math.min(len2, r) * 0.15, rn: 1, n: o.n ?? 24, ...o },
  );

//
function bolts(c, ax, rad, n, s = 0.12) {
  if (Q) return;
  b.on(c, ax, () => {
    b._part();
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * TAU;
      stud(rad * Math.cos(a), rad * Math.sin(a), s);
    }
  });
}
function stud(x, z, s, y = 0) {
  const lo = [],
    hi = [];
  for (let k = 0; k < 6; k++) {
    const a = (-k / 6) * TAU;
    lo.push([x + s * Math.cos(a), y, z + s * Math.sin(a)]);
    hi.push([x + s * 0.75 * Math.cos(a), y + s * 0.9, z + s * 0.75 * Math.sin(a)]);
  }
  b.skin([lo, hi], { wrapI: true, merge: true, crease: 0.3 });
  b.cap(hi, [0, 1, 0]);
}
//
const plate = (O, z0, z1, r = 0.3, bv = 0.08) => b.extrude(fillet(O, r, Q ? 1 : 3, true), z0, z1, { b: bv });
//
function plane(o, X, Y, fn) {
  b.with(() => {
    b.frame(o, Y, cross(X, Y));
    fn();
  });
}
//
function pipe(P, r, bend = r * 3) {
  b.tube(fillet(P, bend, lodk(5, 3, 1)), r, { smooth: false, n: lodk(12, 8, 5) });
}

//
function batch(fn, ext = [0, 0]) {
  b._part(0, ext);
  fn();
}
function quad(p0, p1, p2, p3, inside) {
  let n = cross(sub(p2, p0), sub(p3, p1));
  const l2 = len(n);
  if (l2 < 1e-10) return;
  n = mul(n, 1 / l2);
  const flip = dot(n, sub(p0, inside)) < 0;
  if (flip) n = mul(n, -1);
  const lu = dist(p0, p1),
    lv = dist(p0, p3);
  const a = b._v(p0, n, 0, 0, 0),
    c = b._v(p1, n, lu, 0, 0),
    d = b._v(p2, n, lu, lv, 0),
    e = b._v(p3, n, 0, lv, 0);
  if (flip) {
    b._t(a, d, c);
    b._t(a, e, d);
  } else {
    b._t(a, c, d);
    b._t(a, d, e);
  }
}
function tri(p0, p1, p2, inside) {
  let n = cross(sub(p1, p0), sub(p2, p0));
  const l2 = len(n);
  if (l2 < 1e-10) return;
  n = mul(n, 1 / l2);
  const flip = dot(n, sub(p0, inside)) < 0;
  if (flip) n = mul(n, -1);
  const A0 = b._v(p0, n, 0, 0, 0),
    B0 = b._v(p1, n, dist(p0, p1), 0, 0),
    C0 = b._v(p2, n, 0, dist(p0, p2), 0);
  if (flip) b._t(A0, C0, B0);
  else b._t(A0, B0, C0);
}
//
const CAPS = new Map();
function member(p, q, pr, up = [0, 0, 1]) {
  const T = norm(sub(q, p)),
    Y = perp(T, up),
    X = cross(Y, T);
  const R0 = pr.map(([x, y]) => add(p, add(mul(X, x), mul(Y, y)))),
    R1 = pr.map(([x, y]) => add(q, add(mul(X, x), mul(Y, y))));
  const L = dist(p, q),
    n = pr.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      dx = pr[j][0] - pr[i][0],
      dy = pr[j][1] - pr[i][1],
      w = Math.hypot(dx, dy);
    if (w < 1e-6) continue;
    const nn = add(mul(X, dy / w), mul(Y, -dx / w));
    const v0 = b._v(R0[i], nn, 0, 0, 0),
      v1 = b._v(R1[i], nn, L, 0, 0),
      v2 = b._v(R1[j], nn, L, w, 0),
      v3 = b._v(R0[j], nn, 0, w, 0);
    b._t(v0, v2, v1);
    b._t(v0, v3, v2);
  }
  {
    const key = pr.map((v) => v[0].toFixed(3) + ' ' + v[1].toFixed(3)).join();
    let tr = CAPS.get(key);
    if (!tr) CAPS.set(key, (tr = C.triangulate(pr)));
    const s1 = b.ID.length;
    R1.forEach((r, i) => b._v(r, T, pr[i][0], pr[i][1], 0));
    const mt = mul(T, -1),
      s0 = b.ID.length;
    R0.forEach((r, i) => b._v(r, mt, pr[i][0], pr[i][1], 0));
    for (let i = 0; i < tr.length; i += 3) {
      b._t(s1 + tr[i], s1 + tr[i + 1], s1 + tr[i + 2]);
      b._t(s0 + tr[i], s0 + tr[i + 2], s0 + tr[i + 1]);
    }
  }
}
//
function slab(P, nrm, th) {
  const c = mul(P.reduce(add), 1 / P.length),
    F = P.map((p) => madd(p, nrm, th / 2)),
    B = P.map((p) => madd(p, nrm, -th / 2));
  for (let i = 0; i < P.length; i++) {
    const j = (i + 1) % P.length;
    quad(B[i], B[j], F[j], F[i], c);
  }
  for (let i = 1; i < P.length - 1; i++) {
    tri(F[0], F[i], F[i + 1], c);
    tri(B[0], B[i], B[i + 1], c);
  }
}
//
function boltAt(p, n, s = 0.06) {
  const x = perp(n, [0, 1, 0]),
    y = cross(n, x),
    top = madd(p, n, s * 0.8),
    c = madd(p, n, s * 0.3);
  const r = [0, 1, 2, 3, 4, 5].map((k) => add(mul(x, s * Math.cos((k * PI) / 3)), mul(y, s * Math.sin((k * PI) / 3))));
  const lo = r.map((v) => madd(add(p, v), n, -0.02)),
    hi = r.map((v) => madd(top, v, 0.7));
  for (let k = 0; k < 6; k++) {
    const j = (k + 1) % 6;
    quad(lo[k], lo[j], hi[j], hi[k], c);
  }
  quad(hi[0], hi[1], hi[2], hi[3], c);
  quad(hi[0], hi[3], hi[4], hi[5], c);
  quad(lo[0], lo[1], lo[2], lo[3], c);
  quad(lo[0], lo[3], lo[4], lo[5], c);
}
//
function gusset(c, T, I, N, l, h, th = 0.08) {
  const P = [
    [-l, -h * 0.3],
    [l, -h * 0.3],
    [l, h * 0.15],
    [l * 0.45, h],
    [-l * 0.45, h],
    [-l, h * 0.15],
  ].map(([u, v]) => add(c, add(mul(T, u), mul(I, v))));
  slab(P, N, th);
}
const braceP = (s) =>
  Q === 2 ? rect(s, s) : Q === 1 ? rect(s * 0.85, s * 0.85) : gsect(s, s * 1.15, { t: s * 0.18, web: s * 0.12 });

//
//
function truss(P, size, o = {}) {
  const l = limb(P, size, { ...o, build: false });
  const f0 = l.at(0.5),
    dim = Math.min(f0.w, f0.h),
    cs = o.chord ?? clamp(dim * 0.17, 0.22, 0.55),
    bs = o.brace ?? cs * 0.55;
  const [s0, s1] = o.solid ?? [0.1, 0.1];
  const tA = s0 * 0.8,
    tB = 1 - s1 * 0.8;
  let nb = Math.max(2, Math.round(((tB - tA) * l.L) / ((o.pitch ?? 1.05) * f0.h)));
  if (Q) nb = Math.max(2, Math.ceil(nb * (Q === 2 ? 0.4 : 0.8)));
  const corner = (f, i, j, k = 1) => add(f.p, add(mul(f.X, ((i * f.w) / 2) * k), mul(f.Y, ((j * f.h) / 2) * k)));
  keep(() => {
    M.gird(o.name ?? 'chords');
    for (const i of [-1, 1])
      for (const j of [-1, 1])
        l.sw(0, 1, (w, h) =>
          (Q ? rect(cs * (Q === 2 ? 1.15 : 1), cs * 1.15) : gsect(cs, cs * 1.15, { t: cs * 0.2, web: cs * 0.12 })).map(
            ([x, y]) => [x + (i * w) / 2, y + (j * h) / 2],
          ),
        );
    //
    if (o.spine !== false && Q < 2) {
      M.dark('spine', { age: A(0.05) });
      l.sw(0, 1, (w, h) => sect(clamp(w * 0.22, 0.3, 0.8), clamp(h * 0.3, 0.3, 1.0), 0.5));
    }
    const F = [...Array(nb + 1)].map((_, k) => l.at(mix(tA, tB, k / nb)));
    M.gird('lacing', { age: A(0.04) });
    batch(() => {
      const bp = braceP(bs);
      for (let k = 0; k < nb; k++) {
        const a = F[k],
          c = F[k + 1],
          fl = (o.flip ? k + 1 : k) % 2 ? 1 : -1;
        for (const i of [-1, 1]) member(corner(a, i, -fl), corner(c, i, fl), bp, a.X);
        if (Q < 2 && o.lace === 'all')
          for (const j of [-1, 1]) member(corner(a, -fl, j), corner(c, fl, j), rect(bs * 0.8, bs * 0.8), a.Y);
      }
      for (let k = 1; k < nb; k++)
        if (o.posts !== false || o.lace !== 'all') {
          const a = F[k];
          if (o.posts !== false && Q < 2)
            for (const i of [-1, 1])
              member(corner(a, i, -1), corner(a, i, 1), Q ? rect(bs, bs) : tee(bs * 1.2, bs), mul(a.X, -i));
          if (Q < 2) for (const j of [-1, 1]) member(corner(a, -1, j), corner(a, 1, j), rect(bs * 1.6, bs * 0.6), a.Y);
        }
    });
    //
    //
    M.gird((o.name ?? 'girder') + '-webs', { age: A(-0.03) });
    const ends = [...(s0 > 0 ? [[0, s0]] : []), ...(s1 > 0 ? [[1 - s1, 1]] : []), ...(o.panels ?? [])];
    for (const [u0, u1] of ends) {
      if (Q === 2) l.sw(u0, u1, (w, h) => rect(w, h));
      else
        for (const i of [-1, 1])
          l.sw(u0, u1, (w, h) => rect(cs * 0.4, h + cs * 0.6).map(([x, y]) => [x + (i * w) / 2, y]));
      if (Q < 2)
        for (const j of [-1, 1])
          l.sw(u0, u0 + (u1 - u0) * 0.6, (w, h) => rect(w, cs * 0.35).map(([x, y]) => [x, y + (j * h) / 2]));
    }
    if (Q === 0) {
      M.cast('gussets');
      batch(() => {
        for (let k = 1; k < nb; k++) {
          const f = F[k];
          for (const i of [-1, 1])
            for (const j of [-1, 1])
              gusset(
                madd(corner(f, i, j), f.X, i * (cs * 0.5 + 0.03)),
                f.T,
                mul(f.Y, -j),
                f.X,
                cs * 1.5,
                cs * 1.4,
                0.06,
              );
        }
      });
    }
  });
  const nc = Math.max(1, Math.round(l.L / 9));
  for (let k = 0; k < nc; k++) {
    const a = l.at(k / nc),
      c = l.at((k + 1) / nc);
    b.colCapsule(a.p, c.p, Math.max(0.4, (a.w + a.h) / 4));
  }
  l.corner = (t, i, j) => corner(l.at(t), i, j);
  l.cs = cs;
  return l;
}

//
//
//
const G = KIT.chordGauge;
function flange(name, p, inward, up, reach = 2.2, ga = G, gc = G) {
  b.socket(name, 'mount', p, mul(inward, -1), up, KIT.socketSize);
  b.zone('handling', madd(p, inward, 0.5), 3.4, 0.5);
  b.on(
    p,
    inward,
    () =>
      keep(() => {
        const C4 = [
          [1, 1],
          [-1, 1],
          [-1, -1],
          [1, -1],
        ];
        M.cast('end-fitting');
        for (const [i, j] of C4) {
          const x = i * G,
            z = j * G,
            ex = i * ga,
            ez = j * gc;
          stack(
            Q === 2
              ? [
                  [0, 0.95, 0.95, x, z],
                  [reach * 0.6, 0.7, 0.7, ex, ez],
                ]
              : [
                  [0, 1.0, 1.0, x, z],
                  [0.25, 1.0, 1.0, x, z],
                  [0.38, 0.82, 0.82, x, z],
                  [reach * 0.55, 0.7, 0.7, mix(x, ex, 0.7), mix(z, ez, 0.7)],
                  [reach, 0.56, 0.56, ex, ez],
                ],
            { c: 0.4 },
          );
        }
        M.cast('end-frame');
        batch(() => {
          for (let k = 0; k < 4; k++) {
            const [i, j] = C4[k],
              [m, n] = C4[(k + 1) % 4];
            member([i * G, 0.22, j * G], [m * G, 0.22, n * G], rect(0.36, 0.4), [0, 1, 0]);
            if (Q < 2)
              member([i * G, 0.3, j * G], [m * mix(G, ga, 0.8), reach * 0.7, n * mix(G, gc, 0.8)], rect(0.22, 0.22), [
                Math.sign(i + m),
                0,
                Math.sign(j + n),
              ]);
          }
          if (Q === 0)
            for (const [i, j] of C4)
              member([i * G, 0.25, j * G * 0.6], [i * G * 0.6, 0.25, j * G], rect(0.35, 0.35), [0, 1, 0]);
        });
        if (Q === 0) {
          M.wear('coupling-bolts');
          batch(() => {
            for (const [i, j] of C4)
              for (const [u, v] of [
                [0.44, 0],
                [0, 0.44],
                [0.44, -0.25],
                [-0.25, 0.44],
              ])
                boltAt([i * (G + u), 0.25, j * (G + v)], [0, 1, 0], 0.045);
          });
          M.safe('alignment-mark', { keep: true });
          b.box([0, 0.22, G + 0.19], [0.5, 0.2, 0.03], 0);
        }
      }),
    up,
  );
}
const BASE_UP = [-1, 0, 0];
//
function foot(top = 3.6, r = 1.3) {
  flange('base', [0, 0, 0], [0, 1, 0], BASE_UP, 1.2);
  keep(() => {
    M.cast('hub');
    b.lathe(
      Q === 2
        ? [
            [0, top - 1.6],
            [r, top - 1.2],
            [r, top],
            [0, top],
          ]
        : [
            [0, top - 1.8],
            [r * 0.6, top - 1.8],
            [r, top - 1.1],
            [r, top],
            [0, top],
          ],
      { n: 32 },
    );
    M.gird('root-legs');
    const C4 = [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ];
    C4.forEach(([i, j]) => {
      const side = [-j * 0.707, 0, i * 0.707];
      const lg = limb(
        [
          [i * G, 0.5, j * G],
          [i * G * 0.85, top * 0.45, j * G * 0.85],
          [i * r * 0.55, top - 0.6, j * r * 0.55],
        ],
        [
          [0, [0.6, 0.8]],
          [0.5, [0.45, 0.6]],
          [1, [0.6, 1.1]],
        ],
        { side, n: 3 },
      );
      stiffen(lg, 0.4, 0.6, 1);
    });
    if (Q < 2)
      batch(() =>
        C4.forEach(([i, j], k) => {
          const [m, n] = C4[(k + 1) % 4];
          member([i * G, 0.5, j * G], [(i + m) * 0.3, top - 1.3, (j + n) * 0.3], rect(0.2, 0.2));
          member([m * G, 0.5, n * G], [(i + m) * 0.3, top - 1.3, (j + n) * 0.3], rect(0.2, 0.2));
        }),
      );
    M.dark('service-core');
    b.cyl(0.55, 0.2, top - 1.5, { n: 14, b: 0 });
  });
  b.colBox([0, top / 2, 0], [4.4, top, 4.4]);
}

//
function boss(c, ax, r, hw, o = {}) {
  rev(
    c,
    ax,
    [
      [0, -hw],
      [r, -hw],
      [r, hw],
      [0, hw],
    ],
    { n: o.n ?? 20, round: Q ? 0 : r * 0.12, rn: 1 },
  );
}
function pinCaps(c, ax, r, hw) {
  if (Q === 2) return;
  keep(() => {
    M.mach('pin-cap');
    for (const s of [-1, 1]) {
      const e = madd(c, ax, s * hw),
        d = mul(ax, s);
      rev(
        e,
        d,
        [
          [r * 0.62, -0.03],
          [r * 0.62, r * 0.1],
          [r * 0.3, r * 0.16],
          [r * 0.26, r * 0.3],
          [0, r * 0.3],
        ],
        { n: 16 },
      );
      bolts(madd(e, d, r * 0.11), d, r * 0.46, 8, r * 0.06);
    }
  });
}
function cheek(c, to, ax, r, off, th, r1 = r * 0.7) {
  const d = sub(to, c),
    dd = madd(d, ax, -dot(d, ax)),
    L = len(dd),
    X = norm(dd);
  const n = lodk(8, 4, 2),
    O = [];
  for (let i = 0; i <= n; i++) {
    const a = -H - (i / n) * PI;
    O.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  if (Q === 2) O.push([L, r1], [L, -r1]);
  else O.push([L * 0.45, mix(r, r1, 0.3)], [L, r1], [L, -r1], [L * 0.45, -mix(r, r1, 0.3)]);
  plane(madd(c, ax, off), X, cross(ax, X), () => b.extrude(O, -th / 2, th / 2, { b: Q ? 0 : th * 0.15, crease: 0.7 }));
}
const ZA = [0, 0, 1];
function fork(c, to, ax, r, gap, th = 0.3, r1 = r * 1.2) {
  keep(() => {
    M.cast('fork');
    for (const s of [-1, 1]) cheek(c, to, ax, r * 1.1, s * (gap + th / 2 + 0.04), th, r1);
    pinCaps(c, ax, r, gap + th + 0.04);
  });
}
function ram(name, ga, pa, gb, pb, r, ax = ZA, o = {}) {
  const A0 = b.W(pa),
    B0 = b.W(pb),
    L = dist(A0, B0),
    axis = b.D(ax),
    k = o.split ?? 0.58,
    ext = o.ext ?? 0.35;
  const grp = (suf, g, P0, other, Q0, f, m) => {
    b.joints.push({
      name: name + suf,
      parent: g,
      type: 'look',
      pivot: P0,
      axis,
      dir: norm(sub(Q0, P0)),
      target: { group: other, point: Q0 },
      limits: [0, 0],
    });
    const og = b.group,
      od = b.def;
    b.group = name + suf;
    b.push();
    b.m = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
    b.frame(P0, sub(Q0, P0), axis);
    f();
    b.pop();
    b.group = og;
    b.def = od;
    b.body(name + suf, { mass: Math.round(L * PI * r * r * m + 100), material: 'steel' });
  };
  grp(
    '.barrel',
    ga,
    A0,
    gb,
    B0,
    () => {
      const e = L * k;
      M.gird('ram-barrel', { contact: 0.2 });
      b.lathe(
        Q
          ? [
              [0, -r * 0.4],
              [r, r * 0.6],
              [r, e],
              [0, e],
            ]
          : [
              [0, -r * 0.5],
              [r * 0.7, -r * 0.4],
              [r * 0.8, r * 1.2],
              [r * 1.12, r * 1.5],
              [r * 1.12, r * 2.3],
              [r, r * 2.5],
              [r, e * 0.55],
              [r * 1.06, e * 0.55],
              [r * 1.06, e * 0.57],
              [r, e * 0.57],
              [r, e - r * 1.2],
              [r * 1.15, e - r],
              [r * 1.15, e],
              [0, e],
            ],
        { n: 16 },
      );
      M.cast('ram-eye');
      disc([0, 0, 0], ZA, r * 0.8, r * 1.3, { n: 12 });
      if (Q === 0) {
        M.mach('ram-line');
        b.rod([0, r * 2, r * 1.2], [0, e - r * 0.6, r * 1.2], 0.05, 0.05, { n: 6 });
      }
      b.colCapsule([0, 0, 0], [0, e, 0], r);
    },
    500,
  );
  grp(
    '.rod',
    gb,
    B0,
    ga,
    A0,
    () => {
      M.wear('ram-rod');
      b.rod([0, 0, 0], [0, Math.min(L * 0.95, L * (1 - k + ext)), 0], r * 0.58, r * 0.58, { n: 12 });
      M.cast('rod-eye');
      disc([0, 0, 0], ZA, r * 0.75, r * 1.2, { n: 12 });
      b.colCapsule([0, 0, 0], [0, L * (1 - k), 0], r * 0.6);
    },
    300,
  );
}
function lug(c, to, r, ax = ZA) {
  keep(() => {
    M.cast('ram-lug');
    for (const s of [-1, 1]) cheek(c, to, ax, r * 0.95, s * r * 0.95, r * 0.4, r * 2.2);
  });
}

//
function workLight(p, n, k = 1, range = 14) {
  b.on(p, n, () =>
    keep(() => {
      if (Q < 2) {
        M.dark('light-housing');
        b.box([0, 0.12, 0], [0.7, 0.28, 0.4], 0.04);
      }
      b.lamp([1, 0.9, 0.75], 6);
      b.def.keep = true;
      b.box([0, 0.27, 0], [0.58, 0.04, 0.3], 0);
      b.light(
        [0, 1.2, 0],
        [4, 3.5, 2.9].map((v) => v * k),
        range,
        0.4,
      );
    }),
  );
}
function beacon(p, n = [0, 1, 0]) {
  b.on(p, n, () =>
    keep(() => {
      if (Q < 2) {
        M.dark('beacon-base');
        b.rod([0, -0.2, 0], [0, 0.5, 0], 0.08, 0.08, { n: 8 });
      }
      b.lamp([1, 0.35, 0.08], 8);
      b.def.keep = true;
      b.def.name = 'beacon';
      b.sphere([0, 0.6, 0], 0.16, { n: 10 });
    }),
  );
}
//
function hardpoint(name, p, n, kind = 'grapple', upv = [0, 1, 0]) {
  b.socket(name, kind, madd(p, n, 0.5), n, upv, 0.4);
  if (Q === 2) return;
  b.on(p, n, () =>
    keep(() => {
      M.mach('hardpoint', { contact: 0.8 });
      b.lathe(
        [
          [0.42, -0.3],
          [0.42, 0.08],
          [0.2, 0.14],
          [0.1, 0.16],
          [0.1, 0.42],
          [0.16, 0.46],
          [0, 0.52],
        ],
        { n: 14 },
      );
      if (Q === 0) {
        M.safe('witness-ring');
        b.lathe(
          [
            [0.36, 0.08],
            [0.36, 0.12],
            [0.24, 0.15],
          ],
          { n: 14 },
        );
      }
    }),
  );
}
//
function access(p, n, upv, o = {}) {
  b.socket(o.name ?? 'access', 'work', p, n, upv, 1.2);
  b.zone('handling', p, 3, 0.8);
  b.light(add(p, add(mul(n, 2.5), mul(upv, 1.6))), [3.5, 3.1, 2.6], 10, 0.4);
  if (Q === 2) return;
  b.on(
    p,
    n,
    () =>
      keep(() => {
        b.hatch(o.w ?? 0.9, o.h ?? 1.6, { door: 'paint-grey' });
        const hh = (o.h ?? 1.6) / 2;
        b.rail([-1.1, 0, -hh - 0.4], [1.1, 0, -hh - 0.4]);
        M.cast('junction-box', { contact: 0.5 });
        b.box([1.35, 0.15, 0.25], [0.45, 0.3, 0.7], 0.04);
        if (Q === 0) {
          M.dark('conduit');
          b.rod([1.35, 0.1, -0.1], [1.35, 0.1, -hh - 0.6], 0.05);
        }
        M.dark('light-housing');
        b.box([0, 0.15, hh + 0.4], [0.8, 0.3, 0.2], 0.03);
        b.lamp([1, 0.9, 0.75], 6);
        b.def.keep = true;
        b.box([0, 0.31, hh + 0.4], [0.65, 0.03, 0.12], 0);
      }),
    upv,
  );
}
const railRun = (p, q, upv) => b.rail(p, q, { up: upv, h: 0.14 });
function rails(p, q, upv, seg = 4) {
  const L = dist(p, q),
    n = Math.max(1, Math.round(L / (seg + 0.5)));
  for (let i = 0; i < n; i++) railRun(mix(p, q, (i + 0.06) / n), mix(p, q, (i + 0.94) / n), upv);
}
function louvre(p, n, w, h, upv) {
  if (Q === 2) return;
  b.on(
    p,
    n,
    () =>
      keep(() => {
        M.dark('vent-well');
        b.box([0, 0, 0], [w, 0.12, h], 0);
        if (Q) return;
        M.gird('louvre');
        batch(() => {
          const k = Math.round(h / 0.25);
          for (let i = 0; i < k; i++) {
            const z = -h / 2 + ((i + 0.5) * h) / k;
            member([-w / 2 + 0.05, 0.08, z], [w / 2 - 0.05, 0.08, z], rect(0.1, 0.08), [0, 1, 0]);
          }
        });
      }),
    upv,
  );
}

//
function slewBase(y, r) {
  keep(() => {
    M.cast('slew-pedestal');
    b.lathe(
      [
        [0, y - 0.9],
        [r * 0.7, y - 0.9],
        [r, y - 0.35],
        [r, y],
        [0, y],
      ],
      { n: 40 },
    );
    if (Q === 0) {
      M.wear('ring-gear');
      batch(() => {
        const n = 40;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU,
            d = [Math.cos(a), 0, Math.sin(a)];
          member(madd([0, y - 0.17, 0], d, r - 0.02), madd([0, y - 0.17, 0], d, r + 0.09), rect(0.13, 0.26), [0, 1, 0]);
        }
      });
    }
  });
}
function slewTop(y, r) {
  keep(() => {
    M.mach('slew-ring', { contact: 0.6 });
    b.lathe(
      [
        [0, y],
        [r, y],
        [r, y + 0.3],
        [r * 0.92, y + 0.4],
        [0, y + 0.4],
      ],
      { n: 40 },
    );
    b.zone('handling', [0, y, 0], r * 1.6, 0.5);
  });
}
//
function powerPack(c) {
  b.at(c, () =>
    keep(() => {
      M.cast('pack-frame');
      batch(() => {
        for (const y of [-0.9, 0.9]) member([-1.3, y, -0.5], [1.3, y, -0.5], rect(0.5, 0.2), [0, 1, 0]);
      });
      M.gird('reservoir');
      stack(
        [
          [-0.8, 1.3, 1.0, -0.55],
          [0.8, 1.3, 1.0, -0.55],
        ],
        { c: 0.2 },
      );
      louvre([-0.55, 0, 0.5], ZA, 0.9, 1.1, [0, 1, 0]);
      b.mat('mli-cloth', { name: 'accumulator' });
      for (const x of [0.5, 1.05])
        b.at([x, 0, -0.1], () =>
          b.lathe(
            [
              [0, -1.15],
              [0.24, -0.95],
              [0.24, 0.95],
              [0, 1.15],
            ],
            { n: 12 },
          ),
        );
    }),
  );
}
const ease = (t, per = 16, ph = 0) => 0.5 - 0.5 * Math.cos((t / per) * TAU + ph);
const solid = { prof: (w, h) => sect(w, h, 0.3) };

//
const [SZ, SY] = KIT.gauge;
const DECK = 24;
function buildSpan() {
  //
  //
  const L = clamp(+K.length || 60, 12, 160),
    x0 = -L / 2,
    x1 = L / 2,
    reach = 2.4;
  flange('end-a', [x0, 0, 0], [1, 0, 0], [0, 1, 0], reach, SZ, SY);
  flange('end-b', [x1, 0, 0], [-1, 0, 0], [0, 1, 0], reach, SZ, SY);
  const heavy = +K.heavy > 0;
  const a = x0 + reach,
    e = x1 - reach,
    W = e - a,
    cw = heavy ? 0.9 : 0.6,
    chh = heavy ? 0.9 : 0.6;
  M.gird('chord');
  for (const sz of [-1, 1])
    for (const sy of [-1, 1]) {
      const pr = Q === 2 ? rect(cw + 0.1, chh + 0.1) : C.PROFILE.chamfer(cw, chh, 0.08);
      b.loft(
        [a - 0.3, e + 0.3].map((x) => pr.map(([z, y]) => [x, sy * SY + y, sz * SZ + z])),
        { crease: 0.5 },
      );
      if (Q === 0)
        batch(() =>
          member([a, sy * (SY + 0.32), sz * SZ], [e, sy * (SY + 0.32), sz * SZ], rect(0.78, 0.06), [0, 1, 0]),
        );
    }
  //
  M.gird('chord-web', { age: A(0.02) });
  batch(() => {
    for (const sz of [-1, 1]) {
      member([a, -SY + 0.6, sz * SZ], [e, -SY + 0.6, sz * SZ], rect(0.7, 0.12), ZA);
      member([a, SY - 0.45, sz * SZ], [e, SY - 0.45, sz * SZ], rect(0.4, 0.12), ZA);
    }
  });
  if (Q < 2) {
    M.gird('strip-flange');
    batch(() => {
      for (const sz of [-1, 1]) {
        member([a, -SY + 0.95, sz * SZ], [e, -SY + 0.95, sz * SZ], rect(0.36, 0.08), [0, 1, 0]);
        member([a, SY - 0.65, sz * SZ], [e, SY - 0.65, sz * SZ], rect(0.36, 0.08), [0, 1, 0]);
      }
    });
  }
  const nb = Math.max(2, Math.round((W / 4.4) * clamp(K.bays, 0.7, 1.4))),
    bl = W / nb;
  const X = (i) => a + i * bl;
  const bay = nb >= 7 ? Math.round(nb * (0.58 + R() * 0.15)) : -99;
  const splice = Math.round(nb * 0.42);
  const eq = nb >= 7 && splice - 1 > 2 ? splice - 1 : -99;
  const plated = (i) =>
    (heavy && i % 3 !== 1) || (L >= 24 && (i === 0 || i === nb - 1)) || (nb >= 10 && i === 1) || i === bay || i === eq;
  for (let i = 0; i < nb; i++) {
    const xa = X(i),
      xb = X(i + 1),
      cx = (xa + xb) / 2;
    if (plated(i)) {
      M.gird('shear-web', { age: A(0.03) });
      for (const sz of [-1, 1]) {
        b.box([cx, 0, sz * SZ], [bl, 2 * SY - 0.5, 0.14], 0);
        if (Q < 2 && i !== eq)
          batch(() => {
            const k = Q ? 1 : 3;
            for (let j = 0; j < k; j++) {
              if (i === bay && sz > 0 && j === 1) continue;
              const x = xa + ((j + 1) / (k + 1)) * bl;
              member([x, -SY + 0.3, sz * (SZ + 0.07)], [x, SY - 0.3, sz * (SZ + 0.07)], tee(0.26, 0.3, 0.25), [
                0,
                0,
                sz,
              ]);
            }
            if (!Q && i !== bay)
              member([xa, 0.4, sz * (SZ + 0.15)], [xa + bl * 0.98, 0.4, sz * (SZ + 0.15)], rect(0.25, 0.08), [0, 1, 0]);
          });
      }
      if (i === bay) {
        M.cast('bay-core');
        b.box([cx, 0, 0], [bl - 0.2, 2 * SY - 0.6, 2 * SZ - 0.2], 0.1);
      }
      if (i === eq) {
        //
        M.cast('equipment-core');
        b.box([cx, 0.3, 0], [bl - 0.4, 2 * SY - 1.4, 2 * SZ - 0.2], 0.12);
        louvre([cx, 0.5, -SZ - 0.1], [0, 0, -1], Math.min(2.6, bl - 1.4), 2.2, [0, 1, 0]);
        M.gird('junction-cabinet', { contact: 0.4 });
        b.loft(
          [
            [SZ, 0.9],
            [SZ + 0.55, 0.8],
          ].map(([z, k]) =>
            C.PROFILE.chamfer(Math.min(2.2, bl - 1.6) * k + 0.3, 2.4 * k + 0.3, 0.25).map(([x, y]) => [
              cx + x,
              0.2 + y,
              z,
            ]),
          ),
          { crease: 0.5 },
        );
        if (Q < 2) {
          M.dark('cabinet-duct');
          batch(() => {
            for (const dx of [-0.5, -0.15, 0.2])
              member([cx + dx, -1.0, SZ + 0.3], [cx + dx, -SY + 0.2, SZ + 0.3], rect(0.2, 0.2));
          });
          railRun([cx - 1.2, -1.6, SZ + 0.1], [cx + 1.2, -1.6, SZ + 0.1], ZA);
        }
        b.zone('heat', [cx, 0, -SZ], 5, 0.4);
      }
      continue;
    }
    const up = i < splice ? 1 : -1,
      thick = Math.min(i, nb - 1 - i) < 4 ? 0.52 : 0.42;
    M.gird('web-diagonal', { age: A(0.05) });
    batch(() => {
      for (const sz of [-1, 1]) {
        //
        member(
          [xa, -up * SY, sz * SZ],
          [xb, up * SY, sz * SZ],
          thick > 0.4 && Q < 2 ? gsect(0.5, 0.62, { t: 0.1, web: 0.07 }) : braceP(thick),
          ZA,
        );
      }
      if (Q < 2)
        for (const sy of [-1, 1]) {
          if (sy > 0 || i % 2)
            member(
              [xa, sy * SY, -(i % 2 ? 1 : -1) * SZ],
              [xb, sy * SY, (i % 2 ? 1 : -1) * SZ],
              braceP(0.22),
              [0, 1, 0],
            );
        }
      else if (i % 2 === 0) member([xa, -SY, -SZ], [xb, -SY, SZ], rect(0.25, 0.25), [0, 1, 0]);
    });
  }
  //
  M.gird('posts');
  batch(() => {
    for (let i = 0; i <= nb; i++) {
      const x = X(i),
        heavy = i === 0 || i === nb || i === splice || i === bay || i === bay + 1,
        s = heavy ? 0.48 : 0.28;
      for (const sz of [-1, 1])
        if (heavy || Q < 2 || i % 2 === 0) member([x, -SY, sz * SZ], [x, SY, sz * SZ], braceP(s), ZA);
      for (const sy of [-1, 1])
        if (heavy || Q < 2 || i % 2 === 0) member([x, sy * SY, -SZ], [x, sy * SY, SZ], braceP(s * 0.8), [0, 1, 0]);
      if (heavy && Q < 2 && i !== bay && i !== bay + 1) {
        member([x, -SY, -SZ], [x, SY, SZ], rect(0.18, 0.18), [1, 0, 0]);
        member([x, -SY, SZ], [x, SY, -SZ], rect(0.18, 0.18), [1, 0, 0]);
      }
    }
  });
  if (Q === 0) {
    M.cast('gusset-plates');
    batch(() => {
      for (let i = 1; i < nb; i++) {
        if (plated(i) && plated(i - 1)) continue;
        for (const sz of [-1, 1])
          for (const sy of [-1, 1])
            gusset([X(i), sy * (SY - 0.05), sz * (SZ + 0.34)], [1, 0, 0], [0, -sy, 0], ZA, 0.95, 1.05, 0.08);
      }
    });
    //
    const xs = X(splice);
    M.cast('splice-plates');
    batch(() => {
      for (const sz of [-1, 1])
        for (const sy of [-1, 1]) {
          member([xs - 1.3, sy * SY, sz * (SZ + 0.4)], [xs + 1.3, sy * SY, sz * (SZ + 0.4)], rect(0.55, 0.08), ZA);
          member(
            [xs - 1.1, sy * (SY + 0.39), sz * SZ],
            [xs + 1.1, sy * (SY + 0.39), sz * SZ],
            rect(0.6, 0.08),
            [0, 1, 0],
          );
        }
    });
    if (Q === 0) {
      M.wear('splice-bolts');
      batch(() => {
        for (const sz of [-1, 1])
          for (const sy of [-1, 1])
            for (let k = 0; k < 6; k++)
              for (const r of [-0.14, 0.14])
                boltAt([xs - 1.1 + k * 0.44, sy * SY + r, sz * (SZ + 0.44)], [0, 0, sz], 0.055);
      });
    }
  }
  if (nb >= 7 && !plated(splice) && !plated(splice + 1)) {
    //
    const cx = X(splice + 1),
      y = -0.3;
    b.mat('mli-cloth', { name: 'accumulator-bank' });
    for (const [z, l, dy] of [
      [-0.5, 0.75, 0],
      [0.55, 0.6, 0.5],
    ])
      rev(
        [cx - bl * 0.75 + 0.2, y + dy, z],
        [1, 0, 0],
        [
          [0, 0],
          [0.45, 0.35],
          [0.5, 0.6],
          [0.5, bl * l * 1.6 - 0.6],
          [0.45, bl * l * 1.6 - 0.35],
          [0, bl * l * 1.6],
        ],
        { n: 14 },
      );
    if (Q < 2) {
      M.cast('bank-cradles');
      batch(() => {
        for (const f of [-0.4, 0.3]) {
          const x = cx + f * bl;
          member([x, y - 0.6, -SZ], [x, y - 0.6, SZ], rect(0.3, 0.2), [0, 1, 0]);
        }
      });
    }
  }
  //
  M.mach('utility-main', { contact: 0.1, age: A(0.06) });
  b.rod([x0 + 0.3, -1.55, -0.55], [x1 - 0.3, -1.55, -0.55], 0.36, 0.36, { n: 14 });
  if (Q < 2) {
    b.mat('mli-cloth', { name: 'cryo-line' });
    b.rod([x0 + 0.3, -1.65, 0.45], [x1 - 0.3, -1.65, 0.45], 0.26, 0.26, { n: 12 });
    M.dark('cable-tray');
    b.box([0, -1.75, 1.05], [L - 0.6, 0.25, 0.4], 0);
    M.cast('sleepers');
    batch(() => {
      for (let i = 0; i <= nb; i += 2) member([X(i), -2.0, -SZ], [X(i), -2.0, SZ], rect(0.25, 0.2), [0, 1, 0]);
    });
  }
  //
  M.wear('crawler-rail', { contact: 0.6 });
  const ra = a + 0.8,
    re = e - 0.8,
    ry = SY + 0.5;
  if (Q === 2) b.box([0, ry, 0], [re - ra, 0.3, 1.6]);
  else
    batch(() => {
      for (const sz of [-1, 1])
        member([ra, ry, sz * 0.7], [re, ry, sz * 0.7], gsect(0.36, 0.34, { t: 0.08, web: 0.06 }), [0, 1, 0]);
    });
  if (Q < 2) {
    M.cast('track-ties');
    batch(() => {
      for (let i = 1; i < nb; i++)
        for (const sz of [-1, 1])
          member([X(i), SY - 0.1, sz * 0.7], [X(i), ry - 0.15, sz * 0.7], rect(0.25, 0.25), [1, 0, 0]);
    });
  }
  M.cast('track-stop');
  for (const s of [-1, 1])
    plate(
      [
        [s * (re + 0.6), SY],
        [s * (re - 0.4), SY],
        [s * (re + 0.1), ry + 0.45],
        [s * (re + 0.6), ry + 0.45],
      ],
      -1,
      1,
      0.08,
      0.03,
    );
  beacon([re + 0.35, ry + 0.45, 0]);
  b.socket('rail', 'grapple', [0, ry + 0.17, 0], [0, 1, 0], [-1, 0, 0], 1.0);
  b.meta.rail = { from: [ra, ry + 0.17, 0], to: [re, ry + 0.17, 0] };
  b.zone('handling', [0, ry, 0], Math.min(L * 0.4, 24), 0.4);
  let bx = 0;
  if (bay > 0) {
    bx = X(bay + 0.5);
    access([bx - 0.2, 0.1, SZ + 0.08], ZA, [0, 1, 0]);
    rails([bx - 12, -SY, SZ + 0.4], [bx - 2.5, -SY, SZ + 0.4], ZA);
    //
    M.gird('under-pod');
    b.loft(
      [
        [-2.6, 0.4, 0.1],
        [-1.8, 1, 0.8],
        [-1.2, 1, 1],
        [1.2, 1, 1],
        [1.8, 1, 0.8],
        [2.6, 0.4, 0.1],
      ].map(([x, k, m]) => sect(2.6 * k, 1.2 * m + 0.1, 0.35).map(([z, y]) => [bx + x, -SY - 0.5 - 0.55 * m + y, z])),
    );
    hardpoint('tether', [bx, -SY - 1.6, 0], [0, -1, 0], 'tether', [1, 0, 0]);
  } else if (!heavy) hardpoint('tether', [X(Math.floor(nb / 2)), -SY - 0.3, SZ], [0, -1, 0], 'tether', [1, 0, 0]);
  if (heavy) {
    //
    const D = Math.min(8, 3 + L * 0.2),
      ch = [a + 0.5, e - 0.5],
      taper = Math.min(2, nb / 2 - 0.01);
    const yb = (i) => -SY - D * clamp(0.45 + (0.55 * Math.min(i, nb - i)) / taper);
    const zb = SZ + 0.1;
    M.gird('foundation-chord');
    for (const sz of [-1, 1]) {
      const P = [
        [a - 1.4, -SY, sz * SZ],
        ...[...Array(nb + 1)].map((_, i) => [X(i), yb(i), sz * zb]),
        [e + 1.4, -SY, sz * SZ],
      ];
      limb(P, () => [1.1, 1.2], { raw: true, prof: (w, h) => (Q === 2 ? rect(w, h) : C.PROFILE.chamfer(w, h, 0.18)) });
    }
    M.gird('foundation-web', { age: A(0.03) });
    batch(() => {
      for (let i = 0; i < nb; i++) {
        const xa = X(i),
          xb = X(i + 1),
          ya = yb(i),
          yc = yb(i + 1);
        for (const sz of [-1, 1]) {
          if (i % 4 !== 2 || i < 2 || i >= nb - 2)
            slab(
              [
                [xa, -SY, sz * SZ],
                [xb, -SY, sz * SZ],
                [xb, yc, sz * zb],
                [xa, ya, sz * zb],
              ],
              ZA,
              0.2,
            );
          else member([xa, -SY, sz * SZ], [xb, yc, sz * zb], braceP(0.7), ZA);
        }
        if (i % 2 === 0 || Q === 2)
          slab(
            [
              [xa, ya, -zb],
              [xb, yc, -zb],
              [xb, yc, zb],
              [xa, ya, zb],
            ],
            [0, 1, 0],
            0.2,
          );
      }
    });
    M.cast('foundation-stiffeners');
    batch(() => {
      for (let i = 0; i <= nb; i++) {
        const x = X(i),
          y = yb(i);
        for (const sz of [-1, 1]) {
          member([x, -SY, sz * (zb + 0.1)], [x, y, sz * (zb + 0.15)], braceP(0.6), ZA);
          if (!Q && i < nb) {
            const xm = x + bl / 2;
            member([xm, -SY, sz * (zb + 0.05)], [xm, (y + yb(i + 1)) / 2, sz * (zb + 0.1)], rect(0.4, 0.2), ZA);
          }
        }
        if (Q < 2) member([x, y + 0.2, -zb], [x, y + 0.2, zb], braceP(0.5), [0, 1, 0]);
      }
      for (const sz of [-1, 1])
        member([ch[0], SY + 0.5, sz * SZ], [ch[1], SY + 0.5, sz * SZ], rect(1.3, 0.16), [0, 1, 0]);
    });
    if (Q < 2) {
      M.gird('foundation-stringer');
      batch(() => {
        for (const sz of [-1, 1])
          member([a, -SY - D * 0.5, sz * (zb + 0.2)], [e, -SY - D * 0.5, sz * (zb + 0.2)], rect(0.6, 0.14), [0, 1, 0]);
      });
    }
    if (!(bay > 0))
      hardpoint('tether', [X(Math.floor(nb / 2)), yb(Math.floor(nb / 2)) - 0.6, zb], [0, -1, 0], 'tether', [1, 0, 0]);
    b.colBox([0, -SY - D / 2, 0], [W, D + 1, 2 * zb]);
    if (+K.deck) {
      //
      const s = +K.deck > 0 ? 1 : -1,
        dx = X(Math.round(nb * 0.3)) + bl / 2,
        dz = DECK,
        top = [dx, SY + 0.6, s * dz];
      flange('deck', top, [0, -1, 0], BASE_UP, 1.6);
      const lo = [dx, -3.2, s * dz];
      truss(
        [
          [dx, 1.0, s * 2.5],
          [dx, 1.0, s * (dz - 0.5)],
        ],
        () => [3.9, 3.4],
        { name: 'outrigger', raw: true, side: [1, 0, 0], chord: 0.6, brace: 0.34, solid: [0.25, 0.25] },
      );
      truss([[dx, -SY - D + 1, s * 2], lo], () => [3.4, 2.4], {
        name: 'outrigger-strut',
        raw: true,
        side: [1, 0, 0],
        chord: 0.5,
        brace: 0.3,
        solid: [0.2, 0.2],
      });
      M.cast('outrigger-head');
      b.at([dx, 0, s * dz], () =>
        stack(
          [
            [-4.2, 3.6, 3.2],
            [-1, 4.6, 4.6],
            [1.6, 4.2, 4.2],
          ],
          { prof: oct8 },
        ),
      );
      M.gird('outrigger-root');
      b.box([dx, -2, s * (SZ + 0.6)], [5.5, 9, 1.2], 0.1);
      b.colBox([dx, -1, s * dz], [4.6, 6, 4.6]);
    }
  }
  b.zone('soot', [x0 + L * (0.15 + R() * 0.2), -SY, 1], 9, 0.35);
  b.zone('deposit', [x0 + 4, 0, 0], 7, 0.4);
  b.colBox([0, 0, 0], [L, 5.4, 3.8]);
  b.body('root', { mass: Math.round((L * 1150 + 8000) * (heavy ? 2.6 : 1)), material: 'steel' });
  b.view('root-end', [x0 + 12, 4, 12], [x0 + 5, 0, 0], 40);
  b.view('service-bay', [bx + 5, 1.5, 11], [bx, -0.3, 1], 40);
  b.view('field-splice', [X(splice) - 6, -7, -10], [X(splice), -1, 0], 45);
  return {};
}

//
function oct8(w, h, ch = 0.4) {
  return Q === 2 ? rect(w * 0.92, h * 0.92) : C.PROFILE.chamfer(w, h, (Math.min(w, h) / 2) * ch);
}
//
function arm(name, o, d, up, D, spread = 0.5) {
  const tip = madd(o, d, D);
  flange(name, tip, mul(d, -1), up, 1.6);
  b.on(
    tip,
    mul(d, -1),
    () =>
      keep(() => {
        M.cast('arm-core');
        stack(
          [
            [0.3, 1.5, 1.5],
            [1.6, 1.7, 1.7],
            [D * 0.4, 2.2, 2.2],
            [D * 0.65, 3.4, 3.4],
            [D, 4.2, 4.2],
          ],
          { prof: oct8 },
        );
        const C4 = [
            [1, 1],
            [-1, 1],
            [-1, -1],
            [1, -1],
          ],
          y1 = D - 2.3;
        M.gird('arm-chords');
        for (const [i, j] of C4) {
          const lg = limb(
            [
              [i * G, 1.2, j * G],
              [i * (G + spread * 0.15), y1 * 0.65, j * (G + spread * 0.15)],
              [i * (G + spread), y1, j * (G + spread)],
            ],
            [
              [0, [0.6, 0.7]],
              [0.6, [0.55, 0.65]],
              [1, [0.75, 1.1]],
            ],
            { side: [-j * 0.707, 0, i * 0.707], n: 3, raw: Q > 0 },
          );
          stiffen(lg, 0.4, 0.7, 1.2);
        }
        const gm = G + spread * 0.15,
          ym = y1 * 0.65;
        batch(() =>
          C4.forEach(([i, j], k) => {
            const [m, n] = C4[(k + 1) % 4],
              o2 = [i + m, 0, j + n];
            member([i * gm, ym, j * gm], [m * gm, ym, n * gm], braceP(0.4), o2);
            if (Q === 0) member([o2[0] * G * 0.5, 1.6, o2[2] * G * 0.5], [o2[0] * gm, ym, o2[2] * gm], braceP(0.3), o2);
          }),
        );
        b.colBox([0, D / 2, 0], [4.4, D, 4.4]);
      }),
    up,
  );
}
//
function knee(o, d1, d2, r1, r2 = r1, sag = 0.64, off = 1.95) {
  const N = norm(cross(d1, d2)),
    V = cross(N, d1),
    ang = Math.acos(clamp(dot(d1, d2), -1, 1));
  const e0 = 1.8,
    ca = Math.cos(ang),
    sa = Math.sin(ang),
    p0 = [r1, e0],
    p3 = [r2 * ca + e0 * sa, r2 * sa - e0 * ca];
  //
  const sm = ((Math.abs(ang - H) < 1e-6 ? sag : (sag * Math.cos(ang / 2)) / Math.SQRT1_2) * (r1 + r2)) / 2,
    pm = [sm * Math.cos(ang / 2), sm * Math.sin(ang / 2)];
  const c1 = [0, 1].map((j) => (8 * pm[j] - p0[j] - p3[j]) / 6),
    n = lodk(8, 5, 3),
    E = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      u = 1 - t;
    E.push([0, 1].map((j) => u ** 3 * p0[j] + 3 * t * u * c1[j] + t ** 3 * p3[j]));
  }
  const inner = E.map(([x, y], i) => {
    const k = 1 - (0.25 + 0.75 * Math.sin((i / n) * PI)) * 0.24;
    return [x * k, y * k];
  });
  for (const s of [-1, 1])
    plane(madd(o, N, s * off), d1, V, () => {
      M.gird('haunch-web');
      b.loft(
        E.map((p, i) => [
          [p[0], p[1], -0.09],
          [p[0], p[1], 0.09],
          [inner[i][0], inner[i][1], 0.09],
          [inner[i][0], inner[i][1], -0.09],
        ]),
        { crease: 0.6 },
      );
      if (Q === 2) return;
      M.cast('haunch-flange');
      limb(
        E.map(([x, y]) => [x, y, 0]),
        () => [0.6, 0.22],
        { raw: true, prof: rect, crease: 0.6 },
      );
      if (Q === 0)
        batch(() => {
          for (let i = 1; i < n; i += n > 6 ? 2 : 1) member([...E[i], 0], [...inner[i], 0], rect(0.1, 0.36), [0, 0, 1]);
        });
    });
}

//
function footingNode(side, bend) {
  const D = KIT.nodeReach,
    o = [0, 0, 0],
    Y = [0, 1, 0],
    nY = [0, -1, 0],
    Z = [0, 0, 1],
    nZ = [0, 0, -1];
  const out = [side, 0, 0],
    inn = [-side, 0, 0],
    up = [side * Math.cos(bend), Math.sin(bend), 0],
    seat = [-side * Math.sin(bend / 2), Math.cos(bend / 2), 0];
  M.cast('node-core');
  stack(
    [
      [-9, 6, 4.6, side * 0.5],
      [-7, 9, 6.4, side * 0.5],
      [2.5, 8.5, 6.6, side * 1],
      [4.5, 5.5, 5],
    ],
    { prof: (w, h) => oct8(w, h, 0.4) },
  );
  b.colBox([side, -2, 0], [8.5, 13, 6.6]);
  const seatUp = [-seat[1], seat[0], 0];
  arm(side > 0 ? 'x-' : 'x+', o, inn, Y, D, 0.6);
  arm(side > 0 ? 'x+' : 'x-', o, up, [-side * up[1], side * up[0], 0], D + 1.5, 0.6);
  arm('y+', o, seat, seatUp, D, 0.6);
  arm('y-', o, nY, BASE_UP, D + 2, 0.6);
  arm('z-', o, nZ, Y, D, 0.6);
  knee(o, inn, seat, 8.8);
  knee(o, seat, up, 8.8, 9.5);
  knee(o, inn, nY, 8.8, 10.5, 0.8);
  for (const d of [inn, seat]) knee(o, d, nZ, 8.4);
  M.gird('footing-side');
  for (const z of [-1, 1]) {
    const sx = (x) => side * x;
    b.extrude(
      [
        [sx(-3.5), -8],
        [sx(3.5), -8],
        [sx(5.5), -5],
        [sx(6), 2.5],
        [sx(4.5), 5],
        [sx(-1), 5.5],
        [sx(-4.5), 2.5],
        [sx(-4.5), -6],
      ],
      z * 3.35 - 0.22,
      z * 3.35 + 0.22,
      { b: 0.08 },
    );
  }
  if (Q < 2) {
    M.cast('footing-ribs');
    batch(() => {
      for (const x of [-3, -1.5, 1.5, 3, 4.5])
        for (const z of [-1, 1]) member([side * x, -6, z * 3.67], [side * x, 3, z * 3.67], rect(0.35, 0.22), ZA);
    });
  }
  M.gird('service-housing');
  b.on(
    [0, 0, 3.6],
    Z,
    () =>
      stack(
        [
          [0, 4.8, 4.4],
          [1.0, 4.2, 3.8],
          [1.2, 3.8, 3.4],
        ],
        { prof: (w, h) => oct8(w, h, 0.3) },
      ),
    Y,
  );
  access([-0.5, 0, 4.8], Z, Y);
  hardpoint('tie', [1.1, -0.9, 4.8], Z, 'tether');
  beacon([0, 2.1, 4.2]);
  b.zone('deposit', [0, -5, 1], 7, 0.45);
  b.zone('heat', [-4, 4, 3], 5, 0.35);
  b.body('root', { mass: 95000, material: 'steel' });
  b.view('access-bay', [7, 3, 16], [0, 0, 3], 40);
  b.view('bracing', [-12, 10, -14], [-2, 2, -2], 40);
  b.view('end-frame', [16, 6, 10], [7, 0, 0], 40);
  return {};
}
function buildNodeA() {
  if (+K.sill) return footingNode(+K.sill > 0 ? 1 : -1, clamp(+K.bend || 0.9, 0.5, 1.05));
  const D = KIT.nodeReach,
    o = [0, 0, 0];
  const X = [1, 0, 0],
    nX = [-1, 0, 0],
    Y = [0, 1, 0],
    nY = [0, -1, 0],
    Z = [0, 0, 1],
    nZ = [0, 0, -1];
  M.cast('node-core');
  stack(
    [
      [-3.6, 3.4, 3.4],
      [-2.3, 5.8, 5.8],
      [2.3, 5.8, 5.8],
      [3.6, 3.4, 3.4],
    ],
    { prof: (w, h) => oct8(w, h, 0.5) },
  );
  b.colBox(o, [5.8, 5.8, 5.8]);
  const hb = clamp(+K.bend || 0, 0, 0.9) / 2;
  const bX = hb ? [Math.cos(hb), Math.sin(hb), 0] : X,
    bnX = hb ? [-Math.cos(hb), Math.sin(hb), 0] : nX;
  const ports = [
    ['x+', bX, Y],
    ['x-', bnX, Y],
    ['y+', Y, BASE_UP],
    ['y-', nY, BASE_UP],
    ['z-', nZ, Y],
  ];
  for (const [n, d, u] of ports) arm(n, o, d, u, D, 0.5);
  M.cast('corner-frame');
  batch(() => {
    const g = 2.45;
    for (const i of [-g, g])
      for (const j of [-g, g]) {
        member([i, j, -g], [i, j, g], rect(0.8, 0.8));
        member([i, -g, j], [i, g, j], rect(0.84, 0.84));
        member([-g, i, j], [g, i, j], rect(0.88, 0.88));
      }
  });
  if (hb) {
    for (const sx of [bX, bnX]) knee(o, sx, Y, 8.8);
    M.gird('outer-struts');
    batch(() => {
      for (const sx of [bX, bnX])
        for (const z of [-1.95, 1.95]) {
          const s = Math.sign(sx[0]),
            p = [sx[0] * 7.5 - s * 0.9, sx[1] * 7.5 - 1.7, z],
            q = [s * 1.9, -7, z];
          member(p, q, braceP(0.5), ZA);
          member(mix(p, q, 0.5), [s * 2.3, -2.3, z], braceP(0.3), ZA);
        }
    });
  } else for (const sx of [X, nX]) for (const sy of [Y, nY]) knee(o, sx, sy, 8.6);
  for (const d of [bX, bnX, Y]) knee(o, d, nZ, 8.2);
  //
  M.gird('service-housing');
  b.on(
    [0, 0, 2.5],
    Z,
    () =>
      stack(
        [
          [0, 4.6, 4.4],
          [1.4, 4.0, 3.6],
          [1.7, 3.6, 3.3],
        ],
        { prof: (w, h) => oct8(w, h, 0.3) },
      ),
    Y,
  );
  access([-0.5, 0, 4.2], Z, Y);
  b.colBox([0, 0, 3.4], [4, 3.6, 1.7]);
  M.mach('bypass-main', { age: A(0.06) });
  const bp = (d, r, dy, z) => [d[0] * r, d[1] * r + dy, z];
  pipe(
    [
      bp(bX, 6.5, -0.8, 0.8),
      bp(bX, 6.5, -0.8, 2.9),
      [3.6, -2.6, 3.5],
      [0.8, -3.6, 3.4],
      [0.8, -6.5, 2.9],
      [0.8, -6.5, 0.8],
    ],
    0.24,
    0.8,
  );
  if (Q < 2) {
    b.mat('mli-silver', { name: 'cryo-bypass' });
    pipe(
      [bp(bnX, 6.5, 0.8, 0.8), bp(bnX, 6.5, 0.8, 2.9), [-3.2, 2.8, 3.4], [-0.8, 6.3, 2.8], [-0.8, 6.3, 0.8]],
      0.18,
      0.8,
    );
  }
  beacon([1.2, 1.85, 3.4]);
  hardpoint('tie', [1.0, -0.9, 4.2], Z, 'tether');
  b.zone('deposit', [0, -5, 1], 7, 0.45);
  b.zone('heat', [-4, 4, 3], 5, 0.35);
  b.body('root', { mass: 60000, material: 'steel' });
  b.view('access-bay', [7, 3, 15], [0, 0, 3], 40);
  b.view('bracing', [-12, 10, -12], [-2, 2, -2], 40);
  b.view('end-frame', [15, 4, 8], [7.5, 0, 0], 40);
  return {};
}

function buildNodeB() {
  //
  const nX = [-1, 0, 0],
    Y = [0, 1, 0],
    nY = [0, -1, 0],
    Z = [0, 0, 1],
    nZ = [0, 0, -1];
  const pIn = [-10, -3, 0],
    pUp = [5, 10, 0],
    hub = [3.8, -2.4, 0];
  flange('x-', pIn, [1, 0, 0], Y, 1.8);
  flange('y+', pUp, nY, BASE_UP, 1.8);
  const SP = [
    [-8.8, -3, 0],
    [-5.5, -3, 0],
    [-1, -2.9, 0],
    [2.6, -2, 0],
    [4.4, 0.5, 0],
    [5, 4, 0],
    [5, 8.8, 0],
  ];
  const ssz = keys([
    [0, [2 * G, 2 * G]],
    [0.2, [4.0, 3.6]],
    [0.5, [4.4, 5.4]],
    [0.8, [4.0, 3.6]],
    [1, [2 * G, 2 * G]],
  ]);
  truss(SP, ssz, {
    name: 'elbow',
    n: 4,
    chord: 0.6,
    brace: 0.34,
    solid: [0.1, 0.1],
    panels: [[0.4, 0.6]],
    pitch: 0.95,
  });
  M.cast('hub');
  b.at(hub, () =>
    stack(
      [
        [-3.2, 3, 3],
        [-2, 5.2, 5.2],
        [2, 5.2, 5.2],
        [3.2, 3, 3],
      ],
      { prof: (w, h) => oct8(w, h, 0.5) },
    ),
  );
  b.colSphere(hub, 3.6);
  arm('y-', [4, -2.5, 0], nY, BASE_UP, 7.2, 0.3);
  arm('z+', [4, -2.5, 0], Z, Y, 8.5, 0.5);
  truss(
    [
      [-7.2, -1.6, 0],
      [-4.2, 2.2, 0],
      [-0.6, 5.4, 0],
      [3.6, 7.6, 0],
    ],
    [
      [0, [3.0, 2.6]],
      [0.5, [2.4, 1.9]],
      [1, [3.0, 2.6]],
    ],
    { name: 'brace', chord: 0.42, solid: [0.2, 0.2], pitch: 1.2, posts: false, poly: 2 },
  );
  knee([4, -3, 0], nX, nY, 9, 6.6, 0.64);
  knee([4, -2.6, 0], nX, Z, 9.5, 8, 0.66);
  knee([4.6, -2.5, 0], Y, Z, 9.5, 8, 0.66);
  //
  M.gird('service-housing');
  b.on(
    [3.8, -2.4, -2.2],
    nZ,
    () =>
      stack(
        [
          [0, 4.6, 4.4],
          [1.6, 4.0, 3.6],
          [1.9, 3.6, 3.3],
        ],
        { prof: (w, h) => oct8(w, h, 0.3) },
      ),
    Y,
  );
  access([4.2, -2.4, -4.1], nZ, Y);
  b.colBox([3.8, -2.4, -3.2], [4, 3.6, 1.8]);
  //
  M.cast('heel-bracket');
  limb(
    [
      [5.5, -3.4, 0],
      [7.6, -4.4, 0],
      [8.4, -4.7, 0],
    ],
    [
      [0, [2.4, 3.2]],
      [1, [1.1, 1.2]],
    ],
    { ...solid, n: 3 },
  );
  hardpoint('tie', [8.45, -4.7, 0], norm([1, -0.4, 0]), 'tether');
  M.mach('bypass-main', { age: A(0.06) });
  pipe(
    [
      [-7.8, -4, -2],
      [-7.8, -4.4, -3.1],
      [-1, -4.9, -3.3],
      [3.0, -7.8, -3.0],
      [3.4, -8, -0.8],
    ],
    0.24,
    0.8,
  );
  beacon([-2.6, 4.9, 0]);
  b.zone('deposit', [4, -6, 0], 7, 0.5);
  b.zone('heat', [-6, -3, 0], 6, 0.3);
  b.body('root', { mass: 56000, material: 'steel' });
  b.view('throat', [-10, 10, 15], [-2, 2, 0], 40);
  b.view('housing', [-3, 0, -16], [3, -2.5, -3], 40);
  b.view('heel', [17, -8, 11], [5, -3.5, 1], 40);
  return {};
}

//
const STAND = 2.3; //
const C4s = [
  [1, 1],
  [-1, 1],
  [-1, -1],
  [1, -1],
];

//
function tile(x, y0, y1, z, w, d, ch = 0.25) {
  const a = w / 2,
    e = d / 2,
    c = Math.min(ch, a * 0.5, e * 0.5),
    y = (y0 + y1) / 2;
  const O = Q
    ? [
        [a, e],
        [-a, e],
        [-a, -e],
        [a, -e],
      ]
    : [
        [a, e - c],
        [a - c, e],
        [-a + c, e],
        [-a, e - c],
        [-a, -e + c],
        [-a + c, -e],
        [a - c, -e],
        [a, -e + c],
      ];
  slab(
    O.map(([u, v]) => [x + u, y, z + v]),
    [0, 1, 0],
    y1 - y0,
  );
}
//
const beam = (p, q, w, h, up = [0, 1, 0]) => member(p, q, Q ? rect(w, h) : gsect(w, h), up);

//
//
function platen(name, pivot, n, L, W, mass, o = {}) {
  const hl = L / 2,
    hw = W / 2,
    lim = o.lim ?? 0.1,
    gap = 1.0;
  keep(() => {
    M.cast('platen-seat');
    for (const s of [-1, 1]) cheek(pivot, madd(pivot, n, -1.9), ZA, 0.75, s * (gap + 0.22), 0.36, 1.3);
    pinCaps(pivot, ZA, 0.7, gap + 0.4);
  });
  b.joint(name, pivot, ZA, { limits: [-lim, lim] }, () =>
    keep(() => {
      M.cast('platen-knuckle');
      boss(pivot, ZA, 0.68, gap, { n: 20 });
      b.on(
        pivot,
        n,
        () => {
          const top = 1.75,
            nx = Math.max(3, Math.round(L / 2.6)),
            nz = Math.max(2, Math.round(W / 2.6));
          //
          M.gird('platen-girder');
          const O = [
            [-hl + 0.3, top - 0.6],
            [-1.6, 0.05],
            [1.6, 0.05],
            [hl - 0.3, top - 0.6],
            [hl - 0.3, top],
            [-hl + 0.3, top],
          ];
          const zr = [-(gap + 0.75), gap + 0.75];
          for (const z of zr) b.extrude(O, z - 0.28, z + 0.28, { b: 0.05 });
          b.box([0, 0.85, 0], [1.5, 1.1, 2 * (gap + 0.75)], 0.1);
          M.cast('platen-joists');
          batch(() => {
            const k = Q === 2 ? 2 : nx;
            for (let i = 0; i <= k; i++) {
              const x = -hl + 0.5 + (i / k) * (L - 1);
              beam([x, top - 0.3, -hw + 0.4], [x, top - 0.3, hw - 0.4], 0.36, Math.abs(x) < hl * 0.5 ? 0.6 : 0.45);
            }
            if (Q < 2)
              for (const s of [-1, 1])
                for (const z of zr) {
                  member([s * 1.2, 0.3, z], [s * (hl * 0.45), top - 0.4, Math.sign(z) * (hw - 0.8)], braceP(0.36));
                  member([s * 0.8, 0.3, z], [s * 0.8, top - 0.4, Math.sign(z) * (hw - 0.6)], braceP(0.36));
                }
          });
          M.gird('platen-deck', { age: A(0.02) });
          batch(() => tile(0, top - 0.05, top + 0.15, 0, L, W, 0.9));
          //
          const px = (L - 0.5) / nx,
            pz = (W - 0.5) / nz;
          const each = (f) => {
            for (let i = 0; i < nx; i++)
              for (let j = 0; j < nz; j++) f(-hl + 0.25 + (i + 0.5) * px, -hw + 0.25 + (j + 0.5) * pz, i, j);
          };
          if (Q === 0) {
            M.wear('pad-buffers');
            batch(() => each((x, z) => member([x, top + 0.1, z], [x, top + 0.3, z], rect(0.7, 0.7))));
          }
          M.pad('contact-pads');
          batch(() => {
            if (Q === 2) tile(0, top + 0.1, STAND, 0, L - 0.7, W - 0.7);
            else
              each((x, z) => {
                tile(x, top + (Q ? 0.1 : 0.25), STAND, z, px - 0.28, pz - 0.28, 0.3);
              });
          });
          //
          M.safe('corner-marks');
          batch(() => {
            for (const [i, j] of C4s) {
              const x = i * (hl - 1.7),
                z = j * (hw - 0.04);
              member([x - 0.8, top + 0.05, z], [x + 0.8, top + 0.05, z], rect(0.36, 0.14), [0, 0, j]);
              tile(i * (hl - 0.9), top + 0.1, top + 0.22, j * (hw - 0.9), 0.9, 0.9, 0.2);
            }
          });
          if (Q === 0) {
            b.lamp([1, 0.9, 0.75], 5);
            b.def.name = 'platen-lamp';
            for (const s of [-1, 1]) b.box([0, top + 0.05, s * (hw + 0.02)], [1.1, 0.1, 0.06], 0);
          }
          b.socket(name, 'hold', [0, STAND, 0], [0, 1, 0], ZA, hl);
          b.zone('handling', [0, STAND, 0], L * 0.6, 0.8);
          b.colBox([0, 1.6, 0], [L, 1.4, W]);
        },
        ZA,
      );
      b.body(name, { mass, material: 'steel' });
      if (o.inside) o.inside();
    }),
  );
}

//
function retainer(name, grip, grp, pv, s, rise, o = {}) {
  const r = 0.55,
    up = rise + 1.0,
    lip = [pv[0] - s * 1.0, pv[1] + up, 0];
  const tail = [pv[0] + s * 0.9, pv[1] - 0.9, 0],
    ra = [pv[0] - s * 1.5, pv[1] - 2.5, 0];
  M.cast('hook-bracket');
  beam2([pv[0] - s * 3.2, pv[1] - 0.1, 0], pv, 1.5, 0.8);
  batch(() => member([pv[0] - s * 4.2, pv[1] - 0.6, 0], [ra[0] - s * 0.3, ra[1] + 0.3, 0], braceP(0.4), ZA));
  for (const z of [-1, 1]) cheek(pv, [pv[0] - s * 2.4, pv[1] - 0.1, 0], ZA, r * 1.1, z * 0.62, 0.22, 0.5);
  lug(ra, [pv[0] - s * 2.6, pv[1] - 1.6, 0], 0.45);
  ram(o.ram, grp, ra, name, tail, 0.26, ZA, { split: 0.55, ext: 0.4 });
  b.joint(name, pv, [0, 0, -s], { limits: [-0.08, 0.55] }, () => {
    M.cast('knuckle');
    boss(pv, ZA, r * 0.95, 0.48, { n: 16 });
    //
    M.gird('retaining-hook');
    const O = [
      [-0.45, -0.2],
      [0.5, -0.3],
      [1.0, -0.95],
      [1.15, -1.05],
    ]
      .slice(0, 3)
      .concat([
        [1.1, -0.6],
        [0.95, up - 0.4],
        [0.5, up + 0.35],
        [-1.45, up + 0.5],
        [-1.55, up + 0.12],
        [-0.4, up],
        [0.05, up - 0.6],
        [0.0, 1.3],
        [-0.4, 0.4],
      ])
      .map(([x, y]) => [pv[0] + s * x, pv[1] + y]);
    for (const z of [-0.32, 0.32]) b.extrude(O, z - 0.12, z + 0.12, { b: 0.03 });
    M.safe('hook-nose', { keep: true });
    b.box([pv[0] + s * 0.82, pv[1] + up - 0.9, 0], [0.42, 0.5, 0.96], 0.04);
    if (Q < 2) {
      M.cast('hook-ties');
      batch(() => {
        for (const y of [1.4, up - 0.9])
          member([pv[0] + s * 0.5, pv[1] + y, -0.4], [pv[0] + s * 0.5, pv[1] + y, 0.4], rect(0.3, 0.3), [0, 1, 0]);
      });
    }
    if (o.extra) o.extra(pv);
    b.colCapsule(pv, [pv[0], pv[1] + up, 0], 0.6);
    b.body(name, { mass: 1600, material: 'steel' });
    //
    const gp = add(lip, [0, -0.15, 0]);
    b.joint(grip, gp, ZA, { limits: [-0.2, 0.2] }, () => {
      M.cast('shoe-back');
      b.box(add(gp, [0, -0.12, 0]), [0.9, 0.2, 1.3], 0.04);
      M.pad('shoe-pad');
      b.box(add(gp, [0, -0.3, 0]), [0.8, 0.18, 1.2], 0.03);
      b.socket(grip, 'hold', add(gp, [0, -0.39, 0]), [0, -1, 0], ZA, 0.6);
      b.colBox(add(gp, [0, -0.2, 0]), [0.9, 0.4, 1.3]);
      b.body(grip, { mass: 250, material: 'steel' });
    });
  });
}
function beam2(p, q, w, h) {
  batch(() => member(p, q, rect(w * 0.66, h), [0, 1, 0]));
}

//
function barrel(c, y0, y1, r) {
  b.at([c[0], 0, c[2]], () => {
    M.gird('ram-barrel', { contact: 0.2 });
    b.lathe(
      Q
        ? [
            [0, y0],
            [r, y0 + 0.4],
            [r, y1],
            [0, y1],
          ]
        : [
            [0, y0],
            [r * 0.8, y0 + 0.2],
            [r * 1.15, y0 + 0.5],
            [r * 1.15, y0 + 1.0],
            [r, y0 + 1.15],
            [r, y1 - 0.2],
            [0, y1 - 0.2],
          ],
      { n: 24 },
    );
    M.cast('ram-gland');
    b.lathe(
      [
        [0, y1 - 0.7],
        [r * 1.18, y1 - 0.6],
        [r * 1.18, y1],
        [0, y1],
      ],
      { n: 24 },
    );
    bolts([0, y1, 0], [0, 1, 0], r * 0.95, 12, 0.06);
    if (Q === 0) {
      M.mach('ram-line');
      b.rod([r * 1.25, y0 + 1, 0], [r * 1.25, y1 - 0.6, 0], 0.07, 0.07, { n: 6 });
      b.rod([r * 0.9, y0 + 1, 0], [r * 1.25, y0 + 1, 0], 0.07);
    }
  });
  b.colCapsule([c[0], y0, c[2]], [c[0], y1, c[2]], r);
}
function pushRod(c, y0, y1, r) {
  M.wear('push-rod');
  b.at([c[0], 0, c[2]], () => b.cyl(r, y0, y1, { n: 20, b: 0 }));
  b.colCapsule([c[0], y0 + 2, c[2]], [c[0], y1, c[2]], r);
}

function buildClampA() {
  //
  //
  const hy = K.height,
    sx = K.spread;
  const ty = 6.5 + 6 * hy,
    L = 17 * sx,
    W = 9 * (0.6 + 0.4 * sx),
    rx = L * 0.27,
    stroke = 2.5 * hy;
  const gy = ty + 2.5 + 7.5 * hy;
  foot(3.6, 2.0);
  slewBase(4.4, 3.0);
  b.body('root', { mass: 18000, material: 'steel' });
  b.joint('slew', [0, 4.4, 0], [0, 1, 0], { limits: [-PI, PI] }, () => {
    slewTop(4.4, 3.0);
    M.cast('turntable');
    stack(
      [
        [4.8, 5.4, 5.4],
        [5.4, 7.0, 5.4],
        [6.8, 7.0, 5.2],
        [7.3, 6.2, 4.6],
      ],
      { prof: oct8 },
    );
    b.colBox([0, 6.0, 0], [7, 2.6, 5.4]);
    for (const s of [-1, 1]) {
      truss(
        [
          [s * 1.8, 6.8, 0],
          [s * (rx - 0.4), ty - 0.8, 0],
        ],
        [
          [0, [4.0, 2.8]],
          [1, [3.6, 2.0]],
        ],
        { name: 'pedestal', raw: true, chord: 0.5, brace: 0.3, solid: [0.2, 0.25], pitch: 1.0 },
      );
    }
    M.gird('crosshead');
    for (const z of [-1.7, 1.7])
      b.extrude(
        [
          [-rx - 1.4, ty - 0.4],
          [-rx + 1, ty - 1.6],
          [rx - 1, ty - 1.6],
          [rx + 1.4, ty - 0.4],
          [rx + 1.4, ty + 0.7],
          [-rx - 1.4, ty + 0.7],
        ],
        z - 0.3,
        z + 0.3,
        { b: 0.06 },
      );
    batch(() => {
      for (let i = -2; i <= 2; i++) {
        if (!i) continue;
        const x = i * rx * 0.3 + (Math.abs(i) === 1 ? Math.sign(i) * 0.5 : 0);
        beam([x, ty - 0.3, -1.7], [x, ty - 0.3, 1.7], 0.5, 1.3);
      }
    });
    if (Q === 0)
      batch(() => {
        for (let x = -rx; x <= rx + 0.01; x += rx / 4)
          for (const s of [-1, 1]) member([x, ty - 0.5, s * 2.05], [x, ty + 0.7, s * 2.05], rect(0.25, 0.12), ZA);
      });
    b.colBox([0, ty - 0.4, 0], [2 * rx + 2.8, 2.2, 4]);
    b.zone('deposit', [0, 7.5, 0], 6, 0.4);
    //
    barrel([0, 0, 0], 7.3, ty + 1.9, 1.35);
    M.cast('ram-collars');
    batch(() => {
      for (const x of [-rx, 0, rx]) tile(x, ty - 0.2, ty + 0.5, 0, x ? 2.4 : 3.2, 3.6, 0.4);
      for (const z of [-1, 1]) tile(0, ty - 0.1, ty + 0.5, z * 2.6, 2.0, 2.0, 0.3);
    });
    //
    for (const z of [-1, 1]) barrel([0, 0, z * 2.9], ty - 1.6, ty + 1.5, 0.45);
    for (const s of [-1, 1]) barrel([s * rx, 0, 0], ty - 1.4 - stroke * 0.6, ty + 1.9, 0.75);
    //
    M.gird('service-bulkhead');
    b.box([0, ty - 3.2, -0.3], [4.2, 3.4, 2.8], 0.1);
    powerPack([0, ty - 3.3, 1.8]);
    access([-0.3, ty - 3.3, -1.7], [0, 0, -1], [0, 1, 0], { h: 1.5 });
    b.zone('heat', [0, ty - 3.2, 2.2], 4, 0.4);
    workLight([rx + 1.4, ty + 0.1, 0], [1, 0, 0], 1, 16);
    b.joint('lift', [0, ty, 0], [0, 1, 0], { type: 'slider', limits: [-1.2, 1.6] }, () => {
      const cy = gy - 2.4;
      pushRod([0, 0, 0], ty - 1, cy + 0.6, 0.95);
      for (const s of [-1, 1]) {
        pushRod([s * rx, 0, 0], ty - 1 - stroke * 0.5, cy, 0.5);
        M.cast('rod-head');
        b.at([s * rx, 0, 0], () =>
          stack([
            [cy - 0.8, 1.2, 1.2],
            [cy - 0.4, 1.7, 1.7],
          ]),
        );
      }
      M.gird('yoke');
      b.extrude(
        [
          [-rx - 0.9, cy - 0.5],
          [-2, cy - 1.2],
          [2, cy - 1.2],
          [rx + 0.9, cy - 0.5],
          [rx + 0.9, cy + 0.4],
          [-rx - 0.9, cy + 0.4],
        ],
        -0.8,
        0.8,
        { b: 0.08 },
      );
      for (const z of [-1, 1]) pushRod([0, 0, z * 2.9], ty - 1, cy, 0.28);
      M.gird('cross-yoke');
      b.box([0, cy - 0.1, 0], [1.3, 0.8, 6.6], 0.06);
      M.cast('yoke-seat');
      stack([
        [cy + 0.3, 3, 2.9],
        [gy - 1.3, 2.6, 2.9],
      ]);
      b.colBox([0, cy - 0.3, 0], [2 * rx + 1.8, 1.4, 1.6]);
      for (const s of [-1, 1]) {
        const pa = [s * (rx - 0.2), cy + 0.5, 0],
          pb = [s * (rx + 0.4), gy + 1.0, 0];
        ram('trim-' + (s > 0 ? 'r' : 'l'), 'lift', pa, 'grip-keel', pb, 0.3, ZA, { split: 0.6, ext: 0.35 });
        M.cast('trim-seat');
        b.box([pa[0], cy + 0.35, 0], [0.9, 0.4, 1.0], 0.05);
      }
      b.body('lift', { mass: 9000, material: 'steel' });
      platen('grip-keel', [0, gy, 0], [0, 1, 0], L, W, 22000, {
        lim: 0.08,
        inside: () => {
          M.gird('trim-pad');
          for (const s of [-1, 1]) b.box([s * (rx + 0.4), gy + 1.3, 0], [1.2, 0.9, 3.6], 0.06);
          for (const s of [-1, 1]) {
            const sg = s > 0 ? 'r' : 'l';
            retainer('jaw-' + sg, 'grip-' + sg, 'grip-keel', [s * (L / 2 + 0.7), gy + 0.9, 0], s, 3.4, {
              ram: 'ram-' + sg,
              extra: s < 0 ? (pv) => hardpoint('jaw-tie', [pv[0] - 0.5, pv[1] + 2.2, 0.44], ZA, 'tether') : null,
            });
          }
        },
      });
    });
    b.socket('hold', 'hold', [0, gy + STAND, 0], [0, 1, 0], ZA, L * 0.45);
    b.zone('soot', [0, ty, 0], 6, 0.3);
    b.body('slew', { mass: 42000, material: 'steel' });
  });
  b.view('platen', [L * 0.6, gy + 11, 17], [2, gy + 1, 0], 45);
  b.view('rams', [rx + 11, ty + 4, 20], [1, ty + 5, 0], 45);
  b.view('rear-access', [-8, ty + 1, -15], [0, ty - 3, -1], 42);
  return {
    demo: (t) => {
      const g = ease(t, 20);
      return {
        slew: 0.3 * Math.sin((t / 32) * TAU),
        'jaw-r': 0.45 * g,
        'jaw-l': 0.45 * g,
        lift: 2 * ease(t, 20, PI) - 1,
        'grip-keel': 0.05 * Math.sin(t / 7),
      };
    },
  };
}

function buildClampB() {
  //
  //
  const hy = K.height,
    sp = K.spread;
  const cant = 0.32,
    n = [Math.sin(cant), Math.cos(cant), 0],
    t = [n[1], -n[0], 0];
  const leaf = 8.6 * (0.5 + 0.5 * sp),
    W = 9.5 * (0.6 + 0.4 * sp);
  const head = [1.5 * sp, 9 + 13.5 * hy, 0];
  const at = (u, v, z = 0) => add(add(madd(head, t, u), mul(n, v)), [0, 0, z]);
  foot(3.8, 2.0);
  slewBase(4.6, 3.0);
  b.body('root', { mass: 18000, material: 'steel' });
  const knee0 = at(-1.5, -7.2),
    sh = at(0, -4.2);
  b.joint('slew', [0, 4.6, 0], [0, 1, 0], { limits: [-2.4, 2.4] }, () => {
    slewTop(4.6, 3.0);
    M.cast('turntable');
    stack(
      [
        [5.0, 5.4, 5.4],
        [5.7, 7.6, 5.4, -0.3],
        [7.2, 8.0, 5.2, -0.3],
        [7.9, 6.6, 4.6, -0.5],
      ],
      { prof: oct8 },
    );
    b.colBox([-0.3, 6.4, 0], [8, 3, 5.4]);
    const col = truss(
      [[-1.8, 7.2, 0], [mix(-1.8, knee0[0], 0.2) - 1.6, mix(7.2, knee0[1], 0.5), 0], add(knee0, [0, 0.6, 0])],
      keys([
        [0, [4.2, 4.4]],
        [0.6, [4.0, 3.8]],
        [1, [3.4, 3.6]],
      ]),
      { name: 'column', poly: 2, chord: 0.55, brace: 0.32, solid: [0.2, 0.22], panels: [[0.42, 0.64]], pitch: 1.0 },
    );
    const fb = col.at(0.53);
    //
    b.on(
      head,
      n,
      () => {
        //
        M.cast('carrier');
        b.extrude(
          [
            [-leaf * 0.7, -4.6],
            [-3.2, -7.6],
            [0.2, -7.6],
            [leaf * 0.7, -4.8],
            [leaf * 0.7, -3.4],
            [-leaf * 0.7, -3.4],
          ],
          -1.5,
          1.5,
          { b: 0.1 },
        );
        M.gird('carrier-plates');
        for (const z of [-1.7, 1.7])
          b.extrude(
            [
              [-leaf * 0.72, -4.7],
              [-3.2, -7.7],
              [0.2, -7.7],
              [leaf * 0.72, -4.9],
              [leaf * 0.72, -3.3],
              [-leaf * 0.72, -3.3],
            ],
            z - 0.2,
            z + 0.2,
          );
        if (Q < 2) {
          const e = leaf * 0.72,
            y0 = (x) =>
              x < -3.2 ? mix(-4.7, -7.7, (x + e) / (e - 3.2)) : x < 0.2 ? -7.7 : mix(-7.7, -4.9, (x - 0.2) / (e - 0.2));
          batch(() => {
            for (let x = -leaf * 0.6; x < leaf * 0.65; x += leaf * 0.2)
              for (const z of [-1, 1])
                member(
                  [x, y0(Math.abs(x + 0.15) > Math.abs(x) ? x + 0.15 : x - 0.15) + 0.15, z * 1.98],
                  [x, -3.35, z * 1.98],
                  rect(0.3, 0.14),
                  ZA,
                );
          });
        }
        b.colBox([0, -4.8, 0], [leaf * 1.4, 3, 3.8]);
        for (const s of [-1, 1]) barrel([s * leaf * 0.5 + s * 0.4, 0, 0], -6.2, -3.0, 1.0);
      },
      ZA,
    );
    //
    for (const z of [-1.9, 1.9]) {
      const ra = [3.6, 8.0, z],
        rb = at(leaf * 0.5, -5.4, z);
      lug(ra, [2.8, 7.2, z], 0.6);
      lug(rb, at(leaf * 0.4, -4.6, z * 0.8), 0.6);
      ram(z > 0 ? 'ram-anvil' : 'ram-brace', 'slew', ra, 'jaw-anvil', rb, 0.48);
    }
    powerPack(add(fb.p, [0, 0, fb.w / 2 + 0.85]));
    access(add(fb.p, [-0.3, 0, -fb.w / 2 - 0.12]), [0, 0, -1], [0, 1, 0], { h: 1.3 });
    workLight(at(0, -4, 1.9), ZA, 1, 16);
    b.zone('heat', add(fb.p, [0, 0, 3]), 4, 0.4);
    b.zone('deposit', [0, 8, 0], 5, 0.4);
    b.joint('jaw-anvil', sh, n, { type: 'slider', limits: [-0.5, 1.4] }, () => {
      b.on(
        head,
        n,
        () => {
          for (const s of [-1, 1]) {
            const x = s * (leaf * 0.5 + 0.4);
            pushRod([x, 0, 0], -5.4, -1.2, 0.68);
            M.cast('rod-head');
            b.at([x, 0, 0], () =>
              stack([
                [-1.9, 1.8, 2.0],
                [-1.2, 2.7, 2.9],
              ]),
            );
          }
          M.gird('leaf-yoke');
          b.box([0, -2.0, 0], [leaf + 2, 0.7, 1.2], 0.06);
        },
        ZA,
      );
      b.body('jaw-anvil', { mass: 6000, material: 'steel' });
      platen('grip-anvil', at(leaf * 0.5 + 0.4, 0), n, leaf, W, 11000, { lim: 0.07 });
      platen('grip-throat', at(-leaf * 0.5 - 0.4, 0), n, leaf, W, 11000, {
        lim: 0.07,
        inside: () =>
          b.on(
            at(-leaf * 0.5 - 0.4, 0),
            n,
            () =>
              retainer('jaw-hook', 'grip-hook', 'grip-throat', [-leaf / 2 - 0.7, 0.9, 0], -1, 3.8, { ram: 'ram-hook' }),
            ZA,
          ),
      });
    });
    b.socket('hold', 'hold', at(0, STAND), n, mul(t, -1), leaf);
    b.body('slew', { mass: 44000, material: 'steel' });
  });
  b.view('platen', at(12, 14, 18), at(0, 1), 45);
  b.view('rams', [18, 13, 22], [1, mix(8, head[1], 0.55), 0], 45);
  b.view('rear-access', [-14, fb2(head), -17], [-2, fb2(head) - 3, -1], 42);
  return {
    demo: (t) => ({
      slew: 0.35 * Math.sin((t / 36) * TAU),
      'jaw-hook': 0.45 * ease(t, 22),
      'jaw-anvil': 1.4 * ease(t, 22, PI) - 0.3,
      'grip-anvil': 0.04 * Math.sin(t / 6),
      'grip-throat': -0.04 * Math.sin(t / 6),
    }),
  };
}
const fb2 = (h) => mix(8, h[1] - 7, 0.6);

//
const tun = (w, h) => (Q === 2 ? rect(w, h) : C.PROFILE.chamfer(w, h, Math.min(w, h) * 0.24));
const frame8 = (w, h) => C.PROFILE.chamfer(w, h, Math.min(w, h) * 0.24);
//
function tunnelRing(x, len2, w, h, t) {
  plane([x, 0, 0], ZA, [0, 1, 0], () =>
    b.hoop(frame8(w + 2 * t, h + 2 * t), frame8(w - 0.1, h - 0.1), -len2 / 2, len2 / 2),
  );
}
function cabin(c, s, o = {}) {
  //
  M.white(o.name ?? 'cabin');
  const [w, h, d] = s;
  b.on(
    sub(c, [w / 2, 0, 0]),
    [1, 0, 0],
    () => {
      const k = o.k ?? 0.7;
      stack(
        [
          [0, h * 0.8, d * 0.8],
          [k, h, d],
          [w - k, h, d],
          [w, h * 0.82, d * 0.82],
        ],
        { prof: tun },
      );
    },
    ZA,
  );
  if (Q < 2) {
    M.cast('cabin-frame');
    for (const f of o.frames ?? [0.3, 0.75])
      b.at([c[0] - w / 2 + f * w, c[1], c[2]], () => tunnelRing(0, 0.22, d, h, 0.1));
  }
  b.colBox(c, s);
}
const win = (p, n, glow = 0) => b.on(p, n, () => b.window(0.6, 0.9, glow), [0, 1, 0]);

function buildServiceA() {
  //
  const hy = K.height,
    sp = K.spread,
    Y = [0, 1, 0];
  const hyY = 8 + 6 * hy,
    A1 = 4 + 8 * sp,
    trav = 5 + sp;
  foot(3.6, 1.3);
  //
  const rs = truss(
    [
      [0, 3.2, 0],
      [0, hyY - 3, 0],
    ],
    [
      [0, [3.4, 3.4]],
      [1, [2.8, 2.8]],
    ],
    { name: 'riser', raw: true, chord: 0.36, solid: [0.12, 0.15], spine: false, lace: 'all', pitch: 1.0 },
  );
  M.white('riser-tube');
  b.cyl(1.05, 3, hyY - 2.8, { n: 24, b: 0 });
  if (Q < 2) {
    M.cast('riser-bands');
    for (let y = 5; y < hyY - 4; y += 2.6) b.ring(1.0, 1.15, y, y + 0.2, { n: 24, b: 0 });
  }
  rails(rs.pt(0.1, 1.75, 1.6), rs.pt(0.9, 1.6, 1.4), ZA);
  slewBase(hyY - 2.6, 1.9);
  b.body('root', { mass: 20000, material: 'steel' });
  const hp = [2.6, hyY, 0],
    ang = 0.32;
  b.joint('slew', [0, hyY - 2.6, 0], Y, { limits: [-2.4, 2.4] }, () => {
    slewTop(hyY - 2.6, 1.9);
    M.gird('deck-beam');
    for (const z of [-1.1, 1.1]) {
      const l = limb(
        [
          [-5.5, hyY - 1.9, z],
          [0, hyY - 1.9, z],
          [2.4, hyY - 1.9, z],
        ],
        [
          [0, [0.4, 0.6]],
          [0.6, [0.5, 1.0]],
          [1, [0.45, 0.7]],
        ],
        { raw: true },
      );
      stiffen(l, 0.1, 0.9, 1.4);
    }
    //
    cabin([-2.2, hyY + 0.3, 0], [7, 3.6, 3.4], { name: 'vestibule', frames: [0.22, 0.78] });
    for (const [x, g] of [
      [-3.6, 1.3],
      [-2.6, 1.3],
      [-0.3, 0],
    ])
      win([x, hyY + 0.6, 1.7], ZA, g);
    railRun([-4.6, hyY - 0.5, 1.7], [-0.2, hyY - 0.5, 1.7], ZA);
    access([-2.2, hyY + 0.3, -1.7], [0, 0, -1], Y);
    b.on(
      [-5.6, hyY + 0.2, 0],
      [-1, 0, 0],
      () => {
        M.gird('airlock');
        b.lathe(
          [
            [1.3, -0.1],
            [1.3, 1.8],
            [1.0, 2.2],
            [0, 2.2],
          ],
          { n: 24 },
        );
        M.mach('airlock-door', { contact: 0.8 });
        b.cyl(0.7, 2.1, 2.32, { n: 20 });
        b.socket('airlock', 'work', [0, 2.3, 0], Y, ZA, 1);
      },
      Y,
    );
    b.mat('mli-cloth', { name: 'gas-store' });
    rev(
      [-3.6, hyY + 2.55, 0],
      [1, 0, 0],
      [
        [0, -1.4],
        [0.45, -1.1],
        [0.45, 1.1],
        [0, 1.4],
      ],
      { n: 14 },
    );
    if (Q < 2) {
      M.cast('store-saddle');
      for (const x of [-4.3, -2.9]) b.box([x, hyY + 2.2, 0], [0.2, 0.5, 0.8], 0);
    }
    beacon([-5.3, hyY + 1.9, 0.8]);
    //
    M.cast('hinge-frame');
    fork(hp, [1.2, hyY - 0.8, 0], ZA, 0.55, 1.8, 0.2, 0.8);
    const ra = [1.6, hyY + 3.6, 0];
    M.gird('kingpost');
    for (const z of [-0.9, 0.9]) beamI([-0.6, hyY + 1.9, z], [1.5, hyY + 3.5, z * 0.5], 0.3, 0.6, ZA, 0.6);
    limb(
      [
        [2.0, hyY + 1.3, 0],
        [1.6, hyY + 3.5, 0],
      ],
      [
        [0, [1.2, 0.7]],
        [1, [0.9, 0.5]],
      ],
      { ...solid, raw: true },
    );
    b.body('slew', { mass: 18000, material: 'assembly' });
    b.with(() => {
      b.move(hp);
      b.turn(ZA, ang);
      const rb = [Math.min(7.5, A1 - 2), 2.2, 0],
        dx = ra[0] - hp[0],
        dy = ra[1] - hp[1];
      ram(
        'ram-luff',
        'slew',
        [dx * Math.cos(ang) + dy * Math.sin(ang), dy * Math.cos(ang) - dx * Math.sin(ang), 0],
        'luff',
        rb,
        0.3,
        ZA,
        { split: 0.55, ext: 0.4 },
      );
      b.joint('luff', [0, 0, 0], ZA, { limits: [-0.2, 0.18] }, () => {
        const w = 2.6,
          h = 3.1;
        //
        b.mat('mli-silver', { name: 'hinge-boot' });
        rev(
          [-1.8, 0, 0],
          [1, 0, 0],
          [
            [1.25, 0],
            [1.45, 0.4],
            [1.3, 0.8],
            [1.45, 1.2],
            [1.3, 1.6],
            [1.45, 2.0],
            [1.3, 2.4],
            [1.3, 2.8],
          ],
          { n: 24 },
        );
        M.cast('knuckle');
        for (const z of [-1, 1]) boss([0, 0, z * 1.55], ZA, 0.5, 0.22, { n: 16 });
        M.white('outer-stage');
        b.loft(
          [0.8, A1].map((x) => tun(w, h).map(([z, y]) => [x, y, z])),
          { crease: 0.5 },
        );
        M.cast('stage-frames');
        tunnelRing(1.1, 0.6, w, h, 0.18);
        tunnelRing(A1 - 0.3, 0.7, w, h, 0.22);
        if (Q < 2) for (let x = 3.6; x < A1 - 1.5; x += 2.8) tunnelRing(x, 0.18, w, h, 0.08);
        for (const [i, g] of [
          [4.3, 1.2],
          [5.3, 0],
          [A1 - 2, 1],
        ])
          if (i < A1 - 1) {
            win([i, 0.15, w / 2], ZA, g);
            win([i, 0.15, -w / 2], [0, 0, -1], g * 0.6);
          }
        //
        M.gird('stage-girders');
        for (const z of [-1, 1]) {
          const l = limb(
            [
              [0.2, -0.9, z * 1.55],
              [A1, -0.9, z * 1.55],
            ],
            [
              [0, [0.4, 1.1]],
              [0.2, [0.35, 0.9]],
              [1, [0.3, 0.5]],
            ],
            { raw: true },
          );
          stiffen(l, 0.1, 0.95, 1.6);
        }
        if (Q === 0) {
          M.mach('guide-rail');
          batch(() => {
            for (const z of [-0.5, 0.5])
              member([1.4, h / 2 + 0.08, z], [A1 - 0.6, h / 2 + 0.08, z], rect(0.14, 0.16), Y);
          });
        }
        lug(rb, [rb[0] - 0.3, 1.45, 0], 0.42);
        b.colBox([A1 / 2, 0, 0], [A1, 3.2, 2.8]);
        b.body('luff', { mass: 8000, material: 'assembly' });
        b.joint('extend', [A1, 0, 0], [1, 0, 0], { type: 'slider', limits: [-2, trav - 2.5] }, () => {
          const e = A1 + 4.5,
            w2 = 2.15,
            h2 = 2.65;
          b.mat('mli-cloth', { name: 'inner-stage' });
          b.loft(
            [e - trav - 4, e].map((x) => tun(w2, h2).map(([z, y]) => [x, y, z])),
            { crease: 0.5 },
          );
          if (Q < 2) {
            M.gird('inner-frames');
            for (let x = e - 1; x > e - trav - 3; x -= Q ? 3 : 1.5) tunnelRing(x, 0.14, w2, h2, 0.07);
          }
          //
          cabin([e + 1.5, 0, 0], [3.2, 3.3, 3.1], { name: 'dock-head', frames: [0.62], k: 0.45 });
          win([e + 0.95, 0.4, 1.55], ZA, 1.3);
          workLight([e + 1.2, 1.65, 0], Y, 1, 14);
          const dr = 1.25;
          b.on(
            [e + 3.0, 0, 0],
            [1, 0, 0],
            () => {
              b.mat('mli-silver', { name: 'bellows' });
              const pr = [[1.05, -0.1]];
              if (Q === 0) for (let i = 0; i < 6; i++) pr.push([i % 2 ? 1.15 : 1.02, i * 0.15]);
              else pr.push([1.1, 0.8]);
              b.lathe(pr, { n: 28 });
              M.mach('dock-collar', { contact: 0.8 });
              b.lathe(
                [
                  [0, 0.7],
                  [1.1, 0.7],
                  [dr + 0.15, 1.0],
                  [dr + 0.15, 1.3],
                  [dr, 1.5],
                  [dr * 0.7, 1.5],
                  [dr * 0.65, 1.3],
                  [0, 1.3],
                ],
                { n: 32 },
              );
              M.pad('seal');
              b.lathe(
                [
                  [dr * 0.85, 1.5],
                  [dr * 0.82, 1.55],
                  [dr * 0.72, 1.55],
                  [dr * 0.7, 1.5],
                ],
                { n: 32 },
              );
              if (Q < 2) {
                M.cast('latches');
                b.radial(4, () => b.box([dr + 0.2, 1.25, 0], [0.25, 0.5, 0.3], 0.04), PI / 4);
                M.gird('guide-petals', { contact: 0.9 });
                b.radial(3, () =>
                  stack(
                    [
                      [1.45, 0.1, 0.7, dr * 0.97],
                      [1.95, 0.07, 0.3, dr * 0.85],
                    ],
                    { c: 0.3 },
                  ),
                );
                M.dark('dock-door');
                b.cyl(0.55, 1.28, 1.38, { n: 20, b: 0 });
              }
              b.socket('dock', 'dock', [0, 1.5, 0], Y, ZA, dr);
              b.zone('handling', [0, 1.5, 0], 3.5, 1);
              b.colCapsule([0, -5, 0], [0, 0.5, 0], 1.3);
            },
            Y,
          );
          b.body('extend', { mass: 5000, material: 'assembly' });
        });
        //
        const bp = [A1 - 4.5, 1.2, -1.9],
          be = [A1 + 2.5, 4.2, -2.6];
        M.cast('boom-post');
        limb([bp, [bp[0], -0.8, -1.6]], () => [0.5, 0.6], { ...solid, raw: true });
        b.joint('boom', bp, ZA, { limits: [-0.2, 0.9] }, () => {
          M.cast('knuckle');
          boss(bp, ZA, 0.35, 0.4, { n: 12 });
          const el = mix(bp, be, 0.6);
          M.mach('boom-arm');
          limb(
            [bp, el],
            [
              [0, [0.45, 0.6]],
              [1, [0.35, 0.4]],
            ],
            { ...solid, raw: true },
          );
          b.colCapsule(bp, el, 0.3);
          b.body('boom', { mass: 500, material: 'aluminium' });
          b.joint('boom-tip', el, ZA, { limits: [-1.2, 0.6] }, () => {
            M.cast('knuckle');
            boss(el, ZA, 0.3, 0.32, { n: 12 });
            M.mach('boom-forearm');
            limb(
              [el, be],
              [
                [0, [0.3, 0.4]],
                [1, [0.25, 0.3]],
              ],
              { ...solid, raw: true },
            );
            hardpoint('grapple', be, norm(sub(be, el)));
            b.colCapsule(el, be, 0.25);
            b.body('boom-tip', { mass: 300, material: 'aluminium' });
          });
        });
      });
    });
    b.zone('heat', [-5, hyY - 1, 0], 4, 0.35);
  });
  const W2 = (x, y = 0) => [
    hp[0] + x * Math.cos(ang) - y * Math.sin(ang),
    hp[1] + x * Math.sin(ang) + y * Math.cos(ang),
    0,
  ];
  b.view('dock', add(W2(A1 + 8), [7, 3, 9]), W2(A1 + 6), 40);
  b.view('vestibule', [5, hyY + 2, 14], [0, hyY - 1, 0], 40);
  b.view('stages', add(W2(A1), [-3, 5, -13]), W2(A1 - 1), 45);
  return {
    demo: (t) => ({
      slew: 0.3 * Math.sin((t / 40) * TAU),
      luff: 0.1 * Math.sin((t / 24) * TAU),
      extend: -0.5 + 2.2 * ease(t, 18),
      boom: 0.3 * ease(t, 26),
      'boom-tip': -0.4 * ease(t, 26),
    }),
  };
}
//
function vessel(c, ax, r, L, fin, o = {}) {
  const hd = r * (o.head ?? 0.7),
    n = lodk(6, 4, 2),
    P = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * H;
    P.push([r * Math.sin(a), hd - hd * Math.cos(a)]);
  }
  for (let i = n; i >= 0; i--) {
    const a = (i / n) * H;
    P.push([r * Math.sin(a), L - hd + hd * Math.cos(a)]);
  }
  keep(() => {
    b.mat(fin, { name: o.name ?? 'tank', age: A(o.age ?? 0), contact: 0.05 });
    rev(c, ax, P, { n: o.n ?? 40, crease: 1 });
    M.cast('tank-hoop');
    for (const t of o.hoops ?? [])
      rev(
        madd(c, ax, t * L),
        ax,
        [
          [r - 0.05, -0.22],
          [r + 0.14, -0.18],
          [r + 0.14, 0.18],
          [r - 0.05, 0.22],
        ],
        { n: o.n ?? 40 },
      );
    if (o.band) {
      M.gird('tank-band', { tint: [0.7, 0.7, 0.7] });
      rev(
        madd(c, ax, o.band * L),
        ax,
        [
          [r - 0.02, -0.6],
          [r + 0.03, -0.6],
          [r + 0.03, 0.6],
          [r - 0.02, 0.6],
        ],
        { n: o.n ?? 40 },
      );
    }
  });
  b.colCapsule(madd(c, ax, r), madd(c, ax, L - r), r);
}

const straight = (name, p, q, s0, s1 = s0, o = {}) =>
  truss(
    [p, q],
    [
      [0, s0],
      [1, s1],
    ],
    { name, raw: true, chord: clamp(Math.min(...s0) * 0.16, 0.24, 0.45), solid: [0.08, 0.08], ...o },
  );
const beamI = (p, q, w, h, side = ZA, k = 1) => {
  const l = limb(
    [p, q],
    [
      [0, [w, h]],
      [1, [w, h * k]],
    ],
    { raw: true, side },
  );
  stiffen(l, 0.12, 0.88, Math.max(1.2, h * 0.9));
  b.colCapsule(p, q, Math.max(w, h) * 0.5);
  return l;
};

function buildServiceB() {
  //
  const hy = K.height,
    sp = K.spread,
    Y = [0, 1, 0];
  foot(3.6, 1.6);
  const by = 6.4,
    rs = 5.8,
    xa = 10.2 + (sp - 1) * 4,
    xb = -8.5 - (sp - 1) * 4,
    sc = [xa, by + 10.5 + (hy - 1) * 8, 0];
  M.cast('hub-block');
  stack(
    [
      [3.4, 3.2, 3.2],
      [4.6, 5, 4.4],
      [by + 1.6, 5, 4.4],
      [by + 2.1, 4, 3.6],
    ],
    { prof: oct8 },
  );
  b.colBox([0, by, 0], [5, 4.4, 4.4]);
  straight('frame', [2, by, 0], [xa + 3.2, by, 0], [3.6, 3.2], [3.0, 2.2], {
    spine: false,
    panels: [[(xa - 3.5) / (xa + 1.5), (xa - 0.5) / (xa + 1.5)]],
  });
  straight('frame', [-2, by, 0], [xb - 2.2, by + 2.6, 0], [3.4, 3.0], [2.8, 2.0], { lace: 'all' });
  //
  const rows = b.seg(28, 6),
    arc = (t0, t1, r, n) =>
      [...Array(n + 1)].map((_, i) => {
        const t = mix(t0, t1, i / n);
        return [r * Math.cos(t), r * Math.sin(t)];
      });
  b.at(sc, () => {
    b.mat('mli-cloth', { name: 'cryo-sphere', age: A(-0.05) });
    b.lathe(arc(-H, 0.62, rs, (rows * 0.7) | 0), { n: 56, crease: 1 });
    b.mat('mli-gold', { name: 'sun-cap', age: A(0.05) });
    b.lathe(arc(0.62, H, rs, (rows * 0.3) | 0), { n: 56, crease: 1 });
    M.mach('cap-seam');
    b.ring(
      rs * Math.cos(0.62) - 0.2,
      rs * Math.cos(0.62) + 0.06,
      rs * Math.sin(0.62) - 0.1,
      rs * Math.sin(0.62) + 0.1,
      { n: 56, b: 0 },
    );
    M.cast('equator-ring');
    b.lathe(
      [
        [rs - 0.1, -0.4],
        [rs + 0.45, -0.25],
        [rs + 0.45, -0.15],
        [rs + 0.15, -0.1],
        [rs + 0.15, 0.1],
        [rs + 0.45, 0.15],
        [rs + 0.45, 0.25],
        [rs - 0.1, 0.4],
      ],
      { n: 56 },
    );
    M.mach('vent');
    b.lathe(
      [
        [0, rs - 0.3],
        [0.8, rs - 0.3],
        [0.5, rs + 0.4],
        [0.22, rs + 0.6],
        [0.2, rs + 2.2],
        [0.4, rs + 2.6],
        [0, rs + 2.45],
      ],
      { n: 16 },
    );
  });
  b.colSphere(sc, rs + 0.2);
  b.socket('vent', 'thruster', add(sc, [0, rs + 2.6, 0]), Y, [-1, 0, 0], 0.4);
  b.zone('deposit', add(sc, [0, rs + 1.5, 0]), 6, 0.6);
  //
  const R4 = [0, 1, 2, 3].map((i) => {
    const a = PI / 4 + i * H;
    return [Math.cos(a), 0, Math.sin(a)];
  });
  const at = (d, r, y) => [xa + d[0] * r, y, d[2] * r];
  //
  const ry = by + 1.6,
    rr = 3.6;
  M.cast('stand');
  b.at([xa, ry, 0], () =>
    b.lathe(
      [
        [rr - 0.4, -0.4],
        [rr + 0.3, -0.4],
        [rr + 0.3, 0.4],
        [rr - 0.4, 0.4],
        [rr - 0.4, -0.4],
      ],
      { n: 32 },
    ),
  );
  M.gird('stand-spokes');
  for (const s of [-1, 1]) beamI([xa + s * 2.55, ry - 0.5, -2.6], [xa + s * 2.55, ry - 0.5, 2.6], 0.6, 1.2, [1, 0, 0]);
  M.gird('legs');
  const legs = [];
  for (const d of R4) {
    const p = at(d, rr, ry),
      q = at(d, rs + 0.5, sc[1]);
    legs.push([p, q]);
    beamI(p, q, 0.55, 0.9, [-d[2], 0, d[0]], 0.75);
    keep(() => {
      M.cast('leg-shoe');
      disc(q, d, 0.5, 0.5, { n: 16 });
      disc(p, Y, 0.5, 0.9, { n: 12 });
    });
  }
  M.gird('leg-bracing');
  batch(() => {
    for (let i = 0; i < 4; i++) {
      const [p, q] = legs[i],
        [p2, q2] = legs[(i + 1) % 4],
        d = R4[i],
        o2 = norm(add(d, R4[(i + 1) % 4]));
      member(mix(p, q, 0.08), mix(p2, q2, 0.45), braceP(0.24), o2);
      member(mix(p, q, 0.45), mix(p2, q2, 0.45), braceP(0.3), o2);
      if (!Q) member(mix(p2, q2, 0.08), mix(p, q, 0.45), rect(0.18, 0.18), o2);
    }
  });
  //
  M.gird('sump');
  rev(
    [xa, ry, 0],
    Y,
    [
      [0.9, -0.5],
      [0.9, sc[1] - rs - ry - 0.6],
      [1.6, sc[1] - rs - ry - 0.1],
      [1.9, sc[1] - rs - ry + 0.4],
    ],
    { n: 20 },
  );
  const tx = -0.6,
    tz = 0.6,
    ty = by + 9.5 * hy;
  //
  const v1 = [xb, by + 3.8, 0],
    L1 = 14 * hy,
    v2 = [xb + 4.3, by + 0.5, -3.8],
    v3 = add(v2, [-3.0, 2.5, -0.2]),
    L2 = 9 * hy,
    L3 = 7 * hy;
  vessel(v1, Y, 2.5, L1, 'paint-white', { name: 'coolant-tank', hoops: [0.2, 0.5, 0.8], band: 0.68 });
  vessel(v2, Y, 1.3, L2, 'mli-silver', { name: 'pressurant-tank', hoops: [0.3, 0.75], n: 28 });
  vessel(v3, Y, 1.1, L3, 'mli-silver', { name: 'pressurant-tank', hoops: [0.3, 0.75], n: 24 });
  M.cast('tank-skirt');
  rev(
    add(v1, [0, -1.4, 0]),
    Y,
    [
      [0, 0],
      [1.8, 0],
      [2.0, 1.6],
      [2.58, 3.2],
      [2.4, 3.3],
    ],
    { n: 36 },
  );
  M.gird('outrigger');
  for (const [v, L, to] of [
    [v2, L2, [tx - 1.2, 0, tz - 1.2]],
    [v3, L3, [xb, 0, -2.3]],
  ]) {
    beamI([v[0], by + (-2 - v[0]) * 0.3, -1.2], [v[0], v[1] + 0.8, v[2]], 0.6, 1.1, [1, 0, 0], 0.7);
    const y = v[1] + L * 0.75;
    batch(() => member([v[0], y, v[2]], [to[0], y, to[2]], braceP(0.35), Y));
  }
  rails([xb, v1[1] + 4, 2.52], [xb, v1[1] + L1 - 2.5, 2.52], ZA);
  //
  straight('tower', [tx, by + 1.6, tz], [tx, ty + 0.2, tz], [3.0, 3.0], [2.6, 2.6], {
    lace: 'all',
    spine: false,
    side: [1, 0, 0],
  });
  M.white('riser-tube');
  b.at([tx, 0, tz], () => b.cyl(0.95, by + 1.5, ty + 0.5, { n: 20, b: 0 }));
  cabin([tx - 0.3, ty + 1.8, tz + 0.3], [5.2, 3.4, 3.8], { name: 'control-cab', frames: [0.2, 0.85] });
  for (const [x, g] of [
    [-0.6, 1.3],
    [0.4, 1.3],
    [1.4, 0],
  ])
    win([tx - 0.3 + x, ty + 2.1, tz + 2.2], ZA, g);
  win([tx + 2.3, ty + 2.1, tz + 0.3], [1, 0, 0], 1);
  beacon([tx - 1.8, ty + 3.5, tz]);
  //
  M.gird('pump-skid');
  stack(
    [
      [by - 1.0, 3.0, 1.6, 0.2, 3.0],
      [by + 1.8, 3.4, 1.8, 0, 3.1],
    ],
    { c: 0.2 },
  );
  access([-0.4, by + 0.6, 3.95], ZA, Y, { h: 1.3 });
  b.colBox([0, by + 0.4, 3.1], [3.4, 2.8, 1.8]);
  //
  M.mach('transfer-main', { age: A(0.05) });
  const vt = v1[1] + L1;
  pipe(
    [
      [xb, vt - 0.3, 0],
      [xb, vt + 1.0, 0],
      [xb + 3.6, vt + 1.0, 0],
      [xb + 3.6, by + 2.6, 0],
      [tx, by + 2.6, 0.3],
    ],
    0.25,
    0.8,
  );
  if (Q < 2) {
    M.cast('line-stay');
    batch(() =>
      member(
        [xb + 2.5, Math.min(ty - 1, v1[1] + L1 * 0.5), 0],
        [tx - 1.3, Math.min(ty - 1, v1[1] + L1 * 0.5), 0.3],
        braceP(0.4),
        Y,
      ),
    );
  }
  b.mat('mli-cloth', { name: 'cryo-main' });
  pipe(
    [
      [xa, ry, 0],
      [xa, by - 0.2, 0],
      [3, by - 0.2, 0],
      [1, by, 2.6],
    ],
    0.38,
    0.9,
  );
  //
  const bp = [1.6, by + 3.2, 2.8],
    bm = [3.2, by + 7.2, 6],
    be = [4.5, by + 6.5, 6 + 5 * sp];
  M.cast('boom-mount');
  limb(
    [[1.2, by + 1, 2.2], bp],
    [
      [0, [1.2, 1.4]],
      [1, [0.7, 0.8]],
    ],
    { ...solid, raw: true, side: [1, 0, 0] },
  );
  b.joint('boom', bp, [1, 0, 0], { limits: [-0.3, 0.5] }, () => {
    M.cast('knuckle');
    boss(bp, [1, 0, 0], 0.45, 0.55, { n: 14 });
    M.gird('boom-arm');
    const l = limb(
      [bp, bm],
      [
        [0, [0.6, 0.9]],
        [1, [0.45, 0.6]],
      ],
      { raw: true, side: norm(cross(sub(bm, bp), Y)) },
    );
    if (Q < 2) {
      M.mach('boom-line');
      b.rod(l.pt(0.05, 0.5, 0), l.pt(1, 0.5, 0), 0.15, 0.15, { n: 8 });
    }
    M.cast('knuckle');
    boss(bm, [1, 0, 0], 0.38, 0.4, { n: 14 });
    M.gird('boom-arm');
    const l2 = limb(
      [bm, be],
      [
        [0, [0.45, 0.6]],
        [1, [0.35, 0.4]],
      ],
      { raw: true, side: norm(cross(sub(be, bm), Y)) },
    );
    if (Q < 2) {
      M.mach('boom-line');
      b.rod(l2.pt(0, 0.42, 0), l2.pt(1, 0.38, 0), 0.13, 0.13, { n: 8 });
    }
    const dd = norm(sub(be, bm));
    M.mach('coupling', { contact: 0.9 });
    rev(
      be,
      dd,
      [
        [0, -0.3],
        [0.35, -0.3],
        [0.45, 0.3],
        [0.55, 0.4],
        [0.55, 0.6],
        [0.35, 0.6],
        [0, 0.5],
      ],
      { n: 16 },
    );
    if (Q === 0) {
      M.safe('witness-band');
      rev(
        be,
        dd,
        [
          [0.4, 0.2],
          [0.48, 0.22],
          [0.48, 0.36],
        ],
        { n: 16 },
      );
    }
    b.socket('refuel', 'dock', madd(be, dd, 0.6), dd, Y, 0.55);
    b.zone('soot', be, 3, 0.4);
    b.colCapsule(bp, bm, 0.45);
    b.colCapsule(bm, be, 0.35);
    b.body('boom', { mass: 1800, material: 'steel' });
  });
  b.zone('heat', [0, by, 3], 4, 0.35);
  b.body('root', { mass: 90000, material: 'steel' });
  b.view('tower', [tx - 6, by + 8, 17], [tx + 1, by + 5, 2], 45);
  b.view('stand', [xa + 14, by + 6, 15], [xa, sc[1] - 4, 0], 45);
  b.view('cluster', [xb - 12, by + 12, -15], [xb + 2, by + 7, -1], 45);
  return { demo: (t) => ({ boom: -0.2 + 0.45 * ease(t, 20) }) };
}

function buildServiceC() {
  //
  const hy = K.height,
    sp = K.spread,
    Y = [0, 1, 0],
    top = 10 + 17 * hy;
  foot(3.6, 1.5);
  M.cast('switchgear');
  stack(
    [
      [3.4, 3, 3],
      [4.3, 6.5, 4.2, -0.8],
      [8.3, 6.5, 4.2, -0.8],
      [9.4, 4.0, 3.8, -0.1],
    ],
    { prof: (w, h) => oct8(w, h, 0.25) },
  );
  b.colBox([-0.8, 6.3, 0], [6.5, 5, 4.2]);
  access([0.2, 6.3, 2.12], ZA, Y);
  louvre([-2.6, 6.3, 2.12], ZA, 1.6, 2.6, Y);
  louvre([-0.8, 6.3, -2.12], [0, 0, -1], 3.6, 2.4, Y);
  //
  M.gird('transformer');
  for (const z of [-1.2, 1.2]) {
    b.at([-5.4, 4.2, z], () =>
      b.lathe(
        [
          [0, 0],
          [0.9, 0],
          [1.0, 0.2],
          [1.0, 2.8],
          [0.8, 3.1],
          [0, 3.1],
        ],
        { n: 20 },
      ),
    );
    keep(() => {
      M.mach('bushing');
      rev(
        [-5.4, 7.2, z],
        Y,
        Q
          ? [
              [0.25, 0],
              [0.18, 1.3],
              [0, 1.4],
            ]
          : [
              [0.3, 0],
              [0.3, 0.3],
              [0.16, 0.35],
              [0.26, 0.5],
              [0.15, 0.6],
              [0.25, 0.75],
              [0.14, 0.85],
              [0.23, 1.0],
              [0.13, 1.1],
              [0.13, 1.4],
              [0, 1.4],
            ],
        { n: 10 },
      );
      if (Q < 2) {
        M.dark('bus');
        pipe(
          [
            [-5.4, 8.5, z],
            [-5.4, 9.6, z],
            [-1.4, 10.6, z * 0.8],
          ],
          0.1,
          0.5,
        );
        b.mat('radiator', { name: 'fins' });
        b.at([-5.4, 5.7, z], () => b.radial(10, () => b.box([1.15, 0, 0], [0.4, 2.2, 0.05], 0)));
      }
    });
  }
  M.gird('rack');
  batch(() => {
    for (const z of [-2.1, 2.1]) {
      member([-3.8, 4.0, z], [-6.7, 4.0, z], braceP(0.4), Y);
      member([-6.3, 4.0, z], [-2, 3.2, z * 0.5], braceP(0.25), Y);
    }
    member([-6.6, 4.0, -2.1], [-6.6, 4.0, 2.1], braceP(0.4), Y);
    for (const z of [-1.2, 1.2]) member([-4, 4.0, z], [-6.6, 4.0, z], rect(0.6, 0.3), Y);
  });
  b.colBox([-5.4, 5.8, 0], [2.8, 3.4, 4.6]);
  b.zone('heat', [-5.5, 6, 0], 6, 0.85);
  //
  const hx = 4,
    kn = [0, mix(9, top, 0.4), 0];
  const m1 = straight('mast', [0, 8.8, 0], kn, [3.4, 3.6], [2.8, 2.8], { solid: [0.12, 0.1], lace: 'all' });
  const m2 = straight('mast', [kn[0] + 0.2, kn[1] + 0.6, 0], [hx, top - 0.4, 0], [2.6, 2.6], [1.8, 1.8], {
    solid: [0.08, 0.1],
  });
  M.cast('crank-node');
  stack(
    [
      [kn[1] - 0.6, 3.3, 3.3],
      [kn[1] + 1.0, 3.2, 3.1, 0.3],
      [kn[1] + 1.6, 2.8, 2.8, 0.5],
    ],
    { prof: oct8 },
  );
  //
  const tf = m2.at(0.5);
  M.gird('tie');
  beamI([2.1, 8, 0], [tf.p[0] + 1, tf.p[1], 0], 0.4, 0.6, ZA, 0.8);
  if (Q < 2)
    batch(() => {
      const f = m2.at(0.2);
      member(
        [f.p[0] + 1.2, f.p[1], 0],
        mix([2.1, 8, 0], [tf.p[0] + 1, tf.p[1], 0], (f.p[1] - 8) / (tf.p[1] - 8)),
        rect(0.25, 0.25),
      );
    });
  rails(m1.pt(0.1, 1.95, -0.6), m1.pt(0.9, 1.65, -0.5), ZA);
  //
  const wr0 = [-2.6, kn[1] + 0.2, 0],
    wl = 16 * sp,
    wc = 3.8;
  M.cast('wing-root');
  rev(
    [-1.2, wr0[1], 0],
    [-1, 0, 0],
    [
      [1.0, 0],
      [0.8, 0.8],
      [0.8, 1.4],
      [0, 1.4],
    ],
    { n: 20 },
  );
  b.joint('wing', wr0, [-1, 0, 0], { limits: [-1.1, 1.1] }, () =>
    b.with(() => {
      b.move(wr0);
      b.turn(Y, PI);
      b.turn([1, 0, 0], 0.5);
      M.gird('wing-boom');
      limb(
        [
          [0, 0, 0],
          [wl + 1.6, 0, 0],
        ],
        [
          [0, [0.8, 0.9]],
          [1, [0.3, 0.3]],
        ],
        { raw: true },
      );
      const np = 5,
        pw = (wl - 0.4) / np;
      for (const s of [1, -1])
        for (let i = 0; i < (s > 0 ? np : np - 1); i++) {
          const x0 = 2 + i * pw,
            x1 = x0 + pw - 0.25,
            c = s > 0 ? wc : wc * 0.75,
            y0 = 0.6,
            y1 = y0 + c;
          b.mat('radiator', { name: 'radiator-panel' });
          if (Q === 2 && i) continue;
          if (Q === 2) {
            const ww = pw * (s > 0 ? np : np - 1);
            b.box([x0 + ww / 2, (s * (y0 + y1)) / 2, 0], [ww - 0.25, c, 0.1]);
            continue;
          }
          b.box([(x0 + x1) / 2, (s * (y0 + y1)) / 2, 0], [x1 - x0, c, 0.1], 0);
          if (Q === 0) {
            M.gird('panel-frame');
            batch(() => {
              member([x0, s * 0.2, 0], [x0, s * y1, 0], rect(0.16, 0.2));
              member([x0, s * y1, 0], [x1, s * y1, 0], rect(0.14, 0.16));
            });
          }
        }
      b.colBox([wl / 2 + 1, 0.3, 0], [wl, wc * 1.8, 0.5]);
      b.zone('deposit', [3, 0, 0], 5, 0.3);
      b.body('wing', { mass: 2500, material: 'aluminium' });
    }),
  );
  //
  b.at([hx, top, 0], () => slewBase(0.3, 1.4));
  const hc = [0, top + 3.6, 0],
    yw = 5.2;
  b.joint('pan', [hx, top + 0.3, 0], Y, { limits: [-2.8, 2.8] }, () =>
    b.with(() => {
      b.move(hx, 0, 0);
      b.turn(Y, H); //
      slewTop(top + 0.3, 1.4);
      M.gird('yoke');
      limb(
        [
          [-yw, top + 1.0, 0],
          [0, top + 1.0, 0],
          [yw, top + 1.0, 0],
        ],
        [
          [0, [0.6, 0.6]],
          [0.5, [0.9, 1.0]],
          [1, [0.6, 0.6]],
        ],
        { raw: true },
      );
      for (const s of [-1, 1]) {
        limb(
          [
            [s * yw, top + 0.8, 0],
            [s * yw, hc[1] + 0.2, 0],
          ],
          [
            [0, [0.6, 0.7]],
            [1, [0.5, 0.5]],
          ],
          { ...solid, raw: true },
        );
      }
      b.colBox([0, top + 1.2, 0], [10.6, 1.2, 1]);
      b.body('pan', { mass: 2500, material: 'steel' });
      b.joint('tilt', hc, [1, 0, 0], { limits: [-0.7, 0.5] }, () =>
        b.at(hc, () => {
          b.turn([1, 0, 0], -0.35);
          M.gird('lamp-frame');
          batch(() => {
            member([-yw, 0, 0], [yw, 0, 0], braceP(0.4), Y);
            for (const y of [-1.0, 1.0]) member([-4.6, y, -0.3], [4.6, y, -0.3], rect(0.2, 0.2));
            for (const x of [-4.6, -1.5, 1.5, 4.6]) member([x, -1.7, -0.3], [x, 1.7, -0.3], rect(0.22, 0.22));
          });
          for (let i = 0; i < 7; i++)
            for (let j = 0; j < 3; j++) {
              if ((j === 2 && (i === 0 || i === 6)) || Q === 2) continue;
              const x = (i - 3) * 1.3,
                y = (j - 1) * 1.25;
              if (Q < 2) {
                M.dark('fixture');
                b.on(
                  [x, y, -0.2],
                  ZA,
                  () =>
                    stack(
                      [
                        [0, 0.7, 0.7],
                        [0.7, 1.1, 1.05],
                      ],
                      { prof: rect, crease: 0.3 },
                    ),
                  Y,
                );
              }
              b.lamp([1, 0.95, 0.88], 10);
              b.def.keep = true;
              b.box([x, y, 0.52], [0.9, 0.85, 0.06], 0);
            }
          if (Q === 2) {
            b.lamp([1, 0.95, 0.88], 10);
            b.def.keep = true;
            b.box([0, 0, 0.2], [8.4, 3.2, 0.5]);
          }
          b.socket('lamp', 'lamp', [0, 0, 1], ZA, Y, 3);
          b.light([0, 0, 4], [60, 57, 52], 80, 2);
          b.zone('heat', [0, 0, 0], 6, 0.7);
          b.colBox([0, 0, 0], [9.6, 3.8, 1.2]);
          b.body('tilt', { mass: 2000, material: 'assembly' });
        }),
      );
    }),
  );
  b.body('root', { mass: 30000, material: 'steel' });
  b.view('lamp-head', [hx + 13, top + 8, 9], [hx, top + 3, 0], 40);
  b.view('switchgear', [-9, 10, 14], [-2, 7, 0], 40);
  b.view('wing-root', [-12, wr0[1] + 4, 14], [wr0[0] - 3, wr0[1], 0], 45);
  return {
    demo: (t) => ({
      pan: 0.7 * Math.sin((t / 30) * TAU),
      tilt: -0.4 + 0.6 * ease(t, 17),
      wing: 0.5 * Math.sin((t / 40) * TAU),
    }),
  };
}

//
//
const I34 = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const xd = (m, v) => [0, 1, 2].map((i) => m[i] * v[0] + m[3 + i] * v[1] + m[6 + i] * v[2]);
const xw = (m, v) => add(xd(m, v), [m[9], m[10], m[11]]);
export function mate(host, own, roll = 0) {
  const f = mul(host.forward, -1),
    r0 = cross(host.forward, host.up),
    a = roll * H;
  const u = norm(add(mul(host.up, Math.cos(a)), mul(r0, Math.sin(a)))),
    r = cross(f, u);
  const F = own.forward,
    U = own.up,
    S = cross(F, U);
  const col = (e) => add(add(mul(f, dot(e, F)), mul(u, dot(e, U))), mul(r, dot(e, S)));
  const m = [...col([1, 0, 0]), ...col([0, 1, 0]), ...col([0, 0, 1]), 0, 0, 0];
  return [...m.slice(0, 9), ...sub(host.position, xd(m, own.position))];
}
//
export function assemble(layout, { lod = 0, seed = 1, name = 'berth-assembly' } = {}) {
  const placed = {},
    models = [];
  layout.forEach((it, i) => {
    const g = build({ lod, seed: seed + (it.seed ?? 0), params: { ...it.params, variant: it.variant } });
    let m = I34;
    if (it.on) {
      const [pid, hs, os, roll] = it.on,
        P0 = placed[pid],
        h = P0.g.sockets.find((s) => s.name === hs),
        o = g.sockets.find((s) => s.name === os);
      if (!h || !o) throw new Error(`berth: no socket ${hs} / ${os}`);
      m = mate({ position: xw(P0.m, h.position), forward: xd(P0.m, h.forward), up: xd(P0.m, h.up) }, o, roll);
    }
    placed[it.id] = { g, m };
    models.push({ id: it.id, g, m });
  });
  return merge(models, lod, name);
}
function qmul(a, c) {
  const [x, y, z, w] = a,
    [u, v, t, s] = c;
  return [
    w * u + x * s + y * t - z * v,
    w * v - x * t + y * s + z * u,
    w * t + x * v - y * u + z * s,
    w * s - x * u - y * v - z * t,
  ];
}
function quatOf(m) {
  const x = norm(m.slice(0, 3)),
    y = norm(m.slice(3, 6)),
    z = cross(x, y),
    tr = x[0] + y[1] + z[2];
  let q;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4];
  } else if (x[0] > y[1] && x[0] > z[2]) {
    const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2;
    q = [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
  } else if (y[1] > z[2]) {
    const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2;
    q = [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s];
  } else {
    const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2;
    q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
  }
  return q;
}
function xShape(s, m, q) {
  if (s.type === 'hull') return { ...s, points: s.points.map((p) => xw(m, p)) };
  const o = { ...s, offset: xw(m, s.offset) };
  if (s.rotation) o.rotation = qmul(q, s.rotation);
  return o;
}
function merge(models, lod, name) {
  const nv = models.reduce((s, q) => s + q.g.mesh.partIds.length, 0),
    ni = models.reduce((s, q) => s + q.g.mesh.indices.length, 0);
  const mesh = {
    positions: new Float32Array(nv * 3),
    normals: new Float32Array(nv * 3),
    uvs: new Float32Array(nv * 2),
    edges: new Float32Array(nv),
    ao: new Float32Array(nv).fill(1),
    partIds: new Uint32Array(nv),
    indices: new Uint32Array(ni),
  };
  const out = {
    name,
    lod,
    bounds: { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] },
    triangles: ni / 3,
    mass: 0,
    mesh,
    parts: [],
    joints: [],
    sockets: [],
    zones: [],
    lights: [],
    bodies: [],
    views: [],
    meta: { pieces: [] },
  };
  let vo = 0,
    io = 0;
  const shapes = [];
  for (const { id, g, m } of models) {
    const G = g.mesh,
      n = G.partIds.length,
      po = out.parts.length;
    const seen = new Map();
    for (let i = 0, k = 0; i < n * 3; i += 3, k++) {
      let pb = seen.get(G.partIds[k]);
      if (!pb) seen.set(G.partIds[k], (pb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]));
      for (let c = 0; c < 3; c++) {
        const p = m[c] * G.positions[i] + m[3 + c] * G.positions[i + 1] + m[6 + c] * G.positions[i + 2] + m[9 + c];
        mesh.positions[vo * 3 + i + c] = p;
        mesh.normals[vo * 3 + i + c] = m[c] * G.normals[i] + m[3 + c] * G.normals[i + 1] + m[6 + c] * G.normals[i + 2];
        if (p < pb[c]) pb[c] = p;
        if (p > pb[c + 3]) pb[c + 3] = p;
      }
    }
    for (const pb of seen.values())
      for (let c = 0; c < 3; c++) {
        out.bounds.min[c] = Math.min(out.bounds.min[c], pb[c]);
        out.bounds.max[c] = Math.max(out.bounds.max[c], pb[c + 3]);
      }
    mesh.uvs.set(G.uvs, vo * 2);
    mesh.edges.set(G.edges, vo);
    for (let i = 0; i < n; i++) mesh.partIds[vo + i] = G.partIds[i] + po;
    for (let i = 0; i < G.indices.length; i++) mesh.indices[io + i] = G.indices[i] + vo;
    for (const p of g.parts) {
      const pb = seen.get(p.id);
      out.parts.push({
        ...p,
        id: p.id + po,
        group: 'root',
        name: id + '/' + p.name,
        start: p.start + io,
        bounds: pb ? { min: pb.slice(0, 3), max: pb.slice(3) } : p.bounds,
      });
    }
    for (const s of g.sockets)
      out.sockets.push({
        ...s,
        name: id + '/' + s.name,
        group: 'root',
        position: xw(m, s.position),
        forward: xd(m, s.forward),
        up: xd(m, s.up),
      });
    for (const l of g.lights) out.lights.push({ ...l, group: 'root', position: xw(m, l.position) });
    for (const z of g.zones)
      out.zones.push({ ...z, group: 'root', center: xw(m, z.center), dir: z.dir ? xd(m, z.dir) : null });
    const q = quatOf(m);
    for (const bd of g.bodies) for (const sh of bd.shapes) shapes.push(xShape(sh, m, q));
    out.mass += g.mass;
    out.meta.pieces.push({ id, variant: g.name, transform: m });
    vo += n;
    io += G.indices.length;
  }
  out.bodies.push({ group: 'root', mass: out.mass, material: 'steel', shapes });
  out.demo = () => ({});
  return out;
}
//
//
//
const CRADLE = { keel: 46, rise: 44.3, tie: 36, bend1: 0.95, bend2: 0.67, axisY: 58.1, radius: 36.2 };
function cradleLayout() {
  const K2 = CRADLE,
    L = [];
  let sd = 0;
  const put = (id, variant, params, on) =>
    L.push({ id, variant, seed: sd++, ...(params ? { params } : {}), ...(on ? { on } : {}) });
  const girder = (id, length, heavy, on, deck) =>
    put(id, 'span', heavy ? { length, heavy: 1, ...(deck ? { deck } : {}) } : { length }, on);
  const mount = (id, variant, host, sock, roll = 0, params) => put(id, variant, params, [host, sock, 'base', roll]);
  const foot2 = (s) => ({ bend: K2.bend1, sill: s === 'e' ? 1 : -1 });
  const upper = (r, s) => {
    const [o, i, a, e] = s === 'e' ? ['x+', 'x-', 'end-a', 'end-b'] : ['x-', 'x+', 'end-b', 'end-a'];
    girder(`${r}-rise-${s}`, K2.rise, 0, [`${r}-n-${s}1`, o, a]);
    put(`${r}-n-${s}2`, 'node-a', { bend: K2.bend2 }, [`${r}-rise-${s}`, e, i]);
    mount(`${r}-c-${s}1`, 'clamp-a', `${r}-n-${s}1`, 'y+', 0);
    mount(`${r}-c-${s}2`, 'clamp-b', `${r}-n-${s}2`, 'y+', s === 'e' ? 2 : 0);
  };
  girder('r1-keel', K2.keel, 1);
  put('r1-n-e1', 'node-a', foot2('e'), ['r1-keel', 'end-b', 'x-']);
  put('r1-n-w1', 'node-a', foot2('w'), ['r1-keel', 'end-a', 'x+']);
  girder('tie-e', K2.tie, 1, ['r1-n-e1', 'z-', 'end-a'], 1);
  girder('tie-w', K2.tie, 1, ['r1-n-w1', 'z-', 'end-a'], -1);
  put('r2-n-w1', 'node-a', foot2('w'), ['tie-e', 'end-b', 'z-']);
  girder('r2-keel', K2.keel, 1, ['r2-n-w1', 'x+', 'end-a']);
  put('r2-n-e1', 'node-a', foot2('e'), ['r2-keel', 'end-b', 'x-']);
  for (const r of ['r1', 'r2']) for (const s of ['e', 'w']) upper(r, s);
  //
  mount('svc-fuel', 'service-b', 'tie-e', 'deck', 3, { height: 0.9, spread: 0.9 });
  mount('svc-power', 'service-c', 'tie-w', 'deck', 3, { height: 1.15 });
  return L;
}
export const SAMPLE_LAYOUT = cradleLayout();
export function assembly({ lod = 1, seed = 1 } = {}) {
  const g = assemble(SAMPLE_LAYOUT, { lod, seed });
  const zc = -(CRADLE.tie + 2 * KIT.nodeReach) / 2;
  g.meta.hullAxis = { point: [0, CRADLE.axisY, zc], dir: [0, 0, 1], radius: CRADLE.radius };
  g.lights = g.lights.filter((l) => l.range > 25);
  g.views = [
    { name: 'cradle', position: [150, 90, 170], target: [0, 30, zc], fovY: 45 },
    { name: 'end-on', position: [0, 35, 230], target: [0, 35, zc], fovY: 45 },
    { name: 'keel', position: [-90, 40, 50], target: [0, 8, zc], fovY: 45 },
  ];
  return g;
}

const BUILD = {
  'clamp-a': buildClampA,
  'clamp-b': buildClampB,
  'node-a': buildNodeA,
  'node-b': buildNodeB,
  span: buildSpan,
  'service-a': buildServiceA,
  'service-b': buildServiceB,
  'service-c': buildServiceC,
};

export function build({ lod = 0, seed = 1, params = {} } = {}) {
  K = { ...PARAMS, ...params };
  const v = K.variant ?? VARIANTS[0];
  if (!BUILD[v]) throw new Error(`berth: unknown variant ${v}; use one of ${VARIANTS.join(', ')}`);
  Q = clamp(Math.round(lod), 0, 2);
  K.height = clamp(K.height, 0.75, 1.3);
  K.spread = clamp(K.spread, 0.75, 1.3);
  const vi = VARIANTS.indexOf(v);
  R = C.rng(seed * 31 + vi * 7 + 1);
  base = clamp(AGE[v] + (seed === 1 ? 0 : (R() - 0.5) * 0.08) + (+K.weathering || 0), 0.3, 0.45);
  const size = v === 'span' ? Math.min(K.length, 60) : v.startsWith('node') ? 20 : 32;
  b = new Builder(v, { lod: Q, seed: seed * 17 + vi, size });
  b.q = [1, 0.47, 0.22][Q];
  b.baseAge = +base.toFixed(3);
  M.cast();
  const out = BUILD[v]() || {};
  b.meta = {
    ...b.meta,
    kit: 'berth',
    variant: v,
    age: b.baseAge,
    interface: { ...KIT, mate: 'coincide position, oppose forward, align up' },
  };
  //
  for (const z of b.zones) z.strength = +(z.strength * (z.kind === 'soot' ? 0.4 : 0.6)).toFixed(3);
  for (const p of b.parts) {
    p.age = +clamp(p.age, 0.3, 0.45).toFixed(3);
    if (!p.name || p.name === 'handrail' || p.name.startsWith('hatch'))
      p.contact = Math.min(p.contact, p.name === 'handrail' ? 0.6 : 0.4);
  }
  return b.build({ demo: out.demo || (() => ({})) });
}
