export const TEX = 1024,
  LAYERS = 6;
export const NOISE = /* wgsl */ `
fn hh(x: u32) -> u32 { var v = x * 747796405u + 2891336453u; v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; return (v >> 22u) ^ v; }
fn h2(c: vec2i, s: u32) -> f32 { return f32(hh((bitcast<u32>(c.x) * 1597334677u) ^ hh((bitcast<u32>(c.y) * 3812015801u) ^ s)) >> 8u) / 16777216.0; }
fn wr(c: vec2i, p: vec2i) -> vec2i { return ((c % p) + p) % p; }
fn gr(c: vec2i, p: vec2i, s: u32) -> vec2f { let a = h2(wr(c, p), s) * 6.2831853; return vec2f(cos(a), sin(a)); }
fn gn(x: vec2f, p: vec2i, s: u32) -> f32 {
  let i = vec2i(floor(x)); let f = fract(x); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(dot(gr(i, p, s), f), dot(gr(i + vec2i(1, 0), p, s), f - vec2f(1, 0)), u.x),
             mix(dot(gr(i + vec2i(0, 1), p, s), f - vec2f(0, 1)), dot(gr(i + vec2i(1, 1), p, s), f - vec2f(1, 1)), u.x), u.y);
}
fn fbm(uv: vec2f, p: vec2i, n: i32, s: u32) -> f32 {
  var a = 0.5; var t = 0.0; var q = p; var w = 0.0;
  for (var i = 0; i < n; i++) { t += a * gn(uv * vec2f(q), q, s + u32(i) * 17u); w += a; a *= 0.5; q *= 2; }
  return t / w * 1.6;
}
fn vn(x: vec2f, p: vec2i, s: u32) -> f32 {
  let i = vec2i(floor(x)); let f = fract(x); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(wr(i, p), s), h2(wr(i + vec2i(1, 0), p), s), u.x), mix(h2(wr(i + vec2i(0, 1), p), s), h2(wr(i + vec2i(1, 1), p), s), u.x), u.y);
}
//                                     
fn vor(x: vec2f, p: vec2i, s: u32) -> vec3f {
  let i = vec2i(floor(x)); let f = fract(x); var d1 = 9.0; var d2 = 9.0; var id = 0.0;
  for (var a = -1; a <= 1; a++) { for (var b = -1; b <= 1; b++) {
    let o = vec2i(a, b); let c = wr(i + o, p); let r = vec2f(o) + vec2f(h2(c, s), h2(c, s + 7u)) - f; let d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = h2(c, s + 13u); } else if (d < d2) { d2 = d; } } }
  return vec3f(sqrt(d1), sqrt(d2), id);
}
//                             
fn scr(uv: vec2f, n: i32, s: u32, spread: f32, wid: f32, dens: f32) -> f32 {
  let x = uv * f32(n); let i = vec2i(floor(x)); var m = 0.0;
  for (var a = -1; a <= 1; a++) { for (var b = -1; b <= 1; b++) {
    let o = i + vec2i(a, b); let c = wr(o, vec2i(n));
    for (var k = 0u; k < 2u; k++) {
      let ss = s + k * 101u;
      if (h2(c, ss) > dens) { continue; }
      let ctr = vec2f(o) + vec2f(h2(c, ss + 1u), h2(c, ss + 2u));
      let an = (h2(c, ss + 3u) - 0.5) * spread; let d = vec2f(cos(an), sin(an));
      let L = 0.3 + 0.7 * h2(c, ss + 4u); let q = x - ctr; let t = clamp(dot(q, d), -L, L);
      let bend = (h2(c, ss + 5u) - 0.5) * 0.3 * t * t;
      let e = length(q - d * t - vec2f(-d.y, d.x) * bend);
      let fade = 1.0 - smoothstep(L * 0.4, L, abs(t));
      m = max(m, (1.0 - smoothstep(0.0, wid, e)) * fade * (0.4 + 0.6 * h2(c, ss + 6u)));
    } } }
  return m;
}
fn clothH(uv: vec2f) -> f32 {
  let w = vec2f(fbm(uv, vec2i(3), 3, 11u), fbm(uv, vec2i(3), 3, 12u)) * 0.08;
  let q = uv + w;
  var h = fbm(q, vec2i(4), 3, 21u) * 0.9;
  //                                        
  let s1 = vec2f(q.x + q.y, q.y); let s2 = vec2f(q.x - q.y, q.y);
  let c1 = 1.0 - abs(gn(s1 * vec2f(5.0, 2.0), vec2i(5, 2), 31u) * 2.2);
  let c2 = 1.0 - abs(gn(s2 * vec2f(7.0, 3.0), vec2i(7, 3), 32u) * 2.2);
  let c3 = 1.0 - abs(gn(q * vec2f(3.0, 11.0), vec2i(3, 11), 33u) * 2.2);
  let m1 = smoothstep(-0.1, 0.4, fbm(uv, vec2i(3), 2, 41u)); let m2 = smoothstep(-0.1, 0.4, fbm(uv, vec2i(3), 2, 42u));
  h += pow(saturate(c1), 6.0) * 0.35 * m1 - pow(saturate(c2), 8.0) * 0.3 * m2 + pow(saturate(c3), 8.0) * 0.18 * (1.0 - m1 * 0.7);
  h += fbm(q, vec2i(16), 3, 51u) * 0.12;
  return h;
}
fn weaveH(uv: vec2f) -> f32 {
  let n = 32.0; let x = uv * n; let i = floor(x); let f = fract(x);
  let odd = (i32(i.x) + i32(i.y)) & 1;
  let a = sin(f.x * 3.14159); let b = sin(f.y * 3.14159);
  let j = h2(vec2i(i), 5u) * 0.25;
  return select(b * (0.6 + 0.4 * a), a * (0.6 + 0.4 * b), odd == 1) * (0.8 + j);
}
fn crumpleH(uv: vec2f) -> f32 {
  let w = vec2f(fbm(uv, vec2i(4), 2, 61u), fbm(uv, vec2i(4), 2, 62u)) * 0.06;
  let v1 = vor((uv + w) * 7.0, vec2i(7), 63u); let v2 = vor((uv + w) * 17.0, vec2i(17), 64u);
  return v1.x * 0.8 + v2.x * 0.3 + fbm(uv, vec2i(5), 3, 65u) * 0.5;
}
`;
const BAKE =
  NOISE +
  /* wgsl */ `
@group(0) @binding(0) var outT: texture_storage_2d_array<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let px = 1.0 / ${TEX}.0; let uv = (vec2f(g.xy) + 0.5) * px; var o = vec4f(0.0);
  let e = vec2f(px * 1.5, 0.0);
  switch g.z {
    case 0u: {
      let a = fbm(uv, vec2i(3), 5, 1u); let b = fbm(uv, vec2i(8), 5, 2u); let c = fbm(uv, vec2i(32), 4, 3u);
      let d = fbm(uv + vec2f(a, b) * 0.1, vec2i(5), 6, 4u);
      o = vec4f(a, b, c, d) * 0.5 + 0.5;
    }
    case 1u: {
      let a = fbm(uv, vec2i(2, 128), 3, 5u); let b = vn(uv * vec2f(8.0, 512.0), vec2i(8, 512), 6u) * 0.6 + vn(uv * vec2f(24.0, 256.0), vec2i(24, 256), 7u) * 0.4;
      let c = max(scr(uv, 6, 8u, 0.5, 0.012, 0.5), scr(uv, 14, 9u, 1.2, 0.02, 0.35) * 0.7);
      let d = fbm(uv, vec2i(4), 5, 10u) + fbm(uv, vec2i(6, 24), 3, 14u) * 0.4;
      o = vec4f(a * 0.6 + 0.5, b, c, d * 0.5 + 0.5);
    }
    case 2u: {
      let h = clothH(uv); let dx = clothH(uv + e.xy) - h; let dy = clothH(uv + e.yx) - h;
      o = vec4f(vec2f(dx, dy) / e.x * 0.012 + 0.5, h * 0.4 + 0.5, fbm(uv, vec2i(6), 4, 71u) * 0.5 + 0.5);
    }
    case 3u: {
      let h = weaveH(uv); let dx = weaveH(uv + e.xy) - h; let dy = weaveH(uv + e.yx) - h;
      o = vec4f(vec2f(dx, dy) / e.x * 0.004 + 0.5, h * 0.9, fbm(uv, vec2i(64), 3, 72u) * 0.5 + 0.5);
    }
    case 4u: {
      let v = vor(uv * 24.0, vec2i(24), 81u); let n = fbm(uv, vec2i(12), 5, 82u);
      let chip = saturate(0.5 + n * 0.6 + (v.z - 0.5) * 0.35 - v.x * 0.2);
      let s = max(scr(uv, 5, 83u, 6.28, 0.01, 0.45), scr(uv, 12, 84u, 6.28, 0.018, 0.4) * 0.8);
      let sc = saturate(fbm(uv, vec2i(3, 10), 5, 85u) * 0.7 + 0.4 + fbm(uv, vec2i(20, 60), 2, 86u) * 0.3);
      let sp = h2(vec2i(g.xy), 87u);
      o = vec4f(chip, s, sc, sp);
    }
    default: {
      let h = crumpleH(uv); let dx = crumpleH(uv + e.xy) - h; let dy = crumpleH(uv + e.yx) - h;
      o = vec4f(vec2f(dx, dy) / e.x * 0.015 + 0.5, h * 0.5, fbm(uv, vec2i(8), 4, 91u) * 0.5 + 0.5);
    }
  }
  textureStore(outT, g.xy, g.z, saturate(o));
}`;
const MIP = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var dst: texture_storage_2d_array<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let d = textureDimensions(dst); if (g.x >= d.x || g.y >= d.y) { return; }
  let p = vec2i(g.xy) * 2;
  let c = textureLoad(src, p, g.z, 0) + textureLoad(src, p + vec2i(1, 0), g.z, 0) + textureLoad(src, p + vec2i(0, 1), g.z, 0) + textureLoad(src, p + vec2i(1, 1), g.z, 0);
  textureStore(dst, g.xy, g.z, c * 0.25);
}`;
const cache = new WeakMap();
export async function mips(device, tex, size, layers, levels) {
  const pipe = await device.createComputePipelineAsync({
    layout: 'auto',
    compute: { module: device.createShaderModule({ code: MIP }), entryPoint: 'main' },
  });
  const enc = device.createCommandEncoder(),
    p = enc.beginComputePass();
  p.setPipeline(pipe);
  for (let l = 1; l < levels; l++) {
    const v = (k) => tex.createView({ dimension: '2d-array', baseMipLevel: k, mipLevelCount: 1 });
    p.setBindGroup(
      0,
      device.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: v(l - 1) },
          { binding: 1, resource: v(l) },
        ],
      }),
    );
    const s = Math.max(1, size >> l);
    p.dispatchWorkgroups(Math.ceil(s / 8), Math.ceil(s / 8), layers);
  }
  p.end();
  device.queue.submit([enc.finish()]);
}
export function bake(device) {
  if (!cache.has(device))
    cache.set(
      device,
      (async () => {
        const levels = Math.log2(TEX) + 1;
        const tex = device.createTexture({
          size: [TEX, TEX, LAYERS],
          mipLevelCount: levels,
          format: 'rgba8unorm',
          usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
        });
        const pipe = await device.createComputePipelineAsync({
          layout: 'auto',
          compute: { module: device.createShaderModule({ code: BAKE }), entryPoint: 'main' },
        });
        const enc = device.createCommandEncoder(),
          p = enc.beginComputePass();
        p.setPipeline(pipe);
        p.setBindGroup(
          0,
          device.createBindGroup({
            layout: pipe.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: tex.createView({ dimension: '2d-array', baseMipLevel: 0, mipLevelCount: 1 }) },
            ],
          }),
        );
        p.dispatchWorkgroups(TEX / 8, TEX / 8, LAYERS);
        p.end();
        device.queue.submit([enc.finish()]);
        await mips(device, tex, TEX, LAYERS, levels);
        return tex;
      })(),
    );
  return cache.get(device);
}
