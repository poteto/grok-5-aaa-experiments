import { shaderModule } from '../../engine/gpu.js';
import * as M from '../../engine/math.js';

export const CAST_N = 256,
  CAST_SPAN = 12.8;
export const CAST_SIG = [0.06, 0.2, 0.6, 1.6];
export const CAST_STEPS = 16,
  CAST_MAXH = 14;
const VN = 128,
  VZ = 12,
  VH = 13;

export const CAST_DEFAULTS = { on: true, spread: 0.02, scatter: 1.0, depth: 0.9, ambient: 0.7, soft: 0.6, gain: 1.1 };

const LOBES = [
  [0.4563, 0.9883],
  [0.5415, 0.8775],
  [0.0022, -0.5801],
];
const chi = (l) => LOBES.reduce((s, [w, g]) => s + w * g ** l, 0);

function encircled(tau, angles, lmax) {
  const T = Math.exp(-tau),
    out = angles.map((a) => T + ((1 - T) * (1 - Math.cos(a))) / 2);
  const c = angles.map(Math.cos),
    p0 = c.map(() => 1),
    p1 = c.slice();
  for (let l = 1; l < lmax; l++) {
    const S = T * Math.expm1(tau * chi(l));
    if (S < 1e-9 && l > 10) break;
    for (let i = 0; i < c.length; i++) {
      const p2 = ((2 * l + 1) * c[i] * p1[i] - l * p0[i]) / (l + 1);
      out[i] += 0.5 * S * (p0[i] - p2);
      p0[i] = p1[i];
      p1[i] = p2;
    }
  }
  return out;
}

function fit(target, radii) {
  const K = CAST_SIG.length,
    G = radii.map((r) => CAST_SIG.map((s) => 1 - Math.exp(-0.5 * (r / s) ** 2)));
  let w = new Array(K).fill(1 / K);
  for (let it = 0; it < 150; it++) {
    const num = new Array(K).fill(0),
      den = new Array(K).fill(0);
    G.forEach((g, i) => {
      let y = 0;
      for (let k = 0; k < K; k++) y += g[k] * w[k];
      for (let k = 0; k < K; k++) {
        num[k] += g[k] * target[i] + 4 * (1 - g[k]) * (1 - target[i]);
        den[k] += g[k] * y + 4 * (1 - g[k]) * (1 - y);
      }
    });
    w = w.map((v, k) => (v * num[k]) / Math.max(den[k], 1e-12));
    const t = w.reduce((a, b) => a + b);
    w = w.map((v) => v / t);
  }
  return w;
}

const sliceH = (k) => VH * (k / (VZ - 1)) ** 2;
export function castSlices(K, o) {
  const at = (T, h) => {
    const x = Math.min(Math.max((h / CAST_MAXH) * CAST_STEPS - 0.5, 0), CAST_STEPS - 1.001),
      i = Math.floor(x),
      f = x - i;
    return [0, 1, 2, 3].map((c) => T[i * 4 + c] * (1 - f) + T[i * 4 + 4 + c] * f);
  };
  const out = [];
  for (let k = 0; k < VZ; k++) {
    const h = sliceH(k),
      b = at(K.beam, h),
      w = at(K.wide, h);
    const t = Math.min(Math.max((h - 0.9) / 0.9, 0), 1);
    out.push(
      ...b,
      ...b.map((v, c) => v * (1 - o.soft) + w[c] * o.soft),
      t * t * (3 - 2 * t),
      o.gain,
      o.depth,
      o.ambient,
    );
  }
  return new Float32Array(out);
}
export function castKernels(b, o = CAST_DEFAULTS) {
  const beam = new Float32Array(CAST_STEPS * 4),
    wide = new Float32Array(CAST_STEPS * 4);
  const R = Array.from({ length: 14 }, (_, i) => 0.03 * 1.42 ** i);
  for (let i = 0; i < CAST_STEPS; i++) {
    const h = ((i + 0.5) / CAST_STEPS) * CAST_MAXH,
      tau = b * o.scatter * h;
    const cut = (10 * Math.PI) / 180,
      cut2 = (40 * Math.PI) / 180;
    const ang = R.map((r) => Math.min(Math.atan(r / h), 1.5));
    const F = encircled(tau, [...ang, cut, cut2], 1500);
    const inB = F[R.length],
      inW = F[R.length + 1] - inB;
    const s0 = Math.max(o.spread * h, 1e-3);
    const tb = R.map((r, j) => Math.min(Math.min(F[j], inB) / inB, 1 - Math.exp(-0.5 * (r / s0) ** 2)));
    const tw = R.map((r, j) => Math.min(Math.max(F[j] - inB, 0) / Math.max(inW, 1e-9), 1));
    beam.set(fit(tb, R), i * 4);
    wide.set(fit(tw, R), i * 4);
  }
  return { beam, wide };
}

const STAGES = CAST_SIG.map((s, k) => (Math.sqrt(s * s - (k ? CAST_SIG[k - 1] ** 2 : 0)) * CAST_N) / CAST_SPAN);
const ROWS = (col) => `
const N = ${CAST_N};
${
  col
    ? `@group(0) @binding(0) var<storage, read> src: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> dst: array<vec4f>;
`
    : `@group(0) @binding(0) var sm: texture_depth_2d;
@group(0) @binding(1) var<storage, read_write> dst: array<vec4f>;
`
}var<workgroup> A: array<vec4f, ${CAST_N}>;
var<workgroup> B: array<vec4f, ${CAST_N}>;
${STAGES.map((sg, k) => {
  const st = Math.max(1, sg / 3),
    n = Math.ceil((2.5 * sg) / st);
  let W = 0;
  const ws = [];
  for (let j = -n; j <= n; j++) {
    const o = Math.round(j * st);
    const w = Math.exp(-0.5 * (o / sg) ** 2);
    ws.push([o, w]);
    W += w;
  }
  const ch = 'xyzw'[k];
  return `fn s${k}(i: i32, fromA: bool) -> f32 { var s = 0.0;\n${ws.map(([o, w]) => `{ let j = clamp(i + ${o}, 0, N - 1); s += ${(w / W).toFixed(5)} * select(B[j].${ch}, A[j].${ch}, fromA); }`).join('\n')}\nreturn s; }`;
}).join('\n')}
@compute @workgroup_size(${CAST_N})
fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) li: u32) {
  let i = i32(li); let r = i32(g.x);
  ${
    col
      ? 'A[i] = src[i * N + r];'
      : `var c = 0.0;
  for (var k = 0; k < 4; k++) { c += select(0.0, 0.25, textureLoad(sm, vec2i(i, r) * 2 + vec2i(k & 1, k >> 1), 0) < 1.0); }
  A[i] = vec4f(c);`
  }
  workgroupBarrier();
  let a = s0(i, true); B[i] = vec4f(a); workgroupBarrier();
  let b = s1(i, false); A[i] = vec4f(b); workgroupBarrier();
  let c2 = s2(i, true); B[i] = vec4f(c2); workgroupBarrier();
  let o = vec4f(a, b, c2, s3(i, false));
  ${col ? 'let e2 = max(abs(f32(r) + 0.5 - f32(N / 2)), abs(f32(i) + 0.5 - f32(N / 2))) / f32(N); dst[i * N + r] = o * (1.0 - smoothstep(0.42, 0.49, e2));' : 'dst[r * N + i] = o;'}
}`;

const RESOLVE = `
struct K { beam: vec4f, fill: vec4f, k: vec4f }; //
@group(0) @binding(0) var<storage, read> src: array<vec4f>;
@group(0) @binding(1) var<uniform> slices: array<K, ${VZ}>;
@group(0) @binding(2) var dst: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = i32(id.y * 2u) * ${CAST_N} + i32(id.x * 2u);
  let m = 0.25 * (src[i] + src[i + 1] + src[i + ${CAST_N}] + src[i + ${CAST_N + 1}]);
  let S = slices[id.z];
  let b = min(dot(m, S.beam) * S.k.y, 1.0) * S.k.x;
  let f = min(dot(m, S.fill) * S.k.y, 1.0) * S.k.x;
  //
  let x = b * S.k.z;
  textureStore(dst, vec3i(id), vec4f(x, min(f * S.k.w, 1.0), max(b, f), min(x / (1.0 - x), 16.0)));
}`;

export const CAST_WGSL = `
//
fn castShade(p: vec3f) -> vec4f {
  let q = (LU.castM * vec4f(p, 1.0)).xyz;
  return textureSampleLevel(luCast, wSampClamp, vec3f(q.xy, sqrt(saturate(q.z)) * ${((VZ - 1) / VZ).toFixed(6)} + ${(0.5 / VZ).toFixed(6)}), 0.0);
}
`;

export function createCastShadow(engine) {
  const d = engine.device,
    D = CAST_N * 2,
    ZR = 16;
  const depth = d.createTexture({
    size: [D, D],
    format: 'depth32float',
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    label: 'water.castDepth',
  });
  const dv = depth.createView();
  const vol = d.createTexture({
    size: [VN, VN, VZ],
    dimension: '3d',
    format: 'rgba16float',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    label: 'water.castVol',
  });
  const tv = vol.createView();
  const [tmp, cov] = [0, 1].map(() => d.createBuffer({ size: CAST_N * CAST_N * 16, usage: GPUBufferUsage.STORAGE }));
  const kub = d.createBuffer({ size: VZ * 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const vub = d.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
    vd = new Float32Array(20);
  const vbg = d.createBindGroup({ layout: engine.shadowViewBGL, entries: [{ binding: 0, resource: { buffer: vub } }] });
  const RO = { buffer: { type: 'read-only-storage' } },
    RW = { buffer: { type: 'storage' } };
  const mk = (code, e, r, n) => {
    const bgl = d.createBindGroupLayout({
      entries: e.map((x, binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, ...x })),
    });
    return {
      n,
      p: d.createComputePipeline({
        label: 'water.castBlur',
        layout: d.createPipelineLayout({ bindGroupLayouts: [bgl] }),
        compute: { module: shaderModule(d, code, 'water.castBlur'), entryPoint: 'main' },
      }),
      g: d.createBindGroup({ layout: bgl, entries: r.map((resource, binding) => ({ binding, resource })) }),
    };
  };
  const passes = [
    mk(ROWS(false), [{ texture: { sampleType: 'depth' } }, RW], [dv, { buffer: tmp }], [CAST_N, 1, 1]),
    mk(ROWS(true), [RO, RW], [{ buffer: tmp }, { buffer: cov }], [CAST_N, 1, 1]),
    mk(
      RESOLVE,
      [RO, { buffer: {} }, { storageTexture: { format: 'rgba16float', viewDimension: '3d' } }],
      [{ buffer: cov }, { buffer: kub }, tv],
      [VN / 8, VN / 8, VZ],
    ),
  ];
  let mod = null,
    draw = null,
    wrap = null,
    mat = null,
    pending = false;
  const L = engine.sunDirWater();
  const view = M.lookAt(M.scale(L, 200), [0, 0, 0], Math.abs(L[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0]);
  const ax = [view[0], view[4], view[8]],
    ay = [view[1], view[5], view[9]];
  return {
    view: tv,
    setSlices(a) {
      d.queue.writeBuffer(kub, 0, a);
    },
    prepare(state, on, out) {
      if (!mod) {
        mod = engine.modules.find((m) => m.name === 'manta' && m.drawShadow) || null;
        if (mod) {
          draw = mod.drawShadow;
          wrap = (p, c, s) => {
            if (!pending) draw.call(mod, p, c, s);
          };
          mod.drawShadow = wrap;
        }
      }
      const c = state.manta?.position;
      pending = !!(on && mod?.drawShadow && c);
      if (!pending) {
        out.fill(0);
        return;
      }
      const v = M.transformPoint(view, c),
        R = CAST_SPAN / 2;
      mat = M.mul(M.ortho(v[0] - R, v[0] + R, v[1] - R, v[1] + R, -v[2] - ZR / 2, -v[2] + ZR / 2), view);
      vd.set(mat);
      vd[16] = 0;
      vd[17] = CAST_SPAN / D;
      vd[18] = engine.time;
      vd[19] = (engine.time / engine.duration) % 1;
      d.queue.writeBuffer(vub, 0, vd);
      for (let i = 0; i < 3; i++) out.set([ax[i] / CAST_SPAN, -ay[i] / CAST_SPAN, -L[i] / VH, 0], i * 4);
      out.set([0.5 - v[0] / CAST_SPAN, 0.5 + v[1] / CAST_SPAN, M.dot(L, c) / VH, 1], 12);
    },
    run(enc, state) {
      if (!pending) return;
      const sv = engine.shadowMats[0];
      engine.shadowMats[0] = { mat, texel: CAST_SPAN / D, depthRange: ZR };
      const p = enc.beginRenderPass({
        label: 'water.cast',
        colorAttachments: [],
        depthStencilAttachment: { view: dv, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      p.setBindGroup(0, vbg);
      draw.call(mod, p, 0, state);
      p.end();
      engine.shadowMats[0] = sv;
      const c = enc.beginComputePass();
      for (const s of passes) {
        c.setPipeline(s.p);
        c.setBindGroup(0, s.g);
        c.dispatchWorkgroups(...s.n);
      }
      c.end();
    },
    dispose() {
      if (mod && mod.drawShadow === wrap) mod.drawShadow = draw;
      for (const x of [depth, vol, tmp, cov, kub, vub]) x.destroy();
    },
  };
}
