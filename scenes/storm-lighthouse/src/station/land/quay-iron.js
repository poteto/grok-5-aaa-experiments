import { MAT, attr, bar, hexa, TAU } from './quay-kit.js';

export const SEG = { k: 1 };
const sg = (n, m = 4) => Math.max(m, Math.round(n * SEG.k));
export const iron = (g, R, wear = 0.55) => {
  const t = R.r(1.0, 1.25);
  attr(g, MAT.IRON, R(), wear, 0, 1, [t * 1.08, t, t * 0.94]);
};

export function bollard(...A) {
  const L = globalThis.INVLOD;
  if (!L) return bollard__inv(...A);
  const g = A[0],
    i0 = g.ni,
    r = bollard__inv(...A);
  L.note('invLanternFit', { key: 'bollard', geo: g, i0, i1: g.ni, args: A.slice(2) });
  return r;
}
function bollard__inv(g, R, x, y, z, h = 0.62, r = 0.17) {
  iron(g, R, 0.6);
  const P = [
    [1.75, -0.05],
    [1.75, 0.06],
    [1.55, 0.09],
    [1.15, 0.12],
    [1.0, 0.3],
    [0.95, 0.68],
    [1.05, 0.8],
    [1.35, 0.86],
    [1.38, 0.93],
    [1.2, 1.0],
    [0.6, 1.07],
    [0.01, 1.09],
  ];
  g.lathe(
    x,
    z,
    P.map(([a, b]) => [a * r, y + b * h]),
    sg(16, 8),
  );
  for (let i = 0; i < 4; i++) {
    const a = i * 1.5708 + 0.4;
    g.tube(
      [x + Math.cos(a) * r * 1.45, y + 0.09 * h - 0.01, z + Math.sin(a) * r * 1.45],
      [x + Math.cos(a) * r * 1.45, y + 0.09 * h + 0.03, z + Math.sin(a) * r * 1.45],
      0.025,
      0.015,
      5,
    );
  }
}

export function wallRing(...A) {
  const L = globalThis.INVLOD;
  if (!L) return wallRing__inv(...A);
  const g = A[0],
    i0 = g.ni,
    r = wallRing__inv(...A);
  L.note('invLanternFit', { key: 'wallRing', geo: g, i0, i1: g.ni, args: A.slice(2) });
  return r;
}
function wallRing__inv(g, R, p, nx, nz, r = 0.17, lean = 0.15) {
  iron(g, R, 0.65);
  const X = [nz, 0, -nx],
    at = (a, d, o) => [p[0] + X[0] * a + nx * (o + d * lean), p[1] - d, p[2] + X[2] * a + nz * (o + d * lean)];
  hexa(
    g,
    [
      at(-0.09, 0.1, -0.05),
      at(0.09, 0.1, -0.05),
      at(0.09, 0.1, 0.03),
      at(-0.09, 0.1, 0.03),
      at(-0.09, -0.1, -0.05),
      at(0.09, -0.1, -0.05),
      at(0.09, -0.1, 0.03),
      at(-0.09, -0.1, 0.03),
    ],
    false,
  );
  bar(g, [at(0, -0.05, 0), at(0, -0.04, 0.1), at(0, 0.02, 0.13), at(0, 0.08, 0.1), at(0, 0.08, 0)], 0.022, 5, false);
  const n = sg(14, 8),
    ring = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU;
    ring.push(at(Math.sin(a) * r, 0.04 + r - Math.cos(a) * r, 0.08));
  }
  bar(g, ring, 0.028, sg(6, 4), false);
}

export function deckRing(...A) {
  const L = globalThis.INVLOD;
  if (!L) return deckRing__inv(...A);
  const g = A[0],
    i0 = g.ni,
    r = deckRing__inv(...A);
  L.note('invLanternFit', { key: 'deckRing', geo: g, i0, i1: g.ni, args: A.slice(2) });
  return r;
}
function deckRing__inv(g, R, x, y, z, yaw, r = 0.16) {
  iron(g, R, 0.6);
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    n = sg(14, 8),
    ring = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU,
      u = Math.cos(a) * r,
      v = Math.sin(a) * r;
    ring.push([x + c * u - s * v, y + 0.03 + (0.02 * (1 + Math.cos(a))) / 2, z + s * u + c * v]);
  }
  bar(g, ring, 0.026, sg(6, 4), false);
  bar(
    g,
    [
      [x + c * (r + 0.08), y - 0.03, z + s * (r + 0.08)],
      [x + c * (r + 0.05), y + 0.11, z + s * (r + 0.05)],
      [x + c * (r - 0.05), y + 0.11, z + s * (r - 0.05)],
      [x + c * (r - 0.08), y - 0.03, z + s * (r - 0.08)],
    ],
    0.022,
    5,
    false,
  );
}

export function ladder(...A) {
  const L = globalThis.INVLOD;
  if (!L) return ladder__inv(...A);
  const g = A[0],
    i0 = g.ni,
    r = ladder__inv(...A);
  L.note('invLanternFit', { key: 'ladder', geo: g, i0, i1: g.ni, args: A.slice(2) });
  return r;
}
function ladder__inv(g, R, face, nx, nz, y0, y1, w = 0.46) {
  iron(g, R, 0.6);
  const X = [nz, -nx],
    at = (a, y, o) => {
      const f = face(Math.min(y, y1));
      return [f[0] + X[0] * a + nx * o, y, f[1] + X[1] * a + nz * o];
    };
  const st = 0.16;
  for (const s of [-1, 1]) {
    const pts = [at((s * w) / 2, y0, st), at((s * w) / 2, y1 + 0.7, st)];
    for (let i = 1; i <= 6; i++) {
      const a = (i / 6) * Math.PI;
      pts.push(at((s * w) / 2, y1 + 0.7 + Math.sin(a) * 0.28, st - 0.25 + Math.cos(a) * 0.25));
    }
    pts.push(at((s * w) / 2, y1 - 0.05, st - 0.5));
    bar(g, pts, 0.03, sg(6, 4));
    for (let y = y0 + 0.6; y < y1; y += 1.6) g.tube(at((s * w) / 2, y, -0.1), at((s * w) / 2, y, st), 0.025, 0.025, 4);
  }
  for (let y = y0 + 0.15; y < y1; y += 0.3) g.tube(at(-w / 2, y, st), at(w / 2, y, st), 0.017, 0.017, sg(5, 4));
}
