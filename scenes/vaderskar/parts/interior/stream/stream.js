import { CFG, packAtlas } from './atlas.js';
import { findCharts } from './charts.js';
import { genCode, deriveCode, surveyCode, CHART_VEC4, FACT_VEC4, EDGES } from './gen.js';
import { feedbackCode } from './feedback.js';

export const DEFAULTS = {
  pool: [48, 44],
  perFrame: 6,
  burst: 24,
  fade: 0.25,
  aniso: 2,
  bias: 0,
  over: 0,
  strength: 1,
  slope: 1,
  colour: 1,
  rough: 1,
  broad: 0.03,
  damp: 0.85,
  debug: 0,
  fb: 192,
  every: 2,
  margin: 1.06,
  reach: 0.5,
  minHits: 4,
  parents: 1,
  q: 0.5,
  atCut: 240,
  relief: 0,
  march: 4,
  floorShare: 1,
};

export function quality(q) {
  q = Math.min(1, Math.max(-1, +q || 0));
  const up = Math.max(0, (q - 0.5) * 2),
    dn = Math.max(0, (0.5 - q) * 2),
    lo = Math.max(0, -q);
  const on = Math.max(q, 0);
  return {
    q,
    bias: 0.5 * Math.min(dn, 1) + 1.0 * lo - 0.25 * up,
    perFrame: Math.max(1, Math.round(6 + 3 * up - 3 * Math.min(dn, 1) - 2 * lo)),
    burst: Math.round(24 + 8 * up - 8 * Math.min(dn, 1) - 10 * lo),
    reach: 0.5 + 0.15 * up - 0.2 * lo,
    every: lo > 0.5 ? 4 : 2,
    relief: on <= 0.02 ? 0 : Math.sqrt(on),
    march: 4,
  };
}

const hash = (n) => {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
};

export function plan(groups, cfg = CFG) {
  const G = groups.map((g) => {
    const charts = [],
      owners = [];
    for (const m of g.meshes) {
      const r = findCharts(m.V, m.I, { edges: g.kind === 0 ? EDGES : 0, ...g.opts });
      for (const c of r.charts) {
        c.kind = g.kind;
        c.local = c.id;
        charts.push(c);
      }
      owners.push({ owner: r.owner, charts: r.charts });
    }
    return { ...g, charts, owners };
  });
  return { groups: G, atlas: packAtlas(G, cfg), cfg };
}

export function guarded(dev, fn) {
  dev.pushErrorScope('out-of-memory');
  dev.pushErrorScope('validation');
  let v;
  try {
    v = fn();
  } finally {
    var err = Promise.all([dev.popErrorScope(), dev.popErrorScope()]).then((l) => l.find(Boolean));
  }
  return { v, err };
}
async function compute(dev, code, label, layout) {
  const { v: module } = guarded(dev, () => dev.createShaderModule({ code, label }));
  const info = await module.getCompilationInfo(),
    errs = info.messages.filter((x) => x.type === 'error');
  if (errs.length) {
    const L = code.split('\n');
    throw new Error(
      `${label}: ` +
        errs
          .slice(0, 4)
          .map((x) => `${x.lineNum}: ${x.message} > ${(L[x.lineNum - 1] || '').trim().slice(0, 120)}`)
          .join('\n'),
    );
  }
  return dev.createComputePipelineAsync({ label, layout, compute: { module, entryPoint: 'main' } });
}

export function compile(dev, details, cfg = CFG, optional = []) {
  const C = GPUShaderStage.COMPUTE,
    st = (binding) => ({ binding, visibility: C, buffer: { type: 'read-only-storage' } });
  const head = [st(0), st(1), st(2), { binding: 3, visibility: C, buffer: { type: 'uniform' } }];
  const wr = (binding, format) => ({ binding, visibility: C, storageTexture: { access: 'write-only', format } });
  const tx = (binding, sampleType = 'float') => ({ binding, visibility: C, texture: { sampleType } });
  const genL = dev.createBindGroupLayout({
    entries: [...head, wr(4, 'rgba16float'), wr(5, 'rgba16float'), st(6), st(7)],
  });
  const surL = dev.createBindGroupLayout({
    entries: [...head, { binding: 4, visibility: C, buffer: { type: 'storage' } }],
  });
  const matL = dev.createBindGroupLayout({
    entries: [tx(0), tx(1), tx(2), { binding: 3, visibility: C, sampler: {} }],
  });
  const bc = dev.features.has('texture-compression-bc');
  const derL = dev.createBindGroupLayout({
    entries: [
      ...head,
      tx(4, 'unfilterable-float'),
      tx(5, 'unfilterable-float'),
      ...(bc ? [{ binding: 6, visibility: C, buffer: { type: 'storage' } }] : [wr(6, 'rgba8unorm'), wr(7, 'rg8unorm')]),
    ],
  });
  const gl = dev.createPipelineLayout({ bindGroupLayouts: [genL, matL] });
  const names = Object.keys(details);
  const gens = Promise.all(
    names.map((n) => {
      const g = compute(dev, genCode(details[n], cfg), 'interior.pages.' + n, gl);
      return optional.includes(n)
        ? g.catch((e) => {
            console.warn('[interior] pages: ' + (e.message || e));
            return null;
          })
        : g;
    }),
  ).then((p) => Object.fromEntries(names.map((n, i) => [n, p[i]])));
  const der = compute(
    dev,
    deriveCode(cfg, bc),
    'interior.pages.derive',
    dev.createPipelineLayout({ bindGroupLayouts: [derL] }),
  );
  const { v: fm } = guarded(dev, () =>
    dev.createShaderModule({
      code: 'diagnostic(off, derivative_uniformity);\n' + feedbackCode(cfg),
      label: 'interior.pages.feedback',
    }),
  );
  const fb = dev.createRenderPipelineAsync({
    label: 'interior.pages.feedback',
    layout: 'auto',
    vertex: {
      module: fm,
      entryPoint: 'vs',
      buffers: [
        {
          arrayStride: 72,
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x3' },
            { shaderLocation: 1, offset: 24, format: 'float32x2' },
          ],
        },
        { arrayStride: 4, attributes: [{ shaderLocation: 2, offset: 0, format: 'uint32' }] },
      ],
    },
    fragment: { module: fm, entryPoint: 'fs', targets: [{ format: 'rg32uint' }] },
    primitive: { cullMode: 'none' },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
  });
  const sur = compute(
    dev,
    surveyCode(cfg),
    'interior.pages.survey',
    dev.createPipelineLayout({ bindGroupLayouts: [surL, matL] }),
  );
  const VF = 3,
    FR = 2;
  const layout = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: FR, buffer: { type: 'uniform' } },
      { binding: 1, visibility: VF, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: FR, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: FR, texture: {} },
      { binding: 4, visibility: FR, texture: {} },
      { binding: 5, visibility: FR, sampler: {} },
      { binding: 6, visibility: FR, buffer: { type: 'read-only-storage' } },
    ],
  });
  const p = Promise.all([gens, der, fb, sur]).then(([g, d, f, s]) => ({
    genL,
    matL,
    derL,
    surL,
    layout,
    gens: g,
    der: d,
    fb: f,
    sur: s,
    bc,
    src: details,
  }));
  p.layout = layout;
  p.catch(() => {});
  return p;
}

export function create(dev, P, pipes, geo, options = {}) {
  const o = { ...DEFAULTS, ...options },
    cfg = P.cfg,
    A = P.atlas;
  const off = P.groups.map((g) => !pipes.gens[g.detail]),
    far = P.groups.map((g) => (g.kind > 1 ? 1 : 0));
  const TILE = cfg.PAGE + 2 * cfg.BORDER,
    [PW, PH] = o.pool,
    NS = PW * PH,
    NL = cfg.LEVELS;
  const owned = [],
    own = (x) => (owned.push(x), x);
  let bytes = 0;
  const buf = (data, usage, label) => {
    const size = Math.max(16, Math.ceil((typeof data === 'number' ? data : data.byteLength) / 16) * 16);
    const b = own(dev.createBuffer({ size, usage: usage | 8, label }));
    bytes += size;
    if (typeof data !== 'number') dev.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength);
    return b;
  };
  const tex = (w, h, format, usage, bpp, label) => {
    bytes += w * h * bpp;
    return own(dev.createTexture({ size: [w, h], format, usage, label }));
  };
  const R = new Float32Array(Math.max(1, A.charts.length) * CHART_VEC4 * 4);
  P.groups.forEach((g) =>
    g.charts.forEach((c) => {
      const base = Math.sqrt((c.su / g.set.width) * (c.sv / g.set.height));
      R.set(
        [
          c.uv0[0],
          c.uv0[1],
          c.su,
          c.sv,
          c.px,
          c.py,
          c.w,
          c.h,
          ...c.o,
          hash(c.gid + 17),
          ...c.ax,
          c.kind,
          ...c.ay,
          c.kind > 1 ? (g.keep ?? 1) : c.edge ? 1 : 0,
          ...c.n,
          base,
          c.cx * cfg.CELL,
          c.cy * cfg.CELL,
          (c.cx + c.cw) * cfg.CELL,
          (c.cy + c.chh) * cfg.CELL,
        ],
        c.gid * CHART_VEC4 * 4,
      );
    }),
  );
  const NC = Math.max(1, A.charts.length),
    E = new Float32Array(NC * EDGES * 2);
  for (const c of A.charts) if (c.edge) E.set(c.edge, c.gid * EDGES * 2);
  const edgeB = buf(E, 128, 'pages.edges'),
    factB = buf(NC * FACT_VEC4 * 16, 128 | 4, 'pages.facts');
  const chartB = buf(R, 128, 'pages.charts'),
    indexB = buf(A.index, 128, 'pages.index');
  const idB = buf(geo.ids, 32, 'pages.ids');
  geo.ids = null;
  const table = new Uint32Array(A.entries),
    tableB = buf(table.byteLength, 128, 'pages.table');
  const fade = new Float32Array(NS).fill(1),
    fadeB = buf(fade, 128, 'pages.fade');
  const U = new Float32Array(12 + NL * 4),
    uB = buf(U.byteLength, 64, 'pages.u');
  {
    const L = new Uint32Array(U.buffer);
    A.levels.forEach((l, i) => L.set([l.w, l.h, l.off, 0], 12 + i * 4));
  }
  const AW = PW * TILE,
    AH = PH * TILE;
  const tA = pipes.bc ? tex(AW, AH, 'bc7-rgba-unorm', 7, 1, 'pages.a') : tex(AW, AH, 'rgba8unorm', 13, 4, 'pages.a');
  const tB = pipes.bc ? tex(AW, AH, 'bc5-rg-unorm', 7, 1, 'pages.b') : tex(AW, AH, 'rg8unorm', 13, 2, 'pages.b');
  const NB = TILE / 4,
    BROW = Math.ceil((NB * 16) / 256) * 256,
    BLK = BROW * NB;
  const BATCH = 16,
    SP = 8;
  const sA = tex(SP * TILE, (BATCH / SP) * TILE, 'rgba16float', 4 | 8, 8, 'pages.sa'),
    sB = tex(SP * TILE, (BATCH / SP) * TILE, 'rgba16float', 4 | 8, 8, 'pages.sb');
  const blkB = pipes.bc ? buf(BATCH * 2 * BLK, 128 | 4, 'pages.blk') : null;
  const nGU = Math.ceil(NS / BATCH) + P.groups.length,
    jobB = buf(nGU * BATCH * 16, 128, 'pages.jobs'),
    gU = buf(nGU * 256, 64, 'pages.gu');
  const tune = new Float32Array(28);
  const writeGU = () => {
    const a = new Float32Array(nGU * 64);
    for (let i = 0; i < nGU; i++) {
      a.set([PW, SP, i * BATCH, 0], i * 64);
      a.set(tune, i * 64 + 4);
    }
    dev.queue.writeBuffer(gU, 0, a);
  };
  writeGU();
  const bg = (layout, list) =>
    dev.createBindGroup({ layout, entries: list.map((resource, binding) => ({ binding, resource })) });
  const head = (i) => [
    { buffer: chartB },
    { buffer: jobB },
    { buffer: indexB },
    { buffer: gU, offset: i * 256, size: 128 },
  ];
  const genG = [],
    derG = [];
  const groupsFor = (i) => {
    genG[i] ||= bg(pipes.genL, [...head(i), sA.createView(), sB.createView(), { buffer: factB }, { buffer: edgeB }]);
    derG[i] ||= bg(pipes.derL, [
      ...head(i),
      sA.createView(),
      sB.createView(),
      ...(pipes.bc ? [{ buffer: blkB }] : [tA.createView(), tB.createView()]),
    ]);
  };
  const lin = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const matG = P.groups.map((g) => bg(pipes.matL, [g.set.color.view, g.set.normal.view, g.set.data.view, lin]));
  {
    const enc = dev.createCommandEncoder({ label: 'interior.pages.survey' }),
      pass = enc.beginComputePass();
    pass.setPipeline(pipes.sur);
    const tmp = P.groups.map((g, m) => {
      if (!g.charts.length) return null;
      const u = new Float32Array(32);
      u.set([Math.min(...g.charts.map((c) => c.gid)), g.charts.length], 24);
      const b = dev.createBuffer({ size: 128, usage: 64 | 8 });
      dev.queue.writeBuffer(b, 0, u);
      pass.setBindGroup(
        0,
        bg(pipes.surL, [{ buffer: chartB }, { buffer: jobB }, { buffer: indexB }, { buffer: b }, { buffer: factB }]),
      );
      pass.setBindGroup(1, matG[m]);
      pass.dispatchWorkgroups(Math.ceil(g.charts.length / 16));
      return b;
    });
    pass.end();
    for (const g of P.groups)
      if (g.kind === 1)
        for (const c of g.charts)
          enc.copyBufferToBuffer(factB, c.gid * FACT_VEC4 * 16 + 12, chartB, c.gid * CHART_VEC4 * 16 + 76, 4);
    dev.queue.submit([enc.finish()]);
    dev.queue.onSubmittedWorkDone().then(() => tmp.forEach((b) => b?.destroy()));
  }
  const layout = pipes.layout;
  const smp = dev.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: Math.max(1, o.aniso),
  });
  const group = bg(layout, [
    { buffer: uB },
    { buffer: chartB },
    { buffer: tableB },
    tA.createView(),
    tB.createView(),
    smp,
    { buffer: fadeB },
  ]);
  const FW = o.fb,
    FH = Math.round((o.fb * 9) / 16),
    row = Math.ceil((FW * 8) / 256) * 256;
  const fT = tex(FW, FH, 'rg32uint', 16 | 1, 8, 'pages.fb'),
    fZ = tex(FW, FH, 'depth32float', 16, 4, 'pages.fz');
  const fU = buf(80, 64, 'pages.fu'),
    fG = bg(pipes.fb.getBindGroupLayout(0), [{ buffer: fU }, { buffer: chartB }]);
  const ring = [0, 1, 2].map(() => ({ b: buf(row * FH, 1, 'pages.rb'), busy: false }));
  const fAtt = {
    colorAttachments: [{ view: fT.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    depthStencilAttachment: {
      view: fZ.createView(),
      depthClearValue: 0,
      depthLoadOp: 'clear',
      depthStoreOp: 'discard',
    },
  };
  const fdata = new Float32Array(20);
  function encodeFeedback(enc, v, rb) {
    const m = o.margin,
      tx = v.tanX * m,
      ty = v.tanY * m,
      { eye, r, u, f } = v,
      d = (a) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]);
    for (let k = 0; k < 3; k++) {
      fdata[k * 4] = r[k] / tx;
      fdata[k * 4 + 1] = u[k] / ty;
      fdata[k * 4 + 2] = 0;
      fdata[k * 4 + 3] = f[k];
    }
    fdata[12] = d(r) / tx;
    fdata[13] = d(u) / ty;
    fdata[14] = 0.1;
    fdata[15] = d(f);
    fdata[16] = Math.log2(FH / ty / (v.height / v.tanY));
    fdata[17] = o.aniso;
    dev.queue.writeBuffer(fU, 0, fdata);
    const p = enc.beginRenderPass(fAtt);
    p.setPipeline(pipes.fb);
    p.setBindGroup(0, fG);
    p.setVertexBuffer(0, geo.vb);
    p.setVertexBuffer(1, idB);
    p.setIndexBuffer(geo.ib, 'uint32');
    p.drawIndexed(geo.count);
    p.end();
    enc.copyTextureToBuffer({ texture: fT }, { buffer: rb.b, bytesPerRow: row }, [FW, FH]);
  }
  const LV = A.levels;
  const key = (l, x, y) => LV[l].off + y * LV[l].w + x;
  const slotOf = new Map(),
    slotAt = (k) => slotOf.get(k) ?? -1;
  const slots = Array.from({ length: NS }, (_, i) => ({ i, key: -1, l: 0, x: 0, y: 0, used: 0 }));
  let free = slots.map((s) => s.i).reverse();
  let dlo = 1e9,
    dhi = -1,
    clock = 0,
    autoBias = 0,
    paused = false;
  const S = { generated: 0, total: 0, wanted: 0, pending: 0, used: 0 };
  const mark = (k, e) => {
    if (table[k] !== e) {
      table[k] = e;
      if (k < dlo) dlo = k;
      if (k > dhi) dhi = k;
    }
  };
  const entry = (s) => (s.i + 1) | (s.l << 16);
  function spread(l, x, y, e) {
    mark(key(l, x, y), e);
    if (l === 0) return;
    for (let q = 0; q < 4; q++) {
      const cx = x * 2 + (q & 1),
        cy = y * 2 + (q >> 1);
      if (slotAt(key(l - 1, cx, cy)) < 0) spread(l - 1, cx, cy, e);
    }
  }
  const parentEntry = (l, x, y) => (l + 1 < NL ? table[key(l + 1, x >> 1, y >> 1)] : 0);
  function evict(s) {
    slotOf.delete(s.key);
    spread(s.l, s.x, s.y, parentEntry(s.l, s.x, s.y));
    s.key = -1;
    free.push(s.i);
    S.used--;
  }
  let want = new Map(),
    lastFb = null;
  const heldBias = () => Math.min(Math.max(o.bias, 0), 0.5);
  function demand(fb, bias, keep = false, wide = false) {
    const W = new Map(),
      sh = 7,
      hold = heldBias();
    const add = (l, x, y) => {
      for (let up = 0; l < NL && up <= o.parents; l++, x >>= 1, y >>= 1, up++) {
        const k = key(l, x, y);
        const w = W.get(k);
        if (w) {
          w.n++;
          if (w.up <= up) return;
          w.up = up;
          continue;
        }
        W.set(k, { k, l, x, y, n: 1, up });
      }
    };
    const st = row >> 2,
      maxX = A.width - 1,
      maxY = A.height - 1,
      sc = fb.scale || 8;
    const req = (l, x, y, rr, mat) => {
      if (l >= NL || off[mat]) return;
      const s = sh + l;
      rr = Math.min(rr, 48 << l);
      const x0 = Math.max(0, x - rr) >> s,
        x1 = Math.min(maxX, x + rr) >> s,
        y0 = Math.max(0, y - rr) >> s,
        y1 = Math.min(maxY, y + rr) >> s;
      for (let yy = y0; yy <= y1; yy++) {
        if (A.rowMat[yy >> (NL - 1 - l)] !== mat) continue;
        for (let xx = x0; xx <= x1; xx++) add(l, xx, yy);
      }
    };
    for (let j = 0; j < FH; j++)
      for (let i = 0; i < FW; i++) {
        const a = fb[j * st + i * 2];
        if (!(a & 0x80000000)) continue;
        const x = a & 0x3ffff,
          y = fb[j * st + i * 2 + 1],
          lod = ((a >>> 18) & 0xfff) / 256 + bias,
          q = Math.max(lod - 0.5, 0);
        const mat = A.rowMat[y >> (sh + NL - 1)];
        let l = Math.floor(q),
          f = q - l;
        if (l >= NL - 1) {
          if (q - hold - far[mat] >= NL + 0.7) continue;
          l = NL - 1;
          f = 0;
        }
        const rr = 2 ** Math.max(lod, 0) * sc * (wide ? o.reach * 1.6 : o.reach);
        if (f < 0.7 + 0.1) req(l, x, y, rr, mat);
        if (f > 0.3 - 0.1) req(l + 1, x, y, rr, mat);
      }
    if (o.minHits > 1 && !wide)
      for (const [k, w] of W) if (w.n < o.minHits && w.l < NL - 1 && !(keep && slotAt(k) >= 0)) W.delete(k);
    return W;
  }
  let chosenAt = 0;
  function choose(fb, keep = false, wide = false) {
    chosenAt = o.bias;
    if (wide) {
      const W = demand(fb, o.bias, false, true);
      if (W.size <= NS * 0.97) return { W, b: 0 };
    }
    let b = 0,
      W = demand(fb, o.bias, keep);
    while (W.size > NS * 0.97 && b < 4) {
      b += 0.25;
      W = demand(fb, o.bias + b, keep);
    }
    return { W, b };
  }
  const jobs = new Uint32Array(nGU * BATCH * 4);
  function generate(enc, list, instant) {
    if (!list.length) return;
    const by = P.groups.map(() => []);
    for (const w of list) by[A.rowMat[w.y >> (NL - 1 - w.l)]].push(w);
    let n = 0,
      bi = 0;
    const g = Math.ceil(TILE / 8),
      gb = Math.ceil(NB / 8);
    by.forEach((L, m) => {
      for (let i = 0; i < L.length; i += BATCH, bi++) {
        groupsFor(bi);
        const part = L.slice(i, i + BATCH);
        const pass = enc.beginComputePass({ label: 'interior.pages' }),
          dst = [];
        part.forEach((w, j) => {
          const s = slots[free.pop()];
          s.key = w.k;
          s.l = w.l;
          s.x = w.x;
          s.y = w.y;
          s.used = clock;
          slotOf.set(w.k, s.i);
          S.used++;
          fade[s.i] = instant || o.fade <= 0 ? 1 : 0.001;
          if (!instant) fading.add(s.i);
          else fading.delete(s.i);
          jobs.set([w.x, w.y, w.l, s.i], (bi * BATCH + j) * 4);
          dst.push(s.i);
        });
        pass.setPipeline(pipes.gens[P.groups[m].detail]);
        pass.setBindGroup(0, genG[bi]);
        pass.setBindGroup(1, matG[m]);
        pass.dispatchWorkgroups(g, g, part.length);
        pass.setPipeline(pipes.der);
        pass.setBindGroup(0, derG[bi]);
        pass.dispatchWorkgroups(gb, gb, part.length);
        pass.end();
        if (pipes.bc)
          dst.forEach((si, j) => {
            const origin = [(si % PW) * TILE, Math.floor(si / PW) * TILE];
            enc.copyBufferToTexture({ buffer: blkB, offset: j * 2 * BLK, bytesPerRow: BROW }, { texture: tA, origin }, [
              TILE,
              TILE,
            ]);
            enc.copyBufferToTexture(
              { buffer: blkB, offset: (j * 2 + 1) * BLK, bytesPerRow: BROW },
              { texture: tB, origin },
              [TILE, TILE],
            );
          });
      }
    });
    n = bi * BATCH;
    dev.queue.writeBuffer(jobB, 0, jobs, 0, n * 4);
    for (const w of [...list].sort((a, b) => b.l - a.l)) spread(w.l, w.x, w.y, entry(slots[slotAt(w.k)]));
    S.generated = list.length;
    S.total += list.length;
    fadeDirty = true;
  }
  const fading = new Set();
  let fadeDirty = false;
  function makeRoom(n) {
    if (free.length >= n) return n;
    const cand = slots.filter((s) => s.key >= 0 && !want.has(s.key)).sort((a, b) => a.used - b.used || a.l - b.l);
    for (const s of cand) {
      if (free.length >= n) break;
      evict(s);
    }
    return Math.min(n, free.length);
  }
  function fill(enc, cap, instant) {
    S.generated = 0;
    const miss = [];
    for (const w of want.values()) {
      const s = slotAt(w.k);
      if (s >= 0) slots[s].used = clock;
      else miss.push(w);
    }
    S.wanted = want.size;
    miss.sort((a, b) => b.l - a.l || b.n - a.n || a.k - b.k);
    if (!cap && paused) {
      S.pending = miss.length;
      return;
    }
    if (!cap) cap = Math.max(o.perFrame, Math.min(o.burst, Math.ceil((miss.length - 40) / 20)));
    const n = makeRoom(Math.min(cap, miss.length));
    S.pending = miss.length - n;
    generate(enc, miss.slice(0, n), instant);
  }
  function flush() {
    if (dhi >= dlo) {
      dev.queue.writeBuffer(tableB, dlo * 4, table, dlo, dhi - dlo + 1);
      dlo = 1e9;
      dhi = -1;
    }
    if (fadeDirty) {
      dev.queue.writeBuffer(fadeB, 0, fade);
      fadeDirty = false;
    }
    U.set([
      o.bias + autoBias + o.over,
      o.aniso,
      o.strength,
      o.debug,
      PW,
      1 / AW,
      1 / AH,
      o.slope,
      o.colour,
      o.rough,
      o.broad,
      o.damp,
    ]);
    U[15] = heldBias();
    U[19] = o.relief;
    U[27] = o.march;
    U[31] = o.floorShare;
    dev.queue.writeBuffer(uB, 0, U);
  }
  const readFb = async (rb, scale) => {
    try {
      await rb.b.mapAsync(1);
      const d = new Uint32Array(rb.b.getMappedRange().slice(0));
      rb.b.unmap();
      d.scale = scale;
      return d;
    } finally {
      rb.busy = false;
    }
  };
  const ask = (rb, v) => {
    rb.busy = true;
    const enc = dev.createCommandEncoder({ label: 'interior.pages.feedback' });
    encodeFeedback(enc, v, rb);
    dev.queue.submit([enc.finish()]);
    return readFb(rb, scaleOf(v));
  };
  let epoch = 0,
    ready = null,
    played = false,
    ahead = null,
    inflight = 0,
    tick = 0,
    stale = false,
    dead = false;
  const scaleOf = (v) => (v.height / FH) * o.margin;
  const hPipes = {};
  const api = {
    o,
    layout,
    group,
    idB,
    factB,
    chartB,
    edgeB,
    pipes,
    matG,
    jobB,
    indexB,
    atlas: A,
    plan: P,
    bytes,
    tA,
    tB,
    async prepare(v, cut = false) {
      const e = ++epoch;
      played = cut;
      if (ahead && ahead.v.id === v.id) {
        ready = ahead.fb;
        return;
      }
      const rb = ring.find((r) => !r.busy) || { b: buf(row * FH, 1, 'pages.rb'), busy: false };
      if (!ring.includes(rb)) ring.push(rb);
      const fb = await ask(rb, v);
      if (e === epoch) ready = fb;
    },
    prefetch(v) {
      const rb = ring.find((r) => !r.busy);
      if (!rb || inflight) return false;
      inflight++;
      const e = ++epoch;
      ask(rb, v).then(
        (fb) => {
          inflight--;
          if (dead || e !== epoch) return;
          ahead = { v, fb };
          lastFb = fb;
          const c = choose(fb);
          want = c.W;
          autoBias = c.b;
          S.pending = 1;
        },
        () => {
          inflight--;
        },
      );
      return true;
    },
    warm(enc, share = 1) {
      clock++;
      const n = Math.round(o.perFrame * share);
      if (S.pending && n && !paused) {
        fill(enc, n, true);
        flush();
      } else S.generated = 0;
    },
    update(enc, v, dt, { exact = false, moved = true, held = false } = {}) {
      clock++;
      if (ready) {
        lastFb = ready;
        ready = null;
        ahead = null;
        const c = choose(lastFb, false, exact);
        want = c.W;
        autoBias = c.b;
        for (const s of slots) if (s.key >= 0 && !want.has(s.key)) evict(s);
        fading.clear();
        fade.fill(1);
        fadeDirty = true;
        fill(enc, played && !exact ? o.atCut : NS, true);
        played = false;
        tick = 0;
        stale = false;
        flush();
        return;
      }
      if (moved) stale = true;
      if (fading.size) {
        for (const i of fading) {
          fade[i] = Math.min(1, held ? 1 : fade[i] + dt / o.fade);
          if (fade[i] >= 1) fading.delete(i);
        }
        fadeDirty = true;
      }
      if (stale && !exact && (held || tick % o.every === 0) && inflight < 2) {
        const rb = ring.find((r) => !r.busy);
        if (rb) {
          inflight++;
          stale = false;
          const e = epoch;
          ask(rb, v).then(
            (fb) => {
              inflight--;
              if (dead || e !== epoch) return;
              lastFb = fb;
              const c = choose(fb, true);
              want = c.W;
              autoBias = c.b;
              S.pending = 1;
            },
            () => {
              inflight--;
            },
          );
        }
      }
      tick++;
      if (S.pending) fill(enc, held ? NS : 0, held);
      else S.generated = 0;
      flush();
    },
    apply(q) {
      Object.assign(o, quality(q));
      if (lastFb && Math.abs(o.bias - chosenAt) > 0.1) {
        const c = choose(lastFb, true);
        want = c.W;
        autoBias = c.b;
        S.pending = 1;
      }
      flush();
    },
    hold(on) {
      paused = !!on;
    },
    async readHeight(id, x, y, texel, w, h) {
      const c = A.charts[id];
      if (!c) throw new Error('no chart ' + id);
      const g = P.groups[c.mat],
        row = Math.ceil(w / 32) * 32;
      hPipes[g.detail] ||= compute(
        dev,
        genCode(pipes.src[g.detail], cfg).split('fn findChart')[0] +
          `
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u32(G[0].z) || g.y >= u32(G[0].w)) { return; }
  chId = u32(G[0].x); ch = charts[chId]; fact = facts[chId];
  let t = G[0].y; let d = detail(G[7].xy + (vec2f(g.xy) + 0.5) * t, t, u32(ch.ax.w));
  textureStore(gA, vec2i(g.xy), vec4f(d.color, d.rough));
  textureStore(gB, vec2i(g.xy), vec4f(d.height * 1000.0, d.slope, d.cavity));
}`,
        'interior.pages.height',
        dev.createPipelineLayout({ bindGroupLayouts: [pipes.genL, pipes.matL] }),
      );
      const pipe = await hPipes[g.detail];
      const u = new Float32Array(32);
      u.set([id, texel, w, h]);
      u.set(tune, 4);
      u.set([x, y], 28);
      const ub = dev.createBuffer({ size: 128, usage: 72 });
      dev.queue.writeBuffer(ub, 0, u);
      const [ta, tb] = [0, 1].map(() => dev.createTexture({ size: [row, h], format: 'rgba16float', usage: 8 | 1 }));
      const rb = dev.createBuffer({ size: row * h * 8, usage: 9 }),
        enc = dev.createCommandEncoder(),
        pass = enc.beginComputePass();
      pass.setPipeline(pipe);
      pass.setBindGroup(
        0,
        bg(pipes.genL, [
          ...head(0).slice(0, 3),
          { buffer: ub },
          ta.createView(),
          tb.createView(),
          { buffer: factB },
          { buffer: edgeB },
        ]),
      );
      pass.setBindGroup(1, matG[c.mat]);
      pass.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
      pass.end();
      enc.copyTextureToBuffer({ texture: tb }, { buffer: rb, bytesPerRow: row * 8 }, [row, h]);
      dev.queue.submit([enc.finish()]);
      await rb.mapAsync(1);
      const v16 = new Uint16Array(rb.getMappedRange()),
        out = new Float32Array(w * h);
      const half = (v) => {
        const e = (v >> 10) & 31,
          m = v & 1023,
          f = e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24;
        return v & 32768 ? -f : f;
      };
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out[j * w + i] = half(v16[(j * row + i) * 4]) / 1000;
      rb.destroy();
      ta.destroy();
      tb.destroy();
      ub.destroy();
      return out;
    },
    setTune(a) {
      tune.set(a);
      writeGU();
    },
    clear() {
      for (const s of slots) if (s.key >= 0) evict(s);
      fading.clear();
      flush();
    },
    get fb() {
      return lastFb;
    },
    demand,
    choose,
    FW,
    FH,
    row,
    refill() {
      if (lastFb) {
        ready = lastFb;
        played = false;
      }
    },
    get busy() {
      return !!(stale || inflight || S.pending || fading.size);
    },
    stats() {
      const per = new Array(NL).fill(0);
      for (const s of slots) if (s.key >= 0) per[s.l]++;
      return {
        pool: NS,
        used: S.used,
        wanted: S.wanted,
        pending: S.pending,
        generated: S.generated,
        total: S.total,
        perLevel: per,
        bias: o.bias + autoBias,
        q: o.q,
        mb: +(bytes / 1e6).toFixed(1),
        charts: A.charts.length,
      };
    },
    dispose() {
      dead = true;
      for (const x of owned) x.destroy();
    },
  };
  flush();
  return api;
}
