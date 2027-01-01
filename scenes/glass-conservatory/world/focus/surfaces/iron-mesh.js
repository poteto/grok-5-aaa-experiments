import * as W from '../../layout.js';
import '../../camera.js';

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);

export const hash3 = (x, y, z) => {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

const KEEP = [[[-1.49, 3.46, -9.3], [-1.49, 3.46, -12.2], 0.12]];
for (const s of W.SITES || []) {
  if (s.kind === 'gust') continue;
  if (s.center) KEEP.push([s.center, s.center, s.radius || 0.5]);
  for (const v of Array.isArray(s.also) ? s.also : []) {
    const a = v && (v.a || v.center);
    if (a && a.length === 3) KEEP.push([a, v.b || a, Math.max(v.radius || 0.3, v.radius1 || 0)]);
  }
}

export const usable = (g) =>
  !!(g && g.position && g.normal && g.uv && g.color && g.wind && g.extra && g.index && g.index.length);

export function components(g, map = null) {
  const nv = g.position.length / 3,
    I = g.index,
    par = new Int32Array(nv);
  for (let i = 0; i < nv; i++) par[i] = map ? map[i] : i;
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = find(I[t]);
    let b = find(I[t + 1]);
    if (a !== b) {
      if (a < b) par[b] = a;
      else par[a] = b;
    }
    const c = find(I[t]),
      d = find(I[t + 2]);
    if (c !== d) {
      if (c < d) par[d] = c;
      else par[c] = d;
    }
  }
  const comp = new Int32Array(nv),
    id = new Int32Array(nv).fill(-1),
    ranges = [];
  for (let i = 0; i < nv; i++) {
    const r = find(i);
    if (id[r] < 0) {
      id[r] = ranges.length;
      ranges.push([i, i + 1]);
    }
    comp[i] = id[r];
    ranges[id[r]][1] = i + 1;
  }
  return { comp, ranges };
}

export function weld(P, q = 4000) {
  const n = P.length / 3,
    out = new Int32Array(n);
  let cap = 1024;
  while (cap < n * 2) cap *= 2;
  const tab = new Int32Array(cap).fill(-1),
    Q = new Int32Array(n * 3),
    mask = cap - 1;
  for (let i = 0; i < n; i++) {
    const x = Math.round(P[i * 3] * q),
      y = Math.round(P[i * 3 + 1] * q),
      z = Math.round(P[i * 3 + 2] * q);
    let h = hash3(x, y, z) & mask;
    for (;;) {
      const j = tab[h];
      if (j < 0) {
        tab[h] = i;
        Q[i * 3] = x;
        Q[i * 3 + 1] = y;
        Q[i * 3 + 2] = z;
        out[i] = i;
        break;
      }
      if (Q[j * 3] === x && Q[j * 3 + 1] === y && Q[j * 3 + 2] === z) {
        out[i] = j;
        break;
      }
      h = (h + 1) & mask;
    }
  }
  return out;
}
