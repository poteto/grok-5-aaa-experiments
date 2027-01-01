import * as W_ from './shaders.js';

export const CULL = {
  w: 512,
  h: 288,
  flags: 7,
  dflags: 7,
  back: 0.000004,
  bias: 1.01,
  grow: 1.0,
  push: 0.03,
  dbias: 1.02,
  dgrow: 1.0,
  dpush: 0.05,
  slack: 0,
  slackFar: 0,
  rock: true,
  occFar: 12,
  occMost: 320000,
  stock: true,
  dense: true,
  least: 150000,
  room: 1200000,
};

const inView = (b, pl) => {
  for (let k = 0; k < 20; k += 4) {
    const x = pl[k] > 0 ? b[3] : b[0],
      y = pl[k + 1] > 0 ? b[4] : b[1],
      z = pl[k + 2] > 0 ? b[5] : b[2];
    if (pl[k] * x + pl[k + 1] * y + pl[k + 2] * z + pl[k + 3] < -0.05) return false;
  }
  return true;
};
const noop = () => {};
const CODE = 1 << 28;
const ARGS = 120;

export function createCull(engine, o0 = {}) {
  const o = { ...CULL, ...o0 },
    d = engine.device,
    BU = GPUBufferUsage,
    CS = GPUShaderStage.COMPUTE;
  const api = {
    o,
    on: true,
    ready: false,
    active: false,
    stats: { frames: 0, stockIn: 0, denseIn: 0, stockOut: 0, denseOut: 0, occ: 0, mb: 0, why: 'loading' },
  };
  let vb = null,
    ib = null,
    hostDraw = null,
    seen = null,
    D = null,
    reef = null,
    dead = false;
  const own = [],
    known = new Map();
  const keep = (r) => (own.push(r), r);
  const mk = d.createBuffer;
  d.createBuffer = function (desc) {
    const l = desc && desc.label;
    if ((l === 'corals.v' || l === 'corals.i') && desc.size <= d.limits.maxStorageBufferBindingSize) {
      const b = mk.call(this, { ...desc, usage: desc.usage | BU.STORAGE });
      if (l === 'corals.v') vb = b;
      else if (l === 'corals.i') ib = b;
      return b;
    }
    return mk.call(this, desc);
  };
  api.attach = (m, s) => {
    hostDraw = m.draw;
    seen = s;
  };
  api.note = (pipe, ds) => {
    known.set(pipe, (ds.cullMode || 'back') === 'back' && api.motion?.(ds.wgsl) === 'fixed');
  };
  api.dense = (x) => {
    D = x;
  };
  let P = null,
    blk = null,
    ind = null,
    hz = null,
    oub = null,
    obg = null,
    obg2 = null,
    hbg0 = null,
    hbg1 = null,
    passDesc = null,
    S = null,
    X = null;
  const levels = [];
  let W = 0,
    H = 0;
  const NEAR = 0.05,
    FAR = 400,
    ZA = FAR / (FAR - NEAR),
    ZB = (NEAR * FAR) / (FAR - NEAR);
  const comp = async (label, code, types) => {
    const l = d.createBindGroupLayout({
      entries: types.map((t, binding) => ({
        binding,
        visibility: CS,
        ...(t === 'depth'
          ? { texture: { sampleType: 'depth' } }
          : { buffer: { type: t === 'u' ? 'uniform' : t === 'r' ? 'read-only-storage' : 'storage' } }),
      })),
    });
    const p = await d.createComputePipelineAsync({
      label,
      layout: d.createPipelineLayout({ bindGroupLayouts: [l] }),
      compute: { module: d.createShaderModule({ code, label }), entryPoint: 'main' },
    });
    return {
      p,
      bind: (list) => [
        p,
        d.createBindGroup({
          layout: l,
          entries: list.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
        }),
      ],
    };
  };
  const buf = (label, size, usage) =>
    d.createBuffer({ label, size: Math.max(256, Math.ceil(size / 16) * 16), usage: usage | BU.COPY_DST });
  const use = (cp, g, x, y = 1) => {
    cp.setPipeline(g[0]);
    cp.setBindGroup(0, g[1]);
    cp.dispatchWorkgroups(x, y);
  };
  const useI = (cp, g) => {
    cp.setPipeline(g[0]);
    cp.setBindGroup(0, g[1]);
    cp.dispatchWorkgroupsIndirect(ind, 0);
  };
  const wide = (cp, g, n) => {
    const nx = Math.min(n, 32768);
    use(cp, g, nx, Math.ceil(n / nx));
  };
  const lane = (name, dense) => {
    const U = new ArrayBuffer(320);
    return {
      name,
      dense,
      ub: keep(buf(name + '.u', 320, BU.UNIFORM)),
      U,
      F: new Float32Array(U),
      I: new Uint32Array(U),
      cap: 0,
      rcap: 0,
      icap: 0,
      J: null,
      n: 0,
      r: 0,
      out: null,
      jb: null,
      rb: null,
      ab: null,
      vl: null,
      tb: null,
      g: null,
      src: null,
      dst: null,
    };
  };
  const bufsOf = (L) => [L.jb, L.rb, L.ab, L.vl, L.tb];
  const memory = () => {
    let n = W * H * 4;
    for (const b of own) n += b.size || 0;
    for (const L of [S, X]) if (L) for (const b of [...bufsOf(L), L.out]) n += b?.size || 0;
    api.stats.mb = +(n / 1e6).toFixed(1);
  };
  function room(L, blocks, ranges, idx = 0) {
    let ch = false;
    if (ranges > L.rcap || blocks > L.cap) {
      L.rcap = Math.max(L.rcap, Math.ceil(ranges * 1.25) + 8);
      L.cap = Math.max(L.cap, Math.ceil(blocks * 1.2) + 512);
      for (const b of bufsOf(L)) b?.destroy();
      L.J = new Uint32Array((L.rcap + (L.dense ? L.cap : 0)) * 4);
      L.jb = buf(L.name + '.jobs', L.J.byteLength, BU.STORAGE);
      L.rb = buf(L.name + '.res', L.cap * 32, BU.STORAGE);
      L.ab = buf(L.name + '.args', L.rcap * (L.dense ? 20 : ARGS), BU.STORAGE | BU.INDIRECT | BU.COPY_SRC);
      if (!L.dense) {
        L.vl = buf(L.name + '.vis', L.cap * 16, BU.STORAGE);
        L.tb = buf(L.name + '.tot', (L.rcap + 1) * 16, BU.STORAGE | BU.COPY_SRC);
      }
      ch = true;
    }
    if (idx > L.icap) {
      L.icap = Math.ceil(idx / 3) * 3;
      L.out?.destroy();
      L.out = buf(L.name + '.i', L.icap * 4, BU.STORAGE | BU.INDEX);
      ch = true;
    }
    return ch;
  }
  const tail = (L, src, emit) => [
    P.count.bind([L.jb, L.rb, L.tb]),
    P.place.bind([L.ub, L.tb]),
    P.sscan.bind([L.jb, L.rb, L.ab, L.tb]),
    emit,
  ];
  function bindStock() {
    const L = S;
    L.g = [
      P.cs.bind([L.ub, L.jb, blk, hz, L.rb, L.vl, ind]),
      P.ind.bind([ind]),
      P.ref.bind([L.ub, vb, ib, L.vl, L.rb, hz, ind]),
      ...tail(L, ib, P.emitL.bind([L.ub, ib, L.rb, L.out, L.vl, ind])),
    ];
    memory();
  }
  function bindDense(A) {
    const L = X;
    L.g = [
      P.cd.bind([L.ub, A.vb, A.ib, L.jb, L.rb, hz, A.mb, A.wb]),
      P.scan.bind([L.jb, L.rb, L.ab]),
      P.emit.bind([L.ub, A.ib, L.rb, A.out]),
    ];
    L.src = A.ib;
    L.dst = A.out;
    memory();
  }
  function setU(L, eye, flags, bias, grow, push) {
    const F = L.F,
      I = L.I;
    F.set(engine.viewProj, 0);
    F[16] = eye[0];
    F[17] = eye[1];
    F[18] = eye[2];
    F[19] = L.r;
    F[20] = L.dense ? Math.max(0, +o.slack || 0) : 0;
    F[21] = L.dense ? Math.max(0, +o.slackFar || 0) : 0;
    F[22] = o.back;
    F[24] = bias;
    F[25] = grow;
    F[26] = push;
    F[27] = L.icap;
    I[28] = L.n;
    I[29] = L.r;
    I[30] = levels.length;
    I[31] = flags;
    for (let k = 0; k < levels.length; k++) {
      I[32 + k * 4] = levels[k][0];
      I[33 + k * 4] = levels[k][1];
      I[34 + k * 4] = levels[k][2];
    }
    d.queue.writeBuffer(L.ub, 0, L.U);
    d.queue.writeBuffer(L.jb, 0, L.J, 0, (L.dense ? L.r + L.n : L.r) * 4);
  }
  function runStock(cp) {
    const g = S.g;
    use(cp, g[0], S.r);
    use(cp, g[1], 1);
    useI(cp, g[2]);
    use(cp, g[3], S.r);
    use(cp, g[4], 1);
    use(cp, g[5], S.r);
    useI(cp, g[6]);
  }
  async function start() {
    const mod = d.createShaderModule({ code: W_.OCC_WGSL, label: 'cull.occ' });
    const defs = {
      h0: [W_.HIZ0_WGSL, ['u', 'depth', 'w']],
      h1: [W_.HIZ1_WGSL, ['u', 'w']],
      build: [W_.BUILD_WGSL, ['r', 'r', 'w']],
      cs: [W_.STOCK_WGSL, ['u', 'r', 'r', 'r', 'w', 'w', 'w']],
      ind: [W_.IND_WGSL, ['w']],
      ref: [W_.REFINE_WGSL, ['u', 'r', 'r', 'r', 'w', 'r', 'r']],
      count: [W_.COUNT_WGSL, ['r', 'r', 'w']],
      place: [W_.PLACE_WGSL, ['u', 'w']],
      sscan: [W_.SSCAN_WGSL, ['r', 'w', 'w', 'r']],
      emit: [W_.emitWGSL(false), ['u', 'r', 'r', 'w']],
      emitL: [W_.emitWGSL(true), ['u', 'r', 'r', 'w', 'r', 'r']],
      cd: [W_.DENSE_WGSL, ['u', 'r', 'r', 'r', 'w', 'r', 'r', 'r']],
      scan: [W_.SCAN_WGSL, ['r', 'w', 'w']],
    };
    const names = Object.keys(defs);
    const [occ, ...made] = await Promise.all([
      d.createRenderPipelineAsync({
        label: 'cull.occ',
        layout: 'auto',
        vertex: {
          module: mod,
          entryPoint: 'vs',
          buffers: [{ arrayStride: 32, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }],
        },
        primitive: { cullMode: 'back' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less-equal' },
      }),
      ...names.map((n) => comp('cull.' + n, ...defs[n])),
    ]);
    if (dead) return;
    P = { occ };
    names.forEach((n, i) => (P[n] = made[i]));
    ind = keep(buf('cull.ind', 16 + 8192, BU.STORAGE | BU.INDIRECT));
    const nb = Math.ceil(ib.size / 12 / 64);
    blk = keep(buf('cull.blocks', nb * 16, BU.STORAGE));
    {
      const e = d.createCommandEncoder(),
        c = e.beginComputePass(),
        g = Math.ceil(nb / 64);
      use(c, P.build.bind([vb, ib, blk]), Math.min(g, 4096), Math.ceil(g / 4096));
      c.end();
      d.queue.submit([e.finish()]);
    }
    W = o.w;
    H = o.h;
    let w = W,
      h = H,
      at = 0;
    while (levels.length < 12) {
      levels.push([w, h, at]);
      at += w * h;
      if (w === 1 && h === 1) break;
      w = Math.ceil(w / 2);
      h = Math.ceil(h / 2);
    }
    const target = keep(
      d.createTexture({
        label: 'cull.depth',
        size: [W, H],
        format: 'depth32float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      }),
    );
    hz = keep(buf('cull.hiz', at * 4, BU.STORAGE));
    const zb = keep(buf('cull.z', 208, BU.UNIFORM));
    const Z = new ArrayBuffer(208),
      ZF = new Float32Array(Z),
      ZI = new Uint32Array(Z);
    ZF[0] = ZA;
    ZF[1] = ZB;
    ZI[2] = levels.length;
    levels.forEach((v, k) => ZI.set(v, 4 + k * 4));
    d.queue.writeBuffer(zb, 0, Z);
    const view = target.createView();
    passDesc = {
      label: 'cull.occ',
      colorAttachments: [],
      depthStencilAttachment: { view, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
    };
    oub = keep(buf('cull.ov', 80, BU.UNIFORM));
    obg = d.createBindGroup({
      layout: occ.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: oub } }],
    });
    obg2 = d.createBindGroup({ layout: engine.shadowViewBGL, entries: [{ binding: 0, resource: { buffer: oub } }] });
    hbg0 = P.h0.bind([zb, view, hz]);
    hbg1 = P.h1.bind([zb, hz]);
    S = lane('cull.s', false);
    X = lane('cull.d', true);
    room(S, 8192, 256, 3 * 400000);
    bindStock();
    room(X, 4096, 8);
    api.ready = true;
    api.stats.why = '';
  }
  const list = [];
  let recPipe = null,
    recBad = false,
    recMine = false;
  const rec = {
    setPipeline(p) {
      if (recPipe && recPipe !== p) recBad = true;
      recPipe = p;
    },
    setBindGroup: noop,
    setVertexBuffer(i, b, off) {
      if (i === 0 && (b !== vb || off)) recBad = true;
    },
    setIndexBuffer(b, f, off) {
      recMine = b === ib && !off;
    },
    drawIndexed(count, inst = 1, first = 0, base = 0) {
      if (!recMine || !count || inst !== 1 || base || first % 3) return;
      list.push(first, count);
    },
  };
  const recProxy = new Proxy(rec, { get: (t, k) => t[k] || noop });
  const map = new Map(),
    pool = [],
    fake = { buf: { live: true }, map };
  const OV = new Float32Array(20),
    SM = [{ mat: OV.subarray(0, 16) }, { mat: OV.subarray(0, 16) }];
  const pl = new Float32Array(20);
  let stockOn = false,
    denseOn = false,
    frame = null,
    spare = null,
    film = null,
    live = false,
    zDone = false,
    mode = 0,
    total = 0,
    dtot = 0;
  const record = (state) => {
    list.length = 0;
    recPipe = null;
    recBad = false;
    recMine = false;
    hostDraw(recProxy, state);
    if (recBad || !recPipe || !known.get(recPipe)) list.length = 0;
    let t = 0;
    for (let i = 1; i < list.length; i += 2) t += list[i];
    return t;
  };
  const entry = (r, f, c) => {
    const e = (pool[r] ||= [0, 3, 3, 0]);
    e[0] = CODE + r * 6;
    e[3] = c;
    map.set(f, e);
  };
  const blocks = (f, c) => Math.floor((f + c - 3) / 192) - Math.floor(f / 192) + 1;
  const fit = (nb, R, idx) => {
    if (room(S, Math.max(nb, 1), R, idx > S.icap ? Math.ceil(idx * 1.15) : 0)) bindStock();
  };
  function lay(t) {
    let nb = 0;
    for (let i = 0; i < list.length; i += 2) nb += blocks(list[i], list[i + 1]);
    const R = list.length >> 1;
    fit(nb, R, Math.min(t, o.room * 3));
    spare = t > S.icap ? ib : null;
    const J = S.J;
    let b = 0;
    map.clear();
    for (let r = 0; r < R; r++) {
      const f = list[r * 2],
        c = list[r * 2 + 1];
      J[r * 4] = f / 3;
      J[r * 4 + 1] = c / 3;
      J[r * 4 + 2] = 0xffffffff;
      J[r * 4 + 3] = b;
      b += blocks(f, c);
      entry(r, f, c);
    }
    S.n = b;
    S.r = R;
    stockOn = true;
  }
  let cells = null,
    cellKey = -1,
    spans = null;
  const tmp = [],
    SH = 8;
  function owners(A) {
    const st = D.stats.stream,
      key = st ? st.installs * 4096 + (st.evictions & 4095) : 0;
    if (cells && key === cellKey) return;
    cellKey = key;
    const n = ((A.ib.size >> 2) >> SH) + 1;
    if (!cells) {
      cells = new Int32Array(n);
      let m = 0;
      for (const s of D.sets) m += s.vat.length;
      spans = new Uint32Array(m * 2);
    }
    tmp.length = 0;
    for (const s of D.sets)
      for (let i = 0; i < s.vat.length; i++)
        if (s.vat[i] >= 0 && s.pages[i].len !== 0) tmp.push(s.iat[i] * 4096 + s.id);
    tmp.sort((a, b) => a - b);
    let c = 0;
    for (let k = 0; k < tmp.length; k++) {
      const at = Math.floor(tmp[k] / 4096),
        id = tmp[k] - at * 4096;
      spans[k * 2] = at;
      spans[k * 2 + 1] = D.sets[id].g0;
      const e = at >> SH;
      while (c < e) cells[c++] = k - 1;
      cells[e] = k;
      c = e + 1;
    }
    while (c < n) cells[c++] = tmp.length - 1;
  }
  function g0Of(first) {
    let k = cells[first >> SH];
    while (k > 0 && spans[k * 2] > first) k--;
    return k < 0 ? 0 : spans[k * 2 + 1];
  }
  function begin(state) {
    if (frame === state) return;
    frame = state;
    stockOn = denseOn = false;
    api.active = false;
    spare = null;
    zDone = false;
    mode = 0;
    total = dtot = 0;
    film = null;
    if (D) D.api.cutOut = null;
    const st = api.stats;
    st.stockIn = st.denseIn = st.occ = 0;
    if (!api.ready || dead) return;
    const sv = engine.save;
    const saved = !sv || (sv.on && sv.parts?.seen?.on !== false);
    live = api.on && saved;
    if (!live) {
      st.why = 'off';
      return;
    }
    if (seen && saved) {
      seen.o.on = true;
      film = seen.pick(state);
    }
    if (film) {
      st.why = 'film path';
      return;
    }
    total = o.stock ? record(state) : 0;
    const A = D?.A(),
      draws = A ? D.draws() : null;
    if (o.dense && draws && draws.length && draws[0] < 128 && A.mb && D.ok()) {
      for (let i = 2; i < draws.length; i += 3) dtot += draws[i];
      let acc = 0,
        j = 0;
      const SJ = A.J;
      while (acc < dtot && j * 4 < SJ.length) {
        if (SJ[j * 4 + 3] !== 0xffffffff || SJ[j * 4 + 1] !== acc) {
          dtot = 0;
          break;
        }
        acc += SJ[j * 4 + 2];
        j++;
      }
      if (acc !== dtot) dtot = 0;
    }
    if ((total + dtot) / 3 < o.least) {
      st.why = 'light view';
      dtot = 0;
      return;
    }
    st.why = '';
    api.active = true;
    st.frames++;
    mode = 1;
  }
  function depth(enc, state) {
    if (zDone) return;
    zDone = true;
    const eye = state.camera.position,
      M = engine.viewProj,
      A = D?.A();
    OV.set(M);
    for (let c = 0; c < 4; c++) OV[c * 4 + 2] = ZA * M[c * 4 + 3] - (c === 3 ? ZB : 0);
    d.queue.writeBuffer(oub, 0, OV);
    for (let k = 0; k < 5; k++) {
      const i = k < 2 ? 0 : k < 4 ? 1 : 2,
        s = k === 4 ? -1 : k & 1 ? -1 : 1;
      const a = M[3] + s * M[i],
        b = M[7] + s * M[4 + i],
        c = M[11] + s * M[8 + i],
        e = M[15] + s * M[12 + i],
        l = Math.hypot(a, b, c) || 1;
      pl[k * 4] = a / l;
      pl[k * 4 + 1] = b / l;
      pl[k * 4 + 2] = c / l;
      pl[k * 4 + 3] = e / l;
    }
    let occ = 0;
    const p = enc.beginRenderPass(passDesc);
    const T = reef.parts.terrain;
    if (o.rock && T?.drawShadow) {
      const sm = engine.shadowMats;
      engine.shadowMats = SM;
      try {
        p.setBindGroup(0, obg2);
        T.drawShadow(p, 0, state);
      } finally {
        engine.shadowMats = sm;
      }
    }
    if (A && o.occFar > 0 && D.api.on && !D.api.hide) {
      p.setPipeline(P.occ);
      p.setBindGroup(0, obg);
      p.setVertexBuffer(0, A.vb);
      p.setIndexBuffer(A.ib, 'uint32');
      const lim = o.occFar * o.occFar;
      for (const s of D.sets) {
        const n = s.pages[0].len;
        if (s.skip || !n) continue;
        const b = s.box,
          dx = Math.max(b[0] - eye[0], 0, eye[0] - b[3]),
          dy = Math.max(b[1] - eye[1], 0, eye[1] - b[4]),
          dz = Math.max(b[2] - eye[2], 0, eye[2] - b[5]);
        if (dx * dx + dy * dy + dz * dz > lim || !inView(b, pl)) continue;
        p.drawIndexed(n, 1, s.iat[0]);
        occ += n / 3;
        if (occ > o.occMost) break;
      }
    }
    p.end();
    api.stats.occ = occ;
    const cp = enc.beginComputePass({ label: 'cull.hiz' });
    use(cp, hbg0, Math.ceil(W / 16), Math.ceil(H / 16));
    use(cp, hbg1, 1);
    cp.end();
  }
  const cut = { ib: null, ranges: [] },
    cutPool = [];
  let dpipe = null,
    nd = 0,
    dbad = false;
  const drec = new Proxy(
    {
      setPipeline(p) {
        dpipe = p;
      },
      drawIndexed(count, inst = 1, first = 0, base = 0, fi = 0) {
        const dr = D.draws();
        let i = nd * 3;
        if (dr[i + 1] !== first || dr[i + 2] !== count) {
          i = 0;
          while (i < dr.length && (dr[i + 1] !== first || dr[i + 2] !== count)) i += 3;
        }
        if (i >= dr.length || inst !== 1 || base || fi) {
          dbad = true;
          return;
        }
        const k = i / 3,
          r = (cutPool[k] ||= { pipe: null, first: 0, max: 0, args: null, offset: 0 });
        r.pipe = dpipe;
        r.first = first;
        r.max = count;
        r.args = X.ab;
        r.offset = k * 20;
        nd++;
      },
    },
    { get: (t, k) => t[k] || noop },
  );
  function denseStep(enc, state) {
    begin(state);
    if (mode !== 1 || !dtot) return;
    const A = D.A(),
      draws = D.draws(),
      R = draws.length / 3,
      SJ = A.J;
    let nj = 0,
      nb = 0,
      acc = 0;
    while (acc < dtot) {
      const c = SJ[nj * 4 + 2];
      acc += c;
      nb += ((c + 191) / 192) | 0;
      nj++;
    }
    if (room(X, nb, R) || X.src !== A.ib || X.dst !== A.out) bindDense(A);
    nd = 0;
    dbad = false;
    dpipe = null;
    const n0 = D.stats.draws;
    D.draw(drec, state);
    D.stats.draws = n0;
    if (dbad || nd !== R) return;
    owners(A);
    const J = X.J;
    let b = 0,
      j = 0;
    for (let r = 0; r < R; r++) {
      const a0 = draws[r * 3 + 1],
        end = a0 + draws[r * 3 + 2],
        b0 = b;
      while (j < nj && SJ[j * 4 + 1] < end) {
        const f = SJ[j * 4],
          c = SJ[j * 4 + 2],
          g0 = g0Of(f);
        for (let k = 0; k < c; k += 192) {
          const q = (R + b++) * 4;
          J[q] = f + k;
          J[q + 1] = Math.min(64, (c - k) / 3);
          J[q + 2] = r;
          J[q + 3] = g0;
        }
        j++;
      }
      J[r * 4] = b0;
      J[r * 4 + 1] = b - b0;
      J[r * 4 + 2] = a0;
      J[r * 4 + 3] = end - a0;
    }
    X.n = b;
    X.r = R;
    denseOn = true;
    api.stats.denseIn = dtot / 3;
    setU(X, state.camera.position, o.dflags, o.dbias, o.dgrow, o.dpush);
    depth(enc, state);
    const cp = enc.beginComputePass({ label: 'cull.dense' });
    wide(cp, X.g[0], b);
    use(cp, X.g[1], R);
    wide(cp, X.g[2], b);
    cp.end();
    cut.ib = A.out;
    cut.ranges.length = R;
    for (let r = 0; r < R; r++) cut.ranges[r] = cutPool[r];
    D.api.cutOut = cut;
  }
  function stockStep(enc, state) {
    begin(state);
    if (mode === 1 && total) {
      depth(enc, state);
      lay(total);
      api.stats.stockIn = total / 3;
      setU(S, state.camera.position, o.flags, o.bias, o.grow, o.push);
    } else {
      if (mode === 1) watch(enc);
      return;
    }
    enc.clearBuffer(ind, 0, 16);
    const cp = enc.beginComputePass({ label: 'cull' });
    runStock(cp);
    cp.end();
    if (mode === 1) watch(enc);
  }
  const guard = (f) => (enc, state) => {
    try {
      f(enc, state);
    } catch (e) {
      console.warn('cull: switched off,', e?.message || e);
      api.ready = false;
      stockOn = denseOn = api.active = false;
      mode = 0;
      if (D) D.api.cutOut = null;
      api.stats.why = String(e?.message || e);
    }
  };
  api.step = guard(denseStep);
  api.pick = (state) => (stockOn && state === frame ? fake : null);
  let real = null,
    want = null,
    bound = null;
  const bindTo = (b) => {
    if (bound !== b) {
      real.setIndexBuffer(b, 'uint32');
      bound = b;
    }
  };
  const wrap = {
    setPipeline(p) {
      real.setPipeline(p);
    },
    setBindGroup(i, g, a, b, c) {
      if (a === undefined) real.setBindGroup(i, g);
      else if (c === undefined) real.setBindGroup(i, g, a);
      else real.setBindGroup(i, g, a, b, c);
    },
    setVertexBuffer(i, b, ...r) {
      real.setVertexBuffer(i, b, ...r);
    },
    setIndexBuffer(b, f, ...r) {
      want = b;
      if (b === fake.buf) return;
      if (r.length) {
        real.setIndexBuffer(b, f, ...r);
        bound = null;
      } else bindTo(b);
    },
    drawIndexed(count, inst, first = 0, base = 0, fi = 0) {
      if (first >= CODE) {
        const k = first - CODE,
          r = (k / 6) | 0,
          w = count === 6 ? 0 : k - r * 6 ? 2 : 1;
        if (spare) {
          bindTo(spare);
          real.drawIndexedIndirect(S.ab, r * ARGS + 60 + w * 20);
        }
        bindTo(S.out);
        real.drawIndexedIndirect(S.ab, r * ARGS + w * 20);
        return;
      }
      if (want && want !== fake.buf && bound) bindTo(want);
      real.drawIndexed(count, inst, first, base, fi);
    },
  };
  let dreal = null;
  const dwrap = {
    drawIndexed(count, inst, first = 0, base = 0, fi = 0) {
      for (let i = 0; i < nd; i++) {
        const r = cutPool[i];
        if (r.first === first && r.max === count) return dreal.drawIndexedIndirect(r.args, r.offset);
      }
      dreal.drawIndexed(count, inst, first, base, fi);
    },
  };
  const prox = (t, get) => {
    const cache = new Map();
    return new Proxy(t, {
      get(h, k) {
        const v = h[k];
        if (v) return v;
        const f = get()[k];
        if (typeof f !== 'function') return f;
        let g = cache.get(k);
        if (!g)
          cache.set(
            k,
            (g = (...a) => {
              const p = get();
              return p[k](...a);
            }),
          );
        return g;
      },
    });
  };
  const wp = prox(wrap, () => real),
    dp = prox(dwrap, () => dreal);
  api.drawDense = (draw, p, state) => {
    if (!denseOn || (state && state !== frame)) return draw(p, state);
    dreal = p;
    try {
      return draw(dp, state);
    } finally {
      dreal = null;
    }
  };
  api.install = async () => {
    try {
      reef = engine.modules.find((m) => m.parts?.corals);
      const part = engine.vshade?.part;
      if (!vb || !ib || !hostDraw || !part || !reef?.update) {
        api.stats.why = 'no coral mesh';
        return false;
      }
      await start();
      if (dead) return false;
      const inner = part.drawOpaque;
      part.drawOpaque = function (p, state) {
        if (!stockOn || state !== frame) return inner.call(this, p, state);
        real = p;
        want = bound = null;
        try {
          return inner.call(this, wp, state);
        } finally {
          real = null;
        }
      };
      const up = reef.update,
        step = guard(stockStep);
      reef.update = function (enc, state) {
        up.call(this, enc, state);
        step(enc, state);
      };
      return true;
    } catch (e) {
      console.warn('cull: left out,', e?.message || e);
      api.ready = false;
      api.stats.why = String(e?.message || e);
      return false;
    }
  };
  let pending = null;
  function grab(enc) {
    const ns = stockOn ? S.r : 0,
      n = denseOn ? X.r : 0;
    const rb = d.createBuffer({ size: Math.max(64, 16 + n * 20), usage: BU.MAP_READ | BU.COPY_DST });
    if (ns) enc.copyBufferToBuffer(S.tb, ns * 16, rb, 0, 16);
    if (n) enc.copyBufferToBuffer(X.ab, 0, rb, 16, n * 20);
    return () =>
      rb.mapAsync(GPUMapMode.READ).then(
        () => {
          const a = new Uint32Array(rb.getMappedRange());
          let s = 0;
          for (let i = 0; i < n; i++) s += a[4 + i * 5];
          api.stats.stockOut = a[0] / 3;
          api.stats.denseOut = s / 3;
          rb.destroy();
        },
        () => {},
      );
  }
  function watch(enc) {
    if (api.watch && !pending && api.stats.frames % 30 === 1) {
      const f = grab(enc);
      pending = Promise.resolve()
        .then(f)
        .then(() => {
          pending = null;
        });
    }
  }
  api.drawn = () => {
    api.watch = true;
    return api.stats.stockOut + api.stats.denseOut;
  };
  api.read = async () => {
    const e = d.createCommandEncoder(),
      f = grab(e);
    d.queue.submit([e.finish()]);
    await f();
    return { ...api.stats };
  };
  api.dispose = () => {
    dead = true;
    api.ready = false;
    stockOn = denseOn = false;
    if (D) D.api.cutOut = null;
    for (const r of own) r.destroy();
    own.length = 0;
    for (const L of [S, X]) if (L) for (const b of [...bufsOf(L), L.out]) b?.destroy();
    D = seen = hostDraw = reef = null;
  };
  return api;
}
