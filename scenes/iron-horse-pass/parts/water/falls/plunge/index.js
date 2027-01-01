import { layPlunge, fromHalf, RIVER } from './river.js';
import { plungeShade } from './shade.js';
import * as S from './shaders.js';
import { VOL } from './noise.js';
import { toHalf } from '../../util.js';
import { buildTracers } from './tracers.js';
import {
  tierOf,
  layoutOf,
  mainOf,
  boilCells,
  ragOf,
  veilOf,
  filmViews,
  farRange,
  wallsOf,
  NCOL,
  NCELL,
} from './layout.js';
import { NP, loadPlumes, plumePlan } from './cloud.js';

const ASSET = 'water-falls-plunge.bin';
let dataP = null,
  plumeP = null;
const LIVE = { spray: 1, sprayHeight: 1, churn: 1, churnBright: 1, mist: 1, foam: 1, presence: 1 };
const live = () => (globalThis.PLUNGE = Object.assign({}, LIVE, globalThis.PLUNGE));
const LOWK = {
  ghigh: 0.68,
  gnear: 0.9,
  pcap: 0.42,
  mtau: 0.6,
  mplume: 1.4,
  ggain: 1.2,
  gfloor: 0.3,
  gside: -0.08,
  soft: 1.4,
  vthin: 0.85,
  vamt: 0.4,
  edge: 0.88,
  pover: 0,
  reachX: 18,
  reachZ: 20,
  linger: 0.15,
  edgeW: 0.32,
  seam: 0.3,
};
function catchField(H) {
  const dev = H.dev,
    own = Object.prototype.hasOwnProperty.call(dev, 'createTexture'),
    ct = dev.createTexture,
    n = H.B.layers.length;
  const undo = () => {
    if (dev.createTexture === hook) {
      if (own) dev.createTexture = ct;
      else delete dev.createTexture;
    }
  };
  const hook = function (d) {
    const t = ct.call(dev, d);
    if (d?.size?.[0] === H.C.NX && d.size[1] === H.C.NZ && d.size[2] === n && d.format === 'rgba16float') {
      H.shared.plungeField = t;
      undo();
    }
    return t;
  };
  try {
    dev.createTexture = hook;
    setTimeout(undo, 20000);
  } catch {}
}
async function gunzip(raw) {
  const hd = new Uint8Array(raw, 0, 2);
  return hd[0] === 0x1f && hd[1] === 0x8b
    ? new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : raw;
}
async function loadData(H) {
  const raw = await gunzip(await H.load(ASSET));
  const n = new Uint32Array(raw, 0, 1)[0],
    meta = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n))),
    base = 4 + n;
  const blob = (k, T) => new T(raw, base + meta.blobs[k][0], meta.blobs[k][1] / T.BYTES_PER_ELEMENT);
  return {
    meta,
    fields: fromHalf(blob('fields', Uint16Array)),
    cars: blob('cars', Uint32Array),
    keys: blob('keys', Uint32Array),
    occ: blob('occ', Uint8Array),
    trace: meta.blobs.trace ? blob('trace', Float32Array) : null,
  };
}
const data = (H) => (dataP ||= loadData(H));
const plans = new WeakMap();
const planOf = (H, M) => {
  if (!plans.has(M))
    plans.set(
      M,
      filmViews(H, layoutOf(M)).then((v) => plumePlan(M, H, v)),
    );
  return plans.get(M);
};

export default {
  name: 'plunge',
  order: 20,
  async load(H) {
    const D = await data(H);
    while (H.B.layers.length < 8) H.B.layers.push(new Uint16Array(H.C.NX * H.C.NZ * 4));
    try {
      if (H.param('plRiver', 1)) H.shared.plunge = { meta: D.meta, ...layPlunge(H, D), corr: D.corr, knobs: D.knobs };
    } finally {
      while (H.B.layers.length < 11) H.B.layers.push(new Uint16Array(H.C.NX * H.C.NZ * 4));
    }
    live();
    if (D.knobs) catchField(H);
    try {
      if (D.meta.plan) {
        const PP = await planOf(H, D.meta);
        H.shared.plungeMist = { plumes: PP.shared };
      }
    } catch (e) {
      console.warn('plunge: no plume plan', e);
    }
  },
  shade: plungeShade,
  async init(H) {
    try {
      return await build(H, await data(H));
    } finally {
      dataP = null;
    }
  },
  build,
  loadData,
};
function fillSeam(D) {
  const M = D.meta,
    P = M.plan,
    n0 = M.groups[0];
  if (!P || n0 < 32) return D;
  const nk = M.nk,
    ext = M.qhi.map((v, i) => v - M.qlo[i]),
    [x0, x1] = P.x,
    nb = P.z.length,
    bw = (x1 - x0) / nb;
  const pos = (a) => [
    M.qlo[0] + ((a & 2047) / 2047) * ext[0],
    M.qlo[1] + (((a >>> 11) & 1023) / 1023) * ext[1],
    M.qlo[2] + ((a >>> 21) / 2047) * ext[2],
  ];
  const q = (v, i, m) => Math.max(0, Math.min(m, Math.round(((v - M.qlo[i]) / ext[i]) * m)));
  const bins = Array.from({ length: nb }, () => []),
    src = [];
  for (let i = 0; i < n0; i++) {
    {
      const m = ((D.cars[4 * i + 1] >>> 24) / 255) * 2;
      if (m > 1.7 || m < 0.7) continue;
    }
    const p = pos(D.keys[2 * i * nk]),
      b = Math.floor((p[0] - x0) / bw);
    if (b >= 0 && b < nb) bins[b].push(i);
    src.push(i);
  }
  if (!src.length) return D;
  const want = (src.length / (x1 - x0)) * bw * 0.35,
    LY = layoutOf(M);
  let s = 977;
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const add = [];
  for (let b = 0; b < nb; b++) {
    const edge = b === 0 || b === nb - 1 ? 0.7 : 1,
      e = LY.eAt(x0 + (b + 0.5) * bw),
      need =
        Math.round(
          want *
            edge *
            (0.3 + 1.0 * e) *
            (e < 0.12 ? 0.3 : 1) *
            (0.6 + 0.8 * (0.5 + 0.5 * Math.sin(b * 1.7 + 0.4 * Math.sin(b)))) +
            rnd() -
            0.5,
        ) - bins[b].length;
    for (let j = 0; j < need; j++) {
      const x = x0 + (b + rnd()) * bw;
      add.push({
        i: src[Math.floor(rnd() * src.length)],
        x,
        z: LY.zAt(x) + 1 + 3.5 * rnd(),
        e,
        t: (j + rnd()) / need,
        r: rnd(),
        r2: rnd(),
      });
    }
  }
  if (!add.length) return D;
  const order = [];
  for (let i = 0; i < n0; i++) order.push([D.cars[4 * i] & 65535, i, null]);
  for (const a of add) order.push([Math.floor(a.t * 65535), a.i, a]);
  order.sort((a, b) => a[0] - b[0]);
  const cars = new Uint32Array(D.cars.length + add.length * 4),
    keys = new Uint32Array(D.keys.length + add.length * nk * 2);
  order.forEach(([t, i, a], o) => {
    cars.set(D.cars.subarray(4 * i, 4 * i + 4), 4 * o);
    keys.set(D.keys.subarray(2 * i * nk, 2 * (i + 1) * nk), 2 * o * nk);
    if (!a) return;
    const p0 = pos(D.keys[2 * i * nk]);
    cars[4 * o] = ((cars[4 * o] & 0xffff0000) | t) >>> 0;
    cars[4 * o + 2] = ((cars[4 * o + 2] & 255) | (Math.floor(a.r * 65535) << 8)) >>> 0;
    const hgt = Math.round((((1.2 + 3.0 * a.r2 * a.r2) * (0.7 + 0.5 * a.e)) / 8) * 255);
    cars[4 * o + 3] = ((cars[4 * o + 3] & 0xff00ff00) | hgt | (Math.round(128 + (a.r - 0.5) * 80) << 16)) >>> 0;
    for (let k = 0; k < nk; k++) {
      const w = 2 * (o * nk + k),
        p = pos(keys[w]);
      keys[w] =
        (q(a.x + p[0] - p0[0], 0, 2047) | (q(p[1], 1, 1023) << 11) | (q(a.z + p[2] - p0[2], 2, 2047) << 21)) >>> 0;
    }
  });
  cars.set(D.cars.subarray(4 * n0), 4 * order.length);
  keys.set(D.keys.subarray(2 * n0 * nk), 2 * order.length * nk);
  return { ...D, cars, keys, meta: { ...M, groups: [order.length, ...M.groups.slice(1)] } };
}

async function build(H, D0) {
  const D = fillSeam(D0);
  const dev = H.dev,
    M = D.meta,
    own = [],
    keep = (o) => (own.push(o), o);
  const TI = tierOf(M, H),
    look = { ...S.KNOBS, ...(TI.low ? LOWK : {}), ...(M.knobs || {}) };
  for (const k in look) look[k] = H.param('plunge.' + k, look[k]);
  const names = Object.keys(S.KNOBS);
  const buf = (d, u = 128) => keep(H.ctx.buffer(d, u));
  const NU = 32 + 32 + names.length + 8 + S.LAYN,
    ub = new ArrayBuffer(NU * 4),
    uf = new Float32Array(ub),
    uu = new Uint32Array(ub);
  const ubo = keep(dev.createBuffer({ size: ub.byteLength, usage: 72 }));
  const A = M.air,
    [nx, ny] = A.n;
  const TAIL = S.LINGER,
    pres = H.param('plunge.presence', 1);
  const total = M.groups.reduce((a, b) => a + b, 0),
    g0 = [];
  let acc = 0;
  for (const g of M.groups) {
    g0.push(acc);
    acc += g;
  }
  const t0 = new Float32Array(total);
  for (let i = 0; i < total; i++) t0[i] = ((D.cars[4 * i] & 65535) / 65535) * M.loop;
  const lower = (g, t) => {
    let a = g0[g],
      b = g0[g] + M.groups[g];
    while (a < b) {
      const m = (a + b) >> 1;
      if (t0[m] < t) a = m + 1;
      else b = m;
    }
    return a;
  };
  const ranges = (t) => {
    const r = [];
    for (let g = 0; g < 2; g++) {
      if (!M.groups[g]) continue;
      const s = t - Math.min(M.loop - 0.02, M.maxLife[g] + (g === 1 ? TAIL : 0)) - 0.0,
        e = lower(g, t + 0.001);
      if (s >= 0) {
        const a = lower(g, s);
        r.push([a, e - a]);
      } else {
        const a = lower(g, s + M.loop);
        r.push([g0[g], e - g0[g]]);
        const b = Math.max(a, e);
        r.push([b, g0[g] + M.groups[g] - b]);
      }
    }
    return r;
  };
  let cap = 16;
  for (let t = 0; t < M.loop; t += 0.1)
    cap = Math.max(
      cap,
      ranges(t).reduce((a, r) => a + r[1], 0),
    );
  cap = Math.min(total + 16, Math.ceil(cap * 1.15) + 64);
  const mlo = A.o,
    mhi = A.o.map((v, i) => v + A.n[i] * A.cell);
  const LY = layoutOf(M),
    views = await filmViews(H, LY),
    [far0, far1] = farRange(views, LY);
  const PV = M.plan && H.param('plunge.plumes', 1) ? await (plumeP ||= loadPlumes(H)) : null,
    PP = PV ? await planOf(H, D0.meta) : null;
  if (PP) H.shared.plungeMist = { plumes: PP.shared };
  const WL = PP ? PP.walls : wallsOf(M, H, LY),
    MM = PP ? PP.main : mainOf(LY),
    hx = [];
  {
    const ex = M.qhi[0] - M.qlo[0];
    for (let i = 0; i < M.groups[0]; i++)
      if (D.cars[4 * i + 1] >>> 24 > 90) hx.push(M.qlo[0] + ((D.keys[2 * i * M.nk] & 2047) / 2047) * ex);
  }
  const hist = (a, b) => {
      let n = 0;
      for (const x of hx) if (x >= a && x < b) n++;
      return n;
    },
    cells = boilCells(LY, hist);
  const PLD = new Float32Array(44);
  PLD.set(
    M.plan
      ? [M.plan.x[0], M.plan.x[1], M.H || 32, M.land[1], M.plan.wind[0], M.plan.wind[1], PP ? 1 : 0, 0]
      : [M.land[2], M.land[3], M.H || 32, M.land[1], 0.5, 2.5, 0, 0],
  );
  const PM = PV?.mist || { nx: 1, ny: 1, nz: 1, nk: 1, loop: 8, data: new Uint8Array(1) },
    PW = PV?.vol || { n: 1, data: new Uint8Array(2) };
  PLD.set([PM.nx, PM.ny, PM.nz, PM.nk, PM.loop || 8, 0, 0, 0], 8);
  if (PP) PLD.set([PP.lim[0], PP.lim[1], 2, 2], 16);
  {
    const g = /fu\.hi\.xyz - fu\.lo\.xyz\)\) \* vec3f\(([\d.]+), ([\d.]+), ([\d.]+)\)/.exec(H.wgsl || '');
    PLD.set(g ? g.slice(1, 4).map(Number) : [7, 5, 4], 20);
  }
  {
    const E = [LY.e0, LY.e1];
    PLD.set([E[0], E[1], M.heavy ?? 0, PP ? PP.s0 : 0], 24);
    const V = veilOf(LY);
    for (let i = 0; i < 16; i++) PLD[28 + i] = 0.5 * (V[2 * i] + V[2 * i + 1]);
  }
  const plb = keep(dev.createBuffer({ size: 176, usage: 136 })),
    spb = keep(dev.createBuffer({ size: NP * 64, usage: 136 }));
  dev.queue.writeBuffer(plb, 0, PLD);
  const tP = keep(
    dev.createTexture({ size: [PM.nx, PM.ny, PM.nz * PM.nk], dimension: '3d', format: 'r8unorm', usage: 6 }),
  );
  dev.queue.writeTexture({ texture: tP }, PM.data, { bytesPerRow: PM.nx, rowsPerImage: PM.ny }, [
    PM.nx,
    PM.ny,
    PM.nz * PM.nk,
  ]);
  const tW = keep(dev.createTexture({ size: [PW.n, PW.n, PW.n], dimension: '3d', format: 'rg8unorm', usage: 6 }));
  dev.queue.writeTexture({ texture: tW }, PW.data, { bytesPerRow: PW.n * 2, rowsPerImage: PW.n }, [PW.n, PW.n, PW.n]);
  uf.set([
    ...M.qlo,
    M.loop,
    ...M.qhi.map((v, i) => v - M.qlo[i]),
    M.nk,
    0,
    0,
    0,
    0,
    ...A.o,
    A.cell,
    ...A.n,
    0,
    0,
    0,
    0,
    0,
    ...mlo,
    0,
    ...mhi,
    0,
  ]);
  {
    let o = 72 + names.length;
    const put = (a) => {
      uf.set(a, o);
      o += 4;
    };
    put([LY.e0, LY.e1, far0, far1]);
    put([WL.z0, WL.dz, cells.length, 0]);
    put([MM.a, MM.b, TI.lip, TI.low ? 1 : 0]);
    for (let i = 0; i < NCOL; i++) put([LY.z[i], LY.e[i], LY.f[i], LY.top[i]]);
    for (let i = 0; i < NCELL; i++) {
      const c = cells[i];
      put(c ? [c.x, c.w, c.s, c.id] : [0, 1, 1, 0]);
    }
    for (const w of WL.res) put([w[0], w[1], 0, 0]);
    uf.set(MM.w, o);
    o += 32;
    for (let i = 0; i < 64; i++) {
      const x = LY.e0 + (LY.W * (i + 0.5)) / 64;
      let b = 0;
      cells.forEach((c, j) => {
        if (Math.abs(x - c.x) / c.w < Math.abs(x - cells[b].x) / cells[b].w) b = j;
      });
      uf[o + i] = b;
    }
    o += 64;
    const SG = LY.surge;
    put(SG ? [SG.x0, SG.x1, 1, LY.flow] : [0, 1, 0, LY.flow]);
    for (let i = 0; i < NCELL; i++) {
      const c = cells[i];
      put(c ? [c.s2, c.w, c.el, c.er] : [1, 1, 0, 0]);
    }
    if (SG) uf.set(SG.v, o);
    o += 768;
    for (const r of ragOf(LY, hist)) {
      uf.set(r, o);
      o += 2;
    }
  }
  const K2 = D.keys.slice(),
    corr = H.shared.plunge?.corr,
    G = M.fields;
  if (corr && corr.length === G.nx * G.nz) {
    const ext = M.qhi.map((v, i) => v - M.qlo[i]);
    for (const g of [0, 1, 3])
      for (let i = g0[g] * M.nk; i < (g0[g] + M.groups[g]) * M.nk; i++) {
        const a = K2[2 * i],
          x = M.qlo[0] + ((a & 2047) / 2047) * ext[0],
          y = M.qlo[1] + (((a >>> 11) & 1023) / 1023) * ext[1],
          z = M.qlo[2] + ((a >>> 21) / 2047) * ext[2];
        const gi = Math.max(0, Math.min(G.nx - 1, ((x - G.x0) / G.cell) | 0)),
          gk = Math.max(0, Math.min(G.nz - 1, ((z - G.z0) / G.cell) | 0));
        const q = Math.max(0, Math.min(1023, Math.round(((y + corr[gi + G.nx * gk] - M.qlo[1]) / ext[1]) * 1023)));
        K2[2 * i] = ((a & ~(1023 << 11)) | (q << 11)) >>> 0;
      }
  }
  const cars = buf(D.cars),
    keys = buf(K2),
    state = keep(dev.createBuffer({ size: cap * 160, usage: 128 }));
  const scap = cap * 15,
    slot = keep(dev.createBuffer({ size: scap * 4, usage: 128 })),
    cnt = keep(dev.createBuffer({ size: 16, usage: 136 })),
    arg = keep(dev.createBuffer({ size: 32, usage: 384 }));
  const tO = keep(dev.createTexture({ size: A.n, dimension: '3d', format: 'rg8unorm', usage: 6 }));
  dev.queue.writeTexture({ texture: tO }, D.occ, { bytesPerRow: nx * 2, rowsPerImage: ny }, A.n);
  const NN = 64,
    tN = keep(dev.createTexture({ size: [NN, NN, NN], dimension: '3d', format: 'rgba8unorm', usage: 12 }));
  {
    const mod = dev.createShaderModule({ code: VOL, label: 'plunge-noise' });
    const p = await dev.createComputePipelineAsync({ layout: 'auto', compute: { module: mod, entryPoint: 'main' } });
    const e = dev.createCommandEncoder(),
      c = e.beginComputePass();
    c.setPipeline(p);
    c.setBindGroup(
      0,
      dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: tN.createView() }] }),
    );
    c.dispatchWorkgroups(NN / 4, NN / 4, NN / 4);
    c.end();
    dev.queue.submit([e.finish()]);
  }
  const ent = {
    u: { buffer: {} },
    r: { buffer: { type: 'read-only-storage' } },
    w: { buffer: { type: 'storage' } },
    t2: { texture: {} },
    t3: { texture: { viewDimension: '3d' } },
  };
  const lay = (s, visibility) =>
    dev.createBindGroupLayout({ entries: s.split(' ').map((k, binding) => ({ binding, visibility, ...ent[k] })) });
  const grp = (layout, r) =>
    dev.createBindGroup({
      layout,
      entries: r.map((x, binding) => ({ binding, resource: x instanceof GPUBuffer ? { buffer: x } : x.createView() })),
    });
  const LE = lay('u r r w w w t3', 4),
    LA = lay('u r w', 4),
    LS = lay('u r r t3 t2 r', 3),
    LF = lay('u r t3', 3),
    LM = lay('u r r t3 t3', 3),
    LC = lay('u t2 t2 t2 t2 t2', 3);
  const ADD = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
  const OVER = {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  };
  const comp = async (code, l, L) =>
    dev.createComputePipelineAsync({
      label: 'plunge-' + l,
      layout: H.layout(L),
      compute: { module: await H.shader(code, 'plunge-' + l), entryPoint: 'main' },
    });
  const rend = async (code, l, L, targets, topology = 'triangle-list') => {
    const module = await H.shader(code, 'plunge-' + l);
    return dev.createRenderPipelineAsync({
      label: 'plunge-' + l,
      layout: H.layout(L),
      vertex: { module, entryPoint: 'vs' },
      primitive: { topology },
      fragment: { module, entryPoint: 'fs', targets },
    });
  };
  const F16 = 'rgba16float';
  const LW = lay('u t2 t2', 3);
  const frontP = (async () => {
    const module = await H.shader(S.FRONT, 'plunge-front');
    return dev.createRenderPipelineAsync({
      label: 'plunge-front',
      layout: H.layout(LF),
      vertex: { module, entryPoint: 'vs' },
      primitive: { topology: 'triangle-strip' },
      fragment: { module, entryPoint: 'fs', targets: [{ format: F16 }] },
      depthStencil: { format: 'depth16unorm', depthWriteEnabled: true, depthCompare: 'greater' },
    });
  })();
  const [pB, pF, pE, pA, pS, pM, pC, pW] = await Promise.all([
    rend(S.MBLUR, 'mblur', LW, [{ format: F16 }]),
    frontP,
    comp(S.EVAL, 'eval', LE),
    comp(S.ARGS, 'args', LA),
    rend(
      S.SPLAT,
      'splat',
      LS,
      [
        { format: F16, blend: ADD },
        { format: F16, blend: ADD },
      ],
      'triangle-strip',
    ),
    rend(S.MIST, 'mist', LM, [{ format: F16 }, { format: 'rg16float' }]),
    rend(S.COMP, 'comp', LC, [{ format: F16, blend: OVER }]),
    rend(S.VEL, 'vel', LW, [{ format: 'rg16float' }]),
  ]);
  const gE = grp(LE, [ubo, cars, keys, state, slot, cnt, tO]),
    gA = grp(LA, [ubo, cnt, arg]),
    gF = grp(LF, [ubo, state, tN]),
    gM = grp(LM, [ubo, plb, spb, tP, tW]);
  let R = null;
  const target = (w, h, sc) => {
    R?.t.forEach((t) => t.destroy());
    const lw = Math.ceil(w / 2),
      lh = Math.ceil(h / 2),
      sw = Math.max(1, Math.round(w * sc)),
      sh = Math.max(1, Math.round(h * sc)),
      mk = (a, b, format = F16) => dev.createTexture({ size: [a, b], format, usage: 20 });
    const t = [mk(sw, sh), mk(sw, sh), mk(lw, lh), mk(lw, lh, 'rg16float'), mk(lw, lh), mk(lw, lh)],
      att = t.map((x) => ({ view: x.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }));
    const dz = dev.createTexture({ size: [lw, lh], format: 'depth16unorm', usage: 16 });
    const gW = grp(LW, [ubo, t[1], t[4]]);
    t.push(dz);
    return (R = {
      w,
      h,
      sc,
      sw,
      sh,
      lw,
      lh,
      t,
      aS: att.slice(0, 2),
      aM: att.slice(2, 4),
      aF: att.slice(4, 5),
      aB: att.slice(5),
      gB: grp(LW, [ubo, t[2], t[3]]),
      gW,
      dF: { view: dz.createView(), depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 0 },
      gS: grp(LS, [ubo, state, keys, tN, t[4], slot]),
      gC: grp(LC, [ubo, t[0], t[1], t[5], t[3], t[4]]),
    });
  };
  const wbox = (a, b) => {
    const r = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let k = 0; k < 8; k++) {
      const w = H.toWorld([k & 1 ? b[0] : a[0], k & 2 ? b[1] : a[1], k & 4 ? b[2] : a[2]]);
      for (let c = 0; c < 3; c++) {
        r[c] = Math.min(r[c], w[c]);
        r[c + 3] = Math.max(r[c + 3], w[c]);
      }
    }
    return r;
  };
  const qlo = M.qlo.slice(),
    qhi = M.qhi.slice();
  {
    const ext = M.qhi.map((v, i) => v - M.qlo[i]),
      a = [1e9, 1e9, 1e9],
      b = [-1e9, -1e9, -1e9];
    for (let i = 0; i < (M.groups[0] + M.groups[1]) * M.nk; i++) {
      const w = D.keys[2 * i],
        c = [w & 2047, (w >>> 11) & 1023, w >>> 21];
      for (let j = 0; j < 3; j++) {
        if (c[j] < a[j]) a[j] = c[j];
        if (c[j] > b[j]) b[j] = c[j];
      }
    }
    if (b[0] >= a[0])
      for (let j = 0; j < 3; j++) {
        const m = j === 1 ? 1023 : 2047;
        qlo[j] = M.qlo[j] + (a[j] / m) * ext[j];
        qhi[j] = M.qlo[j] + (b[j] / m) * ext[j];
      }
  }
  const pLo = [qlo[0] - 6, qlo[1] - 4, qlo[2] - 5],
    pHi = [qhi[0] + 6, qhi[1] + 14, qhi[2] + 12];
  const sc_ = Math.min(1.4, Math.max(0.6, LY.H / 32));
  const mistBox = () => {
    if (!PP) return [mlo, mhi];
    if (eff.hold < 1) return [PP.lo, PP.hi];
    const rx = eff.reachX * sc_ * 1.3 * 1.5 + 4,
      rz = eff.reachZ * sc_ * 1.2 * 1.5 + 36 * sc_,
      top = Math.max(LY.H, ...LY.top) * Math.max(1.45 * eff.ghigh, eff.gnear) + 10;
    return [
      [Math.max(PP.lo[0], LY.e0 - rx - 12), -4, PP.lo[2]],
      [
        Math.min(PP.hi[0], LY.e1 + rx + 12),
        Math.min(PP.hi[1], top),
        Math.min(PP.hi[2], Math.max(...LY.z) + rz, TI.lip ? TI.lip + 4 : 1e9),
      ],
    ];
  };
  const box = PP
    ? wbox(
        [Math.min(pLo[0], LY.e0 - 40 * sc_), -6, Math.min(pLo[2], PP.lo[2])],
        [
          Math.max(pHi[0], LY.e1 + 40 * sc_),
          Math.max(pHi[1], 1.8 * LY.H),
          Math.max(pHi[2], Math.max(...LY.z) + 80 * sc_),
        ],
      )
    : wbox(pLo, pHi);
  let TR = null;
  if (M.trace?.n && D.trace && H.param('plTrace', 1))
    try {
      TR = await buildTracers(H, D);
    } catch (e) {
      console.warn('plunge: tracers failed', e);
    }
  const coreW = H.toWorld([M.land[0], 4, M.land[1] + 6]),
    NONE = [0, 0, 0, 0];
  const cv8 = new Float64Array(24);
  const rectL = (a, b, m, w, h, pad = 2) => {
    let x0 = 1e9,
      y0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      out = 31;
    const add = (X, Y, W) => {
      X /= W;
      Y /= W;
      if (X < x0) x0 = X;
      if (X > x1) x1 = X;
      if (Y < y0) y0 = Y;
      if (Y > y1) y1 = Y;
    };
    for (let k = 0; k < 8; k++) {
      const lx = k & 1 ? b[0] : a[0],
        y = O_[1] + (k & 2 ? b[1] : a[1]),
        lz = k & 4 ? b[2] : a[2],
        x = O_[0] + fz * lx + fx * lz,
        z = O_[2] - fx * lx + fz * lz;
      const X = m[0] * x + m[4] * y + m[8] * z + m[12],
        Y = m[1] * x + m[5] * y + m[9] * z + m[13],
        W = m[3] * x + m[7] * y + m[11] * z + m[15];
      cv8[3 * k] = X;
      cv8[3 * k + 1] = Y;
      cv8[3 * k + 2] = W;
      out &= (X < -W ? 1 : 0) | (X > W ? 2 : 0) | (Y < -W ? 4 : 0) | (Y > W ? 8 : 0) | (W < 0.2 ? 16 : 0);
      if (W >= 0.2) add(X, Y, W);
    }
    if (out) return [0, 0, 0, 0];
    for (let k = 0; k < 8; k++)
      for (let e = 1; e < 8; e <<= 1) {
        if (k & e) continue;
        const i = 3 * k,
          j = 3 * (k | e),
          wi = cv8[i + 2],
          wj = cv8[j + 2];
        if (wi < 0.2 === wj < 0.2) continue;
        const t = (0.2 - wi) / (wj - wi);
        add(cv8[i] + (cv8[j] - cv8[i]) * t, cv8[i + 1] + (cv8[j + 1] - cv8[i + 1]) * t, 0.2);
      }
    const c = (v, n) => Math.max(0, Math.min(n, v));
    const X0 = c(Math.floor((x0 * 0.5 + 0.5) * w) - pad, w),
      X1 = c(Math.ceil((x1 * 0.5 + 0.5) * w) + pad, w),
      Y0 = c(Math.floor((0.5 - y1 * 0.5) * h) - pad, h),
      Y1 = c(Math.ceil((0.5 - y0 * 0.5) * h) + pad, h);
    return X1 > X0 && Y1 > Y0 ? [X0, Y0, X1 - X0, Y1 - Y0] : [0, 0, 0, 0];
  };
  const union = (a, b) => {
    if (!a[2]) return b;
    if (!b[2]) return a;
    const x = Math.min(a[0], b[0]),
      y = Math.min(a[1], b[1]);
    return [x, y, Math.max(a[0] + a[2], b[0] + b[2]) - x, Math.max(a[1] + a[3], b[1] + b[3]) - y];
  };
  const O_ = H.frame.origin;
  let kx = 0,
    ky = 0,
    kz = 0,
    bx = 0,
    bz = 0;
  if (H.probes)
    for (let i = 0; i < H.probes.length; i += 12) {
      const t = H.probes;
      kx += t[i];
      ky += t[i + 1];
      kz += t[i + 2];
      bx += t[i + 4] * t[i + 7];
      bz += t[i + 6] * t[i + 7];
    }
  const [fx, fz] = H.frame.dir,
    kside = bx * fz - bz * fx > 0 ? 1 : -1,
    ksky = [kx * fz - kz * fx, ky, kx * fx + kz * fz];
  {
    const l = Math.hypot(...ksky) || 1;
    ksky.forEach((v, i) => {
      ksky[i] = v / l;
    });
  }
  const setKey = (s) => {
    const a = [ksky[0] * 0.5 + 0.75 * kside * s, ksky[1] * 0.5 + 0.6, ksky[2] * 0.5 + 0.45],
      l = Math.hypot(...a) || 1;
    uf.set([(a[0] * fz + a[2] * fx) / l, a[1] / l, (-a[0] * fx + a[2] * fz) / l, kside], 68 + names.length);
  };
  live();
  const eff = {},
    rk = Object.keys(RIVER),
    own_ = (k) => !(k in LIVE) && !(k in S.KNOBS);
  let rkey = '',
    rsrc = null;
  const sync = () => {
    if (H.ctx.features?.liveParams) for (const k of names) look[k] = H.param('plunge.' + k, look[k]);
    const G_ = globalThis.PLUNGE || LIVE,
      m_ = (k) => (Number.isFinite(G_[k]) ? G_[k] : 1);
    for (const k of names) eff[k] = look[k];
    for (const k in G_) if (!(k in LIVE) && k in eff && Number.isFinite(G_[k])) eff[k] = G_[k];
    eff.spray *= m_('spray');
    eff.fine *= m_('spray');
    eff.rise *= m_('sprayHeight');
    eff.churn *= m_('churn');
    eff.cbright *= m_('churnBright');
    eff.mist *= m_('mist');
    eff.haze *= m_('mist');
    eff.foam = Math.max(0, eff.foam * m_('foam'));
    eff.raft *= m_('foam');
    {
      const q = Math.max(
        0,
        Math.min(2.5, (H.ctx.features?.liveParams ? H.param('plunge.presence', pres) : pres) * m_('presence')),
      );
      if (q !== 1) {
        const d = q - 1;
        eff.pcap *= Math.pow(q, 1.1);
        eff.mtau *= q;
        eff.ggain *= Math.pow(q, 0.8);
        eff.msize *= 1 + 0.25 * d;
        eff.edge -= 0.15 * d;
        eff.gside += 0.12 * d;
        eff.linger *= q;
        if (q <= 0) eff.mist = 0;
      }
    }
    const fm = m_('foam'),
      ft = H.shared.plungeField,
      kn = H.shared.plunge?.knobs;
    if (!ft || !kn) return;
    const rv_ = (k) => (own_(k) ? G_[k] : G_['r_' + k]);
    let key = '' + fm;
    for (const k of rk) if (Number.isFinite(rv_(k))) key += k + rv_(k);
    if (key === rkey && rsrc === kn) return;
    rkey = key;
    rsrc = kn;
    const q = kn.slice();
    rk.forEach((k, i) => {
      if (Number.isFinite(rv_(k))) q[i] = rv_(k);
    });
    q[0] *= fm;
    q[1] *= Math.min(1, 0.5 + 0.5 * fm) * (fm > 0 ? 1 : 0);
    q[2] *= fm;
    dev.queue.writeTexture({ texture: ft, origin: [0, 0, 9] }, toHalf(q), { bytesPerRow: 64 }, [8, 1]);
  };
  let hooked = false,
    ran = false,
    dead = false;
  const pre = (enc, tg) => {
    sync();
    if (api.skipT) return;
    ran = true;
    const m = tg.viewProj || tg.fr?.viewProj;
    if (m && !rectL(TR.lo, TR.hi, m, 64, 64)[2]) return;
    TR.draw(enc, tg.fr?.t ?? 0, eff);
  };
  const hook = (n = 0) => {
    if (dead || hooked || !TR) return;
    const part = H.ctx.engine?.parts?.find((q) => q.name === 'water' && q.preTransparent);
    if (!part) {
      if (n < 600) setTimeout(() => hook(n + 1), 100);
      return;
    }
    if (!part.plungeHook) {
      const run = part.preTransparent;
      part.plungeHook = true;
      part.preTransparent = function (enc, tg) {
        const f = H.shared.plungePre;
        if (f)
          try {
            f(enc, tg);
          } catch (e) {
            console.warn('plunge: tracers stopped', e);
            H.shared.plungePre = null;
          }
        return run.call(this, enc, tg);
      };
    }
    hooked = true;
  };
  if (TR) {
    H.shared.plungePre = pre;
    hook();
  }
  const api = {
    box,
    look,
    meta: D0.meta,
    tracers: TR,
    views,
    far: [far0, far1],
    cells,
    plumes: PP?.list,
    walls: WL.res,
    draw(enc, tg, F) {
      if (api.skip) return;
      sync();
      if (TR && !ran) {
        hook(600);
        TR.draw(enc, F.t, eff);
      }
      ran = false;
      const sc = Math.max(0.25, Math.min(1, eff.res));
      if (!R || R.w !== tg.width || R.h !== tg.height || R.sc !== sc) target(tg.width, tg.height, sc);
      const t = ((F.t % M.loop) + M.loop) % M.loop;
      uf[8] = t;
      uf[9] = F.dt;
      const m = tg.viewProj || tg.fr?.viewProj;
      const mistOn = PP && eff.mist > 0,
        MB = mistBox();
      const mr = mistOn ? rectL(MB[0], MB[1], m, tg.width, tg.height, 4) : NONE,
        pr = rectL(pLo, pHi, m, tg.width, tg.height, 4),
        all = union(mr, pr);
      api.rects = [mr, pr];
      if (!all[2]) return;
      const c = coreW,
        zc = m[3] * c[0] + m[7] * c[1] + m[11] * c[2] + m[15];
      uf[20] = Math.max(0, zc - 40);
      uf[21] = tg.near || 0.1;
      uf[22] = R.lw;
      uf[23] = R.lh;
      let n = 0;
      uu.fill(0, 32, 64);
      if (pr[2])
        ranges(t).forEach(([a, k], i) => {
          k = Math.max(0, Math.min(k, cap - n));
          uu.set([a, k, n, 0], 32 + 4 * i);
          n += k;
        });
      uf[31] = n;
      const fy = Math.hypot(m[1], m[5], m[9]),
        pxm = (2 * Math.max(zc, 1)) / (fy * tg.height);
      uf[27] = Math.max(0.3, Math.min(1, 0.065 / pxm));
      names.forEach((k, i) => {
        uf[64 + i] = eff[k];
      });
      uf.set([cap, scap, R.sw / R.w, TAIL], 64 + names.length);
      setKey(eff.side);
      dev.queue.writeBuffer(ubo, 0, ub);
      const ts = H.timing('plunge');
      let p = null;
      if (n) {
        enc.clearBuffer(cnt);
        p = enc.beginComputePass();
        F.bind(p);
      }
      if (n) {
        p.setPipeline(pE);
        p.setBindGroup(2, gE);
        p.dispatchWorkgroups(Math.ceil(n / 64));
        p.setPipeline(pA);
        p.setBindGroup(2, gA);
        p.dispatchWorkgroups(1);
      }
      if (PP && mr[2]) {
        dev.queue.writeBuffer(spb, 0, PP.fill(eff, F.camPos ? H.toLocal(F.camPos) : null, t));
        PLD[13] = F.t * eff.mspeed;
        PLD[14] = F.t * eff.mspeed;
        dev.queue.writeBuffer(plb, 48, PLD, 12, 4);
      }
      if (p) p.end();
      const half = (r) => {
        const x = Math.max(0, (r[0] >> 1) - 3),
          y = Math.max(0, (r[1] >> 1) - 3);
        return [
          x,
          y,
          Math.min(R.lw, Math.ceil((r[0] + r[2]) / 2) + 3) - x,
          Math.min(R.lh, Math.ceil((r[1] + r[3]) / 2) + 3) - y,
        ];
      };
      if (mr[2] || R.m !== 0) {
        p = enc.beginRenderPass({ colorAttachments: R.aM });
        if (mr[2]) {
          p.setScissorRect(...half(mr));
          F.bind(p);
          p.setPipeline(pM);
          p.setBindGroup(2, gM);
          p.draw(3);
        }
        p.end();
        p = enc.beginRenderPass({ colorAttachments: R.aB });
        if (mr[2]) {
          p.setScissorRect(...half(mr));
          F.bind(p);
          p.setPipeline(pB);
          p.setBindGroup(2, R.gB);
          p.draw(3);
        }
        p.end();
        R.m = mr[2] ? 1 : 0;
      }
      if (n || R.s !== 0) {
        p = enc.beginRenderPass({ colorAttachments: R.aF, depthStencilAttachment: R.dF });
        if (n) {
          p.setScissorRect(...half(pr));
          F.bind(p);
          p.setPipeline(pF);
          p.setBindGroup(2, gF);
          p.drawIndirect(arg, 16);
        }
        p.end();
        p = enc.beginRenderPass({ colorAttachments: R.aS });
        if (n) {
          const kx = R.sw / R.w,
            ky = R.sh / R.h,
            x = Math.floor(pr[0] * kx),
            y = Math.floor(pr[1] * ky);
          p.setScissorRect(
            x,
            y,
            Math.min(R.sw, Math.ceil((pr[0] + pr[2]) * kx)) - x,
            Math.min(R.sh, Math.ceil((pr[1] + pr[3]) * ky)) - y,
          );
          F.bind(p);
          p.setPipeline(pS);
          p.setBindGroup(2, R.gS);
          p.drawIndirect(arg, 0);
        }
        p.end();
        R.s = n ? 1 : 0;
      }
      if (!n && !mr[2]) return;
      p = enc.beginRenderPass({
        colorAttachments: [{ view: tg.colorView, loadOp: 'load', storeOp: 'store' }],
        ...(ts ? { timestampWrites: ts } : {}),
      });
      p.setScissorRect(...(n ? all : mr));
      F.bind(p);
      p.setPipeline(pC);
      p.setBindGroup(2, R.gC);
      p.draw(3);
      p.end();
      if (n && tg.velocityView && eff.vel > 0) {
        p = enc.beginRenderPass({ colorAttachments: [{ view: tg.velocityView, loadOp: 'load', storeOp: 'store' }] });
        p.setScissorRect(...pr);
        F.bind(p);
        p.setPipeline(pW);
        p.setBindGroup(2, R.gW);
        p.draw(3);
        p.end();
      }
    },
    dispose() {
      dead = true;
      if (H.shared.plungePre === pre) H.shared.plungePre = null;
      TR?.dispose();
      R?.t.forEach((t) => t.destroy());
      own.forEach((o) => o.destroy());
    },
  };
  H.shared.plungeRT = api;
  return api;
}
