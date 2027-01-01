//
//
//
import { MAT, SHAPE, CL, add, sub, mul, mad, dot, cross, nrm, mix, clamp, lerp, sstep, rng, keyOf, UP } from './kit.js';

/* 
                                                                                                              
                                                                                     
 */
export function pack(K, role, a, b, across, na, nd, wa, wd, o = {}) {
  const { ga = 0.06, gd = 0.05, far = false, lod = true, ...q } = o;
  const ax = nrm(sub(b, a)),
    N = nrm(mad(across, ax, -dot(across, ax))),
    Dn = cross(ax, N);
  const TA = na * wa + (na - 1) * ga,
    TD = nd * wd + (nd - 1) * gd;
  const slide = (off, n) => (n && Math.abs(dot(ax, n)) > 0.3 ? -dot(off, n) / dot(ax, n) : 0);
  const seed0 = q.seed ?? K.R();
  let face;
  if (!lod || na * nd === 1)
    return K.M(role, a, b, TA, TD, N, { ...q, seed: seed0, ply: [na, nd], gap: Math.min(0.1, Math.max(ga, gd)) });
  for (let i = 0; i < na; i++)
    for (let j = 0; j < nd; j++) {
      const outer = i === na - 1,
        edge = i === 0 || outer;
      if (!edge && j) continue;
      const off = add(
        mul(N, (i - (na - 1) / 2) * (wa + ga)),
        edge ? mul(Dn, (j - (nd - 1) / 2) * (wd + gd)) : [0, 0, 0],
      );
      const A0 = mad(add(a, off), ax, slide(off, q.cut0)),
        B0 = mad(add(b, off), ax, slide(off, q.cut1));
      const m = K.M(role, A0, B0, wa, edge ? wd : TD, N, {
        cl: far && outer ? CL.MAIN : CL.NEAR,
        skip: 1,
        inner: !outer,
        ...q,
        seed: (seed0 + j * 0.137 + i * 0.291) % 1,
      });
      if (outer) face = m;
    }
  const pw = far ? TA - wa - ga : TA,
    pc = far ? mul(N, -(wa + ga) / 2) : [0, 0, 0];
  if (pw > 0.05 && face) {
    const px = K.proxy(add(a, pc), add(b, pc), pw, TD, N, face);
    if (px) {
      px.cut = face.cut.slice();
      px.ply = [far ? na - 1 : na, nd];
      px.gap = Math.min(0.1, Math.max(ga, gd));
    }
  }
  return face;
}

/*                                                            */
export function storeys(K, low, exact = false) {
  const { CAP_BOT, line } = K;
  low = Math.min(low, CAP_BOT - 1.2);
  let n = 0;
  while (line(n + 1) >= low - 0.01 && n < 60) n++;
  const rem = line(n) - low,
    L = [CAP_BOT];
  for (let j = 1; j <= n; j++) L.push(line(j));
  if (exact && n > 1 && rem <= 1.0) {
    L[n] = low;
    return L;
  }
  if (n === 0 || rem > 2.6) L.push(low);
  else if (rem > 1.0 && n > 1) {
    L[n] = (line(n - 1) + low) / 2;
    L.push(low);
  }
  return L;
}

//
export const IRON_KEEP = [0.4, 0.95];
/*                                                           */
export function mark(m, c, N) {
  if (!m) return;
  const q = sub(c, m.o);
  (m.bolts ||= []).push([dot(q, m.ax), dot(q, m.ay), dot(q, m.az), dot(N, m.ay), dot(N, m.az)]);
}
/*                                                           */
export function strap(K, c, A, N, l, w, host, o = {}) {
  const t = 0.05;
  const p = K.W.part(SHAPE.TIE, MAT.IRON, mad(mad(c, N, t / 2 - 0.005), A, -l / 2), A, N, l, t / 2, w / 2, {
    cl: CL.MID,
    keep: IRON_KEEP,
    small: 1,
    s: host?.s ?? K.s,
    vis1: 1,
    seed: K.R(),
    host: host || null,
    cast: o.cast ?? 1,
    shadow: false,
    still: 1,
    quiet: 1,
  });
  mark(host, c, N);
  const nb = o.bolts ?? 2,
    side = cross(A, N);
  for (let i = 0; i < nb; i++)
    K.pin(
      mad(
        mad(mad(c, N, t - 0.005), A, nb === 1 ? 0 : (i / (nb - 1) - 0.5) * (l - Math.min(0.26, l * 0.4))),
        side,
        nb > 2 ? (i % 2 ? 1 : -1) * w * 0.18 : 0,
      ),
      N,
      host,
      0.05,
    );
  return p;
}
/*                                                                                              */
export function yoke(K, c, ax, N, ta, td, host, w = 0.16) {
  mark(host, mad(c, N, ta / 2), N);
  return K.W.part(SHAPE.TIE, MAT.IRON, mad(c, ax, -w / 2), ax, N, w, ta / 2 + 0.03, td / 2 + 0.03, {
    cl: CL.MID,
    keep: IRON_KEEP,
    small: 1,
    s: host?.s ?? K.s,
    vis1: 1,
    seed: K.R(),
    host: host || null,
    cast: 1,
    shadow: false,
    still: 1,
    quiet: 1,
  });
}
/*                                                      */
export function scab(K, c, A, N, l, w, o = {}) {
  const t = o.t ?? 0.09,
    cc = mad(c, N, t / 2 - 0.005);
  const m = K.M(o.role || 'block', mad(cc, A, -l / 2), mad(cc, A, l / 2), t, w, N, {
    flat: 1,
    skip: 1,
    cl: CL.MID,
    keep: [0.35, 0.95],
    s: o.s ?? K.s,
    onto: 1,
    ...(o.q || {}),
  });
  const side = cross(A, N);
  for (let i = 0; i < 4; i++)
    K.pin(mad(mad(mad(cc, N, t / 2), A, (i / 3 - 0.5) * (l - 0.34)), side, (i % 2 ? 1 : -1) * w * 0.2), N, m, 0.05);
  mark(o.host, c, N);
  return m;
}

//
//
//
export const SCHEMES = [
  { pitch: 5.8, pat: 'x', belt: 3, bw: 0.5, gw: 0.46, tone: 1.0, silver: 0.0, plinth: 6, base: 'piers', sister: 3 },
  {
    pitch: 6.4,
    pat: 'twin',
    belt: 3,
    bw: 0.52,
    gw: 0.48,
    tone: 0.95,
    silver: -0.05,
    plinth: 8,
    base: 'walls',
    sister: 3,
  },
  { pitch: 5.8, pat: 'chevron', belt: 3, bw: 0.5, gw: 0.44, tone: 1.04, silver: 0.06, plinth: 7, base: 'piers' },
  { pitch: 6.0, pat: 'check', belt: 2, bw: 0.44, gw: 0.42, tone: 0.97, silver: -0.03, plinth: 5, base: 'walls' },
  { pitch: 5.4, pat: 'knee', belt: 3, bw: 0.44, gw: 0.42, tone: 1.03, silver: 0.04, plinth: 3.5, base: 'piers' },
  { pitch: 5.0, pat: 'x', belt: 3, bw: 0.42, gw: 0.42, tone: 1.0, silver: 0.0, plinth: 2, base: 'bench' },
];
export function schemeFor(K, i) {
  const o = K.D.schemes?.[i] || {};
  return { ...SCHEMES[(o.from ?? i) % SCHEMES.length], ...(K.D.all || {}), ...o };
}

/*                                                                     */
function fill(pat, e, k, nb, nC, belt) {
  const edge = e === 0 || e === nb - 1,
    left = e < (nb - 1) / 2,
    mid = nb % 2 === 1 && e === (nb - 1) / 2;
  const zig = k % 2 ? '/' : '\\',
    zig2 = k % 2 ? '\\' : '/';
  if (k === 0 || k >= nC - 1) return 'x';
  const tier = Math.floor((k - 1) / belt),
    r = (k - 1) % belt;
  switch (pat) {
    case 'twin': //
      if (nb < 3) return r === 1 ? zig : 'x';
      if (edge) return 'x';
      if (r === belt - 1) return 'x';
      return mid ? (r === 0 ? 'o' : 'v') : left ? zig : zig2;
    case 'chevron': //
      if (r === belt - 1) return 'x';
      if (mid) return 'v';
      return left ? '/' : '\\';
    case 'check':
      return (e + k) % 2 === 0 ? 'x' : e % 2 ? zig : zig2;
    case 'knee':
      return r === 0 ? 'k' : 'x';
    case 'full':
      return 'x';
    default:
      if (nb > 2 && !edge && r !== belt - 1) return tier % 2 ? 'v' : zig;
      if (r === 0 && nb > 2 && tier % 2) return left ? '/' : '\\';
      if (r === 1 && nb === 2) return (e === 0) === (tier % 2 === 0) ? '/' : '\\';
      return 'x';
  }
}

//
/*                                                                               */
export function pedestal(K, F, x, l, hu, hv, top, o = {}) {
  const { W, D } = K;
  let lo = 1e9;
  for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) lo = Math.min(lo, F.g(x + i * (hu + 1), l + j * (hv + 1)));
  const { spalls, step, ...rest } = o;
  const h = top - lo;
  const so = {
    batter: 1 / 9,
    course: 0.55,
    coping: 0.5,
    kind: 'pedestal',
    keep: [0.2, 0.85],
    embed: 2.5,
    relief: false,
    calm: 1,
    ...rest,
  };
  if (h + so.embed > 17) so.depth = h + so.embed + 1.5;
  const r = K.stone(F, x - hu, x + hu, l - hv, l + hv, top, so);
  if (h > 4 && step !== 0) {
    const d = step ?? Math.min(h * 0.5, 6),
      g = 0.4 + d * so.batter;
    const s2 = { ...so, noCoping: true, course: 0.62, batter: 1 / 8, relief: false, kind: so.kind + '-step', depth: 0 };
    if (h - d + 3 > 17) s2.depth = h - d + 4;
    K.stone(F, x - hu - g, x + hu + g, l - hv - g, l + hv + g, top - d, s2);
  }
  if (spalls !== 0 && D.spalls !== 0) {
    const R = rng(keyOf('spall' + Math.round((F.s + x) * 7 + l * 13)));
    for (let i = 0; i < (spalls ?? 5); i++) {
      const an = R() * 6.283,
        rr = 0.35 + 0.7 * R() ** 2,
        d = 0.8 + 2.2 * R() + h / 8;
      const px = x + Math.cos(an) * (hu + d),
        pl = l + Math.sin(an) * (hv + d),
        g = F.g(px, pl);
      if (g > top - 0.4) continue;
      const p = F.P(px, pl, g + rr * 0.1),
        b = R() * 6.283,
        ax = nrm([Math.cos(b), R.s(0.3), Math.sin(b)]),
        ln = rr * R.r(1.6, 2.4);
      W.part(
        R() < 0.7 ? SHAPE.CHUNK : SHAPE.LUMP,
        MAT.ROCK,
        mad(p, ax, -ln / 2),
        ax,
        [R.s(0.4), 1, R.s(0.4)],
        ln,
        rr * R.r(0.55, 0.8),
        rr,
        {
          cl: rr > 0.6 ? CL.MAIN : CL.MID,
          keep: rr > 0.6 ? undefined : [0.4, 0.9],
          flex: null,
          s: F.s + x,
          seed: R(),
          gnd: p[1] - 0.5 - rr * 0.5,
          tone: R.r(0.45, 0.65),
          wear: 0.8,
          rubble: 1,
        },
      );
    }
  }
  return r;
}

//
/* 
                                                                                                
                                                                                           
                                                                                           
 */
export function planFrame(
  K,
  {
    F,
    x0,
    x1,
    nb,
    r0,
    r1,
    u0,
    bat,
    la = 0.36,
    gap = 0.07,
    TS = 0.4,
    flare = 0,
    wflare = 0,
    tag,
    clear = 1.0,
    minFoot = -1e9,
    scheme = SCHEMES[0],
    head = 0,
    level = false,
    maxFoot = 1e9,
    split = false,
    bow = 0,
  },
) {
  const { CAP_BOT, D } = K;
  const dep = (y) => Math.max(0, CAP_BOT - y);
  //
  const pr = (d) => d + bow * d * (1 - sstep(0, 90, d));
  const sp = (r, y) => {
    const d = dep(y);
    return r * pr(d) * (1 - flare * 0.5 + flare * sstep(0, 80, d));
  };
  const fx = (e, y) => lerp(x0 - sp(r0, y), x1 + sp(r1, y), e / nb);
  const fw = (y) => {
    const d = dep(y);
    return u0 + bat * pr(d) * (1 - wflare * 0.4 + wflare * 0.8 * sstep(0, 80, d));
  };
  const oL = la + gap / 2,
    oT = la + gap / 2;
  const feet = [];
  for (let e = 0; e <= nb; e++) {
    let y = Math.min(CAP_BOT - 3, F.g(fx(e, CAP_BOT), 0) + 1),
      hi = 0,
      lo = 0;
    for (let it = 0; it < 5; it++) {
      hi = -1e9;
      lo = 1e9;
      for (const l of [-1, -0.6, -0.2, 0.2, 0.6, 1])
        for (const dx of [-1, 1]) {
          const g = F.g(fx(e, y) + dx, l * fw(y));
          hi = Math.max(hi, g);
          lo = Math.min(lo, g);
        }
      y = Math.min(CAP_BOT - 2, maxFoot, Math.max(minFoot, hi + clear + TS));
    }
    feet.push({ hi, lo, y });
  }
  //
  const ys = feet.map((f) => f.y).sort((a, b) => a - b),
    lowest = ys[0],
    highest = ys[ys.length - 1],
    mid = ys[ys.length >> 1];
  const lift = Math.min((D.plinthK ?? 1) * scheme.plinth, Math.max(0, (CAP_BOT - mid) * 0.2));
  for (const f of feet) f.want = Math.min(CAP_BOT - 3, f.y + lift * (scheme.base === 'bench' ? 0 : 0.6));
  if (scheme.base !== 'bench') {
    const lv = mid + lift;
    if (highest - lowest < 5 || (level && highest - lv < 2)) {
      const w = Math.max(highest, lv);
      for (const f of feet) f.want = Math.min(CAP_BOT - 3, w);
    } else if (level) {
      for (const f of feet) f.want = Math.min(CAP_BOT - 3, Math.max(f.y + 2, lv));
    } else {
      for (let e = 0; e < nb; e += 2) {
        const w = Math.max(feet[e].want, feet[e + 1].want);
        feet[e].want = feet[e + 1].want = w;
      }
      if (nb % 2 === 0) feet[nb].want = Math.max(feet[nb].want, feet[nb - 1].want - scheme.pitch * 2);
    }
  }
  const h1 = head || scheme.pitch,
    top = CAP_BOT - h1;
  split = split || h1 > (D.splitOver ?? 8);
  const shallow = Math.max(...feet.map((f) => f.want));
  const n0 = Math.max(1, Math.round((top - shallow) / scheme.pitch)),
    pitch = clamp((top - shallow) / n0, scheme.pitch * 0.8, scheme.pitch * 1.25);
  const k1 = split ? 2 : 1;
  const line = (k) => (k <= 0 ? CAP_BOT : k < k1 ? CAP_BOT - h1 / 2 : top - (k - k1) * pitch);
  for (const f of feet) {
    f.nn = Math.max(1, k1 + Math.floor((top - f.want) / pitch + 0.3));
  }
  //
  if (scheme.base !== 'bench' && nb >= 2)
    for (let e = 0; e <= nb; e++) {
      const f = feet[e],
        a = feet[e - 1],
        b = feet[e + 1];
      if ((a && a.nn === f.nn) || (b && b.nn === f.nn)) continue;
      const o = [a, b].filter(Boolean).sort((p, q) => Math.abs(p.nn - f.nn) - Math.abs(q.nn - f.nn))[0];
      if (f.nn === o.nn + 1 || (f.nn === o.nn - 1 && line(o.nn) > f.hi + 0.6)) f.nn = o.nn;
      else if (f.nn === o.nn - 1 && nb >= 3) o.nn = f.nn;
    }
  for (const f of feet) {
    const n = f.nn;
    f.L = Array.from({ length: n + 1 }, (_, k) => line(k));
    if (top - f.want < 1.5) f.L = [CAP_BOT, Math.min(f.want, CAP_BOT - 1.2)];
    f.foot = f.L[f.L.length - 1];
    f.base = f.foot - TS - 0.36;
    f.n = f.L.length - 1;
  }
  const low = feet.reduce((a, b) => (b.foot < a.foot ? b : a));
  const stations = Array.from({ length: nb + 1 }, (_, e) => F.s + lerp(x0, x1, e / nb));
  let nC = 0;
  while (feet.every((f) => f.n > nC && Math.abs(f.L[nC + 1] - feet[0].L[nC + 1]) < 0.01)) nC++;
  return {
    panels: nb,
    scheme,
    pitch,
    line,
    k1,
    nC,
    through: false,
    F,
    P: F.P,
    x0,
    x1,
    nb,
    r0,
    r1,
    u0,
    bat,
    la,
    gap,
    oL,
    oT,
    TS,
    fx,
    fw,
    feet,
    L: low.L,
    n: low.n,
    foot: low.foot,
    base: low.base,
    H: CAP_BOT - low.foot,
    stations,
    tag,
    lenT: x1 - x0,
    seats: {},
  };
}

//
/*                                                                                                      */
export function buildFrame(K, t, o = {}) {
  const { W, M, lap, D, CAP_BOT, CAP_TOP, CAP_D } = K;
  //
  if (t.scheme.base !== 'bench' && D.sink !== 0) {
    const feet = t.feet.map((f) => ({ ...f, L: f.L.slice() }));
    const drop = feet.map((f) => {
      const free = f.foot - f.hi - (D.sink ?? 3);
      return Math.min(free, Math.floor(free / (t.pitch * 0.8)) * t.pitch);
    });
    feet.forEach((f, e) => {
      let room = drop[e];
      //
      for (const j of [e - 1, e + 1])
        if (feet[j] && Math.abs(t.feet[j].foot - f.foot) < 0.01 && drop[j] < room && room - drop[j] < 3) room = drop[j];
      const m = Math.round(room / t.pitch);
      for (let i = 1; i <= m; i++) f.L.push(f.foot - (room * i) / m);
      if (m) {
        f.foot -= room;
        f.base -= room;
        f.n += m;
      }
    });
    t = { ...t, feet, n: Math.max(...feet.map((f) => f.n)), foot: Math.min(...feet.map((f) => f.foot)) };
  }
  const { F, P, nb, fx, fw, feet, TS, la, gap, oL, oT, n, nC, scheme: S } = t;
  const seatOf = (e) => (t.through ? undefined : t.seats[e]);
  const sm = F.s + (t.x0 + t.x1) / 2;
  const nearK = o.nearK ?? 4,
    detK = o.detK ?? 2;
  K.at(t.tag, sm);
  K.env = t.env = { hw: fw, top: CAP_BOT, tower: 1, frame: t, tone: S.tone, silver: S.silver };
  const sOf = (e) => t.stations[e];
  const nIn = clamp(Math.round((fw(t.foot) - 0.8) / 3.2), 2, 4);
  const iu = (f, sd, y) => sd * lerp(0.8, fw(y), f);
  const inner = (y) => {
    const out = [0];
    const room = fw(y) - 0.8;
    const m = Math.floor(room / 2.4);
    const step = m >= nIn - 1 ? 1 : m >= 1 ? Math.ceil(nIn / 2) : 99;
    for (let j = step; j < nIn; j += step) out.push(j / nIn);
    return out;
  };
  foundation(K, t, o);
  const flex = [F.o[1] - 24, 1 / 25];
  W.flex = flex;
  const capW = Math.max(2.7, t.u0 + oL + 0.4);
  for (let e = 0; e <= nb; e++) {
    const x = fx(e, CAP_BOT),
      s = sOf(e);
    if (seatOf(e) !== undefined) continue;
    const corner = e === 0 || e === nb;
    if (corner && t.through && t.seats[e] !== undefined) {
      //
      const g = t.gauge || 2.2,
        ci = g - 0.55,
        co = g + 0.55;
      for (const [a, b] of [
        [co, capW],
        [-ci, ci],
        [-capW, -co],
      ])
        for (const q of [-1, 1])
          M(
            'cap',
            P(x + (q * (la + gap)) / 2, a, CAP_TOP - CAP_D / 2),
            P(x + (q * (la + gap)) / 2, b, CAP_TOP - CAP_D / 2),
            CAP_D,
            la,
            UP,
            { open: 3, s },
          );
    } else if (corner)
      for (const q of [-1, 1])
        M(
          'cap',
          P(x + (q * (la + gap)) / 2, -capW, CAP_TOP - CAP_D / 2),
          P(x + (q * (la + gap)) / 2, capW, CAP_TOP - CAP_D / 2),
          CAP_D,
          la,
          UP,
          { open: 3, s },
        );
    else
      M('cap', P(x, -capW, CAP_TOP - CAP_D / 2), P(x, capW, CAP_TOP - CAP_D / 2), CAP_D, la + 0.04, UP, { open: 3, s });
    K.solid(P(x, -capW, CAP_TOP - 0.2), P(x, capW, CAP_TOP - 0.2), 0.24);
    K.corbels(s, 1.0, 1.0);
  }
  //
  const RC = rng(keyOf(t.tag + 'camp'));
  const camps = o.camps || [];
  if (!o.camps)
    for (let i = 0; i < (D.camps ?? 3); i++)
      camps.push({ k: 1 + RC.i(Math.max(1, Math.min(n, 10) - 2)), e: RC.i(nb), c: i === 0 ? 2 : 1, h: 1 + RC.i(2) });
  const campOf = (e, k) => {
    for (const c of camps) if (k >= c.k && k < c.k + c.h && e === c.e) return c.c;
    return 0;
  };
  //
  for (let k = 0; k < n; k++) {
    const R = K.at(t.tag + '.' + k, sm, 0);
    K.detail = k < detK ? 1 : 0;
    W.flex = k < 4 ? flex : null;
    const near = k < nearK,
      cheap = near ? {} : { shape: SHAPE.TIE };
    const grow = sstep(2, 12, k); //
    for (let e = 0; e <= nb; e++) {
      const f = feet[e];
      if (k >= f.n) continue;
      let yT = f.L[k] - (k ? TS : 0);
      const yB = f.L[k + 1],
        bottom = k === f.n - 1;
      const corner = e === 0 || e === nb,
        sE = sOf(e),
        sg = e === 0 ? -1 : 1;
      const ext = fw(yB - TS) + oL + (bottom ? 0.3 : 0.45 + R() * 0.15);
      K.run(
        'sill',
        (u) => P(fx(e, yB), u, yB - TS / 2),
        -ext,
        ext,
        near ? 11 : 40,
        TS,
        corner ? 0.7 : 0.44,
        UP,
        { open: 3, s: sE, ...cheap, ...(bottom ? { creo: 0.3, foot: 1 } : {}) },
        R(),
      );
      const seat = seatOf(e);
      if (seat !== undefined) {
        if (yB > seat - 0.5) continue;
        if (yT > seat) yT = seat;
      }
      const hh = yT - yB,
        posts = [],
        fs = inner(yT);
      const open =
        t.through &&
        k < t.k1 &&
        (t.seats[e] !== undefined || t.seats[e - 1] !== undefined || t.seats[e + 1] !== undefined);
      for (const sd of [-1, 1]) {
        const a = P(fx(e, yB), sd * fw(yB), yB),
          b = P(fx(e, yT), sd * fw(yT), yT),
          N = mul(F.R, sd);
        const q = {
          s: sE,
          foot: bottom ? 1 : 0.5,
          ...cheap,
          cut0: UP,
          cut1: UP,
          tone: D.legTone ?? 0.8,
          silver: -0.12,
        };
        let m;
        if (corner) {
          m = pack(K, 'batter', a, b, N, 2, 2, la, la, {
            ...q,
            ...(sd < 0 ? { shape: SHAPE.TIE } : {}),
            ga: gap,
            gd: gap,
            lod: near && sd > 0,
            skip: 1,
          });
          if (k < 3) {
            K.member(a, b, 0.7, 'batter', F.H, m.seed);
            K.solid(a, b, 0.35);
          }
          //
          if (k >= (S.sister ?? 4)) {
            const sh = mul(F.H, -sg * (oT + la / 2 + 0.03));
            M('batter', add(a, sh), add(b, sh), la, oL * 2 - 0.04, F.H, { ...q, skip: 1, shape: SHAPE.TIE });
          }
          if (k >= 9) {
            const sh = mul(N, -(oL + la / 2 + 0.03));
            M('batter', add(a, sh), add(b, sh), la, oT * 2 - 0.04, N, { ...q, skip: 1, shape: SHAPE.TIE });
          }
          if (K.detail && sd > 0) {
            const ax = nrm(sub(b, a));
            for (const u of [0.36, 0.64]) yoke(K, mix(a, b, u), ax, N, oL * 2, oT * 2, m);
            //
            for (const d of [-1, 1])
              strap(
                K,
                add(mad(b, N, oL), add(mul(F.H, (d * (la + gap)) / 2), [0, k ? -0.15 : -0.5, 0])),
                ax,
                N,
                k ? 1.7 : 1.0,
                0.2,
                m,
                { bolts: 1 },
              );
          }
        } else {
          const sh = mul(N, oL - la / 2);
          m = pack(K, 'batter', add(a, sh), add(b, sh), F.H, 2, 1, la, la, {
            ...q,
            ...(sd < 0 ? { shape: SHAPE.TIE } : {}),
            ga: gap,
            lod: near && sd > 0,
            skip: 1,
          });
          if (k < 2 && m) K.member(a, b, 0.6, 'batter', F.H, m.seed);
          if (K.detail && sd > 0) {
            const ax = nrm(sub(b, a));
            yoke(K, add(mix(a, b, 0.5), sh), ax, F.H, oT * 2, la, m, 0.16);
            if (k > 0)
              for (const d of [-1, 1])
                strap(K, add(mad(b, N, oL), add(mul(F.H, (d * (la + gap)) / 2), [0, -0.15, 0])), ax, N, 1.6, 0.18, m, {
                  bolts: 1,
                });
          }
        }
        posts.push([sd * fw(yB), yB, sd * fw(yT), yT]);
        if (!open)
          fs.forEach((fr, j) => {
            const u0 = iu(fr, sd, yB),
              u1 = iu(fr, sd, yT);
            posts.push([u0, yB, u1, yT]);
            if (!corner && (j || k > 2)) return;
            if (j && k > 4 && fs.length > 2 && (j % 2 || fs.length > 3)) return;
            M('post', P(fx(e, yB), u0, yB), P(fx(e, yT), u1, yT), j ? 0.34 : 0.44, (j ? 0.34 : 0.5) + 0.1 * grow, F.H, {
              inner: 1,
              s: sE,
              shape: SHAPE.TIE,
              cut0: UP,
              cut1: UP,
            });
          });
      }
      if (hh < 1.5 || !corner || open) continue;
      const lo = yB + 0.45,
        hi = yT - 0.4,
        bt = 0.16,
        bw = 0.4 + 0.06 * grow;
      const face = (io) => (u, v) => P(fx(e, v) + io * (oT + bt / 2), u, v);
      const wd = 2 * fw(yB),
        nx = clamp(Math.round(wd / (hh * (k < 4 ? 1.5 : 2.4))), 1, k < 4 ? 3 : 2);
      const cuts = nx === 1 ? [-1, 1] : nx === 2 ? [-1, 0, 1] : nx === 3 ? [-1, -0.4, 0.4, 1] : [-1, -0.5, 0, 0.5, 1];
      const at = (c, y) => (c === 0 ? 0 : iu(Math.abs(c), Math.sign(c), y));
      for (let i = 0; i + 1 < cuts.length; i++) {
        const c0 = cuts[i],
          c1 = cuts[i + 1],
          fl = (i + k) % 2;
        const A = at(fl ? c1 : c0, lo),
          B = at(fl ? c0 : c1, hi),
          C2 = at(fl ? c0 : c1, lo),
          D2 = at(fl ? c1 : c0, hi);
        lap('sway', face(sg), mul(F.H, sg), A, lo, B, hi, bt, bw, null, { e0: 0.35, opt: { shape: SHAPE.TIE, s: sE } });
        if (k < 3 || bottom)
          lap('sway', face(-sg), mul(F.H, -sg), C2, lo, D2, hi, bt, bw, null, {
            e0: 0.35,
            opt: { shape: SHAPE.TIE, s: sE },
          });
      }
      if (!bottom && ((k + 1 - t.k1) % S.belt === 0 || k < 2))
        K.run(
          'sash',
          (u) => face(sg)(u, yB - TS / 2),
          -fw(yB) - 0.7,
          fw(yB) + 0.7,
          near ? 11 : 40,
          0.16,
          0.4,
          mul(F.H, sg),
          { flat: 1, s: sE, shape: SHAPE.TIE },
          R(),
        );
    }
  }
  //
  const gt = 0.2,
    bt = 0.17;
  for (const sd of [-1, 1]) {
    const N = nrm(add(mul(F.R, sd), [0, t.bat, 0]));
    const fl = (off) => (x, y) => P(x, sd * (fw(y) + oL + off), y);
    const G = fl(gt / 2);
    const front = sd > 0;
    const girt = (e0, e1, y, k, w, R, th = gt) => {
      const a = fx(e0, y) - (e0 === 0 ? oT + 0.35 + R() * 0.25 : 0),
        b = fx(e1, y) + (e1 === nb ? oT + 0.35 + R() * 0.25 : 0);
      const cheap = k < nearK && front ? {} : { shape: SHAPE.TIE };
      const Gq = th === gt ? G : fl(th / 2);
      const m = K.run(
        'girt',
        (x) => Gq(x, y),
        a,
        b,
        k < nearK && front ? 10 : 40,
        th,
        w,
        N,
        { flat: 1, ...cheap, s: F.s + (a + b) / 2 },
        R(),
      );
      if (K.detail && m) for (let e = e0; e <= e1; e++) K.pin(mad(Gq(fx(e, y), y), N, th / 2), N, m, 0.07);
    };
    //
    const leaf = (p, q, off, w, ps, ext, opt, near) => {
      const du = q[0] - p[0],
        dv = q[1] - p[1],
        L = Math.hypot(du, dv);
      if (L < 0.8) return null;
      const nu = -dv / L,
        nv = du / L,
        eu = du / L,
        ev = dv / L,
        Pl = fl(off + bt / 2);
      if (near && w > 0.34) {
        const hw = w / 2 - 0.012,
          sh = w / 4 + 0.006;
        let m;
        for (const c of [-1, 1])
          m = lap(
            'brace',
            Pl,
            N,
            p[0] + nu * sh * c,
            p[1] + nv * sh * c,
            q[0] + nu * sh * c,
            q[1] + nv * sh * c,
            bt,
            hw,
            c > 0 ? ps : null,
            { e0: ext, opt: { cl: CL.NEAR, skip: 1, ...opt } },
          );
        K.proxy(Pl(p[0] - eu * ext, p[1] - ev * ext), Pl(q[0] + eu * ext, q[1] + ev * ext), bt, w, N, m, {
          s: m?.s,
          ply: [1, 2],
          gap: 0.03,
          flat: 1,
        });
        return m;
      }
      return lap('brace', Pl, N, p[0], p[1], q[0], q[1], bt, w, ps, {
        e0: ext,
        pair: 1,
        opt: w > 0.34 ? { ...opt, ply: [1, 2], gap: 0.03 } : opt,
      });
    };
    const panel = (e, hi, lo, k, kind, R) => {
      if (hi - lo < 1.3 || kind === 'o') return;
      const e1 = e + 1,
        xa = (y) => fx(e, y),
        xb = (y) => fx(e1, y);
      const ps = [
        [xa(lo - 1), lo - 1, xa(hi + 1), hi + 1],
        [xb(lo - 1), lo - 1, xb(hi + 1), hi + 1],
      ];
      const near = k < nearK && front;
      const s = F.s + (xa(lo) + xb(lo)) / 2;
      const grow = sstep(1, 12, k);
      const w = (D.braceW ?? S.bw) * (0.92 + 0.3 * grow) * R.r(0.95, 1.06),
        ext = R.r(0.35, 0.5);
      const opt = { ...(near ? {} : { shape: SHAPE.TIE }), s, camp: campOf(e, k) };
      if (!opt.camp && R() < 0.03) opt.camp = 2;
      const j = () => R.s(0.07);
      const A = [xa(lo), lo + j()],
        B = [xb(hi), hi + j()],
        C = [xb(lo), lo + j()],
        Dd = [xa(hi), hi + j()];
      const In = (x, y, d = 0) => P(x, sd * (fw(y) + oL - 0.19 - d), y);
      const ia = oT - 0.05,
        ib = oT - 0.05;
      let m,
        off = bt;
      if (kind === 'x') {
        const sw = R() < 0.5;
        leaf(sw ? A : C, sw ? B : Dd, 0, w, ps, ext, opt, near);
        m = leaf(sw ? C : A, sw ? Dd : B, bt, w, ps, ext, opt, near);
        off = 2 * bt;
        //
        if (near && K.detail)
          for (const p of sw ? [C, Dd] : [A, B])
            M('block', fl(bt / 2)(p[0], p[1] - 0.3), fl(bt / 2)(p[0], p[1] + 0.3), bt, 0.32, N, {
              s,
              cl: CL.MID,
              keep: [0.3, 0.9],
              skip: 1,
            });
      } else if (kind === '/' || kind === '\\') {
        //
        const [p, q, da, db] = kind === '/' ? [A, B, ia, -ib] : [C, Dd, -ib, ia];
        m = M('strut', In(p[0] + da, p[1] - 0.1), In(q[0] + db, q[1] + 0.15), 0.34, w * 1.15, N, {
          ...opt,
          cut0: F.H,
          cut1: F.H,
        });
        if (front) leaf(p, q, 0, w * 0.8, ps, ext, { ...opt, camp: 0 }, false);
        if (R() < (D.counter ?? 0.15)) {
          const [p2, q2] = kind === '/' ? [C, Dd] : [A, B];
          leaf(p2, q2, bt, w * 0.65, null, ext, { ...opt, shape: SHAPE.TIE }, false);
        }
      } else {
        const y0 = lo - 0.3,
          y1 = hi + 0.25,
          l0 = xa(y0) + ia,
          r0 = xb(y0) - ib,
          l1 = xa(y1) + ia,
          r1 = xb(y1) - ib,
          c = (l1 + r1) / 2;
        const q = { ...opt, cut0: F.H, cut1: UP };
        M('strain', In(l1, y1), In(r1, y1), 0.3, 0.34, N, opt);
        if (kind === 'v') {
          M('strut', In(l0, y0 + 0.1), In(c - 0.2, y1 - 0.17), 0.28, w * 0.9, N, q);
          M('strut', In(r0, y0 + 0.1), In(c + 0.2, y1 - 0.17), 0.28, w * 0.9, N, q);
          M('strut', In(c, y0 - 0.3), In(c, y1 - 0.17), 0.26, 0.3, N, opt);
        } else {
          const r = Math.min(2.0, (r1 - l1) * 0.42),
            yk = y1 - 2.3;
          M('knee', In(xa(yk) + ia, yk), In(l1 + r, y1 - 0.17), 0.26, 0.32, N, q);
          M('knee', In(xb(yk) - ib, yk), In(r1 - r, y1 - 0.17), 0.26, 0.32, N, q);
          if (yk - lo > 1.2) leaf(A, [xb(yk), yk], 0, w * 0.8, ps, ext, opt, false);
        }
      }
      if (m && K.detail && front && kind === 'x') {
        const c = fl(off)((xa(lo) + xb(hi)) / 2, (lo + hi) / 2);
        strap(K, c, m.ax, N, 0.6, 0.4, m, { bolts: 2 });
        if (R() < 0.18)
          scab(K, mad(mad(m.o, m.ax, m.L * 0.25), N, bt / 2), m.ax, N, 1.6, w * 0.8, {
            role: 'brace',
            host: m,
            s,
            q: { camp: 1 },
          });
      }
    };
    for (let k = 0; k < n; k++) {
      const R = K.at(t.tag + 'f' + sd + '.' + k, sm);
      K.detail = k < detK && front ? 1 : 0;
      W.flex = k < 4 ? flex : null;
      const gw = S.gw * (0.92 + 0.2 * sstep(1, 12, k));
      for (let e = 0; e < nb;) {
        const ok = (i) => i < nb && k < feet[i].n && k < feet[i + 1].n;
        if (!ok(e)) {
          e++;
          continue;
        }
        const yB = Math.max(feet[e].L[k + 1], feet[e + 1].L[k + 1]);
        let e1 = e + 1;
        while (ok(e1) && Math.abs(Math.max(feet[e1].L[k + 1], feet[e1 + 1].L[k + 1]) - yB) < 0.01) e1++;
        const isBelt = (j) => j === t.k1 || (j > t.k1 && (j - t.k1) % S.belt === 0) || (j > 1 && j < t.k1);
        const belt = isBelt(k + 1);
        const last = feet.slice(e, e1 + 1).some((f) => k >= f.n - 1);
        girt(e, e1, yB + gw / 2, k, gw, R);
        if (!last && belt) girt(e, e1, yB - TS - gw / 2, k, gw, R);
        if ((k < 3 || (belt && k < 8)) && !(t.through && k < t.k1 - 1))
          for (let i = e; i < e1; i++)
            M('girt', P(fx(i, yB), sd * 0.8, yB + 0.16), P(fx(i + 1, yB), sd * 0.8, yB + 0.16), 0.32, 0.26, UP, {
              inner: 1,
              shape: SHAPE.TIE,
            });
        const above = k > 0 && isBelt(k);
        for (let i = e; i < e1; i++) {
          let hi = feet[i].L[k] - (k ? TS : 0) - (above ? gw : 0) - 0.38;
          const st = Math.min(seatOf(i) ?? 1e9, seatOf(i + 1) ?? 1e9);
          if (st < hi + 0.4) hi = Math.min(hi, st - 0.4);
          let kind = k < t.k1 ? 'x' : fill(S.pat, i, k - t.k1 + 1, nb, nC - t.k1 + 1, S.belt);
          if (!front && k > 3 && kind === 'x' && !belt) kind = (i + k) % 2 ? '/' : '\\';
          if (o.stair && o.stair.sd === sd && o.stair.at(i) && k > 0 && k < nC - 1) kind = k % 2 ? '/' : '\\';
          panel(i, hi, yB + gw + 0.36, k, kind, R);
        }
        e = e1;
      }
    }
  }
  for (let e = 0; e < nb; e++) {
    const f = feet[e],
      g = feet[e + 1];
    if (Math.abs(g.foot - f.foot) > 1.5)
      for (const sd of [-1, 1]) {
        const [hiF, loF, eh, el] = g.foot > f.foot ? [g, f, e + 1, e] : [f, g, e, e + 1];
        const ya = hiF.foot + 0.25,
          yb = Math.max(loF.foot + 0.5, ya - t.pitch);
        M('girt', P(fx(eh, ya), sd * fw(ya), ya), P(fx(el, ya), sd * fw(ya), ya), 0.34, 0.3, UP, { shape: SHAPE.TIE });
        if (ya - yb > 1.5)
          M('strut', P(fx(eh, ya), sd * fw(ya), ya), P(fx(el, yb), sd * fw(yb), yb), 0.3, 0.34, F.R, {
            shape: SHAPE.TIE,
          });
      }
  }
  W.flex = null;
  K.detail = 1;
  K.at(t.tag + 'h', sm);
}

//
function foundation(K, t, o) {
  const { F, P, nb, fx, fw, feet, oT, scheme: S } = t,
    { M, D } = K;
  const kind = o.kind || 'pedestal',
    so = { kind, tone: D.pierTone ?? 0.62 };
  K.at(t.tag + 'base', F.s + (t.x0 + t.x1) / 2);
  const groups = [];
  for (let e = 0; e <= nb;) {
    let e1 = e;
    while (e1 < nb && Math.abs(feet[e1 + 1].foot - feet[e].foot) < 0.01) e1++;
    groups.push([e, e1]);
    e = e1 + 1;
  }
  for (const [e0, e1] of groups) {
    const f = feet[e0],
      top = f.base,
      w = fw(f.foot);
    const xa = fx(e0, f.foot),
      xb = fx(e1, f.foot),
      len = xb - xa,
      xm = (xa + xb) / 2;
    const lo = Math.min(...feet.slice(e0, e1 + 1).map((q) => q.lo)),
      h = top - lo;
    const rows = w > 8 ? [w, w * 0.52, 0.9] : [w, 0.9];
    const mx = S.base === 'bench' ? oT + 0.2 : oT + 0.4;
    for (const sd of [-1, 1])
      for (const u of rows)
        M('sill', P(xa - mx, sd * u, top + 0.18), P(xb + mx, sd * u, top + 0.18), 0.36, u === w ? 1.0 : 0.5, UP, {
          creo: 0.4,
          foot: 1,
          shape: SHAPE.TIE,
          skip: 1,
        });
    //
    if (S.base !== 'bench' && len >= 1)
      for (const sd of [-1, 1])
        for (let j = 0; j < 2; j++)
          M(
            'sill',
            P(xa - oT - 0.3, sd * (w + 0.62), top + 0.2 + j * 0.4),
            P(xb + oT + 0.3, sd * (w + 0.62), top + 0.2 + j * 0.4),
            0.4,
            0.3,
            UP,
            { creo: 0.3, foot: 1, shape: SHAPE.TIE, skip: 1 },
          );
    if (S.base === 'bench') {
      //
      const hu = Math.max(0.7, len / 2 + oT + 0.25);
      let back = 0;
      const dirB = F.g(xm - 3, 0) > F.g(xm + 3, 0) ? -1 : 1;
      while (back < (K.frozen ? 0 : 3) && F.g(xm + dirB * (hu + back), 0) < top - 0.3) back += 0.5;
      const cx = xm + (dirB * back) / 2,
        near = !!o.nearStone && top > -40;
      const bs = {
        ...so,
        course: 0.6,
        coping: 0.45,
        batter: 1 / 14,
        ...(near ? { relief: K.D.skin !== 0 ? true : 2, rough: F.o[1] + top + 1.2, keep: [0.28, 0.9] } : {}),
      };
      pedestal(K, F, cx, 0, hu + back / 2, w + 0.6, top, { ...bs, spalls: 0, step: 0 });
      for (const sd of [-1, 1])
        pedestal(K, F, xm, sd * (w - 0.2), hu + 0.1, 1.0, top + 0.04, {
          ...bs,
          kind: kind + '-pier',
          spalls: K.frozen ? 0 : 3,
          step: 0,
        });
      if (h > 6)
        pedestal(K, F, cx, 0, hu + back / 2 + 0.1, w + 0.9, top - Math.min(5, h * 0.55), {
          ...bs,
          kind: kind + '-step',
          noCoping: true,
          course: 0.75,
          spalls: 0,
          step: 0,
          relief: false,
          rough: 0,
        });
    } else {
      //
      const oct = (x, l, hu, hv, c = 0.5) =>
        [
          [c - hu, -hv],
          [hu - c, -hv],
          [hu, c - hv],
          [hu, hv - c],
          [hu - c, hv],
          [c - hu, hv],
          [-hu, hv - c],
          [-hu, c - hv],
        ].map(([p, q]) => [x + p, l + q]);
      const lowS = {
        ...so,
        kind: kind + '-plinth',
        spalls: 0,
        step: 0,
        noCoping: true,
        course: 0.62,
        batter: 1 / 7,
        tone: so.tone * 0.9,
      };
      const r = clamp((len / Math.max(1, e1 - e0)) * 0.32, 1.5, 1.9);
      for (let e = e0; e <= e1; e++) {
        const x = fx(e, f.foot);
        for (const sd of [-1, 1]) {
          const l = sd * w;
          pedestal(K, F, x, l, r, r, top + 0.02, {
            ...so,
            poly: oct(x, l, r, r),
            spalls: sd > 0 ? 3 : 0,
            step: 0,
            batter: 1 / 9,
          });
        }
        pedestal(K, F, x, 0, r * 0.6, w, top, { ...lowS, kind, batter: 1 / 12 });
      }
      if (h > 6)
        for (const sd of [-1, 1])
          pedestal(K, F, xm, sd * (w - 0.6), len / 2 + r + 0.3, r + 0.4, top - Math.max(3.5, h * 0.6), {
            ...lowS,
            poly: oct(xm, sd * (w - 0.6), len / 2 + r + 0.3, r + 0.4, 1.2),
          });
    }
    K.stain(P(xa, w + 1.6, top), 1.6, 8, 1, 0.9);
    if (len > 3) K.stain(P(xb, w + 1.6, top), 1.6, 8, 0, 0.9);
  }
}

/*                                                                                                        */
export function bearing(K, t, e, l, y, o = {}) {
  const { M } = K,
    { P, fx, oT } = t;
  const back = e === 0 ? 1 : -1,
    x = fx(e, y),
    e2 = e + back,
    s = t.stations[e];
  const h = o.h ?? 0.8,
    w = o.w ?? 0.8;
  const reach = o.reach ?? Math.abs(fx(e2, y) - x);
  const rows = Math.max(1, Math.round(h / 0.4));
  for (let j = 0; j < rows; j++) {
    const yy = y + (j - (rows - 1) / 2) * 0.41;
    M('bolster', P(x - back * (oT + 0.3), l, yy), P(x + back * reach, l, yy), 0.4, w, UP, { s, creo: 0.2, skip: 1 });
  }
  if (o.shoe)
    K.iron(P(x - back * (oT + 0.6), l, y), P(x - back * (oT + 0.25), l, y), h + 0.3, w + 0.2, UP, {
      s,
      cl: CL.MAIN,
      cast: 1,
      small: 0,
      keep: null,
    });
  return x - back * (oT + 0.4);
}
