import * as C from './plants-underA-core.js';
const { add, sub, scale, madd, cross, UP, TAU, GOLD, clamp, mix, ss, dist, dirAE, prof, mixc, NRM, spt, sN } = C;
const { sin, cos, PI, abs, min, max, sqrt, hypot, round } = Math;
const oval = C.shape(prof(0.62, 0.8));
const lance = C.shape(prof(0.7, 0.95));
const CAL = [
  {
    F: { prof: oval, fold: 0.22, cup: -0.34, wave: 0.07, wn: 2.5, quilt: 0.04, shear: 0.1 },
    asp: 0.29,
    lk: 1.0,
    col: [0.058, 0.1, 0.034],
    mark: [0.022, 0.044, 0.018],
    avg: [0.038, 0.07, 0.025],
    stem: [0.07, 0.05, 0.035],
    pat: 0,
    mode: 2,
    tr: 0.85,
  },
  {
    F: { prof: lance, fold: 0.25, cup: -0.36, wave: 0.1, wn: 2.5, quilt: 0.05, shear: 0.09 },
    asp: 0.25,
    lk: 1.15,
    col: [0.047, 0.088, 0.024],
    mark: [0.021, 0.043, 0.015],
    avg: [0.036, 0.07, 0.02],
    stem: [0.05, 0.075, 0.03],
    pat: 1,
    mode: 2,
    tr: 0.9,
  },
  {
    F: { prof: lance, fold: 0.28, cup: -0.28, wave: 0.2, wn: 4, shear: 0.03 },
    asp: 0.16,
    lk: 1.3,
    col: [0.029, 0.058, 0.027],
    mark: [0.038, 0.07, 0.033],
    stem: [0.075, 0.05, 0.04],
    pat: 2,
    mode: 2,
    tr: 0.6,
  },
  {
    F: { prof: oval, fold: 0.18, cup: -0.36, wave: 0.08, wn: 3, quilt: 0.04, shear: 0.12 },
    asp: 0.34,
    lk: 0.95,
    col: [0.028, 0.056, 0.027],
    mark: [0.07, 0.105, 0.062],
    avg: [0.035, 0.066, 0.034],
    stem: [0.06, 0.06, 0.035],
    pat: 3,
    mode: 2,
    tr: 0.75,
  },
];
const warp4 = (j, rows) => {
  const k = (j - 1) >> 2,
    ph = (j - 1) & 3;
  return (k * 4 + 1 + [0, 0.5, 2.0, 2.5][ph]) / (rows + 1);
};
function calPaint(V, col, rows, k, crisp) {
  if (k < 2 && rows >= 6 && V.pat !== 2) {
    const e_ = V.avg.map((v, i) => (v * col[i]) / V.col[i]),
      m5 = mixc(e_, V.mark, 0.4),
      c0 = mixc(e_, col, 0.5);
    return (t, s, j) => (s !== 0 ? e_ : j & 1 ? m5 : c0);
  }
  if (k < 2 || rows < 6) return null;
  crisp = crisp && V.pat !== 2;
  const per = crisp ? 4 : 2,
    mk = V.mark,
    m6 = mixc(col, mk, 0.6),
    m3 = mixc(col, mk, 0.3);
  const band = (j) => (crisp ? ((j - 1) & 3) === 1 || ((j - 1) & 3) === 2 : j % per === 0),
    bi = (j) => (crisp ? (j - 1) >> 2 : j >> 1);
  let f;
  if (V.pat === 0)
    f = (t, s, j) => {
      const a = abs(s);
      if (a < 0.01) return m6;
      if (a > 0.9) return k > 2 ? m6 : m3;
      if (t < 0.1 || t > 0.9) return col;
      const reach = bi(j) & 1 ? 0.4 : 0.75;
      return band(j) && a <= reach ? mk : col;
    };
  else if (V.pat === 1) {
    const inner = mixc(col, mk, 0.85);
    f = (t, s, j) => {
      const a = abs(s);
      if (t < 0.08 || t > 0.93 || !band(j)) return col;
      return a > 0.9 ? (k > 2 ? m3 : m6) : inner;
    };
  } else if (V.pat === 2) return (t, s) => (abs(s) < 0.01 ? mk : col);
  else
    f = (t, s, j) => {
      const a = abs(s);
      if (t < 0.08 || t > 0.93) return col;
      if (a < 0.01) return m6;
      return band(j) && a < 0.95 ? m6 : col;
    };
  if (crisp) {
    f.warp = warp4;
    f.per = 4;
  }
  return f;
}
function evalSpine(c, G, O, cand, asp, back) {
  const el = cand.el,
    ca = cos(cand.az),
    sa = sin(cand.az),
    L = cand.L,
    rad = max(L * asp, L * 0.2) * 1.05,
    p = cand.p;
  const e1 = el + (cand.lift || 0) * 0.4 - cand.droop * 0.3,
    e2 = el + (cand.lift || 0) * 0.5 - cand.droop * 0.65;
  const c1 = cos(e1) * L * 0.4,
    c2 = c1 + cos(e2) * L * 0.4,
    y1 = p[1] + sin(e1) * L * 0.4,
    y2 = y1 + sin(e2) * L * 0.4;
  const n = [-ca * sin(e1), cos(e1), -sa * sin(e1)];
  let x = p[0] + ca * c1,
    z = p[2] + sa * c1;
  let s = (cand.prior || 0) + 0.65 * G.merit(x, y1, z) - 1.8 * O.hit(x, y1, z, n, rad);
  x = p[0] + ca * c2;
  z = p[2] + sa * c2;
  s += 0.65 * G.merit(x, y2, z) - 1.8 * O.hit(x, y2, z, n, rad * 0.8);
  if (back) s -= 1.5 * O.hit(p[0] - ca * rad * 0.3, p[1], p[2] - sa * rad * 0.3, n, rad * 0.8);
  return s;
}
function findBlade(c, G, O, R, o) {
  const list = [];
  const N = c.q < 0.4 ? Math.ceil(o.n * 0.6) : o.n;
  for (let i = 0; i < N; i++) {
    const cand = o.mk(((i * o.n) / N) | 0);
    cand.merit = evalSpine(c, G, O, cand, o.asp, o.back);
    list.push(cand);
    if (i >= 3 && cand.merit > 1.28 && o.back === undefined && c.open) break;
  }
  list.sort((a, b) => b.merit - a.merit);
  for (let i = 0; i < list.length; i++) {
    const cand = list[i];
    const d = dirAE(cand.az, cand.el),
      up = cand.up || UP,
      W = cand.L * o.asp;
    if (!c.open && c.free(cand.p[0], cand.p[1], cand.p[2]) < 0) continue;
    const sp = C.spine(
      cand.p,
      d,
      up,
      cand.L,
      cand.droop,
      cand.bend,
      cand.roll,
      cand.twist,
      c.q > 0.5 ? 8 : 6,
      cand.lift || 0,
    );
    if (!C.spineOk(c, sp, W)) continue;
    if (o.back) {
      const q = madd(cand.p, [sp[3], sp[4], sp[5]], -cand.L * o.back);
      if (q[1] < c.ground(q[0], q[2]) + W * 0.5 || (!c.open && c.free(q[0], q[1], q[2]) < W * 0.4)) continue;
    }
    cand.back = o.back;
    cand.sp = sp;
    cand.d = d;
    cand.up = up;
    cand.W = W;
    return cand;
  }
  return null;
}
function claim(G, O, b, w = 0.9) {
  const ca = cos(b.az),
    sa = sin(b.az),
    L = b.L,
    rad = max(b.W, L * 0.2),
    p = b.p,
    sp = b.sp,
    K = C.KK(sp);
  const i1 = round(K * 0.4),
    i2 = round(K * 0.8),
    e1 = b.el - b.droop * 0.3,
    n = [-ca * sin(e1), cos(e1), -sa * sin(e1)];
  const q1 = spt(sp, i1),
    q2 = spt(sp, i2);
  G.disc(q1[0], q1[1], q1[2], rad * 1.1, w);
  G.disc(q2[0], q2[1], q2[2], rad, w);
  O.add(q1, n, rad);
  O.add(q2, n, rad * 0.8);
  if (b.back) {
    const q = [p[0] - ca * rad * 0.3, p[1], p[2] - sa * rad * 0.3];
    G.disc(q[0], q[1], q[2], rad, w);
    O.add(q, n, rad * 0.8);
  }
}
const resFor = (budget, asp, V, crisp) => {
  let [rows, k] = C.ladder(budget, asp);
  if (crisp) {
    k = crisp;
    rows = 4 * clamp(round((budget / (4 * k) - 1) / 4), 3, 12) + 1;
  } else if (V.lk && V.pat !== 2 && budget >= 58) {
    k = 2;
    rows = max(7, round(budget / 8));
  } else if (V.lk || (V.cane && budget < 56)) {
    k = 1;
    rows = clamp(round(budget / 4), 3, 14);
  }
  return [rows, k];
};
const D_ = (P) => P[P.length - 1];
function emitLeaves(c, leaves, budget, V, w, paintF, maxNodes) {
  const B = c.B,
    R = c.R;
  let tot = 0;
  for (const l of leaves) {
    l.wt = (0.8 + 0.3 * l.exp + 0.2 * (1 - abs(l.f - 0.6))) * (V.lk && l.f < 0.3 ? 0.6 : 1);
    tot += l.wt;
  }
  let spentW = 0,
    left = budget;
  leaves.sort((a, b) => b.wt - a.wt);
  const perB = (budget / leaves.length) * 0.85,
    crisp = !V.lk || V.pat === 2 || perB < 140 ? 0 : (V.pat === 0 && perB > 200) || perB > 380 ? 3 : 2;
  const stemSide = c.q > 0.7 ? 5 : c.q > 0.55 ? 4 : 3;
  leaves.forEach((l, i) => {
    const share = (left * l.wt) / max(1e-6, tot - spentW);
    spentW += l.wt;
    const t0 = B.tris;
    C.windOn(w, c);
    const segs = clamp(round(share / 32), 2, 7),
      side = share < 18 && V.lk ? 1 : share < 60 && V.lk ? 2 : share < 30 ? 3 : stemSide,
      rad = l.rad;
    let nid = l.parent;
    const own = i < maxNodes && B.nodes.length < c.maxNodes - 2;
    const P = C.thin(l.pet, segs);
    if (own && l.ownStem) nid = c.node(l.parent, 'stem', C.thin(l.pet, 4), { r: [rad, rad * 0.6] });
    else B.bind(max(0, nid));
    const PP = P.slice(),
      n0 = sN(l.sp, 0);
    PP[PP.length - 1] = V.fan ? madd(l.p, n0, -rad * 0.2) : madd(madd(l.p, l.d, min(0.01, l.L * 0.05)), n0, -rad * 0.8);
    if (share > 140) {
      const q = C.along(P, 0.93);
      if (dist(PP[PP.length - 2], D_(P)) < dist(q, D_(P)) * 1.3) PP.splice(PP.length - 2, 1);
      PP.splice(PP.length - 1, 0, q);
    }
    const radii =
      PP.length >= 4 && share > 140
        ? PP.map((_, j) =>
            j === PP.length - 2
              ? rad * 1.35
              : j === PP.length - 1
                ? rad * 0.9
                : rad * mix(l.rooty ? 1.5 : 1, 0.8, min(1, j / 2)),
          )
        : null;
    C.stem(w, PP, rad * (l.rooty ? 1.5 : 1), rad * 0.75, side, l.scol, l.sw0, l.sw1, {
      radii,
      rnd: l.rnd,
      col1: mixc(l.scol, l.col, 0.3),
    });
    if (own) {
      const sp = l.sp;
      c.node(max(0, nid), 'leaf', C.sPts(sp, 4), {
        up: sN(sp, C.KK(sp) >> 1),
        w: [0, 0.25, 0.5, 0.75, 1].map((t) => max(0.005, l.W * V.F.prof(t))),
      });
    }
    const bl = max(8, share - (B.tris - t0) + 4);
    const [rows, k] = resFor(bl, l.W / l.L, V, crisp);
    let paint = l.hs.kind ? null : paintF(l, rows, k, crisp),
      col = l.col;
    if (!paint && V.avg && !l.hs.kind)
      col = [(col[0] * V.avg[0]) / V.col[0], (col[1] * V.avg[1]) / V.col[1], (col[2] * V.avg[2]) / V.col[2]];
    if (V.fan) {
      C.fan(w, V.fan, {
        sp: l.sp,
        W: l.W,
        L: l.L,
        budget: bl,
        col,
        mode: V.mode,
        dmg: l.hs.kind === 2 ? 0.98 : l.hs.dmg,
        age: l.age,
        rnd: l.rnd,
        tr: clamp(V.tr + (1 - c.I) * 0.1, 0.35, 0.9),
        ao: mix(0.86, 1, l.exp),
        sw0: l.sw1,
        sw1: l.sw1 + 0.1,
        fl: 0.5,
        paint,
        flip: l.flip,
        dome: V.fan.dome + (l.hs.kind ? 0.15 : 0) + (l.fold - V.F.fold) * 0.5,
        ruf: (V.fan.ruf * l.wave) / V.F.wave,
        bite: l.hs.dmg > 0.35 ? 0.18 : 0,
        biteT: 0.15 + l.rnd * 0.7,
      });
    } else
      C.blade(w, V.F, {
        sp: l.sp,
        W: l.W,
        L: l.L,
        rows,
        k,
        col,
        mode: V.mode,
        dmg: l.hs.kind === 2 ? 0.98 : l.hs.dmg,
        age: l.age,
        rnd: l.rnd,
        tr: clamp(V.tr + (1 - c.I) * 0.12, 0.35, 0.9),
        ao: mix(0.86, 1, l.exp),
        sw0: l.sw1,
        sw1: l.sw1 + 0.12,
        fl: 0.6,
        paint,
        warp: paint && paint.warp,
        per: paint && paint.per,
        fold: l.fold,
        cup: l.cup,
        wave: l.wave,
        flip: l.flip,
        skew: l.skew,
        bite: l.hs.dmg > 0.35 ? 0.3 : 0,
        biteT: 0.3 + l.rnd * 0.45,
      });
    left -= B.tris - t0;
  });
}
const leafUp = (c, az, tilt) => NRM([cos(az) * tilt + c.L[0] * 0.5, 1, sin(az) * tilt + c.L[2] * 0.5]);
export function calathea(B, S) {
  const c = C.ctx(B, S, 'calathea', CAL.length),
    R = c.rs,
    V = CAL[c.form],
    h = c.h,
    r = c.r;
  const w = C.writer(B.leaf);
  C.windOn(w, c);
  const root = c.node(
    -1,
    'stem',
    [
      [c.x, c.y - 0.03, c.z],
      [c.x, c.y + max(0.04, h * 0.1), c.z],
    ],
    { r: [0.03 * h + 0.01, 0.02] },
  );
  const sz = sqrt((h * r) / 0.6);
  let L0 =
    clamp(0.09 + 0.24 * sz, 0.05, 0.38) *
    V.lk *
    mix(1.12, 0.92, c.I) *
    mix(0.85, 1.05, c.age) *
    mix(0.8, 1, c.vig) *
    R.range(0.9, 1.1);
  const dens = mix(0.85, 1.2, c.I) * mix(0.8, 1.1, c.age) * mix(0.7, 1, (c.vig - 0.45) / 0.55);
  const aspC = V.asp * mix(1.0, 1.15, c.roll2),
    need = 2.4 * dens * PI * r * r,
    lc = mix(38, 56, ss(0.2, 0.7, c.q));
  let n = round(clamp(need / (L0 * L0 * aspC * 1.3), 8, 70));
  {
    const lim = max(5, Math.floor(c.cap / lc));
    if (n > lim) {
      L0 = min(L0 * min(1.12, sqrt(n / lim)), max(L0, r * 0.95));
    }
    n = min(n, lim);
  }
  const G = new C.LightGrid(c, r * 1.6 + h * 0.3, h * 1.2),
    O = new C.Organs();
  const nt = clamp(round(n / 7), 1, 5),
    till = [];
  for (let i = 0; i < nt; i++) {
    const a = R() * TAU,
      d = i ? r * R.range(0.15, 0.4) : 0;
    till.push(c.rootAt(c.x + cos(a) * d, c.z + sin(a) * d));
  }
  const leaves = [],
    a0 = R() * TAU,
    jit = c.shag;
  const cx = c.x + c.ox + (c.lean[0] + c.esc[0]) * h * 0.35,
    cz = c.z + c.oz + (c.lean[1] + c.esc[1]) * h * 0.35;
  for (let i = 0; i < n; i++) {
    const f = 1 - i / n,
      age = clamp(1 - f * 0.95 + R.range(-0.1, 0.1)),
      hs = C.health(c, R, age);
    const young = f > 0.9,
      az0 = a0 + i * GOLD + R.gauss() * 0.3,
      T = till[i % nt];
    const Lb =
      L0 *
      R.range(0.75, 1.15) *
      mix(0.8, 1.08, sin(PI * min(1, f * 0.8 + 0.2))) *
      (young && i % 2 ? 0.8 : 1) *
      (i < 2 ? 1.05 : 1);
    const el0 =
      mix(0.15, 0.5, c.I) +
      (c.roll - 0.5) * 0.25 +
      mix(-0.15, 0.3, f) * mix(0.6, 1.2, c.I) +
      (young && i % 3 === 0 ? 0.4 : 0) -
      c.stress * 0.25 -
      (hs.kind ? 0.8 : 0);
    const dr0 = R.range(0.35, 0.95) * (0.7 + age * 0.7) * (1 + c.stress * 0.6) * mix(0.75, 1.15, c.I);
    const top = h * mix(mix(0.4, 0.22, c.I), 0.95, Math.pow(f, mix(0.8, 1.2, c.I)));
    const mk = (k) => {
      const sp_ = 0.25 + k * 0.12;
      const az = az0 + (k ? R.gauss() * sp_ : 0),
        rr = r * mix(0.55, 0.15, f) * R.range(0.4, 1.3),
        reach = max(0, min(rr, r - Lb * 0.7 + r * 0.2));
      const hy = clamp(top * R.range(0.88, 1.08) - Lb * max(0, sin(el0)) * 0.7, Lb * 0.25, h);
      const ft = hy / h;
      const p = [
        mix(T[0], cx, ft * 0.8 + 0.2) + cos(az) * reach,
        c.y + hy,
        mix(T[2], cz, ft * 0.8 + 0.2) + sin(az) * reach,
      ];
      const la = az + R.gauss() * 0.45 * jit,
        el = clamp(el0 + R.gauss() * 0.18 * jit, -1.3, 1.35);
      return {
        p,
        az: la,
        el,
        L: Lb * (k > 8 ? 0.8 : 1),
        droop: dr0,
        bend: R.gauss() * 0.15,
        roll: R.gauss() * 0.22 * jit,
        twist: R.gauss() * 0.5 * jit,
        up: leafUp(c, la, mix(0.1, 0.6, c.I)),
        prior: -0.12 * abs(az - az0) - (k > 8 ? 0.3 : 0),
      };
    };
    let b = findBlade(c, G, O, R, { n: c.q < 0.7 ? 8 : 12, mk, asp: aspC });
    if (!b)
      b = findBlade(c, G, O, R, {
        n: 10,
        asp: aspC,
        mk: (k) => {
          const az = R() * TAU;
          return {
            p: [c.x + c.esc[0] * r + cos(az) * r * 0.15, c.y + top * 0.8, c.z + c.esc[1] * r + sin(az) * r * 0.15],
            az,
            el: 0.6,
            L: Lb * 0.65,
            droop: 0.4,
            bend: 0,
            roll: 0,
            twist: 0,
            up: UP,
          };
        },
      });
    if (!b) continue;
    b.exp = G.light(b.p[0], b.p[1] + 0.01, b.p[2]);
    claim(G, O, b);
    const A = [T[0] + R.gauss() * 0.012 * (0.5 + sz), T[1], T[2] + R.gauss() * 0.012 * (0.5 + sz)],
      D = b.p,
      hy = D[1] - A[1];
    const c1 = [A[0] + (D[0] - A[0]) * 0.1, A[1] + hy * 0.55, A[2] + (D[2] - A[2]) * 0.1];
    const hd = NRM([b.d[0], 0, b.d[2]]);
    const c2 = madd(madd(D, hd, -0.18 * Lb), UP, -0.2 * hy);
    const col = C.withHealth(c.col(V.col, age * 0.8, 0.13), hs);
    leaves.push(
      Object.assign(b, {
        f,
        age: age * 0.65,
        hs,
        col,
        pet: C.bez(A, c1, c2, D, c.q < 0.7 ? 6 : 10),
        rad: 0.0018 + Lb * 0.014,
        scol: hs.kind === 2 ? C.DEAD.map((v) => v * 0.8) : V.stem,
        sw0: 0,
        sw1: clamp(hy * 0.75, 0.05, 0.6),
        rnd: R(),
        parent: root,
        ownStem: true,
        rooty: true,
        fold: V.F.fold * 1.2 + (young ? 0.4 : 0) + c.I * 0.1 + (hs.kind === 2 ? 0.6 : 0) + R.range(-0.1, 0.15),
        cup: V.F.cup * R.range(0.6, 1.4),
        wave: V.F.wave * R.range(0.6, 1.5) * (1 + c.stress),
        flip: R() < 0.5,
        skew: R.range(-0.08, 0.08),
      }),
    );
  }
  if (!leaves.length) return fallback(c, w, V.col, root);
  emitLeaves(c, leaves, c.cap - 20, V, w, (l, rows, k, cr) => calPaint(V, l.col, rows, k, cr), 26);
}
const PET = C.shapeSet(prof(0.8, 0.7), 1).lv[0];
function fallback(c, w, col, root) {
  const p = [c.x, c.y + c.h * 0.5, c.z];
  C.stem(w, [c.rootAt(c.x, c.z), p], 0.004, 0.003, 3, col, 0, 0.1);
  for (let i = 0; i < 3; i++) C.leaf(w, PET, p, dirAE(i * 2.1, 0.4), UP, c.r * 0.6, c.r * 0.15, col, i / 3, 0.1, {});
}
const bw1 = C.shape((t) => {
  const x = 0.12 + 0.88 * t;
  return Math.pow(sin(PI * Math.pow(x, 0.6)), 0.8);
});
const bw2 = C.shape((t) => 0.66 * Math.pow(sin(PI * Math.pow(0.04 + 0.96 * t, 0.75)), 0.8));
const FB = { prof: bw1 };
const BEG = [
  {
    cane: 1,
    F: {
      prof: bw1,
      prof2: bw2,
      fold: 0.12,
      cup: -0.3,
      wave: 0.08,
      wn: 2.5,
      shear: 0.07,
      lobe: 0.18,
      lobe2: 0.04,
      serr: 0.04,
    },
    asp: 0.32,
    col: [0.032, 0.062, 0.024],
    mark: [0.055, 0.08, 0.04],
    stem: [0.08, 0.065, 0.035],
    pat: 0,
    mode: 1,
    tr: 0.7,
    bloom: [0.32, 0.06, 0.07],
  },
  {
    cane: 1,
    F: {
      prof: bw1,
      prof2: bw2,
      fold: 0.18,
      cup: -0.3,
      wave: 0.12,
      wn: 3,
      shear: 0.07,
      lobe: 0.18,
      lobe2: 0.04,
      serr: 0.07,
    },
    asp: 0.36,
    col: [0.046, 0.084, 0.022],
    mark: [0.075, 0.06, 0.025],
    stem: [0.08, 0.06, 0.035],
    pat: 1,
    mode: 1,
    tr: 0.8,
    bloom: [0.32, 0.14, 0.16],
  },
  {
    cane: 0,
    F: { ...FB, fold: 0.1, cup: -0.3, wave: 0.1 },
    fan: {
      back: 0.45,
      obl: 0.35,
      dome: 0.16,
      ruf: 0.1,
      rn: 5,
      gap: 0.06,
      notch: 0.6,
      notchR: 0.7,
      quilt: 0.04,
      teeth: 0.03,
      rings: [0.33, 0.42, 0.72, 0.8, 1],
    },
    asp: 0.62,
    col: [0.1, 0.018, 0.035],
    mark: [0.075, 0.095, 0.068],
    avg: [0.085, 0.045, 0.05],
    stem: [0.11, 0.04, 0.04],
    pat: 2,
    mode: 1,
    tr: 0.8,
    bloom: [0.32, 0.2, 0.22],
  },
  {
    cane: 0,
    F: { ...FB, fold: 0.1, cup: -0.3, wave: 0.1 },
    fan: { back: 0.42, obl: 0.3, dome: 0.2, ruf: 0.07, rn: 5, gap: 0.15, notch: 0.5, quilt: 0.08, nvein: 5 },
    asp: 0.62,
    col: [0.048, 0.092, 0.022],
    mark: [0.045, 0.026, 0.016],
    avg: [0.046, 0.078, 0.021],
    stem: [0.085, 0.06, 0.035],
    pat: 3,
    mode: 1,
    tr: 0.85,
    bloom: [0.3, 0.26, 0.24],
  },
  {
    cane: 0,
    F: { ...FB, fold: 0.1, cup: -0.3, wave: 0.1 },
    fan: {
      back: 0.5,
      obl: 0.2,
      dome: 0.14,
      ruf: 0.08,
      rn: 7,
      gap: 0.3,
      notch: 0.3,
      lobes: 7,
      lobeD: 0.28,
      point: 0.05,
    },
    asp: 0.7,
    col: [0.032, 0.064, 0.023],
    mark: [0.05, 0.085, 0.038],
    stem: [0.075, 0.065, 0.035],
    pat: 4,
    mode: 1,
    tr: 0.75,
    bloom: [0.33, 0.26, 0.25],
  },
];
function begPaint(V, col, rows, k, seed) {
  const mk = V.mark,
    half = mixc(col, mk, 0.45);
  if (V.pat === 0) {
    if (k < 3) return null;
    const sp = mixc(col, mk, 0.8);
    return (t, s, j, c0) => (abs(s) < 0.01 ? sp : c0);
  }
  if (V.pat === 1) return k < 2 ? null : (t, s) => (abs(s) > 0.9 ? half : col);
  if (V.fan && rows * k * 4 < 48) return null;
  if (V.pat === 2) {
    const pk_ = mixc(mk, [0.12, 0.04, 0.065], 0.5);
    return (r, u, i, c0, j) =>
      r < 0.36 ? col : r < 0.5 ? (i % 3 === 0 ? pk_ : mk) : r < 0.76 ? (i % 3 === 0 ? half : mk) : col;
  }
  if (V.pat === 3)
    return (r, u) => {
      const arm = abs(((u * 5 + 0.5) % 1) - 0.5) * 2;
      const e = arm * (0.2 + r * 1.3) + r * 0.6;
      return r > 0.95 ? col : e < 0.6 ? mk : e < 0.78 ? half : col;
    };
  return (r) => (r < 0.3 ? half : col);
}
function bloomCluster(c, w, parent, from, size, col, budget, sw) {
  const R = c.R,
    B = c.B;
  if (budget < 40) return;
  const out = NRM([from[0] - c.x + 0.01, 0, from[2] - c.z]);
  let P = null;
  for (let k = 0; k < 4; k++) {
    const L = size * (2.2 - k * 0.4),
      o = C.rotateAxis(out, UP, k * 1.3 * (k & 1 ? 1 : -1));
    const Q = C.bez(
      from,
      madd(madd(from, o, L * 0.3), UP, L * 0.7),
      madd(madd(from, o, L), UP, L * 0.6),
      madd(madd(from, o, L * 1.05), UP, -L * 0.1),
      5,
    );
    if (Q.every((q, i) => !i || c.ok(q[0], q[1], q[2], 0.01)) && c.ok(Q[5][0], Q[5][1] - size, Q[5][2], size)) {
      P = Q;
      break;
    }
  }
  if (!P) return;
  const E = P[5],
    sc = [0.1, 0.065, 0.04];
  C.windOn(w, c);
  c.node(parent, 'bloom', P, { r: [0.002, size] });
  C.stem(w, c.q > 0.6 ? P : C.thin(P, 3), 0.002, 0.0012, 3, sc, sw, sw + 0.05);
  const rich = c.q > 0.7,
    np = rich ? 4 : 3,
    nf = clamp(Math.floor((budget - 30) / (np * 6 + 2)), 2, 10),
    o = { bend: -0.6, fold: 0.3, mode: 4, tr: 0.75, ao: 1 };
  for (let i = 0; i < nf; i++) {
    const a = i * GOLD,
      ring = 0.4 + 0.6 * (i / nf),
      q = [
        E[0] + cos(a) * size * ring + out[0] * size * 0.3,
        E[1] - size * (0.5 + 1.0 * (1 - ring) + R() * 0.3),
        E[2] + sin(a) * size * ring + out[2] * size * 0.3,
      ];
    const cc = scale(col, R.range(0.8, 1.05));
    C.stem(w, [E, q], 0.001, 0.0009, 1, sc, sw + 0.05, sw + 0.07);
    const n = NRM([cos(a), -0.3 + R() * 0.5, sin(a)]),
      u = C.anyPerp(n),
      v = cross(n, u);
    for (let k = 0; k < np; k++) {
      const b = a + (k * TAU) / np;
      C.leaf(
        w,
        PET,
        q,
        madd(madd(scale(u, cos(b)), v, sin(b)), n, 0.1),
        n,
        size * (k & 1 ? 0.3 : 0.38),
        size * 0.2,
        cc,
        R(),
        sw + 0.07,
        o,
      );
    }
  }
  B.anchor('bloom', E, UP, size, sw);
}
export function begonia(B, S) {
  const c = C.ctx(B, S, 'begonia', BEG.length),
    R = c.rs;
  let fi = c.form;
  if (S.form === undefined) {
    const cane = c.roll < ss(0.25, 0.8, c.h) * 0.6 + 0.15,
      u = (c.roll * 13.7) % 1;
    fi = cane ? (u < 0.55 ? 0 : 1) : u < 0.15 ? 2 : u < 0.6 ? 3 : 4;
  }
  const V = BEG[fi],
    h = c.h,
    r = c.r,
    w = C.writer(B.leaf);
  C.windOn(w, c);
  const root = c.node(
    -1,
    'stem',
    [
      [c.x, c.y - 0.03, c.z],
      [c.x, c.y + max(0.04, h * 0.1), c.z],
    ],
    { r: [0.02, 0.015] },
  );
  const G = new C.LightGrid(c, r * 1.6 + h * 0.3, h * 1.2),
    O = new C.Organs(),
    leaves = [],
    jit = c.shag;
  const sz = sqrt((h * r) / 0.6),
    dens = mix(0.68, 1.25, c.I) * mix(0.6, 1.1, c.age) * c.vig;
  const bloomB = c.age > 0.35 && c.I > 0.35 && c.cap > 900 && c.roll2 < 0.25 ? c.cap * 0.05 : 0;
  const mkLeaf = (b, age, f, pet, sw0, sw1, parent, ownStem, scol) => {
    const hs = b.hs;
    leaves.push(
      Object.assign(b, {
        f,
        age: age * 0.65,
        col: C.withHealth(V.pat === 2 ? scale(V.col, R.range(0.8, 1.15)) : c.col(V.col, age * 0.8, 0.13), hs),
        pet,
        rad: 0.0018 + b.L * 0.014,
        scol,
        sw0,
        sw1,
        rnd: R(),
        parent,
        ownStem,
        rooty: ownStem,
        fold: V.F.fold + R.range(-0.1, 0.15) + (hs.kind === 2 ? 0.6 : 0) + (age < 0.15 ? 0.3 : 0),
        cup: V.F.cup * R.range(0.6, 1.4),
        wave: V.F.wave * R.range(0.6, 1.5),
        flip: b.flip,
        skew: R.range(-0.06, 0.06),
      }),
    );
  };
  const lean = [c.ox / h + (c.lean[0] + c.esc[0]) * 0.6, c.oz / h + (c.lean[1] + c.esc[1]) * 0.6];
  if (V.cane) {
    const L0 = clamp(0.07 + 0.17 * sz, 0.045, 0.3) * mix(1.15, 0.95, c.I);
    const nC = clamp(round(mix(2.5, 5.5, c.age) * mix(0.7, 1.15, c.I) * clamp(sz * 1.4, 0.7, 1.2)), 2, 6);
    let n = round(clamp(((2.2 * PI * r * r) / (L0 * L0 * V.asp * 1.2)) * dens, 10, 64));
    n = max(6, min(n, Math.floor(c.cap / 44)));
    const sites = [],
      canes = [];
    const push = (q) => {
      const dx = q[0] - c.x - (c.ox * (q[1] - c.y)) / h,
        dz = q[2] - c.z - (c.oz * (q[1] - c.y)) / h,
        d = hypot(dx, dz) / (r * 0.7);
      return d > 1 ? [(-dx / d) * (d - 1) * 1.5, 0, (-dz / d) * (d - 1) * 1.5] : [0, 0, 0];
    };
    for (let i = 0; i < nC; i++) {
      const a = i * GOLD + R() * 1.0,
        base = c.rootAt(c.x + cos(a) * 0.03 * sz, c.z + sin(a) * 0.03 * sz);
      const len_ = (i === 0 ? 1.05 : R.range(0.7, 1.0)) * h,
        el = i === 0 ? 1.45 : R.range(1.05, 1.35);
      let d = dirAE(a, el);
      d = NRM([d[0] + lean[0], d[1], d[2] + lean[1]]);
      const P = C.grow(c, R, base, d, len_, 9, {
        g: R.range(0.5, 1.3) * (0.6 + jit * 0.5),
        seek: [lean[0], 0.8, lean[1]],
        k: 0.8,
        wob: 0.09,
        push,
        grid: G,
        phot: 0.6,
        pad: L0 * 0.3,
      });
      G.disc(...P[P.length - 1], r * 0.3, 0.5);
      const rad = 0.004 + 0.006 * sz,
        id = c.node(root, 'stem', C.thin(P, 5), { r: [rad, rad * 0.4] });
      canes.push({ P, rad, id, sw0: 0, sw1: clamp(len_ * 0.6, 0.1, 0.6) });
      if (R() < 0.6 && P.length > 5) {
        const t = R.range(0.3, 0.6),
          q = C.along(P, t),
          sd = dirAE(a + R.gauss() * 0.8, R.range(0.6, 1.0));
        const Q = C.grow(c, R, q, sd, len_ * 0.45, 5, {
          g: 0.8,
          seek: [lean[0], 0.7, lean[1]],
          k: 1,
          push,
          grid: G,
          phot: 1,
        });
        const top = Q[Q.length - 1][1] - c.y;
        if (Q.length > 3 && top < h * 1.05) {
          const s0 = canes[canes.length - 1].sw1 * t;
          canes.push({
            P: Q,
            rad: rad * 0.6,
            id: c.node(id, 'stem', Q, { r: [rad * 0.6, rad * 0.3] }),
            sw0: s0,
            sw1: s0 + 0.15,
            par: canes[canes.length - 1],
            t,
            sub: 1,
          });
        }
      }
    }
    const per = max(3, round(n / (nC + (canes.length - nC) * 0.5)));
    for (const K of canes) {
      const m_ = max(3, round(per * (K.sub ? 0.5 : 1))),
        a0 = R() * TAU;
      const start = K.sub ? 0.3 : mix(0.45, 0.28, c.I) + (1 - c.vig) * 0.3;
      for (let j = 0; j < m_; j++) {
        const u = j / (m_ - 1),
          t = mix(start, 1, u);
        sites.push({ K, t, u, az: a0 + (j & 1) * 2.4 + j * 0.5 + R.gauss() * 0.3, flip: j & 1, y: C.along(K.P, t)[1] });
      }
    }
    sites.sort((a, b) => b.y - a.y);
    const side = c.q > 0.6 ? 5 : c.q > 0.3 ? 4 : 3,
      sg = clamp(round(3 + c.q * 5), 3, 8);
    for (const K of canes) {
      B.bind(K.id);
      K.P = C.thin(K.P, K.sub ? 3 : sg);
      if (K.par) {
        const q = C.along(K.par.P, K.t),
          dd = sub(q, K.P[0]);
        K.P = K.P.map((p, i) => madd(p, dd, 1 - i / (K.P.length - 1)));
      }
      C.windOn(w, c);
      C.stem(w, K.P, K.rad, K.rad * 0.4, side, V.stem, K.sw0, K.sw1, { col1: mixc(V.stem, V.col, 0.5), rnd: R() });
    }
    for (const s of sites) {
      const q = C.along(s.K.P, s.t),
        age = clamp(1 - s.u),
        hs = C.health(c, R, age),
        Lb = L0 * R.range(0.8, 1.15) * (s.u > 0.9 ? 0.7 : 1);
      const el0 = mix(0.1, -0.45, c.I) + mix(-0.1, 0.5, s.u * s.u) - (hs.kind ? 0.6 : 0) - c.stress * 0.2,
        pl = Lb * mix(0.55, 0.38, c.I);
      const b = findBlade(c, G, O, R, {
        n: c.q > 0.7 ? 7 : 5,
        asp: V.asp,
        mk: (k) => {
          const az = s.az + (k ? R.gauss() * (0.3 + 0.15 * k) : 0),
            pe = R.range(0.2, 0.8);
          return {
            p: madd(q, dirAE(az, pe), pl),
            az: az + (s.flip ? 0.35 : -0.35),
            el: el0 + R.gauss() * 0.2 * jit,
            L: Lb * (k > 4 ? 0.8 : 1),
            droop: R.range(0.4, 0.9),
            bend: s.flip ? 0.35 : -0.35,
            roll: R.gauss() * 0.35 * jit,
            twist: R.gauss() * 0.4,
            up: leafUp(c, az, 0.5),
            flip: s.flip,
            prior: -0.2 * abs(az - s.az),
            lift: 0.2,
          };
        },
      });
      if (!b) continue;
      b.exp = G.light(b.p[0], b.p[1], b.p[2]);
      b.hs = hs;
      claim(G, O, b);
      const s0 = mix(s.K.sw0, s.K.sw1, s.t);
      mkLeaf(
        b,
        age,
        0.3 + 0.7 * clamp((q[1] - c.y) / h),
        C.bez(
          q,
          madd(mixc(q, b.p, 0.3), UP, pl * 0.2),
          madd(madd(b.p, NRM([b.d[0], 0, b.d[2]]), -pl * 0.3), UP, -pl * 0.05),
          b.p,
          4,
        ),
        s0,
        s0 + 0.05,
        s.K.id,
        false,
        mixc(V.stem, V.col, 0.3),
      );
    }
    if (bloomB)
      for (let i = 0; i < 2; i++) {
        const K = canes.filter((q) => !q.sub)[i];
        bloomCluster(c, w, K.id, C.along(K.P, R.range(0.75, 0.9)), L0 * 0.36, V.bloom, bloomB * 0.6, K.sw1 * 0.8);
      }
  } else {
    const L0 = clamp(0.05 + 0.19 * sz, 0.04, 0.3) * mix(1.1, 0.95, c.I) * mix(0.85, 1, c.vig);
    let n = round(clamp(((2.3 * PI * r * r) / (L0 * L0 * V.asp * 1.9)) * dens, 7, 26));
    n = max(min(5, max(2, Math.floor(c.cap / 40))), min(n, Math.floor(c.cap / 60)));
    const a0 = R() * TAU,
      cx = c.x + lean[0] * h * 0.6,
      cz = c.z + lean[1] * h * 0.6;
    const rz = [
      c.rootAt(c.x - cos(a0) * r * 0.2, c.z - sin(a0) * r * 0.2, 0.01),
      [c.x, c.y + 0.012, c.z],
      c.rootAt(c.x + cos(a0) * r * 0.2, c.z + sin(a0) * r * 0.2, 0.005),
    ];
    if (c.q > 0.4) C.stem(w, rz, 0.008 + 0.015 * sz, 0.006 + 0.01 * sz, 4, [0.08, 0.055, 0.04], 0, 0);
    for (let i = 0; i < n; i++) {
      const f = 1 - i / n,
        age = clamp(1 - f + R.range(-0.1, 0.1)),
        hs = C.health(c, R, age),
        az0 = a0 + i * GOLD,
        Lb = L0 * R.range(0.72, 1.15) * (f > 0.93 ? 0.7 : 1);
      const el0 = mix(-0.12, -0.5, c.I) + mix(-0.2, 0.25, f) - (hs.kind ? 0.5 : 0),
        flip = R() < 0.5,
        top = h * mix(0.42, 0.95, Math.pow(f, 0.8));
      const b = findBlade(c, G, O, R, {
        n: 12,
        asp: V.asp,
        back: 0.5,
        mk: (k) => {
          const az = az0 + (k ? R.gauss() * (0.25 + k * 0.12) : 0),
            reach = max(Lb * 0.1, r - Lb * 0.8) * mix(1.0, 0.45, f) * R.range(0.7, 1.15),
            hy = top * R.range(0.9, 1.05),
            ft = hy / h;
          const la = az + R.gauss() * 0.3 + (flip ? 0.2 : -0.2);
          return {
            p: [mix(c.x, cx, ft) + cos(az) * reach, c.y + hy, mix(c.z, cz, ft) + sin(az) * reach],
            az: la,
            el: el0 + R.gauss() * 0.15 * jit,
            L: Lb * (k > 8 ? 0.8 : 1),
            droop: R.range(0.2, 0.6) + c.stress * 0.4,
            lift: R.range(0.1, 0.4),
            bend: (flip ? -0.3 : 0.3) * R.range(0.5, 1.2),
            roll: R.gauss() * 0.2 * jit + (flip ? 0.1 : -0.1),
            twist: R.gauss() * 0.3,
            up: leafUp(c, la, 0.3),
            flip,
            prior: -0.1 * abs(az - az0),
          };
        },
      });
      if (!b) continue;
      b.exp = G.light(b.p[0], b.p[1], b.p[2]);
      b.hs = hs;
      claim(G, O, b);
      const A = [
        c.x + cos(b.az) * r * 0.12,
        c.ground(c.x + cos(b.az) * r * 0.12, c.z + sin(b.az) * r * 0.12),
        c.z + sin(b.az) * r * 0.12,
      ];
      A[1] -= 0.02;
      const hy = b.p[1] - A[1],
        hd = NRM([b.d[0], 0, b.d[2]]);
      mkLeaf(
        b,
        age,
        f,
        C.bez(
          A,
          [A[0] + (b.p[0] - A[0]) * 0.15, A[1] + hy * 0.6, A[2] + (b.p[2] - A[2]) * 0.15],
          madd(madd(b.p, sN(b.sp, 0), -0.3 * hy), hd, -0.05 * Lb),
          b.p,
          8,
        ),
        0,
        clamp(hy * 0.7, 0.05, 0.5),
        root,
        true,
        V.stem,
      );
    }
  }
  if (!leaves.length) return fallback(c, w, V.col, root);
  emitLeaves(c, leaves, c.left() - 10, V, w, (l, rows, k) => begPaint(V, l.col, rows, k, l.rnd), V.cane ? 30 : 26);
}
