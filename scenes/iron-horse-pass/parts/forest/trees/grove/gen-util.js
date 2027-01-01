export const TS = 10;
export const TAU = 6.283185307;
export function rng(seed) {
  let s = (Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((seed | 0) + 0x7f4a7c15, 0xc2b2ae35)) >>> 0 || 9;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const wrap = (a) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};

export function stream(seed) {
  const R = rng(seed);
  R.r = (a, b) => a + (b - a) * R();
  R.g = () => (R() + R() + R() - 1.5) * 1.4;
  R.i = (a, b) => a + Math.floor(R() * (b - a + 1));
  R.pick = (l) => l[Math.floor(R() * l.length)];
  return R;
}

export class Buf {
  constructor(n) {
    this.d = new Float32Array(Math.max(1024, n | 0) * TS);
    this.n = 0;
    this.limb = -1;
  }
  add(x, y, z, ax, ay, az, r, tone, kind) {
    let o = this.n * TS;
    if (o + TS > this.d.length) {
      const e = new Float32Array(this.d.length * 2);
      e.set(this.d);
      this.d = e;
    }
    const d = this.d;
    this.n++;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = ax;
    d[o + 4] = ay;
    d[o + 5] = az;
    d[o + 6] = r;
    d[o + 7] = tone < 0 ? 0 : tone > 1 ? 1 : tone;
    d[o + 8] = kind;
    d[o + 9] = this.limb;
  }
  seg(x0, y0, z0, x1, y1, z1, r, tone, kind) {
    this.add(
      (x0 + x1) * 0.5,
      (y0 + y1) * 0.5,
      (z0 + z1) * 0.5,
      (x1 - x0) * 0.5,
      (y1 - y0) * 0.5,
      (z1 - z0) * 0.5,
      r,
      tone,
      kind,
    );
  }
}

export function at(p, f, P) {
  const n = p.length / 3 - 1,
    q = cl(f, 0, 1) * n,
    i = Math.min(n - 1, q | 0),
    t = q - i,
    o = i * 3;
  const dx = p[o + 3] - p[o],
    dy = p[o + 4] - p[o + 1],
    dz = p[o + 5] - p[o + 2],
    l = 1 / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1);
  P[0] = p[o] + dx * t;
  P[1] = p[o + 1] + dy * t;
  P[2] = p[o + 2] + dz * t;
  P[3] = dx * l;
  P[4] = dy * l;
  P[5] = dz * l;
  return P;
}
