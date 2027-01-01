import { add, sub, mul, mad, dot, len, dist, norm, mix, mix3, clamp, ss, g3, cross } from './v3.js';
import { vec } from './rig-math.js';
import { field, carryStrands } from './carry.js';
import { HOLDS, layout, frameOf, spine, girth, prof, NT, NS, GRIP0 } from './rig-grip.js';

export const VOLE = { hold: 'a', gape: 1, lift: 0.3, close: 0.97, tuck: 0.6, line: 1, wrap: 0.7, side: 0 };

const r5 = (v) => v.map((x) => +x.toFixed(5));
const mm = (v) => +(v * 1000).toFixed(1);

function jawFrame(ctx, lip) {
  const A = ctx.A,
    F = A?.F;
  let f = F?.F ? norm(F.F) : null;
  if (!f) {
    const p = lip[0],
      q = lip[lip.length - 1];
    f = norm([p[0] - q[0], p[1] - q[1], 0]);
  }
  const u = [-f[1], f[0], 0];
  const H = vec(A?.L?.hinge) || Array.from(ctx.spec.bones[ctx.BI.jaw]?.head || [0.287, 0.367, 0]);
  const o = [H[0], H[1], 0];
  return {
    o,
    f,
    u,
    to: (p) => {
      const x = p[0] - o[0],
        y = p[1] - o[1];
      return [x * f[0] + y * f[1], x * u[0] + y * u[1], p[2]];
    },
    from: (q) => [o[0] + f[0] * q[0] + u[0] * q[1], o[1] + f[1] * q[0] + u[1] * q[1], q[2]],
    dir: (q) => [f[0] * q[0] + u[0] * q[1], f[1] * q[0] + u[1] * q[1], q[2]],
  };
}
const table =
  (pts, k = 1) =>
  (x) => {
    if (x <= pts[0][0]) return pts[0][k];
    const n = pts.length;
    if (x >= pts[n - 1][0]) return pts[n - 1][k];
    let i = 0;
    while (pts[i + 1][0] < x) i++;
    const t = (x - pts[i][0]) / Math.max(1e-9, pts[i + 1][0] - pts[i][0]);
    return mix(pts[i][k], pts[i + 1][k], t);
  };

function drawnLip(ctx) {
  const V = ctx.verts(4, 1).filter((v) => !ctx.hidden?.[v]);
  if (V.length < 12) return null;
  const P = V.map((v) => g3(ctx.m.pos, v)),
    x1 = Math.max(...P.map((p) => p[0])),
    x0 = Math.min(...P.map((p) => p[0])),
    N = 16,
    out = [];
  if (x1 - x0 < 0.02) return null;
  for (let i = 0; i < N; i++) {
    const c = x1 - ((x1 - x0) * i) / (N - 1),
      r = (x1 - x0) / (N - 1),
      acc = [0, 0, 0];
    let w = 0;
    for (const p of P) {
      const k = 1 - Math.abs(p[0] - c) / r;
      if (k > 0) {
        for (let q = 0; q < 3; q++) acc[q] += k * p[q];
        w += k;
      }
    }
    if (w > 0) out.push(mul(acc, 1 / w));
  }
  return out.length >= 6 ? out : null;
}
function lipLine(ctx) {
  const A = ctx.A,
    ok = (L) => Array.isArray(L) && L.length >= 3 && L.every(vec);
  const lineOf = (g) => {
    if (!g) return null;
    if (ok(g)) return g;
    for (const k of ['line', 'pts', 'points']) if (ok(g[k])) return g[k];
    if (
      Array.isArray(g.tab) &&
      g.tab.length >= 3 &&
      Number.isFinite(g.x0 + g.x1) &&
      g.tab.every((t) => Number.isFinite(t?.[0] + t?.[1]))
    )
      return g.tab.map((t, i) => [mix(g.x0, g.x1, i / (g.tab.length - 1)), t[0], Math.abs(t[1])]);
    return null;
  };
  const given = lineOf(A?.lipShape) || lineOf(ctx.fx.muzzle?.lip);
  if (given) return given.map(vec).sort((p, q) => q[0] - p[0]);
  const d = drawnLip(ctx),
    a = ok(A?.lip) ? A.lip.map(vec).sort((p, q) => q[0] - p[0]) : null;
  if (d && a) {
    const mid = (L) => L[L.length >> 1];
    if (dist(mid(d), mid(a)) > 0.012) return a;
  }
  return d || a;
}

export function seatVole(ctx, O, R, info) {
  const { spec, base, A, m, n, part } = ctx,
    G = ctx.rig;
  if (!G.changed || !O.marks || O.vole === 0 || O.vole?.off) return;
  const m0 = base.marks.mouth;
  let at = vec(spec.marks.mouth);
  if (dist(at, m0) < 1e-5) {
    at = vec(A?.mouth) || vec(A?.mouth?.c) || vec(A?.mouth?.grip);
    if (!at) {
      const d = field(ctx, G.D, 0.015)(m0[0], m0[1], m0[2]);
      at = d ? add(m0, d) : m0;
    }
    spec.marks = { ...spec.marks, mouth: at.slice() };
  }
  R.vole = { at: at.slice(), d: sub(at, m0) };
  info.vole = { moved: mm(dist(at, m0)) };
  const Q = {
    ...VOLE,
    ...(typeof O.vole === 'object' ? O.vole : {}),
    ...(typeof O.vole === 'string' ? { hold: O.vole } : {}),
  };
  const K = { ...(HOLDS[Q.hold] || HOLDS.a) };
  for (const k of [
    'grip',
    'back',
    'yaw',
    'pitch',
    'roll',
    'dorsal',
    'fore',
    'hind',
    'rollF',
    'rollH',
    'keep',
    'taper',
    'stow',
    'inside',
    'paws',
    'gap',
    'nudge',
    'weight',
    'fold',
    'tail',
    'swing',
    'girth',
  ])
    if (Q[k] !== undefined) K[k] = Q[k];
  if (Q.roll !== undefined && Q.dorsal === undefined) delete K.dorsal;
  if (Q.side) K.side = Q.side < 0 ? -1 : 1;
  const lip = lipLine(ctx);
  if (!lip) return;
  const J = jawFrame(ctx, lip);
  const LQ = lip
    .map((p) => {
      const q = J.to(p);
      q[2] = Math.abs(q[2]);
      return q;
    })
    .sort((p, q) => p[0] - q[0]);
  const a0 = LQ[0][0],
    a1 = LQ[LQ.length - 1][0],
    span = a1 - a0;
  if (!(span > 0.02)) return;
  const lipH = table(LQ, 1);
  const NBk = 24,
    bw = span / (NBk - 1),
    half = new Float32Array(NBk),
    low = new Float32Array(NBk).fill(1);
  const Qv = new Float32Array(3 * n),
    near = [];
  for (let v = 0; v < n; v++) {
    const k = part[v];
    if (k !== 0 && k !== 4 && k !== 7) continue;
    const p = g3(m.pos, v);
    if (p[0] < J.o[0] - 0.03) continue;
    const q = J.to(p);
    Qv.set(q, 3 * v);
    if (q[0] < -0.01 || q[1] > lipH(q[0]) + 0.04 || q[1] < lipH(q[0]) - 0.09) continue;
    if (ctx.hidden?.[v]) continue;
    near.push(v);
    if (k === 4 || q[0] < a0 - bw || q[0] > a1 + bw) continue;
    const i = clamp(Math.round((q[0] - a0) / bw), 0, NBk - 1),
      h = q[1] - lipH(q[0]);
    if (Math.abs(h) < 0.004) half[i] = Math.max(half[i], Math.abs(q[2]));
    if (Math.abs(q[2]) < 0.008 && h < 0) low[i] = Math.min(low[i], h);
  }
  for (let i = 0; i < NBk; i++) {
    if (!half[i]) half[i] = table(LQ, 2)(a0 + i * bw);
    if (low[i] > 0) low[i] = -0.012;
  }
  const tab = (T, a) => {
    const f = clamp((a - a0) / bw, 0, NBk - 1.001),
      i = f | 0;
    return mix(T[i], T[i + 1], f - i);
  };
  const am = J.to(at)[0],
    ab = clamp(am - K.back / 1000, a0 + 0.35 * span, a1 - 0.08 * span),
    hb = lipH(ab),
    hw = tab(half, ab);
  const gap = (K.gap / 1000) * Q.gape,
    drop = gap * (1 - Q.lift),
    ang = drop / Math.hypot(ab, hb);
  const ca = Math.cos(ang),
    sa = Math.sin(ang);
  const open = (a, h) => [ca * a + sa * h, -sa * a + ca * h];
  const [ja, jh] = open(ab, hb);
  const sl = (lipH(ab + 0.01) - lipH(ab - 0.01)) / 0.02;
  const bf = norm([1, 0.5 * sl - 0.5 * ang, 0]),
    bu = [-bf[1], bf[0], 0];
  const c = [
    mix(ab, ja, 0.5) + (bu[0] * gap * Q.lift) / 2 + K.nudge[0] / 1000,
    mix(hb, jh, 0.5) + (bu[1] * gap * Q.lift) / 2 + K.nudge[1] / 1000,
    (K.nudge[2] / 1000) * K.side,
  ];
  const S = {
    c: r5(J.from(c)),
    f: r5(J.dir(bf)),
    u: r5(J.dir(bu)),
    l: [0, 0, K.side],
    half: +hw.toFixed(4),
    gap: +gap.toFixed(4),
  };
  const L = layout(),
    id = (v) => v;
  const down = norm(J.dir([0.5, -0.87, 0]));
  const Fr = frameOf(S, K, id, id, down),
    Sp = spine(L, S, K, Fr);
  const chain = [];
  for (let i = NT; i < NS; i++) {
    const s = L.jx[i] / L.size.len + GRIP0,
      [g1, g2] = girth(L, K, L.jx[i], Sp.xg, Sp.half),
      r = L.size.r * 0.5 * (prof(s, 1) + prof(s, 2));
    chain.push({ p: Sp.P[i], ru: Math.max(0.002, r * g1), rc: Math.max(0.002, r * g2) });
  }
  const body = (p) => {
    let best = null,
      bd = 1e9;
    for (let i = 0; i < chain.length - 1; i++) {
      const A1 = chain[i],
        B1 = chain[i + 1],
        e = sub(B1.p, A1.p),
        l2 = dot(e, e) || 1e-9,
        t = clamp(dot(sub(p, A1.p), e) / l2),
        q = mad(A1.p, e, t),
        o = sub(p, q);
      const ru = mix(A1.ru, B1.ru, t),
        rc = mix(A1.rc, B1.rc, t),
        hu = dot(o, S.u),
        hc = len(mad(o, S.u, -hu)),
        d = Math.hypot(hu / ru, hc / rc);
      if (d < bd) {
        bd = d;
        best = { d, hu, hc, ru, rc, q };
      }
    }
    return best;
  };
  const NF_ = 40,
    fa = (i) => a0 + ((span + 0.006) * i) / NF_;
  const FT = { 1: new Float32Array(NF_ + 1), '-1': new Float32Array(NF_ + 1) };
  for (const s of [1, -1])
    for (let i = 0; i <= NF_; i++) {
      const a = fa(i),
        h = lipH(a) - 0.5 * drop * clamp(a / ab, 0, 1.4),
        w = s * tab(half, a) * 0.9;
      let f = 0;
      for (const dh of [-0.004, 0, 0.004]) f = Math.max(f, ss(1.12, 0.75, body(J.from([a, h + dh, w])).d));
      FT[s][i] = f;
    }
  for (const s of [1, -1])
    for (let it = 0; it < 3; it++) {
      const T0 = FT[s].slice();
      for (let i = 0; i <= NF_; i++)
        FT[s][i] = Math.max(T0[i] * 0.97, (T0[Math.max(0, i - 1)] + 2 * T0[i] + T0[Math.min(NF_, i + 1)]) / 4);
    }
  {
    const f = 0.5 * (FT[1][NF_] + FT[-1][NF_]);
    for (const s of [1, -1]) for (let i = NF_ - 4; i <= NF_; i++) FT[s][i] = mix(FT[s][i], f, (i - NF_ + 4) / 4);
  }
  const fillAt = (a, s) => {
    const f = clamp((a - a0) / (span + 0.006)) * (NF_ - 0.001),
      i = f | 0;
    return mix(FT[s][i], FT[s][i + 1], f - i);
  };
  const flAt = (a, w) =>
    mix(0.5 * (fillAt(a, 1) + fillAt(a, -1)), fillAt(a, w < 0 ? -1 : 1), ss(0.0, 0.008, Math.abs(w)));
  const D = new Float32Array(3 * n),
    jawW = new Float32Array(n);
  const cut = a0 + 0.22 * span,
    EDGE = 0.0025;
  const ramp = (e, x) => clamp(0.5 - (0.5 * x) / e);
  const shift = (a, h0, w, h, j, crisp, fl, inner) => {
    const [oa, oh] = open(a, h0);
    let da = (oa - a) * j,
      dh = (oh - h0) * j,
      dw = 0;
    const g = drop * clamp(a / ab, 0, 1.4);
    dh += gap * Q.lift * fl * crisp * ss(0.02, 0.0, h) * (1 - j);
    const shut = Q.close * (1 - fl) * crisp * g;
    dh += shut * 0.7 * j * ss(-0.02, -0.003, h) - shut * 0.3 * (1 - j) * ss(0.014, 0.002, h);
    if (inner > 0) {
      const tk = Q.tuck * inner * Math.min(1, (g * (1 - Q.close * (1 - fl))) / 0.008);
      dw -= w * 0.35 * tk;
      da -= 0.006 * tk * ss(a1 - 0.025, a1, a);
    }
    return J.dir([da, dh, dw]);
  };
  const strips = near.filter((v) => part[v] === 4),
    across = new Float32Array(n);
  const lined = strips.length > 40 && Q.line > 0;
  if (lined) {
    const hh = (v) => Qv[3 * v + 1] - lipH(Qv[3 * v]);
    for (const v of strips) {
      const a = Qv[3 * v],
        h = hh(v),
        sd = Qv[3 * v + 2] < -0.002 ? -1 : 1;
      let lo = h,
        hi = h;
      for (const u of strips) {
        if (Math.abs(Qv[3 * u] - a) > 0.0018 || (Qv[3 * u + 2] < -0.002 ? -1 : 1) !== sd) continue;
        const k = hh(u);
        if (k < lo) lo = k;
        if (k > hi) hi = k;
      }
      across[v] = hi - lo > 2e-4 ? (2 * (h - lo)) / (hi - lo) - 1 : 0;
    }
    for (const l of ctx.list) {
      const cnt = l.i1 - l.i0;
      if (l.k !== 4 || cnt % 3 || cnt < 30) continue;
      let d = 0,
        agree = 0,
        rows = 0;
      for (let v = l.i0; v < l.i1; v += 3) {
        if (Math.abs(Qv[3 * v] - Qv[3 * v + 6]) > 0.004) {
          agree = -1e9;
          break;
        }
        const e = hh(v + 2) - hh(v);
        if (Math.abs(e) > 1e-4) {
          d += e;
          rows++;
        }
      }
      for (let v = l.i0; v < l.i1; v += 3) {
        const e = hh(v + 2) - hh(v);
        if (Math.abs(e) > 1e-4 && e * d > 0) agree++;
      }
      if (rows > 8 && agree > 0.9 * rows)
        for (let v = l.i0; v < l.i1; v += 3) for (let c = 0; c < 3; c++) across[v + c] = (c - 1) * Math.sign(d);
    }
  }
  for (const v of near) {
    const a = Qv[3 * v],
      h0 = Qv[3 * v + 1],
      w = Qv[3 * v + 2],
      h = h0 - lipH(a);
    const crisp = ss(a0 - 0.004, cut, a),
      e = mix(0.018, EDGE, crisp);
    let j = ramp(e, h);
    if (a < a0) j = mix(ss(0.02, -0.02, h0 - mix(0, lipH(a0), clamp(a / a0))), j, ss(a0 - 0.025, a0, a));
    const fade = ss(0.0, a0 * 0.95, a) * (1 - ss(0.05, 0.085, -h));
    let inner = crisp * (1 - Math.abs(2 * j - 1)),
      fl = flAt(a, w),
      hh = h;
    if (part[v] === 4) {
      const r = across[v];
      if (lined) {
        j = mix(j, clamp(0.5 - 0.75 * r), crisp);
        inner = 0.4 * crisp * (1 - Math.min(1, Math.abs(r) * 1.5));
        hh = r * EDGE;
      } else {
        j = 0;
        inner = 0;
      }
    } else inner = crisp * (1 - ss(0.5 * EDGE, 2 * EDGE, Math.abs(h)));
    jawW[v] = j * fade;
    D.set(shift(a, h0, w, hh, j * fade, crisp, fl, inner), 3 * v);
  }
  const Wp = new Float32Array(n);
  if (Q.wrap > 0)
    for (const v of near) {
      if (part[v]) continue;
      const a = Qv[3 * v],
        h = Qv[3 * v + 1] - lipH(a);
      if (a < a0 || Math.abs(h) > 0.022) continue;
      const p = add(g3(m.pos, v), g3(D, v)),
        B = body(p);
      if (B.d > 1.3) continue;
      const sg = jawW[v] > 0.5 ? -1 : 1,
        want = B.hc < B.rc ? B.ru * Math.sqrt(1 - (B.hc / B.rc) ** 2) : 0;
      Wp[v] =
        Math.min(0.004, Math.max(0, want * 0.8 - sg * B.hu)) *
        ss(0.022, 0.006, Math.abs(h)) *
        Q.wrap *
        sg *
        Math.abs(2 * jawW[v] - 1);
    }
  const adj = ctx.getAdj(),
    act = near.filter((v) => !part[v]);
  const ease = (A0, c, it, lam) => {
    let X = A0,
      Y = A0.slice();
    for (let i = 0; i < it; i++) {
      for (const v of act) {
        const e0 = adj.off[v],
          e1 = adj.off[v + 1];
        if (e0 === e1) continue;
        const l = lam(v);
        if (!l) {
          for (let q = 0; q < c; q++) Y[c * v + q] = X[c * v + q];
          continue;
        }
        for (let q = 0; q < c; q++) {
          let s = 0;
          for (let e = e0; e < e1; e++) s += X[c * adj.A[e] + q];
          Y[c * v + q] = X[c * v + q] + (s / (e1 - e0) - X[c * v + q]) * l;
        }
      }
      [X, Y] = [Y, X];
    }
    return X;
  };
  const Ws = ease(Wp, 1, 8, () => 0.6);
  for (const v of near) {
    const k = 1.4 * Ws[part[v] ? ctx.nearest(g3(m.pos, v), 0) : v];
    if (k) for (let q = 0; q < 3; q++) D[3 * v + q] += S.u[q] * k;
  }
  const X = ease(
    D,
    3,
    4,
    (v) =>
      0.5 * (1 - ss(cut - 0.01, cut + 0.01, Qv[3 * v]) * ss(0.008, 0.004, Math.abs(Qv[3 * v + 1] - lipH(Qv[3 * v])))),
  );
  if (lined)
    for (const v of strips) {
      const a = Qv[3 * v],
        w = Qv[3 * v + 2],
        o = 0.0008 * Q.line * ss(a0, cut, a) * flAt(a, w);
      const d = J.dir([o * ss(a1 - 0.012, a1, a), 0, (w < 0 ? -1 : 1) * o]);
      for (let q = 0; q < 3; q++) X[3 * v + q] += d[q];
    }
  for (let i = 0; i < X.length; i++) if (Math.abs(X[i]) < 1e-5) X[i] = 0;
  if (gap > 1e-4) ctx.shapes.push({ name: 'rigGape', delta: X, weights: [0, 0] });
  carryStrands(ctx);
  const C = ctx.C,
    I = m.index,
    mag = (v) => Math.hypot(X[3 * v], X[3 * v + 1], X[3 * v + 2]);
  let snapped = 0;
  for (let s = 0; s < C.count; s++) {
    const t = 3 * C.tri[s],
      a = I[t],
      b = I[t + 1],
      e = I[t + 2];
    const wa = jawW[a],
      wb = jawW[b],
      we = jawW[e];
    if (Math.max(wa, wb, we) - Math.min(wa, wb, we) < 0.4) continue;
    const b1 = C.bary[2 * s],
      b2 = C.bary[2 * s + 1],
      b0 = 1 - b1 - b2,
      dn = wa * b0 + wb * b1 + we * b2 > 0.5;
    const k = [
      [wa, b0, 0],
      [wb, b1, 1],
      [we, b2, 2],
    ]
      .filter((q) => q[0] > 0.5 === dn)
      .sort((p, q) => q[1] - p[1])[0][2];
    C.bary[2 * s] = k === 1 ? 1 : 0;
    C.bary[2 * s + 1] = k === 2 ? 1 : 0;
    snapped++;
  }
  const W = spec.whiskers;
  if (W)
    for (let s = 0; s < W.count; s++) {
      const r = g3(W.pos, s * W.k),
        v = ctx.nearest(r, 0);
      if (v >= 0 && jawW[v] > 0.5 && mag(v) > 0.001 && dist(r, g3(m.pos, v)) < 0.01) {
        const t = ctx.triOf(v);
        if (t >= 0) {
          const k = [0, 1, 2].find((q) => I[3 * t + q] === v);
          W.tri[s] = t;
          W.bary[2 * s] = k === 1 ? 1 : 0;
          W.bary[2 * s + 1] = k === 2 ? 1 : 0;
        }
      }
    }
  Object.assign(R.vole, { seat: S, K, shape: gap > 1e-4 ? 'rigGape' : null, head: ctx.BI.head });
  G.gape = X;
  Object.assign(info.vole, { hold: Q.hold, gapeDeg: +(ang * 57.3).toFixed(1), gap: mm(gap), half: mm(hw), snapped });
}
