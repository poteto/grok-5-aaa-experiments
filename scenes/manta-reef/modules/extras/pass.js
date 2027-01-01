import { shaderModule, FULLSCREEN_VS } from '../../engine/gpu.js';

export const FMT = 'rgba16float';
const KINDS = {
  u: { buffer: { type: 'uniform' } },
  t: { texture: { sampleType: 'float' } },
  d: { texture: { sampleType: 'depth' } },
};

export const COMMON = `
const XLW = vec3f(0.2126, 0.7152, 0.0722);
fn xLum(c: vec3f) -> f32 { return dot(c, XLW); }
fn xZ(d: f32) -> f32 { return select(1e4, frame.proj[3][2] / max(d, 1e-7), d > 0.0); }
fn xView(uv: vec2f, z: f32) -> vec3f { return vec3f((uv.x * 2.0 - 1.0) / frame.proj[0][0] * z, (1.0 - uv.y * 2.0) / frame.proj[1][1] * z, -z); }
fn xUv(p: vec3f) -> vec2f { let n = vec2f(p.x * frame.proj[0][0], p.y * frame.proj[1][1]) / max(-p.z, 1e-3); return vec2f(n.x * 0.5 + 0.5, 0.5 - n.y * 0.5); }
//
fn xOrder(p: vec2i) -> f32 {
  var B = array<f32, 16>(0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
  return (B[(p.x & 3) + (p.y & 3) * 4] + 0.5) / 16.0;
}
`;

export async function makePass(engine, label, kinds, code, blend) {
  const d = engine.device;
  const bgl = d.createBindGroupLayout({
    label,
    entries: [...kinds].map((k, binding) => ({ binding, visibility: GPUShaderStage.FRAGMENT, ...KINDS[k] })),
  });
  const mod = shaderModule(d, engine.sharedWGSL() + '\n' + FULLSCREEN_VS + COMMON + code, label);
  const target = { format: FMT };
  if (blend) target.blend = blend;
  const pipe = await d.createRenderPipelineAsync({
    label,
    layout: d.createPipelineLayout({ bindGroupLayouts: [engine.frameBGL, engine.lightBGL, bgl] }),
    vertex: { module: mod, entryPoint: 'vsFull' },
    fragment: { module: mod, entryPoint: 'fs', targets: [target] },
  });
  return {
    group: (res) =>
      d.createBindGroup({
        layout: bgl,
        entries: res.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
      }),
    run(enc, view, g, load = false) {
      const p = enc.beginRenderPass({
        label,
        colorAttachments: [{ view, loadOp: load ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
      });
      p.setPipeline(pipe);
      p.setBindGroup(0, engine.frameBG);
      p.setBindGroup(1, engine.lightBG);
      p.setBindGroup(2, g);
      p.draw(3);
      p.end();
    },
  };
}

export const makeTarget = (d, w, h, label) => {
  const tex = d.createTexture({
    label,
    size: [Math.max(1, w), Math.max(1, h)],
    format: FMT,
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
  });
  return { tex, view: tex.createView() };
};
export const makeUniform = (d, n) =>
  d.createBuffer({ size: n * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
