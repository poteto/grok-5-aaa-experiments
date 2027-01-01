import * as L from '../../layout.js';
import { DROP } from './dims.js';
import { MAT, SHAPE, CL, add, sub, mul, mad, dot, cross, nrm, clamp, lerp, rng, keyOf, noise1, UP } from './kit.js';
import { emitGrid } from './masonry.js';
import { dressFittings } from './spanfootfit.js';
export const FOOT = {
  clear: 1.5,
  footTone: 1.05,
  footLift: 1.8,
  footCourse: 0.52,
  footDrop: 3.2,
  footRock: 0.62,
  footRocks: 1,
  footWash: 3.2,
  footDry: 0.5,
  footWarm: 0.55,
};
const GAP = 0.012;
function gsH(x) {
  let v = (Math.imul(Math.floor(x * 8), 747796405) + 2891336453) >>> 0;
  v = Math.imul(((v >>> ((v >>> 28) + 4)) ^ v) >>> 0, 277803737) >>> 0;
  return (((v >>> 22) ^ v) >>> 8) / 16777216;
}
function warmSeed(R, k) {
  let sd = R();
  if (R() > k) return sd;
  for (let i = 0; i < 6; i++) {
    const q = Math.floor(sd * 65535),
      id = q / 65535;
    if ((id * 3.71) % 1 > 0.55 && gsH(Math.floor(q / 4) + 1) > 0.5) return sd;
    sd = R();
  }
  return sd;
}
function state(K) {
  if (K.feet) return K.feet;
  const sun = nrm(L.SUN_DIR || [-0.65, 0.24, 0.72]);
  const S = (K.feet = { sun, mesh: K.W.mesh('bridge', 0, true), list: [], stains: 0, water: K.Y(0) + K.wUp(0) });
  return S;
}
function shadeOf(K, p) {
  const { sun } = state(K);
  let k = 0;
  for (const dy of [0.4, 1.6])
    for (let d = 4; d < 500; d *= 1.25) {
      const y = p[1] + dy + sun[1] * d;
      if (y > 900) break;
      if (K.site.gh(p[0] + sun[0] * d, p[2] + sun[2] * d) > y + (d < 14 ? 1.2 : -d * 0.012)) {
        k += 0.5;
        break;
      }
    }
  return k;
}
function turned(K, s, o, U, V) {
  return {
    s,
    o,
    H: U,
    R: V,
    turned: 1,
    P: (u, v, y) => [o[0] + U[0] * u + V[0] * v, o[1] + y, o[2] + U[2] * u + V[2] * v],
    g: (u, v) => K.site.gh(o[0] + U[0] * u + V[0] * v, o[2] + U[2] * u + V[2] * v) - o[1],
  };
}
function ground(F, r, pad = 0) {
  let lo = 1e9,
    hi = -1e9;
  const nu = clamp(Math.ceil((r[1] - r[0]) / 0.8), 2, 12),
    nv = clamp(Math.ceil((r[3] - r[2]) / 0.8), 2, 16);
  for (let i = 0; i <= nu; i++)
    for (let j = 0; j <= nv; j++) {
      const g = F.g(lerp(r[0] - pad, r[1] + pad, i / nu), lerp(r[2] - pad, r[3] + pad, j / nv));
      if (g < lo) lo = g;
      if (g > hi) hi = g;
    }
  return [lo, hi];
}
function core(K, F, r, top, bot, o) {
  const S = state(K),
    M = S.mesh,
    D = K.D;
  const code = 10 + 4 * Math.round(clamp((D.stoneTone ?? 0.9) * o.tone, 0.3, 1.6) * 20);
  const y0 = F.o[1],
    course = o.course || 0.5,
    seed = o.seed,
    head = top + (o.wash ?? D.footWash),
    back = o.back || 0;
  const ring = [
      [r[0], r[2]],
      [r[1], r[2]],
      [r[1], r[3]],
      [r[0], r[3]],
    ],
    outs = [mul(F.R, -1), F.H, F.R, mul(F.H, -1)];
  const rows = clamp(Math.ceil((top - bot) / 2.5), 1, 5),
    fl = o.flare || 0;
  const cu = (r[0] + r[1]) / 2,
    cv = (r[2] + r[3]) / 2;
  let acc = seed * 10;
  for (let i = 0; i < 4; i++) {
    const A = ring[i],
      B = ring[(i + 1) % 4],
      ln = Math.hypot(B[0] - A[0], B[1] - A[1]),
      cols = clamp(Math.ceil(ln / 2.5), 1, 8);
    const n = nrm([outs[i][0], fl / Math.max(0.5, top - bot), outs[i][2]]),
      grid = [],
      gs = [];
    for (let c = 0; c <= cols; c++) gs.push(F.g(lerp(A[0], B[0], c / cols), lerp(A[1], B[1], c / cols)));
    for (let q = 0; q <= rows; q++) {
      const t = q / rows,
        y = lerp(top, bot, t),
        e = fl * t;
      for (let c = 0; c <= cols; c++) {
        const f = c / cols;
        let u = lerp(A[0], B[0], f),
          v = lerp(A[1], B[1], f);
        u += Math.sign(u - cu) * e * (Math.abs(u - cu) / Math.max(0.01, (r[1] - r[0]) / 2));
        v += Math.sign(v - cv) * e * (Math.abs(v - cv) / Math.max(0.01, (r[3] - r[2]) / 2));
        const hag = y - gs[c];
        grid.push(
          M.vert(
            F.P(u, v, y),
            n,
            acc + f * ln,
            head - y,
            [MAT.MASONRY, hag + D.footDry, Math.min(60, y0 + y - S.water), course],
            [seed, 0.7 + 0.3 * clamp(hag / 1.0), back + code],
          ),
        );
      }
    }
    emitGrid(M, grid, rows, cols, outs[i]);
    acc += ln + 3.1;
  }
  if (!o.open) {
    const pts = ring.map((q) => F.P(q[0], q[1], top));
    M.face(
      pts,
      UP,
      ring.map((q) => [q[1], q[0]]),
      [MAT.MASONRY, 5, Math.min(60, y0 + top - S.water), -course],
      [seed, 1, code],
    );
  }
}
function record(K, F, r, top, bot, kind) {
  const { W, E } = K,
    cu = (r[0] + r[1]) / 2,
    cv = (r[2] + r[3]) / 2,
    hu = (r[1] - r[0]) / 2,
    hv = (r[3] - r[2]) / 2;
  const c = F.P(cu, cv, 0);
  W.solidsBoxes.push({ c: [c[0], F.o[1] + (top + bot) / 2, c[2]], U: F.H, V: F.R, hu, hv, hh: (top - bot) / 2 });
  W.foot.push({ c, U: F.H, V: F.R, hu: hu + 0.3, hv: hv + 0.3 });
  let s0 = F.s + r[0],
    s1 = F.s + r[1],
    l0 = r[2],
    l1 = r[3];
  if (F.turned) {
    s0 = l0 = 1e9;
    s1 = l1 = -1e9;
    for (const u of [r[0], r[1]])
      for (const v of [r[2], r[3]]) {
        const q = K.proj(F.P(u, v, 0));
        s0 = Math.min(s0, q[0]);
        s1 = Math.max(s1, q[0]);
        l0 = Math.min(l0, q[1]);
        l1 = Math.max(l1, q[1]);
      }
  }
  E.footings.push({ kind, s0, s1, l0, l1, top: F.o[1] + top, bottom: F.o[1] + bot });
}
function block(K, F, r, y0, y1, o) {
  const { W, D } = K,
    R = o.R,
    S = state(K);
  const du = r[1] - r[0],
    dv = r[3] - r[2],
    h = y1 - y0;
  if (du < 0.1 || dv < 0.1 || h < 0.08) return null;
  const alongV = o.alongV ?? dv >= du,
    ln = alongV ? dv : du,
    dp = alongV ? du : dv;
  const cu = (r[0] + r[1]) / 2,
    cv = (r[2] + r[3]) / 2,
    yc = (y0 + y1) / 2;
  let ax = alongV ? F.R : F.H;
  const want = alongV ? F.H : F.R;
  if (dot(cross(ax, UP), want) < 0) ax = mul(ax, -1);
  const cap = !!o.cap,
    j = cap ? 0.006 : (o.jit ?? 0.04);
  const out = cross(ax, UP);
  ax = nrm(mad(mad(ax, UP, R.s(j * 0.5) / Math.max(ln, 0.7)), out, R.s(j)));
  const g = o.g ?? F.g(cu, cv);
  const c = mad(F.P(cu, cv, yc), out, cap ? 0 : R.s(0.04));
  const gp = cap ? 0.008 : GAP;
  const p = W.part(
    SHAPE.BLOCK,
    MAT.STONE,
    mad(c, ax, -(ln / 2 - gp)),
    ax,
    UP,
    ln - 2 * gp,
    h / 2 - (cap ? 0.003 : gp * 0.7),
    dp / 2 - (o.inset ? gp : 0),
    {
      cl: CL.MAIN,
      flex: null,
      s: F.s + (F.turned ? 0 : cu),
      seed: warmSeed(R, D.footWarm),
      gnd: F.o[1] + g - (o.dry ?? D.footDry),
      water: S.water,
      below: F.o[1] + (o.head ?? y1) + D.footWash + (o.wash || 0),
      wear: cap ? 0.35 : R.r(0.75, 1),
      rough: cap ? 0 : 1,
      tone: o.tone,
      gstone: 1,
      coping: cap,
      gflag: cap ? 3 : 1,
      shadow: o.shadow ?? false,
    },
  );
  return p;
}
function cuts(R, a, b, len, odd) {
  const T = b - a,
    n = Math.max(1, Math.round(T / len)),
    out = [a];
  if (n === 1) {
    if (odd && T > len * 0.95) out.push(a + T * R.r(0.35, 0.65));
    out.push(b);
    return out;
  }
  const w = [];
  for (let i = 0; i < n + (odd ? 1 : 0); i++) w.push(odd && (i === 0 || i === n) ? R.r(0.45, 0.75) : R.r(0.6, 1.6));
  const sum = w.reduce((x, y) => x + y, 0);
  let x = a;
  for (let i = 0; i < w.length - 1; i++) {
    x += (T * w[i]) / sum;
    out.push(x);
  }
  out.push(b);
  return out;
}
function mass(K, F, r0, top, o) {
  const { D } = K,
    R = o.R,
    lod = o.lod ?? 2;
  const [lo0, hi0] = ground(F, r0);
  const head = o.head ?? top;
  const capH = o.cap ?? 0.3;
  const tone = o.tone * (D.stoneTone ?? 0.9);
  const course = (o.course || D.footCourse) * (lod === 1 ? 1.25 : 1);
  const stop = o.stop;
  let r = r0.slice(),
    y = top;
  const alongV = o.alongV ?? r[3] - r[2] >= r[1] - r[0];
  const limit = stop ?? Math.max(lo0 - 0.4, top - (o.maxLay ?? 6));
  const segs = [];
  let seg = { r: r.slice(), top: y };
  segs.push(seg);
  const lay = (rr, ya, yb, row, cap) => {
    const a = alongV ? rr[2] : rr[0],
      b = alongV ? rr[3] : rr[1],
      h = yb - ya;
    const len = cap ? 2.6 : Math.max(1.0, h * (lod === 1 ? 4.2 : 2.7) * (o.long || 1));
    const cs = cuts(R, a, b, len, !cap && row & 1);
    const bed = 0.86 + 0.28 * noise1(ya * 1.9 + F.s * 0.3);
    for (let i = 0; i + 1 < cs.length; i++) {
      const q = alongV ? [rr[0], rr[1], cs[i], cs[i + 1]] : [cs[i], cs[i + 1], rr[2], rr[3]];
      const cu = (q[0] + q[1]) / 2,
        cv = (q[2] + q[3]) / 2;
      let g = F.g(cu, cv);
      if (!cap && ya < g + 2.5) g = Math.min(g, F.g(q[0], q[2]), F.g(q[1], q[3]), F.g(q[0], q[3]), F.g(q[1], q[2]));
      if (!cap && yb < g - 0.1 && stop === undefined) continue;
      if (o.hide && o.hide(cu, cv, ya)) continue;
      const u = R();
      let t = cap ? tone * (1.0 + 0.16 * u) : tone * bed * (0.74 + 0.56 * u * (0.5 + 0.5 * u) + (u > 0.93 ? 0.1 : 0));
      if (!cap) t *= lerp(0.8, 1, clamp((ya - g) / 1.6));
      const wash = cap ? 0 : (noise1(F.s * 0.7 + cu * 0.8 + cv * 0.45) - 0.5) * 5;
      const pr = cap ? 0 : R.r(-0.01, 0.07);
      const qq = alongV ? [q[0] - pr, q[1] + pr, q[2], q[3]] : [q[0], q[1], q[2] - pr, q[3] + pr];
      if (!cap && i === 0) qq[alongV ? 2 : 0] -= R.r(0, 0.08);
      if (!cap && i === cs.length - 2) qq[alongV ? 3 : 1] += R.r(0, 0.08);
      if (!cap && lod === 2 && h > 0.5 && cs[i + 1] - cs[i] > 0.8 && R() < 0.16) {
        const ym = lerp(ya, yb, R.r(0.42, 0.58));
        block(K, F, qq, ya, ym, { R, g, head, tone: t * 0.93, alongV, wash });
        block(K, F, qq, ym, yb, { R, g, head, tone: t * 1.08, alongV, wash });
        continue;
      }
      block(K, F, qq, ya, yb, { R, g, head, tone: t, cap, alongV, wash, shadow: cap && o.cast });
    }
  };
  if (capH > 0) {
    const lip = o.lip ?? 0.08,
      cr = [r[0] - lip, r[1] + lip, r[2] - lip, r[3] + lip];
    if (lod) lay(cr, y - capH, y, 0, true);
    else core(K, F, cr, y, y - capH, { tone: o.tone * 1.35, seed: R(), course: 0.5, wash: 20 });
    y -= capH;
    seg.top = lod ? y + 0.02 : y;
  }
  let row = 0,
    steps = 0;
  const every = o.every ?? 2,
    grow = o.grow || [0.2, 0.2, 0.2, 0.2],
    maxSteps = o.steps ?? 3;
  const first = o.first ?? 1;
  let end = limit;
  while (y > end + 0.05 && row < 24) {
    let h = course * (1 + 0.14 * Math.min(row, 5)) * R.r(0.68, 1.35);
    if (stop !== undefined && y - h < stop + 0.2) h = y - stop;
    if (row >= first && (row - first) % every === 0 && steps < maxSteps) {
      seg.bot = y;
      const k = R.r(0.8, 1.25);
      r = [r[0] - grow[0] * k, r[1] + grow[1] * k, r[2] - grow[2] * k, r[3] + grow[3] * k];
      seg = { r: r.slice(), top: y };
      segs.push(seg);
      steps++;
      if (stop === undefined && lod) end = Math.max(top - (o.maxLay ?? 6), Math.min(end, ground(F, r)[0] - 0.4));
    }
    if (lod) lay(r, y - h, y, row, false);
    y -= h;
    row++;
  }
  const [lo1] = steps ? ground(F, r, 0.3) : [lo0];
  const bot = stop ?? Math.max(top - 30, Math.min(top - 1.2, Math.min(lo0, lo1) - (o.embed ?? 2.6)));
  seg.bot = Math.min(bot, seg.top - 0.1);
  const seed = R(),
    ins = lod ? 0.04 : 0;
  segs.forEach((q, i) => {
    const rr = [q.r[0] + ins, q.r[1] - ins, q.r[2] + ins, q.r[3] - ins];
    const last = i === segs.length - 1;
    core(K, F, rr, q.top - (lod ? 0.03 : 0), last ? q.bot : q.bot - 0.05, {
      tone: o.tone * (lod ? 0.95 : 1.1),
      seed,
      course,
      back: lod ? 1 : 0,
      wash: D.footWash + (head - q.top),
    });
  });
  if (o.kind) record(K, F, r0, top, bot, o.kind);
  if (o.kind && steps && o.stepKind) record(K, F, r, segs[1].top, bot, o.stepKind);
  return { r, lo: lo0, hi: hi0, bot, top };
}
function rock(K, F, R, u, v, r, tone, big) {
  const g = F.g(u, v);
  const p = F.P(u, v, g - r * 0.12),
    an = R() * 6.283,
    ax = nrm([Math.cos(an), R.s(0.3), Math.sin(an)]),
    ln = r * R.r(1.5, 2.4);
  K.W.part(
    R() < 0.75 ? SHAPE.CHUNK : SHAPE.LUMP,
    MAT.ROCK,
    mad(p, ax, -ln / 2),
    ax,
    [R.s(0.35), 1, R.s(0.35)],
    ln,
    r * R.r(0.5, 0.8),
    r * R.r(0.8, 1.1),
    {
      cl: big ? CL.MAIN : CL.MID,
      keep: big ? undefined : K.KEEP2,
      flex: null,
      s: F.s + u,
      seed: R(),
      gnd: p[1] - 0.5 - r * 0.6,
      tone: tone * R.r(0.8, 1.2),
      wear: 0.9,
      rubble: 1,
      shadow: !!big,
    },
  );
}
function toes(K, F, R, r, top, n, tone, o = {}) {
  if (!K.D.footRocks) return;
  const cu = (r[0] + r[1]) / 2,
    cv = (r[2] + r[3]) / 2,
    hu = (r[1] - r[0]) / 2,
    hv = (r[3] - r[2]) / 2;
  const drifts = [];
  for (let i = 0; i < (o.drifts || 2); i++) drifts.push(o.face !== undefined ? o.face + R.s(1.3) : R() * 6.283);
  for (let i = 0; i < n; i++) {
    const an = drifts[i % drifts.length] + R.s(0.7),
      ca = Math.cos(an),
      sa = Math.sin(an);
    const rr = (o.r || 0.32) * (0.45 + 1.3 * R() ** 2);
    const k = 1 / Math.max(Math.abs(ca), Math.abs(sa));
    const off = rr * 0.5 + R() ** 2 * (o.spread || 1.1);
    const u = cu + ca * k * hu + ca * off,
      v = cv + sa * k * hv + sa * off;
    const g = F.g(u, v);
    if (g > top - 0.5) continue;
    if (Math.abs(F.g(u + 0.8, v) - g) > 1.1 || Math.abs(F.g(u, v + 0.8) - g) > 1.1) continue;
    if (o.skip && o.skip(u, v)) continue;
    rock(K, F, R, u, v, rr, tone, rr > 0.42);
  }
}
function anchor(K, b, l, top, w, hu, outer, R) {
  const { W, A, SILL } = K,
    { F, s } = b;
  const io = {
    cl: CL.MID,
    keep: K.KEEP2,
    small: 1,
    vis1: 1,
    cast: 1,
    still: 1,
    quiet: 1,
    shadow: false,
    flex: null,
    s,
    seed: R(),
  };
  const sd = Math.sign(l) || 1;
  for (const sg of outer ? [1, -1] : [1]) {
    const n = mul(F.H, sg),
      x = sg * (Math.max(w, A) / 2 + 0.02);
    const lean = outer ? -sd * b.bat : 0;
    const a = F.P(x, l, top + 0.03),
      c = F.P(x, l + lean * 0.95, top + SILL + 0.95);
    const ax = nrm(sub(c, a));
    W.part(SHAPE.TIE, MAT.IRON, a, ax, n, 1.25, 0.025, 0.09, io);
    const px = sg * (A / 2 + 0.13);
    W.part(SHAPE.TIE, MAT.IRON, F.P(px, l - 0.32, top + 0.035), F.R, UP, 0.64, 0.035, 0.13, io);
    for (const d of [-0.2, 0.2])
      W.part(SHAPE.TIE, MAT.IRON, F.P(px + sg * 0.03, l + d, top + 0.05), UP, F.H, 0.16, 0.05, 0.05, {
        ...io,
        cl: CL.TINY,
        keep: K.KEEP,
      });
    if (outer) W.part(SHAPE.TIE, MAT.IRON, F.P(sg * (hu + 0.1), l, top - 0.62), UP, n, 0.64, 0.025, 0.09, io);
  }
}
export function footBent(K, b) {
  const { F, s, ub } = b,
    { D, W, A } = K,
    S = state(K);
  const R = rng(keyOf('foot' + Math.round(s * 10)));
  const keepR = W.R;
  W.R = R;
  const close = b.close ?? K.close(s);
  let shade = 0;
  for (const d of [-6, -3, 0, 3, 6]) {
    const l = ub(b.base) * 0.6;
    shade += shadeOf(K, K.C(s + d, l, K.G(s + d, l) + 0.8)) / 5;
  }
  const drift = 0.92 + 0.16 * noise1(s * 0.08 + 3);
  const tone = D.footTone * lerp(1, D.footLift, shade) * drift * (close ? 1 : 1.15);
  const rtone = D.footRock * lerp(1, 1 + (D.footLift - 1) * 0.6, shade);
  const ext = ub(b.base) + A / 2 + 0.25;
  const feet = (
    b.feet && b.feet.length
      ? b.feet
      : [
          { l: -ub(b.foot), outer: 1, w: A },
          { l: -K.SC, w: A },
          { l: K.SC, w: A },
          { l: ub(b.foot), outer: 1, w: A },
        ]
  )
    .slice()
    .sort((p, q) => p.l - q.l);
  const G = [];
  for (const f of feet) {
    const g = G[G.length - 1];
    if (g && f.l - g.f[0].l < 2.3) g.f.push(f);
    else G.push({ f: [f] });
  }
  for (const g of G) {
    g.a = g.f[0].l;
    g.c = g.f[g.f.length - 1].l;
    g.m = (g.a + g.c) / 2;
    g.outer = g.f.some((f) => f.outer);
    g.w = Math.max(...g.f.map((f) => f.w || A));
    const far = close ? 0 : 0.15,
      pad = (g.outer ? 0.68 : 0.52) + clamp(b.H / 40) * 0.15 + far;
    g.v0 = g.a - pad;
    g.v1 = g.c + pad;
    if (g.outer) {
      if (g.m > 0) g.v1 = Math.max(g.v1, ext + 0.3);
      else g.v0 = Math.min(g.v0, -ext - 0.3);
    }
    g.hu = (g.outer ? 0.72 : 0.55) + clamp(b.H / 40) * 0.12 + far;
    const [lo, hi] = ground(F, [-0.5, 0.5, g.a - 0.3, g.c + 0.3]);
    g.lo = lo;
    g.hi = hi;
    g.drop = b.base - hi;
  }
  for (let i = 0; i + 1 < G.length; i++)
    if (G[i + 1].v0 - G[i].v1 < 0.5) {
      const g = G[i],
        h = G[i + 1];
      Object.assign(g, {
        f: [...g.f, ...h.f],
        c: h.c,
        m: (g.a + h.c) / 2,
        outer: g.outer || h.outer,
        w: Math.max(g.w, h.w),
        v1: h.v1,
        hu: Math.max(g.hu, h.hu),
        lo: Math.min(g.lo, h.lo),
        hi: Math.max(g.hi, h.hi),
        drop: Math.min(g.drop, h.drop),
      });
      G.splice(i + 1, 1);
      i--;
    }
  const lim = Math.max(D.footDrop, D.clear + 1.5);
  for (const g of G) g.top = b.base;
  for (let i = 0; i < G.length;) {
    if (G[i].drop <= lim) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < G.length && G[j + 1].drop > lim && Math.abs(G[j + 1].hi - G[i].hi) < 1.6) j++;
    const run = G.slice(i, j + 1),
      hi = Math.max(...run.map((g) => g.hi));
    const fall = clamp(b.base - hi - D.clear, 1.2, 14),
      low = b.base - fall;
    for (const g of run) g.top = low;
    lowerFrame(K, b, run, low, R);
    i = j + 1;
  }
  const fallU = K.G(s - 8, 0) - K.G(s + 8, 0),
    down = fallU > 0 ? 1 : -1,
    steep = Math.abs(fallU) / 16;
  const west = s < K.T0;
  const lodFor = (g) => (!close ? 0 : g.m < -2.5 ? (west ? 1 : 0) : west ? 2 : g.outer ? 2 : 1);
  const growFor = (g, k = 1) => {
    const side = (v, sg) => {
      const d = F.g(0, v) - F.g(0, v + sg * 1.2);
      return d > 2.5 ? 0.05 : (d > 0.3 ? 0.32 : 0.2) * k;
    };
    const su = (sg) => {
      const d = F.g(0, g.m) - F.g(sg * 1.6, g.m);
      return d > 3.5 ? 0.08 : steep > 0.2 ? (sg === down ? 0.42 : 0.12) * k : 0.24 * k;
    };
    return [su(-1), su(1), side(g.v0, -1), side(g.v1, 1)];
  };
  const level = G.filter((g) => g.top === b.base);
  const spread = level.length ? Math.max(...level.map((g) => g.hi)) - Math.min(...level.map((g) => g.lo)) : 0;
  const wall = level.length === G.length && (b.H < 14 || G.length < 3 || (steep > 0.6 && spread < 2.6));
  const mode = D.footMode || (wall ? 'wall' : 'pier');
  b.footMode = mode;
  const toe = (g, m) => {
    if (!g.outer || g.m < 0 || steep < 0.5) return;
    const r = m.r,
      edge = down > 0 ? r[1] : r[0];
    let t = g.top - 0.95,
      e = edge - down * 0.3;
    for (let i = 0; i < 2; i++) {
      const ln = R.r(0.8, 1.3),
        u0 = Math.min(e, e + down * ln),
        u1 = Math.max(e, e + down * ln);
      const v0 = r[2] + R.r(-0.6, 0.5),
        v1 = r[3] - R.r(-0.1, 0.4);
      const gq = F.g(e + down * ln, (v0 + v1) / 2);
      if (t - gq < 0.3) {
        t = gq + 0.35;
        if (t > g.top - 0.6) break;
      }
      if (t - gq > 4) break;
      mass(K, F, [u0, u1, v0, v1], t, {
        R,
        tone: tone * 0.92,
        lod: close ? 2 : 0,
        cap: 0,
        steps: 0,
        head: g.top,
        course: 0.55,
        alongV: true,
        kind: i ? null : 'pedestal-step',
        maxLay: 3,
      });
      e += down * (ln - 0.15);
      t -= R.r(0.55, 0.8);
    }
  };
  if (mode === 'wall' && level.length === G.length) {
    const hu = 0.45 + clamp(b.H / 30) * 0.1;
    const r = [-hu, hu, G[0].v0 + 0.2, G[G.length - 1].v1 - 0.2];
    const piers = G.length < 2 ? [] : G.filter((g, i) => g.outer || Math.abs(g.m) < 1 || (G.length > 5 && i % 2 === 0));
    const hide = (u, v) => piers.some((g) => v > g.v0 + 0.4 && v < g.v1 - 0.4);
    const wr = G.length < 2 ? [-0.6, 0.6, G[0].v0, G[0].v1] : r;
    const wm = mass(K, F, wr, b.base, {
      R,
      tone: tone * 0.95,
      lod: close ? (west ? 2 : 1) : 0,
      kind: 'footing',
      stepKind: 'pedestal-step',
      cap: 0.3,
      first: 1,
      every: 2,
      steps: 2,
      hide,
      grow: [down < 0 ? 0.38 : 0.15, down > 0 ? 0.38 : 0.15, G.length < 2 ? 0.25 : 0.1, G.length < 2 ? 0.25 : 0.1],
    });
    if (G.length < 2) {
      G[0].m_ = wm;
      G[0].hu = 0.6;
    }
    for (const g of piers) {
      const pr = [-g.hu, g.hu, g.v0, g.v1];
      g.m_ = mass(K, F, pr, b.base + 0.015, {
        R,
        tone: tone * R.r(0.98, 1.1),
        lod: lodFor(g),
        kind: g.outer ? 'pedestal' : null,
        cap: 0.36,
        first: 1,
        every: 2,
        steps: 3,
        grow: growFor(g),
        cast: g.outer,
        alongV: true,
      });
      toe(g, g.m_);
    }
    if (close)
      toes(K, F, R, [-1.0, 1.0, r[2] + (r[3] - r[2]) * 0.4, r[3] + 0.3], b.base, west ? 12 : 6, rtone, {
        face: down > 0 ? 0.6 : 2.5,
        drifts: 3,
        r: 0.36,
      });
  } else {
    for (const g of G) {
      const h = g.top - g.lo;
      const pr = [-g.hu, g.hu, g.v0, g.v1];
      g.m_ = mass(K, F, pr, g.top, {
        R,
        tone: tone * R.r(0.93, 1.1),
        lod: lodFor(g),
        kind: 'pedestal',
        stepKind: g.outer ? 'pedestal-step' : null,
        cap: g.outer ? 0.38 : 0.32,
        first: h > 2.6 ? 2 : 1,
        every: 2,
        steps: 3,
        grow: growFor(g, g.outer ? 1.15 : 0.9),
        cast: g.outer,
        alongV: g.v1 - g.v0 > 2 * g.hu * 0.9,
      });
      toe(g, g.m_);
    }
    for (let i = 0; i + 1 < G.length; i++) {
      const p = G[i],
        q = G[i + 1];
      if (p.top !== q.top || q.v0 - p.v1 > 4.5) continue;
      const gm = F.g(0, (p.v1 + q.v0) / 2),
        t = Math.min(p.top - 0.8, gm + 0.6);
      if (t - gm < 0.25) continue;
      mass(K, F, [-0.42, 0.42, p.v1 - 0.1, q.v0 + 0.1], t, {
        R,
        tone: tone * 0.88,
        lod: close && q.m > -2 && west ? 1 : 0,
        cap: 0,
        steps: 0,
        head: p.top,
        course: 0.55,
        kind: 'footing',
      });
    }
    if (close)
      for (const g of G)
        if (g.m > -2 && (west || g.outer))
          toes(K, F, R, g.m_.r, g.top, g.outer ? 8 : 3, rtone, {
            face: down > 0 ? 0.9 : 2.2,
            r: g.outer ? 0.38 : 0.28,
          });
  }
  if (!close && D.footRocks) {
    const g = G[G.length - 1];
    for (let i = 0; i < 2; i++) {
      const u = R.s(1.2),
        v = g.v1 + 0.6 + R() * 0.8;
      if (F.g(u, v) < g.top - 0.5) rock(K, F, R, u, v, R.r(0.55, 0.85), rtone, true);
    }
  }
  if (close)
    for (const g of G) {
      if (g.m < -1 || (!west && !g.outer)) continue;
      const f = g.f.find((q) => q.outer) || g.f[g.f.length - 1];
      anchor(K, b, f.l, g.top, f.w || A, g.hu, !!f.outer, R);
      if (f.outer && g.top - g.lo > 1.6 && S.stains < 16 && R() < 0.6) {
        S.stains++;
        K.stain(F.P(g.hu, f.l, g.top - 0.3), 0.5, 2.5, 1, 0.7);
      }
    }
  S.list.push({ b, G, shade, tone, mode });
  W.R = keepR;
}
function lowerFrame(K, b, run, low, R) {
  const { F, ub } = b,
    { A, SILL, M } = K,
    P = F.P,
    CH = { shape: SHAPE.TIE, skip: 1 };
  const feet = run.flatMap((g) => g.f),
    fall = b.base - low,
    n = Math.max(1, Math.round(fall / K.PITCH));
  const at = (f, y) => (f.outer ? Math.sign(f.l) * ub(y) : f.l);
  for (let i = 0; i < n; i++) {
    const ya = b.base - (fall * i) / n,
      yb = b.base - (fall * (i + 1)) / n + SILL,
      last = i === n - 1;
    const ps = feet.map((f) => [at(f, yb), yb, at(f, ya), ya]);
    if (ps.length === 1) {
      const f = feet[0],
        sg = -Math.sign(f.l) || 1,
        l2 = at(f, ya) + sg * 1.3;
      ps.push([l2, yb, l2, ya]);
      if (f.l > 0) ps.reverse();
    }
    for (const [l0, , l1] of ps)
      M(l0 !== l1 ? 'batter' : 'post', P(0, l0, yb), P(0, l1, ya), A, A, F.H, {
        ...CH,
        cut0: UP,
        cut1: UP,
        foot: last ? 1 : 0.5,
      });
    const la = Math.min(...ps.map((p) => p[0])),
      lc = Math.max(...ps.map((p) => p[0]));
    M('sill', P(0, la - 0.4, yb - SILL / 2), P(0, lc + 0.4, yb - SILL / 2), SILL, A, UP, {
      ...CH,
      creo: 0.35,
      foot: last ? 1 : 0,
    });
    if (ya - yb > 1.3 && lc - la > 1) {
      const t = K.D.bt || 0.11,
        w = K.D.bw || 0.27,
        sg = (i + b.idx) % 2 ? 1 : -1;
      const Q = (k) => (u, v) => P(k * (A / 2 + t / 2), u, v),
        e0 = yb + 0.25,
        e1 = ya - 0.25;
      const p0 = ps[0],
        p1 = ps[ps.length - 1],
        x = (p, y) => lerp(p[0], p[2], (y - yb) / (ya - yb));
      K.lap('sway', Q(sg), mul(F.H, sg), x(p0, e0), e0, x(p1, e1), e1, t, w, null, { e0: 0.2, opt: CH });
      if (ya - yb > 2.2)
        K.lap('sway', Q(-sg), mul(F.H, -sg), x(p1, e0), e0, x(p0, e1), e1, t, w, null, { e0: 0.2, opt: CH });
    }
    if (last) {
      const g0 = run[0],
        g1 = run[run.length - 1];
      g0.v0 = Math.min(g0.v0, la - 0.6);
      g1.v1 = Math.max(g1.v1, lc + 0.6);
      for (const g of run) {
        const [lo, hi] = ground(F, [-0.5, 0.5, g.v0, g.v1]);
        g.lo = lo;
        g.hi = hi;
        g.f = g.f.map((f) => ({ ...f, l: at(f, yb) }));
      }
    }
  }
}
export function dressSpan(K) {
  if (K.D.footDress === 0) return;
  dressFittings(K);
}
export function footEnds(K) {
  const { W, E, G, frameAt, X0, X1, D } = K,
    ends = [];
  state(K);
  const keepR = W.R;
  for (const [s0, dir] of [
    [X0, -1],
    [X1, 1],
  ]) {
    if (dir < 0 && K.abut) {
      ends.push(K.abut);
      continue;
    }
    const R = (W.R = rng(keyOf('end' + dir)));
    const s = s0 + dir * 0.28,
      w = 2.75,
      wtop = -DROP + 0.02,
      F = frameAt(s);
    let back = 1.1;
    while (back < 8 && G(s + dir * back, 0) < -DROP - 0.35) back += 0.25;
    back = Math.max(1.1, back + (back > 1.1 ? 1.0 : 0));
    const lod = K.close(s0) ? 2 : 0;
    const shade = shadeOf(K, F.P(-dir * 1, w + 0.5, wtop - 1));
    const tone = D.footTone * lerp(1, D.footLift, shade * 0.8),
      rtone = D.footRock * lerp(1, 1.5, shade);
    const U = (a, c) => [Math.min(dir * a, dir * c), Math.max(dir * a, dir * c)];
    const [a, c] = U(0, back);
    const [lo] = ground(F, [a, c, -w, w]);
    const bot = Math.min(wtop - 2, lo - 2.6);
    core(K, F, [a + 0.08, c - 0.08, -w + 0.08, w - 0.08], wtop, bot, {
      tone: tone * (lod ? 0.85 : 1),
      seed: R(),
      course: 0.45,
      back: lod ? 1 : 0,
    });
    record(K, F, [a, c, -w, w], wtop, bot, 'backwall');
    const skin = (r, top, alongV, o = {}) =>
      mass(K, F, r, top, { R, tone, lod, alongV, cap: 0, steps: 0, course: 0.42, embed: 2.2, ...o });
    if (lod) {
      skin([...U(-0.04, 0.5), -w, w], wtop - 0.02, true);
      for (const sd of [-1, 1])
        skin([...U(0.5, back), Math.min(sd * (w - 0.5), sd * w), Math.max(sd * (w - 0.5), sd * w)], wtop - 0.02, false);
    }
    for (const sd of [-1, 1]) {
      const v0 = Math.min(sd * (w - 0.45), sd * (w + 0.12)),
        v1 = Math.max(sd * (w - 0.45), sd * (w + 0.12));
      mass(K, F, [...U(0.1, back + 0.4), v0, v1], wtop + 0.32, {
        R,
        tone: tone * 1.05,
        lod,
        alongV: false,
        cap: 0.3,
        stop: wtop - 0.05,
        steps: 0,
        lip: 0.06,
      });
    }
    const eb = [...(K.near || []), ...(K.far || [])].find((q) => Math.abs(q.s - s0) < 0.5);
    const seatTop = eb && !eb.masonry ? eb.base : eb ? K.STR_BOT - 0.15 : K.CAP_BOT - 0.6;
    const sw = Math.max(w + 0.15, eb ? eb.ub(seatTop) + 0.9 : 0);
    const seat = [...U(-1.25, 0.4), -sw, sw];
    const [slo] = ground(F, seat);
    if (seatTop - slo > 0.3) {
      const st = eb && eb.masonry ? seatTop - 0.3 : seatTop - 0.02;
      const m = mass(K, F, seat, st, {
        R,
        tone,
        lod,
        alongV: true,
        cap: 0.34,
        first: 1,
        every: 2,
        steps: 3,
        kind: 'footing',
        stepKind: 'pedestal-step',
        head: st,
        grow: [dir < 0 ? 0 : 0.35, dir > 0 ? 0 : 0.35, 0.25, 0.25],
      });
      if (lod) toes(K, F, R, m.r, st, 12, rtone, { face: dir < 0 ? 0.6 : 2.5, drifts: 3, r: 0.36 });
    }
    for (const l of [-1, 0.1, 1]) K.stain(F.P(0, l, wtop), 0.7, 3, l !== 0.1, 0.7);
    ends.push({ s, back: s + dir * 0.25, fill: s + dir * back, dir, wings: {} });
    for (const sd of [-1, 1]) {
      const ang = 0.75,
        ca = Math.cos(ang),
        sa = Math.sin(ang);
      const Uw = nrm(add(mul(F.H, dir * ca), mul(F.R, sd * sa))),
        Vw = nrm(add(mul(F.H, -dir * sa), mul(F.R, sd * ca)));
      const o = F.P(dir * Math.min(back - 0.6, 1.2), sd * (w - 0.3), 0);
      const Wf = turned(K, s, o, Uw, Vw);
      let t = 0,
        y = wtop + 0.2;
      for (let k = 0; k < 6; k++) {
        const ln = R.r(1.3, 1.7),
          g = Math.max(Wf.g(t + ln * 0.5, 0), Wf.g(t + ln, 0.6));
        if (k > 1 && y - g < 0.25) break;
        if (k > 1) y = Math.max(y, Math.min(y + 0.3, g + 0.5));
        mass(K, Wf, [t - 0.1, t + ln, -0.42, 0.42], y, {
          R,
          tone: tone * R.r(0.95, 1.05),
          lod,
          alongV: false,
          cap: 0.28,
          first: 2,
          every: 2,
          steps: 2,
          grow: [0, 0.15, 0.12, 0.22],
          kind: 'wing',
          embed: 2.2,
          course: 0.42,
        });
        if (lod && k % 2 === 0) toes(K, Wf, R, [t, t + ln, -0.5, 0.6], y, 4, rtone, { face: 1.57, drifts: 1 });
        t += ln - 0.05;
        y -= R.r(0.45, 0.6);
      }
      ends[ends.length - 1].wings[sd] = t;
    }
  }
  W.R = keepR;
  E.ballastGap = [ends[0].back, ends[1].back];
  E.ends = ends;
  E.walled = (s) => ends.some((e) => (s - e.s) * e.dir > -8 && (s - e.fill) * e.dir < 3);
}
export function footAnchor(K, a, b) {
  {
    const F = a.F,
      L = b.s - a.s,
      w = Math.max(a.ub(a.base), a.rig ? a.rig.u1 : 0) + 0.7;
    let lo = 1e9;
    for (const u of [-1, L / 2, L + 1]) for (const v of [-w, 0, w]) lo = Math.min(lo, F.g(u, v));
    const h = a.base - lo,
      dep = clamp(h + 3, 4, 10),
      close = K.close(a.s);
    const o = {
      batter: 1 / 12,
      course: 0.5,
      coping: 0.4,
      relief: close ? true : 2,
      calm: 1,
      tone: 0.88,
      keep: K.KEEP2,
      depth: dep,
    };
    K.stone(F, -0.9, L + 0.9, -w, w, a.base, { ...o, kind: 'anchor-pier' });
    if (h > 2.4)
      K.stone(F, -1.4, L + 1.4, -w - 0.5, w + 0.5, a.base - Math.min(1.8, h * 0.5), {
        ...o,
        kind: 'anchor-step',
        relief: 2,
        coping: 0.3,
      });
  }
}
