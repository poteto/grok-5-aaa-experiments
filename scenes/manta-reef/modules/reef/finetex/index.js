import { FTCFG } from './config.js';
import { ftLayout, ftLeanOf } from './shade.js';
import { gather, CW } from './colony.js';
import { createFineTex, survey, ftConfig, STATE } from './stream.js';
import { BODY } from '../grown/common-look.js';

import { limbDirections } from './growth.js';
export { ftTiers, ftTier, ftDraw } from './tiers.js';

let RAW = null,
  CELLS = null,
  SEEN = null,
  GROW = 0;

export function ftGrow(s, i, morph) {
  if (!FTCFG.on || !morph || s.c.kind !== 'branch') return;
  const p = s.pages[i];
  if (p.grown || !p.nv) return;
  p.grown = true;
  const t = performance.now();
  if (s.grow === undefined)
    s.grow = limbDirections(s.pages, s.c.c || [0, 1, 2].map((k) => (s.box[k] + s.box[k + 3]) / 2));
  s.grow?.(p);
  GROW += performance.now() - t;
  if (globalThis.finetex) globalThis.finetex.stats.growMs = Math.round(GROW);
}
export const keepRaw = (raw) => {
  if (FTCFG.on) RAW = raw;
};
export const layout = () => (FTCFG.on ? ftLayout() : []);
export const extra = (n) => (FTCFG.on ? n : 0);
export function ftSurvey(ctx, VA, bytes, LAYERS, LIKE, SKIN0) {
  if (!FTCFG.on) return;
  const t = performance.now(),
    S = survey(LAYERS, LIKE, SKIN0, BODY.grain);
  S.add(VA, bytes);
  CELLS = S.done();
  try {
    SEEN = gather(VA, bytes);
  } catch (e) {
    console.error('finetex left out:', e);
  }
  CELLS.ms = performance.now() - t;
}
export async function create(ctx, engine, d, o) {
  if (!FTCFG.on) return { entries: [], update() {}, dispose() {} };
  const cfg = ftConfig(ctx.options?.finetex ?? engine.options?.finetex);
  const cells = CELLS || new Float32Array(0),
    raw = RAW,
    seen = SEEN;
  CELLS = SEEN = null;
  if (cfg.on && raw && seen && o.data) {
    try {
      const ft = await createFineTex(engine, d, { ...o, raw, cells, cfg, seen });
      ft.stats.surveyMs = Math.round(cells.ms || 0);
      RAW = null;
      return ft;
    } catch (e) {
      console.error('finetex left out:', e);
    }
  }
  const t = d.createTexture({ size: [1, 1, 1], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING });
  const b = d.createBuffer({ size: STATE * 16, usage: GPUBufferUsage.UNIFORM });
  const c = d.createBuffer({ size: CW * 4, usage: GPUBufferUsage.STORAGE });
  const v = t.createView({ dimension: '2d-array' });
  const t3 = d.createTexture({
    dimension: '3d',
    size: [1, 1, 1],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING,
  });
  return {
    entries: [
      { binding: 4, resource: v },
      { binding: 5, resource: v },
      { binding: 6, resource: { buffer: b } },
      { binding: 7, resource: v },
      { binding: 8, resource: { buffer: c } },
      { binding: 9, resource: t3.createView() },
    ],
    reach: 0,
    update() {},
    dispose() {
      t.destroy();
      t3.destroy();
      b.destroy();
      c.destroy();
    },
  };
}

export function ftTwins(engine) {
  const V = engine.vshade;
  if (!FTCFG.on || !V?.note || V.ft) return;
  const note = V.note,
    build = engine.createPipeline;
  V.ft = true;
  let given = null;
  engine.createPipeline = function (desc) {
    const was = given;
    given = desc?.wgsl ?? null;
    try {
      return build.call(this, desc);
    } finally {
      given = was;
    }
  };
  V.note = function (pipe, desc, make) {
    let wgsl = ftLeanOf(desc.wgsl);
    if (wgsl === desc.wgsl && typeof given === 'string' && given !== desc.wgsl) wgsl = ftLeanOf(given);
    return note.call(this, pipe, { ...desc, wgsl }, make);
  };
}

export function ftNear(ft, b, e) {
  const r = ft?.reach;
  if (!(r > 0)) return false;
  const x = Math.max(b[0] - e[0], 0, e[0] - b[3]),
    y = Math.max(b[1] - e[1], 0, e[1] - b[4]),
    z = Math.max(b[2] - e[2], 0, e[2] - b[5]);
  return x * x + y * y + z * z < r * r;
}
