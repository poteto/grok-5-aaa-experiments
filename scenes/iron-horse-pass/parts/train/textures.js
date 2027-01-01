//
//
//
//
//
const S = 1024,
  MIPS = 11;
const GEN = /* wgsl */ `
@group(0) @binding(0) var o: texture_storage_2d_array<rgba8unorm, write>;
fn h(p: vec3i) -> f32 { var q = bitcast<vec3u>(p) * vec3u(1597334673u, 3812015801u, 2798796415u); var n = (q.x ^ q.y ^ q.z) * 1597334673u; n ^= n >> 15u; n *= 2246822519u; n ^= n >> 13u; return f32(n & 0xffffffu) / 16777216.0; }
fn wr(i: vec2i, per: vec2i) -> vec2i { return ((i % per) + per) % per; }
fn gn(p: vec2f, per: vec2i, s: i32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  var r = 0.0;
  for (var k = 0; k < 4; k++) { let c = vec2i(k & 1, k >> 1); let a = h(vec3i(wr(i + c, per), s)) * 6.2832; let d = dot(vec2f(cos(a), sin(a)), f - vec2f(c));
    let w = select(1.0 - u, u, c == vec2i(1)); r += d * w.x * w.y; }
  return r;
}
fn fbm(uv: vec2f, per: vec2i, oct: i32, s: i32) -> f32 { var a = 0.5; var t = 0.0; var P = per; var n = 0.0;
  for (var k = 0; k < 8; k++) { if (k >= oct) { break; } t += a * gn(uv * vec2f(P), P, s + k); n += a; a *= 0.55; P *= 2; } return clamp(0.5 + t / n * 1.7, 0.0, 1.0); }
fn wor(uv: vec2f, per: vec2i, s: i32) -> vec3f { let p = uv * vec2f(per); let i = vec2i(floor(p)); var f1 = 9.0; var f2 = 9.0; var id = 0.0;
  for (var k = 0; k < 25; k++) { let c = i + vec2i(k % 5 - 2, k / 5 - 2); let w = wr(c, per); let q = vec2f(c) + vec2f(h(vec3i(w, s)), h(vec3i(w, s + 1)));
    let e = abs(q - p); let d = mix(length(e), max(e.x, e.y) * 1.15 + 0.2 * min(e.x, e.y), 0.5); if (d < f1) { f2 = f1; f1 = d; id = h(vec3i(w, s + 2)); } else if (d < f2) { f2 = d; } }
  return vec3f(f1, f2, id); }
override L: i32 = 0;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let uv = (vec2f(g.xy) + 0.5) / ${S}.0; var c = vec4f(0.0);
  if (L == 0) {
    let w1 = fbm(uv, vec2i(2, 6), 4, 1) - 0.5; let w2 = fbm(uv, vec2i(4, 16), 3, 11) - 0.5;
    let q = uv + vec2f(0.0, w1 * 0.06 + w2 * 0.008);
    // ring figure along a long board
    let ring = q.y * 150.0 + (fbm(uv, vec2i(3, 12), 4, 21) - 0.5) * 9.0;
    let fr = fract(ring); let late = smoothstep(0.45, 0.9, fr) * smoothstep(1.0, 0.92, fr);
    let fib = fbm(q, vec2i(8, 160), 3, 31);
    let fig = clamp(0.35 + 0.4 * late + (fib - 0.5) * 0.8 + (fbm(q, vec2i(3, 40), 3, 41) - 0.5) * 0.8, 0.0, 1.0);
    // checks: sparse wandering splits
    var chk = 0.0;
    for (var k = 0; k < 14; k++) { let y0 = h(vec3i(k, 1, 7)); let x0 = h(vec3i(k, 2, 7)); let ln = 0.08 + 0.4 * h(vec3i(k, 3, 7));
      let dx = fract(uv.x - x0); if (dx > ln) { continue; } let e = sin(3.14159 * dx / ln);
      let yy = y0 + (gn(vec2f(uv.x * 24.0, f32(k)), vec2i(24, 64), 5) * 0.006); var dy = abs(fract(uv.y - yy + 0.5) - 0.5);
      let wd = (0.0008 + 0.0022 * h(vec3i(k, 4, 7))) * e; chk = max(chk, smoothstep(wd + 0.0008, wd * 0.4, dy) * smoothstep(0.0, 0.2, e)); }
    c = vec4f(fig, fib, chk, fbm(uv, vec2i(4, 10), 5, 51));
  } else if (L == 1) {
    let q = uv + (vec2f(fbm(uv, vec2i(4), 2, 61), fbm(uv, vec2i(4), 2, 71)) - 0.5) * 0.05;
    let st = fbm(uv + vec2f(gn(uv * 8.0, vec2i(8), 3) * 0.004, 0.0), vec2i(90, 3), 4, 81);
    let st2 = fbm(uv, vec2i(200, 6), 3, 91);
    c = vec4f(fbm(q, vec2i(4), 7, 101), fbm(uv, vec2i(16), 5, 111), clamp(0.5 + (st * 0.6 + st2 * 0.4 - 0.5) * 2.0, 0.0, 1.0), fbm(q * 1.0, vec2i(9), 6, 121));
  } else if (L == 2) {
    let q = uv + (vec2f(fbm(uv, vec2i(6), 3, 131), fbm(uv, vec2i(6), 3, 141)) - 0.5) * 0.06;
    let w = wor(q, vec2i(24), 151); let w2 = wor(q, vec2i(70), 161);
    c = vec4f(fbm(q, vec2i(5), 8, 171), clamp(w.x * 0.9 + (w2.z - 0.5) * 0.3, 0.0, 1.0), fbm(uv, vec2i(64), 3, 181), fbm(q, vec2i(3), 6, 191));
  } else {
    let q = uv + (vec2f(fbm(uv, vec2i(12), 2, 201), fbm(uv, vec2i(12), 2, 211)) - 0.5) * 0.02;
    let w = wor(q, vec2i(26), 221); let w2 = wor(q, vec2i(44), 251); let e = clamp((w.y - w.x) * 2.2, 0.0, 1.0); let e2 = clamp((w2.y - w2.x) * 2.2, 0.0, 1.0);
    let h1 = e * (0.3 + 0.7 * fract(w.z * 7.3)); let h2 = e2 * (0.2 + 0.6 * fract(w2.z * 5.1)); let fn_ = fbm(uv, vec2i(40), 3, 231);
    c = vec4f(clamp(max(h1, h2) + (fn_ - 0.5) * 0.4, 0.0, 1.0), mix(select(w2.z, w.z, h1 > h2), fbm(uv, vec2i(6), 3, 261), 0.35), max(e, e2 * 0.7) * smoothstep(0.0, 0.5, max(h1, h2)), fbm(uv, vec2i(50), 3, 241));
  }
  textureStore(o, g.xy, L, c);
}`;
const MIP = /* wgsl */ `
@group(0) @binding(0) var a: texture_2d_array<f32>;
@group(0) @binding(1) var b: texture_storage_2d_array<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= textureDimensions(b))) { return; } let p = g.xy * 2u;
  textureStore(b, g.xy, g.z, 0.25 * (textureLoad(a, p, g.z, 0) + textureLoad(a, p + vec2u(1, 0), g.z, 0) + textureLoad(a, p + vec2u(0, 1), g.z, 0) + textureLoad(a, p + vec2u(1, 1), g.z, 0)));
}`;
export async function makeTextures(dev) {
  const tex = dev.createTexture({
    size: [S, S, 4],
    format: 'rgba8unorm',
    mipLevelCount: MIPS,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
    label: 'train.tex',
  });
  const mod = dev.createShaderModule({ code: GEN }),
    mm = dev.createShaderModule({ code: MIP });
  const pipes = await Promise.all(
    [0, 1, 2, 3].map((L) =>
      dev.createComputePipelineAsync({
        layout: 'auto',
        compute: { module: mod, entryPoint: 'main', constants: { L } },
      }),
    ),
  );
  const mp = await dev.createComputePipelineAsync({ layout: 'auto', compute: { module: mm, entryPoint: 'main' } });
  const view = (l) => tex.createView({ dimension: '2d-array', baseMipLevel: l, mipLevelCount: 1 });
  for (const p of pipes) {
    const bg = dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: view(0) }] });
    const e = dev.createCommandEncoder(),
      c = e.beginComputePass();
    c.setPipeline(p);
    c.setBindGroup(0, bg);
    c.dispatchWorkgroups(S / 8, S / 8);
    c.end();
    dev.queue.submit([e.finish()]);
  }
  const e = dev.createCommandEncoder(),
    c = e.beginComputePass();
  c.setPipeline(mp);
  for (let l = 1; l < MIPS; l++) {
    c.setBindGroup(
      0,
      dev.createBindGroup({
        layout: mp.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: view(l - 1) },
          { binding: 1, resource: view(l) },
        ],
      }),
    );
    const n = Math.ceil((S >> l) / 8);
    c.dispatchWorkgroups(n, n, 4);
  }
  c.end();
  dev.queue.submit([e.finish()]);
  return tex;
}
