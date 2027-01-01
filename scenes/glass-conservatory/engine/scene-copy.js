import { shader, tex, FULLSCREEN_VS } from './gpu.js';

const HDR = 'rgba16float';
const MIPS = 4;

const COPY = (ms) => /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dtex: ${ms ? 'texture_depth_multisampled_2d' : 'texture_depth_2d'};
@group(0) @binding(2) var<uniform> P: vec4f;
struct O { @location(0) c: vec4f, @location(1) d: vec4f };
@fragment fn fs(i: FSOut) -> O {
  let c = vec2i(i.pos.xy);
  ${ms ? `var d = 0.0; for (var s = 0; s < ${ms}; s++) { d = max(d, textureLoad(dtex, c, s)); }` : `let d = textureLoad(dtex, c, 0);`}
  var o: O;
  o.c = vec4f(min(textureLoad(src, c, 0).rgb, vec3f(30000.0)), 1.0);
  let vd = select(min(P.x / max(d, 1e-9), 2000.0), 2000.0, d <= 1e-9);
  let hi = floor(vd);
  o.d = vec4f(hi, vd - hi, d, select(1.0, 0.0, d <= 1e-9));
  return o;
}`;

const DOWN = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let ts = 1.0 / vec2f(textureDimensions(src));
  var c = textureSampleLevel(src, samp, i.uv, 0.0).rgb * 0.5;
  c += textureSampleLevel(src, samp, i.uv + ts * vec2f(-1.0, -1.0), 0.0).rgb * 0.125;
  c += textureSampleLevel(src, samp, i.uv + ts * vec2f(1.0, -1.0), 0.0).rgb * 0.125;
  c += textureSampleLevel(src, samp, i.uv + ts * vec2f(-1.0, 1.0), 0.0).rgb * 0.125;
  c += textureSampleLevel(src, samp, i.uv + ts * vec2f(1.0, 1.0), 0.0).rgb * 0.125;
  return vec4f(c, 1.0);
}`;

export class SceneCopy {
  constructor(r) {
    this.r = r;
    const d = r.device;
    this.d = d;
    const ms = r.samples > 1 ? r.samples : 0;
    const mod = shader(d, FULLSCREEN_VS + COPY(ms), 'sceneCopy');
    this.copyPipe = d.createRenderPipeline({
      layout: 'auto',
      vertex: { module: mod, entryPoint: 'vsFull' },
      fragment: { module: mod, entryPoint: 'fs', targets: [{ format: HDR }, { format: HDR }] },
      primitive: { topology: 'triangle-list' },
    });
    const dm = shader(d, FULLSCREEN_VS + DOWN, 'sceneCopyDown');
    this.downPipe = d.createRenderPipeline({
      layout: 'auto',
      vertex: { module: dm, entryPoint: 'vsFull' },
      fragment: { module: dm, entryPoint: 'fs', targets: [{ format: HDR }] },
      primitive: { topology: 'triangle-list' },
    });
    this.pbuf = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.near = 0.05;
    d.queue.writeBuffer(this.pbuf, 0, new Float32Array([this.near, 0, 0, 0]));
    this.dummy = tex(d, 1, 1, HDR, GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST);
  }
  resize(w, h) {
    const d = this.d,
      r = this.r;
    this.colorTex?.destroy();
    this.depthTex?.destroy();
    const U = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    const mips = Math.min(MIPS, Math.floor(Math.log2(Math.max(w, h))) + 1);
    this.colorTex = tex(d, w, h, HDR, U, { mips, label: 'sceneCopyColor' });
    this.depthTex = tex(d, w, h, HDR, U, { label: 'sceneCopyDepth' });
    this.mipViews = Array.from({ length: mips }, (_, m) =>
      this.colorTex.createView({ baseMipLevel: m, mipLevelCount: 1 }),
    );
    this.depthView = this.depthTex.createView();
    this.copyBG = d.createBindGroup({
      layout: this.copyPipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: r.hdrTex.createView() },
        { binding: 1, resource: r.depthMS.createView() },
        { binding: 2, resource: { buffer: this.pbuf } },
      ],
    });
    this.downBGs = this.mipViews.slice(1).map((_, k) =>
      d.createBindGroup({
        layout: this.downPipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: this.mipViews[k] },
          { binding: 1, resource: r.linSamp },
        ],
      }),
    );
    this.colorView = this.colorTex.createView();
  }
  setSource(t) {
    this.copyBG = this.d.createBindGroup({
      layout: this.copyPipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: t.createView() },
        { binding: 1, resource: this.r.depthMS.createView() },
        { binding: 2, resource: { buffer: this.pbuf } },
      ],
    });
  }
  bindGroup(mbuf) {
    return this.d.createBindGroup({
      layout: this.r.matLayout,
      entries: [
        { binding: 0, resource: { buffer: mbuf } },
        { binding: 1, resource: this.colorView || this.dummy.createView() },
        { binding: 2, resource: this.depthView || this.dummy.createView() },
      ],
    });
  }
  run(enc) {
    const near = this.r.frameData[16 + 14];
    if (near !== this.near && near > 0) {
      this.near = near;
      this.d.queue.writeBuffer(this.pbuf, 0, new Float32Array([near, 0, 0, 0]));
    }
    let p = enc.beginRenderPass({
      colorAttachments: [
        { view: this.mipViews[0], loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] },
        { view: this.depthView, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] },
      ],
    });
    p.setPipeline(this.copyPipe);
    p.setBindGroup(0, this.copyBG);
    p.draw(3);
    p.end();
    for (let k = 0; k < this.downBGs.length; k++) {
      p = enc.beginRenderPass({
        colorAttachments: [{ view: this.mipViews[k + 1], loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      });
      p.setPipeline(this.downPipe);
      p.setBindGroup(0, this.downBGs[k]);
      p.draw(3);
      p.end();
    }
  }
}
