import { sub } from './common.js';
import { COMMON_WGSL } from '../../engine/common.js';
import { shader } from '../../engine/gpu.js';

export const LN = [64, 40, 40];
const LAT = /* wgsl */ `
const LUT_LO = vec3f(-8.0, -1.25, -3.25);
const LUT_HI = vec3f(4.0, 2.75, 1.5);
const LUT_N = vec3f(${LN.map((v) => v + '.0').join(', ')});
`;

export function withLut(src) {
  const head = 'fn grade(cIn: vec3f, far: f32, mid: f32) -> vec3f {';
  const a = sub(src, head, 'fn grade_a(cIn: vec3f, far: f32, mid: f32) -> vec3f {');
  const i = a.indexOf('@fragment fn fsMain');
  const bake =
    a.slice(0, i) +
    LAT +
    /* wgsl */ `
@group(1) @binding(14) var lutOut: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 4, 4) fn csMain(@builtin(global_invocation_id) g: vec3u) {
  let n = vec3u(LUT_N);
  if (any(g >= n * vec3u(1u, 1u, 3u))) { return; }
  let k = g.z / n.z;
  let u = vec3f(vec3u(g.xy, g.z % n.z)) / (LUT_N - 1.0);
  let v = mix(LUT_LO, LUT_HI, u);
  textureStore(lutOut, g, vec4f(grade_a(exp2(vec3f(v.x + v.y, v.x, v.x + v.z)), select(0.0, 1.0, k == 1u), select(0.0, 1.0, k == 2u)), 1.0));
}`;
  const look =
    LAT +
    /* wgsl */ `
@group(1) @binding(13) var lutTex: texture_3d<f32>;
fn lutAt(u: vec3f, k: f32) -> vec3f {
  let t = u * (LUT_N - 1.0) + 0.5;
  return textureSampleLevel(lutTex, linearSmp, vec3f(t.xy, t.z + k * LUT_N.z) / (LUT_N * vec3f(1.0, 1.0, 3.0)), 0.0).rgb;
}
fn grade(cIn: vec3f, far: f32, mid: f32) -> vec3f {
  let l = log2(max(cIn, vec3f(1e-6)));
  let u = (vec3f(l.g, l.r - l.g, l.b - l.g) - LUT_LO) / (LUT_HI - LUT_LO);
  if (lensSubj > 0.0 || any(u < vec3f(0.0)) || any(u > vec3f(1.0))) { return grade_a(cIn, far, mid); }
  var o = vec3f(0.0);
  let w0 = 1.0 - far - mid;
  if (w0 > 0.002) { o += lutAt(u, 0.0) * w0; }
  if (far > 0.002) { o += lutAt(u, 1.0) * far; }
  if (mid > 0.002) { o += lutAt(u, 2.0) * mid; }
  return o / max(select(0.0, w0, w0 > 0.002) + select(0.0, far, far > 0.002) + select(0.0, mid, mid > 0.002), 1e-4);
}
`;
  return { final: a.slice(0, i) + look + a.slice(i), bake };
}

export function makeLut(r, bakeCode, ubo, gbo, xbo) {
  const dev = r.device;
  const tex = dev.createTexture({
    size: [LN[0], LN[1], LN[2] * 3],
    dimension: '3d',
    format: 'rgba16float',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    label: 'lens_lut',
  });
  const view = tex.createView();
  const ub = (b) => ({ binding: b, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } });
  const l1 = dev.createBindGroupLayout({
    entries: [
      ub(6),
      ub(8),
      ub(11),
      {
        binding: 14,
        visibility: GPUShaderStage.COMPUTE,
        storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' },
      },
    ],
  });
  const pipe = dev.createComputePipeline({
    label: 'lens_lut',
    layout: dev.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, l1] }),
    compute: { module: shader(dev, COMMON_WGSL + bakeCode, 'lens_lut'), entryPoint: 'csMain' },
  });
  const bg = dev.createBindGroup({
    layout: l1,
    entries: [
      [6, ubo],
      [8, gbo],
      [11, xbo],
    ]
      .map(([binding, buffer]) => ({ binding, resource: { buffer } }))
      .concat([{ binding: 14, resource: view }]),
  });
  const last = new Float32Array(128).fill(NaN),
    cur = new Float32Array(128);
  return {
    view,
    update(enc, G, U, X) {
      cur.set(G.subarray(0, 80));
      cur[29] = cur[30] = cur[40] = cur[49] = cur[56] = cur[66] = cur[28] = cur[62] = 0;
      cur[80] = Math.round(U[25] * 64);
      cur.set(X.subarray(1, 4), 81);
      cur[84] = X[20];
      cur[85] = X[21];
      let same = true;
      for (let i = 0; i < 86; i++)
        if (cur[i] !== last[i]) {
          same = false;
          break;
        }
      if (same) return;
      last.set(cur);
      const p = enc.beginComputePass();
      p.setPipeline(pipe);
      p.setBindGroup(0, r.frameBG);
      p.setBindGroup(1, bg);
      p.dispatchWorkgroups(Math.ceil(LN[0] / 4), Math.ceil(LN[1] / 4), Math.ceil((LN[2] * 3) / 4));
      p.end();
    },
  };
}
