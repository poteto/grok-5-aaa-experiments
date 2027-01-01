import { SKIN_WGSL, SKIN_PATTERN_WGSL, MARKS } from './skin.wgsl.js';
import { leadingZ, trailingZ, maxThick, HALF, ZF, DW } from './shape.js';
import { TEX } from './mesh.js';
import { keepBake } from './skindetail/index.js';
import { shaderModule, createBuffer } from '../../engine/gpu.js';
import { HIDE_WGSL, hideData as bellyData } from './body-hide.js';

const BAKE_VS = `
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: VO; o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(p.x, 1.0 - p.y); return o;
}`;

const BAKE_FS = `
//
fn toRest(uv: vec2f) -> vec2f { return vec2f(mix(${TEX.x0}, ${TEX.x1}, uv.x), mix(${TEX.z1}, ${TEX.z0}, uv.y)); }
struct Out { @location(0) a: vec4f, @location(1) b: vec4f };
//
fn bakeOut(col: vec3f, rough: f32, h: vec2f, cav: f32) -> Out {
  var o: Out;
  o.a = vec4f(sqrt(clamp(col, vec3f(0.0), vec3f(1.0))), rough);
  o.b = vec4f(clamp(h * 0.5 + 0.5, vec2f(0.0), vec2f(1.0)), cav, 1.0);
  return o;
}
@group(0) @binding(3) var<storage, read> marks: array<vec4f>;   //
fn gillA(i: i32) -> vec4f { return marks[i]; }
fn gillB(i: i32) -> vec4f { return marks[i + 10]; }
${HIDE_WGSL}
//
fn hideSoft(c: vec2i) -> vec2f {
  let y0 = select(1024, 0, c.y < 1024);
  var acc = vec2f(0.0); var ws = 0.0;
  for (var j = -2; j <= 2; j++) {
    for (var k = -2; k <= 2; k++) {
      let o = vec2i(k, j) * ${Math.max(0, Math.round(MARKS.soften / 2))};
      let q = vec2i(clamp(c.x + o.x, 0, 2047), clamp(c.y + o.y, y0, y0 + 1023));
      let n = u32(q.y * 2048 + q.x); let w = exp(-0.35 * f32(j * j + k * k));
      acc += w * vec2f(hideByte(n), hideByte(n + 4194304u)); ws += w;
    }
  }
  return acc / ws;
}
@fragment fn fsBake(i: VO) -> Out {
  let top = i.uv.y < 0.5;
  let p = toRest(vec2f(i.uv.x, fract(i.uv.y * 2.0)));
  let e = 0.003;
  if (!top) {
    let b = hideAt(p, vec2i(i.pos.xy), skinU.z);
    return bakeOut(b.albedo, b.spot, b.slope, b.cav);
  }
  hd = hideSoft(vec2i(i.pos.xy));
  var pts: array<vec2f, 14>;
  var cnt = 14;
  pts = dorsalNoise(p); cnt = select(13, 14, p.x > 1.4);
  //
  var rel: array<vec4f, 3>;
  let oct = i32(skinU.w);
  let off = 0.0;
  for (var k = 0; k < cnt + 12; k++) {
    var at: vec2f; var n = oct;
    let j = k - cnt; let tap = max(j, 0) / 4; let c = max(j, 0) % 4;
    let p0 = p + vec2f(select(0.0, e, tap == 1), select(0.0, e, tap == 2));
    if (j < 0) { at = pts[k]; }
    else if (c == 0) { at = (p0 + off) * 3.0 + 5.0; n = 2; }
    else if (c == 1) { at = (p0 + off) * vec2f(34.0, 34.0) + 1.0; n = 2; }
    else if (c == 2) { at = (p0 + off) * 6.0; n = 1; }
    else {
      //
      let r = vec2f(abs(p0.x) - 0.25, p0.y - 0.25);
      at = vec2f(atan2(r.y, r.x) * 38.0 + (rel[tap].z - 0.5) * 0.45, length(r) * 2.5); n = 1;
    }
    let v = sk_fbm(at, n);
    if (j < 0) { nz[k] = v; } else { rel[tap][c] = v; }
  }
  //
  var h = vec3f(0.0);
  for (var k = 0; k < 3; k++) {
    let o = vec2f(select(0.0, e, k == 1), select(0.0, e, k == 2));
    var hk = skinRelief(p + o, rel[k], select(0.55, 1.0, top));
    if (top) { let m = dorsalMarks(p + o); hk -= m.x * 0.004 + m.y * 0.0008; }
    h[k] = hk;
  }
  let grad = (h.yz - h.x) / e * 3.0;
  let s = dorsalSkin(p);
  return bakeOut(s.albedo, 0.8, grad, s.cavity);
}`;

export function bakeSkin(device, W = 2048, H = 2048) {
  const F = GPUShaderStage.FRAGMENT,
    format = 'rgba8unorm';
  const ro = (binding) => ({ binding, visibility: F, buffer: { type: 'read-only-storage' } });
  const layout = device.createBindGroupLayout({
    entries: [ro(0), { binding: 1, visibility: F, buffer: { type: 'uniform' } }, ro(2), ro(3)],
  });
  const hideData = async (file) => {
    const r = await fetch(new URL(file, import.meta.url));
    if (!r.ok) throw new Error('manta skin data missing');
    let b = new Uint8Array(await r.arrayBuffer());
    if (b[0] === 0x1f && b[1] === 0x8b)
      b = new Uint8Array(
        await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
      );
    if (b.length !== 8388608) throw new Error('manta skin data has the wrong size');
    return createBuffer(device, b, GPUBufferUsage.STORAGE, 'manta.markings');
  };
  const mod = shaderModule(device, SKIN_WGSL + SKIN_PATTERN_WGSL + BAKE_VS + BAKE_FS, 'mantaSkinBake');
  const mipLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: F, texture: {} },
      { binding: 1, visibility: F, sampler: {} },
    ],
  });
  const mipMod = shaderModule(
    device,
    BAKE_VS +
      `@group(0) @binding(0) var t: texture_2d<f32>; @group(0) @binding(1) var s: sampler;
    @fragment fn fs(i: VO) -> @location(0) vec4f { return textureSampleLevel(t, s, i.uv, 0.0); }`,
    'mip',
  );
  const pipes = Promise.all([
    device.createRenderPipelineAsync({
      label: 'mantaSkinBake',
      layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
      vertex: { module: mod, entryPoint: 'vs' },
      fragment: { module: mod, entryPoint: 'fsBake', targets: [{ format }, { format }] },
    }),
    device.createRenderPipelineAsync({
      label: 'mantaMip',
      layout: device.createPipelineLayout({ bindGroupLayouts: [mipLayout] }),
      vertex: { module: mipMod, entryPoint: 'vs' },
      fragment: { module: mipMod, entryPoint: 'fs', targets: [{ format }] },
    }),
  ]);
  const N = 1024;
  const plan = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    const x = ((i / (N - 1)) * 2 - 1) * HALF;
    plan[i * 4] = leadingZ(x);
    plan[i * 4 + 1] = trailingZ(x);
    plan[i * 4 + 2] = maxThick(x);
  }
  const inputs = (idx) => {
    const B = bellyData(idx);
    return [
      createBuffer(device, plan, GPUBufferUsage.STORAGE),
      createBuffer(device, new Float32Array([ZF, DW, B.seed, 5]), GPUBufferUsage.UNIFORM),
      createBuffer(device, B.data, GPUBufferUsage.STORAGE),
    ];
  };
  const mips = Math.floor(Math.log2(Math.max(W, H))) + 1;
  const mk = () =>
    device.createTexture({
      size: [W, H],
      format,
      mipLevelCount: mips,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
  function bake(file) {
    const bufs = inputs(/follow/.test(file) ? 1 : 0),
      color = mk(),
      detail = mk();
    const ready = Promise.all([pipes, hideData(file)]).then(([[pipe, mipPipe], hb]) => {
      const bg = device.createBindGroup({
        layout,
        entries: [bufs[0], bufs[1], hb, bufs[2]].map((buffer, binding) => ({ binding, resource: { buffer } })),
      });
      const enc = device.createCommandEncoder();
      const att = (t, m) => ({
        view: t.createView({ baseMipLevel: m, mipLevelCount: 1 }),
        loadOp: 'clear',
        storeOp: 'store',
        clearValue: [0, 0, 0, 1],
      });
      const pass = enc.beginRenderPass({ colorAttachments: [att(color, 0), att(detail, 0)] });
      pass.setPipeline(pipe);
      pass.setBindGroup(0, bg);
      pass.draw(3);
      pass.end();
      const samp = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
      for (const t of [color, detail]) {
        for (let m = 1; m < mips; m++) {
          const b = device.createBindGroup({
            layout: mipLayout,
            entries: [
              { binding: 0, resource: t.createView({ baseMipLevel: m - 1, mipLevelCount: 1 }) },
              { binding: 1, resource: samp },
            ],
          });
          const mp = enc.beginRenderPass({ colorAttachments: [att(t, m)] });
          mp.setPipeline(mipPipe);
          mp.setBindGroup(0, b);
          mp.draw(3);
          mp.end();
        }
      }
      device.queue.submit([enc.finish()]);
      if (!keepBake(color, { pipe, bg, bufs, hb, W, H })) {
        for (const b of bufs) b.destroy();
        hb.destroy();
      }
    });
    ready.catch(() => {});
    return { color, detail, ready, also: bake };
  }
  return bake('./markings.bin');
}
