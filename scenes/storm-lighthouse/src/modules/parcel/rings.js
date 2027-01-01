export const RING = { cells: 128, spacing: 0.5, levels: 13 };

export function buildRings() {
  const M = RING.cells,
    V = M + 1;
  const verts = new Float32Array(V * V * 2);
  for (let j = 0; j < V; j++)
    for (let i = 0; i < V; i++) {
      verts[(j * V + i) * 2] = i - M / 2;
      verts[(j * V + i) * 2 + 1] = j - M / 2;
    }
  const idx = [],
    sets = [];
  const emit = (hx, hz) => {
    const start = idx.length;
    for (let j = 0; j < M; j++)
      for (let i = 0; i < M; i++) {
        if (hx >= 0 && i >= hx && i < hx + M / 2 && j >= hz && j < hz + M / 2) continue;
        const a = j * V + i,
          b = a + 1,
          c = a + V,
          d = c + 1;
        if ((i + j) & 1) idx.push(a, c, b, b, c, d);
        else idx.push(a, c, d, a, d, b);
      }
    sets.push([start, idx.length - start]);
  };
  emit(-1, -1);
  for (let oz = 0; oz < 2; oz++) for (let ox = 0; ox < 2; ox++) emit(M / 4 + ox, M / 4 + oz);
  return { verts, indices: new Uint32Array(idx), sets };
}

export function placeRings(x, z, out) {
  const pick = [];
  for (let l = 0; l < RING.levels; l++) {
    const s = RING.spacing * 2 ** l,
      q = 2 * s;
    out[l * 4] = Math.floor(x / q) * q;
    out[l * 4 + 1] = Math.floor(z / q) * q;
    out[l * 4 + 2] = s;
    out[l * 4 + 3] = l;
    if (l === 0) pick.push(0);
    else
      pick.push(
        1 + Math.round((out[l * 4 - 4] - out[l * 4]) / s) + 2 * Math.round((out[l * 4 - 3] - out[l * 4 + 1]) / s),
      );
  }
  return pick;
}

const M = RING.cells,
  V = M + 1,
  H = M / 2;
const layouts = new Map();

function layoutOf(src, s0, cnt) {
  let L = layouts.get(s0);
  if (L) return L;
  L = new Int32Array(M * V);
  let i = s0;
  for (let j = 0; j < M; j++) {
    for (let c = 0; c < M; c++) {
      L[j * V + c] = i;
      if (i < s0 + cnt && src[i] === j * V + c) i += 6;
    }
    L[j * V + M] = i;
  }
  layouts.set(s0, L);
  return L;
}
function copy(dst, d, src, a, b) {
  if (b - a > 48) dst.set(src.subarray(a, b), d);
  else for (let i = a, k = d; i < b; i++) dst[k++] = src[i];
  return d + b - a;
}
const cl = (v) => (v > -H ? (v < H ? v + H : M) : 0);

function cellsOf({ src, L, c0, c1, r0, r1, x0, x1, z0, z1 }, inside, i0, i1, j0, j1, out, at) {
  const span = (o, a, b) => {
    a = Math.max(a, i0);
    b = Math.min(b, i1);
    if (b > a) at = copy(out, at, src, L[o + a], L[o + b]);
  };
  if (inside) {
    j0 = Math.max(j0, r0);
    j1 = Math.min(j1, r1);
  }
  for (let j = j0; j < j1; j++) {
    const o = j * V;
    if (inside) {
      if (j >= z0 && j < z1) {
        span(o, c0, x0);
        span(o, x1, c1);
      } else span(o, c0, c1);
    } else if (j >= r0 && j < r1) {
      span(o, 0, c0);
      span(o, c1, M);
    } else span(o, 0, M);
  }
  return at;
}

export function ringSplitter(src, out) {
  const parts = new Map(),
    last = [];
  let gen = 0;
  return {
    parts,
    begin() {
      parts.clear();
    },
    split(l, s0, cnt, a0, a1, b0, b1, cutX, cutZ, n) {
      let c0 = cl(a0),
        c1 = cl(a1),
        r0 = cl(b0),
        r1 = cl(b1);
      if (!(c1 > c0) || !(r1 > r0)) c0 = c1 = r0 = r1 = 0;
      let x0 = 0,
        x1 = 0,
        z0 = 0,
        z1 = 0;
      if (cutX) {
        x0 = c0;
        while (x0 < c1 && !cutX(x0 - H)) x0++;
        x1 = x0;
        while (x1 < c1 && cutX(x1 - H)) x1++;
        if (x1 > x0) {
          z0 = r0;
          while (z0 < r1 && !cutZ(z0 - H)) z0++;
          z1 = z0;
          while (z1 < r1 && cutZ(z1 - H)) z1++;
        }
        if (!(z1 > z0)) x0 = x1 = z0 = z1 = 0;
      }
      const key = [s0, c0, c1, r0, r1, x0, x1, z0, z1].join();
      let P = last[l];
      if (!P || P.key !== key)
        P = last[l] = { key, gen: ++gen, l, src, L: layoutOf(src, s0, cnt), c0, c1, r0, r1, x0, x1, z0, z1 };
      const mid = cellsOf(P, false, 0, M, 0, M, out, n),
        end = cellsOf(P, true, 0, M, 0, M, out, mid);
      if (mid > n) parts.set(n, { P, inside: false, n: mid - n });
      if (end > mid) parts.set(mid, { P, inside: true, n: end - mid });
      return [mid, end];
    },
  };
}

export function writeParts(parts, out) {
  for (const [f0, { P, inside }] of parts) cellsOf(P, inside, 0, M, 0, M, out, f0);
}

export function blocksOf({ P, inside }, cols, rows, out, at) {
  const R = [];
  for (let j0 = 0, k = 0; j0 < M; j0 += rows)
    for (let i0 = 0; i0 < M; i0 += cols, k++) {
      const s = at;
      at = cellsOf(P, inside, i0, i0 + cols, j0, j0 + rows, out, at);
      if (at > s) R.push(k, s, at - s);
    }
  return Int32Array.from(R);
}
