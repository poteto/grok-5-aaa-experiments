import { reshape } from './shape.js';
import { vessels, relief } from './room.js';
export const GW = 14,
  SW = 26;

export function octD(w) {
  let x = Math.max(-1, ((w << 16) >> 16) / 32767),
    y = Math.max(-1, (w >> 16) / 32767);
  const z = 1 - Math.abs(x) - Math.abs(y),
    t = Math.max(-z, 0);
  x += x >= 0 ? -t : t;
  y += y >= 0 ? -t : t;
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}
export function octE(x, y, z) {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let a = x / l,
    b = y / l;
  if (z < 0) {
    const oa = a;
    a = (1 - Math.abs(b)) * (oa >= 0 ? 1 : -1);
    b = (1 - Math.abs(oa)) * (b >= 0 ? 1 : -1);
  }
  return ((Math.round(a * 32767) & 0xffff) | ((Math.round(b * 32767) & 0xffff) << 16)) >>> 0;
}
const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
export function half(x) {
  f32[0] = x;
  const b = u32[0],
    s = (b >>> 16) & 0x8000,
    e = ((b >>> 23) & 255) - 112,
    m = b & 0x7fffff;
  if (e <= 0) return s;
  if (e > 30) return s | 0x7bff;
  return s | (e << 10) | (m >>> 13);
}
const h2 = (a, b) => (half(a) | (half(b) << 16)) >>> 0;
const hash = (x) => {
  let h = Math.imul(x ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

export function prepare(pack, U, v0, kinds, opt = {}) {
  const { F, I, nv, ni } = pack,
    nt = ni / 3;
  const surfOf = (v) => (pack.U[v * GW + 6] >>> 24 >= 66 ? Math.round(F[v * GW + 9]) : -1);
  const triK = new Int16Array(nt).fill(-1),
    triC = new Int32Array(nt);
  let count = 0;
  pack.H.chunks.forEach((c, ci) => {
    if (c.kind !== 0) return;
    for (let t = c.i0 / 3; t < (c.i0 + c.ni) / 3; t++) {
      const k = kinds[surfOf(I[t * 3])];
      if (k) {
        triK[t] = k.slot;
        triC[t] = ci;
        count++;
      }
    }
  });
  if (!count) return null;
  const specs = [];
  for (const s in kinds) specs[kinds[s].slot] = kinds[s];
  const map = new Int32Array(nv).fill(-1),
    src = [],
    tris = new Int32Array(count);
  let n = 0;
  for (let t = 0; t < nt; t++)
    if (triK[t] >= 0) {
      tris[n++] = t;
      for (let e = 0; e < 3; e++) {
        const v = I[t * 3 + e];
        if (map[v] < 0) {
          map[v] = src.length;
          src.push(v);
        }
      }
    }
  const na = src.length;
  const P = new Float32Array(na * 3),
    N = new Float32Array(na * 3),
    UV = new Float32Array(na * 2);
  for (let a = 0; a < na; a++) {
    const o = (v0 + src[a]) * GW,
      G = new Float32Array(U.buffer, U.byteOffset + o * 4, 6);
    P[a * 3] = G[0];
    P[a * 3 + 1] = G[1];
    P[a * 3 + 2] = G[2];
    UV[a * 2] = G[4];
    UV[a * 2 + 1] = G[5];
    N.set(octD(U[o + 3]), a * 3);
  }
  const T = new Int32Array(count * 3);
  for (let i = 0; i < count; i++) for (let e = 0; e < 3; e++) T[i * 3 + e] = map[I[tris[i] * 3 + e]];
  const par = new Int32Array(na);
  for (let i = 0; i < na; i++) par[i] = i;
  const find = (x) => {
    while (par[x] !== x) {
      par[x] = par[par[x]];
      x = par[x];
    }
    return x;
  };
  for (let i = 0; i < count; i++) {
    const r = find(T[i * 3]);
    par[find(T[i * 3 + 1])] = r;
    par[find(T[i * 3 + 2])] = r;
  }
  const pid = new Int32Array(na).fill(-1),
    pieces = [],
    vp = new Int32Array(na);
  for (let a = 0; a < na; a++) {
    const r = find(a);
    if (pid[r] < 0) {
      pid[r] = pieces.length;
      pieces.push({
        id: pieces.length,
        k: kinds[surfOf(src[a])],
        lo: [9, 9, 9],
        hi: [-9, -9, -9],
        u0: 1e9,
        u1: -1e9,
        v0: 1e9,
        v1: -1e9,
        n: 0,
        area: 0,
        uva: 0,
        su: 0,
        sv: 0,
        tris: [],
        seed: hash(src[a] * 7 + 3),
      });
    }
    const p = pieces[(vp[a] = pid[r])];
    for (let k = 0; k < 3; k++) {
      p.lo[k] = Math.min(p.lo[k], P[a * 3 + k]);
      p.hi[k] = Math.max(p.hi[k], P[a * 3 + k]);
    }
    p.u0 = Math.min(p.u0, UV[a * 2]);
    p.u1 = Math.max(p.u1, UV[a * 2]);
    p.v0 = Math.min(p.v0, UV[a * 2 + 1]);
    p.v1 = Math.max(p.v1, UV[a * 2 + 1]);
  }
  const weld = new Int32Array(na),
    W = new Map();
  let nw = 0;
  for (let a = 0; a < na; a++) {
    const key =
      ((Math.round(P[a * 3] * 2e4) + 65536) * 32768 + (Math.round(P[a * 3 + 1] * 2e4) & 32767)) * 131072 +
      (Math.round(P[a * 3 + 2] * 2e4) + 100000);
    let w = W.get(key);
    if (w === undefined) {
      w = nw++;
      W.set(key, w);
    }
    weld[a] = w;
  }
  const WN = new Float32Array(nw * 3),
    seam = new Uint8Array(nw),
    first = new Int32Array(nw).fill(-1),
    crease = new Uint8Array(nw);
  for (let a = 0; a < na; a++) {
    const w = weld[a];
    for (let k = 0; k < 3; k++) WN[w * 3 + k] += N[a * 3 + k];
    const b = first[w];
    if (b < 0) {
      first[w] = a;
      continue;
    }
    if (Math.abs(UV[a * 2] - UV[b * 2]) + Math.abs(UV[a * 2 + 1] - UV[b * 2 + 1]) > 1e-3) seam[w] = 1;
    if (N[a * 3] * N[b * 3] + N[a * 3 + 1] * N[b * 3 + 1] + N[a * 3 + 2] * N[b * 3 + 2] < 0.8) crease[w] = 1;
  }
  for (let w = 0; w < nw; w++) {
    const l = Math.hypot(WN[w * 3], WN[w * 3 + 1], WN[w * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) WN[w * 3 + k] /= l;
  }
  const edges = new Map();
  const ek = (a, b) => (a < b ? a * 1048576 + b : b * 1048576 + a);
  for (let i = 0; i < count; i++) {
    const p = pieces[vp[T[i * 3]]];
    p.n++;
    p.tris.push(i);
    const a = T[i * 3],
      b = T[i * 3 + 1],
      c = T[i * 3 + 2];
    const e1 = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]],
      e2 = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]];
    const ar =
      Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]) / 2;
    const du1 = UV[b * 2] - UV[a * 2],
      dv1 = UV[b * 2 + 1] - UV[a * 2 + 1],
      du2 = UV[c * 2] - UV[a * 2],
      dv2 = UV[c * 2 + 1] - UV[a * 2 + 1],
      det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) > 1e-9 && ar > 1e-10) {
      p.area += ar;
      p.uva += Math.abs(det) / 2;
      p.su +=
        ar *
        Math.hypot(
          (e1[0] * dv2 - e2[0] * dv1) / det,
          (e1[1] * dv2 - e2[1] * dv1) / det,
          (e1[2] * dv2 - e2[2] * dv1) / det,
        );
      p.sv +=
        ar *
        Math.hypot(
          (e2[0] * du1 - e1[0] * du2) / det,
          (e2[1] * du1 - e1[1] * du2) / det,
          (e2[2] * du1 - e1[2] * du2) / det,
        );
    }
    for (const [x, y] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const k = ek(weld[x], weld[y]);
      edges.set(k, (edges.get(k) || 0) + 1);
    }
  }
  const open = new Uint8Array(nw);
  for (const [k, m] of edges)
    if (m === 1) {
      open[Math.floor(k / 1048576)] = 1;
      open[k % 1048576] = 1;
    }
  for (let a = 0; a < na; a++) if (open[weld[a]]) pieces[vp[a]].open = true;
  const rad = new Float32Array(na);
  const rings = new Map();
  for (let a = 0; a < na; a++) {
    const k = vp[a] * 8192 + Math.round(UV[a * 2 + 1] * 512 + 2048);
    let r = rings.get(k);
    if (!r) rings.set(k, (r = [0, 0, 0, 0, []]));
    r[0] += P[a * 3];
    r[1] += P[a * 3 + 1];
    r[2] += P[a * 3 + 2];
    r[3]++;
    r[4].push(a);
  }
  for (const r of rings.values()) {
    const c = [r[0] / r[3], r[1] / r[3], r[2] / r[3]];
    let s = 0;
    for (const a of r[4]) s += Math.hypot(P[a * 3] - c[0], P[a * 3 + 1] - c[1], P[a * 3 + 2] - c[2]);
    s /= r[3];
    for (const a of r[4]) rad[a] = r[3] >= 4 ? s : 0;
  }
  for (const s of specs) {
    s.area = 0;
    s.su = 0;
    s.sv = 0;
  }
  for (const p of pieces) {
    const s = p.k;
    s.area += p.area;
    s.su += p.su;
    s.sv += p.sv;
    p.edge = Math.sqrt((p.area / Math.max(1, p.n)) * 2.3) || 0.004;
    p.L = Math.max(1, Math.min(s.maxL || 3, Math.round(Math.log2(p.edge / s.edge))));
    let ao = 0;
    for (const i of p.tris) ao += U[(v0 + src[T[i * 3]]) * GW + 8] & 255;
    p.ao = ao / Math.max(1, p.n) / 255;
    if (p.ao < (s.buried ?? 0.2) && s.mode !== 4) p.L = 1;
    else if (s.mode === 1 && p.ao < 0.35) p.L = Math.min(p.L, 2);
    if (s.mode === 4) p.L = Math.min(p.L, 2);
    if (s.mode === 4 && p.v0 >= 0.4 && p.v1 <= 0.5 && p.n > 500) p.L = 3;
    if (s.mode === 2 && p.ao >= 0.17) p.L = p.v0 > 0.28 || p.ao < 0.35 ? 2 : 3;
    if (s.fit) p.L = Math.max(0, Math.min(s.maxL, Math.ceil(Math.log2(p.edge / s.fit) - 0.25)));
    p.size = Math.max(p.hi[0] - p.lo[0], p.hi[1] - p.lo[1], p.hi[2] - p.lo[2]);
  }
  for (const s of specs) {
    s.mu = s.area ? s.su / s.area : 0.1;
    s.mv = s.area ? s.sv / s.area : 0.1;
  }
  const G = { P, N, UV, T, pieces, vp, na, count, vessel: null };
  let RK = null;
  try {
    if (opt.room !== 0) G.vessel = vessels(pack, U, v0, kinds);
  } catch (e) {
    console.warn('dense produce: vessels not read (' + e + ')');
  }
  const SH = reshape(G, opt);
  try {
    if (opt.room !== 0) RK = relief(G, SH.D, G.vessel);
  } catch (e) {
    console.warn('dense produce: relief not held at contacts (' + e + ')');
  }
  if (RK) {
    const W2 = new Float32Array(nw).fill(1);
    for (let a = 0; a < na; a++) W2[weld[a]] = Math.min(W2[weld[a]], RK[a]);
    for (let a = 0; a < na; a++) RK[a] = W2[weld[a]];
  }
  const SV = new Uint32Array(na * SW),
    SF = new Float32Array(SV.buffer);
  for (let a = 0; a < na; a++) {
    const o = a * SW,
      so = (v0 + src[a]) * GW,
      w = weld[a],
      p = pieces[vp[a]],
      s = p.k;
    for (let k = 0; k < GW; k++) SV[o + k] = U[so + k];
    const mv = SH.moved[p.id];
    SV[o + 14] =
      mv && s.mode !== 4
        ? octE(SH.N2[a * 3], SH.N2[a * 3 + 1], SH.N2[a * 3 + 2])
        : octE(WN[w * 3], WN[w * 3 + 1], WN[w * 3 + 2]);
    SF[o + 20] = SH.D[a * 3];
    SF[o + 21] = SH.D[a * 3 + 1];
    SF[o + 22] = SH.D[a * 3 + 2];
    SV[o + 23] = mv ? octE(SH.N2[a * 3], SH.N2[a * 3 + 1], SH.N2[a * 3 + 2]) : SV[o + 3];
    SF[o + 24] = SH.CT[a];
    SF[o + 25] = SH.PH[a];
    let wt = 1,
      sm = s.smooth ?? 0.7;
    if (open[w] && !s.keepOpen) {
      wt = s.openW ?? 0;
      sm = 0;
    }
    if (crease[w] && !(mv && s.mode === 2)) {
      sm = 0;
      wt *= s.creaseW ?? 0.5;
    }
    if (seam[w] && !s.wrap) wt *= s.seamW ?? 0;
    if (s.tube) wt *= Math.min(1, (rad[a] || 0.002) / s.tube);
    wt *= 1 - 0.5 * SH.CT[a];
    if (s.minSize) wt *= Math.min(1, p.size / s.minSize);
    if (RK) {
      wt *= RK[a];
      sm *= RK[a];
    }
    SV[o + 15] = h2(wt, sm);
    SF[o + 16] = (UV[a * 2] - p.u0) / Math.max(1e-5, p.u1 - p.u0);
    SF[o + 17] = (UV[a * 2 + 1] - p.v0) / Math.max(1e-5, p.v1 - p.v0);
    SV[o + 18] = h2((rad[a] || 0.004) * 1000, p.seed);
    SV[o + 19] = h2(
      Math.min(2000, (p.area ? p.su / p.area : 0.1) * (p.u1 - p.u0) * 1000),
      Math.min(2000, (p.area ? p.sv / p.area : 0.1) * (p.v1 - p.v0) * 1000),
    );
  }
  const clusters = [],
    cellOf = new Map(),
    tc = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    const p = pieces[vp[T[i * 3]]],
      key = p.id;
    let c = cellOf.get(key);
    if (!c) {
      c = { id: clusters.length, p, ch: triC[tris[i]], lo: [9, 9, 9], hi: [-9, -9, -9], n: 0, L: p.L, runs: [] };
      cellOf.set(key, c);
      clusters.push(c);
    }
    tc[i] = c.id;
    c.n++;
    for (let e = 0; e < 3; e++)
      for (let k = 0; k < 3; k++) {
        const q = T[i * 3 + e] * 3 + k,
          x = P[q],
          y = x + SH.D[q];
        c.lo[k] = Math.min(c.lo[k], x, y);
        c.hi[k] = Math.max(c.hi[k], x, y);
      }
  }
  const TR = new Uint32Array(count * 4),
    TC = new Float32Array(count * 6);
  let run = null;
  for (let i = 0; i < count; i++) {
    const c = clusters[tc[i]],
      t = tris[i];
    TR[i * 4] = T[i * 3];
    TR[i * 4 + 1] = T[i * 3 + 1];
    TR[i * 4 + 2] = T[i * 3 + 2];
    TR[i * 4 + 3] = triK[t] | (c.L << 8) | ((c.p.k.mode || 0) << 12);
    if (c.p.k.closed && !c.p.open) {
      let l = 0;
      for (let k = 0; k < 3; k++) {
        for (let e = 0; e < 3; e++) {
          TC[i * 6 + k] += (P[T[i * 3 + e] * 3 + k] + SH.D[T[i * 3 + e] * 3 + k]) / 3;
          TC[i * 6 + 3 + k] += SH.N2[T[i * 3 + e] * 3 + k];
        }
        l += TC[i * 6 + 3 + k] ** 2;
      }
      l = Math.sqrt(l);
      if (l > 2) {
        for (let k = 0; k < 3; k++) TC[i * 6 + 3 + k] /= l;
        TR[i * 4 + 3] |= 65536;
      }
    }
    if (run && run.id === c.id && run.t + run.len === t) run.len++;
    else {
      run = { t, len: 1, k: i, id: c.id };
      c.runs.push(run);
    }
  }
  const byCh = new Map();
  for (const c of clusters)
    for (const r of c.runs) {
      let L = byCh.get(c.ch);
      if (!L) byCh.set(c.ch, (L = []));
      L.push(r);
    }
  for (const L of byCh.values()) L.sort((x, y) => x.t - y.t);
  for (const p of pieces) {
    delete p.vs;
    delete p.tris;
    delete p.rings;
  }
  return { SV, TR, TC, clusters, byCh, pieces, specs, count, na };
}
