const CURVE = [
  12, 12, 13, 13, 13, 13, 13, 11, 10, 8, 7, 8, 12, 19, 28, 40, 52, 63, 73, 81, 87, 90, 92, 92, 91, 87, 83, 77, 72, 68,
  65,
];
export const SHAPE = {
  cx: -0.05,
  flat: 0.11,
  wx: 0.22,
  cz: -0.07,
  wz: 0.12,
  up0: 0.06,
  top: 0.6,
  wup: 0.12,
  y0: -0.25,
  y1: 0.06,
  y0top: -0.2,
  y1top: -0.07,
};
const cl = (x) => (x < 0 ? 0 : x > 1 ? 1 : x),
  sm = (a, b, x) => {
    const u = cl((x - a) / (b - a));
    return u * u * (3 - 2 * u);
  };
/*                                                   */
export function share(x, y, z, o = SHAPE) {
  const dx = Math.max(0, Math.abs(x - o.cx) - o.flat) / o.wx,
    dz = z - o.cz;
  const wz = dz > 0 ? 1 - (1 - o.top) * sm(o.up0, o.up0 + o.wup, z, SHAPE) : Math.exp(-((dz / o.wz) ** 2));
  const t = sm(0.02, 0.16, z, SHAPE),
    y0 = o.y0 + (o.y0top - o.y0) * t,
    y1 = o.y1 + (o.y1top - o.y1) * t,
    u = cl((y1 - y) / (y1 - y0));
  return (1 - sm(0, 1, dx)) * wz * (0.5 * u + 0.5 * u * u * (3 - 2 * u));
}
export function depthAt(t, C = CURVE) {
  const x = Math.max(0, Math.min(C.length - 1, t * 5)),
    i = Math.min(C.length - 2, x | 0),
    u = x - i;
  const a = C[Math.max(0, i - 1)],
    b = C[i],
    c = C[i + 1],
    d = C[Math.min(C.length - 1, i + 2)];
  return (
    Math.max(
      0,
      0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u),
    ) / 1000
  );
}
export function giveWay(bag, on) {
  if (!bag || on === false || globalThis.__cfg?.chestGive === false) return null;
  const plan = bag.plan;
  if (!plan || plan.pace < 0.99 || Math.abs(plan.D - 0.1) > 1e-6 || bag.rec.nf !== 181) return null;
  const t00 = performance.now(),
    { keys, count, kind, P, N } = bag,
    n3 = count * 3,
    nf = bag.rec.nf;
  const V = [],
    W = [],
    G = [],
    e = 0.01;
  let most = 0;
  for (let v = 0; v < count; v++) {
    if (kind[v] !== 0) continue;
    const [x, y, z] = keys[v].p;
    const w = share(x, y, z, SHAPE);
    if (w < 0.004) continue;
    V.push(v * 3);
    W.push(w);
    G.push(
      (share(x + e, y, z, SHAPE) - share(x - e, y, z, SHAPE)) / (2 * e),
      (share(x, y + e, z, SHAPE) - share(x, y - e, z, SHAPE)) / (2 * e),
      (share(x, y, z + e, SHAPE) - share(x, y, z - e, SHAPE)) / (2 * e),
    );
  }
  const n = V.length,
    Vi = Int32Array.from(V),
    Wf = Float32Array.from(W),
    Gf = Float32Array.from(G),
    moved = bag.guard ? new Float32Array(count) : null;
  for (let f = 0; f < nf; f++) {
    const a = depthAt(f / 30);
    if (a < 1e-5) continue;
    if (a > most) most = a;
    const b = f * n3;
    for (let j = 0; j < n; j++) {
      const i = b + Vi[j];
      P[i + 1] += a * Wf[j];
      const gx = a * Gf[j * 3],
        gy = a * Gf[j * 3 + 1],
        gz = a * Gf[j * 3 + 2],
        ny = N[i + 1] / Math.max(0.3, 1 + gy);
      const nx = N[i] - gx * ny,
        nz = N[i + 2] - gz * ny,
        l = Math.hypot(nx, ny, nz) || 1;
      N[i] = nx / l;
      N[i + 1] = ny / l;
      N[i + 2] = nz / l;
    }
    if (moved) {
      for (let j = 0; j < n; j++) moved[Vi[j] / 3] = Math.min(1, (a * Wf[j]) / 0.01);
      bag.guard(f, P.subarray(b, b + n3), moved);
    }
  }
  return { most, ms: performance.now() - t00 };
}
