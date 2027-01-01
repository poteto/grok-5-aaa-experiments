import { COMMON_WGSL } from '../../engine/common.js';
import { shader, uniformBuffer } from '../../engine/gpu.js';
import { ENV_WGSL } from '../volumetric/envmap.js';

export const GL_N = 128,
  GL_EXTENT = 64;

export const GL_WGSL = /* wgsl */ `
fn glUV(xz: vec2f, origin: vec2f) -> vec2f { return (xz - origin) / ${GL_EXTENT.toFixed(1)}; }
`;

export function createGroundLight(r) {
  const device = r.device;
  const mk = (label) =>
    device.createTexture({
      size: [GL_N, GL_N],
      format: 'rgba16float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      label,
    });
  const raw = mk('glRaw'),
    tmp = mk('glTmp'),
    out = mk('glOut');
  const ubo = uniformBuffer(device, 32, 'glParams');
  const mod = shader(
    device,
    COMMON_WGSL +
      ENV_WGSL +
      GL_WGSL +
      /* wgsl */ `
@group(1) @binding(0) var<uniform> G: array<vec4f, 2>;
@group(1) @binding(1) var envTex: texture_2d<f32>;
@group(1) @binding(2) var srcT: texture_2d<f32>;
@group(1) @binding(3) var dstT: texture_storage_2d<rgba16float, write>;

fn shadowAt(p: vec3f) -> f32 {
  for (var ci = 0; ci < 4; ci++) {
    let sp = frame.shadowMat[ci] * vec4f(p, 1.0);
    let uv = sp.xy * vec2f(0.5, -0.5) + 0.5;
    if (all(uv > vec2f(0.01)) && all(uv < vec2f(0.99)) && sp.z > 0.0 && sp.z < 1.0) {
      var s = 0.0;
      let tx = 1.5 / f32(textureDimensions(shadowMap).x);
      for (var k = 0; k < 4; k++) {
        let o = vec2f(f32(k & 1) - 0.5, f32(k >> 1) - 0.5) * tx * 2.0;
        s += textureSampleCompareLevel(shadowMap, shadowSmp, uv + o, ci, sp.z);
      }
      return s * 0.25;
    }
  }
  return -1.0;
}

@compute @workgroup_size(8, 8) fn gather(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= ${GL_N}u || g.y >= ${GL_N}u) { return; }
  let xz = G[0].xy + (vec2f(g.xy) + 0.5) / ${GL_N}.0 * ${GL_EXTENT.toFixed(1)};
  let env = textureSampleLevel(envTex, linearSmp, envUV(xz), 0.0);
  let p = vec3f(xz.x, env.r + 0.05, xz.y);
  var v = shadowAt(p);
  let skyVis = 1.0 - env.b;
  if (v < 0.0) { v = exp(-env.b * 3.0) * G[0].z; }
  textureStore(dstT, g.xy, vec4f(v, skyVis, env.r, 1.0));
}

fn blur(g: vec2u, dir: vec2i) {
  var acc = vec4f(0.0); var ws = 0.0;
  for (var k = -6; k <= 6; k++) {
    let q = clamp(vec2i(g) + dir * k, vec2i(0), vec2i(${GL_N - 1}));
    let w = exp(-f32(k * k) / 18.0);
    acc += textureLoad(srcT, q, 0) * w; ws += w;
  }
  textureStore(dstT, g, acc / ws);
}
@compute @workgroup_size(8, 8) fn blurX(@builtin(global_invocation_id) g: vec3u) { if (g.x < ${GL_N}u && g.y < ${GL_N}u) { blur(g.xy, vec2i(1, 0)); } }
@compute @workgroup_size(8, 8) fn blurY(@builtin(global_invocation_id) g: vec3u) { if (g.x < ${GL_N}u && g.y < ${GL_N}u) { blur(g.xy, vec2i(0, 1)); } }
`,
    'groundLight',
  );
  const C = GPUShaderStage.COMPUTE;
  const layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: C, buffer: {} },
      { binding: 1, visibility: C, texture: { sampleType: 'float' } },
      { binding: 2, visibility: C, texture: { sampleType: 'unfilterable-float' } },
      { binding: 3, visibility: C, storageTexture: { access: 'write-only', format: 'rgba16float' } },
    ],
  });
  const pl = device.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, layout] });
  const pipe = (e) => device.createComputePipeline({ layout: pl, compute: { module: mod, entryPoint: e } });
  const pG = pipe('gather'),
    pX = pipe('blurX'),
    pY = pipe('blurY');
  let bgs = null,
    envRef = null;
  const G = new Float32Array(8);
  const state = { origin: [0, 0], view: out.createView(), tex: out };
  return {
    state,
    encode(enc, f, env) {
      if (envRef !== env) {
        envRef = env;
        const b = (s, d) =>
          device.createBindGroup({
            layout,
            entries: [
              { binding: 0, resource: { buffer: ubo } },
              { binding: 1, resource: env.view },
              { binding: 2, resource: s.createView() },
              { binding: 3, resource: d.createView() },
            ],
          });
        bgs = [b(tmp, raw), b(raw, tmp), b(tmp, out)];
      }
      const cell = GL_EXTENT / GL_N;
      const cx = f.cam.position[0] + f.fwd[0] * 16,
        cz = f.cam.position[2] + f.fwd[2] * 16;
      const snap = cell * 4;
      state.origin = [Math.floor((cx - GL_EXTENT / 2) / snap) * snap, Math.floor((cz - GL_EXTENT / 2) / snap) * snap];
      G.set([state.origin[0], state.origin[1], 0.6, 0]);
      device.queue.writeBuffer(ubo, 0, G);
      const cp = enc.beginComputePass({ label: 'groundLight' });
      cp.setBindGroup(0, r.frameBG);
      const n = Math.ceil(GL_N / 8);
      cp.setPipeline(pG);
      cp.setBindGroup(1, bgs[0]);
      cp.dispatchWorkgroups(n, n);
      cp.setPipeline(pX);
      cp.setBindGroup(1, bgs[1]);
      cp.dispatchWorkgroups(n, n);
      cp.setPipeline(pY);
      cp.setBindGroup(1, bgs[2]);
      cp.dispatchWorkgroups(n, n);
      cp.end();
    },
  };
}
