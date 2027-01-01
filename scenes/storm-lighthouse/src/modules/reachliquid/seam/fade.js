import { probeBody } from '../../speed/probe.js';

import { seamWGSL, layoutEntry } from './api.js';
import { sharedTarget, releaseTarget } from '../../../engine/shared-target.js';

const MIX = /* wgsl */ `
// #include common
// #include sceneinputs
${seamWGSL(2, 0)}
@group(2) @binding(1) var backC: texture_2d<f32>;
@group(2) @binding(2) var backD: texture_depth_2d;
@group(2) @binding(3) var preD: texture_depth_2d;
@group(2) @binding(4) var<uniform> fu: vec4f;   //
@group(2) @binding(5) var preC: texture_2d<f32>;
@group(2) @binding(6) var<storage, read> seen: vec4f;   //

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
struct O { @location(0) c: vec4f, @builtin(frag_depth) d: f32 };

@fragment fn fs(@builtin(position) fc: vec4f) -> O {
  let px = vec2i(fc.xy);
  let B = textureLoad(backC, px, 0);
  let L = textureLoad(sceneColorCopy, px, 0);
  let ld = textureLoad(sceneDepthCopy, px, 0);
  let pd = textureLoad(preD, px, 0);
  let uv = fc.xy * frame.resolution.zw;
  var o: O; o.c = L; o.d = ld;
  let drew = ld != pd;
  //
  let flat2d = seen.x < 0.5 && seen.y > 0.5;
  let empty = seen.x < 0.5 && seen.y < 0.5;
  if (fu.z > 1.5 && fu.z < 2.5) { if (B.a > 0.5) { o.c = vec4f(B.rgb, 1.0); o.d = textureLoad(backD, px, 0); return o; } discard; }
  if (fu.z > 2.5) { discard; }
  if (B.a < 0.5) {
    //
    if (!drew) { discard; }
    let pl = worldFromDepth(uv, ld);
    let d = seamCoreD(pl.xz);
    let w = max(seamH(3).y - seamH(3).x, 0.1) * (1.0 + 0.6 * seamFore(pl.xz));
    if (d > w) { discard; }
    //
    var onRock = 0.0;
    if (pd > 0.0) { onRock = 1.0 - smoothstep(2.0, 6.0, linearDepth(pd) - linearDepth(ld)); }
    let u = max(seamH(6).w, 0.5);
    let f = max(seamFadeAt(pl), onRock * smoothstep(-u, 0.5, d));
    let P = textureLoad(preC, px, 0);
    o.c = vec4f(mix(P.rgb, L.rgb, f), L.a);
    o.d = select(pd, ld, f > 0.4);
    return o;
  }
  let bd = textureLoad(backD, px, 0);
  let pb = worldFromDepth(uv, bd);
  let fb = seamFadeAt(pb);
  var f = 0.0;
  if (flat2d) { f = fb; }
  else if (empty) { f = 0.0; }
  else if (drew) {
    let pl = worldFromDepth(uv, ld);
    let fl = seamFadeAt(pl);
    let up = pl.y - seamHeight(pl.xz);
    //
    let air = seamApart(pl);
    f = mix(select(min(fl, fb), mix(fb, fl, 0.5), ld > bd), fl, air);
    //
    let t = seamH(4).x;
    let n = texNoise(pb.xz / 60.0 + vec2f(t * 0.02, t * 0.01)).r - 0.5 + (texNoise(pb.xz / 23.0 - vec2f(t * 0.04, 0.0)).g - 0.5) * 0.5;
    let lb = luminance(B.rgb); let ll = luminance(L.rgb);
    let tone = clamp((ll - lb) / (ll + lb + 0.05), -1.0, 1.0);
    let mid = 4.0 * f * (1.0 - f);
    //
    let af = seamH(13).x;
    f = saturate(f + (n * (1.2 + 1.6 * af) + tone * (0.25 + 0.4 * af)) * fu.x * mid * (1.0 - air));
    //
    let lay = seamH(13).y;
    if (lay > 0.0 && f > 0.0) {
      let cover = saturate((B.a - 0.6) / 0.4);
      let left = smoothstep(0.05, 0.6, seamCell(pb.xz, 2).x);
      let near = 1.0 - smoothstep(1.5, 4.0, abs(up));
      f *= 1.0 - saturate(lay * cover * left * near * (1.0 - air));
    }
  } else if (fu.w > 0.5) {
    //
    let c = seamH(3);
    f = smoothstep(-max(seamH(6).w, 0.5), c.y - c.x, seamCoreD(pb.xz));
  } else {
    //
    let open = seamCell(pb.xz, 3).y;
    f = fb * (1.0 - fu.y * smoothstep(0.3, 0.8, open));
  }
  o.c = vec4f(mix(B.rgb, L.rgb, f), 1.0);
  o.d = select(bd, ld, f > 0.5 && (drew || flat2d));
  if (fu.z > 0.5) { o.c = vec4f(mix(o.c.rgb, vec3f(f, 0.2, 1.0 - f), 0.5), 1.0); }
  return o;
}`;

const UNDER = /* wgsl */ `
@group(0) @binding(0) var backC: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let B = textureLoad(backC, vec2i(fc.xy), 0);
  if (B.a < 0.5) { discard; }
  return vec4f(B.rgb, 1.0);
}`;

const PROBE = /* wgsl */ `
@group(0) @binding(0) var nowC: texture_2d<f32>;
@group(0) @binding(1) var nowD: texture_depth_2d;
@group(0) @binding(2) var preC: texture_2d<f32>;
@group(0) @binding(3) var preD: texture_depth_2d;
@group(0) @binding(4) var<uniform> pu: array<vec4f, 2>;
@group(0) @binding(5) var<storage, read_write> seen: vec4f;
@group(0) @binding(6) var backC: texture_2d<f32>;
${probeBody(`let B = textureLoad(backC, px, 0);
    let was = select(textureLoad(preC, px, 0).rgb, B.rgb, B.a > 0.5 && pu[1].x > 0.5);
    if (any(textureLoad(nowC, px, 0).rgb != was)) { b = true; }`)}`;

export async function makeFade(S, backPipe) {
  const { ctx, dev } = S;
  const F = GPUShaderStage.FRAGMENT,
    K = GPUShaderStage.COMPUTE;
  const layout = dev.createBindGroupLayout({
    entries: [
      layoutEntry(0, F),
      { binding: 1, visibility: F, texture: {} },
      { binding: 2, visibility: F, texture: { sampleType: 'depth' } },
      { binding: 3, visibility: F, texture: { sampleType: 'depth' } },
      { binding: 4, visibility: F, buffer: {} },
      { binding: 5, visibility: F, texture: {} },
      layoutEntry(6, F),
    ],
  });
  const module = ctx.shader(MIX, 'seamFade');
  const pl = dev.createBindGroupLayout({
    entries: [
      { texture: {} },
      { texture: { sampleType: 'depth' } },
      { texture: {} },
      { texture: { sampleType: 'depth' } },
      { buffer: {} },
      { buffer: { type: 'storage' } },
      { texture: {} },
    ].map((e, binding) => ({ binding, visibility: K, ...e })),
  });
  const probeP = dev.createComputePipelineAsync({
    label: 'seamProbe',
    layout: dev.createPipelineLayout({ bindGroupLayouts: [pl] }),
    compute: { module: dev.createShaderModule({ label: 'seamProbe', code: PROBE }), entryPoint: 'main' },
  });
  probeP.catch(() => {});
  const ul = dev.createBindGroupLayout({ entries: [{ binding: 0, visibility: F, texture: {} }] });
  const um = dev.createShaderModule({ label: 'seamUnder', code: UNDER });
  const underP = dev.createRenderPipelineAsync({
    label: 'seamUnder',
    layout: dev.createPipelineLayout({ bindGroupLayouts: [ul] }),
    vertex: { module: um, entryPoint: 'vs' },
    fragment: { module: um, entryPoint: 'fs', targets: [{ format: ctx.HDR_FORMAT }] },
  });
  underP.catch(() => {});
  const mix = await dev.createRenderPipelineAsync({
    label: 'seamFade',
    layout: ctx.pipelineLayout(ctx.sceneInputLayout, layout, false),
    vertex: { module, entryPoint: 'vs' },
    fragment: { module, entryPoint: 'fs', targets: [{ format: ctx.HDR_FORMAT }] },
    depthStencil: { format: ctx.DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'always' },
  });
  const probe = await probeP,
    under = await underP;
  const ub = dev.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const rb = dev.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const seen = dev.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const X = { w: 0, h: 0, tex: null, group: null, seen };
  const free = () => {
    if (X.tex) for (const t of Object.values(X.tex)) releaseTarget(t);
    X.tex = null;
  };
  const size = (E) => {
    const w = E.width,
      h = E.height;
    if (X.tex && X.w === w && X.h === h && X.of === E.targets.color) return;
    free();
    X.w = w;
    X.h = h;
    X.of = E.targets.color;
    const T = GPUTextureUsage;
    const mk = (label) => (label === 'seamPreC' ? (o) => dev.createTexture(o) : (o) => sharedTarget(dev, o));
    const c = (label) =>
      mk(label)({
        label,
        size: [w, h],
        format: ctx.HDR_FORMAT,
        usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING | T.COPY_DST,
      });
    const d = (label) =>
      mk(label)({
        label,
        size: [w, h],
        format: ctx.DEPTH_FORMAT,
        usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING | T.COPY_DST,
      });
    X.tex = { backC: c('seamBackC'), backD: d('seamBackD'), preD: d('seamPreD'), preC: c('seamPreC') };
    X.view = Object.fromEntries(Object.entries(X.tex).map(([k, t]) => [k, t.createView()]));
    X.group = dev.createBindGroup({
      layout,
      entries: [
        { binding: 0, resource: { buffer: S.pub } },
        { binding: 1, resource: X.view.backC },
        { binding: 2, resource: X.view.backD },
        { binding: 3, resource: X.view.preD },
        { binding: 4, resource: { buffer: ub } },
        { binding: 5, resource: X.view.preC },
        { binding: 6, resource: { buffer: seen } },
      ],
    });
    X.pgroup = dev.createBindGroup({
      layout: pl,
      entries: [
        E.views.color,
        E.views.depth,
        X.view.preC,
        X.view.preD,
        { buffer: rb },
        { buffer: seen },
        X.view.backC,
      ].map((resource, binding) => ({ binding, resource })),
    });
    X.ugroup = dev.createBindGroup({ layout: ul, entries: [{ binding: 0, resource: X.view.backC }] });
  };
  const rectOf = (fr, E) => {
    const M = fr.frame?.views?.viewProj || E.viewProjNJ,
      r = S.meta.rect;
    const top = Math.max(60, (S.meta.hi?.[1] ?? 60) + 12),
      bot = Math.min(-20, (S.meta.lo?.[1] ?? -20) - 12);
    if (!M) return [0, 0, E.width, E.height];
    let x0 = 1,
      y0 = 1,
      x1 = -1,
      y1 = -1;
    for (let c = 0; c < 8; c++) {
      const x = c & 1 ? r[2] + 16 : r[0] - 16,
        y = c & 2 ? top : bot,
        z = c & 4 ? r[3] + 16 : r[1] - 16;
      const w = M[3] * x + M[7] * y + M[11] * z + M[15];
      if (w < 0.5) return [0, 0, E.width, E.height];
      const u = (M[0] * x + M[4] * y + M[8] * z + M[12]) / w,
        v = (M[1] * x + M[5] * y + M[9] * z + M[13]) / w;
      x0 = Math.min(x0, u);
      x1 = Math.max(x1, u);
      y0 = Math.min(y0, v);
      y1 = Math.max(y1, v);
    }
    const cl = (v, m) => Math.min(m, Math.max(0, v));
    const a = cl(Math.floor((x0 * 0.5 + 0.5) * E.width) - 2, E.width),
      b = cl(Math.floor((0.5 - y1 * 0.5) * E.height) - 2, E.height);
    const c = cl(Math.ceil((x1 * 0.5 + 0.5) * E.width) + 2, E.width),
      d = cl(Math.ceil((0.5 - y0 * 0.5) * E.height) + 2, E.height);
    return [a, b, c - a, d - b];
  };
  X.run = (draw, enc, fr, E) => {
    const R = rectOf(fr, E);
    if (R[2] <= 0 || R[3] <= 0) return draw();
    size(E);
    const full = [E.width, E.height],
      org = [R[0], R[1]],
      ext = [R[2], R[3]];
    const c = S.cfg;
    const lay = c.underlay ? 1 : 0;
    dev.queue.writeBuffer(ub, 0, new Float32Array([c.breakup, c.fill, c.debug || 0, lay]));
    dev.queue.writeBuffer(rb, 0, new Float32Array([...R, lay, 0, 0, 0]));
    enc.copyTextureToTexture({ texture: E.targets.depth }, { texture: X.tex.backD }, full);
    enc.copyTextureToTexture({ texture: E.targets.depth }, { texture: X.tex.preD }, full);
    enc.copyTextureToTexture({ texture: E.targets.color, origin: org }, { texture: X.tex.preC, origin: org }, ext);
    let p = enc.beginRenderPass({
      label: 'seamBack',
      colorAttachments: [{ view: X.view.backC, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
      depthStencilAttachment: { view: X.view.backD, depthLoadOp: 'load', depthStoreOp: 'store' },
    });
    p.setScissorRect(...R);
    p.setPipeline(backPipe);
    p.setBindGroup(0, E.globalBG);
    p.setBindGroup(1, E.sceneInputBG);
    p.setBindGroup(2, S.group);
    p.setBindGroup(3, ctx.sharedSvc.bindGroup);
    p.setVertexBuffer(0, S.pvb);
    p.setIndexBuffer(S.pib, 'uint32');
    p.drawIndexed(S.pn);
    p.end();
    if (lay) {
      p = enc.beginRenderPass({
        label: 'seamUnder',
        colorAttachments: [{ view: E.views.color, loadOp: 'load', storeOp: 'store' }],
      });
      p.setScissorRect(...R);
      p.setPipeline(under);
      p.setBindGroup(0, X.ugroup);
      p.draw(3);
      p.end();
      enc.copyTextureToTexture(
        { texture: E.targets.color, origin: org },
        { texture: E.targets.colorCopy, origin: org },
        ext,
      );
    }
    const out = draw();
    const cp = enc.beginComputePass({ label: 'seamProbe' });
    cp.setPipeline(probe);
    cp.setBindGroup(0, X.pgroup);
    cp.dispatchWorkgroups(1);
    cp.end();
    enc.copyTextureToTexture(
      { texture: E.targets.color, origin: org },
      { texture: E.targets.colorCopy, origin: org },
      ext,
    );
    enc.copyTextureToTexture({ texture: E.targets.depth }, { texture: E.targets.depthCopy }, full);
    p = enc.beginRenderPass({
      label: 'seamFade',
      colorAttachments: [{ view: E.views.color, loadOp: 'load', storeOp: 'store' }],
      depthStencilAttachment: { view: E.views.depth, depthLoadOp: 'load', depthStoreOp: 'store' },
    });
    p.setScissorRect(...R);
    p.setPipeline(mix);
    p.setBindGroup(0, E.globalBG);
    p.setBindGroup(1, E.sceneInputBG);
    p.setBindGroup(2, X.group);
    p.draw(3);
    p.end();
    enc.copyTextureToTexture(
      { texture: E.targets.color, origin: org },
      { texture: E.targets.colorCopy, origin: org },
      ext,
    );
    enc.copyTextureToTexture({ texture: E.targets.depth }, { texture: E.targets.depthCopy }, full);
    return out;
  };
  X.refreshes = true;
  X.dispose = () => {
    free();
    ub.destroy();
    rb.destroy();
    seen.destroy();
  };
  return X;
}
