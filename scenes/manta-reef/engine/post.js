import { shaderModule, uniformBuffer, FULLSCREEN_VS } from './gpu.js';

const POST_WGSL = `
struct Post { a: vec4f, b: vec4f, c: vec4f, d: vec4f };
//
//
//
//
@group(0) @binding(0) var<uniform> post: Post;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var bloomTex: texture_2d<f32>;
${FULLSCREEN_VS}

//
fn rrtOdt(v: vec3f) -> vec3f {
  let a = v * (v + 0.0245786) - 0.000090537;
  let b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
fn tonemapACES(c: vec3f) -> vec3f {
  let inM = mat3x3f(vec3f(0.59719, 0.07600, 0.02840), vec3f(0.35458, 0.90834, 0.13383), vec3f(0.04823, 0.01566, 0.83777));
  let outM = mat3x3f(vec3f(1.60475, -0.10208, -0.00327), vec3f(-0.53108, 1.10813, -0.07276), vec3f(-0.07367, -0.00605, 1.07602));
  return clamp(outM * rrtOdt(inM * c), vec3f(0.0), vec3f(1.0));
}
fn toSrgb(c: vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
fn hash(p: vec2f) -> f32 { var p3 = fract(vec3f(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

@fragment fn fsFinal(i: FSOut) -> @location(0) vec4f {
  var c = textureSampleLevel(src, samp, i.uv, 0.0).rgb;
  let b = textureSampleLevel(bloomTex, samp, i.uv, 0.0).rgb;
  c = mix(c, b * post.d.w, post.a.y);
  c *= post.a.x * post.b.rgb;
  //
  let q = i.uv - 0.5;
  let r2 = dot(q, q) * 2.0;
  c *= mix(1.0, 1.0 / pow(1.0 + r2, 2.0), post.a.z);
  c = tonemapACES(c);
  //
  let l = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  c = mix(vec3f(l), c, post.a.w);
  c = clamp(c, vec3f(0.0), vec3f(1.0));
  c = mix(c, c * c * (3.0 - 2.0 * c), post.b.w);
  c += post.c.rgb * (1.0 - c) * (1.0 - l);
  var o = toSrgb(clamp(c, vec3f(0.0), vec3f(1.0)));
  //
  let px = i.pos.xy + post.d.z * 61.0;
  let n = hash(px) + hash(px + 17.31) - 1.0;
  o += n * (1.0 / 255.0 + post.c.w);
  return vec4f(o, 1.0);
}
`;

const BLOOM_WGSL = `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var base: texture_2d<f32>;

fn tap(uv: vec2f) -> vec3f { return textureSampleLevel(src, samp, uv, 0.0).rgb; }

fn down(id: vec2u, clampIn: bool) {
  let dims = textureDimensions(dst);
  if (any(id >= dims)) { return; }
  let uv = (vec2f(id) + 0.5) / vec2f(dims);
  let t = 1.0 / vec2f(textureDimensions(src));
  var c = tap(uv) * 4.0;
  c += tap(uv + vec2f(-t.x, -t.y));
  c += tap(uv + vec2f(t.x, -t.y));
  c += tap(uv + vec2f(-t.x, t.y));
  c += tap(uv + vec2f(t.x, t.y));
  c = c / 8.0;
  if (clampIn) { c = clamp(c, vec3f(0.0), vec3f(64.0)); }
  textureStore(dst, id, vec4f(c, 1.0));
}
@compute @workgroup_size(8, 8) fn csDownFirst(@builtin(global_invocation_id) id: vec3u) { down(id.xy, true); }
@compute @workgroup_size(8, 8) fn csDown(@builtin(global_invocation_id) id: vec3u) { down(id.xy, false); }

@compute @workgroup_size(8, 8) fn csUp(@builtin(global_invocation_id) id: vec3u) {
  let dims = textureDimensions(dst);
  if (any(id.xy >= dims)) { return; }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(dims);
  let t = 1.0 / vec2f(textureDimensions(src));
  var c = tap(uv + vec2f(-t.x * 2.0, 0.0));
  c += tap(uv + vec2f(t.x * 2.0, 0.0));
  c += tap(uv + vec2f(0.0, -t.y * 2.0));
  c += tap(uv + vec2f(0.0, t.y * 2.0));
  c += tap(uv + vec2f(-t.x, -t.y)) * 2.0;
  c += tap(uv + vec2f(t.x, -t.y)) * 2.0;
  c += tap(uv + vec2f(-t.x, t.y)) * 2.0;
  c += tap(uv + vec2f(t.x, t.y)) * 2.0;
  c = c / 12.0 + textureLoad(base, id.xy, 0).rgb;
  textureStore(dst, id.xy, vec4f(c, 1.0));
}
`;

export class PostChain {
  constructor(device, outFormat, hdrFormat) {
    this.device = device;
    this.hdrFormat = hdrFormat;
    this.settings = {
      exposure: 1.0,
      bloom: 0.06,
      vignette: 0.35,
      saturation: 1.0,
      whiteBalance: [1, 1, 1],
      contrast: 0.1,
      lift: [0, 0, 0],
      grain: 0.0,
    };
    const mod = shaderModule(device, POST_WGSL, 'post');
    this.sampler = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
    });
    this.bgl = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      ],
    });
    this.final = device.createRenderPipeline({
      label: 'post.final',
      layout: device.createPipelineLayout({ bindGroupLayouts: [this.bgl] }),
      vertex: { module: mod, entryPoint: 'vsFull' },
      fragment: { module: mod, entryPoint: 'fsFinal', targets: [{ format: outFormat }] },
      primitive: { topology: 'triangle-list' },
    });
    const bmod = shaderModule(device, BLOOM_WGSL, 'post.bloom');
    this.bloomBGL = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'float' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, sampler: { type: 'filtering' } },
        {
          binding: 2,
          visibility: GPUShaderStage.COMPUTE,
          storageTexture: { access: 'write-only', format: 'rgba16float' },
        },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'float' } },
      ],
    });
    const blayout = device.createPipelineLayout({ bindGroupLayouts: [this.bloomBGL] });
    const cs = (entryPoint) =>
      device.createComputePipeline({
        label: 'post.' + entryPoint,
        layout: blayout,
        compute: { module: bmod, entryPoint },
      });
    this.downFirst = cs('csDownFirst');
    this.down = cs('csDown');
    this.up = cs('csUp');
    this.levels = 6;
    this.dummy = device.createTexture({ size: [1, 1], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING });
    this.dummyView = this.dummy.createView();
    this.finalUB = uniformBuffer(device, 64);
  }
  resize(width, height, hdrView) {
    this.chain?.forEach((l) => {
      l.tex.destroy();
      l.upTex?.destroy();
    });
    this.chain = [];
    const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING;
    let w = width,
      h = height;
    for (let i = 0; i < this.levels; i++) {
      w = Math.max(1, w >> 1);
      h = Math.max(1, h >> 1);
      const tex = this.device.createTexture({ size: [w, h], format: 'rgba16float', usage, label: 'bloom' + i });
      const l = { tex, view: tex.createView(), w, h };
      if (i < this.levels - 1) {
        l.upTex = this.device.createTexture({ size: [w, h], format: 'rgba16float', usage, label: 'bloomUp' + i });
        l.upView = l.upTex.createView();
      }
      this.chain.push(l);
    }
    const bg = (src, dst, base) =>
      this.device.createBindGroup({
        layout: this.bloomBGL,
        entries: [
          { binding: 0, resource: src },
          { binding: 1, resource: this.sampler },
          { binding: 2, resource: dst },
          { binding: 3, resource: base },
        ],
      });
    const C = this.chain;
    for (let i = 0; i < this.levels; i++)
      C[i].downBG = bg(i === 0 ? hdrView : C[i - 1].view, C[i].view, this.dummyView);
    for (let i = this.levels - 2; i >= 0; i--) {
      const below = i + 1 === this.levels - 1 ? C[i + 1].view : C[i + 1].upView;
      C[i].upBG = bg(below, C[i].upView, C[i].view);
    }
    const fbg = (bloomView) =>
      this.device.createBindGroup({
        layout: this.bgl,
        entries: [
          { binding: 0, resource: { buffer: this.finalUB } },
          { binding: 1, resource: hdrView },
          { binding: 2, resource: this.sampler },
          { binding: 3, resource: bloomView },
        ],
      });
    this.finalBG = fbg(C[0].upView);
    this.finalBGNoBloom = fbg(this.dummyView);
    this.width = width;
    this.height = height;
  }
  render(encoder, outView, time) {
    const s = this.settings;
    const bloomOn = s.bloom > 0;
    if (bloomOn) {
      const p = encoder.beginComputePass({ label: 'bloom' });
      for (let i = 0; i < this.levels; i++) {
        const l = this.chain[i];
        p.setPipeline(i === 0 ? this.downFirst : this.down);
        p.setBindGroup(0, l.downBG);
        p.dispatchWorkgroups(Math.ceil(l.w / 8), Math.ceil(l.h / 8));
      }
      p.setPipeline(this.up);
      for (let i = this.levels - 2; i >= 0; i--) {
        const l = this.chain[i];
        p.setBindGroup(0, l.upBG);
        p.dispatchWorkgroups(Math.ceil(l.w / 8), Math.ceil(l.h / 8));
      }
      p.end();
    }
    this.device.queue.writeBuffer(
      this.finalUB,
      0,
      new Float32Array([
        s.exposure,
        bloomOn ? s.bloom : 0,
        s.vignette,
        s.saturation,
        s.whiteBalance[0],
        s.whiteBalance[1],
        s.whiteBalance[2],
        s.contrast,
        s.lift[0],
        s.lift[1],
        s.lift[2],
        s.grain,
        1 / this.width,
        1 / this.height,
        time,
        1 / this.levels,
      ]),
    );
    const p = encoder.beginRenderPass({
      label: 'post.final',
      colorAttachments: [{ view: outView, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
    });
    p.setPipeline(this.final);
    p.setBindGroup(0, bloomOn ? this.finalBG : this.finalBGNoBloom);
    p.draw(3);
    p.end();
  }
}
