import { clamp, mix, ss, sub, mad, dot, len, norm, xf, mm, inv } from './kit.js';
import { bindAt, leafPt } from './frond.js';

export const PRESS = {
  gap: 0.0002,
  pull: 0.009,
  cup: 0.003,
  reach: 0.04,
  skirt: 0.018,
  max: 0.02,
  collar: 0.006,
  ring: 0.042,
};

export function poser(Sk, D) {
  const Mi = inv(Sk.M),
    W = D.bones * 12;
  return (f, b) => mm(mm(Mi, D.pose, 0, f * W + b * 12), Sk.M);
}

export function samples(pin) {
  const out = [],
    g = pin.g;
  for (const q of pin.leaves)
    for (const v of q.tip ? [0.3, 0.6, 0.9] : [0.1, 0.4, 0.7, 0.95])
      for (const x of [-0.5, 0.5]) {
        const p = leafPt(pin, q, v, x, [0, 0, 0]);
        out.push({ p, r: 0, b: bindAt(g.ids, g.n, dot(sub(p, g.base), g.X) / g.pl, g.par) });
      }
  return out;
}

export function bodyBalls(F, pr) {
  const out = [];
  const q = mix(1, F.sq, 0.5);
  out.push([0, F.y0 + F.R * q, 0, F.R * q]);
  for (const t of [0.25, 0.48, 0.7, 0.93].map((k) => F.belly + k * (1 - F.belly))) {
    const r = pr.at(t, 3),
      sl = (pr.at(t + 0.02, 3) - pr.at(t - 0.02, 3)) / (0.04 * (F.y1 - F.y0));
    const k = Math.sqrt(1 + sl * sl),
      rr = Math.min(F.R, r * k);
    out.push([pr.at(t, 0), pr.at(t, 1) + (rr * sl) / k, pr.at(t, 2), rr * q]);
  }
  return out;
}

export function displace(p, S, th = 0, o = PRESS) {
  if (S.on <= 0) return p;
  const d = sub(p, S.c),
    h = dot(d, S.u),
    lat = len(mad(d, S.u, -h));
  if (lat > 0.12 || Math.abs(h) > 0.1) return p;
  const fall = 1 - ss(0.045, 0.09, Math.abs(h)),
    w = Math.exp(-(lat * lat) / (o.reach * o.reach)) * fall,
    x0 = (lat - o.ring) / 0.022;
  let q = mad(p, S.u, S.pull * w + (S.collar || 0) * Math.exp(-x0 * x0) * fall),
    push = 0;
  for (let i = 0; i <= 8; i++) {
    const A = S.balls[i >> 1],
      B = S.balls[(i + 1) >> 1],
      b = [0, 1, 2, 3].map((k) => (A[k] + B[k]) / 2);
    const e = [q[0] - b[0], q[1] - b[1], q[2] - b[2]],
      hb = dot(e, S.u),
      l = len(mad(e, S.u, -hb)),
      R = b[3] + o.gap + th,
      Rs = R + o.skirt;
    if (l >= Rs || hb > R * 0.8) continue;
    const x = Math.min(l, R * 0.97),
      under = -Math.sqrt(R * R - x * x) + Math.max(0, l - R * 0.97) * 1.5;
    const k = 0.003,
      pen = hb - under + 0.0002,
      s = pen > k ? pen : pen < -k ? 0 : ((pen + k) * (pen + k)) / (4 * k);
    push = Math.max(push, s * (1 - ss(R, Rs, l)) * (1 - ss(R * 0.3, R * 0.8, hb)));
  }
  return mad(q, S.u, -Math.min(push, o.max) * S.on);
}

export function solvePress(Sk, D, layouts, pr, o = PRESS) {
  const pose = poser(Sk, D),
    nf = layouts.length,
    fps = D.fps,
    balls = bodyBalls(Sk.fig, pr);
  let t0 = 1e9,
    t1 = -1;
  for (const L of layouts)
    if (L.F.t0 >= 0) {
      t0 = Math.min(t0, L.F.t0);
      t1 = Math.max(t1, L.F.t1);
    }
  if (t1 < 0) return null;
  const f0 = Math.max(0, Math.floor((t0 - 0.1) * fps)),
    f1 = Math.min(D.n - 1, Math.ceil((t1 + 0.15) * fps)),
    n = f1 - f0 + 1;
  const S = layouts.map((Lo) => {
    const s = Lo.pinnae.flatMap(samples);
    for (let u = 0.2; u < 0.97; u += 0.008)
      s.push({ p: Lo.rach(u), r: Lo.radius(u), b: bindAt(Lo.F.ids, Lo.F.n, u, 0) });
    return s;
  });
  const raw = [];
  for (let i = 0; i < n; i++) {
    const f = f0 + i,
      t = f / fps,
      M = pose(f, 1),
      I = inv(M),
      c = xf(M, Sk.fig.com),
      cache = new Map();
    const B = (b) => {
      let m = cache.get(b);
      if (!m) cache.set(b, (m = pose(f, b)));
      return m;
    };
    let fi = 0,
      load = 0;
    for (let k = 0; k < nf; k++)
      if (Sk.force[f * nf + k] > load) {
        load = Sk.force[f * nf + k];
        fi = k;
      }
    if (!load) fi = layouts.findIndex((L) => t <= L.F.t1 + 0.02);
    if (fi < 0) fi = nf - 1;
    const pts = [];
    let best = null,
      acc = [0, 0, 0];
    for (let k = 0; k < nf; k++)
      for (const s of S[k]) {
        const [a, b, w] = s.b;
        let q = xf(B(a), s.p);
        if (Math.abs(q[0] - c[0]) > 0.09 || Math.abs(q[1] - c[1]) > 0.09 || Math.abs(q[2] - c[2]) > 0.09) continue;
        if (w < 1 && a !== b) {
          const q2 = xf(B(b), s.p);
          q = [mix(q2[0], q[0], w), mix(q2[1], q[1], w), mix(q2[2], q[2], w)];
        }
        const l = xf(I, q),
          g = pr.dist(l[0], l[1], l[2]) - s.r;
        pts.push({ q, g, r: s.r, k });
        if (k === fi) {
          if (!best || g < best.g) best = { g, q };
          if (g < 0.02) acc = mad(acc, norm(sub(c, q)), (0.02 - g) ** 2);
        }
      }
    let u = len(acc) > 0 ? norm(acc) : [0, 1, 0];
    u = norm(mad(u, [0, 1, 0], 0.5));
    raw.push({ c, M, I, u, load, fi, gap: best ? best.g : 1, pts, balls: balls.map((b) => [...xf(M, b), b[3]]) });
  }
  const U = raw.map((_, i) => {
    let a = [0, 0, 0];
    for (let k = -3; k <= 3; k++) a = mad(a, raw[clamp(i + k, 0, n - 1)].u, 4 - Math.abs(k));
    return norm(a);
  });
  const st = raw.map((r, i) => {
    const t = (f0 + i) / fps;
    return {
      c: r.c,
      u: U[i],
      pull: 0,
      collar: 0,
      on: ss(t0 - 0.08, t0 - 0.02, t) * (1 - ss(t1, t1 + 0.1, t)),
      balls: r.balls,
    };
  });
  const gapOf = (i, S_) => {
    let m = 1;
    for (const p of raw[i].pts) {
      if (p.g > 0.04) {
        m = Math.min(m, p.g);
        continue;
      }
      const l = xf(raw[i].I, displace(p.q, S_, p.r, o));
      m = Math.min(m, pr.dist(l[0], l[1], l[2]) - p.r);
    }
    return m;
  };
  const want = raw.map((r, i) => {
    if (r.load <= 0.02 || r.gap > 0.02) return 0;
    return clamp(Math.max(0, r.gap) + o.cup * clamp(r.load / 0.5), 0, o.pull + o.cup);
  });
  const sm = want.map((_, i) => {
    let a = 0,
      w = 0;
    for (let k = -2; k <= 2; k++) {
      const j = clamp(i + k, 0, n - 1),
        g = 3 - Math.abs(k);
      a += want[j] * g;
      w += g;
    }
    return a / w;
  });
  st.forEach((s, i) => (s.pull = sm[i] * s.on));
  let held = 0;
  const col = raw.map((r) => {
    const w = r.gap < 0.02 ? clamp(r.load / 0.4) : 0;
    held += (w - held) * (w > held ? 0.5 : 0.25);
    return held;
  });
  st.forEach((s, i) => (s.collar = o.collar * col[i] * s.on));
  const fix = raw.map((r, i) => {
    if (r.load <= 0.05) return 0;
    const g = gapOf(i, st[i]);
    return g > 0.0005 && g < 0.02 ? g : 0;
  });
  st.forEach((s, i) => {
    let a = 0;
    for (let k = -1; k <= 1; k++) a = Math.max(a, fix[clamp(i + k, 0, n - 1)] * (k ? 0.6 : 1));
    s.pull = Math.min(o.pull + o.cup, s.pull + a * 1.1);
  });
  const report = raw.map((r, i) => ({
    f: f0 + i,
    load: r.load,
    fi: r.fi,
    before: Math.min(1, ...r.pts.map((p) => p.g)),
    after: gapOf(i, st[i]),
    pull: st[i].pull,
    collar: st[i].collar,
  }));
  return { f0, n, st, balls, report };
}
