//
import { M, K, add, sub, mul, mad, dot, cross, len, nrm, mix, clamp, lerp, sstep, rng, n2, f2, h2, UP } from './geo.js';
import { face, lay, stone, ring } from './wall.js';
import { sweep } from './ctx.js';

export function buildWalls(C) {
  const list = (C.PLAN.walls || []).map((w) => ({ ...w }));
  C.walls = [];
  const V = C.via,
    G = C.gal;
  list.forEach((w, i) => {
    let { s0, s1 } = w,
      free = 0;
    //
    if (G && Math.abs(s0 - G.s1) < 5) s0 = G.s1 + 0.2;
    if (V && Math.abs(s1 - V.s0) < 5) s1 = Math.min(Math.max(s1, V.s0), V.a0 - V.th / 2 - 0.3);
    if (V && Math.abs(s0 - V.s1) < 5) {
      s0 = Math.max(Math.min(s0, V.s1), V.a1 + V.th / 2 + 0.3);
      free = 1;
    }
    s1 = Math.min(s1, C.PLAN.s1 - 1);
    if (s1 - s0 > 2)
      C.part(() =>
        wall(C, { s0, s1, lat: w.lat ?? 3.6, i, culvert: !C.info.culvert, free, deep: V && s0 >= V.s1 - 1 ? -1 : 1 }),
      );
  });
  C.info.walls = C.walls.map((w) => ({
    s0: +w.s0.toFixed(1),
    s1: +w.s1.toFixed(1),
    lat: +w.lat.toFixed(2),
    h: +w.h.toFixed(1),
  }));
}

/* 
                                                                                                                 
                                                                                               
 */
export function wall(C, o) {
  const { g, T } = C,
    R = C.seed('wall' + o.i),
    { s0, s1 } = o,
    sd = Math.sign(o.lat) || 1,
    bat = o.bat ?? 1 / 6;
  const top = o.top ?? -0.3,
    maxH = o.maxH ?? 8;
  //
  let L0 = Math.abs(o.lat);
  for (let k = 0; k <= 8; k++) {
    const s = lerp(s0, s1, k / 8);
    let l = 2.6;
    while (l < 6 && C.gR(s, l) > top - 0.5) l += 0.1;
    if (l < 6) L0 = Math.max(L0, Math.min(l + 0.25, Math.abs(o.lat) + 1.2));
  }
  const latAt = (s, y) => L0 + Math.max(0, top - y) * bat + 0.05 * f2(s * 0.3, y * 0.3, 70 + o.i);
  const meet = (s) => {
    let y = top;
    for (; y > top - maxH - 4; y -= 0.25) if (C.gR(s, sd * (latAt(s, y) + 0.2)) > y) break;
    return y;
  };
  const n = Math.ceil((s1 - s0) / 0.5);
  //
  const ledges = [];
  for (let s = s0; s < s1;) {
    const l = R.r(1.8, 3.2),
      t = (s + l / 2 - s0) / (s1 - s0),
      d = o.deep > 0 ? t : 1 - t;
    ledges.push([s, s + l, lerp(3.6, 6.8, d) + R.s(0.6)]);
    s += l;
  }
  const design = (s) => top - (ledges.find((q) => s <= q[1]) || ledges[ledges.length - 1])[2];
  const raw = Array.from({ length: n + 1 }, (_, i) => meet(lerp(s0, s1, i / n)));
  const rawAt = (s) => raw[clamp(Math.round(((s - s0) / (s1 - s0)) * n), 0, n)];
  const taper = (s) => (o.free > 0 ? sstep(s1, s1 - 3.5, s) : o.free < 0 ? sstep(s0, s0 + 3.5, s) : 1);
  const footAt = (s) => lerp(top - 0.9, Math.min(top - 1.2, Math.max(design(s), rawAt(s))), taper(s));
  const H = top - Math.min(...Array.from({ length: n + 1 }, (_, i) => footAt(lerp(s0, s1, i / n))));
  const P = (s, y) => T.P(s, sd * latAt(s, y), y);
  const cul = o.culvert ? { s: lerp(s0, s1, 0.45), w: 0.6, h: 0.9 } : null;
  if (cul) {
    cul.y = Math.max(footAt(cul.s) + 0.5, top - 3.4);
    if (top - cul.y < 2.6) cul.y = null;
  }
  const inCul = (s, y, e = 0) =>
    cul &&
    cul.y !== null &&
    Math.abs(s - cul.s) < cul.w + e &&
    y > cul.y - e &&
    (y < cul.y + cul.h || Math.hypot(s - cul.s, y - cul.y - cul.h) < cul.w + e);
  const weeps = [];
  for (let y = top - 1.2, r = 0; y > top - maxH; y -= 1.5, r++)
    for (let s = s0 + 1 + (r % 2) * 1.1; s < s1 - 0.8; s += R.r(1.8, 2.6))
      if (y > footAt(s) + 0.6 && !inCul(s, y, 0.8)) weeps.push([s, y]);
  const wx = (s, y) => ({
    s,
    l: sd * L0,
    depth: top - y,
    hag: y - footAt(s),
    soot: 0.35,
    lime: 0.1,
    damp: 0.1,
    grow: 0.3,
    ao: 0.75 + 0.25 * sstep(0, 1.5, y - footAt(s)),
  });
  const f = face({
    u0: s0,
    u1: s1,
    v0: top - maxH - 1,
    v1: top - 0.3,
    out: (s) => mul(T.R(s), sd),
    P,
    wx,
    inside: (s, y) => y > footAt(s) - 0.3 && !inCul(s, y, 0.3),
  });
  C.reset({ mat: M.DRY });
  const bot = (s) => footAt(s) - 0.6;
  g.grid(
    n * 2,
    14,
    (i, j) => {
      const s = lerp(s0, s1, i / (n * 2)),
        y = lerp(top - 0.25, bot(s), j / 14);
      return [P(s, y), s, y, wx(s, y), nrm(T.D(s, 0, sd, bat))];
    },
    UP,
    (i, j) => {
      const s = lerp(s0, s1, (i + 0.5) / (n * 2)),
        y = lerp(top - 0.25, bot(s), (j + 0.5) / 14);
      return inCul(s, y, 0.05);
    },
  );
  C.curtain(sd, 0, s0, s1, (s) => T.rail(s) + top - 0.3, 2.2, 0.6, o.i || 0);
  C.fringe(sd, 2, s0, s1, (s) => T.rail(s) + top - 0.3, 5, 0.8, 1.2);
  C.climb(sd, 3, s0, s1, (s) => T.rail(s) + footAt(s), 2.2, 0.35, o.i || 0);
  //
  C.reset({ mat: M.EARTH });
  g.grid(
    n * 2,
    5,
    (i, j) => {
      const s = lerp(s0 - 0.3, s1 + 0.3, i / (n * 2)),
        q = clamp(s, s0, s1),
        f = footAt(q) + 0.1,
        t = j / 5,
        l = latAt(q, f);
      const drop = Math.max(1.5, f - rawAt(q) + 3),
        y = f - t * drop + 0.3 * f2(s * 0.8, t * 3, 81);
      const ll =
        l -
        0.15 +
        0.55 * Math.sin(Math.min(1, t * 2.5) * 1.57) -
        1.6 * t * t +
        0.35 * f2(s * 0.6, t * 4, 82) -
        1.2 * (1 - sstep(-0.3, 1, Math.min(s - s0, s1 - s)));
      return [T.P(s, sd * ll, y), s, y, { s, l: sd * ll, soot: 0, lime: 1, damp: 0.5, grow: 0, ao: 0.85 }];
    },
    mul(T.R(s0), sd),
  );
  lay(g, f, {
    R,
    kind: K.RUB,
    courseAt: (y) => lerp(0.34, 0.6, sstep(top, top - 7, y)),
    vary: 0.3,
    aspect: [1.1, 2.4],
    depth: [0.08, 0.17],
    gap: 0.012,
    rough: 1.3,
    split: 0.3,
    jit: 0.03,
    spread: 0.25,
    step: 0.4,
    headers: 0.25,
    each: (s, y, hu, hv, at) => {
      if (weeps.some((w) => Math.abs(w[0] - s) < hu && Math.abs(w[1] - y) < hv)) {
        at.dk = 0.3;
        at.tone = 0.15;
        at.damp = 0.8;
      }
      if (R() < 0.06) at.dk = 1.8; //
    },
  });
  //
  C.reset({ mat: M.HOLE });
  weeps.forEach(([s, y], k) => {
    const N = mul(T.R(s), sd),
      c = mad(P(s, y), N, 0.09);
    g.box(c, mul(T.H(s), 0.1), [0, 0.09, 0], mul(N, 0.04), { s, l: sd });
    if (k % 2 === 0) C.seep(s, T.rail(s) + y, sd, R.r(1.5, 3), 2.2, 1, 0.9);
    if (R() < 0.6)
      C.plant(R() < 0.5 ? 'fern' : 'grass', mad(P(s + R.s(0.2), y - R.r(0.2, 0.6)), N, 0.12), R.r(0.25, 0.5), {
        up: add(N, UP),
        s,
        dry: R.r(0.1, 0.6),
      });
  });
  //
  const cw = 0.75;
  C.reset({ mat: M.DRY });
  sweep(
    C,
    s0,
    s1,
    sd,
    [
      [L0 - 0.02, top - 0.32],
      [L0 - 0.02, top - 0.06],
      [L0 - cw, top - 0.06],
      [L0 - cw, top - 0.4],
    ],
    { step: 1, wx: (s, l) => wx(s, top) },
  );
  for (let s = s0; s < s1 - 0.1;) {
    let l = R.r(0.7, 1.3);
    if (s1 - s - l < 0.4) l = s1 - s;
    const c = s + l / 2;
    s += l;
    const Hh = T.H(c),
      Rr = mul(T.R(c), sd),
      dy = R.s(0.015);
    const at = {
      ...wx(c, top),
      depth: 0.1,
      hag: 9,
      grow: 0.3,
      tone: 0.5 + R.s(0.2),
      hue: R(),
      kind: K.DRESS,
      rough: 0.9,
      seed: R(),
    };
    g.put(
      'stone',
      T.P(c, sd * (L0 - cw / 2 + 0.06), top - 0.3 + dy),
      mul(Hh, l / 2 - 0.012),
      mul(Rr, cw / 2 + 0.06),
      [0, 0.3, 0],
      at,
    );
  }
  //
  C.reset({ mat: M.EARTH });
  const inner = o.inner ?? 2.0;
  g.grid(n, 2, (i, j) => {
    const s = lerp(s0, s1, i / n),
      l = lerp(inner, L0 - cw + 0.05, j / 2),
      y = Math.max(C.gR(s, sd * l), top - 0.12 - 0.05 * (1 - j / 2)) + 0.02;
    return [
      T.P(s, sd * l, Math.min(y, top - 0.05)),
      s,
      l,
      { s, l: sd * l, soot: (0.35 * j) / 2, lime: 0.6, damp: 0.3 },
      UP,
    ];
  });
  //
  for (const [s, d] of [
    [s0, -1],
    [s1, 1],
  ]) {
    C.reset({ mat: M.RUB });
    const yb = bot(s) - 0.5;
    g.poly(
      [P(s, top - 0.2), T.P(s, sd * (L0 - 2.2), top - 0.2), T.P(s, sd * (L0 - 2.2), yb), P(s, yb)],
      mul(T.H(s), d),
      [
        [0, top],
        [2.5, top],
        [2.5, yb],
        [0, yb],
      ],
      wx(s, top - 1),
    );
  }
  //
  if (cul && cul.y !== null) {
    const { s, y, w, h } = cul,
      N = mul(T.R(s), sd);
    const cf = face({ out: N, P: (u, v) => mad(P(u, v), N, 0.05), wx: (u, v) => ({ ...wx(u, v), damp: 0.4 }) });
    ring(g, cf, s, y + h, w, 0.42, { R, w: 0.3, d: 0.2, tone: 0.55 });
    for (const k of [-1, 1])
      for (let v = y; v < y + h - 0.05; v += h / 3)
        stone(g, cf, s + k * (w + 0.22), v + h / 6, 0.22, h / 6 - 0.01, 0.2, {
          kind: K.VOUS,
          tone: 0.5 + R.s(0.1),
          seed: R(),
        });
    stone(g, cf, s, y - 0.12, w + 0.45, 0.12, 0.45, { kind: K.DRESS, tone: 0.5, seed: R(), damp: 0.8 });
    const prof = [
      [-w, y],
      [-w, y + h],
    ];
    for (let k = 1; k < 10; k++) {
      const t = (Math.PI * k) / 10;
      prof.push([-w * Math.cos(t), y + h + w * Math.sin(t)]);
    }
    prof.push([w, y + h], [w, y]);
    C.reset({ mat: M.SOFF, tone: 0.3 });
    g.grid(prof.length - 1, 2, (i, j) => {
      const [u, v] = prof[i];
      return [
        mad(P(s + u, v), N, 0.2 - j * 0.9),
        j,
        i * 0.3,
        { ...wx(s, v), ao: 0.8 - j * 0.35, damp: 0.7, soot: 1 + j * 0.4 },
        nrm(T.D(s, -u, 0, v > y + h ? -(v - y - h) : 0)),
      ];
    });
    C.reset({ mat: M.HOLE, s, l: sd });
    g.poly(
      prof.map(([u, v]) => mad(P(s + u, v), N, -1.5)),
      N,
    );
    C.reset({ mat: M.DRESS, aux: 0.7, s, l: sd, damp: 1, ao: 0.5 });
    g.poly(
      [mad(P(s - w, y), N, 0.2), mad(P(s + w, y), N, 0.2), mad(P(s + w, y), N, -1.6), mad(P(s - w, y), N, -1.6)],
      UP,
    );
    C.run(sd, 2, s, T.rail(s) + y, 6, 0.9, 0.9);
    C.run(sd, 3, s, T.rail(s) + y, 5, 1.3, 0.6);
    C.anchor('ascentCulvert', P(s, y + h / 2));
    C.info.culvert = { s, y: T.rail(s) + y };
  }
  //
  for (let k = 0; k < (s1 - s0) * 5; k++) {
    const s = R.r(s0, s1),
      fb = footAt(s),
      y = R() < 0.5 ? fb + R() * 1.5 : R.r(fb, top - 0.4);
    if (n2(s * 0.4, y * 0.4, 77) < 0.45 || inCul(s, y, 0.4)) continue;
    const N = mul(T.R(s), sd);
    C.plant(R() < 0.05 ? 'shrub' : R() < 0.4 ? 'fern' : 'grass', mad(P(s, y), N, 0.12), R.r(0.2, 0.45), {
      up: add(N, UP),
      s,
      dry: R.r(0.2, 0.9),
    });
  }
  for (let s = s0 + 1; s < s1 - 1; s += R.r(2, 5))
    C.plant('creep', mad(P(s, top - 0.3), mul(T.R(s), sd), 0.2), R.r(1, 2.2), { out: mul(T.R(s), sd), s });
  for (let k = 0; k < (s1 - s0) * 4; k++) {
    const s = R.r(s0, s1),
      f = footAt(s),
      rr = 0.2 + 0.55 * R() ** 2,
      t = R() ** 1.5,
      l = latAt(s, f) + 0.2 * t - 0.4 * rr;
    const y = Math.max(f - 0.2 - t * 2.5, C.gR(s, sd * l));
    C.rock(T.P(s, sd * l, y - 0.3), rr, { s, grow: 0.5, tilt: 0.8, tone: R.r(0, 0.4), damp: 0.3 });
  }
  for (let s = s0; s < s1; s += 3) C.foot(s + 1.5, sd * (L0 + 0.3), 1.6, 1.2);
  C.walls.push({ s0, s1, h: H, lat: sd * L0, top });
}
