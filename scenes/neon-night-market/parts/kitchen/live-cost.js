const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export function cluster(v, stride, idx, i0, n, v0, nv, cell, key = null) {
  const map = new Int32Array(nv).fill(-1),
    grid = new Map(),
    out = new Uint32Array(n),
    seen = new Set();
  let m = 0;
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9;
  for (let j = 0; j < nv; j++) {
    const o = (v0 + j) * stride;
    if (v[o] < x0) x0 = v[o];
    if (v[o + 1] < y0) y0 = v[o + 1];
    if (v[o + 2] < z0) z0 = v[o + 2];
  }
  const get = (i) => {
    const j = i - v0;
    if (j < 0 || j >= nv) return i;
    if (map[j] >= 0) return map[j];
    const o = i * stride,
      x = Math.floor((v[o] - x0) / cell),
      y = Math.floor((v[o + 1] - y0) / cell),
      z = Math.floor((v[o + 2] - z0) / cell);
    const k = ((x * 8192 + y) * 8192 + z) * 4 + (key ? key(o) : 0);
    let r = grid.get(k);
    if (r === undefined) {
      r = i;
      grid.set(k, r);
    }
    return (map[j] = r);
  };
  for (let i = i0; i < i0 + n; i += 3) {
    const a = get(idx[i]),
      b = get(idx[i + 1]),
      c = get(idx[i + 2]);
    if (a === b || b === c || a === c) continue;
    if (nv < 131072) {
      const lo = Math.min(a, b, c),
        hi = Math.max(a, b, c),
        mid = a + b + c - lo - hi,
        k = ((lo - v0) * 131072 + (mid - v0)) * 131072 + (hi - v0);
      if (seen.has(k)) continue;
      seen.add(k);
    }
    out[m++] = a;
    out[m++] = b;
    out[m++] = c;
  }
  return out.slice(0, m);
}

export function mergeFire(L, max) {
  if (L.length <= max) return L;
  const keep = L.slice(0, max).map((f) => ({ ...f, pos: f.pos.slice(), I: f.I.slice(), w: lum(f.I) }));
  for (const f of L.slice(max)) {
    if (f.under) {
      keep.push(f);
      continue;
    }
    let best = null,
      bd = 1e9;
    for (const k of keep) {
      if (k.under) continue;
      const d = (k.pos[0] - f.pos[0]) ** 2 + (k.pos[1] - f.pos[1]) ** 2 + (k.pos[2] - f.pos[2]) ** 2;
      if (d < bd) {
        bd = d;
        best = k;
      }
    }
    if (!best) {
      keep.push(f);
      continue;
    }
    const w = lum(f.I),
      s = w / (best.w + w || 1);
    if (best !== keep[0]) for (let c = 0; c < 3; c++) best.pos[c] += (f.pos[c] - best.pos[c]) * s;
    for (let c = 0; c < 3; c++) best.I[c] += f.I[c];
    best.w += w;
  }
  return keep;
}

export function splitFood(G, n) {
  const isFood = (i) => {
    const m = Math.round(G.v[i * 20 + 11]);
    return m < 8 || m >= 40;
  };
  const a = new Uint32Array(n);
  let h = 0,
    f = n;
  for (let i = 0; i < n; i += 3) {
    const x = G.idx[i],
      y = G.idx[i + 1],
      z = G.idx[i + 2];
    if (isFood(x)) {
      f -= 3;
      a[f] = x;
      a[f + 1] = y;
      a[f + 2] = z;
    } else {
      a[h++] = x;
      a[h++] = y;
      a[h++] = z;
    }
  }
  return { idx: a, split: h };
}
