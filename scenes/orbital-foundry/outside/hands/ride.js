//
//
import { topology, gather, Solid } from './wind.js';

const near = new Map();
/*                                                                                 */
function nearest(key, P, n, from, base) {
  if (near.has(key)) return near.get(key);
  const topo = topology(base.positions, base.indices),
    V = gather(topo, base.positions),
    S = new Solid(topo, V, { all: true });
  const tri = new Int32Array(n * 3),
    bary = new Float32Array(n * 3),
    h = { d: 0, x: 0, y: 0, z: 0, t: -1 };
  for (let i = from; i < n; i++) {
    S.near(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], 1, h, 0);
    const t = Math.max(0, h.t) * 3,
      a = S.I[t],
      b = S.I[t + 1],
      c = S.I[t + 2],
      Q = S.V;
    const ux = Q[b * 3] - Q[a * 3],
      uy = Q[b * 3 + 1] - Q[a * 3 + 1],
      uz = Q[b * 3 + 2] - Q[a * 3 + 2],
      vx = Q[c * 3] - Q[a * 3],
      vy = Q[c * 3 + 1] - Q[a * 3 + 1],
      vz = Q[c * 3 + 2] - Q[a * 3 + 2];
    const wx = h.x - Q[a * 3],
      wy = h.y - Q[a * 3 + 1],
      wz = h.z - Q[a * 3 + 2];
    const uu = ux * ux + uy * uy + uz * uz,
      uv = ux * vx + uy * vy + uz * vz,
      vv = vx * vx + vy * vy + vz * vz,
      wu = wx * ux + wy * uy + wz * uz,
      wv = wx * vx + wy * vy + wz * vz,
      den = uu * vv - uv * uv;
    let s = 0,
      r = 0;
    if (den > 1e-24 && h.t >= 0) {
      s = Math.min(1, Math.max(0, (vv * wu - uv * wv) / den));
      r = Math.min(1 - s, Math.max(0, (uu * wv - uv * wu) / den));
    }
    tri[i * 3] = topo.src[a];
    tri[i * 3 + 1] = topo.src[b];
    tri[i * 3 + 2] = topo.src[c];
    bary[i * 3] = 1 - s - r;
    bary[i * 3 + 1] = s;
    bary[i * 3 + 2] = r;
  }
  const o = { tri, bary };
  near.set(key, o);
  return o;
}

/*                                                                                                                     */
export function ride(l, d, g, mask, base, key) {
  if (!base?.map || !base.indices?.length || !base.positions) return l;
  const n = d.n,
    to = new Int32Array(g.n).fill(-1);
  for (let i = 0; i < base.map.length; i++) {
    const v = g.weld[base.map[i]];
    if (v !== undefined && to[v] < 0) to[v] = i;
  }
  const F = nearest(key, l.positions, n, d.nHand, base),
    tri = Uint32Array.from(F.tri),
    bary = Float32Array.from(F.bary);
  const P = Float32Array.from(l.positions),
    CP = base.positions,
    fb = new Set();
  for (let i = 0; i < d.nHand; i++) {
    const w = d.weld[i],
      u = d.bw[w * 2],
      v = d.bw[w * 2 + 1],
      W = [1 - u - v, u, v];
    let m = 0,
      ok = true;
    for (let j = 0; j < 3; j++) {
      const c = g.weld[d.bi[w * 3 + j]],
        q = to[c];
      if (q < 0) {
        ok = false;
        break;
      }
      tri[i * 3 + j] = q;
      bary[i * 3 + j] = W[j];
      m += mask[c] * W[j];
    }
    if (!ok) {
      fb.add(i);
      continue;
    }
    if (m <= 0) continue;
    for (let k = 0; k < 3; k++) {
      let c = 0;
      for (let j = 0; j < 3; j++) c += CP[tri[i * 3 + j] * 3 + k] * W[j];
      P[i * 3 + k] += (c - P[i * 3 + k]) * Math.min(1, m);
    }
  }
  if (fb.size) return l;
  return { ...l, positions: P, bind: { tri, bary } };
}
