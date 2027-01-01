//
const buffer = (dev, data, usage, label) => {
  const b = dev.createBuffer({ label, size: Math.max(16, data.byteLength), usage, mappedAtCreation: true });
  new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  b.unmap();
  return b;
};
const storageBuffer = (dev, d, l) => buffer(dev, d, GPUBufferUsage.STORAGE, l);
const uniformBuffer = (dev, size, label) =>
  dev.createBuffer({ label, size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
const sphereVisible = (pl, c, r) => {
  for (const p of pl) if (p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] < -r) return false;
  return true;
};
import { MAT, SHAPE, CL, clamp, dot, rng } from './kit.js';
import { packTemplates, setRef } from './shapes.js';
import { worksWGSL, mouthWGSL, FLEX_MAX, STAINS } from './shader.js';
import { oneWorks } from '../../core/eng/oneworks.js';
import { swiftWorks } from './swift-works.js';
import { tex2Works } from '../../core/tex2/works.js';

export const PW = 32;
export const UHEAD = 28; //
export const LAYOUT = [
  {
    arrayStride: 64,
    attributes: [0, 1, 2, 3].map((i) => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' })),
  },
];

const b8 = (x) => Math.round(clamp(x) * 255);
const pk = (a, b, c, d) => (b8(a) | (b8(b) << 8) | (b8(c) << 16) | (b8(d) << 24)) >>> 0;
const sg = (x) => clamp(x, -1, 1) * 0.5 + 0.5;

//
const KEEP = { [CL.MID]: [0.16, 0.75], [CL.DETAIL]: [0.075, 0.7], [CL.TINY]: [0.04, 0.72] };
export const LOD_D = [26, 120];
//
const GRAIN = {
  [SHAPE.BOLT]: 2.6,
  [SHAPE.BLOCK]: 1.35,
  [SHAPE.TIE]: 1.25,
  [SHAPE.ROD]: 1.4,
  [SHAPE.NUT]: 2,
  [SHAPE.INSUL]: 2,
}; //
//
export const DETAIL_D = (0.075 * 1300 * (0.25 + 1.5 * 0.49)) / 2;

function pack(p, F, U, i, dir) {
  const o = i * PW;
  F.set(p.o, o);
  F[o + 3] = p.L;
  F.set(p.ax, o + 4);
  F[o + 7] = p.hy;
  F.set(p.ay, o + 8);
  F[o + 11] = p.hz;
  F.set(p.cut, o + 12);
  const tie = (p.track && p.mat === MAT.WOOD) || p.role === 'decktie' || p.role === 'floor';
  U[o + 16] =
    p.mat |
    (p.shape << 4) |
    (p.small || (p.mat === MAT.IRON && Math.min(p.hy, p.hz) < 0.03) ? 256 : 0) |
    (p.hang ? 512 : 0) |
    (tie ? 1024 : 0) |
    (p.cast ? 2048 : 0) |
    (p.pole ? 4096 : 0) |
    (p.track && p.mat === MAT.WOOD ? 8192 : 0) |
    (p.rubble ? 16384 : 0) |
    (p.split ? 32768 : 0) |
    (p.quiet ? 65536 : 0) |
    (p.traceOnly ? 131072 : 0) |
    (p.flex && p.mat <= MAT.IRON ? 262144 : 0) |
    (p.rough ? 524288 : 0);
  if (p.xi) U[o + 16] |= 1048576;
  if (p.ashlar) U[o + 16] |= 4194304;
  if (p.tpl && !p.xi && !p.ashlar) U[o + 16] |= 33554432;
  if (!p.xi && (p.scope === 'new' || p.of?.scope === 'new')) U[o + 16] |= 67108864;
  if (p.htie) U[o + 16] |= 8388608;
  if (p.way) U[o + 16] |= 16777216;
  if (p.vis1 !== undefined) U[o + 16] |= 2097152;
  if (p.gflag) U[o + 16] |= p.gflag << 27;
  U[o + 17] = pk(p.age, p.creo, p.wet, p.soot);
  U[o + 18] = pk(
    p.wear,
    p.rot || 0,
    (p.shape === SHAPE.BOX || p.cheap) && p.shade ? p.shade / 4 : p.taper || 0,
    p.walk || 0,
  ); //
  const seed = Math.floor(p.seed * 65535);
  //
  let warp = p.warp || (p.track && p.mat === MAT.WOOD ? 0.12 : 0);
  const r = rng(seed + 1);
  const heavy = [
    'post',
    'batter',
    'stringer',
    'chord',
    'tie',
    'cap',
    'storycap',
    'sill',
    'floor',
    'diagonal',
    'raker',
  ].includes(p.role);
  const amp = (heavy ? 0.22 : p.role === 'plank' ? 0.12 : 0.4) * warp * (p.mat === MAT.WOOD ? 1 : 0);
  let bx = r.s(amp),
    bz = r.s(amp);
  if (p.ax[1] > -0.3 && p.ax[1] < 0.3 && p.cl !== CL.FARONLY && p.shape === SHAPE.BOX) {
    bx -= p.ay[1] * amp * 0.6;
    bz -= p.az[1] * amp * 0.6;
  }
  if (p.sagBow) {
    bx = p.sagBow[0];
    bz = p.sagBow[1];
  }
  if (p.flat) bx = 0; //
  U[o + 19] = pk(
    sg(bx),
    sg(bz),
    sg(r.s(amp) * (p.shape === SHAPE.TIE ? 1.5 : 0.8)),
    sg(p.mat === MAT.WOOD ? 0.4 + 0.6 * p.wear : 0.3),
  );
  if (p.still) U[o + 19] = pk(0.5, 0.5, 0.5, 0.5);
  if (p.uv) U[o + 20] = p.uv[0] | (p.uv[1] << 16);
  U[o + 21] = (p.uv ? p.uv[2] : 0) | (seed << 16);
  const fc =
    p.face ||
    [p.ay, p.az, p.ay.map((v) => -v), p.az.map((v) => -v)].map((n) =>
      p.expo >= 0 ? p.expo : n[1] > 0.5 ? 1 : n[1] < -0.5 ? 0.15 : 0.6 + 0.3 * dot(n, dir.sun),
    );
  U[o + 22] = pk(fc[0], fc[1], fc[2], fc[3]);
  const kp = p.keep || KEEP[p.cl] || [0, 0];
  U[o + 23] = pk(kp[0] / 0.5, kp[1], p.deckPitch || 0, p.renew || p.fresh ? 1 : p.young || 0);
  if (p.split) {
    F[o + 24] = p.split[0] * p.split[2];
    F[o + 25] = p.split[1];
    F[o + 26] = p.split[3];
    F[o + 27] = 0;
  }
  if (p.flex) {
    F[o + 24] = p.s - (dot(p.ax, dir.d) * p.L) / 2;
    F[o + 25] = dot(p.ax, dir.d);
    F[o + 26] = p.flex[0];
    F[o + 27] = p.flex[1];
  }
  F[o + 28] = p.gnd ?? p.c[1] - 10;
  if (p.mat === MAT.PAINT || p.mat === MAT.CLAD) {
    F[o + 29] = p.paint || 0;
    F[o + 30] = p.roof || 0;
  } else if (p.mat === MAT.BALLAST) {
    F[o + 29] = p.lat;
    F[o + 30] = p.foul;
    F[o + 31] = p.edge;
  } else if (p.mat === MAT.STONE || p.mat === MAT.ROCK) {
    F[o + 29] = p.water ?? -1e4;
    F[o + 30] = p.tone ?? 1;
    F[o + 31] = p.below ?? -1e3;
  } else {
    F[o + 29] = p.sky ?? 0.9;
    F[o + 30] = tie ? p.off || 0 : p.patina || 0;
    F[o + 31] = p.splash || 0;
  }
  if (p.xi) {
    F[o + 29] = p.xi;
    if (tie) {
      U[o + 16] &= ~1024;
      F[o + 30] = 0.5;
    }
  }
  if (p.vis1 !== undefined) F[o + 29] = p.vis1;
  if (p.skin !== undefined) SKINS.put(p, F, U, o, SKINS.base);
}
let SKINS;

export function layout1(dev, more = []) {
  const V = GPUShaderStage.VERTEX,
    Fr = GPUShaderStage.FRAGMENT;
  return dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: V | Fr, buffer: { type: 'uniform' } },
      { binding: 1, visibility: V | Fr, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: Fr, texture: { viewDimension: '2d-array' } },
      { binding: 3, visibility: Fr, texture: {} },
      { binding: 4, visibility: Fr, sampler: {} },
      ...more,
    ],
  });
}

//
const reachOf = ([s, e]) => s * 1300 * (0.25 + 1.5 * e * e);

export function buildRenderer(ctx, W, matView, wx, dir, opt = {}) {
  const dev = ctx.device,
    ref = ctx.quality === 'ref';
  //
  const split = opt.mask === 1 && opt.lib && opt.core;
  //
  const groups = new Map();
  for (const p of W.parts) {
    const cs = p.shape === SHAPE.PEBBLE ? 8 : p.track || p.lineside ? 48 : 14;
    const ck = p.ashlar
      ? `A${Math.floor(p.s / 20)}`
      : p.tpl && p.cl !== CL.NEAR
        ? `T${Math.floor(p.s / 30)}`
        : `${cs}:${Math.floor(p.s / cs)}:${p.track || p.lineside || p.cl === CL.NEAR || p.cl === CL.FARONLY ? 'all' : Math.floor(p.c[1] / 16)}`;
    const kp = p.keep || KEEP[p.cl];
    const mode = p.cl === CL.NEAR ? 1 : p.cl === CL.FARONLY ? 2 : 0;
    const cast =
      p.shadow !== false &&
      p.cl !== CL.TINY &&
      p.cl !== CL.DETAIL &&
      !(p.mat === MAT.IRON && Math.max(p.hy, p.hz) < 0.03);
    const reach = kp && p.cl !== CL.NEAR && p.cl !== CL.FARONLY ? Math.round(reachOf(kp) / 10) * 10 : 0;
    const flat = p.shape === SHAPE.TIE && p.mat === MAT.IRON && !p.wtpl ? 1 : 0;
    const tpl = p.wtpl || (p.tpl ? p.tpl + (p.lite ? 100 : 0) : p.shape);
    const sk = W.skin?.split && p.skin !== undefined ? 1 : 0;
    const gk = `${sk}|${flat}|${tpl}|${mode}|${cast ? 1 : 0}|${reach}`;
    let g = groups.get(gk);
    if (!g)
      groups.set(
        gk,
        (g = {
          sk,
          peb: p.shape === SHAPE.PEBBLE,
          hero: !!p.tpl && !p.ashlar,
          shape: tpl,
          flat,
          grain: p.wtpl
            ? 2.5
            : p.ashlar
              ? 0.7
              : p.tpl
                ? opt.timber
                  ? 0.85
                  : 1.0
                : p.shape === SHAPE.HBOLT
                  ? 1.3
                  : GRAIN[p.shape] || 1,
          mode,
          cast,
          reach,
          chunks: new Map(),
        }),
      );
    let c = g.chunks.get(ck);
    if (!c)
      g.chunks.set(
        ck,
        (c = { key: ck, s: Math.floor(p.s / cs) * cs, list: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }),
      );
    c.list.push(p);
    const rad = p.L / 2 + Math.max(p.hy, p.hz);
    for (let a = 0; a < 3; a++) {
      c.lo[a] = Math.min(c.lo[a], p.c[a] - rad);
      c.hi[a] = Math.max(c.hi[a], p.c[a] + rad);
    }
  }
  let nx = W.parts.length + 1;
  SKINS = W.skin;
  if (SKINS) SKINS.base = nx;
  const ab = new ArrayBuffer((nx + (W.skin?.n || 0)) * PW * 4),
    F = new Float32Array(ab),
    U = new Uint32Array(ab);
  let n = 1;
  const G = [];
  for (const g of [...groups.values()].sort((a, b) => a.shape - b.shape || a.mode - b.mode)) {
    g.chunks = [...g.chunks.values()].sort((a, b) => a.s - b.s);
    for (const c of g.chunks) {
      c.first = n;
      c.count = c.list.length;
      for (const p of c.list) {
        p.gi = n;
        if (p.xi) p.still = 1;
        pack(p, F, U, n++, dir);
      }
      c.c = c.lo.map((v, a) => (v + c.hi[a]) / 2);
      c.r = Math.hypot(c.hi[0] - c.lo[0], c.hi[1] - c.lo[1], c.hi[2] - c.lo[2]) / 2;
      c.list = null;
    }
    G.push(g);
  }
  //
  const shared = new Map();
  for (const g of G)
    for (const c of g.chunks) {
      let q = shared.get(c.key);
      if (!q) shared.set(c.key, (q = { lo: [...c.lo], hi: [...c.hi] }));
      for (let a = 0; a < 3; a++) {
        q.lo[a] = Math.min(q.lo[a], c.lo[a]);
        q.hi[a] = Math.max(q.hi[a], c.hi[a]);
      }
      c.q = q;
    }
  for (const q of shared.values()) q.c = q.lo.map((v, a) => (v + q.hi[a]) / 2);
  const pbuf = storageBuffer(dev, F, 'works.parts');
  //
  setRef(ref);
  const T = packTemplates();
  //
  for (const m of W.meshes.values()) {
    const keep = [],
      cut = [],
      rail = [];
    for (let k = 0; k < m.i.length; k += 3) {
      const a = m.i[k] * 16,
        b = m.i[k + 1] * 16,
        c = m.i[k + 2] * 16;
      if (split && m.v[a + 8] === MAT.RAIL) {
        rail.push(m.i[k], m.i[k + 1], m.i[k + 2]);
        continue;
      }
      if (m.v[a + 8] === MAT.BALLAST && Math.min(m.v[a + 11], m.v[b + 11], m.v[c + 11]) > 0.93) continue;
      ((m.v[a + 8] === MAT.BALLAST && Math.max(m.v[a + 11], m.v[b + 11], m.v[c + 11]) > 0.02) ||
      m.v[a + 8] === MAT.MOUTH
        ? cut
        : keep
      ).push(m.i[k], m.i[k + 1], m.i[k + 2]);
    }
    m.draw = keep;
    m.cutI = cut.length ? cut : null;
    m.railI = rail.length ? rail : null;
  }
  const byKey = new Map();
  let nv = T.v.length / 16,
    ni = T.i.length;
  for (const m of W.meshes.values()) {
    if (!m.i.length) continue;
    if (!byKey.has(m.key)) byKey.set(m.key, { lods: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], key: m.key });
    byKey.get(m.key).lods[m.lod] = m;
    nv += m.n;
    ni += m.i.length;
  }
  const VB = new Float32Array(nv * 16),
    IB = new Uint32Array(ni);
  VB.set(T.v);
  IB.set(T.i);
  let ov = T.v.length / 16,
    oi = T.i.length;
  const MC = [...byKey.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
  for (let l = 0; l < 3; l++)
    for (const ch of MC) {
      const m = ch.lods[l];
      if (!m) continue;
      VB.set(m.v, ov * 16);
      for (let k = 0; k < m.n; k++)
        for (let a = 0; a < 3; a++) {
          const v = m.v[k * 16 + a];
          if (v < ch.lo[a]) ch.lo[a] = v;
          if (v > ch.hi[a]) ch.hi[a] = v;
        }
      for (let k = 0; k < m.draw.length; k++) IB[oi + k] = m.draw[k] + ov;
      ch.lods[l] = { first: oi, count: m.draw.length, shadow: m.shadow, m, ov };
      ov += m.n;
      oi += m.draw.length;
    }
  for (let l = 0; l < 3; l++)
    for (const ch of MC) {
      const r = ch.lods[l];
      if (r?.m.cutI) {
        for (let k = 0; k < r.m.cutI.length; k++) IB[oi + k] = r.m.cutI[k] + r.ov;
        r.cfirst = oi;
        r.ccount = r.m.cutI.length;
        oi += r.ccount;
      }
    }
  for (let l = 0; l < 3; l++)
    for (const ch of MC) {
      const r = ch.lods[l];
      if (r?.m.railI) {
        for (let k = 0; k < r.m.railI.length; k++) IB[oi + k] = r.m.railI[k] + r.ov;
        r.rfirst = oi;
        r.rcount = r.m.railI.length;
        oi += r.rcount;
      }
      if (r) r.m = null;
    }
  for (const ch of MC) {
    ch.c = ch.lo.map((v, a) => (v + ch.hi[a]) / 2);
    ch.r = Math.hypot(...ch.hi.map((v, a) => v - ch.lo[a])) / 2;
    const avail = [0, 1, 2].filter((l) => ch.lods[l]);
    ch.pick = [0, 1, 2].map((l) => ch.lods[avail.reduce((b, a) => (Math.abs(a - l) < Math.abs(b - l) ? a : b))]);
    ch.mesh = ch.key === 'bridge' ? [200, 400] : ch.key[0] === 't' ? [30, 160] : [50, 200];
  }
  const vb = buffer(dev, VB, GPUBufferUsage.VERTEX, 'works.vb'),
    ib = buffer(dev, IB, GPUBufferUsage.INDEX, 'works.ib');
  const ubuf = new Float32Array(UHEAD + FLEX_MAX * 8 + STAINS * 8 + 24 + 96 + 16),
    ubo = uniformBuffer(dev, ubuf.byteLength, 'works.u');
  const atex = dev.createTexture({
    size: [1024, wx.h],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  dev.queue.writeTexture({ texture: atex }, wx.atlas, { bytesPerRow: 4096 }, [1024, wx.h]);
  ubuf[9] = 1024;
  ubuf[10] = wx.h;
  (W.mouths || []).forEach((q, i) => ubuf.set(q, UHEAD + FLEX_MAX * 8 + STAINS * 8 + 24 + i * 12));
  (W.gloom || [])
    .slice(0, 3)
    .forEach((g, i) =>
      ubuf.set([...g.o, g.hw, g.in[0], g.in[2], g.len, g.spring], UHEAD + FLEX_MAX * 8 + STAINS * 8 + i * 8),
    );
  (W.stains || [])
    .slice()
    .sort((a, b) => (a.far || 0) - (b.far || 0))
    .slice(0, STAINS)
    .forEach((q, i) => ubuf.set([...q.p, q.w, q.rust ? 1 : 0, q.len, q.k ?? 1, 0], UHEAD + FLEX_MAX * 8 + i * 8));
  if (W.cage) ubuf.set(W.cage, ubuf.length - 16);
  dev.queue.writeBuffer(ubo, (ubuf.length - 16) * 4, ubuf, ubuf.length - 16, 16); //
  const av = atex.createView(),
    smp = dev.createSampler({
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      maxAnisotropy: 8,
    });
  const TX = tex2Works({ ctx, dev, W, F, U, PW, wx, matView, atlasView: av, partsBuf: pbuf, smp, opt }),
    bgl = layout1(dev, TX.layout);
  const bg = dev.createBindGroup({
    layout: bgl,
    entries: [
      { binding: 0, resource: { buffer: ubo } },
      { binding: 1, resource: { buffer: pbuf } },
      { binding: 2, resource: matView },
      { binding: 3, resource: av },
      { binding: 4, resource: smp },
      ...TX.entries,
    ],
  });
  const stats = { tris: 0, draws: 0, stris: 0 };
  //
  const bed = W.frame?.great ? G.filter((g) => g.peb) : [],
    bedC = bed.flatMap((g) => g.chunks),
    bedI = 20;
  const bedFade = (cam, k) => {
    let m = 1e9;
    for (const c of bedC) m = Math.min(m, Math.hypot(c.c[0] - cam[0], c.c[1] - cam[1], c.c[2] - cam[2]));
    return clamp((m * k - 32) / 12);
  };
  function list(view, frng = false) {
    const out = []; //
    const sh = view.kind !== 'main';
    const cam = sh ? null : view.camPos,
      k = sh ? 1 : ref ? 0 : (1300 / (view.pxScale || 1300)) * (opt.lod || 1);
    const dist = (c) => {
      //
      let d = 0;
      for (let a = 0; a < 3; a++) {
        const e = Math.max(c.lo[a] - cam[a], 0, cam[a] - c.hi[a]);
        d += e * e;
      }
      return Math.sqrt(d) * k;
    };
    const dcs = new Map();
    const dcOf = (c) => {
      let v = dcs.get(c.q);
      if (v === undefined) {
        const q = c.q.c;
        v = Math.hypot(q[0] - cam[0], q[1] - cam[1], q[2] - cam[2]) * k * 0.5 + dist(c.q) * 0.5;
        dcs.set(c.q, v);
      }
      return v;
    };
    const lodOf = (c, g) => {
      if (sh) return view.level > 0 ? 2 : 1;
      if (ref) return 0;
      const dc = dcOf(c) * g.grain;
      return dc < LOD_D[0] ? 0 : dc < LOD_D[1] ? 1 : 2;
    };
    let run = null;
    const flush = () => {
      if (run) {
        out.push(run);
        run = null;
      }
    };
    const emit = (count, inst, first, base, fi) => {
      if (run && inst === 1 && run[1] === 1 && fi === 0 && run[4] === 0 && run[2] + run[0] === first) {
        run[0] += count;
        return;
      }
      if (run && fi > 0 && run[4] > 0 && run[2] === first && run[3] === base && run[4] + run[1] === fi) {
        run[1] += inst;
        return;
      }
      flush();
      run = [count, inst, first, base, fi];
    };
    const vis = (c) => !view.planes || sphereVisible(view.planes, c.c, c.r);
    if (frng !== 4)
      for (let l = 0; l < 3; l++) {
        for (const ch of MC) {
          if (!vis(ch)) continue;
          let li;
          if (sh) li = view.level === 0 || ch.key[0] === 't' ? 1 : 2;
          else {
            const d = dist(ch);
            li = d < ch.mesh[0] ? 0 : d < ch.mesh[1] ? 1 : 2;
          }
          if (li !== l) continue;
          const m = ch.pick[l];
          if (sh && !m.shadow) continue;
          if (frng === 3) {
            if (m.rcount) emit(m.rcount, 1, m.rfirst, 0, 0);
          } else if (frng) {
            if (m.ccount && (frng === 2) === (ch.key[0] === 'm')) emit(m.ccount, 1, m.cfirst, 0, 0);
          } else if (m.count) emit(m.count, 1, m.first, 0, 0);
        }
        flush();
      }
    if (frng && frng !== 4) return out;
    let bf = 0;
    if (bedC.length && !sh && !ref) {
      bf = bedFade(cam, k);
      if (bf !== ubuf[bedI]) {
        ubuf[bedI] = bf;
        dev.queue.writeBuffer(ubo, bedI * 4, ubuf, bedI, 1);
      }
    }
    for (const g of G) {
      if (sh && (!g.cast || (g.reach && view.level > 0))) continue;
      if (g.peb && bf >= 1) continue;
      if (!sh && g.sk !== (frng === 4 ? 1 : 0)) continue;
      for (const c of g.chunks) {
        if (g.reach && !sh && !ref && dist(c) > g.reach + 10) continue;
        if (!vis(c)) continue;
        let l = lodOf(c, g);
        //
        //
        let plain = false;
        if (g.hero && !sh && !ref && W.heroAt) {
          const d = Math.hypot(W.heroAt[0] - cam[0], W.heroAt[1] - cam[1], W.heroAt[2] - cam[2]) * k;
          if (d < 36) l = 0;
          else plain = true;
        }
        if (g.mode) {
          const sw = sh ? 2 : ref ? 0 : dcOf(c) < LOD_D[1] ? 0 : 2;
          if ((g.mode === 1 && sw === 2) || (g.mode === 2 && sw < 2)) continue;
        }
        const t = T.ranges[plain ? SHAPE.BOX : g.shape][sh || (g.flat && !ref) ? 2 : l];
        emit(t.count, c.count, t.first, t.base, c.first);
      }
      flush();
    }
    return out;
  }
  const SW = oneWorks(
    ctx,
    W,
    G,
    F,
    U,
    PW,
    opt,
    split,
    (o) => worksWGSL({ ref, A: opt.A, ...o }),
    (w, g) => swiftWorks(ctx, w, g, F, U, PW),
  );
  //
  const dr = SW.add({
    label: 'works.main',
    code: worksWGSL(split ? { ref, A: opt.A, lib: opt.core } : { ref, A: opt.A, lib: opt.lib, mask: opt.mask }),
    vertexBuffers: LAYOUT,
    bindGroupLayout: bgl,
    bindGroup: bg,
    cullMode: 'back',
    order: -2,
    castsStaticShadow: true,
    shadowCull: 'none',
    draw(pass, view) {
      const L = list(view);
      if (view.kind === 'main') {
        stats.tris = L.reduce((a, d) => a + (d[0] / 3) * d[1], 0);
        stats.draws = L.length;
      }
      pass.setVertexBuffer(0, vb);
      pass.setIndexBuffer(ib, 'uint32');
      for (const d of L) pass.drawIndexed(d[0], d[1], d[2], d[3], d[4]);
    },
  });
  if (split)
    SW.add({
      label: 'works.rail',
      code: worksWGSL({ ref, A: opt.A, lib: opt.lib, mask: 1, only: 'rail' }),
      vertexBuffers: LAYOUT,
      bindGroupLayout: bgl,
      bindGroup: bg,
      cullMode: 'back',
      order: -2,
      castsStaticShadow: true,
      shadowCull: 'none',
      draw(pass, view) {
        const L = list(view, 3);
        if (!L.length) return;
        pass.setVertexBuffer(0, vb);
        pass.setIndexBuffer(ib, 'uint32');
        for (const d of L) pass.drawIndexed(d[0], d[1], d[2], d[3], d[4]);
      },
    });
  if (W.skin?.split)
    SW.add({
      label: 'works.skin',
      code: worksWGSL({ ref, A: opt.A, lib: opt.core || opt.lib, only: 'skin' }),
      vertexBuffers: LAYOUT,
      bindGroupLayout: bgl,
      bindGroup: bg,
      cullMode: 'back',
      order: -2,
      draw(pass, view) {
        if (view.kind !== 'main') return;
        const L = list(view, 4);
        if (!L.length) return;
        pass.setVertexBuffer(0, vb);
        pass.setIndexBuffer(ib, 'uint32');
        for (const d of L) pass.drawIndexed(d[0], d[1], d[2], d[3], d[4]);
      },
    });
  SW.add({
    label: 'works.fringe',
    code: worksWGSL({ ref, A: opt.A, lib: opt.core || opt.lib, cut: true }),
    vertexBuffers: LAYOUT,
    bindGroupLayout: bgl,
    bindGroup: bg,
    cullMode: 'back',
    order: 5,
    draw(pass, view) {
      if (view.kind !== 'main') return;
      const L = list(view, true);
      if (!L.length) return;
      pass.setVertexBuffer(0, vb);
      pass.setIndexBuffer(ib, 'uint32');
      for (const d of L) pass.drawIndexed(d[0], d[1], d[2], d[3], d[4]);
    },
  });
  if (W.mouths?.length)
    SW.add({
      label: 'works.mouth',
      code: mouthWGSL({ ref, A: opt.A, lib: opt.core || opt.lib }),
      vertexBuffers: LAYOUT,
      bindGroupLayout: bgl,
      bindGroup: bg,
      cullMode: 'back',
      order: 4,
      draw(pass, view) {
        if (view.kind !== 'main') return;
        const L = list(view, 2);
        if (!L.length) return;
        pass.setVertexBuffer(0, vb);
        pass.setIndexBuffer(ib, 'uint32');
        for (const d of L) pass.drawIndexed(d[0], d[1], d[2], d[3], d[4]);
      },
    });
  return {
    tx: TX,
    res: [
      { binding: 0, resource: { buffer: ubo } },
      { binding: 1, resource: { buffer: pbuf } },
      { binding: 2, resource: matView },
      { binding: 3, resource: av },
      { binding: 4, resource: smp },
    ],
    dr: SW.done(dr),
    ubuf,
    ubo,
    bg,
    stats,
    verts: nv,
    dispose() {
      TX.dispose();
      [pbuf, vb, ib, ubo].forEach((b) => b.destroy());
      atex.destroy();
    },
  };
}
