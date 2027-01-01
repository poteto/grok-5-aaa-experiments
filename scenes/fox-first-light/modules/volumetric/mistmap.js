import * as layout from '../../world/layout.js';
import { makeNoise } from '../../engine/noise.js';
import { f32to16 } from './envmap.js';

export const MIST_EXTENT = 192;
const N = 256;
const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function blur(src, n, r) {
  const tmp = new Float32Array(n * n),
    out = new Float32Array(n * n);
  for (let pass = 0; pass < 2; pass++) {
    const a = pass ? out : src;
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += a[j * n + Math.min(n - 1, Math.max(0, i))];
      for (let i = 0; i < n; i++) {
        tmp[j * n + i] = s / (2 * r + 1);
        s += a[j * n + Math.min(n - 1, i + r + 1)] - a[j * n + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = -r; j <= r; j++) s += tmp[Math.min(n - 1, Math.max(0, j)) * n + i];
      for (let j = 0; j < n; j++) {
        out[j * n + i] = s / (2 * r + 1);
        s += tmp[Math.min(n - 1, j + r + 1) * n + i] - tmp[Math.max(0, j - r) * n + i];
      }
    }
  }
  return out;
}

export function buildMistMap(world, opts = {}) {
  const hfn = world.terrain?.height || layout.baseHeight;
  const trees = world.forest?.trees || [];
  const noise = makeNoise(77 + (opts.seed || 1));
  const cell = MIST_EXTENT / N;
  const X = (i) => (i + 0.5) * cell - MIST_EXTENT / 2;
  const scale = opts.scale ?? 0.09,
    cut = opts.cut ?? 0.05;
  const dens = new Float32Array(N * N);
  for (const t of trees) {
    if ((t.h || 12) < 3) continue;
    const i = Math.floor((t.x + MIST_EXTENT / 2) / cell),
      j = Math.floor((t.z + MIST_EXTENT / 2) / cell);
    if (i >= 0 && j >= 0 && i < N && j < N) dens[j * N + i] += 1;
  }
  const densB = blur(dens, N, 5);
  let mean = 0,
    cnt = 0;
  for (let k = 0; k < N * N; k++)
    if (densB[k] > 1e-4) {
      mean += densB[k];
      cnt++;
    }
  mean = cnt ? mean / cnt : 1;
  const H = new Float32Array(N * N);
  for (let j = 0; j < N; j += 2)
    for (let i = 0; i < N; i += 2) {
      const h = hfn(X(i) + cell / 2, X(j) + cell / 2);
      H[j * N + i] = H[j * N + i + 1] = H[(j + 1) * N + i] = H[(j + 1) * N + i + 1] = h;
    }
  const Hb = blur(H, N, 12);
  const C = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++)
      C[j * N + i] = world.film?.ground
        ? 1 - Math.min(1, 1.5 * (world.film.ground.mask(X(i), X(j), 1) + world.film.ground.mask(X(i), X(j), 2)))
        : layout.clearing(X(i), X(j));
  const C1 = blur(C, N, Math.round((opts.ring ?? 9) / cell)),
    C2 = blur(C, N, Math.round((opts.ring2 ?? 20) / cell));
  const track = layout.FOX_TRACK,
    camT = layout.CAMERA_TRACK;
  const corridor = [];
  if (world.film) {
    for (const s of world.film.shots)
      if (s.hunt)
        corridor.push([
          [s.cam.position[0], s.cam.position[2]],
          [s.cam.target[0], s.cam.target[2]],
        ]);
  } else if (track && camT && layout.distToPolyline)
    for (let a = 0; a < camT.length; a += 2)
      for (let b = 0; b < track.length; b += 2)
        if (Math.abs(track[b][0] - camT[a][0]) < 9) corridor.push([camT[a], track[b]]);
  const data = new Float32Array(N * N * 4);
  const ringK = opts.ringK ?? 0.6,
    ring2K = opts.ring2K ?? 0.8;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        x = X(i),
        z = X(j);
      const open = 1 - sstep(0.3, 1.6, densB[k] / mean);
      const hollow = Math.max(-1, Math.min(1, (Hb[k] - H[k]) * 6));
      const n = noise.fbm2(x * scale, z * scale, 3);
      const wob = noise.fbm2(x * 0.07 + 11, z * 0.07 + 5, 2);
      const c = C[k];
      let pool = sstep(cut, cut + 0.25, n + 0.3 * (open - 0.5) + 0.15 * hollow) * (opts.scatter ?? 0.5);
      const bf = opts.bf ?? 0.28;
      const brk = sstep(-0.2, 0.25, noise.fbm2(x * bf - 30, z * bf * 0.6 + 8, 2));
      const brk2 = sstep(-0.2, 0.25, noise.fbm2(x * bf * 0.7 + 70, z * bf * 0.5 - 21, 2));
      const r1 = Math.exp(-(((C1[k] - 0.22 - 0.08 * wob) / 0.07) ** 2));
      const r2 = Math.exp(-(((C2[k] - 0.07 - 0.03 * wob) / 0.025) ** 2));
      pool = Math.max(
        pool,
        ringK * r1 * ((opts.r1f ?? 0.15) + (1 - (opts.r1f ?? 0.15)) * brk),
        ring2K * r2 * (0.15 + 0.85 * brk2),
      );
      pool *= 1 - 0.95 * c;
      if (corridor.length && Math.abs(x) < 40 && Math.abs(z) < 40) {
        let d = 1e9;
        for (const seg of corridor) d = Math.min(d, layout.distToPolyline(x, z, seg));
        pool *= sstep(opts.c0 ?? 3, opts.c1 ?? 8, d);
      }
      const edge = 1 - sstep(MIST_EXTENT * 0.42, MIST_EXTENT * 0.5, Math.max(Math.abs(x), Math.abs(z)));
      data[k * 4] = Math.min(1, pool) * edge;
      data[k * 4 + 1] = 0.5 + 1.1 * sstep(-0.3, 0.3, noise.fbm2(x * 0.22 + 40, z * 0.12 - 17, 2));
      data[k * 4 + 2] = open;
      data[k * 4 + 3] = 1;
    }
  return { data, n: N };
}

export function mistMapTexture(device, map) {
  const tex = device.createTexture({
    size: [map.n, map.n],
    format: 'rgba16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    label: 'mistMap',
  });
  device.queue.writeTexture({ texture: tex }, f32to16(map.data), { bytesPerRow: map.n * 8 }, [map.n, map.n]);
  return tex;
}
