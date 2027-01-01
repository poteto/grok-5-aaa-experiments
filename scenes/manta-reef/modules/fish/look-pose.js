import { LOOK } from './look-config.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export function rnd(i, k) {
  let h = (Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(k + 7, 0x85ebca6b)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

const SN = 2048,
  ST = Float64Array.from({ length: SN + 1 }, (_, i) => Math.sin((i / SN) * Math.PI * 2));
function fsin(a) {
  const x = a * (SN / (Math.PI * 2)) + SN * 64,
    i = Math.floor(x),
    j = i & (SN - 1);
  return ST[j] + (ST[j + 1] - ST[j]) * (x - i);
}

function coarseClearance(shared) {
  const f = reefClearance(shared),
    cache = new Map();
  return (x, y, z) => {
    const i = Math.round(x),
      j = Math.round(y),
      k = Math.round(z),
      key = (i + 512) * 1048576 + (j + 512) * 1024 + (k + 512);
    let v = cache.get(key);
    if (v === undefined) {
      v = f(i, j, k);
      cache.set(key, v);
    }
    return v;
  };
}
function reefClearance(shared) {
  const r = shared && shared.reef,
    L = shared && shared.layout;
  if (r && typeof r.sdf === 'function') {
    for (const f of [(x, y, z) => r.sdf(x, y, z), (x, y, z) => r.sdf([x, y, z])]) {
      try {
        const a = f(0, -0.5, -8),
          b = f(0, -60, -8);
        if (a > 0 && b < 0) return f;
      } catch {}
    }
  }
  if (L && typeof L.macroHeight === 'function') return (x, y, z) => y - L.macroHeight(x, z) - 1;
  return () => 4;
}

export function createLookPose(ctx, schools, stride) {
  const N = schools.count,
    sp = schools.species;
  const T = ctx.engine.duration || ctx.engine.timeline?.duration || 36;
  const clear = coarseClearance(ctx.shared);
  const cyc = (hz) => Math.max(1, Math.round(hz * T));
  const F = 16,
    tr = new Float32Array(N * F);
  const forms = [0.1, 0.5, 0.2, 0.15, 0.25];
  let ns = 0;
  for (let i = 0; i < N; i++) {
    const o = i * F,
      b = (k) => rnd(i, k) * 2 - 1;
    tr[o] = b(1);
    tr[o + 1] = b(2);
    tr[o + 2] = (b(3) * (0.5 + rnd(i, 4))) / 1.5;
    tr[o + 3] = rnd(i, 5) * TAU;
    tr[o + 4] = rnd(i, 6) * TAU;
    tr[o + 5] = rnd(i, 7) * TAU;
    tr[o + 6] = cyc(0.12 + 0.18 * rnd(i, 8));
    tr[o + 7] = cyc(0.22 + 0.3 * rnd(i, 9));
    tr[o + 8] = rnd(i, 10);
    tr[o + 9] = rnd(i, 11);
    tr[o + 10] = rnd(i, 12);
    tr[o + 11] = b(13);
    if (sp[i] === 11) {
      const fm = forms[ns++ % forms.length];
      tr[o + 10] = fm + 0.05 * rnd(i, 12);
    }
  }
  const M = Math.max(24, Math.round(T * 2.5)),
    O = Math.max(8, Math.round(T / 3));
  const lagT = new Float32Array(N * M),
    openT = new Float32Array(N * O),
    tmp = new Float32Array(N * 16);
  const yawT = new Float32Array(N * M);
  const cycF = new Float32Array(N);
  for (let m = 0; m < M; m++) {
    schools.evaluate((m / M) * T, tmp);
    for (let i = 0; i < N; i++) {
      const s = i * 16;
      yawT[i * M + m] = Math.atan2(tmp[s + 4], tmp[s + 6]);
      if (m === 0) cycF[i] = cyc(tmp[s + 3] > 0.35 ? 0.8 + 0.5 * rnd(i, 14) : 1.3 + 0.9 * rnd(i, 14));
    }
  }
  const lagK = Math.max(1, Math.round((LOOK.lag * M) / T));
  for (let i = 0; i < N; i++)
    for (let m = 0; m < M; m++) {
      let d = yawT[i * M + ((m - lagK + M) % M)] - yawT[i * M + m];
      d -= TAU * Math.round(d / TAU);
      lagT[i * M + m] = Math.abs(d) > 1.6 ? 0 : clamp(d, -0.8, 0.8);
    }
  const sm = new Float32Array(M);
  for (let i = 0; i < N; i++) {
    const o = i * M;
    for (let m = 0; m < M; m++)
      sm[m] = 0.25 * lagT[o + ((m + M - 1) % M)] + 0.5 * lagT[o + m] + 0.25 * lagT[o + ((m + 1) % M)];
    for (let m = 0; m < M; m++) lagT[o + m] = sm[m];
  }
  for (let m = 0; m < O; m++) {
    schools.evaluate((m / O) * T, tmp);
    for (let i = 0; i < N; i++) {
      const s = i * 16;
      const c = clear(tmp[s], tmp[s + 1], tmp[s + 2]);
      openT[i * O + m] = Number.isFinite(c) ? sstep(0.15, 1.4, c) : 1;
    }
  }
  function apply(t, S, D) {
    let u = t / T;
    u -= Math.floor(u);
    const fm = u * M,
      m0 = Math.floor(fm) % M,
      m1 = (m0 + 1) % M,
      am = fm - Math.floor(fm);
    const fo = u * O,
      o0 = Math.floor(fo) % O,
      o1 = (o0 + 1) % O,
      ao = fo - Math.floor(fo);
    for (let i = 0; i < N; i++) {
      const s = i * 16,
        o = i * stride,
        q = i * F;
      for (let k = 0; k < 16; k++) D[o + k] = S[s + k];
      const L = S[s + 3];
      const open = openT[i * O + o0] * (1 - ao) + openT[i * O + o1] * ao;
      const lag = lagT[i * M + m0] * (1 - am) + lagT[i * M + m1] * am;
      const vr = S[s + 14],
        forager = vr > 3.5,
        hero = sp[i] >= 8;
      const k = forager ? 0.3 : hero ? 0.45 : 0.55 + 0.45 * open;
      const w1 = fsin(TAU * tr[q + 6] * u + tr[q + 3]);
      const w2 = fsin(TAU * tr[q + 7] * u + tr[q + 4]);
      const g = Math.max(0, w2 - 0.72) / 0.28,
        fl = g * g * (3 - 2 * g);
      const cruise = sp[i] === 0 || sp[i] === 4;
      const yaw = cruise ? 0 : (hero ? LOOK.heroYaw * (0.4 + 0.6 * open) : k * LOOK.yaw) * (tr[q] * 0.8 + 0.4 * w1);
      const roll =
        (cruise ? 0.4 : 1) *
        k *
        (LOOK.roll * (tr[q + 1] + 0.5 * fsin(TAU * (tr[q + 6] + 3) * u + tr[q + 5])) +
          LOOK.flick * fl * (tr[q + 11] > 0 ? 1 : -1));
      if (!cruise) {
        const y2 = yaw * yaw,
          c = 1 - y2 * (0.5 - y2 / 24),
          n = yaw * (1 - y2 / 6);
        D[o + 4] = S[s + 4] * c + S[s + 6] * n;
        D[o + 6] = S[s + 6] * c - S[s + 4] * n;
        const cy = cycF[i] * u;
        D[o + 20] = TAU * (cy - Math.floor(cy)) + tr[q + 5];
      }
      D[o + 7] = S[s + 7] + roll;
      D[o + 3] = L * (1 + LOOK.size * tr[q + 2] * (hero ? 0.5 : 1) * (tr[q + 2] > 0 ? open : 1));
      D[o + 22] = open;
      D[o + 23] = lag;
      D[o + 24] = tr[q + 8];
      D[o + 25] = tr[q + 9];
      D[o + 26] = tr[q + 10];
      D[o + 27] = 0.5 + 0.5 * w1;
    }
  }
  return { apply };
}
