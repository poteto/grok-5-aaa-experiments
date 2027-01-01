import { H, D2R, rad, P, N } from './spec.js';
import { G, add, sub, mul, madd, norm, cross, dot, len, lerp, lerp3, clamp } from './kit.js';
const sm = G.smooth;
/* 
                                                                                                                         
                                                                                              
 */
function quadFlap(k, F, at, ax, sp, nl, Lh, up, inw) {
  const C = F.corners;
  const loc = ([o, u]) => [o * up + u * inw, u * up - o * inw];
  const T0 = [0, 0],
    L0 = [0, Lh],
    T1 = loc(C.low),
    L1 = loc(C.high);
  const mix = (p, q, t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
  const d2 = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
  const dl = (p, a, b) => Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / d2(a, b);
  const th = (u) => (F.thick / 2) * lerp(1, F.taper, u);
  const rr = (F.thick / 2) * 1.5,
    rc = F.corner;
  const spanL = d2(L0, L1),
    spanT = d2(T0, T1);
  const lead = (u) => {
    const p = mix(L0, L1, u),
      d = (1 - u) * spanL;
    if (d >= rc) return p;
    const q = 1 - d / rc,
      cut = rc * (1 - Math.sqrt(Math.max(0, 1 - q * q)));
    const t = mix(T0, T1, u),
      ch = d2(t, p);
    return mix(p, t, cut / ch);
  };
  const trail = (u) => mix(T0, T1, u);
  const sinL = Math.min(1, dl(T0, L0, L1) / Lh);
  const round = (x) => (x >= 1 ? 1 : Math.sqrt(Math.max(0, 1 - (1 - x) ** 2)));
  const pt = (u, v) => {
    const t = trail(u),
      l = lead(u),
      ch = d2(t, l),
      p = mix(t, l, v);
    const dLead = (1 - v) * ch * sinL,
      dTip = dl(p, T1, L1);
    const e = Math.min(dLead, dTip) / rr,
      e2 = Math.max(dLead, dTip) / rr;
    const m = e2 < 1 ? 1 - Math.hypot(1 - e, 1 - e2) : e;
    return { p, h: th(u) * round(Math.max(0, m)) };
  };
  const P3 = (u, v, sgn) => {
    const { p, h } = pt(u, v);
    return at(p[0], p[1], sgn * h);
  };
  const dense = (n, m, f, w) => {
    const o = [];
    for (let i = 0; i <= n; i++) o.push(((1 - f - w) * i) / n);
    o.push(1 - f);
    for (let i = 1; i <= m; i++) o.push(1 - f + f * Math.sin(((i / m) * Math.PI) / 2));
    return o;
  };
  const span = (spanL + spanT) / 2,
    band = 0.12;
  const NB = 14,
    NR = 6,
    NC = 14;
  const us = dense(NB, NR, (rr / span) * 1.2, band / span);
  const V = us.map((u) => {
    const ch = d2(trail(u), lead(u)) * sinL;
    return dense(NC, NR, Math.min(0.5, rr / ch), band / ch);
  });
  const face = (m, sgn, i0, i1, j0, j1) => {
    const rows = [],
      uv = [];
    for (let j = j0; j <= j1; j++) {
      const r = [],
        w = [];
      for (let i = i0; i <= i1; i++) {
        const { p, h } = pt(us[j], V[j][i]);
        r.push(at(p[0], p[1], sgn * h));
        w.push(p);
      }
      rows.push(r);
      uv.push(w);
    }
    k.grid(m, rows, (i, j) => uv[j][i], mul(nl, sgn));
  };
  const iE = us.length - 1,
    jE = NC + 1 + NR;
  for (const [sgn, m, i, j] of [
    [-1, 'tileF', NC + 1, NB + 1],
    [1, 'flapF', NC, NB],
  ]) {
    face(m, sgn, 0, i, 0, j);
    face('tileS', sgn, i, jE, 0, iE);
    face('tileS', sgn, 0, i, j, iE);
  }
  const cap = [0, 0.5, 1].map((t) => us.map((u) => lerp3(P3(u, 0, -1), P3(u, 0, 1), t)));
  const te = [T1[1] - T0[1], -(T1[0] - T0[0])];
  k.grid('tileS', cap, (i, j) => [us[i] * spanT, (j * F.thick) / 2], add(mul(sp, te[0]), mul(ax, te[1])));
}
/*                                                      */
export function flap(k, F, y0, side, fwd) {
  const a = side * F.az * D2R;
  const out = F.out;
  const radial = [Math.sin(a), 0, Math.cos(a)];
  const lee = [-Math.cos(a) * side, 0, Math.sin(a) * side];
  const A = P(a, rad(y0) + out, y0),
    B = P(a, rad(y0 + F.len) + out, y0 + F.len);
  const ax = norm(sub(B, A)),
    Lh = len(sub(B, A));
  const f = F.fold * D2R;
  let sp = add(mul(radial, Math.cos(f)), mul(lee, Math.sin(f)));
  sp = norm(madd(sp, ax, -dot(sp, ax)));
  let nl = norm(cross(sp, ax));
  if (dot(nl, lee) < 0) nl = mul(nl, -1);
  const at = (s, c, t) => [
    A[0] + sp[0] * s + ax[0] * c + nl[0] * t,
    A[1] + sp[1] * s + ax[1] * c + nl[1] * t,
    A[2] + sp[2] * s + ax[2] * c + nl[2] * t,
  ];
  const t0 = F.thick / 2;
  if (F.corners) quadFlap(k, F, at, ax, sp, nl, Lh, (B[1] - A[1]) / Lh, Math.hypot(B[0] - A[0], B[2] - A[2]) / Lh);
  else {
    const S = F.span,
      rc = F.corner;
    const th = (s) => F.thick * lerp(1, F.taper, clamp(s / S, 0, 1));
    const c0 = (s) => F.rise * (s / S);
    const c1 = (s) => {
      const sl = F.sweep / S,
        base = Lh - sl * s;
      const d = S - s;
      return d < rc ? base - (rc - Math.sqrt(Math.max(0, rc * rc - (rc - d) ** 2))) * 1.2 : base;
    };
    const half = (s, d, e) => {
      const t = th(s) / 2,
        rr = t * 1.6;
      let h = t;
      if (d < rr) {
        const q = 1 - d / rr;
        h = t * Math.sqrt(Math.max(0, 1 - q * q));
      }
      const te = F.trail;
      if (te < 1) h *= lerp(te, 1, sm(0, 1.2, e));
      const dt = S - s,
        bt = 0.12;
      if (dt < bt) h *= 0.8 + 0.2 * Math.sqrt(Math.max(0, 1 - (1 - dt / bt) ** 2));
      return h;
    };
    const NS = k.hi ? 16 : 6;
    const ss = Array.from({ length: NS + 1 }, (_, i) => (S * i) / NS);
    if (k.hi) ss.splice(NS, 0, S - 0.3, S - 0.12, S - 0.05);
    const st = [...new Set(ss.map((v) => +v.toFixed(4)))].sort((p, q) => p - q);
    const NC = k.hi ? 10 : 4,
      NR = k.hi ? 7 : 3;
    const chord = (s, i) => {
      const ch = c1(s) - c0(s),
        rr = th(s) * 0.8,
        body = ch - rr;
      if (i <= NC) return body * (i / NC);
      const q = (i - NC) / NR;
      return body + rr * Math.sin((q * Math.PI) / 2);
    };
    const NT = NC + NR;
    const pt = (s, e, sgn, lift = 0) => {
      const ch = c1(s) - c0(s);
      return at(s, c0(s) + e, sgn * (half(s, ch - e, e) + lift));
    };
    const idx = Array.from({ length: NT + 1 }, (_, i) => i);
    const face = (m, sgn, i0, i1) => {
      const ii = idx.slice(i0, i1 + 1);
      k.grid(
        m,
        st.map((s) => ii.map((i) => pt(s, chord(s, i), sgn))),
        (i, j) => [st[j], c0(st[j]) + chord(st[j], ii[i])],
        mul(nl, sgn),
      );
    };
    face('tileF', -1, 0, NC);
    face('tileS', -1, NC, NT);
    const wrapI = NC - Math.max(1, Math.round(NC * F.wrap));
    face(F.leeTiles ? 'tileF' : 'flap', 1, 0, wrapI);
    face('tileS', 1, wrapI, NT);
    const capRows = (list, n = 2) =>
      Array.from({ length: n + 1 }, (_, j) => list.map(([s, e]) => lerp3(pt(s, e, -1), pt(s, e, 1), j / n)));
    const tipL = idx.map((i) => [S, chord(S, i)]);
    k.grid('tileS', capRows(tipL), (i, j) => [tipL[i][1], (j * th(S)) / 2], sp);
    k.grid('tileS', capRows(st.map((s) => [s, 0])), (i, j) => [st[i], (j * th(st[i])) / 2], mul(ax, -1));
    if (k.hi && !fwd) {
      for (let i = 0; i < 4; i++) {
        const s = 0.5 + (i * (S - 1)) / 4,
          t = half(s, 5, 0) * 0.55,
          o = -0.006;
        k.quad(
          'void',
          at(s, c0(s) + o, -t),
          at(s + 0.3, c0(s + 0.3) + o, -t),
          at(s + 0.3, c0(s + 0.3) + o, t),
          at(s, c0(s) + o, t),
          mul(ax, -1),
        );
      }
    }
  }
  const rootA = Array.from({ length: 9 }, (_, i) => (i / 8) * Math.PI);
  const rootC = Array.from({ length: 9 }, (_, j) => lerp(0, Lh, j / 8));
  const root = F.corners ? 'hinge' : 'gun';
  k.grid(
    root,
    rootC.map((c) => rootA.map((q) => at(-Math.sin(q) * t0 * 0.8, c, Math.cos(q) * t0))),
    (i, j) => [i * 0.1, rootC[j]],
    mul(sp, -1),
  );
  for (const [c, sg] of [
    [0, -1],
    [Lh, 1],
  ])
    k.poly(
      root,
      rootA.map((q) => at(-Math.sin(q) * t0 * 0.8, c, Math.cos(q) * t0)),
      mul(ax, sg),
    );
  const wind = mul(lee, -1);
  const ext0 = F.ext0,
    ext1 = F.ext1;
  const W = F.fair,
    Wl = F.fairL;
  const env = (c) => Math.min(ext0 > 0.05 ? sm(-ext0, 0.05, c) : 1, 1 - sm(Lh - 0.05, Lh + ext1, c));
  const sec = (c) => {
    const o = at(0, c, 0),
      yy = clamp(o[1], H.base + 0.02, H.tip - 1),
      R = rad(yy);
    const base = P(a, R, yy);
    const e = env(c);
    const hh = (out - t0 * 0.2) * (0.02 + 0.98 * e);
    const q = (t, h) => {
      const sag = R - Math.sqrt(Math.max(0, R * R - t * t));
      return madd(madd(base, wind, t), radial, h - sag * (1 - clamp(h / Math.max(hh, 0.01), 0, 1)));
    };
    const w = W * (0.35 + 0.65 * e),
      wl = Wl * (0.35 + 0.65 * e),
      top = t0 * 1.05 * e + 0.01;
    return { q, hh, w, wl, top, e };
  };
  const cs = [];
  const nE = k.hi ? 8 : 3,
    nM = k.hi ? 12 : 4;
  if (ext0 > 0.05) for (let i = 0; i < nE; i++) cs.push(lerp(-ext0, 0.05, i / nE));
  else cs.push(0);
  const cStart = ext0 > 0.05 ? 0.05 : 0;
  for (let i = 0; i <= nM; i++) cs.push(lerp(cStart, Lh - 0.05, i / nM));
  for (let i = 1; i <= nE; i++) cs.push(lerp(Lh - 0.05, Lh + ext1, i / nE));
  const wprof = (z, n = 6) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const u = i / n;
      return [lerp(z.w, z.top, u), z.hh * Math.sin((u * Math.PI) / 2) ** 0.8 - 0.04 * (1 - u)];
    });
  const lprof = (z) => [
    [-z.top, z.hh],
    [-z.top - (z.wl - z.top) * 0.15, z.hh * 0.92],
    [-z.wl, -0.04],
  ];
  const build = (m, fn, hint, list = cs) => {
    const Z = list.map(sec),
      R2 = Z.map((z) => fn(z));
    const acc = R2[Math.floor(R2.length / 2)].reduce(
      (o, p, i, arr) => (o.push(i ? o[i - 1] + Math.hypot(p[0] - arr[i - 1][0], p[1] - arr[i - 1][1]) : 0), o),
      [],
    );
    k.grid(
      m,
      Z.map((z, j) => R2[j].map(([t, h]) => z.q(t, h))),
      (i, j) => [acc[i], list[j]],
      hint,
    );
  };
  build('tileS', (z) => wprof(z), add(radial, wind));
  build(
    root,
    (z) => [
      [z.top, z.hh],
      [-z.top, z.hh],
    ],
    radial,
  );
  const lm = F.leeTiles ? 'tileS' : F.corners ? 'hinge' : 'flap';
  if (!k.hi) {
    build(lm, lprof, add(radial, lee));
  } else {
    const bays = F.bays.map((b) => [b * Lh - F.bay / 2, b * Lh + F.bay / 2]);
    const cuts = [cs[0]];
    for (const [b0, b1] of bays) cuts.push(b0, b1);
    cuts.push(cs[cs.length - 1]);
    for (let i = 0; i < cuts.length - 1; i += 2) {
      const l = [cuts[i], ...cs.filter((c) => c > cuts[i] + 0.05 && c < cuts[i + 1] - 0.05), cuts[i + 1]];
      build(lm, lprof, add(radial, lee), l);
    }
    for (const [b0, b1] of bays) {
      const z0 = sec(b0),
        z1 = sec(b1);
      const lip = (z, u0, u1) => {
        const p = lprof(z);
        const g = (u) => [lerp(p[1][0], p[2][0], u), lerp(p[1][1], p[2][1], u)];
        return [g(u0), g(u1)];
      };
      build(lm, (z) => [lprof(z)[0], ...lip(z, 0, 0.18)], add(radial, lee), [b0, b1]);
      build(lm, (z) => lip(z, 0.82, 1), add(radial, lee), [b0, b1]);
      const o0 = lip(z0, 0.18, 0.82),
        o1 = lip(z1, 0.18, 0.82);
      const deep = (z, p) => z.q(z.top * 0.6, p[1] * 0.9 + 0.02);
      const A0 = z0.q(...o0[0]),
        A1 = z0.q(...o0[1]),
        B0 = z1.q(...o1[0]),
        B1 = z1.q(...o1[1]);
      const a0 = deep(z0, o0[0]),
        a1 = deep(z0, o0[1]),
        b0_ = deep(z1, o1[0]),
        b1_ = deep(z1, o1[1]);
      k.quad('void', a0, a1, b1_, b0_, lee);
      k.quad('soot', A0, A1, a1, a0, ax);
      k.quad('soot', B0, B1, b1_, b0_, mul(ax, -1));
      k.quad('soot', A0, B0, b0_, a0, mul(radial, -1));
      k.quad('soot', A1, B1, b1_, a1, radial);
      const cm = (b0 + b1) / 2,
        zm = sec(cm),
        r = F.bay * 0.13;
      const pin = (c, t, h) => sec(c).q(t, h);
      k.rod('bright', pin(b0, -0.02, zm.hh * 0.72), pin(b1, -0.02, zm.hh * 0.72), r * 0.7, 10);
      k.rod('gun', pin(cm - 0.12, -0.02, zm.hh * 0.72), pin(cm + 0.12, -0.02, zm.hh * 0.72), r * 1.3, 12);
      const p0 = pin(cm, -zm.wl * 0.15, zm.hh * 0.25),
        p1 = pin(cm, -zm.top * 0.9, zm.hh * 0.7);
      k.rod('dull', p0, lerp3(p0, p1, 0.6), r * 1.2, 12);
      k.rod('bright', lerp3(p0, p1, 0.6), p1, r * 0.6, 8);
    }
  }
  if (ext0 <= 0.05) {
    const z = sec(0);
    k.poly(
      'tileS',
      [...wprof(z), ...lprof(z)].map(([t, h]) => z.q(t, h)),
      mul(ax, -1),
    );
  }
}
