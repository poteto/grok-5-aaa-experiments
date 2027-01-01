import { buffer, shader } from '../../../engine/gpu.js';
import * as W from '../../sprays/wgsl.js';

const SW = 28;

function sources() {
  const cull = W.CULL,
    at = cull.indexOf('@compute @workgroup_size(64) fn main(');
  const ras = W.RASTER,
    b0 = ras.indexOf('struct Leaf {'),
    b1 = ras.indexOf('@group(1) @binding(3) var<storage, read> poses');
  if (at < 0 || b0 < 0 || b1 < 0 || !/fn air\(/.test(cull) || !/fn carry\(/.test(cull) || !/fn posed\(/.test(ras))
    return null;
  const pose =
    cull.slice(0, at) +
    /* wgsl */ `
@compute @workgroup_size(64) fn dfPose(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= U.n.x) { return; }
  let i = list[U.n.y + g.x].x;
  let sp = sprays[i];
  var P: Pose;
  draftCast = 1.0;
  let k = bitcast<f32>(list[U.n.y + g.x].y);
  P.d = air(sp, U.t.x) * k; P.c = carry(sp, U.t.x) * k;
  poses[i] = P;
}`;
  const draw =
    ras.slice(b0, b1) +
    /* wgsl */ `
@group(1) @binding(3) var<storage, read> poses: array<Pose>;
@group(1) @binding(4) var<storage, read> list: array<vec2u>;
struct SsvPass { m: mat4x4f, p: vec4f };
@group(3) @binding(0) var<uniform> ssvPass: SsvPass;
@group(3) @binding(1) var ssvFirst: texture_depth_2d;
@fragment fn peel(@builtin(position) c: vec4f) { if (c.z < textureLoad(ssvFirst, vec2i(c.xy), 0)) { discard; } }
@vertex fn vs(@location(0) tv: vec2f, @builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let e = list[ii]; let j = vi / 4u;
  if (j >= (e.y & 31u)) { return vec4f(2.0, 2.0, 2.0, 1.0); }
  let si = e.y >> 5u; let sp = sprays[si]; let P = poses[si];
  let b = posed(bladeOf(leaves[e.x + j], sp), sp, P.d, P.c, 0.0, 1.0);
  return ssvPass.m * vec4f(bladePt(b, 0.0, tv.x, tv.y, pals[b.pal].g.x), 1.0);
}`;
  return { pose, draw };
}

export function compileSprays(r) {
  const src = sources();
  if (!src) return Promise.resolve(null);
  const d = r.device,
    SS = GPUShaderStage;
  const L = (e) => d.createBindGroupLayout({ entries: e });
  const ro = (b, v) => ({ binding: b, visibility: v, buffer: { type: 'read-only-storage' } });
  const rw = (b) => ({ binding: b, visibility: SS.COMPUTE, buffer: { type: 'storage' } });
  const cl = L([
    { binding: 0, visibility: SS.COMPUTE, buffer: {} },
    ro(1, SS.COMPUTE),
    rw(2),
    rw(3),
    rw(4),
    ro(5, SS.COMPUTE),
  ]);
  const rl = L([0, 1, 2, 3, 4].map((b) => ro(b, SS.VERTEX))),
    empty = L([]);
  const cm = shader(d, src.pose, 'follow.pose'),
    vm = shader(d, src.draw, 'follow.cast');
  return Promise.all([
    d.createComputePipelineAsync({
      label: 'follow.pose',
      layout: d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, cl] }),
      compute: { module: cm, entryPoint: 'dfPose' },
    }),
    d.createRenderPipelineAsync({
      label: 'follow.cast',
      layout: d.createPipelineLayout({ bindGroupLayouts: [empty, rl, empty, r.shadows.passLayout] }),
      vertex: {
        module: vm,
        entryPoint: 'vs',
        buffers: [{ arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] }],
      },
      fragment: { module: vm, entryPoint: 'peel', targets: [] },
      depthStencil: {
        format: 'depth16unorm',
        depthWriteEnabled: true,
        depthCompare: 'less-equal',
        depthBias: 1,
        depthBiasSlopeScale: 1.0,
      },
    }),
  ]).then(([pose, draw]) => ({ cl, rl, pose, draw }));
}

export function sprayCasters(r, C, G, share, gain = 1) {
  const d = r.device,
    BU = GPUBufferUsage,
    K = C.K,
    S = K.S,
    U = K.SU,
    fit = r.shadows.fit;
  const Wm = fit.W / 2,
    Hm = fit.H / 2,
    tx = fit.texel * 2;
  const move = [],
    k = new Float32Array(K.ns),
    pu = new Float32Array(K.ns),
    pv = new Float32Array(K.ns);
  const row = (w, o) => w[0] * S[o] + w[1] * S[o + 1] + w[2] * S[o + 2] + w[3];
  for (let i = 0; i < K.ns; i++) {
    const o = i * SW;
    if (!U[o + 9]) continue;
    const flex = S[o + 3] > 0 || U[o + 10] !== 0xffffffff;
    const s = flex ? share(i, S[o + 20], S[o + 21], S[o + 22], S[o + 23]) : 0;
    pu[i] = row(fit.rowU, o + 20) * Wm;
    pv[i] = row(fit.rowV, o + 20) * Hm;
    if (s > 0.02) {
      k[i] = s;
      move.push(i);
    }
  }
  if (!move.length) return null;
  const batches = (ids) => {
    let n = 0;
    for (const i of ids) n += Math.ceil(U[i * SW + 9] / W.BATCH);
    const A = new Uint32Array(Math.max(1, n) * 2);
    let w = 0,
      leaves = 0;
    for (const i of ids) {
      const f0 = U[i * SW + 8],
        c = U[i * SW + 9];
      leaves += c;
      for (let j = 0; j < c; j += W.BATCH) {
        A[w++] = f0 + j;
        A[w++] = (Math.min(W.BATCH, c - j) | (i << 5)) >>> 0;
      }
    }
    return { A, n, leaves };
  };
  const trash = [],
    keep = (b) => (trash.push(b), b);
  const poses = keep(d.createBuffer({ size: Math.max(1, K.ns) * 80, usage: BU.STORAGE }));
  const zero = keep(d.createBuffer({ size: Math.max(1, K.ns) * 80, usage: BU.STORAGE }));
  const args = keep(d.createBuffer({ size: 96, usage: BU.STORAGE }));
  const NU = Math.max(192, C.cud?.byteLength || 0),
    cu = keep(d.createBuffer({ size: NU, usage: BU.UNIFORM | BU.COPY_DST })),
    cud = new ArrayBuffer(NU),
    cf = new Float32Array(cud),
    ci = new Uint32Array(cud);
  const bg = (layout, res) =>
    d.createBindGroup({ layout, entries: res.map((buffer, binding) => ({ binding, resource: { buffer } })) });
  const base = [C.leaves, C.sprays, C.pals],
    t = C.tpl[0];
  const set = (ids, P) => {
    const B = batches(ids),
      buf = keep(buffer(d, B.A, BU.STORAGE));
    return { n: B.n, leaves: B.leaves, bg: bg(G.rl, [...base, P, buf]) };
  };
  const draw = (p, s) => {
    if (!s.n) return;
    p.setPipeline(G.draw);
    p.setBindGroup(1, s.bg);
    p.setVertexBuffer(0, t.vb);
    p.setIndexBuffer(t.ib, 'uint16');
    p.drawIndexed(t.i.length, s.n);
  };
  const near = (i, x, y, N, pad) => {
    const m = (S[i * SW + 23] + pad) / tx;
    return pu[i] + m > x && pu[i] - m < x + N && pv[i] + m > y && pv[i] - m < y + N;
  };
  const api = {
    moving: move.length,
    gain,
    pick: null,
    window(x, y, N) {
      const all = move.filter((i) => near(i, x, y, N, 0.3)),
        ids = api.pick ? api.pick(all) : all;
      const on = new Set(ids),
        rest = [];
      for (let i = 0; i < K.ns; i++) if (U[i * SW + 9] && !on.has(i) && near(i, x, y, N, 0.5)) rest.push(i);
      const off = set(rest, zero);
      const B = batches(ids),
        I = new Uint32Array(Math.max(1, ids.length) * 2),
        F = new Float32Array(I.buffer);
      ids.forEach((i, j) => {
        I[j * 2] = i;
        F[j * 2 + 1] = k[i];
      });
      const lb = keep(buffer(d, B.A, BU.STORAGE)),
        ib = keep(buffer(d, I, BU.STORAGE));
      const w = {
        n: B.n,
        leaves: B.leaves,
        count: ids.length,
        bg: bg(G.rl, [...base, poses, lb]),
        cbg: bg(G.cl, [cu, C.sprays, poses, args, ib, C.actB]),
        still: (p) => draw(p, off),
        pose(enc, time) {
          if (!w.count) return;
          cf[28] = time;
          cf[29] = time;
          cf[30] = (C.tune?.wind ?? 1) * api.gain;
          ci[36] = w.count;
          ci[37] = 0;
          d.queue.writeBuffer(cu, 0, cud);
          const p = enc.beginComputePass();
          p.setPipeline(G.pose);
          p.setBindGroup(0, r.frameBG);
          p.setBindGroup(1, w.cbg);
          p.dispatchWorkgroups(Math.ceil(w.count / 64));
          p.end();
        },
        draw(p) {
          draw(p, w);
        },
      };
      return w;
    },
    dispose() {
      for (const b of trash) b.destroy();
    },
  };
  return api;
}
