import { X, add, sub, madd, cross, len, norm, mix3, rotateAxis, anyPerp } from './kit.js';
import { noise, fbm, clamp, mix, ss } from '../layout.js';
import {
  Obj,
  TAU,
  cmix,
  ck,
  sc3,
  lathe,
  rod,
  hexNut,
  dome,
  surf,
  sheet,
  spline,
  tube,
  rrect,
  timber,
  strap,
  clod,
  plate,
  fillet,
} from './props-geo.js';
export const C = {
  wood: [0.105, 0.066, 0.04],
  grey: [0.1, 0.086, 0.072],
  damp: [0.045, 0.032, 0.023],
  ash: [0.19, 0.115, 0.062],
  fresh: [0.22, 0.15, 0.085],
  soil: [0.05, 0.037, 0.028],
  clay: [0.21, 0.09, 0.05],
  salt: [0.29, 0.26, 0.22],
  algae: [0.075, 0.085, 0.042],
  zinc: [0.36, 0.37, 0.37],
  brass: [0.52, 0.37, 0.16],
  verd: [0.13, 0.17, 0.11],
  steel: [0.2, 0.2, 0.2],
  rust: [0.12, 0.06, 0.033],
  iron: [0.045, 0.07, 0.058],
  black: [0.05, 0.05, 0.048],
  twine: [0.19, 0.145, 0.09],
  sacking: [0.14, 0.11, 0.072],
  linen: [0.19, 0.17, 0.135],
  canvas: [0.1, 0.1, 0.07],
  leather: [0.14, 0.085, 0.05],
  leaf: [0.04, 0.078, 0.024],
  dead: [0.11, 0.07, 0.036],
  ink: [0.045, 0.043, 0.042],
  red: [0.2, 0.04, 0.025],
};
export const mk = (fn) => {
  const o = new Obj();
  const r = fn(o);
  if (r) Object.assign(o.info, r);
  return o;
};
export function woodCol(rng, base = C.wood, o = {}) {
  const col = ck(cmix(base, C.grey, o.grey ?? rng.range(0.15, 0.5)), rng.range(0.75, 1.15) * (o.k || 1)),
    sd = rng() * 50;
  return (t, p, n, c) => {
    const a = noise(p[0] * 5 + sd + p[1] * 3, p[2] * 5 + p[1] * 2, 1),
      b = noise(p[0] * 21 + p[2] * 7, p[1] * 21 + p[2] * 17 + sd, 2);
    let v = (0.72 + 0.45 * a) * (0.9 + 0.2 * b) * (n[1] > 0.7 ? 1.06 : 1) * (1 + 0.18 * Math.max(0, c[7]));
    let q = col;
    if (o.foot !== undefined) {
      const w = ss(o.foot + 0.25 + a * 0.12, o.foot, p[1]);
      q = cmix(q, C.damp, w * 0.75);
      c[5] += w * 0.35;
      c[6] += w * 0.2;
    }
    if (o.dirt) q = cmix(q, C.soil, clamp(o.dirt(p, n) * (0.5 + a), 0, 1) * 0.65);
    if (o.hand) {
      const h = o.hand(p, n);
      c[4] += h * 0.7;
      q = cmix(q, [0.17, 0.11, 0.065], h * 0.4);
    }
    sc3(c, q, v);
    c[4] *= 0.4 + 0.8 * b;
  };
}
export const brassCol =
  (sd, k = 1, amt = 0.5) =>
  (r, y, a, i, c) => {
    const n = fbm(Math.cos(a) * 1.5 + y * 22 + sd, Math.sin(a) * 1.5 + y * 14, 8, 2);
    let q = cmix(C.brass, C.verd, amt * ss(0.42, 0.72, n) + 0.5 * Math.max(0, -c[7]));
    sc3(c, cmix(q, [0.75, 0.6, 0.3], 0.4 * Math.max(0, c[7])), k);
  };
export const ironCol =
  (base, sd = 0, amt = 0.5) =>
  (p, n, c) => {
    const q = fbm(p[0] * 6 + p[1] * 4 + sd, p[2] * 6 + p[1] * 3, 21, 2);
    sc3(c, cmix(base, C.rust, amt * ss(0.58, 0.8, q)), (0.88 + 0.25 * q) * (1 + 0.5 * Math.max(0, c[7]) * 0.5));
    c[4] += ss(0.6, 0.85, q) * 0.3 * amt;
  };
export function potShape(R, H = R * 1.85, o = {}) {
  const kind = o.kind || 'collar';
  const rb = R * (o.rb || (kind === 'long' ? 0.55 : 0.64)),
    th = clamp(R * 0.085, 0.005, 0.016),
    lip = H * (kind === 'long' ? 0.84 : 0.78),
    belly = R * (o.belly ?? 0.008);
  const rt = R * 0.93,
    outer = (y) => {
      const u = clamp(y / lip, 0, 1);
      return mix(rb, rt, u) + belly * Math.sin(Math.PI * u);
    };
  return {
    R,
    H,
    rb,
    th,
    lip,
    rt,
    kind,
    outer,
    inner: (y) => outer(y) - th,
    rim: kind === 'roll' ? R * 0.085 : R * 0.08,
  };
}
export function nestDy(lo, up) {
  let dy = Math.max(lo.H - up.lip + 0.008, lo.th * 2);
  for (let k = 0; k <= 12; k++) {
    const y = lo.lip * (0.4 + k * 0.05) + (k === 12 ? lo.H - lo.lip - 0.005 : 0),
      ri = lo.inner(y) - 0.003;
    for (let j = 0; j <= 30; j++) {
      const yu = (up.lip * j) / 30;
      if (up.outer(yu) > ri) {
        dy = Math.max(dy, y - yu);
        break;
      }
    }
  }
  return dy;
}
const CLAYS = [
  [0.21, 0.088, 0.048],
  [0.18, 0.09, 0.056],
  [0.23, 0.105, 0.06],
  [0.16, 0.072, 0.045],
  [0.19, 0.105, 0.07],
];
const angD = (a, b) => Math.abs(((((a - b) % TAU) + TAU * 1.5) % TAU) - Math.PI);
export function pot(o, S, rng, opt = {}) {
  const { R, H, rb, th, lip, rt, kind } = S,
    q = opt.q ?? 0.6,
    seg = opt.seg || Math.round(clamp((12 + R * 120) * (0.65 + 0.45 * q), 14, 32));
  const age = Math.max(0.5, opt.age ?? rng.range(0.6, 1)),
    sd = rng() * 40,
    base = ck(rng.pick(CLAYS), rng.range(0.9, 1.08)),
    hole = Math.max(0.007, R * 0.13),
    floor = th * 1.4;
  const m = o.s('clay', base, [0.0, opt.damp ? 0.25 : 0.05 * age, 0, rng()], 1, 0.2);
  const from = opt.from || 0,
    prof = [],
    b = th * 0.45,
    rin = S.inner(lip);
  if (!from) {
    if (opt.under || opt.covered) prof.push([0, 0]);
    else if (!opt.soil) prof.push([hole + 0.001, 0]);
    prof.push([rb - b, 0], [S.outer(b * 1.2), b * 1.2]);
  } else prof.push([S.outer(from), from]);
  const ys = from ? 1 : opt.rows || Math.round(2 + 3 * q),
    y0 = from || b * 1.2;
  for (let i = 1; i <= ys; i++) {
    const y = mix(y0, lip, i / ys);
    prof.push([S.outer(y), y]);
  }
  const lipI = prof.length - 1,
    ch = H - lip,
    Ro = R + S.rim * 0.35;
  if (kind === 'roll') {
    const r = ch * 0.5,
      cx = Ro - r * 0.75;
    for (let i = 0; i <= (q > 0.5 ? 5 : 3); i++) {
      const a = mix(-1.25, 1.9, i / (q > 0.5 ? 5 : 3));
      prof.push([cx + r * 0.75 * Math.cos(a), lip + r * 1.02 + r * Math.sin(a)]);
    }
  } else if (kind === 'bell') {
    prof.push(
      [Ro + R * 0.01, lip + 0.003],
      [Ro + R * 0.03, lip + ch * 0.25],
      [Ro - R * 0.01, lip + ch * 0.42],
      [Ro + R * 0.02, H - ch * 0.25],
      [Ro + R * 0.035, H - b],
      [Ro + R * 0.01, H],
    );
  } else if (q < 0.5) prof.push([Ro, lip + ch * 0.1], [Ro + R * 0.025, H - b * 1.4], [Ro - b, H]);
  else
    prof.push(
      [Ro - b * 0.5, lip + ch * 0.04],
      [Ro, lip + ch * 0.14],
      [Ro + R * 0.025, H - b * 1.6],
      [Ro + R * 0.025 - b * 1.3, H],
    );
  const rimTop = prof.length;
  prof.push([rin + b * 1.2, H]);
  const inS = prof.length;
  prof.push([rin, H - b * 1.2]);
  const sy = opt.soil ? H * opt.soil : 0;
  if (opt.covered) prof.push([rin, lip + 0.2 * ch]);
  else if (sy) prof.push([S.inner(sy - 0.012), sy - 0.012]);
  else {
    prof.push([rin, lip]);
    if (q > 0.5) prof.push([S.inner(lip * 0.5), lip * 0.5]);
    prof.push(
      [S.inner(floor + b * 2), floor + b * 2],
      [S.inner(floor) - b * 1.5, floor],
      [hole + 0.002, floor],
      [hole, floor - 0.003],
      [hole, 0.003],
    );
  }
  const nC = opt.chips ?? (rng() < 0.55 ? rng.int(1, 2) : 0),
    chips = [];
  const a0c = opt.chipA ?? rng() * TAU;
  for (let i = 0; i < nC; i++)
    chips.push([
      a0c + i * 2.3 + rng(),
      Math.max(rng.range(0.12, 0.22), (TAU / seg) * 1.3),
      rng.range(0.3, 0.55) * Math.min(0.025, ch),
    ]);
  const chipW = (a, i) => {
    if (i <= lipI || i > inS) return 0;
    let w = 0;
    for (const [ca, cw, cd] of chips) w = Math.max(w, cd * clamp((1 - angD(a, ca) / cw) * 1.8, 0, 1));
    return w;
  };
  const chipK = (i) => (i <= lipI + 0 ? 0 : i >= rimTop - 2 ? 1 : 0.25);
  const crackA = opt.crackA ?? 4.9,
    crack = (y) => crackA + 0.08 * Math.sin((y / H) * 11) + 0.04 * Math.sin((y / H) * 27);
  const saltY = rng.range(0.35, 0.72),
    wet = opt.wet || 0,
    ov = rng.range(0.004, 0.012),
    ph = rng() * 6;
  lathe(m, prof, seg, {
    crease: 0.55,
    uvr: R,
    bump: (a, r, y, i) => r * ov * Math.cos(2 * a + ph) - chipW(a, i) * 0.7 * (i >= rimTop ? 0 : chipK(i)),
    dy: (a, r, y, i) =>
      (y > b * 2 ? 0.006 * R * Math.sin(a + ph * 2) * (y / H) * (from || opt.covered ? 0.3 : 1) : 0) -
      chipW(a, i) * (i >= rimTop - 1 ? 1 : chipK(i) * 0.6),
    col: (r, y, a, i, c) => {
      const ca = Math.cos(a) * 1.4 + sd,
        sa = Math.sin(a) * 1.4,
        u = y / H,
        n1 = noise(ca, sa + u * 2.5, 5),
        n2 = fbm(ca * 1.6 + u * 0.7, sa * 1.6 + u * 3, 8, 2);
      const cw = chipW(a, i);
      if (cw > 0.002 && i >= rimTop - 2) {
        sc3(c, [0.27, 0.13, 0.075]);
        c[4] = 0.2;
        return;
      }
      if (i >= inS) {
        sc3(c, cmix(cmix(base, C.soil, 0.15 + 0.4 * age * n1), C.salt, 0.3 * age * ss(0.6, 0.95, u) * n2), 0.92);
        c[3] = mix(0.6, 0.95, u);
        c[6] = wet * 0.6;
        return;
      }
      let k = base;
      const band = Math.exp(-((u - saltY) ** 2) / 0.02) + 0.6 * ss(0.1, 0, Math.abs(y - lip));
      k = cmix(k, C.salt, ss(0.5, 0.74, n2 + 0.14 * band) * age * 0.5);
      if (opt.lime) {
        const lm = opt.lime,
          ed = (lip / H) * (0.2 + 0.8 * lm) + (n1 - 0.5) * 0.6,
          n3 = noise(ca * 3 + u * 2 + sd, sa * 3 + u * 4, 7);
        k = cmix(
          k,
          ck(C.salt, 0.95 + 0.25 * n3),
          ss(ed + 0.1, ed - 0.12, u) * Math.min(1, lm * 1.3) * mix(0.25, 0.9, ss(0.35, 0.65, n2 + (n3 - 0.5) * 0.3)),
        );
      }
      k = cmix(k, C.damp, 0.4 * age * ss(0.5, 0.3, n1));
      k = cmix(k, opt.damp ? C.algae : C.damp, ss(0.45, 0, u + (n1 - 0.5) * 0.4) * age * (opt.damp ? 0.85 : 0.65));
      if (opt.wired)
        k = cmix(k, [0.17, 0.08, 0.04], 0.5 * ss(0.05, 0, Math.min(Math.abs(u - 0.72), Math.abs(u - 0.35))));
      sc3(c, k, (0.92 + 0.16 * n1) * (0.96 + 0.06 * (i % 2)));
      if (i === lipI) {
        c[8] = 0.6;
        c[3] = 0.8;
        c[5] += 0.25 * age;
      }
      c[6] = wet * clamp(0.4 + (n1 - 0.5) * 1.5 + ss(0.3, 0.9, u) * 0.4, 0, 1);
      if (opt.damp) c[5] += 0.3 * ss(0.4, 0, u);
    },
  });
  if (sy) {
    const sm = o.s('soil', C.soil, [0, opt.damp ? 0.25 : 0.03, wet * 0.7, rng()], 1, 0),
      r = S.inner(sy) + 0.001,
      pr = [[r, sy - 0.004]];
    const nr = q > 0.5 ? 4 : 2;
    for (let i = 1; i <= nr; i++) pr.push([r * (1 - i / nr), sy + 0.006 * Math.sin((i / nr) * 1.6)]);
    lathe(sm, pr, Math.min(seg, q > 0.5 ? 16 : 10), {
      crease: -1,
      dy: (a, qq, y, i) =>
        i && qq > 0
          ? ((0.012 * R) / 0.08) * 0.6 * (noise(Math.cos(a) * qq * 60 + sd, Math.sin(a) * qq * 60, 4) - 0.5)
          : 0,
      col: (qq, y, a, i, c) => {
        sc3(c, C.soil, 1 + 0.5 * noise(a * 3 + sd, qq * 50, 2));
        c[3] = i ? 1 : 0.65;
      },
    });
    for (let i = 0; i < (q > 0.5 ? 7 : 0); i++) {
      const [dx, dz] = rng.inDisc();
      clod(sm, [dx * r * 0.75, sy + 0.004, dz * r * 0.75], rng.range(0.003, 0.007), i, 0.6, 5);
    }
    if (opt.socket || opt.sockR) o.socket([0, sy, 0], opt.sockR || r * 0.9);
  }
  if (opt.wired) {
    const at = (a, y, e = 0.0022) => {
      const r = S.outer(y) * (1 + ov * Math.cos(2 * a + ph)) + e;
      return [Math.cos(a) * r, y, -Math.sin(a) * r];
    };
    const wm = o.s('metal', [0.1, 0.085, 0.075], [0.7, 0, 0, rng()]),
      tw = crackA + 0.9;
    for (const u of [0.74, 0.36]) {
      const y = H * u,
        pts = [];
      for (let i = 0; i <= 28; i++) {
        const a = tw + (i / 28) * TAU;
        pts.push(
          at(
            a,
            y - 0.012 * Math.sin((i / 28) * Math.PI) + 0.004 * Math.sin(i * 0.7 + u * 9) * Math.sin((i / 28) * Math.PI),
          ),
        );
      }
      pts[28] = at(tw, y + 0.004);
      tube(wm, pts, 0.0022, 4);
      const r0 = at(tw, y + 0.002),
        out = [Math.cos(tw), 0, -Math.sin(tw)],
        tng = [-out[2], 0, out[0]];
      for (const s of [0, 3.14]) {
        const sp = [];
        for (let i = 0; i <= 16; i++) {
          const t = i / 16,
            a = t * 14 + s;
          sp.push(
            madd(
              madd(madd(r0, out, 0.004 + 0.012 * Math.sin(t * 2.4)), tng, 0.03 * t * t + Math.cos(a) * 0.002),
              [0, 1, 0],
              Math.sin(a) * 0.002 + 0.01 * t,
            ),
          );
        }
        tube(wm, sp, 0.0018, 3);
      }
    }
    for (const a of [tw + 1.9, tw + 4.1]) {
      const ph = ((((a - tw) % TAU) + TAU) % TAU) / TAU;
      tube(
        wm,
        Array.from({ length: 7 }, (_, i) =>
          at(a + (0.3 * i) / 6, mix(0.74, 0.36, i / 6) * H - 0.012 * Math.sin(ph * Math.PI), 0.003),
        ),
        0.002,
        3,
      );
    }
    const km = o.s('matte', [0.03, 0.018, 0.012], [0, 0, 0, 0.5], 0.5),
      N = 22;
    surf(
      km,
      1,
      N,
      (u, v) => {
        const y = mix(H * 0.12, lip, v),
          a = crack(y) + ((u - 0.5) * (0.0015 + 0.004 * v)) / R;
        return at(a, y, 0.0008);
      },
      {},
    );
  }
  return S;
}
export function potStack(o, S, n, rng, opt = {}) {
  const dy = nestDy(S, S) + 0.002,
    lean = rng() * TAU;
  let x = 0,
    z = 0,
    y = 0;
  for (let i = 0; i < n; i++) {
    const last = i === n - 1;
    pot(o.R(x, y, z, rng() * TAU), S, rng, {
      q: 0.4,
      age: opt.age ?? rng.range(0.3, 1),
      damp: opt.damp,
      seg: opt.seg,
      chips: last ? 1 : rng() < 0.3 ? 1 : 0,
      covered: !last,
      from: i ? Math.max(0.01, S.H - dy - 0.02) : 0,
      soil: last ? opt.soil : 0,
    });
    if (!last) y += dy;
    const a = lean + rng.range(-0.6, 0.6);
    x += Math.cos(a) * 0.0008;
    z += Math.sin(a) * 0.0008;
  }
  return y + S.H;
}
export function saucer(o, R, rng) {
  const H = R * 0.28,
    m = o.s('clay', ck(rng.pick(CLAYS), 0.9), [0.02, 0.2, 0.4, rng()]);
  lathe(
    m,
    [
      [0, 0],
      [R * 0.75, 0],
      [R * 0.8, 0.004],
      [R, H - 0.004],
      [R * 0.98, H],
      [R * 0.93, H - 0.002],
      [R * 0.76, 0.009],
      [0, 0.008],
    ],
    24,
    {
      crease: 0.5,
      col: (r, y, a, i, c) => {
        if (i > 4) sc3(c, cmix(C.clay, C.salt, 0.3), 0.8);
      },
    },
  );
  return 0.008;
}
export function handle(o, rng, L = 0.13, R = 0.017, { seg = 10, ferrule = 'brass', knob = 1 } = {}) {
  const f = L * 0.17,
    fm = o.s(ferrule, ferrule === 'brass' ? C.brass : [0.3, 0.3, 0.3], [0.2, 0, 0, rng()], 1, 0.6);
  lathe(
    fm,
    [
      [0, 0],
      [R * 0.62, 0, 1],
      [R * 0.68, 0.002],
      [R * 0.74, f * 0.8],
      [R * 0.79, f * 0.86],
      [R * 0.79, f],
      [R * 0.72, f],
    ],
    seg,
    { col: ferrule === 'brass' ? brassCol(rng() * 9, 0.85, 0.6) : undefined },
  );
  const col = ck(C.ash, rng.range(0.8, 1.1)),
    w = o.s('wood', col, [0.3, 0, 0, rng()]),
    g = (t, r) => [r * R, mix(f, L, t)];
  const pr = [
    g(0, 0.73),
    g(0.2, 0.8),
    g(0.23, 0.74),
    g(0.26, 0.82),
    g(0.45, 0.93),
    g(0.68, 1.04 * knob),
    g(0.8, 1.02 * knob),
    g(0.84, 0.95 * knob),
    g(0.88, 0.98 * knob),
    g(0.95, 0.8),
    g(1, 0),
  ];
  lathe(w, pr, seg, {
    uvr: R,
    crease: 0.6,
    col: (r, y, a, i, c) => {
      const t = y / L;
      sc3(
        c,
        cmix([0.08, 0.052, 0.033], col, ss(0.15, 0.65, t) * (0.8 + 0.2 * Math.cos(a))),
        0.9 + 0.2 * noise(a * 2, t * 3, 3),
      );
      c[4] = 0.2 + 0.6 * ss(0.3, 0.7, t);
    },
  });
}
const steelCol = (sd) => (u, v, p, c) => {
  const n = noise(u * 5 + sd, v * 4, 9),
    edge = ss(0.6, 1, Math.max(Math.abs(v * 2 - 1), u * 1.06));
  sc3(c, cmix(cmix([0.09, 0.085, 0.08], [0.14, 0.08, 0.05], 0.8 * n * (1 - u * 0.6)), [0.22, 0.22, 0.22], edge * 0.7));
  c[4] = (1 - edge) * 0.5;
};
export function trowel(rng, { scoop = false, narrow = false } = {}) {
  return mk((o) => {
    const L = (scoop ? 0.17 : narrow ? 0.17 : 0.16) * rng.range(0.9, 1.08),
      W = (scoop ? 0.043 : narrow ? 0.027 : 0.04) * rng.range(0.9, 1.08),
      asym = rng.range(0.06, 0.16) * rng.sign(),
      hy = 0.026,
      st = o.s('metal', C.steel, [0.2, 0, 0, rng()]);
    const bl = (u, v) => {
      const s = v * 2 - 1,
        w =
          0.002 +
          W *
            (1 - asym * s * ss(0.3, 0.9, u)) *
            (scoop
              ? ss(-0.1, 0.3, u) * Math.sqrt(Math.max(0, 1 - Math.max(0, (u - 0.55) / 0.45) ** 2))
              : ss(-0.05, 0.3, u) * Math.pow(1 - Math.pow(Math.max(0, u - 0.15) / 0.85, 1.7), 0.7));
      return [
        u * L,
        0.014 * (1 - u) ** 3 +
          0.005 * u ** 3 +
          (scoop ? 0.026 : 0.02) * (1 - u * 0.85) * s * s * ss(0, 0.3, u) +
          0.004 * Math.sin(u * 3.1),
        s * w + asym * 0.05 * u * u,
      ];
    };
    sheet(st, 12, 8, bl, 0.002, { up: [0, 1, 0], su: L, sv: 0.08, col: steelCol(rng() * 9) });
    st.col = [0.15, 0.14, 0.14];
    tube(
      st,
      spline(
        [
          [0.035, 0.011, 0],
          [0.004, 0.017, 0],
          [-0.014, hy - 0.004, 0],
          [-0.028, hy, 0],
          [-0.045, hy, 0],
        ],
        0.007,
      ),
      0.005,
      8,
      { tip: 2 },
    );
    handle(o.R(-0.04, hy, 0, 0, 0, Math.PI / 2), rng, 0.135, 0.017);
  });
}
export function fork(rng) {
  return mk((o) => {
    const st = o.s('metal', [0.1, 0.09, 0.085], [0.4, 0, 0, rng()]);
    rod(
      st,
      [0.0, 0, 0],
      [-0.04, 0, 0],
      [
        [0.006, 0],
        [0.007, 0.04],
      ],
      8,
    );
    tube(
      st,
      spline(
        [
          [0.02, 0, -0.036],
          [0.0, 0, -0.026],
          [-0.006, 0, 0],
          [0.0, 0, 0.026],
          [0.02, 0, 0.036],
        ],
        0.008,
      ),
      0.0055,
      6,
      { tip: 2, flat: 0.7, hint: [0, 1, 0] },
    );
    for (const z of [-0.034, 0, 0.034])
      tube(
        st,
        spline(
          [
            [0.0, 0, z * 0.8],
            [0.03, -0.002, z],
            [0.09, -0.01, z],
            [0.135, -0.03, z * 0.98],
          ],
          0.02,
        ),
        (t) => 0.0055 * (1 - t * 0.75),
        4,
        { hint: [0, 0, 1], flat: 0.6 },
      );
    handle(o.R(-0.035, 0, 0, 0, 0, Math.PI / 2), rng, 0.13, 0.017, { ferrule: 'metal' });
  });
}
export function dibber(rng) {
  return mk((o) => {
    const w = o.s('wood', C.ash, [0.2, 0, 0, rng()]);
    rod(
      w,
      [0.16, 0, 0],
      [0, 0, 0],
      [
        [0.004, 0],
        [0.011, 0.025],
        [0.016, 0.07],
        [0.018, 0.16],
        [0.019, 0.2],
        [0.019, 0.21],
      ],
      10,
      {
        uvr: 0.017,
        col: (r, y, a, i, c) => sc3(c, cmix(C.soil, C.ash, ss(0.05, 0.17, y)), 0.95 + 0.1 * noise(a, y * 20)),
      },
    );
    rod(
      o.get('metal'),
      [0.163, 0, 0],
      [0, 0, 0],
      [
        [0, 0],
        [0.006, 0.004],
        [0.0135, 0.03],
        [0.0165, 0.06],
        [0.016, 0.062],
      ],
      10,
      { col: (r, y, a, i, c) => sc3(c, cmix([0.3, 0.3, 0.3], [0.13, 0.1, 0.08], y / 0.06)) },
    );
    o.s('wood', ck(C.ash, 0.9), [0.6, 0, 0, rng()]);
    rod(
      w,
      [-0.05, 0, -0.065],
      [-0.05, 0, 0.065],
      [
        [0, 0],
        [0.012, 0.003],
        [0.016, 0.012],
        [0.017, 0.04],
        [0.019, 0.065],
        [0.017, 0.09],
        [0.016, 0.118],
        [0.012, 0.127],
        [0, 0.13],
      ],
      10,
      { uvr: 0.017 },
    );
  });
}
export function secateurs(rng, { open = 0.1, col = [0.11, 0.03, 0.022] } = {}) {
  return mk((o) => {
    const arm = (s) => o.R(0, 0, 0, s * open);
    const prof = [
      [-0.16, 0.018],
      [-0.125, 0.028],
      [-0.08, 0.03],
      [-0.03, 0.018],
      [0, 0],
    ];
    for (const s of [-1, 1]) {
      const a = arm(s),
        y = s * 0.004;
      const jaw =
        s > 0
          ? [
              [-0.03, -0.012],
              [-0.012, -0.014],
              [0.03, -0.012],
              [0.062, -0.03],
              [0.058, -0.012, 0.02],
              [0.035, 0.006, 0.02],
              [0, 0.014],
              [-0.03, 0.006],
            ]
          : [
              [-0.03, 0.012],
              [-0.03, -0.006],
              [0.0, -0.013],
              [0.04, -0.03, 0.02],
              [0.058, -0.036, 0.003],
              [0.03, -0.012, 0.02],
              [0.008, 0.01],
              [-0.01, 0.016],
            ];
      a.s('metal', s > 0 ? [0.32, 0.32, 0.32] : [0.12, 0.12, 0.12], [0.25, 0, 0, rng()]);
      plate(
        a.R(0, s * 0.002, 0, 0, Math.PI / 2).get('metal'),
        fillet(
          jaw.map(([x, z, r = 0.006]) => [x, z * 1, r]),
          0.006,
          2,
        ),
        s > 0 ? 0.0028 : 0.0045,
        0.001,
      );
      const pts = spline(prof.map(([x, z]) => [x, y, z * s]).reverse(), 0.016).slice(1);
      strap(a.get('metal'), pts.slice(0, 4), 0.006, 0.012, [0, 1, 0]);
      const hm = a.s('glossy', col, [0.25, 0, 0, rng()], 1, 0.5);
      tube(hm, pts.slice(3), (t) => 0.0115 * (0.85 + 0.3 * Math.sin(t * 2.6)), 8, {
        tip: 1,
        cap: true,
        hint: [0, 0, 1],
        flat: 0.72,
        col: (t, d, p, c) =>
          sc3(c, cmix(col, [0.06, 0.05, 0.045], 0.5 * ss(0.55, 0.9, noise(t * 6 + s, d[0] + d[1], 3)))),
      });
    }
    const bm = o.s('metal', [0.3, 0.3, 0.3], [0.3, 0, 0, 0.4]);
    hexNut(bm, [0, 0.003, 0], [0, 1, 0], 0.008, 0.006);
    dome(bm, [0, -0.004, 0], [0, -1, 0], 0.008, 0.003, 8);
    const A = X.apply(arm(1).xf, [-0.075, 0, 0.026]),
      B = X.apply(arm(-1).xf, [-0.075, 0, -0.026]),
      sp = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24,
        r = 0.003 + 0.005 * Math.sin(t * Math.PI);
      sp.push(madd(madd(mix3(A, B, t), [1, 0, 0], Math.cos(t * 28) * r), [0, 1, 0], Math.sin(t * 28) * r));
    }
    tube(o.s('metal', [0.15, 0.14, 0.13], [0.5, 0, 0, 0.2]), sp, 0.0013, 3);
  });
}
export function stroke(m, pts, w, z = 0.0005, fade) {
  const n = pts.length,
    b = m.n,
    base = m.col,
    cc = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const p = pts[Math.max(0, i - 1)],
      q = pts[Math.min(n - 1, i + 1)],
      dx = q[0] - p[0],
      dy = q[1] - p[1],
      l = Math.hypot(dx, dy) || 1,
      t = i / (n - 1),
      h = (typeof w === 'function' ? w(t) : w) / 2 / l;
    if (fade) {
      fade(t, cc, pts[i]);
      m.col = cc;
    }
    m.v(pts[i][0] + dy * h, pts[i][1] - dx * h, z, 0, 0, 1, 0, t);
    m.v(pts[i][0] - dy * h, pts[i][1] + dx * h, z, 0, 0, 1, 1, t);
    if (i) {
      const a = b + i * 2 - 2;
      m.quad(a, a + 2, a + 3, a + 1);
    }
  }
  m.col = base;
}
export function write(o, rng, length, x, y, h, { col = C.ink, bg = null, z = 0, w = 0.2, k = 3 } = {}) {
  const m = o.s('matte', col, [0, 0, 0, rng()], 1, 0),
    end = x + length,
    drift = rng.range(-1, 0.6) * h,
    x0 = x;
  while (x < end - h) {
    const pitch = h * rng.range(0.5, 0.75),
      nc = Math.max(1, Math.min(Math.floor((end - x) / pitch), rng.int(2, 5))),
      pts = [],
      lean = rng.range(0.2, 0.55),
      s = rng.range(0.55, 1);
    let cx = x;
    for (let j = 0; j < nc; j++) {
      const a = h * (rng() < 0.2 ? rng.range(1.1, 1.5) : rng.range(0.35, 0.75)),
        d = pitch * rng.range(0.8, 1.25),
        dn = rng() < 0.1 ? -0.7 : 0.0;
      const P = (t, e) => {
        const yy = e * a;
        pts.push([cx + t * d + yy * lean, y + yy + (drift * (cx - x0)) / length]);
      };
      if (!j) P(0, 0);
      if (k > 2) {
        const o_ = rng.range(0.3, 0.7);
        P(o_, rng.range(0.5, 1) + dn);
        P(o_ + rng.range(-0.25, 0.1), 0.4 + dn * 0.5);
        P(o_ + 0.2, rng() * 0.2);
        P(1, rng.range(0, 0.35));
      } else {
        P(0.5, 1 + dn);
        P(1, 0);
      }
      cx += d;
    }
    const tone = bg ? cmix(bg, col, s) : ck(col, 0.8 + 0.5 * s);
    stroke(
      m,
      pts,
      (t) => h * w * (0.5 + 0.7 * Math.sin(Math.PI * t)),
      z + 0.0006,
      (t, c) => sc3(c, bg ? cmix(tone, bg, 0.5 * t) : tone),
    );
    x = cx + h * rng.range(0.7, 1.5);
  }
}
export function label(o, rng, { h = 0.3, kind = 'iron', bury = 0.05 } = {}) {
  const pencil = [0.075, 0.07, 0.065];
  if (kind === 'tally') {
    const w = 0.026,
      t = 0.004,
      tone = ck([0.25, 0.22, 0.17], rng.range(0.8, 1.1));
    plate(
      o.s('matte', tone, [0.1, 0, 0, rng()]),
      fillet(
        [
          [0, -bury, 0.002],
          [w / 2, 0.03],
          [w / 2, h],
          [-w / 2, h],
          [-w / 2, 0.03],
        ],
        0.006,
        1,
      ),
      t,
      0.001,
      { col: (x, y, z, c) => sc3(c, cmix([0.1, 0.08, 0.055], tone, ss(0.0, 0.05, y))) },
    );
    write(o.R(0, 0, 0, 0, 0, Math.PI / 2), rng, h * 0.5, h * 0.4, -0.003, 0.009, {
      z: t / 2,
      col: pencil,
      bg: tone,
      w: 0.22,
      k: 2,
    });
    return;
  }
  if (kind === 'iron') {
    const im = o.s('iron', C.iron, [0.4, 0.1, 0, rng()]);
    rod(
      im,
      [0, -bury, 0],
      [0, h, 0],
      [
        [0.005, 0],
        [0.005, h + bury],
      ],
      6,
    );
    const t = o.R(0, h + 0.01, 0.008, 0, -0.6, rng.range(-0.08, 0.08)),
      pw = 0.13,
      ph = 0.066,
      tone = rng() < 0.6 ? [0.3, 0.28, 0.23] : [0.25, 0.25, 0.24];
    const notched = (w, hh, c) => {
      const P = [];
      [
        [1, -1, Math.PI],
        [1, 1, -Math.PI / 2],
        [-1, 1, 0],
        [-1, -1, Math.PI / 2],
      ].forEach(([sx, sy, a0]) => {
        for (let i = 0; i <= 3; i++) {
          const a = a0 - ((i / 3) * Math.PI) / 2;
          P.push([(sx * w) / 2 + Math.cos(a) * c, (sy * hh) / 2 + Math.sin(a) * c]);
        }
      });
      return P;
    };
    plate(t.s('iron', C.iron, [0.4, 0, 0, 0.3]), notched(pw, ph, 0.012), 0.004, 0.0012);
    plate(
      t.T(0, 0, 0.0025).s('matte', tone, [0.3, 0.05, 0, rng()]),
      notched(pw - 0.01, ph - 0.01, 0.01),
      0.0015,
      0.0005,
      { one: true, col: (x, y, z, c) => sc3(c, cmix(tone, [0.12, 0.1, 0.07], 0.5 * ss(0, -0.03, y))) },
    );
    write(t, rng, 0.085, -0.045, 0.004, 0.012, { z: 0.0034, col: pencil, bg: tone, k: 2 });
    write(t, rng, 0.05, -0.04, -0.015, 0.009, { z: 0.0034, col: cmix(pencil, tone, 0.3), bg: tone, k: 2 });
    return;
  }
  const w = 0.05,
    t = 0.012,
    m = o.s('wood', C.wood, [0.1, 0.1, 0, rng()]);
  timber(m, [0, -bury, 0], [0, h, 0], w, t, {
    up: [0, 0, 1],
    bev: 0.003,
    n: 4,
    col: woodCol(rng, C.wood, { dirt: (p) => ss(0.1, 0, p[1]) }),
  });
  const pm = o.s('matte', [0.28, 0.26, 0.22], [0.5, 0, 0, rng()]);
  surf(pm, 2, 3, (u, v) => [mix(-w / 2 + 0.004, w / 2 - 0.004, u), mix(h - 0.13, h - 0.008, v), t / 2 + 0.0004], {
    col: (u, v, p, c) => sc3(c, cmix([0.18, 0.16, 0.13], [0.28, 0.26, 0.22], ss(0, 0.5, v))),
  });
  write(o.R(0, 0, 0, 0, 0, Math.PI / 2), rng, 0.09, h - 0.11, -0.004, 0.013, {
    z: t / 2 + 0.0005,
    col: pencil,
    bg: [0.25, 0.23, 0.2],
    k: 2,
  });
}
export function rota(o, rng, { W = 0.44, H = 0.29 } = {}) {
  const f = 0.03,
    t = 0.022;
  for (const s of [-1, 1])
    for (const v of [0, 1]) {
      const m = o.s('wood', C.wood, [0.05, 0, 0, rng()], 1, 0.1),
        x = W / 2 - f / 2,
        y = H / 2 - f / 2;
      timber(
        m,
        v ? [s * x, -H / 2, t / 2] : [-W / 2 + f, s * y, t / 2],
        v ? [s * x, H / 2, t / 2] : [W / 2 - f, s * y, t / 2],
        f,
        t,
        { up: [0, 0, 1], n: 2, bev: 0.005, col: woodCol(rng, [0.085, 0.042, 0.02], { grey: 0 }), cap: !!v },
      );
    }
  const iw = W / 2 - f,
    ih = H / 2 - f,
    z = 0.014,
    slate = [0.03, 0.032, 0.036];
  surf(
    o.s('matte', slate, [0.4, 0, 0, 0.3], 1, 0),
    4,
    3,
    (u, v) => [mix(-iw, iw, u), mix(-ih, ih, v), z, u * W, v * H],
    { col: (u, v, p, c) => sc3(c, slate, 1 + 0.8 * (1 - v) * u) },
  );
  const ch = o.s('matte', [0.3, 0.3, 0.28], [0, 0, 0, 0.5], 1, 0);
  const ln = (x0, y0, x1, y1, w = 0.0065, k = 1) => {
    const q = rng.range(-0.003, 0.003);
    stroke(
      ch,
      [0, 0.5, 1].map((e) => [mix(x0, x1, e), mix(y0, y1, e) + q * Math.sin(e * 3.14)]),
      (e) => w * (1.1 - 0.3 * e),
      z + 0.0008,
      (e, c) => sc3(c, [0.3, 0.3, 0.28], k * (1 - 0.3 * e)),
    );
  };
  const X0 = -iw + 0.03,
    rh = (2 * ih - 0.02) / 3;
  [11, 7, 2].forEach((n, r) => {
    const yc = ih - 0.01 - rh * (r + 0.5),
      hh = rh * 0.3;
    if (r < 2) ln(X0 - 0.01, yc - rh / 2, iw - 0.03, yc - rh / 2 + 0.006, 0.004, 0.6);
    ln(X0, yc + 0.004, X0 + 0.05 - r * 0.008, yc + 0.006, 0.007, 0.8);
    for (let i = 0; i < n; i++) {
      const g = X0 + 0.085 + Math.floor(i / 5) * 0.085,
        j = i % 5,
        x = g + j * 0.015;
      if (j === 4) ln(g - 0.01, yc - hh * 0.8, g + 0.057, yc + hh * 0.85, 0.006, 0.95);
      else
        ln(
          x + rng.range(0, 0.006),
          yc + hh + rng.range(-0.005, 0.004),
          x,
          yc - hh + rng.range(-0.004, 0.003),
          0.0065,
          rng.range(0.75, 1),
        );
    }
  });
}
export function can(rng, { paint = [0.04, 0.08, 0.062] } = {}) {
  return mk((o) => {
    const RUST = [0.042, 0.029, 0.021],
      sd = rng() * 30,
      RX = 0.135,
      RZ = 0.1,
      H = 0.235;
    const pc = (p, c, n = [0, 0, 0]) => {
      const q = fbm(p[0] * 6 + sd + p[2] * 4, p[1] * 6 + p[2] * 5, 12, 2),
        low = ss(0.035, 0.01, p[1] + (q - 0.5) * 0.02);
      let k = ck(paint, 0.88 + 0.24 * q);
      k = cmix(k, RUST, 0.65 * low);
      sc3(c, k);
      c[4] = 0;
      c[6] = 0.3 * ss(0.12, 0.02, p[1]);
    };
    const LAP = 4.15,
      tint = (w, c) => {
        for (let k = 0; k < 3; k++) c[k] = mix(c[k], RUST[k], w);
      };
    const lcol = (r, y, a, i, c) => pc([Math.cos(a) * r * 1.35, y, -Math.sin(a) * r], c);
    const body = o.at(X.identity());
    body.s('iron', paint, [0, 0, 0, rng()], 1, 0);
    const rr = (y) => RZ * (1 - (0.04 * y) / H),
      prof = [
        [0, 0.01],
        [RZ - 0.008, 0.01],
        [RZ - 0.005, 0, 1],
        [RZ + 0.003, 0, 1],
        [RZ + 0.005, 0.004],
        [RZ + 0.005, 0.014],
        [rr(0.019), 0.019],
      ];
    const bead = (y) => prof.push([rr(y - 0.009), y - 0.009], [rr(y) + 0.0038, y], [rr(y + 0.009), y + 0.009]);
    prof.push([rr(0.034), 0.034]);
    bead(0.06);
    prof.push([rr(0.095), 0.095], [rr(0.12), 0.12], [rr(0.145), 0.145]);
    bead(0.178);
    const rt = rr(H);
    prof.push([rt, H - 0.008], [rt + 0.005, H - 0.003], [rt + 0.0045, H + 0.003], [rt, H + 0.006]);
    const iin = prof.length;
    prof.push([rt - 0.004, H + 0.001], [rr(0.16) - 0.004, 0.16]);
    const bo = { sx: RX / RZ, sz: 1, crease: 0.55, uvr: 0.12 };
    lathe(o.get('iron'), prof, 30, {
      ...bo,
      bump: (a, r, y) => -0.006 * Math.exp(-(angD(a, 4.9) ** 2 / 0.06) - (y - 0.12) ** 2 / 0.001),
      col: (r, y, a, i, c) => {
        if (i >= iin) {
          sc3(c, RUST, 1);
          c[3] = 0.5;
          c[6] = 1;
          c[8] = 0.6;
        } else {
          lcol(r, y, a, i, c);
          const seam = Math.max(0, 1 - Math.min(Math.abs(y - 0.06), Math.abs(y - 0.178), Math.abs(y - H)) / 0.012),
            lap = ss(0.4, 0, angD(a, LAP)) * ss(0.1, 0.03, y);
          const w = Math.max(
            0.55 * seam * ss(0.35, 0.65, noise(Math.cos(a) * 1.5 + sd, Math.sin(a) * 1.5 + y * 9, 4)),
            0.6 * lap,
          );
          tint(w, c);
        }
      },
    });
    lathe(
      o.s('glossy', [0.02, 0.03, 0.03], [0, 0, 1, 0.2], 0.6, 0),
      [
        [rr(0.17) - 0.003, 0.17],
        [0, 0.17],
      ],
      24,
      bo,
    );
    const bm = o.get('iron');
    const hood = (u, v) => {
      const a = mix(-1.5, 1.5, u),
        z = Math.sin(a) * (rt - 0.003),
        xo = (rt - 0.003) * 1.35 * Math.cos(a),
        xi = 0.0 - 0.01 * u * 0 + 0.005;
      return [mix(xi, xo, v), H + 0.0 + 0.018 * Math.cos(a) * (1 - v * v), z];
    };
    sheet(bm, 16, 4, hood, 0.0025, { up: [0, 1, 0], su: 0.3, sv: 0.1, col: (u, v, p, c) => pc(p, c) });
    tube(
      bm,
      Array.from({ length: 9 }, (_, i) => hood(i / 8, 0)),
      0.004,
      5,
    );
    const s0 = [0.1, 0.04, 0],
      s1 = [0.5, 0.33, 0],
      sd_ = norm(sub(s1, s0)),
      SL = len(sub(s1, s0)),
      sr = (t) => mix(0.03, 0.0135, Math.pow(t / SL, 0.55));
    const im = o.get('iron');
    im.col = paint;
    rod(
      im,
      s0,
      s1,
      [
        [0.04, 0],
        [0.038, 0.03],
        [sr(0.07) + 0.003, 0.065],
        [sr(0.12), 0.12],
        [sr(0.25), 0.25],
        [sr(0.38), 0.38],
        [0.0135, SL],
      ],
      14,
      {
        col: (r, y, a, i, c) => {
          pc([y, 0.1 + y * 0.4, a * 0.03], c);
          if (i < 2) {
            c[8] = 0.5;
            tint(0.5, c);
          }
        },
      },
    );
    const tc = (t, k, p, n, c) => pc(p, c, n);
    const hp = spline(
      [
        [-RX + 0.006, 0.075, 0],
        [-RX - 0.035, 0.075, 0],
        [-RX - 0.07, 0.11, 0],
        [-RX - 0.075, 0.17, 0],
        [-RX - 0.05, 0.25, 0],
        [-0.13, 0.325, 0],
        [-0.06, 0.355, 0],
        [0.01, 0.345, 0],
        [0.06, 0.3, 0],
        [0.07, H + 0.01, 0],
      ],
      0.014,
    );
    strap(im, hp, 0.03, 0.008, [0, 0, 1], {
      sec: rrect(0.03, 0.008, 0.0035, 1, 1),
      col: (t, k, p, n, c) => {
        pc(p, c, n);
        const h = 0.6 * (Math.exp(-((t - 0.72) ** 2) / 0.006) + Math.exp(-((t - 0.25) ** 2) / 0.004));
        c[0] += 0.03 * h;
        c[1] += 0.03 * h;
        c[2] += 0.025 * h;
      },
    });
    for (const [x, y, d] of [
      [-RX + 0.007, 0.075, [-1, 0, 0]],
      [-rr(0.2) * 1.35 + 0.005, 0.2, [-1, 0, 0]],
    ]) {
      rod(
        im,
        [x, y, 0],
        add([x, y, 0], d),
        [
          [0.024, 0],
          [0.022, 0.007],
          [0, 0.008],
        ],
        10,
        { sz: 1 },
      );
    }
    strap(
      im,
      [
        [-RX + 0.005, 0.2, 0],
        [-RX - 0.068, 0.205, 0],
      ],
      0.022,
      0.005,
      [0, 0, 1],
      { col: tc },
    );
    const st_ = SL * 0.47,
      sp = madd(s0, sd_, st_);
    rod(im, [RX - 0.012, H - 0.012, 0], sp, 0.0055, 6, { open: true });
    rod(
      im,
      madd(sp, sd_, -0.012),
      s1,
      [
        [sr(st_), 0],
        [sr(st_) + 0.003, 0.003],
        [sr(st_) + 0.002, 0.021],
        [sr(st_), 0.024],
      ],
      14,
    );
    const fr = o.at(X.alignY(sd_, madd(s1, sd_, -0.015))),
      GOLD = [0.58, 0.34, 0.075],
      rm = fr.s('brass', GOLD, [0.8, 0, 0, rng()], 1, 0);
    lathe(
      rm,
      [
        [0.0135, 0],
        [0.018, 0.003],
        [0.018, 0.022],
        [0.016, 0.025],
        [0.02, 0.03],
        [0.032, 0.045],
        [0.047, 0.064],
        [0.052, 0.066],
        [0.052, 0.073],
        [0.048, 0.076],
        [0.035, 0.083],
        [0.018, 0.088],
        [0, 0.09],
      ],
      24,
      {
        col: (r, y, a, i, c) =>
          sc3(
            c,
            cmix(
              GOLD,
              [0.24, 0.11, 0.02],
              i < 5 ? 0.35 : 0.25 * ss(0.45, 0.7, noise(Math.cos(a) + sd, Math.sin(a) + y * 30, 8)),
            ),
          ),
        crease: 0.6,
      },
    );
    const hm = fr.s('matte', [0.015, 0.013, 0.01], [0, 0, 0, 0], 0.4, 0),
      fy = (q) =>
        q < 0.018
          ? mix(0.09, 0.088, q / 0.018)
          : q < 0.035
            ? mix(0.088, 0.083, (q - 0.018) / 0.017)
            : mix(0.083, 0.076, (q - 0.035) / 0.013);
    for (const [q, k] of [
      [0, 1],
      [0.012, 7],
      [0.024, 13],
      [0.037, 19],
    ])
      for (let i = 0; i < k; i++) {
        const a = (i / k) * TAU,
          cx = Math.cos(a) * q,
          cz = Math.sin(a) * q,
          nn = norm([cx * 9, 1, cz * 9]),
          e1 = norm(cross(nn, [0.3, 0, 1])),
          e2 = cross(nn, e1),
          b = hm.n,
          c0 = [cx, fy(q) + 0.0006, cz];
        for (let j = 0; j < 4; j++)
          hm.vp(madd(madd(c0, e1, Math.cos(j * 1.5708) * 0.0023), e2, Math.sin(j * 1.5708) * 0.0023), nn, 0, 0);
        hm.quad(b, b + 1, b + 2, b + 3);
      }
    o.leak(madd(s1, sd_, 0.07), 0.15, 0.4, 'rose');
  });
}
export function mug(rng, { tea = true, rim = [0.03, 0.06, 0.16] } = {}) {
  return mk((o) => {
    const R = 0.042,
      H = 0.088,
      W = [0.42, 0.4, 0.35],
      sd = rng() * 20,
      chips = [
        [rng() * 6, 0.086, 0.2],
        [rng() * 6, 0.005, 0.15],
      ];
    const m = o.s('glossy', W, [0.05, 0, 0, rng()], 1, 0.4);
    lathe(
      m,
      [
        [0, 0.002],
        [R - 0.008, 0.0],
        [R - 0.003, 0.002],
        [R, 0.007],
        [R, 0.03],
        [R + 0.0005, 0.055],
        [R + 0.001, H - 0.004],
        [R + 0.0035, H - 0.001],
        [R + 0.002, H + 0.002],
        [R - 0.001, H + 0.001],
        [R - 0.002, H - 0.005],
        [R - 0.003, 0.066],
        ...(tea
          ? []
          : [
              [R - 0.004, 0.008],
              [0, 0.005],
            ]),
      ],
      32,
      {
        crease: 0.5,
        col: (r, y, a, i, c) => {
          if (i >= 7 && i <= 9) return sc3(c, rim);
          for (const [ca, cy, cw] of chips)
            if (angD(a, ca) < cw && Math.abs(y - cy) < 0.012) {
              sc3(c, [0.03, 0.028, 0.03]);
              c[4] = 1;
              return;
            }
          sc3(c, cmix(W, [0.3, 0.22, 0.14], i > 9 ? 0.6 : 0.35 * ss(0.5, 0.9, noise(Math.cos(a) * 2 + sd, y * 30, 2))));
        },
      },
    );
    if (tea)
      lathe(
        o.s('glossy', [0.05, 0.022, 0.01], [0, 0, 1, 0.5], 0.8, 0),
        [
          [R - 0.002, 0.068],
          [0, 0.068],
        ],
        24,
      );
    tube(
      o.s('glossy', W, [0.2, 0, 0, 0.3]),
      spline(
        [
          [R - 0.003, 0.074, 0],
          [R + 0.022, 0.076, 0],
          [R + 0.032, 0.06, 0],
          [R + 0.03, 0.035, 0],
          [R + 0.018, 0.02, 0],
          [R - 0.003, 0.018, 0],
        ],
        0.007,
      ),
      (t) => 0.0075 + 0.003 * Math.abs(t - 0.5) ** 3 * 8,
      6,
      { hint: [0, 0, 1], flat: 0.55 },
    );
  });
}
export function sack(rng, { mode = 'open', R = 0.17, H = 0.3, fill = 0.8 } = {}) {
  return mk((o) => {
    const sd = rng() * 20,
      m = o.s('rope', C.sacking, [0.05, 0, 0, rng()], 1, 0.2),
      slump = mode === 'slump';
    const rad = (a, t) => {
      const f = Math.sin(a * 5 + sd + t * 3) * 0.5 + Math.sin(a * 8 - t * 5 + sd) * 0.3;
      return (
        R *
        (1 + 0.04 * Math.sin(Math.min(1, t * 1.5) * 3.14) - 0.06 * t + 0.07 * f * (0.3 + t * 1.3)) *
        (t < 0.08 ? mix(0.86, 1, t / 0.08) : 1)
      );
    };
    const shift = (t) => (slump ? [0.02 * t, -0.09 * t * t] : [0.01 * Math.sin(t * 2), 0]);
    const P = (a, t, e = 0) => {
      let r = rad(a, t) + e;
      if (slump) r *= mix(1, 0.3, ss(0.7, 1, t));
      const [dx, dz] = shift(t),
        sq = slump ? 0.75 : 0.9;
      return [
        dx + Math.cos(a) * r,
        t * H + (slump ? 0.02 * Math.sin(a * 2) * t : 0.022 * Math.sin(a * 2 + sd) * t),
        dz - Math.sin(a) * r * sq,
      ];
    };
    const colr = (u, v, p, c) => {
      const n = fbm(p[0] * 8 + sd, p[1] * 8 + p[2] * 6, 4, 2);
      sc3(c, cmix(C.sacking, C.soil, clamp(ss(0.1, 0, p[1]) * 0.6 + ss(0.55, 0.8, n) * 0.5, 0, 1)), 0.85 + 0.3 * n);
    };
    const end = slump ? 1 : fill;
    surf(m, 24, 8, (u, v) => [...P(u * TAU, v * end), u * TAU * R, v * H * end], {
      wrap: true,
      out: [0, H / 2, -0.02],
      col: colr,
      cavAO: 0.5,
    });
    if (slump) {
      surf(
        m,
        24,
        3,
        (u, v) => {
          const p = P(u * TAU, 1),
            [dx, dz] = shift(1);
          return [mix(p[0], dx, v), mix(p[1], H + 0.02, v) + 0.02 * v, mix(p[2], dz - 0.02 * v, v), u, v * 0.1];
        },
        { out: [0, 0, -0.05], col: colr },
      );
      const [dx, dz] = shift(1);
      tube(
        o.s('rope', C.twine),
        Array.from({ length: 17 }, (_, i) => P((i / 16) * TAU, 1, 0.004)),
        0.007,
        4,
        { closed: true },
      );
      return;
    }
    surf(
      m,
      24,
      6,
      (u, v) => {
        const a = u * TAU,
          b = mix(-2.6, 3.0, v);
        const p = P(a, end, 0.014 + 0.02 * Math.cos(b));
        return [p[0], p[1] + 0.022 * Math.sin(b) + 0.01, p[2], u, v * 0.12];
      },
      { wrap: true, col: colr, flip: false },
    );
    const sm = o.s('soil', C.soil, [0, 0, 0.15, rng()], 1, 0);
    surf(
      sm,
      24,
      4,
      (u, v) => {
        const a = u * TAU,
          e = P(a, end, 0.0),
          k = 1 - v,
          x = e[0] * k,
          z = e[2] * k;
        return [
          x,
          mix(e[1], H * end + 0.05, Math.sin(v * 1.57)) - 0.015 + 0.02 * (noise(x * 30 + sd, z * 30, 3) - 0.5) * k,
          z,
          x,
          z,
        ];
      },
      { up: [0, 1, 0], wrap: true, col: (u, v, p, c) => sc3(c, C.soil, 1 + 0.5 * noise(p[0] * 40, p[2] * 40)) },
    );
    return { top: H * end + 0.035 };
  });
}
