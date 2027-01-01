import { shaderModule, FULLSCREEN_VS } from '../../engine/gpu.js';
import { computePipe } from './pipes.js';

const METER_WGSL = `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> outE: array<f32, 4>;
struct MP { a: vec4f, b: vec4f }; //
@group(0) @binding(2) var<uniform> MPu: MP;
var<workgroup> sLog: array<f32, 256>;
var<workgroup> sW: array<f32, 256>;
var<workgroup> hist: array<atomic<u32>, 64>;
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
@compute @workgroup_size(256)
fn main(@builtin(local_invocation_index) li: u32) {
  let dims = vec2f(textureDimensions(src));
  if (li < 64u) { atomicStore(&hist[li], 0u); }
  workgroupBarrier();
  var acc = 0.0; var wacc = 0.0;
  //
  for (var k = li; k < 2304u; k += 256u) {
    let uv = (vec2f(f32(k % 64u), f32(k / 64u)) + 0.5) / vec2f(64.0, 36.0);
    let c = textureLoad(src, vec2i(uv * dims), 0).rgb;
    let l = max(lum(c), 1e-5);
    let q = uv - 0.5;
    let w = exp(-dot(q, q) * 3.0);
    acc += log(l) * w; wacc += w;
    let b = u32(clamp((log2(l) + 12.0) * 3.2, 0.0, 63.0));
    atomicAdd(&hist[b], 1u);
  }
  sLog[li] = acc; sW[li] = wacc;
  workgroupBarrier();
  for (var s = 128u; s > 0u; s >>= 1u) {
    if (li < s) { sLog[li] += sLog[li + s]; sW[li] += sW[li + s]; }
    workgroupBarrier();
  }
  if (li == 0u) {
    let lavg = exp(sLog[0] / sW[0]);
    var cum = 0u; var b99 = 63u;
    for (var b = 0u; b < 64u; b++) { cum += atomicLoad(&hist[b]); if (cum >= 2281u) { b99 = b; break; } }
    let l99 = exp2((f32(b99) + 1.0) / 3.2 - 12.0);
    let P = MPu.a; let Q = MPu.b;
    //
    var e = P.x / (Q.y * pow(lavg / Q.y, Q.x)) * Q.z;
    e = min(e, P.w / l99);
    outE[0] = clamp(e, P.y, P.z);
    outE[1] = lavg; outE[2] = l99;
  }
}
`;

const LUT_N = 48;
const BAKE_WGSL = `
const LW = vec3f(0.2126, 0.7152, 0.0722);
@group(0) @binding(0) var<uniform> G: array<vec4f, 9>;
@group(0) @binding(1) var lut: texture_storage_3d<rgba16float, write>;
fn toFilm(c: vec3f) -> vec3f { return mat3x3f(vec3f(0.80, 0.08, 0.05), vec3f(0.15, 0.86, 0.12), vec3f(0.05, 0.06, 0.83)) * c; }
fn fromFilm(c: vec3f) -> vec3f { return mat3x3f(vec3f(1.27522, -0.11442, -0.06028), vec3f(-0.21386, 1.19383, -0.15972), vec3f(-0.06136, -0.07941, 1.22000)) * c; }
//
fn curve(x: vec3f) -> vec3f {
  var t = log2(max(x, vec3f(1e-6)));
  let below = min(t - vec3f(-2.32), vec3f(0.0));
  t += G[3].w * below / (1.0 - below * 0.25);
  let u = exp2(t) * G[3].x;
  let n = G[3].z;
  return pow(u, vec3f(G[3].y)) / pow(1.0 + pow(u, vec3f(G[3].y * n)), vec3f(1.0 / n));
}
fn toSrgb(c: vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = exp2(vec3f(id) / 47.0 * 18.0 - 13.0);
  let perCh = fromFilm(curve(toFilm(c)));
  let l = max(dot(c, LW), 1e-6);
  let lo = curve(vec3f(l)).x;
  //
  let kc = pow(c / l + 1e-5, vec3f(G[3].y * 0.62));
  var keep = kc * (lo / max(dot(kc, LW), 1e-6));
  //
  let pk = max(keep.r, max(keep.g, keep.b));
  if (pk > 1.0) { keep = mix(vec3f(lo), keep, (1.0 - lo) / max(pk - lo, 1e-5)); }
  var o = mix(perCh, keep, G[5].w * (1.0 - G[5].x * smoothstep(0.5, 1.0, lo)));
  let ol = max(dot(o, LW), 1e-6);
  o = ol + (o - ol) * G[6].w;
  //
  let mn = min(o.r, min(o.g, o.b));
  let lim = G[7].w * ol;
  let dist = ol - mn;
  if (dist > lim) { let ex = dist - lim; let room = 0.85 * (1.0 - G[7].w) * ol; o = ol + (o - ol) * ((lim + room * ex / (ex + room)) / dist); }
  //
  let top = max(o.r, max(o.g, o.b)); let lc0 = min(ol, 0.97);
  if (top > 0.9 && top - lc0 > 1e-4) { let ex = top - 0.9; o = lc0 + (o - lc0) * (max(0.9 + 0.085 * ex / (ex + 0.085) - lc0, 0.0) / (top - lc0)); }
  o = clamp(o + G[8].xyz * (1.0 - o) * (1.0 - ol), vec3f(0.0), vec3f(1.0));
  var e = toSrgb(o);
  let el = dot(e, LW);
  e += G[6].xyz * ((1.0 - el) * (1.0 - el) * smoothstep(0.0, 0.15, el)) + G[7].xyz * (el * el);
  textureStore(lut, id, vec4f(min(e, vec3f(0.992)), 1.0));
}
`;

const FINISH_WGSL =
  FULLSCREEN_VS +
  `
const LW = vec3f(0.2126, 0.7152, 0.0722);
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<uniform> G: array<vec4f, 9>;
@group(0) @binding(2) var<storage, read> E: array<f32, 4>;
@group(0) @binding(3) var samp: sampler;
@group(0) @binding(4) var bloomTex: texture_2d<f32>;
@group(0) @binding(5) var wideTex: texture_2d<f32>;
@group(0) @binding(6) var lut: texture_3d<f32>;
@group(0) @binding(7) var depthTex: texture_depth_2d;
fn tap(uv: vec2f) -> vec3f { return textureSampleLevel(src, samp, uv, 0.0).rgb; }
fn pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }

@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  //
  var x = textureLoad(src, vec2i(i.pos.xy), 0).rgb;
  //
  let d = textureLoad(depthTex, vec2i(i.pos.xy), 0);
  let ndc = vec2f(i.uv.x * 2.0 - 1.0, 1.0 - i.uv.y * 2.0) * G[5].zw;
  let r = G[6].w / max(d, 1e-6) * sqrt(1.0 + dot(ndc, ndc));
  let far = smoothstep(G[5].x, G[5].x + G[5].y, r);
  let sp = select(G[6].x * far, 0.0, d <= 0.0);
  if (sp > 0.001) {
    //
    let dim = 1.0 / vec2f(textureDimensions(src));
    let o = vec2f(dim.x / dim.y, 1.0) * (0.7 * G[6].z / 1080.0) * mix(0.4, 1.0, far);
    x = mix(x, (tap(i.uv + o) + tap(i.uv - o) + tap(i.uv + vec2f(o.x, -o.y)) + tap(i.uv + vec2f(-o.x, o.y))) * 0.25, sp);
  }
  //
  let far2 = select(smoothstep(G[8].x, G[8].y, r), 0.0, d <= 0.0);
  let sp2 = G[8].z * far2;
  if (sp2 > 0.001) {
    let dim = vec2f(textureDimensions(src));
    let rad = G[8].w * dim.y / 1080.0 * mix(0.5, 1.0, far2);
    var acc = x; var ws = 1.0;
    for (var k = 0; k < 6; k++) {
      let a = f32(k) * 2.39996; let o2 = vec2f(cos(a), sin(a)) * rad * sqrt((f32(k) + 0.5) / 6.0);
      let p2 = clamp(vec2i(i.pos.xy + o2), vec2i(0), vec2i(dim) - 1);
      let d2 = textureLoad(depthTex, p2, 0);
      let w2 = select(smoothstep(0.6, 0.85, d / max(d2, 1e-7)), 1.0, d2 <= 0.0);
      acc += textureLoad(src, p2, 0).rgb * w2; ws += w2;
    }
    x = mix(x, acc / ws, sp2);
  }
  let wd = max(dot(textureSampleLevel(wideTex, samp, i.uv, 0.0).rgb, LW), 1e-5);
  let dl = log2(max(dot(x, LW), 1e-5) / wd);
  let loc = select(G[4].x * mix(1.0, G[3].z, far) * mix(1.0, G[7].y, far2), G[4].x * G[3].w, d <= 0.0);
  x *= exp2(loc * dl / (1.0 + 0.8 * abs(dl)));
  x = mix(x, textureSampleLevel(bloomTex, samp, i.uv, 0.0).rgb * G[4].y, G[4].z);
  let q = i.uv - 0.5; let r2 = 1.0 + dot(q, q) * 2.0;
  x *= E[0] * mix(1.0, 1.0 / (r2 * r2), G[4].w);
  var c = max(vec3f(dot(G[0].xyz, x), dot(G[1].xyz, x), dot(G[2].xyz, x)), vec3f(1.3e-4));
  //
  let below = min(log2(max(dot(c, LW), 1e-5)) + 2.32, 0.0);
  c *= exp2(select(G[6].y * mix(G[7].x, 1.0, smoothstep(5.0, 12.0, r)) * below / (1.0 - below * 0.25) * (1.0 - smoothstep(30.0, 70.0, r)), 0.0, d <= 0.0));
  let t = clamp((log2(c) + 13.0) / 18.0, vec3f(0.0), vec3f(1.0));
  var e = textureSampleLevel(lut, samp, t * (47.0 / 48.0) + 0.5 / 48.0, 0.0).rgb;
  let el = dot(e, LW);
  let px = vec2u(i.pos.xy);
  let h = pcg(px.x + px.y * 4099u + u32(G[3].y) * 83492791u);
  let n = f32(h & 0xffffu) / 65535.0 + f32(h >> 16u) / 65535.0 - 1.0;
  e += n * (1.0 / 255.0 + G[3].x * (0.4 + 2.4 * el * (1.0 - el)));
  return vec4f(clamp(e, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

export function installGrade(engine, matrix, meter = {}, tone = [1, 1, 0.2, 3], color, authored = {}) {
  const d = engine.device;
  const M = { key: 0.16, min: 0.5, max: 6, highlight: 5, adapt: 1, ref: 0.13, gain: 1, ...meter };
  const { pipe: mpipe, group: mgroup } = computePipe(d, METER_WGSL, 'water.meter');
  const C_ = GPUShaderStage.COMPUTE,
    F_ = GPUShaderStage.FRAGMENT;
  const layoutFor = (vis, list) => {
    const bgl = d.createBindGroupLayout({ entries: list.map((e, binding) => ({ binding, visibility: vis, ...e })) });
    return {
      layout: d.createPipelineLayout({ bindGroupLayouts: [bgl] }),
      group: (res) =>
        d.createBindGroup({
          layout: bgl,
          entries: res.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
        }),
    };
  };
  const U_ = { buffer: {} },
    T_ = { texture: {} };
  const BL = layoutFor(C_, [U_, { storageTexture: { format: 'rgba16float', viewDimension: '3d' } }]);
  const bpipe = d.createComputePipeline({
    label: 'water.grade.bake',
    layout: BL.layout,
    compute: { module: shaderModule(d, BAKE_WGSL, 'water.grade.bake'), entryPoint: 'main' },
  });
  const FL = layoutFor(F_, [
    T_,
    U_,
    { buffer: { type: 'read-only-storage' } },
    { sampler: {} },
    T_,
    T_,
    { texture: { viewDimension: '3d' } },
    { texture: { sampleType: 'depth' } },
  ]);
  const fmod = shaderModule(d, FINISH_WGSL, 'water.grade');
  const pipe = d.createRenderPipeline({
    label: 'water.grade',
    layout: FL.layout,
    vertex: { module: fmod, entryPoint: 'vsFull' },
    fragment: { module: fmod, entryPoint: 'fs', targets: [{ format: engine.outFormat }] },
  });
  const bgroup = BL.group,
    group = FL.group;
  const buf = (size) => d.createBuffer({ size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const ub = buf(144),
    lb = buf(144),
    pb = buf(32);
  const eb = d.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const lutTex = d.createTexture({
    label: 'water.grade.lut',
    dimension: '3d',
    size: [LUT_N, LUT_N, LUT_N],
    format: 'rgba16float',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
  });
  const lut = lutTex.createView(),
    bbg = bgroup([lb, lut]);
  const post = engine.post;
  const A = { ...post.settings, ...authored };
  const tone0 = 0.5 * (tone[0] + tone[1]);
  let Mx = matrix,
    dTone = 0;
  const set = (m) => {
    Mx = m;
  };
  const setTone = (t) => {
    dTone = 0.5 * (t[0] + t[1]) - tone0;
  };
  const setMeter = (m) => {
    Object.assign(M, m);
    d.queue.writeBuffer(pb, 0, new Float32Array([M.key, M.min, M.max, M.highlight, M.adapt, M.ref, M.gain, 0]));
  };
  setMeter({});
  let boundD = null,
    bg = null,
    mbg = null,
    bound = null,
    baked = '';
  const orig = post.render;
  const U = new Float32Array(36);
  const rel = (v, a) => (a > 0 ? v / a : 1);
  const wrapped = (enc, outView, time) => {
    if (!post.chain?.length || !post.downFirst) {
      orig.call(post, enc, outView, time);
      return;
    }
    const T = engine.targets,
      C = color.live || color.settings,
      P = post.settings,
      ch = post.chain;
    const dv = (engine.sampleCount > 1 ? T.depth : T.depthCopy || T.depth).view;
    if (bound !== ch || boundD !== dv) {
      bound = ch;
      boundD = dv;
      bg = group([T.hdr.view, ub, eb, post.sampler, ch[0].upView, ch[3].view, lut, dv]);
      mbg = mgroup([T.hdr.view, eb, pb]);
    }
    const n = 1 / Math.max(C.shoulder, 0.3),
      slope = Math.min(Math.max(C.contrast + dTone, 0.8), 3);
    const tg = 0.113 / (1 - 0.113 ** n) ** (1 / n);
    const L = [
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      tg ** (1 / slope) / 0.2,
      slope,
      n,
      C.toe,
      0,
      0,
      0,
      0,
      1 - C.highChroma,
      0,
      0,
      C.purity,
      ...C.shadowTint,
      C.saturation * rel(P.saturation, A.saturation),
      ...C.highTint,
      C.gamut,
      ...P.lift,
      0,
    ];
    const ex = 2 ** C.exposure * P.exposure;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) U[i * 4 + j] = Mx[i][j] * P.whiteBalance[j] * ex;
    U[12] = C.grain + P.grain;
    U[13] = Math.round(time * 60) % 3600;
    U[16] = C.local;
    U[17] = 1 / post.levels;
    U[18] = Math.min(1, C.bloom * rel(P.bloom, A.bloom));
    U[19] = Math.max(0, C.vignette + P.vignette - A.vignette);
    U[14] = C.localKeep;
    U[15] = C.localWater;
    U.set([C.softenStart, Math.max(C.softenSpan, 0.1), 1 / engine.proj[0], 1 / engine.proj[5]], 20);
    U.set([C.soften, C.shade || 0, C.softenRadius, engine.proj[14]], 24);
    U[28] = C.shadeNear ?? 1;
    U[29] = C.farLocal ?? 1;
    U.set(
      [C.farSoftAt[0], Math.max(C.farSoftAt[1], C.farSoftAt[0] + 0.1), Math.min(C.farSoft || 0, 1), C.farSoftR],
      32,
    );
    d.queue.writeBuffer(ub, 0, U);
    const cp = enc.beginComputePass({ label: 'water.grade.meter' });
    const key = L.join();
    if (key !== baked) {
      baked = key;
      d.queue.writeBuffer(lb, 0, new Float32Array(L));
      cp.setPipeline(bpipe);
      cp.setBindGroup(0, bbg);
      cp.dispatchWorkgroups(LUT_N / 4, LUT_N / 4, LUT_N / 4);
    }
    cp.setPipeline(mpipe);
    cp.setBindGroup(0, mbg);
    cp.dispatchWorkgroups(1);
    for (let i = 0; i < post.levels; i++) {
      cp.setPipeline(i === 0 ? post.downFirst : post.down);
      cp.setBindGroup(0, ch[i].downBG);
      cp.dispatchWorkgroups(Math.ceil(ch[i].w / 8), Math.ceil(ch[i].h / 8));
    }
    cp.setPipeline(post.up);
    for (let i = post.levels - 2; i >= 0; i--) {
      cp.setBindGroup(0, ch[i].upBG);
      cp.dispatchWorkgroups(Math.ceil(ch[i].w / 8), Math.ceil(ch[i].h / 8));
    }
    cp.end();
    const p = enc.beginRenderPass({
      label: 'water.grade',
      colorAttachments: [{ view: outView, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
    });
    p.setPipeline(pipe);
    p.setBindGroup(0, bg);
    p.draw(3);
    p.end();
  };
  post.render = wrapped;
  return {
    set,
    setTone,
    setMeter,
    exposureBuffer: eb,
    async readExposure() {
      const rb = d.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      const enc = d.createCommandEncoder();
      enc.copyBufferToBuffer(eb, 0, rb, 0, 16);
      d.queue.submit([enc.finish()]);
      await rb.mapAsync(GPUMapMode.READ);
      const v = Array.from(new Float32Array(rb.getMappedRange().slice(0)));
      rb.unmap();
      rb.destroy();
      return v;
    },
    dispose() {
      if (post.render === wrapped) post.render = orig;
    },
  };
}
