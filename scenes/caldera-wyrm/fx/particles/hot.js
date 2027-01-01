import { clamp, mix, sstep, makeRng, makeNoise } from './rand.js';

export const HOT_STRIDE = 16;
export const G = 9.81;

function fitLaunch(H, tau) {
  const w = G * tau,
    y = H / (w * tau);
  let x = Math.sqrt(2 * y) + (2 / 3) * y;
  for (let i = 0; i < 2; i++) x -= ((x - Math.log(1 + x) - y) * (1 + x)) / x;
  return x * w;
}

const sampler = (tab, HZ, NI) => (t) => {
  const x = clamp((t + 1) * HZ, 0, NI - 1.001),
    i = x | 0;
  return clamp(mix(tab[i], tab[i + 1], x - i), 0.6, 1.4);
};

export function buildHot(W, seed, duration, cfg, dustBursts = [], phys = null, cams = []) {
  const R = makeRng(seed * 31 + 7),
    N = makeNoise(seed + 101);
  const vent = W.vent,
    vr = clamp(W.ventRadius || 24, 8, 60);
  const wl = Math.hypot(W.wind?.[0] ?? 0.8, W.wind?.[1] ?? 0.6) || 1;
  const wx = (W.wind?.[0] ?? 0.8) / wl,
    wz = (W.wind?.[1] ?? 0.6) / wl;
  const GN = 64,
    GS = 512,
    grid = new Float32Array(GN * GN);
  for (let j = 0; j < GN; j++)
    for (let i = 0; i < GN; i++)
      grid[j * GN + i] = W.height(vent[0] + ((i + 0.5) / GN - 0.5) * GS, vent[2] + ((j + 0.5) / GN - 0.5) * GS);
  const ground = (x, z) => {
    const i = clamp(Math.floor(((x - vent[0]) / GS + 0.5) * GN), 0, GN - 1),
      j = clamp(Math.floor(((z - vent[2]) / GS + 0.5) * GN), 0, GN - 1);
    return grid[j * GN + i];
  };
  const base = Math.min(Math.max(vent[1], W.height(vent[0], vent[2]) - 4), W.height(vent[0], vent[2]) + 6);
  let rim;
  if (Number.isFinite(W.ventRim)) rim = W.ventRim - base;
  else {
    const hs = [];
    for (let k = 0; k < 16; k++) {
      let m = -1e9;
      for (let r = 20; r <= 90; r += 10)
        m = Math.max(m, W.height(vent[0] + Math.cos(k * 0.3927) * r, vent[2] + Math.sin(k * 0.3927) * r));
      hs.push(m - base);
    }
    rim = hs.sort((a, b) => a - b)[6];
  }
  rim = clamp(rim, 0, 50);
  const T0 = -10,
    T1 = duration;
  let cap = 1 << 17,
    n = 0,
    D = new Float32Array(cap * HOT_STRIDE);
  const push = (x, y, z, b, vx, vy, vz, life, tau, size, temp, cool, turb, sd, gain, wind) => {
    if (b + life < -0.1 || b > T1) return;
    if (n === cap) {
      cap *= 2;
      const c = new Float32Array(cap * HOT_STRIDE);
      c.set(D);
      D = c;
    }
    const o = n++ * HOT_STRIDE;
    D[o] = x;
    D[o + 1] = y;
    D[o + 2] = z;
    D[o + 3] = b;
    D[o + 4] = vx;
    D[o + 5] = vy;
    D[o + 6] = vz;
    D[o + 7] = life;
    D[o + 8] = tau;
    D[o + 9] = size;
    D[o + 10] = temp;
    D[o + 11] = cool;
    D[o + 12] = turb;
    D[o + 13] = sd;
    D[o + 14] = gain;
    D[o + 15] = wind;
  };
  const fl = W.flow?.[Math.min(5, (W.flow?.length || 1) - 1)];
  let dx0 = fl ? fl[0] - vent[0] : 0,
    dz0 = fl ? fl[2] - vent[2] : 1;
  const dl0 = Math.hypot(dx0, dz0) || 1;
  dx0 /= dl0;
  dz0 /= dl0;
  const fx = -dz0,
    fz = dx0,
    sp = Math.min(vr * 0.8, 20),
    hk = (cfg.height ?? 0.88) * (1 + rim / 160),
    wk = cfg.width ?? 1.0;
  const jets = [
    [0.0, 0.6, 52, 6.8, 1.0],
    [0.6, 0.9, 36, 5.0, 0.8],
    [-0.55, 0.9, 30, 6.0, 0.7],
    [1.05, 0.6, 22, 4.5, 0.5],
    [0.15, 1.3, 16, 6.5, 0.5],
  ].map(([off, side, H, r0, w], k) => ({
    off,
    H: H * hk,
    r0: r0 * wk,
    w,
    k,
    x: vent[0] + (fx * off + dx0 * side) * sp + dx0 * (cfg.push ?? 6),
    z: vent[2] + (fz * off + dz0 * side) * sp + dz0 * (cfg.push ?? 6),
    bursts: [],
  }));
  const ph0 = R() * 6.283;
  const swell = (t) =>
    clamp(0.5 + 0.22 * Math.sin((t * 6.283) / 13.7 + ph0) + 0.45 * N(t / 3.7, 3.5) + 0.25 * N(t / 1.7, 9.5));
  const sN = (x, y) => clamp(N(x, y) * 1.8, -1.2, 1.2);
  const JZ = 8,
    JN = Math.ceil((duration + 24) * JZ),
    table = new Float32Array(jets.length * JN * 4);
  for (const j of jets) {
    for (let t = -14 + R() * 3; t < T1 + 4; t += R.range(2.8, 4.5)) {
      const m = clamp(0.4 + 0.3 * swell(t) + 0.8 * (R() - 0.35));
      j.bursts.push({ t, m, H: j.H * (1 + 0.3 * m), d: R.range(0.9, 1.5), dv: [R.gauss() * 0.12, R.gauss() * 0.12] });
    }
    for (let i = 0; i < JN; i++) {
      const t = i / JZ - 16,
        k = j.k * 31.7;
      let s = 0,
        lx = fx * j.off * (cfg.lean ?? 0.17),
        lz = fz * j.off * (cfg.lean ?? 0.17);
      for (const B of j.bursts) {
        const a = (t - B.t) / B.d,
          e = B.m * Math.exp(-a * a);
        s += e;
        lx += B.dv[0] * e;
        lz += B.dv[1] * e;
      }
      s = Math.min(s, 1.1);
      const low = j.k ? 0.25 * sN(t / 7, k + 11) : 0.06 * sN(t / 7, k + 11);
      table.set(
        [
          j.H * ((j.k ? 0.55 : 0.72) + (j.k ? 1.2 : 0.9) * (cfg.surge ?? 0.65) * s + low + 0.05 * sN(t / 1.2, k + 3)),
          lx + 0.05 * sN(t / 2.5, k + 5),
          lz + 0.05 * sN(t / 2.5, k + 7),
          s,
        ],
        (j.k * JN + i) * 4,
      );
    }
  }
  const at = (j, t) => {
    const i = (j.k * JN + clamp(Math.round((t + 16) * JZ), 0, JN - 1)) * 4;
    return [table[i], table[i + 1], table[i + 2], table[i + 3]];
  };
  function clot(x, z, b, H, ox, oz, size, heat, tau, keep = R.range(1.5, 2.0)) {
    const v = fitLaunch(clamp(H, 3, 128), tau),
      up = tau * Math.log(1 + v / (G * tau)),
      y = base - 2;
    let life = Math.min(8, up * keep);
    for (let a = up + 0.6; a < life; a += 0.5) {
      const e = tau * (1 - Math.exp(-a / tau));
      if (
        y - G * tau * a + (v + G * tau) * e < ground(x + ox * v * e, z + oz * v * e) - 1 ||
        y - G * tau * a + (v + G * tau) * e < y + 2
      ) {
        life = a;
        break;
      }
    }
    push(x, y, z, b, ox * v, v, oz * v, life, tau, size, heat, up, 0, R(), 1, 0.5);
  }
  const rate = cfg.spatter ?? 1.6;
  for (const j of jets) {
    for (let t = T0 + 2; t < T1; t += (0.16 / (j.w * rate + 1e-3)) * R.range(0.3, 1.7)) {
      const [H, lx, lz, s] = at(j, t);
      if (R() > 0.15 + 1.2 * s) continue;
      const a = R() * 6.283,
        c = R() ** 1.7,
        e = (0.03 + 0.11 * R() ** 1.5) * (0.9 + 0.3 * s),
        hh = H * (0.9 + 0.22 * R() ** 1.5),
        m = 4 + Math.floor(R() * 9);
      const r = j.r0 * R.range(0.0, 0.4),
        gap = R.range(0.02, 0.05),
        heat = R.range(0.58, 0.75),
        tau = mix(8, 16, c);
      for (let i = 0; i < m; i++) {
        const q = R();
        clot(
          j.x + Math.cos(a) * r,
          j.z + Math.sin(a) * r,
          t + (i + R()) * gap,
          hh * (1 - 0.012 * i + R.gauss() * 0.035),
          lx + Math.cos(a) * e + R.gauss() * 0.04,
          lz + Math.sin(a) * e + R.gauss() * 0.04,
          mix(0.28, 0.85, q ** 3 * (0.6 + 0.4 * c)) * (cfg.cs ?? 1),
          heat + R.gauss() * 0.07,
          tau,
          R.range(1.25, 1.65),
        );
      }
    }
  }
  const fine = cfg.fine ?? 1.5;
  for (const j of jets) {
    for (let t = T0 + 2; t < T1; t += (0.05 / (j.w * fine + 1e-3)) * R.range(0.3, 1.7)) {
      const [H, lx, lz, s] = at(j, t),
        a = R() * 6.283,
        e = 0.02 + 0.15 * R() ** 1.5,
        q = R();
      clot(
        j.x + R.gauss() * j.r0 * 0.4,
        j.z + R.gauss() * j.r0 * 0.4,
        t,
        H * (0.75 + 0.5 * (1 - R() ** 1.5) * 0.9) * (1.05 - e),
        lx + Math.cos(a) * e,
        lz + Math.sin(a) * e,
        mix(0.22, 0.8, q ** 3),
        R.range(0.55, 0.8),
        10,
        R.range(1.15, 1.5),
      );
    }
  }
  const nClast = n;
  for (const j of jets)
    for (const B of j.bursts) {
      if (B.t < T0 || B.m < 0.6 || j.k > 2) continue;
      const m = (4 * (cfg.embers ?? 1)) | 0,
        a = Math.atan2(wz, wx) + R.gauss() * 0.6,
        g = R.range(0.2, 0.8),
        out = R.range(3, 6);
      for (let i = 0; i < m; i++) {
        push(
          j.x + R.gauss() * 5,
          base + B.H * 0.8 + R.gauss() * 5,
          j.z + R.gauss() * 5,
          B.t + 1.0 + R() * 0.8,
          Math.cos(a) * out + R.gauss() * 2,
          R.range(8, 14),
          Math.sin(a) * out + R.gauss() * 2,
          R.range(1.2, 2.2),
          R.range(1.6, 2.6),
          mix(0.05, 0.08, R()),
          1480 + R.range(-30, 40),
          R.range(6, 10),
          R.range(1.5, 3),
          R(),
          0.8,
          -(g + 0.1 * R() + 1),
        );
      }
    }
  const flow = W.flow || [];
  const cands = [];
  if (flow.length > 1) {
    let L = 0;
    const S = [0];
    for (let i = 1; i < flow.length; i++)
      S.push((L += Math.hypot(flow[i][0] - flow[i - 1][0], flow[i][2] - flow[i - 1][2])));
    let i = 0;
    for (let k = 0; k < 700; k++) {
      const s = mix(Math.min(80, L * 0.2), L, R());
      i = 0;
      while (i < flow.length - 2 && S[i + 1] < s) i++;
      const a = flow[i],
        b = flow[i + 1],
        u = clamp((s - S[i]) / Math.max(1e-3, S[i + 1] - S[i]));
      let dx = b[0] - a[0],
        dz = b[2] - a[2];
      const dl = Math.hypot(dx, dz) || 1;
      dx /= dl;
      dz /= dl;
      const off = (R() * 2 - 1) * 0.6 * clamp(a[3] || 20, 6, 150);
      const x = mix(a[0], b[0], u) - dz * off,
        z = mix(a[2], b[2], u) + dx * off;
      const lv = W.sample('lava', x, z),
        op = W.sample('open', x, z);
      if (lv > 0.5 && s > Math.min(200, L * 0.35)) {
        const y = W.height(x, z);
        let seen = 0.6;
        for (const c of cams) {
          const dx2 = x - c.e[0],
            dy2 = y + 8 - c.e[1],
            dz2 = z - c.e[2],
            d = Math.hypot(dx2, dy2, dz2) || 1;
          if ((dx2 * c.f[0] + dy2 * c.f[1] + dz2 * c.f[2]) / d > c.cos) seen = Math.min(seen, d * c.pa);
        }
        let near = 0;
        for (const q of dustBursts)
          if (q.kind === 'stroke') near = Math.max(near, sstep(220, 50, Math.hypot(q.p[0] - x, q.p[2] - z)));
        cands.push([x, y, z, op + 0.15 * R() + 0.5 * sstep(0.3, 0.05, seen) + 0.3 * near]);
      }
    }
  }
  cands.sort((a, b) => b[3] - a[3]);
  const srcs = [];
  for (const c of cands) {
    if (srcs.length >= 8) break;
    if (srcs.some((s) => Math.hypot(s[0] - c[0], s[2] - c[2]) < 60 + 30 * ((srcs.length * 0.618) % 1))) continue;
    srcs.push(c);
  }
  srcs.forEach((s, k) => {
    const w = (k < 5 ? 1.4 : 0.4 + 0.7 * R() ** 2) * (cfg.embers ?? 1);
    for (let t = T0 + R() * 3; t < T1; t += R.range(1.0, 3.5) / (0.5 + w)) {
      const m = Math.round((2 + 6 * R() ** 2) * w),
        gust = R() * 0.85,
        sx = s[0] + R.gauss() * 5,
        sz = s[2] + R.gauss() * 5,
        sy = W.height(sx, sz);
      const pop = R() < 0.3,
        spread = R.range(0.2, 1.6);
      for (let i = 0; i < m; i++) {
        const c = R() ** 2;
        const x = sx + R.gauss() * 3.5,
          z = sz + R.gauss() * 3.5;
        push(
          x,
          sy + 0.5,
          z,
          t + R() * spread * 0.7,
          R.gauss() * 1.5,
          pop ? R.range(8, 13) : R.range(5, 9),
          R.gauss() * 1.5,
          mix(1.2, 3, R() * 0.5 + c * 0.5),
          R.range(0.9, 1.8),
          mix(0.025, 0.045, c),
          1500 + R.range(-30, 50),
          mix(7, 14, c * 0.5 + R() * 0.5),
          R.range(0.8, 2.0),
          R(),
          1.5,
          -(10 + gust + 0.12 * R()),
        );
      }
    }
  });
  for (const b of dustBursts) {
    if (b.kind !== 'stroke' || b.s < 0.3) continue;
    for (let k = 0, got = 0; k < 60 && got < 14 * b.s * (cfg.embers ?? 1); k++) {
      const a = R() * 6.283,
        r = R.range(10, 75),
        x = b.p[0] + Math.cos(a) * r,
        z = b.p[2] + Math.sin(a) * r;
      if (W.sample('lava', x, z) < 0.5) continue;
      const y = W.height(x, z) + 0.8,
        t = b.t + r / 25 + R() * 0.5;
      let v = [Math.cos(a) * 9 * b.s, R.range(3, 8), Math.sin(a) * 9 * b.s];
      if (phys?.gpu && (phys.gpu.drift || phys.gpu.wash || phys.gpu.wind)) v = [v[0] * 0.4, v[1], v[2] * 0.4];
      got++;
      push(
        x,
        y,
        z,
        t,
        v[0],
        v[1],
        v[2],
        R.range(1.5, 3.5),
        R.range(1, 2),
        mix(0.025, 0.045, R() ** 2),
        1500,
        R.range(6, 10),
        R.range(0.6, 1.4),
        R(),
        1.8,
        -(10.4 + 0.2 * R()),
      );
    }
  }
  const NB = Math.ceil((T1 - T0 + 20) * 20),
    cnt = new Uint32Array(NB + 1),
    bk = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    bk[i] = clamp(Math.floor((D[i * HOT_STRIDE + 3] - T0 + 5) * 20), 0, NB - 1);
    cnt[bk[i] + 1]++;
  }
  for (let i = 0; i < NB; i++) cnt[i + 1] += cnt[i];
  const out = new Float32Array(Math.max(1, n) * HOT_STRIDE),
    tb = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const d = cnt[bk[i]]++;
    tb[d] = bk[i] / 20 + T0 - 5;
    for (let q = 0; q < HOT_STRIDE; q++) out[d * HOT_STRIDE + q] = D[i * HOT_STRIDE + q];
  }
  const HZ = 20,
    NI = Math.ceil((duration + 2) * HZ) + 1,
    tab = new Float32Array(NI);
  for (let i = 0; i < NI; i++) {
    tab[i] = 0.5 * swell(i / HZ - 2);
  }
  for (const j of jets)
    for (const B of j.bursts) {
      for (let i = Math.max(0, Math.floor((B.t - 0.2 + 1) * HZ)); i < Math.min(NI, (B.t + 11) * HZ); i++) {
        const a = i / HZ - 1 - B.t;
        tab[i] += j.w * (0.25 + 0.9 * B.m * B.m) * sstep(-0.1, 1.2, a) * Math.exp(-Math.max(0, a - 1.2) / (1.2 + B.d));
      }
    }
  let mu = 0,
    sd = 0;
  for (const v of tab) mu += v / NI;
  for (const v of tab) sd += (v - mu) ** 2 / NI;
  sd = Math.sqrt(sd) || 1;
  for (let i = 0; i < NI; i++) tab[i] = 1 + 0.4 * Math.tanh((tab[i] - mu) / (sd * 1.7));
  const fountain = sampler(tab, HZ, NI);
  return {
    data: out,
    births: tb,
    n,
    nClast,
    maxLife: 8.1,
    fountain,
    jetTable: table,
    jetN: JN,
    jetHZ: JZ,
    jets,
    sources: srcs,
    rim,
    vent: [vent[0], base, vent[2]],
  };
}
