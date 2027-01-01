export function rasterUV(I, uv, size, put, ok) {
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    if (ok && !ok(a, b, c)) continue;
    const x0 = uv[a * 2] * size,
      y0 = uv[a * 2 + 1] * size,
      x1 = uv[b * 2] * size,
      y1 = uv[b * 2 + 1] * size,
      x2 = uv[c * 2] * size,
      y2 = uv[c * 2 + 1] * size;
    const den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (!den) continue;
    const i0 = Math.max(0, Math.floor(Math.min(x0, x1, x2))),
      i1 = Math.min(size - 1, Math.ceil(Math.max(x0, x1, x2))),
      j0 = Math.max(0, Math.floor(Math.min(y0, y1, y2))),
      j1 = Math.min(size - 1, Math.ceil(Math.max(y0, y1, y2)));
    if ((i1 - i0) * (j1 - j0) > size * size) continue;
    const inv = 1 / den,
      eps = -0.5 / Math.max(1, Math.sqrt(Math.abs(den)));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = i + 0.5 - x2,
          py = j + 0.5 - y2,
          wa = ((y1 - y2) * px + (x2 - x1) * py) * inv,
          wb = ((y2 - y0) * px + (x0 - x2) * py) * inv,
          wc = 1 - wa - wb;
        if (wa < eps || wb < eps || wc < eps) continue;
        put(j * size + i, a, b, c, wa, wb, wc);
      }
  }
}
export function dilate(A, hit, size, k, passes) {
  let front = [];
  for (let p = 0; p < hit.length; p++) if (hit[p]) front.push(p);
  for (let s = 0; s < passes && front.length; s++) {
    const next = [];
    for (const p of front) {
      const i = p % size;
      for (let d = 0; d < 4; d++) {
        const q =
          d === 0 ? (i > 0 ? p - 1 : -1) : d === 1 ? (i < size - 1 ? p + 1 : -1) : d === 2 ? p - size : p + size;
        if (q < 0 || q >= hit.length || hit[q]) continue;
        hit[q] = 1;
        for (let c = 0; c < k; c++) A[q * k + c] = A[p * k + c];
        next.push(q);
      }
    }
    front = next;
  }
}
function uvUsable(uv, I) {
  if (!uv) return false;
  for (let i = 0; i < I.length; i++) {
    const u = uv[I[i] * 2],
      v = uv[I[i] * 2 + 1];
    if (!(u >= -1e-3 && u <= 1.001 && v >= -1e-3 && v <= 1.001)) return false;
  }
  const S = 128,
    cnt = new Uint16Array(S * S);
  let area = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 2,
      b = I[t + 1] * 2,
      c = I[t + 2] * 2;
    area += 0.5 * Math.abs((uv[b] - uv[a]) * (uv[c + 1] - uv[a + 1]) - (uv[c] - uv[a]) * (uv[b + 1] - uv[a + 1]));
    const x = Math.min(S - 1, (((uv[a] + uv[b] + uv[c]) / 3) * S) | 0),
      y = Math.min(S - 1, (((uv[a + 1] + uv[b + 1] + uv[c + 1]) / 3) * S) | 0);
    if (cnt[y * S + x] < 65535) cnt[y * S + x]++;
  }
  let used = 0;
  for (const c of cnt) if (c) used++;
  return area > 0.1 && area < 1.05 && area < (used / (S * S)) * 1.6 + 0.05;
}
export function atlasFor(mesh, o = {}) {
  const P = o.positions || mesh.positions,
    I = mesh.indices,
    n = P.length / 3,
    T = I.length / 3;
  const triA = new Float32Array(T),
    ax = new Uint8Array(T);
  let total = 0;
  for (let t = 0; t < T; t++) {
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      c = I[t * 3 + 2] * 3,
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx,
      X = Math.abs(x),
      Y = Math.abs(y) * 1.15,
      Z = Math.abs(z);
    triA[t] = 0.5 * Math.hypot(x, y, z);
    total += triA[t];
    ax[t] = Y >= X && Y >= Z ? (y > 0 ? 2 : 3) : X >= Z ? (x > 0 ? 0 : 1) : z > 0 ? 4 : 5;
  }
  const own = o.uv || mesh.uvs;
  if (o.own !== false && (o.uv || uvUsable(own, I))) {
    let ua = 0;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 2,
        b = I[t + 1] * 2,
        c = I[t + 2] * 2;
      ua +=
        0.5 * Math.abs((own[b] - own[a]) * (own[c + 1] - own[a + 1]) - (own[c] - own[a]) * (own[b + 1] - own[a + 1]));
    }
    return {
      uv: Float32Array.from(own),
      chart: new Int32Array(n),
      charts: 1,
      own: true,
      cover: 1,
      scale: Math.sqrt(ua / (total || 1)),
    };
  }
  const par = new Int32Array(T);
  for (let t = 0; t < T; t++) par[t] = t;
  const f = (x) => {
    while (par[x] !== x) {
      par[x] = par[par[x]];
      x = par[x];
    }
    return x;
  };
  const last = new Int32Array(n * 6).fill(-1);
  for (let t = 0; t < T; t++)
    for (let k = 0; k < 3; k++) {
      const s = I[t * 3 + k] * 6 + ax[t];
      if (last[s] >= 0) {
        const r = f(last[s]),
          q = f(t);
        if (r !== q) par[q] = r;
      }
      last[s] = t;
    }
  const id = new Int32Array(T).fill(-1),
    C = [];
  for (let t = 0; t < T; t++) {
    const r = f(t);
    if (id[r] < 0) {
      id[r] = C.length;
      C.push({ ax: ax[t], area: 0, lo: [Infinity, Infinity], hi: [-Infinity, -Infinity], d0: Infinity, d1: -Infinity });
    }
    const c = C[id[r]],
      A = c.ax >> 1,
      u = (A + 1) % 3,
      v = (A + 2) % 3;
    c.area += triA[t];
    for (let k = 0; k < 3; k++) {
      const p = I[t * 3 + k] * 3;
      c.lo[0] = Math.min(c.lo[0], P[p + u]);
      c.hi[0] = Math.max(c.hi[0], P[p + u]);
      c.lo[1] = Math.min(c.lo[1], P[p + v]);
      c.hi[1] = Math.max(c.hi[1], P[p + v]);
    }
  }
  const chart = new Int32Array(n).fill(-1),
    minA = total * (o.minChart ?? 0.0005);
  for (let t = 0; t < T; t++) {
    const c = id[f(t)];
    if (C[c].area < minA || (C[c].ax === 3 && o.under === false)) continue;
    for (let k = 0; k < 3; k++) {
      const v = I[t * 3 + k];
      if (chart[v] < 0 || C[c].area > C[chart[v]].area) chart[v] = c;
    }
  }
  const used = [...new Set(chart)]
    .filter((c) => c >= 0)
    .sort((a, b) => C[b].hi[1] - C[b].lo[1] - (C[a].hi[1] - C[a].lo[1]));
  let box = 0,
    big = 0;
  for (const c of used) {
    const w = C[c].hi[0] - C[c].lo[0],
      h = C[c].hi[1] - C[c].lo[1];
    box += w * h;
    big = Math.max(big, w, h);
  }
  const size = o.size || 1024,
    pad = o.pad || 4;
  let side = Math.max(Math.sqrt(box) * 1.1, big * 1.05) || 1;
  for (let it = 0; it < 30; it++) {
    const g = (pad / size) * side;
    let x = g,
      y = g,
      row = 0,
      fits = true;
    for (const c of used) {
      const w = C[c].hi[0] - C[c].lo[0],
        h = C[c].hi[1] - C[c].lo[1];
      if (x + w + g > side) {
        x = g;
        y += row + g;
        row = 0;
      }
      if (y + h + g > side || x + w + g > side) {
        fits = false;
        break;
      }
      C[c].x = x;
      C[c].y = y;
      x += w + g;
      row = Math.max(row, h);
    }
    if (fits) break;
    side *= 1.08;
  }
  const uv = new Float32Array(n * 2);
  for (let v = 0; v < n; v++) {
    if (chart[v] < 0) continue;
    const c = C[chart[v]],
      A = c.ax >> 1;
    uv[v * 2] = (c.x + P[v * 3 + ((A + 1) % 3)] - c.lo[0]) / side;
    uv[v * 2 + 1] = (c.y + P[v * 3 + ((A + 2) % 3)] - c.lo[1]) / side;
  }
  let cov = 0;
  for (let t = 0; t < T; t++) {
    const c = chart[I[t * 3]];
    if (c >= 0 && c === chart[I[t * 3 + 1]] && c === chart[I[t * 3 + 2]]) cov += triA[t];
  }
  return { uv, chart, charts: used.length, own: false, cover: cov / (total || 1), scale: 1 / side };
}
const u8 = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);
export function bakeMaps(dense, cage, o = {}) {
  const F = o.field || (dense.baked && dense.baked.field),
    P = dense.positions,
    N = dense.normals,
    I = dense.indices;
  let size = o.size || 0;
  const at = atlasFor(dense, { positions: F ? F.R : P, uv: o.uv, own: o.own, size: size || 1024 });
  if (at.cover < (o.minCover ?? 0.3)) return null;
  if (!size) {
    const want = 1 / at.scale / (o.texel || (F ? F.edge * 0.7 : 1));
    size = Math.min(o.maxSize || 1024, want > 700 ? 1024 : want > 350 ? 512 : 256);
  }
  if (o.maxTexel && 1 / at.scale / size > o.maxTexel) return null;
  const M = size * size,
    acc = new Float32Array(M * 6),
    H = dense.horizon,
    hacc = H ? new Float32Array(M * 8) : null,
    wsum = new Float32Array(M);
  const { uv, chart } = at,
    cav = dense.cavity,
    ao = dense.ao,
    ro = dense.roughness;
  rasterUV(
    I,
    uv,
    size,
    (p, a, b, c, wa, wb, wc) => {
      wa = Math.max(wa, 0);
      wb = Math.max(wb, 0);
      wc = Math.max(wc, 0);
      const s = wa + wb + wc || 1;
      wa /= s;
      wb /= s;
      wc /= s;
      const q = p * 6;
      wsum[p] += 1;
      for (let k = 0; k < 3; k++) acc[q + k] += N[a * 3 + k] * wa + N[b * 3 + k] * wb + N[c * 3 + k] * wc;
      acc[q + 3] += ao ? ao[a] * wa + ao[b] * wb + ao[c] * wc : 1;
      acc[q + 4] += ro ? ro[a] * wa + ro[b] * wb + ro[c] * wc : 0;
      acc[q + 5] += cav ? cav[a] * wa + cav[b] * wb + cav[c] * wc : 1;
      if (H) for (let k = 0; k < 8; k++) hacc[p * 8 + k] += H[a * 8 + k] * wa + H[b * 8 + k] * wb + H[c * 8 + k] * wc;
    },
    at.own ? null : (a, b, c) => chart[a] >= 0 && chart[a] === chart[b] && chart[a] === chart[c],
  );
  const normal = new Uint8Array(M * 4),
    orm = new Uint8Array(M * 4),
    hit = new Uint8Array(M),
    h0 = H ? new Uint8Array(M * 4) : null,
    h1 = H ? new Uint8Array(M * 4) : null;
  for (let p = 0; p < M; p++) {
    const w = wsum[p],
      q = p * 6,
      r = p * 4;
    if (!w) {
      orm[r] = 255;
      orm[r + 2] = 255;
      orm[r + 3] = 255;
      normal[r] = normal[r + 1] = normal[r + 2] = 128;
      continue;
    }
    hit[p] = 1;
    for (let k = 0; k < 3; k++) normal[r + k] = u8((acc[q + k] / w) * 0.5 + 0.5);
    normal[r + 3] = 255;
    orm[r] = u8(acc[q + 3] / w);
    orm[r + 1] = u8(acc[q + 4] / w);
    orm[r + 2] = u8(acc[q + 5] / w);
    orm[r + 3] = 255;
    if (H)
      for (let k = 0; k < 4; k++) {
        h0[r + k] = u8(hacc[p * 8 + k] / w);
        h1[r + k] = u8(hacc[p * 8 + 4 + k] / w);
      }
  }
  const layers = [normal, orm, h0, h1].filter(Boolean);
  for (const L of layers) dilate(L, hit.slice(), size, 4, 4);
  const out = {
    size,
    uv,
    chart: at.own ? null : chart,
    own: at.own,
    cover: at.cover,
    texel: 1 / at.scale / size,
    normal,
    orm,
  };
  if (H) {
    out.horizon = h0;
    out.horizon2 = h1;
  }
  return out;
}
const DIRS = [
  [0, 1, 0],
  [0.7, 0.7, 0],
  [-0.7, 0.7, 0],
  [0, 0.7, 0.7],
  [0, 0.7, -0.7],
  [-0.64, 0.42, -0.64],
  [0.6, -0.5, 0.6],
];
export function levelStats(mesh, I = mesh.indices) {
  const P = mesh.positions,
    N = mesh.normals,
    cav = mesh.cavity,
    ao = mesh.ao,
    H = mesh.horizon,
    R = mesh.roughness;
  let A = 0,
    occ = 0,
    dif = 0,
    spread = 0,
    vis = 0,
    ro = 0;
  const st = 3 * Math.max(1, (I.length / 3 / 200000) | 0);
  for (let t = 0; t < I.length; t += st) {
    const i = I[t],
      j = I[t + 1],
      k = I[t + 2],
      a = i * 3,
      b = j * 3,
      c = k * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const w = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    if (!w) continue;
    let x = N[a] + N[b] + N[c],
      y = N[a + 1] + N[b + 1] + N[c + 1],
      z = N[a + 2] + N[b + 2] + N[c + 2];
    const l = Math.hypot(x, y, z) || 1;
    spread += w * (1 - l / 3);
    x /= l;
    y /= l;
    z /= l;
    let d = 0;
    for (const L of DIRS) d += Math.max(0, x * L[0] + y * L[1] + z * L[2]);
    A += w;
    dif += w * d;
    occ += w * ((cav ? (cav[i] + cav[j] + cav[k]) / 3 : 1) * (ao ? (ao[i] + ao[j] + ao[k]) / 3 : 1));
    if (R) ro += (w * (R[i] + R[j] + R[k])) / 3;
    if (H) {
      let s = 0;
      for (let q = 0; q < 8; q++) {
        const h = (H[i * 8 + q] + H[j * 8 + q] + H[k * 8 + q]) / 3;
        s += h > 0.42 ? 0 : 1;
      }
      vis += (w * s) / 8;
    } else vis += w;
  }
  A = A || 1;
  return {
    area: A / 2,
    occlusion: occ / A,
    diffuse: dif / A / DIRS.length,
    spread: spread / A,
    vis: vis / A,
    rough: ro / A,
  };
}
function lostSpread(mesh, cells) {
  const F = mesh.baked && mesh.baked.field,
    RN = F ? F.RN : mesh.restN || null;
  const P = mesh.positions,
    N = mesh.normals,
    I = mesh.indices,
    st = Math.max(1, (I.length / 60000) | 0);
  return cells.map((cell) => {
    if (!(cell > 0)) return 0;
    const G = new Map();
    for (let t = 0; t < I.length; t += 3 * st) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const fx = uy * vz - uz * vy,
        fy = uz * vx - ux * vz,
        fz = ux * vy - uy * vx,
        w = Math.hypot(fx, fy, fz);
      if (!w) continue;
      const X = Math.abs(fx),
        Y = Math.abs(fy),
        Z = Math.abs(fz),
        side = X > Y && X > Z ? (fx > 0 ? 0 : 1) : Y > Z ? (fy > 0 ? 2 : 3) : fz > 0 ? 4 : 5;
      const key =
        ((Math.floor(P[a] / cell) * 73856093) ^
          (Math.floor(P[a + 1] / cell) * 19349663) ^
          (Math.floor(P[a + 2] / cell) * 83492791) ^
          (side * 8349)) |
        0;
      let g = G.get(key);
      if (!g) G.set(key, (g = [0, 0, 0, 0]));
      if (RN) {
        g[0] += (N[a] - RN[a]) * w;
        g[1] += (N[a + 1] - RN[a + 1]) * w;
        g[2] += (N[a + 2] - RN[a + 2]) * w;
        g[4] = (g[4] || 0) + w * ((N[a] - RN[a]) ** 2 + (N[a + 1] - RN[a + 1]) ** 2 + (N[a + 2] - RN[a + 2]) ** 2);
      } else {
        g[0] += N[a] * w;
        g[1] += N[a + 1] * w;
        g[2] += N[a + 2] * w;
      }
      g[3] += w;
    }
    let s = 0,
      W = 0;
    for (const g of G.values()) {
      s += RN
        ? 0.5 * Math.max(0, g[4] - (g[0] ** 2 + g[1] ** 2 + g[2] ** 2) / g[3])
        : g[3] - Math.hypot(g[0], g[1], g[2]);
      W += g[3];
    }
    return W ? Math.max(0, s / W) : 0;
  });
}
export function matchLevels(dense, red, o = {}) {
  if (!red || !red.levels || !dense.normals) return null;
  let lists;
  if (red.mode === 'clusters' && red.h) {
    const h = red.h,
      U = h.u32 || new Uint32Array(h.data.buffer, h.data.byteOffset, h.data.length),
      depth = red.levels.length;
    const err = new Float64Array(depth);
    for (let i = 0; i < h.count; i++) {
      const l = Math.min(depth - 1, h.level[i]);
      err[l] = Math.max(err[l], h.data[i * 16 + 12]);
    }
    lists = Array.from(err, (e, l) => {
      if (!l) return { I: dense.indices, error: 0 };
      const E = e * 0.5;
      let n = 0;
      const pick = [];
      for (let i = 0; i < h.count; i++)
        if (h.data[i * 16 + 12] <= E && h.data[i * 16 + 13] > E) {
          pick.push(i);
          n += U[i * 16 + 15];
        }
      const I = new Uint32Array(n);
      n = 0;
      for (const i of pick) {
        I.set(h.indices.subarray(U[i * 16 + 14], U[i * 16 + 14] + U[i * 16 + 15]), n);
        n += U[i * 16 + 15];
      }
      return { I, error: E };
    });
  } else
    lists = red.levels.map((L) => ({
      I: L.mesh ? null : L.indices || dense.indices,
      error: (L.measured && L.measured.geometry) || L.error || 0,
    }));
  const s0 = levelStats(dense, dense.indices),
    e0 = Math.sqrt((s0.area / (dense.indices.length / 3)) * 2.3);
  const grain = lists.map((l, i) => (i && l.I && l.I.length ? e0 * Math.sqrt(dense.indices.length / l.I.length) : 0));
  const lost = lostSpread(dense, grain),
    base = 0,
    k = o.strength ?? 1,
    kr = o.rough ?? 1;
  const cl = (x, a, b) => Math.min(b, Math.max(a, x));
  const out = lists.map((l, i) => {
    if (!i || !l.I || !l.I.length)
      return { gain: 1, light: 1, rough: 0, spread: 0, vis: 1, coarse: i ? 1 : 0, error: l.error };
    const s = levelStats(dense, l.I),
      v = Math.max(0, lost[i] - base);
    const spread = cl((v / Math.max(1 - v, 0.5)) * kr, 0, 0.08),
      r0 = o.base ?? 0.3,
      a2 = r0 ** 4;
    return {
      gain: 1 + (cl(s0.occlusion / Math.max(s.occlusion, 1e-3), 0.85, 1.2) - 1) * k,
      light: 1 + (cl(s0.diffuse / Math.max(s.diffuse, 1e-3), 0.95, 1.05) - 1) * k * 0.5,
      vis: 1 + (cl(s0.vis / Math.max(s.vis, 1e-3), 0.85, 1.2) - 1) * k,
      spread,
      rough: Math.sqrt(Math.sqrt(a2 + spread)) - r0,
      coarse: 1,
      error: l.error,
    };
  });
  dense.match = red.match = out;
  return out;
}
