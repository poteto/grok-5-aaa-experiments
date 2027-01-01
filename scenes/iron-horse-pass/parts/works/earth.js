//
import { MAT, SHAPE, CL, add, sub, mul, mad, nrm, cross, clamp, lerp, sstep, rng, noise1, UP } from './kit.js';
import { prism, emitGrid } from './masonry.js';
import { GEO, CROSS, PORTALS, seen, clear, sight } from './site.js';
import { DROP, MOUTH } from './dims.js';
const opt = (s, o) => ({ s, lineside: true, flex: null, ...o });

function sites(X) {
  const list = (GEO.CULVERTS || []).filter((c) => Number.isFinite(c?.s)).map((c) => ({ s: c.s, drop: c.drop || 5 }));
  if (GEO.CULVERTS) return list;
  //
  for (let s = X.line[0] + 30; s < X.line[1] - 30; s += 6) {
    if ((s > CROSS.s0 - 30 && s < CROSS.s1 + 30) || list.some((c) => Math.abs(c.s - s) < 60)) continue;
    const d = -X.g(s, 12);
    if (d < 3.5 || X.g(s, -12) > -2) continue;
    const p = X.at(s, 16);
    if (X.site.mask(p[0], p[2]).gully > 0.5 || X.site.mask(p[0], p[2]).wet > 0.6) list.push({ s, drop: d });
  }
  return list.slice(0, 3);
}

//
function findToe(X, c, sd) {
  let best = null;
  const y = (s, l) => X.site.g(s, sd * l);
  for (let ds = -9; ds <= 9; ds += 1.5) {
    const s = c.s + ds,
      r0 = y(s, 2);
    let l = 5;
    while (l < 40 && y(s, l) - y(s, l + 2) > 0.62) l += 0.5;
    if (l >= 40) continue;
    const g = y(s, l);
    if (r0 - g < 2.4) continue;
    //
    const side = Math.abs(y(s - 3, l) - y(s + 3, l)) + Math.abs(y(s - 3.5, l + 2.5) - y(s + 3.5, l + 2.5));
    let rough = 0;
    for (const k of [-2.5, 0, 2.5])
      for (const q of [-1.5, 1, 3]) rough = Math.max(rough, Math.abs(y(s + k + 1, l + q) - y(s + k - 1, l + q)));
    const front = Math.max(0, y(s, l + 4) - g - 0.8),
      rear = r0 - g < 3 ? 1 : 0;
    const sc =
      g +
      Math.abs(ds) * 0.12 +
      Math.max(0, 4.5 - (r0 - g)) +
      side * 1.2 +
      Math.max(0, rough - 1.2) * 3 +
      front * 2 +
      rear;
    if (!best || sc < best.sc) best = { s, l, sc };
  }
  return best;
}

/* 
                                                                                                                   
                                                                                         
 */
function culvert(X, c, idx) {
  const { W, site } = X,
    R = rng(700 + idx);
  const H = 1.3,
    hw = 0.85,
    top = H + 0.62,
    out = { s: c.s, halfWidth: hw, height: H, ends: [] },
    { jamb, course } = MOUTH;
  W.mouths ||= [];
  for (const sd of [-1, 1]) {
    const toe = findToe(X, c, sd);
    if (!toe || W.mouths.length >= 8) continue;
    const s = toe.s,
      f = site.F(s),
      key = 'culvert' + idx,
      O = mul(f.R, sd),
      A = [-O[2], 0, O[0]];
    //
    const base = (a, l) => [f.p[0] + A[0] * a + O[0] * l, f.p[2] + A[2] * a + O[2] * l];
    const gl = (a, l) => site.gh(...base(a, l));
    const endG = (l) => (gl(-1.2, l) + gl(0, l) * 2 + gl(1.2, l)) / 4;
    let le = toe.l + 1.0;
    let y0 = endG(le) - 0.05;
    let l0 = le - 1.6;
    while (l0 > le - 3.6 && l0 > 4.5 && gl(0, l0) < y0 + H - 0.1) l0 -= 0.1;
    y0 = Math.max(y0, gl(0, l0) - H);
    const WL = le - l0,
      sunk = gl(0, l0) - y0;
    if (sunk < 0.45) continue;
    const [ox, oz] = base(0, l0),
      o = [ox, y0, oz];
    const P = (a, d, y) => [ox + A[0] * a + O[0] * d, y0 + y, oz + A[2] * a + O[2] * d];
    const G = (a, d) => {
      const p = P(a, d, 0);
      return site.gh(p[0], p[2]) - y0;
    };
    const sp = 0.6,
      xw = (d) => hw + jamb + sp * d,
      th = 0.55;
    //
    let t0 = Math.max(H * 0.95, 0),
      t1 = 0.12;
    for (const k of [-1, 1])
      for (let q = 0; q <= 1.001; q += 0.125) {
        const d = q * WL,
          need = Math.max(G(k * xw(d), d), G(k * xw(d) * 0.5, d)) + 0.1 - lerp(t0, t1, q);
        if (need > 0) {
          if (q < 0.5) t0 = Math.min(H + 0.1, t0 + need / (1 - q));
          else t1 = Math.min(0.35, t1 + need / q);
        }
      }
    const tt = (d) => lerp(t0, t1, d / WL);
    const seed = R(),
      M = W.mesh(key, 0, true),
      HW = xw(0) + 0.75,
      hi = Math.max(top, t0 + 0.55);
    const wall = (a0, a1, d0, d1, t, q = {}) =>
      prism(W, {
        o,
        U: A,
        V: O,
        poly: [
          [a0, d0],
          [a1, d0],
          [a1, d1],
          [a0, d1],
        ],
        top: y0 + t,
        batter: 0,
        course,
        coping: 0.24,
        s,
        key,
        embed: 1.5,
        keep: [0.12, 0.8],
        ...q,
      });
    //
    let back = 1.2;
    while (back < 3.5 && G(0, -back) < hi - 0.3) back += 0.25;
    wall(-HW, HW, -back, -0.02, hi, { relief: false });
    const st = (p, ax, up, L, hy, hz, q = {}) =>
      W.part(
        SHAPE.BLOCK,
        MAT.STONE,
        p,
        ax,
        up,
        L,
        hy,
        hz,
        opt(s, { cl: CL.MID, keep: [0.2, 0.8], gnd: y0 - 1.2, below: y0 + hi, wear: 0.55, tone: R.r(0.78, 1.0), ...q }),
      );
    //
    const lh = Math.max(0.16, Math.min(0.2, (hi - 0.24 - H) / 2));
    st(P(-hw - 0.35, -0.22, H + lh), A, UP, 2 * hw + 0.7, lh, 0.3, { cl: CL.MAIN, keep: null, wear: 0.5 });
    for (const k of [-1, 1]) st(P(k * (hw + 0.37), -0.2, H + lh - 0.02), mul(A, k), UP, HW - hw - 0.4, lh - 0.03, 0.26);
    if (hi - 0.24 - H - 2 * lh > 0.15)
      for (let a = -HW; a < HW - 0.2;) {
        const n = Math.min(HW, a + R.r(0.8, 1.3));
        const hh = (hi - 0.24 - H - 2 * lh) / 2;
        st(P(a, -0.2, H + 2 * lh + hh), A, UP, n - a - 0.02, hh - 0.01, 0.25);
        a = n;
      }
    for (const k of [-1, 1]) {
      const q = (d, v, y) => P(k * (xw(d) + v), d, y);
      const a0 = q(0, 0, 0),
        a1 = q(WL, 0, 0),
        U = nrm(sub(a1, a0));
      let V = [-U[2], 0, U[0]];
      if ((V[0] * A[0] + V[2] * A[2]) * k < 0) V = mul(V, -1);
      const ov = th / Math.abs(V[0] * A[0] + V[2] * A[2]);
      const skin = (pts, n, uv) =>
        M.face(
          pts,
          n,
          uv,
          pts.map((p) => [MAT.MASONRY, Math.max(0.8, p[1] - y0), 60, course]),
          [seed, 0.9, 0],
        );
      const lo = -1.5,
        Lw = WL * Math.hypot(1, sp);
      skin([q(0, ov, t0 - 0.2), q(WL, ov, t1 - 0.2), q(WL, ov, lo), q(0, ov, lo)], V, [
        [0, 0.1],
        [Lw, 0.1],
        [Lw, t1 - 0.3 - lo],
        [0, t0 - 0.3 - lo],
      ]);
      skin([q(WL, 0, t1 - 0.2), q(WL, ov, t1 - 0.2), q(WL, ov, lo), q(WL, 0, lo)], O, [
        [0, 0.1],
        [ov, 0.1],
        [ov, t1 - lo],
        [0, t1 - lo],
      ]);
      skin(
        [q(0, 0, t0 - 1), q(WL, 0, t1 - 1), q(WL, 0, t1), q(0, 0, t0)].map((p) => mad(p, mul(A, k), 0.03)),
        mul(V, -1),
        [
          [0, 1],
          [Lw, 1],
          [Lw, 0],
          [0, 0],
        ],
      );
      //
      skin(
        [q(0, 0.03, t0 - 0.14), q(0, ov - 0.03, t0 - 0.14), q(WL, ov - 0.03, t1 - 0.14), q(WL, 0.03, t1 - 0.14)],
        UP,
        [
          [0, 0],
          [0.5, 0],
          [0.5, Lw],
          [0, Lw],
        ],
      );
      const nc = Math.max(2, Math.round(Lw / 0.95));
      for (let i = 0; i < nc; i++) {
        const d0 = (WL * i) / nc,
          d1 = (WL * (i + 1)) / nc - 0.02,
          c0 = q(d0, ov / 2 - 0.04, tt(d0) + 0.0),
          c1 = q(d1, ov / 2 - 0.04, tt(d1));
        const v = sub(c1, c0),
          L = Math.hypot(...v);
        st(c0, mul(v, 1 / L), UP, L, 0.13, th / 2 + 0.02, { cl: CL.MAIN, keep: null, wear: 0.45 });
      }
      //
      for (let i = 0; i < 12; i++) {
        const d = R.r(-back, WL + 0.3),
          a = k * ((d < 0 ? HW : xw(d) + ov) + 0.1 + R() ** 2 * 0.6);
        rubble(X, R, s, P(a, d, G(a, d) - 0.08), 0.1 + 0.16 * R() ** 2);
      }
    }
    //
    const id = W.mouths.length;
    W.mouths.push([ox, y0, oz, hw, O[0], O[2], H, WL, t0, t1, hi, sp]);
    const B = W.mesh('mouth' + idx, 0, false),
      lid = [];
    const lv = (a, d, y, n) => B.vert(P(a, d, y), n, a, d, [MAT.MOUTH, id, y, 0], [0, 0, 0]);
    const nL = nrm([O[0] * (t0 - t1), WL, O[2] * (t0 - t1)]);
    const row = (d, y) => {
      for (let j = -2; j <= 2; j++) lid.push(lv((j / 2) * xw(d), d, y, nL));
    };
    for (let i = 0; i <= 4; i++) row((WL * i) / 4, tt((WL * i) / 4));
    row(WL, -1.0);
    emitGrid(B, lid, 5, 4, nL);
    //
    for (let i = 0; i < 22; i++) {
      const d = lerp(WL * 0.8, WL, Math.min(1, i / 12)) + (i >= 12 ? R() * 1.6 : R.s(0.1)),
        a = i < 12 ? lerp(-1, 1, (i + R()) / 12) * xw(d) : R.s(xw(WL));
      rubble(X, R, s, P(a, d, G(a, d) - 0.05), (i < 8 ? 0.16 : 0.09) + 0.14 * R(), { water: y0 - 0.5 });
    }
    X.foot(P(0, WL / 2, 0), A, O, xw(WL * 0.6) + 0.5, WL / 2 + 1.0);
    X.take(s, sd * l0, 4.5);
    out.ends.push({ lat: sd * l0, pos: P(0, 0, 0), dir: O });
  }
  return out.ends.length ? out : null;
}

function rubble(X, R, s, p, r, o = {}) {
  const a = R() * 6.283,
    tl = o.tilt || 0.45,
    ax = nrm([Math.cos(a), R.s(tl), Math.sin(a)]),
    L = r * R.r(1.6, 2.4);
  return X.W.part(
    R() < 0.6 ? SHAPE.CHUNK : SHAPE.LUMP,
    MAT.ROCK,
    mad(p, ax, -L / 2),
    ax,
    [R.s(tl), 1, R.s(tl)],
    L,
    r * R.r(0.55, 0.85),
    r * R.r(0.8, 1.1),
    opt(s, {
      cl: CL.MID,
      keep: r > 0.3 ? [0.3, 0.8] : undefined,
      gnd: p[1] - 0.5 - r * 0.5,
      tone: R.r(0.42, 0.68),
      wear: 0.8,
      rubble: 1,
      ...o,
    }),
  );
}

//
//
function heap(X, s, l, ra, rb, h, R) {
  const { W, site } = X,
    f = site.F(s),
    c = X.at(s, l),
    key = 'spoil' + Math.round(s),
    seed = R() * 100;
  const M = W.mesh(key, 0, false),
    n = 22,
    grid = [],
    P = [];
  const n2 = (u, v, k) => noise1(u * 1.1 + v * 0.63 + k) * 0.5 + noise1(v * 1.3 - u * 0.71 + k * 1.7) * 0.5;
  const lobes = [
    [0, 0, 1, 0.75],
    [ra * 0.5, rb * 0.2, 0.8, 0.62],
    [-ra * 0.5, -rb * 0.15, 0.62, 0.6],
    [ra * 0.1, rb * 0.5, 0.55, 0.5],
  ];
  const surf = (u, v) => {
    const x = c[0] + f.H[0] * u + f.R[0] * v,
      z = c[2] + f.H[2] * u + f.R[2] * v,
      g = site.gh(x, z);
    let e = 9,
      k = 0;
    for (const [a, b, hh, r] of lobes) {
      const q = Math.hypot((u - a) / ra, (v - b) / rb) / r;
      e = Math.min(e, q);
      k = Math.max(k, hh * (1 - sstep(0.25, 1.15, q)) ** 1.2);
    }
    e += (n2(u * 0.55, v * 0.7, seed) - 0.5) * 0.7 + (n2(u * 1.6, v * 1.6, seed + 9) - 0.5) * 0.35;
    k *= 1 - sstep(0.9, 1.4, e);
    const bump = 0.7 * (n2(u * 0.9, v * 0.9, seed + 4) - 0.5);
    return { p: [x, g + lerp(-0.02, 0.06, sstep(0, 0.15, k)) + Math.max(0, h * k * 0.95 + bump * k), z], e, k };
  };
  const E = 1.75;
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) P.push(surf(((i / n) * 2 - 1) * ra * E, ((j / n) * 2 - 1) * rb * E));
  const at = (i, j) => P[clamp(i, 0, n) * (n + 1) + clamp(j, 0, n)].p;
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) {
      const q = P[i * (n + 1) + j];
      let nn = nrm(cross(sub(at(i + 1, j), at(i - 1, j)), sub(at(i, j + 1), at(i, j - 1))));
      if (nn[1] < 0) nn = mul(nn, -1);
      grid.push(
        M.vert(
          q.p,
          nn,
          ((i / n) * 2 - 1) * ra * E + seed,
          8 + ((j / n) * 2 - 1) * rb * E,
          [MAT.BALLAST, 0.3, 0.3, i % n === 0 || j % n === 0 ? 1 : Math.max(0.03, clamp((q.e - 0.95) / 0.6))],
          [1, 0, 2],
        ),
      );
    }
  emitGrid(M, grid, n, n, UP);
  //
  const step = 0.5;
  for (let u0 = -ra * 1.4; u0 < ra * 1.4; u0 += step)
    for (let v0 = -rb * 1.4; v0 < rb * 1.4; v0 += step) {
      const u = u0 + R.s(step * 0.45),
        v = v0 + R.s(step * 0.45),
        q = surf(u, v);
      if (R() > 1.1 - sstep(0.95, 1.3, q.e) - 0.55 * sstep(0.55, 0.75, n2(u, v, seed + 20)) * (1 - q.e)) continue;
      const outer = sstep(0.3, 1.0, q.e),
        r = 0.17 + (0.32 + 0.4 * outer) * R() ** 2.5;
      rubble(X, R, s, add(q.p, [0, -r * 0.3, 0]), r, { keep: [0.3, 0.8], tilt: 0.8 });
    }
  X.foot(c, f.H, f.R, ra * 0.95, rb * 0.8);
  X.take(s, l, ra);
  return [c[0], c[1] + h * 0.8, c[2]];
}

export function earthworks(X) {
  const R = rng(606),
    px = seen();
  X.info.culverts = sites(X)
    .filter((c) => c.s > X.line[0] + 15 && c.s < X.line[1] - 15)
    .map((c, i) => culvert(X, c, i))
    .filter(Boolean);
  if (X.info.culverts.length) X.W.anchors.culverts = X.info.culverts.flatMap((c) => c.ends.map((e) => e.pos));
  //
  const near = [
    [CROSS.s0 - 45, CROSS.s0 - 12, 1],
    [CROSS.s1 + 12, CROSS.s1 + 70, 1],
    ...PORTALS.filter((p) => p.kind === 'tunnel').map((p) => {
      const d = p.dir || 1,
        a = p.s - d * 20,
        b = p.s - d * 90;
      return [Math.min(a, b), Math.max(a, b), 0.5];
    }),
  ];
  const heaps = [];
  for (const [a, b, wgt] of near) {
    let best = null;
    for (let s = a; s < b; s += 3)
      for (const l of [10, 13, 16, -14]) {
        if (
          !X.open(s) ||
          !X.free(s, l, 5) ||
          Math.abs(l + 7.5) < 5 ||
          (X.sidingOff?.(s) && Math.abs(X.sidingOff(s) - l) < 10)
        )
          continue;
        const p = X.at(s, l, 1.5),
          g = X.g(s, l),
          r = X.range(s, l, 4, 2.5);
        if (r.d > 4 || g > 3 || g < -9 || !clear(p, 3) || sight(p) < 1 || Number.isFinite(X.site.water(p[0], p[2])))
          continue;
        const sc = r.d - Math.min(200, px(p, 3)) * 0.03 * wgt;
        if (!best || sc < best.sc) best = { s, l, sc };
      }
    if (best) heaps.push(heap(X, best.s, best.l, R.r(4.5, 6), R.r(2.8, 3.6), R.r(1.2, 1.7), R));
  }
  X.info.spoil = heaps;
  if (heaps.length) X.W.anchors.spoil = heaps;
}
