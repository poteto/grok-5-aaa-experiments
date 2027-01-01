import * as __gpu from '../join-fast/gpu/gpu.js';
//
import * as A from './api.js';
import { once, pixelKernel, pixelList, pixelRun, pixelPassesOn } from './preload.js';

const envPipe = (device, shader, scale = 1, cap = 4 / 6, hold = false) =>
  once(
    device,
    `envmap${scale},${cap}`,
    async () => {
      const code = /* wgsl */ `
@group(0) @binding(0) var o: texture_storage_2d<rgba16float, write>;
@group(0) @binding(1) var c: texture_cube<f32>;
@group(0) @binding(2) var s: sampler;
@compute @workgroup_size(8,8) fn m(@builtin(global_invocation_id) g: vec3u) {
  let uv = (vec2f(g.xy) + 0.5) / vec2f(128.0, 64.0); let a = (uv.x - 0.5) * 6.2831853; let b = uv.y * 3.14159265;
  let d = vec3f(sin(a) * sin(b), cos(b), -cos(a) * sin(b));
  textureStore(o, g.xy, vec4f(min(textureSampleLevel(c, s, d, 2.0).rgb, vec3f(${cap.toFixed(4)})) * ${scale.toFixed(3)}, 1));
}`;
      if (pixelPassesOn(device)) return pixelKernel(device, code, 'm', { label: 'envmap' });
      const module = await shader(code, 'envmap');
      const pipe = await device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'm' } });
      return pipe;
    },
    hold,
  );
export const precompileEnvMap = (device, shader, scale) => envPipe(device, shader, scale, 4 / 6, true);

//
//
export async function createEnvMap(device, shader, scale = 1, cap = 4 / 6, ahead = false) {
  const tex = device.createTexture({
    size: [128, 64],
    format: 'rgba16float',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  let pipe = null,
    want = null;
  const job = envPipe(device, shader, scale, cap);
  if (!ahead) pipe = await job;
  const smp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const out = tex.createView();
  const fill = (cube) => {
    if (__gpu.cubesPending()) {
      __gpu.afterCubes(() => fill(cube));
      return;
    }
    if (pipe.pixel) {
      const e = device.createCommandEncoder();
      pixelRun(e, pipe, [pixelList(device, pipe, [out, cube, smp])]);
      device.queue.submit([e.finish()]);
      return;
    }
    const g = device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [tex.createView(), cube, smp].map((resource, binding) => ({ binding, resource })),
    });
    const e = device.createCommandEncoder(),
      p = e.beginComputePass();
    p.setPipeline(pipe);
    p.setBindGroup(0, g);
    p.dispatchWorkgroups(16, 8);
    p.end();
    device.queue.submit([e.finish()]);
  };
  const ready = ahead
    ? job.then((p) => {
        pipe = p;
        if (want) fill(want);
        want = null;
      })
    : null;
  ready?.catch(() => {});
  return {
    tex,
    ready,
    fill(cube) {
      if (pipe) fill(cube);
      else want = cube;
    },
  };
}

//
export function clearRings(sky, sunDirs, limb) {
  const vis = () => Math.min(...sunDirs.map((d) => sky.sunLight(d).visibility));
  if (!sky.setRotation || vis() > 0.5) return null;
  const axis = A.norm(sky.centerDirection);
  if (Math.max(...sunDirs.map((d) => Math.acos(A.clamp(A.dot(A.norm(d), axis), -1, 1)))) - limb < 0.03) return null;
  let best = null;
  for (let k = 5; k <= 180; k += 5)
    for (const sg of [1, -1]) {
      const m = A.m4([0, 0, 0], A.qaxis(axis, (sg * k * Math.PI) / 180));
      const rows = [0, 1, 2].map((r) => [m[r], m[4 + r], m[8 + r]]);
      sky.setRotation(rows);
      const v = vis();
      if (!best || v > best.v) best = { rows, v, deg: sg * k };
      if (v > 0.9) return best;
    }
  sky.setRotation(best.rows);
  return best;
}

//
export const REACTIVE = {
  target: {
    format: 'rgba16float',
    writeMask: 4,
    blend: {
      color: { srcFactor: 'one', dstFactor: 'one', operation: 'max' },
      alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'max' },
    },
  },
  omit: ['motion'],
  attachment: (targets) => ({ view: targets.views.motion, loadOp: 'load', storeOp: 'store' }),
};

//
export function labelPasses(enc, stage) {
  const c = enc.beginComputePass.bind(enc),
    r = enc.beginRenderPass.bind(enc);
  enc.beginComputePass = (d = {}) => c(d.label ? d : { ...d, label: stage() });
  enc.beginRenderPass = (d) => r(d.label ? d : { ...d, label: stage() });
  return enc;
}
