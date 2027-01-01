//
import { templates, build } from './geo.js';
import { loadMaps } from './maps.js';
import { shadeWGSL } from './shade.js';
import { buildHut } from './hut.js';
import { attachWear } from '../../../core/tex2/track/index.js';

const IW = 20;
export function drawTrack(ctx, T, lib) {
  const t0 = performance.now(),
    dev = ctx.device,
    site = T.W.site;
  const maps = loadMaps(ctx);
  const tpl = templates(),
    B = build(T, tpl),
    G = tpl.G,
    R = tpl.T;
  //
  const keys = [...new Set(B.ch.flatMap((c) => [...c.inst.keys()]))].sort();
  let n = 2;
  for (const c of B.ch) for (const a of c.inst.values()) n += a.length / IW;
  const I = new Float32Array(n * IW);
  I.set([0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0]);
  n = 2;
  const H = T.hut,
    hut = H ? G.range(() => buildHut(G, H)) : [0, 0];
  if (H) I.set([...H.A, 0, ...H.U, H.s, 0, 1, 0, H.l, ...H.V, 0, 0, 0, 0, 0], IW);
  const groups = keys.map((k) => {
    const m = k.match(/([a-z]+)(\d?)/),
      kind = m[1],
      hi = m[2] ? R[kind][+m[2]] : R[kind],
      lo = R[kind + 'Lo'] || hi;
    const g = { kind, hi, lo, runs: [] };
    B.ch.forEach((c, ci) => {
      const a = c.inst.get(k);
      if (!a) return;
      I.set(a, n * IW);
      g.runs.push([ci, n, a.length / IW]);
      n += a.length / IW;
    });
    return g;
  });
  //
  const nh = Math.ceil((T.s1 - T.s0) / 2) + 2,
    i0 = Math.round(B.ties[0].s / 0.56) - 2,
    nt = Math.round(B.ties.at(-1).s / 0.56) - i0 + 3;
  const tab = new Float32Array((nh + nt * 2) * 4);
  for (let i = 0; i < nh; i++) {
    const f = site.F(T.s0 + i * 2 + 1);
    tab.set([f.H[0], f.H[2], f.p[1], 0], i * 4);
  }
  for (let i = 0; i < nt; i++) tab.set([1e5, 0, 0, 0, 0, -9, 0, 0], (nh + i * 2) * 4);
  for (const t of B.ties)
    tab.set([t.s, t.l, t.yaw, t.hl, t.hw, t.top, 0, 0], (nh + (Math.round(t.s / 0.56) - i0) * 2) * 4);
  const U = new Float32Array([T.s0, T.s1, i0, nt, 1, 0.92, nh, 1, 1.0, 0.75, 0.9, 0]);
  const ub = dev.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  dev.queue.writeBuffer(ub, 0, U);
  const K2 = attachWear(ctx, T, B, tab, maps);
  if (K2) {
    U[11] = K2.base;
    dev.queue.writeBuffer(ub, 44, U, 11, 1);
  }
  const ibuf = ctx.buffer(I, GPUBufferUsage.STORAGE),
    tbuf = K2 ? K2.tbuf : ctx.buffer(tab, GPUBufferUsage.STORAGE);
  const vb = ctx.buffer(new Float32Array(G.v), GPUBufferUsage.VERTEX),
    ib = ctx.buffer(new Uint32Array(G.i), GPUBufferUsage.INDEX);
  const smp = dev.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 8,
  });
  const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
    FR = GPUShaderStage.FRAGMENT;
  const bgl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VF, buffer: {} },
      { binding: 1, visibility: VF, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: VF, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: FR, texture: { viewDimension: '2d-array' } },
      { binding: 4, visibility: FR, sampler: {} },
      ...(K2 ? K2.layout : []),
    ],
  });
  const bg = dev.createBindGroup({
    layout: bgl,
    entries: [{ buffer: ub }, { buffer: ibuf }, { buffer: tbuf }, maps.view, smp]
      .map((resource, binding) => ({ binding, resource }))
      .concat(K2 ? K2.entries : []),
  });
  const layout = [
    { arrayStride: 48, attributes: [0, 1, 2].map((i) => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' })) },
  ];
  const reach = {
    tie: [16, 400],
    seat: [14, 70],
    joint: [25, 200],
    stone: [26, 26],
    hero: [12, 12],
    coal: [26, 26],
    spill: [45, 45],
  };
  const dist = new Float32Array(B.ch.length);
  const stats = { tris: 0, draws: 0, stones: B.count, ms: 0 };
  const out = { T, stats, maps };
  const prep = (view) => {
    const k = 1300 / (view.pxScale || 1300),
      cam = view.camPos;
    if (Math.abs(k - U[7]) > 0.02) {
      U[7] = k;
      dev.queue.writeBuffer(ub, 28, U, 7, 1);
    }
    B.ch.forEach((c, i) => {
      let vis = true;
      for (const p of view.planes || [])
        if (p[0] * c.c[0] + p[1] * c.c[1] + p[2] * c.c[2] + p[3] < -7) {
          vis = false;
          break;
        }
      dist[i] = vis ? Math.max(0, Math.hypot(c.c[0] - cam[0], c.c[1] - cam[1], c.c[2] - cam[2]) - 5) * k : 1e9;
    });
  };
  const bind = (p) => {
    p.setVertexBuffer(0, vb);
    p.setIndexBuffer(ib, 'uint32');
  };
  const main = ctx.addDrawable({
    label: 'wear.track',
    code: shadeWGSL(lib, !!K2),
    vertexBuffers: layout,
    bindGroupLayout: bgl,
    bindGroup: bg,
    cullMode: 'none',
    order: -2,
    draw(p, view) {
      if (view.kind !== 'main') return;
      bind(p);
      prep(view);
      let tris = 0,
        dr = 0;
      const D = (r, cnt = 1, first = 0) => {
        if (r[1]) {
          p.drawIndexed(r[1], cnt, r[0], 0, first);
          tris += (r[1] / 3) * cnt;
          dr++;
        }
      };
      B.ch.forEach((c, i) => {
        if (dist[i] < 1e8) D(dist[i] < 25 ? c.rail0 : c.rail1);
      });
      for (const g of groups) {
        const [a, b] = reach[g.kind];
        let cur = null,
          st = 0,
          cnt = 0;
        for (const [ci, f, m] of g.runs) {
          const d = dist[ci],
            r = d < a ? g.hi : d < b ? g.lo : null;
          if (r && r === cur && f === st + cnt) {
            cnt += m;
            continue;
          }
          if (cur) D(cur, cnt, st);
          cur = r;
          st = f;
          cnt = m;
        }
        if (cur) D(cur, cnt, st);
      }
      if (H && !(view.planes || []).some((q) => q[0] * H.A[0] + q[1] * H.A[1] + q[2] * H.A[2] + q[3] < -6))
        D(hut, 1, 1);
      B.ch.forEach((c, i) => {
        if (dist[i] < 1e8) D(c.bed);
      });
      stats.tris = tris;
      stats.draws = dr;
    },
  });
  stats.ms = performance.now() - t0;
  out.ready = Promise.all([maps.ready, ctx.engine?.joined ? null : main.job]);
  out.dispose = () => {
    for (const d of [main]) {
      d.hidden = true;
      const j = ctx.engine.drawables.indexOf(d);
      if (j >= 0) ctx.engine.drawables.splice(j, 1);
    }
    [ub, ibuf, tbuf, vb, ib].forEach((b) => b.destroy());
  };
  return out;
}
