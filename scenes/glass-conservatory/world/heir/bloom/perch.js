import { SITES } from '../../stage/perch.js';
import { groundH, pathSD, poolSD } from '../../plan/ground.js';

const WAS = [0.8, 0.87, 3.15];

export function restage(o, R) {
  const S = SITES[0]?.opts?.stage;
  if (!S || !R) return o;
  const { c, s } = S,
    O = S.o,
    g = o.geometry,
    P = g.position,
    N = g.normal,
    I = g.index;
  const loc = (x, z, o0) => {
    const dx = x - o0[0],
      dz = z - o0[2];
    return [c * dx - s * dz, s * dx + c * dz];
  };
  const world = (a, b) => [O[0] + c * a + s * b, O[2] - s * a + c * b];
  const J = new Uint32Array(I.length),
    spans = [],
    roots = [];
  let n = 0;
  o.spans.forEach(([i0, i1, at, r, ph], i) => {
    const e = R.plants ? R.plants[i] : [];
    if (e === null || e === undefined || !at) return;
    const [a0, b0] = loc(at[0], at[2], WAS),
      a = e[0] ?? a0,
      b = e[1] ?? b0;
    let [x, z] = world(a, b);
    const soil = (x, z) => pathSD(x, z) > 0.03 && poolSD(x, z) > 0.25;
    for (let k = 1; k < 60 && !soil(x, z); k++) {
      const r = 0.02 + k * 0.006;
      [x, z] = world(a + Math.cos(k * 2.4) * r, b + Math.sin(k * 2.4) * r);
    }
    const y = groundH(x, z) + (at[1] - groundH(at[0], at[2]));
    let v0 = Infinity,
      v1 = -1,
      top = -9,
      all = -9;
    for (let t = i0; t < i1; t++) {
      const v = I[t];
      if (v < v0) v0 = v;
      if (v > v1) v1 = v;
    }
    for (let v = v0; v <= v1; v++) {
      const h = P[v * 3 + 1];
      if (h > all) all = h;
      if (g.extra[v * 4] === 1 && h > top) top = h;
    }
    if (top < -8) top = all;
    const want = O[1] + (e[2] ?? top - WAS[1]),
      [k0, k1] = R.scale || [0.8, 1.3],
      h0 = Math.max(0.1, top - at[1]);
    const k = Math.min(k1, Math.max(k0, (want - y) / h0));
    const knee = h0 * 0.45,
      st = Math.min(1.8, Math.max(0.4, 1 + (want - y - h0 * k) / (knee * k)));
    const up = (h) => (h < knee ? h * st : knee * st + h - knee) * k;
    const yaw = ((e[3] || 0) * Math.PI) / 180,
      cy = Math.cos(yaw),
      sy = Math.sin(yaw);
    for (let v = v0 * 3; v <= v1 * 3; v += 3) {
      const px = (P[v] - at[0]) * k,
        pz = (P[v + 2] - at[2]) * k;
      P[v] = x + cy * px + sy * pz;
      P[v + 1] = y + up(P[v + 1] - at[1]);
      P[v + 2] = z - sy * px + cy * pz;
      const nx = N[v],
        nz = N[v + 2];
      N[v] = cy * nx + sy * nz;
      N[v + 2] = -sy * nx + cy * nz;
    }
    J.set(I.subarray(i0, i1), n);
    spans.push([n, n + i1 - i0, [x, y, z], r * k, ph]);
    n += i1 - i0;
    roots.push([x, y, z, y + up(h0)]);
  });
  return { ...o, geometry: { ...g, index: n ? J.slice(0, n) : new Uint32Array(3) }, spans, roots };
}
