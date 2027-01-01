import { SHARED_STRUCTS } from './gbuf.js';
import { oct, half2 } from './mesh_geom.js';
import { warn } from './lod_in_reg.js';
import { LIFT } from './lod_in_lift.js';
export const FINE = 0x80000000;
/*                                                                                                     */
export function packBay(F, U, o, P, p, A, AF, a) {
  P[p] = F[o];
  P[p + 1] = F[o + 1];
  P[p + 2] = F[o + 2];
  AF[a] = F[o + 6];
  AF[a + 1] = F[o + 7];
  AF[a + 2] = F[o + 8];
  AF[a + 3] = F[o + 9];
  A[a + 4] = oct(F[o + 3], F[o + 4], F[o + 5]);
  A[a + 5] = oct(F[o + 10], F[o + 11], F[o + 12]);
  A[a + 6] = half2(F[o + 13], F[o + 14]);
  A[a + 7] = U[o + 15];
}
const VIS =
  SHARED_STRUCTS +
  /* wgsl */ `
struct K { x: array<vec4f, 3>, y: array<vec4f, 3>, id: vec4u };
@group(0) @binding(0) var<uniform> OF: OfFrame;
@group(0) @binding(1) var<uniform> k: K;
@group(0) @binding(2) var<storage, read> pos: array<f32>;
@group(0) @binding(3) var<storage, read> attr: array<u32>;
@group(0) @binding(4) var<storage, read> idx: array<u32>;
@group(0) @binding(5) var<storage, read> tab: array<u32>;
struct O { @builtin(position) p: vec4f, @location(0) @interpolate(flat) id: vec2u };
@vertex fn lod_bay_vs(@builtin(vertex_index) i: u32) -> O {
  let v = idx[i] & 0x7fffffffu; let h = vec4f(pos[v * 3u], pos[v * 3u + 1u], pos[v * 3u + 2u], 1.0);
  let f = idx[i - i % 3u] & 0x7fffffffu;
  return O(OF.vp * vec4f(dot(k.x[0], h), dot(k.x[1], h), dot(k.x[2], h), 1.0), vec2u(k.id.x, k.id.y + tab[attr[f * 8u + 7u] & 1023u]));
}
@fragment fn lod_bay_fs(i: O) -> @location(0) vec2u { return i.id; }`;
const FIX =
  SHARED_STRUCTS +
  LIFT +
  /* wgsl */ `
struct K { x: array<vec4f, 3>, y: array<vec4f, 3>, id: vec4u, r: vec4f };
@group(0) @binding(0) var<uniform> OF: OfFrame;
@group(0) @binding(1) var<uniform> k: K;
@group(0) @binding(2) var vis: texture_2d<u32>;
@group(0) @binding(3) var zt: texture_depth_2d;
@group(0) @binding(4) var od: texture_storage_2d<r32float, read_write>;
@group(0) @binding(5) var om: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn lod_bay_fix(@builtin(global_invocation_id) g: vec3u) {
  let sz = textureDimensions(vis); if (g.x >= sz.x || g.y >= sz.y) { return; }
  let px = vec2i(g.xy); let v = textureLoad(vis, px, 0).xy;
  if (v.x != k.id.x || v.y < k.id.y || v.y >= k.id.z) {
    if (lk.on != 0u && v.y >= lk.first) { let o = textureLoad(od, px).x; let n = lifted(px, v, o); if (n != o) { textureStore(od, px, vec4f(n)); } }
    return; }
  let d = OF.fwd.w / max(textureLoad(zt, px, 0), 1e-9);
  let q = vec2f(px) + 0.5; let ndc = vec2f(q.x * OF.res.z * 2.0 - 1.0, 1.0 - q.y * OF.res.w * 2.0) - OF.jit.xy;
  let p = (OF.fwd.xyz + OF.right.xyz * ndc.x * OF.right.w + OF.up.xyz * ndc.y * OF.up.w) * d;
  let h = vec4f(p, 1.0); let pp = vec3f(dot(k.y[0], h), dot(k.y[1], h), dot(k.y[2], h)) + OF.camDelta.xyz;
  var mo = vec2f(0);
  if (OF.camDelta.w <= 0.5) { let a = OF.vpNJ * h; let b = OF.prevVp * vec4f(pp, 1.0); mo = select(clamp((b.xy / b.w - a.xy / a.w) * vec2f(0.5, -0.5), vec2f(-4.0), vec2f(4.0)), vec2f(4.0), b.w <= 0.0 || a.w <= 0.0); }
  textureStore(od, px, vec4f(lifted(px, v, d))); textureStore(om, px, vec4f(mo, k.r.x, 0.0));
}`;
let P = null,
  dev = null,
  ready = null;
export function bayPipes(device) {
  if (dev === device) return ready;
  dev = device;
  P = null;
  const a = device.createShaderModule({ label: 'lod bay vis', code: VIS }),
    b = device.createShaderModule({ label: 'lod bay fix', code: FIX });
  const mk = (cullMode) =>
    device.createRenderPipelineAsync({
      label: 'lod_bay_vs ' + cullMode,
      layout: 'auto',
      vertex: { module: a, entryPoint: 'lod_bay_vs' },
      fragment: { module: a, entryPoint: 'lod_bay_fs', targets: [{ format: 'rg32uint' }] },
      primitive: { cullMode, frontFace: 'ccw' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
    });
  return (ready = Promise.all([
    mk('back'),
    mk('none'),
    device.createComputePipelineAsync({
      label: 'lod_bay_fix',
      layout: 'auto',
      compute: { module: b, entryPoint: 'lod_bay_fix' },
    }),
  ]).then(
    ([back, none, fix]) => {
      P = { back, none, fix };
    },
    (e) => warn('bay pipeline failed', e),
  ));
}

function inv(m) {
  const [a, b, c, , d, e, f, , g, h, i] = m,
    A = e * i - f * h,
    B = f * g - d * i,
    C = d * h - e * g,
    s = 1 / (a * A + b * B + c * C || 1);
  const r = [
    A * s,
    (c * h - b * i) * s,
    (b * f - c * e) * s,
    0,
    B * s,
    (a * i - c * g) * s,
    (c * d - a * f) * s,
    0,
    C * s,
    (b * g - a * h) * s,
    (a * e - b * d) * s,
    0,
  ];
  for (let k = 0; k < 3; k++) r[k * 4 + 3] = -(r[k * 4] * m[3] + r[k * 4 + 1] * m[7] + r[k * 4 + 2] * m[11]);
  return r;
}
const mul = (x, y) => {
  const r = new Array(12);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 4; j++)
      r[i * 4 + j] = x[i * 4] * y[j] + x[i * 4 + 1] * y[4 + j] + x[i * 4 + 2] * y[8 + j] + (j === 3 ? x[i * 4 + 3] : 0);
  return r;
};
export function makeBay(device, frameBuf, scene, table, first, count, lift) {
  const U = GPUBufferUsage,
    kb = device.createBuffer({ size: 128, usage: U.UNIFORM | U.COPY_DST }),
    tb = device.createBuffer({ size: 4096, usage: U.STORAGE | U.COPY_DST });
  device.queue.writeBuffer(tb, 0, table);
  const K = new ArrayBuffer(128),
    KF = new Float32Array(K),
    KU = new Uint32Array(K);
  let calls = [],
    side = 0,
    g0 = null,
    g1 = null,
    fx = null,
    none = null;
  const B = {
    ok: () => !!P,
    set(F, o, off, inst, react, list, two) {
      calls = list;
      side = two;
      if (!list.length) return;
      const x = Array.from(F.subarray(o, o + 12)),
        y = Array.from(F.subarray(o + 12, o + 24));
      for (let k = 0; k < 3; k++) {
        x[k * 4 + 3] += off[k];
        y[k * 4 + 3] += off[k];
      }
      KF.set(x, 0);
      KF.set(mul(y, inv(x)), 12);
      KU.set([inst + 1, first, first + count, 0], 24);
      KF[28] = react;
      device.queue.writeBuffer(kb, 0, K);
    },
    clear() {
      calls = [];
    },
    draw(pass) {
      if (!calls.length || !P) return;
      const mk = (p) =>
        device.createBindGroup({
          layout: p.getBindGroupLayout(0),
          entries: [kb, scene.bs[0], scene.bs[1], scene.bs[2], tb]
            .map((b, i) => ({ binding: i ? i + 1 : 1, resource: { buffer: b } }))
            .concat({ binding: 0, resource: { buffer: frameBuf } }),
        });
      const p = side ? P.none : P.back;
      const g = side ? (g1 ||= mk(p)) : (g0 ||= mk(p));
      pass.setPipeline(p);
      pass.setBindGroup(0, g);
      for (let i = 0; i < calls.length; i += 2) pass.draw(calls[i + 1], 1, calls[i]);
    },
    fix(enc, T, vis) {
      if (!calls.length || !P || !T?.views) return;
      const lv = lift?.view();
      if (lv) lift.base(enc);
      else
        none ||= {
          k: device.createBuffer({ size: 16, usage: U.UNIFORM }),
          z: device
            .createTexture({ size: [1, 1], format: 'depth32float', usage: GPUTextureUsage.TEXTURE_BINDING })
            .createView(),
        };
      const key = lv || none.z;
      if (!fx || fx.vis !== vis || fx.key !== key)
        fx = {
          vis,
          key,
          g: device.createBindGroup({
            layout: P.fix.getBindGroupLayout(0),
            entries: [{ buffer: frameBuf }, { buffer: kb }, vis, T.views.depthZ, T.views.depth, T.views.motion]
              .map((resource, binding) => ({ binding, resource }))
              .concat([
                { binding: 8, resource: { buffer: lv ? lift.kb : none.k } },
                { binding: 9, resource: key },
              ]),
          }),
        };
      const p = enc.beginComputePass({ label: 'lod bay fix' });
      p.setPipeline(P.fix);
      p.setBindGroup(0, fx.g);
      p.dispatchWorkgroups(Math.ceil(T.width / 8), Math.ceil(T.height / 8));
      p.end();
    },
    dispose() {
      kb.destroy();
      tb.destroy();
    },
  };
  return B;
}
