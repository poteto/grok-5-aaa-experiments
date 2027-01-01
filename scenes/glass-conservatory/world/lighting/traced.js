import { LAYOUT } from '../../engine/light/traced-layout.js';
import { toHalf } from '../../engine/half.js';
import { decodeCells, fill, atlasOf } from './traced-fill.js';

const URL_ = new URL('../../assets/light/traced.bin', import.meta.url).href;
const off = (() => {
  try {
    return new URLSearchParams(location.search).get('traced') === '0';
  } catch {
    return false;
  }
})();

async function inflate(u8) {
  const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
function unplane(src, k) {
  const n = src.length / k,
    o = new Uint8Array(src.length);
  for (let c = 0; c < k; c++) {
    const b = c * n;
    for (let i = 0; i < n; i++) o[i * k + c] = src[b + i];
  }
  return o;
}

export function wanted(engine) {
  return !off && engine.seed === 1 && !engine.only && typeof DecompressionStream === 'function';
}

export function start(engine) {
  if (engine.traced !== undefined) return engine.traced;
  if (!wanted(engine)) return (engine.traced = null);
  const T = (engine.traced = {});
  T.job = (async () => {
    const r = await fetch(URL_);
    if (!r.ok) throw new Error('traced light missing');
    const buf = await r.arrayBuffer(),
      n = new DataView(buf).getUint32(0, true);
    const H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
    if (H.bricks !== LAYOUT.bricks) throw new Error('traced light does not match');
    const S = {};
    await Promise.all(
      H.secs.map(async ([k, o, z]) => {
        S[k] = await inflate(new Uint8Array(buf, 4 + n + o, z));
      }),
    );
    const t0 = performance.now(),
      [AW, AH, AD] = LAYOUT.atlas,
      [IW, IH, ID] = LAYOUT.idx;
    const F = fill(H, S.occ, S.cm, decodeCells(S.cells, H.cells, H.levels)),
      atlas = atlasOf(H, F, AW, AH, AD);
    const idx = new Uint8Array(IW * IH * ID * 4);
    for (let k = 0; k < H.bricks; k++) {
      const o =
        ((F.where[k * 4 + 2] + LAYOUT.levels[F.where[k * 4 + 3]].z) * IH * IW +
          F.where[k * 4 + 1] * IW +
          F.where[k * 4]) *
        4;
      idx[o] = k % AW;
      idx[o + 1] = ((k / AW) | 0) % AH;
      idx[o + 2] = (k / (AW * AH)) | 0;
      idx[o + 3] = 255;
    }
    return {
      H,
      idx,
      atlas,
      leaf: S.leaf,
      probes: new Uint16Array(unplane(S.probes, 8).buffer),
      cache: new Uint16Array(unplane(S.cache, 8).buffer),
      bytes: buf.byteLength,
      ms: performance.now() - t0,
    };
  })().catch((e) => {
    console.warn('traced light unavailable:', e.message);
    return null;
  });
  return T;
}

function vol(d, size, data, format, bpp, label) {
  const t = d.createTexture({
    size,
    dimension: '3d',
    format,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC,
    label,
  });
  d.queue.writeTexture({ texture: t }, data, { bytesPerRow: size[0] * bpp, rowsPerImage: size[1] }, size);
  return t;
}

export async function load(engine, during) {
  const T = engine.traced;
  if (!T) return null;
  if (during) await during();
  const t0 = performance.now(),
    R = await T.job;
  if (!R) return null;
  const { H, probes } = R,
    d = engine.device,
    r = engine.renderer;
  const [AW, AH, AD] = LAYOUT.atlas;
  const ti = vol(d, LAYOUT.idx, R.idx, 'rgba8unorm', 4, 'traced.idx'),
    ta = vol(d, [AW * 20, AH * 5, AD * 5], new Uint8Array(R.atlas.buffer), 'rgba8unorm', 4, 'traced.cells');
  r.setExt(22, ti.createView());
  r.setExt(23, ta.createView());
  const P = H.probes,
    V = H.vox,
    [nx, ny, nz] = P.dims;
  const probeTex = vol(d, [nx * 3, ny * 2, nz], probes, 'rgba16float', 8, 'gi.probes'),
    cacheTex = vol(d, V.dims, R.cache, 'rgba16float', 8, 'gi.cache');
  r.traced = {
    k: LAYOUT.k.slice(),
    a: LAYOUT.a.slice(),
    b: LAYOUT.b.slice(),
    probes,
    P,
    tex: [ti, ta],
    leaf: R.leaf,
    nleaf: H.nleaf,
  };
  const T7 = r.traced,
    out7 = [1, 1, 1, 1],
    boxes = LAYOUT.levels
      .map((L, k) => ({ k, tex: L.tex, lo: L.o, hi: L.o.map((v, i) => v + L.b[i] * 4 * L.cs) }))
      .slice(1);
  const uq = (() => {
    try {
      const v = new URLSearchParams(location.search).get('q');
      return v != null && v !== '' && Number.isFinite(+v) ? +v : null;
    } catch {
      return null;
    }
  })();
  const QS = LAYOUT.qs || [1, 1, 1, 1, 0],
    CUTS = [0, 6, 10, 15.8, 21.4];
  T7.q = null;
  T7.at = (cam, t = 0) => {
    const k = T7.k;
    if (!(k[0] > 0.5)) return k;
    let sh = cam?.shot;
    if (!(Number.isInteger(sh) && sh >= 0 && sh < 5)) {
      sh = 0;
      while (sh < 4 && t >= CUTS[sh + 1]) sh++;
    }
    const q = uq ?? T7.q ?? r.engMove?.cones?.set ?? QS[sh];
    let tl = 0,
      cl = 0,
      dt = 1.5,
      dc = 8;
    const p = cam?.target || cam?.position || [0, 0, 0];
    for (const B of boxes) {
      let d2 = 0;
      for (let i = 0; i < 3; i++) {
        const e = Math.max(B.lo[i] - p[i], p[i] - B.hi[i], 0);
        d2 += e * e;
      }
      const dd = Math.sqrt(d2);
      if (B.tex) {
        if (dd < dt) {
          dt = dd;
          tl = B.k;
        }
      } else if (dd < dc) {
        dc = dd;
        cl = B.k;
      }
    }
    out7[0] = 1 + tl + cl * 8 + (k[0] > 1.5 ? 64 : 0) + (q >= 0.5 ? 128 : 0);
    out7[1] = k[1];
    out7[2] = k[2];
    out7[3] = k[3];
    return out7;
  };
  r.features.push({
    name: 'traced light',
    owner: 'lighting',
    dispose() {
      ti.destroy();
      ta.destroy();
    },
  });
  T.job = null;
  engine.loadLog?.push(
    `traced light: ${(R.bytes / 1e6).toFixed(1)} MB, ${H.bricks} bricks, ${Math.round(R.ms + performance.now() - t0)} ms`,
  );
  return {
    dims: V.dims,
    nvox: V.dims[0] * V.dims[1] * V.dims[2],
    vs: V.vs,
    bounds: { min: V.min, max: V.min.map((v, i) => v + V.dims[i] * V.vs) },
    pmin: P.min,
    pdims: P.dims,
    nprobes: nx * ny * nz,
    spacing: P.spacing,
    T: { traced: 1 },
    triTotal: 0,
    objs: 0,
    probeTex,
    cache: cacheTex,
    buffers: null,
    traced: true,
  };
}

const MERGE = `@group(0) @binding(0) var<storage, read_write> lit: array<vec2u>;
@group(0) @binding(1) var<storage, read> src: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x + g.y * 262144u; if (i >= arrayLength(&src)) { return; }
  lit[i].x = (lit[i].x & 255u) | (src[i] << 8u);
}`;
export async function leafLight(r, lit, n) {
  const T = r.traced;
  if (!T?.leaf) return false;
  if (T.nleaf !== n) {
    console.warn(`traced leaf light skipped: ${n} leaves`);
    T.leaf = null;
    return false;
  }
  const d = r.device,
    w = new Uint32Array(n),
    s = T.leaf;
  for (let i = 0; i < n; i++) w[i] = s[2 * n + i] | (s[i] << 8) | (s[n + i] << 16);
  T.leaf = null;
  const b = d.createBuffer({ size: n * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  d.queue.writeBuffer(b, 0, w);
  const p = await d.createComputePipelineAsync({
    layout: 'auto',
    compute: { module: d.createShaderModule({ code: MERGE, label: 'traced.leaf' }), entryPoint: 'main' },
  });
  const e = d.createCommandEncoder(),
    c = e.beginComputePass();
  c.setPipeline(p);
  c.setBindGroup(
    0,
    d.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: lit } },
        { binding: 1, resource: { buffer: b } },
      ],
    }),
  );
  c.dispatchWorkgroups(4096, Math.ceil(n / 262144));
  c.end();
  d.queue.submit([e.finish()]);
  await d.queue.onSubmittedWorkDone();
  b.destroy();
  return true;
}

const half = (h) => {
  const e = (h >> 10) & 31,
    m = h & 1023;
  return (h & 32768 ? -1 : 1) * (e ? (1 + m / 1024) * 2 ** (e - 15) : (m / 1024) * 2 ** -14);
};

export function airLight(r, amb, ad, lo, size) {
  const { probes, P } = r.traced,
    [nx, ny, nz] = P.dims,
    out = new Uint16Array(amb),
    W = nx * 3,
    Hh = ny * 2;
  const c0 = new Float32Array(nx * ny * nz * 3);
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++)
        for (let k = 0; k < 3; k++)
          c0[((z * ny + y) * nx + x) * 3 + k] = Math.max(0, half(probes[((z * Hh + y) * W + x) * 4 + k]));
  const g = r.env.giStrength ?? 1,
    O = [
      [0.6, 0.3, 0.2],
      [-0.6, 0.3, -0.2],
      [0.2, -0.3, 0.6],
      [-0.2, -0.3, -0.6],
    ],
    acc = [0, 0, 0];
  const cl = (v, n) => Math.min(n - 1.001, Math.max(0, v));
  for (let z = 0; z < ad[2]; z++)
    for (let y = 0; y < ad[1]; y++)
      for (let x = 0; x < ad[0]; x++) {
        acc[0] = acc[1] = acc[2] = 0;
        for (const o of O) {
          const fx = cl((lo[0] + ((x + 0.5) / ad[0]) * size[0] + o[0] - P.min[0]) / P.spacing, nx),
            fy = cl((lo[1] + ((y + 0.5) / ad[1]) * size[1] + o[1] - P.min[1]) / P.spacing, ny),
            fz = cl((lo[2] + ((z + 0.5) / ad[2]) * size[2] + o[2] - P.min[2]) / P.spacing, nz);
          const ix = fx | 0,
            iy = fy | 0,
            iz = fz | 0,
            tx = fx - ix,
            ty = fy - iy,
            tz = fz - iz;
          for (let c = 0; c < 8; c++) {
            const a = c & 1,
              b = (c >> 1) & 1,
              e = c >> 2,
              w = (a ? tx : 1 - tx) * (b ? ty : 1 - ty) * (e ? tz : 1 - tz) * 0.25 * g,
              i = (((iz + e) * ny + iy + b) * nx + ix + a) * 3;
            acc[0] += c0[i] * w;
            acc[1] += c0[i + 1] * w;
            acc[2] += c0[i + 2] * w;
          }
        }
        const i = ((z * ad[1] + y) * ad[0] + x) * 4;
        for (let k = 0; k < 3; k++) out[i + k] = toHalf(acc[k]);
      }
  return out;
}
