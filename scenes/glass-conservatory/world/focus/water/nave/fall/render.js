import { COMMON_WGSL } from '../../../../../engine/shaders/common.js';
import { buffer, shader } from '../../../../../engine/gpu.js';
import { pass, ubuf, OVER, target } from '../../../../../engine/fx/util.js';
import { HEAD, BODY, LOOSE, NL, NR } from './wgsl.js';
import { makeParcels } from './parcels.js';
import { lanes } from './cords.js';
import { NAVE_SPILLS, NAVE_SPOUT, NAVE_FRAME as F, naveLipR, naveExposure } from '../flow.js';

export function bodies() {
  const [m, sh] = NAVE_SPILLS;
  const a0 = m.angle - m.width / 2 / m.r,
    a1 = (sh || m).angle + (sh || m).width / 2 / (sh || m).r,
    ac = m.angle + (m.core * m.width) / 2 / m.r;
  const r = naveLipR(ac) + 0.008,
    from = F.w(Math.sin(ac) * r, m.from[1], Math.cos(ac) * r),
    ax = F.d(Math.cos(ac), -Math.sin(ac)),
    rad = F.d(Math.sin(ac), Math.cos(ac));
  const to = m.coreAt;
  const v0 = [(to[0] - from[0]) / m.time, m.v0[1], (to[2] - from[2]) / m.time];
  return [
    {
      from,
      T: m.time,
      v0,
      l0: (ac - a0) * r,
      r0: (a1 - ac) * r,
      ax,
      rad,
      rise: F.c[1] - 0.006 - from[1],
      curv: 1 / r,
      lead: 0.12,
      bow: 0.02,
      to,
    },
  ];
}

function loose(list) {
  let sd = 777;
  const rnd = () => {
    sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0;
    return sd / 4294967296;
  };
  const E = [];
  let g = 1;
  const grp = (i, kind, n, per, period, b, c, jit = 0) => {
    for (let k = 0; k < n; k++) {
      const ph = rnd(),
        P = period * (1 + jit * rnd());
      g++;
      for (let j = 0; j < per; j++) E.push(i, kind, P, ph, ...b, ...c, g);
    }
  };
  const spill = list.map((s, i) => [s, i]).filter(([s]) => s.kind === 0 && !s.gate);
  const tot = spill.reduce((a, [s]) => a + s.w1 * s.h1, 0) || 1;
  for (const [s, i] of spill) {
    const q = (s.w1 * s.h1) / tot,
      N = (n) => Math.max(1, Math.round(n * q));
    grp(i, 0, N(110), 3, s.T, [0.45, 0.35, 0.2, 0.0025], [0.8, 0, 0]);
    grp(i, 1, N(190), 4, 0.5, [1.0, 1.45, 0.05, 0.0023], [0.7, 0.3, 0]);
    grp(i, 1, N(36), 16, 0.7, [1.2, 1.7, 0.02, 0.0029], [0.4, 1, 0], 1.2);
  }
  const j = list.findIndex((s) => s.kind === 1 && !s.gate);
  if (j >= 0) {
    grp(j, 0, 40, 3, list[j].T, [0.45, 0.35, 0.16, 0.0025], [0.8, 0, 0]);
    grp(j, 1, 40, 4, 0.5, [0.6, 0.85, 0.05, 0.0023], [0.7, 0.3, 0]);
    grp(j, 1, 8, 16, 0.7, [0.7, 1.1, 0.02, 0.0029], [0.4, 1, 0], 1.2);
  }
  return new Float32Array(E);
}

const SPEC = ['u:U:FU', 's:SS:array<LN>', 'a:probeC', 't:bg', 't:dep', 't:detail', 't:parcels'];
const MAXB = {
  color: { srcFactor: 'one', dstFactor: 'one', operation: 'max' },
  alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'max' },
};

export class Falls {
  constructor(r, pour, K, spout) {
    this.r = r;
    this.pour = pour;
    this.K = K;
    const d = (this.d = r.device);
    const B = (this.B = bodies());
    const thread = pour.strands.find((s) => s.r < 0.004 && s.gate <= 0);
    const { list, data } = lanes(B[0], spout || NAVE_SPOUT, thread);
    this.lanes = list;
    this.pt = makeParcels(d);
    this.pv = this.pt.createView();
    this.sb = buffer(d, data, GPUBufferUsage.STORAGE, 'wtrNaveFalls');
    const E = loose(list);
    this.ne = E.length / 12;
    this.eb = buffer(d, E, GPUBufferUsage.STORAGE, 'wtrNaveLoose');
    this.u = new Float32Array(20);
    this.ub = ubuf(d, 80);
    const idx = new Uint16Array(NL * NR * 6);
    let q = 0;
    for (let i = 0; i < NL; i++)
      for (let j = 0; j < NR; j++) {
        const a = i * (NR + 1) + j,
          b = a + NR + 1;
        idx.set([a, a + 1, b, b, a + 1, b + 1], q);
        q += 6;
      }
    this.ib = buffer(d, idx, GPUBufferUsage.INDEX);
    this.ni = idx.length;
    const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    this.bl = d.createBindGroupLayout({
      entries: [
        { buffer: {} },
        { buffer: { type: 'read-only-storage' } },
        { texture: { viewDimension: '2d-array' } },
        { texture: {} },
        { texture: {} },
        { texture: {} },
        { texture: {} },
      ].map((e, binding) => ({ binding, visibility: VF, ...e })),
    });
    const decl = `@group(1) @binding(0) var<uniform> U: FU;\n@group(1) @binding(1) var<storage, read> SS: array<LN>;\n@group(1) @binding(2) var probeC: texture_2d_array<f32>;\n@group(1) @binding(3) var bg: texture_2d<f32>;\n@group(1) @binding(4) var dep: texture_2d<f32>;\n@group(1) @binding(5) var detail: texture_2d<f32>;\n@group(1) @binding(6) var parcels: texture_2d<f32>;\n`;
    const mod = shader(
      d,
      'diagnostic(off, derivative_uniformity);\n' + COMMON_WGSL + decl + HEAD + BODY,
      'wtrNaveBody',
    );
    this.ready = d
      .createRenderPipelineAsync({
        label: 'wtrNaveBody',
        layout: d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, this.bl] }),
        vertex: { module: mod, entryPoint: 'vs' },
        fragment: {
          module: mod,
          entryPoint: 'fs',
          targets: [
            { format: 'rgba16float', blend: OVER },
            { format: 'r8unorm', blend: MAXB },
          ],
        },
        primitive: { topology: 'triangle-list', cullMode: 'back', frontFace: 'ccw' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
      })
      .then(
        (p) => {
          this.pipe = p;
        },
        (e) => console.error('error wtrNaveBody: ' + e.message),
      );
    r.post.ready = Promise.all([r.post.ready, this.ready]);
    this.P = pass(r, 'wtrNaveLoose', [...SPEC, 's:E:array<vec4f>'], LOOSE, {
      head: HEAD,
      vs: 'vs',
      blend: OVER,
      fmt: ['rgba16float', 'r8unorm'],
    });
    this.tune = {
      gain: 1,
      width: 1,
      air: 1,
      wander: 1,
      tear: 1,
      rough: 1,
      shed: 1,
      sun: 1,
      splash: 1,
      fill: 1,
      glass: 1,
      range: 1,
      clear: 1,
      accent: 1,
      taper: 1,
    };
    this.hook();
  }
  get k() {
    return Math.max(0, 1 + this.K.get(-1));
  }
  knob(i) {
    return Math.max(0, 1 + this.K.get(i));
  }
  rect() {
    const M = this.r.viewProj,
      [lo, hi] = this.box;
    let x0 = 1,
      y0 = 1,
      x1 = -1,
      y1 = -1,
      back = 0,
      out = 31;
    for (let i = 0; i < 8; i++) {
      const x = i & 1 ? hi[0] : lo[0],
        y = i & 2 ? hi[1] : lo[1],
        z = i & 4 ? hi[2] : lo[2];
      const w = M[3] * x + M[7] * y + M[11] * z + M[15],
        cx = M[0] * x + M[4] * y + M[8] * z + M[12],
        cy = M[1] * x + M[5] * y + M[9] * z + M[13];
      out &= (cx < -w ? 1 : 0) | (cx > w ? 2 : 0) | (cy < -w ? 4 : 0) | (cy > w ? 8 : 0) | (w < 0.05 ? 16 : 0);
      if (w < 0.05) {
        back++;
        continue;
      }
      x0 = Math.min(x0, cx / w);
      x1 = Math.max(x1, cx / w);
      y0 = Math.min(y0, cy / w);
      y1 = Math.max(y1, cy / w);
    }
    if (out) return null;
    if (back) return [0, 0, 1, 1];
    const c = (v) => Math.min(1, Math.max(0, v));
    return [c(x0 * 0.5 + 0.5), c(0.5 - y1 * 0.5), c(x1 * 0.5 + 0.5), c(0.5 - y0 * 0.5)];
  }
  hook() {
    const p = this.pour;
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (const s of this.lanes)
      for (const t of [0, s.T * 0.5, s.T]) {
        const q = [s.from[0] + s.v0[0] * t, s.from[1] + s.v0[1] * t - 4.905 * t * t, s.from[2] + s.v0[2] * t];
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k], q[k] - 0.45);
          hi[k] = Math.max(hi[k], q[k] + 0.45);
        }
      }
    this.box = [lo, hi];
    const draw0 = (this.draw0 = p.draw);
    p.draw = (enc) => {
      if (this.k <= 0.001 || !this.pipe || !this.P.pipe || !p.probe || !p.P?.pipe || !p.pipe) return draw0.call(p, enc);
      const box = this.rect() || p.rect();
      if (!box) return draw0.call(p, enc);
      this.draw(enc, box);
    };
  }
  draw(enc, box) {
    const r = this.r,
      p = this.pour,
      d = this.d,
      t = this.tune,
      k = (i) => this.knob(i),
      K = p.tune;
    const ex = Math.max(naveExposure(r, r.time ?? r.frameData?.[139] ?? 0), 0.05),
      eg = Math.pow(Math.min(4, Math.max(0.5, 1.35 / ex)), 0.5);
    this.u.set([
      Math.min(1, this.k),
      t.gain * k(0),
      t.width * k(1),
      t.air * k(2),
      t.wander,
      t.tear * k(3),
      t.rough,
      t.shed * k(4),
      t.sun * k(6),
      t.splash * k(5),
      t.fill,
      t.clear,
      t.glass,
      t.range,
      t.accent,
      t.taper,
      eg,
      ex * 1.1,
      0,
      0,
    ]);
    d.queue.writeBuffer(this.ub, 0, this.u);
    p.u.set([
      K.width,
      K.rough,
      K.crinkle,
      K.refl,
      K.trans,
      K.air,
      K.far,
      K.glint,
      K.exp,
      K.spray,
      K.spark,
      K.env,
      0,
      p.nx,
      p.nd,
      K.react,
      ...p.at,
      p.strands.length,
    ]);
    p.u[28] = K.wander;
    p.u[29] = K.live;
    p.u[30] = K.burst;
    p.u[31] = K.body;
    p.u[32] = K.blur;
    p.u[33] = K.runoff;
    p.u[34] = K.thread > 0 ? 1 + ((((p.spill0 ?? 2.8) % 4) + 4) % 4) : 0;
    p.u[35] = K.phys > 0 ? 1 : 0;
    p.u[36] = K.neck;
    p.u[37] = K.bound;
    p.u[38] = K.clear;
    d.queue.writeBuffer(p.ub, 0, p.u);
    r.sceneCopy.run(enc);
    if (!p.mask || p.mask.width !== r.w || p.mask.height !== r.h) {
      p.mask?.destroy();
      p.mask = target(d, r.w, r.h, 'r8unorm');
    }
    p.sc = box;
    p.drawn = true;
    const res = [this.ub, this.sb, p.probe.cv, r.sceneCopy.colorView, r.sceneCopy.depthView, p.dv, this.pv];
    if (this.src !== r.sceneCopy.colorView) {
      this.src = r.sceneCopy.colorView;
      this.bg = d.createBindGroup({
        layout: this.bl,
        entries: res.map((x, binding) => ({ binding, resource: x instanceof GPUBuffer ? { buffer: x } : x })),
      });
    }
    const e = enc.beginRenderPass({
      colorAttachments: [
        { view: r.post.lit.v, loadOp: 'load', storeOp: 'store' },
        { view: p.mask.v, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] },
      ],
      depthStencilAttachment: { view: r.dview, depthLoadOp: 'load', depthStoreOp: 'store' },
    });
    e.setPipeline(this.pipe);
    e.setBindGroup(0, r.frameBG);
    e.setBindGroup(1, this.bg);
    e.setIndexBuffer(this.ib, 'uint16');
    e.drawIndexed(this.ni, this.lanes.length);
    e.end();
    const s = enc.beginRenderPass({
      colorAttachments: [
        { view: r.post.lit.v, loadOp: 'load', storeOp: 'store' },
        { view: p.mask.v, loadOp: 'load', storeOp: 'store' },
      ],
    });
    s.setBindGroup(0, r.frameBG);
    s.setPipeline(this.P.pipe);
    s.setBindGroup(1, this.P.memo([...res, this.eb]));
    s.draw(6, this.ne);
    const n = p.nx + p.nd;
    if (n) {
      s.setPipeline(p.P.pipe);
      s.setBindGroup(
        1,
        p.P.memo([p.ub, p.sb, p.probe.cv, r.sceneCopy.colorView, r.sceneCopy.depthView, p.dv, p.eb, p.xb, p.db]),
      );
      s.draw(6, n);
    }
    s.end();
  }
  dispose() {
    if (this.draw0) this.pour.draw = this.draw0;
    for (const b of [this.sb, this.eb, this.ub, this.ib, this.pt]) b?.destroy();
  }
}
