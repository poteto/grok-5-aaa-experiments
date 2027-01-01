const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sm = (a, b, v) => {
  const t = sat((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function h2(x, y, s) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vn(x, y, s) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = h2(i, j, s),
    b = h2(i + 1, j, s),
    c = h2(i, j + 1, s),
    d = h2(i + 1, j + 1, s);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
const fbm = (x, y, s) => sat(0.5 + (vn(x, y, s) * 0.65 + vn(x * 2.3 + 7, y * 2.3, s + 1) * 0.35 - 0.5) * 1.6);

function blur(A, nx, nz, r) {
  const T = new Float32Array(A.length),
    k = 1 / (2 * r + 1),
    cl = (i, n) => (i < 0 ? 0 : i >= n ? n - 1 : i);
  for (let p = 0; p < 2; p++)
    for (const [S, D, len, rows, st, rs] of [
      [A, T, nx, nz, 1, nx],
      [T, A, nz, nx, nx, 1],
    ]) {
      for (let j = 0; j < rows; j++) {
        const o = j * rs;
        let s = 0;
        for (let i = -r; i <= r; i++) s += S[o + cl(i, len) * st];
        for (let i = 0; i < len; i++) {
          D[o + i * st] = s * k;
          s += S[o + cl(i + r + 1, len) * st] - S[o + cl(i - r, len) * st];
        }
      }
    }
  return A;
}

export function layoutSand(F, rubble, P, ma, mb) {
  const { nx, nz, cell, minX, minZ } = F,
    N = nx * nz,
    zero = new Float32Array(N);
  const g = (k) => F[k] || zero;
  const dist = F.dist || new Float32Array(N).fill(10),
    ao = F.ao || new Float32Array(N).fill(1);
  const dark = g('dark'),
    hash = g('hash'),
    cyano = g('cyano'),
    bio = g('bio'),
    contact = g('contact'),
    halo = g('halo'),
    drift = g('drift');
  const cover = g('rubbleVis'),
    fill = g('rubbleFill');
  const dS = blur(
    Float32Array.from(dist, (v) => Math.min(Math.max(v, 0), 8)),
    nx,
    nz,
    2,
  );
  const dens = new Float32Array(N),
    core = new Float32Array(N),
    I = rubble.instances?.();
  if (I)
    for (let i = 0; i < I.owner.length; i++) {
      const kind = rubble.variants?.[I.owner[i]]?.kind;
      if (kind === 'shell' || kind === 'halimeda') continue;
      const x = I.data[i * 16],
        z = I.data[i * 16 + 2],
        r = I.radius[i],
        R1 = r + 0.4,
        R0 = r + 0.2;
      const i0 = Math.max(0, Math.ceil((x - R1 - minX) / cell)),
        i1 = Math.min(nx - 1, Math.floor((x + R1 - minX) / cell));
      const j0 = Math.max(0, Math.ceil((z - R1 - minZ) / cell)),
        j1 = Math.min(nz - 1, Math.floor((z + R1 - minZ) / cell));
      for (let j = j0; j <= j1; j++)
        for (let q = i0; q <= i1; q++) {
          const d2 = (minX + q * cell - x) ** 2 + (minZ + j * cell - z) ** 2,
            k = j * nx + q;
          if (d2 < R1 * R1) dens[k] += (1 - d2 / (R1 * R1)) * Math.min(1.5, 0.4 + r * 4);
          if (d2 < R0 * R0) core[k] += (1 - d2 / (R0 * R0)) * 0.6;
        }
    }
  const cl = blur(dens, nx, nz, 1),
    cv = blur(Float32Array.from(cover), nx, nz, 1);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        o = k * 4,
        x = minX + i * cell,
        z = minZ + j * cell;
      const n1 = fbm(x * 0.3, z * 0.3, 11),
        n2 = fbm(x * 0.9, z * 0.9, 21);
      const reach = P.reach * (0.55 + 0.9 * n1),
        d = dS[k] + (n2 - 0.5) * 0.6 * reach;
      const toe = 1 - sm(0, reach, d);
      const clump = sm(0.5, 2.0, cl[k]);
      const apron = sat(Math.max(toe, clump * P.clump, halo[k] * 0.5) * P.apron);
      const open = 1 - sm(0.05, 0.6, apron);
      const bed = sat(
        Math.max(
          1 - sm(0.1, reach * 0.7, d),
          clump * 0.5 * sm(3.5, 1.5, dS[k]),
          (cv[k] * 0.5 + fill[k]) * 0.25,
          drift[k] * 0.4,
        ) *
          (0.6 + 0.8 * n2),
      );
      ma[o] = sat(ao[k] * (1 - 0.3 * contact[k])) * 255;
      ma[o + 1] = sat(dark[k] * (1 - P.cleanse * open) + P.film * apron * 0.3) * 255;
      ma[o + 2] = sat(Math.max(hash[k] * (1 - P.dehash * open), apron * 0.9)) * 255;
      ma[o + 3] = sat(cyano[k] * (1 - P.cleanse * open)) * 255;
      const mg = F.margin ? F.margin.fan[k] : 0;
      mb[o] = sat(bio[k]) * 255;
      mb[o + 1] = Math.max(apron, mg * 0.8) * 255;
      mb[o + 2] = Math.max(bed, mg * 0.6) * 255;
      mb[o + 3] = sat(core[k]) * 255;
    }
}
