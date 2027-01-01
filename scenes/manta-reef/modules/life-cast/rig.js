export const NJ = 16,
  HEAD = 8,
  STRIDE = (HEAD + NJ) * 4;
export const S_MAX = 1.08;
const PIVOT = 0.33;

export const C = {
  x: 0,
  y: 1,
  z: 2,
  yaw: 3,
  pitch: 4,
  roll: 5,
  phase: 6,
  amp: 7,
  pphase: 8,
  peff: 9,
  brakeL: 10,
  brakeR: 11,
  spread: 12,
  bend0: 13,
  bend1: 14,
  bend2: 15,
  lag: 16,
  lagV: 17,
  twist: 18,
  kick: 19,
  feed: 20,
  alt: 21,
  squash: 22,
};
export const NC = 23;

const th = new Float64Array(NJ),
  X = new Float64Array(NJ),
  Zs = new Float64Array(NJ);

export function writeSpine(out, o, sw, P, wave = 1) {
  const ds = S_MAX / (NJ - 1),
    ph = P[C.phase],
    kw = sw.k * wave,
    st = ds * (1 + 0.1 * (P[C.squash] || 0));
  const amp = P[C.amp] * (1 - 0.6 * Math.min(1, Math.abs(P[C.kick]) * 3));
  for (let i = 0; i < NJ; i++) {
    const s = i * ds;
    let e = sw.a0 + sw.a1 * s + sw.a2 * s * s,
      de = sw.a1 + 2 * sw.a2 * s;
    if (e < 0) {
      e = 0;
      de = 0;
    }
    const w = ph - kw * s;
    const slope = (de * Math.sin(w) - e * kw * Math.cos(w)) * amp;
    let k =
      s < 0.5
        ? P[C.bend0] + (P[C.bend1] - P[C.bend0]) * (s / 0.5)
        : P[C.bend1] + (P[C.bend2] - P[C.bend1]) * Math.min(1, (s - 0.5) / 0.45);
    k = Math.max(-0.6, Math.min(0.6, k));
    const flex = ((s < sw.stiff ? 0.2 : 0.8 + 1.1 * (s - sw.stiff)) * sw.bendMax) / 2.4;
    const kick = P[C.kick] * Math.max(0, s - 0.4) * 2.2;
    th[i] = i ? th[i - 1] + k * flex * ds : 0;
    X[i] = Math.atan(slope) + kick * 0.5;
  }
  for (let i = 0; i < NJ; i++) th[i] += X[i];
  X[0] = 0;
  Zs[0] = 0;
  for (let i = 1; i < NJ; i++) {
    const a = 0.5 * (th[i - 1] + th[i]);
    X[i] = X[i - 1] + Math.sin(a) * st;
    Zs[i] = Zs[i - 1] - Math.cos(a) * st;
  }
  let mx = 0,
    ma = 0,
    mw = 0;
  for (let i = 0; i < NJ; i++) {
    const s = i * ds;
    const w = Math.max(0.05, Math.sin(Math.PI * Math.min(1, s / 0.9)));
    mx += X[i] * w;
    ma += th[i] * w;
    mw += w;
  }
  mx /= mw;
  ma /= mw;
  const rot = -ma * 0.6,
    c = Math.cos(rot),
    sn = Math.sin(rot);
  const pi = PIVOT / ds,
    i0 = Math.floor(pi),
    f = pi - i0;
  const ax = X[i0] + (X[i0 + 1] - X[i0]) * f,
    az = Zs[i0] + (Zs[i0 + 1] - Zs[i0]) * f;
  const cx = ax * 0.5 + mx * 0.5;
  for (let i = 0; i < NJ; i++) {
    const dx = X[i] - cx,
      dz = Zs[i] - az;
    const rx = dx * c - dz * sn,
      rz = dx * sn + dz * c;
    const s = i * ds,
      q = o + (HEAD + i) * 4;
    out[q] = rx;
    out[q + 1] = rz + (0.5 - PIVOT);
    out[q + 2] = th[i] + rot;
    out[q + 3] = (P[C.twist] + 0.22 * amp * Math.sin(ph - sw.k * s - 1.2)) * Math.max(0, s - 0.35) * 1.3;
  }
}

export function writeFrame(out, o, P, size) {
  const cy = Math.cos(P[C.yaw]),
    sy = Math.sin(P[C.yaw]),
    cp = Math.cos(P[C.pitch]),
    sp = Math.sin(P[C.pitch]);
  const zx = sy * cp,
    zy = sp,
    zz = cy * cp;
  const x0 = cy,
    z0 = -sy;
  const y0x = zy * z0,
    y0y = zz * x0 - zx * z0,
    y0z = -zy * x0;
  const cr = Math.cos(P[C.roll]),
    sr = Math.sin(P[C.roll]);
  out[o] = P[C.x];
  out[o + 1] = P[C.y];
  out[o + 2] = P[C.z];
  out[o + 3] = size;
  out[o + 4] = x0 * cr - y0x * sr;
  out[o + 5] = -y0y * sr;
  out[o + 6] = z0 * cr - y0z * sr;
  out[o + 8] = y0x * cr + x0 * sr;
  out[o + 9] = y0y * cr;
  out[o + 10] = y0z * cr + z0 * sr;
  out[o + 12] = zx;
  out[o + 13] = zy;
  out[o + 14] = zz;
}
