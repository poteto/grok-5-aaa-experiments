import {
  G,
  MAT,
  TAU,
  clamp,
  mix,
  rng,
  fbm,
  T,
  rad,
  rotY,
  cbox,
  lathe,
  ball,
  extrude,
  proto,
  wrapOnto,
  quad4,
  noise,
  ss,
} from './kit.js';
import { ShaftStones } from './shaft.js';
import { family, split } from './stone.js';
import { exposure, bay, append, sideProfile, seg } from './fittings.js';
import { LAYOUT as L, rockFloor } from '../../teams/geometry/share.js';

export const TW = (() => {
  const t = L.tower,
    [cx, cz] = t.c,
    deck = t.lampY - 3.5;
  const P = {
    cx,
    cz,
    base: t.base,
    lamp: t.lampY,
    deck,
    deckR: t.rTop + 0.85,
    mid: 35.2,
    neck: deck - 3.1,
    lr: t.lanternR,
    door: t.doorYaw,
    sill: L.terrace ? L.terrace.sill : t.base + 4.0,
  };
  P.foot = 9.5;
  const r0 = 11.3,
    r1 = t.rTop - 0.6,
    step = 0.5,
    hgt = P.neck - t.base;
  const curve = (y) => {
    const u = clamp((y - t.base) / hgt),
      hyp = (1 / (1 + 3.4 * u) - 1 / 4.4) / (1 - 1 / 4.4);
    return r1 + (r0 - step - r1) * (0.75 * hyp + 0.25 * (1 - u));
  };
  P.r = (y) =>
    y < t.base ? r0 + 1.4 * (1 - Math.exp(-(t.base - y) * 0.28)) : curve(y) + (y <= P.mid + 0.001 ? step : 0);
  P.r0 = r0;
  P.step = step;
  P.at = (a, r, y) => [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
  return P;
})();
const adiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const WINDWARD = Math.atan2(-L.wind[1], -L.wind[0]);

function surfFrame(a, r, y, slope, sx = 1, sy = 1) {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [s * sx, c * slope * sy, c, TW.cx + c * r, 0, sy, 0, y, -c * sx, s * slope * sy, s, TW.cz + s * r];
}

function damageAt(a, y) {
  const d = adiff(a, WINDWARD + 0.55) * 8,
    h = y - TW.base;
  const n = (fbm(Math.cos(a) * 3 + 4, y * 0.25, Math.sin(a) * 3, 3) - 0.5) * 1.1;
  return clamp(1.25 - Math.hypot(d / 10, (h - 3) / 10) + n);
}

const REPAIRS = [
  [2.6, 25.8, 29.4, 4.5, 3.2, 0],
  [1.75, 41.5, 45.0, 2.2, 3.4, 1],
  [-1.0, 27, 30.5, 3, 3.5, 1],
  [4.0, 39, 42, 2.5, 2, 0],
];
function repaired(a, y) {
  const k = Math.round(y * 1.2);
  for (const [c, y0, y1, l, r, kind] of REPAIRS) {
    if (y < y0 || y > y1) continue;
    const d = adiff(a, c) * TW.r(y),
      u = (y - y0) / (y1 - y0),
      sh = Math.sin(u * 3.14) * 0.6 + 0.4;
    if (d > -l * sh + ((k * 7) % 3) * 0.5 && d < r * sh - ((k * 5) % 3) * 0.6) return kind + 1;
  }
  return 0;
}

const backing = (g, rb, rt, y0, y1, a0 = 0, a1 = TAU) => {
  g.set(MAT.MORTAR, { cavity: 0.8, ao: 0.6, tint: [0.9, 0.88, 0.86] });
  lathe(
    g,
    [
      [rb - 0.06, y0],
      [rt - 0.06, y1],
    ],
    Math.max(2, Math.ceil(((a1 - a0) * rb) / 0.8)),
    { x: TW.cx, z: TW.cz, a0, a1 },
  );
};

function bond(R, len, avg) {
  if (len < avg * 1.3) return [len];
  const a = [];
  let s = 0;
  while (s < len - avg * 0.5) {
    const u = R();
    const v = u < 0.18 ? R.r(0.5, 0.7) : u > 0.85 ? R.r(1.25, 1.6) : R.r(0.8, 1.2);
    a.push(v * avg);
    s += v * avg;
  }
  return a.map((v) => (v / s) * len);
}

const hidden = (a, w, y1) => {
  a = ((a % TAU) + TAU) % TAU;
  const T = L.terrace,
    da = w / 24;
  if (T && a - da > T.a0 && a + da < T.a1 && y1 < T.y - 0.05) return true;
  const p = TW.at(a, 13, y1);
  return y1 < rockFloor(p[0], p[2]) - 1.5;
};

function course(B, R, fams, y0, y1, holes, lift = [1, 0.5, 1]) {
  const rb = TW.r(y0 + 0.02),
    rt = TW.r(y1 - 0.001),
    h = y1 - y0,
    rm = (rb + rt) / 2,
    slope = (rt - rb) / h,
    P = B.stones;
  const hs = holes
    .filter((q) => (y0 + y1) / 2 > q.y0 && (y0 + y1) / 2 < q.y1)
    .map((q) => ({ a: ((q.a % TAU) + TAU) % TAU, h: q.ha }))
    .sort((p, q) => p.a - q.a);
  const runs = [];
  if (!hs.length) runs.push([R() * TAU, TAU * rm]);
  else
    hs.forEach((p, i) => {
      const q = hs[(i + 1) % hs.length];
      let e = q.a - q.h;
      if (i === hs.length - 1) e += TAU;
      runs.push([p.a + p.h, (e - p.a - p.h) * rm]);
    });
  const thin = h < 0.72 ? 1.2 : 1;
  for (const [s0, len] of runs) {
    let s = 0;
    for (const w of fams.jit === 0 ? split(R, len, fams.main.w, 0) : bond(R, len, fams.main.w * lift[2] * thin)) {
      const a = s0 + (s + w / 2) / rm;
      s += w;
      const ym = y0 + h / 2;
      const dmg = clamp(damageAt(a, ym) * 1.15 + (R() - 0.5) * 0.2),
        fix = repaired(a, ym);
      const fam = fix ? fams.fix : dmg > 0.25 ? fams.worn : fams.main;
      const v = fix || dmg > 0.25 ? fam.pick(R, w, dmg) : fam.pick(R, w, R() < 0.3 ? 0.5 : 0.15);
      const dz = (R() - 0.5) * (dmg > 0.25 ? 0.04 : 0.02) + (fix ? 0.015 : 0);
      const cl = fbm(Math.cos(a) * 2.6 + 20, ym * 0.4, Math.sin(a) * 2.6, 2) - 0.5,
        u = R();
      let t = lift[0] * (1 + cl * 0.45 + (R() - 0.5) * 0.14),
        warm = lift[1] + (R() - 0.5) * 0.5;
      if (u < 0.06) t *= 0.78;
      else if (u > 0.95) {
        t *= 1.14;
        warm = 1;
      }
      if (fix === 1) {
        t = R.r(1.05, 1.1);
        warm = 1.4;
      } else if (fix === 2) {
        t = R.r(0.86, 0.9);
        warm = -0.2;
      }
      const k = [t * (1 + 0.06 * (warm - 0.5)), t, t * (1 - 0.08 * (warm - 0.5))];
      const jn = ss(0.3, 0.6, noise(Math.cos(a) * 4, ym * 0.5 + 9, Math.sin(a) * 4));
      if (y0 < 22 && hidden(a, w, y1)) continue;
      const lite = fam === fams.main && fams.lite && v.dmg < 0.3 && ym > 30;
      const vv = lite ? fams.lite.pick(R, w, 0.1) : v;
      P.add(
        vv.p,
        surfFrame(a, rb + dz, y0, slope, (w * rb) / rm / vv.w, h / vv.h),
        R(),
        fix ? 0.05 : clamp(0.1 + 0.25 * exposure(a) + dmg * 0.6 + R() * 0.08),
        { k, box: true, jx: R() < 0.2 + jn * 0.6 ? 1 : 0, jy: R() < 0.5 + jn * 0.5 ? 1 : 0 },
      );
      B.bins.blocks++;
    }
    if (y1 > TW.foot) backing(B.g, rb, rt, y0, y1, s0, s0 + len / rm);
  }
}

function moulding(B, R, name, prof, rRef, count, o = {}) {
  const half = Math.PI / count,
    gap = 0.006 / rRef;
  const ps = [0, 1, 2].map((k) =>
    proto('tw-' + name, (g) => {
      const t = [0.82, 0.87, 0.92][k] * (o.tone ?? 1);
      g.set(o.mat ?? MAT.DRESSED, { seed: 0.3, wear: 0.35, tint: [t, t, t] });
      const pr = prof.map(([dr, y, cv]) => [rRef + dr, y, cv ?? 0]),
        lo = -half + gap,
        hi = half - gap;
      g.push(T(-rRef, 0, 0));
      lathe(g, [...pr, pr[0]], seg(o.seg ?? 8, 3), { a0: lo, a1: hi, crease: 0.5 });
      for (const a of [lo, hi]) {
        g.push(rotY(-a));
        g.w(0.5, 0.5, 0.7);
        extrude(
          g,
          pr.map((p) => [p[0], p[1]]),
          a === lo ? 0 : -0.002,
          a === lo ? 0.002 : 0,
        );
        g.pop();
      }
      g.pop();
    }),
  );
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + (o.phase ?? 0),
      c = Math.cos(a),
      s = Math.sin(a);
    const t = R.r(0.92, 1.06);
    B.stones.add(
      R.pick(ps),
      [c, 0, -s, TW.cx + c * rRef, 0, 1, 0, 0, s, 0, c, TW.cz + s * rRef],
      R.r(0.2, 0.8),
      clamp(0.2 + exposure(a) * 0.4 + R() * 0.15),
      { k: [t, t, t] },
    );
    B.bins.blocks++;
  }
}

function railing(B, R, name, r, y, n, h, o = {}) {
  const g = B.iron,
    tint = [1.3, 1.15, 1.05],
    a0 = o.a0 ?? 0,
    a1 = o.a1 ?? TAU,
    full = a1 - a0 > 6.28;
  const post = proto(
    'tw-post-' + name,
    (p) => {
      p.set(MAT.PAINTED, { wear: 0.5, tint });
      cbox(p, -0.09, -0.03, -0.09, 0.09, 0.07, 0.09, 0.015);
      lathe(
        p,
        [
          [0.08, 0.07],
          [0.065, 0.16],
          [0.045, 0.22],
          [0.055, 0.42],
          [0.04, 0.66],
          [0.036, h - 0.1],
          [0.06, h - 0.08],
          [0.06, h - 0.04],
          [0.036, h - 0.03],
          [0.036, h + 0.08],
          [0, h + 0.08],
        ],
        seg(10, 6),
      );
      ball(p, [0, h + 0.14, 0], 0.075, seg(10, 6));
    },
    { noHeight: true },
  );
  const bal = proto(
    'tw-bal-' + name,
    (p) => {
      p.set(MAT.PAINTED, { wear: 0.4, tint });
      lathe(
        p,
        [
          [0.02, 0.12],
          [0.02, 0.28],
          [0.04, 0.32],
          [0.026, 0.38],
          [0.036, 0.5],
          [0.02, 0.68],
          [0.02, h - 0.25],
          [0.036, h - 0.22],
          [0.02, h - 0.19],
          [0.02, h],
        ],
        seg(8, 5),
        { crease: 1.2 },
      );
    },
    { noHeight: true, shadow: false },
  );
  const per = o.per ?? 7,
    step = (a1 - a0) / n;
  for (let i = 0; i <= n - (full ? 1 : 0); i++) {
    const a = a0 + i * step;
    B.bins.add(post, rad(TW.at(a, r, y), a), R(), 0.5);
    if (i < n)
      for (let k = 1; k < per; k++) {
        const b = a + (k / per) * step;
        B.bins.add(bal, rad(TW.at(b, r, y), b), R(), R() * 0.6);
      }
  }
  g.set(MAT.PAINTED, { tint, wear: 0.7 });
  const N = Math.ceil((seg(180, 60) * (a1 - a0)) / TAU),
    O = { x: TW.cx, z: TW.cz, a0, a1 };
  lathe(
    g,
    [
      [r - 0.05, y + h - 0.02],
      [r + 0.05, y + h - 0.02],
      [r + 0.065, y + h + 0.03],
      [r + 0.035, y + h + 0.065],
      [r - 0.035, y + h + 0.065],
      [r - 0.065, y + h + 0.03],
      [r - 0.05, y + h - 0.02],
    ],
    N,
    O,
  );
  for (const yy of [0.12, h - 0.24])
    lathe(
      g,
      [
        [r - 0.025, y + yy],
        [r + 0.025, y + yy],
        [r + 0.025, y + yy + 0.045],
        [r - 0.025, y + yy + 0.045],
        [r - 0.025, y + yy],
      ],
      N,
      O,
    );
}

export function buildShaft(B) {
  const R = rng(1841),
    g = B.g,
    { cx, cz, base, mid, neck } = TW;
  const fine = {
    mat: MAT.DRESSED,
    tint: [0.92, 0.915, 0.91],
    d: 0.18,
    ch: 0.028,
    rough: 0.016,
    joint: 0.02,
    sp: 0.14,
    levels: [0.1, 0.15, 0.45, 0.6],
    chip: 1.3,
    lean: 0.03,
    grime: 0.08,
    halo: 0.08,
    jointCav: 0.06,
    vseed: 0.5,
  };
  const rough = {
    ...fine,
    d: 0.25,
    chip: 1.7,
    erode: 0.03,
    ch: 0.04,
    rough: 0.025,
    joint: 0.026,
    sp: 0.09,
    levels: [0.3, 0.45, 0.6, 0.75, 0.9, 1],
    spreadPick: 0.3,
    mat: MAT.GRANITE,
    tint: [1.02, 1.02, 1.01],
  };
  const fix = family(
    'repair',
    { ...fine, levels: [0], ch: 0.024, rough: 0.006, w: 1.8, h: 1.0, bend: 8 },
    1,
    [0.65, 1, 1.4],
  );
  const WS = [0.6, 0.95, 1.4];
  const mk = (n, w, h, bend, seed, x = {}) => ({
    main: family(n, { ...fine, w, h, bend, seed, ...x }, 4, x.jog ? [1] : WS),
    worn: family(n + '-worn', { ...rough, w, h, bend, seed: seed + 50, ...x }, 6, x.jog ? [1] : WS),
    lite: family(
      n + '-lite',
      { ...fine, w, h, bend, seed: seed + 90, ...x, lite: true, sp: 0.3, levels: [0.1] },
      2,
      x.jog ? [1] : WS,
    ),
    fix,
    jit: x.jog ? 0 : 0.3,
  });
  const low = mk('foot', 1.9, 1.0, 9.5, 3),
    jog = mk('dove', 2.1, 1.0, 10.5, 4, { jog: 0.14, jogAt: 0.5, jogRake: 0.4 });
  const shaft = mk('shaft', 1.65, 0.85, 6, 5);
  const holes = [];
  const hole = (q) => {
    q.rm = TW.r((q.y0 + q.y1) / 2);
    q.ha = q.W / 2 / q.rm;
    holes.push(q);
    return q;
  };
  const win = (da, y, kind, up, o = {}) =>
    hole({
      a: TW.door + da,
      y0: y,
      y1: y + (up ? 2.7 : 3.0),
      W: up ? 2.2 : 2.5,
      w: up ? 1.1 : 1.25,
      h: up ? 2.0 : 2.25,
      sill: 0.25,
      depth: up ? 1.4 : 1.7,
      kind,
      arch: true,
      rise: 0.25,
      ring: up ? 0.3 : 0.34,
      fill: MAT.DRESSED,
      sillOut: 0.08,
      ...o,
    });
  hole({
    a: TW.door,
    y0: TW.sill,
    y1: TW.sill + 5.6,
    W: 4.4,
    w: 2.3,
    h: 4.0,
    sill: 0,
    depth: 2.4,
    kind: 'irondoor',
    lit: true,
    arch: true,
    ring: 0.55,
    hood: true,
    nv: 11,
    door: true,
  });
  win(2.75, 24.6, 'shutter');
  win(4.1, 28.3, 'lit');
  win(0.75, 29.45, 'lit');
  win(5.2, 29.45, 'dark', 0, { grille: true });
  win(1.9, 37.0, 'shutter', 1);
  win(3.4, 40.3, 'lit', 1);
  win(4.9, 45.0, 'shutter', 1);
  win(1.35, 45.0, 'lit', 1);
  win(0.0, 40.3, 'dark', 1, { grille: true });
  win(2.6, 48.3, 'dark', 1, { grille: true });
  B.stones = new ShaftStones();
  const lay = (a, b, hA, hB) => {
    const pts = [
        a,
        ...[...new Set([...holes.flatMap((q) => [q.y0, q.y1])].filter((y) => y > a + 0.1 && y < b - 0.1))].sort(
          (p, q) => p - q,
        ),
        b,
      ],
      out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      let y = pts[i];
      const L0 = pts[i + 1] - y;
      const nn = Math.max(1, Math.round(L0 / mix(hA, hB, (y - a) / (b - a)))),
        hs = [];
      let sum = 0;
      for (let k = 0; k < nn; k++) {
        const u = R(),
          v = L0 < 1.3 ? 1 : u < 0.2 ? R.r(0.62, 0.75) : u > 0.78 ? R.r(1.25, 1.45) : R.r(0.88, 1.12);
        hs.push(v);
        sum += v;
      }
      for (const c of hs) {
        const hh = (c / sum) * L0;
        out.push([y, y + hh]);
        y += hh;
      }
    }
    for (const q of holes)
      if (q.y0 >= a - 0.01 && q.y1 <= b + 0.01)
        q.courses = out.filter(([p, r]) => r > q.y0 + 0.01 && p < q.y1 - 0.01).map(([p, r]) => [p - q.y0, r - q.y0]);
    return out;
  };
  let left = 0,
    lift = [1, 0.5, 1];
  const tone = () => {
    if (left-- <= 0) {
      left = 1 + R.i(5);
      lift = [R.r(0.93, 1.07), R(), R.r(0.85, 1.2)];
    }
    return [lift[0] * R.r(0.97, 1.03), lift[1], lift[2]];
  };
  const below = lay(TW.foot, base, 1.15, 1.1);
  below.forEach(([a, b], i) => course(B, R, i >= below.length - 4 ? jog : low, a, b, [], tone()));
  g.set(MAT.GRANITE, { ao: 0.7 });
  lathe(
    g,
    [TW.foot, 11.5].map((y) => [TW.r(y) - 0.1, y]),
    64,
    { x: cx, z: cz },
  );
  lay(base, mid, 1.1, 0.9).forEach(([a, b], i) =>
    course(B, R, i < 4 || i === 7 || i === 12 ? jog : low, a, b, holes, tone()),
  );
  lay(mid, neck, 0.92, 0.76).forEach(([a, b]) => course(B, R, shaft, a, b, holes, tone()));
  for (const q of holes) {
    const H = q.y1 - q.y0,
      sc = new G(6000);
    if (q.door) {
      const D = 3.0;
      bay(sc, R, { ...q, H, depth: D, proud: 0.08, back: 0.5, hollow: true, ext: 0.08, fill: MAT.DRESSED });
      wrapOnto(g, sc, cx, cz, q.a, q.y0, TW.r, q.rm);
      const rIn = TW.r(q.y1) - 0.9,
        sc2 = new G(4000);
      bay(sc2, R, { ...q, H, depth: 0.3, fillOnly: true });
      g.at(rad(TW.at(q.a, rIn, q.y0), q.a), () => {
        append(g, sc2);
        g.set(MAT.DRESSED, { tint: [0.85, 0.85, 0.85], ao: 0.6, cavity: 0.2 });
        const hw = q.w / 2 - 0.01,
          ln = TW.r(q.y0) - rIn - 1.2;
        for (const s of [-1, 1])
          quad4(g, [s * hw, 0, -0.4], [s * hw, 0, ln], [s * hw, q.h - hw, 0.9], [s * hw, q.h - hw, -0.4], [-s, 0, 0]);
        for (let i = 0; i < 16; i++) {
          const p = (k, z) => {
            const t = (k / 16) * Math.PI;
            return [Math.cos(t) * hw, q.h - hw + Math.sin(t) * hw, z];
          };
          const t = ((i + 0.5) / 16) * Math.PI;
          quad4(g, p(i, -0.4), p(i + 1, -0.4), p(i + 1, 0.9), p(i, 0.9), [-Math.cos(t), -Math.sin(t), 0]);
        }
        quad4(
          g,
          [-hw - 0.2, 0.005, -0.4],
          [hw + 0.2, 0.005, -0.4],
          [hw + 0.2, 0.005, ln + 1.4],
          [-hw - 0.2, 0.005, ln + 1.4],
          [0, 1, 0],
        );
      });
      B.W.light(TW.at(q.a, rIn + 1.2, q.y0 + 3.3), [1, 0.6, 0.3], 1.2, 10);
    } else {
      bay(sc, R, { ...q, H, back: 0.4, proud: 0.04, fillZ: 0.0, ext: 0.08, shade: 0.65 });
      const lo = q.y0 + 0.02,
        hi = q.y1 - 0.001;
      wrapOnto(g, sc, cx, cz, q.a, q.y0, (y) => TW.r(clamp(y, lo, hi)), q.rm, 0.5);
      if (q.kind === 'lit' || q.lit) B.W.light(TW.at(q.a, q.rm + 0.4, q.y0 + 1.6), [1, 0.58, 0.28], 0.6, 7);
    }
  }
  g.set(MAT.MORTAR, { cavity: 1, ao: 0.2 });
  g.lathe(
    cx,
    cz,
    [
      [6, base - 8],
      [4.6, 22],
      [4.0, 30],
      [3.4, mid],
      [2.7, neck],
      [0, neck],
    ],
    24,
  );
  {
    const r = TW.r(mid),
      y = mid;
    moulding(
      B,
      R,
      'setoff',
      [
        [-1.3, y - 0.45],
        [0.08, y - 0.45, 0.5],
        [0.2, y - 0.38],
        [0.25, y - 0.27],
        [0.24, y - 0.17],
        [0.17, y - 0.1],
        [0.2, y - 0.04],
        [0.2, y + 0.14],
        [0.15, y + 0.2],
        [-0.2, y + 0.7],
        [-TW.step - 0.06, y + 1.15],
        [-1.3, y + 1.2],
      ],
      r,
      36,
      { seg: 6 },
    );
    g.set(MAT.DRESSED, { cavity: 0.5, ao: 0.7 });
    lathe(
      g,
      [
        [r + 0.12, y - 0.4],
        [r + 0.12, y + 0.15],
        [r - TW.step - 0.15, y + 1.1],
      ],
      72,
      { x: cx, z: cz },
    );
  }
  {
    const T = L.terrace,
      a = 1.42,
      q = TW.at(a, 12.8, T.y),
      l = Math.hypot(-0.75, 0.66);
    B.stance = { pos: q, y: T.y, look: [-0.75 / l, 0, 0.66 / l], eye: [q[0], T.y + 1.65, q[2]], radius: 0.8 };
  }
  gallery(B, R);
}

function gallery(B, R) {
  const g = B.g,
    y = TW.deck,
    r = TW.r(TW.neck),
    out = TW.deckR - r,
    n0 = TW.neck,
    top = y - 0.75,
    O = { x: TW.cx, z: TW.cz };
  globalThis.INVLOD?.note('invLanternMark', { key: 'gallery', geo: g, i: g.ni });
  moulding(
    B,
    R,
    'neck',
    [
      [-0.5, n0 - 0.45],
      [0.04, n0 - 0.45, 0.4],
      [0.16, n0 - 0.4],
      [0.25, n0 - 0.28],
      [0.25, n0 - 0.14],
      [0.16, n0 - 0.03],
      [0.08, n0],
      [-0.5, n0],
    ],
    r,
    32,
  );
  const cove = (u) => (out - 0.25) * (1 - Math.sqrt(Math.max(0, 1 - u * u * 0.995))) * 0.85 + 0.15 * (out - 0.25) * u;
  const Y = (u) => mix(n0, top, u);
  const n = 20;
  const bands = 4;
  for (let b = 0; b < bands; b++) {
    const u0 = b / bands,
      u1 = (b + 1) / bands,
      prof = [[-0.5, Y(u0)]];
    for (let k = 0; k <= 5; k++) {
      const u = mix(u0 + 0.002, u1 - 0.002, k / 5);
      prof.push([cove(u) - 0.12, Y(u), 0.25]);
    }
    prof.push([-0.5, Y(u1)]);
    moulding(B, R, 'cove' + b, prof, r, n, { mat: MAT.DRESSED, seg: 8 });
  }
  const rib = proto('tw-console', (p) => {
    const q = rng(5);
    for (let b = 0; b < bands; b++) {
      const t = 0.88 + q() * 0.05,
        u0 = b / bands + 0.003,
        u1 = (b + 1) / bands - 0.003;
      p.set(MAT.DRESSED, { seed: q(), wear: 0.45, tint: [t, t, t] });
      const prof = [[-0.6, Y(u0) - n0]];
      for (let k = 0; k <= 6; k++) {
        const u = mix(u0, u1, k / 6);
        prof.push([cove(u) + mix(0.04, 0.22, u), Y(u) - n0]);
      }
      prof.push([-0.6, Y(u1) - n0]);
      sideProfile(p, prof, -mix(0.17, 0.27, u1), mix(0.17, 0.27, u1), 0.03);
    }
    p.set(MAT.DRESSED, { wear: 0.5 });
    cbox(p, -0.36, top - n0 - 0.22, cove(1) - 0.4, 0.36, top - n0, out + 0.04, 0.03);
  });
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    B.bins.add(rib, rad(TW.at(a, r, n0), a), R(), 0.3 + exposure(a) * 0.3);
    B.bins.blocks += 4;
  }
  g.set(MAT.MORTAR, { cavity: 0.6, ao: 0.6 });
  lathe(
    g,
    [0, 0.25, 0.5, 0.7, 0.85, 0.95, 1].map((u) => [r + cove(u) - 0.3, Y(u)]),
    60,
    O,
  );
  moulding(
    B,
    R,
    'cornice',
    [
      [-3.4, top, 0.4],
      [out + 0.05, top],
      [out + 0.12, top + 0.1],
      [out + 0.2, top + 0.24],
      [out + 0.22, top + 0.32],
      [out + 0.22, y - 0.2],
      [out + 0.27, y - 0.14],
      [out + 0.27, y - 0.04],
      [out + 0.22, y],
      [-3.4, y + 0.06],
    ],
    r,
    n,
    { seg: 10, phase: Math.PI / n },
  );
  moulding(
    B,
    R,
    'kerb',
    [
      [out - 0.35, y],
      [out + 0.1, y],
      [out + 0.1, y + 0.26],
      [out + 0.05, y + 0.31],
      [out - 0.3, y + 0.31],
      [out - 0.35, y + 0.26],
    ],
    r,
    40,
    { seg: 6 },
  );
  g.set(MAT.DRESSED, { tint: [0.85, 0.85, 0.85] });
  lathe(
    g,
    [
      [r, y + 0.03],
      [0.5, y + 0.06],
    ],
    32,
    O,
  );
  globalThis.INVLOD?.note('invLanternMark', { key: 'galleryEnd', geo: g, i: g.ni });
  railing(B, R, 'main', r + out - 0.12, y + 0.31, 30, 1.1, { per: 8 });
}
