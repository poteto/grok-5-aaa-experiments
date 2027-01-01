import { FIELD as owField } from '../../../../core/eng/open-knobs.js';
//
//
import { RANGE_LAYOUT, rangeBindEntries } from '../../range/gpu.js';
import { alpsAirWGSL } from '../air.js';
import { farBox, farGround } from '../../../../core/eng/open/range.js';
import { DATA, unpack, ownW, ownD } from './data.js';
import { banks } from './weather.js';
import { lightPipe, mipPipe, bakeLight } from './light.js';
import { cragPipes, makeCrag } from '../horn/crag.js';
import { drawWGSL, AIR_STEP, LOOK, KEYS } from './shade.js';
import { airPipe } from '../airshare.js';

const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const T = 32; //
function tileMesh(ctx) {
  const V = [],
    I = [],
    m = T + 1;
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) V.push(i, j, 0);
  for (let j = 0; j < T; j++)
    for (let i = 0; i < T; i++) {
      const k = j * m + i;
      I.push(k, k + 1, k + m + 1, k, k + m + 1, k + m);
    }
  const ring = [];
  for (let i = 0; i < T; i++) ring.push([i, 0]);
  for (let j = 0; j < T; j++) ring.push([T, j]);
  for (let i = T; i > 0; i--) ring.push([i, T]);
  for (let j = T; j > 0; j--) ring.push([0, j]);
  const b = V.length / 3;
  for (const [i, j] of ring) V.push(i, j, 1);
  for (let r = 0; r < ring.length; r++) {
    const r2 = (r + 1) % ring.length,
      a = ring[r][1] * m + ring[r][0],
      c = ring[r2][1] * m + ring[r2][0];
    I.push(a, b + r2, c, a, b + r, b + r2);
  }
  return { vb: ctx.buffer(new Float32Array(V), 32), ib: ctx.buffer(new Uint32Array(I), 16), count: I.length };
}

function sampler(G) {
  const { nx, ny, u0, v0, c, h } = G;
  return (u, v) => {
    const a = Math.min(nx - 1.001, Math.max(0, (u - u0) / c)),
      b = Math.min(ny - 1.001, Math.max(0, (v - v0) / c)),
      i = a | 0,
      j = b | 0,
      k = j * nx + i,
      s = a - i,
      t = b - j;
    return (h[k] * (1 - s) + h[k + 1] * s) * (1 - t) + (h[k + nx] * (1 - s) + h[k + nx + 1] * s) * t;
  };
}
const inside = (G, u, v, m = 0) =>
  u > G.u0 + m && v > G.v0 + m && u < G.u0 + (G.nx - 1) * G.c - m && v < G.v0 + (G.ny - 1) * G.c - m;
const cellOf = (G, u, v) => {
  const i = Math.round((u - G.u0) / G.c),
    j = Math.round((v - G.v0) / G.c);
  return i < 0 || j < 0 || i >= G.nx || j >= G.ny ? -1 : j * G.nx + i;
};

//
function prepare(G, api) {
  const { nx, ny, u0, v0, c, h, M } = G,
    N = nx * ny,
    mx = nx / 2,
    my = ny / 2;
  const own = new Uint8Array(N),
    mk = new Uint8Array(N * 8),
    wear = new Uint8Array(N);
  //
  const cs = Math.max(1, Math.round(40 / c)),
    cx = Math.ceil(nx / cs) + 1,
    cy = Math.ceil(ny / cs) + 1;
  const W = new Float32Array(cx * cy),
    S = new Float32Array(cx * cy);
  for (let j = 0; j < cy; j++)
    for (let i = 0; i < cx; i++) {
      const u = u0 + i * cs * c,
        v = v0 + j * cs * c,
        x = u,
        z = -v,
        r = Math.hypot(u, v);
      let w = ownW(u, v);
      const cl = r < 7000 ? api.claim(x, z) : 0;
      w *= 1 - cl;
      W[j * cx + i] = w;
      S[j * cx + i] = ss(100, 1600, ownD(u, v)) * (1 - cl);
    }
  const bil = (A, i, j) => {
    const x = i / cs,
      y = j / cs,
      a = x | 0,
      b = y | 0,
      s = x - a,
      t = y - b,
      k = b * cx + a;
    return (A[k] * (1 - s) + A[k + 1] * s) * (1 - t) + (A[k + cx] * (1 - s) + A[k + cx + 1] * s) * t;
  };
  const order = [M.snow, M.talus, M.flow, M.forest, M.ice, M.zone];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        o = k * 8,
        w = bil(W, i, j);
      own[k] = u8(w);
      if (w < 1) {
        const u = u0 + i * c,
          v = v0 + j * c;
        if (Math.max(Math.abs(u), Math.abs(v)) < 10200) {
          const g = api.groundAt(u, -v);
          h[k] = g + (h[k] - g) * w - (w <= 0 ? 8 : 0);
        }
      }
      const fx = Math.min(mx - 1.001, Math.max(0, (i - 0.5) / 2)),
        fy = Math.min(my - 1.001, Math.max(0, (j - 0.5) / 2)),
        a = fx | 0,
        b = fy | 0,
        s = fx - a,
        t = fy - b,
        q = b * mx + a;
      for (let m = 0; m < 6; m++) {
        const A = order[m];
        mk[o + m] =
          G.full & (1 << m)
            ? A[k]
            : (A[q] * (1 - s) + A[q + 1] * s) * (1 - t) + (A[q + mx] * (1 - s) + A[q + mx + 1] * s) * t;
      }
      mk[o + 6] = own[k];
      mk[o + 7] = u8(bil(S, i, j));
      const A = M.wear;
      wear[k] =
        G.full & 64 ? A[k] : (A[q] * (1 - s) + A[q + 1] * s) * (1 - t) + (A[q + mx] * (1 - s) + A[q + mx + 1] * s) * t;
    }
  G.own = own;
  G.mk = mk;
  G.wear = wear;
  G.at = sampler(G);
}

//
function horizon(grids, groundAt) {
  const NA = 720,
    NR = 220,
    R0 = 3000,
    DR = 130,
    E = new Float32Array(NA * NR).fill(-1),
    G0 = new Float32Array(NA).fill(-1);
  const ai = (u, v) => Math.min(NA - 1, Math.max(0, (((Math.atan2(u, v) + 1.3) / 2.6) * NA) | 0));
  //
  for (let a = 0; a < NA; a += 2) {
    const b = ((a + 1) / NA) * 2.6 - 1.3,
      s = Math.sin(b),
      c = Math.cos(b);
    let m = -1;
    for (let r = 900; r < 3000; r += 60) m = Math.max(m, (groundAt(r * s, -r * c) - 250) / r);
    G0[a] = G0[a + 1] = m;
  }
  for (const G of grids) {
    const st = Math.max(1, Math.round(40 / G.c));
    for (let j = 0; j < G.ny; j += st)
      for (let i = 0; i < G.nx; i += st) {
        const k = j * G.nx + i;
        if (!G.own[k]) continue;
        const u = G.u0 + i * G.c,
          v = G.v0 + j * G.c,
          r = Math.hypot(u, v),
          b = ((r - R0) / DR) | 0;
        if (b < 0 || b >= NR) continue;
        const q = ai(u, v) * NR + b;
        E[q] = Math.max(E[q], G.h[k] / r);
      }
  }
  for (let a = 0; a < NA; a++) for (let b = 1; b < NR; b++) E[a * NR + b] = Math.max(E[a * NR + b], E[a * NR + b - 1]);
  //
  return (u, v, hi, rad) => {
    const r = Math.hypot(u, v),
      b = Math.min(NR - 1, ((r - rad - R0) / DR) | 0);
    if (b < 1) return 2;
    const a = ai(u, v),
      sp = Math.ceil(((rad + 150) / r / 2.6) * NA);
    let lo = 1,
      lo2 = 1;
    for (let d = -sp; d <= sp; d++) {
      const q = Math.min(NA - 1, Math.max(0, a + d));
      lo = Math.min(lo, E[q * NR + b]);
    }
    if ((hi + 60) / r > lo - 0.01) return 2;
    const sp2 = sp + Math.ceil((600 / r / 2.6) * NA);
    for (let d = -sp2; d <= sp2; d++) {
      const q = Math.min(NA - 1, Math.max(0, a + d));
      lo2 = Math.min(lo2, Math.max(E[q * NR + b], G0[q]));
    }
    return (hi + 250) / r > lo2 - 0.05 ? 1 : 0;
  };
}

function tileSet(ctx, G, o, far, skip, px) {
  const { nx, ny, c, h, own } = G,
    tiles = [];
  const walk = (i0, j0, st) => {
    const span = T * st,
      u = G.u0 + (i0 + span / 2) * c,
      v = G.v0 + (j0 + span / 2) * c,
      r = Math.hypot(u, v);
    let lo = 1e9,
      hi = -1e9,
      any = false,
      all = true;
    const sm = Math.max(1, span >> 3);
    for (let j = j0; j <= j0 + span; j += sm)
      for (let i = i0; i <= i0 + span; i += sm) {
        const ii = Math.min(nx - 1, i),
          jj = Math.min(ny - 1, j),
          k = jj * nx + ii;
        lo = Math.min(lo, h[k]);
        hi = Math.max(hi, h[k]);
        if (own[k] > 0) any = true;
        if (all && !(skip && skip(G.u0 + ii * c, G.v0 + jj * c))) all = false;
      }
    if (!any || all) return;
    const seen = o.seen(u, v, hi, span * c * 0.7);
    if (!seen) return;
    //
    let want = Math.max(1, (r * px) / (2000 * c));
    if (seen < 2) want = 4;
    else if (Math.atan2(u, v) > 0.8 || Math.atan2(u, v) < -0.9) want *= 2;
    if (st > 1 && st > want) {
      const hs = span / 2;
      walk(i0, j0, st / 2);
      walk(i0 + hs, j0, st / 2);
      walk(i0 + hs, j0 + hs, st / 2);
      walk(i0, j0 + hs, st / 2);
      return;
    }
    const ua = G.u0 + i0 * c,
      ub = ua + span * c,
      va = G.v0 + j0 * c,
      vb = va + span * c;
    tiles.push(farBox({ i0, j0, st, x0: ua, x1: ub, z0: -vb, z1: -va, lo: lo - 100, hi: hi + 100, r }));
  };
  const top = far ? 2 : 4;
  for (let j = 0; j < ny - 1; j += T * top) for (let i = 0; i < nx - 1; i += T * top) walk(i, j, top);
  tiles.sort((a, b) => a.r - b.r);
  const inst = new Float32Array(Math.max(4, tiles.length * 4));
  tiles.forEach((t, i) => inst.set([t.i0, t.j0, t.st, 0], i * 4));
  return { tiles, ibuf: ctx.buffer(inst, 32) };
}

function buildGrid(ctx, G, o, far, skip) {
  const d = ctx.device,
    { nx, ny, h } = G;
  const ht = d.createTexture({ label: 'bdH', size: [nx, ny], format: 'r32float', usage: 4 | 2 });
  d.queue.writeTexture({ texture: ht }, h, { bytesPerRow: nx * 4 }, [nx, ny]);
  //
  const sets = [
    tileSet(ctx, G, o, far, skip, o.px),
    tileSet(ctx, G, o, far, skip, o.px * 1.35),
    tileSet(ctx, G, o, far, skip, o.px * o.wide),
  ];
  //
  if (owField.K?.on > 0.5) sets.push(tileSet(ctx, G, o, far, skip, o.px * 0.6));
  const entries = [
    ...o.entries,
    { binding: 4, resource: G.maps },
    { binding: 5, resource: o.samp },
    { binding: 6, resource: ht.createView() },
    { binding: 7, resource: { buffer: o.ub } },
    { binding: 9, resource: o.crag },
  ];
  if (o.pre) {
    const nxA = nx / AIR_STEP,
      nyA = ny / AIR_STEP;
    const at = d.createTexture({ label: 'bdAir', size: [nxA, nyA, 2], format: 'rgba16float', usage: 4 | 8 });
    const lv = (l) => at.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1 });
    o.jobs.push({
      at,
      nxA,
      nyA,
      x: Math.ceil(nxA / 8),
      y: Math.ceil(nyA / 8),
      bg: d.createBindGroup({
        layout: o.pre.layout,
        entries: [
          G.maps,
          ht.createView(),
          lv(0),
          lv(1),
          { buffer: ctx.buffer(new Float32Array([G.u0, G.v0, G.c, 0]), 64) },
          { buffer: o.ub },
        ].map((resource, i) => ({ binding: i < 5 ? i : 7, resource })),
      }),
    });
    entries.push({ binding: 8, resource: at.createView({ dimension: '2d-array' }) });
  }
  const bindGroup = d.createBindGroup({ layout: o.layout, entries });
  const draw = (p, view) => {
    const f = view.fovY || 0.52,
      { tiles, ibuf } = sets[f > 0.72 ? 2 : f > 0.6 ? 1 : f < 0.42 && sets[3] ? 3 : 0];
    p.setVertexBuffer(0, o.mesh.vb);
    p.setVertexBuffer(1, ibuf);
    p.setIndexBuffer(o.mesh.ib, 'uint32');
    const pl = view.planes;
    let s = -1;
    for (let i = 0; i <= tiles.length; i++) {
      let on = false;
      const t = tiles[i];
      if (t) {
        on = true;
        if (pl)
          for (const q of pl)
            if (
              q[0] * (q[0] > 0 ? t.x1 : t.x0) +
                q[1] * (q[1] > 0 ? t.hi : t.lo) +
                q[2] * (q[2] > 0 ? t.z1 : t.z0) +
                q[3] <
              0
            ) {
              on = false;
              break;
            }
      }
      if (on && s < 0) s = i;
      else if (!on && s >= 0) {
        p.drawIndexed(o.mesh.count, i - s, 0, 0, s);
        s = -1;
      }
    }
  };
  const s = o.drs[far ? 1 : 0],
    L = ctx.engine?.drawables;
  s.draw = draw;
  s.dr.bindGroup = bindGroup;
  if (o.early) {
    //
    s.dr.alps = 'bold';
    const k = L.indexOf(s.dr);
    if (k >= 0) L.splice(k, 1);
    L.push(s.dr);
    L.sort((a, b) => (a.order || 0) - (b.order || 0));
  }
  return sets.map((s) => (s.tiles.length * o.mesh.count) / 3);
}

//
function startPipes(ctx, D, air, clay, early) {
  const d = ctx.device,
    E = ctx.engine,
    prm = (k, v) => +(ctx.param?.('bd_' + k, v) ?? v);
  let pre = null;
  if (!clay && ctx.frameBGL && ctx.commonWGSL && E?.mainView?.bg && prm('pre', 1)) {
    const st = { visibility: 4, storageTexture: { access: 'write-only', format: 'rgba16float' } };
    const L = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: 4, texture: { sampleType: 'float', viewDimension: '2d-array' } },
        { binding: 1, visibility: 4, texture: { sampleType: 'unfilterable-float' } },
        { binding: 2, ...st },
        { binding: 3, ...st },
        { binding: 4, visibility: 4, buffer: {} },
        { binding: 7, visibility: 4, buffer: {} },
      ],
    });
    const pl = d.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL, L] });
    const one = airPipe(ctx, air, L, pl);
    pre = { layout: one.layout, pipe: null };
    pre.job = one.job.then(
      (p) => {
        pre.pipe = p;
      },
      (err) => {
        console.warn('bold air: ' + err);
      },
    );
  }
  const layout = d.createBindGroupLayout({
    entries: [
      ...RANGE_LAYOUT,
      { binding: 4, visibility: 2, texture: { sampleType: 'float', viewDimension: '2d-array' } },
      { binding: 5, visibility: 2, sampler: { type: 'filtering' } },
      { binding: 6, visibility: 1, texture: { sampleType: 'unfilterable-float' } },
      { binding: 7, visibility: 2, buffer: {} },
      { binding: 9, visibility: 2, texture: { sampleType: 'float', viewDimension: '2d-array' } },
      ...(pre ? [{ binding: 8, visibility: 2, texture: { sampleType: 'float', viewDimension: '2d-array' } }] : []),
    ],
  });
  const order = prm('order', 1.9);
  const drs = D.grids.map((G, i) => {
    const s = {};
    s.dr = ctx.addDrawable({
      label: i ? 'bold-far' : 'bold',
      code: drawWGSL(G, D.key, air, clay, !!i, !!pre),
      bindGroupLayout: layout,
      cullMode: 'back',
      order: order + (i ? 0.05 : 0),
      vertexBuffers: [
        { arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] },
        { arrayStride: 16, stepMode: 'instance', attributes: [{ shaderLocation: 1, offset: 0, format: 'float32x4' }] },
      ],
      draw(p, v) {
        s.draw?.(p, v);
      },
    });
    //
    if (early && !Object.getOwnPropertyDescriptor(s.dr, 'job')?.get) E.drawables.splice(E.drawables.indexOf(s.dr), 1);
    return s;
  });
  return { pre, layout, drs, early };
}

export default {
  name: 'bold',
  preload(ctx) {
    const pipe = lightPipe(ctx);
    pipe.catch(() => {});
    return ctx.loadAsset(DATA).then((b) => {
      const D = unpack(b);
      if (!D) return null;
      const key = D.extra.slice(0, 3),
        E = ctx.engine;
      D.key = key;
      D.sun = [key[0], key[1], -key[2]];
      D.pipe = pipe;
      //
      if (E?.bgl && E.drawables && !E.isolate && ctx.frameBGL)
        D.early = startPipes(ctx, D, alpsAirWGSL(ctx), !!ctx.param?.('alpclay', 0), true);
      return D;
    });
  },
  async build(ctx, land, D, api) {
    if (!D || !land.range) {
      for (const s of D?.early?.drs || []) s.dr.hidden = true;
      return {};
    }
    const d = ctx.device,
      valley = !!api.valley,
      [hero, far] = D.grids;
    const prm = (k, v) => +(ctx.param?.('bd_' + k, v) ?? v);
    prepare(hero, api);
    prepare(far, api);
    //
    for (let j = 0; j < far.ny; j++)
      for (let i = 0; i < far.nx; i++) {
        const u = far.u0 + i * far.c,
          v = far.v0 + j * far.c;
        if (inside(hero, u, v)) far.h[j * far.nx + i] = hero.at(u, v);
      }
    for (const G of D.grids) {
      G.hb = ctx.buffer(G.h, 128);
      G.mb = ctx.buffer(G.mk, 128);
      G.wb = ctx.buffer(G.wear, 128);
    }
    //
    const shared = !!ctx.hornCrag;
    const [pipe, mip, cp] = await Promise.all([D.pipe, ctx.hornMip || mipPipe(ctx), shared ? null : cragPipes(ctx)]);
    const crag = shared ? ctx.hornCrag.createView({ dimension: '2d-array' }) : makeCrag(ctx, cp, mip);
    hero.maps = bakeLight(ctx, hero, far, D.sun, pipe, mip);
    far.maps = bakeLight(ctx, far, hero, D.sun, pipe, mip);
    const seen = horizon(D.grids, farGround(api.groundAt));
    for (let j = 0; j < far.ny; j++)
      for (let i = 0; i < far.nx; i++) {
        const u = far.u0 + i * far.c,
          v = far.v0 + j * far.c;
        if (inside(hero, u, v, 80)) far.h[j * far.nx + i] -= 60;
      }
    const U = new Float32Array(Math.ceil(KEYS.length / 4) * 4),
      ub = d.createBuffer({ size: U.byteLength, usage: 64 | 8 });
    let dirty = 2,
      sig = '';
    KEYS.forEach((k, i) => {
      U[i] = prm(k, LOOK[k]);
      ctx.watch?.('bd_' + k, LOOK[k], (v) => {
        U[i] = v;
        dirty = 2;
        d.queue.writeBuffer(ub, 0, U);
      });
    });
    d.queue.writeBuffer(ub, 0, U);
    const S = D.early || startPipes(ctx, D, api.airWGSL || alpsAirWGSL(ctx), api.clay, false),
      { pre, layout } = S;
    const o = {
      ...S,
      crag,
      jobs: [],
      ub,
      seen,
      px: prm('px', ctx.param('headroom', 1) > 0 ? 4 : 5),
      wide: prm('wide', 1.6),
      entries: rangeBindEntries(d, land.range),
      mesh: tileMesh(ctx),
      samp: d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 4 }),
    };
    const ta = buildGrid(ctx, hero, o, false, null),
      tb = buildGrid(ctx, far, o, true, (u, v) => inside(hero, u, v, 150));
    const tris = ta[0] + tb[0],
      trisWide = ta[2] + tb[2];
    const pick = (u, v) => (inside(hero, u, v) ? hero : inside(far, u, v) ? far : null);
    const ownAt = (G, u, v) => {
      const k = cellOf(G, u, v);
      return k < 0 ? 0 : G.own[k] / 255;
    };
    //
    //
    const dropTree = (t) => {
      const x = t.x ?? t[0],
        z = t.z ?? t[2];
      if (z > -1000) return false;
      const u = x,
        v = -z,
        G = pick(u, v);
      if (!G) return false;
      const w = ownAt(G, u, v);
      if (w < 0.1) return false;
      if (w > 0.7) return true;
      return Math.abs(G.at(u, v) - api.groundAt(x, z)) > 6;
    };
    {
      const T = ctx.terrain;
      let inner;
      const hook = (trees) => {
        const r = inner ? inner(trees) : trees;
        if (!Array.isArray(trees) || (valley && ctx.forest?.trees !== trees)) return r;
        let w = 0;
        for (const t of trees) if (t.hero || !dropTree(t)) trees[w++] = t;
        ctx.terrain.boldDropped = trees.length - w;
        trees.length = w;
        return r;
      };
      Object.defineProperty(T, 'alpsTrees', {
        configurable: true,
        enumerable: true,
        get: () => hook,
        set: (f) => {
          inner = f;
        },
      });
    }
    const mist = prm('mist', valley ? 0.5 : 0.15);
    return {
      box: [-10300, -10300, 10300, -1000],
      heightAt(x, z) {
        const u = x,
          v = -z,
          G = pick(u, v);
        return G && ownAt(G, u, v) > 0.05 ? G.at(u, v) : null;
      },
      coverAt(x, z) {
        const u = x,
          v = -z,
          G = pick(u, v);
        if (!G) return null;
        const k = cellOf(G, u, v);
        if (k < 0 || G.own[k] < 13) return null;
        const m = G.mk,
          o = k * 8,
          snow = ss(0.47, 0.53, m[o] / 255),
          scree = (m[o + 1] / 255) * (1 - snow),
          forest = Math.max(m[o + 3] / 255, 0) * (1 - snow);
        return { forest, rock: Math.max(0, 1 - snow - scree - forest), scree, snow };
      },
      sink(x, z, cell) {
        const u = x,
          v = -z,
          G = pick(u, v);
        if (!G) return null;
        if (ownAt(G, u, v) < 0.08) return null;
        let m = 1e9;
        for (let b = -2; b <= 2; b++)
          for (let a = -2; a <= 2; a++) m = Math.min(m, G.at(u + a * cell * 0.6, v + b * cell * 0.6));
        return m - 25;
      },
      clouds: api.clay || !prm('wx', 1) ? undefined : (X, H) => banks(H),
      mist(x, z) {
        const r = Math.hypot(x, z),
          b = (Math.atan2(x, -z) * 180) / Math.PI;
        const sec = ss(-40, -30, b) * (1 - ss(55, 65, b));
        return 1 - (1 - mist) * sec * ss(3000, 4200, r) * (valley ? 1 - api.claim(x, z) : 1);
      },
      stats: { tris, trisWide, shared, px: o.px },
      lateInit: pre
        ? async () => {
            await pre.job;
            if (pre.pipe) return;
            //
            for (const j of o.jobs) {
              const n = j.nxA * j.nyA,
                a = new Uint16Array(n * 8);
              a.fill(0x3c00, 0, n * 4);
              for (let k = 0; k < n; k++) a[n * 4 + k * 4 + 3] = 0xc600;
              d.queue.writeTexture({ texture: j.at }, a, { bytesPerRow: j.nxA * 8, rowsPerImage: j.nyA }, [
                j.nxA,
                j.nyA,
                2,
              ]);
            }
          }
        : undefined,
      prepare: pre
        ? (e, fr) => {
            if (!pre.pipe) return;
            //
            const F = ctx.engine.U;
            if (F) {
              let s = F[68] + ',' + F[69] + ',' + F[70] + ',' + F[72] + ',' + F[86] + ',' + F[87];
              for (let i = 236; i < 256; i++) s += ',' + F[i];
              for (let i = 148; i < 172; i++) s += ',' + F[i];
              if (s !== sig) {
                sig = s;
                dirty = Math.max(dirty, 1);
              }
            }
            if (dirty <= 0) return;
            dirty--;
            const p = e.beginComputePass({ label: 'bold-air' });
            p.setBindGroup(0, ctx.engine.mainView.bg);
            p.setPipeline(pre.pipe);
            for (const j of o.jobs) {
              p.setBindGroup(1, j.bg);
              p.dispatchWorkgroups(j.x, j.y);
            }
            p.end();
          }
        : undefined,
    };
  },
};
