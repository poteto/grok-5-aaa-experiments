import { shader } from '../../engine/gpu.js';

export const CIRRUS_SIZE = 2048;

export function buildCirrusTexture(device, seed) {
  const N = CIRRUS_SIZE;
  const tex = device.createTexture({
    size: [N, N],
    format: 'rgba8unorm',
    mipLevelCount: Math.log2(N) + 1,
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
    label: 'cirrus',
  });
  const mod = shader(
    device,
    /* wgsl */ `
@group(0) @binding(0) var outT: texture_storage_2d<rgba8unorm, write>;
const SEED: u32 = ${seed >>> 0}u;
fn hu(x: u32) -> u32 { var v = x; v ^= v >> 16u; v *= 0x7feb352du; v ^= v >> 15u; v *= 0x846ca68bu; v ^= v >> 16u; return v; }
fn h2(p: vec2i, per: vec2i, s: u32) -> f32 {
  let q = vec2u(((p % per) + per) % per);
  return f32(hu(q.x * 1973u + hu(q.y * 9277u + s * 26699u + SEED)) & 0xffffffu) / 16777216.0;
}
fn grad(p: vec2i, per: vec2i, s: u32) -> vec2f { let a = h2(p, per, s) * 6.2831853; return vec2f(cos(a), sin(a)); }
fn gnoise(x: vec2f, per: vec2i, s: u32) -> f32 {
  let i = vec2i(floor(x)); let f = fract(x);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(grad(i, per, s), f);
  let b = dot(grad(i + vec2i(1, 0), per, s), f - vec2f(1.0, 0.0));
  let c = dot(grad(i + vec2i(0, 1), per, s), f - vec2f(0.0, 1.0));
  let d = dot(grad(i + vec2i(1, 1), per, s), f - vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.41;
}
fn fbm(uv: vec2f, per: vec2i, oct: i32, s: u32, gain: f32) -> f32 {
  var sum = 0.0; var amp = 0.5; var p = per; var norm = 0.0;
  for (var o = 0; o < oct; o++) {
    sum += amp * gnoise(uv * vec2f(p), p, s + u32(o) * 7u);
    norm += amp; amp *= gain; p *= 2;
  }
  return sum / norm;
}
// Where cirrus forms: broad, soft regions.
fn region(uv: vec2f) -> f32 {
  let w = vec2f(fbm(uv, vec2i(2, 2), 3, 11u, 0.5), fbm(uv, vec2i(2, 2), 3, 23u, 0.5));
  return fbm(uv + w * 0.15, vec2i(3, 3), 4, 59u, 0.55);
}

// One family of fall streaks. Each cell may hold a generating head where ice crystals form; the
// crystals fall into slower air and trail a curved, spreading tail along +x.
fn streaks(uv: vec2f, cells: vec2i, len: f32, wid: f32, s: u32) -> f32 {
  let x = uv * vec2f(cells);
  let ci = vec2i(floor(x));
  var sum = 0.0;
  let back = i32(ceil(len * 1.3));
  for (var j = -2; j <= 2; j++) {
    for (var i = -back; i <= 1; i++) {
      let c = ci + vec2i(i, j);
      let r0 = h2(c, cells, s);
      if (r0 > 0.55) { continue; }
      let r1 = h2(c, cells, s + 1u); let r2 = h2(c, cells, s + 2u);
      let head = vec2f(c) + vec2f(r1, r2);
      let d = x - head;
      let r3 = h2(c, cells, s + 3u); let r4 = h2(c, cells, s + 4u); let r5 = h2(c, cells, s + 5u);
      let L = len * (0.45 + 0.85 * r3);
      let W = wid * (0.6 + 0.8 * r4);
      let t = d.x / L;
      if (t > 1.0 || d.x < -W * 4.0) { continue; }
      let tt = max(t, 0.0);
      // hooked near the head, straightening downwind
      let hook = (r5 - 0.35) * 1.3;
      let yc = hook * (1.0 - exp(-tt * 3.0)) + (r1 - 0.5) * 0.8 * tt;
      let w = W * (0.8 + 2.2 * tt);
      let dy = (d.y - yc) / w;
      if (abs(dy) > 2.8) { continue; }
      let dx = min(d.x, 0.0) / (W * 1.3);
      let across = exp(-(dy * dy + dx * dx) * 0.9) * (1.0 - smoothstep(2.0, 2.8, abs(dy)));
      // fine filaments running along the tail
      let fil = 0.6 + 0.6 * gnoise(vec2f(tt * 3.0 + r2 * 40.0, dy * 3.2 + r4 * 40.0), vec2i(4096), s + 9u)
              + 0.3 * gnoise(vec2f(tt * 7.0 + r3 * 40.0, dy * 7.0 + r5 * 40.0), vec2i(4096), s + 10u);
      let along = pow(1.0 - tt, 1.6) * (0.8 + 0.35 * exp(-tt * 6.0)) * (0.6 + 0.4 * smoothstep(0.0, 0.12, tt));
      let amp = (0.35 + 0.65 * h2(c, cells, s + 6u));
      sum += across * along * max(fil, 0.0) * amp;
    }
  }
  return sum;
}

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let uv = (vec2f(g.xy) + 0.5) / f32(${N});
  let cov = region(uv);
  // slight shared bend of the wind field
  let w1 = fbm(uv, vec2i(3, 3), 3, 83u, 0.5);
  let w2 = fbm(uv, vec2i(12, 12), 3, 97u, 0.5);
  let wuv = uv + vec2f(w2 * 0.008, w1 * 0.03 + w2 * 0.01);
  let big = streaks(wuv, vec2i(10, 20), 3.2, 0.16, 100u);
  let small = streaks(wuv + vec2f(0.37, 0.21), vec2i(20, 40), 3.0, 0.17, 200u);
  let clump = smoothstep(-0.08, 0.22, fbm(uv, vec2i(5, 6), 4, 71u, 0.6));
  let erode = 0.65 + 0.9 * fbm(wuv, vec2i(24, 48), 4, 131u, 0.6);
  let tuft = (big * 0.8 + small * 0.6) * (0.2 + 1.0 * clump) * max(erode, 0.1);
  // thin fibrous veil between the streaks
  let fib = fbm(wuv, vec2i(4, 40), 5, 31u, 0.6);
  let veil = smoothstep(0.0, 0.3, fbm(wuv, vec2i(3, 8), 5, 47u, 0.55) + fib * 0.5);
  textureStore(outT, g.xy, vec4f(1.0 - exp(-tuft * 1.0), clamp(cov * 1.2 + 0.5, 0.0, 1.0), clump, veil));
}`,
    'cirrusGen',
  );
  const pipe = device.createComputePipeline({ layout: 'auto', compute: { module: mod, entryPoint: 'main' } });
  const bg = device.createBindGroup({
    layout: pipe.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: tex.createView({ baseMipLevel: 0, mipLevelCount: 1 }) }],
  });
  const enc = device.createCommandEncoder();
  const p = enc.beginComputePass();
  p.setPipeline(pipe);
  p.setBindGroup(0, bg);
  p.dispatchWorkgroups(N / 8, N / 8);
  p.end();
  return { tex, enc };
}
