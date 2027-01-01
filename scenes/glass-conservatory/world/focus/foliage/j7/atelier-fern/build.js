import {
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  norm,
  lerp3,
  clamp,
  mix,
  ss,
  rot,
  perp,
  rng,
  wave,
  curve,
  spline,
  resample,
  Out,
  UP,
  RAD,
  TAU,
} from './lib.js';
import { prof, profAt, fan, layout, extent, tagFor, PLAIN } from './form.js';

const tagAt = (age, tag) => clamp(age) + 128 + 2 * tag;
const extCache = new WeakMap();
function extOf(K, D, n = 12) {
  let e = extCache.get(D);
  if (!e) {
    const L = layout(D);
    e = extent(L, K.outlines, n);
    e.list = L;
    extCache.set(D, e);
  }
  return e;
}
function subOf(D, E, s) {
  if (s === 1) return E.list;
  E.sub ||= {};
  return (E.sub[s] ||= layout(D, D.seed ?? 1, s));
}

const LOD = [
  { seg: 4, pin: 4, rach: 10, pairs: 1, pinn: 1, mode: 0 },
  { seg: 0, pin: 4, rach: 8, pairs: 0.9, pinn: 0.8, mode: 1 },
  { seg: 0, pin: 3, rach: 6, pairs: 0.8, pinn: 0, mode: 2 },
  { seg: 0, pin: 0, rach: 3, pairs: 0.6, pinn: 0, mode: 3 },
];

export function pose(K, C, seed = 0, jit = 0) {
  const r = rng(seed * 31 + 7);
  const F = C.fronds.map((f, i) => ({
    ...f,
    i,
    T: K.fronds[f.f],
    az: f.az + r.s(jit * 14),
    len: (f.len ?? 1) * (1 + r.s(jit * 0.08)),
    lift: (f.lift ?? 0) + r.s(jit * 5),
    roll: (f.roll ?? 0) + r.s(jit * 8),
    twist: f.twist ?? 0,
    tone: f.tone ?? 0,
    hue: f.hue ?? 0,
    wear: f.wear ?? 0,
    wide: f.wide ?? 1,
    droop: f.droop ?? 1,
    bend: f.bend ?? 0,
    gone: !!f.gone,
    seed: (f.seed ?? i + 1) + seed * 101,
  }));
  for (const f of F) f.mid = midOf(f);
  for (const s of C.strokes || []) brush(F, s);
  if (C.face != null)
    for (const f of F) {
      const da = (C.face - f.az) * RAD;
      f.roll += Math.sin(da) * (C.turn ?? 30) * (f.turn ?? 1);
    }
  return F.filter((f) => !f.gone);
}
function midOf(f) {
  const P = f.path || f.T.path,
    p = P[Math.floor(P.length * 0.6)],
    a = f.az * RAD,
    l = f.lift * RAD,
    o = p[0] * Math.cos(l) - p[1] * Math.sin(l),
    u = p[0] * Math.sin(l) + p[1] * Math.cos(l);
  return [Math.cos(a) * o * f.len, u * f.len, Math.sin(a) * o * f.len];
}

export function brush(F, s) {
  const R = s.r ?? 0.4,
    k = s.k ?? 1;
  for (const f of F) {
    let d = 1e9;
    const P = s.pts;
    if (s.ids) d = s.ids.includes(f.i) ? 0 : 1e9;
    else if (P.length === 1) d = len(sub(f.mid, P[0]));
    else
      for (let i = 1; i < P.length; i++) {
        const e = sub(P[i], P[i - 1]),
          t = clamp(dot(sub(f.mid, P[i - 1]), e) / (dot(e, e) || 1e-9));
        d = Math.min(d, len(sub(f.mid, madd(P[i - 1], e, t))));
      }
    if (d > R) continue;
    const w = (s.ids ? 1 : 1 - ss(R * 0.4, R, d)) * k,
      h = (((Math.sin(f.i * 91.3 + (s.seed || 1) * 17.1) * 43758.5) % 1) + 1) % 1;
    switch (s.op) {
      case 'lift':
        f.lift += 15 * w;
        break;
      case 'spread': {
        const c = P[0],
          ca = Math.atan2(c[2], c[0]) / RAD;
        let da = ((((f.az - ca) % 360) + 540) % 360) - 180;
        f.az += Math.sign(da || 1) * 18 * w;
        break;
      }
      case 'pull': {
        const e = sub(P[P.length - 1], P[0]),
          a = f.az * RAD,
          side = -Math.sin(a) * e[0] + Math.cos(a) * e[2];
        f.az += side * 60 * w;
        f.lift += e[1] * 50 * w;
        f.bend += side * 0.3 * w;
        break;
      }
      case 'thin':
        if (h < w * 0.6) f.gone = true;
        break;
      case 'grow':
        f.len *= 1 + 0.2 * w;
        break;
      case 'roll':
        f.roll += 20 * w;
        break;
      case 'droop':
        f.droop *= 1 + 0.6 * w;
        break;
      case 'tone':
        f.tone += 0.15 * w;
        break;
      case 'hue':
        f.hue += 0.3 * w;
        break;
      case 'wear':
        f.wear = clamp(f.wear + 0.6 * w);
        break;
    }
    f.mid = midOf(f);
  }
}

export function spine(f, L, K = 12, base = [0, 0, 0]) {
  const P = f.path || f.T.path,
    a = f.az * RAD,
    l = f.lift * RAD,
    d = [Math.cos(a), 0, Math.sin(a)],
    s = [-d[2], 0, d[0]];
  const S = resample(spline(P, 32), 32),
    sc = L / S.L,
    out = [];
  for (let i = 0; i <= 32; i++) {
    const t = i / 32,
      p = S.o[i],
      ll = l * (0.6 + 0.4 * t),
      c = Math.cos(ll),
      n = Math.sin(ll);
    const o = (p[0] * c - p[1] * n) * sc,
      u = (p[0] * n + p[1] * c) * sc,
      side = (curve(f.T.sway ?? 0, t) + f.bend * t * t) * L;
    out.push([base[0] + d[0] * o + s[0] * side, base[1] + u, base[2] + d[2] * o + s[2] * side]);
  }
  return { pts: resample(out, K).o, d, s };
}

export function plant(K, C, opt = {}) {
  const sp = K.species[C.sp],
    seed = opt.seed ?? 1;
  let Q = LOD[opt.lod ?? 0];
  const F = pose(K, opt.face != null ? { ...C, face: opt.face } : C, seed, opt.jit ?? 0.5);
  const L0 = C.len ?? sp.len;
  const line = (f) => {
    const a = f.az * RAD,
      rr = (f.root ?? C.root ?? 0.03) * L0;
    return spine(f, f.len * L0, 12, [Math.cos(a) * rr, (f.y0 ?? 0) * L0, Math.sin(a) * rr]);
  };
  let lines = F.map(line);
  let top = 0.01;
  for (const l of lines) for (const p of l.pts) top = Math.max(top, p[1]);
  const k = opt.height ? opt.height / top : 1;
  F.forEach((f, i) => {
    if (!f.trim) return;
    const S = lines[i].pts,
      n = S.length - 1,
      L = f.len * L0;
    const at = (u) => {
      const x = u * n,
        j = Math.min(n - 1, x | 0);
      return lerp3(S[j], S[j + 1], x - j);
    };
    lines[i] = {
      ...lines[i],
      pts: S.map((_, j) => {
        const u = j / n,
          p = at(u * f.trim),
          w = ss(0.55, 1, u);
        return [p[0], p[1] - (f.nod || 0) * L * w * w, p[2]];
      }),
    };
    f.len *= f.trim;
    f.wide /= f.trim;
  });
  if (opt.room)
    for (let i = F.length - 1; i >= 0; i--) {
      const f = F[i],
        fit = opt.room(lines[i].pts.map((p) => mul(p, k)));
      if (fit >= 1) continue;
      if (fit < 0.45) {
        if (F.length > 4) {
          F.splice(i, 1);
          lines.splice(i, 1);
          continue;
        }
      }
      f.len *= Math.max(0.5, fit);
      f.lift += 12 * (1 - fit) + 4;
      lines[i] = line(f);
    }
  if (sp.budget && Q.mode === 0) {
    const share = clamp((sp.budget[2] || 40000) / (F.length * (sp.perFrond || 5000)), 0.3, 1);
    Q = { ...Q, share };
  }
  if (opt.mid && Q.mode === 1 && F.length) {
    const per = opt.mid / F.length,
      n = clamp((per / (sp.perFrond || 5000)) * 2.6, 0.6, 1.15);
    Q = {
      ...Q,
      pairs: clamp(0.75 + 0.2 * n, 0.8, 0.95),
      pinn: Math.round(clamp(0.85 * n, 0.6, 0.95) * 20) / 20,
      short: 0.11,
      pin: 3,
    };
  }
  if (opt.mid && sp.builder === 'maiden') Q = { ...Q, mid: 1 };
  if (sp.budget && Q.mode >= 2 && F.length) {
    const per = sp.budget[Q.mode - 2] / Math.max(4, F.length) - 20,
      B = F[0].T.blade,
      all = 2 * B.n;
    if (Q.mode === 2) {
      const pairs = clamp(per / 18 / all, 0.7, 1);
      Q = { ...Q, pairs, each: per / (all * pairs) };
    } else Q = { ...Q, pairs: clamp(per / 2 / all, 0.4, 1) };
  }
  const M = new Out(Q.mode === 0 ? 32768 : 4096),
    r = rng(seed * 977 + 3);
  const ctx = {
    K,
    sp,
    Q,
    M,
    phase: r(),
    plant: (seed * 7 + (C.plant || 0)) & 31,
    cls: sp.cls ?? 8,
    look: sp.look ?? 0,
    H: top * k,
    gain: (C.tone ?? 0) + (opt.tone ?? 0),
    hue: (C.hue ?? 0) + r.s(0.08),
  };
  ctx.plant0 = ctx.plant;
  const hs = lines.map((l) => l.pts[8][1]),
    h0 = Math.min(...hs),
    h1 = Math.max(...hs);
  let R = 0.01;
  for (const l of lines) for (const p of l.pts) R = Math.max(R, Math.hypot(p[0], p[2]) * k);
  ctx.R = R;
  const spans = [];
  F.forEach((f, i) => {
    const l = lines[i],
      pts = l.pts.map((p) => [
        p[0] * k,
        sp.floor === false || p[1] * k > 0.03 * top * k || Math.hypot(p[0], p[2]) < 0.2 * L0
          ? p[1] * k
          : 0.03 * top * k,
        p[2] * k,
      ]);
    const rank = h1 > h0 + 1e-3 ? (hs[i] - h0) / (h1 - h0) : 0.6;
    ctx.plant = (ctx.plant0 + f.i * 5) & 31;
    if (Q.share != null) ctx.lead = f.lead ?? (f.i < 2 || (rank > 0.55 && f.i % 3 === 0) ? 1 : 0);
    const v0 = M.n;
    (sp.builder === 'maiden' ? maiden : sp.builder === 'simple' ? simple : frond)(
      ctx,
      f,
      pts,
      f.len * L0 * k,
      l.d,
      rank,
    );
    spans.push([f.i, v0, M.n, pts]);
  });
  if (sp.crown && Q.mode < 2) crownBase(ctx, L0 * k, r);
  const g = M.build();
  {
    const Cc = g.color,
      n = Cc.length / 4;
    let m = 0;
    for (let i = 3; i < Cc.length; i += 4) m += Cc[i];
    const sh = (sp.ao ?? 0.88) - m / (n || 1);
    for (let i = 3; i < Cc.length; i += 4) Cc[i] = clamp(Cc[i] + sh, 0.62, 1);
  }
  return {
    geometry: g,
    height: top * k,
    radius: R,
    tris: g.index.length / 3,
    fronds: F.length,
    spans,
    posed: F,
    k: k * L0,
  };
}

function colour(ctx, f, rank, r) {
  const sp = ctx.sp,
    age = f.age ?? mix(0.6, 0.2, rank);
  const base = lerp3(sp.young || sp.col, sp.old || sp.col, clamp(age * 1.4 - 0.1));
  const g = (sp.gain ?? 1) * (1 + ctx.gain + f.tone + mix(-(sp.depth ?? 0.12), 0.08, rank) + r.s(0.04)),
    h = ctx.hue + f.hue + r.s(0.05);
  return [base[0] * g * (1 + 0.3 * h), base[1] * g, base[2] * g * (1 - 0.3 * h)];
}
function frames(pts, d, f) {
  const K = pts.length - 1,
    T = [],
    S = [],
    N = [],
    s0 = [-d[2], 0, d[0]];
  for (let i = 0; i <= K; i++) {
    const t = norm(sub(pts[Math.min(K, i + 1)], pts[Math.max(0, i - 1)])),
      u = i / K;
    let s = perp(s0, t),
      n = cross(s, t);
    const a = (f.roll + (f.T.roll ?? 0)) * RAD + (f.twist + (f.T.twist ?? 0)) * RAD * u;
    s = rot(s, t, a);
    n = rot(n, t, a);
    T.push(t);
    S.push(s);
    N.push(n);
  }
  return (u) => {
    const x = clamp(u) * K,
      i = Math.min(K - 1, x | 0),
      w = x - i;
    return [
      lerp3(pts[i], pts[i + 1], w),
      norm(lerp3(T[i], T[i + 1], w)),
      norm(lerp3(S[i], S[i + 1], w)),
      norm(lerp3(N[i], N[i + 1], w)),
    ];
  };
}
function setEx(ctx, mode, age, tile, rnd, tr, look = ctx.look) {
  const st = ctx.M.st;
  st[8] = mode;
  st[9] = tagAt(age, tagFor(tile, look));
  st[10] = ctx.cls * 32 + ctx.plant + 0.02 + 0.96 * rnd;
  st[11] = tr;
}
function setWind(ctx, u, fl) {
  const st = ctx.M.st,
    a = Math.round(clamp(u) * 16) / 16;
  st[4] = 0.7 * a * (0.5 + 0.5 * a);
  st[5] = ctx.phase;
  st[6] = Math.round(clamp(fl, 0, 0.45) * 20) / 20;
  st[7] = 0.3;
}

function occ(ctx, p, rank, u) {
  const h = clamp(p[1] / ctx.H),
    rr = clamp(Math.hypot(p[0], p[2]) / ctx.R);
  return clamp(0.66 + 0.16 * h + 0.14 * rr + 0.1 * rank + 0.06 * u, 0.6, 1);
}

function stalk(ctx, at, n, r0, r1, col, col2, sides, u0 = 0, u1 = 1, ao = 0.85) {
  const M = ctx.M;
  setEx(ctx, 3, 0.4, PLAIN, 0.5, 0.25);
  M.st[3] = ao;
  let prev = -1;
  for (let i = 0; i <= n; i++) {
    const u = mix(u0, u1, i / n),
      [p, t, s, nn] = at(u),
      w = mix(r0, r1, Math.pow(i / n, 0.7));
    setWind(ctx, u, 0);
    M.col(lerp3(col, col2, ss(0, 0.5, u)));
    const b = M.n;
    if (sides === 2) {
      M.v(
        p[0] - s[0] * w,
        p[1] - s[1] * w,
        p[2] - s[2] * w,
        nn[0] - s[0] * 0.5,
        nn[1] - s[1] * 0.5,
        nn[2] - s[2] * 0.5,
        0.4,
        0.4,
      );
      M.v(
        p[0] + s[0] * w,
        p[1] + s[1] * w,
        p[2] + s[2] * w,
        nn[0] + s[0] * 0.5,
        nn[1] + s[1] * 0.5,
        nn[2] + s[2] * 0.5,
        0.6,
        0.4,
      );
      if (prev >= 0) M.q(prev, prev + 1, b + 1, b);
    } else {
      for (let j = 0; j < 3; j++) {
        const a = j * 2.0944 + 1.5708,
          c = Math.cos(a),
          e = Math.sin(a),
          x = s[0] * c + nn[0] * e,
          y = s[1] * c + nn[1] * e,
          z = s[2] * c + nn[2] * e;
        M.v(p[0] + x * w, p[1] + y * w, p[2] + z * w, x, y, z, 0.4 + j * 0.1, 0.4);
      }
      if (prev >= 0)
        for (let j = 0; j < 3; j++) {
          const j2 = (j + 1) % 3;
          M.q(prev + j, prev + j2, b + j2, b + j);
        }
    }
    prev = b;
  }
}

function leaflet(ctx, o, D, A, N, L, Wd, O, seg, k, curl, flip, crease) {
  const M = ctx.M,
    F = prof(O),
    ih = 0.5 / (F.half * 1.04),
    teeth = seg >= 4 ? (O.teeth ?? 0) : 0;
  const V = (t, x, e) => {
    const al = t * L,
      c = x * Wd,
      hh = crease * Math.abs(c) - curl * L * t * t,
      g = 2 * curl * t,
      cc = -e * (crease * 1.5 + 0.3);
    return M.v(
      o[0] + D[0] * al + A[0] * c + N[0] * hh,
      o[1] + D[1] * al + A[1] * c + N[1] * hh,
      o[2] + D[2] * al + A[2] * c + N[2] * hh,
      N[0] + D[0] * g + A[0] * cc,
      N[1] + D[1] * g + A[1] * cc,
      N[2] + D[2] * g + A[2] * cc,
      clamp(0.5 + x * flip * ih),
      t,
      k * (0.88 + 0.2 * t),
    );
  };
  const edge = (t, sd) => {
    const x = clamp(t) * F.n,
      i = Math.min(F.n - 1, x | 0),
      f = x - i,
      E = sd < 0 === flip > 0 ? F.L : F.R;
    return (E[i] + (E[i + 1] - E[i]) * f) * flip;
  };
  if (seg <= 1) {
    const b = V(0, (edge(0.05, -1) + edge(0.05, 1)) / 2, 0),
      tip = V(1, (edge(0.97, -1) + edge(0.97, 1)) / 2, 0);
    if (seg === 0) {
      const l = V(0.3, edge(0.3, -1) * 1.1, -1),
        r = V(0.45, edge(0.45, 1) * 1.1, 1);
      M.q(b, r, tip, l);
      return;
    }
    const l0 = V(0.18, edge(0.2, -1) * 1.05, -1),
      r0 = V(0.24, edge(0.24, 1) * 1.05, 1),
      l1 = V(0.58, edge(0.58, -1), -1),
      r1 = V(0.66, edge(0.66, 1), 1);
    M.t(b, r0, l0);
    M.q(l0, r0, r1, l1);
    M.t(l1, r1, tip);
    return;
  }
  const st =
    O.st ||
    (seg >= 5
      ? [0.02, 0.2, 0.4, 0.6, 0.8]
      : seg === 4
        ? [0.03, 0.28, 0.55, 0.8]
        : seg === 3
          ? [0.04, 0.4, 0.75]
          : [0.1, 0.62]);
  const n = st.length;
  let pa = V(st[0], edge(st[0], -1), -1),
    pb = V(st[0], edge(st[0], 1), 1);
  for (let i = 1; i < n; i++) {
    const t = st[i],
      dt = teeth ? (st[i] - st[i - 1]) * 0.5 : 0;
    const ia = teeth && i & 1 ? 1 - teeth : 1 + teeth * 0.4,
      ib = teeth && !(i & 1) ? 1 - teeth : 1 + teeth * 0.4;
    const va = V(t, edge(t, -1) * ia, -1),
      vb = V(Math.min(0.95, t + dt), edge(Math.min(0.95, t + dt), 1) * ib, 1);
    M.q(pa, pb, vb, va);
    pa = va;
    pb = vb;
  }
  M.t(pa, pb, V(1, (edge(0.97, -1) + edge(0.97, 1)) / 2, 0));
}

function strip(ctx, at, E, half, n, k0, k1, fold, inset = 0.82, aoF = null, notch = 0) {
  const M = ctx.M;
  let prev = -1;
  const three = fold !== 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      j = Math.round(t * E.n),
      [p, D, A, N] = at(t);
    let l = Math.max(E.L[j], half * 0.06) * inset,
      r = Math.max(E.R[j], half * 0.06) * inset;
    if (i === n) {
      l = r = half * 0.03;
    }
    if (notch && i > 0 && i < n) {
      if (i & 1) l *= 1 - notch;
      else r *= 1 - notch;
    }
    const k = mix(k0, k1, t),
      ao = aoF ? aoF(p, t) : -1,
      b = M.n,
      sc = at.s;
    const put = (x, e) => {
      const c = x * sc,
        h = -Math.abs(c) * fold;
      M.v(
        p[0] + A[0] * c + N[0] * h,
        p[1] + A[1] * c + N[1] * h,
        p[2] + A[2] * c + N[2] * h,
        N[0] + A[0] * e * fold * 1.5,
        N[1] + A[1] * e * fold * 1.5,
        N[2] + A[2] * e * fold * 1.5,
        clamp(0.5 + (0.5 * x) / half),
        t,
        k,
        ao,
      );
    };
    put(-l, -1);
    if (three) put(0, 0);
    put(r, 1);
    if (prev >= 0) {
      if (three) {
        M.q(prev, prev + 1, b + 1, b);
        M.q(prev + 1, prev + 2, b + 2, b + 1);
      } else M.q(prev, prev + 1, b + 1, b);
    }
    prev = b;
  }
}

function feather(ctx, at, E, half, n, k0, k1, roof, depth, r) {
  const M = ctx.M,
    sc = at.s,
    ih = 0.5 / half;
  const ext = (A, t) => {
    const x = clamp(t) * E.n,
      i = Math.min(E.n - 1, x | 0),
      f = x - i;
    return Math.max(half * 0.15, A[i] + (A[i + 1] - A[i]) * f);
  };
  const V = (F, t, x, e, k) => {
    const p = F[0],
      A = F[2],
      N = F[3],
      c = x * sc,
      g = e * roof,
      h = -Math.abs(c) * roof * 0.35;
    return M.v(
      p[0] + A[0] * c + N[0] * h,
      p[1] + A[1] * c + N[1] * h,
      p[2] + A[2] * c + N[2] * h,
      N[0] + A[0] * g,
      N[1] + A[1] * g,
      N[2] + A[2] * g,
      clamp(0.5 + x * ih),
      clamp(t),
      k,
    );
  };
  const span = 0.9 / n,
    core = 1 - depth,
    step = Math.max(1, Math.round(n / 3));
  const L = [],
    R = [];
  for (let i = 0; i <= n; i++) {
    const t = i * span,
      F = at(t),
      k = mix(k0, k1, t) * 0.92;
    L.push(V(F, t, -ext(E.L, t + 0.05) * core, -0.8, k));
    R.push(V(F, t, ext(E.R, t + 0.05) * core, 0.8, k));
  }
  for (let i = 0; i < n; i += step) {
    const j = Math.min(n, i + step);
    M.q(L[i], R[i], R[j], L[j]);
  }
  for (let i = 0; i < n; i++)
    for (let s = 0; s < 2; s++) {
      const sg = s ? 1 : -1,
        X = s ? E.R : E.L,
        C = s ? R : L,
        t = i * span,
        w = ext(X, t + 0.07) * (1.08 + r.s(0.05));
      const tt = Math.min(0.99, t + span * 0.9 + Math.min(0.1, w * 0.4)),
        k = mix(k0, k1, t) * (1.1 + r.s(0.04));
      M.t(C[i], C[i + 1], V(at(tt), tt, sg * w, sg * 1.2 + r.s(0.12), k));
    }
  M.t(L[n], R[n], V(at(1.02), 1, 0, 0, k1 * 1.05));
}

function frond(ctx, f, pts, L, d, rank) {
  const { K, sp, Q, M } = ctx,
    T = f.T,
    B = T.blade,
    r = rng(f.seed),
    at = frames(pts, d, f);
  const col = colour(ctx, f, rank, r),
    age = f.age ?? mix(0.6, 0.2, rank),
    tr = clamp((sp.tr ?? 0.62) * (f.glow ?? 1) * mix(1.06, 0.94, age) * mix(0.78, 1.12, rank), 0.42, 1);
  const stipe = B.stipe ?? 0.2,
    wide = f.wide * (B.wide ?? 1),
    aoF = (p, u) => occ(ctx, p, rank, u);
  const rnd0 = r();
  if (Q.mode === 3 && sp.solidFar) {
    const key = T.far || sp.far,
      FF = K.fronds[key];
    let E = extCache.get(FF);
    if (!E) {
      E = farExtent(K, FF);
      extCache.set(FF, E);
    }
    M.col(col, 0.92);
    setEx(ctx, 1, age, FF.tile, rnd0, tr);
    setWind(ctx, 0.6, 0.1);
    const bl = L * (1 - stipe),
      fa = (t) => {
        const q = at(stipe + (1 - stipe) * t);
        setWind(ctx, stipe + (1 - stipe) * t, 0.15 * t);
        return q;
      };
    fa.s = bl * wide;
    strip(ctx, fa, E, FF.half, 5, 0.85, 1.05, -(B.vee ?? 0.2) * 0.8, 0.85, (p, t) => aoF(p, t));
    return;
  }
  const r0 = clamp(L * (sp.stalk ?? 0.006), 0.0012, 0.012);
  if (Q.mode < 3)
    stalk(
      ctx,
      at,
      Q.rach,
      r0 * (Q.mode === 2 ? 1.3 : 1),
      r0 * 0.2,
      sp.stem || col,
      lerp3(sp.stem || col, col, 0.6).map((x) => x * 1.15),
      Q.mode === 0 ? 3 : 2,
      0,
      0.97,
      aoF(pts[3], 0.2),
    );
  else stalk(ctx, at, Q.rach, r0 * 2.2, r0 * 0.8, sp.stem || col, col, 2, 0, 0.8, aoF(pts[3], 0.2));
  const bl = L * (1 - stipe);
  const list = layout(
    { ...B, start: 0, end: B.end ?? 0.95, leaves: B.pinnae },
    (B.seed ?? 1) + (Q.pairs === 1 ? 0 : 0),
    Q.pairs,
  );
  const vee = (B.vee ?? 0.2) + (f.vee ?? 0),
    droop = (B.droop ?? 0.35) * f.droop,
    grp = r() * 50;
  for (const q of list) {
    const u = stipe + (1 - stipe) * q.y,
      [p, t, s, n] = at(u),
      D0 = K.pinnae[q.leaf];
    const g = wave(q.t * 3.5 + q.side * 9, grp),
      pl = q.len * bl * wide * (1 + r.s(0.035) + g * 0.03);
    const ang = Math.abs(q.a) + r.s(0.025),
      out = mul(s, q.side);
    const lift = vee + g * 0.06 + r.s(0.03) + curve(B.veeC ?? 0, q.t);
    const D = norm(add(add(mul(t, Math.cos(ang)), mul(out, Math.sin(ang))), mul(n, lift)));
    let A = perp(t, D),
      N = norm(cross(D, A));
    if (dot(N, n) < 0) N = mul(N, -1);
    const sh = (B.shingle ?? 0.18) + r.s(0.08) + q.tilt * 0.05;
    A = norm(madd(A, N, sh));
    N = norm(madd(N, A, -dot(N, A)));
    const dr = droop * (0.6 + (0.4 * q.len) / (B.max ?? 0.3)) * (1 + r.s(0.2)),
      sick = (B.sickle ?? 0.08) * (1 + r.s(0.3)),
      grav = B.grav ?? 0.5;
    const down = norm(lerp3(mul(N, -1), [0, -1, 0], grav));
    const pa = (x) => {
      const al = x * pl * (1 - 0.25 * dr * x * x),
        c = [
          p[0] + D[0] * al + down[0] * dr * pl * x * x + A[0] * sick * pl * x * x,
          p[1] + D[1] * al + down[1] * dr * pl * x * x + A[1] * sick * pl * x * x,
          p[2] + D[2] * al + down[2] * dr * pl * x * x + A[2] * sick * pl * x * x,
        ];
      const tt = norm([
        D[0] + (down[0] * dr + A[0] * sick) * 2 * x,
        D[1] + (down[1] * dr + A[1] * sick) * 2 * x,
        D[2] + (down[2] * dr + A[2] * sick) * 2 * x,
      ]);
      const nn = perp(N, tt);
      return [c, tt, A, nn];
    };
    pa.s = pl;
    const k =
      (1 +
        curve(
          B.tone ?? [
            [0, -0.12],
            [0.5, 0],
            [1, 0.08],
          ],
          q.t,
        )) *
      (1 + q.tone * 0.04 + r.s(0.03));
    const wear = clamp(f.wear * ss(0.3, 1, q.t + r.s(0.15)) + q.wear);
    const rnd = (rnd0 + r() * 0.35) % 1,
      ao = aoF(pa(0.5)[0], u);
    M.col(col);
    M.st[3] = ao;
    const pw = clamp(
      ((q.gap * Math.sin(ang) * bl) / (pl * D0.half * 1.8)) * (B.fill ?? 1.0),
      B.pwMin ?? 0.8,
      Q.mode === 3 ? 2.2 : Q.mode === 2 ? 1.8 : 1.4,
    );
    if (Q.mode === 3) {
      setEx(ctx, 1, age, D0.tile, rnd0, tr);
      setWind(ctx, u, 0);
      const w = pl * D0.half * Math.max(pw, 0.9) * 1.0,
        [m] = pa(0.4),
        [e] = pa(1),
        c0 = madd(p, D, -pl * 0.06),
        Nc = norm(lerp3(N, n, 0.6));
      const a0 = M.v(
        c0[0] - A[0] * w * 0.7,
        c0[1] - A[1] * w * 0.7,
        c0[2] - A[2] * w * 0.7,
        Nc[0],
        Nc[1],
        Nc[2],
        0.2,
        0.05,
        k * 0.9,
      );
      const a1 = M.v(
        c0[0] + A[0] * w * 0.7 + D[0] * pl * 0.3,
        c0[1] + A[1] * w * 0.7 + D[1] * pl * 0.3,
        c0[2] + A[2] * w * 0.7 + D[2] * pl * 0.3,
        Nc[0] + A[0] * 0.15,
        Nc[1] + A[1] * 0.15,
        Nc[2] + A[2] * 0.15,
        0.9,
        0.3,
        k,
      );
      const a2 = M.v(
        e[0],
        e[1],
        e[2],
        Nc[0] + D[0] * 0.25,
        Nc[1] + D[1] * 0.25,
        Nc[2] + D[2] * 0.25,
        0.5,
        0.98,
        k * 1.08,
      );
      const a3 = M.v(
        m[0] - A[0] * w,
        m[1] - A[1] * w,
        m[2] - A[2] * w,
        Nc[0] - A[0] * 0.15,
        Nc[1] - A[1] * 0.15,
        Nc[2] - A[2] * 0.15,
        0.05,
        0.4,
        k,
      );
      M.q(a0, a1, a2, a3);
      continue;
    }
    if (Q.mode === 2) {
      setEx(ctx, 1 + wear * 0.5, age, D0.tile, rnd, tr);
      setWind(ctx, u, 0.1 + 0.2 * u);
      const E = extOf(K, D0),
        fb = (x) => {
          const z = pa(x);
          z[2] = mul(z[2], Math.max(pw, B.midMin ?? 0.8) * (B.midFill ?? 1.05));
          return z;
        };
      fb.s = pl;
      const each = (Q.each ?? 12) * clamp(0.4 + (q.len / (B.max ?? 0.3)) * 0.8, 0.5, 1.3),
        nl = clamp(Math.round((each - 3) / 2.6), 2, 10);
      feather(ctx, fb, E, D0.half, nl, k * 0.9, k * 1.08, B.roof ?? 0.4, B.lobe ?? 0.5, r);
      continue;
    }
    if (Q.mode === 1 && q.len < (Q.short ?? 0.1)) {
      setEx(ctx, 1 + wear * 0.5, age, D0.tile, rnd, tr);
      setWind(ctx, u, 0.1 + 0.2 * u);
      const E = extOf(K, D0);
      const fb = (x) => {
        const z = pa(x);
        z[2] = mul(z[2], pw);
        return z;
      };
      fb.s = pl;
      strip(ctx, fb, E, D0.half, 2, k * 0.9, k * 1.06, 0, 0.85);
      continue;
    }
    const E = extOf(K, D0);
    setEx(ctx, 1, age, PLAIN, rnd, tr * 0.5);
    {
      let prev = -1;
      const cw = Math.max(0.0006, pl * (D0.costaW ?? 0.008) * 1.3),
        ns = Q.pin - 2;
      for (let i = 0; i <= ns; i++) {
        const x = (i / ns) * 0.95,
          [c, , a2, n2] = pa(x),
          w = cw * (1 - 0.7 * x);
        setWind(ctx, u + 0.08 * x, 0.25 * x * u);
        const b = M.v(c[0] - a2[0] * w, c[1] - a2[1] * w, c[2] - a2[2] * w, n2[0], n2[1], n2[2], 0.45, x, k * 1.1);
        M.v(c[0] + a2[0] * w, c[1] + a2[1] * w, c[2] + a2[2] * w, n2[0], n2[1], n2[2], 0.55, x, k * 1.1);
        if (prev >= 0) M.q(prev, prev + 1, b + 1, b);
        prev = b;
      }
    }
    const pn = Q.share != null && !ctx.lead ? (Q.share < 0.6 ? 0.8 : 0.9) : Q.pinn,
      sub_ = subOf(D0, E, pn),
      wk = pn === 1 ? 1 : (1 / pn) * 0.92;
    const hang = (D0.hang ?? 0.12) + (B.hang ?? 0),
      shg = D0.shingle ?? 0.2;
    for (const e of sub_) {
      const O = K.outlines[e.leaf],
        [c, tt, a2, n2] = pa(e.y),
        ca = Math.cos(e.a),
        sa = Math.sin(e.a);
      const ll = e.len * pl * (1 + r.s(0.04)),
        side = e.side;
      let ld = norm([
        tt[0] * ca + a2[0] * sa * pw - n2[0] * hang,
        tt[1] * ca + a2[1] * sa * pw - n2[1] * hang,
        tt[2] * ca + a2[2] * sa * pw - n2[2] * hang,
      ]);
      let la = perp(norm(cross(ld, n2)), ld);
      if (dot(la, tt) * side < 0) la = mul(la, -1);
      if (dot(la, tt) < 0) la = mul(la, -1);
      let ln = n2;
      const tl = shg + e.tilt * 0.12 + r.s(0.05);
      la = norm(madd(la, ln, -tl));
      ln = norm(cross(la, ld));
      if (dot(ln, n2) < 0) ln = mul(ln, -1);
      const w2 = clamp(wear * (0.5 + e.t) + e.wear);
      setEx(ctx, 1 + (w2 > 0.15 ? w2 * 0.55 : 0), age, O.tile, (rnd + e.tone * 0.05 + 1) % 1, tr);
      setWind(ctx, u + 0.08 * e.y, (0.1 + 0.25 * e.y) * u);
      M.st[3] = clamp(ao + (e.y - 0.4) * 0.08, 0.6, 1);
      const seg =
        Q.mode === 0
          ? ctx.lead !== 0
            ? ll > L * 0.024
              ? Math.min(Q.seg, O.seg ?? Q.seg)
              : ll > L * 0.012
                ? 1
                : 0
            : ll > L * 0.03
              ? 1
              : 0
          : 0;
      leaflet(
        ctx,
        c,
        ld,
        la,
        ln,
        ll,
        ll * e.wid * wk,
        O,
        seg,
        k * (0.94 + 0.1 * e.y + e.tone * 0.04 + curve(D0.tone ?? 0, e.t)),
        (D0.curl ?? 0.15) * (1 + r.s(0.4)),
        1,
        O.crease ?? 0.12,
      );
    }
    if (D0.tip) {
      const O = K.outlines[D0.tip],
        x = (D0.end ?? 0.93) - 0.03,
        [c, tt, a2, n2] = pa(x);
      setEx(ctx, 1 + wear * 0.5, age, O.tile, rnd, tr);
      leaflet(
        ctx,
        c,
        tt,
        a2,
        n2,
        (1.03 - (D0.end ?? 0.93)) * pl,
        (1.03 - (D0.end ?? 0.93)) * pl * (D0.tipW ?? 1),
        O,
        3,
        k * 1.05,
        0.1,
        1,
        0.1,
      );
    }
  }
  if (B.apex) {
    const D0 = K.pinnae[B.apex],
      x0 = B.apexAt ?? 0.86,
      u0 = stipe + (1 - stipe) * x0,
      fa = (x) => at(mix(u0, 1, x));
    fa.s = bl * (1 - x0) * (B.apexW ?? 1);
    setEx(ctx, 1 + f.wear * 0.5, age, D0.tile, rnd0, tr);
    setWind(ctx, 1, Q.mode === 3 ? 0 : 0.25);
    M.col(col);
    M.st[3] = aoF(pts[11], 1);
    strip(
      ctx,
      fa,
      extOf(K, D0),
      D0.half,
      Q.mode === 0 ? 6 : Q.mode === 3 ? 2 : 3,
      1.02,
      1.1,
      Q.mode === 3 ? 0 : 0.1,
      0.8,
      null,
      Q.mode === 0 ? 0.3 : 0,
    );
  }
}

export function farExtent(K, F) {
  const n = 10,
    L = new Float32Array(n + 1),
    R = new Float32Array(n + 1);
  for (const q of layout({ ...F.blade, start: 0.02, end: F.blade.end ?? 0.95, leaves: F.blade.pinnae })) {
    const D = K.pinnae[q.leaf];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10,
        x = Math.sin(q.a) * q.len * t,
        y = q.y + Math.cos(q.a) * q.len * t,
        j = clamp(Math.round(y * n), 0, n),
        w = D.half * q.len * 0.5;
      for (const jj of [j, Math.min(n, j + 1)]) {
        if (x < 0) L[jj] = Math.max(L[jj], -x + w * 0.3);
        else R[jj] = Math.max(R[jj], x + w * 0.3);
      }
    }
  }
  return { L, R, n };
}

function fanLeaf(ctx, o, D, A, N, size, O, seg, k, cup, droop) {
  const M = ctx.M,
    F = fan(O),
    half = prof(O).half * 1.04;
  const V = (a, rr, e) => {
    const x = Math.sin(a) * rr,
      y = Math.cos(a) * rr,
      h = cup * x * x - droop * y * y;
    const gx = -2 * cup * x,
      gy = 2 * droop * y;
    return M.v(
      o[0] + (D[0] * y + A[0] * x + N[0] * h) * size,
      o[1] + (D[1] * y + A[1] * x + N[1] * h) * size,
      o[2] + (D[2] * y + A[2] * x + N[2] * h) * size,
      N[0] + A[0] * gx + D[0] * gy,
      N[1] + A[1] * gx + D[1] * gy,
      N[2] + A[2] * gx + D[2] * gy,
      clamp(0.5 + (0.5 * x) / half),
      clamp(y),
      k * (0.88 + 0.18 * rr),
    );
  };
  const b = V(0, 0, 0);
  let prev = -1;
  const mid = seg >= 6 ? V((F.a0 + F.a1) / 2, 0.5) : -1;
  for (let i = 0; i <= seg; i++) {
    const u = i / seg,
      j = Math.round(u * F.n),
      v = V(mix(F.a0, F.a1, u), F.R[j] * (i === 0 || i === seg ? 0.97 : 1.02));
    if (prev >= 0) {
      if (mid >= 0) {
        M.t(mid, prev, v);
        if (i === 1) M.t(b, prev, mid);
        if (i === seg) M.t(b, mid, v);
      } else M.t(b, prev, v);
    }
    prev = v;
  }
}
function wire(ctx, P, w0, w1, u0, u1) {
  const M = ctx.M;
  let prev = -1;
  for (let i = 0; i < P.length; i++) {
    const t = norm(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)])),
      s = perp(Math.abs(t[1]) > 0.9 ? [1, 0, 0] : UP, t),
      c = cross(t, s),
      f = i / (P.length - 1),
      w = mix(w0, w1, f),
      p = P[i];
    setWind(ctx, mix(u0, u1, f), 0);
    const a = norm(add(s, c));
    const b = M.v(p[0] - a[0] * w, p[1] - a[1] * w, p[2] - a[2] * w, s[0], s[1], s[2], 0.45, 0.4);
    M.v(p[0] + a[0] * w, p[1] + a[1] * w, p[2] + a[2] * w, s[0], s[1], s[2], 0.55, 0.4);
    if (prev >= 0) M.q(prev, prev + 1, b + 1, b);
    prev = b;
  }
}
function maiden(ctx, f, pts, L, d, rank) {
  const { K, sp, Q, M } = ctx,
    T = f.T,
    B = T.blade,
    r = rng(f.seed),
    at = frames(pts, d, f);
  const col = colour(ctx, f, rank, r),
    age = f.age ?? mix(0.55, 0.15, rank),
    tr = clamp((sp.tr ?? 0.7) * (f.glow ?? 1) * mix(0.8, 1.1, rank), 0.42, 1),
    stipe = B.stipe ?? 0.35,
    rnd0 = r();
  const bl = L * (1 - stipe),
    size = (sp.leaf ?? 0.018) * (f.leaf ?? 1) * clamp(Math.sqrt(L / sp.len), 0.8, 1.25);
  const tier = mix(-(sp.tier ?? 0.16), 0.1, rank);
  const aoF = (p, u) => clamp(occ(ctx, p, rank, u) - 0.03 + tier + (u - 0.6) * 0.08, 0.6, 1);
  setEx(ctx, 3, 0.4, PLAIN, 0.5, 0.2);
  M.col(sp.stem);
  M.st[3] = 0.8;
  const w0 = clamp(L * 0.0035, 0.0007, 0.0015);
  if (Q.mode < 3)
    wire(
      ctx,
      Q.mode === 0 ? pts.filter((_, i) => i % 2 === 0) : pts.filter((_, i) => i % 4 === 0),
      w0 * (Q.mode ? 1.4 : 1),
      w0 * 0.4,
      0,
      1,
    );
  else wire(ctx, [pts[0], pts[4], pts[9]], w0 * 3, w0 * 1.5, 0, 0.75);
  const list = layout(
    { ...B, start: 0, end: B.end ?? 0.9, leaves: B.pinnae },
    (B.seed ?? 1) + (f.seed % 3),
    [1, 0.9, 0.75, 0.6][Q.mode],
  );
  const grow_ = Q.mid ? 1.1 : [1, 1.3, 2.0, 2.6][Q.mode],
    leaves = Q.mode >= 2 && B.clumps ? B.clumps : B.leaves,
    ruf = (B.ruffle ?? 0.2) * (Q.mode === 3 ? 0.4 : 1);
  const leafAt = (o, dir, up, sz, u, k, ao, sg = 0) => {
    const O = K.outlines[r.pick(leaves)];
    const D = norm(madd(dir, UP, -(B.hang ?? 0.2) + r.s(ruf * 0.5)));
    let A = perp(cross(D, up), D);
    A = rot(A, D, r.s(ruf) + sg * (B.tilt ?? 0.25));
    let N = norm(cross(A, D));
    if (dot(N, up) < 0) N = mul(N, -1);
    const w = f.wear > 0 && r() < f.wear * 0.5 ? f.wear * 0.5 : 0;
    setEx(ctx, 1 + w, age, O.tile, (rnd0 + r() * 0.25) % 1, tr);
    setWind(ctx, u, Q.mode === 3 ? 0 : 0.15 + 0.25 * u);
    M.col(col);
    M.st[3] = ao;
    fanLeaf(
      ctx,
      o,
      D,
      A,
      N,
      sz * r.r(0.9, 1.1),
      O,
      Q.mode === 0 ? (O.seg ?? 6) : Q.mode === 1 ? (Q.mid ? 5 : 4) : 3,
      k * r.r(0.95, 1.05),
      r.r(0.05, 0.25),
      r.r(0.05, 0.25),
    );
  };
  const spray = (o, D, A, N, ln, u, k, depth) => {
    const dr = (B.droop ?? 0.3) * f.droop * r.r(0.8, 1.2),
      pa = (x) => [
        o[0] + D[0] * ln * x + A[0] * ln * 0.12 * x * x,
        o[1] + D[1] * ln * x - dr * ln * x * x,
        o[2] + D[2] * ln * x + A[2] * ln * 0.12 * x * x,
      ];
    const ao = aoF(pa(0.5), u);
    setEx(ctx, 3, 0.4, PLAIN, 0.5, 0.2);
    M.col(sp.stem);
    M.st[3] = 0.8;
    if (Q.mode < 2) wire(ctx, Q.mode || depth ? [pa(0), pa(1)] : [pa(0), pa(0.5), pa(1)], w0 * 0.7, w0 * 0.35, u, u);
    const sz = size * grow_,
      cnt =
        Q.mode === 3
          ? ln > sz * 1.6
            ? 3
            : ln > sz * 0.9
              ? 2
              : 1
          : Math.max(2, Math.round(ln / (sz * (B.pitch ?? 0.62))));
    for (let i = 1; i <= cnt; i++) {
      const x = Q.mode >= 2 ? (i - 0.7) / cnt : i / cnt,
        p = pa(x),
        sg = i & 1 ? 1 : -1;
      if (depth === 0 && Q.mode < 2 && x < (B.branch ?? 0.45) && ln > size * 6 && i < cnt) {
        const sd = norm(add(mul(D, 0.65), mul(A, sg * 0.8)));
        spray(p, sd, perp(D, sd), N, ln * 0.5 * (1 - x), u, k, 1);
        continue;
      }
      const dir = i === cnt || Q.mode === 3 ? D : norm(add(mul(D, 0.6), mul(A, sg * 0.8)));
      leafAt(p, dir, N, sz * mix(1.12, 0.72, x), u, k * mix(0.93, 1.07, x), clamp(ao + (x - 0.5) * 0.08, 0.6, 1), sg);
    }
  };
  for (const q of list) {
    const u = stipe + (1 - stipe) * q.y,
      [p, t, s, n] = at(u),
      ang = Math.abs(q.a);
    const D = norm(
      add(add(mul(t, Math.cos(ang)), mul(s, q.side * Math.sin(ang))), mul(n, (B.vee ?? 0.05) + r.s(0.06))),
    );
    const A = perp(t, D),
      N = perp(n, D);
    spray(
      p,
      D,
      A,
      N,
      q.len * bl * f.wide,
      u,
      1 +
        curve(
          B.tone ?? [
            [0, -0.08],
            [1, 0.07],
          ],
          q.t,
        ),
      0,
    );
  }
  if (Q.mode < 3) {
    const [p, t, , n] = at(Q.mode === 2 ? 0.9 : 1);
    leafAt(p, t, n, size * grow_ * 0.8, 1, 1.07, aoF(p, 1));
  }
}

function simple(ctx, f, pts, L, d, rank) {
  const { K, sp, Q, M } = ctx,
    T = f.T,
    B = T.blade,
    r = rng(f.seed),
    at = frames(pts, d, f);
  const col = colour(ctx, f, rank, r),
    age = f.age ?? mix(0.6, 0.2, rank),
    tr = clamp((sp.tr ?? 0.62) * (f.glow ?? 1) * mix(0.82, 1.1, rank), 0.42, 1);
  const stipe = B.stipe ?? 0.15,
    bl = L * (1 - stipe),
    wide = f.wide * (B.wide ?? 1),
    rnd0 = r(),
    aoF = (p, u) => occ(ctx, p, rank, u);
  const r0 = clamp(L * (sp.stalk ?? 0.006), 0.0008, 0.004),
    D0 = K.pinnae[B.far];
  if (Q.mode >= 2) {
    const E = extOf(K, D0),
      fa = (x) => {
        const q = at(stipe + (1 - stipe) * x);
        setWind(ctx, stipe + (1 - stipe) * x, Q.mode === 3 ? 0 : 0.15 * x);
        q[2] = mul(q[2], wide);
        return q;
      };
    fa.s = bl;
    stalk(ctx, at, 2, r0 * 1.8, r0, sp.stem, sp.stem, 2, 0, stipe + 0.05, aoF(pts[2], 0.1));
    M.col(col);
    setEx(ctx, 1 + f.wear * 0.5, age, D0.tile, rnd0, tr);
    M.st[3] = aoF(pts[8], 0.7);
    if (Q.mode === 2) feather(ctx, fa, E, D0.half, 9, 0.9, 1.08, 0.4, 0.7, r);
    else strip(ctx, fa, E, D0.half, 4, 0.9, 1.08, 0, 0.95, (p, t) => aoF(p, t), 0.3);
    return;
  }
  stalk(ctx, at, Q.rach, r0, r0 * 0.4, sp.stem, sp.stem, Q.mode === 0 ? 3 : 2, 0, 0.97, aoF(pts[3], 0.2));
  const list = layout({ ...B, start: 0.02, end: B.end ?? 0.93 }, B.seed ?? 1, Q.mode ? 0.8 : 1);
  for (const q of list) {
    const u = stipe + (1 - stipe) * q.y,
      [p, t, s, n] = at(u),
      O = K.outlines[q.leaf],
      ang = Math.abs(q.a) + r.s(0.05);
    const D = norm(
      add(add(mul(t, Math.cos(ang)), mul(s, q.side * Math.sin(ang))), mul(n, (B.vee ?? 0.15) + r.s(0.08))),
    );
    let A = perp(t, D),
      N = norm(cross(D, A));
    if (dot(N, n) < 0) N = mul(N, -1);
    A = norm(madd(A, N, (B.shingle ?? 0.2) + r.s(0.12)));
    N = norm(madd(N, A, -dot(N, A)));
    const ll = q.len * bl * wide * (1 + r.s(0.06)),
      wear = clamp(f.wear * ss(0.3, 1, q.t + r.s(0.15)));
    setEx(ctx, 1 + wear * 0.5, age, O.tile, (rnd0 + r() * 0.3) % 1, tr);
    setWind(ctx, u, 0.1 + 0.2 * u);
    M.col(col);
    M.st[3] = aoF(p, u);
    leaflet(
      ctx,
      p,
      D,
      A,
      N,
      ll,
      ll * q.wid * (Q.mode ? 1.1 : 1),
      O,
      Q.mode ? 0 : (O.seg ?? 4),
      (1 +
        curve(
          B.tone ?? [
            [0, -0.1],
            [1, 0.08],
          ],
          q.t,
        )) *
        (1 + r.s(0.04)),
      B.curl ?? 0.15,
      1,
      0.1,
    );
  }
  const [p, t, s, n] = at(0.95),
    O = K.outlines[B.leaves[0]];
  setEx(ctx, 1, age, O.tile, rnd0, tr);
  setWind(ctx, 1, 0.3);
  leaflet(ctx, p, t, s, n, bl * 0.08, bl * 0.08, O, 2, 1.08, 0.1, 1, 0.1);
}

function crownBase(ctx, L, r) {
  const { M, sp } = ctx,
    R = L * (sp.crown || 0.04);
  setEx(ctx, 3, 0.8, PLAIN, 0.5, 0.05);
  M.col(sp.base || [0.04, 0.03, 0.02]);
  M.st[3] = 0.65;
  setWind(ctx, 0, 0);
  const n = 7,
    top = M.v(0, R * 0.9, 0, 0, 1, 0, 0.5, 0.5),
    b = M.n;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU,
      c = Math.cos(a),
      s = Math.sin(a),
      k = r.r(0.8, 1.2);
    M.v(c * R * k, -R * 0.2, s * R * k, c, 0.6, s, 0.5, 0.4, r.r(0.8, 1.2));
  }
  for (let i = 0; i < n; i++) M.t(top, b + i, b + ((i + 1) % n));
}
