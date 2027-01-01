import { pfbm, pnoise1, clamp, sat, mix, ss, hash } from './bark-core.js';

export function furrows(C, o) {
  const n = C.n,
    W = C.m,
    H = C.my,
    R = C.R,
    K = o.cols,
    sp = W / K;
  const xs = [{ x: R() * W, age: 0 }];
  for (let a = 1; a < K; a++) {
    xs.sort((p, q) => p.x - q.x);
    let bi = 0,
      bg = -1,
      gw = 0;
    for (let i = 0; i < xs.length; i++) {
      const g = (i + 1 < xs.length ? xs[i + 1].x : xs[0].x + W) - xs[i].x,
        s = g * R.r(0.85, 1.15);
      if (s > bg) {
        bg = s;
        bi = i;
        gw = g;
      }
    }
    xs.push({ x: (xs[bi].x + gw * R.r(0.38, 0.62)) % W, age: a });
  }
  xs.sort((p, q) => p.x - q.x);
  const x0 = xs[0].x;
  xs.forEach((f, i) => {
    f.x = mix(f.x, x0 + i * sp, o.even ?? 0.55);
  });
  const waves = Math.max(1, Math.round(H / (o.waveLen ?? sp * 7)));
  const shared = pfbm(2, Math.max(1, Math.round(waves * 0.6)), C.seed + 11, 2);
  const zf = Math.max(1, Math.round(H / (o.zigLen || 0.2)));
  const L = xs.map((f, k) => {
    const s = C.seed + 100 + k * 13;
    const w1 = pnoise1(waves, s),
      w2 = pnoise1(waves * 3, s + 1),
      w3 = pnoise1(waves * 10, s + 2),
      ww = pnoise1(waves * 2, s + 3),
      wc = pnoise1(Math.max(2, Math.round(waves * 1.5)), s + 4);
    const young = f.age / K,
      fade = young >= 0.35 ? (o.fade ?? 0.5) : 0;
    const X = new Float32Array(n),
      S = new Float32Array(n);
    const str = mix(1.35, 0.65, young) * R.r(0.85, 1.15);
    const zph = (k % 2) * 0.5 + R.r(-0.06, 0.06),
      za = (o.zig || 0) * R.r(0.7, 1.3);
    for (let j = 0; j < n; j++) {
      const v = (j + 0.5) / n;
      let x =
        f.x +
        (shared(k / K, v) - 0.5) * sp * (o.sway ?? 1.0) +
        (w1(v) - 0.5) * sp * (o.wander ?? 0.9) +
        (w2(v) - 0.5) * sp * 0.35 +
        (w3(v) - 0.5) * sp * (o.jag ?? 0.12);
      if (za) {
        const t = (v * zf + zph + 1) % 1;
        x += (Math.abs(t * 2 - 1) - 0.5) * sp * za;
      }
      X[j] = x;
      S[j] = str * (0.55 + 0.9 * ww(v)) * mix(1, 0.3 + 0.7 * ss(0.3, 0.55, wc(v)), fade);
    }
    return { X, S, age: f.age, k };
  });
  const off = (a, b) => {
    let d = b - a;
    d -= Math.round(d / W) * W;
    return d;
  };
  const mn = sp * (o.minGap ?? 0.3);
  for (let j = 0; j < n; j++)
    for (let it = 0; it < 3; it++)
      for (let k = 0; k < K; k++) {
        const a = L[k],
          b = L[(k + 1) % K],
          g = off(a.X[j], b.X[j]);
        if (g < mn) {
          const d = (mn - g) / 2;
          a.X[j] -= d;
          b.X[j] += d;
        }
      }
  const merged = new Uint8Array(K);
  if (o.merge)
    for (const f of [...L].sort((p, q) => q.age - p.age)) {
      if (f.age < K * 0.3 || R() > o.merge) continue;
      const l = L[(f.k + K - 1) % K],
        r = L[(f.k + 1) % K],
        t = l.age < r.age ? l : r;
      if (merged[t.k] || merged[f.k]) continue;
      merged[t.k] = merged[f.k] = 1;
      const wm = pnoise1(Math.max(2, Math.round(H / (o.mergeLen || o.len[1] * 1.6))), C.seed + 900 + f.k),
        th = R.r(0.5, 0.62);
      for (let j = 0; j < n; j++) {
        const m = ss(th, th + 0.22, wm((j + 0.5) / n));
        if (m > 0) {
          f.X[j] += off(f.X[j], t.X[j]) * m;
          t.S[j] = Math.max(t.S[j], mix(t.S[j], Math.max(t.S[j], f.S[j]) * 1.1, m));
          f.S[j] = mix(f.S[j], t.S[j], m);
        }
      }
    }
  const strips = [];
  let pid = 0,
    gid = 0;
  for (let k = 0; k < K; k++) {
    const cuts = [];
    let y = 0;
    while (y < H - o.len[0] * 0.5) {
      const closed = R() < (o.closed ?? 0.2),
        part = !closed && R() < (o.part ?? 0.3);
      cuts.push({
        y,
        id: pid++,
        closed,
        sk: R.r(-1, 1) * (o.skew ?? 0.6),
        open: closed ? R.r(0.12, 0.25) : R.r(0.55, 1.25),
        fork: R() < (o.fork ?? 0.35) ? R.r(0.35, 0.65) : -1,
        fl: R.r(0.3, 0.8),
        fd: R() < 0.5,
        bow: R.r(-1, 1) * sp * (o.bow ?? 0.2),
        ph: R() * 6,
        part: part ? R.r(0.35, 0.75) : 2,
        ps: R() < 0.5,
      });
      y += mix(o.len[0], o.len[1], Math.pow(R(), 1.3));
    }
    const f = H / y,
      ph = R() * H;
    for (const c of cuts) c.y = c.y * f + ph;
    let s0 = cuts.findIndex((c) => !c.closed && c.part > 1);
    if (s0 < 0) s0 = 0;
    for (let i = 0; i < cuts.length; i++) {
      const c = cuts[(s0 + i) % cuts.length];
      if (i === 0 || (!c.closed && c.part > 1)) gid++;
      c.g = gid;
    }
    strips.push(cuts);
  }
  const N = n * n,
    id = new Int32Array(N),
    dist = new Float32Array(N),
    lx = new Float32Array(N),
    ly = new Float32Array(N),
    U = new Float32Array(N),
    V = new Float32Array(N);
  const wx = o.wx,
    wy = o.wy,
    cross = o.cross ?? 0.5,
    round = o.round ?? 1.0,
    rr = sp * 0.12 * round + 1e-5;
  const row = new Float32Array(K + 1);
  const cy = (c, u, wd) => c.y + c.sk * (u - 0.5) * wd + c.bow * 4 * u * (1 - u) + Math.sin(u * 8 + c.ph) * sp * 0.04;
  const op = (c, u) =>
    cross * c.open * (c.part > 1 ? 1 : 0.12 + 0.88 * (1 - ss(c.part - 0.2, c.part + 0.15, c.ps ? u : 1 - u)));
  for (let j = 0; j < n; j++) {
    row[0] = L[0].X[j];
    for (let k = 1; k < K; k++) row[k] = row[k - 1] + Math.max(0, off(L[k - 1].X[j], L[k].X[j]));
    row[K] = row[0] + W;
    for (let i = 0; i < n; i++) {
      const q = j * n + i;
      let x = (i + 0.5) * C.px + (wx ? wx[q] : 0);
      const y = (j + 0.5) * C.py + (wy ? wy[q] : 0);
      x = row[0] + ((((x - row[0]) % W) + W) % W);
      let k = Math.min(K - 1, ((x - row[0]) / sp) | 0);
      while (k > 0 && x < row[k]) k--;
      while (k < K - 1 && x >= row[k + 1]) k++;
      const a = row[k],
        b = row[k + 1],
        wd = Math.max(b - a, 1e-4),
        u = sat((x - a) / wd);
      const cuts = strips[k],
        nc = cuts.length;
      let Y = cuts[0].y + ((((y - cuts[0].y) % H) + H) % H);
      let m = 0;
      while (m < nc - 1 && cuts[m + 1].y <= Y) m++;
      let sh = 0;
      const at = (mm, s) => cy(cuts[mm], u, wd) + s;
      for (let it = 0; it < 3; it++) {
        const m1 = (m + 1) % nc,
          s1 = sh + (m1 === 0 ? H : 0);
        if (Y < at(m, sh)) {
          m = (m + nc - 1) % nc;
          if (m === nc - 1) sh -= H;
        } else if (Y >= at(m1, s1)) {
          m = m1;
          sh = s1;
        } else break;
      }
      const m1 = (m + 1) % nc,
        c0 = cuts[m],
        c1 = cuts[m1],
        ya = at(m, sh),
        yb = at(m1, sh + (m1 === 0 ? H : 0));
      const ln = Math.max(yb - ya, 1e-3),
        v = sat((Y - ya) / ln);
      const sl = L[k].S[j],
        sr = L[(k + 1) % K].S[j];
      const o0 = op(c0, u),
        o1 = op(c1, u);
      const el = Math.min(ln * 0.5, sp * 1.5);
      const e0 = Math.pow(sat(1 - (Y - ya) / el), 2.5) * Math.min(1.2, o0 / cross),
        e1 = Math.pow(sat(1 - (yb - Y) / el), 2.5) * Math.min(1.2, o1 / cross);
      let ex = Math.min((x - a) / sl, (b - x) / sr) / (1 + round * (e0 + e1));
      if (c0.fork > 0) {
        const t = c0.fd ? v : 1 - v,
          on = ss(1 - c0.fl - 0.1, 1 - c0.fl + 0.3, t);
        const fx = c0.fork + 0.08 * Math.sin(v * 6 + c0.id);
        ex = Math.min(ex, (Math.abs(u - fx) * wd) / (0.6 * on + 0.02));
      }
      const ey = Math.min(Math.max(0, Y - ya) / o0, Math.max(0, yb - Y) / o1);
      const hm = sat(0.5 + (0.5 * (ey - ex)) / rr);
      dist[q] = mix(ey, ex, hm) - rr * hm * (1 - hm);
      id[q] = c0.g;
      lx[q] = (u - 0.5) * wd;
      ly[q] = (v - 0.5) * ln;
      U[q] = u;
      V[q] = v;
    }
  }
  return { id, dist, lx, ly, u: U, v: V, count: gid + 1 };
}

export function equalise(f) {
  const B = 1024,
    hist = new Float32Array(B);
  let lo = 1e9,
    hi = -1e9;
  for (let i = 0; i < f.length; i++) {
    if (f[i] < lo) lo = f[i];
    if (f[i] > hi) hi = f[i];
  }
  const s = (B - 1) / Math.max(hi - lo, 1e-9);
  for (let i = 0; i < f.length; i++) hist[((f[i] - lo) * s) | 0]++;
  let acc = 0;
  for (let b = 0; b < B; b++) {
    const c = hist[b];
    hist[b] = (acc + c / 2) / f.length;
    acc += c;
  }
  const out = new Float32Array(f.length);
  for (let i = 0; i < f.length; i++) out[i] = hist[((f[i] - lo) * s) | 0];
  return out;
}

export function lamellae(C, o) {
  const N = C.n * C.n,
    lev = new Float32Array(N),
    edge = new Float32Array(N).fill(1),
    tone = new Float32Array(N);
  const nl = o.layers || 4,
    rim = o.rim ?? 0.06;
  for (let l = 0; l < nl; l++) {
    const f = equalise(
      C.fbm(o.per * (1 + l * 0.15), o.pery * (1 + l * 0.15), (o.seed || 1) + l * 31, o.oct || 4, o.res || C.n),
    );
    const th = (o.cover ?? 0.5) + (o.step ?? 0.08) * l,
      tn = hash(l, 5, o.seed || 1);
    for (let k = 0; k < N; k++) {
      const d = f[k] - th - (o.bias ? o.bias(k) : 0);
      if (d > 0) {
        const e = sat(d / rim);
        lev[k] += ss(0, 1, e);
        if (e < edge[k]) edge[k] = e;
        tone[k] = mix(tone[k], tn * 0.5 + (l / nl) * 0.5, e);
      }
    }
  }
  return { lev, edge, tone };
}
