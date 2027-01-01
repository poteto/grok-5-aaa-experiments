import { createBuffer } from '../../../../engine/gpu.js';
import { getPool } from '../../lib/pool.js';
import { SPECIES } from '../../corals/species.js';
import { H, STRIDE } from '../../corals/site.js';
import { LAYOUT, VB } from '../../corals/mesh.js';
import { Rng, clamp } from '../../corals/util.js';
import { RS, NLAYERS, fetchRelief, LAYERS, LIKE, SKIN0 } from './relief.js';
import * as FT from '../../finetex/index.js';
import { TISSUE, SKEL } from './palette.js';
import { tissueWGSL } from './tissue.js';
import { recoverGrowth } from './growth.js';
import { TUNE_OVER } from '../../grown/look.js';
import { standColour, fromU, STAND } from './stand.js';
import { packBody, BODY_KEYS } from '../../grown/common-look.js';
import { filmAttach } from '../../../geolod/film/index.js';
export { recoverGrowth };

const WORK = new URL('./relief.worker.js', import.meta.url).href;
export const CORAL_MAT_WORKERS = [WORK];
export const CW = 32;
const lum = (c) => Math.max(1e-4, 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
const tau = (x, a) => -Math.log(clamp(x / SKEL[a], 0.03, 0.95));

export function preloadTissue() {
  const p = fetchRelief().then((raw) => {
    FT.keepRaw(raw);
    const parts = [];
    for (let l = 0; l < NLAYERS; l += 3) {
      const r = raw.slice(l * RS * RS * 2, (l + 3) * RS * RS * 2);
      parts.push(getPool().run(WORK, { raw: r, from: l }, [r.buffer], undefined, false));
    }
    return Promise.all(parts);
  });
  p.catch(() => {});
  return p;
}

const VL = {
  arrayStride: VB,
  attributes: [...LAYOUT.attributes, { shaderLocation: 6, offset: 28, format: 'unorm8x4' }],
};
function layout(device) {
  const F = GPUShaderStage.FRAGMENT;
  return device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX | F, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: F, texture: { viewDimension: '2d-array' } },
      { binding: 2, visibility: GPUShaderStage.VERTEX | F, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: GPUShaderStage.VERTEX | F, buffer: { type: 'read-only-storage' } },
      ...FT.layout(),
    ],
  });
}
const cache = new WeakMap();
export function prepareTissue(ctx, over) {
  const e = ctx.engine,
    d = ctx.device || e.device;
  let c = cache.get(d);
  if (c && !over) return c;
  const bgl = c?.bgl || layout(d);
  FT.ftTwins(e);
  c = {
    bgl,
    pipe: e.createPipeline({
      label: 'reef.corals.tissue',
      wgsl: tissueWGSL({ ...over, ...TUNE_OVER }),
      buffers: [VL],
      bindGroupLayouts: [bgl],
    }),
  };
  cache.set(d, c);
  return c;
}

export function colonyRecord(out, i, g, CD, opt = {}) {
  const F = SPECIES[g('sp')],
    T = TISSUE[F.id] || Object.values(TISSUE).find((_, k) => SPECIES[k]?.form === F.form) || TISSUE.porites;
  const rng = new Rng(g('seed') + 991),
    o = CD.length <= 24 ? 0 : i * 24;
  const { body, acc, tip, warm } = standColour(g, F, opt);
  const kl = T.lift ?? 1;
  const r = i * CW,
    wc = fromU((opt.du ?? STAND.du) + 0.66, (opt.dv ?? STAND.dv) - 0.72, lum(body));
  for (let a = 0; a < 4; a++) {
    out[r + a] = CD[o + a];
    out[r + 4 + a] = CD[o + 16 + a];
    out[r + 28 + a] = CD[o + 20 + a];
  }
  for (let a = 0; a < 3; a++) {
    out[r + 8 + a] = tau(body[a], a);
    out[r + 12 + a] = tau(acc[a] * kl, a);
    out[r + 16 + a] = tip[a];
    out[r + 20 + a] = tau(wc[a], a) * warm;
  }
  out[r + 11] = clamp(CD[o + 15], 0, 1);
  out[r + 15] = T.acc;
  out[r + 19] = T.grow * rng.range(0.8, 1.25);
  out[r + 23] = T.tipk * rng.range(0.85, 1.05);
  out[r + 24] = T.wet;
  out[r + 25] = T.fuzz;
  out[r + 26] = T.trans;
  out[r + 27] = T.relief;
}

export function colonyRecords(D, count, CD, opt = {}) {
  const out = new Float32Array(Math.max(1, count) * CW);
  for (let i = 0; i < count; i++) colonyRecord(out, i, (k) => D[i * STRIDE + H[k]], CD, opt);
  return out;
}

export async function createTissue(ctx, P, pre, data) {
  const e = ctx.engine,
    d = ctx.device || e.device;
  let parts = await pre;
  const mips = parts[0].a.length;
  const mk = (k) => {
    const t = d.createTexture({
      label: 'corals.relief',
      size: [RS, RS, NLAYERS + FT.extra(NLAYERS)],
      format: 'rgba8unorm',
      mipLevelCount: mips,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    parts.forEach((pt, j) =>
      pt[k].forEach((c, m) => {
        const s = RS >> m;
        d.queue.writeTexture(
          { texture: t, mipLevel: m, origin: [0, 0, j * 3] },
          c,
          { bytesPerRow: s * 4, rowsPerImage: s },
          [s, s, c.length / (s * s * 4)],
        );
      }),
    );
    return t;
  };
  const ta = mk('a');
  const cb = createBuffer(d, data, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, 'corals.tissue');
  const xb = createBuffer(
    d,
    data.extra || new Float32Array(Math.max(8, data.length / 4)),
    GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    'corals.look',
  );
  const knobs = packBody(data.canopy),
    kb = createBuffer(d, knobs, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, 'corals.knobs');
  const ft = await FT.create(ctx, e, d, { LAYERS, LIKE, SKIN0, parts, texA: ta, data });
  const grp = (bgl) =>
    d.createBindGroup({
      layout: bgl,
      entries: [
        { binding: 0, resource: { buffer: cb } },
        { binding: 1, resource: ta.createView({ dimension: '2d-array' }) },
        { binding: 2, resource: { buffer: xb } },
        { binding: 3, resource: { buffer: kb } },
        ...ft.entries,
      ],
    });
  const film = filmAttach(ctx, e, d);
  const set = (o) => {
    for (const k in o) {
      const i = BODY_KEYS.indexOf(k);
      if (i >= 0) knobs[i] = o[k];
    }
    d.queue.writeBuffer(kb, 0, knobs);
  };
  const means = parts.flatMap((p) => p.means);
  parts = null;
  return {
    ft,
    pipe: P.pipe,
    bg: grp(P.bgl),
    cb,
    xb,
    set,
    means,
    dispose() {
      ft.dispose();
      ta.destroy();
      film.dispose();
      cb.destroy();
      xb.destroy();
      kb.destroy();
    },
  };
}
