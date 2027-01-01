import { lodOf } from '../lod/core.js';
import * as K from '../lod/build.js';
import { shader, vertexBuffer, indexBuffer, uniformBuffer, generateMips } from '../../engine/gpu.js';
import { OPAQUE_TARGETS, DEPTH_STATE } from '../../engine/renderer.js';
import { rockBody, rockLate, CLAY_WGSL } from './rockshade.js';
import { load } from './rock-baked.js';
import { rockLate as fgLate, rockMesh as fgMesh } from '../fargi/index.js';
import { hornForm, fetchForm, beforeLayouts } from '../rhorn/index.js';

export const ROCK = {
  k: 1,
  geo: 1,
  sun: 1.9,
  sky: 1.4,
  self: 0.75,
  cover: 1,
  tone: 0.4,
  old: 0.2,
  firm: 0.65,
  catch: 0.12,
  lift: 1.15,
  gain: 1,
  sunGain: 1.3,
  skyGain: 1.05,
  mip: -0.3,
  err: 0.7,
  side: 1,
  clay: 0.45,
  deep: 0.25,
  rise: 0.55,
  broad: 0.7,
  rockSun: 1.25,
  warm: 1.3,
  plain: 0,
  calm: 0.85,
  snowy: 0.3,
  ribs: 1.3,
  crisp: 0.85,
};

let pending = null,
  pendingWebp = null;
const fetchBlob = () => (pending ||= load());
const fetchWebp = () => (pendingWebp ||= Promise.all(['rock-map-a.webp', 'rock-map-b.webp'].map(loadWebpMap)));
export function early(ctx) {
  if (lodOf(ctx).loaded) {
    fetchBlob().catch(() => {});
    fetchWebp().catch(() => {});
    fetchForm().catch(() => {});
    beforeLayouts(ctx.renderer?.device);
  }
}

function unplane(b, nx, ny) {
  const n = nx * ny,
    o = new Uint8Array(n * 4);
  for (let c = 0; c < 4; c++)
    for (let j = 0, k = 0, s = c * n; j < ny; j++) {
      let p = 0;
      for (let i = 0; i < nx; i++, k++) {
        p = (p + b[s + k]) & 255;
        o[k * 4 + c] = p;
      }
    }
  return o;
}
function tex(dev, nx, ny, data) {
  const t = dev.createTexture({
    size: [nx, ny],
    format: 'rgba8unorm',
    mipLevelCount: Math.floor(Math.log2(Math.max(nx, ny))) + 1,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    label: 'rockMap',
  });
  dev.queue.writeTexture({ texture: t }, data, { bytesPerRow: nx * 4 }, [nx, ny]);
  generateMips(dev, t);
  return t;
}
function texBmp(dev, bmp) {
  const nx = bmp.width,
    ny = bmp.height;
  const t = dev.createTexture({
    size: [nx, ny],
    format: 'rgba8unorm',
    mipLevelCount: Math.floor(Math.log2(Math.max(nx, ny))) + 1,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    label: 'rockMap',
  });
  dev.queue.copyExternalImageToTexture({ source: bmp }, { texture: t }, [nx, ny]);
  bmp.close?.();
  generateMips(dev, t);
  return t;
}
async function loadWebpMap(name) {
  const r = await fetch(new URL('./' + name, import.meta.url));
  if (!r.ok) throw new Error('missing ' + name);
  return createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}

export async function create(ctx) {
  const L = lodOf(ctx),
    r = ctx.renderer,
    dev = r.device,
    G = ctx.film?.ground,
    M = G?.farMesh;
  if (!L.loaded || !M) return null;
  const t0 = performance.now();
  const all = await fetchBlob();
  pending = null;
  const regs = Array.from({ length: all.list.n }, (_, n) => ({ rock: all['rock' + n], A: all['maps' + n] }));
  const preW = pendingWebp;
  pendingWebp = null;
  const webpMaps = await Promise.all(
    regs.map(({ A }, q) => (A.webp ? (q === 0 && preW ? preW : Promise.all(A.webp.map(loadWebpMap))) : null)),
  );
  const gone = new Set();
  for (const g of regs) for (const c of g.A.cells) gone.add(c);
  const rest = new Uint32Array(M.idx.length),
    span = new Map();
  let n = 0;
  for (const c of M.chunks) {
    const s0 = n;
    for (let i = c.s0; i < c.s0 + c.cnt; i += 6) {
      let m = M.idx[i];
      for (let e = 1; e < 6; e++) if (M.idx[i + e] < m) m = M.idx[i + e];
      if (gone.has(m)) continue;
      for (let e = 0; e < 6; e++) rest[n++] = M.idx[i + e];
    }
    span.set(c, [s0, n - s0]);
  }
  const restIB = indexBuffer(dev, rest.subarray(0, Math.max(n, 3)), 'rockRestIB');
  const HF = await hornForm(ctx, dev);
  const lay = HF.layout(() =>
    dev.createBindGroupLayout({
      entries: [
        ...M.layE,
        { binding: 6, visibility: 3, buffer: {} },
        { binding: 7, visibility: 2, texture: {} },
        { binding: 8, visibility: 2, texture: {} },
      ],
    }),
  );
  const body = rockBody(M.body, M.head.includes('fn flWideWarm(') && M.head.includes('fn flAlpW('));
  if (body.miss.length) {
    console.warn('[rock] land shader changed: ' + body.miss[0]);
    return null;
  }
  const layout = r.pipelineLayout([lay]);
  const vnew = [
    {
      arrayStride: 20,
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 1, offset: 12, format: 'unorm8x4' },
        { shaderLocation: 2, offset: 16, format: 'float32' },
      ],
    },
  ];
  const vold = [{ arrayStride: M.ST * 4, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }];
  const mk = (label, module, vs, fs, buffers) =>
    dev.createRenderPipeline({
      label,
      layout,
      vertex: { module, entryPoint: vs, buffers },
      fragment: { module, entryPoint: fs, targets: OPAQUE_TARGETS },
      depthStencil: DEPTH_STATE,
      primitive: { cullMode: 'none' },
    });
  body.code = HF.body(body.code);
  HF.arm(r);
  const late = r.keyLate;
  let mod;
  if (late)
    r.keyLate = (c, label) => {
      const o = late(c, label);
      return label === 'rockDense' ? fgLate(rockLate(o)) : o;
    };
  try {
    mod = shader(dev, M.head + body.code, 'rockDense');
  } finally {
    if (late) r.keyLate = late;
  }
  HF.disarm(r);
  const pipe = mk('rockDense', mod, 'vs', 'fs', vnew);
  let clay = null,
    plain = null;
  const plainPipe = () =>
    (plain ||= mk(
      'rockPlain',
      shader(dev, M.head + rockBody(M.body, false, true).code, 'rockPlain'),
      'vs',
      'fs',
      vnew,
    ));
  const clayPipes = () => {
    if (!clay) {
      const m = shader(dev, M.head + L.wgsl + CLAY_WGSL, 'rockClay');
      clay = [mk('rockClayOld', m, 'vsOld', 'fsClay', vold), mk('rockClay', m, 'vsNew', 'fsClay', vnew)];
    }
    return clay;
  };
  const P = ((ctx.world.tunables ||= {}).rockface = { ...ROCK, ...(ctx.options.rockface || {}) });
  let source = 0,
    base = 0,
    mb = 0;
  const R = regs.map(({ rock, A }, q) => {
    const { ch } = A,
      { h } = rock,
      vbA = rock.bufs[0];
    const vb = vertexBuffer(dev, new Float32Array(vbA), 'rockVB');
    fgMesh(vbA);
    const wm = webpMaps[q];
    const tA = wm ? texBmp(dev, wm[0]) : tex(dev, ch.nx, ch.ny, unplane(A.A, ch.nx, ch.ny));
    const tB = wm ? texBmp(dev, wm[1]) : tex(dev, ch.nx, ch.ny, unplane(A.B, ch.nx, ch.ny));
    const ub = uniformBuffer(dev, 192, 'rockU'),
      U = new Float32Array(48);
    U.set([...ch.o, 1 / ch.cell, ...ch.A, 1 / ch.nx, ...ch.B, 1 / ch.ny, ...ch.C, 1]);
    U.set(A.cv, 32);
    const bg = dev.createBindGroup({
      layout: lay,
      entries: [
        ...M.bgE,
        { binding: 6, resource: { buffer: ub } },
        { binding: 7, resource: tA.createView() },
        { binding: 8, resource: tB.createView() },
        ...HF.bg,
      ],
    });
    source += h.sourceTriangles;
    base += A.base;
    mb += (vbA.byteLength + h.indices.byteLength * 2 + ch.nx * ch.ny * 8 * 1.33) / 1048576;
    return { h, vb, ub, U, bg, gain: A.gain ?? 1, cut: L.cut(h, { label: 'rockCut' + q, cap: h.sourceTriangles }) };
  });
  L.part('rock', {
    cost: (v) => R.reduce((s, g) => s + K.select(g.h, { ...v, threshold: v.threshold * P.err }).triangles, 0),
  });
  L.report('rock', { source, base, buildMs: Math.round(performance.now() - t0), mb: +mb.toFixed(1) });
  let on = false,
    mode = 0,
    dead = false;
  const draw = (p, vis) => {
    if (dead || (!on && !mode)) return false;
    try {
      p.setPipeline(mode ? clayPipes()[0] : M.pipe);
      p.setBindGroup(1, r.emptyBG);
      p.setBindGroup(2, mode ? R[0].bg : M.bg);
      p.setVertexBuffer(0, M.vb);
      if (on) {
        p.setIndexBuffer(restIB, 'uint32');
        for (const c of vis) {
          const s = span.get(c);
          if (s[1]) p.drawIndexed(s[1], 1, s[0]);
        }
      } else {
        p.setIndexBuffer(M.ib, 'uint32');
        for (const c of vis) p.drawIndexed(c.cnt, 1, c.s0);
      }
      if (on) {
        p.setPipeline(mode ? clayPipes()[1] : P.plain > 0 ? plainPipe() : pipe);
        for (const g of R) {
          if (!g.cut.n) continue;
          p.setBindGroup(2, g.bg);
          p.setVertexBuffer(0, g.vb);
          g.cut.draw(p);
        }
      }
      return true;
    } catch (e) {
      dead = true;
      console.error('[rock] ' + (e?.stack || e));
      return false;
    }
  };
  const update = (f) => {
    const s = performance.now();
    on = L.on('rock') && P.k > 0;
    mode = L.mode();
    HF.write();
    if (on || mode)
      for (const g of R) {
        const { U } = g,
          k = g === R[0] ? 1 : P.side * g.gain;
        U[15] = P.geo * Math.min(P.k, 1.5);
        U.set(
          [
            P.k * k,
            P.sun,
            P.sky,
            P.self * (L.params.self ?? 1),
            P.cover,
            P.tone,
            P.old,
            P.firm,
            mode,
            P.catch,
            P.lift,
            P.gain,
            P.clay,
            P.sunGain,
            P.skyGain,
            P.mip,
          ],
          16,
        );
        U.set([P.deep, P.rise, P.broad, P.rockSun, P.warm, P.calm, P.snowy, P.ribs, P.crisp], 36);
        dev.queue.writeBuffer(g.ub, 0, U);
      }
    if (on) {
      const v = L.view(f, 'rock');
      if (v.threshold > 0) v.threshold *= P.err;
      let drawn = 0,
        clusters = 0,
        draws = 0;
      for (const { cut } of R) {
        cut.update(v, { debug: mode === 1 });
        drawn += cut.tris;
        clusters += cut.clusters;
        draws += cut.runs ? cut.runs.length : cut.n ? 1 : 0;
      }
      L.report('rock', {
        drawn,
        clusters,
        draws,
        thr: +v.threshold.toFixed(2),
        ms: +(performance.now() - s).toFixed(3),
      });
    } else L.report('rock', { drawn: 0, clusters: 0, draws: 0, ms: 0 });
  };
  G.dense = {
    draw,
    update: (f) => {
      if (dead) return;
      try {
        update(f);
      } catch (e) {
        dead = true;
        console.error('[rock] ' + (e?.stack || e));
      }
    },
  };
  return { order: 501, staticShadow: true, stats: L.stats.parts.rock };
}
