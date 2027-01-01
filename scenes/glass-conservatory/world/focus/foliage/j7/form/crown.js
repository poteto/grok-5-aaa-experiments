import {
  clamp,
  mix,
  ss,
  TAU,
  norm,
  dot,
  rng,
  seedOf,
  mulM,
  yawM,
  pitchM,
  move,
  units,
  keep,
  joined,
  light,
  rank,
  gainOf,
} from './util.js';

const LAYOUT = [
  {
    root: [3.97, 6.84],
    bodies: [
      [0.472, 0.172, 10.7, 1.3, 0.66, 1.0, 1.7, 0.2, 1.5, 0.6],
      [0.458, 0.298, 11.2, 1.25, 0.56, 0.9, 1.4, -0.12, 1.5, -0.6],
      [0.408, 0.236, 11.6, 0.75, 0.58, 0.8, 0.9, 0.1, 1.2, 0.0],
      [0.335, 0.295, 11.6, 0.95, 0.8, 0.8, 0.7, 0.0, 0.2, 0.0],
    ],
  },
  {
    root: [-4.2, 4.3],
    bodies: [
      [0.722, 0.18, 10.4, 1.1, 0.62, 1.1, 1.4, 0.2, 1.6, 0.6],
      [0.762, 0.27, 11.0, 1.1, 0.62, 1.1, 1.3, -0.05, 1.6, -0.5],
      [0.85, 0.2, 10.8, 1.1, 0.85, 1.3, 1.5, 0.0, 0.3, 0.2],
      [0.95, 0.125, 8.4, 1.0, 0.62, 1.2, 1.0, 0.0, 0.5, 0.0],
    ],
  },
];

function frameOf(cam, c) {
  const { e, f, r, u } = cam,
    D = (c[0] - e[0]) * f[0] + (c[1] - e[1]) * f[1] + (c[2] - e[2]) * f[2];
  const to = (p) => {
    const x = p[0] - e[0],
      y = p[1] - e[1],
      z = p[2] - e[2],
      d = Math.max(0.5, x * f[0] + y * f[1] + z * f[2]);
    return [((x * r[0] + y * r[1] + z * r[2]) / d) * D, ((x * u[0] + y * u[1] + z * u[2]) / d) * D, d];
  };
  const from = (q) => {
    const X = (q[0] / D) * q[2],
      Y = (q[1] / D) * q[2];
    return [0, 1, 2].map((i) => e[i] + f[i] * q[2] + r[i] * X + u[i] * Y);
  };
  const th = (cam.tv * 16) / 9;
  const at = (sx, sy, d) => [(sx - 0.5) * 2 * th * D, (0.5 - sy) * 2 * cam.tv * D, d];
  return { D, to, from, at, r, u, f, e };
}

function found(U, Fr, n, r, apart = 0) {
  const S = [{ q: U.reduce((a, b) => (b.A > a.A ? b : a)).q.slice() }];
  const D = (a, b) => (a[0] - b[0]) ** 2 + ((a[1] - b[1]) * 1.3) ** 2 + ((a[2] - b[2]) * 0.35) ** 2;
  while (S.length < n) {
    let best = null,
      bs = -1;
    for (const u of U) {
      let d = 1e9;
      for (const s of S) d = Math.min(d, D(u.q, s.q));
      if (d > bs) {
        bs = d;
        best = u;
      }
    }
    S.push({ q: best.q.slice() });
  }
  for (let it = 0; it < 8; it++) {
    for (const s of S) {
      s.m = [0, 0, 0];
      s.A = 0;
      s.v = [0, 0, 0];
    }
    for (const u of U) {
      let b = S[0],
        bd = 1e9;
      for (const s of S) {
        const d = D(u.q, s.q);
        if (d < bd) {
          bd = d;
          b = s;
        }
      }
      u.b = b;
      b.A += u.A;
      for (let i = 0; i < 3; i++) b.m[i] += u.q[i] * u.A;
    }
    for (const s of S) if (s.A) s.q = s.m.map((v) => v / s.A);
  }
  for (const u of U) for (let i = 0; i < 3; i++) u.b.v[i] += (u.q[i] - u.b.q[i]) ** 2 * u.A;
  const L = S.filter((s) => s.A),
    mid = [0, 1, 2].map((i) => L.reduce((a, s) => a + s.q[i], 0) / L.length);
  return L.map((s, i) => {
    const w = Math.max(0.15, 1.7 * Math.sqrt(s.v[0] / s.A)),
      h = Math.max(0.12, 1.7 * Math.sqrt(s.v[1] / s.A)),
      R = Math.sqrt(w * h);
    return {
      q: s.q.map((v, i) => v + (v - mid[i]) * apart),
      R: [R * 1.05, R * 0.75, clamp(1.6 * Math.sqrt(s.v[2] / s.A), 0.2, 1.2)],
      share: s.A,
      tone: [0.2, -0.2, 0.1, -0.2][i % 4],
      seen: 1,
      hue: [0.6, -0.6, 0.2, -0.3][i % 4],
    };
  });
}

function arrange(H, U, p, o) {
  const K = o.K,
    bold = o.bold,
    k = Math.min(1, bold),
    r = rng(seedOf(p.root[0], p.root[2])),
    pre = o.pre;
  let A = 0;
  const c = [0, 0, 0];
  for (const u of U) {
    A += u.A;
    for (let i = 0; i < 3; i++) c[i] += u.c[i] * u.A;
  }
  for (let i = 0; i < 3; i++) c[i] /= A;
  const Fr = frameOf(o.cam, c);
  for (const u of U) u.q = Fr.to(u.c);
  const lay = o.hero && LAYOUT.find((l) => Math.hypot(l.root[0] - p.root[0], l.root[1] - p.root[2]) < 0.6);
  const size = K(pre + 'size', o.size ?? 1);
  let B = lay
    ? lay.bodies.map(([x, y, d, w, h, z, share, tone, seen, hue]) => ({
        q: Fr.at(x, y, d),
        R: [w, h, z],
        share,
        tone,
        seen,
        hue: hue || 0,
      }))
    : found(U, Fr, o.n || 3, r, o.apart || 0);
  for (const b of B) {
    b.R = b.R.map((v) => v * size);
    b.F = [(b.R[0] * Fr.D) / b.q[2], (b.R[1] * Fr.D) / b.q[2], b.R[2]];
    b.l = [];
    b.cap = 1;
    b.ph = r() * TAU;
    b.ph2 = r() * TAU;
  }
  const tot = B.reduce((s, b) => s + b.share, 0);
  for (let it = 0; it < 12; it++) {
    for (const b of B) {
      b.l = [];
      b.A = 0;
    }
    for (const u of U) {
      let best = B[0],
        bd = 1e9;
      for (const b of B) {
        const d =
          (((u.q[0] - b.q[0]) / b.F[0]) ** 2 +
            ((u.q[1] - b.q[1]) / b.F[1]) ** 2 +
            (((u.q[2] - b.q[2]) * 0.4) / b.F[2]) ** 2) *
          b.cap;
        if (d < bd) {
          bd = d;
          best = b;
        }
      }
      best.l.push(u);
      best.A += u.A;
      u.b = best;
    }
    for (const b of B) b.cap *= clamp(((b.A + 0.02 * A) / ((A * b.share) / tot + 0.02 * A)) ** 0.6, 0.6, 1.6);
  }
  B = B.filter((b) => b.l.length > 2);
  for (const u of U)
    if (!B.includes(u.b)) {
      u.b = B[0];
      B[0].l.push(u);
      B[0].A += u.A;
    }
  const fill = K(pre + 'fill', o.fill ?? 0.9),
    lump = K(pre + 'lump', 0.22),
    loose = K(pre + 'loose', o.loose ?? 0.35),
    lb = K(pre + 'lobe', 0.7),
    bridge = K(pre + 'bridge', 0.1),
    pack = K(pre + 'pack', o.pack ?? 1),
    shell = K(pre + 'shell', o.shell ?? 0.3);
  const turn = K(pre + 'turn', o.turn ?? 0.5),
    tilt = K(pre + 'tilt', o.tilt ?? 0.2);
  const free = (q) => !H.blocked(q[0], q[1], q[2]);
  for (const b of B) {
    const m = [0, 0, 0],
      sd = [0, 0, 0];
    for (const u of b.l) for (let i = 0; i < 3; i++) m[i] += (u.q[i] * u.A) / b.A;
    for (const u of b.l) for (let i = 0; i < 3; i++) sd[i] += ((u.q[i] - m[i]) ** 2 * u.A) / b.A;
    for (let i = 0; i < 3; i++) sd[i] = Math.max(0.15, Math.sqrt(sd[i]));
    const home = k < 1 ? b.q.map((v, i) => mix(m[i], v, 0.35 + 0.65 * k)) : b.q;
    b.h = home;
    b.c = Fr.from(home);
    const side = r() < 0.5 ? 1 : -1;
    const lobes = [
      [-0.1 * side, 0.0, 0, 0.7],
      [0.7 * side, r.r(-0.4, -0.1), r.r(-0.3, 0.2), 0.5],
      [-0.65 * side, r.r(0.0, 0.3), r.r(0, 0.4), 0.5],
      [0.25 * side, 0.6, 0.1, 0.45],
      [-0.3 * side, -0.6, -0.2, 0.42],
      [0.55 * side, 0.4, 0.3, 0.38],
    ];
    let nb = null,
      nd = 1e9;
    for (const c2 of B) {
      if (c2 === b) continue;
      const d = Math.hypot(c2.q[0] - b.q[0], c2.q[1] - b.q[1]);
      if (d < nd) {
        nd = d;
        nb = c2;
      }
    }
    for (const u of b.l) {
      u.d = [0, 1, 2].map((i) => (u.q[i] - m[i]) / sd[i]);
      u.dl = Math.hypot(...u.d) + 1e-6;
    }
    const ord = b.l.slice().sort((x, y) => x.dl - y.dl);
    let acc = 0;
    for (const u of ord) {
      u.rk = (acc + u.A / 2) / b.A;
      acc += u.A;
    }
    for (const u of b.l) {
      let d = norm([u.d[0] / u.dl + r.g(0.35), u.d[1] / u.dl + r.g(0.35), u.d[2] / u.dl + r.g(0.35)]);
      const rad = mix(Math.min(1.35, u.dl / 1.9), Math.cbrt(0.08 + 0.92 * u.rk) ** (1 - shell), fill);
      const th = Math.atan2(d[1], d[0]),
        w = 1 + lump * Math.sin(th * 3 + b.ph) + lump * 0.6 * Math.sin(th * 5 + b.ph2 + d[2] * 2);
      let q = [d[0] * rad * w, d[1] * rad * w, d[2] * rad];
      if (lb > 0) {
        let L = lobes[0],
          bd = 1e9;
        for (const l of lobes) {
          const dd = Math.hypot(q[0] - l[0], q[1] - l[1], (q[2] - l[2]) * 0.5) / l[3];
          if (dd < bd) {
            bd = dd;
            L = l;
          }
        }
        const e = [q[0] - L[0], q[1] - L[1], q[2] - L[2]],
          el = Math.hypot(...e) || 1,
          s = Math.min(el, L[3] * (0.5 + 0.7 * r())) / el;
        q = q.map((v, i) => mix(v, L[i] + e[i] * s, lb));
      }
      u.loose = u.rk > 0.5 && r() < loose;
      if (u.loose) {
        const s = r.r(1.15, 1.5);
        q = [q[0] * s + r.g(0.1), q[1] * s + r.g(0.1), q[2]];
      }
      let to = [home[0] + q[0] * b.F[0], home[1] + q[1] * b.F[1], home[2] + q[2] * b.F[2]];
      if (nb && !u.loose && r() < bridge) {
        const f = r.r(0.25, 0.55);
        to = to.map((v, i) => mix(v, nb.q[i] + (v - home[i]) * 0.6, f));
      }
      if (k < 1) to = to.map((v, i) => mix(u.q[i] + (home[i] - m[i]) * 0.5, v, 0.3 + 0.7 * k));
      let w3 = Fr.from(to);
      const ok = (w) =>
        free(w) &&
        (!u.ends ||
          u.ends.every((p) =>
            free([w[0] + (p[0] - u.c[0]) * pack, w[1] + (p[1] - u.c[1]) * pack, w[2] + (p[2] - u.c[2]) * pack]),
          ));
      if (!ok(w3)) {
        let done = false;
        for (let i = 1; i <= 16 && !done; i++) {
          const t2 =
              i <= 5
                ? to.map((v, j) => mix(v, home[j], i * 0.18))
                : i <= 12
                  ? [home[0] + r.g(0.4) * b.F[0], home[1] + r.g(0.4) * b.F[1], home[2] + r.g(0.5) * b.F[2]]
                  : to.map((v, j) => mix(v, u.q[j], (i - 12) * 0.25)),
            w2 = Fr.from(t2);
          if (ok(w2)) {
            to = t2;
            w3 = w2;
            done = true;
          }
        }
        if (!done) {
          w3 = u.c;
          to = u.q;
          u.stay = true;
        }
      }
      u.to = w3;
      u.tq = to;
      u.rel = [(to[0] - home[0]) / b.F[0], (to[1] - home[1]) / b.F[1], (to[2] - home[2]) / b.F[2]];
      let ox = w3[0] - b.c[0],
        oz = w3[2] - b.c[2];
      const ol = Math.hypot(ox, oz) || 1;
      ox /= ol;
      oz /= ol;
      let M = yawM(0);
      if (u.dir && Math.hypot(u.dir[0], u.dir[2]) > 0.2) {
        let a = Math.atan2(oz, ox) - Math.atan2(u.dir[2], u.dir[0]);
        a = Math.atan2(Math.sin(a), Math.cos(a));
        M = yawM(a * turn * k * ss(0.1, 0.6, ol / b.R[0]));
      }
      const tip =
        -tilt * k * clamp(ol / b.R[0], 0, 1.2) * (0.4 + 0.6 * ss(-0.6, 0.6, u.rel[1])) + (u.loose ? r.g(0.3) * k : 0);
      if (tip) M = mulM(pitchM(ox, oz, tip), M);
      u.M = u.stay ? yawM(0) : M;
      u.pack = u.stay ? 1 : mix(1, u.loose ? 1.1 : pack, k);
    }
  }
  const kx = clamp(dot(o.sun, Fr.r), -1, 1) * 0.4;
  const lo = K(pre + 'lo', -0.5) * bold,
    hi = K(pre + 'hi', 0.55) * bold,
    off = K(pre + 'off', 1.3) * bold,
    sunK = K(pre + 'sun', 0.5),
    hueK = K(pre + 'hue', 1) * k,
    piv = K(pre + 'piv', 0.4),
    soft = K(pre + 'soft', 1.3);
  for (const b of B) {
    b.raw = (x, y) => 1.2 * y - 0.7 * Math.abs(x - kx) + 0.25 * Math.sin(x * 4 + b.ph);
    for (const u of b.l) {
      let seam = 0;
      for (const c2 of B) {
        if (c2 === b || c2.h[2] > b.h[2] - 0.1) continue;
        seam = Math.max(
          seam,
          1 - ss(0.9, 1.5, Math.hypot((u.tq[0] - c2.h[0]) / c2.F[0], (u.tq[1] - c2.h[1]) / c2.F[1])),
        );
      }
      u.raw = b.raw(u.rel[0], u.rel[1]) + r.g(0.18);
      u.seam = seam;
      u.tgt = norm([u.to[0] - b.c[0], (u.to[1] - b.c[1]) * 1.5 + b.R[1] * (o.up ?? 0.8), u.to[2] - b.c[2]]);
      u.w = b.seen * (u.rel[2] > 0.3 ? 0.5 : 1);
    }
    rank(b.l, piv, soft);
    for (const u of b.l) {
      u.hue = (b.hue || 0) * hueK;
      let G = gainOf(u.e, lo, hi) + b.tone * off - 0.2 * u.seam * bold;
      const sl = H.lit ? H.lit(u.to[0], u.to[1], u.to[2]) : 0;
      if (sl > 0) G -= sunK * sl * (G > 0 ? 0.8 : 0.2) * bold;
      u.G = G;
    }
  }
  return { B, Fr, A, r };
}

const grpOf = (x, y, z, pal) =>
  (Math.imul(
    (Math.floor(x / 0.9) * 73856093) ^ (Math.floor(y / 1.5) * 19349663) ^ (Math.floor(z / 0.9) * 83492791) ^ pal,
    2654435761,
  ) >>>
    27) &
  31;
function cRand(x) {
  let h = (Math.imul(x >>> 0, 747796405) + 2891336453) >>> 0;
  h = Math.imul(((h >>> ((h >>> 28) + 4)) ^ h) >>> 0, 277803737) >>> 0;
  h = ((h >>> 22) ^ h) >>> 0;
  return (h & 0xffff) / 65535;
}
const fr = (x) => x - Math.floor(x);

const GRP = Array.from({ length: 32 }, (_, g) => {
  const g1 = cRand(g * 31 + 5) - 0.5,
    g2 = cRand(g * 17 + 911) - 0.5;
  const pr = fr(g * 0.0313725 + 0.137),
    P0 = fr(pr * 5.731 + 0.13) - 0.5,
    P1 = fr(pr * 11.37 + 0.57) - 0.5,
    P2 = fr(pr * 23.17 + 0.81) - 0.5;
  const fresh = clamp(P2 * 1.1 + P0 * 0.7, -1, 1),
    f2 = fresh > 0 ? fresh * 0.7 : fresh;
  return [Math.log(1 + g2 * 0.25) + 0.69 * (-0.43 * P0 + 0.27 * f2), g1 + P1];
});

export function regroupSprays(H, p, rec, o) {
  const L = rec.leaves,
    S = rec.sprays,
    ns = S.length / 16,
    K = o.K;
  const root = new Int32Array(ns),
    V = [];
  for (let k = 0; k < ns; k++) {
    const b = k * 16,
      par = S[b + 10];
    root[k] = par >= 0 && par < k ? root[par] : k;
    const f = S[b + 8],
      n = S[b + 9];
    if (!n) continue;
    const rb = root[k] * 16;
    const u = {
      k,
      A: 0,
      c: [0, 0, 0],
      o: [S[b], S[b + 1], S[b + 2]],
      ends: [[S[b + 4], S[b + 5], S[b + 6]]],
      grp: grpOf(S[rb], S[rb + 1], S[rb + 2], L[S[rb + 8] * 16 + 11] || 0),
    };
    for (let j = 0; j < n; j++) {
      const i = (f + j) * 16;
      if (L[i + 12] > 5 || !(L[i + 3] > 0)) continue;
      const a = L[i + 3] * L[i + 7] * 0.66;
      u.A += a;
      for (let c = 0; c < 3; c++) u.c[c] += (L[i + c] + L[i + 4 + c] * L[i + 3] * 0.5) * a;
    }
    if (u.A > 0) {
      u.c = u.c.map((v) => v / u.A);
      u.dir = norm([u.c[0] - u.o[0], u.c[1] - u.o[1], u.c[2] - u.o[2]]);
      V.push(u);
    }
  }
  if (V.length < 40) return null;
  const { B, A } = arrange(H, V, p, { ...o, pre: 't', fill: 0.6, turn: 0.5, tilt: 0.15, pack: 1.0, shell: 0.2 });
  const bold = o.bold,
    amp = K('tamp', 2.4),
    gain = K('tgain', 1.0),
    sz = K('tsz', 1.0);
  let W = 0,
    mean = 0,
    g0 = 0;
  const pw = K('tpw', 0.6);
  for (const u of V) {
    u.k3 = Math.exp(u.G * amp);
    u.wt = u.A * u.w;
    W += u.wt;
    mean += u.k3 ** pw * u.wt;
    g0 += (GRP[u.grp][0] * u.A) / A;
  }
  mean = gain * (W / mean) ** (1 / pw);
  const pals = rec.pals.slice(),
    lad = new Map(),
    STEPS = [0.1, 0.15, 0.22, 0.32, 0.46, 0.66, 0.95, 1.35, 1.9, 2.7, 3.8];
  const used = new Set();
  for (const r of H.recs || []) for (const q of r.pals || []) used.add(JSON.stringify(q));
  const room = 250 - used.size,
    matte = K('tmatte', 0),
    trK = K('ttr', 0.3),
    backK = K('tback', 0.9);
  const ladder = (pi, s, hu) => {
    const key = (pi * 100 + s) * 4 + hu + 1;
    let id = lad.get(key);
    if (id !== undefined) return id;
    if (lad.size >= room) return hu ? ladder(pi, s, 0) : pi;
    const q = rec.pals[pi],
      g = STEPS[s],
      e = clamp(Math.log2(g), -1.5, 1.2),
      w = e > 0 ? [1, 1, 1 - 0.15 * e] : [1 + 0.1 * e, 1, 1 + 0.1 * e];
    w[0] *= 1 + 0.08 * hu;
    w[2] *= 1 - 0.12 * hu;
    const f = (c, m = 1) => [0, 1, 2].map((i) => clamp(c[i] * g * w[i] * m, 0.003, 0.6));
    id = pals.length;
    pals.push({
      ...q,
      col: f(q.col),
      back: f(q.back, backK),
      young: f(q.young.map((v, i) => mix(v, q.col[i] * 1.3, 0.5))),
      gloss: matte && e < -0.4 ? 0.3 : q.gloss,
      trans: clamp(q.trans * Math.exp(trK * e), 0.1, 1.2),
      vary: (q.vary ?? 0.5) * 0.7,
    });
    lad.set(key, id);
    return id;
  };
  const stepOf = (g) => {
    const s = STEPS.findIndex((v) => v >= g * 0.999);
    return s < 0 ? STEPS.length - 1 : s;
  };
  let nl = 0;
  for (const u of V) nl += S[u.k * 16 + 9];
  const OL = new Float32Array(nl * 16),
    OS = new Float32Array((V.length + B.length) * 16);
  let wl = 0,
    ws = 0;
  const grad = K('tgrad', 0.8) * Math.min(1.2, bold),
    tone = K('ttone', 0.1) * Math.min(1.2, bold),
    lean = K('tlean', 0.25) * Math.min(1, bold);
  const taken = new Set();
  for (const b of B) {
    const hu = Math.round(clamp(b.l[0].hue, -1, 1)),
      u0 = b.l[0],
      src = u0.k * 16,
      i0 = S[src + 8] * 16;
    const s0 = stepOf(u0.k3 * mean * 1.15),
      pal0 = L[i0 + 12] > 5 ? L[i0 + 11] : ladder(L[i0 + 11], s0, hu);
    let best = null,
      bs = 1e9;
    for (let i = 0; i < 80; i++) {
      const x = Math.fround(b.c[0] + ((i % 5) - 2) * 0.45),
        y = Math.fround(b.c[1] - b.R[1] * 0.5 + (Math.floor(i / 25) - 1.5) * 0.75),
        z = Math.fround(b.c[2] + ((Math.floor(i / 5) % 5) - 2) * 0.45);
      const g = grpOf(x, y, z, pal0),
        [dl, dh] = GRP[g];
      const s = Math.abs(dl - g0 - b.tone) + Math.abs(dh - hu * 0.4) * 0.3 + (taken.has(g) ? 0.1 : 0) + i * 1e-4;
      if (s < bs) {
        bs = s;
        best = [x, y, z, g];
      }
    }
    taken.add(best[3]);
    const fix = clamp(Math.exp(-0.5 * (GRP[best[3]][0] - g0)), 0.8, 1.25);
    const rb = ws * 16;
    OS.set(S.subarray(src, src + 16), rb);
    OS[rb] = best[0];
    OS[rb + 1] = best[1];
    OS[rb + 2] = best[2];
    OS[rb + 4] = best[0];
    OS[rb + 5] = best[1] + 0.3;
    OS[rb + 6] = best[2];
    OS[rb + 3] = S[src + 3] * 0.5;
    OS[rb + 8] = wl;
    OS[rb + 9] = 0;
    OS[rb + 10] = -1;
    const rid = ws++;
    for (const u of b.l) {
      const g = u.k3 * mean * fix,
        s = u === u0 ? s0 : stepOf(g * 1.15),
        sh = g / STEPS[s],
        M = u.M,
        pk = u.pack;
      const X = (I, i, O, j) => {
        const x = (I[i] - u.c[0]) * pk,
          y = (I[i + 1] - u.c[1]) * pk,
          z = (I[i + 2] - u.c[2]) * pk;
        O[j] = u.to[0] + M[0] * x + M[1] * y + M[2] * z;
        O[j + 1] = u.to[1] + M[3] * x + M[4] * y + M[5] * z;
        O[j + 2] = u.to[2] + M[6] * x + M[7] * y + M[8] * z;
      };
      const D = (i, j) => {
        const x = L[i],
          y = L[i + 1],
          z = L[i + 2];
        OL[j] = M[0] * x + M[1] * y + M[2] * z;
        OL[j + 1] = M[3] * x + M[4] * y + M[5] * z;
        OL[j + 2] = M[6] * x + M[7] * y + M[8] * z;
      };
      const sb = u.k * 16,
        ob = ws * 16,
        f = S[sb + 8],
        n = S[sb + 9];
      OS.set(S.subarray(sb, sb + 16), ob);
      X(S, sb, OS, ob);
      X(S, sb + 4, OS, ob + 4);
      OS[ob + 8] = wl;
      OS[ob + 10] = rid;
      ws++;
      const t = u.tgt,
        dt = (u.e + 0.4 * u.hue) * tone;
      for (let j = 0; j < n; j++, wl++) {
        const i = (f + j) * 16,
          q = wl * 16;
        for (let z = 3; z < 16; z++) OL[q + z] = L[i + z];
        X(L, i, OL, q);
        D(i + 4, q + 4);
        D(i + 8, q + 8);
        if (L[i + 12] > 5) {
          OL[q + 3] *= pk;
          continue;
        }
        OL[q + 3] *= sz;
        OL[q + 7] *= sz;
        OL[q + 11] = ladder(L[i + 11], s, hu);
        OL[q + 15] = clamp(L[i + 15] * sh * clamp(1 + ((OL[q + 1] - u.to[1]) / b.R[1]) * grad, 0.75, 1.2));
        OL[q + 13] = clamp(mix(L[i + 13], 0.5, 0.5) + dt, 0.2, 0.85);
        if (lean) {
          const x = OL[q + 8],
            y = OL[q + 9],
            z = OL[q + 10];
          if (x * t[0] + y * t[1] + z * t[2] > 0) {
            const a = x + (t[0] - x) * lean,
              c = y + (t[1] - y) * lean,
              d = z + (t[2] - z) * lean,
              l = 1 / Math.hypot(a, c, d);
            OL[q + 8] = a * l;
            OL[q + 9] = c * l;
            OL[q + 10] = d * l;
          }
        }
      }
    }
  }
  return {
    rec: { kind: 'sprays', leaves: OL, sprays: OS, pals },
    info: { clumps: B.length, units: V.length, area: +A.toFixed(1) },
  };
}

export function regroupMesh(H, p, parts, o) {
  const part = joined(H, parts);
  if (!part) return null;
  const g = part.geometry,
    K = o.K;
  const sh = o.shrub != null,
    pre = sh ? 's' : 'f';
  const U0 = units(H, g, { start: (m, nt, u) => (sh ? u.nb > 0 || m === 6 : u.nb > 0 && (nt > 4 || u.nb >= 8)) });
  if (!U0) return null;
  const U = U0.filter((u) => u.A > 0);
  if (U.length < 12) return null;
  for (const u of U) u.dir = norm([u.c[0] - u.o[0], u.c[1] - u.o[1], u.c[2] - u.o[2]]);
  const { B, A } = arrange(H, U, p, {
    ...o,
    pre,
    n: 3,
    apart: sh ? 0.25 : 0.1,
    size: sh ? 0.85 : 1,
    fill: 0.6,
    turn: 0.4,
    tilt: 0.1,
    loose: 0.3,
    up: 1.4,
    shell: 0.1,
  });
  const amp = K(pre + 'amp', sh ? 1.2 : 1.6);
  for (const u of U) {
    move(g, u.v0, u.v1, u.c, u.M, 1, u.to);
    u.G *= amp;
  }
  light(H, U, {
    alb: K(pre + 'alb', 1.0),
    tr: 0.3,
    trGain: K(pre + 'tr', sh ? 1 : 1.15),
    gain: K(pre + 'gain', sh ? 1.0 : 1.3),
    bias: sh ? o.shrub * o.bold : K('fbias', 0.3),
    calm: 0.4,
    lean: K(pre + 'lean', 0.25) * Math.min(1, o.bold),
    even: 0.5,
  });
  if (!sh && U.length < U0.length) part.geometry = keep(U);
  return { parts: [part], info: { clumps: B.length, units: U.length, area: +A.toFixed(1) } };
}
