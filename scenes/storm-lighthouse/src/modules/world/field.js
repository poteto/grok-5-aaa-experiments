import { half } from './util.js';
import { signedDistance } from './edt.js';
export { half };

export const INCLUDE = /* wgsl */ `
// #include shared
fn stackFieldAt(xz: vec2f) -> vec4f {
  let e = 256.0; let px = 0.5 / 512.0;
  if (max(abs(xz.x), abs(xz.y)) < 236.0) {
    let q = clamp(xz / e * 0.5 + 0.5, vec2f(px), vec2f(1.0 - px));
    return textureSampleLevel(stackFieldTex, sampClamp, vec2f(q.x * 0.5, q.y), 0.0);
  }
  let c = clamp(xz, vec2f(-1530.0), vec2f(1530.0));
  let q = clamp(c / 1536.0 * 0.5 + 0.5, vec2f(px), vec2f(1.0 - px));
  let s = textureSampleLevel(stackFieldTex, sampClamp, vec2f(q.x * 0.5 + 0.5, q.y), 0.0);
  let beyond = distance(c, xz);
  return vec4f(s.r + beyond, s.g, s.b + beyond, s.a);
}
fn stackTopAt(xz: vec2f) -> f32 { return stackFieldAt(xz).g; }
fn stackSdfAt(p: vec3f) -> f32 {
  let f = stackFieldAt(p.xz);
  let e = 1.5;
  let g = vec2f(stackFieldAt(p.xz + vec2f(e, 0.0)).g - stackFieldAt(p.xz - vec2f(e, 0.0)).g, stackFieldAt(p.xz + vec2f(0.0, e)).g - stackFieldAt(p.xz - vec2f(0.0, e)).g) / (2.0 * e);
  let d = (p.y - max(f.g, -24.0)) / sqrt(1.0 + min(dot(g, g), 25.0));
  let dx = mix(f.r, f.b, clamp(p.y / 8.0, 0.0, 1.0));
  return mix(d, max(min(d, dx + max(p.y - 8.0, 0.0)), 0.0), step(0.0, min(d, dx)));
}`;

export function publishWorld(ctx, height, floor = -20, outer = null) {
  const dev = ctx.device,
    n = 512;
  const px = new Uint16Array(n * 2 * n * 4);
  [256, 1536].forEach((e, side) => {
    const c = (2 * e) / n,
      top = new Float32Array(n * n),
      m0 = new Uint8Array(n * n),
      m8 = new Uint8Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i,
          h = height(-e + (i + 0.5) * c, -e + (j + 0.5) * c);
        top[k] = h;
        m0[k] = h > 0 ? 1 : 0;
        m8[k] = h > 8 ? 1 : 0;
      }
    const d0 = signedDistance(m0, n, n, 1, c),
      d8 = signedDistance(m8, n, n, 1, c);
    const dc = outer ? outer(n, e, c) : null;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i,
          o = (j * 2 * n + side * n + i) * 4;
        px[o] = half(Math.min(d0[k], 2000));
        px[o + 1] = half(top[k] < floor ? -100 : top[k]);
        px[o + 2] = half(Math.min(d8[k], 2000));
        px[o + 3] = dc ? half(dc[k]) : 0;
      }
  });
  const tex = dev.createTexture({
    label: 'rockField',
    size: [n * 2, n],
    format: 'rgba16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  dev.queue.writeTexture({ texture: tex }, px, { bytesPerRow: n * 16 }, [n * 2, n]);
  dev.queue.writeBuffer(
    ctx.sharedSvc.stackParams,
    0,
    Float32Array.of(256, 512, 0, 0, -256, -40, -256, 0, 256, 100, 256, 0),
  );
  ctx.sharedSvc.set({ stackField: tex.createView() });
  ctx.lib.add('stacksample', INCLUDE);
  ctx.services.stack = { groundHeight: height, waterline: [], lampBaseY: 36, fieldExtent: 256 };
}
