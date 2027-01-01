//
export const mkBuf = (d, data, usage) => {
  const b = d.createBuffer({
    size: Math.max(16, (data.byteLength + 3) & ~3) + (usage === 72 ? 16 : 0),
    usage,
    mappedAtCreation: true,
  }); //
  new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  b.unmap();
  return b;
};
const U = { V: 32, I: 16, U: 64, S: 128, CD: 8, CS: 4 };
const MIP = /*wgsl*/ `
@group(0) @binding(0) var src: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }
fn tap(p: vec2i, m: vec2i) -> vec4f { return textureLoad(src, min(p, m), 0); }
@fragment fn lin(@builtin(position) q: vec4f) -> @location(0) vec4f {
  let m = vec2i(textureDimensions(src)) - 1; let p = vec2i(q.xy) * 2;
  return 0.25 * (tap(p, m) + tap(p + vec2i(1, 0), m) + tap(p + vec2i(0, 1), m) + tap(p + vec2i(1, 1), m));
}
@fragment fn sq(@builtin(position) q: vec4f) -> @location(0) vec4f {
  let m = vec2i(textureDimensions(src)) - 1; let p = vec2i(q.xy) * 2;
  let a = tap(p, m); let b = tap(p + vec2i(1, 0), m); let c = tap(p + vec2i(0, 1), m); let e = tap(p + vec2i(1, 1), m);
  return vec4f(sqrt(0.25 * (a.rgb * a.rgb + b.rgb * b.rgb + c.rgb * c.rgb + e.rgb * e.rgb)), 0.25 * (a.a + b.a + c.a + e.a));
}`;
const cache = new WeakMap();
function shared(d) {
  let c = cache.get(d);
  if (c) return c;
  const mod = d.createShaderModule({ code: MIP });
  const bgl = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: 2, texture: { sampleType: 'float' } }] });
  const layout = d.createPipelineLayout({ bindGroupLayouts: [bgl] });
  const mk = (e, f) =>
    d.createRenderPipeline({
      layout,
      vertex: { module: mod, entryPoint: 'vs' },
      fragment: { module: mod, entryPoint: e, targets: [{ format: f }] },
    });
  c = { bgl, lin: mk('lin', 'rgba8unorm'), sq: mk('sq', 'rgba8unorm'), mk, enc: null };
  cache.set(d, c);
  return c;
}
export function flush(d) {
  const c = cache.get(d);
  if (c?.enc) {
    d.queue.submit([c.enc.finish()]);
    c.enc = null;
  }
}
export function mipTexture(d, w, h, data, label, kind = 'lin', layers = 1) {
  const c = shared(d),
    levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
  const t = d.createTexture({
    label,
    size: [w, h, layers],
    format: 'rgba8unorm',
    mipLevelCount: levels,
    usage: 4 | 2 | 16,
  });
  const bytes = ArrayBuffer.isView(data)
    ? new Uint8Array(data.buffer, data.byteOffset, w * h * 4 * layers)
    : Uint8Array.from(data);
  d.queue.writeTexture({ texture: t }, bytes, { bytesPerRow: w * 4, rowsPerImage: h }, [w, h, layers]);
  if (levels > 1) {
    c.enc ||= d.createCommandEncoder();
    for (let z = 0; z < layers; z++) {
      let prev = t.createView({
        dimension: '2d',
        baseMipLevel: 0,
        mipLevelCount: 1,
        baseArrayLayer: z,
        arrayLayerCount: 1,
      });
      for (let l = 1; l < levels; l++) {
        const v = t.createView({
          dimension: '2d',
          baseMipLevel: l,
          mipLevelCount: 1,
          baseArrayLayer: z,
          arrayLayerCount: 1,
        });
        const p = c.enc.beginRenderPass({ colorAttachments: [{ view: v, loadOp: 'clear', storeOp: 'store' }] });
        p.setPipeline(c[kind]);
        p.setBindGroup(0, d.createBindGroup({ layout: c.bgl, entries: [{ binding: 0, resource: prev }] }));
        p.draw(3);
        p.end();
        prev = v;
      }
    }
  }
  return t;
}
export function basis(L) {
  const l = Math.hypot(...L),
    f = L.map((v) => -v / l);
  let up = Math.abs(f[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0];
  let x = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]];
  const xl = Math.hypot(...x);
  x = x.map((v) => v / xl);
  const y = [x[1] * f[2] - x[2] * f[1], x[2] * f[0] - x[0] * f[2], x[0] * f[1] - x[1] * f[0]];
  return { x, y, f };
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function fitOrtho(L, boxes, deep, N, pad = 0.02) {
  const B = basis(L);
  const ext = (list) => {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (const b of list)
      for (let i = 0; i < 8; i++) {
        const p = [i & 1 ? b.hi[0] : b.lo[0], i & 2 ? b.hi[1] : b.lo[1], i & 4 ? b.hi[2] : b.lo[2]];
        [B.x, B.y, B.f].forEach((a, k) => {
          const v = dot(a, p);
          lo[k] = Math.min(lo[k], v);
          hi[k] = Math.max(hi[k], v);
        });
      }
    return { lo, hi };
  };
  const e = ext(boxes),
    g = ext(deep || boxes);
  const size = Math.max(e.hi[0] - e.lo[0], e.hi[1] - e.lo[1], 0.5) * (1 + pad),
    ts = size / N;
  const cx = Math.round((e.lo[0] + e.hi[0]) / 2 / ts) * ts,
    cy = Math.round((e.lo[1] + e.hi[1]) / 2 / ts) * ts;
  const z0 = Math.min(g.lo[2], e.lo[2]) - 1,
    z1 = Math.max(g.hi[2], e.hi[2]) + 1,
    range = z1 - z0;
  const s = 2 / size,
    m = new Float32Array(16);
  for (let i = 0; i < 3; i++) {
    m[i * 4] = B.x[i] * s;
    m[i * 4 + 1] = B.y[i] * s;
    m[i * 4 + 2] = B.f[i] / range;
  }
  m[12] = -cx * s;
  m[13] = -cy * s;
  m[14] = -z0 / range;
  m[15] = 1;
  return { m, ts, range, N, size };
}
const DEPTH = /*wgsl*/ `
@group(0) @binding(0) var<uniform> M: mat4x4f;
@vertex fn vs(@location(0) p: vec3f) -> @builtin(position) vec4f { return M * vec4f(p, 1.0); }`;
export function depthPipe(d, stride) {
  const c = shared(d);
  c.depth ||= {};
  if (!c.depth[stride]) {
    const mod = d.createShaderModule({ code: DEPTH });
    c.depth[stride] = d.createRenderPipeline({
      layout: 'auto',
      vertex: {
        module: mod,
        entryPoint: 'vs',
        buffers: [{ arrayStride: stride, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }],
      },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    });
  }
  return c.depth[stride];
}
export function drawDepth(d, enc, view, m, draws, stride, trash) {
  const pipe = depthPipe(d, stride),
    ub = mkBuf(d, m, U.U);
  trash?.push(ub);
  const bg = d.createBindGroup({
    layout: pipe.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: ub } }],
  });
  const p = enc.beginRenderPass({
    colorAttachments: [],
    depthStencilAttachment: { view, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
  });
  p.setPipeline(pipe);
  p.setBindGroup(0, bg);
  for (const r of draws) {
    p.setVertexBuffer(0, r.vb);
    p.setIndexBuffer(r.ib, r.fmt || 'uint32');
    p.drawIndexed(r.count, 1, r.first || 0);
  }
  p.end();
  return ub;
}
const AO_CS = (W) => /*wgsl*/ `
struct AU { m: mat4x4f, dir: vec4f, k: vec4f, n: vec4u };
@group(0) @binding(0) var<uniform> au: AU;
@group(0) @binding(1) var<storage, read> vb: array<u32>;
@group(0) @binding(2) var<storage, read_write> acc: array<vec4f>;
@group(0) @binding(3) var dm: texture_depth_2d;
fn oct(w: u32) -> vec3f {
  let e = unpack2x16snorm(w); var n = vec3f(e.x, e.y, 1.0 - abs(e.x) - abs(e.y)); let t = max(-n.z, 0.0);
  n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0); return normalize(n);
}
fn P(i: u32) -> vec3f { let o = i * ${W}u; return vec3f(bitcast<f32>(vb[o]), bitcast<f32>(vb[o + 1u]), bitcast<f32>(vb[o + 2u])); }
@compute @workgroup_size(64) fn accum(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x + g.y * 65535u * 64u; if (i >= au.n.x) { return; }
  let n = oct(vb[i * ${W}u + 3u]); let d = au.dir.xyz; let w = dot(n, d); if (w < 0.08) { return; }
  let p = P(i) + n * au.k.x;
  let c = au.m * vec4f(p, 1.0); let N = vec2f(textureDimensions(dm));
  let uv = vec2f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5) * N;
  var vs = 0.0; var vc = 0.0;
  let slope = au.k.w * min(4.0, sqrt(max(1.0 - w * w, 0.0)) / w);
  for (var t = 0; t < 4; t++) {
    let o = vec2f(f32(t & 1), f32(t >> 1)) - 0.5;
    let q = clamp(vec2i(uv + o), vec2i(0), vec2i(N) - 1);
    let dist = (c.z - textureLoad(dm, q, 0)) * au.dir.w - slope;
    var v = 1.0; var cv = 1.0;
    if (dist > 0.0) { let f = saturate(dist / au.k.y); v = f * f * (3.0 - 2.0 * f) * 0.85 + 0.15 * f; let e = saturate(dist / au.k.z); cv = e * e; }
    vs += v; vc += cv;
  }
  vs *= 0.25; vc *= 0.25;
  let k = w * vs * (1.0 + 0.6 * d.y);
  acc[i * 2u] += vec4f(d * k, w);
  acc[i * 2u + 1u] += vec4f(w * vs, w * vc, 0.0, 0.0);
}
@compute @workgroup_size(64) fn sunAcc(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x + g.y * 65535u * 64u; if (i >= au.n.x) { return; }
  let n = oct(vb[i * ${W}u + 3u]); let d = au.dir.xyz; let w = dot(n, d);
  let p = P(i) + n * au.k.x;
  let c = au.m * vec4f(p, 1.0); let N = vec2f(textureDimensions(dm));
  let uv = vec2f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5) * N;
  var v = 0.0;
  for (var t = 0; t < 9; t++) {
    let o = (vec2f(f32(t % 3), f32(t / 3)) - 1.0) * au.k.y;
    let q = clamp(vec2i(uv + o), vec2i(0), vec2i(N) - 1);
    v += select(0.0, 1.0, (c.z - textureLoad(dm, q, 0)) * au.dir.w < au.k.z);
  }
  acc[i * 2u + 1u].z = v / 9.0;
}`;
const AO_FIN = (W) => /*wgsl*/ `
struct FU2 { n: vec4u, k: vec4f };
@group(0) @binding(0) var<uniform> fu: FU2;
@group(0) @binding(1) var<storage, read_write> vb: array<u32>;
@group(0) @binding(2) var<storage, read> acc: array<vec4f>;
fn oct(w: u32) -> vec3f {
  let e = unpack2x16snorm(w); var n = vec3f(e.x, e.y, 1.0 - abs(e.x) - abs(e.y)); let t = max(-n.z, 0.0);
  n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0); return normalize(n);
}
@compute @workgroup_size(64) fn fin(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x + g.y * 65535u * 64u; if (i >= fu.n.x) { return; }
  let o = i * ${W}u; let n = oct(vb[o + 3u]); let a = acc[i * 2u]; let b = acc[i * 2u + 1u];
  var lit = unpack4x8unorm(vb[o + 5u]); var bt = unpack4x8snorm(vb[o + 6u]);
  let w = max(a.w, 1e-4);
  let sky = select(1.0, b.x / w, a.w > 0.0); let cav = select(1.0, b.y / w, a.w > 0.0);
  if ((fu.n.y & 1u) != 0u) { lit.x = min(lit.x, pow(sky, fu.k.x)); }
  if ((fu.n.y & 2u) != 0u) { lit.y = min(lit.y, cav); }
  if ((fu.n.y & 8u) != 0u) { lit.z = min(lit.z, b.z); }
  if ((fu.n.y & 4u) != 0u) { bt = vec4f(normalize(a.xyz + n * (0.05 * w + 1e-4)), bt.w); }
  vb[o + 5u] = pack4x8unorm(lit); vb[o + 6u] = pack4x8snorm(bt);
}`;
export function gpuOcclusion(d, targets, casters, box, deep, stride, o = {}) {
  if (!targets.length) return;
  const W = stride / 4,
    c = shared(d);
  c.ao ||= {};
  if (!c.ao[W]) {
    const m1 = d.createShaderModule({ code: AO_CS(W) }),
      m2 = d.createShaderModule({ code: AO_FIN(W) });
    const mk = (module, entryPoint) => d.createComputePipeline({ layout: 'auto', compute: { module, entryPoint } });
    c.ao[W] = { accum: mk(m1, 'accum'), sun: mk(m1, 'sunAcc'), fin: mk(m2, 'fin') };
  }
  const A = c.ao[W],
    K = o.dirs || 64,
    N = o.res || 2048,
    trash = [];
  const tex = d.createTexture({ size: [N, N], format: 'depth32float', usage: 16 | 4 }),
    view = tex.createView();
  const accs = targets.map((t) => d.createBuffer({ size: t.count * 32, usage: 128 | 8 }));
  const disp = (p, n) => {
    const g = Math.ceil(n / 64);
    p.dispatchWorkgroups(Math.min(g, 65535), Math.ceil(g / 65535));
  };
  const skyR = o.skyR ?? 10,
    cavR = o.cavR ?? 0.7;
  const anyAO = targets.some((t) => t.flags & 7),
    anySun = targets.some((t) => t.flags & 8);
  const pass = (enc, L, pipe, mask, kk, res) => {
    const F = fitOrtho(L, [box], deep, N);
    drawDepth(d, enc, view, F.m, casters, stride, trash);
    const u = new ArrayBuffer(112),
      f = new Float32Array(u),
      ui = new Uint32Array(u);
    f.set(F.m, 0);
    f.set([...L, F.range], 16);
    targets.forEach((t, i) => {
      if (!(t.flags & mask)) return;
      f.set(kk(F), 20);
      ui[24] = t.count;
      const ub = mkBuf(d, new Uint8Array(u), 64);
      trash.push(ub);
      const p = enc.beginComputePass();
      p.setPipeline(pipe);
      p.setBindGroup(
        0,
        d.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: ub } },
            { binding: 1, resource: { buffer: t.vb } },
            { binding: 2, resource: { buffer: accs[i] } },
            { binding: 3, resource: view },
          ],
        }),
      );
      disp(p, t.count);
      p.end();
    });
  };
  let enc = d.createCommandEncoder();
  if (anyAO)
    for (let i = 0; i < K; i++) {
      const y = 1 - (2 * (i + 0.5)) / K,
        r = Math.sqrt(1 - y * y),
        a = i * 2.39996323;
      pass(enc, [Math.cos(a) * r, y, Math.sin(a) * r], A.accum, 7, (F) => [
        Math.max(F.ts * 1.5, 0.01),
        skyR,
        cavR,
        F.ts,
      ]);
      if (i % 16 === 15) {
        d.queue.submit([enc.finish()]);
        enc = d.createCommandEncoder();
      }
    }
  if (anySun && o.sun)
    pass(enc, o.sun, A.sun, 8, (F) => [
      Math.max(F.ts * 2, o.sunSpread || 0.05),
      Math.max(1, (o.sunSpread || 0.1) / F.ts),
      F.ts * 2,
      F.ts,
    ]);
  targets.forEach((t, i) => {
    const u = new ArrayBuffer(32);
    new Uint32Array(u).set([t.count, t.flags]);
    new Float32Array(u).set([o.gamma ?? 1, 0, 0, 0], 4);
    const ub = mkBuf(d, new Uint8Array(u), 64);
    trash.push(ub);
    const p = enc.beginComputePass();
    p.setPipeline(A.fin);
    p.setBindGroup(
      0,
      d.createBindGroup({
        layout: A.fin.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: ub } },
          { binding: 1, resource: { buffer: t.vb } },
          { binding: 2, resource: { buffer: accs[i] } },
        ],
      }),
    );
    disp(p, t.count);
    p.end();
  });
  d.queue.submit([enc.finish()]);
  d.queue.onSubmittedWorkDone().then(() => {
    tex.destroy();
    for (const b of [...trash, ...accs]) b.destroy();
  });
}
export function shadowStamp(d, tex, mats, draws, box, stride, trash) {
  const N = tex.width,
    pipe = depthPipe(d, stride);
  const head = `@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }
@group(0) @binding(1) var<uniform> O: vec4i;\n`;
  const m1 = d.createShaderModule({
    code:
      head +
      `@group(0) @binding(0) var S: texture_depth_2d;
@fragment fn fs(@builtin(position) q: vec4f) -> @location(0) vec4f { return vec4f(textureLoad(S, vec2i(q.xy) + O.xy, 0)); }`,
  });
  const m2 = d.createShaderModule({
    code:
      head +
      `@group(0) @binding(0) var S: texture_2d<f32>;
@fragment fn fs(@builtin(position) q: vec4f) -> @builtin(frag_depth) f32 { return textureLoad(S, vec2i(q.xy) - O.xy, 0).x; }`,
  });
  const save = d.createRenderPipeline({
    layout: 'auto',
    vertex: { module: m1, entryPoint: 'vs' },
    fragment: { module: m1, entryPoint: 'fs', targets: [{ format: 'r32float' }] },
  });
  const back = d.createRenderPipeline({
    layout: 'auto',
    vertex: { module: m2, entryPoint: 'vs' },
    fragment: { module: m2, entryPoint: 'fs', targets: [] },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'always' },
  });
  const L = [];
  mats.forEach((m, i) => {
    let x0 = 1e9,
      y0 = 1e9,
      x1 = -1e9,
      y1 = -1e9;
    for (let k = 0; k < 8; k++) {
      const x = k & 1 ? box.hi[0] : box.lo[0],
        y = k & 2 ? box.hi[1] : box.lo[1],
        z = k & 4 ? box.hi[2] : box.lo[2];
      const u = ((m[0] * x + m[4] * y + m[8] * z + m[12]) * 0.5 + 0.5) * N,
        v = (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) * 0.5) * N;
      x0 = Math.min(x0, u);
      x1 = Math.max(x1, u);
      y0 = Math.min(y0, v);
      y1 = Math.max(y1, v);
    }
    x0 = Math.max(0, Math.floor(x0) - 2);
    y0 = Math.max(0, Math.floor(y0) - 2);
    x1 = Math.min(N, Math.ceil(x1) + 2);
    y1 = Math.min(N, Math.ceil(y1) + 2);
    if (x1 <= x0 || y1 <= y0) return;
    const view = tex.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 });
    const keep = d.createTexture({ size: [x1 - x0, y1 - y0], format: 'r32float', usage: 16 | 4 }),
      kv = keep.createView();
    const ub = mkBuf(d, new Float32Array(m), 64),
      ob = mkBuf(d, new Int32Array([x0, y0, 0, 0]), 64);
    trash.push(keep, ub, ob);
    const g = (p, v) =>
      d.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: v },
          { binding: 1, resource: { buffer: ob } },
        ],
      });
    L.push({
      view,
      kv,
      r: [x0, y0, x1 - x0, y1 - y0],
      gs: g(save, view),
      gb: g(back, kv),
      gd: d.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: { buffer: ub } }],
      }),
    });
  });
  let cur = false;
  return (on) => {
    if (on === cur || !L.length) return;
    cur = on;
    const e = d.createCommandEncoder();
    for (const l of L) {
      if (on) {
        const p = e.beginRenderPass({ colorAttachments: [{ view: l.kv, loadOp: 'clear', storeOp: 'store' }] });
        p.setPipeline(save);
        p.setBindGroup(0, l.gs);
        p.draw(3);
        p.end();
      }
      const p = e.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view: l.view, depthLoadOp: 'load', depthStoreOp: 'store' },
      });
      p.setScissorRect(...l.r);
      if (on) {
        p.setPipeline(pipe);
        p.setBindGroup(0, l.gd);
        for (const r of draws) {
          p.setVertexBuffer(0, r.vb);
          p.setIndexBuffer(r.ib, 'uint32');
          p.drawIndexed(r.count, 1, r.first || 0);
        }
      } else {
        p.setPipeline(back);
        p.setBindGroup(0, l.gb);
        p.draw(3);
      }
      p.end();
    }
    d.queue.submit([e.finish()]);
  };
}
