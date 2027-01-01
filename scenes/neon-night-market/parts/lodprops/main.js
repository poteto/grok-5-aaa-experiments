import * as LOD from './lod-contract.js';
import { DERIVE, MIP, TESS, LEAF } from './gpu.js';
import { findLeaves, shapeLeaf, leafLayout, NP } from './leaf.js';
import { patch, splice } from './shade.js';
import { flattenGills, lengthenStems } from './gills.js';

const GW = 14,
  SW = 18,
  TW = 22;
const NVT = [3, 6, 15, 45],
  NTT = [1, 4, 16, 64];
const LFL = [null, leafLayout(1), leafLayout(2), leafLayout(4)];
function octD(w) {
  let x = Math.max(-1, ((w << 16) >> 16) / 32767),
    y = Math.max(-1, (w >> 16) / 32767);
  const z = 1 - Math.abs(x) - Math.abs(y),
    t = Math.max(-z, 0);
  x += x >= 0 ? -t : t;
  y += y >= 0 ? -t : t;
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}
function rgb9(v) {
  const e = 2 ** ((v >>> 27) - 24);
  return [(v & 511) * e, ((v >>> 9) & 511) * e, ((v >>> 18) & 511) * e];
}
function enc9(c) {
  const m = Math.max(c[0], c[1], c[2]);
  let e = Math.max(-16, Math.floor(Math.log2(Math.max(m, 1e-9)))) + 16,
    d = 2 ** (e - 24);
  if (Math.floor(m / d + 0.5) >= 512) {
    d *= 2;
    e += 1;
  }
  return (
    (Math.floor(c[0] / d + 0.5) |
      (Math.floor(c[1] / d + 0.5) << 9) |
      (Math.floor(c[2] / d + 0.5) << 18) |
      (e << 27)) >>>
    0
  );
}
const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
function half(x) {
  f32[0] = x;
  const b = u32[0],
    s = (b >>> 16) & 0x8000,
    e = ((b >>> 23) & 255) - 112,
    m = b & 0x7fffff;
  if (e <= 0) return s;
  if (e > 30) return s | 0x7bff;
  return s | (e << 10) | (m >>> 13);
}
function octE(x, y, z) {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let a = x / l,
    b = y / l;
  if (z < 0) {
    const oa = a;
    a = (1 - Math.abs(b)) * (oa >= 0 ? 1 : -1);
    b = (1 - Math.abs(oa)) * (b >= 0 ? 1 : -1);
  }
  return ((Math.round(a * 32767) & 0xffff) | ((Math.round(b * 32767) & 0xffff) << 16)) >>> 0;
}
const gunzip = async (u8) =>
  new Uint8Array(
    await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
  );

async function decode(bytes, n) {
  const bm = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  const cv = new OffscreenCanvas(n, n),
    g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(bm, 0, 0, n, n);
  bm.close();
  return g.getImageData(0, 0, n, n).data;
}
async function shader(d, code, label) {
  const m = d.createShaderModule({ code, label });
  const e = (await m.getCompilationInfo()).messages.filter((x) => x.type === 'error');
  if (e.length)
    throw new Error(
      label +
        ': ' +
        e
          .slice(0, 5)
          .map((x) => `${x.lineNum}: ${x.message}`)
          .join('\n'),
    );
  return m;
}
const sbuf = (d, data, usage = 128) => {
  const b = d.createBuffer({ size: Math.max(16, Math.ceil(data.byteLength / 4) * 4), usage: usage | 8 });
  d.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength & ~3);
  return b;
};

function boxBlur(A, n, r, tile) {
  if (r < 1) return A;
  const X = new Float32Array(n * n),
    Y = new Float32Array(n * n),
    w = 1 / (2 * r + 1),
    ix = new Int32Array(n + 2 * r + 2);
  for (let i = 0; i < ix.length; i++) {
    const q = i - r;
    ix[i] = tile ? ((q % n) + n) % n : q < 0 ? 0 : q >= n ? n - 1 : q;
  }
  for (let j = 0; j < n; j++) {
    let s = 0;
    const o = j * n;
    for (let i = 0; i <= 2 * r; i++) s += A[o + ix[i]];
    for (let i = 0; i < n; i++) {
      Y[o + i] = s * w;
      s += A[o + ix[i + 2 * r + 1]] - A[o + ix[i]];
    }
  }
  for (let j = 0; j < n; j++) {
    let s = 0;
    for (let i = 0; i <= 2 * r; i++) s += Y[ix[i] * n + j];
    for (let i = 0; i < n; i++) {
      X[i * n + j] = s * w;
      s += Y[ix[i + 2 * r + 1] * n + j] - Y[ix[i] * n + j];
    }
  }
  return X;
}

export async function setup(S) {
  const t0 = performance.now();
  const c0 = LOD.cfg(S, 'props');
  if (!c0.on) return;
  const P = S.stall2Props;
  if (!P || !P.wgsl || !P.textures) return;
  const O = (S.opts && typeof S.opts.lodprops === 'object' && S.opts.lodprops) || {};
  if (S.opts && (S.opts.lodprops === 0 || S.opts.lodprops === false)) return;
  const r = await fetch(new URL('./relief.bin', import.meta.url));
  if (!r.ok) throw new Error('missing relief.bin');
  const buf = await r.arrayBuffer(),
    hl = new DataView(buf).getUint32(0, true),
    H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))),
    base = 4 + hl;
  const bytes = (q) => new Uint8Array(buf, base + q[0], q[1]);
  const gain = Math.max(0, c0.gain * (O.gain ?? 1));
  const nrec = +/const pp_T: array<vec4f, (\d+)>/.exec(P.wgsl)[1] / 10;
  const surfs = H.surfs.filter((s) => s.layer >= 0 && !(O.only && !O.only.includes(s.group)));
  const tab = [...P.wgsl.match(/array<vec4f, \d+>\((.*)\);/)[1].matchAll(/vec4f\(([^)]*)\)/g)].map((m) =>
    m[1].split(',').map(Number),
  );
  let nl = 0;
  for (let i = 0; i < nrec; i++) nl = Math.max(nl, tab[i * 10][3] + ((tab[i * 10 + 5][3] | 0) & 2 ? 4 : 1));
  let rl = nl * 2;
  for (const s of surfs) {
    const q = s.split || s.quad ? 4 : 1;
    s.rl = rl;
    rl += q;
    if (s.alb) {
      s.al = rl;
      rl += q;
    }
    if (s.mat) {
      s.ml = rl;
      rl += q;
    }
    s.lift = O.lift ?? s.lift ?? 1.04;
    if (O.groups)
      for (const g of [O.groups[s.group], O.groups[s.name]])
        if (g) Object.assign(s, g, { m: { ...(s.m || {}), ...(g.m || {}) } });
  }
  const K0 = O.errK ?? 1,
    errK = K0 / c0.err;
  const code = patch(P.wgsl, surfs, nrec, {
    ...(H.shade || {}),
    ...O,
    gain,
    near: (O.near ?? H.near ?? 0.0011) * errK,
    far: (O.far ?? H.far ?? 0.002) * errK,
    clay: O.clay,
    clayGain: O.clayGain,
    tone: O.tone,
    debug: c0.debug,
    always: c0.pin >= 0 || O.always,
  });
  const geoP = gunzip(bytes(H.geo));
  const images = () => {
    const p = Promise.all(
      surfs.map(async (s) => {
        s.img = await decode(bytes(s.h), s.n);
        if (s.ex) s.ximg = await decode(bytes(s.ex.ref), s.ex.n);
        if (s.alb) s.aimg = await decode(bytes(s.alb.ref), s.alb.n);
        if (s.mat) s.mimg = await decode(bytes(s.mat.ref), s.mat.n);
      }),
    );
    p.catch(() => {
      p.bad = true;
    });
    return p;
  };
  let imgP = images(),
    users = 0,
    drawn = false,
    attached = false;
  geoP.catch(() => {});
  const hold = async (all) => {
    users++;
    if (all || !hm) await (imgP ||= images());
  };
  const letGo = () => {
    if (--users || (imgP && imgP.bad)) return;
    if (drawn && hm) {
      imgP = null;
      for (const s of surfs) {
        s.img = null;
        if (s.ximg) s.ximg = null;
        if (s.aimg) s.aimg = null;
        if (s.mimg) s.mimg = null;
      }
    }
    if (drawn && attached) hm = sf = null;
  };
  let hm = null,
    sf = null;
  const prep = () => {
    if (hm) return;
    let tot = 0;
    for (const s of surfs) tot += s.n * s.n;
    hm = new Float32Array(tot);
    sf = new Float32Array(surfs.length * 8);
    let o = 0;
    surfs.forEach((s, i) => {
      const n = s.n,
        A = new Float32Array(n * n),
        k = (s.hi - s.lo) / 255 / 1000;
      for (let q = 0; q < n * n; q++) A[q] = s.lo / 1000 + s.img[q * 4] * k;
      const G = boxBlur(A, n, s.soft, s.tile),
        gk = s.geoK ?? 1;
      if (gk !== 1) for (let q = 0; q < G.length; q++) G[q] *= gk;
      hm.set(G, o);
      sf.set([o, n, s.tile, s.shadow, s.su / 1000, s.sv / 1000, (s.hi - s.lo) / 1000, 0], i * 8);
      o += n * n;
      s.slot = i;
    });
  };
  const tex0 = P.textures;
  const st = { loadMs: 0, drawn: 0, ms: 0, mb: 0, parts: {}, texMB: 0 };
  let tess = null;
  const kpipe = (d, c, l) =>
    shader(d, c, l).then((module) =>
      d.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'main' } }),
    );
  const tessOf = (d) =>
    (tess ||= Promise.all([
      kpipe(d, TESS, 'lodprops-tess'),
      surfs.some((s) => s.leaf) ? kpipe(d, LEAF, 'lodprops-leaf') : null,
    ]));
  P.textures = async (d) => {
    tessOf(d).catch(() => {});
    let R,
      dp = null;
    if (P.fetchAhead) {
      dp = derivePipes(d);
      dp.catch(() => {});
      R = await tex0(d, true);
    } else {
      const own = Object.prototype.hasOwnProperty.call(d, 'createTexture'),
        mk = d.createTexture;
      d.createTexture = function (desc) {
        return mk.call(
          this,
          desc && desc.format === 'rgba8unorm' && Array.isArray(desc.size) && desc.size[2] > 1
            ? { ...desc, usage: desc.usage | 1 }
            : desc,
        );
      };
      try {
        R = await tex0(d);
      } finally {
        if (own) d.createTexture = mk;
        else delete d.createTexture;
      }
    }
    if (!R || !R.data) return R;
    const t1 = performance.now();
    try {
      await hold(true);
      prep();
      R.data = await derive(d, R.data, surfs, nl * 2, rl, gain, O, dp);
      drawn = true;
      st.texMB = ((rl - nl * 2) * 512 * 512 * 4 * 1.333) / 1e6;
    } catch (e) {
      console.error('lodprops: ' + (e.stack || e));
      throw e;
    } finally {
      letGo();
    }
    st.loadMs += performance.now() - t1;
    st.tTex = Math.round(performance.now() - t1);
    return R;
  };
  P.wgsl = code;
  hookSplice();
  const attach = async (ctx) => {
    const t1 = performance.now();
    try {
      await hold(false);
      prep();
      const geo = await geoP;
      const cl = await client(ctx, H, geo, surfs, hm, sf, gain, O, st, tessOf(ctx.d));
      attached = true;
      st.loadMs += performance.now() - t1;
      st.tAtt = Math.round(performance.now() - t1);
      return cl;
    } catch (e) {
      console.warn('lodprops: dense level off (' + (e.stack || e) + ')');
      return null;
    } finally {
      letGo();
    }
  };
  LOD.report('props', () => ({
    source: H.source + (H.ni / 3 - H.nt - (st.leafBase || 0)),
    drawn: st.drawn,
    base: H.ni / 3,
    mb: +st.mb.toFixed(1),
    ms: +st.ms.toFixed(3),
    loadMs: Math.round(st.loadMs),
    parts: st.parts,
  }));
  st.loadMs = performance.now() - t0;
  globalThis.__lodprops = { attach, st, O, ctl: { off: 0, clay: 0, geo: 1, err0: c0.err } };
  const R = (globalThis.__lodstall ||= { packs: [] });
  (R.packs ||= []).push({ name: 'props', area: 'props', attach });
}

function hookSplice() {
  const L = (globalThis.__lightHooks ||= {
    on: false,
    splices: {},
    tails: {},
    bufs: new WeakMap(),
    cubes: [],
    raw: null,
    log: [],
  });
  L.splices.lodprops = (code, label) => splice(code, label);
  if (!L.on && !globalThis.__lodpropsOwn) {
    globalThis.__lodpropsOwn = true;
    const D = GPUDevice.prototype,
      make = D.createShaderModule;
    D.createShaderModule = function (desc) {
      if (desc && typeof desc.code === 'string' && !L.on) {
        const c = splice(desc.code, desc.label || '');
        if (c !== desc.code) return make.call(this, { ...desc, code: c });
      }
      return make.call(this, desc);
    };
  }
}

async function derivePipes(d) {
  const [mD, mM] = await Promise.all([shader(d, DERIVE, 'lodprops-derive'), shader(d, MIP, 'lodprops-mip')]);
  const mk = (m) =>
    d.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module: m, entryPoint: 'vs' },
      fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] },
    });
  return Promise.all([mk(mD), mk(mM)]);
}

async function derive(d, D0, surfs, n0, n1, gain, O, dp) {
  const N = D0.width,
    levels = D0.mipLevelCount;
  n0 = Math.min(n0, D0.depthOrArrayLayers);
  if (n1 > d.limits.maxTextureArrayLayers) throw new Error('too many texture layers');
  const D = d.createTexture({ size: [N, N, n1], mipLevelCount: levels, format: 'rgba8unorm', usage: 1 | 2 | 4 | 16 });
  const [pD, pM] = await (dp || derivePipes(d));
  const sm = d.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
    }),
    sc = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const e = d.createCommandEncoder();
  for (let m = 0; m < levels; m++) {
    const s = Math.max(1, N >> m);
    e.copyTextureToTexture({ texture: D0, mipLevel: m }, { texture: D, mipLevel: m }, [s, s, n0]);
  }
  const view = (t, l, m = 0) =>
    t.createView({ dimension: '2d', baseMipLevel: m, mipLevelCount: 1, baseArrayLayer: l, arrayLayerCount: 1 });
  const old = D0.createView({ dimension: '2d-array' }),
    tmp = [];
  const img = (data, n) => {
    const t = d.createTexture({ size: [n, n], format: 'rgba8unorm', usage: 6 });
    d.queue.writeTexture({ texture: t }, data, { bytesPerRow: n * 4 }, [n, n]);
    tmp.push(t);
    return t.createView();
  };
  const none = img(new Uint8Array([128, 128, 128, 255]), 1);
  const U = new Float32Array(64 * 12 * surfs.length + 64);
  let ui = 0;
  const ub = d.createBuffer({ size: U.byteLength, usage: 64 | 8 });
  tmp.push(ub);
  const touched = [];
  for (const s of surfs) {
    const th = img(s.img, s.n),
      tx = s.ximg ? img(s.ximg, s.ex.n) : none,
      ta = s.aimg ? img(s.aimg, s.alb.n) : none,
      tm = s.mimg ? img(s.mimg, s.mat.n) : none;
    const vs2 = s.vars ? 2 : 1,
      mu = (s.su * vs2) / s.n,
      mv = (s.sv * vs2) / s.n,
      oldLod = Math.max(1, Math.log2(Math.max(2, (s.edge * 2.4) / ((s.su + s.sv) / 2 / (s.split ? 960 : 512)))));
    for (let q = 0; q < (s.split || s.quad ? 4 : 1); q++) {
      const modes = [[0, s.rl + q]];
      if (s.aimg) modes.push([3, s.al + q]);
      if (s.mimg) modes.push([4, s.ml + q]);
      if (s.ex) {
        modes.push([1, (s.layer + q) * 2 + 1]);
        if (s.ex.coat) modes.push([2, (s.layer + q) * 2]);
      }
      for (const [mode, dst] of modes) {
        U.set(
          [
            s.n,
            s.tile,
            s.lo,
            s.hi,
            mu,
            mv,
            s.bump * (O.bump ?? 1),
            s.cav * (O.cav ?? 1),
            s.keepOld,
            s.reach,
            oldLod,
            s.comp ?? 1.08,
            s.layer,
            s.split || s.quad ? 1 : 0,
            q & 1,
            q >> 1,
            gain,
            mode,
            s.ex ? 1 : 0,
            0,
          ],
          ui * 64,
        );
        const bg = d.createBindGroup({
          layout: pD.getBindGroupLayout(0),
          entries: [
            { buffer: ub, offset: ui * 256, size: 80 },
            th,
            mode === 3 ? ta : mode === 4 ? tm : tx,
            old,
            sm,
            sc,
          ].map((resource, binding) => ({ binding, resource })),
        });
        ui++;
        const p = e.beginRenderPass({ colorAttachments: [{ view: view(D, dst), loadOp: 'clear', storeOp: 'store' }] });
        p.setPipeline(pD);
        p.setBindGroup(0, bg);
        p.draw(3);
        p.end();
        touched.push(dst);
      }
    }
  }
  d.queue.writeBuffer(ub, 0, U);
  for (const l of touched)
    for (let m = 1; m < levels; m++) {
      const bg = d.createBindGroup({
        layout: pM.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: view(D, l, m - 1) },
          { binding: 1, resource: sm },
        ],
      });
      const p = e.beginRenderPass({ colorAttachments: [{ view: view(D, l, m), loadOp: 'clear', storeOp: 'store' }] });
      p.setPipeline(pM);
      p.setBindGroup(0, bg);
      p.draw(3);
      p.end();
    }
  d.queue.submit([e.finish()]);
  d.queue.onSubmittedWorkDone().then(() => {
    for (const t of tmp) t.destroy();
    D0.destroy();
  });
  return D;
}

function channel(ctx, ctl, O) {
  const at = 72 + 4 * 20 + 8 * 20 + 4 * 12 + 12 * 8 + 8 + 12 + 15;
  if (!ctx.ub || ctx.ub.size < (at + 1) * 4 || typeof GPUQueue === 'undefined') return () => {};
  const Q = ctx.d.queue,
    own = Object.prototype.hasOwnProperty.call(Q, 'writeBuffer'),
    wb = Q.writeBuffer;
  let on = true;
  const val = () => {
    const c = LOD.cfg(ctx.S, 'props');
    const m = (!c.on || ctl.off ? 1 : 0) | (ctl.clay ? 2 : 0) | (c.pin >= 0 || O.always ? 4 : 0) | (c.debug ? 8 : 0);
    return (
      m +
      16 * Math.max(1, Math.min(1000, Math.round((32 * ctl.err0) / c.err))) +
      (ctl.light === undefined ? 0 : 16384 * (1 + Math.max(0, Math.min(900, Math.round(ctl.light * 32)))))
    );
  };
  let last = null;
  const st = ctx.S.stall2;
  const hook = function (b, off, data, ...rest) {
    if (on && b === ctx.ub && off === 0 && data instanceof Float32Array && data.length > at && !rest.length) {
      const v = (data[at] = val());
      if (last !== null && v !== last && st) {
        if (!st.plates) st.plates = { rev: 0 };
        if (typeof st.plates === 'object') st.plates.rev = (st.plates.rev || 0) + 1;
      }
      last = v;
      return wb.call(this, b, off, data);
    }
    return wb.call(this, b, off, data, ...rest);
  };
  Q.writeBuffer = hook;
  return () => {
    on = false;
    if (Q.writeBuffer === hook) {
      if (own) Q.writeBuffer = wb;
      else delete Q.writeBuffer;
    }
  };
}

async function client(ctx, H, geo, surfs, hm, sf, gain, O, st, tessP) {
  const { d, D, v0, i0 } = ctx,
    ctl = globalThis.__lodprops.ctl,
    pack = ctx.pack && (ctx.pack.D || ctx.pack);
  if (!pack || pack.nv !== H.nv || pack.ni !== H.ni) {
    console.warn('lodprops: props mesh differs; dense level off');
    return null;
  }
  const x =
    (ctx.S.stall2.packs || []).find((q) => q.D === pack) ||
    (ctx.S.stall2.packs || []).find((q) => q.P === ctx.S.stall2Props);
  const pipe = ctx.pipe || ctx.pipes || (x && x.pipe);
  if (!pipe) return null;
  const { na, nt, nd, nr } = H,
    LV = geo.subarray(0, na),
    WT = geo.subarray(na, 2 * na),
    RD = geo.subarray(2 * na, 3 * na),
    DV = geo.subarray(3 * na, 4 * na),
    DIR = geo.subarray(4 * na, 4 * na + nd * 3),
    TF = geo.subarray(4 * na + nd * 3, 4 * na + nd * 3 + nt);
  const runs = new Int32Array(
    geo.buffer.slice(geo.byteOffset + 4 * na + nd * 3 + nt, geo.byteOffset + 4 * na + nd * 3 + nt + nr * 12),
  );
  const slotOf = new Int16Array(256).fill(-1);
  surfs.forEach((s, i) => (slotOf[s.idx] = i));
  const SV = new Uint32Array(na * TW),
    TR = new Uint32Array(nt * 4),
    TL = new Uint8Array(nt),
    map = new Int32Array(H.nv).fill(-1);
  const CL = H.cl.map((c) => ({
    lo: c.slice(0, 3),
    hi: c.slice(3, 6),
    L: c[6],
    ch: c[7],
    s: c[8],
    err: c.slice(9).map((e) => e / 1000),
    runs: [],
    n: 0,
    src: 0,
    cnt: [0, 0, 0, 0],
  }));
  const leaves = [];
  let CPU = null,
    LHD = null;
  if (H.leaves && H.leaves.length && surfs.some((s) => s.leaf) && O.leaves !== 0) {
    const isL = (s) => slotOf[s] >= 0 && !!surfs[slotOf[s]].leaf,
      nV = H.nv,
      M = {
        nv: nV,
        P: new Float32Array(nV * 3),
        N: new Float32Array(nV * 3),
        UV: new Float32Array(nV * 2),
        S: new Int32Array(nV).fill(-1),
      };
    let tot = 0;
    for (const q of H.leaves) tot += q[1];
    const I = new Uint32Array(tot * 3),
      map2 = new Int32Array(tot);
    let o = 0;
    for (const [a, n] of H.leaves)
      for (let q = a; q < a + n; q++) {
        const v = pack.I[q * 3];
        if (!isL(Math.round(pack.F[v * GW + 9]))) continue;
        for (let e = 0; e < 3; e++) {
          const w = pack.I[q * 3 + e],
            so = w * GW;
          I[o * 3 + e] = w;
          if (M.S[w] >= 0) continue;
          M.S[w] = Math.round(pack.F[so + 9]);
          M.P[w * 3] = pack.F[so];
          M.P[w * 3 + 1] = pack.F[so + 1];
          M.P[w * 3 + 2] = pack.F[so + 2];
          M.N.set(octD(pack.U[so + 3]), w * 3);
          M.UV[w * 2] = pack.F[so + 4];
          M.UV[w * 2 + 1] = pack.F[so + 5];
        }
        map2[o++] = q;
      }
    M.I = I.subarray(0, o * 3);
    for (const l of findLeaves(M, isL)) leaves.push(shapeLeaf(l));
    CPU = new Uint32Array(Math.max(1, leaves.length) * 2 * NP * SW);
    const CF = new Float32Array(CPU.buffer);
    LHD = new Float32Array(Math.max(1, leaves.length) * 4);
    const LE = (O.leafErr || H.leafErr || [1.8, 1.0, 0.55]).map((e) => e / 1000);
    const lampK = O.lampK ?? H.lampK ?? 0.6;
    leaves.forEach((l, li) => {
      const S = surfs[slotOf[l.s]],
        vr = S.vars ? 1 + (((Math.imul(li + 1, 2654435761) >>> 13) + li) % 4) : 0;
      LHD.set([S.slot, (O.leafAmp ?? H.leafAmp ?? 1) * Math.min(1.3, Math.max(0.6, l.len / 0.15)), vr, 0], li * 4);
      for (let side = 0; side < 2; side++) {
        const sh = side ? l.outer : l.inner,
          G = side ? l.B : l.A,
          sg = side ? -1 : 1;
        for (let q = 0; q < NP; q++) {
          const o = ((li * 2 + side) * NP + q) * SW,
            vs = [0, 1, 2].map((e) => (v0 + sh.tri[q * 3 + e]) * GW),
            w = [sh.bw[q * 3], sh.bw[q * 3 + 1], sh.bw[q * 3 + 2]],
            top = vs[w[0] >= w[1] && w[0] >= w[2] ? 0 : w[1] >= w[2] ? 1 : 2];
          for (let m = 0; m < 3; m++) {
            CF[o + m] = G[q * 3 + m];
            CF[o + 14 + m] = sh.G[q * 3 + m];
          }
          CPU[o + 3] = octE(l.N[q * 3] * sg, l.N[q * 3 + 1] * sg, l.N[q * 3 + 2] * sg);
          for (let m = 4; m < GW; m++) CPU[o + m] = D.U[top + m];
          for (const m of [6, 7, 8, 12]) {
            let acc = 0;
            for (let b = 0; b < 32; b += 8) {
              let x = 0;
              for (let e = 0; e < 3; e++) x += ((D.U[vs[e] + m] >>> b) & 255) * w[e];
              acc |= Math.round(x) << b;
            }
            CPU[o + m] =
              (m === 6
                ? (acc & 0xffffff) | (D.U[top + m] & 0xff000000)
                : m === 8
                  ? (acc & 0xff00ffff) | (D.U[top + m] & 0xff0000)
                  : acc) >>> 0;
          }
          const c = [0, 0, 0],
            n0 = [0, 0, 0];
          for (let e = 0; e < 3; e++) {
            const a = rgb9(D.U[vs[e] + 10]),
              b = octD(D.U[vs[e] + 3]);
            for (let m = 0; m < 3; m++) {
              c[m] += a[m] * w[e];
              n0[m] += b[m] * w[e];
            }
          }
          CPU[o + 10] = enc9(c);
          CPU[o + 17] = octE(n0[0], n0[1], n0[2]);
          const os = side ? l.inner : l.outer;
          let bk = 0;
          for (let e = 0; e < 3; e++) {
            const so = (v0 + os.tri[q * 3 + e]) * GW,
              a = rgb9(D.U[so + 10]),
              vs4 = D.U[so + 12],
              ao = (D.U[so + 8] & 255) / 255;
            bk +=
              os.bw[q * 3 + e] *
              (0.2126 * a[0] +
                0.7152 * a[1] +
                0.0722 * a[2] +
                lampK * (((vs4 & 255) + ((vs4 >>> 8) & 255)) / 510) * (0.4 + 0.6 * ao));
          }
          CPU[o + 7] = ((CPU[o + 7] & 0xffffff00) | Math.round(255 * Math.sqrt(Math.min(1, bk / 4)))) >>> 0;
        }
      }
      const ts = l.inner.tris
          .concat(l.outer.tris)
          .map((q) => map2[q])
          .sort((a, b) => a - b),
        runs = [];
      for (const q of ts) {
        const z = runs[runs.length - 1];
        if (z && z[0] + z[1] === q) z[1]++;
        else runs.push([q, 1, 0]);
      }
      const ch = pack.H.chunks.findIndex((c) => ts[0] * 3 >= c.i0 && ts[0] * 3 < c.i0 + c.ni);
      CL.push({
        lo: l.lo,
        hi: l.hi,
        L: 3,
        ch,
        s: l.s,
        err: LE,
        runs,
        n: ts.length,
        src: LFL[3].nt,
        cnt: [0, 0, 0, 0],
        leaf: li + 1,
      });
    });
    st.leaves = leaves.length;
    st.leafBase = leaves.reduce((n, l) => n + l.inner.tris.length + l.outer.tris.length, 0);
  }
  let t = 0,
    k = 0,
    nv = 0,
    di = 0;
  const back = [],
    SVF = new Float32Array(SV.buffer),
    shift = new Map();
  for (const s of surfs) for (const r of s.remap || []) for (let i = r[0]; i < r[0] + r[1]; i++) shift.set(i, r);
  let gills = new Map();
  for (const s of surfs)
    if (s.gills) {
      gills = flattenGills(pack, s.idx, s.gills, (v) => (v0 + v) * GW, D.U, rgb9);
      if (s.gills.stem) lengthenStems(pack, s.idx, s.gills.stem, (v) => (v0 + v) * GW, D.U, rgb9, octD, gills);
    }
  const b4 = (c, keep) =>
    ((keep & 0xff000000) |
      Math.min(255, Math.round(c[0])) |
      (Math.min(255, Math.round(c[1])) << 8) |
      (Math.min(255, Math.round(c[2])) << 16)) >>>
    0;
  for (let r = 0; r < nr; r++) {
    t += runs[r * 3];
    const len = runs[r * 3 + 1],
      C = CL[runs[r * 3 + 2]];
    C.runs.push([t, len, k]);
    for (let q = 0; q < len; q++, k++) {
      let tl = 0;
      for (let e = 0; e < 3; e++) {
        const v = pack.I[(t + q) * 3 + e];
        let a = map[v];
        if (a < 0) {
          a = map[v] = nv++;
          const o = a * TW,
            so = (v0 + v) * GW;
          for (let w = 0; w < GW; w++) SV[o + w] = D.U[so + w];
          const rm = shift.get(v);
          if (rm) {
            let u = SVF[o + 4] + rm[2] * 0.5,
              w = SVF[o + 5] + rm[3] * 0.5;
            if (rm[4]) {
              const cu = u > 0.5 ? 0.75 : 0.25,
                cw = w > 0.5 ? 0.75 : 0.25,
                c = Math.cos(rm[4]),
                s = Math.sin(rm[4]),
                x = u - cu,
                y = w - cw;
              u = cu + x * c - y * s;
              w = cw + x * s + y * c;
            }
            SVF[o + 4] = u;
            SVF[o + 5] = w;
          }
          const fl = LV[a];
          if (fl & 8) {
            SV[o + 14] = octE((DIR[di * 3] - 128) / 127, (DIR[di * 3 + 1] - 128) / 127, (DIR[di * 3 + 2] - 128) / 127);
            di++;
          } else SV[o + 14] = SV[o + 3];
          SV[o + 15] = (half((WT[a] - 128) / 100) | (half((DV[a] - 128) * H.dvs) << 16)) >>> 0;
          SV[o + 16] = (RD[a] * 17) | ((fl & 3) << 8) | (fl & 4 ? 1 << 16 : 0);
          if (fl & 4) back.push(v0 + v);
          const g = gills.get(v);
          if (g) {
            SV[o + 14] = octE(...g.axis);
            SV[o + 15] = (half(g.wt) | (half(g.off) << 16)) >>> 0;
            SV[o + 16] = (Math.max(1, fl & 3) << 8) | (1 << 17);
            SV[o + 17] = octE(...g.n);
            SV[o + 18] = b4(g.col, SV[o + 6]);
            SV[o + 19] = ((SV[o + 8] & 0xffffff00) | Math.min(255, Math.round(g.ao))) >>> 0;
            SV[o + 20] = enc9(g.irr);
            SV[o + 21] = (b4(g.vis, 0) | (Math.round(g.vis[3]) << 24)) >>> 0;
          }
        }
        TR[k * 4 + e] = a;
        tl = Math.max(tl, LV[a] & 3);
      }
      const slot = slotOf[Math.round(pack.F[pack.I[(t + q) * 3] * GW + 9])];
      if (slot < 0) {
        tl = 0;
        C.off = true;
      }
      let tf = TF[k];
      if (gills.size && gills.has(pack.I[(t + q) * 3])) {
        tf = 0;
        tl = Math.max(1, tl);
      }
      TR[k * 4 + 3] = tf | (Math.max(0, slot) << 8) | (tl << 16);
      TL[k] = tl;
      C.cnt[tl]++;
      C.src += NTT[tl];
    }
    C.n += len;
    t += len;
  }
  const unhook = channel(ctx, ctl, O);
  if (back.length && ctx.vb) {
    back.sort((a, b) => a - b);
    for (let i = 0; i < back.length;) {
      let j = i + 1;
      while (j < back.length && back[j] - back[j - 1] < 64) j++;
      const a = back[i],
        b = back[j - 1] + 1,
        seg = D.U.slice(a * GW, b * GW);
      for (let q = i; q < j; q++)
        seg[(back[q] - a) * GW + 11] = ((seg[(back[q] - a) * GW + 11] & 0xffffff) | (16 << 24)) >>> 0;
      d.queue.writeBuffer(ctx.vb, a * GW * 4, seg);
      i = j;
    }
  }
  if (ctx.vb && O.shareUV !== 0 && O.shareUV !== false)
    try {
      const own = new Int32Array(H.nv).fill(-1),
        tri = new Int32Array(H.ni / 3).fill(-1),
        bad = new Set();
      CL.forEach((C, id) => {
        if (!C.leaf || C.ch < 0) return;
        for (const [a, n] of C.runs)
          for (let q = a; q < a + n; q++) {
            tri[q] = id;
            for (let e = 0; e < 3; e++) {
              const v = pack.I[q * 3 + e];
              if (own[v] < 0) own[v] = id;
              else if (own[v] !== id) {
                bad.add(own[v]);
                bad.add(id);
              }
            }
          }
      });
      for (let q = 0; q < tri.length; q++)
        for (let e = 0; e < 3; e++) {
          const o = own[pack.I[q * 3 + e]];
          if (o >= 0 && o !== tri[q]) bad.add(o);
        }
      const put = new Map(),
        f2 = new Float32Array(2),
        u2 = new Uint32Array(f2.buffer);
      let caps = 0,
        lf = 0,
        skip = 0;
      for (const [v] of shift) {
        const a = map[v];
        if (a === undefined || a < 0 || own[v] >= 0) continue;
        put.set(v0 + v, [SV[a * TW + 4], SV[a * TW + 5]]);
        caps++;
      }
      CL.forEach((C, id) => {
        if (!C.leaf) return;
        const vr = LHD[(C.leaf - 1) * 4 + 2];
        if (!vr) return;
        if (C.ch < 0 || bad.has(id)) {
          skip++;
          return;
        }
        const vs = new Set();
        let ok = true;
        for (const [a, n] of C.runs)
          for (let q = a; q < a + n; q++)
            for (let e = 0; e < 3; e++) {
              const v = pack.I[q * 3 + e],
                u = D.F[(v0 + v) * GW + 4];
              if (Math.round(D.F[(v0 + v) * GW + 9]) !== C.s || !(u > -0.5 && u < 1.5)) ok = false;
              vs.add(v);
            }
        if (!ok) {
          skip++;
          return;
        }
        lf++;
        for (const v of vs) {
          const so = (v0 + v) * GW;
          f2[0] = Math.min(0.998, Math.max(0.002, D.F[so + 4])) + 2 * vr;
          put.set(v0 + v, [u2[0], D.U[so + 5]]);
        }
      });
      const ks = [...put.keys()].sort((a, b) => a - b),
        held = new Set(back);
      for (let i = 0; i < ks.length;) {
        let j = i + 1;
        while (j < ks.length && ks[j] - ks[j - 1] < 64) j++;
        const a = ks[i],
          b = ks[j - 1] + 1,
          seg = D.U.slice(a * GW, b * GW);
        for (const v of held)
          if (v >= a && v < b) {
            const o = (v - a) * GW + 11;
            seg[o] = ((seg[o] & 0xffffff) | (16 << 24)) >>> 0;
          }
        for (let q = i; q < j; q++) {
          const o = (ks[q] - a) * GW,
            w = put.get(ks[q]);
          seg[o + 4] = w[0];
          seg[o + 5] = w[1];
        }
        d.queue.writeBuffer(ctx.vb, a * GW * 4, seg);
        i = j;
      }
      st.shareUV = { caps, leaves: lf, skipped: skip };
    } catch (e) {
      console.warn('lodfit props: ' + (e && e.message));
    }
  const byCh = new Map();
  pack.H.chunks.forEach((c, ci) => {
    const L = [];
    CL.forEach((C, id) => {
      if (C.ch === ci && !C.off) for (const r of C.runs) L.push({ t: r[0], len: r[1], k: r[2], id });
    });
    L.sort((a, b) => a.t - b.t);
    if (L.length) byCh.set(c.i0 + i0, { c, L });
  });
  const [cp, lp] = await tessP;
  const bSV = sbuf(d, SV),
    bTR = sbuf(d, TR),
    bHM = sbuf(d, hm),
    bSF = sbuf(d, sf);
  let allV = leaves.length * LFL[3].nv;
  for (const C of CL) if (!C.off) for (let q = 0; q < 4; q++) allV += C.cnt[q] * NVT[q];
  const bCP = leaves.length ? sbuf(d, CPU) : null,
    bLH = leaves.length ? sbuf(d, LHD) : null,
    lj = leaves.length ? d.createBuffer({ size: leaves.length * 16, usage: 128 | 8 }) : null,
    LJ = new Uint32Array(leaves.length * 4 + 4),
    LJF = new Float32Array(LJ.buffer);
  const capV = Math.max(1024, Math.min(allV, Math.round((O.cap ?? H.cap ?? 0.8) * 1e6)));
  let pool = null;
  const jb = d.createBuffer({ size: Math.max(16, nt * 16), usage: 128 | 8 }),
    ub = d.createBuffer({ size: 256 * 14, usage: 64 | 8 });
  const J = new Uint32Array(nt * 4),
    U = new ArrayBuffer(256 * 14),
    lay = cp.getBindGroupLayout(0),
    llay = lp && lp.getBindGroupLayout(0);
  const fixedMB = (SV.byteLength + TR.byteLength + hm.byteLength + nt * 16 + (CPU ? CPU.byteLength : 0)) / 1e6;
  st.mb = fixedMB;
  const ensure = (need) => {
    if (pool && pool.cv >= need) return pool;
    if (pool) {
      const o = pool;
      setTimeout(() => {
        o.ov.destroy();
        o.oi.destroy();
      }, 1000);
    }
    const cv = Math.min(capV, Math.max(need, Math.ceil(need * 1.3), 65536)),
      ct = Math.ceil(cv * 1.95) + 64;
    const ov = d.createBuffer({ size: cv * GW * 4, usage: 128 }),
      oi = d.createBuffer({ size: ct * 12, usage: 128 | 16 });
    const bgs = Array.from({ length: 8 }, (_, i) =>
      d.createBindGroup({
        layout: lay,
        entries: [
          { buffer: ub, offset: i * 256, size: 32 },
          { buffer: bSV },
          { buffer: bTR },
          { buffer: jb },
          { buffer: bHM },
          { buffer: bSF },
          { buffer: ov },
          { buffer: oi },
        ].map((resource, binding) => ({ binding, resource })),
      }),
    );
    const lbs = bCP
      ? Array.from({ length: 14 }, (_, i) =>
          d.createBindGroup({
            layout: llay,
            entries: [
              { buffer: ub, offset: i * 256, size: 32 },
              { buffer: bCP },
              { buffer: bLH },
              { buffer: lj },
              { buffer: bHM },
              { buffer: bSF },
              { buffer: ov },
              { buffer: oi },
            ].map((resource, binding) => ({ binding, resource })),
          }),
        )
      : null;
    const g0 = d.createBindGroup({
      layout: ctx.G.L0,
      entries: [
        { binding: 0, resource: { buffer: ctx.ub } },
        { binding: 1, resource: { buffer: ov } },
      ],
    });
    st.mb = fixedMB + (cv * GW * 4 + ct * 12) / 1e6;
    return (pool = { cv, ov, oi, bgs, lbs, g0, key: '' });
  };
  const lvl = new Float32Array(CL.length),
    sel = [];
  const K = (O.errK ?? 1) * (H.errK ?? 1),
    shadow = O.vshadow ?? 0;
  let draws = [],
    fr = 0;
  const ss = (a, b, x) => {
    const q = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return q * q * (3 - 2 * q);
  };
  const groups = {};
  for (const s of surfs) groups[s.idx] = s.group;
  function level(C, dist, k, c, scaleK) {
    if (c.pin >= 0) return Math.max(0, C.L - c.pin);
    let l = 0;
    for (let i = 0; i < C.L; i++) {
      const s = (LOD.px(C.err[i] * gain, dist, k) * scaleK) / c.err;
      const m = ss(0.6, 1.1, s);
      l += m;
      if (m < 1) break;
    }
    return l;
  }
  let refK = 0;
  function refLevel(C, dist, k, c, scaleK) {
    if (refK === k || c.pin >= 0 || C.L < 1) return level(C, dist, k, c, scaleK);
    const m = ss(0.6, 1.1, (LOD.px(C.err[0] * gain, dist, refK) * scaleK) / c.err);
    return m < 1 ? m : Math.max(1, level(C, dist, k, c, scaleK));
  }
  function inView(C, cam, asp) {
    const e = cam.position;
    let fx = cam.target[0] - e[0],
      fy = cam.target[1] - e[1],
      fz = cam.target[2] - e[2];
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl;
    fy /= fl;
    fz /= fl;
    const cx = (C.lo[0] + C.hi[0]) / 2 - e[0],
      cy = (C.lo[1] + C.hi[1]) / 2 - e[1],
      cz = (C.lo[2] + C.hi[2]) / 2 - e[2],
      r = 0.5 * Math.hypot(C.hi[0] - C.lo[0], C.hi[1] - C.lo[1], C.hi[2] - C.lo[2]) + 0.02;
    const z = cx * fx + cy * fy + cz * fz;
    if (z < -r) return false;
    const tv = Math.tan(cam.fovY / 2),
      th = tv * asp;
    let rx = -fz,
      rz = fx;
    const rl = Math.hypot(rx, rz);
    if (rl < 1e-3) {
      const t2 = tv * Math.hypot(1, asp),
        off = Math.sqrt(Math.max(0, cx * cx + cy * cy + cz * cz - z * z));
      return (off - z * t2) / Math.hypot(1, t2) <= r;
    }
    rx /= rl;
    rz /= rl;
    const ux = -rz * fy,
      uy = rz * fx - rx * fz,
      uz = rx * fy;
    const x = Math.abs(cx * rx + cz * rz),
      y = Math.abs(cx * ux + cy * uy + cz * uz);
    return (x - z * th) / Math.hypot(1, th) <= r && (y - z * tv) / Math.hypot(1, tv) <= r;
  }
  return {
    dropsMesh: true,
    frame(e, f) {
      if (e && typeof e.lpNone === 'function') return null;
      const t0 = performance.now(),
        c = f.c || LOD.cfg(ctx.S, 'props'),
        eye = f.eye || f.cam.position,
        asp = f.W / f.H;
      fr++;
      draws = [];
      lvl.fill(0);
      sel.length = 0;
      let base = 0;
      refK = f.H > 0 ? (f.k * 1080) / f.H : f.k;
      const vis = [];
      for (const ch of f.chunks) {
        base += ch.ni / 3;
        const B = byCh.get(ch.i0);
        if (B && ch.ni) vis.push([ch, B]);
      }
      st.base = base;
      const seen = new Set();
      for (const [, B] of vis)
        for (const r of B.L) {
          if (seen.has(r.id)) continue;
          seen.add(r.id);
          const C = CL[r.id];
          const dx = Math.max(C.lo[0] - eye[0], 0, eye[0] - C.hi[0]),
            dy = Math.max(C.lo[1] - eye[1], 0, eye[1] - C.hi[1]),
            dz = Math.max(C.lo[2] - eye[2], 0, eye[2] - C.hi[2]),
            dist = Math.hypot(dx, dy, dz);
          const l = refLevel(C, dist, f.k, c, K);
          if (l > 0.001 && inView(C, f.cam, asp)) sel.push({ C, id: r.id, dist, l });
        }
      st.parts = {};
      if (!sel.length || !ctl.geo) {
        st.drawn = base;
        if (O.log && st.logged !== 'none' + base) {
          st.logged = 'none' + base;
          console.log(
            'lodprops ' +
              JSON.stringify({
                drawn: base,
                dense: 0,
                mb: +st.mb.toFixed(1),
                loadMs: Math.round(st.loadMs),
                k: Math.round(f.k),
                H: f.H,
              }),
          );
        }
        st.ms = performance.now() - t0;
        return null;
      }
      const cost = (C, l) => {
        const L = Math.ceil(l - 1e-3);
        if (C.leaf) return LFL[L].nt;
        let n = 0;
        for (let q = 0; q < 4; q++) n += C.cnt[q] * NTT[Math.min(q, L)];
        return n;
      };
      const verts = (C, l) => {
        if (l <= 0.001) return 0;
        const L = Math.ceil(l - 1e-3);
        if (C.leaf) return LFL[L].nv;
        let n = 0;
        for (let q = 0; q < 4; q++) n += C.cnt[q] * NVT[Math.min(q, L)];
        return n;
      };
      const load = () => {
        let n = 0;
        for (const s of sel) n += verts(s.C, s.l);
        return n;
      };
      st.fit = 1;
      if (load() > capV) {
        if (c.pin >= 0) {
          sel.sort((a, b) => a.dist - b.dist || a.id - b.id);
          let n = 0;
          for (const s of sel) {
            let v = verts(s.C, s.l);
            while (v && n + v > capV) {
              s.l = Math.max(0, s.l - 1);
              v = verts(s.C, s.l);
            }
            n += v;
          }
        } else {
          const at = (kk) => {
            for (const s of sel) s.l = refLevel(s.C, s.dist, f.k, c, kk);
            return load();
          };
          let a = K * 0.02,
            b = K;
          for (let it = 0; it < 10; it++) {
            const m = Math.sqrt(a * b);
            if (at(m) > capV) b = m;
            else a = m;
          }
          st.fit = a / K;
          if (at(a) > capV) for (const s of sel) s.l = 0;
        }
      }
      for (const s of sel) {
        if (s.l <= 0.001) continue;
        lvl[s.id] = s.l;
        const g = groups[s.C.s] || 'props',
          p = (st.parts[g] ||= { level: 9, levels: s.C.L + 1, source: 0, drawn: 0, errPx: 0 });
        const L = Math.ceil(s.l - 1e-3);
        p.level = Math.min(p.level, s.C.L - L);
        p.levels = Math.max(p.levels, s.C.L + 1);
        p.source += s.C.src;
        p.drawn += cost(s.C, s.l);
        p.errPx = Math.max(p.errPx, +LOD.px(s.C.err[0] * gain, s.dist, f.k).toFixed(2));
      }
      const Pl = ensure(load());
      const keep = [],
        cnt = new Int32Array(8),
        act = [],
        lcnt = new Int32Array(8),
        lact = [];
      for (const ch of f.chunks) {
        const B = byCh.get(ch.i0);
        if (!B || !ch.ni) {
          keep.push(ch);
          continue;
        }
        const cut = B.c.kind === 1 ? 4 : 0;
        let at = ch.i0;
        for (const r of B.L) {
          const l = lvl[r.id];
          if (!l) continue;
          const s0 = i0 + r.t * 3;
          if (s0 > at) keep.push({ ...ch, i0: at, ni: s0 - at });
          at = s0 + r.len * 3;
          base -= r.len;
          const L = Math.ceil(l - 1e-3);
          if (CL[r.id].leaf) {
            const C = CL[r.id];
            if (C.seen !== fr) {
              C.seen = fr;
              lact.push(C, l, L, cut);
              lcnt[cut + L]++;
            }
            continue;
          }
          act.push(r, l, L, cut, CL[r.id].L);
          for (let q = 0; q < r.len; q++) cnt[cut + Math.min(TL[r.k + q], L)]++;
        }
        const end = ch.i0 + ch.ni;
        if (end > at) keep.push({ ...ch, i0: at, ni: end - at });
      }
      const JF = new Float32Array(J.buffer),
        UU = new Uint32Array(U),
        UF = new Float32Array(U);
      let jn = 0,
        vn = 0,
        inn = 0,
        nb = 0;
      const disp = [];
      const cj = new Int32Array(8),
        cv = new Int32Array(8),
        ci = new Int32Array(8),
        lj0 = new Int32Array(8),
        lv0 = new Int32Array(8),
        li0 = new Int32Array(8),
        ldisp = [];
      let ln = 0;
      for (let cut = 0; cut < 2; cut++) {
        const start = inn;
        for (let L = 0; L < 4; L++) {
          const b = cut * 4 + L,
            n = cnt[b];
          if (!n) continue;
          cj[b] = jn;
          cv[b] = vn;
          ci[b] = inn;
          UU.set([jn, n, L, c.debug ? 1 : 0], nb * 64);
          UF[nb * 64 + 4] = gain;
          UF[nb * 64 + 5] = O.clay || ctl.clay ? 0 : shadow;
          disp.push([nb++, n * NVT[L]]);
          jn += n;
          vn += n * NVT[L];
          inn += n * NTT[L] * 3;
        }
        for (let L = 1; L < 4; L++) {
          const b = cut * 4 + L,
            n = lcnt[b];
          if (!n) continue;
          lj0[b] = ln;
          lv0[b] = vn;
          li0[b] = inn;
          UU.set([ln, n, 1 << (L - 1), c.debug ? 1 : 0], nb * 64);
          UF[nb * 64 + 4] = gain;
          ldisp.push([nb++, n * LFL[L].nv]);
          ln += n;
          vn += n * LFL[L].nv;
          inn += n * LFL[L].nt * 3;
        }
        if (inn > start) draws.push({ cut, first: start, n: inn - start });
      }
      st.drawn = base + inn / 3;
      if (!jn && !ln) return null;
      const key = `${ctl.clay},${eye[0]},${eye[1]},${eye[2]},${f.k}${refK !== f.k ? '/' + refK : ''},${c.err},${c.pin},${c.debug},${jn},${ln},${inn},${f.chunks.length},${f.cam.target}`;
      if (key !== Pl.key) {
        Pl.key = key;
        for (let a = 0; a < act.length; a += 5) {
          const r = act[a],
            l = act[a + 1],
            L = act[a + 2],
            cut = act[a + 3],
            rel = ((act[a + 4] - L) << 28) >>> 0;
          for (let q = 0; q < r.len; q++) {
            const tq = r.k + q,
              tl = Math.min(TL[tq], L),
              b = cut + tl,
              o = cj[b]++ * 4;
            J[o] = (tq | rel) >>> 0;
            J[o + 1] = cv[b];
            J[o + 2] = ci[b];
            JF[o + 3] = l;
            cv[b] += NVT[tl];
            ci[b] += NTT[tl] * 3;
          }
        }
        for (let a = 0; a < lact.length; a += 4) {
          const C = lact[a],
            L = lact[a + 2],
            b = lact[a + 3] + L,
            o = lj0[b]++ * 4;
          LJ[o] = ((C.leaf - 1) | ((3 - L) << 28)) >>> 0;
          LJ[o + 1] = lv0[b];
          LJ[o + 2] = li0[b];
          LJF[o + 3] = lact[a + 1];
          lv0[b] += LFL[L].nv;
          li0[b] += LFL[L].nt * 3;
        }
        if (jn) d.queue.writeBuffer(jb, 0, J.buffer, 0, jn * 16);
        if (ln) d.queue.writeBuffer(lj, 0, LJ.buffer, 0, ln * 16);
        d.queue.writeBuffer(ub, 0, U);
        const inl = !!e && typeof e.beginComputePass === 'function';
        const ce = inl ? e : d.createCommandEncoder(),
          p = ce.beginComputePass();
        p.setPipeline(cp);
        for (const [b, n] of disp) {
          const w = Math.ceil(n / 64),
            wx = Math.min(w, 32768);
          p.setBindGroup(0, Pl.bgs[b]);
          p.dispatchWorkgroups(wx, Math.ceil(w / wx));
        }
        if (ldisp.length) {
          p.setPipeline(lp);
          for (const [b, n] of ldisp) {
            const w = Math.ceil(n / 64),
              wx = Math.min(w, 32768);
            p.setBindGroup(0, Pl.lbs[b]);
            p.dispatchWorkgroups(wx, Math.ceil(w / wx));
          }
        }
        p.end();
        if (!inl) d.queue.submit([ce.finish()]);
      }
      if (O.log && st.logged !== key) {
        st.logged = key;
        console.log(
          'lodprops ' +
            JSON.stringify({
              drawn: st.drawn,
              dense: inn / 3,
              mb: +st.mb.toFixed(1),
              loadMs: Math.round(st.loadMs),
              k: Math.round(f.k),
              H: f.H,
              parts: st.parts,
            }),
        );
      }
      st.ms = performance.now() - t0;
      return keep;
    },
    draw(p, mode, f, pz) {
      if (!pool || !draws.length) return;
      p.setBindGroup(0, pool.g0);
      p.setIndexBuffer(pool.oi, 'uint32');
      if (mode === 'depth') {
        for (const q of draws)
          if (!q.cut) {
            p.setPipeline(pz || ctx.G.pZ);
            p.drawIndexed(q.n, 1, q.first);
          }
      } else {
        p.setBindGroup(1, ctx.g1());
        for (const q of draws) {
          p.setPipeline(q.cut ? pipe.pC : pipe.pS);
          p.drawIndexed(q.n, 1, q.first);
        }
      }
      p.setBindGroup(0, ctx.g0);
      if (ctx.ib) p.setIndexBuffer(ctx.ib, 'uint32');
    },
    dispose() {
      unhook();
      for (const b of [bSV, bTR, bHM, bSF, jb, ub, bCP, bLH, lj]) if (b) b.destroy();
      if (pool) for (const b of [pool.ov, pool.oi]) b.destroy();
      pool = null;
    },
  };
}
