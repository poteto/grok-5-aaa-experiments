//
import { M, K, add, sub, mul, mad, dot, cross, len, nrm, mix, clamp, lerp, sstep, rng, n2, f2, h2, UP } from './geo.js';
import { face, lay, stone, ring } from './wall.js';
import { sweep } from './ctx.js';
import { buildSpur } from './spur.js';
import { rigid, rect, body, band, offset } from './body.js';

export function buildGallery(C) {
  const { g, T } = C,
    R = C.seed('gallery'),
    Gp = C.PLAN.gallery,
    { s0, s1 } = Gp;
  const hw = Math.max(Gp.halfWidth ?? 3, 3.0) + 0.1,
    crown = Math.max(Gp.height ?? 6.6, 6.6) + 0.4,
    rise = 2.8,
    spring = crown - rise;
  const wt = 1.5,
    out = hw + wt; //
  const eave = Math.max(Gp.roof ?? 8.2, crown + 1.3); //
  const vault = (l) => spring + rise * Math.sqrt(Math.max(0, 1 - (l / hw) ** 2));
  const PL = 2.6; //
  const b0 = s0 + 1.5,
    b1 = s1 - PL,
    nb = Math.max(3, Math.round((b1 - b0) / 6.4)),
    P = (b1 - b0) / nb;
  const ar = Math.min(P * 0.31, 2.0),
    sill = 0.4,
    asp = Math.min(3.2, spring + 0.5 - ar),
    art = 0.6;
  const bays = Array.from({ length: nb }, (_, i) => b0 + (i + 0.5) * P);
  const chute = C.PLAN.chute || { s: (s0 + s1) / 2, width: 16 };
  const inChute = (s) => 1 - sstep(chute.width * 0.4, chute.width * 1.1, Math.abs(s - chute.s));
  const inside = (s) => sstep(0, 14, Math.min(s - s0, s1 - s));
  const wx = (s, l, y, o) => ({
    s,
    l,
    depth: eave - y,
    hag: y - C.gR(s, l + Math.sign(l) * 0.5),
    soot: 0.6,
    lime: 0.15,
    damp: 0.05,
    grow: 0.12,
    ao: 1,
    ...o,
  });
  const inner = (s, l, y, o) => ({
    s,
    l,
    depth: 30,
    hag: y + 0.6,
    soot: 1.5 + 0.6 * sstep(3, 7, y),
    lime: 0.3,
    damp: 0.25,
    grow: 0,
    ao: lerp(0.85, 0.5, inside(s)) * (l > 0 ? 1 : 0.95),
    ...o,
  });
  //
  for (let i = 0; i <= nb; i++) {
    const s = b0 + i * P;
    if (R() < 0.7)
      C.seep(s + R.s(0.5), T.rail(s) + eave - 0.5, 1, R.r(4, 8), R.r(3, 4.5), R() < 0.6 ? 0 : 1, R.r(0.6, 1));
    C.run(1, 0, s + P / 2, T.rail(s) + asp + ar + 1.5, 2.5, 1.4, 0.5);
  }
  C.curtain(1, 0, s0 - 2, s1 + 2, (s) => T.rail(s) + eave - 0.5, 3, 0.6, 11);
  C.fringe(1, 2, s0, s1, (s) => T.rail(s) + eave - 0.5, 7, 0.8, 1.0);
  C.fringe(1, 1, s0, s1, (s) => T.rail(s) + eave - 0.6, 5, 0.8, 0.3);
  for (const c of bays) C.run(1, 2, c + R.s(1), T.rail(c) + sill, 5, 1.2, 0.7);
  for (let s = s0; s < s1; s += 4) C.blot(1, 3, s, T.rail(s) + eave, 3, 1.2, 0.25 + 0.3 * n2(s * 0.2, 0, 5));
  //
  const open = (s, y) => {
    const i = clamp(Math.floor((s - b0) / P), 0, nb - 1),
      d = Math.abs(s - bays[i]);
    return y > sill && d < ar && (y < asp || d * d + (y - asp) ** 2 < ar * ar);
  };
  const bot = -1.2;
  for (let i = 0; i < nb; i++)
    C.part(() => {
      const c = bays[i],
        A = c - P / 2,
        B = c + P / 2,
        NA = 14;
      for (const [l, sd] of [
        [out, 1],
        [hw, -1],
      ]) {
        const real = sd > 0,
          W = real ? wx : inner;
        C.reset({ mat: real ? M.MORT : M.ASH, tone: 0.45 });
        const N = (s) => mul(T.R(s), sd);
        const strip = (cols, lo, hi, rows = 3) =>
          g.grid(cols.length - 1, rows, (a, b) => {
            const s = cols[a],
              y = lerp(lo(s), hi(s), b / rows);
            return [T.P(s, l, y), s, y, W(s, l, y), N(s)];
          });
        const top = real ? eave : spring + 0.02;
        strip(
          [A, c - ar],
          () => bot,
          () => top,
        );
        strip(
          [c + ar, B],
          () => bot,
          () => top,
        );
        const arc = Array.from({ length: NA + 1 }, (_, k) => c - ar * Math.cos((Math.PI * k) / NA));
        strip(
          arc,
          () => bot,
          () => sill,
          1,
        );
        if (real)
          strip(
            arc,
            (s) => asp + Math.sqrt(Math.max(0, ar * ar - (s - c) ** 2)),
            () => top,
            2,
          );
        else {
          //
          strip(
            arc,
            (s) => Math.min(top, asp + Math.sqrt(Math.max(0, ar * ar - (s - c) ** 2))),
            () => top,
            1,
          );
        }
        if (real) {
          const f = face({
            u0: A,
            u1: B,
            v0: bot,
            v1: eave - 0.55,
            out: N,
            P: (u, v) => T.P(u, l, v),
            wx: (u, v) => wx(u, l, v, { ao: 0.8 + 0.2 * sstep(0.5, 1.5, eave - v) }),
          });
          f.spans = (y) => {
            const e = ar + art * 0.85;
            if (y < sill || y > asp + e) return [[A, B]];
            const x = y < asp ? ar : Math.sqrt(e * e - (y - asp) ** 2);
            return [
              [A, c - x],
              [c + x, B],
            ];
          };
          ring(g, f, c, asp, ar, art, { R, w: 0.42, d: 0.14, alt: 1.25, tone: 0.6 });
          const rows = [];
          for (let y = eave - 0.55, k = 0; y > bot; k++) {
            const h = 0.5 * (0.85 + 0.3 * h2(k, 3, 3));
            rows.push([y - h, y]);
            y -= h;
          }
          lay(g, f, { R, rows, depth: [0.06, 0.12], aspect: [1.2, 2.3], quoin: [0.8, 0.5], quoinKind: K.ASH });
        }
      }
      //
      C.reset({ mat: M.SOFF, tone: 0.5 });
      const prof = [
        [-ar, sill],
        [-ar, asp],
      ];
      for (let k = 1; k < NA; k++) {
        const t = (Math.PI * k) / NA;
        prof.push([-ar * Math.cos(t), asp + ar * Math.sin(t)]);
      }
      prof.push([ar, asp], [ar, sill]);
      let acc = 0;
      const accs = prof.map((q, k) => (k ? (acc += Math.hypot(q[0] - prof[k - 1][0], q[1] - prof[k - 1][1])) : 0));
      g.grid(prof.length - 1, 3, (a, b) => {
        const q = prof[a],
          l = lerp(hw - 0.15, out, b / 3),
          s = c + q[0];
        const n = q[1] <= asp ? [-Math.sign(q[0]), 0] : [-q[0] / ar, -(q[1] - asp) / ar];
        return [
          T.P(s, l, q[1]),
          l,
          accs[a],
          wx(s, l, q[1], { soot: 1.2, ao: lerp(0.6, 0.95, b / 3), depth: 30, hag: 5 }),
          T.D(s, n[0], 0, n[1]),
        ];
      });
      //
      C.reset({ mat: M.DRESS, aux: 1.0, tone: 0.55 });
      sweep(
        C,
        c - ar - 0.15,
        c + ar + 0.15,
        1,
        [
          [out - 0.05, sill - 0.3],
          [out + 0.22, sill - 0.28],
          [out + 0.24, sill - 0.05],
          [out, sill + 0.02],
          [hw - 0.05, sill + 0.05],
          [hw - 0.05, sill - 0.3],
        ],
        { wx: (s, l) => wx(s, l, sill, { grow: 0.3, soot: 0.3 }), caps: true, step: 1.5 },
      );
    });
  //
  C.part(() => {
    const n = Math.ceil((s1 - s0) / 2.5),
      NV = 16;
    C.reset({ mat: M.SOFF, tone: 0.4 });
    g.grid(n, NV, (i, j) => {
      const s = lerp(s0, s1, i / n),
        t = (Math.PI * j) / NV,
        l = hw * Math.cos(t),
        y = spring + rise * Math.sin(t);
      return [
        T.P(s, l, y),
        s,
        t * hw,
        inner(s, l, y, { lime: 0.25 + 0.4 * n2(s * 0.3, t, 8) }),
        nrm(T.D(s, 0, -Math.cos(t) / hw, -Math.sin(t) / rise)),
      ];
    });
    C.reset({ mat: M.ASH, tone: 0.4 });
    g.grid(n, 4, (i, j) => {
      const s = lerp(s0, s1, i / n),
        y = lerp(bot, spring, j / 4);
      return [T.P(s, -hw, y), s, y, inner(s, -hw, y, { damp: 0.4 }), T.R(s)];
    });
    //
    C.reset({ mat: M.EARTH });
    g.grid(n, 2, (i, j) => {
      const s = lerp(s0, s1, i / n),
        l = lerp(-hw, hw, j / 2);
      return [T.P(s, l, -0.62), s, l, { s, l, soot: 0, lime: 0.8, damp: 0.8, ao: 0.6 }, UP];
    });
    //
    C.reset({ mat: M.DRESS, aux: 0.6, tone: 0.45 });
    for (let i = 0; i <= nb; i++) {
      const s = b0 + i * P;
      g.grid(NV, 1, (j, k) => {
        const t = (Math.PI * j) / NV,
          l = (hw - 0.18) * Math.cos(t),
          y = spring + (rise - 0.18) * Math.sin(t);
        return [T.P(s + (k - 0.5) * 0.8, l, y), t * 3, k, inner(s, l, y), nrm(T.D(s, 0, -Math.cos(t), -Math.sin(t)))];
      });
    }
  }, true);
  //
  C.part(() => {
    C.reset({ mat: M.DRESS, aux: 1.2, tone: 0.58 });
    sweep(
      C,
      s0,
      b1,
      1,
      [
        [out - 0.05, eave - 0.6],
        [out + 0.15, eave - 0.55],
        [out + 0.18, eave - 0.35],
        [out + 0.38, eave - 0.28],
        [out + 0.4, eave],
        [out + 0.3, eave + 0.08],
        [out - 0.6, eave + 0.1],
      ],
      { wx: (s, l) => wx(s, l, eave, { depth: 0.2, grow: 0.35, soot: 0.3, hag: 9 }) },
    );
    C.reset({ mat: M.ASH });
    sweep(
      C,
      s0 - 1,
      b0,
      1,
      [
        [out, bot],
        [out, eave],
      ],
      { wx: (s, l, p) => wx(s, l, p[1] - T.rail(s)) },
    );
    //
    const n = Math.ceil((s1 - s0) / 1.5);
    const foot = (s) => Math.max(-7, Math.min(-1.5, C.gR(s, out + 1.5) - 1.5));
    const f = face({
      u0: s0,
      u1: s1,
      v0: -9,
      v1: -0.4,
      out: (s) => T.R(s),
      P: (s, y) => T.P(s, out + 0.25 + Math.max(0, -0.4 - y) / 6, y),
      inside: (s, y) => y > foot(s),
      wx: (s, y) => wx(s, out + 0.5, y, { grow: 0.3, damp: 0.2, depth: eave - y }),
    });
    C.reset({ mat: M.MORT });
    g.grid(n, 3, (i, j) => {
      const s = lerp(s0, s1, i / n),
        y = lerp(-0.4, Math.max(-12, foot(s) - 1), j / 3);
      return [f.P(s, y), s, y, f.wx(s, y), T.R(s)];
    });
    lay(g, f, { R, course: 0.55, depth: [0.08, 0.14], step: 1 });
    C.reset({ mat: M.DRESS, aux: 1.1, tone: 0.55 });
    sweep(
      C,
      s0,
      s1,
      1,
      [
        [out + 0.3, -0.6],
        [out + 0.36, -0.4],
        [out - 0.05, -0.1],
      ],
      { wx: (s, l) => wx(s, l, -0.4, { grow: 0.3 }) },
    );
  });
  C.part(() => {
    for (let i = 1; i <= nb; i++) {
      const s = b0 + i * P,
        F = rigid(C, s),
        y = T.rail(s),
        top = y + (i % 2 ? 4.6 : 5.6),
        gb = Math.max(y - 6, F.g(0, out + 1.6));
      const pl = rect(-0.75, 0.75, out - 0.2, out + 0.7),
        skip = (k, nn) => nn[1] < -0.5;
      body(C, F, pl, top, Math.min(gb, y - 1) - 2.5, {
        grow: (d) => [d / 20, d / 7],
        cap: false,
        skip,
        seed: 400 + i,
        real: () => true,
        wx: (u, w, Y) => ({ soot: 0.5, grow: 0.2, lime: 0.1, depth: y + eave - Y }),
        lay: { course: 0.52, depth: [0.08, 0.14], aspect: [1.1, 2] },
      });
      //
      C.reset({ mat: M.DRESS, aux: 0.8, tone: 0.58, s, l: out, grow: 0.35, depth: 3, hag: 6 });
      const A = F.P(-0.82, out + 0.8, top),
        B = F.P(0.82, out + 0.8, top),
        Cc = F.P(0.82, out - 0.1, top + 1.3),
        D = F.P(-0.82, out - 0.1, top + 1.3);
      g.poly([A, B, Cc, D], F.D(0, 1, 1), [
        [0, 0],
        [1.6, 0],
        [1.6, 1.6],
        [0, 1.6],
      ]);
      g.poly([A, D, F.P(-0.82, out - 0.1, top)], F.D(-1, 0));
      g.poly([B, Cc, F.P(0.82, out - 0.1, top)], F.D(1, 0));
    }
  });
  //
  const pitch = 0.32,
    r0 = out - 0.3;
  const base = (s, l) => eave + 0.15 + (r0 - l) * pitch;
  const NS = Math.ceil((s1 - s0) / 1.25),
    backs = [];
  for (let i = 0; i <= NS; i++) {
    const s = lerp(s0, s1, i / NS);
    let l = -hw;
    while (l > -16 && C.gR(s, l) < base(s, l) + 0.5) l -= 0.5;
    backs.push(l);
  }
  const sm = backs.map((_, i) => {
    let a = 0;
    for (let k = -2; k <= 2; k++) a += backs[clamp(i + k, 0, NS)];
    return a / 5 - 1;
  });
  const backAt = (s) => {
    const f = clamp(((s - s0) / (s1 - s0)) * NS, 0, NS - 0.001),
      i = f | 0;
    return lerp(sm[i], sm[i + 1], f - i);
  };
  const roofY = (s, l) => {
    const t = clamp((r0 - l) / (r0 - backAt(s))),
      ch = inChute(s);
    const heap =
      ch * 1.6 * Math.sin(Math.PI * Math.min(1, t * 1.1)) +
      0.5 * f2(s * 0.12, l * 0.15, 31) +
      0.15 * f2(s * 0.7, l * 0.7, 32);
    const lip = sstep(0, 0.18, t);
    return base(s, l) + (0.5 + heap) * lip + 0.8 * sstep(0.7, 1, t) - 0.1 * (1 - lip);
  };
  C.roofY = roofY;
  C.part(() => {
    C.reset({ mat: M.EARTH });
    g.grid(NS * 2, 18, (i, j) => {
      const s = lerp(s0 - 1, s1 - 0.6, i / (NS * 2)),
        t = j / 18,
        l = lerp(r0, backAt(s), t),
        ch = inChute(s);
      const scree = clamp(0.25 + ch * 0.9 + 0.3 * sstep(0.6, 1, t));
      return [
        T.P(s, l, roofY(s, l)),
        s,
        -l,
        { s, l, soot: 0.85 - ch, lime: scree, damp: 0.2 * t, grow: 0, ao: 1 - 0.3 * sstep(0.8, 1, t) },
      ];
    });
  });
  //
  for (let k = 0; k < 420; k++) {
    const inC = k < 300,
      s = inC ? chute.s + (R() + R() + R() - 1.5) * chute.width * 0.7 : R.r(s0 + 2, s1 - 2);
    if (s < s0 + 1.5 || s > s1 - 1.5) continue;
    const t = inC ? R() ** 0.8 : 0.3 + 0.7 * R(),
      l = lerp(r0 - 0.6, backAt(s) + 1, t),
      rr = (inC ? 0.15 + 0.9 * R() ** 3 : 0.12 + 0.5 * R() ** 3) * (1.2 - 0.5 * t);
    C.rock(T.P(s, l, roofY(s, l) + rr * 0.15), rr, {
      s,
      tilt: 0.7,
      grow: inC ? 0.05 : 0.4,
      tone: inC ? R.r(0.4, 0.9) : R.r(0.2, 0.6),
    });
  }
  for (let k = 0; k < 7; k++) {
    const s = chute.s + R.s(chute.width * 0.5),
      l = lerp(r0 - 1.5, -3, R()),
      rr = R.r(0.9, 1.6);
    C.rock(T.P(s, l, roofY(s, l) + rr * 0.3), rr, { s, tilt: 0.5, grow: 0.1, tone: 0.7 });
  }
  //
  for (let k = 0; k < 6; k++) {
    const s = (C.s = chute.s + R.s(chute.width * 0.6)),
      l = R.r(-4, 1.5),
      a = R.r(-1.2, 1.2) + 1.57,
      h = R.r(2, 4),
      rr = R.r(0.14, 0.28);
    const pt = (q) => {
      const ss = s + q * Math.cos(a) * h,
        ll = Math.min(r0 - 0.3, l + q * Math.sin(a) * h);
      return T.P(ss, ll, roofY(ss, ll) + rr * 0.9);
    };
    const A = pt(-1),
      B = pt(1);
    C.log(A, B, rr, { gnd: A[1] - 5 });
    for (let j = 0; j < 3; j++) {
      const c = mix(A, B, R.r(0.2, 0.9));
      C.log(c, mad(c, nrm(add(mul(nrm(sub(B, A)), 0.7), [R.s(), R.r(0.1, 0.8), R.s()])), R.r(0.5, 1.4)), rr * 0.25, {
        taper: 0.6,
        gnd: A[1] - 5,
      });
    }
  }
  for (let k = 0; k < 260; k++) {
    const s = R.r(s0 + 1.5, s1 - 1.5);
    if (R() < inChute(s) * 1.1) continue;
    const l = lerp(r0 - 0.4, backAt(s) + 1.5, R() ** 1.3),
      big = R() < 0.15;
    if (n2(s * 0.25, l * 0.3, 40) < 0.35) continue;
    C.plant(
      big ? 'shrub' : R() < 0.2 ? 'fern' : 'grass',
      T.P(s, l, roofY(s, l) - 0.05),
      big ? R.r(0.8, 1.7) : R.r(0.4, 0.8),
      { s, dry: R.r(0.3, 1) },
    );
  }
  for (let s = b0; s < b1; s += R.r(1.5, 5))
    if (inChute(s) < 0.5)
      C.plant('creep', T.P(s, out + 0.45, eave), R.r(1.2, 2.6), { out: T.R(s), s, dry: R.r(0.2, 0.9) });
  for (let k = 0; k < 60; k++) {
    const s = R.r(s0, s1),
      y = R.r(-3, 1);
    if (open(s, y)) continue;
    C.plant(R() < 0.5 ? 'grass' : 'fern', T.P(s, out + 0.3 + Math.max(0, -y) / 6 + 0.1, y), R.r(0.35, 0.7), {
      up: add(T.R(s), UP),
      s,
    });
  }
  //
  C.part(() => portal(C, s1, 1, { hw, crown, rise, spring, out, eave, PL, hero: true }));
  //
  C.spur = buildSpur(C, { s: s0, hw, crown, rise, spring, out, eave, roofY, backAt, r0 });
  for (let s = s0; s <= s1; s += 5) C.foot(s, -2, 2.6, out + 3.5);
  C.anchor('ascentGalleryEast', T.P(s1, 0, crown));
  C.anchor('ascentGalleryWest', T.P(s0, 0, crown));
  C.info.galleryInfo = { bays: nb, halfWidth: hw, crown, eave };
  C.gal = { s0, s1, hw, crown, out, eave, roofY };
}

function portal(C, s, d, o) {
  const { g, T } = C,
    R = C.R,
    F = rigid(C, s, 0),
    y0 = T.rail(s),
    { hw, crown, rise, spring, out, eave, PL } = o;
  //
  const U = (u) => u * d,
    fr = 0.5; //
  const wOut = out + 1.3,
    wIn = -hw - 3.5;
  const top = eave + (o.hero ? 2.2 : 1.2);
  //
  const steps = o.hero
    ? [
        [wOut, 1.6, top - 0.9],
        [1.6, -1.6, top],
        [-1.6, -4.2, top + 0.9],
        [-4.2, wIn, top + 1.8],
      ]
    : [[wOut, wIn, top]];
  const topAt = (w) => (steps.find((q) => w <= q[0] && w >= q[1]) || steps[steps.length - 1])[2];
  const rt = o.hero ? 1.15 : 0.8;
  const gb = (w) => F.g(U(fr + 0.5), w) - y0;
  const an = C.annex(20, s);
  C.curtain(1, 0, an - 9, an + 9, (q) => y0 + topAt(q - an) - 0.5, 3, 0.6, 5);
  C.blot(1, 0, an, y0 + crown + 1.5, 2.2, 2.5, 0.6);
  C.run(1, 1, an + hw + 1.5, y0 + top - 1.5, 8, 1.0, 0.9);
  C.run(1, 2, an - hw - 1.2, y0 + top, 12, 1.4, 0.9);
  C.run(1, 2, an + hw + 2.2, y0 + top - 1, 10, 1.0, 0.8);
  C.fringe(1, 2, an - 8, an + 8, (q) => y0 + topAt(q - an) - 0.5, 8, 0.7, 1);
  const wx = (w, y, e) => ({
    ...C.across(an + w),
    depth: topAt(w) - y,
    hag: y - Math.min(gb(w), 0),
    soot: 0.7 + 1.3 * Math.exp(-((w / 2.6) ** 2)) * sstep(spring, crown + 0.5, y),
    lime: 0.15,
    damp: 0.05,
    grow: 0.15,
    ao: 1,
    ...e,
  });
  const P3 = (u, w, y) => F.P(U(u), w, y0 + y);
  const N = F.D(d, 0);
  const inOpen = (w, y, e = 0) => {
    const a = hw + e,
      b = rise + e;
    return Math.abs(w) < a && (y < spring || (w / a) ** 2 + ((y - spring) / b) ** 2 < 1);
  };
  const lo = -6;
  //
  C.reset({ mat: o.hero ? M.MORT : M.ASH });
  const quadS = (cols, a, b) =>
    g.grid(cols.length - 1, 3, (i, j) => {
      const w = cols[i],
        y = lerp(a(w), b(w), j / 3);
      return [P3(fr, w, y), w, y, wx(w, y), N];
    });
  for (const [wa, wb, t] of steps) {
    const cuts = [wa, ...[hw, -hw].filter((c) => c < wa && c > wb), wb];
    for (let k = 0; k + 1 < cuts.length; k++) {
      const A = cuts[k],
        B = cuts[k + 1],
        m = (A + B) / 2;
      if (Math.abs(m) < hw) {
        const cols = Array.from({ length: 13 }, (_, i) => lerp(A, B, i / 12));
        quadS(
          cols,
          (w) => spring + rise * Math.sqrt(Math.max(0, 1 - (w / hw) ** 2)),
          () => t,
        );
      } else
        quadS(
          [A, B],
          () => lo,
          () => t,
        );
    }
  }
  const f = face({ u0: wIn, u1: wOut, v0: lo, v1: top + 2, out: N, P: (w, y) => P3(fr, w, y), wx: (w, y) => wx(w, y) });
  ring(g, f, 0, spring, hw, rt, {
    R,
    ry: rise,
    w: 0.55,
    d: o.hero ? 0.3 : 0.15,
    alt: o.hero ? 1.22 : 1,
    keyK: 1.4,
    tone: 0.62,
    rough: 0.8,
  });
  //
  for (const sd of [-1, 1])
    for (let y = spring, k = 0; y > -1; k++) {
      const h = 0.62,
        w = k % 2 ? rt * 0.8 : rt * 1.1;
      stone(g, f, sd * (hw + w / 2), y - h / 2, w / 2 - 0.01, h / 2 - 0.01, o.hero ? 0.26 : 0.14, {
        kind: K.VOUS,
        tone: 0.6 + R.s(0.1),
        hue: R(),
        rough: 0.8,
        seed: R(),
      });
      y -= h;
    }
  if (o.hero) {
    f.spans = (y) => {
      let res = [];
      for (const [wa, wb, t] of steps)
        if (y < t - 0.5) {
          const last = res[res.length - 1];
          if (last && Math.abs(last[0] - wa) < 1e-6) last[0] = wb;
          else res.push([wb, wa]);
        }
      const e = rt * 0.95,
        a = hw + e,
        b = rise + e;
      let x = y < spring ? a : y < spring + b ? a * Math.sqrt(1 - ((y - spring) / b) ** 2) : 0;
      if (x > 0)
        res = res
          .flatMap(([p, q]) => [
            [p, Math.min(q, -x)],
            [Math.max(p, x), q],
          ])
          .filter(([p, q]) => q - p > 0.1);
      return res;
    };
    lay(g, f, {
      R,
      v1: top + 1.8 - 0.45,
      course: 0.55,
      vary: 0.12,
      depth: [0.08, 0.16],
      aspect: [1.2, 2.2],
      each: (w, y, a, b) => y + b > gb(w) - 0.5,
    });
  }
  //
  C.reset({ mat: M.SOFF, tone: 0.5 });
  const prof = [
    [-hw, -1.5],
    [-hw, spring],
  ];
  for (let k = 1; k < 16; k++) {
    const t = (Math.PI * k) / 16;
    prof.push([-hw * Math.cos(t), spring + rise * Math.sin(t)]);
  }
  prof.push([hw, spring], [hw, -1.5]);
  g.grid(prof.length - 1, 1, (i, j) => {
    const [w, y] = prof[i];
    const n = y <= spring ? F.D(0, -Math.sign(w)) : nrm(F.D(0, -w / hw, -(y - spring) / rise));
    return [
      P3(j ? fr + (o.hero ? 0.28 : 0.13) : -0.3, w, y),
      j,
      i * 0.6,
      wx(w, y, { soot: 1.6, depth: 30, ao: 0.8 }),
      n,
    ];
  });
  //
  const back = -PL;
  for (const [wa, wb, t] of steps) {
    const ua = Math.min(U(back), U(fr)),
      ub = Math.max(U(back), U(fr));
    const pl = rect(ua, ub, wb, wa);
    const over = wa > -hw && wb < hw;
    const yb = over ? y0 + crown + 0.2 : y0 + lo;
    body(C, F, pl, y0 + t, yb, {
      cap: false,
      skip: (i, nn) => nn[0] * d > 0.5,
      seed: 500 + wa * 10,
      real: (nn) => o.hero && nn[1] > 0.5 && wa === wOut,
      wx: () => ({ soot: 0.6, grow: 0.2, lime: 0.1 }),
      lay: { course: 0.55, depth: [0.08, 0.15] },
    });
    if (over)
      for (const [p, q] of [
        [hw, wa],
        [wb, -hw],
      ])
        if (q - p > 0.05)
          body(C, F, rect(ua, ub, p, q), yb, y0 + lo, {
            cap: false,
            skip: (i, nn) =>
              nn[0] * d > 0.5 || (Math.abs(nn[1]) > 0.5 && ((nn[1] < 0 && p === hw) || (nn[1] > 0 && q === -hw))),
            real: (nn) => o.hero && nn[1] > 0.5 && wa === wOut,
            wx: () => ({ soot: 0.6, grow: 0.2 }),
            lay: { course: 0.55, depth: [0.08, 0.15] },
          });
    //
    const cp = offset(pl, 0.0);
    band(
      C,
      F,
      cp,
      y0 + t - 0.45,
      [
        [-0.02, -0.25],
        [0.25, -0.2],
        [0.3, -0.05],
        [0.3, 0.4],
        [0.22, 0.48],
      ],
      { a: { soot: 0.4, grow: 0.3 } },
    );
    C.reset({ mat: M.DRESS, aux: 1.2, s, l: 1, grow: 0.4, tone: 0.55 });
    g.poly(
      offset(pl, 0.22).map((q) => F.P(q[0], q[1], y0 + t + 0.03)),
      UP,
    );
  }
  if (o.hero) {
    //
    const pw = wOut - 0.7,
      ua = Math.min(U(fr - 1.2), U(fr + 0.45)),
      ub = Math.max(U(fr - 1.2), U(fr + 0.45));
    for (const w of [pw, -hw - rt - 1.3]) {
      const pl = rect(ua, ub, w - 0.65, w + 0.65),
        t = y0 + topAt(w) + 0.5;
      body(C, F, pl, t, y0 + lo, {
        cap: false,
        seed: 600 + w,
        real: (nn) => nn[0] * d > -0.5,
        wx: (u, ww, Y) => ({ soot: 0.6, grow: 0.15, ...C.across(an + ww + u * 0.5) }),
        lay: { course: 0.6, vary: 0.05, depth: [0.1, 0.16], aspect: [1, 2.2], headers: 0.5 },
      });
      band(
        C,
        F,
        pl,
        t,
        [
          [0, -0.4],
          [0.2, -0.35],
          [0.22, 0],
          [-0.6, 0.45],
        ],
        { a: { grow: 0.3 } },
      );
      band(
        C,
        F,
        pl,
        y0 + 0.9,
        [
          [0.3, -8],
          [0.3, 0],
          [0, 0.3],
        ],
        { mat: M.ASH, a: { grow: 0.3, damp: 0.3 } },
      );
    }
    //
    C.reset({ mat: M.DRESS, aux: 50, tone: 0.85, s, l: 1, soot: 0.8, depth: 1 });
    g.box(P3(fr + 0.15, 0, crown + rt * 1.4 + 0.55), mul(F.R, 0.9), [0, 0.32, 0], mul(N, 0.2));
  }
  //
  for (let k = 0; k < 14; k++) {
    const w = R.r(wIn, wOut);
    C.plant(R() < 0.3 ? 'shrub' : 'grass', P3(R.r(back, fr), w, topAt(w)), R.r(0.4, 1.0), { s });
  }
  for (let k = 0; k < 3; k++) {
    const w = R.r(hw + 1, wOut);
    C.plant('creep', P3(fr + 0.4, w, topAt(w) - 0.6), R.r(1.5, 3), { out: N, s });
  }
}
