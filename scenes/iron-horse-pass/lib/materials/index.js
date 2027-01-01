//
//
//
import { TABLE, PALETTE, RANGES } from './palette.js';
import { NOISE_WGSL, CORE_WGSL, withVehicleLight } from './core.js';
import { sampleWGSL, bakeTiles } from './tex.js';
import { MEASURED } from './measured.js';
export { ADAPT6, ADAPT6_FAMS } from './adapt6.js';
import { matTrainTone } from './train.js';
export { matTrainSource as matTrain, MAT_TRAIN_GROUPS } from './train.js';
export { groundCover } from './land.js';
export { LARCH_RAMP, LARCH_T, larchColor, larchTrans } from './foliage.js';
import metal from './metal.js';
import wood from './wood.js';
import cloth from './cloth.js';
import stone from './stone.js';
import land from './land.js';
import foliage from './foliage.js';

export { PALETTE, RANGES };
export const MAT_VERSION = 8;
const FAMS = [metal, wood, cloth, stone, land, foliage];
export const MAT_FAMILIES = FAMS.map((F) => F.name);
const rows = [...TABLE];
for (const F of FAMS) for (const r of F.extra || []) rows.push([r[0], r[1], F.name, ...r.slice(2)]);
const over = Object.assign({}, ...FAMS.map((F) => F.means || {}));
const DEFS = rows.map(([name, id, fam, c, r, m, t]) => ({
  name,
  id,
  fam,
  c,
  r,
  m,
  t: t || [0, 0, 0],
  ...(over[name] || {}),
}));
const N = Math.max(...DEFS.map((d) => d.id)) + 1;

export const METAL = {},
  MAT = {},
  ALBEDO = {},
  TRANSMIT = {},
  ROUGH = {},
  BAKE = {};
for (const d of DEFS) {
  MAT[d.name] = d.id;
  ALBEDO[d.name] = d.c;
  ROUGH[d.name] = d.r;
  METAL[d.name] = d.m;
  if (d.t.some((x) => x > 0)) TRANSMIT[d.name] = d.t;
  //
  BAKE[d.name] = {
    albedo: (d.bake || MEASURED[d.name] || d.c).map((x) => +(x * (1 - 0.5 * d.m)).toFixed(4)),
    ...(TRANSMIT[d.name] ? { transmit: d.t } : {}),
  };
}
ALBEDO.dryGrass = ALBEDO.grass;
ALBEDO.quartzite = ALBEDO.rock;
ALBEDO.needles = ALBEDO.spruce;

export const MAT_FAMILY = Object.fromEntries(DEFS.map((d) => [d.name, d.fam]));
const v3 = (c) => `vec3f(${c.map((x) => (+x).toFixed(4)).join(', ')})`;
const fl = (x) => (+x).toFixed(4);
const TABLE_WGSL =
  DEFS.map((d) => `const MAT_${d.name} = ${d.id}u; const MATC_${d.name} = ${v3(d.c)};`).join('\n') +
  Object.entries(PALETTE)
    .map(([k, c]) => `\nconst MATP_${k} = ${v3(c)};`)
    .join('') +
  `\nfn matDef(i: i32) -> MatDef { switch (i) {\n${DEFS.map((d) => `case ${d.id}: { return MatDef(MATC_${d.name}, ${fl(d.r)}, ${fl(d.m)}, ${v3(d.t)}); }`).join('\n')}\ndefault: { return MatDef(vec3f(0.18), 0.8, 0.0, vec3f(0.0)); } } }\n`;

const TILES = [];
for (const F of FAMS)
  for (const [k, t] of Object.entries(F.tiles || {}))
    TILES.push({ ...t, key: `${F.name}_${k}`, lib: F.genLib || '', fam: F.name });
export const MAT_TILES = TILES.map((t) => t.key);

const cache = new Map();
function assemble(fams, bind, ref, flat, veh = false) {
  const key = JSON.stringify([fams, bind && [bind.tex, bind.decl], ref, flat, veh]);
  if (cache.has(key)) return cache.get(key);
  //
  const only = fams ? new Set(fams.filter((n) => MAT[n] !== undefined && !MAT_FAMILIES.includes(n))) : new Set();
  const want = fams && [...new Set(fams.map((n) => (only.has(n) ? MAT_FAMILY[n] : n)))];
  const whole = (f) => fams.includes(f) || FAMS.some((G) => want.includes(G.name) && (G.needs || []).includes(f));
  const use = FAMS.filter((F) => !fams || want.includes(F.name) || whole(F.name));
  let direct = '';
  let code =
    `\n// ---- materials v${MAT_VERSION}\nconst MAT_REF = ${ref ? 'true' : 'false'};\n` +
    NOISE_WGSL +
    (veh ? withVehicleLight(CORE_WGSL) : CORE_WGSL) +
    TABLE_WGSL +
    sampleWGSL(TILES, bind);
  let sw = '';
  for (const F of use) {
    if (flat) {
      code +=
        `\n` +
        [...new Set(Object.values(F.entries))]
          .map((e) => `fn ${e}(id: u32, m: MatIn) -> Surf { return matBase(id, m); }`)
          .join('\n') +
        (F.flatStubs || '');
    } else
      code += `\n// family ${F.name}\n` + (typeof F.wgsl === 'function' ? F.wgsl({ tex: !!bind, ref }) : F.wgsl) + '\n';
    const by = {};
    for (const d of DEFS)
      if (d.fam === F.name && (!fams || whole(F.name) || only.has(d.name))) {
        const e = F.entries[d.name] || F.entries['*'];
        if (e) (by[e] ||= []).push(d.id + 'u');
      }
    if (Object.keys(by).length) direct = Object.keys(by).length === 1 && !sw ? Object.keys(by)[0] : 'x';
    for (const e in by) sw += `case ${by[e].join(', ')}: { return ${e}(id, m); }\n`;
  }
  //
  if (!flat)
    for (const F of use)
      if (F.carHook)
        code = code.replace('fn matCarIn(m0: MatIn, v: vec3f, k: f32) -> MatIn {', (x) => x + ' ' + F.carHook);
  code +=
    only.size && direct && direct !== 'x'
      ? `\nfn matSurface(id: u32, m: MatIn) -> Surf { return ${direct}(id, m); }\n// ---- end materials\n`
      : `\nfn matSurface(id: u32, m: MatIn) -> Surf { switch (id) {\n${sw}default: { return matBase(id, m); } } }\n// ---- end materials\n`;
  cache.set(key, code);
  return code;
}

//
export const MAT_WGSL = assemble(null, null, false, false);

const opts = (ctx) => ({
  ref: ctx?.quality === 'ref',
  flat: !!ctx?.param?.('matflat', 0),
  off: !!ctx?.param?.('matproc', 0),
  veh:
    !!ctx?.commonWGSL &&
    /fn\s+trainEnvGain\s*\(/.test(ctx.commonWGSL) &&
    /fn\s+trainRim\s*\(/.test(ctx.commonWGSL) &&
    /fn\s+trainAmb\s*\(/.test(ctx.commonWGSL),
});
const bound = (ctx) =>
  !!(
    ctx &&
    ctx.matBound &&
    ctx.materials &&
    ctx.materials.ok &&
    (!ctx.commonWGSL || /var\s+tMat\b/.test(ctx.commonWGSL))
  );

//
export function matWGSL(ctx, families) {
  const o = opts(ctx);
  const fams = families ? [].concat(families) : null;
  return assemble(fams, bound(ctx) && !o.off ? { tex: 'tMat', smp: 'sMat' } : null, o.ref, o.flat, o.veh);
}

let pending = null,
  pendingDev = null;
//
export function makeMatTextures(device, ctx) {
  if (ctx?.baking || ctx?.features?.matBinding === false) return Promise.resolve(null);
  return tiles(device);
}
function tiles(device) {
  if (pending && pendingDev === device) return pending;
  pendingDev = device;
  const t0 = performance.now();
  pending = bakeTiles(device, NOISE_WGSL, TILES)
    .then((r) => ({
      ...r,
      ok: TILES.length > 0,
      ms: performance.now() - t0,
      dispose() {
        if (pendingDev === device) pending = null;
        r.dispose();
      },
    }))
    .catch((e) => {
      console.warn('materials: tiles unavailable, using procedural path:', e.message || e);
      return bakeTiles(device, NOISE_WGSL, []).then((r) => ({ ...r, ok: false, error: String(e.message || e) }));
    });
  return pending;
}

//
//
export const matBind = (ctx, binding = 8) => bindAt(ctx, binding);
//
export const matToneOnly = matTrainTone;
async function bindAt(ctx, binding) {
  const o = opts(ctx);
  if (bound(ctx) || o.off || !ctx.device) return { layout: [], entries: [], wgsl: (f) => matWGSL(ctx, f) };
  const T = await tiles(ctx.device);
  if (!T.ok) return { layout: [], entries: [], wgsl: (f) => matWGSL(ctx, f) };
  const bind = {
    tex: 'matTexG',
    smp: 'matSmpG',
    decl: `@group(1) @binding(${binding}) var matTexG: texture_2d_array<f32>;\n@group(1) @binding(${binding + 1}) var matSmpG: sampler;`,
  };
  return {
    layout: [
      { binding, visibility: 3, texture: { viewDimension: '2d-array' } },
      { binding: binding + 1, visibility: 3, sampler: {} },
    ],
    entries: [
      { binding, resource: T.view },
      { binding: binding + 1, resource: T.sampler },
    ],
    wgsl: (f) => assemble(f ? [].concat(f) : null, bind, o.ref, o.flat, o.veh),
  };
}

//
export function groundAlbedo({ rock = 0, soil = 0, grass = 0, litter = 0, snow = 0, wet = 0 } = {}) {
  const W = [
    [BAKE.rock.albedo, rock],
    [BAKE.soil.albedo, soil],
    [BAKE.meadow.albedo, grass],
    [BAKE.litter.albedo, litter],
    [BAKE.snow.albedo, snow],
  ];
  const tot = W.reduce((a, w) => a + w[1], 0) || 1;
  return [0, 1, 2].map((i) => {
    const c = W.reduce((a, w) => a + w[0][i] * w[1], 0) / tot || ALBEDO.soil[i];
    return c + ((0.493 * c) / (1 - 0.472 * c) - c) * Math.min(1, wet) * 0.8;
  });
}
