import { rng, clamp, sat, mix, ss, vnoise3, add, sub, mul, mad, dot, len, norm, lerp3, cross } from './util.js';
import { UP, TAU, GOLD, jit, rolesOf } from './broadleaf-leaf.js';
import { Skeleton, finish, pruneBare } from './broadleaf-grow.js';
import { makeVolume, fillCrown, shingle } from './broadleaf-fill.js';

const F = norm([0.966, 0, -0.257]);
const RT = [F[2], 0, -F[0]];
const at = (s, y, f) => [RT[0] * s + F[0] * f, y, RT[2] * s + F[2] * f];
const toS = (p) => p[0] * RT[0] + p[2] * RT[2],
  toF = (p) => p[0] * F[0] + p[2] * F[2];

function curve(C, n = 16) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const f = (i / n) * (C.length - 1),
      k = Math.min(C.length - 2, f | 0),
      t = f - k;
    const a = C[Math.max(0, k - 1)],
      b = C[k],
      c = C[k + 1],
      d = C[Math.min(C.length - 1, k + 2)];
    out.push(
      [0, 1, 2].map(
        (j) =>
          0.5 *
          (2 * b[j] +
            (c[j] - a[j]) * t +
            (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
            (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t),
      ),
    );
  }
  return out;
}

const prof = (K) => (u) => {
  for (let i = 1; i < K.length; i++)
    if (u <= K[i][0]) {
      const t = (u - K[i - 1][0]) / (K[i][0] - K[i - 1][0]);
      return mix(K[i - 1][1], K[i][1], t);
    }
  return K[K.length - 1][1];
};

export function heroBirch(kit, V, seed = 11) {
  const sd = V.fixSeed ?? (V.id === 'hero-t2' ? 11 : seed),
    R = rng(sd),
    S = new Skeleton(R),
    H = V.height || 5.5,
    k = H / 5.5,
    Q = V.p || {};
  const wk = V.id !== 'hero-t2' && V.radius ? clamp(V.radius / (1.54 * k), 0.7, 1.4) : 1,
    wide = Q.wide ?? 1;
  const roles = rolesOf(kit);
  const P3 = (s, y, f) => at(s * k, y * k, f * k);
  const defs = [
    { C: [P3(-0.08, -0.3, 0.05), P3(-0.12, 1.0, 0.2), P3(-0.18, 2.4, 0.5), P3(-0.3, 3.8, 0.4), P3(-0.45, 5.3, 0.22)] },
    {
      C: [P3(0.08, -0.3, -0.05), P3(0.18, 1.0, -0.15), P3(0.34, 2.4, -0.25), P3(0.46, 3.7, -0.2), P3(0.52, 5.05, -0.1)],
    },
    { C: [P3(0.0, -0.3, -0.12), P3(-0.3, 0.8, -0.4), P3(-0.75, 1.8, -0.6), P3(-0.95, 2.7, -0.65)] },
  ];
  const stems = defs.map((d, i) => {
    const pts = curve(d.C, 18);
    const b = S.add(pts, -1, 0, 0, { keep: true, selfW: 0.03, top: pts[pts.length - 1][1] });
    b.st = b;
    return b;
  });
  const stemAt = (b, y) => S.at(b, S.tAtY(b, y)).p;
  const y0 = Q.lift0 ?? 0.3 * k;
  const nz = 7.3;
  const nzs = V.id === 'hero-t2' ? nz : nz + (sd % 97) * 3.1 + 1.7;
  const irr = (a, u, s, amp) =>
    1 +
    amp *
      ((vnoise3(Math.cos(a) * 1.6 + s, Math.sin(a) * 1.6, u * 5 + nzs) - 0.5) * 2 +
        (vnoise3(Math.cos(a) * 3.2 + s, Math.sin(a) * 3.2, u * 11 + nzs) - 0.5) * 1.2);
  const leftK = (a, amt) => {
    const s = Math.cos(a) * RT[0] + Math.sin(a) * RT[2];
    return 1 - amt * s;
  };
  const taper = Q.taper ?? 1,
    tp = (K) => prof(K.map(([u, r]) => [u, r * mix(1, taper, ss(0.35, 0.7, u))]));
  const cone1 = tp([
    [0, 1.0],
    [0.15, 1.05],
    [0.35, 0.98],
    [0.55, 0.82],
    [0.72, 0.62],
    [0.87, 0.36],
    [1, 0.06],
  ]);
  const cone2 = tp([
    [0, 0.98],
    [0.2, 1.05],
    [0.4, 0.98],
    [0.58, 0.84],
    [0.74, 0.63],
    [0.88, 0.36],
    [1, 0.06],
  ]);
  const base = prof([
    [0, 0.85],
    [0.25, 0.95],
    [0.55, 0.85],
    [0.8, 0.6],
    [1, 0.25],
  ]);
  const body = (st, ya, yb, rad, pr, off, lk, s) => {
    const cache = [];
    for (let i = 0; i <= 24; i++) {
      const y = mix(ya, yb, i / 24),
        p = stemAt(st, y);
      cache.push(add(p, at(off[0] * k, 0, off[1] * k)));
    }
    return {
      st,
      y0: ya,
      y1: yb,
      at: (y) => {
        const c = cache[Math.round(sat((y - ya) / (yb - ya)) * 24)];
        return [c[0], c[2]];
      },
      rad: (a, u) =>
        rad *
        k *
        wk *
        0.9 *
        pr(u) *
        mix(wide, 1, ss(0.3, 0.6, u)) *
        irr(a, u, s, (Q.irr ?? 0.3) * (1 - (Q.irrFade ?? 0.7) * ss(0.35, 0.6, u))) *
        leftK(a, lk * (1 - u * 0.7)),
    };
  };
  const bodies = [
    body(stems[0], y0, 5.4 * k, 1.2, cone1, [-0.15, -0.45], 0.15, 1),
    body(stems[1], y0 + 0.1, 5.15 * k, 1.1, cone2, [0.08, 0.2], 0.0, 5),
    body(
      stems[2],
      y0,
      Q.lift0 ? Math.max(3.0 * k, y0 + 1.2) : 3.0 * k,
      0.85 * (Q.sucker ?? 1),
      base,
      [0.0, 0.35],
      0.1,
      9,
    ),
  ];
  const vol = makeVolume(bodies);
  for (const B of bodies) {
    const st = B.st;
    let az = R() * TAU;
    for (let y = Q.lift0 ? y0 - 0.1 : 0.5 * k; y < st.top - 0.5; y += R.r(0.22, 0.34) * k) {
      az += GOLD + R.r(-0.3, 0.3);
      const t = S.tAtY(st, y),
        A = S.at(st, t),
        u = sat((y + 0.6 - B.y0) / (B.y1 - B.y0));
      const sp = vol.surf(B, az, u),
        tip = lerp3(A.p, sp.p, 0.75);
      const mid = add(lerp3(A.p, tip, 0.5), [0, 0.05, 0]);
      S.add(curve([A.p, mid, tip], 4), st.i, t, 1, { st });
    }
  }
  const crownBase = y0,
    crownH = H - y0;
  const where = (p) => {
    const r = Math.hypot(p[0], p[2]) || 1e-3;
    return { a: Math.atan2(p[2], p[0]), u: (p[1] - crownBase) / crownH, r, out: [p[0] / r, 0, p[2] / r] };
  };
  const lobe = { tone: 0, vigor: 1 };
  const clear = (p) => {
    const y = p[1] / k;
    if (y < 2.0 || y > 3.7) return 0;
    const q = stemAt(stems[0], p[1]),
      ds = Math.abs(toS(p) - toS(q)),
      df = toF(p) - toF(q);
    if (df < -0.2) return 0;
    const w = (0.2 + 0.12 * vnoise3(y * 2.2, 3, 1)) * k;
    const band = ss(2.0, 2.5, y) * (1 - ss(3.3, 3.7, y));
    return band * (1 - ss(w * 0.7, w * 1.2, ds)) * (Q.win ?? 1);
  };
  const P = {
    cover: [0.8, 0.4],
    clumpR: 0.55,
    clumpSp: 2.6,
    clumpIn: 0.6,
    clumpJit: 0.45,
    clumpShare: 0.65,
    clumpMax: 0.7,
    clumpFlat: 0.8,
    inset: 0.28,
    shellD: 0.5,
    deep: 0.3,
    minY: 0.25,
    below: 0.15,
    lump: 0.45,
    lumpW: 0.8,
    randW: 0.8,
    depW: 0.2,
    shootRise: 0.7,
    shootLift: 0.5,
    stemCost: 2.5,
    under: 0.1,
    snap: 0.15,
    covGain: 1.15,
    capK: 3,
    dens: (u, x, p) => (1 - clear(p)) * (1 - (Q.tipThin ?? 0.35) * ss(0.7, 1, u)),
    place(c, x) {
      const u = sat((c.p[1] - c.B.y0) / (c.B.y1 - c.B.y0)),
        tip = c.B !== bodies[2] && u > (Q.tipU ?? 0.74);
      c.flex = 0.7;
      if (c.B !== bodies[2]) c.merit += (Q.topW ?? 1.6) * ss(0.4, 0.65, u);
      if (tip) {
        c.mod = R.pick(roles[Q.tipRole] || roles.wisp);
        c.dir = jit(R, norm(add(mul(c.n, Q.tipOut ?? 0.35), [0, 1, 0])), Q.tipJit ?? 0.18);
        c.up = norm(add(c.out, [0, 0.3, 0]));
        c.scale = mix(1.1, 0.7, ss(Q.tipU ?? 0.74, 1, u)) * (Q.tipS ?? 1);
        c.keepDir = true;
      } else {
        const solid = R() < (Q.solid ?? 0.2) + (Q.solidTop ?? 0.8) * ss(0.4, 0.6, u);
        c.mod = R.pick(solid ? roles[Q.solidRole] || roles.fine2 : roles[Q.role] || roles.fine);
        c.scale = mix(1.05, 0.85, ss(0.5, 0.74, u)) * R.r(0.9, 1.1) * (Q.sprayS ?? 1);
        const poke = R() < (Q.pokeP ?? 0.4) * (1 - ss(0.35, 0.55, u));
        shingle(c, R, { lift: Q.lift ?? 0.8, poke: poke ? 1.4 : (Q.poke ?? 0.6), sky: 0.8, side: Q.side ?? 0.8 });
        if (!c.cl) c.toneAdd = -0.2;
      }
    },
    ...(V.p || {}),
  };
  const ctx = {
    R,
    S,
    V: { ...V, fill: V.fill ?? 0.8 },
    H,
    age: 0.2,
    ex: 0.1,
    cr: 0.1,
    kit,
    P,
    roles,
    nSt: 3,
    crownBase,
    Rc: 1.5 * k,
    crownH,
    wk: 0,
    stems,
    where,
    vol,
  };
  const chosen = fillCrown(ctx, vol, { gap: () => 0, lobeAt: () => lobe });
  for (const st of stems.slice(0, 2))
    for (const [t, s, sp] of [
      [0.72, 1.15, 0.7],
      [0.74, 1.15, 0.7],
      [0.76, 1.1, 0.65],
      [0.78, 1.1, 0.6],
      [0.8, 1.05, 0.55],
      [0.82, 1.05, 0.5],
      [0.84, 1.0, 0.3],
      [0.86, 0.95, 0.4],
      [0.89, 0.88, 0.25],
      [0.91, 0.82, 0.3],
      [0.93, 0.76, 0.25],
      [0.965, 0.64, 0.25],
    ]) {
      const A = S.at(st, t),
        a = R() * TAU,
        o = [Math.cos(a), 0, Math.sin(a)];
      if ((Q.dress ?? 1) < 1 && R() > Q.dress) continue;
      chosen.push({
        b: st,
        t,
        p: A.p,
        c: A.p,
        dir: norm(add(A.d, mul(o, sp * (Q.dressSp ?? 1)))),
        up: o,
        scale: s * (Q.tipS ?? 1),
        mod: R.pick(roles[Q.tipRole] || roles.wisp),
        light: 1,
        h: 1,
        flex: 0.8,
        area: 0.1,
      });
    }
  for (const c of chosen) {
    c.tone =
      0.8 +
      (V.tone || 0) +
      (c.light - 0.6) * 0.7 +
      (c.cl ? c.cl.tone * 2.2 + c.n[1] * 0.15 : 0) +
      (c.h - 0.5) * 0.15 +
      R.g() * 0.12 +
      (c.toneAdd || 0);
  }
  pruneBare(S, chosen, 0);
  return finish(S, kit, kit.species, chosen, {
    rBase: 0.075 * k,
    exp: 2.6,
    crownBase: 1,
    rMin: 0.004,
    flare: 0.2,
    lenW: 0.01,
    tipW: 0.03,
    extra: { sideArea: ctx.sideA, cover: ctx.coverEst, height: H, radius: 1.54 * k * wk, crownBase: y0 },
  });
}
