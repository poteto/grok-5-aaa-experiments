export const LAMBDA = 0.6;
export const ITERS = 4;

export function buildRelax(body, mask, radius) {
  const { skinCount: ns, data: D, indices: I, adj } = body;
  const P = new Float32Array(ns * 3);
  for (let v = 0; v < ns; v++) {
    P[v * 3] = D[v * 20];
    P[v * 3 + 1] = D[v * 20 + 1];
    P[v * 3 + 2] = D[v * 20 + 2];
  }
  const dist = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
  // Region: masked vertices plus a margin.
  const inR = new Uint8Array(ns);
  const grow = new Float32Array(ns).fill(1e9);
  let q = [];
  for (let v = 0; v < ns; v++)
    if (mask[v] > 0.01) {
      grow[v] = 0;
      q.push(v);
    }
  for (let i = 0; i < q.length; i++) {
    const v = q[i];
    inR[v] = 1;
    for (let e = adj.start[v]; e < adj.start[v + 1]; e++) {
      const u = adj.list[e];
      if (u >= ns) continue;
      const d = grow[v] + dist(u, v);
      if (d < 2 * radius && d < grow[u] - 1e-4) {
        grow[u] = d;
        q.push(u);
      }
    }
  }
  const seedOf = new Int32Array(ns).fill(-1),
    seeds = [];
  const cells = new Map(),
    ck = (i, j, k) => ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);
  for (let v = 0; v < ns; v++) {
    if (!inR[v]) continue;
    const ci = Math.floor(P[v * 3] / radius),
      cj = Math.floor(P[v * 3 + 1] / radius),
      ck_ = Math.floor(P[v * 3 + 2] / radius);
    let ok = true;
    for (let i = -1; i <= 1 && ok; i++)
      for (let j = -1; j <= 1 && ok; j++)
        for (let k = -1; k <= 1 && ok; k++) {
          const l = cells.get(ck(ci + i, cj + j, ck_ + k));
          if (l)
            for (const s of l)
              if (dist(s, v) < radius) {
                ok = false;
                break;
              }
        }
    if (!ok) continue;
    const key = ck(ci, cj, ck_);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(v);
    seedOf[v] = seeds.length;
    seeds.push(v);
  }
  const nc = seeds.length;
  const gd = new Float32Array(ns).fill(1e9),
    own = new Int32Array(ns).fill(-1);
  const step = radius / 8,
    buckets = [[]];
  seeds.forEach((s, c) => {
    gd[s] = 0;
    own[s] = c;
    buckets[0].push(s);
  });
  for (let b = 0; b < buckets.length; b++) {
    const L = buckets[b];
    if (!L) continue;
    for (let i = 0; i < L.length; i++) {
      const v = L[i];
      for (let e = adj.start[v]; e < adj.start[v + 1]; e++) {
        const u = adj.list[e];
        if (u >= ns || !inR[u]) continue;
        const d = gd[v] + dist(u, v);
        if (d < gd[u]) {
          gd[u] = d;
          own[u] = own[v];
          const k = Math.max(b, Math.floor(d / step));
          (buckets[k] ||= []).push(u);
        }
      }
    }
  }
  const mem = Array.from({ length: nc }, () => []),
    nb = Array.from({ length: nc }, () => new Set());
  for (let v = 0; v < ns; v++) {
    const c = own[v];
    if (c < 0) continue;
    mem[c].push(v);
    for (let e = adj.start[v]; e < adj.start[v + 1]; e++) {
      const u = adj.list[e];
      const d = u < ns ? own[u] : -1;
      if (d >= 0 && d !== c) nb[c].add(d);
    }
  }
  const nbr = nb.map((s) => [...s]);
  const C0 = new Float32Array(nc * 3);
  for (let c = 0; c < nc; c++) {
    for (const v of mem[c]) for (let k = 0; k < 3; k++) C0[c * 3 + k] += P[v * 3 + k] / mem[c].length;
  }
  let S = C0.slice(),
    T = C0.slice();
  for (let it = 0; it < ITERS; it++) {
    for (let c = 0; c < nc; c++) {
      const l = nbr[c];
      for (let k = 0; k < 3; k++) {
        if (!l.length) {
          T[c * 3 + k] = S[c * 3 + k];
          continue;
        }
        let s = 0;
        for (const d of l) s += S[d * 3 + k];
        T[c * 3 + k] = S[c * 3 + k] + LAMBDA * (s / l.length - S[c * 3 + k]);
      }
    }
    [S, T] = [T, S];
  }
  const list = [];
  const slot = new Int32Array(ns).fill(-1);
  for (let v = 0; v < ns; v++)
    if (own[v] >= 0 && mask[v] > 0.005) {
      slot[v] = list.length;
      list.push(v);
    }
  const na = list.length;
  const tc = new Uint32Array(na + 1);
  for (let t = 0; t < I.length; t++) if (I[t] < ns && slot[I[t]] >= 0) tc[slot[I[t]] + 1]++;
  for (let i = 0; i < na; i++) tc[i + 1] += tc[i];
  let nm = 0,
    nn = 0;
  for (let c = 0; c < nc; c++) {
    nm += mem[c].length;
    nn += nbr[c].length;
  }
  const vb = nc * 5,
    topo = new Uint32Array(Math.max(16, vb + na * 7 + nm + nn + tc[na] * 2));
  let o = vb + na * 7;
  const cinfo = new Float32Array(Math.max(1, nc) * 4);
  for (let c = 0; c < nc; c++) {
    topo[c * 5] = o;
    for (const v of mem[c]) topo[o++] = v;
    topo[c * 5 + 1] = o;
    topo[c * 5 + 2] = o;
    for (const d of nbr[c]) topo[o++] = d;
    topo[c * 5 + 3] = o;
    topo[c * 5 + 4] = seeds[c];
    for (let k = 0; k < 3; k++) cinfo[c * 4 + k] = C0[c * 3 + k] - S[c * 3 + k];
  }
  const info = new Float32Array(Math.max(1, na) * 8);
  const fill = new Uint32Array(na);
  const ring = nbr.map((l, c) => {
    const s = new Set([c, ...l]);
    for (const d of l) for (const e of nbr[d]) s.add(e);
    return [...s];
  });
  for (let i = 0; i < na; i++) {
    const v = list[i],
      c = own[v],
      b = vb + i * 7;
    topo[b] = v;
    topo[b + 1] = o + tc[i] * 2;
    topo[b + 2] = o + tc[i + 1] * 2;
    fill[i] = topo[b + 1];
    const cand = ring[c]
      .map((d) => [d, Math.hypot(P[v * 3] - C0[d * 3], P[v * 3 + 1] - C0[d * 3 + 1], P[v * 3 + 2] - C0[d * 3 + 2])])
      .sort((x, y) => x[1] - y[1]);
    const cut = Math.min(2.2 * radius, cand.length > 4 ? cand[4][1] : 1e9);
    let sum = 0;
    const w = [0, 0, 0, 0];
    for (let k = 0; k < 4 && k < cand.length; k++) {
      const t = Math.max(0, 1 - cand[k][1] / cut);
      w[k] = t * t;
      sum += w[k];
    }
    if (sum <= 1e-8) {
      w[0] = sum = 1;
    }
    for (let k = 0; k < 4; k++) {
      topo[b + 3 + k] = k < cand.length ? cand[k][0] : c;
      info[i * 8 + k] = w[k] / sum;
    }
    info[i * 8 + 7] = mask[v];
  }
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const v = I[t + k];
      if (v >= ns || slot[v] < 0) continue;
      const i = slot[v],
        a = I[t + ((k + 1) % 3)],
        b = I[t + ((k + 2) % 3)];
      topo[fill[i]++] = a;
      topo[fill[i]++] = b;
      const ux = P[a * 3] - P[v * 3],
        uy = P[a * 3 + 1] - P[v * 3 + 1],
        uz = P[a * 3 + 2] - P[v * 3 + 2],
        wx = P[b * 3] - P[v * 3],
        wy = P[b * 3 + 1] - P[v * 3 + 1],
        wz = P[b * 3 + 2] - P[v * 3 + 2];
      info[i * 8 + 4] += uy * wz - uz * wy;
      info[i * 8 + 5] += uz * wx - ux * wz;
      info[i * 8 + 6] += ux * wy - uy * wx;
    }
  for (let i = 0; i < na; i++) {
    const l = Math.hypot(info[i * 8 + 4], info[i * 8 + 5], info[i * 8 + 6]);
    for (let k = 4; k < 7; k++) info[i * 8 + k] = l > 1e-12 ? info[i * 8 + k] / l : 0;
  }
  return { nc, na, vb, topo, info, cinfo, iters: ITERS, limit: 1.6 * radius };
}

export function relaxCPU(R, O, Q, rot) {
  const { nc, na, vb, topo: t, info, cinfo } = R;
  const C = new Float32Array(nc * 3);
  for (let c = 0; c < nc; c++) {
    const a = t[c * 5],
      b = t[c * 5 + 1];
    for (let e = a; e < b; e++) for (let k = 0; k < 3; k++) C[c * 3 + k] += O[t[e] * 3 + k] / (b - a);
  }
  let S = C.slice(),
    T = C.slice();
  for (let it = 0; it < R.iters; it++) {
    for (let c = 0; c < nc; c++) {
      const a = t[c * 5 + 2],
        b = t[c * 5 + 3];
      for (let k = 0; k < 3; k++) {
        if (a === b) {
          T[c * 3 + k] = S[c * 3 + k];
          continue;
        }
        let s = 0;
        for (let e = a; e < b; e++) s += S[t[e] * 3 + k];
        T[c * 3 + k] = S[c * 3 + k] + LAMBDA * (s / (b - a) - S[c * 3 + k]);
      }
    }
    [S, T] = [T, S];
  }
  for (let c = 0; c < nc; c++) {
    const r = t[c * 5 + 4] * 4,
      d = rot(Q[r], Q[r + 1], Q[r + 2], Q[r + 3], cinfo[c * 4], cinfo[c * 4 + 1], cinfo[c * 4 + 2]);
    for (let k = 0; k < 3; k++) C[c * 3 + k] = S[c * 3 + k] + d[k] - C[c * 3 + k];
    const l = Math.hypot(C[c * 3], C[c * 3 + 1], C[c * 3 + 2]),
      f = 1 / Math.sqrt(1 + (l / R.limit) ** 2);
    for (let k = 0; k < 3; k++) C[c * 3 + k] *= f;
  }
  for (let i = 0; i < na; i++) {
    const b = vb + i * 7,
      v = t[b],
      m = info[i * 8 + 7];
    for (let j = 0; j < 4; j++) {
      const c = t[b + 3 + j],
        w = info[i * 8 + j] * m;
      for (let k = 0; k < 3; k++) O[v * 3 + k] += w * C[c * 3 + k];
    }
  }
  return O;
}
