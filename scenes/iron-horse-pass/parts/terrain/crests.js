//
//
//
//
//
//
const SPEC = [
  //
  {
    bow: 1.5,
    lean: 2.6,
    sill: 0.12,
    notches: [
      [0.45, 0.42, 1.8, 1.6],
      [-0.8, 0.14, 0.8, 0.4],
    ],
    rocks: [[-0.3, 2.0, 3.4, 1.8]],
  },
  //
  {
    bow: 0.8,
    lean: -3.2,
    sill: 0.12,
    notches: [
      [-0.45, 0.4, 1.7, 1.2],
      [0.75, 0.2, 0.8, 0.5],
    ],
    rocks: [
      [0.2, 1.9, 2.6, 1.4],
      [-1.3, 2.0, 2.0, 0.8],
    ],
  },
];
export const crestSpec = (i) => {
  const s = SPEC[i % SPEC.length],
    f = ((i / SPEC.length) | 0) % 2 ? -1 : 1;
  return f > 0
    ? s
    : {
        ...s,
        lean: -s.lean,
        notches: s.notches.map(([c, ...r]) => [-c, ...r]),
        rocks: s.rocks.map(([c, ...r]) => [-c, ...r]),
      };
};
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const notch = (q, c, w) => 1 - sm(0.45, 1.25, Math.abs(q - c) / w);

//
export function crestBack(g, dx) {
  const s = g.crest,
    q = Math.max(-1.3, Math.min(1.3, dx / g.hw));
  let v = s.lean * q + s.bow * (0.6 - q * q);
  for (const [c, w, , b] of s.notches) {
    const e = (q - c) / (w * 1.3);
    v += b * Math.exp(-e * e);
  }
  return 5 * Math.tanh(v / 5);
}

//
export function crestDepth(g, dx) {
  const s = g.crest,
    q = dx / g.hw;
  let d = s.sill + 0.06 * Math.sin(dx * 1.7 + g.z);
  for (const [c, w, dep] of s.notches) d = Math.max(d, s.sill + (dep - s.sill) * notch(q, c, w));
  return d * (1 - 0.6 * sm(0.8, 1.05, Math.abs(q)));
}

//
export function shapeCrests(H, I, n, half, cell, runs, riv, across, warpZ) {
  const X = (i) => -half + (i + 0.5) * cell;
  for (const g of runs) {
    if (!g.crest) continue;
    const ext = g.hw + 8;
    for (let j = Math.max(0, Math.floor((g.z - 16 + half) / cell)); j < n && X(j) < g.z1 + 10; j++) {
      const z = X(j),
        rx = riv(z, 0),
        wx = ext / across(z, 1);
      for (let i = Math.max(0, Math.floor((rx - wx + half) / cell)); i < n && X(i) < rx + wx; i++) {
        const dx = across(z, X(i) - rx),
          zw = warpZ(z, dx),
          k = j * n + i,
          top = g.top;
        if (Math.abs(dx) < g.hw + 0.25 && zw > g.z - 10 && zw < g.z1 + 0.5) {
          const d = crestDepth(g, dx);
          //
          const y = zw <= g.z ? top - d : riv(zw, 1) - Math.min(d, 1.2) - 0.1;
          const w = sm(g.z - 10, g.z - 4.5, zw) * (1 - sm(g.z1, g.z1 + 0.5, zw));
          H[k] += (y - H[k]) * w;
          I.lock[k] = 1;
        }
        for (const [c, r, len, up] of g.crest.rocks) {
          const a = dx - c * g.hw,
            u = zw - g.z;
          const rr = r * (1 + 0.25 * sm(-1, 3, u)); //
          const e = Math.max(
            Math.abs(a + 0.12 * u) / rr,
            Math.abs(u - len * 0.35) / (len * 0.9 + 0.8),
            (Math.abs(a) / rr + Math.abs(u - len * 0.35) / (len * 0.9 + 0.8)) * 0.68,
          );
          if (e > 3) continue;
          //
          const y = top + up + 0.18 * a - 0.22 * u - Math.max(0, e - 0.85) * 7 * Math.min(1.5, r);
          if (y > H[k]) {
            H[k] = y;
            I.rock[k] = 1;
            I.lock[k] = 1;
          }
        }
      }
    }
  }
}
