import {
  Kit,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  mix,
  lerp,
  clamp,
  ss,
  TAU,
  D2R,
  spow,
  frame,
  mk,
  spline,
  curve,
  outline,
} from './geo.js';
import { body, blendW } from './fit.js';
import { instep } from '../x13clip-in-suit-boot.js';
import { saddle, saddleScrew } from '../x13clip-in-suit-gear.js';

/*                                                                                                         */
function band(K, S, m, a0, a1, th, o = {}) {
  const t0 = o.t0 ?? 0,
    t1 = o.t1 ?? TAU,
    full = t1 - t0 > TAU - 1e-6,
    lift = o.lift ?? 0,
    tuck = o.tuck ?? 0.008;
  const w = a1 - a0,
    c = Math.min(0.25, (o.bevel ?? th * 0.5) / w);
  const prof = o.prof || [
    [0, -tuck],
    [0.04, th * 0.85],
    [c + 0.1, th],
    [0.9 - c, th],
    [0.96, th * 0.85],
    [1, -tuck],
  ];
  const nu = Math.max(2, K.n(((o.n ?? 36) * (t1 - t0)) / TAU, 2));
  const A = (j, t) => lerp(a0, a1, prof[j][0]) + (o.shift ? o.shift(t) : 0);
  const prev = K.w;
  if (!o.fixed) K.w = null;
  const rec = [];
  const P = (u, v, i, j) => {
    const t = lerp(t0, t1, u),
      a = A(j, t);
    rec.push([a, t]);
    return S.at(a, t, lift + prof[j][1]);
  };
  const L = [0];
  for (let j = 1; j < prof.length; j++)
    L.push(L[j - 1] + Math.hypot((prof[j][0] - prof[j - 1][0]) * w, prof[j][1] - prof[j - 1][1]));
  const am = (a0 + a1) / 2,
    r = len(sub(S.at(am, 0.8, 0), S.inside(am)));
  if (o.skin)
    K.w = () => {
      const [a, t] = rec[k++];
      return S.w(a, t);
    };
  let k = 0;
  K.grid(m, nu, prof.length - 1, P, {
    cu: full,
    out: (p) => (o.inside ? o.inside(p) : S.inside(am)),
    ao: o.ao,
    uv: (u, v, p, i, j) => (o.across ? [u * (t1 - t0) * r, L[j]] : [L[j], u * (t1 - t0) * r]),
  });
  if (!full && o.skin !== undefined)
    for (const [t, s] of [
      [t0, -1],
      [t1, 1],
    ]) {
      const ring = prof.map((_, j) => S.at(A(j, t), t, lift + prof[j][1])),
        ctr = mul(
          ring.reduce((x, y) => add(x, y)),
          1 / ring.length,
        );
      rec.length = 0;
      k = 0;
      if (o.skin) K.w = () => S.w(am, t);
      K.grid(m, ring.length, 1, (u, v, i) => mix(ring[i % ring.length], ctr, v), {
        cu: true,
        out: S.at(am, t - s * 0.2, lift),
      });
    }
  K.w = prev;
}
/*                                                                                                                   */
function conform(S, a, t, F, down, keep = 1) {
  const r = len(sub(S.at(a, t, 0), S.inside(a))),
    sgn = dot(sub(S.at(a, t + 0.1, 0), S.at(a, t, 0)), F.x) > 0 ? 1 : -1;
  return (q) => {
    const p = S.at(a + down * q[1], t + (sgn * q[0]) / r, q[2]),
      d = sub(p, F.o),
      l = [dot(d, F.x), dot(d, F.y), dot(d, F.z)];
    return keep === 1 ? l : mix(q, l, keep);
  };
}
function carabiner(K, F, L = 0.07, W = 0.04, m = 'metal', gate = 'band') {
  const k = K.n(4, 2),
    w = W / 2;
  const P = spline(
    [
      [0, 0, 0],
      [w * 0.7, -L * 0.06, 0],
      [w, -L * 0.3, 0],
      [w * 0.95, -L * 0.75, 0],
      [w * 0.5, -L * 0.97, 0],
      [-w * 0.3, -L, 0],
      [-w * 0.85, -L * 0.85, 0],
      [-w * 0.8, -L * 0.5, 0],
      [-w * 0.6, -L * 0.12, 0],
    ],
    k,
    true,
  ).map((p) => F.p(...p));
  K.sweep(m, P, 0.004, { closed: true, up: F.z, k: K.n(8, 5) });
  if (K.lod === 0) {
    const a = F.p(w * 0.99, -L * 0.36, 0),
      b = F.p(w * 0.97, -L * 0.64, 0),
      G = frame(a, sub(b, a), F.z),
      l = len(sub(b, a));
    K.lathe(
      gate,
      G,
      [
        [0.004, 0],
        [0.0062, 0.002],
        [0.0062, l - 0.002],
        [0.004, l],
      ],
      { seg: 12 },
    );
  }
}
function dRing(K, F, w = 0.036, h = 0.028, r = 0.0034, m = 'steel') {
  const P = spline(
    [
      [-w / 2, 0, 0],
      [0, -0.001, 0],
      [w / 2, 0, 0],
      [w * 0.42, -h * 0.55, 0],
      [0, -h, 0],
      [-w * 0.42, -h * 0.55, 0],
    ],
    K.n(4, 2),
    true,
  ).map((p) => F.p(...p));
  K.sweep(m, P, r, { closed: true, up: F.z, k: K.n(8, 5) });
}
function screw(K, F, r = 0.0028) {
  if (K.fine) K.cyl('steel', F, r, -0.001, r * 0.5, { seg: 8, c: r * 0.3 });
}
const fixed = (K, w) => {
  K.w = () => w;
  return K;
};
function tag(K, m, F, hw, hh) {
  K.grid(m, 1, 1, (u, v) => F.p((u * 2 - 1) * hw, (v * 2 - 1) * hh, 0), {
    uv: (u, v) => [u * 2 - 1, v * 2 - 1],
    nrm: () => F.z,
  });
}

function wrist(SK, B, s, lod) {
  const K = new Kit(lod),
    S = B.limb('arm', s),
    E = S.l1 + S.l2,
    R = SK.RADII.wrist;
  const a0 = E - 0.085,
    a1 = E - 0.036;
  const C = {
    ...S,
    at: (a, t, o) => {
      const p = S.at(a, t, 0),
        c = S.inside(a),
        d = sub(p, c),
        r = len(d),
        k = ss(E - 0.075, E - 0.048, a);
      return mad(c, d, (lerp(r, Math.max(r, R + 0.0035), k) + o) / r);
    },
  };
  C.n = (a, t) => norm(sub(C.at(a, t, 0), S.inside(a)));
  const n = K.fine ? 28 : 16,
    mid = a0 + 0.016;
  band(K, C, 'cuff', a0, mid + 0.004, 0.005, {
    prof: [
      [0, -0.006],
      [0.15, 0.004],
      [0.7, 0.005],
      [1, 0.002],
    ],
    skin: true,
    n,
    across: true,
  });
  fixed(K, S.w(a1 - 0.012, 1.5));
  const c0 = S.inside(mid),
    c1 = S.inside(a1),
    ax = norm(sub(c1, c0));
  let rr = 0;
  for (let k = 0; k < 12; k++)
    for (const a of [mid, a1]) rr = Math.max(rr, len(sub(C.at(a, (k / 12) * TAU, 0), S.inside(a))));
  const L = a1 - mid,
    G = frame(c0, ax, [0, 0, 1]),
    seg = K.n(36, 14);
  K.lathe(
    s === 'R' ? 'anodR' : 'anodB',
    G,
    [
      [rr - 0.006, -0.002],
      [rr + 0.003, 0],
      [rr + 0.0045, 0.003],
      [rr + 0.0045, 0.017],
      [rr + 0.003, 0.02],
      [rr - 0.004, 0.02],
    ],
    { seg, swap: true },
  );
  K.lathe(
    'metal',
    G,
    [
      [rr - 0.004, 0.019],
      [rr + 0.003, 0.02],
      [rr + 0.003, 0.024],
      [rr + 0.0015, 0.025],
      [rr + 0.0015, 0.027],
      [rr + 0.0035, 0.028],
      [rr + 0.0035, L - 0.002],
      [rr + 0.001, L],
      [rr - 0.006, L],
    ],
    { seg },
  );
  if (K.fine)
    for (const t of [0.4, 2.5, 4.6]) {
      const d = G.d(Math.cos(t), Math.sin(t), 0),
        H = frame(G.p(Math.cos(t) * (rr + 0.0045), Math.sin(t) * (rr + 0.0045), 0.01), d, ax);
      K.box('steel', H, 0.008, 0.006, 0.002, 0.001);
    }
  return { name: 'wrist' + s, joint: 'fore' + s, replaces: 'wrist' + s, K };
}

function umbilical(SK, B, lod) {
  const K = new Kit(lod),
    [j, M] = SK.MARKS.umbilical,
    S = B.limb('leg', j.slice(-1));
  const a = dot(sub(M, S.F.o), S.F.d),
    c = S.inside(a),
    rad = sub(M, c);
  const t = Math.atan2(rad[0] * S.F.sg, rad[2]);
  const dir = norm([-1, -0.25, 0.2]);
  const out = norm([rad[0], 0, rad[2]]);
  const surf = S.at(a, t, 0),
    gap = Math.max(0.006, dot(sub(M, surf), out));
  const F = frame(surf, out, mul(S.d, -1)),
    W = conform(S, a, t, F, -1);
  K.slab('charcoal', F.at(0, saddle(0.062, 0.09)[0], 0), ...saddle(0.062, 0.09).slice(1), 0.028, -0.014, 0.006, 0.004, {
    warp: W,
  });
  K.slab('rubber', F.at(0, saddle(0.05, 0.078)[0], 0), ...saddle(0.05, 0.078).slice(1), 0.022, -0.01, 0.011, 0.004, {
    warp: W,
  });
  const top = Math.max(gap - 0.002, 0.016);
  const half = [
    [0, 0.068],
    [0.024, 0.066],
    [0.04, 0.052],
    [0.044, 0.02],
    [0.041, -0.005],
    [0.044, -0.035],
    [0.038, -0.062],
    [0.02, -0.074],
    [0, -0.076],
  ];
  const O = outline(
    spline(
      [
        ...half,
        ...half
          .slice(1, -1)
          .reverse()
          .map(([x, y]) => [-x, y]),
      ],
      K.n(3, 1),
      true,
    ),
  );
  K.prism('trim', F, O, -0.012, top, 0.006, { taper: 0.9 });
  K.prism(
    'grey',
    F.at(0, 0, top - 0.001),
    O.map(([x, y, nx, ny]) => [x * 0.78, y * 0.84, nx, ny]),
    0,
    0.0025,
    0.001,
  );
  const Q = frame(M, dir, [0, 1, 0]),
    seg = K.n(28, 10);
  K.lathe(
    'trim',
    Q,
    [
      [0.03, -0.05],
      [0.034, -0.03],
      [0.034, -0.008],
      [0.031, -0.004],
    ],
    { seg, crease: 60 },
  );
  K.lathe(
    'metal',
    Q,
    [
      [0.031, -0.008],
      [0.032, -0.006],
      [0.032, 0.012],
      [0.03, 0.015],
      [0.0275, 0.015],
      [0.027, 0.012],
      [0.027, -0.004],
      [0.017, -0.004],
      [0.017, 0.004],
      [0.0155, 0.004],
      [0, 0.004],
    ],
    { seg },
  );
  K.lathe(
    'anodB2',
    Q,
    [
      [0.032, -0.002],
      [0.0345, 0.0],
      [0.0345, 0.009],
      [0.032, 0.011],
    ],
    { seg: K.fine ? 72 : seg, mod: K.fine ? (an, r) => (r > 0.034 ? r + 0.0007 * Math.cos(an * 24) : r) : null },
  );
  K.lathe(
    'red',
    Q,
    [
      [0.0348, 0.0025],
      [0.0356, 0.003],
      [0.0356, 0.006],
      [0.0348, 0.0065],
    ],
    { seg },
  );
  const H = F.at(0, 0, top + 0.0015);
  K.slab('metal', H.at(0, -0.05, 0), 0.014, 0.0065, 0.003, -0.002, 0.004, 0.0015);
  K.slab('red', H.at(0, -0.05, 0.004), 0.007, 0.0025, 0.001, -0.001, 0.0008, 0.0004, { k: 2 });
  K.cyl('steel', H.at(-0.012, 0.048, 0), 0.007, -0.001, 0.004, { seg: 6 });
  K.cyl('anodG', H.at(-0.012, 0.048, 0.004), 0.005, -0.001, 0.006, { seg: 12 });
  K.cyl('dark', H.at(0.012, 0.048, 0), 0.006, -0.001, 0.005, { seg: 12 });
  if (K.fine) {
    tag(K, 'label', H.at(0, -0.064, 0.0004), 0.012, 0.005);
    for (const x of [-1, 1]) for (const y of [-1, 1]) screw(K, H.at(x * 0.024, y * 0.04, 0), 0.0022);
  }
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      const q = W([x * 0.046, saddleScrew(y) - 0.004, 0.006]);
      screw(K, F.at(...q), 0.0025);
    }
  return { name: 'umbilical', joint: j, replaces: 'umbilical', K, sockets: { umbilical: { at: M, dir } } };
}

function waist(SK, B, lod) {
  const [j, M] = SK.MARKS.tether,
    S = B.torso,
    y = M[1] + 0.012;
  const dip = (t) => -0.012 * Math.max(0, Math.cos(t));
  const belt = new Kit(lod);
  band(belt, S, 'belt', y - 0.018, y + 0.018, 0.0065, {
    skin: true,
    n: 48,
    shift: dip,
    prof: [
      [0, -0.012],
      [0.06, 0.0065],
      [0.94, 0.0065],
      [1, -0.012],
    ],
  });
  if (K0(lod))
    for (const d of [30, 100, 145, -30, -100, -145]) {
      const t = d * D2R;
      band(belt, S, 'cuff', y - 0.022, y + 0.022, 0.004, {
        skin: true,
        n: 120,
        t0: t - 0.045,
        t1: t + 0.045,
        lift: 0.0055,
        shift: dip,
        prof: [
          [0, -0.012],
          [0.1, 0.004],
          [0.9, 0.004],
          [1, -0.012],
        ],
      });
    }
  const at = (deg, o = 0.006, dy = 0) => {
    const t = deg * D2R;
    return S.frame(y + dip(t) + dy, t, o);
  };
  const K = new Kit(lod);
  const F = at(0);
  K.slab('dark', F, 0.036, 0.023, 0.008, -0.008, 0.007, 0.0025);
  K.slab('metal', F, 0.024, 0.015, 0.006, 0.005, 0.011, 0.002);
  for (const x of [-1, 1]) K.slab('trim', F.at(x * 0.031, 0, 0.002), 0.007, 0.012, 0.003, 0, 0.008, 0.002);
  const reach = Math.max(0.02, M[2] - F.o[2]);
  const eye = [];
  for (let i = 0; i <= 16; i++) {
    const u = (i / 16) * Math.PI;
    eye.push(F.p(Math.cos(u) * 0.017, -0.002 - Math.sin(u) * 0.006, 0.008 + Math.sin(u) * (reach - 0.006)));
  }
  K.sweep('steel', eye, 0.0042, { up: [0, 1, 0], k: K.n(8, 5) });
  for (const s of [1, -1]) {
    const A = at(s * 62);
    K.slab('webbing', A.at(0, -0.008, 0), 0.013, 0.03, 0.004, -0.006, 0.005, 0.002);
    dRing(K, A.at(0, -0.03, 0.008).rot('x', -0.2));
    carabiner(
      K,
      A.at(0, -0.054, 0.02)
        .rot('x', -0.22)
        .rot('z', 0.1 * s),
      s > 0 ? 0.07 : 0.062,
      0.038,
      s > 0 ? 'metal' : 'dark',
      s > 0 ? 'anodG' : 'anodB2',
    );
  }
  const R = at(180);
  K.slab('dark', R, 0.026, 0.021, 0.006, -0.006, 0.006, 0.002);
  return [
    { name: 'belt', joint: j, K: belt },
    { name: 'tether', joint: j, replaces: 'tether', K, sockets: { tether: { at: M, dir: [0, -0.2, 1] } } },
  ];
}
const K0 = (lod) => lod === 0;
function caddy(SK, B, lod) {
  const K = new Kit(lod),
    S = B.torso,
    y = SK.MARKS.tether[1][1] + 0.012,
    t = 122 * D2R;
  const n = norm(add(S.n(y, t), [0, 0.16, 0])),
    F = frame(S.at(y, t, 0.012), n);
  for (const x of [-0.022, 0.022]) K.slab('webbing', F.at(x, 0.0, 0), 0.01, 0.026, 0.003, -0.012, 0.004, 0.002);
  K.slab('charcoal', F.at(0, -0.05, 0), 0.046, 0.056, 0.014, -0.016, 0.006, 0.004);
  const P = F.at(-0.012, -0.058, 0.004);
  K.slab('pouch', P, 0.028, 0.042, 0.012, -0.004, 0.028, 0.008, { taper: 0.9 });
  K.slab('trim', P.at(0, 0.026, 0), 0.03, 0.018, 0.01, 0, 0.031, 0.007, { taper: 0.92 });
  K.slab('webbing', P.at(0, 0.0, 0.026), 0.008, 0.026, 0.003, 0, 0.007, 0.002);
  K.slab('metal', P.at(0, -0.01, 0.031), 0.011, 0.008, 0.003, 0, 0.005, 0.0015);
  const T = frame(F.p(0.031, -0.1, 0.02), F.y, F.z),
    seg = K.n(16, 8);
  K.lathe(
    'rubber',
    T,
    [
      [0, 0],
      [0.011, 0],
      [0.013, 0.005],
      [0.013, 0.052],
      [0.011, 0.056],
      [0, 0.056],
    ],
    { seg },
  );
  K.lathe(
    'polymer',
    T,
    [
      [0.009, 0.052],
      [0.011, 0.062],
      [0.0115, 0.088],
      [0.01, 0.108],
      [0.006, 0.114],
      [0, 0.115],
    ],
    { seg, crease: 60 },
  );
  K.ring('anodG', T, 0.01, 0.0122, 0.074, 0.082, { seg });
  return { name: 'caddy', joint: 'pelvis', K };
}

function control(SK, B, s, lod) {
  const S = B.limb('arm', s),
    a = S.l1 + S.l2 * 0.42,
    t = 1.15;
  const K = fixed(new Kit(lod), S.w(a, t));
  band(K, S, 'webbing', a - 0.011, a + 0.011, 0.004, {
    fixed: true,
    n: 24,
    prof: [
      [0, -0.008],
      [0.1, 0.004],
      [0.9, 0.004],
      [1, -0.008],
    ],
  });
  const F = S.frame(a, t, 0.004);
  K.slab('polymer', F, 0.03, 0.024, 0.004, -0.012, 0.006, 0.0015, { k: 2 });
  K.slab('webbingLight', F.at(0, 0, 0.005), 0.029, 0.022, 0.003, 0, 0.004, 0.0008, { k: 2 });
  tag(K, 'check', F.at(0.002, 0, 0.0094), 0.026, 0.02);
  if (K.fine)
    for (let k = -2; k <= 2; k++)
      K.ring('steel', frame(F.p(-0.029, k * 0.008, 0.006), F.y, F.z), 0.0035, 0.0048, -0.0008, 0.0008, {
        seg: 10,
        c: 0.0003,
      });
  return [{ name: 'control', joint: 'fore' + s, K }];
}

function armband(B, s, lod) {
  const K = new Kit(lod),
    S = B.limb('arm', s),
    a = S.l1 * 0.52;
  band(K, S, 'band', a - 0.011, a + 0.011, 0.0035, {
    skin: true,
    n: 24,
    prof: [
      [0, -0.01],
      [0.1, 0.0035],
      [0.9, 0.0035],
      [1, -0.01],
    ],
  });
  return { name: 'band' + s, joint: 'arm' + s, K };
}

function chest(SK, B, lod) {
  const P = new Kit(lod),
    S = B.torso,
    y = 1.3;
  const F = frame(S.at(y, 0, 0.004), [0, 0.05, 1], [0, 1, 0]),
    W = conform(S, y, 0, F, 1);
  P.slab('charcoal', F, 0.078, 0.046, 0.015, -0.02, 0.004, 0.004, { warp: (q) => W([q[0], q[1], q[2] + 0.004]) });
  const K = new Kit(lod),
    G = F.at(0, 0, 0.008);
  K.slab('grey', G, 0.07, 0.036, 0.008, -0.012, 0.006, 0.003);
  const H = G.at(0, 0, 0.006);
  K.ring('metal', H.at(-0.042, 0.004, 0), 0.017, 0.021, -0.002, 0.006, { seg: K.n(28, 12), inner: true });
  K.grid(
    'dial',
    K.n(24, 10),
    1,
    (u, v) => H.p(-0.042 + Math.cos(u * TAU) * 0.0175 * v, 0.004 + Math.sin(u * TAU) * 0.0175 * v, 0.003),
    { uv: (u, v) => [Math.cos(u * TAU) * v, Math.sin(u * TAU) * v], nrm: () => H.z, flip: true },
  );
  for (let k = 0; k < 3; k++) {
    const x = -0.008 + k * 0.02;
    K.box('metal', H.at(x - 0.007, 0.012, 0.004), 0.0015, 0.011, 0.006, 0.0006);
    K.box('metal', H.at(x + 0.007, 0.012, 0.004), 0.0015, 0.011, 0.006, 0.0006);
    K.cyl('dark', H.at(x, 0.012, 0), 0.004, -0.001, 0.003, { seg: 8 });
    K.sweep(k === 1 ? 'yellow' : 'steel', [H.p(x, 0.012, 0.002), H.p(x, 0.017, 0.011)], 0.0022, { k: 6 });
  }
  K.cyl('anodG', H.at(0.054, 0.012, 0), 0.008, -0.001, 0.008, { seg: 12 });
  K.cyl('anodB2', H.at(0.05, -0.018, 0), 0.009, -0.001, 0.007, { seg: 14 });
  K.cyl('steel', H.at(0.05, -0.018, 0.006), 0.006, 0, 0.003, { seg: 10 });
  tag(K, 'label', H.at(0.008, -0.018, 0.0005), 0.024, 0.009);
  for (const x of [-1, 1]) for (const q of [-1, 1]) screw(K, H.at(x * 0.064, q * 0.03, 0), 0.0022);
  for (const b of K.b.values())
    for (let i = 0; i < b.p.length; i += 3) {
      const d = sub([b.p[i], b.p[i + 1], b.p[i + 2]], G.o),
        q = G.p(dot(d, G.x) * 0.92, dot(d, G.y) * 0.92, dot(d, G.z) * 0.55);
      b.p[i] = q[0];
      b.p[i + 1] = q[1];
      b.p[i + 2] = q[2];
    }
  return { name: 'chest', joint: 'chest', K: P.merge(K) };
}

export const BOOT_R = 0.07;
function boot(SK, B, s, lod) {
  const sg = s === 'L' ? 1 : -1,
    K = new Kit(lod),
    S = B.limb('leg', s);
  const ank = SK.BIND['foot' + s],
    toe = SK.BIND['toe' + s],
    sole = SK.MARKS['sole' + s][1];
  const cx = sole[0],
    y0 = sole[1],
    zH = ank[2] - 0.075,
    zT = toe[2] + 0.1,
    zc = (zH + zT) / 2,
    hl = (zT - zH) / 2;
  const yTop = Math.min(SK.BIND['shin' + s][1] - 0.15, y0 + 0.37);
  const legA = (y) => (S.F.o[1] - y) / -S.F.d[1];
  const AN = B.ankle(s),
    FT = [['foot' + s, 1]],
    TO = [['toe' + s, 1]];
  K.w = (p) => {
    const h = p[1] - ank[1],
      f = p[2] - ank[2];
    let w = S.w(Math.min(legA(p[1]), S.l1 + S.l2 - 0.09), 0);
    w = blendW(w, AN, ss(0.13, 0.03, h));
    w = blendW(w, FT, Math.max(ss(0.03, -0.04, h), instep(h, f)));
    return blendW(w, TO, ss(toe[2] - 0.03, toe[2] + 0.035, p[2]));
  };
  const wid = curve([
    [0, 0.04],
    [0.15, 0.046],
    [0.38, 0.045],
    [0.66, 0.055],
    [0.82, 0.052],
    [1, 0.04],
  ]);
  const plan = (t, k = 1) => {
    const c = Math.cos(t),
      sn = Math.sin(t),
      z = zc + hl * spow(c, 0.82) * k,
      u = (z - zH) / (zT - zH);
    return [cx + sg * (wid(u) * spow(sn, 0.78) * k + 0.003 * ss(0.4, 0.8, u)), z];
  };
  const spring = (z) => 0.008 * ss(toe[2] + 0.02, zT, z),
    soleH = 0.03;
  const yA = ank[1] + 0.08;
  const ankleR = (t) => {
    const c = Math.cos(t);
    return [ank[0] + sg * Math.sin(t) * 0.052, ank[2] + 0.004 + c * (c > 0 ? 0.064 : 0.058)];
  };
  const base = (t, v) => {
    const c = Math.cos(t),
      fr = ss(-0.3, 0.95, c);
    if (v >= 0.5) {
      const u = (v - 0.5) / 0.5,
        y = lerp(yA, yTop, u),
        A = ankleR(t),
        Q = S.at(legA(y), t, 0.009),
        k = ss(0, 0.65, u);
      return [lerp(A[0], Q[0], k), y, lerp(A[1], Q[2], k)];
    }
    const u = v / 0.5,
      P = plan(t, 0.96),
      A = ankleR(t),
      yb = y0 + soleH - 0.004 + spring(P[1]);
    const ezF = ss(0.05, 1.0, u) * 0.8 + 0.2 * u,
      ezB = ss(0.1, 1, u);
    const eyF = 0.3 * Math.sin((Math.min(1, u / 0.4) * Math.PI) / 2) + (0.7 * Math.pow(ss(0.15, 1.05, u), 1.1)) / 0.99;
    const ex = lerp(u, ss(0, 1, u), 0.5);
    return [lerp(P[0], A[0], Math.pow(ex, 1.3)), lerp(yb, yA, lerp(u, eyF, fr)), lerp(P[1], A[1], lerp(ezB, ezF, fr))];
  };
  const inside = (p) => {
    const k = ss(ank[1], yA, p[1]);
    return [cx, Math.max(p[1], y0 + 0.02), lerp(clamp(p[2], ank[2] - 0.01, zT - 0.07), ank[2], k)];
  };
  const nu = K.fine ? 28 : 14,
    nv = K.fine ? 22 : 10;
  const ang = (u) => (u - 0.5) * TAU;
  const lip = [
    [0.004, 0.0],
    [0.004, -0.006],
    [-0.03, -0.018],
  ];
  K.grid(
    'overboot',
    nu,
    nv + lip.length,
    (u, v, i, j) => {
      const t = ang(u);
      if (j <= nv) return base(t, j / nv);
      const p = base(t, 1),
        c = S.inside(legA(p[1])),
        d = norm([p[0] - c[0], 0, p[2] - c[2]]),
        [dy, o] = lip[j - nv - 1];
      return [p[0] + d[0] * o, p[1] + dy, p[2] + d[2] * o];
    },
    {
      cu: true,
      out: (p) => {
        const c = inside(p);
        return [c[0], c[1] - 0.04, c[2]];
      },
      ao: (u, v, p, i, j) => (j > nv + 1 ? 0.5 : 0.75 + 0.25 * ss(0, 0.1, v)),
      uv: (u, v, p, i, j) => [ang(u) * BOOT_R, (Math.min(j, nv) / nv) * 0.5 + Math.max(0, j - nv) * 0.01],
    },
  );
  const rows = [
    [0.02, 0.0],
    [0.95, 0.0],
    [1.03, 0.005],
    [1.03, soleH - 0.004],
    [0.94, soleH + 0.001],
  ];
  K.grid(
    'felt',
    nu,
    rows.length - 1,
    (u, v, i, j) => {
      const [x, z] = plan(u * TAU, rows[j][0]);
      return [x, y0 + rows[j][1] + spring(z), z];
    },
    { cu: true, out: (p) => [cx, y0 + 0.04, clamp(p[2], zH + 0.06, zT - 0.06)] },
  );
  if (K.fine) {
    const t = -1.75,
      p = base(t, 0.93),
      c = S.inside(legA(p[1])),
      F = frame(p, [p[0] - c[0], 0, p[2] - c[2]]);
    K.box('rubber', F.at(0, -0.012, 0.004), 0.005, 0.016, 0.0025, 0.001);
  }
  return { name: 'boot' + s, joint: 'shin' + s, replaces: 'boots', K };
}
export function fittings(SK, lod = 0) {
  const B = body(SK);
  return [
    wrist(SK, B, 'L', lod),
    wrist(SK, B, 'R', lod),
    umbilical(SK, B, lod),
    ...waist(SK, B, lod),
    caddy(SK, B, lod),
    chest(SK, B, lod),
    ...control(SK, B, 'L', lod),
    armband(B, 'L', lod),
    armband(B, 'R', lod),
    boot(SK, B, 'L', lod),
    boot(SK, B, 'R', lod),
  ];
}
