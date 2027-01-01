import { DEPTH } from '../parts/stall2/wgsl.js';

const PREFIX = DEPTH.slice(0, DEPTH.indexOf('@vertex fn vs'));

const withStride = (n) => {
  if (!PREFIX.includes('const GW = 14u;')) throw new Error('vertex layout');
  return PREFIX.replace('const GW = 14u;', `const GW = ${n}u;`);
};
const COMMON_PREFIX = withStride(7);
export const DEPTH_WGSL =
  withStride(3) +
  DEPTH.slice(DEPTH.indexOf('@vertex fn vs')).replace('unpack4x8unorm(VB[i * GW + 8u])', 'unpack4x8unorm(0u)');

export const STALL_CUT_WGSL =
  COMMON_PREFIX +
  /* wgsl */ `
struct CV {
  @invariant @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) mat: u32, @location(2) aux: f32, @location(3) wp: vec3f
};
@vertex fn vs(@builtin(vertex_index) i: u32) -> CV {
  let o = i * GW;
  let q = unpack4x8unorm(0u);
  let p = sway(vpos(i), q.y, q.z);
  var out: CV;
  out.pos = u.vp * vec4f(p, 1.0);
  out.uv = vec2f(bitcast<f32>(VB[o + 3u]), bitcast<f32>(VB[o + 4u]));
  out.mat = VB[o + 5u] >> 24u;
  out.aux = bitcast<f32>(VB[o + 6u]);
  out.wp = p;
  return out;
}
@fragment fn fs(v: CV) {
  let fp = max(length(dpdx(v.wp)), length(dpdy(v.wp)));
  if (v.mat == 37u) {
    let ax = clamp(v.aux, 0.0, 1.0);
    let op = select(ax, 0.6, v.aux <= 0.0);
    let wdt = clamp(1.0 - sqrt(op), 0.12, 0.9);
    let lv = clamp(ceil(log2(max(fp * 5.0 / 0.005, 1.0))), 0.0, 4.0);
    let pitch = 0.005 * exp2(lv);
    let q = fract(v.uv / pitch) - 0.5;
    let d = min(abs(q.x), abs(q.y)) * 2.0;
    if (!(d < max(wdt, 0.2 * step(0.5, lv)) || fp > 0.03)) { discard; }
  }
}
`;

export function buildPropsCutWGSL(surfCode, pack) {
  const entries = [];
  const m = surfCode.match(/const pp_T:\s*array<vec4f,\s*(\d+)>\s*=\s*array<vec4f,\s*\d+>\(([\s\S]*?)\);/);
  if (m) {
    const vecs = [...m[2].matchAll(/vec4f\(([^)]+)\)/g)].map((x) => x[1].split(',').map(Number));
    const nk = Math.floor(vecs.length / 10);
    for (let k = 0; k < nk; k++) {
      const t0w = vecs[k * 10][3];
      const t5w = vecs[k * 10 + 5][3];
      let layer = t0w >= 0 ? Math.round(t0w) : -1;
      const flags = Math.round(t5w);
      if (pack && layer >= 0) layer = pack(layer, flags & 2 ? 4 : 1);
      entries.push(`vec2i(${layer},${flags})`);
    }
  }
  const n = entries.length || 1;
  if (!entries.length) entries.push('vec2i(-1,0)');
  return (
    COMMON_PREFIX +
    /* wgsl */ `
@group(1) @binding(0) var tPC: texture_2d_array<f32>;
@group(1) @binding(1) var sRep: sampler;
const CUT_T = array<vec2i, ${n}>(${entries.join(',')});
struct PV { @invariant @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) aux: f32 };
@vertex fn vs(@builtin(vertex_index) i: u32) -> PV {
  let o = i * GW;
  let q = unpack4x8unorm(0u);
  let p = sway(vpos(i), q.y, q.z);
  var out: PV;
  out.pos = u.vp * vec4f(p, 1.0);
  out.uv = vec2f(bitcast<f32>(VB[o + 3u]), bitcast<f32>(VB[o + 4u]));
  out.aux = bitcast<f32>(VB[o + 6u]);
  return out;
}
@fragment fn fs(v: PV) {
  var dx = dpdx(v.uv) * 0.75;
  var dy = dpdy(v.uv) * 0.75;
  let k = min(u32(v.aux + 0.5), ${n - 1}u);
  let info = CUT_T[k];
  if (info.x >= 0) {
    var l = u32(info.x);
    let fl = u32(info.y);
    let tile = (fl & 1u) != 0u;
    var uv = v.uv;
    if ((fl & 2u) != 0u) {
      uv = select(clamp(uv, vec2f(0.0), vec2f(0.9999)), fract(uv), tile);
      let q = min(floor(uv * 2.0), vec2f(1.0));
      l += u32(q.x) + 2u * u32(q.y);
      let sc = 0.9375;
      uv = (uv * 2.0 - q) * sc + 0.03125;
      dx *= 2.0 * sc; dy *= 2.0 * sc;
      let gl = max(length(dx), length(dy));
      if (gl > 0.03) { dx *= 0.03 / gl; dy *= 0.03 / gl; }
    } else if (!tile) {
      uv = clamp(uv, vec2f(0.002), vec2f(0.998));
    }
    if (textureSampleGrad(tPC, sRep, uv, l, dx, dy).a < 0.5) { discard; }
  }
}
`
  );
}

export async function loadCutoutAlpha(d, url, fetchBufFn) {
  const buf = fetchBufFn ? await fetchBufFn(url) : await (await fetch(url)).arrayBuffer();
  const hl = new DataView(buf).getUint32(0, true);
  const H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const base = 4 + hl;
  const { N, GUT } = H;
  const INN = N - 2 * GUT;
  const levels = Math.log2(N) + 1;
  const at = new Map();
  let used = 0;
  for (const T of [...H.texs].sort((x, y) => x.layer - y.layer)) {
    if (at.has(T.layer)) continue;
    at.set(T.layer, used++);
    if (T.split) for (let k = 1; k < 4; k++) at.set(T.layer + k, used++);
  }
  const layers = used + 4;
  const pack = (l, n) => {
    for (let k = 0; k < n; k++) if (at.get(l + k) !== at.get(l) + k || !at.has(l)) return used;
    return at.get(l);
  };
  const C = d.createTexture({ size: [N, N, layers], mipLevelCount: levels, format: 'rgba8unorm', usage: 2 | 4 | 16 });
  const opaqueRow = new Uint8Array(N * N * 4).fill(255);
  const alphaLayers = new Set();
  await Promise.all(
    H.texs.map(async (T) => {
      const out = new Uint8Array(N * N * 4).fill(255);
      const tile = !!T.tile;
      const im = T.imgs.find((q) => q.ch.includes(10));
      if (im) {
        const bm = await createImageBitmap(
          new Blob([new Uint8Array(buf, base + im.off, im.len)], { type: 'image/webp' }),
          { colorSpaceConversion: 'none', premultiplyAlpha: 'none' },
        );
        const cv = new OffscreenCanvas(INN, INN),
          g = cv.getContext('2d', { willReadFrequently: true });
        g.imageSmoothingQuality = 'high';
        g.drawImage(bm, 0, 0, INN, INN);
        bm.close();
        const px = g.getImageData(0, 0, INN, INN).data;
        const ci = im.ch.indexOf(10);
        for (let y = 0; y < N; y++) {
          const sy = tile ? (((y - GUT) % INN) + INN) % INN : Math.max(0, Math.min(INN - 1, y - GUT));
          for (let x = 0; x < N; x++) {
            const sx = tile ? (((x - GUT) % INN) + INN) % INN : Math.max(0, Math.min(INN - 1, x - GUT));
            out[(y * N + x) * 4 + 3] = px[(sy * INN + sx) * 4 + ci];
          }
        }
      } else if (T.cst && T.cst[10] !== undefined) {
        for (let i = 3; i < out.length; i += 4) out[i] = T.cst[10];
      }
      d.queue.writeTexture({ texture: C, origin: [0, 0, at.get(T.layer)] }, out, { bytesPerRow: N * 4 }, [N, N, 1]);
      alphaLayers.add(at.get(T.layer));
    }),
  );
  for (let l = 0; l < layers; l++) {
    if (!alphaLayers.has(l))
      d.queue.writeTexture({ texture: C, origin: [0, 0, l] }, opaqueRow, { bytesPerRow: N * 4 }, [N, N, 1]);
  }
  const mipMod = d.createShaderModule({
    label: 'cutout-mip',
    code: `
@group(0) @binding(0) var t: texture_2d<f32>; @group(0) @binding(1) var s: sampler;
struct O { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> O {
  let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return O(vec4f(q * 2.0 - 1.0, 0.0, 1.0), vec2f(q.x, 1.0 - q.y));
}
@fragment fn fs(i: O) -> @location(0) vec4f { return textureSampleLevel(t, s, i.uv, 0.0); }
`,
  });
  const mipPipe = await d.createRenderPipelineAsync({
    layout: 'auto',
    vertex: { module: mipMod, entryPoint: 'vs' },
    fragment: { module: mipMod, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] },
  });
  const smp = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const enc = d.createCommandEncoder();
  const bgl = mipPipe.getBindGroupLayout(0);
  for (let l = 0; l < layers; l++) {
    for (let m = 1; m < levels; m++) {
      const bg = d.createBindGroup({
        layout: bgl,
        entries: [
          {
            binding: 0,
            resource: C.createView({
              dimension: '2d',
              baseArrayLayer: l,
              arrayLayerCount: 1,
              baseMipLevel: m - 1,
              mipLevelCount: 1,
            }),
          },
          { binding: 1, resource: smp },
        ],
      });
      const p = enc.beginRenderPass({
        colorAttachments: [
          {
            view: C.createView({
              dimension: '2d',
              baseArrayLayer: l,
              arrayLayerCount: 1,
              baseMipLevel: m,
              mipLevelCount: 1,
            }),
            loadOp: 'clear',
            storeOp: 'store',
          },
        ],
      });
      p.setPipeline(mipPipe);
      p.setBindGroup(0, bg);
      p.draw(3);
      p.end();
    }
  }
  d.queue.submit([enc.finish()]);
  return { tex: C, pack };
}
