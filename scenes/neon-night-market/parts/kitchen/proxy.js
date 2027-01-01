import { Mesh, VF, MATS } from '../../core/mesh.js';
import { Geo, KV, MAT, foodGeo } from './geo.js';
import { WOK } from './drive.js';
import { ladleGuard } from './contact.js';

const TO = {
  wokIn: 'iron',
  wokOut: 'iron',
  rim: 'iron',
  iron: 'iron',
  cast: 'iron',
  steel: 'steel',
  range: 'steel',
  ladle: 'steel',
  brass: 'steel',
  wood: 'wood',
  glaze: 'ceramic',
  glass: 'glass',
  liquid: 'plain',
  plastic: 'plastic',
  cloth: 'cloth',
  emit: 'emit',
  raw: 'food',
  paper: 'paper',
  rubber: 'rubber',
};
const MAP = [];
for (const [k, v] of Object.entries(TO)) MAP[MAT[k]] = MATS.indexOf(v);

export function toEngine(src, dst = new Mesh(src.nv), keep) {
  const base = dst.nv;
  for (let i = 0; i < src.nv; i++) {
    const o = i * VF,
      v = src.v;
    dst.col = [v[o + 8], v[o + 9], v[o + 10]];
    dst.mat = MAP[v[o + 11]] ?? 0;
    dst.wear = Math.min(1, v[o + 12]);
    dst.wet = Math.min(1, v[o + 13]);
    dst.aux = 0;
    dst.vert(v[o], v[o + 1], v[o + 2], v[o + 3], v[o + 4], v[o + 5], v[o + 6], v[o + 7]);
    dst.v[(base + i) * VF + 15] = v[o + 15];
  }
  for (let i = 0; i < src.ni; i += 3)
    if (!keep || keep(src.v, src.idx[i] * VF)) dst.tri(base + src.idx[i], base + src.idx[i + 1], base + src.idx[i + 2]);
  return dst;
}

export function addHandle(dst, V, I, mat) {
  const base = dst.nv;
  for (let o = 0; o < V.length; o += 11) {
    const j = dst.vert(V[o], V[o + 1], V[o + 2], V[o + 3], V[o + 4], V[o + 5], V[o + 6], V[o + 7]) * VF;
    dst.v[j + 8] = V[o + 8];
    dst.v[j + 9] = V[o + 9];
    dst.v[j + 10] = V[o + 10];
    dst.v[j + 11] = mat;
    dst.v[j + 12] = 0.6;
    dst.v[j + 13] = 0.15;
    dst.v[j + 14] = 1;
    dst.v[j + 15] = 1;
  }
  for (let i = 0; i < I.length; i += 3) dst.tri(base + I[i], base + I[i + 1], base + I[i + 2]);
  return dst;
}

const still = (P0) => {
  let done = null;
  return (t, out) => {
    if (done !== out) {
      out.set(P0);
      done = out;
    }
    return out;
  };
};

export function toolProxy(parts, drive, live) {
  const M = new Mesh(30000),
    ends = [];
  for (const p of parts) {
    toEngine(p, M);
    ends.push(M.nv);
  }
  const P0 = new Float32Array(M.nv * 6),
    at = [Float32Array.from(drive.wok(0)), Float32Array.from(drive.ladle(0))];
  for (let i = 0, b = 0; i < M.nv; i++) {
    while (i >= ends[b]) b++;
    const B = at[b],
      q = i * VF,
      r = i * 6,
      x = M.v[q],
      y = M.v[q + 1],
      z = M.v[q + 2],
      nx = M.v[q + 3],
      ny = M.v[q + 4],
      nz = M.v[q + 5];
    P0[r] = B[0] * x + B[1] * y + B[2] * z + B[3];
    P0[r + 1] = B[4] * x + B[5] * y + B[6] * z + B[7];
    P0[r + 2] = B[8] * x + B[9] * y + B[10] * z + B[11];
    const mx = B[0] * nx + B[1] * ny + B[2] * nz,
      my = B[4] * nx + B[5] * ny + B[6] * nz,
      mz = B[8] * nx + B[9] * ny + B[10] * nz,
      l = 1 / (Math.hypot(mx, my, mz) || 1);
    P0[r + 3] = mx * l;
    P0[r + 4] = my * l;
    P0[r + 5] = mz * l;
  }
  return { name: 'wok', mesh: M, noMain: live, noShadow: false, place: still(P0) };
}

export function foodProxy(food, drive, o, live) {
  const G = new Geo(1 << 16);
  foodGeo(G, food, 0, { ...o, sub: 1, sides: 4, twins: Math.min(1, o.twins ?? 0), coarse: 1 });
  const g = G.data(),
    M = new Mesh(g.nv),
    FR = new Float32Array(food.N * 12),
    V = g.v;
  M.s('food', [0.5, 0.3, 0.1], { wet: 0.3, wear: 0.1 });
  const place = (t, out) => {
    food.frames(t, FR, 0);
    const W = drive.wok(t),
      L = drive.ladle(t),
      gl = [0, 0, 0],
      gc = [0, 0, 0];
    const toL = (x, y, z, o) => {
      x -= L[3];
      y -= L[7];
      z -= L[11];
      o[0] = L[0] * x + L[4] * y + L[8] * z;
      o[1] = L[1] * x + L[5] * y + L[9] * z;
      o[2] = L[2] * x + L[6] * y + L[10] * z;
    };
    for (let i = 0; i < g.nv; i++) {
      const q = i * KV,
        a = V[q + 3] * 12,
        b = V[q + 7] * 12,
        s = V[q + 10],
        s2 = s * s,
        s3 = s2 * s;
      let px, py, pz, sx, sy, sz, ux, uy, uz, tx, ty, tz;
      if (a === b) {
        sx = FR[a];
        sy = FR[a + 4];
        sz = FR[a + 8];
        ux = FR[a + 1];
        uy = FR[a + 5];
        uz = FR[a + 9];
        tx = FR[a + 2];
        ty = FR[a + 6];
        tz = FR[a + 10];
        const x = V[q],
          y = V[q + 1],
          z = V[q + 2];
        px = FR[a + 3] + sx * x + ux * y + tx * z;
        py = FR[a + 7] + sy * x + uy * y + ty * z;
        pz = FR[a + 11] + sz * x + uz * y + tz * z;
      } else {
        const h0 = 2 * s3 - 3 * s2 + 1,
          h1 = s3 - 2 * s2 + s,
          h2 = -2 * s3 + 3 * s2,
          h3 = s3 - s2,
          d0 = 6 * s2 - 6 * s,
          d1 = 3 * s2 - 4 * s + 1,
          d2 = -d0,
          d3 = 3 * s2 - 2 * s;
        tx = d0 * FR[a + 3] + d1 * FR[a + 2] + d2 * FR[b + 3] + d3 * FR[b + 2];
        ty = d0 * FR[a + 7] + d1 * FR[a + 6] + d2 * FR[b + 7] + d3 * FR[b + 6];
        tz = d0 * FR[a + 11] + d1 * FR[a + 10] + d2 * FR[b + 11] + d3 * FR[b + 10];
        let l = Math.hypot(tx, ty, tz) || 1;
        tx /= l;
        ty /= l;
        tz /= l;
        sx = FR[a] + (FR[b] - FR[a]) * s;
        sy = FR[a + 4] + (FR[b + 4] - FR[a + 4]) * s;
        sz = FR[a + 8] + (FR[b + 8] - FR[a + 8]) * s;
        const dd = sx * tx + sy * ty + sz * tz;
        sx -= dd * tx;
        sy -= dd * ty;
        sz -= dd * tz;
        l = Math.hypot(sx, sy, sz) || 1;
        sx /= l;
        sy /= l;
        sz /= l;
        ux = ty * sz - tz * sy;
        uy = tz * sx - tx * sz;
        uz = tx * sy - ty * sx;
        const x = V[q],
          y = V[q + 1],
          z = V[q + 2];
        px = h0 * FR[a + 3] + h1 * FR[a + 2] + h2 * FR[b + 3] + h3 * FR[b + 2] + sx * x + ux * y + tx * z;
        py = h0 * FR[a + 7] + h1 * FR[a + 6] + h2 * FR[b + 7] + h3 * FR[b + 6] + sy * x + uy * y + ty * z;
        pz = h0 * FR[a + 11] + h1 * FR[a + 10] + h2 * FR[b + 11] + h3 * FR[b + 10] + sz * x + uz * y + tz * z;
      }

      toL(px, py, pz, gl);
      if (gl[2] > 0.05 && gl[2] < 0.44 && Math.abs(gl[0]) < 0.07 && Math.abs(gl[1]) < 0.05) {
        toL(
          FR[a + 3] + (FR[b + 3] - FR[a + 3]) * s,
          FR[a + 7] + (FR[b + 7] - FR[a + 7]) * s,
          FR[a + 11] + (FR[b + 11] - FR[a + 11]) * s,
          gc,
        );
        if (ladleGuard(gl, gc)) {
          px = L[0] * gl[0] + L[1] * gl[1] + L[2] * gl[2] + L[3];
          py = L[4] * gl[0] + L[5] * gl[1] + L[6] * gl[2] + L[7];
          pz = L[8] * gl[0] + L[9] * gl[1] + L[10] * gl[2] + L[11];
        }
      }
      const ex = px - W[3],
        ey = py - W[7],
        ez = pz - W[11],
        lx = W[0] * ex + W[4] * ey + W[8] * ez,
        ly = W[1] * ex + W[5] * ey + W[9] * ez,
        lz = W[2] * ex + W[6] * ey + W[10] * ez,
        r2 = lx * lx + lz * lz,
        gap = ly - WOK.K * r2;
      if (r2 < 0.05 && gap < 0.003 && gap > -0.1 && (r2 < 0.0441 || ly > 0.06)) {
        const k = 0.003 - gap;
        px += W[1] * k;
        py += W[5] * k;
        pz += W[9] * k;
      }
      const nx = V[q + 4],
        ny = V[q + 5],
        nz = V[q + 6],
        w = i * 6;
      out[w] = px;
      out[w + 1] = py;
      out[w + 2] = pz;
      out[w + 3] = sx * nx + ux * ny + tx * nz;
      out[w + 4] = sy * nx + uy * ny + ty * nz;
      out[w + 5] = sz * nx + uz * ny + tz * nz;
    }
    return out;
  };
  const P0 = place(0, new Float32Array(g.nv * 6));
  for (let i = 0; i < g.nv; i++) {
    const w = i * 6,
      q = i * KV;
    M.col = [V[q + 12], V[q + 13], V[q + 14]];
    M.vert(P0[w], P0[w + 1], P0[w + 2], P0[w + 3], P0[w + 4], P0[w + 5], V[q + 8], V[q + 9]);
  }
  M.idx = Uint32Array.from(g.idx);
  M.ni = g.ni;
  return { name: 'food', mesh: M, noMain: live, noShadow: true, place: still(P0) };
}
