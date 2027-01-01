import * as LOD from './lod-contract.js';
import { makeScene } from './scene.js';
import { prepare, SW, TW, GRW, NMAX } from './prep.js';
import { genCode, GATHER, FADE, XW } from './gen.wgsl.js';
import { splice, HDRW } from './splice.js';

const R = (globalThis.__lodstall ||= { packs: [] });
const BU = () => GPUBufferUsage;
const mkBuf = (d, size, usage, data) => {
  const b = d.createBuffer({ size: Math.max(16, Math.ceil(size / 16) * 16), usage: usage | 8 | 4 });
  if (data) d.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength & ~3);
  return b;
};
const up = (d, data, usage = 128) => mkBuf(d, data.byteLength, usage, data);

function hookShaders() {
  const L = (globalThis.__lightHooks ||= {
    on: false,
    splices: {},
    tails: {},
    bufs: new WeakMap(),
    cubes: [],
    raw: null,
    log: [],
  });
  const fn = (code, label) => {
    if (!R.on || label !== 's2-main') return code;
    try {
      const c = splice(code);
      R.spliced = (R.spliced || 0) + 1;
      return c;
    } catch (e) {
      R.spliceErr = String(e.message);
      console.warn('lodstall: splice skipped (' + e.message + ')');
      return code;
    }
  };
  delete L.splices.lodstall;
  L.splices.lodstall = fn;
  if (!L.on && !R.own) {
    R.own = true;
    const P = GPUDevice.prototype,
      make = P.createShaderModule;
    P.createShaderModule = function (desc) {
      if (desc && typeof desc.code === 'string' && !L.on)
        return make.call(this, { ...desc, code: L.splices.lodstall(desc.code, desc.label || '') });
      return make.call(this, desc);
    };
  }
}

export function arm(S, opts, parts) {
  R.packs ||= [];
  R.on = true;
  R.opts = opts;
  R.parts = parts;
  R.S = S;
  R.info = {};
  R.shared = (x) => {
    R.src = x;
    if (R.wantOwn) hookShaders();
  };
  R.make = (C) => make(C);
  R.pre = null;
  R.ahead = (d) => {
    if (R.wantOwn && !R.pre) R.pre = begin(d, R.opts);
  };
  R.wantOwn = parts.length > 0 && (LOD.cfg(S, 'stall').on || !!opts.clay);
  R.shot = null;
  R.shots = {};
  R.bake = (name, path, W, H, move) => {
    if (!name) {
      R.shot = null;
      return;
    }
    R.shot = R.shots[name] = { name, path, W, H };
  };
  R.hold = (name) => {
    R.heldName = name || null;
    R.shot = (name && R.shots[name]) || null;
  };
  R.set = (v, area) => LOD.set(S, v, area);
}

async function loadFile(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('missing ' + url);
  const b = await r.arrayBuffer(),
    h = new Uint8Array(b, 0, Math.min(2, b.byteLength));
  return h[0] === 0x1f && h[1] === 0x8b
    ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : b;
}

async function loader(P) {
  const base = P.url || new URL('./parts/', import.meta.url),
    get = (n) => loadFile(new URL(n, base));
  if (!P.bundle) return get;
  const b = await get(P.bundle),
    n = new DataView(b).getUint32(4, true),
    H = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 8, n)));
  return async (name) => {
    const e = H[name];
    return e ? b.slice(8 + n + e[0], 8 + n + e[0] + e[1]) : get(name);
  };
}

const MIP = `
@group(0) @binding(0) var t: texture_2d<f32>; @group(0) @binding(1) var s: sampler;
struct O { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> O {
  let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return O(vec4f(q * 2.0 - 1.0, 0.0, 1.0), vec2f(q.x, 1.0 - q.y));
}
@fragment fn fs(i: O) -> @location(0) vec4f { return textureSampleLevel(t, s, i.uv, 0.0); }
`;
function layerTex(d, layers, N = 1024) {
  if (!layers.length) {
    const t = d.createTexture({ size: [1, 1, 1], format: 'rgba8unorm', usage: 6 });
    return t;
  }
  const mips = Math.log2(N) + 1,
    t = d.createTexture({ size: [N, N, layers.length], format: 'rgba8unorm', mipLevelCount: mips, usage: 2 | 4 | 16 });
  layers.forEach((a, l) =>
    d.queue.writeTexture({ texture: t, origin: [0, 0, l] }, a, { bytesPerRow: N * 4 }, [N, N, 1]),
  );
  const mod = d.createShaderModule({ code: MIP }),
    smp = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const p = d.createRenderPipeline({
    layout: 'auto',
    vertex: { module: mod, entryPoint: 'vs' },
    fragment: { module: mod, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] },
  });
  const e = d.createCommandEncoder();
  for (let l = 0; l < layers.length; l++)
    for (let m = 1; m < mips; m++) {
      const v = (k) =>
        t.createView({ dimension: '2d', baseMipLevel: k, mipLevelCount: 1, baseArrayLayer: l, arrayLayerCount: 1 });
      const bg = d.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: v(m - 1) },
          { binding: 1, resource: smp },
        ],
      });
      const r = e.beginRenderPass({
        colorAttachments: [{ view: v(m), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
      });
      r.setPipeline(p);
      r.setBindGroup(0, bg);
      r.draw(3);
      r.end();
    }
  d.queue.submit([e.finish()]);
  return t;
}

async function make(C) {
  const { d, S, G, D, sc, st, visible } = C,
    O = R.opts,
    t0 = performance.now();
  const X = { busy: false, reflBusy: false, stock: [], clients: [], own: null, bufs: [] };
  R.reload = async (parts, opts) => {
    if (typeof parts === 'string' || (Array.isArray(parts) && typeof parts[0] === 'string'))
      parts = await Promise.all(
        [].concat(parts).map(async (u) => {
          const url = new URL(u, new URL('./parts/', import.meta.url));
          const m = (await import(url.href + '?r=' + Date.now())).default;
          return { ...m, url: url.href };
        }),
      );
    if (parts) R.parts = parts;
    if (opts) R.opts = { ...R.opts, ...opts };
    R.info = {};
    await st.setScene(st.src);
    return R.info;
  };
  const c0 = LOD.cfg(S, 'stall');
  if (R.wantOwn && R.spliced) {
    try {
      X.own = await makeOwn(C, O, c0);
    } catch (e) {
      console.error('lodstall: ' + (e.stack || e));
      X.own = null;
    }
  }
  R.pre = null;
  if (R.wantOwn && R.spliced && !X.own) {
    const n = Math.ceil(sc.vb.size / 4),
      b = mkBuf(d, (n + HDRW) * 4, 128);
    const e = d.createCommandEncoder();
    e.copyBufferToBuffer(sc.vb, 0, b, 0, sc.vb.size);
    d.queue.submit([e.finish()]);
    sc.vb.destroy();
    sc.vb = b;
  }
  for (const P of R.packs) {
    const area = P.area || P.name || 'props';
    if (!LOD.cfg(S, area).on) continue;
    try {
      const cl = await attachClient(C, P, area, X);
      if (cl) X.clients.push(cl);
    } catch (e) {
      console.error(`lodstall: ${P.name} failed to attach: ` + (e.stack || e));
    }
  }
  R.info.loadMs = Math.round(performance.now() - t0);
  if (!X.own && !X.clients.length) return null;
  sc.__ld = X;
  let sig = null,
    sigC = null;
  const areas = ['stall', ...X.clients.map((c) => c.area)];
  const watch = () => {
    const now = areas.map((a) => LOD.cfg(S, a));
    const md = R.mode;
    if (sigC && sigC.md === md && now.every((c, i) => c === sigC.c[i])) return;
    sigC = { c: now, md };
    const s = JSON.stringify(now) + md;
    if (sig !== null && s !== sig) {
      if (st.plates === undefined || st.plates === null) st.plates = { rev: 0 };
      if (typeof st.plates === 'object') st.plates.rev = (st.plates.rev || 0) + 1;
    }
    sig = s;
  };
  const isMine = (cl, q) => q.kind === cl.k0 || q.kind === cl.k0 + 1;
  const kept = (cl, keep) => keep.map((q) => (q.kind === undefined ? { ...q, kind: cl.k0 + (q.cut ? 1 : 0) } : q));
  X.live = [];
  X.rlive = [];
  X.frame = (e, t, cam, F, list, W, H) => {
    X.busy = false;
    X.reflBusy = false;
    X.live = [];
    X.rlive = [];
    X.rlist = null;
    X.cur = null;
    try {
      watch();
      if (R.idle) {
        if (X.own && X.own.held) X.own.held(R.heldName);
        return list;
      }
      const k = LOD.scale(cam.fovY, H);
      let out = list;
      X.cur = { e, t, cam, F };
      for (const cl of X.clients) {
        const c = LOD.cfg(S, cl.area);
        if (!c.on || cl.dead) continue;
        const mine = out.filter((q) => isMine(cl, q)).map((q) => cl.of.get(q) || q);
        const f = { t, cam, eye: cam.position, F, W, H, k, c, chunks: mine, shot: R.shot || null };
        let keep;
        try {
          keep = cl.api.frame(e, f);
        } catch (err) {
          cl.dead = true;
          console.error(`lodstall: ${cl.name}: ` + (err.stack || err));
          continue;
        }
        if (!keep) continue;
        out = out.filter((q) => !isMine(cl, q)).concat(kept(cl, keep));
        X.live.push({ cl, f });
      }
      if (X.own) out = X.own.frame(e, t, cam, F, out, W, H, k, LOD.cfg(S, 'stall'));
      X.stock = out;
      X.busy = X.live.length > 0 || !!(X.own && X.own.extra);
      return out;
    } catch (err) {
      console.error('lodstall: ' + (err.stack || err));
      X.busy = false;
      if (X.own) X.own.dead = true;
      return list;
    }
  };
  const each = (p, mode) => {
    for (const { cl, f } of X.live) {
      if (cl.dead) continue;
      p.setBindGroup(0, sc.g0);
      if (mode === 'shade' || X.needG1) p.setBindGroup(1, cl.x.g1);
      try {
        cl.api.draw(p, mode, f);
      } catch (err) {
        cl.dead = true;
        console.error(`lodstall: ${cl.name}: ` + (err.stack || err));
      }
    }
  };
  X.refl = (rw, rh) => {
    X.rlist = null;
    X.rlive = [];
    X.reflBusy = false;
    if (!X.cur || !X.clients.some((cl) => cl.api.refl)) return;
    const { e, t, cam, F } = X.cur;
    let out = visible(cam, true);
    for (const cl of X.clients) {
      const c = LOD.cfg(S, cl.area);
      if (!c.on || cl.dead || !cl.api.refl) continue;
      const f = {
        t,
        cam,
        eye: [cam.position[0], -cam.position[1], cam.position[2]],
        F,
        W: rw,
        H: rh,
        k: LOD.scale(cam.fovY, rh),
        c,
        chunks: out.filter((q) => isMine(cl, q)).map((q) => cl.of.get(q) || q),
      };
      let keep;
      try {
        keep = cl.api.refl.frame(e, f);
      } catch (err) {
        cl.dead = true;
        console.error(`lodstall: ${cl.name}: ` + (err.stack || err));
        continue;
      }
      if (!keep) continue;
      out = out.filter((q) => !isMine(cl, q)).concat(kept(cl, keep));
      X.rlive.push({ cl, f });
    }
    if (X.rlive.length) {
      X.rlist = out;
      X.reflBusy = true;
    }
  };
  X.inDraw = (p, pipe, cutPipe, skipGround) => {
    if (typeof GPURenderPassEncoder !== 'undefined' && !(p instanceof GPURenderPassEncoder)) return;
    if (skipGround) {
      if (X.reflBusy)
        for (const { cl, f } of X.rlive) {
          p.setBindGroup(0, sc.gR);
          p.setBindGroup(1, cl.x.gP);
          try {
            cl.api.refl.draw(p, 'refl', f);
          } catch (err) {
            cl.dead = true;
            console.error(`lodstall: ${cl.name}: ` + (err.stack || err));
          }
        }
      return;
    }
    if (!X.busy) return;
    if (pipe === G.pZ) X.drawDepth(p, G.pZ);
    else if (pipe === G.pS) X.drawShade(p, G.pS);
  };
  X.drawDepth = (p, pZ) => {
    if (X.own) X.own.draw(p, pZ);
    each(p, 'depth');
  };
  X.drawShade = (p, pS) => {
    if (X.own) X.own.draw(p, pS);
    each(p, 'shade');
  };
  let inIds = false;
  X.drawIds = (p, geo, Z) => {
    if (X.own) X.own.drawIds(p, geo, Z);
    inIds = false;
    if (Z && Z.id0 && X.live.length && !X.needG1) {
      for (const { cl, f } of X.live) {
        if (cl.dead) continue;
        p.setBindGroup(0, sc.g0);
        try {
          cl.api.draw(p, 'depth', f, Z.id0);
        } catch (err) {
          cl.dead = true;
          console.error(`lodstall: ${cl.name}: ` + (err.stack || err));
        }
      }
      p.setBindGroup(0, sc.g0);
      inIds = true;
    }
  };
  X.visIndex = (dd, g, J, zcode, idCode) =>
    X.own ? X.own.visIndex(g, J, zcode, idCode) : up(d, D.I.subarray(0, D.ni));
  X.dropsMesh = !!X.own && X.clients.every((cl) => cl.api.dropsMesh);
  X.plain = (e) => X.live.length > 0 && !real(e);
  X.clientDepth = (e, RT) => {
    if (inIds) {
      inIds = false;
      return;
    }
    if (!X.live.length) return;
    const p = e.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: { view: RT.dep, depthLoadOp: 'load', depthStoreOp: 'store' },
    });
    each(p, 'depth');
    p.end();
  };
  X.clientShade = (e, RT) => {
    if (!X.live.length) return;
    const p = e.beginRenderPass({
      colorAttachments: [{ view: RT.col, loadOp: 'load', storeOp: 'store' }],
      depthStencilAttachment: { view: RT.dep, depthLoadOp: 'load', depthStoreOp: 'store' },
    });
    each(p, 'shade');
    p.end();
  };
  X.dispose = () => {
    for (const cl of X.clients)
      try {
        cl.api.dispose && cl.api.dispose();
      } catch (e) {}
    if (X.own) X.own.dispose();
  };
  R.X = X;
  return X;
}

async function attachClient(C, P, area, X) {
  const { d, S, G, D, sc, XS, host } = C;
  const x = XS.find((q) => q.pipe && q.D && (P.match ? P.match(q) : q.P === S.stall2Props));
  if (!x || !R.src) return null;
  const k0 = 3 + 2 * x.slot,
    mine = D.H.chunks.filter((c) => c.kind === k0 || c.kind === k0 + 1),
    src = x.D.H.chunks;
  if (!mine.length) return null;
  const v0 = mine[0].v0 - src[0].v0,
    i0 = mine[0].i0 - src[0].i0;
  const chunks = mine.map((c, i) => ({ ...c, cut: c.kind === k0 + 1, spot: src[i] && src[i].spot })),
    of = new Map(mine.map((c, i) => [c, chunks[i]]));
  const VS = '@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {',
    VZ = '@vertex fn vs(@builtin(vertex_index) i: u32) -> @invariant @builtin(position) vec4f {';
  const code = (o = {}) => R.src.code({ props: o.props ?? x.wgsl, ...(o.cut ? { cut: 1 } : {}) });
  const compile = async ({ edit, editDepth, layout2, cut, single } = {}) => {
    const L = [G.L0, G.L1, ...(layout2 ? [layout2] : [])],
      layout = d.createPipelineLayout({ bindGroupLayouts: L });
    const prep = (c, isCut) => (edit ? edit(c.replace(VS, 'fn vsBase(i: u32) -> VO {'), { cut: isCut }) : c);
    const mk = (m, ds) =>
      d.createRenderPipelineAsync({
        layout,
        vertex: { module: m, entryPoint: 'vs' },
        fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
        depthStencil: { format: 'depth32float', ...ds },
      });
    const zc = editDepth ? editDepth(R.src.DEPTH.replace(VZ, 'fn vsBase(i: u32) -> vec4f {')) : R.src.DEPTH;
    const zl = d.createPipelineLayout({ bindGroupLayouts: layout2 ? [G.L0, G.L1, layout2] : [G.L0] });
    if (layout2) X.needG1 = true;
    const out = { layout, zLayout: zl };
    const jobs = [
      R.src
        .shader(d, zc, 'lod-z')
        .then((m) =>
          d.createRenderPipelineAsync({
            layout: zl,
            vertex: { module: m, entryPoint: 'vs' },
            depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
          }),
        )
        .then((p) => (out.pZ = p)),
      R.src.shader(d, prep(code(), 0), 's2-props').then(async (m) => {
        out.pS = await mk(m, { depthWriteEnabled: false, depthCompare: 'greater-equal' });
        if (single) out.pS1 = await mk(m, { depthWriteEnabled: true, depthCompare: 'greater' });
      }),
    ];
    if (cut)
      jobs.push(
        R.src
          .shader(d, prep(code({ cut: 1 }), 1), 's2-props-cut')
          .then((m) => mk(m, { depthWriteEnabled: true, depthCompare: 'greater' }))
          .then((p) => (out.pC = p)),
      );
    await Promise.all(jobs);
    return out;
  };
  const ctx = {
    d,
    S,
    host,
    G,
    ub: C.ub,
    rb: C.rb,
    get vb() {
      return sc.vb;
    },
    get ib() {
      return sc.ib;
    },
    get g0() {
      return sc.g0;
    },
    get gR() {
      return sc.gR;
    },
    D,
    pack: x.D,
    v0,
    i0,
    chunks,
    tex: x.tex,
    pipes: x.pipe,
    g1: () => x.g1,
    gP: () => x.gP,
    code,
    depthCode: R.src.DEPTH,
    compile,
    lod: LOD,
  };
  const api = await P.attach(ctx);
  return api ? { name: P.name || area, area, api, x, k0, of } : null;
}

const fac = (len, s) => {
  const x = len / s;
  return x <= 1.11 ? 0 : Math.min(4, Math.ceil(Math.log2(x) - 0.15));
};
const real = (e) => typeof GPUCommandEncoder === 'undefined' || e instanceof GPUCommandEncoder;

function planesOf(M, P) {
  let k = 0;
  const put = (a, b, c, d) => {
    const l = Math.hypot(a, b, c) || 1;
    P[k++] = a / l;
    P[k++] = b / l;
    P[k++] = c / l;
    P[k++] = d / l;
  };
  for (const r of [0, 1])
    for (const s of [1, -1]) put(M[3] + s * M[r], M[7] + s * M[4 + r], M[11] + s * M[8 + r], M[15] + s * M[12 + r]);
  put(M[3], M[7], M[11], M[15]);
  return P;
}
function inView(B, o, P, pad) {
  for (let k = 0; k < 20; k += 4) {
    const a = P[k],
      b = P[k + 1],
      d = P[k + 2];
    if (
      a * (a > 0 ? B[o + 3] : B[o]) + b * (b > 0 ? B[o + 4] : B[o + 1]) + d * (d > 0 ? B[o + 5] : B[o + 2]) + P[k + 3] <
      -pad
    )
      return false;
  }
  return true;
}
function vpOf(cam, asp) {
  const E = cam.position;
  let fx = cam.target[0] - E[0],
    fy = cam.target[1] - E[1],
    fz = cam.target[2] - E[2];
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl;
  fy /= fl;
  fz /= fl;
  let up = cam.up || (Math.abs(fy) > 0.999 ? [0, 0, -1] : [0, 1, 0]);
  let rx = fy * up[2] - fz * up[1],
    ry = fz * up[0] - fx * up[2],
    rz = fx * up[1] - fy * up[0];
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl;
  ry /= rl;
  rz /= rl;
  const ux = ry * fz - rz * fy,
    uy = rz * fx - rx * fz,
    uz = rx * fy - ry * fx;
  const t = 1 / Math.tan(cam.fovY / 2),
    sx = t / asp,
    sh = cam.shift || [0, 0];
  const R0 = [rx, ry, rz],
    U0 = [ux, uy, uz],
    F0 = [fx, fy, fz],
    M = new Float64Array(16);
  const dt = (a) => a[0] * E[0] + a[1] * E[1] + a[2] * E[2];
  for (let c = 0; c < 4; c++) {
    const r = c < 3 ? R0[c] : -dt(R0),
      u = c < 3 ? U0[c] : -dt(U0),
      f = c < 3 ? F0[c] : -dt(F0);
    M[c * 4] = r * sx + f * sh[0];
    M[c * 4 + 1] = u * t + f * sh[1];
    M[c * 4 + 2] = 0;
    M[c * 4 + 3] = f;
  }
  return M;
}

function begin(d, O) {
  const RO = { buffer: { type: 'read-only-storage' } },
    RW = { buffer: { type: 'storage' } },
    TA = { texture: { viewDimension: '2d-array' } },
    SA = { sampler: {} };
  const GL = d.createBindGroupLayout({
    entries: [{ buffer: { type: 'uniform' } }, RO, RO, RO, RO, RW, RW, RO, TA, TA, TA, TA, SA, SA, TA, TA].map(
      (x, binding) => ({ binding, visibility: 4, ...x }),
    ),
  });
  const GPL = d.createPipelineLayout({ bindGroupLayouts: [GL] });
  const compileGen = async (ps, only) => {
    const code = genCode(ps, only);
    const m = d.createShaderModule({ code, label: 'lodstall-gen' });
    try {
      return await d.createComputePipelineAsync({
        layout: GPL,
        label: 'lodstall-gen',
        compute: { module: m, entryPoint: 'gen' },
      });
    } catch (e) {
      const info = await m.getCompilationInfo();
      const err = info.messages.filter((x) => x.type === 'error');
      if (err.length)
        throw new Error(
          err
            .slice(0, 5)
            .map((x) => `${x.lineNum}: ${x.message} | ${(code.split('\n')[x.lineNum - 1] || '').slice(0, 160)}`)
            .join('\n'),
        );
      throw e;
    }
  };
  const only = O.only ? [].concat(O.only) : null,
    skip = [].concat(O.skip || []);
  const list = [...R.parts]
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .filter((P) => !((only && !only.includes(P.name)) || skip.includes(P.name)));
  const loads = list.map((P) => {
    const l = loader(P);
    l.catch(() => {});
    return l;
  });
  const ahead = list.map((P) => {
    let wgsl;
    try {
      wgsl = P.wgsl;
    } catch (e) {
      return null;
    }
    return { wgsl, name: P.name };
  });
  const half = Math.ceil(ahead.length / 2);
  for (const grp of [ahead.slice(0, half), ahead.slice(half)].map((g) => g.filter(Boolean))) {
    if (!grp.length) continue;
    const c = compileGen(
      grp.map((A) => ({ name: A.name, wgsl: A.wgsl })),
      -2,
    );
    c.catch(() => {});
    grp.forEach((A, i) => {
      A.sel = i;
      A.c = c.catch(() => {
        A.sel = 0;
        return compileGen([{ name: A.name, wgsl: A.wgsl }], 0);
      });
      A.c.catch(() => {});
    });
  }
  const gPipeP = d.createComputePipelineAsync({
    layout: 'auto',
    compute: { module: d.createShaderModule({ code: GATHER, label: 'lodstall-gather' }), entryPoint: 'gather' },
  });
  gPipeP.catch(() => {});
  const fPipeP = d.createComputePipelineAsync({
    layout: 'auto',
    compute: { module: d.createShaderModule({ code: FADE, label: 'lodstall-fade' }), entryPoint: 'fade' },
  });
  fPipeP.catch(() => {});
  return { d, O, parts: R.parts, GL, compileGen, list, loads, ahead, gPipeP, fPipeP };
}

async function makeOwn(C, O, cfg0) {
  const { d, S, G, D, sc, side } = C,
    t0 = performance.now();
  const scene = makeScene(D, { opts: O, area: O.area });
  const live0 = (sc.C && sc.C.live && sc.C.live[0]) || (sc.H.live && sc.H.live[0]);
  scene.key = O.key || (live0 && live0.pos) || [-0.9, 1.9, -4.4];
  scene.skin = C.F0 || null;
  scene.gpu = { d, G };
  const A0 = R.pre && R.pre.d === d && R.pre.parts === R.parts && R.pre.O === O ? R.pre : null;
  R.pre = null;
  const { GL, compileGen, list, loads, ahead, gPipeP, fPipeP } = A0 || begin(d, O);
  const parts = [],
    groups = [],
    layers = [],
    floats = [],
    compiling = [];
  let nf = 0,
    map = null;
  for (const P of list)
    if (P.early)
      try {
        P.early(scene);
      } catch (e) {}
  const fail = (P, e) => {
    console.error(`lodstall: part ${P.name}: ` + (e.stack || e));
    (R.info.failed ||= []).push(P.name);
  };
  const pending = [];
  const breathe = () =>
    new Promise((r) => {
      const c = new MessageChannel();
      c.port1.onmessage = () => {
        c.port1.close();
        r();
      };
      c.port2.postMessage(0);
    });
  for (let n = 0; n < list.length; n++) {
    const P = list[n];
    if (n) await breathe();
    try {
      const load = await loads[n];
      const gs = ((await P.select(scene, load)) || []).filter((g) => g && g.tris && g.tris.length);
      if (!gs.length) continue;
      const data = Promise.resolve(P.data ? P.data(scene, load) : {}).then(
        (x) => x || {},
        (e) => {
          fail(P, e);
          return { failed: true };
        },
      );
      const part = { name: P.name, wgsl: P.wgsl, layer0: 0, float0: 0 };
      for (const g of gs) {
        if (g.domain !== undefined) g.domain = P.name + '/' + g.domain;
        g.tris = Array.from(g.tris).filter((t) => !scene.taken[t]);
        for (const t of g.tris) scene.taken[t] = 1;
        g.part = P.name;
        g.partIndex = parts.length;
        if (g.tris.length) groups.push(g);
      }
      const i = parts.length;
      parts.push(part);
      pending.push(data);
      const A = ahead[n],
        c = A && A.wgsl === part.wgsl ? A.c : compileGen(parts, i);
      if (A && c === A.c) part.gen = A;
      compiling.push(
        c.catch((err) => {
          console.error(`lodstall: part ${part.name} dropped: ` + err.message);
          R.info.genError = err.message;
          part.bad = true;
          (R.info.failed ||= []).push(part.name);
          return null;
        }),
      );
    } catch (e) {
      fail(P, e);
    }
  }
  if (!groups.length) return null;
  let first = {};
  pending[0].then((x) => {
    first = x;
  });
  await null;
  await null;
  const lim = Math.min(d.limits.maxStorageBufferBindingSize, d.limits.maxBufferSize);
  const makeVB = (map) => {
    const VR = 0.85,
      mapN = map ? map.words || map.data.length : 0;
    const room = (lim / 4 - D.nv * 16 - mapN - HDRW) / 20;
    const capT = Math.round(Math.max(1e5, Math.min(O.cap || 2.0e6, room / VR)));
    const capV = Math.round(capT * VR);
    const v0 = D.nv,
      tot = v0 + capV;
    const sideAt = side ? tot * 14 : 0,
      sideN = side ? tot * 2 : 0;
    const xAt = tot * 14 + sideN,
      mapAt = xAt + capV * XW;
    const words = Math.ceil((mapAt + mapN + HDRW) / 4) * 4;
    const vb = mkBuf(d, words * 4, 128);
    d.queue.writeBuffer(vb, 0, D.U.buffer, D.U.byteOffset, D.nv * 56);
    if (side) d.queue.writeBuffer(vb, sideAt * 4, side.buffer, side.byteOffset, Math.min(side.length, D.nv * 2) * 4);
    if (map && map.data) d.queue.writeBuffer(vb, mapAt * 4, map.data.buffer, map.data.byteOffset, mapN * 4);
    const built = map && map.build ? Promise.resolve(map.build(d, vb, mapAt)) : null;
    if (built) built.catch(() => {});
    return { mapN, capT, capV, v0, tot, sideAt, xAt, mapAt, words, vb, built };
  };
  const VB0 = first.map ? makeVB(first.map) : null;
  await breathe();
  const tSel = performance.now() - t0;
  for (const g of groups) {
    g.edge ||= 0.0015;
    g.amp ??= 0.003;
    if (g.broad) {
      g.keepAll = true;
      g.at ||= [10, 2];
      g.levels ||= 3;
    }
    let L, e1, eL;
    if (g.at) {
      eL = g.at[0] / 1000;
      e1 = g.at[1] / 1000;
      L = g.levels || Math.max(1, Math.min(6, Math.round(Math.log2(eL / e1)) + 1));
    } else {
      const er = (g.err ?? 0.35) * (O.errK ?? 1.6);
      L = 1;
      const top = Math.max(g.amp * (O.ampK ?? 1.3), er * g.edge * 2);
      while (L < 6 && er * g.edge * 2 ** L < top * 0.999 && g.edge * 2 ** L < (g.coarse || 0.03)) L++;
      L = g.levels || L;
      e1 = Math.min(top, er * g.edge * 2);
      eL = Math.max(e1, Math.min(top, er * g.edge * 2 ** L));
    }
    const es = (O.errScale || 1) * (g.errScale || 1);
    g.L = L;
    g.errs = [0];
    for (let l = 1; l <= L; l++) g.errs.push(es * (L === 1 ? eL : e1 * (eL / e1) ** ((l - 1) / (L - 1))));
    g.estock = g.errs[L];
  }
  const M = prepare(D, groups, side, side ? D.H.side.n : 0, { maxSource: O.maxSource });
  const domE = new Map();
  for (const g of groups) {
    if (!g.at) g.estock = Math.min(g.estock, g.reach / 2000);
    domE.set(g.dom, Math.max(domE.get(g.dom) || 0, g.estock));
  }
  groups.forEach((g, i) => {
    g.estock = domE.get(g.dom);
    g.errs[g.L] = g.estock;
    for (let l = g.L - 1; l > 0; l--) g.errs[l] = Math.min(g.errs[l], g.errs[l + 1]);
    M.G[i * GRW + 23] = g.estock;
  });
  const tPrep = performance.now() - t0 - tSel;
  const NC = M.clusters.length,
    { triE, eL, cStart } = M;
  const VR = 0.85,
    LOAD = [0, 1, 2, 3, 4].map((f) => {
      const n = 1 << f;
      return Math.max(n * n, ((n + 1) * (n + 2)) / 2 / VR);
    });
  let source = 0;
  const src0 = new Float64Array(NC);
  for (const g of groups) {
    g.raw = new Float64Array(g.L);
    g.cnt = 0;
  }
  const cost = M.clusters.map((c, ci) => {
    const g = groups[c.g],
      a = new Float64Array(g.L);
    g.cnt += cStart[ci + 1] - cStart[ci];
    for (let t = cStart[ci]; t < cStart[ci + 1]; t++) {
      const len = Math.max(eL[triE[t * 3]], eL[triE[t * 3 + 1]], eL[triE[t * 3 + 2]]);
      const ed = g.edge * M.triD[t];
      src0[ci] += 4 ** fac(len, ed);
      for (let l = 0; l < g.L; l++) {
        const f = fac(len, ed * 2 ** l);
        a[l] += LOAD[f];
        g.raw[l] += 4 ** f;
      }
    }
    source += src0[ci];
    return a;
  });
  {
    const keepE = new Map();
    for (const g of groups) {
      let k = g.L;
      if (!g.keepAll && !g.map && g.edge < 0.02) while (k > 1 && g.raw[k - 1] < g.cnt * (O.minGain ?? 2)) k--;
      g.k = k;
      keepE.set(g.dom, Math.max(keepE.get(g.dom) || 0, g.errs[k]));
    }
    groups.forEach((g, i) => {
      const E = keepE.get(g.dom);
      if (E >= g.estock) return;
      let k = g.L;
      while (k > 1 && g.errs[k - 1] >= E) k--;
      g.L = k;
      g.errs = g.errs.slice(0, k + 1);
      g.errs[k] = g.estock = E;
      M.G[i * GRW + 23] = E;
    });
  }
  {
    const refD = new Set(groups.filter((g) => g.broad || g.part === 'range' || g.part === 'goods').map((g) => g.dom));
    for (const g of groups) g.ref = refD.has(g.dom) && g.L > 0;
  }
  let refR = 1;
  const datas = await Promise.all(pending);
  datas.forEach((data, i) => {
    const part = parts[i];
    part.layers = data.layers || [];
    part.floats = data.floats || null;
    for (const l of part.layers) layers.push(l);
    if (data.floats) {
      floats.push(data.floats);
      nf += data.floats.length;
    }
    if (data.map) map = data.map;
    if (data.failed) {
      part.bad = true;
      compiling[i] = compiling[i].then(() => null);
    }
  });
  const { mapN, capT, capV, v0, tot, sideAt, xAt, mapAt, words, vb, built } =
    VB0 && map === first.map ? VB0 : (VB0 && VB0.vb.destroy(), makeVB(map));
  const hdr = new Uint32Array(HDRW),
    hf = new Float32Array(hdr.buffer);
  const mapGain = map ? (map.gain ?? 1) : 1;
  hdr.set([v0, capV, xAt, 0, mapAt, map ? map.w : 0, map ? map.h : 0, map ? map.mips : 0]);
  hf.set(
    [
      map ? map.x0 : 0,
      map ? map.z0 : 0,
      map ? map.texel : 1,
      mapGain * cfg0.gain,
      O.shadow ?? 1,
      O.cav ?? 1,
      O.bump ?? 1,
      O.clayK ?? 0.22,
      map ? map.texel2 || map.texel : 1,
      O.lift ?? 0.35,
      O.dirK ?? 0.8,
      O.nvK ?? 0.7,
    ],
    8,
  );
  if (map && map.ring) {
    const q = map.ring;
    hdr.set([mapAt + q.at, q.w, q.h, q.mips], 20);
    hf.set([q.cx, q.cz, q.texel], 24);
  }
  const putMat = (m) => {
    if (m) {
      hdr[27] = 1;
      hf.set(m, 28);
    }
  };
  if (map) putMat(map.mat);
  const putHdr = () => d.queue.writeBuffer(vb, (words - HDRW) * 4, hdr);
  putHdr();
  const iAt = D.ni,
    ib = mkBuf(d, (iAt + capT * 3) * 4, 16 | 128, D.I.subarray(0, D.ni)),
    cb = mkBuf(d, capT * 12 + capV * 16, 128);
  const STt = new Uint32Array(M.tri.length + M.par.length);
  STt.set(M.tri);
  STt.set(M.par, M.tri.length);
  const FL = { byteLength: Math.max(4, nf) * 4 };
  const ownF = parts.map((p) => {
    const f = new Float32Array(Math.max(4, p.floats ? p.floats.length : 0));
    if (p.floats) f.set(p.floats);
    return up(d, f);
  });
  const maxJ = Math.min(M.nt, 500000),
    maxI = Math.ceil(capV / 32) + 1024;
  const bSV = up(d, M.V),
    bST = up(d, STt),
    bG = up(d, M.G),
    bF = { destroy: () => ownF.forEach((b) => b.destroy()) },
    bJ = mkBuf(d, (maxJ * 2 + maxI) * 16, 128),
    bP = parts.map(() => mkBuf(d, 80, 64));
  const ownT = parts.map((p) => layerTex(d, p.layers)),
    tex = { destroy: () => ownT.forEach((t) => t.destroy()) };
  for (const p of parts) p.layers = p.floats = null;
  first = null;
  const rep = d.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
  });
  const clp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const res = [
    { buffer: bP[0] },
    { buffer: bSV },
    { buffer: bST },
    { buffer: bG },
    { buffer: bJ },
    { buffer: vb },
    { buffer: cb },
    { buffer: ownF[0] },
    G.A,
    G.B,
    G.M,
    null,
    rep,
    clp,
    (C.F0 && C.F0.tex && C.F0.tex.C) || G.A,
    (C.F0 && C.F0.tex && C.F0.tex.D) || G.B,
  ];
  const binds = bP.map((b, i) =>
    d.createBindGroup({
      layout: GL,
      entries: res.map((resource, binding) => ({
        binding,
        resource:
          binding === 7
            ? { buffer: ownF[i] }
            : binding === 11
              ? ownT[i].createView({ dimension: '2d-array' })
              : binding
                ? resource
                : { buffer: b },
      })),
    }),
  );
  const maxG = Math.ceil((capT * 3) / 256) + NC + 16,
    gItems = new Uint32Array(maxG * 4),
    bGI = mkBuf(d, gItems.byteLength, 128),
    bGU = mkBuf(d, 16, 64);
  const pipes = await Promise.all(compiling);
  if (!pipes.some(Boolean)) throw new Error('no generator compiled');
  const tGen = performance.now() - t0;
  if (built) await built;
  const gPipe = await gPipeP;
  const gBind = d.createBindGroup({
    layout: gPipe.getBindGroupLayout(0),
    entries: [bGU, bGI, cb, ib].map((buffer, binding) => ({ binding, resource: { buffer } })),
  });
  const maxF = Math.ceil(capV / 256) + NC + 16,
    bFI = mkBuf(d, maxF * 16, 128),
    bFU = mkBuf(d, 48, 64);
  const fPipe = await fPipeP;
  const fBind = d.createBindGroup({
    layout: fPipe.getBindGroupLayout(0),
    entries: [bFU, bFI, cb, vb].map((buffer, binding) => ({ binding, resource: { buffer } })),
  });
  const clOf = new Int32Array(D.ni / 3).fill(-1);
  const chOf = new Int32Array(NC).fill(-1),
    multi = [];
  for (let c = 0; c < NC; c++) for (let i = M.bStart[c]; i < M.bStart[c + 1]; i++) clOf[M.bList[i]] = c;
  const hitCh = new Map();
  let capBB = 0;
  const CH = [];
  for (const ch of sc.H.chunks) {
    if (ch.kind > 2 || ch.kind === 1) continue;
    let hit = false;
    for (let t = ch.i0 / 3, e = (ch.i0 + ch.ni) / 3; t < e; t++)
      if (clOf[t] >= 0) {
        hit = true;
        const q = clOf[t];
        if (chOf[q] < 0) chOf[q] = CH.length;
        else if (
          chOf[q] !== CH.length &&
          !(multi.length && multi[multi.length - 1][0] === q && multi[multi.length - 1][1] === CH.length)
        )
          multi.push([q, CH.length]);
      }
    if (hit) {
      hitCh.set(ch, CH.length);
      CH.push(ch);
      capBB += ch.ni;
    }
  }
  const bbBytes = Math.max(3, capBB) * 4,
    bb = mkBuf(d, bbBytes, 16),
    bj = mkBuf(d, bbBytes, 16);
  sc.vb.destroy();
  sc.ib.destroy();
  sc.vb = vb;
  sc.ib = ib;
  if (side) {
    sc.side = sideAt;
    sc.nside = tot;
  }
  const own = { extra: false, dead: false, stats: {}, builds: 0 };
  let vis = null,
    idPipe = null,
    idGroup = null;
  own.visIndex = (g, J, zcode) => {
    const re =
      /@vertex\s+fn\s+vs\s*\(\s*@builtin\(\s*vertex_index\s*\)\s*(\w+)\s*:\s*u32\s*\)\s*->\s*(?:@invariant\s*)?@builtin\(\s*position\s*\)\s*(?:@invariant\s*)?vec4f/;
    if (!re.test(zcode)) throw new Error('lodstall: prepass');
    const code =
      zcode.replace(re, 'fn vs($1: u32) -> vec4f') +
      `
@group(1) @binding(0) var<storage, read> ldIx: array<u32>;
struct LdO { @invariant @builtin(position) p: vec4f, @location(0) @interpolate(flat) id: u32 };
@vertex fn ldV(@builtin(vertex_index) i: u32) -> LdO { var o: LdO; o.p = vs(ldIx[i]); o.id = i / 3u + 1u; return o; }
@fragment fn ldF(i: LdO, @builtin(front_facing) ff: bool) -> @location(0) u32 { return i.id | select(0u, 0x80000000u, ff); }
`;
    const m = d.createShaderModule({ code, label: 'lodstall-id' });
    const LI = d.createBindGroupLayout({
      entries: [{ binding: 0, visibility: 1, buffer: { type: 'read-only-storage' } }],
    });
    idPipe = d.createRenderPipeline({
      layout: d.createPipelineLayout({ bindGroupLayouts: [G.L0, LI] }),
      vertex: { module: m, entryPoint: 'ldV' },
      fragment: { module: m, entryPoint: 'ldF', targets: [{ format: 'r32uint' }] },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
    });
    idGroup = d.createBindGroup({ layout: LI, entries: [{ binding: 0, resource: { buffer: ib } }] });
    vis = { g, J: keepRuns(J) };
    own.refill(J);
    return ib;
  };
  const NQ = CH.length,
    chAt = new Int32Array(NQ),
    chFix = new Int32Array(NQ),
    chEnd = new Int32Array(NQ);
  const srcOf = new Int32Array(Math.max(3, capBB) / 3);
  const runOf = Array.from({ length: NC }, () => []);
  {
    let at = 0;
    for (let q = 0; q < NQ; q++) {
      const ch = CH[q],
        t0 = ch.i0 / 3,
        t1 = (ch.i0 + ch.ni) / 3;
      chAt[q] = at;
      const by = new Map();
      for (let t = t0; t < t1; t++) {
        const ci = clOf[t];
        if (ci < 0) srcOf[at++] = t;
        else {
          let a = by.get(ci);
          if (!a) by.set(ci, (a = []));
          a.push(t);
        }
      }
      chFix[q] = at;
      for (const [ci, a] of by) {
        runOf[ci].push(at, a.length, q);
        for (const t of a) srcOf[at++] = t;
      }
      chEnd[q] = at;
    }
  }
  const runAt = new Int32Array(NQ);
  let nRun = 0;
  for (let q = 0; q < NQ; q++) {
    runAt[q] = nRun - chFix[q];
    nRun += chEnd[q] - chFix[q];
  }
  const keepRuns = (A) => {
    const K = new Uint32Array(nRun * 3);
    for (let q = 0; q < NQ; q++)
      for (let i = chFix[q]; i < chEnd[q]; i++) {
        const t = srcOf[i] * 3,
          o = (runAt[q] + i) * 3;
        K[o] = A[t];
        K[o + 1] = A[t + 1];
        K[o + 2] = A[t + 2];
      }
    return K;
  };
  const srcI = keepRuns(D.I),
    bbI = new Uint32Array(nRun * 3),
    bbJ = new Uint32Array(nRun * 3);
  const fillRun = (s, n, on, q) => {
    const J = vis && vis.J,
      k = runAt[q];
    for (let i = s; i < s + n; i++) {
      const t = (k + i) * 3;
      if (on) {
        bbI[t] = srcI[t];
        bbI[t + 1] = srcI[t + 1];
        bbI[t + 2] = srcI[t + 2];
        if (J) {
          bbJ[t] = J[t];
          bbJ[t + 1] = J[t + 1];
          bbJ[t + 2] = J[t + 2];
        }
      } else {
        const z = srcI[t];
        bbI[t] = bbI[t + 1] = bbI[t + 2] = z;
        if (J) {
          const y = J[t];
          bbJ[t] = bbJ[t + 1] = bbJ[t + 2] = y;
        }
      }
    }
  };
  const blank = new Uint8Array(NC),
    dLo = new Int32Array(NQ).fill(0x7fffffff),
    dHi = new Int32Array(NQ);
  const fillRuns = () => {
    for (let ci = 0; ci < NC; ci++) {
      const r = runOf[ci];
      for (let i = 0; i < r.length; i += 3) fillRun(r[i], r[i + 1], !blank[ci], r[i + 2]);
    }
  };
  const sendRuns = (q, s, e) => {
    const a = s * 3,
      o = (runAt[q] + s) * 3,
      n = (e - s) * 3;
    d.queue.writeBuffer(bb, a * 4, bbI.buffer, o * 4, n * 4);
    if (vis) d.queue.writeBuffer(bj, a * 4, bbJ.buffer, o * 4, n * 4);
  };
  const sendAll = (buf, A, runs) => {
    if (!capBB) return;
    const all = new Uint32Array(capBB);
    for (let q = 0; q < NQ; q++) {
      for (let i = chAt[q]; i < chFix[q]; i++) {
        const t = srcOf[i] * 3,
          o = i * 3;
        all[o] = A[t];
        all[o + 1] = A[t + 1];
        all[o + 2] = A[t + 2];
      }
      all.set(runs.subarray((runAt[q] + chFix[q]) * 3, (runAt[q] + chEnd[q]) * 3), chFix[q] * 3);
    }
    d.queue.writeBuffer(buf, 0, all.buffer, 0, capBB * 4);
  };
  fillRuns();
  sendAll(bb, D.I, bbI);
  const fillAll = (J) => {
    fillRuns();
    if (J) sendAll(bj, J, bbJ);
    else for (let q = 0; q < NQ; q++) if (chEnd[q] > chFix[q]) sendRuns(q, chFix[q], chEnd[q]);
  };
  own.refill = fillAll;
  const key = scene.key,
    triLen = M.tri.length;
  const lvl = new Int8Array(NC),
    dist = new Float32Array(NC),
    seen = new Uint8Array(NC);
  const CB = new Float32Array(NC * 6),
    CR = new Float32Array(NC),
    CG = M.clusters.map((c) => groups[c.g]);
  M.clusters.forEach((c, i) => {
    CB.set([...c.lo, ...c.hi], i * 6);
    CR[i] = Math.hypot(c.hi[0] - c.lo[0], c.hi[1] - c.lo[1], c.hi[2] - c.lo[2]);
  });
  const bad = groups.map((g) => !!parts[g.partIndex].bad),
    gIdx = Int32Array.from(M.clusters, (c) => c.g);
  const jobs = new Uint32Array((maxJ * 2 + maxI) * 4),
    jobsF = new Float32Array(jobs.buffer),
    items = new Uint32Array(maxI * 4);
  const P32 = new ArrayBuffer(80),
    pf = new Float32Array(P32),
    pu = new Uint32Array(P32);
  const chOn = new Uint8Array(NQ),
    chCut = new Uint8Array(NQ);
  let last = '',
    mode = -1,
    gainNow = cfg0.gain,
    lastCam = '',
    nT = 0,
    nV = 0,
    drawRuns = [];
  const shots = new Map(),
    baked = new Map();
  own.held = (name) => {
    own.baked = baked.get(name) || { drawn: 0, parts: {} };
  };
  const shotOf = (s) => {
    let v = shots.get(s.name + s.W + 'x' + s.H);
    if (v && v.src === s.path) return v;
    const path = s.path,
      lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    let fov = 9;
    for (const c of path) {
      fov = Math.min(fov, c.fovY);
      for (let a = 0; a < 3; a++) {
        lo[a] = Math.min(lo[a], c.position[a]);
        hi[a] = Math.max(hi[a], c.position[a]);
      }
    }
    const eye = lo.map((x, a) => (x + hi[a]) / 2),
      pad = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
    const fr = [];
    const step = Math.max(1, Math.floor(path.length / 8));
    for (let i = 0; i < path.length; i += step) fr.push(planesOf(vpOf(path[i], s.W / s.H), new Float64Array(20)));
    fr.push(planesOf(vpOf(path[path.length - 1], s.W / s.H), new Float64Array(20)));
    v = {
      src: path,
      name: s.name,
      eye,
      pad,
      k: LOD.scale(fov, s.H),
      refK: LOD.scale(fov, 1080),
      fr,
      id: s.name + ':' + s.W + 'x' + s.H,
    };
    shots.set(s.name + s.W + 'x' + s.H, v);
    return v;
  };
  const q = O.step || 0.08,
    qa = O.turn || 0.03,
    qk = O.zoom || 0.04;
  const snap = (x, s) => Math.round(x / s) * s;
  let view = null;
  const viewOf = (cam, W, H, k, F) => {
    const E0 = cam.position,
      T0 = cam.target;
    let fx = T0[0] - E0[0],
      fy = T0[1] - E0[1],
      fz = T0[2] - E0[2];
    if (F && F.f) {
      fx = F.f[0];
      fy = F.f[1];
      fz = F.f[2];
    }
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl;
    fy /= fl;
    fz /= fl;
    const E = [snap(E0[0], q), snap(E0[1], q), snap(E0[2], q)];
    const yaw = snap(Math.atan2(fz, fx), qa),
      pit = snap(Math.asin(Math.max(-1, Math.min(1, fy))), qa);
    const ki = Math.round(Math.log(k) / qk),
      kk = Math.exp(ki * qk);
    const refI = Math.round(Math.log((k * 1080) / H) / qk);
    const fov0 = F && F.tanHalf ? 2 * Math.atan(F.tanHalf) : cam.fovY,
      fi = Math.ceil(fov0 * 50 - 0.01),
      asp = (F && F.aspect) || W / H;
    const shf = (F && F.shift) || cam.shift || [0, 0],
      s0 = Math.round(shf[0] * 50) / 50,
      s1 = Math.round(shf[1] * 50) / 50;
    const id = `${E[0]},${E[1]},${E[2]},${yaw.toFixed(3)},${pit.toFixed(3)},${ki},${fi},${asp.toFixed(3)},${s0},${s1},${refI}`;
    if (view && view.id === id) return view;
    const cp = Math.cos(pit),
      dir = [Math.cos(yaw) * cp, Math.sin(pit), Math.sin(yaw) * cp];
    const fov = Math.min(2.8, fi / 50 + qa);
    view = {
      id,
      eye: E,
      k: kk,
      refK: Math.exp(refI * qk),
      pad: 0,
      fr: [
        planesOf(
          vpOf(
            {
              position: E,
              target: [E[0] + dir[0], E[1] + dir[1], E[2] + dir[2]],
              fovY: fov,
              up: cam.up,
              shift: [s0, s1],
            },
            asp,
          ),
          new Float64Array(20),
        ),
      ],
      margin: 0.1 + q * 0.6,
    };
    return view;
  };
  let curLh = -1;
  own.frame = (e, t, cam, F, list, W, H, k, c) => {
    const md = (c.debug ? 1 : 0) | (R.mode !== undefined ? R.mode : O.clay ? (O.clay === 2 ? 4 : 2) : 0);
    if (md !== mode || c.gain !== gainNow) {
      mode = md;
      gainNow = c.gain;
      hdr[3] = md;
      hf[11] = mapGain * c.gain;
      putHdr();
    }
    own.extra = false;
    if (!c.on || own.dead) {
      own.shown = false;
      own.baked = null;
      return list;
    }
    const ts = performance.now();
    const shot = R.shot && O.perShot !== 0 ? shotOf(R.shot) : null;
    const V = shot || viewOf(cam, W, H, k, F);
    chOn.fill(0);
    let lh = 0;
    for (const ch of list) {
      const i = hitCh.get(ch);
      if (i !== undefined) {
        chOn[i] = 1;
        lh = (Math.imul(lh, 31) + i + 1) | 0;
      }
    }
    const ck = `${V.id}|${c.err}|${c.pin}|${c.gain}`;
    let rebuilt = false;
    if (ck !== lastCam || !last) {
      lastCam = ck;
      const E = V.eye,
        kk = V.k,
        pad = V.pad,
        margin = shot ? 0.15 + pad : V.margin;
      const refK = H > 0 ? V.refK : kk;
      refR = refK / kk;
      for (let i = 0; i < NC; i++) {
        const o = i * 6;
        const dx = Math.max(CB[o] - E[0], 0, E[0] - CB[o + 3]),
          dy = Math.max(CB[o + 1] - E[1], 0, E[1] - CB[o + 4]),
          dz = Math.max(CB[o + 2] - E[2], 0, E[2] - CB[o + 5]);
        dist[i] = Math.max(0.05, Math.hypot(dx, dy, dz) - pad);
        if (bad[gIdx[i]] || (c.pin < 0 && dist[i] * c.err >= CG[i].estock * (CG[i].ref ? refK : kk))) {
          seen[i] = 0;
          continue;
        }
        seen[i] = (shot ? V.fr.some((P) => inView(CB, o, P, margin)) : inView(CB, o, V.fr[0], margin)) ? 1 : 0;
      }
      let scale = 1,
        total = 0;
      const budget = Math.min(capT * 0.62, O.budget || 1.2e6);
      for (let it = 0; it < 16; it++) {
        total = 0;
        for (let i = 0; i < NC; i++) {
          const g = CG[i];
          let l = g.L;
          if (seen[i]) {
            l = c.pin >= 0 ? Math.min(c.pin + it, g.L) : LOD.pick(g.errs, dist[i], kk, c, c.err * scale);
            if (g.ref && refK !== kk && c.pin < 0)
              l = LOD.px(g.estock, dist[i], refK) <= c.err * scale ? g.L : Math.min(l, g.L - 1);
          }
          lvl[i] = l;
          if (l < g.L) total += cost[i][l];
        }
        if (total <= budget) break;
        scale *= Math.max(1.25, Math.ceil(Math.sqrt(total / budget) * 4) / 4);
      }
      const fs = kk / (c.err * scale);
      let h1 = 2166136261,
        h2 = 5381,
        fading = false;
      for (let i = 0; i < NC; i++) {
        h1 = Math.imul(h1 ^ lvl[i], 16777619);
        h2 = (Math.imul(h2, 33) + lvl[i]) | 0;
        fades[i] =
          lvl[i] < CG[i].L &&
          c.pin < 0 &&
          dist[i] + CR[i] + 2 * pad + 0.05 > CG[i].estock * (CG[i].ref ? refR : 1) * fs * 0.95 * 0.7
            ? 1
            : 0;
        if (fades[i]) fading = true;
      }
      const sq = O.seamStep || 0.25,
        sk = shot || link ? '' : `${snap(E[0], sq)},${snap(E[1], sq)},${snap(E[2], sq)},${fs}`;
      const key = `${h1}.${h2}.${sk}.${fading ? `${E[0]},${E[1]},${E[2]},${fs},${pad}${refR !== 1 ? ',' + refR : ''}` : ''}.${c.pin}.${c.gain}`;
      if (key !== last) {
        last = key;
        build(e, E, fs * 0.95, pad, c, kk, c.err * scale, !!shot);
        own.stats.scale = scale;
        rebuilt = true;
      }
    }
    if (nT && (rebuilt || lh !== curLh)) {
      curLh = lh;
      rest();
    }
    own.stats.ms = performance.now() - ts;
    own.shown = nT > 0;
    own.baked = null;
    if (shot && nT) baked.set(shot.name, own.stats);
    else if (shot) baked.delete(shot.name);
    if (!nT) return list;
    own.extra = true;
    const out = [];
    let ground = false;
    for (const ch of list) {
      const i = hitCh.get(ch);
      if (i !== undefined && chCut[i]) {
        if (ch.kind === 2) ground = true;
        continue;
      }
      out.push(ch);
    }
    if (ground) out.push(GROUND);
    return out;
  };
  const GROUND = { i0: 0, ni: 0, kind: 2, o: [0, 0, 0], hi: [0, 0, 0] };
  const active = (ci) => lvl[ci] < CG[ci].L;
  const spOf = (ci) => CG[ci].edge * 2 ** lvl[ci];
  const link = !!O.link,
    triC = M.triC,
    VF = new Float32Array(M.V.buffer, M.V.byteOffset, M.V.length);
  const other = new Int32Array(M.nt * 3).fill(-1);
  const NB = Array.from({ length: NC }, () => new Set());
  const seamOf = Array.from({ length: NC }, () => []);
  const sMid = [],
    sA = [],
    sB = [],
    sLen = [],
    sIdx = new Int32Array(M.ne).fill(-1);
  for (let t = 0; t < M.nt; t++) {
    const ci = triC[t],
      g = CG[ci];
    for (let k = 0; k < 3; k++) {
      const ed = triE[t * 3 + k],
        ta = M.eT[ed] >> 2,
        tb = M.eT2[ed];
      if (tb < 0) continue;
      const to = ta === t ? tb : ta,
        oc = triC[to];
      if (oc === ci) continue;
      NB[ci].add(oc);
      let si = sIdx[ed];
      if (si < 0) {
        si = sIdx[ed] = sLen.length;
        const a = M.tri[t * TW + k] * SW,
          b = M.tri[t * TW + ((k + 1) % 3)] * SW;
        sMid.push((VF[a] + VF[b]) / 2, (VF[a + 1] + VF[b + 1]) / 2, (VF[a + 2] + VF[b + 2]) / 2);
        sA.push(t);
        sB.push(to);
        sLen.push(eL[ed]);
      }
      other[t * 3 + k] = link ? to : si;
      seamOf[ci].push(si);
    }
  }
  const NBa = NB.map((s) => Int32Array.from(s));
  const NS = sLen.length,
    sSp = new Float32Array(NS),
    sF = new Uint8Array(NS);
  const sideSp = (t, dd, kk, c, lim) => {
    const g = CG[triC[t]];
    const l = Math.min(LOD.pick(g.errs, dd, kk, c, lim), g.L - 1);
    return g.edge * 2 ** l * M.triD[t];
  };
  const arena = (cap) => {
    let free = [[0, cap]];
    return {
      reset() {
        free = [[0, cap]];
      },
      take(n) {
        for (let i = 0; i < free.length; i++) {
          const f = free[i];
          if (f[1] >= n) {
            const a = f[0];
            f[0] += n;
            f[1] -= n;
            if (!f[1]) free.splice(i, 1);
            return a;
          }
        }
        return -1;
      },
      give(a, n) {
        let i = 0;
        while (i < free.length && free[i][0] < a) i++;
        free.splice(i, 0, [a, n]);
        if (i + 1 < free.length && a + n === free[i + 1][0]) {
          free[i][1] += free[i + 1][1];
          free.splice(i + 1, 1);
        }
        if (i > 0 && free[i - 1][0] + free[i - 1][1] === a) {
          free[i - 1][1] += free[i][1];
          free.splice(i, 1);
        }
      },
    };
  };
  const poolV = arena(capV),
    poolT = arena(capT);
  const fades = new Uint8Array(NC),
    held = new Array(NC).fill(null),
    cache = Array.from({ length: NC }, () => []);
  const sigOf = new Int32Array(NC),
    sig2 = new Int32Array(NC);
  let epoch = '',
    gen = 0,
    tick = 0,
    live = [];
  const SLOT = [4, 8, 16, 64, 64];
  const byPart = parts.map((_, pi) => {
    const a = [];
    for (let i = 0; i < NC; i++) if (CG[i].partIndex === pi) a.push(i);
    return a;
  });
  const bucket = [[], [], [], [], []];
  const drop = (B) => {
    poolV.give(B.v0, B.v);
    poolT.give(B.t, B.n);
    const C = cache[B.ci],
      i = C.indexOf(B);
    if (i >= 0) C.splice(i, 1);
    B.dead = true;
  };
  const evict = (share) => {
    live = live.filter((B) => !B.dead);
    const old = live.filter((B) => B.used !== tick).sort((a, b) => a.used - b.used);
    let freed = 0;
    for (const B of old) {
      drop(B);
      freed += B.n;
      if (freed > capT * share) break;
    }
    return old.length;
  };
  const take = (nv, nt) => {
    const v = poolV.take(nv);
    if (v < 0) return null;
    const t = poolT.take(nt);
    if (t < 0) {
      poolV.give(v, nv);
      return null;
    }
    return [v, t];
  };
  const clear = () => {
    poolV.reset();
    poolT.reset();
    for (const C of cache) C.length = 0;
    held.fill(null);
    live = [];
  };
  const fItems = new Uint32Array(maxF * 4),
    fItemsF = new Float32Array(fItems.buffer);
  const FU = new ArrayBuffer(48),
    fuF = new Float32Array(FU),
    fuU = new Uint32Array(FU);
  function build(e, FE, fs, pad, c, kk, lim, fixed) {
    own.builds++;
    tick++;
    const ep = `${c.gain}.${gen}`;
    if (ep !== epoch) {
      epoch = ep;
      clear();
    }
    const fk = `${FE[0]},${FE[1]},${FE[2]},${fs},${pad}${refR !== 1 ? ',' + refR : ''}`;
    let todo = [];
    if (!link) {
      const sq = O.seamStep || 0.25,
        sx = fixed ? FE[0] : snap(FE[0], sq),
        sy = fixed ? FE[1] : snap(FE[1], sq),
        sz = fixed ? FE[2] : snap(FE[2], sq);
      for (let i = 0; i < NS; i++) {
        if (!active(triC[sA[i]]) && !active(triC[sB[i]])) continue;
        const dd = Math.max(0.05, Math.hypot(sMid[i * 3] - sx, sMid[i * 3 + 1] - sy, sMid[i * 3 + 2] - sz) - pad - 0.1);
        const sp = Math.min(sideSp(sA[i], dd, kk, c, lim), sideSp(sB[i], dd, kk, c, lim));
        sSp[i] = sp;
        sF[i] = fac(sLen[i], sp);
      }
    }
    for (let ci = 0; ci < NC; ci++) {
      if (!active(ci)) {
        held[ci] = null;
        continue;
      }
      let a = 17 + lvl[ci],
        b = 7 + lvl[ci];
      if (link) {
        const N = NBa[ci];
        for (let i = 0; i < N.length; i++) {
          const l = lvl[N[i]];
          a = Math.imul(a ^ (l + 1), 16777619);
          b = (Math.imul(b, 31) + l + 3) | 0;
        }
      } else {
        const S = seamOf[ci];
        for (let i = 0; i < S.length; i++) {
          const v = (sF[S[i]] * 4096) ^ (Math.round(Math.log2(sSp[S[i]]) * 64) & 4095);
          a = Math.imul(a ^ v, 16777619);
          b = (Math.imul(b, 31) + v + 3) | 0;
        }
      }
      sigOf[ci] = a;
      sig2[ci] = b;
      const C = cache[ci];
      let H = null;
      for (let i = 0; i < C.length; i++)
        if (C[i].a === a && C[i].b === b) {
          H = C[i];
          break;
        }
      held[ci] = H;
      if (H) H.used = tick;
      else todo.push(ci);
    }
    let nj = 0,
      ni = 0,
      over = 0,
      runs = [];
    const es3 = [0, 0, 0];
    for (let attempt = 0; attempt < 2; attempt++) {
      nj = ni = over = 0;
      runs = [];
      const want = new Uint8Array(NC);
      for (const ci of todo) want[ci] = 1;
      for (let pi = 0; pi < parts.length && !over; pi++) {
        const i0 = ni;
        for (const ci of byPart[pi]) {
          if (!want[ci]) continue;
          const l = lvl[ci],
            s = spOf(ci),
            lvb = Math.min(l, 15) << 12;
          for (const B of bucket) B.length = 0;
          let nv = 0,
            nt = 0;
          for (let t = cStart[ci]; t < cStart[ci + 1]; t++) {
            let fmax = 0,
              pk = lvb;
            const st0 = s * M.triD[t];
            for (let k = 0; k < 3; k++) {
              const x = t * 3 + k,
                to = other[x];
              let es = st0,
                f;
              if (to < 0) f = fac(eL[triE[x]], es);
              else {
                if (link) {
                  {
                    const oc = triC[to];
                    if (active(oc)) es = Math.min(es, spOf(oc) * M.triD[to]);
                  }
                  f = fac(eL[triE[x]], es);
                } else {
                  es = sSp[to];
                  f = sF[to];
                }
              }
              if (f > fmax) fmax = f;
              pk |= f << (3 + k * 3);
              es3[k] = es;
            }
            bucket[fmax].push(t, fmax | pk, es3[0], es3[1], es3[2]);
            const n = 1 << fmax;
            nv += ((n + 1) * (n + 2)) >> 1;
            nt += n * n;
          }
          let u = take(nv, nt);
          if (!u && evict(0.2)) u = take(nv, nt);
          if (!u && evict(9)) u = take(nv, nt);
          if (!u) {
            over = 1;
            break;
          }
          let topV = u[0],
            topT = u[1];
          const v0c = topV,
            t0c = topT;
          for (let f = 0; f < 5; f++) {
            const B = bucket[f],
              n = 1 << f,
              vv = ((n + 1) * (n + 2)) >> 1,
              tt = n * n,
              slot = SLOT[f],
              per = 64 / slot;
            let run = 0;
            for (let i = 0; i < B.length; i += 5) {
              if (nj >= maxJ || ni + 5 >= maxI) {
                over = 1;
                break;
              }
              const o = nj * 8;
              jobs[o] = B[i];
              jobs[o + 1] = B[i + 1];
              jobs[o + 2] = topV;
              jobs[o + 3] = topT;
              jobsF[o + 4] = B[i + 2];
              jobsF[o + 5] = B[i + 3];
              jobsF[o + 6] = B[i + 4];
              jobsF[o + 7] = M.triD[B[i]];
              if (per > 1) {
                if (run === 0 || run === per) {
                  items[ni * 4] = nj;
                  items[ni * 4 + 1] = 0;
                  items[ni * 4 + 2] = 0;
                  items[ni * 4 + 3] = slot;
                  ni++;
                  run = 0;
                }
                items[(ni - 1) * 4 + 2] = ++run;
              } else
                for (let w = 0, m = Math.max(vv, tt); w * 64 < m; w++) {
                  items[ni * 4] = nj;
                  items[ni * 4 + 1] = w;
                  items[ni * 4 + 2] = 0;
                  items[ni * 4 + 3] = 0;
                  ni++;
                }
              topV += vv;
              topT += tt;
              nj++;
            }
          }
          const H = {
            ci,
            a: sigOf[ci],
            b: sig2[ci],
            f: '',
            t: t0c,
            n: topT - t0c,
            v0: v0c,
            v: topV - v0c,
            used: tick,
            dead: false,
          };
          cache[ci].push(H);
          live.push(H);
          held[ci] = H;
        }
        if (ni > i0) runs.push([pi, i0, ni]);
      }
      if (!over || attempt) break;
      clear();
      todo = [];
      for (let ci = 0; ci < NC; ci++) if (active(ci)) todo.push(ci);
    }
    const per = {};
    chCut.fill(0);
    nT = 0;
    nV = 0;
    let ng = 0,
      nfd = 0;
    for (let ci = 0; ci < NC; ci++) {
      const H = held[ci];
      const on = !!H && active(ci);
      if ((blank[ci] === 1) !== on) {
        blank[ci] = on ? 1 : 0;
        const r = runOf[ci];
        for (let i = 0; i < r.length; i += 3) {
          fillRun(r[i], r[i + 1], !on, r[i + 2]);
          const qq = r[i + 2];
          if (r[i] < dLo[qq]) dLo[qq] = r[i];
          if (r[i] + r[i + 1] > dHi[qq]) dHi[qq] = r[i] + r[i + 1];
        }
      }
      if (!on) continue;
      const g = CG[ci];
      for (let i = 0; i < H.n * 3 && ng < maxG; i += 256, ng++) {
        gItems[ng * 4] = H.t * 3;
        gItems[ng * 4 + 1] = nT * 3;
        gItems[ng * 4 + 2] = H.n * 3;
        gItems[ng * 4 + 3] = i;
      }
      const want = fades[ci] ? fk : '';
      if (H.f !== want) {
        H.f = want;
        for (let i = 0; i < H.v && nfd < maxF; i += 256, nfd++) {
          fItems[nfd * 4] = H.v0;
          fItems[nfd * 4 + 1] = H.v;
          fItemsF[nfd * 4 + 2] = want ? (g.ref ? g.estock * refR : g.estock) : 0;
          fItems[nfd * 4 + 3] = i;
        }
      }
      nT += H.n;
      nV += H.v;
      const r = runOf[ci];
      for (let i = 2; i < r.length; i += 3) chCut[r[i]] = 1;
      const nm = g.name || g.part,
        P = (per[nm] ||= { level: 99, levels: g.L + 1, source: 0, drawn: 0, errPx: 0 });
      P.level = Math.min(P.level, lvl[ci]);
      P.drawn += H.n;
      P.source += src0[ci];
      P.errPx = Math.max(P.errPx, +LOD.px(g.errs[lvl[ci]], dist[ci], kk).toFixed(2));
    }
    for (let qq = 0; qq < NQ; qq++)
      if (dHi[qq] > dLo[qq]) {
        sendRuns(qq, dLo[qq], dHi[qq]);
        dLo[qq] = 0x7fffffff;
        dHi[qq] = 0;
      }
    own.stats = { drawn: nT, verts: nV, jobs: nj, made: todo.length, faded: nfd, parts: per, overflow: over };
    if (!nT) return;
    const io = nj * 8;
    jobs.set(items.subarray(0, ni * 4), io);
    if (nj) d.queue.writeBuffer(bJ, 0, jobs.buffer, 0, (io + ni * 4) * 4);
    d.queue.writeBuffer(bGI, 0, gItems.buffer, 0, ng * 16);
    d.queue.writeBuffer(bGU, 0, new Uint32Array([ng, iAt, 0, 0]));
    if (nfd) {
      d.queue.writeBuffer(bFI, 0, fItems.buffer, 0, nfd * 16);
      fuF.set([FE[0], FE[1], FE[2], fs]);
      fuU.set([v0, xAt, capT * 3, nfd], 4);
      fuF[8] = pad;
      d.queue.writeBuffer(bFU, 0, FU);
    }
    pf.set([FE[0], FE[1], FE[2], c.gain, key[0], key[1], key[2], 1]);
    pf.set([fs, 1, pad, 0], 16);
    let cp = null,
      enc = e,
      mine = false;
    if (e && typeof e.beginComputePass === 'function' && (real(e) || !e.finish)) cp = e.beginComputePass();
    if (!cp) {
      mine = true;
      enc = d.createCommandEncoder();
      cp = enc.beginComputePass();
    }
    for (const [pi, a, b] of runs) {
      pu.set([v0, sideAt, xAt, nj, capT * 3, b, triLen, a], 8);
      pf[19] = parts[pi].gen ? parts[pi].gen.sel : 0;
      d.queue.writeBuffer(bP[pi], 0, P32);
      cp.setPipeline(pipes[pi]);
      cp.setBindGroup(0, binds[pi]);
      cp.dispatchWorkgroups(Math.min(b - a, 32768), Math.ceil((b - a) / 32768));
    }
    if (nfd) {
      cp.setPipeline(fPipe);
      cp.setBindGroup(0, fBind);
      cp.dispatchWorkgroups(Math.min(nfd, 32768), Math.ceil(nfd / 32768));
    }
    cp.setPipeline(gPipe);
    cp.setBindGroup(0, gBind);
    cp.dispatchWorkgroups(Math.min(ng, 32768), Math.ceil(ng / 32768));
    cp.end();
    if (mine) d.queue.submit([enc.finish()]);
  }
  function rest() {
    drawRuns = [];
    for (let q = 0; q < NQ; q++) {
      if (!chCut[q] || !chOn[q]) continue;
      const a = chAt[q] * 3,
        n = (chEnd[q] - chAt[q]) * 3,
        L = drawRuns[drawRuns.length - 1];
      if (L && L[0] + L[1] === a) L[1] += n;
      else drawRuns.push([a, n]);
    }
  }
  own.draw = (p, pipeS) => {
    if (!own.extra) return;
    p.setBindGroup(0, sc.g0);
    if (pipeS !== G.pZ) p.setBindGroup(1, sc.g1);
    p.setPipeline(pipeS);
    if (drawRuns.length) {
      p.setIndexBuffer(bb, 'uint32');
      for (const r of drawRuns) p.drawIndexed(r[1], 1, r[0]);
    }
    p.setIndexBuffer(ib, 'uint32');
    p.drawIndexed(nT * 3, 1, iAt);
  };
  own.drawIds = (p, geo, Z) => {
    if (!own.extra) return;
    if (drawRuns.length) {
      p.setPipeline(Z.id);
      p.setIndexBuffer(bj, 'uint32');
      for (const r of drawRuns) p.drawIndexed(r[1], 1, r[0]);
    }
    p.setPipeline(idPipe);
    p.setBindGroup(1, idGroup);
    p.draw(nT * 3, 1, iAt);
  };
  own.dispose = () => {
    for (const b of [bSV, bST, bG, bF, bJ, ...bP, bb, bj, cb, bGI, bGU, bFI, bFU]) b.destroy();
    tex.destroy();
  };
  own.regen = async (name, wgsl) => {
    const i = parts.findIndex((q) => q.name === name),
      p = parts[i];
    const old = p.wgsl;
    p.wgsl = wgsl;
    try {
      pipes[i] = await compileGen(parts, i);
      p.bad = false;
      groups.forEach((g, k) => {
        bad[k] = !!parts[g.partIndex].bad;
      });
    } catch (e) {
      p.wgsl = old;
      throw e;
    }
    own.invalidate();
  };
  own.group = (i, o) => {
    const g = groups[i];
    Object.assign(g, o);
    const A = M.G,
      b = i * GRW;
    if (g.g0) A.set(g.g0, b);
    if (g.g1) A.set(g.g1, b + 4);
    A[b + 15] = g.amp;
    A.set([g.smooth, g.fade, g.shadow, g.bump], b + 16);
    d.queue.writeBuffer(bG, b * 4, A.buffer, b * 4, GRW * 4);
    own.invalidate();
  };
  for (const g of groups) for (const k of ['density', 'uvOf', 'tag']) if (typeof g[k] === 'function') g[k] = undefined;
  own.M = M;
  own.groups = groups;
  own.invalidate = () => {
    last = '';
    gen++;
  };
  own.hdr = (i, v) => {
    hf[i] = v;
    putHdr();
  };
  own.remap = async (o) => {
    if (o && o.mat) {
      putMat(o.mat);
      putHdr();
    }
    if (map && map.build) {
      await map.build(d, vb, mapAt, o);
      await d.queue.onSubmittedWorkDone();
    }
  };
  own.read = async (n = 64) => {
    const b = d.createBuffer({ size: n * 56, usage: 9 });
    const e = d.createCommandEncoder();
    e.copyBufferToBuffer(vb, v0 * 56, b, 0, n * 56);
    d.queue.submit([e.finish()]);
    await b.mapAsync(1);
    const r = new Float32Array(b.getMappedRange().slice(0));
    b.destroy();
    return Array.from(r);
  };
  const mb =
    (capV * (56 + 8 + 32) +
      capT * 12 +
      bSV.size +
      bST.size +
      bJ.size +
      mapN * 4 +
      FL.byteLength +
      layers.length * 5.6e6) /
    1e6;
  for (const k in scene) delete scene[k];
  for (const L of [layers, floats, pending, datas, loads, ahead]) L.length = 0;
  const loadMs = Math.round(performance.now() - t0);
  Object.assign(R.info, {
    source: Math.round(source),
    base: M.nb,
    srcTris: M.nt,
    clusters: NC,
    groups: groups.length,
    selMs: Math.round(tSel),
    prepMs: Math.round(tPrep),
    genMs: Math.round(tGen),
    mb: Math.round(mb),
    parts: parts.map((p) => p.name),
  });
  LOD.report('stall', () => {
    const s = own.baked || (own.shown ? own.stats : {});
    return {
      source: Math.round(source),
      drawn: s.drawn || 0,
      base: M.nb,
      mb: Math.round(mb),
      ms: +(own.stats.ms || 0).toFixed(3),
      loadMs,
      parts: s.parts || {},
    };
  });
  return own;
}
