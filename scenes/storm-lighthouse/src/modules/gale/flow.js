const wl = Math.hypot(0.94, 0.34);
const WX = (0.94 / wl).toFixed(6),
  WZ = (0.34 / wl).toFixed(6);
const DIM = [40, 16, 32 * 24];

import { decodedAsset as __slDecodeAsset } from '../../engine/speed-load-cache.js';
import { decodeFlow } from '../../engine/webp-worker.js';

export async function loadFlow(kit) {
  const raw = await __slDecodeAsset(
    'engine/webp-worker.js',
    'decodeFlow',
    new URL('../../../assets/flow.webp', import.meta.url),
    decodeFlow,
  );
  const T = GPUTextureUsage;
  const tex = kit.texture(DIM, 'rgba8unorm', T.TEXTURE_BINDING | T.COPY_DST, { dimension: '3d' });
  kit.dev.queue.writeTexture({ texture: tex }, raw, { bytesPerRow: DIM[0] * 4, rowsPerImage: DIM[1] }, DIM);
  return tex.createView();
}

export const FLOW = /* wgsl */ `
@group(1) @binding(5) var flowT: texture_3d<f32>;
const GW = vec2f(${WX}, ${WZ});
const GC = vec2f(${(-0.34 / wl).toFixed(6)}, ${WX});
fn toG(p: vec3f) -> vec3f { let r = p.xz - vec2f(10.0, -5.0); return vec3f(dot(r, GW), p.y, dot(r, GC)); }
fn fromGv(v: vec3f) -> vec3f { let h = GW * v.x + GC * v.z; return vec3f(h.x, v.y, h.y); }
fn flowSlab(q: vec3f, f: f32) -> vec4f {
  let c = clamp(q, vec3f(0.5), vec3f(39.5, 15.5, 31.5));
  return textureSampleLevel(flowT, sampClamp, (c + vec3f(0.0, 0.0, f * 32.0)) / vec3f(40.0, 16.0, 768.0), 0.0);
}
fn airAt(p: vec3f, w: f32, t: f32) -> vec4f {
  let q = (toG(p) - vec3f(-72.0, -4.0, -64.0)) / 4.0;
  let f = clamp(t * 2.0, 0.0, 10.999);
  let f0 = floor(f);
  let m = mix(flowSlab(q, w * 12.0 + f0), flowSlab(q, w * 12.0 + f0 + 1.0), f - f0);
  return vec4f(fromGv((m.xyz * 255.0 - 128.0) / 2.5), m.w);
}
`;
