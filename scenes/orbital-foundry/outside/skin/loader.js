import * as __L1 from '../../lib/l1snap.js';
import { guardCheck, guardHelper, helperDown } from '../../lib/loadguard.js';

import * as REG from './modules.js';
import { skinCode, envOf, freshOf } from './shader.js';
import { more as x13hmSteel } from './x13hm-steel.js';
import { ownPart, Buf, assemble, K, user } from './mesh.js';
import { lodSettings, denseOn, carry, lodLive, sightOf, tourCtx, wideComesClose } from './lod.js';
export const DENSE = ['dense-tiles', 'dense-steel'];
export const NAMES = ['steel', 'tiles', 'features', 'weathering', ...DENSE, 'mirror'];
const NONE = async () => ({ legacy: true, wgsl: '' });
const FALLBACK = {
  steel: () => import('./fallback/steel/index.js'),
  tiles: () => import('./fallback/tiles/index.js'),
  features: () => import('./fallback/features/index.js'),
  weathering: () => import('./fallback/weathering/index.js'),
  mirror: () => import('./fallback/mirror/index.js'),
  'dense-tiles': NONE,
  'dense-steel': NONE,
};
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const fn = (v) => typeof v === 'function';
const list = (v) =>
  v == null
    ? []
    : Array.isArray(v)
      ? v
      : String(v)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
const norm = (m) =>
  isObj(m?.default) ? { ...m, ...m.default } : fn(m?.default) ? { ...m, build: m.build || m.default } : m;
const STATE = (globalThis.__skinMods = { mods: {}, errors: [], wear: 1, alt: null });
export function fail(name, where, e) {
  const msg = `skin/${name} ${where}: ${where === 'wgsl' ? e?.message || e : e?.stack || e}`;
  if (STATE.errors.includes(msg) && !globalThis.__cfg?.outside?.strict) return;
  console.error(msg);
  STATE.errors.push(msg);
  globalThis.__outside?.errors?.push(msg);
  if (globalThis.__cfg?.outside?.strict && globalThis.__cfg?.skinStrict !== false && !globalThis.__cfg?.skin?.lenient)
    throw e instanceof Error ? e : new Error(msg);
}

const GONE = ['worn', 'crisp'];
const ALTS = {
  duller: { cfg: {} },
  ...Object.fromEntries(Object.entries(REG.ALTS || {}).filter(([k]) => !GONE.includes(k))),
};
const altName = (a) => (typeof a === 'string' ? a.replace(/^alt[-_]/, '') : '');
let SET = {};
try {
  SET = (await import('../host/registry.js')).SETTINGS || {};
} catch {}
/*                                                                                      */
export function resolve(cfg, ctx = {}) {
  const G = globalThis.__cfg || {},
    c = isObj(ctx.cfg) ? ctx.cfg : {};
  const asked = [
    ...list(G.alt),
    ...list(G.outside?.alt),
    ...list(c.alt),
    ...list(cfg.alt),
    ...list(G.skinAlt),
    ...list(SET.alt),
    ...list(SET.skin?.alt),
    ...list(SET.parts?.skin?.alt),
  ].map(altName);
  if ([G.duller, c.duller, cfg.duller, SET.duller].some((v) => v === true || v === 1)) asked.push('duller');
  const alts = [...new Set(asked)]
    .filter((a) => Object.hasOwn(ALTS, a))
    .sort((a, b) => (b === 'duller') - (a === 'duller'));
  const duller = alts.includes('duller');
  const all = { ...(REG.DEFAULTS || {}) },
    pick = {};
  for (const a of alts) {
    Object.assign(all, ALTS[a].cfg || {});
    Object.assign(pick, ALTS[a].mods || {});
  }
  Object.assign(all, cfg);
  for (const a of alts) Object.assign(all, ALTS[a].cfg || {});
  if (alts.length) all.alt = alts[0];
  else if (all.alt !== undefined) delete all.alt;
  const w = [G.wear, G.skin?.wear, G.outside?.skin?.wear, G.outside?.wear, c.wear, all.wear].find(
    (v) => v !== undefined && v !== null && isFinite(+v),
  );
  const wear = Math.min(2, Math.max(0, w === undefined ? 1 : +w));
  const base = list(all.proto);
  const per = {};
  for (const n of NAMES)
    per[n] = Object.assign(
      {},
      ...[
        REG.DEFAULTS?.[n],
        ...alts.map((a) => ALTS[a].cfg?.[n]),
        cfg[n],
        G.outside?.[n],
        G.outside?.parts?.[n],
        c[n],
        G[n],
        DENSE.includes(n) ? G.lod?.[n.slice(6)] : null,
        DENSE.includes(n) ? G[n.replace('-s', 'S').replace('-t', 'T')] : null,
      ].filter(isObj),
    );
  const lod = lodSettings(all, ctx);
  if (list(all.flat).includes('dense')) lod.on = false;
  for (const n of DENSE) if (list(all.flat).includes(n)) lod.off.push(n.slice(6));
  const sat = [G.satin, c.satin, cfg.satin, SET.satin].find((v) => typeof v === 'number' && isFinite(v));
  if (sat !== undefined) per.mirror.satin ??= sat;
  if (wideComesClose(ctx)) for (const n of DENSE) per[n].wide ??= true;
  for (const n of DENSE) {
    if (G.lodForce != null) per[n].force ??= lod.force;
    if (G.lodError != null) per[n].error ??= lod.error;
  }
  return { all, alts, duller, pick, wear, base, per, flat: list(all.flat), lod };
}
const loaded = new Map(),
  broken = new WeakSet();
const load = (f) => {
  if (!loaded.has(f)) loaded.set(f, Promise.resolve().then(f).then(norm));
  return loaded.get(f);
};
const val = (v, ...a) => (fn(v) ? v(...a) : v);
function __unx(u) {
  const s = u[0],
    dl = u[1],
    L = u.length - 2,
    n = Math.floor(L / s),
    o = new Uint8Array(L);
  for (let k = 0; k < s; k++) {
    let p = 0;
    const q = 2 + k * n;
    if (dl) for (let i = 0, j = k; i < n; i++, j += s) o[j] = p = (p + u[q + i]) & 255;
    else for (let i = 0, j = k; i < n; i++, j += s) o[j] = u[q + i];
  }
  o.set(u.subarray(2 + n * s), n * s);
  return o.buffer;
}
async function bin(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('cannot load ' + url);
  const b = new Uint8Array(await r.arrayBuffer());
  if (b[0] === 68 && b[1] === 88 && b[2] === 70 && b[3] === 49)
    return __unx(
      new Uint8Array(
        await new Response(
          new Blob([b.subarray(4)]).stream().pipeThrough(new DecompressionStream('gzip')),
        ).arrayBuffer(),
      ),
    );
  if (b[0] === 0x1f && b[1] === 0x8b)
    return await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return b.buffer;
}
let texkit;
const kit = () =>
  (texkit ||= import(new URL('../../lib/texkit.js', import.meta.url).href).catch(() =>
    globalThis.__texkit?.textures ? globalThis.__texkit : null,
  ));
/*                                             */
export async function loadMods(cfg, ctx = {}) {
  const R = resolve(cfg, ctx);
  STATE.wear = R.wear;
  STATE.alt = R.alts.join(',') || null;
  const mods = {};
  for (const n of ['mirror', ...NAMES.filter((n) => n !== 'mirror')]) {
    const fb = await load(FALLBACK[n]);
    const off =
      R.base.includes('all') ||
      R.base.includes(n) ||
      ((R.flat.includes(n) || R.lod.clay) && n === 'mirror') ||
      (DENSE.includes(n) && !denseOn(R.lod, n)) ||
      R.per[n].off ||
      R.per[n].proto;
    const src = off ? null : R.pick[n] || REG.MODULES?.[n];
    let m = fb,
      from = 'fallback';
    if (src) {
      try {
        m = await load(src);
        if (broken.has(m)) m = fb;
        else from = m.legacy ? 'proto1' : R.pick[n] ? 'alt' : 'live';
      } catch (e) {
        fail(n, 'import', e);
        m = fb;
      }
    }
    const own = [];
    for (const a of R.alts) {
      const v = isObj(m.alts) ? m.alts[a] : null;
      if (isObj(v)) own.push(isObj(v[n]) && Object.keys(v).every((k) => NAMES.includes(k)) ? v[n] : v);
    }
    const M = (mods[n] = {
      name: n,
      m,
      fb,
      cfg: { ...(m.defaults || {}), ...Object.assign({}, ...own), ...R.per[n] },
      from,
    });
    M.fail = (where, e) => {
      if (where === 'wgsl' || where === 'setup') broken.add(M.m);
      fail(n, where, e);
      M.m = fb;
      M.from = 'fallback';
      STATE.mods[n] = 'fallback';
    };
    if (DENSE.includes(n) && m === fb) {
      if (REG.MODULES?.[n]) STATE.mods[n] = 'off';
    } else STATE.mods[n] = from;
  }
  const satin = satinOf(mods.mirror, R);
  STATE.duller = R.duller;
  STATE.satin = satin;
  return { ...R, mods, satin };
}
/*                                                                                                           */
function satinOf(M, R) {
  const m = M.m;
  if (m.legacy) return null;
  const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
  const v = num(M.cfg.satin) ?? num(m.DEFAULTS?.satin),
    D = m.DEFAULTS || {};
  if (R.duller && num(m.alts?.duller?.satin) !== null) return m.alts.duller.satin;
  if (v !== null && R.duller && M.cfg.duller !== false && num(D.dullerStep) !== null)
    return Math.min(
      2,
      Math.max(v + (num(M.cfg.dullerStep) ?? D.dullerStep), num(M.cfg.dullerMin) ?? num(D.dullerMin) ?? 0),
    );
  return v;
}
/*                                                                     */
export async function call(M, key, ...a) {
  if (M.m[key] === undefined) return undefined;
  try {
    return await val(M.m[key], ...a);
  } catch (e) {
    M.fail(key, e);
    return M.m[key] === undefined ? undefined : val(M.m[key], ...a);
  }
}
const booted = new WeakMap();
/*                                                          */
export async function setupMods(S, pr, look, ctx) {
  for (const n of NAMES) {
    const M = S.mods[n],
      m = M.m;
    if (m.legacy) continue;
    const env = envFor(S, M, pr, look, ctx);
    if (!booted.has(m))
      booted.set(
        m,
        (async () => {
          try {
            const t0 = performance.now();
            if (fn(m.setup)) await m.setup(env);
            const T = (STATE.ms ||= {});
            T[n] = Math.round((T[n] || 0) + performance.now() - t0);
            if (m.textures) {
              const T = await kit();
              if (!T?.textures) throw new Error('needs the texture kit (lib/texkit.js)');
              await T.textures('skin_' + n.replace('-', '_'), await val(m.textures, env));
            }
          } catch (e) {
            return e;
          }
        })(),
      );
    const e = await booted.get(m);
    if (e) M.fail('setup', e);
  }
}
export function envFor(S, M, pr, look, ctx) {
  const dir = String(M.m.url || '');
  return envOf(pr, look, {
    site: S.all.site,
    wear: S.wear,
    cfg: M.cfg,
    all: S.all,
    alt: S.alts[0] || null,
    duller: !!S.duller,
    satin: S.satin ?? null,
    ctx,
    shot: ctx?.shot,
    ownMirror: ownMirror(S),
    mods: Object.fromEntries(NAMES.map((n) => [n, S.mods[n].m])),
    live: (n) => !S.mods[n]?.m.legacy,
    dense: S.lod.on && DENSE.some((n) => !S.mods[n].m.legacy),
    denseOn: S.lod.on,
    strength: M.name === 'dense-steel' ? 1 : S.lod.strength,
    lod: M.name === 'dense-steel' ? { ...S.lod, strength: 1 } : S.lod,
    loadBin: (u) => bin(u instanceof URL ? u : dir ? new URL(u, dir) : u),
    texkit: kit,
    ownPart,
    Buf,
    assemble,
    K,
    user,
  });
}
export const ownMirror = (S) => {
  const m = S.mods.mirror.m;
  return !m.legacy && m.owns !== false && !!(m.build || m.steel);
};

let checker;
const check = (code) => guardCheck(check1, code);
async function check1(code) {
  const hk = 'skin|' + __L1.hash(code);
  if (!__L1.REC && __L1.peek(hk)) return [];
  const r1 = await check2(code);
  if (__L1.REC && r1 && !r1.length) __L1.put(hk, 1);
  return r1;
}
async function check2(code) {
  checker ||= (async () => {
    const ad = await navigator.gpu.requestAdapter();
    const dev = await ad.requestDevice();
    const [I, G, Sh] = await Promise.all([
      import('../../lib/matwrap.js'),
      import('../../lib/gbuf.js'),
      import('../../materials/kit/shaders.js'),
    ]);
    const pre =
      G.SHARED_STRUCTS +
      '\n@group(0) @binding(0) var<uniform> OF: OfFrame;\n' +
      I.createIface() +
      (Sh.COMMON + Sh.SURF).replaceAll('MKG', '1') +
      `
fn ofm_out(i: MkIn, x: MkExtra, s: MkSurf) -> MkOut { var o: MkOut; o.s = s; return o; }
struct TxF { uv: vec2f, dx: vec2f, dy: vec2f };
fn tx_sample(t: u32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return vec4f(0); }
fn tx_layer(t: u32, uv: vec2f, k: u32, dx: vec2f, dy: vec2f) -> vec4f { return vec4f(0); }
fn tx_lod(t: u32, uv: vec2f, l: f32) -> vec4f { return vec4f(0); }
fn tx_mask(t: u32, uv: vec2f, w: f32) -> f32 { return 0.0; }
fn tx_size(t: u32) -> vec2f { return vec2f(1); }
fn tx_frame(p: vec3f, a: vec3f, b: vec3f, T: vec3f, B: vec3f) -> TxF { var f: TxF; return f; }
fn tx_normal(t: u32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return vec4f(0, 0, 1, 0); }
fn tx_bend(n: vec3f, T: vec3f, B: vec3f, m: vec3f, k: f32) -> vec3f { return n; }
fn tx_rough(r: f32, v: f32) -> f32 { return r; }
fn tx_unpack(t: vec4f) -> vec4f { return t; }
fn tx_tri(t: u32, p: vec3f, n: vec3f, a: vec3f, b: vec3f) -> vec4f { return vec4f(0); }
struct TxS { color: vec3f, rough: f32, n: vec3f, variance: f32, cavity: f32, height: f32, extra: f32, mask: f32, mul: f32 };
fn tx_stream(t: u32, uv: vec2f, dx: vec2f, dy: vec2f) -> TxS { var s: TxS; return s; }
fn tx_streamLayer(t: u32, uv: vec2f, k: u32, dx: vec2f, dy: vec2f) -> TxS { var s: TxS; return s; }
fn tx_streamTri(t: u32, p: vec3f, n: vec3f, a: vec3f, b: vec3f) -> TxS { var s: TxS; return s; }
fn tx_apply(s: MkSurf, d: TxS, T: vec3f, B: vec3f, k: f32) -> MkSurf { return s; }
fn tx_applyTri(s: MkSurf, d: TxS, k: f32) -> MkSurf { return s; }
`;
    return { dev: guardHelper(dev), pre };
  })().catch(() => null);
  const C = await checker;
  if (!C) return null;
  const ids = [...new Set(code.match(/\bTX_\w+/g) || [])].filter((t) => !new RegExp(`const\\s+${t}\\b`).test(code));
  code = code.replace(
    /\btx_layer\s*\(([^,()]+),((?:[^,()]|\([^()]*\))+),((?:[^,()]|\([^()]*\))+),/g,
    'tx_layer($1,$2,u32($3),',
  );
  /*tx-relief*/ if (/\btx_(relief|q)|\bTxR\b/.test(code))
    code =
      code.replace(
        /\btx_relief\s*\(([^,()]+),((?:[^,()]|\([^()]*\))+),((?:[^,()]|\([^()]*\))+),/g,
        'tx_relief($1,$2,u32($3),',
      ) +
      '\n' +
      [
        ['struct\\s+TxR\\b', 'struct TxR { uv: vec2f, shadow: f32, s: TxS };'],
        [
          'fn\\s+tx_relief\\s*\\(',
          'fn tx_relief(t: u32, uv: vec2f, k: u32, dx: vec2f, dy: vec2f, V: vec3f, L: vec3f) -> TxR { var r: TxR; r.uv = uv; r.shadow = 1.0; return r; }',
        ],
        ['fn\\s+tx_reliefTS\\s*\\(', 'fn tx_reliefTS(d: vec3f, T: vec3f, B: vec3f, N: vec3f) -> vec3f { return d; }'],
        ['fn\\s+tx_q\\s*\\(', 'fn tx_q() -> f32 { return 0.0; }'],
        ['fn\\s+tx_qRelief\\s*\\(', 'fn tx_qRelief() -> f32 { return 0.0; }'],
        ['fn\\s+tx_qDetail\\s*\\(', 'fn tx_qDetail() -> f32 { return 0.0; }'],
      ]
        .filter(([re]) => !new RegExp(re).test(C.pre + code))
        .map((e) => e[1])
        .join('\n') +
      '\n';
  const src = C.pre + ids.map((t, k) => `const ${t} = ${k}u;\n`).join('') + code;
  C.dev.pushErrorScope('validation');
  const sm = C.dev.createShaderModule({ code: src });
  const info = await sm.getCompilationInfo();
  await C.dev.popErrorScope();
  const lines = src.split('\n');
  return info.messages
    .filter((m) => m.type === 'error')
    .map((m) => `${m.message}  << ${(lines[m.lineNum - 1] || '').trim().slice(0, 160)}`);
}
/*                                                 */
export async function mirrorSettings(S, pr, look, ctx) {
  const st = S.mods.steel;
  const o = {};
  if (st.m.legacy) o.roughBase = look.steelRough;
  else if (st.m.carry) o.roughBase = st.m.carry.LOOK?.steelRough ?? look.steelRough;
  for (const n of ['steel', 'features', 'weathering']) {
    const M = S.mods[n];
    if (M.m.mirror) Object.assign(o, await call(M, 'mirror', envFor(S, M, pr, look, ctx)));
  }
  return o;
}
const built = new Map();
/*                                                              */
export async function assembleCode(S, pr, look, ctx) {
  const gen = (M, m, extra) => {
    const e = { ...envFor(S, M, pr, look, ctx), ...extra };
    return String(val(m.wgsl, e) || '');
  };
  const own = ownMirror(S),
    ms = await mirrorSettings(S, pr, look, ctx);
  const rep = {};
  const make = async (only) => {
    const W = S.mods.weathering,
      useW = !only || only === 'weathering' ? W.m : W.fb;
    const extra = { freshK: freshOf(!useW.legacy || S.flat.includes('weathering'), S.wear) },
      out = {};
    for (const n of NAMES) {
      const M = S.mods[n],
        m = !only || only === n ? M.m : M.fb,
        fb = gen(M, M.fb, extra);
      let code = fb;
      if (m !== M.fb) {
        try {
          code = x13hmSteel(n, gen(M, m, extra));
        } catch (e) {
          M.fail('wgsl', e);
        }
      }
      out[n] = { code, fallback: fb, own: !M.m.legacy && m !== M.fb, keep: m.keep, farFrom: m.farFrom };
      if (S.flat.includes(n) && n !== 'mirror') {
        out[n].code = '';
        continue;
      }
      if (DENSE.includes(n) && S.flat.includes('dense-shade')) {
        out[n].code = '';
        continue;
      }
      if (out[n].own && m.carry) {
        try {
          out[n].keepFar = !!m.carry.far;
          out[n].kinds = [...new Set((M.carried?.model?.parts || []).map((p) => (p.user ? p.user[0] & 15 : 0)))].filter(
            (v) => v >= 12,
          );
          out[n].carry = M.carried?.code;
          if (!out[n].carry) throw new Error('carried skin gave no code');
        } catch (e) {
          M.fail('wgsl', e);
          out[n] = { code: fb, fallback: fb };
        }
      }
    }
    return skinCode(pr, look, out, {
      wear: S.wear,
      duller: !!S.duller,
      satin: S.satin,
      ownMirror: own,
      roughBase: S.mods.steel.m.legacy ? 0 : ms.roughBase,
      site: S.all.site,
      flat: S.flat,
      report: rep,
      dense: S.lod.on,
      clay: !!S.lod.clay,
      mixed: !!S.mixed,
    });
  };
  let code = await make();
  const mine = NAMES.filter((n) => !S.mods[n].m.legacy && (S.mods[n].m.wgsl || S.mods[n].m.carry));
  if (mine.length && globalThis.navigator?.gpu && S.all.check !== false) {
    if (!built.has(code))
      built.set(
        code,
        check(code).catch(() => null),
      );
    const err = await built.get(code);
    if (err?.length) {
      const ref = await check(await make('none'));
      if (ref && !ref.length) {
        let hit = false;
        for (const n of mine) {
          const e = await check(await make(n));
          if (e?.length && !(/\btx_/.test(code) && e.every((t) => /tx_|TX_|TxF/.test(t)))) {
            S.mods[n].fail('wgsl', new Error(e.slice(0, 4).join('\n')));
            hit = true;
          }
        }
        if (!hit && !helperDown() && !/\btx_/.test(code))
          for (const n of mine) S.mods[n].fail('wgsl', new Error(err.slice(0, 4).join('\n')));
        code = await make();
      }
    }
  }
  if (S.flat.includes('mirror') || S.lod.clay) S.noRefl = true;
  STATE.code = code;
  STATE.old = rep.old;
  return code;
}
/*                                                                                                      */
export async function buildMods(S, ctx, out, pr, look, which = NAMES) {
  if (!S) return out;
  const ms = which.includes('mirror') ? await mirrorSettings(S, pr, look, ctx) : {};
  const mir = S.mods.mirror.m;
  if (!mir.legacy && fn(mir.configure) && Object.keys(ms).length) {
    try {
      await mir.configure(ms);
    } catch (e) {
      fail('mirror', 'configure', e);
    }
  }
  const fx = [],
    res = { ...out, statics: [...(out.statics || [])], passes: { ...(out.passes || {}) } };
  for (const n of which) {
    const M = S.mods[n],
      m = M.m;
    if (m.legacy || S.flat.includes(n)) continue;
    const env = envFor(S, M, pr, look, ctx);
    if (DENSE.includes(n) && fn(m.build)) {
      env.lod = { ...env.lod, live: lodLive(S.lod, REG.LOD) };
      env.sight = sightOf(ctx, S, pr);
    }
    if (fn(m.extend))
      (ctx.later ||= []).push(async (q, c, C) => {
        try {
          return await m.extend(q, Object.assign(Object.create(c), { addFx: ctx.addFx }), C || ctx);
        } catch (e) {
          fail(n, 'extend', e);
        }
      });
    if (!fn(m.build)) {
      if (n === 'mirror' && m.steel !== undefined) res.steel = m.steel;
      continue;
    }
    const cfg = {
      ...(ctx.cfg || {}),
      ...M.cfg,
      wear: S.wear,
      dense: S.lod.on,
      skin: { ...(isObj(ctx.cfg?.skin) ? ctx.cfg.skin : {}), ...S.all, wear: S.wear },
      [n]: { ...M.cfg, wear: S.wear },
    };
    if (S.alts.length) cfg.alt = cfg.skin.alt = S.alts[0];
    const mark = {
      st: res.statics.length,
      items: ctx.items?.length || 0,
      passes: { ...(ctx.passes || {}) },
      later: ctx.later?.length || 0,
    };
    const guard = (k, f) => async (device, c, shot, i) => {
      for (let w = 0; w < 100 && !globalThis.__filmSky && ctx.live?.('look'); w++)
        await new Promise((r) => setTimeout(r, 10));
      try {
        return await f(device, c, shot, i);
      } catch (e) {
        fail(n, 'pass ' + k, e);
        if (n === 'mirror' && (res.steel !== undefined || globalThis.__filmSky?.claimed?.(i))) {
          try {
            globalThis.__filmSky?.claim(i, { test: () => false, table: new Uint32Array(4) });
          } catch {}
        }
        return null;
      }
    };
    const sub = Object.create(ctx);
    Object.assign(sub, {
      cfg,
      env,
      wear: S.wear,
      profile: pr,
      skin: env,
      module: n,
      pass: (k, f) => {
        res.passes[k] = guard(k, f);
        return sub;
      },
      take: (r) => {
        ctx.take(r);
        return sub;
      },
    });
    if (DENSE.includes(n)) {
      const tc = tourCtx(ctx, S.lod);
      if (tc !== ctx) {
        sub.cam = tc.cam;
        env.ctx = tc;
      }
    }
    sub.loadBin = (u) => bin(new URL(u, m.url || new URL(`./${n}/index.js`, import.meta.url)));
    try {
      const t0 = performance.now(),
        r = (await m.build(sub, env)) || {};
      const T = (STATE.ms ||= {});
      T[n] = Math.round((T[n] || 0) + performance.now() - t0);
      for (const [k, f] of Object.entries(r.passes || {})) res.passes[k] = guard(k, f);
      for (const s of [].concat(r.statics || [])) res.statics.push(s);
      for (const k of ['movers', 'lights', 'effects', 'instances', 'raw', 'sources'])
        if (r[k]) res[k] = [...[].concat(res[k] || []), ...[].concat(r[k])];
      for (const k of ['look', 'grade', 'anchors', 'models']) if (isObj(r[k])) res[k] = { ...(res[k] || {}), ...r[k] };
      if (fn(r.fx)) fx.push([n, r.fx]);
      const claim = r.steel ?? m.steel;
      if (claim !== undefined && (n === 'mirror' || (n === 'tiles' && res.steel === undefined))) res.steel = claim;
    } catch (e) {
      if (ctx.items) for (const it of ctx.items.splice(mark.items)) ctx.byId?.delete(it.id);
      if (ctx.later) ctx.later.length = mark.later;
      if (ctx.passes) ctx.passes = mark.passes;
      M.fail('build', e);
    }
    for (const it of (ctx.items || []).slice(mark.items)) {
      tag(it.model, n);
      carry(it.model, denseOn(S.lod, n));
    }
    for (const s of res.statics.slice(mark.st)) carry(s.model || s, denseOn(S.lod, n));
  }
  for (const s of res.statics) tag(s.model || s, s.module);
  if (fx.length)
    res.fx = async (q, c, f) => {
      for (const [n, g] of fx) {
        try {
          const r = await g(q, c, f);
          if (isObj(r)) Object.assign(q, r);
        } catch (e) {
          fail(n, 'fx', e);
        }
      }
    };
  if (S.noRefl && which.includes('mirror')) res.steel = 'own';
  if (!Object.keys(res.passes).length) delete res.passes;
  return res;
}
/*                                                                                        */
function tag(model, n) {
  for (const md of [].concat(model || []))
    for (const p of md?.parts || []) {
      if (p.skin || p.shipSkin) continue;
      if (n === 'steel' || n === 'dense-steel') p.skin = 'steel';
      else if (n === 'tiles' || n === 'dense-tiles') p.skin = 'tiles';
    }
}
