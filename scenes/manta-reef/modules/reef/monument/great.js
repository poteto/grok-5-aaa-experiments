export const GREAT = {
  face: [
    [-26, 34, 0],
    [-20, 20, 4],
    [-16.5, 8, 6],
    [-14.5, -4, 7],
    [-12.5, -13, 7],
    [-10, -21, 7],
    [-8.5, -30, 6.5],
    [-9.5, -40, 5.5],
    [-13, -52, 3],
    [-19, -64, -2],
  ],
  thick: 14,
  floor: -15,
  sea: 8,
  hero: [30, 72],
};
const P = GREAT.face,
  SEG = [];
let acc = 0;
for (let i = 0; i + 1 < P.length; i++) {
  const a = P[i],
    b = P[i + 1],
    ex = b[0] - a[0],
    ez = b[1] - a[1],
    l = Math.hypot(ex, ez),
    tx = ex / l,
    tz = ez / l;
  SEG.push({ a, b, l, tx, tz, nx: -tz, nz: tx, s: acc });
  acc += l;
}
export const LENGTH = acc;

export function faceAt(s, out = 0) {
  s = Math.max(0, Math.min(LENGTH, s));
  let g = SEG[SEG.length - 1];
  for (const q of SEG)
    if (s <= q.s + q.l) {
      g = q;
      break;
    }
  const u = (s - g.s) / g.l;
  const i = SEG.indexOf(g),
    w = 4 / g.l;
  let nx = g.nx,
    nz = g.nz;
  const o = u < w && i > 0 ? SEG[i - 1] : u > 1 - w && i < SEG.length - 1 ? SEG[i + 1] : null;
  if (o) {
    const k = 0.5 * (1 - Math.min(u, 1 - u) / w);
    nx += (o.nx - nx) * k;
    nz += (o.nz - nz) * k;
    const l = Math.hypot(nx, nz);
    nx /= l;
    nz /= l;
  }
  return {
    x: g.a[0] + (g.b[0] - g.a[0]) * u + nx * out,
    z: g.a[1] + (g.b[1] - g.a[1]) * u + nz * out,
    nx,
    nz,
    tx: nz,
    tz: -nx,
    top: g.a[2] + (g.b[2] - g.a[2]) * u,
  };
}

export function faceNear(x, z) {
  let best = 1e9,
    s = 0,
    sg = 1;
  for (let i = 0; i < SEG.length; i++) {
    const g = SEG[i];
    const px = x - g.a[0],
      pz = z - g.a[1],
      u = Math.max(0, Math.min(g.l, px * g.tx + pz * g.tz));
    const dx = px - g.tx * u,
      dz = pz - g.tz * u;
    if (dx * dx + dz * dz > best * best * (1 + 1e-9) + 1e-9) continue;
    const d = Math.hypot(dx, dz);
    if (d < best) {
      best = d;
      s = g.s + u;
      sg = px * g.nx + pz * g.nz < 0 ? -1 : 1;
    }
  }
  return { s, d: best * sg };
}

export function envelope(x, y, z) {
  const { s, d } = faceNear(x, z),
    top = faceAt(s).top,
    flare = Math.max(0, -8 - y) * 0.5;
  return Math.max(d - flare, -GREAT.thick - d, y - top);
}

export const FLANK = {
  face: [
    [24, 16, -8],
    [20, 2, -3],
    [19, -12, 1],
    [20, -26, 2.5],
    [17, -40, 3],
    [13, -54, 2],
    [10, -68, 0],
  ],
  thick: 10,
};
const FSEG = [];
{
  let a0 = 0;
  const Q = FLANK.face;
  for (let i = 0; i + 1 < Q.length; i++) {
    const a = Q[i],
      b = Q[i + 1],
      ex = b[0] - a[0],
      ez = b[1] - a[1],
      l = Math.hypot(ex, ez);
    FSEG.push({ a, b, l, tx: ex / l, tz: ez / l, nx: ez / l, nz: -ex / l, s: a0 });
    a0 += l;
  }
}
export const FLANK_LENGTH = FSEG[FSEG.length - 1].s + FSEG[FSEG.length - 1].l;

export function flankAt(s, out = 0) {
  s = Math.max(0, Math.min(FLANK_LENGTH, s));
  let g = FSEG[FSEG.length - 1];
  for (const q of FSEG)
    if (s <= q.s + q.l) {
      g = q;
      break;
    }
  const u = (s - g.s) / g.l;
  return {
    x: g.a[0] + (g.b[0] - g.a[0]) * u + g.nx * out,
    z: g.a[1] + (g.b[1] - g.a[1]) * u + g.nz * out,
    nx: g.nx,
    nz: g.nz,
    tx: g.tx,
    tz: g.tz,
    top: g.a[2] + (g.b[2] - g.a[2]) * u,
  };
}

export function flankNear(x, z) {
  let best = 1e9,
    s = 0,
    sg = 1;
  for (let i = 0; i < FSEG.length; i++) {
    const g = FSEG[i];
    const px = x - g.a[0],
      pz = z - g.a[1],
      u = Math.max(0, Math.min(g.l, px * g.tx + pz * g.tz));
    const dx = px - g.tx * u,
      dz = pz - g.tz * u;
    if (dx * dx + dz * dz > best * best * (1 + 1e-9) + 1e-9) continue;
    const d = Math.hypot(dx, dz);
    if (d < best) {
      best = d;
      s = g.s + u;
      sg = px * g.nx + pz * g.nz < 0 ? -1 : 1;
    }
  }
  return { s, d: best * sg };
}
