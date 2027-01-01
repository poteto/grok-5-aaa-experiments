import { FIELD as owField } from '../../../core/eng/open-knobs.js';
//
//
import { halfArray } from '../../../core/util.js';
import { farMove } from '../../../core/eng/open/range.js';
import { hasField, moveAt } from '../../../core/eng/open-spread-cull.js';
import { carryBody } from '../../../core/eng/open/open-far-air.js';

export const airMoves = () => owField.K?.on > 0.5;
const move = (x, y, z) => (hasField() ? moveAt(x, y, z) : farMove([x, y, z]));

//
function back(H, x, z) {
  let px = x,
    pz = z;
  for (let i = 0; i < 7; i++) {
    const o = move(px, H(px, pz), pz);
    px += (x - px - o[0]) * 0.8;
    pz += (z - pz - o[2]) * 0.8;
  }
  return [px, pz];
}

//
function lattice(H, x0, z0, sx, sz, lx, lz) {
  const L = new Float32Array(lx * lz * 2);
  for (let j = 0; j < lz; j++)
    for (let i = 0; i < lx; i++) L.set(back(H, x0 + (i * sx) / (lx - 1), z0 + (j * sz) / (lz - 1)), (j * lx + i) * 2);
  return (x, z) => {
    const fi = Math.min(lx - 1.001, Math.max(0, ((x - x0) / sx) * (lx - 1))),
      fj = Math.min(lz - 1.001, Math.max(0, ((z - z0) / sz) * (lz - 1)));
    const i = fi | 0,
      j = fj | 0,
      s = fi - i,
      t = fj - j,
      q = (j * lx + i) * 2,
      r = q + lx * 2;
    const g = (c) => (L[q + c] * (1 - s) + L[q + 2 + c] * s) * (1 - t) + (L[r + c] * (1 - s) + L[r + 2 + c] * s) * t;
    return [g(0), g(1)];
  };
}

export function carryAir(dev, X, M, map, H, D) {
  const { x0, z0, sx, sz, nx, nz } = M,
    cx = sx / nx,
    cz = sz / nz,
    n = nx * nz;
  const gAt = (x, z) => {
    const i = Math.min(nx - 1, Math.max(0, ((x - x0) / cx) | 0)),
      j = Math.min(nz - 1, Math.max(0, ((z - z0) / cz) | 0));
    return map.G[j * nx + i];
  };
  const inv = lattice(gAt, x0, z0, sx, sz, 57, 61);
  const A = new Float32Array(n * 4),
    B = new Float32Array(n * 4),
    mist = X.mist;
  //
  const dG = new Float32Array(n).fill(NaN),
    dF = new Float32Array(n);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = x0 + (i + 0.5) * cx,
        z = z0 + (j + 0.5) * cz,
        [px, pz] = inv(x, z);
      const fi = Math.min(nx - 1.001, Math.max(0, (px - x0) / cx - 0.5)),
        fj = Math.min(nz - 1.001, Math.max(0, (pz - z0) / cz - 0.5));
      const ii = fi | 0,
        jj = fj | 0,
        u = fi - ii,
        v = fj - jj,
        c0 = jj * nx + ii,
        k = c0 * 4,
        o = (j * nx + i) * 4;
      const at = (F, c) =>
        (F[k + c] * (1 - u) + F[k + 4 + c] * u) * (1 - v) +
        (F[k + nx * 4 + c] * (1 - u) + F[k + nx * 4 + 4 + c] * u) * v;
      if (Number.isNaN(dG[c0])) {
        const qx = x0 + (ii + 0.5) * cx,
          qz = z0 + (jj + 0.5) * cz;
        dG[c0] = move(qx, map.out[k], qz)[1];
        dF[c0] = move(qx, Math.min(map.out[k], map.out[k + 2]), qz)[1];
      }
      const dy = dG[c0];
      A[o] = at(map.out, 0) + dy;
      A[o + 1] = at(map.out, 1) + dy;
      A[o + 2] = at(map.out, 2) + dF[c0];
      A[o + 3] = at(map.out, 3);
      if (mist) {
        for (let c = 0; c < 4; c++) B[o + c] = at(mist, c) + (c === 1 ? dy : 0);
        //
        const r = Math.hypot(px, pz - 100),
          s = r > 300 ? Math.hypot(x, z - 100) / r : 1;
        B[o] /= Math.min(2.5, Math.max(1, s * s * s));
      }
    }
  dev.queue.writeTexture({ texture: X.tex }, halfArray(A), { bytesPerRow: nx * 8 }, [nx, nz]);
  if (mist) dev.queue.writeTexture({ texture: X.tex2 }, halfArray(B), { bytesPerRow: nx * 8 }, [nx, nz]);
  if (D?.packBodies && map.G.bodies) {
    const list = map.G.bodies.map((b) => {
      const g = Math.min(b.y, H(b.x, b.z)),
        o = move(b.x, g, b.z),
        k = Math.max(1, Math.hypot(b.x + o[0], b.z + o[2]) / Math.max(Math.hypot(b.x, b.z), 1));
      return { ...b, x: b.x + o[0], y: b.y + o[1], z: b.z + o[2], a: b.a * k, b: b.b * k, w: b.w / k };
    });
    if (D.findFeet) {
      const wide = lattice(H, -12000, -12000, 24000, 24000, 41, 41);
      list.feet = D.findFeet((x, z) => {
        const [px, pz] = wide(x, z),
          h = H(px, pz);
        return h + move(px, h, pz)[1];
      });
    } else list.feet = map.G.bodies.feet;
    D.packBodies(list, X.U, D.D0 * 4);
    dev.queue.writeBuffer(X.ub, 0, X.U);
  }
}

//
export const carryClouds = (L) =>
  L.map((b) => {
    const M = carryBody({ ...b, yaw: b.yaw || 0 }, -1),
      k = M.grow;
    return { ...M, r: [M.r[0], b.r[1] * Math.sqrt(k), M.r[2]], dens: b.dens / k };
  });
