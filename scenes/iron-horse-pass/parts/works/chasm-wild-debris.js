//
//
import {
  MAT,
  SHAPE,
  CL,
  sstep,
  add,
  sub,
  mul,
  mad,
  nrm,
  mix,
  clamp,
  lerp,
  len,
  UP,
  up,
  flat,
  side,
  turn,
} from './chasm-wild-kit.js';
import { seamDist } from '../forest/chasm-wild-site.js';
import { clifftop } from '../forest/chasm-wild-top.js';

const BLEACH = (R) => ({ young: R.r(0.2, 0.4), patina: 1, age: 1, rot: 0, wet: 0, taper: R.r(0.3, 0.6) });
const BARK = (R) => ({ young: 0, patina: R.r(0.1, 0.5), age: 1, rot: 0.4, wet: 0.6, taper: 0.5 });

//
function trunk(K, a, b, r, o, roots = false, stubs = 2) {
  const R = K.R,
    d = nrm(sub(b, a)),
    L = len(sub(b, a));
  K.log(a, b, r, o);
  const x = nrm(Math.abs(d[1]) < 0.95 ? [-d[2], 0, d[0]] : [1, 0, 0]);
  if (roots) {
    K.log(mad(a, d, r * 2.5), mad(a, d, -r * 0.5), r * 1.05, { ...o, taper: 0 });
    for (let i = 0; i < 6; i++) {
      const an = (i / 6) * 6.283 + R(),
        rd = add(mul(x, Math.cos(an)), [0, Math.sin(an), 0]);
      K.log(a, mad(mad(a, rd, r * R.r(2.5, 4.5)), d, -r * R.r(0, 1.5)), r * 0.35, { ...o, taper: 0.8, shadow: false });
    }
  }
  for (let i = 0; i < stubs; i++) {
    const c = mix(a, b, R.r(0.4, 0.9)),
      an = R.r(-0.3, 3.4),
      rd = nrm(add(add(mul(x, Math.cos(an)), [0, Math.sin(an) * 0.8, 0]), mul(d, 0.7)));
    K.log(c, mad(c, rd, L * R.r(0.08, 0.18)), r * 0.3, { ...o, taper: 0.7, shadow: false });
  }
}

function jam(K, c, flow, size, n, key) {
  const R = K.R,
    S = K.S,
    X = side(flow),
    wy = S.level(c[0], c[2]);
  const base = (p) => Math.max(K.H(p[0], p[2]), wy);
  //
  const ka = mad(mad(c, X, -key / 2), flow, R.s(2)),
    kb = mad(mad(c, X, key / 2), flow, R.s(3));
  ka[1] = base(ka) + 0.3;
  kb[1] = base(kb) + R.r(0.8, 1.8) * size;
  trunk(K, ka, kb, 0.5 * size, BLEACH(R), true, 3);
  for (let i = 0; i < n; i++) {
    const t = i / n,
      L = R.r(4, 11) * size,
      r = R.r(0.18, 0.4) * size,
      lift = (1 - t) * 1.6 * size * R();
    const m = mad(mad(c, X, R.s(key * 0.5)), flow, -R.r(-1, 5) * size - t * 3);
    const d = turn(R() < 0.55 ? X : flow, R.s(0.7)),
      a = mad(m, d, -L / 2),
      b = mad(m, d, L / 2);
    a[1] = base(a) + r * 0.5 + lift * R();
    b[1] = base(b) + r * 0.5 + lift + (R() < 0.2 ? R.r(1, 2.5) : 0);
    const o = R() < 0.8 ? BLEACH(R) : { ...BARK(R), young: 0.15 };
    trunk(K, a, b, r, o, i % 7 === 3, r > 0.3 ? 1 : 0);
  }
  //
  for (let i = 0; i < n / 2; i++) {
    const m = mad(mad(c, X, R.s(key * 0.6)), flow, -R.r(2, 9) * size),
      d = turn(X, R.s(1.2)),
      L = R.r(1.5, 4);
    const a = mad(m, d, -L / 2),
      b = mad(m, d, L / 2);
    a[1] = base(a) + 0.15;
    b[1] = base(b) + R.r(0.1, 0.8);
    K.log(a, b, R.r(0.08, 0.15), { ...BLEACH(R), shadow: false });
  }
}

//
function edge(S, z, sd) {
  const cx = S.riverX(z),
    h = S.riverHalf(z);
  for (let d = h * 0.4; d < h + 30; d += 1) {
    const x = cx + sd * d,
      w = S.water(x, z);
    if (w == null || w < S.H(x, z) - 0.1) return x;
  }
  return null;
}

export function buildDebris(K) {
  const S = K.S,
    R = K.seed('debris', 60),
    oz = S.o[2],
    st = { jams: 0, drift: 0 };
  const flowAt = (z) => flat([S.riverX(z + 5) - S.riverX(z - 5), 0, 10]);
  const nearFall = (z, m = 14) => S.falls.some((f) => z > f.lip[2] - m && z < f.foot[2] + m * 1.3);
  const used = [];
  const quiet = (x, z) => !S.seenEarly(x, S.level(x, z), z, 4);
  const free = (x, z, r) => seamDist(x, z) > 8 && quiet(x, z) && !used.some((u) => Math.hypot(u[0] - x, u[1] - z) < r);
  //
  const rocks = S.blocks
    .filter((b) => b[2] >= 2.6 && b[3] > 1 && b[1] > oz - 230 && b[1] < oz + 280 && !nearFall(b[1], 8))
    .sort((a, b) => b[2] - a[2]);
  for (const [x, z, r] of rocks) {
    if (st.jams >= 2 || !free(x, z, 120)) continue;
    const f = flowAt(z),
      c = mad([x, 0, z], f, -r * 0.9);
    K.s = S.track(x, z).s;
    jam(K, c, f, 0.9, 5 + R.i(3), r * 2.6);
    used.push([x, z]);
    st.jams++;
  }
  //
  for (let z = oz - 240; z < oz + 290 && st.drift < 12; z += 14)
    for (const sd of [-1, 1]) {
      if (nearFall(z, 6) || R() > 0.4) continue;
      const zz = z + R.s(6),
        x = edge(S, zz, sd);
      if (x == null) continue;
      const p = [x + sd * R.r(-1.5, 7), 0, zz];
      if (seamDist(p[0], zz) < 8 || !quiet(p[0], zz)) continue;
      const wy = S.level(p[0], zz);
      if (K.H(p[0], zz) - wy > 4) continue;
      const L = R.r(4, 13),
        r = R.r(0.2, 0.45),
        [a, b] = K.lie(p, turn(flowAt(zz), R.s(R() < 0.7 ? 0.5 : 1.5)), L, r);
      if (Math.abs(a[1] - b[1]) > 3) continue;
      K.s = S.track(p[0], zz).s;
      trunk(K, a, b, r, BLEACH(R), R() < 0.25, 2);
      st.drift++;
    }
  return st;
}

//
export function buildClearing(K) {
  const S = K.S,
    C = S.C,
    R = K.seed('clearing', C.s1 - 15),
    st = { stumps: 0, logs: 0, rocks: 0 };
  const foot = (x, z) => K.ctx.works?.footprintAt?.(x, z) || 0;
  const ok = (p, m = 5) => {
    if (
      seamDist(p[0], p[2]) < 4 ||
      S.seenEarly(p[0], K.H(p[0], p[2]), p[2], 3) ||
      foot(p[0], p[2]) > 0.05 ||
      (S.creek && S.creekD(p[0], p[2]) < 9) ||
      S.water(p[0], p[2]) != null
    )
      return false;
    const t = S.track(p[0], p[2]);
    return t.d > m && S.slope(p[0], p[2], 1.5) < 0.7 && S.T.flintTopAt?.(p[0], p[2]) == null;
  };
  const felled = (p, dir, L, r, o) => {
    const [a, b] = K.lie(p, dir, L, r);
    if (!ok(b, 4) || !ok(mix(a, b, 0.5), 4) || Math.abs(a[1] - b[1]) > L * 0.35) return false;
    trunk(K, a, b, r, o, R() < 0.3, 3);
    st.logs++;
    return true;
  };
  const old = () => ({ young: R.r(0.05, 0.35), patina: 0.9, rot: 0.3, wet: 0.3, taper: 0.5 });
  let n = 0;
  for (let i = 0; i < 300 && n < 8; i++) {
    const s = R.r(C.s0, C.s1),
      l = R.r(30, 160),
      p = S.at(s, l);
    if (
      !ok(p, 16) ||
      S.kept(p[0], p[2], 4) ||
      S.shore(p[0], p[2]) < 8 ||
      S.inClear(p[0], p[2]) ||
      S.fore(p[0], p[2]) > 0
    )
      continue;
    K.s = s;
    const [gx, gz] = S.grad(p[0], p[2], 4),
      d = turn(flat([-gx + 0.01, 0, -gz]), R.s(0.8));
    if (felled(p, d, R.r(10, 16), R.r(0.35, 0.5), old())) n++;
  }
  try {
    st.top = buildTop(K);
  } catch (e) {
    console.warn('chasm-wild top:', e?.stack || e);
    st.top = String(e);
  } finally {
    K.H = S.H;
  }
  return st;
}

//
function buildTop(K) {
  const C = clifftop(K.S, K.ctx);
  if (!C) return null;
  const R = K.seed('clifftop', C.c0 - 18),
    st = { stones: 0, timbers: 0, trunks: C.trunks.length, stumps: C.stumps.length };
  K.H = C.H;
  //
  const cool = () => {
    for (let i = 0; i < 12; i++) {
      const q = R(),
        id = Math.floor(q * 65535) / 65535;
      if ((id * 3.71) % 1 < 0.35 && (id * 7.13) % 1 > 0.2) return q;
    }
    return R();
  };
  const stone = (p, r, tl = 0.6, tone = 1) => {
    const a = R() * 6.283,
      ax = nrm([Math.cos(a), R.s(tl), Math.sin(a)]),
      L = r * R.r(1.7, 2.6),
      slab = R() < 0.4;
    //
    K.part(
      R() < 0.75 ? SHAPE.CHUNK : SHAPE.LUMP,
      MAT.ROCK,
      mad(p, ax, -L / 2),
      ax,
      [R.s(tl), 1, R.s(tl)],
      L,
      r * (slab ? R.r(0.4, 0.55) : R.r(0.6, 0.9)),
      r * R.r(0.8, 1.2),
      {
        cl: r > 0.3 ? CL.MAIN : CL.MID,
        keep: r > 0.3 ? undefined : [0.4, 0.9],
        seed: cool(),
        gnd: p[1] - 0.5 - r * 0.6,
        tone: R.r(0.75, 1.35) * tone,
        wear: 0.8,
        rubble: 1,
        shadow: r > 0.22,
      },
    );
    st.stones++;
  };
  const M = C.scree.length ? K.mesh('scree', false) : null;
  for (const q of C.scree) {
    const [a0, l0, a1, l1] = q.g,
      ux = (a1 - a0) / q.len,
      ul = (l1 - l0) / q.len,
      E = q.w1 * 1.4 + 0.4;
    const P = (u, v) => [a0 + ux * u - ul * v, l0 + ul * u + ux * v];
    K.s = C.c0 + a0;
    //
    const nu = Math.ceil((q.len + 2 * E) / 0.5),
      nv = Math.ceil((2 * E) / 0.5),
      i0 = M.i.length,
      v0 = M.n,
      ok = [];
    K.surf(M, nu, nv, (i, j) => {
      const u = lerp(-E, q.len + E, i / nu),
        v = lerp(-E, E, j / nv),
        [a, l] = P(u, v),
        w = C.screeQ(q, a, l)[1];
      const edge = i === 0 || j === 0 || i === nu || j === nv || !C.holds(a, l);
      ok.push(!edge);
      const p = C.at(a, l, (edge ? 0 : C.bedOf(q, a, l)) + lerp(-0.12, 0.06, sstep(0.05, 0.35, w)));
      return [
        p,
        u + q.k * 13,
        20 + v,
        [MAT.BALLAST, 0.2, 0.2, edge ? 1 : Math.max(0.03, clamp(1 - w * 1.8))],
        [1, 0, 2],
      ];
    });
    let m = i0;
    for (let t = i0; t < M.i.length; t += 3) {
      const T3 = [M.i[t], M.i[t + 1], M.i[t + 2]],
        y = T3.map((k) => M.v[k * 16 + 1]);
      if (Math.max(...y) - Math.min(...y) > 0.8 || !T3.some((k) => ok[k - v0] && M.v[k * 16 + 11] < 0.95)) continue;
      M.i[m++] = T3[0];
      M.i[m++] = T3[1];
      M.i[m++] = T3[2];
    }
    M.i.length = m;
    //
    const step = 0.3;
    for (let u = -E; u < q.len + E + 1.5; u += step)
      for (let v = -E; v < E; v += step) {
        const [a, l] = P(u + R.s(0.15), v + R.s(0.15)),
          [t, w] = C.screeQ(q, a, l, 0.5),
          k = R(),
          z = R();
        const stray = u > q.len * 0.8 && Math.abs(v) < q.w1 ? 0.12 : 0;
        if (k > Math.max(w * 1.1, stray) || !C.holds(a, l) || C.room(a, l) < -0.2) continue;
        const bed = C.bedOf(q, a, l),
          r = Math.min(0.55, (0.1 + 0.05 * t) * (1 - 0.93 * z) ** -0.6 * (0.9 + 0.4 * t));
        if (r < 0.14 && k > 0.6 * w + 0.1) continue;
        stone(C.at(a, l, bed + r * 0.35), r);
      }
  }
  //
  for (const t of C.trunks) {
    const c = mix(t.A, t.B, 0.72),
      g = C.H(c[0], c[2]),
      h = c[1] - g,
      a = lerp(t.g[0], t.g[2], 0.72),
      l = lerp(t.g[1], t.g[3], 0.72);
    K.s = C.c0 + t.g[0];
    if (h > 0.3 && C.propped(a, l)) stone([c[0], g + h * 0.45, c[2]], Math.min(0.7, h * 0.85), 0.12, 0.85);
  }
  //
  for (const q of C.stacks) {
    K.s = C.c0 + q.a;
    const c = Math.cos(q.turn),
      s = Math.sin(q.turn),
      G = (u, v) => C.at(q.a + u * c - v * s, q.l + u * s + v * c);
    let y0 = -1e9,
      lo = 1e9;
    for (const u of [-1.2, 0, 1.2])
      for (const v of [-0.8, 0.8]) {
        const y = G(u, v)[1];
        y0 = Math.max(y0, y);
        lo = Math.min(lo, y);
      }
    const P = (u, v, y) => {
      const p = G(u, v);
      return [p[0], y0 + y, p[2]];
    };
    const era = () => R.pick(['tie', 'creo', 'old', 'tie', 'scorch', 'worn']);
    const T = (a, b, h, w, o = {}) => {
      st.timbers++;
      return K.T(a, b, h, w, UP, { era: era(), gnd: y0 - 0.3, ...o });
    };
    for (const u of [-0.9, 0.9])
      T(P(u, -0.9, 0.05 - (y0 - lo) / 2), P(u, 0.9, 0.05 - (y0 - lo) / 2), 0.3 + (y0 - lo), 0.3, {
        era: 'old',
        tone: 0.8,
      });
    const th = 0.3,
      rows = Math.max(2, Math.floor((q.h - 0.2) / th));
    for (let r = 0; r < rows; r++) {
      const n = r === rows - 1 ? 3 : 4,
        y = 0.2 + th * (r + 0.5);
      for (let i = 0; i < n; i++) {
        const v = (i - (n - 1) / 2) * 0.36 + (r === rows - 1 ? -0.2 : 0),
          L = R.r(2.6, 3.2),
          o = R.s(0.2),
          sk = R.s(r === rows - 1 ? 0.25 : 0.04);
        T(P(o - L / 2, v - sk, y), P(o + L / 2, v + sk, y), th * 0.82, 0.3, { tone: R.r(0.6, 1.1) });
      }
    }
    const top = 0.2 + th * (rows - 1);
    //
    const lean = G(2.6, 1.3);
    T([lean[0], lean[1] + 0.12, lean[2]], P(1.0, 0.4, top + 0.12), 0.22, 0.3, { era: 'silver' });
    for (const [u, v, an] of [
      [-0.5, 1.6, 0.25],
      [0.8, 2.2, -0.35],
      [-2.9, 0.5, 1.1],
      [3.0, -0.4, 0.7],
    ]) {
      const a = G(u, v),
        b = G(u + Math.cos(an), v + Math.sin(an)),
        d = flat(sub(b, a));
      const aa = q.a + u * c - v * s,
        ll = q.l + u * s + v * c;
      if (!C.ground(aa, ll, 3.5, 0.6) || C.room(aa, ll) < 0.2) continue;
      const [e, f] = K.lie(mad(a, d, -1.3), d, 2.6, 0.14, 0.02);
      T(e, f, 0.2, 0.28, { era: R() < 0.5 ? 'tie' : 'worn', tone: 1.2 });
    }
  }
  return st;
}
