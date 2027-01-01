import { TAU, clamp, sat, lerp, sstep } from './bole-util.js';

function fracture(R, y0, y1, step, amp) {
  const ys = [y0 - 1],
    xs = [0];
  let y = y0 - 0.6,
    x = 0;
  while (y < y1 + 0.6) {
    ys.push(y);
    xs.push(x);
    y += step * R.r(0.4, 1.6);
    x = clamp(x * 0.6 + R.g() * amp, -amp * 1.8, amp * 1.8);
  }
  ys.push(y + 1);
  xs.push(x);
  const n = Math.ceil((y1 - y0 + 1.2) / 0.004),
    T = new Float32Array(n);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const yy = y0 - 0.6 + i * 0.004;
    while (k < ys.length - 2 && ys[k + 1] < yy) k++;
    T[i] = lerp(xs[k], xs[k + 1], sat((yy - ys[k]) / (ys[k + 1] - ys[k])));
  }
  return (yy) => T[clamp(((yy - y0 + 0.6) / 0.004) | 0, 0, n - 1)];
}

export function layout(S) {
  const { R, N, cfg, C } = S;
  const H = cfg.crustH,
    K = Math.max(5, Math.round(C / cfg.plateW)),
    cw = C / K,
    L = cw * cfg.aspect;
  S.cw = cw;
  S.L = L;
  S.K = K;
  const flank = cfg.flankAt ?? R() * TAU;
  const cover = (x, y) => {
    const th = (x / C) * TAU,
      big = S.nz(N, x, y, C / 3, 1.3, 11) - 0.5,
      mid = S.nz(N, x, y, cw * 2.5, 0.7, 31) - 0.5;
    return 1 - (y - cfg.ground) / Math.max(0.15, H * (1 + 0.9 * big + 0.5 * mid + cfg.flank * Math.cos(th - flank)));
  };
  S.cover = cover;
  const yTop = (S.crustTop = Math.min(S.top - cfg.fadeLen - 0.1, cfg.ground + H * cfg.reach));
  const ws = Array.from({ length: K }, () => R.r(0.5, 1.8)),
    tot = ws.reduce((a, b) => a + b);
  const base = [];
  let acc = R() * 0.5;
  for (let k = 0; k < K; k++) {
    base.push((acc / tot) * C);
    acc += ws[k];
  }
  const fr = [],
    fr2 = [],
    tops = [],
    wid = [],
    gaps = [];
  const lean0 = fracture(R, cfg.y0, yTop, 0.5, cw * 0.3);
  const steps = [];
  for (let y = cfg.y0 + R.r(0.1, 0.3); y < yTop + 0.5; y += L * R.r(1.0, 2.2))
    steps.push([y, (steps.length % 2 ? -1 : 1) * cw * R.r(0.2, 0.4)]);
  const nL = Math.ceil((yTop - cfg.y0 + 1.5) / 0.004),
    LT = new Float32Array(nL);
  for (let i = 0; i < nL; i++) {
    const y = cfg.y0 - 0.6 + i * 0.004;
    let o = 0;
    for (const [sy, sx] of steps) o += sx * sstep(sy - 0.09, sy + 0.09, y);
    LT[i] = o + lean0(y);
  }
  const lean = (y) => LT[clamp(((y - cfg.y0 + 0.6) / 0.004) | 0, 0, nL - 1)];
  for (let k = 0; k < K; k++) {
    const a = (Math.min(ws[k], ws[(k + K - 1) % K]) / tot) * C;
    fr.push(fracture(R, cfg.y0, yTop, L * 0.45, a * 0.38));
    fr2.push(fracture(R, cfg.y0, yTop, 0.03, cw * 0.07));
    const r = k % 4 === 1 && cfg.bold ? 0.8 : R();
    tops.push(
      cfg.ground +
        H *
          (0.8 + (cfg.reach - 0.9) * r * r * (k % 2 ? 0.55 : 1.15)) *
          (1 + cfg.flank * Math.cos((base[k] / C) * TAU - flank)),
    );
    wid.push(k % 4 === 1 && cfg.bold ? 1.3 + 0.4 * cfg.bold : R.r(0.6, 1.3));
    gaps.push(fracture(R, cfg.y0, yTop, 0.08, 0.6));
  }
  const wk = (k) => ((k % K) + K) % K;
  const seam = (S.seam = (k, y) => {
    const kk = wk(k);
    return base[kk] + Math.floor(k / K) * C + lean(y) + fr[kk](y) + fr2[kk](y);
  });
  S.open = (k, y) => {
    const kk = wk(k),
      tp = Math.min(tops[kk], yTop - 0.05);
    const e = sat((tp - y) / (0.35 + H * 0.6));
    const o = e * e * (3 - 2 * e);
    return (
      o *
      clamp(wid[kk] * (0.85 + gaps[kk](y) * (1.0 + 3.5 * (1 - o * o)) - 0.4 * (1 - o)), 0, 1.4 + 0.4 * (cfg.bold || 0))
    );
  };
  const plates = (S.plates = []);
  for (let k = 0; k < K; k++) {
    let y = cfg.y0 - R() * L * 0.6;
    const lim = cfg.slabMin + R.r(-0.4, 0.3);
    while (y < yTop) {
      const r = R(),
        len = L * (0.55 + 1.3 * r * r);
      const yb = y + len,
        ym = (y + yb) / 2,
        xm = (seam(k, ym) + seam(k + 1, ym)) / 2,
        cv = cover(xm, ym);
      if (cv > lim) {
        const p = {
          k,
          ya: y,
          yb,
          xm,
          ym,
          cv,
          lift: R.r(0.75, 1.2),
          tilt: R.r(-1, 1),
          tiltY: R.r(-1, 1),
          tone: R(),
          white: sat(0.7 - (cv - lim + (R() - 0.5) * 0.5) * 2.4),
          proud: R() < cfg.proud ? R.r(0.6, 1.4) * (1 + 0.3 * (cfg.bold || 0)) : 0,
          side: R() < 0.5 ? -1 : 1,
          gl: R.r(0.3, 1.8),
          gr: R.r(0.3, 1.8),
          seed: R() * 100,
          endA: R.r(0.1, 0.8),
          endB: R.r(0.1, 0.8),
          ptA: R.r(-0.8, 0.8),
          ptB: R.r(-0.8, 0.8),
          split: R() < 0.25 ? R.r(-0.4, 0.4) : 9,
          layers: R.i(1, 2),
          grain: R() < 0.5 ? 0.3 : 1,
        };
        if (cover(xm, yb + L * 0.4) <= lim) {
          p.endB = 0.1;
          p.tip = 1;
        }
        plates.push(p);
      } else if (cv < lim - 0.4) break;
      y = yb;
    }
  }
  return plates;
}

export function plateSpan(S, p, y, o) {
  const cfg = S.cfg,
    len = p.yb - p.ya,
    t = sat((y - p.ya) / len);
  const g = cfg.fissW * 0.5 * (0.6 + 0.6 * sat(p.cv));
  let xl = S.seam(p.k, y) + g * p.gl,
    xr = S.seam(p.k + 1, y) - g * p.gr;
  if (xr - xl < 0.006) {
    const m = (xl + xr) / 2;
    xl = m - 0.003;
    xr = m + 0.003;
  }
  const ea = Math.min(0.45, (S.cw * 1.3) / len),
    eb = Math.min(p.tip ? 0.7 : 0.45, (S.cw * (p.tip ? 2.6 : 1.3)) / len);
  const gy = Math.min(0.12, (cfg.fissW * 0.4) / len);
  let f = 1,
    c = 0;
  if (t < ea + gy) {
    const s = sat((t - gy) / ea);
    f = lerp(p.endA * 0.85, 1, s);
    c = p.ptA * (1 - f);
  }
  if (1 - t < eb + gy) {
    const s = sat((1 - t - gy) / eb),
      f2 = lerp(p.endB * 0.85, 1, s);
    if (f2 < f) {
      f = f2;
      c = p.ptB * (1 - s);
    }
  }
  const hw = (xr - xl) / 2,
    m = (xl + xr) / 2 + c * hw;
  o[0] = m - Math.max(0.002, hw * f);
  o[1] = m + Math.max(0.002, hw * f);
  return o;
}

export function plateTop(S, p, u, t) {
  const D = S.cfg.depth,
    N2 = S.N2,
    len = p.yb - p.ya;
  let h = D * p.lift * (1 + 0.3 * p.tilt * u + 0.35 * p.tiltY * (t - 0.5) * 2) * (1 - 0.1 * u * u);
  if (p.proud) h += D * p.proud * sat(0.5 + 0.5 * u * p.side);
  const g = N2.pl(u * 1.3 + p.seed, (t * len) / 0.07 + p.seed, 4096);
  const lay = g * (p.layers + 1.5),
    fl = Math.floor(lay);
  h -= (D * 0.3 * (fl + sstep(0.75, 1, lay - fl))) / (p.layers + 1.5);
  h += D * 0.18 * (p.grain || 1) * (N2.pl(u * 2 + p.seed * 3, (t * len) / 0.04, 4096) - 0.5);
  if (p.split < 2) {
    const d = Math.abs(u - p.split - 0.3 * (t - 0.5));
    h -= D * 0.45 * (1 - sstep(0.05, 0.3, d)) * sstep(0.1, 0.4, t);
  }
  if (p.tip) h *= lerp(1, 0.5, t);
  return Math.max(D * 0.4, h) * (0.65 + 0.35 * sat(p.cv + 0.3));
}

export function carve(S) {
  const { cfg, nu, ys, du, C, N2, K } = S,
    D = cfg.depth;
  const jEnd = S.row(S.crustTop),
    sp = new Float32Array(K + 3),
    op = new Float32Array(K + 3);
  S.bed = new Float32Array(S.n);
  const o = [0, 0];
  S.plates = S.plates.filter(
    (p) => p.yb > cfg.y0 + 0.03 && S.samp(S.burlF, p.xm, p.ym) < 0.2 && S.samp(S.knotF, p.xm, p.ym) < 0.6,
  );
  for (const p of S.plates) {
    const j0 = S.row(p.ya - 0.005),
      j1 = Math.min(S.nv - 1, S.row(p.yb) + 1);
    for (let j = j0; j <= j1; j++) {
      const y = ys[j],
        t = sat((y - p.ya) / (p.yb - p.ya));
      const xl = S.seam(p.k, y),
        xr = S.seam(p.k + 1, y);
      plateSpan(S, p, y, o);
      const m = (o[0] + o[1]) / 2,
        hw = (o[1] - o[0]) / 2,
        ext = cfg.fissW * 0.7 + du;
      const L0 = (p.tip ? lerp(xl, o[0], t) : xl) - ext,
        R0 = (p.tip ? lerp(xr, o[1], t) : xr) + ext;
      for (let i = Math.floor(L0 / du); i <= Math.ceil(R0 / du); i++) {
        const x = i * du,
          q = j * nu + (((i % nu) + nu) % nu),
          u = (x - m) / hw;
        S.bed[q] = Math.max(S.bed[q], sat(Math.min(x - L0, R0 - x) / ext + 0.3));
        if (Math.abs(u) <= 1 && y >= p.ya && y <= p.yb) S.occ[q] = Math.max(S.occ[q], plateTop(S, p, u, t) - D * 0.4);
      }
    }
  }
  for (let j = 0; j <= jEnd; j++) {
    const y = ys[j];
    for (let k = -1; k <= K + 1; k++) {
      sp[k + 1] = S.seam(k, y);
      op[k + 1] = S.open(k, y);
    }
    for (let i = 0; i < nu; i++) {
      const q = j * nu + i;
      let x = i * du;
      x -= C * Math.floor((x - sp[1]) / C);
      let k = 1;
      while (k < K && sp[k + 1] < x) k++;
      let cut = 0,
        rim = 0;
      for (let s = k - 1; s <= k + 2; s++) {
        const o2 = op[s];
        if (o2 <= 0.01) continue;
        const sx = x - sp[s],
          d = Math.abs(sx),
          fw = cfg.fissW * 0.75 * o2;
        if (d > fw * 2.5 + du * 2) continue;
        const wall = fw * (sx > 0 === (s % 2 === 0) ? 0.8 : 1.7) + du;
        cut = Math.max(cut, sat(1 - d / wall) * Math.min(1.2, o2 * 1.5));
        rim = Math.max(
          rim,
          (1 - sstep(wall * 0.7, wall * 1.1 + du * 0.5, d + (N2.n(x * 30, y * 12) - 0.5) * fw)) * Math.min(1, o2 * 3),
        );
      }
      const cv = S.cover(x, y),
        foot = sstep(0.6, 0.72, cv + (N2.n(x * 20, y * 8) - 0.5) * 0.3);
      const bed = Math.max(S.bed[q], foot);
      S.bed[q] = bed;
      const rough = N2.n(x / 0.025, y / 0.07) - 0.5;
      S.h[q] += Math.min(-D * 1.0 * cut, -D * (0.6 - rough * 0.35) * bed) * (1 - 0.8 * S.burlF[q]);
      S.dark[q] = Math.max(
        S.dark[q],
        Math.max(Math.min(1, cut * 1.5), rim, sstep(0.25, 0.6, bed)) * (S.burlF[q] > 0.5 ? 0 : 1),
      );
    }
  }
}
