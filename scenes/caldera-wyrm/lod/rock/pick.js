export function picker(h) {
  const F = h.data,
    U = h.u32,
    n = h.count,
    near = h.near;
  const key = new Map(),
    G = [],
    own = new Int32Array(n),
    par = new Int32Array(n);
  const gid = (p, e) => {
    const k = F[p] + ',' + F[p + 1] + ',' + F[p + 2] + ',' + F[p + 3] + ',' + e;
    let g = key.get(k);
    if (g === undefined) {
      g = G.length / 5;
      key.set(k, g);
      G.push(F[p], F[p + 1], F[p + 2], F[p + 3], e);
    }
    return g;
  };
  for (let i = 0; i < n; i++) {
    const p = i * 16;
    own[i] = F[p + 12] > 0 ? gid(p + 4, F[p + 12]) : -1;
    par[i] = F[p + 13] < 1e38 ? gid(p + 8, F[p + 13]) : -1;
  }
  const ng = G.length / 5,
    S = Float64Array.from(G),
    over = new Uint8Array(ng),
    out = new Uint32Array(n);
  return (v) => {
    const ex = v.eye[0],
      ey = v.eye[1],
      ez = v.eye[2],
      k = v.ppu,
      thr = v.threshold,
      pad = v.pad,
      Q = v.planes;
    for (let g = 0, p = 0; g < ng; g++, p += 5) {
      const x = S[p] - ex,
        y = S[p + 1] - ey,
        z = S[p + 2] - ez;
      let d = Math.sqrt(x * x + y * y + z * z) - S[p + 3];
      if (d < near) d = near;
      over[g] = (S[p + 4] / d) * k > thr ? 1 : 0;
    }
    let m = 0,
      tris = 0;
    for (let i = 0; i < n; i++) {
      const a = par[i];
      if (a >= 0 && !over[a]) continue;
      const b = own[i];
      if (b >= 0 && over[b]) continue;
      const p = i * 16,
        x = F[p],
        y = F[p + 1],
        z = F[p + 2],
        r = -(F[p + 3] + pad);
      let vis = true;
      for (let q = 0; q < 4; q++) {
        const P = Q[q];
        if (P[0] * x + P[1] * y + P[2] * z + P[3] < r) {
          vis = false;
          break;
        }
      }
      if (!vis) continue;
      out[m++] = i;
      tris += U[p + 15] / 3;
    }
    return { clusters: out.subarray(0, m), triangles: tris };
  };
}
