const N3 = /*wgsl*/ `
fn pcg3(v0: vec3u) -> vec3u {
  var v = v0 * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v;
}
fn hash3(v: vec3u) -> vec3f { return vec3f(pcg3(v) >> vec3u(8u)) / 16777216.0; }
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }

fn h3(i: vec3i, n: vec3i, s: u32) -> vec3f { let w = ((i % n) + n) % n; return hash3(vec3u(w) + vec3u(s * 977u, s * 131u, 7u)); }
fn g3(p: vec3f, n: vec3i, s: u32) -> f32 {
  let i = vec3i(floor(p)); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); var r = 0.0;
  for (var k = 0; k < 8; k++) { let o = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1); let gr = normalize(h3(i + o, n, s) - 0.5 + 1e-3);
    let w = mix(1.0 - u, u, vec3f(o)); r += dot(gr, f - vec3f(o)) * w.x * w.y * w.z; }
  return r;
}
fn f3(uv: vec3f, n0: vec3i, oct: i32, s: u32) -> f32 { var r = 0.0; var a = 0.5; var n = n0; var t = 0.0;
  for (var k = 0; k < oct; k++) { r += a * g3(uv * vec3f(n), n, s + u32(k)); t += a; n *= 2; a *= 0.5; } return r / t; }

fn w3(p: vec3f, n: vec3i, s: u32) -> vec3f {
  let i = vec3i(floor(p)); let f = fract(p); var d1 = 9.0; var d2 = 9.0; var id = 0.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec3i(x, y, z); let h = h3(i + o, n, s); let c = vec3f(o) + 0.1 + 0.8 * h - f; let d = dot(c, c);
    if (d < d1) { d2 = d1; d1 = d; id = fract(h.x * 7.13 + h.y * 3.7); } else if (d < d2) { d2 = d; } } } }
  return vec3f(sqrt(d1), sqrt(d2) - sqrt(d1), id);
}`;
const VOL =
  N3 +
  /*wgsl*/ `
@group(0) @binding(0) var outT: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = f32(textureDimensions(outT).x); let uv = (vec3f(g) + 0.5) / n;
  let w = vec3f(f3(uv, vec3i(4), 2, 50u), f3(uv, vec3i(4), 2, 60u), f3(uv, vec3i(4), 2, 70u));
  let q = uv + w * 0.08;
  let a = f3(q, vec3i(4), 5, 1u); let b = f3(q + 0.37, vec3i(6), 4, 11u);
  let c1 = w3(q * 8.0, vec3i(8), 31u); let c2 = w3(q * 16.0 + 0.3, vec3i(16), 32u);
  let cl = (1.0 - smoothstep(0.1, 0.9, c1.x)) * (0.5 + 0.5 * c1.z) * 0.6 + (1.0 - smoothstep(0.1, 0.8, c2.x)) * (0.4 + 0.6 * c2.z) * 0.5;
  var rg = 0.0; var am = 0.5; var m = 4;
  for (var k = 0; k < 4; k++) { let v = 1.0 - abs(g3(q * f32(m) + 0.1, vec3i(m), 40u + u32(k))) * 2.2; rg += am * v * v; m *= 2; am *= 0.5; }
  textureStore(outT, g, saturate(vec4f(a * 2.2 + 0.5, b * 2.2 + 0.5, (cl - 0.42) * 1.6 + 0.5, (rg - 0.5) * 1.8 + 0.5)));
}`;
const STREAK =
  N3 +
  /*wgsl*/ `
@group(0) @binding(0) var outT: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = f32(textureDimensions(outT).x); let uv = (vec3f(g) + 0.5) / n;
  let w = vec3f(g3(uv * vec3f(4, 2, 4), vec3i(4, 2, 4), 90u), 0.0, g3(uv * vec3f(4, 2, 4), vec3i(4, 2, 4), 91u));
  let q = uv + w * 0.025;
  let a = f3(q, vec3i(20, 2, 20), 2, 101u);
  let b = f3(q + 0.3, vec3i(9, 2, 9), 3, 111u);
  let c = w3(q * vec3f(10, 4, 10), vec3i(10, 4, 10), 121u);
  let cl = (1.0 - smoothstep(0.1, 0.85, c.x)) * (0.4 + 0.6 * c.z);
  let d = g3(q * vec3f(24, 3, 24), vec3i(24, 3, 24), 131u);
  textureStore(outT, g, saturate(vec4f(a * 2.6 + 0.5, b * 2.6 + 0.5, (cl - 0.3) * 1.8 + 0.5, d * 1.8 + 0.5)));
}`;
export const SHW = 2.0;
const BAKE = (len) =>
  N3 +
  /*wgsl*/ `
@group(0) @binding(0) var noiseT: texture_3d<f32>;
@group(0) @binding(1) var strT: texture_3d<f32>;
@group(0) @binding(2) var rep: sampler;
@group(0) @binding(3) var oA: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var oB: texture_storage_2d<rgba16float, write>;
const SZ = vec2f(${SHW.toFixed(2)}, ${len.toFixed(4)});
fn tc(m: vec3f, s: f32, k: f32) -> vec3f { let f = max(round(vec2f(s, s / k) * SZ), vec2f(1.0)) / SZ; return vec3f(m.x * f.x, m.y * f.y, m.z * s + 0.3); }
fn mtex(m: vec3f, s: f32, k: f32, off: f32) -> vec4f { return textureSampleLevel(noiseT, rep, tc(m, s, k) + off, 0.0) - 0.5; }
fn stex(m: vec3f, s: f32, k: f32, off: f32) -> vec4f { return textureSampleLevel(strT, rep, tc(m, s, k) + off, 0.0) - 0.5; }
const S = 1.05; const K = 2.25; const LK = 2.0;

fn tumble(m: vec3f) -> f32 { return mtex(m, 1.0, 1.0, 0.37).x * 0.035; }
fn clumpAt(m: vec3f) -> f32 {
  let s = S; let k = K;
  let w = mtex(m, 1.3 * s, k * 1.1, 0.13);
  let q = m + vec3f(w.x * 0.6, w.y * 2.0, 0.0) * 0.02 + vec3f(tumble(m), 0.0, 0.0);
  let a = mtex(q, 2.6 * s, k, 0.0);
  let b = mtex(q, 5.6 * s, k * 1.1, 0.41);
  let streaky = a.z * 1.6 + a.x * 2.0 + b.z * 1.1 + b.x * 1.2;
  let l0 = mtex(q, 1.7 * s, LK, 0.67);
  let l1 = mtex(q, 2.6 * s, LK, 0.29);
  let l2 = mtex(q, 4.8 * s, LK, 0.83);
  let big = smoothstep(-0.12, 0.12, w.z);
  let lobed = mix(l1.z * 2.2 + l2.z * 2.0 + l1.x * 1.0, l0.z * 2.4 + l1.z * 1.8 + l0.x * 0.8 + l2.z * 1.0, big) - 0.25;
  let sel = mix(0.12, 0.5, smoothstep(-0.15, 0.15, w.y));
  let mixd = mix(streaky, lobed, sel) * inverseSqrt(sel * sel + (1.0 - sel) * (1.0 - sel));
  return (mixd + (w.x * 2.0 + w.z * 1.0) * 0.4 + 0.1) * 0.8;
}

fn comet(m: vec3f) -> f32 {
  var c = clumpAt(m);
  let lean = clamp(mtex(m, 2.0, 1.0, 0.53).x * 2.0, -0.25, 0.25);
  for (var i = 1; i <= 5; i++) { let t = f32(i); c = max(c, clumpAt(m - vec3f(t * 0.017 * lean, t * 0.017, 0.0)) - t * 0.19); }
  return c - 0.14;
}

fn lobes(uv: vec2f, nx: f32, asp: f32, s: u32, dens: f32, fb: f32) -> vec2f {
  let n = vec2f(nx, max(1.0, round(nx * SZ.y / SZ.x / asp)));
  let p = uv * n; let c = floor(p); var acc = vec2f(0.0);
  for (var j = -2; j <= 2; j++) { for (var i = -1; i <= 1; i++) {
    let o = c + vec2f(f32(i), f32(j)); let w = o - n * floor(o / n);
    let h = hash3(vec3u(vec2u(w), s)); let h2 = hash3(vec3u(vec2u(w), s + 7u));
    if (h2.z > dens) { continue; }
    var d = (p - (o + 0.15 + 0.7 * h.xy)) / (0.35 + 0.35 * h.z);
    d.x += (h2.y - 0.5) * 0.45 * d.y; d.y *= select(0.55, 1.5, d.y < 0.0);
    d.x *= 1.0 + 0.5 * max(d.y, 0.0);
    let r = length(d) + fb * 0.45;
    let a = (1.0 - smoothstep(0.1, 1.0, r)) * (0.6 + 0.4 * h2.x);
    let k = smoothstep(-0.15, 0.15, a - acc.x);
    acc = vec2f(max(acc.x, a) + 0.15 * min(acc.x, a), mix(acc.y, d.x * a, k));
  } }
  return acc;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = vec2f(textureDimensions(oA)); let m = vec3f((vec2f(g.xy) + 0.5) / n * SZ, 0.0);
  let uv = m.xy / SZ; let fb = stex(m, 4.0, 0.8, 0.3).y + mtex(m, 9.0, 3.0, 0.6).x * 0.6;
  let la = lobes(uv, 34.0, 2.4, 3u, 0.6, fb); let lc = lobes(uv + 0.37, 60.0, 2.5, 5u, 0.85, fb);
  let lb = max(la.x, lc.x * 0.8) + 0.2 * lc.x;
  let lsel = 0.2 + 0.35 * smoothstep(-0.15, 0.12, mtex(m, 1.2, 2.2, 0.21).x);
  let mt = m + vec3f(tumble(m + vec3f(0.3, 0.0, 0.0)) * 0.4, 0.0, 0.0);
  let f1 = stex(mt, 3.5 * S, 0.72, 0.2); let f2 = stex(mt, 6.0 * S, 0.68, 0.7);
  let f3 = mtex(mt, 9.0 * S, K, 0.6); let f0 = stex(m, 2.2 * S, 1.1, 0.45);
  let brk = smoothstep(-0.25, 0.2, mtex(m, 3.0, 1.5, 0.11).x);
  let fib = (f1.y * 2.2 + f1.x * 1.3 + f2.y * 1.2) * (0.8 + 0.35 * brk);
  let c0 = mix(comet(m), comet(m) * 0.5 + (lb - 0.45) * 2.0, lsel) + fib * 0.15; let e = 0.008 / S;
  let cx = (comet(m + vec3f(e, 0, 0)) - comet(m - vec3f(e, 0, 0))) * 0.5;
  let cy = (comet(m + vec3f(0, e * 1.5, 0)) - comet(m - vec3f(0, e * 1.5, 0))) * 0.5;
  let wn = mtex(m, 2.2, 2.5, 0.57);

  let wb = mtex(mt, 3.0, 2.1, 0.77); let wc = mtex(mt, 5.5, 2.2, 0.91);
  textureStore(oA, g.xy, vec4f(c0, -cx * 3.0 + (la.y + lc.y * 0.6) * 0.4 * lsel, -cy * 0.7 * 3.0, wn.x));
  textureStore(oB, g.xy, vec4f(f1.z * 1.2 + f3.z * 1.0 + f2.x * 1.4, fib, f0.y * 2.6 + f0.x * 1.6 + f1.y * 1.2, wb.x * 0.8 + wc.x * 0.5));
}`;
const MIP = /*wgsl*/ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= textureDimensions(dst))) { return; }
  let c = vec2i(g.xy) * 2;
  textureStore(dst, g.xy, 0.25 * (textureLoad(src, c, 0) + textureLoad(src, c + vec2i(1, 0), 0) + textureLoad(src, c + vec2i(0, 1), 0) + textureLoad(src, c + vec2i(1, 1), 0)));
}`;
export async function bakeField(dev, own, len) {
  const pipe = (code) =>
    dev.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: dev.createShaderModule({ code }), entryPoint: 'main' },
    });
  const [pv, ps, pb, pm] = await Promise.all([VOL, STREAK, BAKE(len), MIP].map(pipe));
  const N = 64,
    W = 768,
    H = len > 3 ? 1536 : 768,
    L = 5;
  const vol = [0, 1].map(() =>
    dev.createTexture({ size: [N, N, N], dimension: '3d', format: 'rgba8unorm', usage: 12 }),
  );
  const out = [0, 1].map(() =>
    own(dev.createTexture({ size: [W, H], format: 'rgba16float', mipLevelCount: L, usage: 12 })),
  );
  const lv = (t, i) => t.createView({ baseMipLevel: i, mipLevelCount: 1 });
  const rep = dev.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    addressModeW: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
  });
  const e = dev.createCommandEncoder(),
    p = e.beginComputePass();
  const run = (pl, res, ...d) => {
    p.setPipeline(pl);
    p.setBindGroup(
      0,
      dev.createBindGroup({
        layout: pl.getBindGroupLayout(0),
        entries: res.map((resource, binding) => ({ binding, resource })),
      }),
    );
    p.dispatchWorkgroups(...d);
  };
  run(pv, [vol[0].createView()], N / 4, N / 4, N / 4);
  run(ps, [vol[1].createView()], N / 4, N / 4, N / 4);
  run(pb, [vol[0].createView(), vol[1].createView(), rep, lv(out[0], 0), lv(out[1], 0)], W / 8, H / 8);
  for (const t of out)
    for (let i = 1; i < L; i++) run(pm, [lv(t, i - 1), lv(t, i)], Math.ceil((W >> i) / 8), Math.ceil((H >> i) / 8));
  p.end();
  dev.queue.submit([e.finish()]);
  dev.queue.onSubmittedWorkDone().then(() => vol.forEach((t) => t.destroy()));
  return out.map((t) => t.createView());
}
