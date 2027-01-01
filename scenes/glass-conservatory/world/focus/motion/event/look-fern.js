export const FERN_LOOK = [
  {
    alb: 0.03041,
    hue: [0.65562, 0.45068],
    own: 0.15,
    tr: 0.02281,
    trHue: [0.79308, 0.27541],
    vary: 0.6,
    gloss: 0.3,
    film: 0,
    rough: 0.75,
    under: 1,
    stem: 1.3,
    occ: 0,
    ref: [0.042, 0.029],
  },
  {
    alb: 0.02088,
    hue: [0.67791, 0.37411],
    own: 0.15,
    tr: 0.01566,
    trHue: [0.7477, 0.2572],
    vary: 0.6,
    gloss: 0.3,
    film: 0,
    rough: 0.75,
    under: 1,
    stem: 0.77759,
    occ: 0,
    ref: [0.028, 0.016],
  },
];

export const packLook = (L) => [
  L.hue[0],
  L.alb,
  L.hue[1],
  L.own,
  L.trHue[0],
  L.tr,
  L.trHue[1],
  L.vary,
  L.gloss,
  L.film,
  L.rough,
  L.under,
  L.stem,
  L.occ,
  L.ref[0],
  L.ref[1],
];

const GATE = 'if (!blade || tag != 7u ||';
const STRIDE = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };
const f = (v) => (+v).toFixed(5);
const v4 = (a, i) =>
  `vec4f(${a
    .slice(i * 4, i * 4 + 4)
    .map(f)
    .join(', ')})`;

export function fernGate(src) {
  if (!src.includes('s.aux = vec4f(even') || !src.includes('folSpec =') || !src.includes('s.aux.w = folFilm'))
    return null;
  return src.includes(GATE) ? src.replace(GATE, 'if (!blade || (tag != 7u && (tag >> 5u) != 8u) ||') : src;
}

export function fernCode(K) {
  return `
fn motFernK(i: i32, j: i32) -> vec4f { ${K} }
fn motFern(si: SurfaceIn, s0: Surface, i: i32) -> Surface {
  var s = s0;
  if (s.model.w < 7.5) { return s; }
  let A = motFernK(i, 0); let B = motFernK(i, 1); let C = motFernK(i, 2); let D = motFernK(i, 3);
  let stem = si.extra.x > 2.5;
  let v0 = clamp(si.col.g / 0.05, 0.5, 1.6);
  let l0 = max(luma(s.albedo), 1e-4);
  let rel = clamp(l0 / (D.z * select(1.34, 1.0, si.front)), 0.4, 2.2);
  let pig = vec3f(A.x, 1.0, A.z) / luma(vec3f(A.x, 1.0, A.z));
  let tpig = vec3f(B.x, 1.0, B.z) / luma(vec3f(B.x, 1.0, B.z));
  if (stem) {
    s.albedo = pig * vec3f(1.08, 1.0, 0.95) * (A.y * D.x * mix(1.0, v0, 0.5));
    s.transmission = tpig * (B.y * 0.4);
    s.aux = vec4f(0.0, D.y, 1.0, 1.0);
    s.model = vec4f(0.0, 0.0, s.model.z, 10.0);
    s.roughness = 0.8;
    s.n = si.n; folN = si.n;
    folSpec = vec4f(0.0);
    return s;
  }
  let hue = mix(pig, s.albedo / l0, A.w);
  let t0 = max(luma(s.transmission), 1e-4);
  let trel = clamp(t0 / D.w, 0.4, 2.2);
  s.albedo = hue * (A.y * pow(rel, B.w) * select(C.w, 1.0, si.front));
  s.transmission = max(mix(tpig, s.transmission / t0, A.w) * (B.y * pow(trel, B.w)), vec3f(1e-4));
  s.aux = vec4f(s.aux.x * C.x, clamp(s.aux.y + D.y, -0.8, 0.5), 1.0, 1.0 - C.y);
  s.model.x = 0.0;
  s.roughness = max(s.roughness, C.z);
  folSpec = vec4f(min(folSpec.x, 1.0) * C.x, 0.0, 0.0, 0.0);
  return s;
}
`;
}

export const fixedK = (looks = FERN_LOOK) => {
  const P = looks.map(packLook),
    one = (a) =>
      `if (j == 0) { return ${v4(a, 0)}; } if (j == 1) { return ${v4(a, 1)}; } if (j == 2) { return ${v4(a, 2)}; } return ${v4(a, 3)};`;
  return (
    P.slice(0, -1)
      .map((a, i) => `if (i == ${i}) { ${one(a)} }`)
      .join(' ') +
    ' ' +
    one(P[P.length - 1])
  );
};

export const fernEntry = (base, rest) => `fn materialSurface(si: SurfaceIn) -> Surface {
  let fi = i32(floor(si.extra.y / 4.0 + 0.1)) - 1;
  var q = si; q.extra.y = si.extra.y - 4.0 * f32(fi + 1);
  var s = ${base}(q);
  if (fi >= 0) { return motFern(q, s, fi); }
  ${rest}
  return s;
}
`;

export function fernParts(parts, fronds, material, n = FERN_LOOK.length) {
  const leaf = parts.find((p) => p.name === 'drop-fern-leaf'),
    stem = parts.find((p) => p.name === 'drop-leaf');
  if (!leaf || !stem || leaf.material || !Array.isArray(fronds) || !fronds.length || fronds.length > n) return null;
  const G = leaf.geometry,
    S = stem.geometry;
  if (!G?.extra || !G.color || !S?.extra || !leaf.bind || !stem.bind) return null;
  const who = (b) => fronds.findIndex((F) => b >= F[0] && b < F[0] + F[1]);
  const fern = (E, v, mode) => Math.floor(E[v * 4] + 0.005) === mode && Math.floor(E[v * 4 + 2] + 1e-4) >> 5 === 8;
  const mean = (g, bind, mode) => {
    const s = fronds.map(() => [0, 0]);
    for (let v = 0; v < g.extra.length / 4; v++) {
      const i = who(bind[v * 3]);
      if (i >= 0 && fern(g.extra, v, mode)) {
        s[i][0] += g.color[v * 4 + 1];
        s[i][1]++;
      }
    }
    return s.map(([a, c]) => (c ? a / c : 0));
  };
  const mark = (g, v, i, m, tr, ao) => {
    const o = v * 4,
      k = g.color[o + 1] / m;
    g.color[o] = 0.027 * k;
    g.color[o + 1] = 0.05 * k;
    g.color[o + 2] = 0.019 * k;
    g.color[o + 3] = Math.min(1, g.color[o + 3] / ao);
    g.extra[o] = Math.floor(g.extra[o] + 0.005);
    g.extra[o + 1] = 0.3 + 4 * (i + 1);
    g.extra[o + 3] = tr;
  };
  const mL = mean(G, leaf.bind, 1),
    mS = mean(S, stem.bind, 3);
  if (mL.some((m) => !m)) return null;
  const I = G.index,
    mine = [],
    rest = [],
    map = new Map();
  for (let t = 0; t < I.length; t += 3) {
    const v = I[t],
      i = who(leaf.bind[v * 3]);
    if (i >= 0 && fern(G.extra, v, 1))
      for (let j = 0; j < 3; j++) {
        const w = I[t + j];
        if (!map.has(w)) map.set(w, map.size);
        mine.push(map.get(w));
      }
    else rest.push(I[t], I[t + 1], I[t + 2]);
  }
  const H = { index: Uint32Array.from(mine) },
    bind = new Float32Array(map.size * 3),
    skin = leaf.skin && new Float32Array(map.size * 2);
  for (const c in STRIDE) if (G[c]) H[c] = new Float32Array(map.size * STRIDE[c]);
  for (const [v, w] of map) {
    for (const c in STRIDE)
      if (G[c]) for (let j = 0; j < STRIDE[c]; j++) H[c][w * STRIDE[c] + j] = G[c][v * STRIDE[c] + j];
    for (let j = 0; j < 3; j++) bind[w * 3 + j] = leaf.bind[v * 3 + j];
    if (skin) {
      skin[w * 2] = leaf.skin[v * 2];
      skin[w * 2 + 1] = leaf.skin[v * 2 + 1];
    }
    const i = Math.max(0, who(bind[w * 3]));
    mark(H, w, i, mL[i], 0.5, fronds[i][5] || 1);
  }
  const T = { ...S, color: S.color.slice(), extra: S.extra.slice() };
  for (let v = 0; v < S.extra.length / 4; v++) {
    const i = who(stem.bind[v * 3]);
    if (i >= 0 && mS[i] && fern(S.extra, v, 3)) mark(T, v, i, mS[i], 0.5, 1);
  }
  return parts.flatMap((p) =>
    p === stem
      ? [{ ...p, geometry: T, material }]
      : p === leaf
        ? [
            { ...p, name: 'drop-frond', geometry: H, bind, ...(skin ? { skin } : {}), material },
            ...(rest.length ? [{ ...p, geometry: { ...G, index: Uint32Array.from(rest) } }] : []),
          ]
        : [p],
  );
}
