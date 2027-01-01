const TAU = Math.PI * 2,
  wrap = (a) => a - TAU * Math.round(a / TAU);
const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const median = (a) => {
  const b = Array.from(a).sort((x, y) => x - y);
  return b[b.length >> 1] ?? 0;
};
function blur(a, r, passes = 2) {
  const n = a.length,
    b = new Float32Array(n);
  for (let p = 0; p < passes; p++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += a[cl(i, 0, n - 1)];
    for (let i = 0; i < n; i++) {
      b[i] = s / (2 * r + 1);
      s += a[Math.min(n - 1, i + r + 1)] - a[Math.max(0, i - r)];
    }
    a.set(b);
  }
  return a;
}

export const RIDE = {
  travel: 1.6,
  px: 175,
  share: 0.36,
  own: 0.05,
  front: 3.5,
  jitter: 0.08,
  lift: 0.7,
  ease: 0.45,
  swim: 0.55,
  swing: 0.75,
  give: 0.7,
  wander: 0.1,
  drift: 0.26,
  loose: 0.6,
  turn: 0,
  turnT: 1.8,
  slant: 0.3,
  bank: 0.18,
  tau: 4,
  splay: 0.12,
  clear: 0.25,
  lit: 0.05,
  pitch: 0.17,
  tilt: 1,
  stagger: 0.5,
  calm: 1,
  morph: 0,
  yield: 0,
  even: 0,
  calmSwing: 0,
};

export function rideTracks(F, g, o, P = {}) {
  const C = { ...RIDE, ...P },
    { n, K } = g,
    hz = 8,
    CH = 8,
    A = g.D,
    D = Float32Array.from(A),
    amp = o.amp ?? 1;
  const ax = F.axis,
    R = F.ride(o.home, { mix: 0.5, tau: C.tau });
  const q0 = Math.max(0, Math.floor((o.t0 - 3) * hz)),
    q1 = Math.min(K - 1, Math.ceil((o.t1 + 1) * hz));
  const TB = 16,
    tb0 = o.t0 - 6,
    NT = Math.ceil((o.t1 - o.t0 + 10) * TB),
    i0 = 6 * TB,
    i1 = Math.round((o.t1 - tb0) * TB);
  const tab = (X, t) => {
    const f = cl((t - tb0) * TB, 0, NT - 1.001),
      i = f | 0;
    return X[i] + (X[i + 1] - X[i]) * (f - i);
  };
  const d = [0, 0, 0],
    RT = [0, 1, 2].map(() => new Float32Array(NT)),
    fl = new Float32Array(NT),
    u = [0, 0, 0],
    w = [0, 0, 0];
  for (let i = 0; i < NT; i++) {
    const t = tb0 + i / TB;
    R.at(t, d);
    for (let e = 0; e < 3; e++) RT[e][i] = d[e];
    F.surge(o.home[0], o.home[1], o.home[2], t, u);
    F.open(t, w);
    fl[i] = 0.5 * (F.along(u) + F.along(w));
  }
  for (const X of RT) {
    blur(X, Math.max(1, Math.round(C.ease * TB)), 2);
    let m = 0;
    for (let i = i0; i <= i1; i++) m += X[i] / (i1 - i0 + 1);
    for (let i = 0; i < NT; i++) X[i] -= m;
  }
  const RA = Float32Array.from(RT[0], (x, i) => x * ax[0] + RT[2][i] * ax[1]);
  const ride = (t, out) => {
    out[0] = tab(RT[0], t);
    out[1] = tab(RT[1], t) * C.lift;
    out[2] = tab(RT[2], t);
    return out;
  };
  blur(fl, 5, 2);
  let fk = 0.3;
  for (let i = i0; i <= i1; i++) fk = Math.max(fk, Math.abs(fl[i]));
  const flow = (t) => tab(fl, t);
  const LO = Float32Array.from(fl, (v) => 1 - ss(0.1, 0.6, Math.abs(v) / fk));
  blur(LO, 7, 2);
  let s = (o.seed || 7) >>> 0;
  const rnd = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const qm = cl(Math.round(((o.t0 + o.t1) / 2) * hz), 0, K - 1),
    c = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let e = 0; e < 3; e++) c[e] += A[(i * K + qm) * CH + e] / n;
  const off = [];
  let ext = 0.5;
  for (let i = 0; i < n; i++) {
    const k = (i * K + qm) * CH,
      a = (A[k] - c[0]) * ax[0] + (A[k + 2] - c[2]) * ax[1],
      b = A[k + 1] - c[1],
      z = (A[k + 2] - c[2]) * ax[0] - (A[k] - c[0]) * ax[1];
    off.push([a, b, z]);
    ext = Math.max(ext, Math.abs(a));
  }
  ext = Math.min(ext, 4);
  const ph0 = rnd() * TAU,
    info = [],
    PH = new Float32Array(n * K);
  let jref = 0;
  for (let i = 0; i < n; i++) jref += wrap(A[(i * K + qm) * CH + 3] - A[qm * CH + 3]) / n;
  const h0m = A[qm * CH + 3] + jref;
  let sx = 0,
    sy = 0,
    sz = 1;
  if (o.eye) {
    sx = c[0] - o.eye[0];
    sy = c[1] - o.eye[1];
    sz = c[2] - o.eye[2];
    const l = Math.hypot(sx, sy, sz) || 1;
    sx /= l;
    sy /= l;
    sz /= l;
  }
  const sl = Math.hypot(sx, sz) || 1,
    sight = Math.atan2(sx, sz),
    side = (h) => Math.abs((Math.sin(h) * sz - Math.cos(h) * sx) / sl);
  const GR = off.map(([a, b, z]) => Math.sin(a * 0.9 + z * 0.7 + ph0) * 0.6 + (b / 1.2) * 0.5),
    g0 = GR.reduce((x, y) => x + y, 0) / n,
    gs = Math.max(0.2, Math.sqrt(GR.reduce((x, y) => x + (y - g0) ** 2, 0) / n) * 1.6);
  const share = off.map((_, i) => cl(1 + (C.share * (GR[i] - g0)) / gs + C.own * (rnd() * 2 - 1), 0.6, 1.5));
  const lags = off.map(
    ([a, b]) =>
      (C.turn ? cl(-a / Math.max(1, ext), -1, 1) * 0.4 : cl(-a / C.front + b * 0.12, -0.6, 0.6) * 0.8) +
      C.jitter * (C.turn ? 0.5 : 1) * (rnd() * 2 - 1) +
      (C.late || 0),
  );
  const span = (i) => {
    let lo = 1e9,
      hi = -1e9;
    for (let t = o.t0; t <= o.t1 + 1e-6; t += 0.2) {
      const v = tab(RA, t - lags[i]) * share[i];
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    return hi - lo;
  };
  let travel = C.travel;
  if (o.pxPerM) travel = Math.min(travel, Math.max(C.travel * 0.9, C.px / o.pxPerM));
  const gain = (travel * amp) / Math.max(0.2, median(off.map((_, i) => span(i))));
  const SW = new Float32Array(NT);
  if (!C.turn && C.even) {
    const qa = cl(Math.round(o.t0 * hz), 0, K - 1),
      qb = cl(Math.round(o.t1 * hz), 0, K - 1);
    let cx = 0,
      cz = 0;
    for (let i = 0; i < n; i += 4) {
      const e0 = (i * K + qa) * CH,
        e1 = (i * K + qb) * CH;
      cx += A[e1] - A[e0];
      cz += A[e1 + 2] - A[e0 + 2];
    }
    const fore = Math.sin(h0m) * ax[0] + Math.cos(h0m) * ax[1],
      w = wrap(Math.atan2(cx, cz) - h0m);
    const toC = Math.abs(w) > 0.12 ? Math.sign(w) : Math.sign(wrap(sight + Math.PI - h0m)) || 1;
    const back = C.back ?? 0.65;
    for (let i = 0; i < NT; i++) {
      const v = cl((-fore * fl[Math.min(NT - 1, i + 6)]) / fk, -1.2, 1.2);
      SW[i] = toC * C.swing * (v > 0 ? back : 1 - back) * v;
    }
    blur(SW, 8 + C.calmSwing, 2);
    let l2 = 1e9,
      h2 = -1e9;
    for (let i = i0; i <= i1; i++) {
      l2 = Math.min(l2, SW[i]);
      h2 = Math.max(h2, SW[i]);
    }
    const sc = (C.swing / Math.max(0.05, h2 - l2)) * Math.min(1, amp);
    for (let i = 0; i < NT; i++) SW[i] *= sc;
  } else if (!C.turn) {
    const cur = F.current || [0, 0, 0];
    const fill = (k) => {
      let lo = 1e9,
        hi = -1e9;
      for (let i = 0; i < NT; i++) {
        const v = (fl[i] / fk) * k;
        SW[i] = wrap(
          Math.atan2(
            Math.sin(h0m) * C.swim - ax[0] * v - cur[0] * 0.5,
            Math.cos(h0m) * C.swim - ax[1] * v - cur[2] * 0.5,
          ) - h0m,
        );
        if (i >= i0 && i <= i1) {
          lo = Math.min(lo, SW[i]);
          hi = Math.max(hi, SW[i]);
        }
      }
      return [lo, hi];
    };
    let a = 0.02,
      b = 1.2;
    for (let i = 0; i < 14; i++) {
      const m = 0.5 * (a + b),
        [lo, hi] = fill(m);
      if (hi - lo > C.swing) b = m;
      else a = m;
    }
    const [lo, hi] = fill(a),
      mid = 0.5 * (lo + hi),
      half = Math.max(0.03, 0.5 * (hi - lo));
    const up = !o.eye || side(h0m + 0.4) >= side(h0m - 0.4),
      ku = up ? 1 : C.give,
      kd = up ? C.give : 1,
      tot = C.swing / (ku + kd);
    for (let i = 0; i < NT; i++) {
      const v = cl((SW[i] - mid) / half, -1.3, 1.3);
      SW[i] = v * tot * (v > 0 ? ku : kd);
    }
    blur(SW, 6 + C.calmSwing, 2);
    let l2 = 1e9,
      h2 = -1e9;
    for (let i = i0; i <= i1; i++) {
      l2 = Math.min(l2, SW[i]);
      h2 = Math.max(h2, SW[i]);
    }
    const sc = (C.swing / Math.max(0.05, h2 - l2)) * Math.min(1, amp);
    for (let i = 0; i < NT; i++) SW[i] *= sc;
  }
  const TH = new Float32Array(NT);
  if (C.turn) {
    const base = Math.atan2(ax[0], ax[1]);
    let r0 = base;
    if (o.eye) {
      r0 = sight + Math.PI / 2;
      if (Math.abs(wrap(r0 - base)) > Math.PI / 2) r0 += Math.PI;
      r0 = base + wrap(r0 - base) * 0.7;
    }
    const via = o.via ?? 1,
      P_ = F.pushes;
    for (let i = 0; i < NT; i++) {
      const t = tb0 + i / TB;
      let v = P_.length && P_[0].sign > 0 ? 1 : 0;
      for (const p of P_) {
        const want = p.sign > 0 ? 1 : 0,
          st = p.t0 - 0.6;
        if (t < st) break;
        v += (want - v) * ss(st, st + C.turnT, t);
      }
      TH[i] = r0 + via * (Math.PI * v + C.slant * (1 - 2 * v));
    }
  }
  const along = off.map(
      ([a, , z]) => (a * ax[0] - z * ax[1]) * Math.sin(h0m) + (a * ax[1] + z * ax[0]) * Math.cos(h0m),
    ),
    reach = Math.max(0.5, median(along.map(Math.abs)) * 2);
  const PM = new Float32Array(q1 - q0 + 1);
  for (let i = 0; i < n; i++) for (let j = 0; j < PM.length; j++) PM[j] += A[(i * K + q0 + j) * CH + 4] / n;
  const NQ = q1 - q0 + 1,
    Y = new Float32Array(NQ);
  const RM = new Float32Array(NQ);
  for (let i = 0; i < n; i++) for (let j = 0; j < NQ; j++) RM[j] += A[(i * K + q0 + j) * CH + 5] / n;
  let maxRate = 0;
  const RV = Float32Array.from(RA, (_, i) => (RA[Math.min(NT - 1, i + 4)] - RA[Math.max(0, i - 4)]) * 2);
  let rv = 0.1;
  for (let i = i0; i <= i1; i++) rv = Math.max(rv, Math.abs(RV[i]));
  for (let i = 0; i < NT; i++) RV[i] = cl(RV[i] / rv, -1.2, 1.2);
  let yside = 1;
  if (C.yield && !C.turn) {
    const qa = cl(Math.round(o.t0 * hz), 0, K - 1),
      qb = cl(Math.round(o.t1 * hz), 0, K - 1);
    let cx = 0,
      cz = 0;
    for (let i = 0; i < n; i += 4) {
      const e0 = (i * K + qa) * CH,
        e1 = (i * K + qb) * CH;
      cx += A[e1] - A[e0];
      cz += A[e1 + 2] - A[e0 + 2];
    }
    const w = wrap(Math.atan2(cx, cz) - h0m);
    yside = Math.abs(w) > 0.1 ? Math.sign(w) : Math.sign(wrap(sight + Math.PI - h0m)) || 1;
  }
  const hx = Math.sin(h0m),
    hz_ = Math.cos(h0m),
    fore = hx * ax[0] + hz_ * ax[1];
  for (let i = 0; i < n; i++) {
    const [a, b, z] = off[i],
      lag = lags[i],
      tlag = C.turn ? lag : cl(-along[i] / reach, -1, 1) * 0.5 * C.stagger * 1.4 + b * 0.1 + 0.5 * lag;
    let k = gain * share[i];
    if (o.free) {
      const hits = (kk) => {
        for (let q = Math.max(q0, Math.floor(o.t0 * hz)); q <= Math.min(q1, o.t1 * hz); q += 3) {
          const e = (i * K + q) * CH;
          ride(q / hz - lag, d);
          const f = o.free(A[e] + d[0] * kk, A[e + 1] + d[1] * kk, A[e + 2] + d[2] * kk);
          if (f < C.clear && f < o.free(A[e], A[e + 1], A[e + 2]) - 0.1) return true;
        }
        return false;
      };
      for (let j = 0; j < 2 && hits(k); j++) k *= 0.88;
    }
    const ca = C.drift * Math.sin(a * 1.6 + b * 2.1 + ph0),
      cb = C.drift * 0.6 * Math.cos(a * 1.3 - z * 1.5 + b * 1.2 + ph0 * 3);
    const spl = C.splay * (Math.sin(a * 1.1 + b * 1.7 + ph0 * 2) * 0.7 + (b / 1.0) * 0.3),
      sp1 = rnd() * TAU;
    const p1 = rnd() * TAU,
      p2 = rnd() * TAU,
      w1 = 0.7 + 0.6 * rnd(),
      wd = C.wander * (0.6 + 0.8 * rnd()),
      swk = 0.95 + 0.2 * Math.sin(a * 1.2 - b * 1.5 + ph0 * 4) + 0.08 * (rnd() - 0.5);
    info.push({ k, lag });
    const j0 = wrap(A[(i * K + qm) * CH + 3] - h0m);
    for (let q = q0; q <= q1; q++) {
      const t = q / hz,
        e = (i * K + q) * CH;
      Y[q - q0] = C.turn
        ? tab(TH, t - lag) + cl(j0 * 0.6, -0.22, 0.22) + 0.04 * Math.sin(t * w1 + p1)
        : (C.calm < 1 ? h0m + wrap(A[e + 3] - h0m) * 0.75 : A[e + 3]) +
          tab(SW, t - tlag) * swk +
          spl * C.calm * (1 + 0.8 * tab(LO, t - tlag)) +
          0.06 * Math.sin(t * 0.7 + a * 1.3 + ph0);
      if (C.yield && !C.turn)
        Y[q - q0] +=
          yside *
          C.yield *
          ss(0.15, 0.9, -fore * tab(RV, t - tlag)) *
          (0.8 + 0.4 * (0.5 + 0.5 * Math.sin(a * 1.4 + b + ph0))) *
          Math.min(1, amp);
    }
    blur(Y, 1, 1);
    const wx = C.turn ? ax[0] : Math.sin(h0m),
      wz = C.turn ? ax[1] : Math.cos(h0m);
    let roll = 0;
    for (let q = q0; q <= q1; q++) {
      const t = q / hz,
        e = (i * K + q) * CH,
        j = q - q0,
        yaw = Y[j],
        fl_ = flow(t - lag);
      ride(t - lag, d);
      const fx = Math.sin(yaw),
        fz = Math.cos(yaw);
      const wa = wd * Math.sin(t * w1 + p1),
        wc = wd * 0.45 * Math.sin(t * w1 * 0.8 + p2);
      const lz = 0.8 + C.loose * tab(LO, t - lag),
        sw = lz * Math.sin(t * 0.8 + a * 0.7 + ph0),
        cw = lz * Math.cos(t * 0.65 + b + ph0);
      D[e] = A[e] + d[0] * k + wx * wa + wz * wc + ax[0] * ca * sw;
      D[e + 1] = A[e + 1] + d[1] * k + wd * 0.3 * Math.sin(t * w1 * 1.1 + p2) + cb * cw;
      D[e + 2] = A[e + 2] + d[2] * k + wz * wa - wx * wc + ax[1] * ca * sw;
      if (C.morph) {
        const v = tab(RV, t - lag - 0.2 * a),
          m = C.morph * Math.min(1, amp),
          st = m * (Math.abs(v) - 0.45);
        const da = a * st + b * v * m * 1.6,
          db = -b * st * 0.8 + m * 0.9 * Math.sin(a * 1.1 - t * 0.9 + ph0);
        D[e] += ax[0] * da;
        D[e + 2] += ax[1] * da;
        D[e + 1] += db;
      }
      const tr = j && q < q1 ? (Y[j + 1] - Y[j - 1]) * 0.5 * hz : 0;
      if (t >= o.t0 && t <= o.t1) maxRate = Math.max(maxRate, Math.abs(tr));
      const bmax = C.turn ? 0.14 : 0.12;
      roll += (cl(-C.bank * (C.turn ? 0.4 : 1) * tr, -bmax, bmax) - roll) * 0.3;
      D[e + 3] = yaw;
      const against = -fl_ * (fx * ax[0] + fz * ax[1]);
      D[e + 6] = cl(A[e + 6] * (0.75 + 0.55 * against) + 0.1, 0.3, 1.6);
      const fq = (g.hz ? g.hz[i] : 2) * cl(1.05 + 0.5 * against, 0.65, 1.7);
      PH[i * K + q] = q === q0 ? t * (g.hz ? g.hz[i] : 2) + sp1 : PH[i * K + q - 1] + fq / hz;
      const calm = C.turn ? 0.5 : C.calm,
        pm = C.pitch * calm,
        pit = pm * Math.tanh((((A[e + 4] - PM[j]) * C.tilt + 0.5 * PM[j]) * calm) / pm);
      const seen = o.eye ? cl((fx * sz - fz * sx) * 3, -1, 1) : 0;
      D[e + 5] = cl((A[e + 5] - RM[j]) * 0.8 * calm, -0.3 * calm, 0.3 * calm) + roll * calm + seen * C.lit;
      D[e + 4] = pit;
      D[e + 7] = cl(A[e + 7], 0, 1);
    }
    if (o.free) {
      let worst = 0.3,
        wq = -1;
      for (let q = Math.max(q0, Math.floor(o.t0 * hz)); q <= Math.min(q1, o.t1 * hz); q += 2) {
        const e = (i * K + q) * CH,
          f = o.free(D[e], D[e + 1], D[e + 2]);
        if (f < worst) {
          worst = f;
          wq = q;
        }
      }
      if (wq >= 0) {
        const e = (i * K + wq) * CH,
          x = D[e],
          y = D[e + 1],
          z = D[e + 2],
          h = 0.6,
          F_ = o.free;
        let g3 = [
          F_(x + h, y, z) - F_(x - h, y, z),
          F_(x, y + h, z) - F_(x, y - h, z) + 0.2,
          F_(x, y, z + h) - F_(x, y, z - h),
        ];
        const l = Math.hypot(...g3) || 1,
          push = Math.min(1.2, 0.45 - worst);
        g3 = g3.map((v) => (v / l) * push);
        for (let q = q0; q <= q1; q++) {
          const e2 = (i * K + q) * CH;
          D[e2] += g3[0];
          D[e2 + 1] += g3[1];
          D[e2 + 2] += g3[2];
        }
      }
    }
    for (let q = q0 + 2; q <= q1 - 2; q++) {
      const e = (i * K + q) * CH,
        vy = ((D[e + 17] - A[e + 17] - (D[e - 15] - A[e - 15])) * hz) / 4,
        pm = C.pitch * (C.turn ? 0.6 : C.calm);
      D[e + 4] = cl(D[e + 4] + 0.15 * vy, -pm, pm);
    }
  }
  const rel = (i, t) => {
    const q = info[i];
    ride(t - q.lag, d);
    return [o.home[0] + d[0] * q.k, o.home[1] + d[1] * q.k, o.home[2] + d[2] * q.k];
  };
  return { D, PH, rel, travel: travel * amp, rate: maxRate };
}
