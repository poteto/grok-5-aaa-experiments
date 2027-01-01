const pcg = (v) => {
  const s = (Math.imul(v, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
};
const h21 = (x, y) => (pcg(((x >>> 0) ^ pcg((y + 1013904223) >>> 0)) >>> 0) >>> 8) / 16777216;

const tables = new Map();
function grads(per) {
  let T = tables.get(per);
  if (!T) {
    T = new Float32Array(per * per * 2);
    for (let j = 0; j < per; j++)
      for (let i = 0; i < per; i++) {
        const a = h21(i, j) * 6.2831853,
          k = (j * per + i) * 2;
        T[k] = Math.cos(a);
        T[k + 1] = Math.sin(a);
      }
    tables.set(per, T);
  }
  return T;
}
function gnoise(x, y, per) {
  const T = grads(per),
    i = Math.floor(x),
    j = Math.floor(y),
    fx = x - i,
    fy = y - j;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
    v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const i0 = ((i % per) + per) % per,
    j0 = ((j % per) + per) % per,
    i1 = (i0 + 1) % per,
    j1 = (j0 + 1) % per;
  let k = (j0 * per + i0) * 2;
  const a = T[k] * fx + T[k + 1] * fy;
  k = (j0 * per + i1) * 2;
  const b = T[k] * (fx - 1) + T[k + 1] * fy;
  k = (j1 * per + i0) * 2;
  const c = T[k] * fx + T[k + 1] * (fy - 1);
  k = (j1 * per + i1) * 2;
  const d = T[k] * (fx - 1) + T[k + 1] * (fy - 1);
  return a + u * (b - a) + v * (c - a) + u * v * (a - b - c + d);
}
function fbmT(x, y, per, oct) {
  let s = 0,
    a = 0.5;
  for (let i = 0; i < oct; i++) {
    s += a * gnoise(x, y, per);
    x = x * 2 + 3;
    y = y * 2 + 3;
    per *= 2;
    a *= 0.5;
  }
  return s;
}
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function sharedGust(dir, speed) {
  const l = Math.hypot(dir[0], dir[1]) || 1,
    wx = dir[0] / l,
    wz = dir[1] / l,
    adv = Math.max(speed, 0.5) * 1.1;
  return (x, z, t) => {
    const qx = x - wx * t * adv,
      qz = z - wz * t * adv;
    const r0 = qx * wx + qz * wz,
      r1 = -qx * wz + qz * wx;
    const a = sat(fbmT((r0 / 160) * 8, (r1 / 260) * 8, 8, 5) * 1.6 + 0.5);
    const b = sat(fbmT((r0 / 47 + t * 0.013) * 16 + 3, (r1 / 71 + 0.37) * 16 + 3, 16, 4) * 1.6 + 0.5);
    return Math.min(1.6, Math.max(0, 0.25 + 1.5 * (a * 0.65 + b * 0.35)));
  };
}
