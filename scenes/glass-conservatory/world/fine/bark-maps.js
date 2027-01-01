const VS = `@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0); }`;

export function bake(device, views, w, h, decl, body, rect) {
  const tex = device.createTexture({
    size: [w, h],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
    label: 'fine-bark-map',
  });
  const module = device.createShaderModule({
    code: `${VS}
${decl}
@group(0) @binding(${views.length}) var sm: sampler;
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f { let uv = fc.xy / vec2f(${w}.0, ${h}.0);
${body} }`,
  });
  const pipe = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vs' },
    fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] },
  });
  const sm = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
  });
  const bg = device.createBindGroup({
    layout: pipe.getBindGroupLayout(0),
    entries: [...views.map((v, binding) => ({ binding, resource: v })), { binding: views.length, resource: sm }],
  });
  const e = device.createCommandEncoder();
  const p = e.beginRenderPass({ colorAttachments: [{ view: tex.createView(), loadOp: 'clear', storeOp: 'store' }] });
  p.setPipeline(pipe);
  p.setBindGroup(0, bg);
  p.draw(3);
  p.end();
  device.queue.submit([e.finish()]);
  return { texture: tex, own: true, width: w, height: h, rect };
}

export const layer = (device, i) =>
  device.__fine.wear.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 });

export function fernMaps(device, L, tex0, F, size, y0) {
  const w = F.w + 2 * F.m,
    h = F.h + 2 * F.m,
    [r0, r1, r2, r3] = F.rect;
  const head = `let q = mix(vec2f(${r0}, ${r1}), vec2f(${r2}, ${r3}), uv); let u = fract(q.x / ${size[0]}); let v = 1.0 - clamp(q.y / ${size[1]}, 0.0, 1.0);`;
  const D = '@group(0) @binding(0) var t0: texture_2d<f32>; @group(0) @binding(1) var t1: texture_2d<f32>;';
  const locks = bake(
    device,
    [layer(device, L), layer(device, L + 1)],
    w,
    h,
    D,
    `${head}
    let y = min(v * 1984.0, 1983.5); let hf = step(992.0, y);
    let a = vec2f(hf * 512.0 + 16.0 + u * 480.0, 16.0 + y - hf * 992.0) / 1024.0;
    return vec4f(textureSampleLevel(t1, sm, a, 0.5).rgb, textureSampleLevel(t0, sm, a, 0.5).b);`,
    F.rect,
  );
  const skin = bake(
    device,
    [tex0.createView()],
    w,
    h,
    '@group(0) @binding(0) var t0: texture_2d<f32>;',
    `${head}
    let dim = vec2f(textureDimensions(t0)); let s = vec2f(64.0 + u * 768.0, ${y0 + 64}.0 + v * 2560.0);
    let A = textureSampleLevel(t0, sm, s / dim, 1.0);
    let C = textureSampleLevel(t0, sm, (s + vec2f(896.0, 0.0)) / dim, 1.0);
    return vec4f(C.rg, A.a, C.a);`,
    F.rect,
  );
  return [locks, skin];
}
