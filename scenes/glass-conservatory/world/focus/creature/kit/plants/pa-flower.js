import {
  LOBES,
  LOBE_RECTS,
  LOBE_FADING,
  LOBE_SPENT,
  LOBE_X,
  STRIPS,
  lobeHalf,
  clamp,
  mix,
  smooth,
} from './pa-atlas.js';
import { add, sub, mul, mad, dot, cross, norm, len, rot, ortho, perp, bez, vmix, UP } from './pa-mesh.js';
import { PHYS, EI, hinge } from './pa-mech.js';

const TAU = Math.PI * 2;
const ROWS = [
  [0, 0.14, 0.3, 0.46, 0.62, 0.77, 0.9, 1],
  [0, 0.4, 0.75, 1],
  [0, 0.45, 0.8, 1],
];
const COLS = [
  [-1, -0.5, 0, 0.5, 1],
  [-1, 0, 1],
  [-1, 1],
];

function lobe(M, o, ax, rd, L, tile, P, lod) {
  const B = LOBES[tile],
    T = LOBE_RECTS[tile],
    sd = cross(rd, ax),
    rows = ROWS[lod],
    cols = COLS[lod],
    s0 = M.n;
  let r = P.r0,
    h = 0,
    prev = 0,
    area = 0,
    pw = 0;
  for (let i = 0; i < rows.length; i++) {
    const t = rows[i],
      tm = (t + prev) / 2,
      ang = P.lift + P.curl * tm + P.curl2 * tm * tm,
      dl = (t - prev) * L;
    r += Math.cos(ang) * dl;
    h += Math.sin(ang) * dl;
    prev = t;
    const a2 = P.lift + P.curl * t + P.curl2 * t * t,
      ca = Math.cos(a2),
      sa = Math.sin(a2);
    const nr = mad(mul(ax, ca), rd, -sa),
      tw = P.twist * t,
      ct = Math.cos(tw),
      st = Math.sin(tw);
    const sdt = mad(mul(sd, ct), nr, st),
      nrt = mad(mul(nr, ct), sd, -st);
    const c = mad(mad(mad(o, rd, r), ax, h), sd, P.skew * t * t * L);
    const hw0 = lobeHalf(B, t),
      hw = hw0 * L * P.ws;
    area += (hw + pw) * dl;
    pw = hw;
    M.ao = P.ao * (0.75 + 0.25 * smooth(0, 0.45, t));
    M.soft = P.soft * (0.6 + 0.4 * t);
    M.trans = P.trans * (0.7 + 0.5 * t);
    for (const s of cols) {
      const x = s * hw * (s > 0 ? P.asym : 2 - P.asym),
        y =
          P.cup * (0.6 * s * s + 0.4 * Math.abs(s)) * hw +
          (P.crumple ? P.crumple * hw * Math.sin(t * 11 + s * 2 + P.ph) : 0);
      M.v(
        c[0] + sdt[0] * x + nrt[0] * y,
        c[1] + sdt[1] * x + nrt[1] * y,
        c[2] + sdt[2] * x + nrt[2] * y,
        T.u0 + T.du * (((s * hw0) / LOBE_X) * 0.5 + 0.5),
        T.v0 + T.dv * (1 - t),
      );
    }
  }
  M.grid(s0, rows.length, cols.length);
  return area;
}

export function sliver(M, a, d, side, L, w, bend, T, segs = 2) {
  const s0 = M.n,
    nr = norm(cross(side, d));
  for (let i = 0; i <= segs; i++) {
    const t = i / segs,
      c = mad(mad(a, d, L * t), nr, bend * L * t * t),
      hw = w * (i === segs ? 0.02 : i === 0 ? 0.7 : 1 - 0.6 * t * t);
    M.tv(mad(c, side, -hw), T, 0.1, t);
    M.tv(mad(c, side, hw), T, 0.9, t);
  }
  M.grid(s0, segs + 1, 2);
}

function calyx(M, R, base, d, k, n, segs = 1) {
  M.mat(0, 0.7, 0.7, 0.2);
  M.ao = 0.7;
  const x = perp(d),
    y = cross(d, x),
    ph = R() * TAU;
  for (let i = 0; i < n; i++) {
    const a = ph + (i / n) * TAU + R.s(0.3),
      rd = mad(mul(x, Math.cos(a)), y, Math.sin(a)),
      dir = norm(mad(mul(d, 0.8), rd, R.r(0.4, 1.0)));
    const g = R.r(0.8, 1);
    M.col(g, g, g * 0.95);
    sliver(
      M,
      mad(base, rd, 0.0007 * k),
      dir,
      norm(cross(dir, rd)),
      (i === 0 ? R.r(0.004, 0.0065) : R.r(0.0022, 0.004)) * k,
      0.0006 * k,
      R.r(-0.25, 0.25),
      STRIPS.bract,
      segs,
    );
  }
}

const binder = (M, F) => (f) =>
  F.bone === F.parent
    ? M.bind(F.bone, F.parent, 1, F.soft * f)
    : M.bind(F.bone, F.parent, 0.35 + 0.65 * smooth(0, 0.5, f), F.soft * f);

function floret(M, R, F, lod) {
  const { base, mouth, ax, k, ctrl } = F,
    spent = F.state === 'spent',
    fading = F.state === 'fading',
    wb = binder(M, F);
  const segs = [4, 2, 1][lod],
    pts = [];
  for (let i = 0; i <= segs; i++) pts.push(bez(base, ctrl, mouth, i / segs));
  const tl = len(sub(mouth, base)),
    rt = 0.001 * k * (spent ? 0.7 : 1),
    tint = F.tint;
  M.mat(1, spent ? 0.88 : 0.78, spent ? 0.3 : 0.55, 0.05);
  if (spent) M.col(1, 1, 1);
  else if (fading) M.col(0.75, 0.7, 0.72);
  else M.col(...tint);
  M.tube(
    pts,
    [6, 4, 3][lod],
    (f) => rt * (0.85 + 0.2 * f + 0.6 * smooth(0.65, 1, f)),
    spent ? STRIPS.spent : F.tile2 ? STRIPS.tube2 : STRIPS.tube,
    {
      hook: (f) => {
        wb(f);
        M.ao = (0.5 + 0.5 * f) * F.ao;
      },
    },
  );
  let mass = Math.PI * rt * rt * tl * 0.4 * PHYS.rhoPetal;
  const x = rot(perp(ax), ax, R() * TAU),
    y = cross(ax, x),
    r0 = rt * 1.6;
  wb(1);
  if (lod < 2 && !spent) {
    M.mat(1, 0.8, 0.4, 0.2);
    M.col(0.85, 0.72, 0.78);
    M.ao = 0.8 * F.ao;
    const n = lod === 0 ? 10 : 5,
      s0 = M.n;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      M.tv(
        mad(mad(mad(mouth, x, Math.cos(a) * r0 * 1.0), y, Math.sin(a) * r0 * 1.0), ax, 0.0004),
        STRIPS.throat,
        i / n,
        0.95,
      );
    }
    M.ao = 0.4;
    const c = M.tv(mad(mouth, ax, -0.0015 * k), STRIPS.throat, 0.5, 0.1);
    for (let i = 0; i < n; i++) M.tri(s0 + i, s0 + ((i + 1) % n), c);
  }
  M.mat(1, spent ? 0.9 : 0.78, 1, spent ? 0.05 : 0.05);
  const nl = F.lobes || 5,
    open = F.open;
  let area = 0;
  for (let i = 0; i < nl; i++) {
    const a = (i / nl) * TAU + R.s(0.1),
      rd = mad(mul(x, Math.cos(a)), y, Math.sin(a));
    const tile = spent ? LOBE_SPENT : fading ? LOBE_FADING : R() < 0.6 ? F.tile : (R() * 8) | 0;
    const P = {
      asym: R.r(0.93, 1.07),
      r0: r0 * 0.7,
      lift: mix(1.2, 0.3, open) + R.s(0.1),
      curl: mix(-0.25, -0.45, open) - 0.25 * smooth(0.7, 1.0, F.age) + R.s(0.14),
      curl2: R.s(0.2) + F.curl,
      twist: R.s(0.18),
      skew: R.s(0.05),
      ws: R.r(0.95, 1.08) * F.ws,
      cup: (R.r(0.08, 0.26) + (1 - open) * 0.5) * F.cup,
      ao: F.ao,
      soft: F.soft,
      trans: F.trans,
      crumple: 0,
      ph: R() * 6,
    };
    if (fading) {
      P.curl -= 0.45;
      P.twist = R.s(0.6);
      P.ws *= 0.85;
      P.cup = 0.55;
      P.crumple = 0.2;
    }
    if (spent) {
      P.lift = R.r(0.8, 1.35);
      P.curl = R.r(-1.0, 0.8);
      P.curl2 = R.s(0.8);
      P.twist = R.s(1.2);
      P.ws = R.r(0.55, 0.75);
      P.cup = R.r(0.7, 1.1);
      P.crumple = 0.4;
    }
    const g = R.r(0.92, 1.0);
    if (spent) M.col(g, g, g);
    else M.col(tint[0] * g, tint[1] * g, tint[2] * g);
    area += lobe(M, mouth, ax, rd, F.L * R.r(0.9, 1.08) * (spent ? 0.65 : 1), tile, P, lod);
  }
  mass += area * PHYS.petal * (spent ? 0.4 : 1);
  if (lod === 0 && !spent) {
    M.mat(3, 0.6, 0.3, 0.2);
    M.col(1, 1, 1);
    M.ao = 1;
    M.soft = F.soft;
    const d = norm(mad(ax, x, R.s(0.25))),
      tip = mad(mouth, d, R.r(0.0022, 0.0036) * k);
    M.tube([mad(mouth, ax, -0.001 * k), tip], 3, () => 0.00032 * k, STRIPS.hair);
    if (lod === 0)
      for (const sg of [-1, 1])
        M.tube(
          [tip, mad(mad(tip, d, 0.0013 * k), y, sg * 0.0009 * k)],
          3,
          (f) => (0.00042 - 0.00015 * f) * k,
          STRIPS.anther,
          { cap: true },
        );
  }
  if (lod < 2) {
    wb(0);
    calyx(M, R, base, norm(sub(ctrl, base)), k, lod === 0 ? 3 : 2);
  }
  F.acc.mass += mass;
  F.acc.area += area + 2 * rt * tl;
}

function bud(M, R, F, lod) {
  const { base, mouth, ctrl, k } = F,
    wb = binder(M, F);
  const segs = lod === 0 ? [0, 0.3, 0.5, 0.6, 0.72, 0.84, 0.94, 1] : lod === 1 ? [0, 0.58, 0.8, 1] : [0, 0.75, 1];
  M.mat(1, 0.78, 0.7, 0.05);
  M.col(...F.tint);
  const prof = (f) =>
    (0.0008 + 0.0001 * f + (f > 0.5 ? 0.00115 * Math.sin(Math.PI * clamp((f - 0.5) / 0.56)) ** 0.7 : 0)) *
    k *
    F.bs *
    (f >= 1 ? 0.3 : 1);
  M.tube(
    segs.map((f) => bez(base, ctrl, mouth, f)),
    [8, 4, 3][lod],
    (f, i) => prof(segs[i]),
    F.mature ? STRIPS.bud : STRIPS.bud2,
    {
      cap: lod < 2,
      lobe: lod === 0 ? 0.07 : 0,
      twist: 0.75,
      hook: (f, i) => {
        wb(segs[i] * 0.8);
        M.ao = (0.55 + 0.45 * segs[i]) * F.ao;
      },
    },
  );
  if (lod === 0) {
    wb(0);
    calyx(M, R, base, norm(sub(ctrl, base)), k, 2);
  }
  const l = len(sub(mouth, base)),
    r = 0.0011 * k * F.bs;
  F.acc.mass += Math.PI * r * r * l * 0.7 * PHYS.rhoPetal;
  F.acc.area += 2 * r * l;
}

function capsule(M, R, p, d, k, lod, acc) {
  M.mat(2, 0.65, 0.4, 0.3);
  const g = R.r(0.8, 1);
  M.col(g, g, g);
  M.ao = 0.75;
  const r = 0.0018 * k;
  M.tube(
    [p, mad(p, d, r * 0.9), mad(p, d, r * 1.8)],
    lod === 0 ? 6 : 4,
    (f) => r * (f === 0.5 ? 1 : 0.6),
    STRIPS.capsule,
    { cap: true },
  );
  if (lod < 2) calyx(M, R, mad(p, d, r * 1.6), d, k, lod === 0 ? 4 : 2);
  acc.mass += 4.19 * r * r * r * PHYS.rho;
}

export const HUB = 0.035;

export function addHead(M, R, S) {
  const { pos, n, lod } = S,
    k = S.k || 1,
    rad = S.R,
    v0 = M.n;
  const f = ortho(S.fwd, n),
    r = cross(f, n);
  const hub = mad(pos, n, -HUB * k);
  const at = (a, c, h) => mad(mad(mad(pos, f, a), r, c), n, h);
  const stage = S.stage ?? 0.6,
    irr = S.irr ?? 1,
    flat = S.flat ?? 0.4,
    N = S.count;
  const hero = !!S.hero;
  const na = S.arms || 6,
    ph = R() * TAU,
    bias0 = R() * TAU,
    bias = S.biasDir ? Math.atan2(dot(S.biasDir, r), dot(S.biasDir, f)) : bias0,
    biasK = (S.bias ?? 0.15) * irr;
  const ph2 = R() * TAU,
    notch = R() * TAU,
    notchK = (S.notch ?? 0.2) * irr;
  const outline = (th) => {
    const dn = Math.atan2(Math.sin(th - notch), Math.cos(th - notch));
    return Math.min(
      1.15,
      1 + biasK * Math.cos(th - bias) + 0.07 * irr * Math.cos(2 * th - ph2) - notchK * Math.exp((-dn * dn) / 0.12),
    );
  };
  const arms = [{ th: 0, d: 0, w: hero ? 1.7 : 1.2, lag: -0.06, lift: 0, z: 0.012 }];
  for (let i = 1; i < na; i++) {
    const ring = (i - 1) / Math.max(1, na - 1);
    const th = ph + ((i - 1) / (na - 1)) * TAU + R.s(0.3) * irr;
    const d = (0.5 + R.s(0.07) * irr) * outline(th);
    arms.push({
      th,
      d,
      w: R.r(0.6, 1.4) * (1 + 1.5 * biasK * Math.cos(th - bias)),
      lag: R.s(0.18) * irr + 0.12 * Math.cos(th - bias),
      lift: R.s(hero ? 0.0035 : 0.005) * irr * k,
      z: mix(0.008, 0.0, (i % 2) * 0.6 + ring * 0.4),
    });
  }
  const wsum = arms.reduce((s, a) => s + a.w, 0);
  const items = [],
    fl = 0.0102 * k * (S.lobe || 1);
  const spread = Math.max(fl * 0.5, rad - fl * 0.85);
  arms.forEach((A, ai) => {
    const m = Math.max(1, Math.round((N * A.w) / wsum));
    const cx = Math.cos(A.th) * A.d * spread,
      cy = Math.sin(A.th) * A.d * spread;
    A.c = [cx, cy];
    const cl = (S.clump ?? 0.5) * spread * Math.sqrt(m / 5);
    for (let j = 0; j < m; j++) {
      const lvl = j === 0 ? 0 : j < 3 ? 1 : 2,
        side = j % 2 ? 1 : -1;
      const ang = ai === 0 ? ph + j * 2.4 : A.th + side * (lvl === 1 ? R.r(0.8, 1.6) : R.r(0.2, 2.6));
      const dd = j === 0 ? 0 : cl * (lvl === 1 ? R.r(0.5, 0.8) : R.r(0.8, 1.25));
      items.push({
        x: cx + Math.cos(ang) * dd,
        y: cy + Math.sin(ang) * dd,
        ai,
        rank: m > 1 ? j / (m - 1) : 0,
        sp: R.r(0.88, 1.15),
      });
    }
  });
  const gap = fl * 2 * (S.gap ?? 0.78),
    gapC = fl * 2 * (hero ? 0.74 : (S.gap ?? 0.78));
  for (let it = 0; it < 16; it++) {
    for (let i = 0; i < items.length; i++)
      for (let j = i + 1; j < items.length; j++) {
        const A = items[i],
          B = items[j];
        let dx = B.x - A.x,
          dy = B.y - A.y;
        let d = Math.hypot(dx, dy);
        if (d < 1e-6) {
          dx = 1e-4;
          dy = 0;
          d = 1e-4;
        }
        const g =
          (Math.hypot(A.x, A.y) < spread * 0.6 ? gapC : gap) * (A.sp + B.sp) * 0.5 * (A.ai === B.ai ? 0.95 : 1.1);
        if (d < g) {
          const q = ((g - d) / d) * 0.3;
          A.x -= dx * q;
          A.y -= dy * q;
          B.x += dx * q;
          B.y += dy * q;
        }
      }
    for (const A of items) {
      A.x *= 0.99;
      A.y *= 0.99;
    }
    for (const A of items) {
      const d = Math.hypot(A.x, A.y),
        lim = spread * outline(Math.atan2(A.y, A.x));
      if (d > lim) {
        A.x *= lim / d;
        A.y *= lim / d;
      }
    }
    if (hero) {
      items[0].x *= 0.5;
      items[0].y *= 0.5;
    }
  }
  for (const it of items) {
    const A = arms[it.ai];
    it.e = Math.hypot(it.x, it.y) / spread;
    let age = stage - A.lag - (S.span ?? 0.5) * it.rank + R.s(0.1) + 0.12;
    if (hero)
      age =
        it.e < 0.75
          ? clamp(age, 0.35, 0.85)
          : clamp(age, it.rank > 0.7 && R() < (S.budK ?? 0.3) ? 0 : 0.3, R() < (S.oldK ?? 0.3) ? 1.15 : 0.9);
    it.age = age;
    it.state = age < 0.1 ? 'bud' : age > 1.25 ? 'gone' : age > 1.08 ? 'spent' : age > 0.95 ? 'fading' : 'open';
  }
  if (S.extra)
    for (const [state, cnt] of S.extra) {
      let ai = 1 + ((R() * (na - 1)) | 0);
      if (state === 'bud') ai = 1 + (Math.round(((((notch - ph) / TAU) * (na - 1)) % (na - 1)) + na - 1) % (na - 1));
      for (let i = 0; i < cnt; i++) {
        if (i && (i % 3 === 0 || state !== 'bud')) ai = 1 + ((ai + ((R() * (na - 2)) | 0)) % (na - 1));
        const A = arms[ai],
          th = (state === 'bud' && i < 3 ? notch : A.th) + R.s(0.35),
          d = spread * outline(th) * R.r(0.8, 1.08);
        items.push({
          x: Math.cos(th) * d,
          y: Math.sin(th) * d,
          ai,
          rank: 1,
          e: d / spread,
          state,
          age: state === 'bud' ? R.r(-0.1, 0.08) : state === 'spent' ? 1.15 : 1.3,
          outer: true,
        });
      }
    }
  const dome = (e) => -flat * rad * Math.min(e, 1.2) ** 2.4 * 0.5;
  for (const it of items) {
    const A = arms[it.ai];
    let h = dome(it.e) + A.lift + R.s(0.0028) * irr * k - it.rank * 0.002 * k;
    if (hero && it.e < 0.55) h = dome(it.e) + A.lift * 0.4 + R.s(0.002) - it.rank * 0.001;
    if (hero) h = Math.min(h, 0.001 - 0.004 * it.e);
    if (it.state === 'bud') h -= R.r(0.003, 0.009) * k * (it.outer ? 0.7 : stage < 0.35 ? 0.3 : 1);
    if (it.state === 'spent') h -= R.r(0.003, 0.006) * k;
    it.p = at(it.x, it.y, h);
    const out = norm(mad(mul(f, it.x), r, it.y + 1e-7));
    it.out = out;
    it.dir = norm(mad(n, out, (S.splay ?? 0.7) * it.e));
  }
  for (const A of arms) {
    const out = mad(mul(f, Math.cos(A.th)), r, Math.sin(A.th));
    A.o = mad(hub, n, A.z * k);
    A.p = mad(mad(A.o, out, A.d * spread * 0.6), n, (A.d ? 0.009 - A.z * 0.6 : 0.003) * k);
  }
  const head = M.bone(S.parent, hub, pos, 'head', 0, 8, PHYS.dampHead, 0);
  const HB = M.bones[head];
  const groups = [];
  if (S.rig) {
    arms.forEach((A, ai) => {
      const mem = items
        .filter((it) => it.ai === ai && it.state !== 'gone')
        .sort((a, b) => Math.atan2(a.y - A.c[1], a.x - A.c[0]) - Math.atan2(b.y - A.c[1], b.x - A.c[0]));
      const ng = Math.max(1, Math.round(mem.length / S.rig));
      for (let g = 0; g < ng; g++) {
        const part = mem.slice(Math.floor((g * mem.length) / ng), Math.floor(((g + 1) * mem.length) / ng));
        if (!part.length) continue;
        let c = [0, 0, 0];
        for (const it of part) c = add(c, it.p);
        c = mul(c, 1 / part.length);
        const o = ai === 0 ? mad(A.o, n, -0.004) : A.o,
          G = { acc: { mass: 0, area: 0 }, n: part.length, o, c, A };
        G.b = M.bone(head, o, c, 'floret', 0, 10, PHYS.dampFloret, 0);
        for (const it of part) it.G = G;
        groups.push(G);
      }
    });
  }
  const own = { mass: 0, area: 0 };
  const stalk = (a, b, r0, r1, sides, acc, mid) => {
    M.mat(2, 0.7, 0.6, 0.2);
    M.col(1, 0.95, 0.9);
    M.ao = 0.8;
    M.tube(mid ? [a, mid, b] : [a, b], sides, (q) => mix(r0, r1, q), STRIPS.calyx);
    const l = len(sub(a, b)),
      rr = (r0 + r1) / 2;
    acc.mass += Math.PI * rr * rr * l * PHYS.rho;
    acc.area += 2 * rr * l;
  };
  M.bind(head);
  const armR = 0.00085 * k;
  stalk(mad(hub, n, -0.003), arms[0].p, S.rTip || 0.0013, armR, lod === 0 ? 8 : 4, own, mad(hub, n, 0.008 * k));
  for (let i = 1; i < na; i++) {
    const A = arms[i];
    stalk(A.o, A.p, armR, armR * 0.75, lod === 0 ? 5 : 3, own, lod === 0 ? mad(vmix(A.o, A.p, 0.5), n, -0.0015) : null);
  }
  if (lod < 2) {
    M.mat(0, 0.7, 0.9, 0.2);
    M.ao = 0.8;
    const nb = lod === 0 ? 4 : 2;
    for (let i = 0; i < nb; i++) {
      const th = ph + (i / nb) * TAU + R.s(0.4),
        d = norm(mad(mad(mul(n, R.r(-0.1, 0.4)), f, Math.cos(th)), r, Math.sin(th))),
        g = R.r(0.8, 1);
      M.col(g, g, g);
      sliver(M, hub, d, norm(cross(d, n)), R.r(0.008, 0.014) * k, 0.002 * k, R.r(-0.3, 0.3), STRIPS.bract, 3);
    }
  }
  const nectar = [],
    discs = [],
    tone = S.tone ?? R.s(0.06);
  const hab = { ws: R.r(0.95, 1.08), cup: R.r(0.7, 1.4), curl: R.r(-0.2, 0.15), ...(S.hab || {}) };
  for (const it of items) {
    const A = arms[it.ai],
      G = it.G,
      bone = G ? G.b : head,
      acc = G ? G.acc : own;
    const tl = (S.tube ?? 0.02) * k * R.r(0.9, 1.1) * (it.state === 'bud' ? R.r(0.6, 1.0) : 1);
    let base = mad(it.p, it.dir, -tl);
    base = vmix(base, mad(A.p, n, 0.004 * k), 0.4);
    const hb = dot(sub(base, A.p), n);
    if (hb < 0.003 * k) base = mad(base, n, 0.003 * k - hb);
    if (lod < 2 || it.state === 'gone') {
      M.bind(bone, head, G ? 0.35 : 1);
      stalk(A.p, base, armR * 0.65, armR * 0.55, 3, acc, lod === 0 ? mad(vmix(A.p, base, 0.5), n, -0.001 * k) : null);
    }
    if (it.state === 'gone') {
      M.bind(head);
      capsule(M, R, base, it.dir, k, lod, own);
      continue;
    }
    const g = R.r(0.84, 1.0),
      old = smooth(0.6, 1.0, it.age),
      yng = 1 - smooth(0.1, 0.4, it.age);
    const F = {
      base,
      k,
      bone,
      parent: head,
      acc,
      soft: G ? 1 : 0.4,
      ao: R.r(0.93, 1),
      trans: R.r(0.8, 1.05),
      tile: (R() * 8) | 0,
      tile2: R() < 0.5,
      state: it.state,
      age: it.age,
      tint: [
        0.92 * g * (1 - 0.12 * old),
        g * clamp(0.85 + tone * 2 + 0.15 * yng - 0.1 * old),
        g * clamp(0.85 - tone * 2 + 0.15 * old),
      ],
      L: fl * R.r(0.92, 1.07),
      ws: hab.ws,
      cup: hab.cup,
      curl: hab.curl,
      open: clamp(0.4 + (it.age - 0.1) * 3 + R.s(0.08), 0.35, 1),
    };
    F.mouth = it.p;
    F.ctrl = vmix(mad(base, n, tl * 0.5), mad(it.p, it.dir, -tl * 0.5), 0.6);
    if (it.state === 'bud') {
      F.mature = it.age > -0.15;
      F.bs = F.mature ? R.r(0.95, 1.15) : R.r(0.75, 0.95);
      F.tint = [g, g, g];
      if (!F.mature) F.mouth = vmix(base, it.p, 0.8);
      bud(M, R, F, lod);
      continue;
    }
    if (R() < 0.05) F.lobes = R() < 0.5 ? 4 : 6;
    if (it.state === 'spent') {
      F.mouth = mad(mad(it.p, it.out, 0.003 * k), UP, -0.004 * k);
      F.ctrl = mad(vmix(base, F.mouth, 0.5), n, 0.006 * k);
    }
    const tan = norm(sub(F.mouth, F.ctrl)),
      jit = (hero && it.e < 0.6 ? 0.12 : 0.22) * (0.6 + 0.4 * irr);
    F.ax = it.state === 'spent' ? tan : norm(add(vmix(tan, it.dir, 0.6), [R.s(jit), R.s(jit), R.s(jit)]));
    const f0 = M.n;
    floret(M, R, F, lod);
    if (it.state !== 'spent') {
      discs.push({ p: F.mouth, ax: F.ax, R: F.L, v0: f0, v1: M.n });
      nectar.push({ pos: F.mouth, dir: F.ax, bone });
    }
  }
  for (const G of groups) {
    const B = M.bones[G.b],
      l = Math.max(0.01, len(sub(G.c, G.o)));
    const rt = 0.001 * k,
      ei = G.n * EI(rt, PHYS.Efloret) * 0.59;
    B.mass = G.acc.mass;
    B.area = Math.max(1e-5, G.acc.area);
    B.r = [rt, rt];
    B.E = PHYS.Efloret;
    B.n = G.n;
    hinge(B, ei, l, B.mass * l * l * 0.8);
    B.damp = PHYS.dampFloret * R.r(0.85, 1.15);
  }
  HB.mass = own.mass + 2e-5;
  HB.area = Math.max(2e-4, own.area);
  let tot = HB.mass;
  for (const G of groups) tot += M.bones[G.b].mass;
  const rh = (S.rTip || 0.0013) * 0.9,
    lh = HUB * k;
  HB.r = [rh, armR];
  HB.E = PHYS.E;
  hinge(HB, EI(rh * 0.85, PHYS.E), lh, tot * lh * lh * 0.6 + tot * rad * rad * 0.3);
  shade(M, v0, M.n, discs, pos, n, rad, k, lod);
  return { head, groups: groups.map((G) => G.b), nectar, hub, f, r, mass: tot };
}

function shade(M, v0, v1, discs, pos, n, rad, k, lod) {
  const { P, C, E } = M,
    owner = new Int16Array(v1 - v0).fill(-1);
  discs.forEach((D, i) => owner.fill(i, D.v0 - v0, D.v1 - v0));
  const reach = 0.016 * k,
    r2 = reach * reach;
  for (let i = v0; i < v1; i++) {
    const x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2],
      own = owner[i - v0];
    let occ = 0;
    if (lod < 2)
      for (let j = 0; j < discs.length; j++) {
        if (j === own) continue;
        const D = discs[j],
          dx = D.p[0] - x,
          dy = D.p[1] - y,
          dz = D.p[2] - z,
          d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > r2) continue;
        const above = dx * D.ax[0] + dy * D.ax[1] + dz * D.ax[2],
          lat = Math.sqrt(Math.max(0, d2 - above * above));
        occ +=
          (1 - smooth(D.R * 0.4, D.R * 1.4, lat)) *
          (0.15 + 0.85 * smooth(-0.001 * k, 0.003 * k, above)) *
          (1 - smooth(reach * 0.5, reach, Math.sqrt(d2)));
      }
    const depth = smooth(0.008 * k, 0.04 * k, -((x - pos[0]) * n[0] + (y - pos[1]) * n[1] + (z - pos[2]) * n[2]));
    const o = clamp(0.6 * (1 - Math.exp(-occ * 1.3)) + 0.5 * depth),
      q = i * 4;
    C[q + 3] *= 1 - 0.6 * o;
    const m = 1 - 0.3 * o;
    C[q] *= m;
    C[q + 1] *= m;
    C[q + 2] *= m;
    if (E[q + 2] === 1) E[q + 1] *= 1 - 0.25 * o;
  }
}
