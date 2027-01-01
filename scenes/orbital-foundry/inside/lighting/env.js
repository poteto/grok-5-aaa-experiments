import * as __gpu from '../join-fast/gpu/gpu.js';

import { LT_MATH } from './wgsl.js';
export const EN = 128;
export const LAYER_BYTES = EN * EN * 8;
const HEAD = LT_MATH + `@group(0) @binding(0) var o: texture_storage_2d_array<rgba16float, write>;\n`;

export const ENV_CODE =
  HEAD +
  `struct FU { a: vec4f, b: vec4f }
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;
@group(0) @binding(3) var<uniform> U: FU;
@group(0) @binding(4) var cube: texture_cube<f32>;
@compute @workgroup_size(8,8) fn filt(@builtin(global_invocation_id) g: vec3u) {
  let d = ltUnoct((vec2f(g.xy) + 0.5) / ${EN}.0); let r = U.a.x; var acc = vec3f(0); var ws = 0.0;
  if (U.a.w > 0.5) { textureStore(o, g.xy, 0, vec4f(min(textureSampleLevel(cube, smp, d, 1.0).rgb, vec3f(64.0)), 1)); return; }
  if (r <= 0.0) { acc = textureSampleLevel(src, smp, (vec2f(g.xy) + 0.5) / ${EN}.0, 0.0).rgb; ws = 1.0; }
  else if (U.a.y > 0.5) { let N = 384; let B = ltOnb(d);
    for (var i = 0; i < N; i++) { let u = (f32(i) + 0.5) / f32(N); let ph = f32(i) * 2.399963; let l = B * vec3f(sqrt(u) * cos(ph), sqrt(u) * sin(ph), sqrt(1.0 - u)); acc += textureSampleLevel(src, smp, ltOct(l), 0.0).rgb; ws += 1.0; } }
  else { let N = 96; let B = ltOnb(d); let al = r * r;
    for (var i = 0; i < N; i++) { let u = (f32(i) + 0.5) / f32(N) * 0.95; let ph = f32(i) * 2.399963; let ct = sqrt((1.0 - u) / (1.0 + (al * al - 1.0) * u)); let st = sqrt(1.0 - ct * ct);
      let l = reflect(-d, B * vec3f(st * cos(ph), st * sin(ph), ct)); let w = max(dot(l, d), 0.0);
      if (w > 0.0) { acc += textureSampleLevel(src, smp, ltOct(l), 0.0).rgb * w; ws += w; } } }
  textureStore(o, g.xy, 0, vec4f(acc / max(ws, 1e-4) * U.b.rgb * U.a.z, 1));
}`;
export function precompileEnv(gpu) {
  return [gpu.pipe(ENV_CODE, 'filt').catch(() => null)];
}
/*                                                                                */
export async function readLayers(device, texture, size, first, count, mip = 0) {
  const row = Math.ceil((size * 8) / 256) * 256,
    n = row * size * count;
  const b = device.createBuffer({ size: n, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }),
    e = device.createCommandEncoder();
  e.copyTextureToBuffer(
    { texture, mipLevel: mip, origin: [0, 0, first] },
    { buffer: b, bytesPerRow: row, rowsPerImage: size },
    [size, size, count],
  );
  device.queue.submit([e.finish()]);
  await b.mapAsync(GPUMapMode.READ);
  const o = new Uint8Array(b.getMappedRange().slice(0));
  b.destroy();
  return o;
}

export async function createEnv(device, nSuns, gpu, sky, lazy = false) {
  const U_ = GPUTextureUsage;
  const tex = device.createTexture({
    size: [EN, EN, 6 * nSuns],
    format: 'rgba16float',
    usage: U_.STORAGE_BINDING | U_.TEXTURE_BINDING | U_.COPY_SRC | U_.COPY_DST,
  });
  const smp = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const layer = (i) => tex.createView({ dimension: '2d-array', baseArrayLayer: i, arrayLayerCount: 1 });
  let pipeP = lazy ? null : gpu.pipe(ENV_CODE, 'filt'),
    pf = null,
    R = null;
  if (pipeP) pf = await pipeP;
  const kit = async () => {
    pf ||= await (pipeP ||= gpu.pipe(ENV_CODE, 'filt'));
    if (R) return R;
    const raw = device.createTexture({
      size: [EN, EN, 1],
      format: 'rgba16float',
      usage: U_.STORAGE_BINDING | U_.TEXTURE_BINDING,
    });
    const none = device.createTexture({ size: [1, 1, 6], format: 'rgba16float', usage: U_.TEXTURE_BINDING });
    return (R = {
      raw,
      none,
      rawV: raw.createView({ dimension: '2d-array' }),
      raw2: raw.createView({ dimension: '2d' }),
      none2: none.createView({ dimension: '2d', arrayLayerCount: 1 }),
      noneC: none.createView({ dimension: 'cube' }),
      ucap: gpu.buf(new Float32Array([0, 0, 0, 1, 1, 1, 1, 0]), 'u'),
    });
  };
  const run = (binds) => {
    const e = device.createCommandEncoder();
    const c = e.beginComputePass();
    c.setPipeline(pf);
    c.setBindGroup(0, gpu.bind(pf, binds));
    c.dispatchWorkgroups(EN / 8, EN / 8);
    c.end();
    device.queue.submit([e.finish()]);
  };
  return {
    tex,
    view: tex.createView({ dimension: '2d-array' }),
    smp,
    async fromSky(i, sky, sun, tint = [1, 1, 1], given, shot) {
      const k = await kit();
      if (__gpu.earthWaits()) await __gpu.needEarth();
      const e = given || sky.updateEnvironment(sun);
      if (!globalThis.__earth?.captureFor?.(sun, k.rawV, shot))
        run([
          [0, k.rawV],
          [1, k.none2],
          [2, smp],
          [3, k.ucap],
          [4, e.prefiltered],
        ]);
      this.finish(i, tint);
    },
    /*                                     */
    save() {
      return readLayers(device, tex, EN, 0, 6 * nSuns);
    },
    restore(bytes) {
      device.queue.writeTexture({ texture: tex }, bytes, { bytesPerRow: EN * 8, rowsPerImage: EN }, [
        EN,
        EN,
        6 * nSuns,
      ]);
    },
    async measure(i) {
      const h = new Uint16Array((await readLayers(device, tex, EN, i * 6 + 5, 1)).buffer);
      const f = (x) => {
        const ex = (x >> 10) & 31,
          m = x & 1023;
        return ex ? (1 + m / 1024) * 2 ** (ex - 15) : m * 2 ** -24;
      };
      const mean = [0, 0, 0];
      let peak = 0,
        n = 0;
      const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      for (let y = 2; y < EN; y += 4)
        for (let x = 2; x < EN; x += 4) {
          const c = [0, 1, 2].map((k) => f(h[(y * EN + x) * 4 + k]));
          c.forEach((v, k) => (mean[k] += v));
          peak = Math.max(peak, lum(c));
          n++;
        }
      return { mean: mean.map((v) => v / n), level: lum(mean) / n, peak };
    },
    finish(i, tint) {
      for (let k = 0; k < 6; k++)
        run([
          [0, layer(i * 6 + k)],
          [1, R.raw2],
          [2, smp],
          [3, gpu.buf(new Float32Array([k / 4, k === 5 ? 1 : 0, 1, 0, ...tint, 0]), 'u')],
          [4, R.noneC],
        ]);
    },
    dispose() {
      tex.destroy();
      R?.raw.destroy();
      R?.none.destroy();
    },
  };
}
