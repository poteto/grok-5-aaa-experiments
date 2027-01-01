const INNER = 120;

export function sparse(name, gen, size, pages, levels, extra = {}) {
  const texel = size / (pages * INNER);
  const win = Array.from({ length: levels }, (_, l) => Math.ceil(pages / 2 ** l) + 3);
  return { name, gen, texel, levels, win, span: size, ...extra };
}

export function attach(S, name, list) {
  const c = S.chart(name);
  if (!c) return;
  const D = c.span,
    out = [];
  for (let i = 0; i < list.length; i += 6) {
    const [x, y, z, a, b, r] = list.slice(i, i + 6);
    const xs = [a],
      ys = [b];
    if (a < r) xs.push(a + D);
    else if (a > D - r) xs.push(a - D);
    if (b < r) ys.push(b + D);
    else if (b > D - r) ys.push(b - D);
    for (const u of xs) for (const v of ys) out.push(x, y, z, u, v, r);
  }
  c.samples = Float32Array.from(out);
  c.centre = [D / 2, D / 2];
  c.mask = (a0, b0, a1, b1) => a1 > 0 && b1 > 0 && a0 < D && b0 < D;
}

export function samplesOf(r, keep, map, cell, span, normals) {
  const seen = new Set(),
    out = [],
    fr = (v) => (v / span - Math.floor(v / span)) * span;
  for (const o of r.objects) {
    const g = o.geometry;
    if (o.material?.name !== 'bark' || !g?.position || !g.uv || !g.extra || !g.index || o.far) continue;
    const P = g.position,
      U = g.uv,
      I = g.index,
      E = g.extra;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t];
      if (!keep(E, U, a)) continue;
      const b = I[t + 1],
        c = I[t + 2];
      const len = Math.max(
        Math.hypot(P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]),
        Math.hypot(P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]),
      );
      const n = Math.min(8, Math.max(1, Math.ceil(len / cell)));
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n - i; j++) {
          const u = (i + 0.33) / n,
            v = (j + 0.33) / n,
            w = 1 - u - v;
          const x = P[a * 3] * w + P[b * 3] * u + P[c * 3] * v,
            y = P[a * 3 + 1] * w + P[b * 3 + 1] * u + P[c * 3 + 1] * v,
            z = P[a * 3 + 2] * w + P[b * 3 + 2] * u + P[c * 3 + 2] * v;
          const key =
            ((Math.floor(x / cell) + 2048) * 4096 + Math.floor(y / cell) + 2048) * 4096 + Math.floor(z / cell) + 2048;
          if (seen.has(key)) continue;
          seen.add(key);
          const m = map(
            U[a * 2] * w + U[b * 2] * u + U[c * 2] * v,
            U[a * 2 + 1] * w + U[b * 2 + 1] * u + U[c * 2 + 1] * v,
            E[a * 4 + 3],
          );
          out.push(x, y, z, span ? fr(m[0]) : m[0], span ? fr(m[1]) : m[1], cell * 0.9);
          if (normals) normals.push(g.normal[a * 3], g.normal[a * 3 + 1], g.normal[a * 3 + 2]);
        }
    }
  }
  return out;
}

export function facing(S, name, list, normals) {
  const c = S.chart(name);
  if (!c) return;
  c.samples = Float32Array.from(list);
  c.normals = Float32Array.from(normals);
}
