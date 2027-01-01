import { fullscreenPipeline, tex } from '../../../engine/gpu.js';
import { EXT } from '../../../engine/ext.js';
import { SETS } from './sets.js';

export const BIND = 87;
export const SHARED_N = 1024;
export const LAYER = { carve: 0, flag: 2, moss: 4, weather: 6, macro: 8, dress: 10 };
const SHARED_L = 11;
export const LIVE = 11;
{
  const E = EXT[2];
  if (!E.hrSurface)
    EXT[2] = {
      ...E,
      hrSurface: true,
      bindings: (d) => {
        const t = d.createTexture({
          size: [1, 1, SHARED_L],
          format: 'rgba8unorm',
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
        });
        d.queue.writeTexture(
          { texture: t },
          new Uint8Array(4 * SHARED_L).fill(128),
          { bytesPerRow: 4, rowsPerImage: 1 },
          [1, 1, SHARED_L],
        );
        return [
          ...E.bindings(d),
          {
            binding: BIND,
            layout: { texture: { viewDimension: '2d-array' } },
            resource: t.createView({ dimension: '2d-array' }),
          },
        ];
      },
    };
}

const F8 = 'rgba8unorm';
const HEAD = `
@group(0) @binding(0) var t0: texture_2d<f32>; @group(0) @binding(1) var t1: texture_2d<f32>; @group(0) @binding(2) var t2: texture_2d<f32>;
@group(0) @binding(3) var t3: texture_2d<f32>; @group(0) @binding(4) var sm: sampler; @group(0) @binding(5) var<uniform> K: array<vec4f, 2>;
struct O { @location(0) a: vec4f, @location(1) b: vec4f };
fn lin(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn enc(c: vec3f) -> vec3f { return select(1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
`;

const PACK =
  HEAD +
  `
fn hgt(p: vec2i) -> f32 { let n = i32(K[0].w); let q = (p + n) % n; let uv = (vec2f(q) + 0.5) / f32(n);
  return textureSampleLevel(t3, sm, uv, 0.0).r + (textureLoad(t1, q, 0).r - 0.5) * 2.0 * K[0].x; }
@fragment fn fs(i: FSOut) -> O { let p = vec2i(i.pos.xy);
  let a = hgt(p + vec2i(-1, -1)); let b = hgt(p + vec2i(0, -1)); let c = hgt(p + vec2i(1, -1)); let d = hgt(p + vec2i(-1, 0)); let h = hgt(p);
  let e = hgt(p + vec2i(1, 0)); let f = hgt(p + vec2i(-1, 1)); let g = hgt(p + vec2i(0, 1)); let k = hgt(p + vec2i(1, 1));
  let s = vec2f((c + 2.0 * e + k) - (a + 2.0 * d + f), (f + 2.0 * g + k) - (a + 2.0 * b + c)) / 8.0 * K[0].y;
  let n = normalize(vec3f(-s, 1.0));
  let m = textureSampleLevel(t2, sm, i.uv, 0.0);
  var o: O; o.a = vec4f(textureSampleLevel(t0, sm, i.uv, 0.0).rgb, m.g);
  o.b = vec4f(clamp(n.xy / K[0].z, vec2f(-1.0), vec2f(1.0)) * 0.5 + 0.5, saturate(h), m.r); return o; }`;
const RAW =
  HEAD +
  `
@fragment fn fs(i: FSOut) -> O { let p = vec2i(i.pos.xy); var o: O;
  o.a = vec4f(textureLoad(t0, p, 0).r, textureLoad(t1, p, 0).r, textureLoad(t2, p, 0).r, textureLoad(t3, p, 0).r) + K[0] * 0.0 + textureSampleLevel(t0, sm, i.uv, 0.0) * 0.0;
  o.b = o.a; return o; }`;

const MIP =
  HEAD +
  `
@fragment fn fs(i: FSOut) -> O { let p = vec2i(i.pos.xy) * 2; var o: O; var ca = vec4f(0.0); var cb = vec4f(0.0);
  for (var k = 0; k < 4; k++) { let q = p + vec2i(k & 1, k >> 1); var a = textureLoad(t0, q, 0); if (K[1].x > 0.5) { a = vec4f(lin(a.rgb), a.a); } ca += a * 0.25; cb += textureLoad(t1, q, 0) * 0.25; }
  if (K[1].x > 0.5) {
    ca = vec4f(enc(ca.rgb), ca.a);
    if (K[1].y > 0.5) { let v = (cb.xy * 2.0 - 1.0) * K[0].z; var l = 0.0;
      for (var k = 0; k < 4; k++) { let w = (textureLoad(t1, p + vec2i(k & 1, k >> 1), 0).xy * 2.0 - 1.0) * K[0].z; l += length(w - v) * 0.25; }
      let r2 = ca.a * ca.a; ca.a = sqrt(sqrt(min(r2 * r2 + l * l * 0.5, 1.0))); }
  }
  o.a = ca + (textureLoad(t2, vec2i(0), 0) + textureLoad(t3, vec2i(0), 0) + textureSampleLevel(t2, sm, i.uv, 0.0)) * 0.0; o.b = cb; return o; }`;

async function bitmap(file, size) {
  const r = await fetch(new URL(`../../../assets/heir/surface/${file}`, import.meta.url));
  if (!r.ok) throw new Error('missing ' + file);
  const o = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' };
  if (size) Object.assign(o, { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' });
  return createImageBitmap(await r.blob(), o);
}
const files = (n) =>
  SETS[n].raw
    ? Array.from({ length: SETS[n].raw }, (_, k) => `${n}_${k}.jpg`)
    : ['c', 'h', 'm', 'l'].map((k) => `${n}_${k}.jpg`);

export function fetchSets(names) {
  const jobs = {};
  for (const n of names) {
    jobs[n] = Promise.all(files(n).map((f) => bitmap(f)));
    jobs[n].catch(() => {});
  }
  return jobs;
}

export async function uploadSets(d, r, jobs, live = false) {
  const shared = Object.keys(LAYER);
  const U = GPUTextureUsage,
    sm = d.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' });
  const pack = fullscreenPipeline(d, PACK, [F8, F8], { label: 'hrSurfacePack' }),
    raw = fullscreenPipeline(d, RAW, [F8, F8], { label: 'hrSurfaceRaw' }),
    mip = fullscreenPipeline(d, MIP, [F8, F8], { label: 'hrSurfaceMip' });
  const tmp = [];
  const up = (b) => {
    const t = tex(d, b.width, b.height, F8, U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT);
    d.queue.copyExternalImageToTexture({ source: b }, { texture: t }, [b.width, b.height]);
    tmp.push(t);
    return t.createView();
  };
  const uni = (v) => {
    const u = d.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(u, 0, new Float32Array(v));
    tmp.push(u);
    return u;
  };
  const pass = (e, pipe, views, u, out) => {
    const bg = d.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [
        ...views.map((resource, binding) => ({ binding, resource })),
        { binding: 4, resource: sm },
        { binding: 5, resource: { buffer: u } },
      ],
    });
    const p = e.beginRenderPass({ colorAttachments: out.map((view) => ({ view, loadOp: 'clear', storeOp: 'store' })) });
    p.setPipeline(pipe);
    p.setBindGroup(0, bg);
    p.draw(3);
    p.end();
  };
  const levels = (n) => Math.log2(n) + 1;
  const make = (n, depth = 1) =>
    tex(d, n, n, F8, U.RENDER_ATTACHMENT | U.TEXTURE_BINDING, { depth, mips: levels(n), label: 'hrSurface' });
  const view = (t, l, m) =>
    t.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, baseMipLevel: m, mipLevelCount: 1 });
  const fill = (e, name, imgs, n, [ta, la, tb, lb]) => {
    const S = SETS[name],
      V = imgs.map(up);
    let u;
    if (S.raw) {
      u = uni([0, 0, 1, n, 0, 0, 0, 0]);
      pass(e, raw, V, u, [view(ta, la, 0), view(tb, lb, 0)]);
    } else {
      u = uni([S.fine, (S.depth / S.tile) * n * S.gain, S.nmax, n, 1, name === 'moss' || S.mask ? 0 : 1, 0, 0]);
      pass(e, pack, V, u, [view(ta, la, 0), view(tb, lb, 0)]);
    }
    for (let m = 1; m < levels(n); m++) {
      const a = view(ta, la, m - 1),
        b = view(tb, lb, m - 1);
      pass(e, mip, [a, b, a, a], u, [view(ta, la, m), view(tb, lb, m)]);
    }
  };
  const all = await Promise.all(Object.values(jobs));
  const got = Object.fromEntries(Object.keys(jobs).map((k, i) => [k, all[i]]));
  const e = d.createCommandEncoder();
  const arr = live
      ? tex(d, SHARED_N, SHARED_N, F8, U.RENDER_ATTACHMENT | U.TEXTURE_BINDING | U.COPY_DST, {
          depth: SHARED_L + 1,
          mips: levels(SHARED_N),
        })
      : make(SHARED_N, SHARED_L),
    scratch = make(SHARED_N);
  tmp.push(scratch);
  for (const n of shared) {
    const S = SETS[n],
      L = LAYER[n];
    if (S.raw)
      for (let k = 0; k < S.raw; k += 4) fill(e, n, got[n].slice(k, k + 4), SHARED_N, [arr, L + k / 4, scratch, 0]);
    else fill(e, n, got[n], SHARED_N, [arr, L, arr, L + 1]);
  }
  d.queue.submit([e.finish()]);
  d.queue.onSubmittedWorkDone().then(() => {
    tmp.forEach((t) => t.destroy());
    all.flat().forEach((b) => b.close());
  });
  if (r.ext?.some((x) => x.binding === BIND)) r.setExt(BIND, arr.createView({ dimension: '2d-array' }));
  return arr;
}
export const fetchAll = () => fetchSets(Object.keys(LAYER));
