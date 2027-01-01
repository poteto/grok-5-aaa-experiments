import { baseHeight, clearing } from '../../world/layout.js';
import { makeNoise } from '../../engine/noise.js';

export const ENV_EXTENT = 256;
const N = 256;

export function getEnvMap(r, world) {
  if (world.__lightEnv) return world.__lightEnv;
  const device = r.device;
  const data = new Float32Array(N * N * 4);
  const hfn = world.terrain?.height || baseHeight;
  const forest = world.forest;
  const noise = makeNoise(31 + (world.seed || 1));
  const occ = new Float32Array(N * N);
  const cell = ENV_EXTENT / N;
  if (forest?.trees?.length && world.__perfOcc?.trees === forest.trees) occ.set(world.__perfOcc.occ);
  else if (forest?.trees?.length) {
    const G = 128,
      GY = 24,
      gc = ENV_EXTENT / G,
      gy = 1.0;
    const dens = new Float32Array(G * G * GY);
    for (const t of forest.trees) {
      const h = t.h || 12,
        cr = Math.min(4.0, Math.max(1.0, h * 0.17)),
        tr = t.r || 0.15;
      const x0 = Math.floor((t.x - cr) / gc + G / 2),
        x1 = Math.floor((t.x + cr) / gc + G / 2);
      const z0 = Math.floor((t.z - cr) / gc + G / 2),
        z1 = Math.floor((t.z + cr) / gc + G / 2);
      for (let z = Math.max(0, z0); z <= Math.min(G - 1, z1); z++)
        for (let x = Math.max(0, x0); x <= Math.min(G - 1, x1); x++) {
          const px = (x + 0.5 - G / 2) * gc - t.x,
            pz = (z + 0.5 - G / 2) * gc - t.z;
          const d2 = px * px + pz * pz;
          for (let y = 0; y < GY; y++) {
            const py = (y + 0.5) * gy;
            if (py > h) break;
            let s = 0;
            if (d2 < (gc * 0.75) ** 2) s += Math.min(1, (2 * tr) / gc) * 0.9 * (1 - (py / h) * 0.7);
            const cy = (py - h * 0.62) / (h * 0.36);
            const rr = d2 / (cr * cr) + cy * cy;
            if (rr < 1) s += 0.1 * (1 - rr * 0.5);
            dens[(y * G + z) * G + x] += s;
          }
        }
    }
    const dirs = [];
    const NA = 8,
      NE = 3;
    for (let e = 0; e < NE; e++)
      for (let a = 0; a < NA; a++) {
        const u = (e + 0.5) / NE;
        const st = Math.sqrt(u),
          ct = Math.sqrt(1 - u);
        const ph = ((a + 0.5 * (e & 1)) / NA) * Math.PI * 2;
        dirs.push([Math.cos(ph) * st, ct, Math.sin(ph) * st]);
      }
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = ((i + 0.5) / N - 0.5) * ENV_EXTENT,
          z = ((j + 0.5) / N - 0.5) * ENV_EXTENT;
        let vis = 0;
        for (const d of dirs) {
          let tau = 0;
          for (let s = 0.5; s < 40; s += 1.0) {
            const px = x + d[0] * s,
              py = 0.3 + d[1] * s,
              pz = z + d[2] * s;
            const gx = Math.floor(px / gc + G / 2),
              gz = Math.floor(pz / gc + G / 2),
              gyy = Math.floor(py / gy);
            if (gyy >= GY) break;
            if (gx < 0 || gz < 0 || gx >= G || gz >= G) continue;
            tau += dens[(gyy * G + gz) * G + gx] * 0.5;
            if (tau > 5) break;
          }
          const T = Math.exp(-tau);
          vis += T;
        }
        vis /= dirs.length;
        const k = j * N + i;
        occ[k] = 1 - vis;
      }
  }
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = ((i + 0.5) / N - 0.5) * ENV_EXTENT,
        z = ((j + 0.5) / N - 0.5) * ENV_EXTENT;
      const k = j * N + i;
      const h = hfn(x, z);
      const c = world.film?.ground
        ? 1 - Math.min(1, 1.5 * (world.film.ground.mask(x, z, 1) + world.film.ground.mask(x, z, 2)))
        : clearing(x, z);
      let o = occ[k];
      if (!forest?.trees?.length) {
        if (forest?.canopyOcclusion) {
          try {
            o = Math.min(1, Math.max(0, forest.canopyOcclusion(x, z)));
          } catch (e) {
            o = 0;
          }
        } else o = (1 - c) * 0.45;
      }
      const pool = Math.min(
        1,
        Math.max(
          0,
          0.55 +
            0.45 * noise.fbm2(x * 0.045, z * 0.045, 3) +
            0.35 * c -
            0.6 * (world.film?.ground ? Math.max(-1, Math.min(1, h * 0.2)) : h),
        ),
      );
      data[k * 4] = h;
      data[k * 4 + 1] = c;
      data[k * 4 + 2] = o;
      data[k * 4 + 3] = pool;
    }
  const tex = device.createTexture({
    size: [N, N],
    format: 'rgba16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    label: 'lightEnv',
  });
  device.queue.writeTexture({ texture: tex }, f32to16(data), { bytesPerRow: N * 8 }, [N, N]);
  world.__lightEnv = { tex, view: tex.createView(), extent: ENV_EXTENT, hasForest: !!forest?.trees?.length };
  return world.__lightEnv;
}

const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
export function f32to16(arr) {
  const out = new Uint16Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    f32[0] = arr[i];
    const x = u32[0];
    const sign = (x >>> 16) & 0x8000;
    let e = ((x >>> 23) & 0xff) - 127 + 15;
    let m = x & 0x7fffff;
    if (e <= 0) {
      out[i] = sign;
      continue;
    }
    if (e >= 31) {
      out[i] = sign | 0x7bff;
      continue;
    }
    out[i] = sign | (e << 10) | (m >>> 13);
  }
  return out;
}

export const ENV_WGSL = /* wgsl */ `
fn envUV(xz: vec2f) -> vec2f { return xz / ${ENV_EXTENT.toFixed(1)} + 0.5; }
`;
