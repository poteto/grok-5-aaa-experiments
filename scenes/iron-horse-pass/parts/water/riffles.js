import { G, clamp, sat, ss, mix, blur, smooth1, vnoise, rng } from './util.js';
export const RIFFLE = { amt: 1.05, gap: 58, len: 27, wave: 1, streak: 1.2, at: -22 };
export function layRiffles(E, L, opt = {}) {
  const K = { ...RIFFLE, ...opt };
  const { C, seed, h, wet, bu, bv, Us, white, trail, heapB, carry } = E,
    { axis, loS, hiS, obs, back, train, stir, quiet, tongue, poolR, UmS } = L;
  const { NX, NZ, dx, level } = C,
    N = NX * NZ,
    cells = (m) => Math.max(1, Math.round(m / dx));
  const rj = (j) => clamp(Math.round(j), 0, NZ - 1),
    idx = (i, j) => rj(j) * NX + clamp(Math.round(i), 0, NX - 1);
  const span = (j) => Math.max((hiS[j] - loS[j]) * dx, 2);
  const R = rng(seed + 2207),
    src = new Float32Array(N),
    zone = new Float64Array(NZ),
    out = [];
  const pull = new Float64Array(NZ);
  for (const o of obs) if (o.expo > 0.5) pull[o.j] += o.r;
  const pullS = smooth1(pull, cells(6)),
    widL = smooth1(
      Float64Array.from(loS, (v, j) => span(j)),
      cells(40),
    );
  const merit = (j) => 2 * (1 - span(j) / widL[j]) + 1.5 * pullS[j] + 0.3 * UmS[j];
  const settle = (s) => {
    let b = rj((s + C.mid) / dx),
      bs = -1e9;
    for (let d = -9; d <= 9; d += 1.5) {
      const j = rj((s + d + C.mid) / dx),
        v = merit(j) - 0.012 * Math.abs(d);
      if (v > bs) {
        bs = v;
        b = j;
      }
    }
    return b * dx - C.mid;
  };
  const s0 = 18 - C.mid,
    s1 = NZ * dx - C.mid - 30,
    sites = [settle(K.at)];
  for (const dir of [-1, 1])
    for (let s = sites[0]; ;) {
      s = settle(s + dir * K.gap * (0.75 + 0.5 * R()));
      if (s < s0 || s > s1) break;
      sites.push(s);
    }
  sites.sort((a, b) => a - b);
  const put = (k, c, hp = 0, bk = 0) => {
    if (!wet[k] || c <= 0.02) return;
    if (c > src[k]) src[k] = Math.min(c, 1);
    if (hp > heapB[k]) heapB[k] = hp;
    if (bk > back[k]) back[k] = bk;
  };
  const roller = (i0, j0, hw, hl, amp, skew, ph, hp = 0.5) => {
    const ni = cells(hw * 2.2),
      na = cells(hl * 3 + Math.abs(skew) * hw * 2);
    for (let j = rj(j0 - na); j <= rj(j0 + na); j++)
      for (let i = Math.max(1, Math.floor(i0 - ni)); i <= Math.min(NX - 2, i0 + ni); i++) {
        const k = j * NX + i;
        if (!wet[k]) continue;
        const b = (i - i0) * dx,
          e = b / hw,
          a = (j - j0) * dx - skew * b - 0.35 * e * e * hl;
        const fing = 0.5 + 1.0 * vnoise(b / 1.1 + ph, 3.1, seed + 2211);
        const g = Math.exp(-e * e * e * e * 1.2 - (a < 0 ? (a / (0.5 * hl)) ** 2 : (a / (hl * fing)) ** 2));
        if (g > 0.06)
          put(
            k,
            amp * g * (0.65 + 0.7 * vnoise(b / 1.3 + ph, a / 1.0, seed + 2212)),
            hp * g,
            sat(g * 1.4) * (a < hl * 0.5 ? 1 : 0.4),
          );
      }
  };
  const streak = (i, j0, len, hw, amp, lean, ph) => {
    for (let d = 0; d < len; d += dx) {
      const j = rj(j0 + d / dx),
        k0 = idx(i, j),
        f = d / len;
      if (j >= NZ - 2) break;
      if (wet[k0]) i += clamp(bu[k0] / Math.max(bv[k0], 0.8), -0.4, 0.4);
      else i += i < axis[j] ? 0.5 : -0.5;
      i += lean * (1 - f) + 0.5 * (vnoise(ph, d / 5, seed + 2213) - 0.5);
      const w = hw * (1 + 0.5 * f),
        brk = mix(1, 0.1 + 1.2 * ss(0.4, 0.65, vnoise(ph + 5, d / 2.6, seed + 2214)), ss(0.05, 0.45, f));
      const A = amp * Math.pow(1 - f, 0.9) * brk,
        n = cells(w * 2);
      for (let q = Math.max(1, Math.floor(i - n)); q <= Math.min(NX - 2, i + n); q++) {
        const k = j * NX + q;
        if (!wet[k]) continue;
        const e = ((q - i) * dx) / w,
          v = sat(A * Math.exp(-e * e * 1.2));
        if (v > src[k]) src[k] = v;
        if (v * 1.3 > trail[k]) trail[k] = Math.min(1, v * 1.3);
      }
    }
  };
  sites.forEach((s, n) => {
    const j0 = rj((s + C.mid) / dx);
    if (poolR[j0] > 0.1) return;
    const w20 = cells(20),
      grade = (level[rj(j0 - w20)] - level[rj(j0 + w20)]) / 40;
    const near = Math.exp(-(((s - K.at) / 40) ** 2));
    const str = K.amt * clamp((0.75 + 0.3 * R()) * (0.85 + 0.3 * ss(0.01, 0.03, grade)) + 0.1 * near, 0, 1.2);
    const W = span(j0),
      len = K.len * (0.75 + 0.5 * R()) * (0.9 + 0.3 * near),
      ph = R() * 80;
    const U = clamp(1.6 * Us[idx(axis[j0], j0)] + 0.4, 2.2, 3.2),
      lam = clamp((2 * Math.PI * U * U) / G, 3.4, 5.5);
    const skew = (n % 2 ? 1 : -1) * (0.15 + 0.35 * R()),
      tw = clamp(0.2 * W, 2.2, 4.2),
      vee = 4 + 3 * R();
    out.push({ s: Math.round(s), str: +str.toFixed(2), len: Math.round(len) });
    for (let j = rj(j0 - 14 / dx); j <= rj(j0 + (len + 22) / dx); j++) {
      const d = (j - j0) * dx;
      zone[j] = Math.max(zone[j], (d < 0 ? ss(-12, -2, d) : ss(len + 20, len * 0.7, d)) * Math.min(1, str));
    }
    const sill = (b) => skew * b + vee * Math.max(0, 1 - Math.abs(b) / (1.6 * tw));
    for (let b = -W / 2 + 1 + R(); b < W / 2 - 1;) {
      const hw = 1.0 + 1.4 * R() * R(),
        inT = Math.abs(b) < tw * 0.6;
      const j = j0 + (sill(b) + (R() - 0.5) * 2) / dx,
        i = axis[rj(j)] + b / dx;
      const lean = skew + (Math.abs(b) < 1.6 * tw ? (-Math.sign(b) * vee) / (1.6 * tw) : 0);
      if (wet[idx(i, j)] && !inT && R() < 0.85) {
        const a = str * (0.7 + 0.4 * R());
        roller(i, j, hw, 1.0 + 0.9 * R(), a, clamp(lean, -0.9, 0.9) * 0.8 + (R() - 0.5) * 0.3, R() * 60, 0.5);
        if (R() < 0.4)
          streak(i, j + 1.5 / dx, (6 + 10 * R()) * K.streak, 0.5 + 0.35 * R(), 0.55 * a, (R() - 0.5) * 0.25, R() * 60);
      }
      b += hw * (1.6 + 1.4 * R());
    }
    const nw = Math.max(3, Math.round(len / lam));
    for (let m = 0; m <= nw; m++) {
      const fall = Math.pow(0.8, m),
        jc = j0 + (vee + m * lam * (1 + 0.06 * m)) / dx,
        off = (R() - 0.5) * 1.6,
        hw = tw * (1.05 - (0.3 * m) / nw);
      const ic = axis[rj(jc)] + off / dx,
        breaks = m < 2 || R() < 0.9 - 0.15 * m;
      if (breaks)
        roller(
          ic,
          jc,
          hw * (0.6 + 0.4 * R()),
          0.9 + 0.5 * R(),
          str * (0.4 + 0.65 * fall),
          skew * 0.5 + (R() - 0.5) * 0.4,
          R() * 60,
          0.45 * fall,
        );
      const amp = Math.min(0.3, 0.06 * lam) * fall * K.wave * Math.min(str, 1.1);
      for (let j = rj(jc - lam / dx); j <= rj(jc + lam / dx); j++)
        for (let i = Math.max(1, Math.floor(ic - (2.5 * hw) / dx)); i <= Math.min(NX - 2, ic + (2.5 * hw) / dx); i++) {
          const k = j * NX + i;
          if (!wet[k]) continue;
          const b = (i - ic) * dx,
            a = (j - jc) * dx - skew * 0.5 * b - 0.5 * (b / hw) ** 2;
          if (Math.abs(a) < lam)
            train[k] +=
              amp *
              Math.exp(-((b / hw) ** 2)) *
              Math.cos((Math.PI * a) / lam) *
              Math.cos((0.5 * Math.PI * a) / lam) ** 2;
        }
    }
    const ns = Math.round((W * len) / 34);
    for (let m = 0; m < ns; m++) {
      const f = R() ** 1.5,
        b = (R() - 0.5) * W * 0.85,
        j = j0 + (sill(b) + 3 + f * len) / dx,
        i = axis[rj(j)] + b / dx;
      if (!wet[idx(i, j)] || Math.abs(b) < tw * 0.7) continue;
      const hw = 0.8 + 1.0 * R() * R(),
        a = str * (0.8 - 0.4 * f) * (0.7 + 0.4 * R());
      roller(i, j, hw, 0.8 + 0.7 * R(), a, (R() - 0.5) * 0.8, R() * 60, 0.3);
      if (R() < 0.25) streak(i, j + 1 / dx, (5 + 8 * R()) * K.streak, 0.5, 0.5 * a, 0, R() * 60);
    }
    {
      const sg = R() < 0.5 ? -1 : 1,
        j = j0 + (vee + len * 0.4) / dx;
      streak(axis[rj(j)] + (sg * tw * 0.7) / dx, j, (14 + 12 * R()) * K.streak, 0.9, 0.45 * str, sg * 0.08, ph);
    }
  });
  for (const o of obs) {
    const z = zone[o.j];
    if (z < 0.3 || o.expo < 0.5) continue;
    const a = K.amt * z * (0.6 + 0.4 * ss(0.6, 1.8, o.r));
    roller(o.i + (o.side * 0.3 * o.r) / dx, o.j - (o.r + 0.5) / dx, o.r * 1.1 + 0.4, 1.0, a, 0, o.i, 0.6);
    streak(o.i + (o.side * o.r) / dx, o.j, (6 + 4 * o.r) * K.streak, 0.7 + 0.3 * o.r, 0.85 * a, -o.side * 0.12, o.j);
    streak(o.i - (o.side * o.r) / dx, o.j + 1 / dx, (5 + 3 * o.r) * K.streak, 0.6, 0.6 * a, o.side * 0.1, o.j + 9);
  }
  const comb = carry(src, 0.6, 0.9, 0.08, 1, 43, 2.5),
    soft = blur(Float32Array.from(src), NX, NZ, 1, 1, wet, 1);
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      if (!wet[k]) continue;
      const z = zone[j],
        c = Math.max(0.6 * src[k] + 0.4 * soft[k], 0.6 * comb[k]) * (0.5 + 0.5 * ss(0.05, 0.35, h[k]));
      if (c > white[k]) white[k] = c;
      if (c > trail[k]) trail[k] = c;
      if (z > 0) {
        stir[k] = Math.max(stir[k], z * (0.5 + 0.5 * tongue[k]));
        quiet[k] *= 1 - 0.9 * z;
      }
    }
  C.riffleSites = out;
  return zone;
}
