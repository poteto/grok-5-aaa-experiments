import { LOBES, LOBE_X, STRIPS, lobeHalf } from '../../focus/creature/kit/plants/pa-atlas.js';
import {
  TAU,
  MM,
  PETAL,
  clamp,
  mix,
  ss,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  dist,
  norm,
  mix3,
  perp,
  flat,
  rot,
  bez,
  rng,
  noise,
  grid,
  steps,
  tube,
} from './perch-mesh.js';

export const FORM = {
  wide: 0.935,
  long: 1.01,
  peak: 0.38,
  point: 1.3,
  cup: 0.55,
  dome: 0.1,
  arch: 0.13,
  curl: 0.11,
  twist: 0.3,
  even: 0.8,
  mouth: 1.15,
  blush: 0.03,
  deep: 2.6,
  well: 0.6,
  gap: 6.5,
  move: 4,
  bend: 1.5,
  spread: 0.5,
  bake: 0.7,
  depth: 0.65,
  ao: 1.025,
  gain: [1.075, 1.225, 1.225],
  tr: 1.1,
  sheen: 0.05,
  crown: 0,
  calm: 0.6,
};

const cr = (a, b, c, d, f) => {
  const o = [0, 0, 0];
  for (let k = 0; k < 3; k++)
    o[k] =
      0.5 *
      (2 * b[k] +
        (c[k] - a[k]) * f +
        (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f +
        (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f);
  return o;
};
function sampler(rows, key, pos) {
  const n = rows.length - 1;
  return (t) => {
    let i = 0;
    while (i < n - 1 && rows[i + 1][key] < t) i++;
    const A = rows[i],
      B = rows[i + 1],
      f = clamp((t - A[key]) / Math.max(1e-6, B[key] - A[key]));
    const p0 = i > 0 ? rows[i - 1][pos] : mad(A[pos], sub(A[pos], B[pos]), 1),
      p3 = i + 2 <= n ? rows[i + 2][pos] : mad(B[pos], sub(B[pos], A[pos]), 1);
    return { A, B, f, p: cr(p0, A[pos], B[pos], p3, f), at: (k) => mix(A[k], B[k], f) };
  };
}

function outline(W, base, pk, pt) {
  return (t) => {
    if (t < pk) {
      const s = t / pk;
      return W * (base + (1 - base) * (1 - (1 - s) ** 2.2));
    }
    const s = (t - pk) / (1 - pk);
    return W * Math.max(0.01, (1 - s ** (1.75 / pt)) ** (0.95 * pt));
  };
}
const areaOf = (w) => {
  let a = 0;
  for (let i = 0; i < 20; i++) a += w((i + 0.5) / 20);
  return a / 20;
};

function arrange(H, O, feet, probes, R) {
  const open = H.florets.filter((F) => !F.spent && F.throat);
  open.forEach((F, i) => {
    F.i = i;
    F.off = [0, 0, 0];
    F.pin = false;
    F.R = F.L * 1.1;
    for (const l of F.lobes) {
      l.rd = l.rd0 = flat(sub(l.rows[l.rows.length - 1].c, F.mouth), F.ax);
      l.bend = 0;
      l.hold = false;
    }
  });
  for (const f of feet)
    if (f.F) {
      f.F.pin = true;
      if (!f.l) continue;
      f.l.hold = true;
      const l = f.l;
      if (l.aimed) continue;
      l.aimed = true;
      const e = sub(f.pos, f.F.mouth),
        to = flat(e, f.F.ax),
        ang = Math.atan2(dot(cross(l.rd, to), f.F.ax), dot(l.rd, to));
      l.turn = clamp(ang * 0.8, -0.3, 0.3);
      l.rd = rot(l.rd, f.F.ax, l.turn);
      l.reach = len(mad(e, f.F.ax, -dot(e, f.F.ax)));
    }
  for (const p of probes) {
    let best = null,
      bd = 0.008;
    for (const F of open) {
      const d = dist(F.mouth, p);
      if (d < bd) {
        bd = d;
        best = F;
      }
    }
    if (best) best.pin = best.probed = true;
  }
  const pairs = [];
  for (let i = 0; i < open.length; i++)
    for (let j = i + 1; j < open.length; j++) {
      const A = open[i],
        B = open[j],
        e = sub(B.mouth, A.mouth),
        d = len(e),
        reach = (A.R + B.R) * 0.85;
      if (d > reach || dot(A.ax, B.ax) < 0.2) continue;
      const n = norm(add(A.ax, B.ax)),
        h = dot(e, n),
        lat = mad(e, n, -h),
        ld = len(lat);
      if (Math.abs(h) > 0.012) continue;
      const up = h > 0.0002 || (Math.abs(h) <= 0.0002 && R() < 0.5);
      pairs.push({ lo: up ? A : B, hi: up ? B : A, n, k: 1 - ss(reach * 0.55, reach, ld) });
    }
  const gap = O.gap * MM,
    lim = O.move * MM;
  for (let it = 0; it < 12; it++)
    for (const { lo, hi, n, k } of pairs) {
      const e = sub(add(hi.mouth, hi.off), add(lo.mouth, lo.off)),
        h = dot(e, n),
        want = gap * k * (lo.L / 0.01);
      const wl = lo.pin ? 0 : 1,
        wh = hi.pin ? 0 : 1,
        s = wl + wh;
      if (!s) continue;
      if (h < want) {
        const d = (want - h) * 0.5;
        lo.off = mad(lo.off, n, (-d * wl) / s);
        hi.off = mad(hi.off, n, (d * wh) / s);
      }
      const lat = mad(e, n, -h),
        ld = len(lat),
        sp = (lo.R + hi.R) * 0.55;
      if (ld < sp && ld > 1e-4) {
        const d = ((sp - ld) * 0.12 * O.spread) / ld;
        lo.off = mad(lo.off, lat, (-d * wl) / s);
        hi.off = mad(hi.off, lat, (d * wh) / s);
      }
      for (const F of [lo, hi]) {
        const m = len(F.off);
        if (m > lim) F.off = mul(F.off, lim / m);
      }
    }
  let mean = [0, 0, 0],
    cnt = 0;
  for (const F of open)
    if (!F.pin) {
      mean = add(mean, F.off);
      cnt++;
    }
  if (cnt) {
    mean = mul(mean, 1 / cnt);
    for (const F of open) if (!F.pin) F.off = mad(F.off, mean, -1);
  }
  for (const { lo, hi, n, k } of pairs)
    for (const [F, G, sg] of [
      [hi, lo, 1],
      [lo, hi, -1],
    ]) {
      const fm = add(F.mouth, F.off),
        gm = add(G.mouth, G.off);
      for (const l of F.lobes) {
        if (l.hold) continue;
        const tip = add(l.rows[l.rows.length - 1].c, F.off),
          mid = mix3(fm, tip, 0.75),
          e = sub(mid, gm),
          h = dot(e, n),
          ld = len(mad(e, n, -h));
        if (ld > G.R * 0.9) continue;
        const need = gap * 0.8 - sg * h;
        if (need <= 0) continue;
        l.bend = clamp(
          l.bend + sg * Math.min(need, 3 * MM) * 0.5 * (1 - ss(G.R * 0.5, G.R * 0.9, ld)) * (0.4 + 0.6 * k),
          -O.bend * MM,
          O.bend * MM,
        );
      }
    }
  for (const f of feet)
    for (const F of open) {
      if (F.pin || dist(F.mouth, f.pos) > F.R + 4 * MM) continue;
      const up = dot(F.off, F.ax);
      if (up > 0) F.off = mad(F.off, F.ax, -up);
      for (const l of F.lobes) if (l.bend > 0 && dist(l.rows[l.rows.length >> 1].c, f.pos) < 9 * MM) l.bend = 0;
    }
  for (const F of open) {
    F.crown = 0;
    if (O.crown && feet.length) {
      let d = 1;
      for (const f of feet) d = Math.min(d, dist(f.pos, F.mouth));
      F.crown = O.crown * (1 - ss(0.008, 0.024, d));
      F.off = mul(F.off, 1 - 0.6 * F.crown);
      for (const l of F.lobes) l.bend *= 1 - F.crown;
    }
  }
  for (const F of open) {
    F.lift = 0;
    for (const l of F.lobes) {
      const e = sub(l.rows[l.rows.length - 1].c, l.rows[0].c);
      l.lift = dot(e, F.ax) / l.L;
      F.lift += l.lift / F.lobes.length;
    }
  }
  return open;
}

function sepal(M, s, k, fine) {
  const d = sub(s.b, s.a),
    L = len(d);
  if (L < 1e-4) return;
  const T = norm(d),
    sd = perp(T),
    nr = cross(sd, T);
  M.take(s);
  const w = 0.00065 * k;
  grid(M, fine ? [0, 0.3, 0.6, 0.85, 1] : [0, 0.5, 1], fine ? [-1, 0, 1] : [-1, 1], (t, u, q) => {
    const hw = w * (t < 0.3 ? mix(0.7, 1, t / 0.3) : Math.max(0.03, 1 - ((t - 0.3) / 0.7) ** 1.3));
    q.p = mad(mad(mad(s.a, T, L * t), sd, u * hw), nr, 0.12 * L * t * t + 0.4 * Math.abs(u) * hw);
    q.n = nr;
    M.uv(STRIPS.bract, 0.5 + 0.4 * u, t);
  });
}

function stalkTube(M, T, ts, seg, { off = null, rad = null, rib = 0, ribs = 5, cap = false, side } = {}) {
  const S = sampler(T.rings, 's', 'p'),
    smp = ts.map(S),
    P = smp.map((q, i) => (off ? mad(q.p, off, ss(0, 1, ts[i])) : q.p));
  const idx = new Map(ts.map((t, i) => [t, i]));
  return tube(
    M,
    P,
    (t, a) => {
      const q = smp[idx.get(t)];
      let r = q.at('r');
      if (rad) r = rad(t, r);
      return rib ? r * (1 + rib * Math.cos(ribs * a)) : r;
    },
    {
      seg,
      ts,
      side,
      cap,
      tile: T.T,
      vmap: (t) => smp[idx.get(t)].at('t'),
      hook: (t, i) => M.take(smp[i].A, smp[i].B, smp[i].f),
    },
  );
}

function lobe(M, R, F, l, O, Q, ctx) {
  const { mouth, ax, rm, k } = ctx,
    B = LOBES[l.tile],
    S = sampler(l.rows, 't', 'c');
  const rd = l.rd,
    rd0 = l.rd0 || rd,
    sd0 = cross(rd0, ax),
    sd = cross(rd, ax),
    L = l.L,
    calm = (l.hold ? O.calm : 1) * (1 - 0.5 * F.crown),
    crown = F.crown;
  const r0 = dot(sub(l.rows[0].c, F.mouth), rd0),
    r1 = dot(sub(l.rows[l.rows.length - 1].c, F.mouth), rd0);
  let ws = 0;
  for (const r of l.rows) {
    const hw = lobeHalf(B, r.t);
    if (hw > 0.1) ws = Math.max(ws, dist(r.a, r.b) / 2 / (hw * L));
  }
  const W0 = B.w * L * ws,
    pk = O.peak + (B.peak - 0.44) + R.s(0.03),
    pt = O.point * R.r(0.92, 1.08);
  const claw = rm * 0.9 * Math.tan(Math.PI / F.lobes.length) * 1.12;
  const old = areaOf((t) => lobeHalf(B, t) * L * ws);
  let W = clamp((old / areaOf(outline(1, 0.5, pk, pt))) * O.wide, W0 * 0.85, W0 * 1.25);
  let grow = O.long * R.r(0.98, 1.02),
    width = outline(W, clamp(claw / W, 0.35, 0.8), pk, pt);
  if (l.hold) {
    grow = clamp((l.reach + 3 * MM - r0) / (r1 - r0), 1, 1.15);
    const at = clamp((l.reach - r0) / ((r1 - r0) * grow), 0.3, 0.75);
    width = outline(Math.max(W, W0 * 1.0), clamp(claw / W, 0.4, 0.8), clamp(at, 0.4, 0.6), 1.0);
  }
  const cup = O.cup * ctx.cup * R.r(0.9, 1.1) * calm,
    arch = O.arch * ctx.arch * R.r(0.85, 1.15) * calm * L,
    curl = O.curl * ctx.arch * R.r(0.8, 1.2) * calm * L,
    dome = O.dome * R.r(0.8, 1.2);
  const tw = (ctx.hand * O.twist * R.r(0.8, 1.2) + R.s(0.04)) * calm,
    asym = R.s(0.05),
    ph = R() * TAU,
    wave = R.r(0.01, 0.04) * calm;
  const sink = 0.5 * MM * k,
    even = l.hold ? 0 : (F.lift - l.lift) * O.even * L,
    g0 = O.gain[0],
    g1 = O.gain[1],
    g2 = O.gain[2];
  const K = 20,
    C = [];
  for (let i = 0; i <= K; i++) {
    const t = i / K,
      e = sub(S(t).p, F.mouth);
    let r = dot(e, rd0),
      h = dot(e, ax);
    const s = dot(e, sd0) * (l.hold ? 0.3 : 1);
    r = r0 + (r - r0) * grow;
    h *= grow;
    r += (rm * 0.9 - r0) * (1 - ss(0, 0.6, t));
    h += even * t;
    h +=
      -sink * (1 - ss(0, 0.3, t)) +
      arch * (Math.sin(Math.PI * Math.min(1, t * 1.05)) - 0.45) * ss(0, 0.25, t) -
      curl * (t ** 3 - 0.2) +
      l.bend * ss(0.1, 0.8, t);
    C.push([r, h, s]);
  }
  const at = (t) => {
    const x = t * K,
      i = Math.min(K - 1, x | 0),
      g = x - i;
    return [mix(C[i][0], C[i + 1][0], g), mix(C[i][1], C[i + 1][1], g), mix(C[i][2], C[i + 1][2], g)];
  };
  const world = (q) => mad(mad(mad(mouth, rd, q[0]), ax, q[1]), sd, q[2]);
  l.spine = [0.15, 0.4, 0.65, 0.9].map((t) => world(at(t)));
  l.W2 = W;
  const rows = Q.rows.map((t) => {
    const q = at(t),
      a = at(Math.max(0, t - 0.05)),
      b = at(Math.min(1, t + 0.05)),
      dr = b[0] - a[0],
      dh = b[1] - a[1];
    const nr = norm(mad(mul(rd, -dh), ax, dr)),
      w = tw * ss(0.05, 0.9, t),
      cw = Math.cos(w),
      sw = Math.sin(w);
    const smp = S(t),
      { A, B: Z, f } = smp,
      body = ss(0, 0.2, t);
    const side = (key) => [
      mix(A[key].ao, Z[key].ao, f),
      mix(A[key].tr, Z[key].tr, f),
      mix(A[key].col[0], Z[key].col[0], f),
      mix(A[key].col[1], Z[key].col[1], f),
      mix(A[key].col[2], Z[key].col[2], f),
    ];
    const fold = cup * (1.15 - 0.45 * ss(0.3, 0.95, t)) * mix(0.5, 1, body);
    return {
      smp,
      c: world(q),
      rr: q[0],
      st: mad(mul(sd, cw), nr, sw),
      nt: mad(mul(nr, cw), sd, -sw),
      hw: width(t),
      wrap: (1 - ss(0, 0.3, t)) * 0.7,
      body,
      fold,
      mid: [
        mix(A.ao, Z.ao, f),
        mix(A.tr, Z.tr, f),
        mix(A.col[0], Z.col[0], f),
        mix(A.col[1], Z.col[1], f),
        mix(A.col[2], Z.col[2], f),
      ],
      ea: side('ea'),
      eb: side('eb'),
      wa: wave * Math.sin(t * 6 + ph) * ss(0.3, 0.7, t),
      wb: wave * Math.sin(t * 6 + ph + 2) * ss(0.3, 0.7, t),
      ring: 0.12 * (1 - ss(0, 0.25, t)),
      tv: O.blush + (1 - O.blush) * t,
      u0: ((0.5 * Math.max(lobeHalf(B, O.blush + (1 - O.blush) * t), 0.02)) / LOBE_X) * 0.97,
    };
  });
  const A0 = l.rows[0];
  M.take(A0);
  M.sheen = A0.sheen + O.sheen;
  const col = [0, 0, 0],
    p = [0, 0, 0];
  l.v0 = grid(M, Q.rows, Q.cols, (t, u, q, j) => {
    const w = rows[j],
      au = Math.abs(u);
    if (u === -1) M.soft = mix(w.smp.A.soft, w.smp.B.soft, w.smp.f);
    const prof = 0.6 * Math.sqrt(u * u + 0.01) + 0.4 * u * u;
    const z =
      (w.fold * (prof - 0.42 * w.body) +
        dome * w.body * (Math.sin(Math.PI * au) - 0.64) +
        (u > 0 ? w.wa : w.wb) * u * u) *
      w.hw;
    const x = u * w.hw * (1 + asym * u) * (1 - 0.25 * w.fold * w.fold),
      back = w.wrap > 0 ? (w.wrap * x * x) / (2 * Math.max(w.rr, 1e-4)) : 0;
    for (let i = 0; i < 3; i++) p[i] = w.c[i] + w.st[i] * x + w.nt[i] * z - rd[i] * back;
    q.p = p;
    q.n = w.nt;
    const m = w.mid,
      e = u < 0 ? w.ea : w.eb;
    M.ao = m[0] + (e[0] - m[0]) * au;
    M.tr = (m[1] + (e[1] - m[1]) * au) * O.tr;
    col[0] = (m[2] + (e[2] - m[2]) * au) * g0;
    col[1] = (m[3] + (e[3] - m[3]) * au) * g1;
    col[2] = (m[4] + (e[4] - m[4]) * au) * g2;
    q.c = col;
    M.cav = 1 - 0.1 * (1 - ss(0, 0.5, au)) * w.body * Math.min(1, w.fold * 2) - w.ring + 0.12 * crown;
    M.uv(l.T, 0.5 + u * w.u0, w.tv);
  });
  l.v1 = M.n;
  l.nc = Q.cols.length;
}

function floret(M, R, F, O, Q) {
  const k = F.throat.r / 0.0016,
    mouth = add(F.mouth, F.off),
    ax = F.ax,
    rm = F.throat.r * (F.probed ? Math.min(O.mouth, 1.15) : O.mouth),
    nl = F.lobes.length;
  const x = F.lobes[0].rd;
  const ctx = { mouth, ax, rm, k, hand: R.sign(), cup: R.r(0.85, 1.15), arch: R.r(0.75, 1.25) };
  F.v0 = M.n;
  F.i0 = M.ni;
  const D = O.deep * MM * k;
  stalkTube(M, F.tube, Q.tube, Q.tseg, {
    off: mad(F.off, ax, -0.4 * MM),
    side: x,
    ribs: nl,
    rib: Q.fine ? 0.05 : 0,
    rad: (t, r) => mix(r * 0.95, rm * 0.95, ss(0.7, 1, t) ** 1.5),
  });
  const rim = F.throat.rim,
    lc = F.lobes[0].rows[1].col,
    dk = O.well;
  M.take(rim);
  M.sheen = 0.2;
  const lip = [rim.col[0] * 1.05, rim.col[1] * 1.0, rim.col[2] * 1.0],
    well = [lc[0] * mix(0.9, 0.45, dk), lc[1] * mix(0.8, 0.15, dk), lc[2] * mix(0.8, 0.2, dk)];
  const prof = Q.fine
    ? [
        [0.12, 1.0, 0, 0],
        [0.1, 0.86, 0, 1],
        [0.16, 0.7, 0.1, 1],
        [0.3, 0.55, 0.5, 0.6],
        [0.55, 0.42, 0.9, 0],
        [1, 0.28, 1, 0],
      ]
    : [
        [0.12, 1.0, 0, 0],
        [0.2, 0.68, 0.2, 0],
        [0.5, 0.45, 0.9, 0],
        [1, 0.28, 1, 0],
      ];
  const it = prof.map((_, i) => i / (prof.length - 1)),
    ix = (t) => prof[Math.round(t * (prof.length - 1))],
    i0 = M.ni,
    sd0 = R() * 40;
  const fuzz = (a) => noise(Math.cos(a) * 3 + sd0, Math.sin(a) * 3, 1.7);
  const v0 = tube(
    M,
    prof.map((q) => mad(mouth, ax, -D * q[0])),
    (t, a) => {
      const q = ix(t);
      return rm * q[1] * (1 + 0.06 * Math.cos(nl * a) * (1 - q[2]) + 0.22 * q[3] * fuzz(a + t));
    },
    {
      seg: Q.fine ? 20 : 8,
      ts: it,
      side: x,
      cap: 0.3 * MM,
      tile: STRIPS.throat,
      vmap: (t) => 0.95 - 0.85 * t,
      hook: (t, i) => {
        M.ao = mix(rim.ao, mix(rim.ao, 0.3, dk), prof[i][2]);
        M.cav = -2;
        M.tr = mix(0.4, 0.15, prof[i][2]);
      },
      cf: (t) => mix3(lip, well, ix(t)[2]),
    },
  );
  M.flip(v0, i0);
  F.l0 = M.n;
  const g0 = M.grp;
  for (const l of F.lobes) {
    M.grp++;
    l.i0 = M.ni;
    lobe(M, R, F, l, O, Q, ctx);
    l.i1 = M.ni;
  }
  M.grp = g0;
  F.l1 = M.n;
  const sty = F.style.find((s) => s.k === 'hair'),
    arms = F.style.filter((s) => s.k === 'anther');
  if (sty) {
    const a = sty.rings[0],
      b = sty.rings[sty.rings.length - 1],
      tip = add(b.p, F.off),
      p0 = mad(mouth, ax, -D * 0.7),
      d = norm(sub(tip, mouth));
    M.take(a);
    M.cav = -2;
    tube(
      M,
      steps(Q.fine ? 4 : 2).map((t) => bez(p0, mad(mouth, ax, 0.5 * MM), tip, t)),
      (t) => mix(0.3, 0.24, t) * MM * k,
      { seg: Q.fine ? 6 : 4, tile: STRIPS.hair, cf: (t) => mul(a.col, mix(0.6, 1, t)) },
    );
    for (const s of arms) {
      const A = s.rings[0],
        e = add(s.rings[s.rings.length - 1].p, F.off),
        out = sub(e, tip),
        n = Q.fine ? 6 : 3;
      const ctrl = mad(mad(tip, d, len(out) * 0.7), out, 0.3),
        end = mad(mad(tip, out, 1.2), d, -0.2 * MM * k);
      M.take(A);
      M.cav = -2;
      tube(
        M,
        steps(n).map((t) => bez(mad(tip, d, -0.15 * MM), ctrl, end, t)),
        (t) => (0.2 + 0.12 * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.1))) * MM * k,
        { seg: Q.fine ? 6 : 4, tile: STRIPS.anther, cap: true },
      );
    }
  }
  for (const s of F.sepals) sepal(M, s, k, Q.fine);
  F.v1 = M.n;
  F.i1 = M.ni;
}

function spent(M, R, F, Q) {
  F.v0 = M.n;
  F.i0 = M.ni;
  const ph = R() * 9;
  stalkTube(M, F.tube, Q.fine ? steps(10) : steps(4), Q.fine ? 8 : 5, { rib: 0.2, ribs: 3 });
  for (const l of F.lobes) {
    const S = sampler(l.rows, 't', 'c'),
      B = LOBES[l.tile],
      mid = l.rows[l.rows.length >> 1],
      side0 = norm(sub(mid.b, mid.a));
    let ws = 0;
    for (const r of l.rows) {
      const hw = lobeHalf(B, r.t);
      if (hw > 0.1) ws = Math.max(ws, dist(r.a, r.b) / 2 / (hw * l.L));
    }
    const roll = R.r(0.7, 1.1),
      tw = R.s(1.2);
    let last = -1,
      c,
      st,
      nt,
      hw,
      smp;
    grid(M, steps(Q.fine ? 10 : 5), Q.fine ? [-1, -0.6, -0.25, 0, 0.25, 0.6, 1] : [-1, 0, 1], (t, u, q) => {
      if (t !== last) {
        last = t;
        smp = S(t);
        M.take(smp.A, smp.B, smp.f);
        c = smp.p;
        const T = norm(sub(S(Math.min(1, t + 0.08)).p, S(Math.max(0, t - 0.08)).p));
        st = rot(flat(side0, T), T, tw * t);
        nt = cross(st, T);
        hw = Math.max(0.02, lobeHalf(B, t)) * l.L * ws * 1.1;
      }
      q.p = mad(mad(c, st, u * hw), nt, hw * (roll * u * u + 0.3 * noise(t * 5 + ph, u * 1.5)));
      q.n = nt;
      M.uv(l.T, 0.5 + (0.5 * u * Math.max(0.02, lobeHalf(B, t))) / LOBE_X, t);
    });
  }
  for (const s of F.sepals) sepal(M, s, 1, Q.fine);
  F.v1 = M.n;
  F.i1 = M.ni;
}

function bud(M, R, Bd, Q) {
  Bd.v0 = M.n;
  Bd.i0 = M.ni;
  const S = sampler(Bd.tube.rings, 's', 'p'),
    ts = Q.fine
      ? [0, 0.15, 0.3, 0.4, 0.47, 0.53, 0.59, 0.65, 0.71, 0.77, 0.83, 0.88, 0.93, 0.97, 1]
      : [0, 0.3, 0.5, 0.6, 0.72, 0.84, 0.94, 1];
  const smp = ts.map(S),
    idx = new Map(ts.map((t, i) => [t, i])),
    r0 = Bd.tube.rings[0].r,
    tw = R.r(0.5, 0.9);
  let sc = 0;
  for (const r of Bd.tube.rings)
    if (r.s > 0.6 && r.s < 0.9)
      sc = Math.max(sc, r.r / (0.0008 + 0.0001 * r.s + 0.00115 * Math.sin(Math.PI * clamp((r.s - 0.5) / 0.56)) ** 0.7));
  if (!sc) sc = r0 / 0.0008;
  const prof = (t) =>
    (0.0008 + 0.0001 * t) * (1 - 0.85 * ss(0.85, 1, t)) * sc +
    0.00125 * sc * Math.sin(Math.PI * clamp((t - 0.45) / 0.57)) ** 0.75;
  const seam = (t, a) => {
    const w = (((((a + tw * t) / TAU) * 5) % 1) + 1) % 1;
    return Math.abs(w - 0.5) * 2;
  };
  let ao0 = 1;
  tube(
    M,
    smp.map((q) => q.p),
    (t, a) => Math.max(0.00012, prof(t)) * (1 - 0.2 * ss(0.5, 0.65, t) * seam(t, a) ** 3),
    {
      seg: Q.fine ? 20 : 10,
      ts,
      tile: Bd.tube.T,
      vmap: (t) => smp[idx.get(t)].at('t'),
      cap: 0.3 * MM,
      hook: (t, i) => {
        M.take(smp[i].A, smp[i].B, smp[i].f);
        ao0 = M.ao;
      },
      ha: (t, a) => {
        M.ao = ao0;
        M.cav = 1 - 0.3 * ss(0.5, 0.65, t) * seam(t, a) ** 4;
      },
    },
  );
  for (const s of Bd.sepals) sepal(M, s, 1, Q.fine);
  Bd.v1 = M.n;
  Bd.i1 = M.ni;
}

function frame(h) {
  const o = h.pos,
    f = h.fwd,
    n = h.normal,
    r = cross(f, n);
  return {
    o,
    f,
    r,
    n,
    loc: (p) => {
      const e = sub(p, o);
      return [dot(e, f), dot(e, r), dot(e, n)];
    },
  };
}
function topAt(Q, I, i0, i1, x, y, best = -1, hit = null) {
  for (let t = i0; t < i1; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3,
      x0 = Q[a],
      x1 = Q[b],
      x2 = Q[c];
    if ((x0 < x && x1 < x && x2 < x) || (x0 > x && x1 > x && x2 > x)) continue;
    const y0 = Q[a + 1],
      y1 = Q[b + 1],
      y2 = Q[c + 1];
    if ((y0 < y && y1 < y && y2 < y) || (y0 > y && y1 > y && y2 > y)) continue;
    const det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (Math.abs(det) < 1e-14) continue;
    const w0 = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / det,
      w1 = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / det,
      w2 = 1 - w0 - w1;
    if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
    const z = w0 * Q[a + 2] + w1 * Q[b + 2] + w2 * Q[c + 2];
    if (z > best) {
      best = z;
      if (hit) hit.t = t;
    }
  }
  return best;
}
function local(P, n, G) {
  const Q = new Float32Array(n * 3),
    { o, f, r, n: N } = G;
  for (let v = 0; v < n * 3; v += 3) {
    const x = P[v] - o[0],
      y = P[v + 1] - o[1],
      z = P[v + 2] - o[2];
    Q[v] = x * f[0] + y * f[1] + z * f[2];
    Q[v + 1] = x * r[0] + y * r[1] + z * r[2];
    Q[v + 2] = x * N[0] + y * N[1] + z * N[2];
  }
  return Q;
}

function seats(plant, H, h, feet) {
  const G = frame(h),
    g = plant.geometry,
    size = h.radius * 2.6,
    n = 81,
    st = size / (n - 1);
  const I = [],
    own = [],
    Q = new Float32Array(g.position.length);
  for (const F of H.florets) {
    if (F.spent || !F.throat) continue;
    for (const l of F.lobes) {
      for (let v = l.pc.v0; v < l.pc.v0 + l.pc.n; v++)
        Q.set(G.loc([g.position[v * 3], g.position[v * 3 + 1], g.position[v * 3 + 2]]), v * 3);
      for (const t of l.pc.tris) {
        I.push(g.index[t], g.index[t + 1], g.index[t + 2]);
        own.push([F, l]);
      }
    }
  }
  const taken = new Set();
  return {
    G,
    list: feet.map((f) => {
      const q = G.loc(f.pos),
        fi = (q[0] / size + 0.5) * (n - 1),
        fj = (q[1] / size + 0.5) * (n - 1),
        i = Math.floor(fi),
        j = Math.floor(fj);
      const cells = [
        [0, 0],
        [0, 1],
        [1, 0],
        [1, 1],
      ].map(([a, b]) => [(i + a) * st - size / 2, (j + b) * st - size / 2]);
      const hit = { t: -1 };
      let z = -1;
      for (const c of [[q[0], q[1]], ...cells]) z = topAt(Q, I, 0, I.length, c[0], c[1], z, hit);
      let F = null,
        l = null;
      if (hit.t >= 0) [F, l] = own[hit.t / 3];
      else z = q[2];
      const far = F ? len(mad(sub(f.pos, F.mouth), F.ax, -dot(sub(f.pos, F.mouth), F.ax))) / F.L : 9;
      if (!F || far > 1.0 || taken.has(l)) {
        let bd = F && !taken.has(l) ? 0.005 : 0.012;
        for (const A of H.florets)
          if (!A.spent && A.throat)
            for (const B of A.lobes) {
              if (taken.has(B)) continue;
              const m = G.loc(B.rows[B.rows.length >> 1].c),
                d = Math.hypot(m[0] - q[0], m[1] - q[1], (m[2] - q[2]) * 1.5);
              if (d < bd) {
                bd = d;
                F = A;
                l = B;
              }
            }
      }
      if (l) taken.add(l);
      return { q, pos: f.pos, z: clamp(q[2] - 0.1 * MM, z - 0.8 * MM, z + 0.8 * MM), F, l, cells };
    }),
  };
}

function settle(M, H, S) {
  const { G, list } = S,
    Q = local(M.P, M.n, G),
    n = G.n,
    I = M.I,
    moved = new Set();
  const shift = (v, d) => {
    Q[v * 3 + 2] += d;
    M.P[v * 3] += n[0] * d;
    M.P[v * 3 + 1] += n[1] * d;
    M.P[v * 3 + 2] += n[2] * d;
  };
  const live = [...H.florets, ...H.buds].filter((F) => F.v0 != null);
  for (const F of live) {
    const c = G.loc(F.mouth || F.tube.rings[F.tube.rings.length - 1].p);
    F.qx = c[0];
    F.qy = c[1];
  }
  const near = list.map((s) => live.filter((F) => Math.hypot(F.qx - s.q[0], F.qy - s.q[1]) < 0.02));
  const top = (l, s) => {
    let a = 0;
    for (const c of s.cells) {
      const z = topAt(Q, I, l.i0, l.i1, c[0], c[1]);
      if (z < -0.5) return -1;
      a += z / 4;
    }
    return a;
  };
  const used = new Set();
  list.forEach((s, si) => {
    if (!s.l) return;
    let l = s.l,
      z = top(l, s);
    if (z < -0.5 || used.has(l)) {
      let best = null,
        bz = -1;
      for (const F of near[si])
        for (const o of F.lobes || [])
          if (o.i1 != null && !used.has(o) && Math.hypot(o.spine[1][0] - s.pos[0], o.spine[1][2] - s.pos[2]) < 0.012) {
            const w = top(o, s);
            if (w > bz && Math.abs(w - s.z) < 4 * MM) {
              bz = w;
              best = o;
            }
          }
      if (best) l = best;
    }
    if (top(l, s) < -0.5 && s.l.reach < 3.5 * MM) {
      s.over = true;
      return;
    }
    if (top(l, s) < -0.5) {
      let best = 1,
        bv = l.v0;
      for (let v = l.v0; v < l.v1; v++) {
        const e = Math.hypot(Q[v * 3] - s.q[0], Q[v * 3 + 1] - s.q[1]);
        if (e < best) {
          best = e;
          bv = v;
        }
      }
      const mx = s.q[0] - Q[bv * 3],
        my = s.q[1] - Q[bv * 3 + 1],
        m = Math.hypot(mx, my) || 1e-6,
        ex = (mx / m) * (m + 2.5 * MM),
        ey = (my / m) * (m + 2.5 * MM),
        bx = Q[bv * 3],
        by = Q[bv * 3 + 1];
      for (let v = l.v0; v < l.v1; v++) {
        const w = 1 - ss(1.5 * MM, 8 * MM, Math.hypot(Q[v * 3] - bx, Q[v * 3 + 1] - by));
        if (w <= 0) continue;
        Q[v * 3] += ex * w;
        Q[v * 3 + 1] += ey * w;
        for (let k = 0; k < 3; k++) M.P[v * 3 + k] += (G.f[k] * ex + G.r[k] * ey) * w;
      }
      moved.add(l);
      if (top(l, s) < -0.5) {
        s.over = true;
        return;
      }
    }
    s.use = l;
    used.add(l);
  });
  const owner = new Int32Array(M.n).fill(-1),
    all = [];
  for (const F of live) for (const l of F.lobes || []) if (l.i1 != null) owner.fill(all.push(l) - 1, l.v0, l.v1);
  const tilt = (l, x, y, d) => {
    const bv = (l.v0 + (l.nc >> 1)) * 3,
      b = [Q[bv], Q[bv + 1]];
    let ux = x - b[0],
      uy = y - b[1];
    const L = Math.hypot(ux, uy);
    if (L < 3 * MM) {
      for (let v = l.v0; v < l.v1; v++)
        shift(v, d * (1 - ss(2 * MM, 8 * MM, Math.hypot(Q[v * 3] - x, Q[v * 3 + 1] - y))));
      moved.add(l);
      return;
    }
    ux /= L;
    uy /= L;
    for (let v = l.v0; v < l.v1; v++) {
      const a = ((Q[v * 3] - b[0]) * ux + (Q[v * 3 + 1] - b[1]) * uy) / L;
      shift(v, d * clamp(a, 0, 1.15));
    }
    moved.add(l);
  };
  for (const s of list) {
    const l = s.use;
    if (!l) continue;
    const z = top(l, s);
    if (z > -0.5) tilt(l, s.q[0], s.q[1], clamp(s.z - z, -3 * MM, 3 * MM));
  }
  const over = (i0, i1, s) => {
    let z = -1;
    for (const c of s.cells) z = topAt(Q, I, i0, i1, c[0], c[1], z);
    return z - s.z;
  };
  const boxOf = (v0, v1) => {
    const b = [1, 1, -1, -1, -1];
    for (let v = v0 * 3; v < v1 * 3; v += 3) {
      const x = Q[v],
        y = Q[v + 1];
      if (x < b[0]) b[0] = x;
      if (y < b[1]) b[1] = y;
      if (x > b[2]) b[2] = x;
      if (y > b[3]) b[3] = y;
      if (Q[v + 2] > b[4]) b[4] = Q[v + 2];
    }
    return b;
  };
  const hits = (b, s) =>
    s.q[0] > b[0] - 2 * MM &&
    s.q[0] < b[2] + 2 * MM &&
    s.q[1] > b[1] - 2 * MM &&
    s.q[1] < b[3] + 2 * MM &&
    b[4] > s.z - 3 * MM;
  for (const L of near)
    for (const F of L)
      if (!F.box) {
        F.box = boxOf(F.v0, F.v1);
        for (const o of F.lobes || []) if (o.i1 != null) o.box = boxOf(o.v0, o.v1);
      }
  for (let pass = 0; pass < 2; pass++)
    list.forEach((s, si) => {
      const l = s.use;
      if (!l) return;
      const [x, y] = s.q,
        z = top(l, s);
      if (z < -0.5) return;
      const d = clamp(s.z - z, -2 * MM, 2 * MM);
      if (pass === 0 || Math.abs(d) > 0.1 * MM) {
        moved.add(l);
        for (let v = l.v0; v < l.v1; v++) {
          const e = Math.hypot(Q[v * 3] - x, Q[v * 3 + 1] - y);
          if (e > 7 * MM) continue;
          shift(v, mix(d * (1 - ss(1.5 * MM, 7 * MM, e)), s.z - Q[v * 3 + 2], 0.5 * (1 - ss(1.4 * MM, 5 * MM, e))));
        }
      }
      for (const F of near[si]) {
        if (!hits(F.box, s)) continue;
        for (const o of F.lobes || []) {
          if (o === l || o.i1 == null || used.has(o) || !hits(o.box, s)) continue;
          const ex = over(o.i0, o.i1, s);
          if (ex > 0) tilt(o, x, y, -Math.min(ex + 0.4 * MM, 4 * MM));
        }
        if (pass === 0 || over(F.i0, F.i1, s) <= 0.15 * MM) continue;
        for (let v = F.v0; v < F.v1; v++) {
          if (v >= l.v0 && v < l.v1) continue;
          const h = Q[v * 3 + 2];
          if (h < s.z - 0.2 * MM) continue;
          const dx = Q[v * 3] - x,
            dy = Q[v * 3 + 1] - y;
          if (dx > 5e-3 || dx < -5e-3 || dy > 5e-3 || dy < -5e-3) continue;
          const e = Math.hypot(dx, dy);
          if (e > 5 * MM) continue;
          const lim = s.z - 0.2 * MM + Math.max(0, e - 1.8 * MM);
          if (h > lim) {
            shift(v, (lim - h) * (1 - ss(3 * MM, 5 * MM, e)));
            if (owner[v] >= 0) moved.add(all[owner[v]]);
          }
        }
      }
    });
  for (const l of moved) resmooth(M, l);
}
function resmooth(M, l) {
  const keep = M.ni;
  M.ni = l.i1;
  const n = M.n;
  M.n = l.v1;
  M.smooth(l.v0, l.i0);
  M.ni = keep;
  M.n = n;
}

function occlude(M, H, open, O) {
  const P = M.P,
    occ = new Float32Array(M.n);
  const blades = open.map((F) => {
    const B = new Float32Array(F.lobes.length * 13);
    F.lobes.forEach((l, i) => {
      const a = l.spine[0],
        b = l.spine[3],
        d = sub(b, a),
        L = len(d),
        T = mul(d, 1 / L),
        n = norm(mad(F.ax, T, -dot(F.ax, T))),
        sd = cross(T, n);
      B.set(
        [a[0], a[1], a[2], T[0] / L, T[1] / L, T[2] / L, sd[0], sd[1], sd[2], l.W2 * 1.15, n[0], n[1], n[2]],
        i * 13,
      );
    });
    return { F, B, c: add(F.mouth, F.off), n: F.ax, R: F.R * 1.15 };
  });
  const live = [...H.florets, ...H.buds].filter((F) => F.v0 != null);
  const reach = 0.014;
  for (const F of live) {
    const c = F.mouth ? add(F.mouth, F.off || [0, 0, 0]) : F.tube.rings[F.tube.rings.length - 1].p;
    const near = blades.filter((b) => b.F !== F && dist(b.c, c) < 0.032);
    const end = F.l1 ?? F.v1,
      kc = 1 - 0.6 * (F.crown || 0);
    for (const b of near) {
      const { B } = b,
        [cx, cy, cz] = b.c,
        [nx, ny, nz] = b.n,
        R2 = b.R * b.R,
        nb = B.length;
      for (let v = F.v0; v < end; v++) {
        if (M.K[v] < 0) continue;
        const x = P[v * 3],
          y = P[v * 3 + 1],
          z = P[v * 3 + 2],
          ex = x - cx,
          ey = y - cy,
          ez = z - cz,
          h = -(ex * nx + ey * ny + ez * nz);
        if (h < -0.004 || h > reach) continue;
        const l2 = ex * ex + ey * ey + ez * ez - h * h;
        if (l2 > R2) continue;
        let best = 0;
        for (let i = 0; i < nb; i += 13) {
          const dx = x - B[i],
            dy = y - B[i + 1],
            dz = z - B[i + 2],
            t = dx * B[i + 3] + dy * B[i + 4] + dz * B[i + 5];
          if (t < -0.4 || t > 1.5) continue;
          const hh = -(dx * B[i + 10] + dy * B[i + 11] + dz * B[i + 12]);
          if (hh < -0.0003 || hh > reach) continue;
          let s = dx * B[i + 6] + dy * B[i + 7] + dz * B[i + 8];
          if (s < 0) s = -s;
          const w = B[i + 9] * (t < 0.35 ? 1 : Math.max(0.1, 1 - (t - 0.35) / 0.85)),
            soft = 0.0012 + Math.max(0, hh) * 0.6;
          let o = 1 - (s - w * 0.7) / (soft + w * 0.3);
          if (o <= 0) continue;
          if (o > 1) o = 1;
          if (t > 0.9) o *= Math.max(0, 1 - ((t - 0.9) * 0.008) / soft);
          o *= hh < 0.001 ? (hh + 0.0003) / 0.0013 : 1 - (0.6 * hh) / reach;
          if (o > best) best = o;
        }
        const broad = 0.35 * (1 - l2 / R2) * ss(-0.001, 0.003, h) * (1 - h / reach);
        occ[v] += Math.max(best, broad) * kc;
      }
    }
  }
  let s0 = 0,
    s1 = 0,
    m = 0;
  const out = new Float32Array(M.n),
    isLobe = new Uint8Array(M.n);
  for (const F of open) isLobe.fill(1, F.l0, F.l1);
  for (let v = 0; v < M.n; v++) {
    if (M.K[v] < 0) continue;
    const a = M.C[v * 4 + 3],
      b = 1 - O.depth * (1 - Math.exp(-occ[v] * 1.4));
    out[v] = mix(a, 0.95 * b, O.bake) * M.K[v];
    if (isLobe[v]) {
      s0 += a;
      s1 += out[v];
      m++;
    }
  }
  let g = (m && s1 > 0 ? s0 / s1 : 1) * O.ao;
  for (let it = 0; it < 3 && m; it++) {
    let s = 0;
    for (let v = 0; v < M.n; v++) if (isLobe[v]) s += clamp(out[v] * g, 0.1, 1);
    g *= (s0 * O.ao) / s;
  }
  for (let v = 0; v < M.n; v++) if (M.K[v] >= 0) M.C[v * 4 + 3] = clamp(out[v] * g, 0.1, 1);
}

const HERO = {
  fine: true,
  rows: [0, 0.05, 0.1, 0.16, 0.23, 0.3, 0.37, 0.45, 0.53, 0.61, 0.69, 0.76, 0.83, 0.89, 0.94, 0.975, 1],
  cols: [-1, -0.8, -0.6, -0.42, -0.26, -0.12, 0, 0.12, 0.26, 0.42, 0.6, 0.8, 1],
  tube: [0, 0.12, 0.25, 0.38, 0.5, 0.6, 0.7, 0.78, 0.85, 0.91, 0.96, 1],
  tseg: 10,
};
const SMALL = {
  fine: false,
  rows: [0, 0.1, 0.22, 0.36, 0.5, 0.64, 0.78, 0.9, 1],
  cols: [-1, -0.6, -0.25, 0, 0.25, 0.6, 1],
  tube: [0, 0.3, 0.6, 0.8, 0.92, 1],
  tseg: 6,
};

export function growHead(M, plant, H, h, { O = FORM, hero = true, feet = [], probes = [], seed = 1, grp = 0 } = {}) {
  const R = rng(seed * 7919 + h.bone),
    Q = hero ? HERO : SMALL;
  const S = feet.length ? seats(plant, H, h, feet) : null;
  const open = arrange(H, O, S ? S.list : [], probes, R);
  M.grp = grp++;
  for (const pc of H.keep) M.copy(plant, pc);
  for (const T of H.stalks) {
    if (hero) stalkTube(M, T, steps(Math.max(3, T.rings.length * 2 - 1)), 6);
    else M.copy(plant, T.pc);
  }
  for (const F of H.florets) {
    M.grp = grp;
    grp += F.lobes.length + 1;
    if (F.spent) spent(M, R, F, Q);
    else if (F.throat) floret(M, R, F, O, Q);
    else for (const pc of F.pcs) M.copy(plant, pc);
  }
  for (const B of H.buds) {
    M.grp = grp++;
    bud(M, R, B, Q);
  }
  if (S) settle(M, H, S);
  occlude(M, H, open, O);
  return { grp, seats: S ? S.list : [], open };
}
