import { shaderModule } from '../../../engine/gpu.js';
import { TILE_NOISE_WGSL, bakeTextures, prepareBake, genMips } from '../lib/bake.js';
import { hash3 } from './common.js';
import { layoutSplats, layoutBroad, SPLAT_VS, SPLAT_FS, COL_FS, SWORDS, TILE } from './splats.js';

export { TILE };
export const RES = 2048;
export const HRANGE = 0.2;
export const SRANGE = 2.5;
export const BROAD = 7.3,
  BRES = 512,
  BRANGE = 0.26;
const ZERO = 0.266,
  BZERO = 0.3;
export const MICRO = 0.45,
  MRES = 512;

const VS = `
struct BO { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> BO {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: BO; o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(p.x, 1.0 - p.y); return o;
}
`;

const LIB = `
fn fb(uv: vec2f, n: i32, o: i32, s: u32) -> f32 { return tFbm(uv, vec2i(n), o, s) * 2.4; }
fn gn(uv: vec2f, n: i32, s: u32) -> f32 { return tGNoise(uv, vec2i(n), s); }

fn coral(r: f32) -> vec3f {
  if (r < 0.2) { return vec3f(0.2, 0.125, 0.07); }
  if (r < 0.36) { return vec3f(0.225, 0.18, 0.12); }
  if (r < 0.54) { return vec3f(0.14, 0.132, 0.078); }
  if (r < 0.7) { return vec3f(0.105, 0.072, 0.05); }
  if (r < 0.82) { return vec3f(0.235, 0.15, 0.07); }
  if (r < 0.91) { return vec3f(0.165, 0.168, 0.1); }
  return vec3f(0.2, 0.135, 0.13);
}
fn sponge(r: f32) -> vec3f {
  if (r < 0.25) { return vec3f(0.29, 0.145, 0.075); }
  if (r < 0.4) { return vec3f(0.23, 0.105, 0.08); }
  if (r < 0.6) { return vec3f(0.25, 0.2, 0.105); }
  if (r < 0.85) { return vec3f(0.17, 0.15, 0.125); }
  return vec3f(0.12, 0.11, 0.1);
}
`;

const GEN = `
@group(0) @binding(0) var S0: texture_2d<f32>;
@group(0) @binding(1) var S1: texture_2d<f32>;
@group(0) @binding(2) var S2: texture_2d<f32>;
struct O3 { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f };
fn ld0(p: vec2i) -> vec4f { return textureLoad(S0, p & vec2i(${RES - 1}), 0); }
@fragment fn fs(i: BO) -> O3 {
  let uv = i.uv; let px = vec2i(i.pos.xy);
  if (textureDimensions(S0).x == ${BRES}u) {
    let b0 = textureLoad(S0, px, 0);
    let bn = fb(uv, 12, 3, 3u);
    //
    let bw = tWorley(uv + vec2f(bn, fb(uv, 12, 2, 4u)) * 0.02, vec2i(16), 5u, 1.0);
    let step0 = (bw.z - 0.5) * 0.03 * smoothstep(0.0, 0.25, bw.y - bw.x) - (1.0 - smoothstep(0.0, 0.12, bw.y - bw.x)) * 0.012 * smoothstep(-0.1, 0.4, bn);
    var ob: O3; ob.c = vec4f(b0.x + b0.y * 0.8 - b0.z + bn * 0.012 + step0, 0.0, 0.0, 1.0);
    return ob;
  }
  let s0 = ld0(px); let s1 = textureLoad(S1, px, 0); let s2 = textureLoad(S2, px, 0);
  //
  var sm = s0 * 0.2; var wd = s0 * 0.2;
  for (var k = 0; k < 8; k++) {
    let an = f32(k) * 0.7854; let d = vec2f(cos(an), sin(an));
    sm += ld0(px + vec2i(round(d * 6.0))) * 0.1;
    wd += ld0(px + vec2i(round(d.yx * vec2f(1.0, -1.0) * 26.0 + d * 8.0))) * 0.1;
  }
  let low = fb(uv, 5, 3, 5u);
  let mid = fb(uv, 20, 3, 6u);
  let mid2 = fb(uv, 20, 2, 26u);
  let fine = fb(uv, 96, 3, 7u);
  let grit = gn(uv, 400, 8u);

  let skel = mix(s0.x, sm.x, 0.4) + low * 0.01 - mix(s0.z, sm.z, 0.25) * 0.8;
  let er = fb(uv, 40, 3, 20u);
  //
  let zA = smoothstep(-0.25, 0.35, fb(uv, 6, 2, 24u));
  let zB = smoothstep(-0.2, 0.4, fb(uv, 7, 2, 25u));
  let wuv = uv + vec2f(mid, mid2) * 0.012 + vec2f(er, -er) * 0.004;
  let w1 = tWorley(wuv, vec2i(44), 22u, 1.0);
  let w2 = tWorley(uv + vec2f(er, fine) * 0.004, vec2i(110), 23u, 1.0);
  let r1p = 0.2 + 0.35 * w1.z;
  let pit1 = smoothstep(r1p, r1p * 0.3, w1.x) * step(0.45, fract(w1.z * 7.0));
  let r2p = 0.22 + 0.3 * w2.z;
  let pit2 = smoothstep(r2p, r2p * 0.3, w2.x) * step(0.4, fract(w2.z * 5.0));
  let w3 = tWorley(wuv + 0.3, vec2i(22), 27u, 1.0);
  let crack = (1.0 - smoothstep(0.0, 0.2, w3.y - w3.x)) * zB * smoothstep(-0.1, 0.4, er + mid);
  let scoop = -(pit1 * 0.012 + pit2 * 0.004) * (0.2 + 0.8 * zA) - crack * 0.01 + (w3.z - 0.5) * 0.016 * zB * smoothstep(0.0, 0.25, w3.y - w3.x);
  let rock = skel + s0.y * 0.9 - s1.x + er * (0.003 + 0.005 * zA) + scoop + fine * 0.0015;
  let smoothR = wd.x + low * 0.01 - wd.z * 0.3 + wd.y * 0.6 + 0.006;
  let g01 = clamp(s0.w / 0.006, 0.0, 1.0);
  let pore = clamp(s1.x / 0.008, 0.0, 1.0);

  //
  let rag = er * 0.3 + fine * 0.18 + (g01 - 0.4) * 0.15;
  let t1 = smoothstep(-0.05, 0.05, low + mid * 0.35 + rag * 0.5);
  let t2 = smoothstep(0.2, 0.28, fb(uv, 9, 2, 9u) + mid2 * 0.3 + rag * 0.5);
  let t3 = smoothstep(0.22, 0.3, fb(uv, 8, 2, 12u) - mid * 0.3 + rag * 0.5);
  var turf = mix(vec3f(0.165, 0.118, 0.075), vec3f(0.112, 0.106, 0.066), t1);
  turf = mix(turf, vec3f(0.2, 0.135, 0.09), t2 * 0.8);
  turf = mix(turf, vec3f(0.085, 0.07, 0.05), t3 * 0.7);
  let tuft = smoothstep(0.1, 0.8, g01);
  turf *= (0.82 + 0.36 * tuft) * (1.0 + 0.15 * mid) * (1.0 + 0.1 * grit + 0.1 * fine) * (1.0 - 0.45 * pore);
  let worn = vec3f(0.205, 0.17, 0.13) * (0.92 + 0.12 * g01 + 0.12 * fine + 0.1 * grit + 0.1 * er) * (1.0 - 0.55 * pore);
  let bare = smoothstep(0.0, 0.003, s0.y - 0.014 + fb(uv, 9, 3, 11u) * 0.03 + (skel - 0.04) * 0.3 + fine * 0.004 + er * 0.004);
  let mat = mix(turf, worn, bare * 0.8);
  let matH = rock - scoop * 0.2 * (1.0 - bare) + s0.w * (1.3 + 0.6 * t3) * (1.0 - bare * 0.8);

  //
  let cf = s1.y + (fine * 0.08 + mid * 0.2 + er * 0.12) * smoothstep(0.0, 0.1, s1.y);
  let wart = tWorley(uv + vec2f(fine, er) * 0.002, vec2i(150), 35u, 1.0);
  let wv = smoothstep(0.55, 0.2, wart.x) * step(0.3, wart.z);
  let thallus = tWorley(wuv + 0.61, vec2i(60), 36u, 1.0);
  let seam = (1.0 - smoothstep(0.02, 0.1, thallus.y - thallus.x)) * step(0.3, fract(thallus.z * 3.0 + thallus.w));
  let cca = mix(vec3f(0.235, 0.16, 0.15), vec3f(0.185, 0.143, 0.132), smoothstep(-0.4, 0.4, fb(uv, 10, 2, 34u))) * (0.9 + 0.18 * wv + 0.08 * fine + (thallus.z - 0.5) * 0.12 + 0.1 * mid) * (1.0 - 0.45 * pore) * (1.0 - 0.15 * seam);
  let cr0 = smoothstep(0.42, 0.46, cf);
  let cr1 = smoothstep(0.12, 0.16, cf);
  let stm = smoothstep(0.001, 0.003, s1.z);
  let deadC = vec3f(0.22, 0.185, 0.15) * (0.88 + 0.2 * wv + 0.1 * fine);
  var h = mix(matH, rock - scoop * 0.35 + 0.006 + wv * 0.003 + thallus.z * 0.001 - seam * 0.001, cr0) + s1.z;
  var c0 = mix(mat, cca * (1.0 + 0.22 * (1.0 - smoothstep(0.44, 0.54, cf))), cr0);
  var c1 = mix(mat * 0.95, cca * (0.97 + 0.2 * (1.0 - smoothstep(0.14, 0.26, cf))), cr1);
  c0 = mix(c0, deadC, stm * 0.85 * (1.0 - cr0 * 0.7));
  c1 = mix(c1, deadC, stm * 0.85 * (1.0 - cr1 * 0.7));
  var r0 = max(cr0, bare * 0.5) * 0.5;
  var r1 = max(cr1, bare * 0.5) * 0.5;

  //
  if (s2.x > 0.0) {
    let sp = s2.y; let pat = s2.z; let keep = floor(s2.w) / 8.0; let rad = fract(s2.w);
    //
    let ins = s2.x - (0.5 + 0.5 * clamp(fine * 1.5 + er, -1.0, 1.0)) * min(0.012, rad * 0.3);
    let thick = clamp(rad * 0.3, 0.008, 0.04);
    let body = smoothstep(0.0, 0.008 + thick * 0.5, ins);
    let rim = 1.0 - smoothstep(0.002, 0.008, ins);
    let off = vec2f(sp * 3.1, pat * 7.7);
    var k = 0.0; var kh = 0.0; var tone = 1.0;
    if (pat < 0.4 || pat > 0.8) {
      //
      let w = tWorley(uv + off, vec2i(220), 71u, 0.9);
      let bed = smoothstep(0.6, 0.15, w.x) * (0.4 + 0.6 * w.z);
      k = clamp(s1.w / select(0.011, 0.019, pat > 0.8), 0.0, 1.0); kh = s1.w + bed * 0.002; tone = 0.74 + 0.46 * k + 0.12 * bed;
    } else if (pat < 0.6) {
      //
      let w = tWorley(uv + off, vec2i(230), 72u, 0.8);
      k = smoothstep(0.15, 0.45, w.x); kh = k * 0.004; tone = 0.76 + 0.34 * k;
    } else {
      let w = tWorley(uv + off + vec2f(mid, er) * 0.006, vec2i(120), 73u, 1.0);
      k = clamp(1.0 - w.x * w.x * (1.1 + 1.6 * fract(w.z * 5.3)), 0.0, 1.0) * (0.35 + 0.9 * w.z); kh = k * 0.008; tone = 0.8 + 0.36 * k;
    }
    let dome = sqrt(clamp(ins / (rad * 0.7), 0.0, 1.0));
    let top = max(smoothR, skel) + thick * (0.3 + 0.7 * dome) + kh * body;
    h = mix(h, max(top, rock + 0.004), body);
    let dead = smoothstep(0.55, 0.6, fb(uv + off, 14, 3, 75u) + ins * 2.0 + fine * 0.1) * step(0.7, fract(sp * 7.3));
    let osc = smoothstep(0.003, 0.006, s1.x) * step(s1.x, 0.012);
    let sc = sponge(sp) * (0.9 + 0.2 * g01 + 0.1 * fine) * (1.0 - 0.7 * osc);
    var cc = coral(sp) * tone * (1.0 + 0.1 * mid + 0.06 * grit) * (0.9 + 0.2 * fract(pat * 13.1));
    cc = mix(cc, cc * 1.3 + vec3f(0.014, 0.013, 0.01), rim * 0.6);
    let a = smoothstep(0.0, 0.002, ins);
    c0 = mix(c0, mix(select(cc, sc, fract(sp * 3.7 + pat) < 0.12), c0, dead), a);
    r0 = mix(r0, 1.0 - dead, a);
    var alt = mix(worn, cca, 0.6) * (0.83 + 0.34 * k); var ar = 0.5;
    if (keep > 0.45) { alt = sc; ar = 1.0; }
    if (keep > 0.8) { alt = cc; }
    c1 = mix(c1, alt, a); r1 = mix(r1, ar, a);
  }
  c0.b = min(c0.b, c0.g); c1.b = min(c1.b, c1.g);
  var o: O3;
  o.a = vec4f(c0, r0); o.b = vec4f(c1, r1); o.c = vec4f(h, 0.0, 0.0, 1.0);
  return o;
}
`;

const FINISH = `
@group(0) @binding(0) var H: texture_2d<f32>;
@group(0) @binding(1) var A: texture_2d<f32>;
@group(0) @binding(2) var B: texture_2d<f32>;
struct O3 { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f };
const GAIN0 = vec3f(0.915, 0.95, 0.96); const GAIN1 = vec3f(1.04, 1.06, 1.07);
fn ld(p: vec2i, n: i32) -> f32 { return textureLoad(H, p & vec2i(n - 1), 0).x; }
@fragment fn fs(i: BO) -> O3 {
  let p = vec2i(i.pos.xy);
  let n = i32(textureDimensions(H).x);
  let big = n == ${BRES};
  let tx = select(${(TILE / RES).toFixed(7)}, ${(BROAD / BRES).toFixed(7)}, big);
  let h = ld(p, n);
  let s = vec2f(ld(p + vec2i(1, 0), n) - ld(p - vec2i(1, 0), n), ld(p + vec2i(0, 1), n) - ld(p - vec2i(0, 1), n)) / (2.0 * tx);
  var occ = 0.0; var lift = 0.0;
  for (var k = 0; k < 12; k++) {
    let an = (f32(k) + 0.5) * 0.5236; let d = vec2f(cos(an), sin(an));
    var m = 0.0;
    for (var j = 0; j < 7; j++) {
      let r = f32(n) / 700.0 * exp2(f32(j));
      let dh = (ld(p + vec2i(round(d * r)), n) - h) / (r * tx);
      m = max(m, dh * (1.0 - f32(j) * 0.1));
      if (j >= 2 && j <= 5) { lift -= clamp(dh, -0.6, 0.6); }
    }
    occ += m / sqrt(1.0 + m * m);
  }
  let ao = clamp(1.0 - occ / 12.0 * select(0.93, 0.97, big), 0.12, 1.0);
  var o: O3;
  o.a = vec4f(clamp(h / select(${HRANGE.toFixed(3)}, ${BRANGE.toFixed(3)}, big) + select(${ZERO.toFixed(3)}, ${BZERO.toFixed(3)}, big), 0.0, 1.0), ao, clamp(s / ${(2 * SRANGE).toFixed(1)} + 0.5, vec2f(0.0), vec2f(1.0)));
  if (!big) {
    let a = textureLoad(A, p, 0); let b = textureLoad(B, p, 0);
    //
    let cv = clamp(1.0 + lift / 48.0 * 0.9, 0.78, 1.22);
    o.b = vec4f(sqrt(clamp(a.rgb * cv * GAIN0, vec3f(0.0), vec3f(1.0))), a.a);
    o.c = vec4f(sqrt(clamp(b.rgb * cv * GAIN1, vec3f(0.0), vec3f(1.0))), b.a);
  }
  return o;
}
`;

const MICROG = `
fn fb(uv: vec2f, n: i32, o: i32, s: u32) -> f32 { return tFbm(uv, vec2i(n), o, s) * 2.4; }
fn mh(uv: vec2f) -> f32 {
  let g = fb(uv, 12, 4, 3u);
  let w1 = tWorley(uv + g * 0.01, vec2i(16), 5u, 0.9);
  let w2 = tWorley(uv + g * 0.005, vec2i(40), 6u, 0.9);
  let w3 = tWorley(uv, vec2i(28), 7u, 0.9);
  let p1 = smoothstep(0.35, 0.12, w1.x) * step(0.55, w1.z);
  let p2 = smoothstep(0.35, 0.12, w2.x) * step(0.5, w2.z);
  let b = clamp(1.0 - w3.x * w3.x * 1.8, 0.0, 1.0) * (0.5 + w3.z);
  return g * 0.0012 + b * 0.0022 - p1 * 0.003 - p2 * 0.0015;
}
fn bake(uv: vec2f, layer: i32) -> vec4f {
  let e = 1.0 / ${MRES}.0; let tx = ${(MICRO / MRES).toFixed(7)};
  let h = mh(uv);
  let s = vec2f(mh(uv + vec2f(e, 0.0)) - mh(uv - vec2f(e, 0.0)), mh(uv + vec2f(0.0, e)) - mh(uv - vec2f(0.0, e))) / (2.0 * tx);
  let k = tWorley(uv, vec2i(48), 16u, 0.7);
  return vec4f(clamp(s / 5.0 + 0.5, vec2f(0.0), vec2f(1.0)), clamp(h / 0.007 + 0.45, 0.0, 1.0), smoothstep(0.12, 0.5, k.x));
}
`;

export function bakeRelief(device, seed = 1) {
  const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC;
  const U8 = 'rgba8unorm',
    F16 = 'rgba16float';
  const tex = [RES, RES, RES, BRES].map((n, k) =>
    device.createTexture({ label: 'relief' + k, size: [n, n], format: U8, mipLevelCount: Math.log2(n) + 1, usage }),
  );
  const mk = (code, format, nt, nb, label) => {
    const module = shaderModule(device, VS + code, label);
    const bgl = device.createBindGroupLayout({
      entries: Array.from({ length: nb }, (_, binding) => ({
        binding,
        visibility: GPUShaderStage.FRAGMENT,
        texture: { sampleType: 'unfilterable-float' },
      })),
    });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [bgl] });
    return device
      .createRenderPipelineAsync({
        label,
        layout,
        vertex: { module, entryPoint: 'vs' },
        fragment: { module, entryPoint: 'fs', targets: Array(nt).fill({ format }) },
      })
      .then((pipe) => ({ pipe, bgl }));
  };
  const sbgl = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } }],
  });
  const slayout = device.createPipelineLayout({ bindGroupLayouts: [sbgl] });
  const smod = shaderModule(device, SPLAT_VS + SPLAT_FS + COL_FS, 'relief.splat');
  const MAXB = { srcFactor: 'one', dstFactor: 'one', operation: 'max' };
  const lay = layoutSplats(seed, TILE);
  const microOpts = { label: 'relief.micro', size: MRES, wgsl: MICROG };
  tex.push(bakeTextures(device, { ...microOpts, lazy: true })[0]);
  const done = Promise.all([
    mk(TILE_NOISE_WGSL + LIB + GEN, F16, 3, 3, 'relief.gen'),
    mk(FINISH, U8, 3, 3, 'relief.finish'),
    prepareBake(device, microOpts),
    device.createRenderPipelineAsync({
      label: 'relief.splat',
      layout: slayout,
      vertex: { module: smod, entryPoint: 'svs' },
      fragment: {
        module: smod,
        entryPoint: 'sfs',
        targets: Array(2).fill({ format: F16, blend: { color: MAXB, alpha: MAXB } }),
      },
    }),
    device.createRenderPipelineAsync({
      label: 'relief.colony',
      layout: slayout,
      vertex: { module: smod, entryPoint: 'svs' },
      fragment: { module: smod, entryPoint: 'cfs', targets: [{ format: F16 }] },
    }),
  ]).then(([gen, fin, , splat, colony]) => {
    const tmp = [RES, RES, RES, BRES, RES, RES, RES, BRES, BRES, BRES].map((n) =>
      device.createTexture({ size: [n, n], format: F16, usage }),
    );
    const bufs = [];
    const enc = device.createCommandEncoder();
    const begin = (views) =>
      enc.beginRenderPass({
        colorAttachments: views.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })),
      });
    const draw = ({ pipe, bgl }, views, srcs) => {
      const pass = begin(views);
      pass.setPipeline(pipe);
      pass.setBindGroup(
        0,
        device.createBindGroup({ layout: bgl, entries: srcs.map((resource, binding) => ({ binding, resource })) }),
      );
      pass.draw(3);
      pass.end();
    };
    const stamp = (pipe, views, data) => {
      const buffer = device.createBuffer({
        size: data.byteLength,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      device.queue.writeBuffer(buffer, 0, data);
      bufs.push(buffer);
      const pass = begin(views);
      pass.setPipeline(pipe);
      pass.setBindGroup(0, device.createBindGroup({ layout: sbgl, entries: [{ binding: 0, resource: { buffer } }] }));
      pass.draw(6, data.length / SWORDS);
      pass.end();
    };
    const lv = (t, m = 0) => t.createView({ baseMipLevel: m, mipLevelCount: 1 });
    const tv = tmp.map((t) => t.createView());
    stamp(splat, [tv[4], tv[5]], lay.splats);
    stamp(colony, [tv[6]], lay.cols);
    stamp(splat, [tv[7], tv[8]], layoutBroad(seed, BROAD));
    draw(gen, tv.slice(0, 3), [tv[4], tv[5], tv[6]]);
    draw(fin, [lv(tex[0]), lv(tex[1]), lv(tex[2])], [tv[2], tv[0], tv[1]]);
    draw(gen, [tv[8], tv[9], tv[3]], [tv[7], tv[7], tv[7]]);
    const spare = [0, 1].map(() => device.createTexture({ size: [BRES, BRES], format: U8, usage }));
    draw(fin, [lv(tex[3]), ...spare.map((t) => t.createView())], [tv[3], tv[3], tv[3]]);
    tmp.push(...spare);
    for (let k = 0; k < 4; k++) genMips(device, enc, tex[k], U8, 1, tex[k].mipLevelCount);
    device.queue.submit([enc.finish()]);
    tmp.forEach((t) => t.destroy());
    bufs.forEach((b) => b.destroy());
  });
  done.catch((e) => console.error('relief bake failed', e));
  return { tex, done, colonies: lay.colonies };
}

export function macroVolume(device, seed) {
  const n = 32,
    data = new Uint8Array(n * n * n * 4);
  for (let k = 0; k < n * n * n; k++) {
    const h = hash3(k & 31, (k >> 5) & 31, k >> 10, seed + 991);
    data[k * 4] = h & 255;
    data[k * 4 + 1] = (h >> 8) & 255;
    data[k * 4 + 2] = (h >> 16) & 255;
    data[k * 4 + 3] = h >>> 24;
  }
  const t = device.createTexture({
    label: 'relief.macro',
    size: [n, n, n],
    dimension: '3d',
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  device.queue.writeTexture({ texture: t }, data, { bytesPerRow: n * 4, rowsPerImage: n }, [n, n, n]);
  t.data = data;
  return t;
}
