import { toHalf } from '../../../../engine/half.js';
import { L, inside } from '../../../plan/ground.js';
import * as plan from '../../../plan/light.js';

export const MASS = {
  cover: 0.7,
  reach: [1.0, 3.0],
  edge: [-0.3, 0.6],
  guard: 1.5,
  spare: 0.6,
  pool: 0.4,
  poolR: [0.2, 2.2],
  poolT: [1.5, 4.0],
  roles: { key: 1, accent: 0.5, far: 0.4 },
  spread: 0.35,
  pivot: -0.6,
  lo: -0.8,
  hi: 0.3,
  rel: 0,
  top: 3,
  far: 2.5,
  farY: 1,
  wing: 0.8,
  endKeep: [1.0, 3.0],
  normY: 3,
};

const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
let LUT;
export const lut = () =>
  (LUT ||= Float32Array.from({ length: 65536 }, (_, h) => {
    const e = (h >> 10) & 31,
      m = h & 1023,
      s = h & 32768 ? -1 : 1;
    return s * (e ? (1 + m / 1024) * 2 ** (e - 15) : (m / 1024) * 2 ** -14);
  }));

export async function readProbes(r, t) {
  const d = r.device,
    W = t.width,
    H = t.height,
    D = t.depthOrArrayLayers,
    row = Math.ceil((W * 8) / 256) * 256;
  const b = d.createBuffer({ size: row * H * D, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }),
    e = d.createCommandEncoder();
  e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row, rowsPerImage: H }, [W, H, D]);
  d.queue.submit([e.finish()]);
  await b.mapAsync(GPUMapMode.READ);
  const A = new Uint16Array(b.getMappedRange()),
    out = new Uint16Array(W * H * D * 4);
  for (let j = 0; j < H * D; j++) out.set(A.subarray((j * row) / 2, (j * row) / 2 + W * 4), j * W * 4);
  b.unmap();
  b.destroy();
  return out;
}

function blur(v, w, dims, rad) {
  const n = v.length,
    [nx, ny, nz] = dims,
    str = [1, nx, nx * ny];
  let s = v.map((q, i) => q * w[i]),
    q = Float32Array.from(w);
  for (let ax = 0; ax < 3; ax++) {
    const R = Math.ceil(rad[ax] * 1.5),
      sg = rad[ax] * 0.6,
      K = [];
    for (let k = -R; k <= R; k++) K.push(Math.exp(-0.5 * (k / sg) ** 2));
    const s2 = new Float32Array(n),
      q2 = new Float32Array(n),
      N = dims[ax],
      S = str[ax];
    for (let z = 0; z < nz; z++)
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++) {
          const i = x + nx * (y + ny * z),
            c = ax === 0 ? x : ax === 1 ? y : z;
          let a = 0,
            b = 0;
          for (let k = Math.max(-R, -c); k <= Math.min(R, N - 1 - c); k++) {
            const j = i + k * S,
              kk = K[k + R];
            a += s[j] * kk;
            b += q[j] * kk;
          }
          s2[i] = a;
          q2[i] = b;
        }
    s = s2;
    q = q2;
  }
  return s.map((a, i) => (q[i] > 1e-4 ? a / q[i] : v[i]));
}

export function massField(P, info, o) {
  const M = { ...MASS, ...o },
    T = lut(),
    [nx, ny, nz] = info.dims,
    n = nx * ny * nz,
    sp = 1 / info.invSize[0],
    sun = plan.SUN_DIR;
  const at = (i, s) => {
    const x = i % nx,
      y = Math.floor(i / nx) % ny,
      z = Math.floor(i / (nx * ny));
    return ((z * ny * 2 + y + (s >= 3 ? ny : 0)) * nx * 3 + x + (s % 3) * nx) * 4;
  };
  const pos = new Float32Array(n * 3),
    l = new Float32Array(n),
    w = new Float32Array(n),
    room = new Int8Array(n),
    D = new Float32Array(n);
  const mean = [0, 0, 0],
    cnt = [0, 0, 0],
    off = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const x = info.min[0] + (i % nx) * sp,
      y = info.min[1] + (Math.floor(i / nx) % ny) * sp,
      z = info.min[2] + Math.floor(i / (nx * ny)) * sp,
      c = at(i, 0);
    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;
    l[i] = Math.log2(Math.max(0.2126 * T[P[c]] + 0.7152 * T[P[c + 1]] + 0.0722 * T[P[c + 2]], 0.03));
    if (!inside(x, y, z, -0.1)) continue;
    room[i] = z < L.z0 - L.partT / 2 ? 2 : 1;
    if (T[P[at(i, 2) + 3]] > 0.9) {
      w[i] = 1;
      if (y < M.normY) {
        mean[room[i]] += l[i];
        cnt[room[i]]++;
      }
    }
  }
  for (const k of [1, 2]) mean[k] /= Math.max(cnt[k], 1);
  const b = blur(l, w, info.dims, [M.far / sp, M.farY / sp, M.far / sp]);
  const opens = plan.OPENINGS || [],
    events = opens.filter((q) => q.role === 'event' || q.site),
    cover = plan.COVER || [];
  for (let i = 0; i < n; i++) {
    const k = room[i];
    if (!k) continue;
    const x = pos[i * 3],
      y = pos[i * 3 + 1],
      z = pos[i * 3 + 2],
      t = x * sun[0] + y * sun[1] + z * sun[2];
    let d = 0;
    if (M.spread) {
      const v = M.spread * (b[i] - M.pivot - (M.rel ? mean[k] : 0));
      d =
        v < 0
          ? M.lo * Math.tanh(v / M.lo)
          : M.hi * Math.tanh(v / M.hi) * (M.top ? 1 - ss(M.top - 1, M.top + 1.5, y) : 1);
    }
    let od = 9,
      g = 0,
      free = 1;
    if (M.guard)
      for (const q of events) free *= ss(M.guard * 0.5, M.guard, Math.hypot(x - q.at[0], y - q.at[1], z - q.at[2]));
    for (const q of opens) {
      const e = plan.openD(q, x, y, z, 0);
      if (e < od) od = e;
      const w = q.site || q.role === 'event' ? 0 : (q.pool ?? M.roles[q.role] ?? 0);
      if (M.pool && w && e < M.poolR[1])
        g = Math.max(g, w * (1 - ss(M.poolR[0], M.poolR[1], e)) * (1 - ss(M.poolT[0], M.poolT[1], Math.abs(t - q.t0))));
    }
    d += M.pool * g * free;
    const out = M.cover ? ss(-0.2, 0.6, od) * free : 0;
    if (out > 0) {
      let c = 0;
      for (const q of cover) {
        const s = Math.abs(t - q.t0);
        if (s > M.reach[1]) continue;
        c = Math.max(
          c,
          q.k * out * (1 - ss(M.edge[0], M.edge[1], plan.openD(q, x, y, z, 0))) * (1 - ss(M.reach[0], M.reach[1], s)),
        );
      }
      d -= M.cover * c * (1 - M.spare * (1 - ss(-3, -1, b[i] - mean[k])));
    }
    if (k === 2) d *= M.wing;
    D[i] = d;
    if (w[i] && y < M.normY) off[k] -= d / cnt[k];
  }
  for (let i = 0; i < n; i++) {
    D[i] += off[room[i]];
    if (room[i] === 2 && D[i] < 0) D[i] *= ss(M.endKeep[0], M.endKeep[1], pos[i * 3 + 2] - L.wz0);
  }
  return { D, l, b, w, room, pos, at, off, mean };
}

export function writeProbes(r, P, info, F) {
  const T = lut(),
    out = new Uint16Array(P);
  for (let i = 0; i < F.D.length; i++) {
    if (!F.D[i]) continue;
    const g = 2 ** F.D[i];
    for (let s = 0; s < 4; s++) {
      const c = F.at(i, s);
      for (let k = 0; k < 3; k++) out[c + k] = toHalf(T[P[c + k]] * g);
    }
  }
  const [nx, ny, nz] = info.dims,
    size = [nx * 3, ny * 2, nz];
  const t = r.device.createTexture({
    size,
    dimension: '3d',
    format: 'rgba16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC,
  });
  r.device.queue.writeTexture({ texture: t }, out, { bytesPerRow: size[0] * 8, rowsPerImage: size[1] }, size);
  return t;
}

export async function shapeMass(r, o, from = r.probeTex) {
  const info = r.probeInfo;
  if (!info) return from;
  const P = await readProbes(r, from);
  return writeProbes(r, P, info, massField(P, info, o));
}
