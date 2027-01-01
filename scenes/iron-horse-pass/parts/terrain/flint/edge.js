//
export const EDGE = [
  [-250, 114],
  [-197, 85],
  [-147, 54],
  [-113, 37],
  [-102, 30],
  [-96, 25],
  [-86, 22],
  [-78, 20.5],
  [-68, 18.5],
  [-60, 17.5],
  [-57, 8],
  [-46, 8],
  [-40, 12],
  [-37, 16],
  [-37, 20],
  [-26, 19],
  [-21, 26],
  [-21, 40],
  [-24, 55],
  [-30, 72],
  [-40, 94],
  [-55, 114],
  [-85, 136],
  [-115, 168],
  [-145, 205],
  [-180, 260],
];
const REGION = [...EDGE, [-400, 400], [-400, 180], EDGE[0]];
export const EDGE_BAND = 10;
export function edgeDist(x, z) {
  let best = 1e18,
    inside = false;
  for (let i = 0; i < REGION.length - 1; i++) {
    const a = REGION[i],
      b = REGION[i + 1],
      ex = b[0] - a[0],
      ez = b[1] - a[1];
    if (a[1] > z !== b[1] > z && x < a[0] + (ex * (z - a[1])) / ez) inside = !inside;
    if (i >= EDGE.length - 1) continue;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez)));
    const dx = x - a[0] - ex * t,
      dz = z - a[1] - ez * t,
      d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return (inside ? 1 : -1) * Math.sqrt(best);
}
const G0 = -420,
  GS = 4,
  GN = 160;
let grid = null;
export function dist(x, z) {
  if (!grid) {
    grid = new Float32Array(GN * GN);
    for (let k = 0; k < GN * GN; k++) grid[k] = edgeDist(G0 + (k % GN) * GS, G0 + ((k / GN) | 0) * GS);
  }
  const i = Math.round((x - G0) / GS),
    j = Math.round((z - G0) / GS);
  if (i >= 0 && j >= 0 && i < GN && j < GN) {
    const v = grid[j * GN + i];
    if (v > 14 || v < -14) return v;
  }
  return edgeDist(x, z);
}
const cx = (C, k) => C.x0 + ((k % C.nx) + 0.5) * C.cell,
  cz = (C, k) => C.z0 + (((k / C.nx) | 0) + 0.5) * C.cell;
export function measure(s, owner = s.owner) {
  const r = { owner, verts: 0, out: 0, far: 0, at: null, pieces: {}, cells: 0, cellsOut: 0 };
  for (const P of s.pieces || []) {
    const p = P?.pos;
    if (!p) continue;
    let n = 0;
    for (let i = 0; i < p.length; i += 3) {
      let d = dist(p[i], p[i + 2]);
      if (d > 0) continue;
      n++;
      if (d < -14) d = edgeDist(p[i], p[i + 2]);
      if (-d > r.far) {
        r.far = -d;
        r.at = [Math.round(p[i]), Math.round(p[i + 2])];
      }
    }
    r.verts += p.length / 3;
    r.out += n;
    if (n) r.pieces[P.name || 'piece'] = +((100 * n) / (p.length / 3)).toFixed(2);
  }
  const C = s.cover;
  if (C?.top)
    for (let k = 0; k < C.top.length; k++)
      if (C.top[k] === C.top[k]) {
        r.cells++;
        if (dist(cx(C, k), cz(C, k)) <= 0) r.cellsOut++;
      }
  r.pct = r.verts ? +((100 * r.out) / r.verts).toFixed(2) : 0;
  r.far = +r.far.toFixed(1);
  return r;
}
function groups(p, I) {
  const n = p.length / 3,
    up = new Int32Array(n),
    seen = new Map();
  for (let i = 0; i < n; i++) {
    const k =
      ((Math.round(p[i * 3] * 20) & 0x1ffff) * 0x20000 + (Math.round(p[i * 3 + 2] * 20) & 0x1ffff)) * 0x40000 +
      (Math.round(p[i * 3 + 1] * 20) & 0x3ffff);
    let s = seen.get(k);
    if (s === undefined) seen.set(k, (s = i));
    up[i] = s;
  }
  const f = (i) => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = f(I[t]);
    up[f(I[t + 1])] = a;
    up[f(I[t + 2])] = a;
  }
  const size = new Int32Array(n);
  for (let i = 0; i < n; i++) up[i] = f(i);
  for (let t = 0; t < I.length; t += 3) size[up[I[t]]]++;
  return { g: up, size };
}
function compact(P, pos, I) {
  const n = pos.length / 3,
    map = new Int32Array(n).fill(-1),
    idx = new Uint32Array(I.length);
  let m = 0;
  for (let i = 0; i < I.length; i++) {
    const v = I[i];
    if (map[v] < 0) map[v] = m++;
    idx[i] = map[v];
  }
  const Q = { ...P, idx };
  delete Q.box;
  for (const k in P) {
    const A = k === 'pos' ? pos : P[k];
    if (k === 'idx' || !ArrayBuffer.isView(A) || !A.length || A.length % n) continue;
    const w = A.length / n,
      B = new A.constructor(m * w);
    for (let v = 0; v < n; v++) if (map[v] >= 0) for (let c = 0; c < w; c++) B[map[v] * w + c] = A[v * w + c];
    Q[k] = B;
  }
  return Q;
}
const ease = (d, band) => {
  const t = Math.max(0, d / band);
  return t * t * (3 - 2 * t);
};
export function keepInside(s, heightAt, band = 6) {
  if (!s?.pieces) return s;
  let changed = false,
    sunk = false;
  const near = new Map(),
    ck = (i, j) => i * 4096 + j;
  const reach = (x, z) => near.get(ck(Math.floor(x / 2), Math.floor(z / 2))) || 0;
  const pieces = s.pieces
    .map((P) => {
      if (!P?.pos || !P.idx) return P;
      const p = P.pos,
        I = P.idx,
        n = p.length / 3,
        D = new Float32Array(n);
      let any = false;
      for (let i = 0; i < n; i++) if ((D[i] = dist(p[i * 3], p[i * 3 + 2])) <= 0) any = true;
      if (!any) return P;
      changed = true;
      const G = P.uv && P.atlas ? null : groups(p, I),
        big = (i) => !G || G.size[G.g[i]] >= 4000,
        gone = G && new Uint8Array(n);
      if (G) for (let i = 0; i < n; i++) if (D[i] <= 0 && !big(i)) gone[G.g[i]] = 1;
      const q = Float32Array.from(p);
      if (heightAt) {
        const seeds = new Set(),
          R = Math.ceil(band);
        for (let t = 0; t < I.length; t += 3) {
          const a = I[t],
            b = I[t + 1],
            c = I[t + 2];
          if (Math.min(D[a], D[b], D[c]) <= 0 && Math.max(D[a], D[b], D[c]) > 0 && big(a)) {
            const v = D[a] > 0 ? a : D[b] > 0 ? b : c;
            seeds.add(ck(Math.floor(p[v * 3] / 2), Math.floor(p[v * 3 + 2] / 2)));
          }
        }
        for (const k of seeds) {
          const a = Math.round(k / 4096),
            b = k - a * 4096;
          for (let u = -R; u <= R; u++)
            for (let v = -R; v <= R; v++) {
              const w = 1 - ease(Math.max(0, Math.hypot(u, v) * 2 - band), band),
                e = ck(a + u, b + v);
              if (w > (near.get(e) || 0)) near.set(e, w);
            }
        }
        for (let i = 0; i < n; i++)
          if (D[i] < band && big(i)) {
            const x = q[i * 3],
              z = q[i * 3 + 2],
              r = reach(x, z);
            if (!r) continue;
            const h = heightAt(x, z) - 0.3;
            q[i * 3 + 1] += (h - q[i * 3 + 1]) * (1 - ease(D[i], band)) * r;
            sunk = true;
          }
      }
      const o = new Uint32Array(I.length);
      let m = 0;
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t],
          b = I[t + 1],
          c = I[t + 2];
        if (D[a] <= 0 || D[b] <= 0 || D[c] <= 0 || (G && gone[G.g[a]])) continue;
        o[m++] = a;
        o[m++] = b;
        o[m++] = c;
      }
      return m ? compact(P, q, o.subarray(0, m)) : null;
    })
    .filter(Boolean);
  let cover = s.cover;
  const C = cover;
  if (C?.top) {
    let top = null,
      low = null;
    for (let k = 0; k < C.top.length; k++) {
      if (C.top[k] !== C.top[k]) continue;
      const x = cx(C, k),
        z = cz(C, k),
        d = dist(x, z),
        r = d > 0 && d < band && sunk ? reach(x, z) : 0;
      if (d > 0 && !r) continue;
      if (!top) {
        top = Float32Array.from(C.top);
        low = C.low ? Float32Array.from(C.low) : null;
      }
      const h = d > 0 ? heightAt(x, z) - 0.3 : 0,
        w = (1 - ease(d, band)) * r;
      if (d > 0) {
        top[k] += (h - top[k]) * w;
        if (low) low[k] += (h - low[k]) * w;
      }
      if (d <= 0 || top[k] < h + 0.4) {
        top[k] = NaN;
        if (low) low[k] = NaN;
      }
    }
    if (top) {
      cover = { ...C, top, ...(low ? { low } : {}) };
      changed = true;
    }
  }
  return changed ? { ...s, pieces, cover } : s;
}
export const treesInside = (T) => T.filter((t) => t.p4 || dist(t.x, t.z) > 0);
export function trimPiece(P) {
  const p = P.pos,
    I = P.idx,
    o = [];
  for (let t = 0; t < I.length; t += 3) {
    let k = 0;
    while (k < 3 && dist(p[I[t + k] * 3], p[I[t + k] * 3 + 2]) > 0) k++;
    if (k === 3) o.push(I[t], I[t + 1], I[t + 2]);
  }
  return o.length === I.length ? P : o.length ? compact(P, p, o) : null;
}
