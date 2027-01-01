//
import {
  MAT,
  SHAPE,
  CL,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  nrm,
  mix,
  clamp,
  lerp,
  sstep,
  rng,
  keyOf,
  UP,
} from './kit.js';
import { emitGrid, prism } from './masonry.js';
export { MAT, SHAPE, CL, add, sub, mul, mad, dot, cross, len, nrm, mix, clamp, lerp, sstep, rng, UP };

export const up = (p, y) => [p[0], p[1] + y, p[2]];
export const flat = (v) => nrm([v[0], 0, v[2]]);
export const side = (v) => [-v[2], 0, v[0]];
export const turn = (v, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c];
};

//
const ERA = {
  silver: [1, 0.95, 2.1, 1, 0.2, 0.8, 0, 0, 0],
  old: [1, 0.8, 1.5, 0.95, 0.3, 0.8, 0, 0, 0],
  grey: [1, 0.9, 1.8, 1, 0.3, 0.8, 0, 0, 0.1],
  worn: [1, 0.7, 1.6, 1, 0.45, 0.9, 0.1, 0, 0.15],
  char: [0.15, 0.1, 0.8, 1, 0.2, 0.7, 0, 1, 1],
  scorch: [0.5, 0.5, 1.0, 1, 0.3, 0.8, 0, 0.6, 0.8],
  built: [0.85, 0.6, 1.5, 0.75, 0.1, 0.4, 0.05, 0, 0],
  fresh: [0.1, 0.1, 1.6, 0.4, 0, 0.2, 0.85, 0, 0],
  creo: [0.2, 0.3, 1.1, 0.6, 0, 0.3, 0, 1, 0.2],
  tie: [0.45, 0.3, 1.1, 0.8, 0.1, 0.3, 0, 0.85, 0.1],
  warm: [0.6, 0.15, 2.2, 0.6, 0, 0.3, 0.3, 0, 0],
};

export function makeKit(W, S) {
  const K = { W, S, R: rng(1904), s: 100, era: 'built', tone: 1, foot: [], n: 0 };
  K.seed = (name, s) => {
    K.R = rng(keyOf('chasmwild' + name));
    if (s !== undefined) K.s = s;
    K.tone = 1;
    return K.R;
  };
  const H0 = (K.H = S.H),
    H = (x, z) => K.H(x, z);
  K.g = (p, dy = 0) => [p[0], H(p[0], p[2]) + dy, p[2]];
  K.low = (p, r = 1) =>
    Math.min(H(p[0], p[2]), H(p[0] + r, p[2]), H(p[0] - r, p[2]), H(p[0], p[2] + r), H(p[0], p[2] - r));
  const o0 = (K.o = (o) => {
    return { s: K.s, lineside: true, flex: null, seed: K.R(), ...o };
  });
  K.T = (a, b, w, d = w, hint = UP, o = {}) => {
    const R = K.R,
      [age, pat, sh, wear, rot, warp, young, creo, soot] = ERA[o.era || K.era],
      z = (R() + R() + R() - 1.5) * 1.3;
    const { era, tone, ...rest } = o;
    return W.beam(
      a,
      b,
      w,
      d,
      hint,
      o0({
        age: clamp(age + R.s(0.08)),
        wear: clamp(wear + R.s(0.15)),
        warp: warp * R.r(0.5, 1.2),
        cheap: 1,
        shape: SHAPE.TIE,
        patina: clamp(pat + z * 0.14, 0.02, 1),
        shade: clamp(sh * K.tone * (1 + z * 0.18) * (tone || 1), 0.3, 3.8),
        rot: rot * R.r(0.3, 1.4),
        young,
        creo,
        soot: soot * R.r(0.7, 1),
        wet: 0.15,
        expo: 0.85,
        ...rest,
      }),
    );
  };
  //
  K.log = (a, b, r, o = {}) =>
    W.beam(
      a,
      b,
      r * 2,
      r * 2,
      [K.R.s(0.5), 1, K.R.s(0.5)],
      o0({
        shape: SHAPE.ROD,
        age: 1,
        wear: 0.95,
        warp: 0.8,
        taper: 0.35,
        wet: 0.1,
        rot: 0.1,
        patina: 1,
        young: 0.4,
        expo: 0.9,
        ...o,
      }),
    );
  K.part = (sh, mat, p, ax, ay, l, hy, hz, o) => W.part(sh, mat, p, ax, ay, l, hy, hz, o0(o));
  K.paint = (a, b, w, d, paint, hint = UP, o) =>
    W.beam(a, b, w, d, hint, o0({ mat: MAT.PAINT, paint, shape: SHAPE.TIE, ...o }));
  K.iron = (a, b, r, o) => W.rod(a, b, r, o0({ ...o }));
  K.wire = (a, b, r = 0.04, sag = 0.3) => W.wires.push({ a, b, r, sag });
  K.block = (c, ax, l, h, d, o = {}) => {
    const { ay, ...rest } = o;
    return K.part(SHAPE.BLOCK, MAT.STONE, mad(c, ax, -l / 2), ax, ay || UP, l, h / 2, d / 2, {
      wear: 1,
      rough: 1,
      tone: K.R.r(0.9, 1.4),
      gnd: c[1] - 4,
      ...rest,
    });
  };
  K.rock = (c, r, o = {}) => {
    const R = K.R,
      a = R() * 6.283,
      tl = o.tilt ?? 0.4,
      ax = nrm([Math.cos(a), R.s(tl), Math.sin(a)]),
      l = r * R.r(1.8, 2.6);
    const { tilt, flat: fl, shape, ...rest } = o;
    return K.part(
      shape ?? (R() < 0.6 ? SHAPE.CHUNK : SHAPE.LUMP),
      MAT.ROCK,
      mad(c, ax, -l / 2),
      ax,
      [R.s(tl), 1, R.s(tl)],
      l,
      r * (fl || R.r(0.6, 0.9)),
      r * R.r(0.85, 1.15),
      { gnd: c[1] - 0.5 - r * 0.6, tone: R.r(0.6, 0.95), wear: 0.8, rubble: 1, ...rest },
    );
  };
  K.mesh = (k, shadow = true) => W.mesh('cw' + k, 0, shadow);
  K.surf = (M, ni, nj, fn, out = UP) => {
    const Q = [],
      grid = [];
    for (let i = 0; i <= ni; i++) for (let j = 0; j <= nj; j++) Q.push(fn(i, j));
    const at = (i, j) => Q[clamp(i, 0, ni) * (nj + 1) + clamp(j, 0, nj)][0];
    for (let i = 0; i <= ni; i++)
      for (let j = 0; j <= nj; j++) {
        const q = Q[i * (nj + 1) + j];
        let n = q[5] || nrm(cross(sub(at(i + 1, j), at(i - 1, j)), sub(at(i, j + 1), at(i, j - 1))));
        if (!q[5] && dot(n, out) < 0) n = mul(n, -1);
        grid.push(M.vert(q[0], n, q[1], q[2], q[3], q[4] || [1, 0, 0]));
      }
    emitGrid(M, grid, ni, nj, out);
  };
  //
  //
  K.apron = (F, cu, cv, hu, hv, rim, { kind = 2, foul = 0.5, lift = 0.08, bank = 0, ok } = {}) => {
    const M = K.mesh('apron', false),
      R = K.R,
      ph = R() * 9,
      E = rim + 0.6,
      nu = Math.ceil((hu + E) * 2.4),
      nv = Math.ceil((hv + E) * 2.4);
    K.surf(M, nu, nv, (i, j) => {
      const u = ((i / nu) * 2 - 1) * (hu + E),
        v = ((j / nv) * 2 - 1) * (hv + E);
      const du = Math.max(0, Math.abs(u) - hu),
        dv = Math.max(0, Math.abs(v) - hv),
        a = Math.atan2(v, u);
      const d = Math.hypot(du, dv) / (rim * (0.75 + 0.25 * Math.sin(a * 3 + ph) + 0.15 * Math.sin(a * 7 + ph * 2)));
      const p = F.G(cu + u, cv + v),
        edge = i === 0 || j === 0 || i === nu || j === nv || (ok && !ok(p));
      const e = edge ? 1 : Math.max(0.03, clamp((d - 0.35) / 0.75));
      p[1] += lerp(lift, -0.06, clamp(d - 0.2)) + bank * (1 - sstep(0, 0.7, d));
      return [p, u + ph * 10, 12 + v, [MAT.BALLAST, 0.3, foul, e], [1, 0, kind]];
    });
  };
  //
  K.stone = (o, U, V, poly, top, q = {}) => {
    const key = 'cwstone',
      M = W.mesh(key, 0, true),
      v0 = M.n,
      keep = W.R,
      { tone = 1.3, ...rest } = q;
    W.R = K.R;
    const r = prism(W, {
      o,
      U,
      V,
      poly,
      top,
      s: K.s,
      key,
      batter: 0.06,
      course: 0.7,
      coping: 0.45,
      embed: 2,
      relief: false,
      ...rest,
    });
    W.R = keep;
    const code = 10 + 4 * Math.round(clamp(tone, 0.3, 1.6) * 20);
    for (let i = v0; i < M.n; i++) M.v[i * 16 + 14] += code;
    return r;
  };
  //
  K.frame = (o, U, y0, V) => {
    U = flat(U);
    V = V || side(U);
    const P = (u, v, y = 0) => [o[0] + U[0] * u + V[0] * v, y0 + y, o[2] + U[2] * u + V[2] * v];
    const g = (u, v) => H(o[0] + U[0] * u + V[0] * v, o[2] + U[2] * u + V[2] * v) - y0;
    const range = (hu, hv, cu = 0, cv = 0) => {
      let lo = 1e9,
        hi = -1e9,
        m = 0,
        n = 0;
      for (let i = -2; i <= 2; i++)
        for (let j = -2; j <= 2; j++) {
          const y = g(cu + (i * hu) / 2, cv + (j * hv) / 2);
          lo = Math.min(lo, y);
          hi = Math.max(hi, y);
          m += y;
          n++;
        }
      return { lo, hi, m: m / n };
    };
    return { o, U, V, y0, P, g, range, G: (u, v, dy = 0) => P(u, v, g(u, v) + dy) };
  };
  K.claim = (F, u, v, hu, hv, k = 1) => K.foot.push({ c: F.P(u, v), U: F.U, V: F.V, hu, hv, k });
  //
  K.lie = (a, dir, L, r, lift = 0) => {
    const d = flat(dir),
      pts = [];
    for (let i = 0; i <= 6; i++) {
      const p = mad(a, d, (L * i) / 6);
      const w = S.water(p[0], p[2]);
      pts.push(Math.max(H(p[0], p[2]), w ?? -1e9));
    }
    let y0 = pts[0],
      y1 = pts[6],
      e = 0;
    for (let i = 1; i < 6; i++) e = Math.max(e, pts[i] - lerp(y0, y1, i / 6));
    y0 += e * 0.7 + r * 0.6 + lift;
    y1 += e * 0.7 + r * 0.6 + lift;
    const b = mad(a, d, L);
    return [
      [a[0], y0, a[2]],
      [b[0], y1, b[2]],
    ];
  };
  //
  K.post = (p, w = 0.4, hint = [1, 0, 0], o) => {
    const g = K.low(p, 0.6) - 1;
    return p[1] - g > 0.3 ? K.T([p[0], g, p[2]], p, w, w, hint, { gnd: g + 1, ...o }) : null;
  };
  //
  K.splinter = (a, b, w, o) => {
    const R = K.R,
      d = nrm(sub(b, a)),
      x = nrm(cross(d, Math.abs(d[1]) < 0.9 ? UP : [1, 0, 0])),
      z = cross(d, x);
    for (let i = 0; i < 3; i++) {
      const c = mad(mad(b, x, R.s(w * 0.3)), z, R.s(w * 0.3));
      K.T(mad(c, d, -0.3), mad(c, d, R.r(0.3, 1.3) * (w / 0.4)), w * R.r(0.2, 0.4), w * 0.3, x, o);
    }
  };
  return K;
}
