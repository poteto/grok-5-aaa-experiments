//
//
//
//
//
//
//
export const BOX = 920,
  NEAR = 110;
const FINE = { x: 12, y: 12, z: 12, height: 14, radius: 14, h0: 14 };
export const bitsOf = (k) => FINE[k] ?? 16;

/*                                   */
export function rounded(trees, box = BOX, near = NEAR) {
  const n = trees.length,
    out = new Uint8Array(n),
    C = near,
    cells = new Set();
  const key = (i, j) => (i + 4096) * 8192 + j + 4096;
  for (let i = 0; i < n; i++) {
    const t = trees[i];
    if (!t.skip) cells.add(key(Math.floor(t.x / C), Math.floor(t.z / C)));
  }
  const wide = new Set();
  for (const c of cells) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) wide.add(c + a * 8192 + b);
  for (let i = 0; i < n; i++) {
    const t = trees[i];
    if (!t.skip || t.hero) continue;
    const x = t.x,
      z = t.z;
    if (!(Math.max(Math.abs(x), Math.abs(z)) >= box) || Math.abs(x) > 1e5 || Math.abs(z) > 1e5) continue;
    if (wide.has(key(Math.floor(x / C), Math.floor(z / C)))) continue;
    out[i] = 1;
  }
  return out;
}
//
export const fits = (v) => v > -1e6 && v < 1e6;
export const quant = (v, b) => Math.round(v * 2 ** b) / 2 ** b + 0;
const loose = (v) => typeof v === 'number' && !Number.isInteger(v) && fits(v);

/*                                                   */
export function roundTrees(trees, rule = {}, mask = rounded(trees, rule.box ?? BOX, rule.near ?? NEAR)) {
  const B = new Map(),
    more = rule.more || 0,
    own = rule.bits || {};
  for (let i = 0; i < trees.length; i++) {
    if (!mask[i]) continue;
    const t = trees[i];
    for (const k in t) {
      const v = t[k];
      if (typeof v === 'number') {
        if (Number.isInteger(v) || !fits(v)) continue;
        let b = B.get(k);
        if (b === undefined) B.set(k, (b = own[k] ?? bitsOf(k) + more));
        t[k] = quant(v, b);
      } else if (Array.isArray(v) && v.some(loose)) t[k] = v.map((e) => (loose(e) ? quant(e, 16 + more) : e));
    }
  }
  return mask;
}

//
export const TILE = 8;
export const tilesOf = (n) => Math.ceil(n / TILE);
/*                                      */
export const runsText = (m) => {
  const o = [];
  for (let i = 0; i < m.length; i++)
    if (m[i]) {
      let j = i;
      while (m[j + 1]) j++;
      o.push(j > i ? i + '-' + j : '' + i);
      i = j;
    }
  return o.join(',');
};
export const runsMask = (s, len) => {
  const m = new Uint8Array(len);
  if (s)
    for (const r of s.split(',')) {
      const [a, b = a] = r.split('-').map(Number);
      m.fill(1, a, b + 1);
    }
  return m;
};

/*                                                                                            */
export function roundField(d, f) {
  const n = f.n;
  if (d.length !== n * n) return null;
  const W = tilesOf(n),
    keep = runsMask(f.keep, W * W),
    s = f.s || 1,
    m = Math.ceil(n / s),
    q = new Uint8Array(m * m);
  const kept = (i, j) => keep[((j / TILE) | 0) * W + ((i / TILE) | 0)];
  for (let b = 0; b < m; b++)
    for (let a = 0; a < m; a++) {
      if (kept(a * s, b * s)) continue;
      let sum = 0,
        c = 0;
      for (let j = b * s; j < Math.min(n, b * s + s); j++)
        for (let i = a * s; i < Math.min(n, a * s + s); i++) {
          sum += d[j * n + i];
          c++;
        }
      const v = Math.max(0, Math.min(f.top, Math.round((sum / c) * f.step))) || 0;
      q[b * m + a] = v;
      for (let j = b * s; j < Math.min(n, b * s + s); j++)
        for (let i = a * s; i < Math.min(n, a * s + s); i++) d[j * n + i] = v / f.step;
    }
  return { keep, q };
}
export function fillField(d, f, q, exact) {
  const n = f.n,
    W = tilesOf(n),
    keep = runsMask(f.keep, W * W),
    s = f.s || 1,
    m = Math.ceil(n / s);
  let e = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++)
      d[j * n + i] = keep[((j / TILE) | 0) * W + ((i / TILE) | 0)]
        ? exact[e++]
        : q[((j / s) | 0) * m + ((i / s) | 0)] / f.step;
}
export function keptCells(d, n, keep) {
  const W = tilesOf(n),
    o = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) if (keep[((j / TILE) | 0) * W + ((i / TILE) | 0)]) o.push(d[j * n + i]);
  return Float32Array.from(o);
}
/*                                                                                              */
export function fieldRule({ n, m: read }, g, s) {
  const W = tilesOf(n),
    m = new Uint8Array(W * W);
  for (let j = 0; j < W; j++)
    for (let i = 0; i < W; i++)
      if (read[j * W + i])
        for (let b = -g; b <= g; b++)
          for (let a = -g; a <= g; a++) {
            const x = i + a,
              y = j + b;
            if (x >= 0 && y >= 0 && x < W && y < W) m[y * W + x] = 1;
          }
  return { n, keep: runsText(m), step: 8, top: 255, s };
}
