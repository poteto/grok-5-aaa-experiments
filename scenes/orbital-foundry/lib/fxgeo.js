//
import { SHARED_STRUCTS, GPACK } from './gbuf.js';
import { mergeComposites } from './fxmerge.js';
import { once } from './preload.js';

//
//   struct FxV { @builtin(position) clip: vec4f, ... }      clip = OF.vp * vec4f(pos, 1)
//   @vertex fn fx_vs(...) -> FxV
//   fn fx_surface(v: FxV) -> FxSurf                        may call discard. With { writeDepth: true } depth comes from s.pos.
const HEAD =
  'diagnostic(off, derivative_uniformity);\n' +
  SHARED_STRUCTS +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> OF: OfFrame;
struct FxSurf { n: vec3f, rough: f32, albedo: vec3f, metal: f32, emit: vec3f, reactive: f32, pos: vec3f /*camera-relative*/, kelvin: f32, prevPos: vec3f /*relative to the previous camera*/ }
`;
const TAIL = /* wgsl */ `
struct FxoO { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f, @location(3) d: vec4f }
@fragment fn fxo_fs(v: FxV) -> FxoO {
  let s = fx_surface(v); let a = OF.vpNJ * vec4f(s.pos, 1); let b = OF.prevVp * vec4f(s.prevPos, 1);
  var mv = vec2f(0); if (OF.camDelta.w < 0.5 && a.w > 0.0 && b.w > 0.0) { mv = clamp((b.xy / b.w - a.xy / a.w) * vec2f(0.5, -0.5), vec2f(-4), vec2f(4)); }
  return FxoO(vec4f(normalize(s.n), max(dot(s.pos, OF.fwd.xyz), 1e-3)), vec4f(sqrt(saturate(s.albedo)), s.metal), vec4f(min(s.emit, vec3f(16000)), s.rough), vec4f(mv, s.reactive, s.kelvin)); }`;
const UN =
  SHARED_STRUCTS +
  GPACK +
  /* wgsl */ `
@group(0) @binding(0) var ia: texture_2d<f32>; @group(0) @binding(1) var ib: texture_2d<f32>; @group(0) @binding(2) var ic: texture_2d<f32>; @group(0) @binding(3) var id: texture_2d<f32>;
@group(0) @binding(4) var oN: texture_storage_2d<rgba16float, write>; @group(0) @binding(5) var oB: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(6) var oC: texture_storage_2d<rgba16float, write>; @group(0) @binding(7) var oD: texture_storage_2d<r32float, write>;
@group(0) @binding(8) var oE: texture_storage_2d<r32uint, write>; @group(0) @binding(9) var oM: texture_storage_2d<rgba16float, write>;
@group(0) @binding(10) var oL: texture_storage_2d<rgba8unorm, write>; @group(0) @binding(11) var oS: texture_storage_2d<rgba32uint, write>;
fn live(g: vec2u) -> bool { return all(g < textureDimensions(ia)) && textureLoad(ia, g, 0).w > 0.0; }
@compute @workgroup_size(8,8) fn u1(@builtin(global_invocation_id) g: vec3u) { if (!live(g.xy)) { return; } let a = textureLoad(ia, g.xy, 0); let c = textureLoad(ic, g.xy, 0);
  textureStore(oN, g.xy, vec4f(a.xyz, c.w)); textureStore(oB, g.xy, textureLoad(ib, g.xy, 0)); textureStore(oC, g.xy, vec4f(c.xyz, 1)); textureStore(oD, g.xy, vec4f(a.w)); }
@compute @workgroup_size(8,8) fn u2(@builtin(global_invocation_id) g: vec3u) { if (!live(g.xy)) { return; } let d = textureLoad(id, g.xy, 0);
  textureStore(oE, g.xy, vec4u(gp_id(35u, 0.0, 0u))); textureStore(oM, g.xy, vec4f(d.xyz, 0)); textureStore(oL, g.xy, vec4f(0, 0, 0.1, 0)); textureStore(oS, g.xy, gp_source(0u, vec3f(1, 0, 0), 0.04, d.w, 0u)); }
`;
const U1 = UN.replace(/@group\(0\) @binding\((8|9|10|11)\)[^\n]*/g, '').replace(/@compute[^\n]*fn u2[\s\S]*/, '');
const U2 = UN.replace(/@group\(0\) @binding\((4|6)\)[^\n]*/g, '').replace(/@compute[\s\S]*?(?=@compute)/, '');

const ZTAIL = TAIL.replace('d: vec4f }', 'd: vec4f, @builtin(frag_depth) z: f32 }').replace(
  's.kelvin)); }',
  's.kelvin), OF.fwd.w / max(dot(s.pos, OF.fwd.xyz), 1e-3)); }',
);

const merged = (device, shared, o, hold) => {
  const c = COMPOSITE(o);
  return once(
    device,
    'fxmerge' + c.join(''),
    () => mergeComposites(device, shared, SHARED_STRUCTS + GPACK, c, [U1, U2]),
    hold,
  );
};
/*                                                                                 */
export const precompileFxGeometry = (device, shared, config) =>
  merged(
    device,
    shared,
    { motion: true, kelvinFromAlpha: true, reactive: +(config?.fxConfig?.reactive ?? 0).toFixed(2) },
    true,
  );
export async function createFxGeometry(device, shader, shared, toZ, share = null) {
  let both = share
    ? merged(device, shared, {
        motion: true,
        kelvinFromAlpha: true,
        reactive: +(share.fxConfig?.reactive ?? 0).toFixed(2),
      })
    : null;
  const bothKey =
    share &&
    COMPOSITE({ motion: true, kelvinFromAlpha: true, reactive: +(share.fxConfig?.reactive ?? 0).toFixed(2) }).join('');
  const side = async (s, make) => {
    const m = both && (await both);
    return m
      ? m[s].map((k) => ({ real: k.pipe, bind: k.bind }))
      : (await make()).map((p) => ({
          real: p,
          bind: (l) =>
            device.createBindGroup({
              layout: p.getBindGroupLayout(0),
              entries: l.map(([binding, resource]) => ({ binding, resource })),
            }),
        }));
  };
  //
  let stale = null;
  const settleZ = (f) => {
    if (stale === f && stale) {
      toZ(f.encoder);
      stale = null;
    }
  };
  const L0 = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: 3, buffer: {} }] });
  const g0 = device.createBindGroup({ layout: L0, entries: [{ binding: 0, resource: { buffer: shared.frameBuf } }] });
  let S = null,
    P = null,
    setup = null;
  const fm = ['rgba16float', 'rgba8unorm', 'rgba16float', 'rgba16float'];
  const api = {
    //
    //
    //
    //
    async layer(o = {}) {
      const [c1, c2] = COMPOSITE(o);
      const own2 = () =>
        Promise.all(
          [c1, c2].map(async (c) =>
            device.createComputePipelineAsync({
              layout: 'auto',
              compute: { module: await shader(c, 'fxlayer'), entryPoint: 'main' },
            }),
          ),
        );
      const P2 =
        both && c1 + c2 === bothKey
          ? await side('A', own2)
          : (await own2()).map((p) => ({
              real: p,
              bind: (l) =>
                device.createBindGroup({
                  layout: p.getBindGroupLayout(0),
                  entries: l.map(([binding, resource]) => ({ binding, resource })),
                }),
            }));
      let key = [];
      return {
        copy(f, L) {
          const T = f.targets,
            W = T.views,
            k = [T, L.emission, L.normal, L.albedo, L.depth, o.motion ? L.motion : null];
          if (k.some((x, i) => x !== key[i])) {
            key = k;
            const v = k
              .slice(1)
              .map(
                (x) =>
                  x && (x.createView ? x.createView({ dimension: '2d', mipLevelCount: 1, arrayLayerCount: 1 }) : x),
              );
            const mk = (p, l) => p.bind(l);
            const com = [
              [0, { buffer: shared.frameBuf }],
              [2, W.depthZ],
              [3, v[3]],
              [4, v[0]],
            ];
            key.g = [
              mk(P2[0], [...com, [5, v[1]], [6, v[2]], [8, W.normal], [9, W.albedo], [10, W.emission], [11, W.depth]]),
              mk(P2[1], [
                ...com,
                ...(o.motion ? [[7, v[4]]] : []),
                [8, W.id],
                [9, W.motion],
                [10, W.lobes],
                [11, W.source],
              ]),
            ];
          }
          settleZ(f);
          const cp = f.encoder.beginComputePass();
          P2.forEach((p, i) => {
            if (!key.g[i]) return;
            cp.setPipeline(p.real);
            cp.setBindGroup(0, key.g[i]);
            cp.dispatchWorkgroups(Math.ceil(T.width / 8), Math.ceil(T.height / 8));
          });
          cp.end();
          stale = f;
        },
      };
    },
    async create({
      code,
      layouts = [],
      buffers = [],
      cullMode = 'none',
      topology = 'triangle-list',
      writeDepth = false,
      late = null,
    }) {
      const tail = writeDepth ? ZTAIL : TAIL;
      //
      setup ||= side('B', () =>
        Promise.all([shader(U1, 'fxu1'), shader(U2, 'fxu2')]).then(([a, b]) =>
          Promise.all(
            [
              [a, 'u1'],
              [b, 'u2'],
            ].map(([module, entryPoint]) =>
              device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint } }),
            ),
          ),
        ),
      );
      setup.catch(() => {});
      const m = await shader(HEAD + code + tail, 'fxgeo');
      const job = device.createRenderPipelineAsync({
        layout: device.createPipelineLayout({ bindGroupLayouts: [L0, ...layouts] }),
        vertex: { module: m, entryPoint: 'fx_vs', buffers },
        fragment: { module: m, entryPoint: 'fxo_fs', targets: fm.map((format) => ({ format })) },
        primitive: { topology, cullMode },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
      });
      let pipe;
      //
      const done = Promise.all([job, setup]).then(([x, y]) => {
        pipe = x;
        P = y;
      });
      if (late) {
        done.catch(() => {});
        late.push(done);
      } else await done;
      return {
        draw(f, fn) {
          const T = f.targets;
          if (!S || S.T !== T) {
            S?.tex.forEach((t) => t.destroy());
            const tex = fm.map((format) =>
                device.createTexture({
                  size: [T.width, T.height],
                  format,
                  usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
                }),
              ),
              v = tex.map((t) => t.createView());
            const mk = (p, l) => p.bind(l);
            const W = T.views;
            S = {
              T,
              tex,
              v,
              g: [
                mk(P[0], [
                  [0, v[0]],
                  [1, v[1]],
                  [2, v[2]],
                  [4, W.normal],
                  [5, W.albedo],
                  [6, W.emission],
                  [7, W.depth],
                ]),
                mk(P[1], [
                  [0, v[0]],
                  [3, v[3]],
                  [8, W.id],
                  [9, W.motion],
                  [10, W.lobes],
                  [11, W.source],
                ]),
              ],
            };
          }
          settleZ(f);
          const rp = f.encoder.beginRenderPass({
            colorAttachments: S.v.map((view) => ({
              view,
              loadOp: 'clear',
              storeOp: 'store',
              clearValue: [0, 0, 0, 0],
            })),
            depthStencilAttachment: { view: T.views.depthZ, depthLoadOp: 'load', depthStoreOp: 'store' },
          });
          rp.setPipeline(pipe);
          rp.setBindGroup(0, g0);
          fn(rp);
          rp.end();
          const cp = f.encoder.beginComputePass();
          P.forEach((p, i) => {
            if (!S.g[i]) return;
            cp.setPipeline(p.real);
            cp.setBindGroup(0, S.g[i]);
            cp.dispatchWorkgroups(Math.ceil(T.width / 8), Math.ceil(T.height / 8));
          });
          cp.end();
        },
      };
    },
  };
  return api;
}

const COMPOSITE = (o) => {
  const z = o.depthMode !== 'view';
  const head = (decl, body) =>
    SHARED_STRUCTS +
    GPACK +
    /* wgsl */ `
@group(0) @binding(0) var<uniform> OF: OfFrame;
@group(0) @binding(2) var gZ: texture_depth_2d; @group(0) @binding(3) var lD: ${z ? 'texture_depth_2d' : 'texture_2d<f32>'}; @group(0) @binding(4) var lE: texture_2d<f32>;
${decl}
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let q = g.xy; if (any(q >= textureDimensions(gZ)) || any(q >= textureDimensions(lD))) { return; }
  ${z ? 'let zd = textureLoad(lD, q, 0); if (zd <= 0.0) { return; } let d = OF.fwd.w / zd;' : 'let d = textureLoad(lD, q, 0).x; if (d <= 0.0 || d > 1e8) { return; } let zd = OF.fwd.w / d;'}
  if (zd <= textureLoad(gZ, q, 0)) { return; }
  let e = textureLoad(lE, q, 0);
  ${body}
}`;
  const C = (b, n, f) => `@group(0) @binding(${b}) var ${n}: texture_storage_2d<${f}, write>;\n`;
  return [
    head(
      '@group(0) @binding(5) var lN: texture_2d<f32>; @group(0) @binding(6) var lA: texture_2d<f32>;\n' +
        C(8, 'oN', 'rgba16float') +
        C(9, 'oB', 'rgba8unorm') +
        C(10, 'oC', 'rgba16float') +
        C(11, 'oD', 'r32float'),
      /* wgsl */ `
  let n = textureLoad(lN, q, 0); let a = textureLoad(lA, q, 0);
  textureStore(oN, q, vec4f(normalize(n.xyz + vec3f(0, 1e-9, 0)), n.w)); textureStore(oB, q, vec4f(${o.encodedAlbedo ? 'a.rgb' : 'sqrt(saturate(a.rgb))'}, a.a));
  textureStore(oC, q, vec4f(min(e.rgb, vec3f(16000)), 1)); textureStore(oD, q, vec4f(max(d, 1e-3)));`,
    ),
    head(
      (o.motion ? '@group(0) @binding(7) var lM: texture_2d<f32>;\n' : '') +
        C(8, 'oE', 'r32uint') +
        C(9, 'oM', 'rgba16float') +
        C(10, 'oL', 'rgba8unorm') +
        C(11, 'oS', 'rgba32uint'),
      /* wgsl */ `
  var mv = vec2f(0); var re = ${(+o.reactive || 0).toFixed(4)};
  ${
    o.motion
      ? 'let lm = textureLoad(lM, q, 0); re = max(re, lm.z); if (OF.camDelta.w < 0.5) { mv = lm.xy; }'
      : /* wgsl */ `if (OF.camDelta.w < 0.5) {
    let ndc = vec2f((f32(q.x) + 0.5) * OF.res.z * 2.0 - 1.0, 1.0 - (f32(q.y) + 0.5) * OF.res.w * 2.0) - OF.jit.xy;
    let p = (OF.fwd.xyz + OF.right.xyz * ndc.x * OF.right.w + OF.up.xyz * ndc.y * OF.up.w) * d;
    let a = OF.vpNJ * vec4f(p, 1); let b = OF.prevVp * vec4f(p + OF.camDelta.xyz, 1);
    if (a.w > 0.0 && b.w > 0.0) { mv = clamp((b.xy / b.w - a.xy / a.w) * vec2f(0.5, -0.5), vec2f(-4), vec2f(4)); } }`
  }
  let K: f32 = e.a * 0.0 + ${o.kelvinFromAlpha ? 'e.a' : (+o.kelvin || 0).toFixed(2)};
  textureStore(oE, q, vec4u(gp_id(35u, 0.0, 0u))); textureStore(oM, q, vec4f(mv, re, 0)); textureStore(oL, q, vec4f(0, 0, 0.1, 0)); textureStore(oS, q, gp_source(0u, vec3f(1, 0, 0), 0.04, K, 0u));`,
    ),
  ];
};
