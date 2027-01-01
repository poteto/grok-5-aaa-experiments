import { TAU, PI, clamp, sat, lerp, sstep, angd, rng, hash, vn, cn } from './trunk-kit.js';

export const RAMP = 0.07;

export function strips(st, K, open, sTop, o = {}) {
  const { nu, nr } = st,
    R = rng(st.seed + 91),
    sd = (st.seed % 89) + 5,
    D = K.depth * K.k * clamp(st.r0 / 0.18, 0.6, 1.3);
  st.D = D;
  const wid = o.wid ?? 0.05;
  const DF = new Float32Array(st.n).fill(-0.2),
    LK = new Float32Array(st.n),
    DK = new Float32Array(st.n).fill(1),
    VF = new Float32Array(st.n);
  let jEnd = 0;
  for (let j = 0; j < nr && st.S[j] <= sTop; j++) {
    jEnd = j;
    for (let k = 0; k < nu; k++) st.AGE[j * nu + k] = open(st.S[j], st.TH[k]);
  }
  if (o.seam) DK.fill(0);
  const tear = (s, th, len, w, dk = 1) => {
    const q = R() * 80,
      bend = R.g() * w * 0.9,
      lean = R.g() * w * 1.2,
      one = R.sg(),
      sk = R.r(-0.35, 0.35),
      step = R.r(0.06, 0.11),
      qi = R.i(1, 999),
      asym = R.r(0.25, 0.5);
    const wander = Math.min(0.06, 0.025 + len * 0.05) * R.r(0.7, 1.2),
      ph = R() * 6,
      fr = R.r(2.5, 4);
    st.each(s, th, len * 0.6, len * 0.6, w * 2.6 + 0.1 + wander * 1.5 + Math.abs(bend) + Math.abs(lean), (i, e, x0) => {
      const t = e / (len * 0.5);
      if (Math.abs(t) >= 1.2) return;
      const tt = clamp(t + sk * (1 - Math.min(1, t * t)), -1, 1);
      const x =
        x0 -
        bend * (t * t - 0.3) -
        lean * t -
        wander * (0.6 * Math.sin(e * fr * 2 + ph) + 0.8 * vn(e * 3.5, q, 3)) -
        0.008 * vn(e * 12, q, 8);
      const steep = x * one > 0,
        side = steep ? 17 : 0;
      const prof = Math.pow(Math.max(0, 1 - Math.abs(tt) ** 1.7), 1.0);
      const bz = e / step + side * 0.3,
        bi = Math.floor(bz),
        bite = lerp(hash(bi, qi, side), hash(bi + 1, qi, side), sstep(0.6, 1, bz - bi)) - 0.5;
      const rag = 1.05 + 0.55 * vn(e * 5.5, q + side, 4) + (steep ? 0.6 : 0.4) * bite + 0.2 * vn(e * 22, q + side, 6);
      const ww = w * prof * Math.max(0.25, rag) * (steep ? 0.85 : 1.15);
      const d = ww - Math.abs(x) - Math.max(0, Math.abs(t) - 0.97) * len * 0.5;
      const v = sat(d / Math.max(0.012, ww * (steep ? 1 - asym : 1 + asym)));
      if (o.seam) {
        const l2 = (steep ? 1 : 0.3) * sstep(0, 0.4, prof) * Math.max(0, 1 - Math.max(0, -d) / 0.05) ** 1.5;
        if (l2 > LK[i]) LK[i] = l2;
        const k2 = dk * lerp(0.4, 1, sstep(0, 0.6, prof)) * sstep(-0.01, 0.03, d);
        if (k2 > DK[i]) DK[i] = k2;
        if (d > DF[i]) DF[i] = d;
      } else if (d > DF[i]) {
        DF[i] = d;
        LK[i] = (steep ? 1 : 0.3) * sstep(0, 0.4, prof);
        DK[i] = dk * lerp(0.4, 1, sstep(0, 0.6, prof));
      }
      if (v > VF[i]) VF[i] = v;
    });
  };
  const area = (sTop - st.s0) * st.circ,
    tries = Math.round((area / (wid * wid * 12)) * (o.dens ?? 1.3));
  for (let n = 0; n < tries; n++) {
    const s = R.r(st.s0, sTop),
      th = R() * TAU,
      a = st.AGE[st.idx(s, th)];
    if (a < 0.03 || R() > a) continue;
    const z = R() ** 1.2,
      w = wid * lerp(0.55, 1.25, z),
      len = Math.min(0.5, w * R.r(5, 8));
    tear(s, th, len, w, lerp(0.6, 1, sat(a * 1.5)));
  }
  for (const [s, th, len, w, dk] of o.tears || []) tear(s, th, len, w, dk ?? 1);
  const cw = 0.035,
    ch = 0.09,
    gx = Math.max(6, Math.round(st.circ / cw)),
    cwm = st.circ / gx;
  const k2 = Math.max(4, Math.round(st.circ / 0.07));
  for (let j = 1; j <= jEnd && j < nr - 1; j++) {
    const s = st.S[j];
    for (let k = 0; k < nu; k++) {
      const i = j * nu + k,
        th = st.TH[k],
        a = st.AGE[i];
      let d = DF[i];
      const full = sstep(0.75, 1.0, a + 0.3 * cn(th, s, k2, 2.5, sd + 2) + 0.12 * cn(th, s, k2 * 2, 6, sd + 3));
      if (full > 0) d = Math.max(d, lerp(-0.06, 0.06, full));
      if (d < -0.08) continue;
      const cell = Math.max(0.003, st.DC[k] * st.rm);
      const inside = sstep(-cell * 0.3, cell * 1.2, d);
      const deep = D * Math.max(o.seam ? Math.max(0.45, DK[i]) : DK[i], full);
      let inner = -deep,
        chip = 0,
        crack = 0;
      if (d > -cell) {
        const x = (th / TAU) * st.circ + 0.012 * cn(th, s, 12, 8, sd + 7),
          y = s + 0.02 * cn(th, s, 12, 6, sd + 8);
        const ci = Math.floor(x / cwm),
          cj = Math.floor(y / ch);
        let d1 = 9,
          d2 = 9,
          h1 = 0,
          ox = 0,
          oy = 0,
          h2 = 0;
        for (let b = -1; b <= 1; b++)
          for (let c = -1; c <= 1; c++) {
            const ii = ci + c,
              jj = cj + b,
              wi = ((ii % gx) + gx) % gx;
            const px = (ii + hash(wi, jj, sd)) * cwm,
              py = (jj + hash(wi, jj, sd + 1)) * ch,
              dx = (x - px) / cwm,
              dy = (y - py) / ch,
              dd = Math.sqrt(dx * dx + dy * dy);
            if (dd < d1) {
              d2 = d1;
              d1 = dd;
              h1 = hash(wi, jj, sd + 2);
              h2 = hash(wi, jj, sd + 3);
              ox = dx;
              oy = dy;
            } else if (dd < d2) d2 = dd;
          }
        crack = 1 - sstep(0.0, 0.45, d2 - d1);
        const groove =
          (1 - sstep(0.0, 0.25, Math.abs(cn(th + 0.12 * cn(th, s, 6, 4, sd), s, k2, 5, sd + 9)))) *
          sstep(-0.3, 0.3, cn(th, s, 8, 6, sd + 10));
        chip = h1 - 0.5;
        const vv = lerp(VF[i], 0.45, full);
        inner =
          -deep * (0.4 + 0.6 * vv) +
          deep *
            (0.35 * chip + 0.35 * (h2 - 0.5) * ox + 0.25 * (h1 - 0.5) * oy - 0.25 * crack - 0.4 * groove) *
            (0.4 + 0.6 * vv) +
          deep * 0.45 * full;
        crack = Math.max(crack * 0.6, groove);
      }
      const e = Math.max(0, -d),
        lk = LK[i];
      const outer = o.seam
        ? K.k * (0.002 * Math.max(0, 1 - e / 0.05) ** 1.5 + 0.008 * lk)
        : K.k * (0.002 + 0.008 * lk) * Math.max(0, 1 - e / 0.05) ** 1.5;
      st.H[i] += lerp(outer, inner, inside);
      st.CR[i] = Math.max(st.CR[i], sat(0.5 + d / RAMP));
      st.DK[i] = Math.max(st.DK[i], inside * sat(0.05 + 0.3 * VF[i] * (1 - full) + 0.5 * crack));
      st.TN0[i] = lerp(0.1 * Math.exp(-e / 0.02), 0.6 * chip + 0.3, inside);
      st.NR[i] = Math.max(st.NR[i], 1 - sstep(0.0, 0.07, e));
      if (d > -0.02) st.KEEP[i] = Math.max(st.KEEP[i], inside > 0.5 ? 0.8 : 0.6);
    }
  }
}

export function buttress(st, K, n, face, avoid, reachK = 1, y0 = 0.2) {
  const R = st.R,
    L = [];
  for (let i = 0; i < n; i++) {
    const a = face + (i / n) * TAU + (i ? R.r(-0.3, 0.3) : 0);
    L.push({ a, w: R.r(0.3, 0.4), h: R.r(0.16, 0.22) * K.m, k: i ? R.r(0.8, 1.15) : 1.15, tw: R.g() * 0.25 });
  }
  const reach = st.r0 * reachK * K.roots * K.k;
  for (let j = 0; j < st.nr; j++) {
    if (st.FR[j * 13 + 1] > 2) break;
    for (let k = 0; k < st.nu; k++) {
      const i = j * st.nu + k,
        th = st.TH[k],
        y = Math.max(-0.05, st.Y[i]);
      let b = 0,
        c = 0;
      for (const l of L) {
        const da = Math.abs(angd(th, l.a + l.tw * y)) / (l.w * (1 + 0.6 * Math.exp(-Math.max(0, y) / 0.25)));
        if (da > 2.2) continue;
        const pr = Math.pow(Math.max(0, 1 - da / 2), 1.3);
        b = Math.max(b, l.k * pr * Math.exp(-Math.max(0, y - y0 * K.m) / l.h));
        c = Math.max(c, pr);
      }
      const av = avoid ? avoid(th) : 1,
        hollow = (1 - c) * Math.exp(-Math.max(0, y) / 0.4);
      st.B[i] += reach * b * av - st.r0 * 0.08 * K.k * hollow;
      st.OC[i] *= 1 - 0.3 * hollow;
    }
  }
}

export function knob(st, K, s, th, size, o = {}) {
  const R = st.R,
    sd = R() * 50,
    hgt = size * (o.h ?? 0.65) * K.k,
    elong = R.r(1.1, 1.25) * (o.flat ? 1.5 : 1);
  const lobes = [];
  for (let i = 0; i < 6; i++) {
    const a = R() * TAU,
      d = R.r(0.25, 0.65);
    lobes.push([Math.cos(a) * d, Math.sin(a) * d, R.r(0.3, 0.45), R.r(0.12, 0.25)]);
  }
  const cells = [];
  for (let i = 0; i < 32; i++) {
    const a = R() * TAU,
      d = Math.sqrt(R()) * 1.4;
    cells.push([Math.cos(a) * d, Math.sin(a) * d * 1.2, R.r(-1, 1)]);
  }
  st.each(s, th, size * elong * 2.2, size * elong * 2.6, size * 2.3, (i, e, x) => {
    const u = x / size,
      v = e / (size * elong * (e > 0 ? 1.15 : 0.95));
    const d = Math.hypot(u, v) * (1 + (o.flat ? 0.25 : 0.12) * vn(u * 1.5 + sd, v * 1.5, 3));
    if (d > 2.1) return;
    const dome = o.flat
      ? Math.pow(Math.max(0, 1 - d * d * 0.55), 1.3) * 0.8 + 0.2 * Math.exp(-d * d * 0.8)
      : Math.sqrt(Math.max(0, 1 - d * d * 0.9)) * 0.8 + 0.25 * Math.exp(-d * d * 0.9);
    let b = 0;
    for (const l of lobes) b += l[3] * Math.exp(-((u - l[0]) ** 2 + (v - l[1]) ** 2) / (l[2] * l[2]));
    st.B[i] += hgt * Math.max(0, dome * (o.flat ? 0.7 + 1.8 * b : 0.85 + b) - 0.03) * (1 - sstep(1.5, 2.1, d));
    const cu = u + 0.07 * vn(u * 5, v * 5, 5),
      cv = v * 1.2 + 0.07 * vn(v * 5, u * 5, 6);
    let d1 = 9,
      d2 = 9,
      ch = 0;
    for (const c of cells) {
      const dd = Math.hypot(cu - c[0], cv - c[1]);
      if (dd < d1) {
        d2 = d1;
        d1 = dd;
        ch = c[2];
      } else if (dd < d2) d2 = dd;
    }
    const blk = sstep(0.0, 0.14, d2 - d1);
    const edge = (0.7 + 0.35 * vn(u * 3 + sd, v * 2.5, 8) + 0.12 * vn(u * 10, v * 10, 9) - d) * size;
    const c = sstep(-0.004, 0.004, edge);
    if (c > 0) {
      st.H[i] = lerp(st.H[i], K.k * (0.012 * blk + 0.005 * ch - 0.01), c);
      st.DK[i] = lerp(st.DK[i], (1 - blk) * 0.6, c);
      st.TN0[i] = lerp(st.TN0[i], 0.35 * ch + 0.35, c);
    }
    st.CR[i] = Math.max(st.CR[i], sat(0.5 + edge / RAMP));
    st.NR[i] = Math.max(st.NR[i], 1 - sstep(1.0, 1.6, d));
    st.OC[i] = Math.min(st.OC[i], 1 - 0.25 * Math.exp(-((d - 1.15) ** 2) / 0.12) * (e < 0 ? 1 : 0.4));
    if (d < 1.4) st.KEEP[i] = 1;
  });
  return hgt;
}

export function sheet(M, st, K, s, th, len, h, o = {}) {
  const R = st.R,
    r = st.rAt(s),
    sg = o.sg ?? 1,
    sd = R() * 80;
  const hold = o.hold ?? 0.4,
    lift = (o.lift ?? 0.3) * K.k,
    roll = o.roll ?? 6,
    tw = o.tw ?? R.r(0.2, 0.35) * R.sg(),
    sag = (o.sag ?? 0.12) * len,
    slant = R.g() * 0.4;
  const res = o.res ?? 0.006,
    nu = clamp(Math.round(len / res), 20, 56),
    nv = clamp(Math.round(h / (res * 1.1)), 10, 24),
    W = nu + 1;
  const NP = 96,
    path = (rk) => {
      const X = [0],
        Y = [0];
      let x = 0,
        y = 0,
        an = 0;
      const dl = len / NP;
      for (let i = 0; i < NP; i++) {
        const t = i / NP,
          f = sat((t - hold) / (1 - hold));
        if (t > hold) an += (lift * 2.5 * Math.max(0, 1 - f * 1.25) + rk * (0.4 + 1.8 * f * f)) / ((1 - hold) * NP);
        x += Math.cos(an) * dl;
        y += Math.sin(an) * dl;
        X.push(x);
        Y.push(y);
      }
      return (t, k) => {
        const z = clamp(t, 0, 1) * NP,
          i = Math.min(NP - 1, z | 0),
          A = k ? Y : X;
        return lerp(A[i], A[i + 1], z - i);
      };
    };
  const pa = path(roll * (1 - tw)),
    pb = path(roll * (1 + tw));
  const P = new Float32Array(W * (nv + 1) * 6),
    q = [0, 0, 0, 0, 0, 0],
    tg = R.i(3, 4),
    ph = R() * 3;
  const G = [];
  for (let i = 0; i <= 16; i++) {
    const tt = th + (sg * (i / 16) * len) / r;
    G.push(st.base(s, tt) + Math.max(0, st.at(st.H, s, tt)));
  }
  for (let it = 0; it < 3; it++) for (let i = 1; i < 16; i++) G[i] = (G[i - 1] + 2 * G[i] + G[i + 1]) / 4;
  const gAt = (x) => {
    const z = clamp(x / len, 0, 1) * 16,
      i = Math.min(15, z | 0);
    return lerp(G[i], G[i + 1], z - i);
  };
  const lens = [];
  for (let j = 0; j <= nv; j++) {
    const v = j / nv,
      en = Math.abs(v - 0.5) * 2,
      z = v * tg + ph,
      fz = z - Math.floor(z);
    lens.push(
      clamp(
        0.98 -
          0.14 * hash(Math.floor(z), sd | 0, 3) -
          0.12 * (1 - Math.sin(fz * PI)) -
          0.06 * Math.abs(vn(v * 17, sd, 3)) -
          0.18 * en ** 2.5,
        0.62,
        1,
      ),
    );
  }
  const notch = [R.r(0.3, 0.7), R.r(0.4, 0.8)];
  for (let j = 0; j <= nv; j++) {
    const v = j / nv,
      en = Math.abs(v - 0.5) * 2,
      L = lens[j];
    for (let i = 0; i <= nu; i++) {
      const t = (i / nu) * L,
        x = lerp(pa(t, 0), pb(t, 0), v) + slant * (v - 0.5) * h * t,
        y = lerp(pa(t, 1), pb(t, 1), v);
      const up = v > 0.5,
        es = sd + (up ? 7 : 0),
        nz = notch[up ? 1 : 0];
      const taper =
        (0.6 + 0.4 * sstep(0, 0.4, t)) *
        (1 - 0.4 * sstep(0.55, 1, t)) *
        (1 + 0.14 * vn(t * 6, es, 4) + 0.08 * vn(t * 18, es, 5) - 0.25 * Math.exp(-((t - nz) ** 2) / 0.002));
      const across = (v - 0.5) * h * taper - sag * t * t;
      const ss = clamp(s + across, st.s0, st.s1),
        tt = th + (sg * x) / r;
      const here = st.base(ss, tt) + Math.max(0, st.at(st.H, ss, tt));
      const g0 = lerp(here, Math.max(gAt(x), st.base(ss, tt) + 0.003), sstep(hold * 0.7, hold + 0.2, t));
      const cup = 0.005 * en * en * sstep(hold, 1, t);
      st.pt(ss, tt, g0 - 0.003 + 0.005 * sstep(0, 0.3, t) + y + cup, q);
      P.set(q, (j * W + i) * 6);
    }
  }
  const warm = R(),
    outer = [lerp(0.78, 0.72, warm), lerp(0.76, 0.69, warm), lerp(0.73, 0.65, warm)],
    inner = [lerp(0.68, 0.62, warm), lerp(0.56, 0.51, warm), lerp(0.46, 0.42, warm)];
  for (let side = 0; side < 2; side++) {
    const col = side ? inner : outer;
    const { v0, i0 } = M.patch(nu, nv, (u, v, i, j) => {
      const a = (j * W + i) * 6,
        id = M.add();
      M.pos(id, P[a], P[a + 1], P[a + 2]);
      for (let c = 0; c < 3; c++) M.N0[id * 3 + c] = P[a + 3 + c];
      const m = (0.94 + 0.08 * vn(u * 6 + sd, v * 4, 8)) * (side ? lerp(0.85, 1.05, u) : 1);
      M.col(id, col[0] * m, col[1] * m, col[2] * m);
      M.M[id] = 5;
      M.R[id] = 0.6;
      M.K[id] = 1;
      M.AO[id] = lerp(0.85, 1, sat(u * 2.5));
      M.UV[id * 2] = u * len + sd;
      M.UV[id * 2 + 1] = v * h + sd * 0.37;
      M.X[id * 4] = side;
      M.X[id * 4 + 1] = u * 0.85;
      M.X[id * 4 + 2] = v;
      M.G[id * 2] = u * len + sd;
      M.G[id * 2 + 1] = v * h;
      M.OC[id] = side ? lerp(0.88, 1, sat(u * 1.5)) : 1;
      M.LT[id] = 0.6;
    });
    M.face(v0, i0, side ? -1 : 1);
    if (side) for (let i = v0; i < M.n; i++) for (let c = 0; c < 3; c++) M.P[i * 3 + c] += M.N[i * 3 + c] * 0.0008;
  }
  const c0 = len * 0.6,
    ax = len * 0.3,
    ay = h * 0.5;
  st.each(s, th + (sg * c0) / r, ay * 1.3, ay * 1.3, ax * 1.3, (i, e, x) => {
    const d = Math.hypot(x / ax, e / ay) + 0.2 * vn(x * 20, e * 20, sd | 0);
    if (d < 1.2) {
      const m = 1 - sstep(0.5, 1.2, d);
      st.OC[i] = Math.min(st.OC[i], 1 - 0.2 * m);
      st.BARE[i] = Math.max(st.BARE[i], m * 0.7 * (1 - sat(st.CR[i] * 2 - 0.5)));
      st.KEEP[i] = Math.max(st.KEEP[i], 0.7);
    }
  });
}

export function lodge(st, K, s, th, w, h, sd) {
  const q = (sd * 13.7) % 50,
    thick = 0.012 * K.k * Math.min(1.5, K.snow);
  st.each(s, th, h * 1.6, h * 1.4, w * 2.6, (i, e, x0) => {
    const v = e / (e < 0 ? h * 1.25 : h);
    if (Math.abs(v) > 1.2) return;
    const x = x0 - w * 0.5 * vn(e * 4 + q, 3.3, 2);
    const along = Math.pow(Math.max(0, 1 - v * v), 0.7);
    const ww = w * (0.35 + 0.65 * along) * (1 + 0.45 * vn(e * 9 + q, x > 0 ? 1 : 9, 3));
    const env = along * Math.exp((-(x * x) / (ww * ww + 1e-6)) * 1.3);
    if (env < 0.02) return;
    const hol = sat(0.5 - st.H[i] / 0.03);
    const brk = 0.3 * vn(x * 16 + q, e * 9, 6) + 0.12 * vn(x * 40 + q, e * 28, 7);
    const m = sat(env * (1.2 + brk * 1.4) + (hol - 0.5) * 0.35 * env);
    if (m <= st.SN[i]) return;
    const c = sstep(0.15, 0.95, m);
    st.H[i] = lerp(
      st.H[i],
      Math.max(st.H[i] + 0.003, st.H[i] * 0.4) + thick * (0.7 + 0.4 * vn(x * 18 + q, e * 18, 8)),
      c * 0.8,
    );
    st.SN[i] = m;
    st.DK[i] *= 1 - c;
    st.TN0[i] *= 1 - c;
    st.OC[i] = lerp(st.OC[i], 1, c * 0.6);
    if (m > 0.3) st.KEEP[i] = 1;
  });
  return 1;
}

export function dust(st, K, s, th, w, h, sd) {
  const q = (sd * 13.7) % 50;
  st.each(s, th, h * 1.4, h * 1.2, w * 2.2, (i, e, x0) => {
    const v = e / (e < 0 ? h * 1.2 : h);
    if (Math.abs(v) > 1.1) return;
    const x = x0 - w * 0.4 * vn(e * 4 + q, 3.3, 2);
    const env = Math.pow(Math.max(0, 1 - v * v), 0.6) * Math.exp((-(x * x) / (w * w)) * 1.2);
    if (env < 0.05) return;
    const hol = sat(st.DK[i] * 1.5) * sat((st.CR[i] - 0.5) * 4);
    const rag = 0.35 * vn(x * 45 + q, e * 12, 6) + 0.2 * vn(x * 90 + q, e * 45, 7);
    const m = Math.min(0.6, sat((env - 0.5) * 0.6 + (hol - 0.55) * 1.2 + rag + 0.1) * sstep(0.1, 0.5, env));
    if (m <= 0.05) return;
    const c = sstep(0.2, 0.8, m);
    st.H[i] += 0.003 * K.k * c;
    st.SN[i] = m;
    st.OC[i] = lerp(st.OC[i], 1, c * 0.6);
  });
  return 1;
}
