//
import { SHARED_STRUCTS, gbufWgsl } from './gbuf.js';
import { pixelKernel, pixelList, pixelRun, pixelPassesOn } from './preload.js';
export const DEBUG_VIEWS = ['albedo', 'normals', 'depth', 'lighting-only', 'shadow', 'nan-check', 'motion'];
const VS = `@vertex fn fvs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0, 1); }\n`;
const TOZ =
  SHARED_STRUCTS +
  VS +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> OF: OfFrame;
@group(0) @binding(1) var d: texture_2d<f32>;
@fragment fn fs(@builtin(position) p: vec4f) -> @builtin(frag_depth) f32 { let z = textureLoad(d, vec2i(p.xy), 0).x; return select(min(OF.fwd.w / max(z, 1e-6), 1.0), 0.0, z > 1e8); }`;

//
const MOTION =
  gbufWgsl(0, { omit: ['motion', 'lobes', 'source'] }) +
  /* wgsl */ `
@group(1) @binding(0) var oM: texture_storage_2d<rgba16float, write>;
@group(1) @binding(1) var oL: texture_storage_2d<rgba8unorm, write>;
@group(1) @binding(2) var oS: texture_storage_2d<rgba32uint, write>;
@group(1) @binding(3) var<storage, read> bodies: array<vec4f>;
fn qr(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
@compute @workgroup_size(8, 8) fn motion(@builtin(global_invocation_id) g: vec3u) {
  if (f32(g.x) >= OF.res.x || f32(g.y) >= OF.res.y) { return; }
  let pix = vec2i(g.xy); let E = textureLoad(gt_id, pix, 0).x;
  if ((E & 255u) >= 32u) { return; }
  let d = g_depth(pix); let ray = g_ray(vec2f(pix) + 0.5); var mv = vec2f(0);
  if (OF.camDelta.w < 0.5) {
    if (d > 1e8) { let b = OF.prevVp * vec4f(ray, 0.0); let a = OF.vpNJ * vec4f(ray, 0.0); mv = select(vec2f(4), clamp((b.xy / b.w - a.xy / a.w) * vec2f(0.5, -0.5), vec2f(-4), vec2f(4)), b.w > 0.0); }
    else { let p = ray * d; var q = p; let b = E >> 16u;
      if (b > 0u) { let k = (b - 1u) * 4u; let bq = bodies[k]; let l = qr(vec4f(-bq.xyz, bq.w), p + OF.cam.xyz - bodies[k + 1u].xyz); q = qr(bodies[k + 2u], l) + bodies[k + 3u].xyz - OF.cam.xyz; }
      mv = g_motionOf(p, q + OF.camDelta.xyz); }
  }
  textureStore(oM, pix, vec4f(mv, 0, 0)); textureStore(oL, pix, vec4f(0, 0, 0.1, 0)); textureStore(oS, pix, vec4u(0u));
}`;

const NEUTRAL =
  gbufWgsl(0, { omit: ['albedo', 'emission', 'lobes'] }) +
  /* wgsl */ `
@group(1) @binding(0) var oA: texture_storage_2d<rgba8unorm, write>;
@group(1) @binding(1) var oE: texture_storage_2d<rgba16float, write>;
@group(1) @binding(2) var oL: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn neutral(@builtin(global_invocation_id) g: vec3u) {
  if (f32(g.x) >= OF.res.x || f32(g.y) >= OF.res.y) { return; }
  textureStore(oA, g.xy, vec4f(vec3f(sqrt(0.5)), 0)); textureStore(oE, g.xy, vec4f(0, 0, 0, 1)); textureStore(oL, g.xy, vec4f(0, 0, 0.1, 0));
}`;

const DEBUG =
  gbufWgsl(0) +
  VS +
  /* wgsl */ `
@group(1) @binding(0) var hdr: texture_2d<f32>;
@group(1) @binding(1) var shd: texture_2d<f32>;
@group(1) @binding(2) var<uniform> U: vec4f; //                   
fn bad(c: vec3f) -> bool { return any((bitcast<vec3u>(c) & vec3u(0x7f800000u)) == vec3u(0x7f800000u)); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let pix = vec2i(fc.xy / U.yz * OF.res.xy); let mode = u32(U.x); let g = g_load(pix);
  if (mode == 6u) { let c = textureLoad(hdr, pix, 0).rgb; if (bad(c) || bad(textureLoad(gt_normal, pix, 0).xyz) || bad(textureLoad(gt_emission, pix, 0).xyz)) { return vec4f(1, 0, 1, 1); } return vec4f(vec3f(select(0.08, 0.0, g.sky)), 1); }
  if (mode == 7u) { let m = textureLoad(gt_motion, pix, 0); return vec4f(saturate(0.5 + m.xy * OF.res.xy / 2.0), m.z, 1); }
  if (g.sky) { return select(vec4f(0, 0, 0, 1), vec4f(1), mode == 3u); }
  if (mode == 1u) { let c = g.albedo; return vec4f(select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c < vec3f(0.0031308)), 1); }
  if (mode == 2u) { return vec4f(g.n * 0.5 + 0.5, 1); }
  if (mode == 3u) { let v = min(u32(saturate(log2(max(length(g.pos), 1.0)) / 24.0) * 16777215.0), 16776000u); return vec4f(vec3f(f32(v >> 16u), f32((v >> 8u) & 255u), f32(v & 255u)) / 255.0, 1); }
  return vec4f(vec3f(saturate(textureLoad(shd, pix, 0).r)), 1);
}`;

export async function createGlue(device, shader, shared, format, lazyDebug = false, lazyMotion = false) {
  const C = 4,
    V2 = 2,
    S = GPUShaderStage;
  const [m1, m2, m3, m4] = await Promise.all([
    shader(TOZ, 'toz'),
    shader(MOTION, 'motion'),
    shader(NEUTRAL, 'neutral'),
    shader(DEBUG, 'debug'),
  ]);
  const lay = (e) => device.createBindGroupLayout({ entries: e.map((x, binding) => ({ binding, ...x })) });
  const st = (format) => ({ visibility: C, storageTexture: { format } });
  const lz = lay([
    { visibility: V2, buffer: {} },
    { visibility: V2, texture: { sampleType: 'unfilterable-float' } },
  ]);
  const lmE = [
      st('rgba16float'),
      st('rgba8unorm'),
      st('rgba32uint'),
      { visibility: C, buffer: { type: 'read-only-storage' } },
    ],
    lm = lay(lmE);
  const om = ['motion', 'lobes', 'source'],
    on = ['albedo', 'emission', 'lobes'];
  const ln = lay([st('rgba8unorm'), st('rgba16float'), st('rgba8unorm')]);
  const ld = lay([
    { visibility: V2, texture: {} },
    { visibility: V2, texture: {} },
    { visibility: V2, buffer: {} },
  ]);
  const PL = (...l) => device.createPipelineLayout({ bindGroupLayouts: l });
  //
  const dbgD = (f) => ({
    layout: PL(shared.layout(), ld),
    vertex: { module: m4, entryPoint: 'fvs' },
    fragment: { module: m4, entryPoint: 'fs', targets: [{ format: f }] },
  });
  const dbg = (f) => (lazyDebug ? null : device.createRenderPipelineAsync(dbgD(f)));
  const nD = () => ({ layout: PL(shared.layout(on), ln), compute: { module: m3, entryPoint: 'neutral' } });
  const mot = lazyMotion
    ? null
    : pixelPassesOn(device)
      ? pixelKernel(device, MOTION, 'motion', {
          layouts: [shared.layout(om), lmE.map((x, binding) => ({ binding, ...x }))],
        })
      : device.createComputePipelineAsync({
          layout: PL(shared.layout(om), lm),
          compute: { module: m2, entryPoint: 'motion' },
        });
  let [pz, pm, pn, pd, pc] = await Promise.all([
    device.createRenderPipelineAsync({
      layout: PL(lz),
      vertex: { module: m1, entryPoint: 'fvs' },
      fragment: { module: m1, entryPoint: 'fs', targets: [] },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'always' },
    }),
    mot,
    lazyDebug ? null : device.createComputePipelineAsync(nD()),
    dbg(format),
    dbg('rgba8unorm'),
  ]);
  const ub = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const B = (l, r) =>
    device.createBindGroup({
      layout: l,
      entries: r.map((x, binding) => ({ binding, resource: x instanceof GPUBuffer ? { buffer: x } : x })),
    });
  let R;
  const run = (enc, p, a, b) => {
    const c = enc.beginComputePass();
    c.setPipeline(p);
    c.setBindGroup(0, a);
    c.setBindGroup(1, b);
    c.dispatchWorkgroups(Math.ceil(R.T.width / 8), Math.ceil(R.T.height / 8));
    c.end();
  };
  return {
    resize(T, bodies) {
      const v = T.views;
      R = {
        T,
        z: B(lz, [shared.frameBuf, v.depth]),
        m0: shared.bind(T, om),
        m1: pm?.pixel
          ? pixelList(device, pm, [v.motion, v.lobes, v.source, bodies], 1)
          : B(lm, [v.motion, v.lobes, v.source, bodies]),
        n0: shared.bind(T, on),
        n1: B(ln, [v.albedo, v.emission, v.lobes]),
        d0: shared.bind(T),
        d1: B(ld, [v.hdr, v.shadow, ub]),
      };
    },
    toZ(enc) {
      const p = enc.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: {
          view: R.T.views.depthZ,
          depthLoadOp: 'clear',
          depthClearValue: 0,
          depthStoreOp: 'store',
        },
      });
      p.setPipeline(pz);
      p.setBindGroup(0, R.z);
      p.draw(3);
      p.end();
    },
    motion: (enc) =>
      pm?.pixel
        ? pixelRun(enc, pm, [R.m0, R.m1])
        : run(
            enc,
            (pm ||= device.createComputePipeline({
              layout: PL(shared.layout(om), lm),
              compute: { module: m2, entryPoint: 'motion' },
            })),
            R.m0,
            R.m1,
          ),
    neutral: (enc) => run(enc, (pn ||= device.createComputePipeline(nD())), R.n0, R.n1),
    debug(enc, mode, view, external, w, h) {
      device.queue.writeBuffer(ub, 0, new Float32Array([mode, w, h, 0]));
      const p = enc.beginRenderPass({
        colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      });
      if (external) pd ||= device.createRenderPipeline(dbgD(format));
      else pc ||= device.createRenderPipeline(dbgD('rgba8unorm'));
      p.setPipeline(external ? pd : pc);
      p.setBindGroup(0, R.d0);
      p.setBindGroup(1, R.d1);
      p.draw(3);
      p.end();
    },
  };
}
