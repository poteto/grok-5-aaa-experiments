import { probeBody } from '../../speed/probe.js';

import { seamWGSL, layoutEntry } from './api.js';
import { sharedTarget, releaseTarget } from '../../../engine/shared-target.js';
import { CREST_READ } from './crest.js';

const BACK = (c, d, pre) => /* wgsl */ `
struct Bk { c: vec4f, d: f32 };
fn backAt(px: vec2i, sc: f32) -> Bk {
  var o: Bk;
  if (sc >= 0.999) { o.c = textureLoad(${c}, px, 0); if (o.c.a > 0.5) { o.d = textureLoad(${d}, px, 0); } return o; }
  let n = vec2i(textureDimensions(${c})) - 1;
  let f = (vec2f(px) + 0.5) * sc - 0.5; let i0 = vec2i(floor(f)); let w = f - floor(f);
  let pd = textureLoad(${pre}, px, 0);
  var acc = vec4f(0.0); var ws = 0.0; var cov = 0.0; var best = -1.0;
  for (var j = 0; j < 4; j++) {
    let q = vec2i(j & 1, j >> 1); let t = clamp(i0 + q, vec2i(0), n);
    let g = mix(1.0 - w.x, w.x, f32(q.x)) * mix(1.0 - w.y, w.y, f32(q.y)) + 1e-3;
    let c = textureLoad(${c}, t, 0);
    if (c.a < 0.5) { continue; }
    let z = textureLoad(${d}, t, 0);
    if (z < pd) { continue; }
    acc += c * g; ws += g; cov += g;
    if (g > best) { best = g; o.d = z; }
  }
  if (cov > 0.3) { o.c = acc / ws; } else { o.d = 0.0; }
  return o;
}`;

const MIX = /* wgsl */ `
// #include common
// #include sceneinputs
${seamWGSL(2, 0)}${CREST_READ}
@group(2) @binding(1) var backC: texture_2d<f32>;
@group(2) @binding(2) var backD: texture_depth_2d;
@group(2) @binding(3) var preD: texture_depth_2d;
struct FU { a: vec4f, b: vec4f, c: vec4f };
@group(2) @binding(4) var<uniform> fU: FU;   //
@group(2) @binding(5) var preC: texture_2d<f32>;
@group(2) @binding(6) var<storage, read> seen: vec4f;   //

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
struct O { @location(0) c: vec4f, @builtin(frag_depth) d: f32 };
${BACK('backC', 'backD', 'preD')}

@fragment fn fs(@builtin(position) fc: vec4f) -> O {
  let px = vec2i(fc.xy); let fu = fU.a; let fu2 = fU.b;
  let K = backAt(px, fU.c.x); let B = K.c;
  let L = textureLoad(sceneColorCopy, px, 0);
  let ld = textureLoad(sceneDepthCopy, px, 0);
  let pd = textureLoad(preD, px, 0);
  let uv = fc.xy * frame.resolution.zw;
  var o: O; o.c = L; o.d = ld;
  let drew = ld != pd;
  //
  let flat2d = seen.x < 0.5 && seen.y > 0.5;
  let empty = seen.x < 0.5 && seen.y < 0.5;
  if (fu.z > 1.5 && fu.z < 2.5) { if (B.a > 0.5) { o.c = vec4f(B.rgb, 1.0); o.d = K.d; return o; } discard; }
  if (fu.z > 2.5) { discard; }
  if (B.a < 0.5) {
    //
    if (!drew) { discard; }
    let pl = worldFromDepth(uv, ld);
    let d = seamCoreD(pl.xz);
    let w = max(seamH(3).y - seamH(3).x, 0.1);
    if (d > w) { discard; }
    //
    var onRock = 0.0;
    if (pd > 0.0) { onRock = 1.0 - smoothstep(2.0, 6.0, linearDepth(pd) - linearDepth(ld)); }
    let u = max(seamH(6).w, 0.5);
    var rim = smoothstep(-u, 0.5, d);
    //
    if (d < 0.5 && onRock > 0.0) { rim = max(rim, smoothstep(-8.0, -5.0, d) * max(1.0 - smoothstep(0.2, 0.6, seamCell(pl.xz, 3).y), seamCellF(pl.xz).z) * seamH(1).w); }
    let f = max(seamFadeAt(pl), onRock * rim);
    let P = textureLoad(preC, px, 0);
    o.c = vec4f(mix(P.rgb, L.rgb, f), L.a);
    o.d = select(pd, ld, f > 0.4);
    return o;
  }
  let bd = K.d;
  let pb = worldFromDepth(uv, bd);
  let fb = seamFadeAt(pb);
  var f = 0.0;
  var Lc = L.rgb;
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
    let af = seamH(13).x;
    let cr = fu2.x * smoothstep(0.0, 0.15, af) * (1.0 - air);
    //
    var f0 = f;
    if (cr > 0.0) {
      let c = seamH(3); let bw = max(c.y - c.x, 0.1);
      let xb = saturate(seamCoreD(pb.xz) / bw); let xl = saturate(seamCoreD(pl.xz) / bw);
      let x = select(min(xb, xl), mix(xb, xl, 0.5), ld > bd);
      f0 = mix(f, x * x * (3.0 - 2.0 * x) * mix(fu2.z, 1.0, seamRoot(pb.xz)), cr);
    }
    let mid = 4.0 * f0 * (1.0 - f0);
    f = saturate(f0 + (n * (1.2 + 1.2 * af * (1.0 - cr)) + tone * (0.25 + 0.2 * af) * (1.0 - cr)) * fu.x * mid * (1.0 - air));
    //
    //
    if (cr > 0.0) {
      let e = seamCell(pb.xz, 3);
      let n2 = texNoise(pb.xz / 34.0 + vec2f(t * 0.05, 0.3)).r - 0.5 + (texNoise(pb.xz / 11.0 + vec2f(t * 0.12, 0.7)).g - 0.5) * 0.6;
      let keep = mix(fu2.w, 1.0, seamRoot(pb.xz));
      //
      let order = clamp(0.75 - e.z / 40.0 + n2 * 1.1, 0.05, 0.95);
      let gone = (1.0 - keep) * 1.25;
      let front = af * gone;
      let stay = 1.0 - smoothstep(order - 0.04, order + 0.04, front);
      f = mix(f, f * stay, cr);
    }
    //
    let lay = seamH(13).y;
    if (lay > 0.0 && f > 0.0) {
      let cover = saturate((B.a - 0.6) / 0.4);
      let left = smoothstep(0.1, 0.5, seamCell(pb.xz, 2).x);
      let near = 1.0 - smoothstep(1.5, 4.0, abs(up));
      f *= 1.0 - saturate(lay * cover * left * near * (1.0 - air));
    }
    //
    if (f > 0.0 && air < 1.0 && seamT(1).w > 0.0) {
      let C = seamCrAt(pb.xz); let T = seamCrTerms(C);
      let near = (1.0 - air) * (1.0 - smoothstep(2.0, 4.0, abs(up)));
      let give = seamT(3).y * near;
      let cover = saturate((B.a - 0.6) / 0.4);
      let open = smoothstep(6.0, 16.0, seamCell(pb.xz, 3).z);
      f *= 1.0 - saturate(give * max(max(T.x * (0.5 + 0.5 * cover), T.y * 0.8), C.s * C.k * 1.2 * (1.0 - smoothstep(20.0, 40.0, abs(C.u)))) * mix(0.5, 1.0, open));
      let g = saturate(seamT(2).z) * near * open;
      Lc *= mix(vec3f(1.0), vec3f(0.6, 0.68, 0.7), T.y * (1.0 - 0.7 * T.z) * g);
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
  //
  o.c = vec4f(mix(B.rgb, Lc, f), select(1.0, fu2.y, f < 0.5));
  o.d = select(bd, ld, f > 0.5 && (drew || flat2d));
  if (fu.z > 0.5) { o.c = vec4f(mix(o.c.rgb, vec3f(f, 0.2, 1.0 - f), 0.5), 1.0); }
  return o;
}`;

const UNDER = /* wgsl */ `
@group(0) @binding(0) var backC: texture_2d<f32>;
@group(0) @binding(1) var backD: texture_depth_2d;
@group(0) @binding(2) var preD: texture_depth_2d;
@group(0) @binding(3) var<uniform> pu: array<vec4f, 2>;
${BACK('backC', 'backD', 'preD')}
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let B = backAt(vec2i(fc.xy), pu[1].y).c;
  if (B.a < 0.5) { discard; }
  return vec4f(B.rgb, 1.0);
}`;

const DOWN = /* wgsl */ `
@group(0) @binding(0) var preD: texture_depth_2d;
@group(0) @binding(1) var<uniform> pu: array<vec4f, 2>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @builtin(frag_depth) f32 {
  let n = vec2i(textureDimensions(preD)) - 1; let k = 1.0 / pu[1].y;
  let a = vec2i(floor((fc.xy - 1.0) * k)); let b = vec2i(ceil((fc.xy + 1.0) * k));
  var z = textureLoad(preD, clamp(a, vec2i(0), n), 0);
  z = min(z, textureLoad(preD, clamp(vec2i(b.x, a.y), vec2i(0), n), 0));
  z = min(z, textureLoad(preD, clamp(vec2i(a.x, b.y), vec2i(0), n), 0));
  z = min(z, textureLoad(preD, clamp(b, vec2i(0), n), 0));
  return min(z, textureLoad(preD, clamp((a + b) / 2, vec2i(0), n), 0));
}`;

const PROBE = /* wgsl */ `
@group(0) @binding(0) var nowC: texture_2d<f32>;
@group(0) @binding(1) var nowD: texture_depth_2d;
@group(0) @binding(2) var preC: texture_2d<f32>;
@group(0) @binding(3) var preD: texture_depth_2d;
@group(0) @binding(4) var<uniform> pu: array<vec4f, 2>;
@group(0) @binding(5) var<storage, read_write> seen: vec4f;
@group(0) @binding(6) var backC: texture_2d<f32>;
@group(0) @binding(7) var backD: texture_depth_2d;
${BACK('backC', 'backD', 'preD')}
${probeBody(`let B = backAt(px, pu[1].y).c;
    let was = select(textureLoad(preC, px, 0).rgb, B.rgb, B.a > 0.5 && pu[1].x > 0.5);
    if (any(abs(textureLoad(nowC, px, 0).rgb - was) > vec3f(0.004) * (1.0 + was))) { b = true; }`)}`;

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
  const TX = { texture: {} },
    DP = { texture: { sampleType: 'depth' } },
    UB = { buffer: {} };
  const lay1 = (vis, L) =>
    dev.createBindGroupLayout({ entries: L.map((e, binding) => ({ binding, visibility: vis, ...e })) });
  const pl = lay1(K, [TX, DP, TX, DP, UB, { buffer: { type: 'storage' } }, TX, DP]);
  const probeP = dev.createComputePipelineAsync({
    label: 'seamProbe',
    layout: dev.createPipelineLayout({ bindGroupLayouts: [pl] }),
    compute: { module: dev.createShaderModule({ label: 'seamProbe', code: PROBE }), entryPoint: 'main' },
  });
  probeP.catch(() => {});
  const ul = lay1(F, [TX, DP, DP, UB]);
  const um = dev.createShaderModule({ label: 'seamUnder', code: UNDER });
  const underP = dev.createRenderPipelineAsync({
    label: 'seamUnder',
    layout: dev.createPipelineLayout({ bindGroupLayouts: [ul] }),
    vertex: { module: um, entryPoint: 'vs' },
    fragment: { module: um, entryPoint: 'fs', targets: [{ format: ctx.HDR_FORMAT }] },
  });
  underP.catch(() => {});
  const dl = lay1(F, [DP, UB]);
  const dm = dev.createShaderModule({ label: 'seamDown', code: DOWN });
  const downP = dev.createRenderPipelineAsync({
    label: 'seamDown',
    layout: dev.createPipelineLayout({ bindGroupLayouts: [dl] }),
    vertex: { module: dm, entryPoint: 'vs' },
    fragment: { module: dm, entryPoint: 'fs', targets: [{ format: ctx.HDR_FORMAT, writeMask: 0 }] },
    depthStencil: { format: ctx.DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'always' },
  });
  downP.catch(() => {});
  const mix = await dev.createRenderPipelineAsync({
    label: 'seamFade',
    layout: ctx.pipelineLayout(ctx.sceneInputLayout, layout, false),
    vertex: { module, entryPoint: 'vs' },
    fragment: { module, entryPoint: 'fs', targets: [{ format: ctx.HDR_FORMAT }] },
    depthStencil: { format: ctx.DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'always' },
  });
  const probe = await probeP,
    under = await underP,
    down = await downP;
  const ub = dev.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const rb = dev.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const seen = dev.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const X = { w: 0, h: 0, tex: null, group: null, seen };
  const free = () => {
    if (X.tex) for (const t of Object.values(X.tex)) releaseTarget(t);
    X.tex = null;
  };
  const size = (E, sc) => {
    const w = E.width,
      h = E.height;
    if (X.tex && X.w === w && X.h === h && X.sc === sc && X.of === E.targets.color) return;
    free();
    X.w = w;
    X.h = h;
    X.sc = sc;
    X.of = E.targets.color;
    X.bw = Math.ceil(w * sc);
    X.bh = Math.ceil(h * sc);
    const T = GPUTextureUsage;
    const mk = (label) => (label === 'seamPreC' ? (o) => dev.createTexture(o) : (o) => sharedTarget(dev, o));
    const c = (label, W = w, H = h) =>
      mk(label)({
        label,
        size: [W, H],
        format: ctx.HDR_FORMAT,
        usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING | T.COPY_DST,
      });
    const d = (label, W = w, H = h) =>
      mk(label)({
        label,
        size: [W, H],
        format: ctx.DEPTH_FORMAT,
        usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING | T.COPY_DST,
      });
    X.tex = {
      backC: c('seamBackC', X.bw, X.bh),
      backD: d('seamBackD', X.bw, X.bh),
      preD: d('seamPreD'),
      preC: c('seamPreC'),
    };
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
    const g1 = (l, L) =>
      dev.createBindGroup({ layout: l, entries: L.map((resource, binding) => ({ binding, resource })) });
    X.pgroup = g1(pl, [
      E.views.color,
      E.views.depth,
      X.view.preC,
      X.view.preD,
      { buffer: rb },
      { buffer: seen },
      X.view.backC,
      X.view.backD,
    ]);
    X.ugroup = g1(ul, [X.view.backC, X.view.backD, X.view.preD, { buffer: rb }]);
    X.dgroup = g1(dl, [X.view.preD, { buffer: rb }]);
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
      const x = c & 1 ? r[2] + 10 : r[0] - 10,
        y = c & 2 ? top : bot,
        z = c & 4 ? r[3] + 10 : r[1] - 10;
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
  X.scale = () => Math.min(1, Math.max(0.4, +S.cfg.backScale || 1));
  X.run = (draw, enc, fr, E) => {
    const R = rectOf(fr, E);
    if (R[2] <= 0 || R[3] <= 0) return draw();
    const c = S.cfg,
      sc = X.scale();
    size(E, sc);
    const full = [E.width, E.height],
      org = [R[0], R[1]],
      ext = [R[2], R[3]];
    const lay = c.underlay ? 1 : 0;
    dev.queue.writeBuffer(
      ub,
      0,
      new Float32Array([
        c.breakup,
        c.fill,
        c.debug || 0,
        lay,
        c.crisp,
        S.sea.fx && S.sea.look?.fxMotion > 0 && !E.off?.has('fx-motion') && !E.off?.has('fx') ? 200 : 1,
        c.share,
        c.share * c.afterShare,
        sc,
        0,
        0,
        0,
      ]),
    );
    dev.queue.writeBuffer(rb, 0, new Float32Array([...R, lay, sc, 0, 0]));
    if (sc >= 0.999) enc.copyTextureToTexture({ texture: E.targets.depth }, { texture: X.tex.backD }, full);
    enc.copyTextureToTexture({ texture: E.targets.depth }, { texture: X.tex.preD }, full);
    enc.copyTextureToTexture({ texture: E.targets.color, origin: org }, { texture: X.tex.preC, origin: org }, ext);
    let p = enc.beginRenderPass({
      label: 'pierBackdrop',
      colorAttachments: [{ view: X.view.backC, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
      depthStencilAttachment: {
        view: X.view.backD,
        depthLoadOp: sc >= 0.999 ? 'load' : 'clear',
        depthClearValue: 0,
        depthStoreOp: 'store',
      },
    });
    if (sc >= 0.999) p.setScissorRect(...R);
    else {
      const x0 = Math.max(0, Math.floor(R[0] * sc) - 2),
        y0 = Math.max(0, Math.floor(R[1] * sc) - 2);
      const x1 = Math.min(X.bw, Math.ceil((R[0] + R[2]) * sc) + 2),
        y1 = Math.min(X.bh, Math.ceil((R[1] + R[3]) * sc) + 2);
      p.setScissorRect(x0, y0, x1 - x0, y1 - y0);
      p.setViewport(0, 0, Math.min(X.bw, E.width * sc), Math.min(X.bh, E.height * sc), 0, 1);
      p.setPipeline(down);
      p.setBindGroup(0, X.dgroup);
      p.draw(3);
    }
    p.setPipeline(backPipe);
    p.setBindGroup(0, E.globalBG);
    p.setBindGroup(1, E.sceneInputBG);
    p.setBindGroup(2, S.group);
    p.setBindGroup(3, ctx.sharedSvc.bindGroup);
    {
      const [vb, ib, i0, n] = S.backMesh();
      p.setVertexBuffer(0, vb);
      p.setIndexBuffer(ib, 'uint32');
      p.drawIndexed(n, 1, i0);
    }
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
  X.dispose = () => {
    free();
    ub.destroy();
    rb.destroy();
    seen.destroy();
  };
  return X;
}
