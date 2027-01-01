//

/* 
                                                                                                     
                                              
 */
export function lift(model, test, near) {
  const M = model.mesh,
    P = M.positions,
    I0 = M.indices;
  let I = null;
  const taken = [];
  for (const p of model.parts) {
    const b = p.bounds;
    if (near && b?.min && [0, 1, 2].some((k) => near[k] < b.min[k] - near[3] || near[k] > b.max[k] + near[3])) continue;
    const map = new Map(),
      v = [],
      i = [];
    for (let t = p.start; t < p.start + p.count; t += 3) {
      const A = I0[t] * 3,
        B = I0[t + 1] * 3,
        C = I0[t + 2] * 3;
      if (A === B) continue;
      const x = (P[A] + P[B] + P[C]) / 3;
      if (near && Math.abs(x - near[0]) > near[3]) continue;
      if (!test([x, (P[A + 1] + P[B + 1] + P[C + 1]) / 3, (P[A + 2] + P[B + 2] + P[C + 2]) / 3])) continue;
      I ||= I0.slice();
      I[t + 1] = I[t + 2] = I[t];
      for (let e = 0; e < 3; e++) {
        const s = I0[t + e];
        let d = map.get(s);
        if (d === undefined) {
          d = map.size;
          map.set(s, d);
          v.push(
            P[s * 3],
            P[s * 3 + 1],
            P[s * 3 + 2],
            M.normals[s * 3],
            M.normals[s * 3 + 1],
            M.normals[s * 3 + 2],
            M.uvs ? M.uvs[s * 2] : 0,
            M.uvs ? M.uvs[s * 2 + 1] : 0,
            M.edges ? M.edges[s] : 100,
            M.ao ? M.ao[s] : 1,
          );
        }
        i.push(d);
      }
    }
    if (i.length) taken.push({ part: p, v: Float32Array.from(v), i: Uint32Array.from(i) });
  }
  if (!I) return { model, taken };
  const m = {
    ...model,
    mesh: { ...M, indices: I },
    meta: { ...model.meta, denseSteel: (model.meta?.denseSteel || 0) + 1 },
  };
  delete m._norm;
  return { model: m, taken };
}

/*                                                                 */
export function facetSampler(model, H, which, x0 = -1e9, x1 = 1e9) {
  const M = model.mesh,
    P = M.positions,
    C = 0.5,
    grid = new Map(),
    tris = [];
  const key = (i, j) => i * 4096 + j;
  for (const p of model.parts) {
    if (!which(p)) continue;
    for (let k = p.start; k < p.start + p.count; k += 3) {
      const ia = M.indices[k] * 3,
        ib = M.indices[k + 1] * 3,
        ic = M.indices[k + 2] * 3;
      if ((P[ia] < x0 && P[ib] < x0 && P[ic] < x0) || (P[ia] > x1 && P[ib] > x1 && P[ic] > x1)) continue;
      const V = [ia, ib, ic].map((i) => [P[i], Math.atan2(P[i + 2], P[i + 1]) * H.R, P[i + 1], P[i + 2]]);
      const t = tris.length;
      tris.push(V);
      const xs = V.map((v) => v[0]),
        as = V.map((v) => v[1]);
      for (let i = Math.floor(Math.min(...xs) / C); i <= Math.floor(Math.max(...xs) / C); i++)
        for (let j = Math.floor(Math.min(...as) / C); j <= Math.floor(Math.max(...as) / C); j++) {
          const kk = key(i, j);
          let l = grid.get(kk);
          if (!l) grid.set(kk, (l = []));
          l.push(t);
        }
    }
  }
  let last = -1;
  const test = (t, x, a) => {
    const [A, B, C2] = tris[t];
    const d = (B[1] - C2[1]) * (A[0] - C2[0]) + (C2[0] - B[0]) * (A[1] - C2[1]);
    if (Math.abs(d) < 1e-12) return null;
    const u = ((B[1] - C2[1]) * (x - C2[0]) + (C2[0] - B[0]) * (a - C2[1])) / d,
      v = ((C2[1] - A[1]) * (x - C2[0]) + (A[0] - C2[0]) * (a - C2[1])) / d,
      w = 1 - u - v;
    if (u < -1e-6 || v < -1e-6 || w < -1e-6) return null;
    return Math.hypot(u * A[2] + v * B[2] + w * C2[2], u * A[3] + v * B[3] + w * C2[3]);
  };
  return (x, a) => {
    let r = last >= 0 ? test(last, x, a) : null;
    if (r === null) {
      const l = grid.get(key(Math.floor(x / C), Math.floor(a / C)));
      if (l)
        for (const t of l) {
          r = test(t, x, a);
          if (r !== null) {
            last = t;
            break;
          }
        }
    }
    return r === null ? 0 : Math.max(-0.004, Math.min(0.001, r - H.radius(x)));
  };
}
