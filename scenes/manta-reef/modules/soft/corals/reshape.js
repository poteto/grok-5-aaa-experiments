import { clamp, sstep, TAU } from './util.js';

function stream(pos, salt) {
  let a =
    (Math.imul(Math.round(pos[0] * 97), 73856093) ^
      Math.imul(Math.round(pos[2] * 89), 19349663) ^
      Math.imul(salt + 1, 83492791)) >>>
    0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return (lo, hi) => lo + (hi - lo) * next();
}

const HABITS = [
  [1.07, 0.95, 0.02, 0.06, 0.05],
  [0.9, 1.04, 0.03, 0.06, -0.05],
  [0.99, 0.99, 0.08, 0.1, 0.0],
  [1.02, 0.98, 0.03, 0.08, 0.12],
  [0.97, 1.0, 0.05, 0.12, -0.1],
];

export function dendroShape(v, pos, salt, k) {
  const R = stream(pos, salt),
    H = v.size,
    T = v.info.trunkH;
  const [w0, h0, lean0, lop0, waist0] = HABITS[Math.floor(R(0, HABITS.length))];
  const w = 1 + (w0 - 1 + R(-0.05, 0.05)) * k,
    h = 1 + (h0 - 1 + R(-0.03, 0.03)) * k;
  const lean = lean0 * R(0.7, 1.2) * k,
    lop = lop0 * R(0.7, 1.2) * k,
    waist = waist0 * k;
  const a = R(0, TAU),
    ca = Math.cos(a),
    sa = Math.sin(a),
    oval = R(0.03, 0.08) * k,
    ph = R(0, TAU),
    lobes = R(0.04, 0.08) * k;
  const cut = T * 0.4 * Math.min(1, 0.5 + k),
    top = H * h - cut * 0.6;
  const yMap = (y) => {
    if (y <= 0) return y;
    const lo = T * 1.1;
    if (y < lo) return y * (1 - cut / lo);
    return lo - cut + ((y - lo) * (top - (lo - cut))) / (H - lo);
  };
  const map = (x, y, z, o) => {
    const t = clamp(y / H, 0, 1.3),
      g = sstep(0.1, 0.6, t);
    const u = x * ca + z * sa,
      s = -x * sa + z * ca;
    const th = Math.atan2(s, u);
    const r =
      1 + g * (w - 1 + waist * (t - 0.6) * 1.5 + lobes * Math.sin(2 * th + ph) + 0.5 * lobes * Math.sin(3 * th - ph));
    const uu =
      u * r * (1 + g * (oval + (u > 0 ? lop : -0.6 * lop) * sstep(0, 0.15 * H, Math.abs(u)))) + lean * H * t * t;
    const ss = s * r * (1 - g * oval);
    o[0] = uu * ca - ss * sa;
    o[1] = yMap(y);
    o[2] = uu * sa + ss * ca;
    return o;
  };
  const nrm = (x, y, z, n, o) => {
    const iw = 1 / w;
    o[0] = n[0] * iw;
    o[1] = n[1] / h;
    o[2] = n[2] * iw;
    return o;
  };
  return { map, nrm, girth: 1 + (w - 1) * 0.6 };
}

export function fanShape(v, pos, salt, k) {
  const R = stream(pos, 0),
    H = v.size;
  const first = R(0, 1) < 0.5 ? -1 : 1;
  const cup = (salt & 1 ? -1 : 1) * first * R(0.1, 0.15) * H * k,
    twist = (salt & 2 ? -1 : 1) * first * R(0.06, 0.11) * H * k,
    wave = R(0.025, 0.04) * H * k,
    ph = R(0, TAU);
  const W = H * 0.8;
  const dz = (x, y) => {
    const u = clamp(x / W, -1.2, 1.2),
      t = clamp(y / H, 0, 1.2);
    return (cup * (u * u - 0.3) + twist * u * t + wave * Math.sin(u * 2.6 + t * 1.5 + ph)) * sstep(0.05, 0.5, t);
  };
  const e = H * 0.05;
  return {
    map: (x, y, z, o) => {
      const t = clamp(y / H, 0, 1.2),
        g = sstep(0.05, 0.5, t),
        c = clamp(x, -1.2 * W, 1.2 * W);
      const a = (2 * cup * g) / (W * W),
        b = (twist * t * g) / W;
      o[0] = x - (a * a * c * c * c) / 6 - (b * b * c) / 2;
      o[1] = y;
      o[2] = z + dz(x, y);
      return o;
    },
    nrm: (x, y, z, n, o) => {
      o[0] = n[0] - ((dz(x + e, y) - dz(x - e, y)) / (2 * e)) * n[2];
      o[1] = n[1] - ((dz(x, y + e) - dz(x, y - e)) / (2 * e)) * n[2];
      o[2] = n[2];
      return o;
    },
    girth: 1,
  };
}
