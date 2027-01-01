export const BLOOM = { lift: 0.35, gain: 1.2, chroma: 1.35, sepal: 0.7, bay: 0.25 };

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function petalsOf(K) {
  const byP = new Map();
  for (const p of K.cuts.keys()) byP.set(p.geometry.position, { p, list: [] });
  for (const b of K.blooms) {
    b.rg = 0;
    b.rb = 0;
    b.gg = 0;
  }
  for (const q of K.petals) {
    const S = byP.get(q.P);
    if (!S) continue;
    let best = null,
      bd = 0.3;
    for (const b of K.blooms) {
      const d = Math.hypot(b.x - q.x, b.z - q.z);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    if (!best) continue;
    const g = S.p.geometry,
      tr = g.extra[q.G[0] * 4 + 3],
      kind = Math.abs(tr - 0.6) < 0.02 ? 0 : Math.abs(tr - 0.4) < 0.02 ? 1 : 2;
    if (kind === 0)
      for (const v of q.G) {
        best.rg += g.color[v * 4];
        best.gg += g.color[v * 4 + 1];
        best.rb += g.color[v * 4 + 2];
      }
    S.list.push({ G: q.G, b: best, kind });
  }
  for (const b of K.blooms) b.pink = b.gg > 0 && b.rg / b.gg > 1.35;
  return [...byP.values()].filter((S) => S.list.length);
}

export function freshen(S, src, dst, o = {}, map = (v) => v) {
  const O = { ...BLOOM, ...o },
    U = S.p.geometry.uv,
    coded = !!S.p.occlCoded;
  for (const { G, b, kind } of S.list) {
    const k = (1 - ss(-1.3, -0.7, b.z)) * (1 - O.bay),
      w = 1 - k;
    for (const v of G) {
      const i = v * 4,
        j = map(v) * 4,
        t = U[v * 2 + 1];
      let r = src[i],
        g = src[i + 1],
        bl = src[i + 2],
        a = src[i + 3];
      if (kind === 0) {
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
        if (b.pink) {
          const claw = 1 - ss(0.05, 0.35, t);
          g += (l * 0.8 - g) * claw * 0.6;
          bl += (l * 0.95 - bl) * claw * 0.8;
          r += (l * 1.7 - r) * claw * 0.6;
          const c = O.chroma + (1 - w) * 0.2;
          r = l + (r - l) * c;
          g = l + (g - l) * c;
          bl = l + (bl - l) * c + l * 0.04 * (c - 1) * 2;
        } else {
          const c = 0.8;
          r = l + (r - l) * c;
          g = l + (g - l) * c;
          bl = l + (bl - l) * c;
        }
        const s = (1 + (O.gain - 1) * w * (b.pink ? 1 : 0.6)) * (1 + 0.12 * w * (1 - ss(0, 0.5, t)));
        r *= s;
        g *= s;
        bl *= s;
        if (coded) a += (O.lift * w * (b.pink ? 1 : 0.6)) / 5;
      } else if (kind === 1) {
        if (coded) a += (O.lift * w * 0.6) / 5;
      } else {
        r *= O.sepal;
        g *= O.sepal;
        bl *= O.sepal * 1.1;
      }
      dst[j] = clamp(r, 0.002, 0.9);
      dst[j + 1] = clamp(g, 0.002, 0.9);
      dst[j + 2] = clamp(bl, 0.002, 0.9);
      dst[j + 3] = clamp(a, 0, 1);
    }
  }
}

export function extract(S, drop, o) {
  const g = S.p.geometry,
    I = g.index,
    map = new Int32Array(drop.length).fill(-1),
    J = [];
  let m = 0;
  for (const { G } of S.list)
    for (const v of G) {
      map[v] = m++;
      drop[v] = 1;
    }
  for (let t = 0; t < I.length; t += 3) if (map[I[t]] >= 0) J.push(map[I[t]], map[I[t + 1]], map[I[t + 2]]);
  const out = { index: Uint32Array.from(J) };
  for (const [k, s] of [
    ['position', 3],
    ['normal', 3],
    ['uv', 2],
    ['color', 4],
    ['wind', 4],
    ['extra', 4],
  ]) {
    if (!g[k]) continue;
    const A = (out[k] = new Float32Array(m * s));
    for (let v = 0; v < map.length; v++)
      if (map[v] >= 0) for (let c = 0; c < s; c++) A[map[v] * s + c] = g[k][v * s + c];
  }
  if (o) freshen(S, g.color, out.color, o, (v) => map[v]);
  return out;
}
