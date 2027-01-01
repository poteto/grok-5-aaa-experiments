import {
  bindLate,
  streamLayout,
  streamAtlas,
  lateOpen,
  lateBind,
  lateCap,
  lateAttach,
  lateCheck,
  lateStats,
  residency,
  joinFlat,
  renameFlat,
  ATLAS_WGSL,
} from './texkit_in.js';
import { __fitIn } from './fit-twin-5.js';
export { streamLayout, streamAtlas };
import {
  RELIEF_API,
  RELIEF_KNOB,
  reliefSpec,
  reliefLink,
  reliefBake,
  reliefAttach,
  reliefCode,
} from './texkit_relief.js';
const G = globalThis;
const ROOT = new URL('.', import.meta.url).href;
import { release } from './texkit_mem.js';
const mkReg = () => ({ root: ROOT, list: new Map(), parts: [], opts: {}, live: null, errors: [], sealed: false });
G.__streamReg ||= mkReg();

const REG =
  !G.__streamReg.root || G.__streamReg.root === ROOT ? G.__streamReg : ((G.__streamRegs ||= {})[ROOT] ||= mkReg());
REG.root ||= ROOT;
const kitReg = () => REG.kit || G.__texkitReg;
export const streamReg = REG;
export const VERSION = 4;
const warn = (...a) => {
  const m = a.join(' ');
  REG.errors.push(m);
  console.warn('stream: ' + m);
};
bindLate({ REG, name: (n) => streamName(n), layoutOf: (v) => layoutOf(v) });
const ident = (s) =>
  String(s)
    .replace(/[^A-Za-z0-9_]/g, '_')
    .replace(/__+/g, '_');
const isUrl = (v) => typeof v === 'string' || (typeof URL !== 'undefined' && v instanceof URL);
export const F = (v) => {
  const s = String(+(+v).toPrecision(8));
  return /[.e]/.test(s) ? s : s + '.0';
};
const V2 = (a, b) => `vec2f(${F(a)}, ${F(b)})`;
const V3 = (a) => `vec3f(${a.map(F).join(', ')})`;
const pair = (v) => (v == null ? null : Array.isArray(v) ? [+v[0], +(v[1] ?? v[0])] : [+v, +v]);
export const streamName = (n) => (String(n).startsWith('TX_') ? String(n) : 'TX_' + ident(n));
export function streamConfig(o) {
  Object.assign(REG.opts, o || {});
  return REG.opts;
}
export const streamCfg = (c) => ({
  ...REG.opts,
  ...(c?.stream || {}),
  ...(G.__cfg?.config?.stream || {}),
  ...(G.__cfg?.stream || {}),
});
/*                                                       */
export function streamSurface(name, spec) {
  const sym = streamName(name);
  if (!spec || REG.list.has(sym)) return sym;
  if (REG.sealed || kitReg()?.sealed) {
    warn(`${name}: registered after materials were made; ignored`);
    return sym;
  }
  REG.list.set(sym, { name: String(name), sym, spec: { ...spec } });
  return sym;
}
export function streamParts(match, name, o = {}) {
  const key = streamName(name) + JSON.stringify(o) + String(match);
  if (!REG.sealed && !REG.parts.some((p) => p.key === key)) REG.parts.push({ key, match, sym: streamName(name), o });
}

export function streamRelease(map, surface, o) {
  release(REG, map, surface, o);
}
export const isStreamSpec = (s) => s && typeof s === 'object' && (s.detail != null || s.stored != null);

async function bytesOf(v) {
  if (typeof v === 'function') v = await v();
  else v = await v;
  if (isUrl(v)) {
    const r = await fetch(String(v));
    if (!r.ok) throw new Error(`cannot load ${v} (${r.status})`);
    v = await r.arrayBuffer();
    v.__own = 1;
  }
  if (v instanceof ArrayBuffer) v = new Uint8Array(v);
  if (v instanceof Uint8Array && v[0] === 0x1f && v[1] === 0x8b) {
    const __z = new Uint8Array(
      await new Response(new Blob([v]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    );
    if (v.buffer.__own) {
      globalThis.__mf?.(v);
    }
    v = __z;
    v.buffer.__own = 1;
  }
  return v;
}
async function layoutOf(v) {
  if (v == null) return new Float32Array(4);
  v = await bytesOf(v);
  let a;
  if (v instanceof Uint8Array) a = new Float32Array(v.buffer.slice(v.byteOffset, v.byteOffset + (v.byteLength & ~3)));
  else a = Float32Array.from(Array.isArray(v) ? v.flat() : v);
  const o = new Float32Array(Math.max(4, Math.ceil(a.length / 4) * 4));
  o.set(a);
  o.n = Math.ceil(a.length / 4);
  return o;
}
const CH = { r8: 1, rg8: 2, rgb8: 3, rgba8: 4, r: 1, rg: 2, rgb: 3, rgba: 4 };
async function imageOf(m) {
  let d = await bytesOf(m.data ?? m.src ?? m.url);
  const w = m.width | 0,
    h = (m.height || m.width) | 0,
    n = w * h;
  if (!n) throw new Error('map without size');
  if (!(d instanceof Uint8Array || d instanceof Uint8ClampedArray)) {
    const k = d instanceof Uint16Array ? 255 / 65535 : 255;
    d = Uint8Array.from(d, (x) => Math.max(0, Math.min(255, Math.round(x * k))));
  }
  const c = Math.round(d.length / n) || CH[m.format] || 4;
  if (c < 1 || c > 4 || d.length < n * c) throw new Error(`map has ${d.length} bytes for ${w}x${h}`);
  const o = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const j = i * c,
      q = i * 4;
    o[q] = d[j];
    o[q + 1] = c > 1 ? d[j + 1] : d[j];
    o[q + 2] = c > 2 ? d[j + 2] : c > 1 ? 0 : d[j];
    o[q + 3] = c > 3 ? d[j + 3] : 255;
  }
  if (d.buffer.__own) {
    globalThis.__mf?.(d);
  }
  return { w, h, d: o };
}

export const PACKS = { full: 0, lean: 1, rich: 2, raw: 3 };
const PLANES = [2, 1, 3, 1];
const BAKE_COMMON = `
struct TxD { color: vec3f, rough: f32, height: f32, slope: vec2f, cavity: f32, extra: f32, variance: f32 };
struct TxP { a: vec4f, b: vec4f, c: vec4f };
fn tx_fade(size: f32, texel: f32) -> f32 { return smoothstep(1.0, 3.0, size / max(texel, 1e-9)); }
fn tx_rgh(r: f32, v: f32) -> f32 { let a = r * r; return sqrt(sqrt(min(a * a + 2.0 * v, 1.0))); }
`;
export const STREAM_WGSL = `
struct TxS { color: vec3f, rough: f32, n: vec3f, variance: f32, cavity: f32, height: f32, extra: f32, mask: f32, mul: f32 };
struct TxQ { a: vec4f, b: vec4f, c: vec4f, dbg: vec4f };
fn tx_nz(e: vec2f) -> vec3f { let n = e * 2.0 - 1.0; return vec3f(n, sqrt(max(1.0 - dot(n, n), 0.0))); }
fn tx_dc(c: vec3f, mul: f32) -> vec3f { return select(c * c, c * 2.0, mul > 0.5); }
fn tx_dr(r: f32, mul: f32) -> f32 { return select(r, r - 0.5, mul > 0.5); }
fn tx_tint(c: vec3f, dbg: vec4f) -> vec3f { return mix(c, dbg.rgb, dbg.a); }
fn tx_decode(pack: u32, mul: f32, depth: f32, q: TxQ, mask: f32) -> TxS {
  var s: TxS; s.mask = mask; s.mul = mul; s.cavity = 1.0;
  if (pack == 1u) { s.n = tx_nz(q.a.xy); s.color = tx_dc(vec3f(q.a.z), mul); s.rough = tx_dr(q.a.w, mul); }
  else if (pack == 3u) { s.color = q.a.rgb; s.rough = q.a.a; s.n = vec3f(0.0, 0.0, 1.0); }
  else {
    s.color = tx_dc(q.a.rgb, mul); s.rough = tx_dr(q.a.a, mul); s.n = tx_nz(q.b.xy); s.variance = q.b.z * q.b.z; s.cavity = q.b.w;
    if (pack == 2u) { s.extra = q.c.x; s.height = (q.c.y * 2.0 - 1.0) * depth; }
  }
  s.color = tx_tint(s.color, q.dbg);
  return s;
}
fn tx_sc(pack: u32, mul: f32, q: TxQ) -> vec4f {
  if (pack == 3u) { return vec4f(tx_tint(q.a.rgb, q.dbg), q.a.a); }
  if (pack == 1u) { return vec4f(tx_tint(tx_dc(vec3f(q.a.z), mul), q.dbg), tx_dr(q.a.w, mul)); }
  return vec4f(tx_tint(tx_dc(q.a.rgb, mul), q.dbg), tx_dr(q.a.a, mul));
}
fn tx_sn(pack: u32, q: TxQ) -> vec4f {
  if (pack == 3u) { return vec4f(0.0, 0.0, 1.0, 0.0); }
  if (pack == 1u) { return vec4f(tx_nz(q.a.xy), 0.0); }
  return vec4f(tx_nz(q.b.xy), q.b.z * q.b.z);
}
fn tx_sa(pack: u32, depth: f32, q: TxQ, mask: f32) -> vec4f {
  if (pack == 1u || pack == 3u) { return vec4f(1.0, 0.0, 0.0, mask); }
  if (pack == 2u) { return vec4f(q.b.w, q.c.x, (q.c.y * 2.0 - 1.0) * depth, mask); }
  return vec4f(q.b.w, 0.0, 0.0, mask);
}
fn tx_acc(r: TxS, s: TxS, w: f32, off: vec3f) -> TxS {
  var o = r; o.color += s.color * w; o.rough += s.rough * w; o.n += off * w; o.variance += s.variance * w;
  o.cavity += s.cavity * w; o.height += s.height * w; o.extra += s.extra * w; o.mask += s.mask * w; o.mul = s.mul; return o;
}
fn tx_levelTint(l: f32) -> vec4f {
  let h = fract(l * 0.13 + 0.0); let c = saturate(abs(fract(vec3f(h) + vec3f(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0);
  return vec4f(c * 0.8 + 0.1, 0.6);
}
`;
export const APPLY_WGSL = `
fn tx_applyC(s0: MkSurf, d: TxS, k: f32) -> MkSurf {
  var s = s0; let w = saturate(k * d.mask);
  if (d.mul > 0.5) { s.albedo = s.albedo * mix(vec3f(1.0), d.color, w); s.rough = saturate(s.rough + d.rough * w); s.cavity *= mix(1.0, d.cavity, w); }
  else { s.albedo = mix(s.albedo, d.color, w); s.rough = mix(s.rough, d.rough, w); s.cavity = mix(s.cavity, d.cavity, w); }
  s.rough = tx_rough(s.rough, d.variance * w);
  return s;
}
fn tx_apply(s0: MkSurf, d: TxS, T: vec3f, B: vec3f, k: f32) -> MkSurf {
  var s = tx_applyC(s0, d, k); s.n = tx_bend(s.n, T, B, d.n, k * d.mask); return s;
}
fn tx_applyTri(s0: MkSurf, d: TxS, k: f32) -> MkSurf {
  var s = tx_applyC(s0, d, k); s.n = normalize(s.n + d.n * (k * d.mask)); return s;
}
`;

function strip(src) {
  let out = String(src).replace(/\bstruct\s+TxD\s*\{[^}]*\}\s*;?/g, '');
  const re = /\bfn\s+(tx_d|tx_fade|tx_rough|tx_layout|tx_layoutCount|tx_map|tx_stored)\s*\(/g;
  let m;
  while ((m = re.exec(out))) {
    let i = out.indexOf('{', m.index),
      d = 0;
    if (i < 0) break;
    for (; i < out.length; i++) {
      if (out[i] === '{') d++;
      else if (out[i] === '}' && --d === 0) break;
    }
    out = out.slice(0, m.index) + out.slice(i + 1);
    re.lastIndex = m.index;
  }
  return out;
}
streamReg.reliefKnob ||= RELIEF_KNOB;
streamReg.reliefFar = true;
const normalise = (e, id) => reliefSpec(normalise0(e, id));
function normalise0(e, id) {
  const o = e.spec;
  const rect = o.rect ? o.rect.map(Number) : null,
    tile = pair(o.tile) || [1, 1];
  const origin = rect ? [rect[0], rect[1]] : [0, 0],
    size = rect ? [rect[2] - rect[0], rect[3] - rect[1]] : tile;
  let detail = strip(typeof o.detail === 'function' ? o.detail(o) : o.detail || '');
  const entry = o.entry || o.fn || 'detail';
  if (/->\s*Detail\b/.test(detail) && !/struct\s+Detail\b/.test(detail))
    detail =
      'alias Detail = TxD;\nfn detailInit() -> TxD { return tx_d(); }\n' + detail.replace(/\.metal\b/g, '.extra');
  const sig = new RegExp(`fn\\s+${entry}\\s*\\(([^)]*)\\)\\s*->\\s*(\\w+)`).exec(detail);
  const nargs = sig ? sig[1].split(',').filter((x) => x.trim()).length : 2;
  let pack = o.pack in PACKS ? PACKS[o.pack] : sig && /^vec4/.test(sig[2]) ? 3 : 0;
  if (o.stored && !detail && o.pack == null) pack = o.stored.orm ? 2 : 0;
  const mode = o.mode === 'replace' || (o.stored && !detail && o.mode == null) ? 'replace' : 'multiply';
  let texel = +o.texel || 0.0002;
  if (o.stored && !o.texel && o.stored.width) texel = Math.abs(size[0]) / o.stored.width;
  const W = Math.max(1, Math.round(Math.abs(size[0]) / texel)),
    H = Math.max(1, Math.round(Math.abs(size[1]) / texel));
  const mul = mode === 'multiply';
  const f = o.fallback || {};
  const fc =
    f.color == null
      ? mul
        ? [1, 1, 1]
        : [0.5, 0.5, 0.5]
      : typeof f.color === 'number'
        ? [f.color, f.color, f.color]
        : f.color;
  return {
    id,
    name: e.name,
    sym: e.sym,
    spec: o,
    origin,
    size,
    rect,
    wrap: rect ? 'clamp' : 'repeat',
    W,
    H,
    texel,
    layers: Math.max(1, o.layers | 0),
    mode,
    mul,
    pack,
    planes: PLANES[pack],
    depth: +o.depth || 0.002,
    entry,
    nargs,
    detail,
    derive: o.derive !== false,
    fb: {
      color: fc,
      rough: f.rough ?? (mul ? 0 : 0.5),
      cavity: f.cavity ?? 1,
      extra: f.extra ?? 0,
      raw: f.raw || [0.5, 0.5, 0.5, 0.5],
    },
    focus: o.focus ? o.focus.map(Number) : null,
    bias: +o.bias || 0,
    bake: null,
  };
}
function xfOf(S, m) {
  if (m.rect) {
    const r = m.rect.map(Number);
    return { xf: [r[0], r[1], 1 / (r[2] - r[0]), 1 / (r[3] - r[1])], rep: false };
  }
  if (m.tile) {
    const t = pair(m.tile);
    return { xf: [0, 0, 1 / t[0], 1 / t[1]], rep: true };
  }
  return { xf: [S.origin[0], S.origin[1], 1 / S.size[0], 1 / S.size[1]], rep: S.wrap === 'repeat' };
}
const bakeCode = (S, maps, stored) => reliefBake(S, bakeCode0(S, maps, stored));
function bakeCode0(S, maps, stored) {
  const rep = S.wrap === 'repeat',
    o = V2(...S.origin),
    sz = V2(...S.size);
  let decl = `@group(1) @binding(0) var<storage, read> tx_lay: array<vec4f>;
@group(1) @binding(1) var<uniform> tx_u: vec4u;
@group(1) @binding(2) var tx_sm: sampler;
fn tx_layoutCount() -> u32 { return tx_u.x; }
fn tx_layout(i: u32) -> vec4f { return tx_lay[min(i, max(tx_u.x, 1u) - 1u)]; }
`;
  const all = [...maps, ...stored];
  all.forEach((m, i) => {
    decl += `@group(1) @binding(${3 + i}) var tx_m${i}: texture_2d<f32>;
fn tx_mi${i}(uv: vec2f) -> vec4f { let q = (uv - ${V2(m.xf[0], m.xf[1])}) * ${V2(m.xf[2], m.xf[3])}; return textureSampleLevel(tx_m${i}, tx_sm, ${m.rep ? 'fract(q)' : 'q'}, 0.0); }\n`;
  });
  const sw = (name, list, off) =>
    `fn ${name}(k: u32, uv: vec2f) -> vec4f { switch k { ${list.map((m, i) => `case ${m.k ?? i}u: { return tx_mi${off + i}(uv); }`).join(' ')} default: { return vec4f(0.5, 0.5, 0.5, 1.0); } } }\n`;
  decl += sw('tx_map', maps, 0) + sw('tx_stored', stored, maps.length);
  const dflt = `fn tx_d() -> TxD { var d: TxD; d.color = vec3f(${S.mul ? '1.0' : '0.5'}); d.rough = ${S.mul ? '0.0' : '0.5'}; d.cavity = 1.0; return d; }\n`;
  let body = S.detail,
    call;
  const has = (k) => stored.some((m) => m.k === k);
  if (!body) {
    body = `fn tx_def(uv: vec2f) -> TxD { var d = tx_d();
${has(0) ? `{ let c = tx_stored(0u, uv); d.color = ${S.mul ? 'c.rgb * 2.0' : 'pow(c.rgb, vec3f(2.2))'}; d.rough = ${S.mul ? 'c.a - 0.5' : 'c.a'}; }` : ''}
${has(1) ? `{ let n = tx_stored(1u, uv).xy * 2.0 - 1.0; d.slope = -n / max(sqrt(max(1.0 - dot(n, n), 0.0)), 0.2); }` : ''}
${has(2) ? `{ let c = tx_stored(2u, uv); d.cavity = c.r; d.extra = c.g; d.height = (c.b * 2.0 - 1.0) * ${F(S.depth)}; }` : ''}
return d; }`;
    call = (u) => `tx_def(${u})`;
  } else call = (u) => `${S.entry}(${u}, texel${S.nargs > 2 ? ', layer' : ''})`;
  const derive = S.derive && !!S.detail && (/\.height\b/.test(S.detail) || /TxD\s*\(/.test(S.detail));
  const fix = (u) =>
    rep
      ? `(${o} + fract((${u} - ${o}) / ${sz}) * ${sz})`
      : `clamp(${u}, min(${o}, ${o} + ${sz}), max(${o}, ${o} + ${sz}))`;
  const ec = (c) => (S.mul ? `saturate(${c} * 0.5)` : `sqrt(saturate(${c}))`);
  const er = (r) => (S.mul ? `saturate(${r} + 0.5)` : `saturate(${r})`);
  let gen;
  if (S.pack === 3)
    gen = `fn tx_gen(uv: vec2f, texel: f32, layer: u32) -> TxP { var p: TxP; let u0 = ${fix('uv')}; p.a = saturate(${call('u0')}); return p; }`;
  else {
    const out =
      S.pack === 1
        ? `let r0 = ${S.mul ? 'tx_rgh(0.6, vr) - 0.6 + d.rough' : 'tx_rgh(d.rough, vr)'}; p.a = vec4f(n.xy * 0.5 + 0.5, ${ec('d.color.g')}, ${er('r0')});`
        : `p.a = vec4f(${ec('d.color')}, ${er('d.rough')}); p.b = vec4f(n.xy * 0.5 + 0.5, sqrt(saturate(vr)), saturate(d.cavity));` +
          (S.pack === 2
            ? ` p.c = vec4f(saturate(d.extra), saturate(d.height / ${F(S.depth)} * 0.5 + 0.5), 0.0, 1.0);`
            : '');
    gen = `fn tx_gen(uv: vec2f, texel: f32, layer: u32) -> TxP {
  var p: TxP; let u0 = ${fix('uv')}; let d = ${call('u0')}; var g = d.slope; let vr = max(d.variance, 0.0);
  ${
    derive
      ? `let u1 = ${fix('u0 + vec2f(texel, 0.0)')}; let u2 = ${fix('u0 + vec2f(0.0, texel)')};
  var h1 = 0.0; var h2 = 0.0;
  for (var j = 0; j < 2; j++) { let uu = select(u1, u2, j == 1); let hh = ${call('uu')}.height; if (j == 0) { h1 = hh; } else { h2 = hh; } }
  g += vec2f(${rep ? 'h1 - d.height, h2 - d.height' : 'select(0.0, h1 - d.height, u1.x != u0.x), select(0.0, h2 - d.height, u2.y != u0.y)'}) / texel;`
      : ''
  }
  let n = normalize(vec3f(-g, 1.0));
  ${out}
  return p; }`;
  }
  const one =
    S.pack === 3
      ? ''
      : `fn tx_one(uv: vec2f, texel: f32, layer: u32) -> TxD { let u0 = ${fix('uv')}; return ${call('u0')}; }
fn tx_enc(d: TxD, g: vec2f) -> TxP { var p: TxP; let vr = max(d.variance, 0.0); let n = normalize(vec3f(-g, 1.0));
  ${
    S.pack === 1
      ? `let r0 = ${S.mul ? 'tx_rgh(0.6, vr) - 0.6 + d.rough' : 'tx_rgh(d.rough, vr)'}; p.a = vec4f(n.xy * 0.5 + 0.5, ${ec('d.color.g')}, ${er('r0')});`
      : `p.a = vec4f(${ec('d.color')}, ${er('d.rough')}); p.b = vec4f(n.xy * 0.5 + 0.5, sqrt(saturate(vr)), saturate(d.cavity));` +
        (S.pack === 2
          ? ` p.c = vec4f(saturate(d.extra), saturate(d.height / ${F(S.depth)} * 0.5 + 0.5), 0.0, 1.0);`
          : '')
  }
  return p; }
`;
  S.twoPass = derive && S.pack !== 3;
  let extra = '';
  if (/\btx_rough\b/.test(body)) extra += 'fn tx_rough(r: f32, v: f32) -> f32 { return tx_rgh(r, v); }\n';
  if (/\btx_atlas/.test(body)) extra += ATLAS_WGSL;
  return BAKE_COMMON + extra + decl + dflt + body + '\n' + gen + '\n' + one;
}
async function makeBake(device, S, owned) {
  const o = S.spec,
    BU = GPUBufferUsage;
  const L0 = lateOpen(S, await layoutOf(o.layout)),
    lay = L0.lay;
  const mine = [];
  const maps = [],
    stored = [];
  for (const m of Object.values(o.maps || {}).slice(0, 4)) maps.push({ ...(await imageOf(m)), ...xfOf(S, m) });
  if (o.stored)
    for (const [k, key] of ['color', 'normal', 'orm'].entries()) {
      const v = o.stored[key];
      if (v == null) continue;
      const m =
        v.data || v.src
          ? { width: o.stored.width, height: o.stored.height, ...v }
          : { data: v, width: o.stored.width, height: o.stored.height };
      stored.push({ ...(await imageOf(m)), ...xfOf(S, m), k });
    }
  const code = bakeCode(S, maps, stored);
  const vis = 6;
  const L = [
    { binding: 0, visibility: vis, buffer: { type: 'read-only-storage' } },
    { binding: 1, visibility: vis, buffer: {} },
    { binding: 2, visibility: vis, sampler: {} },
  ];
  const lb = device.createBuffer({
    label: 'stream layout',
    size: S.late ? (S.late.cap = lateCap(device, L0.cap)) * 16 : lay.byteLength,
    usage: BU.STORAGE | BU.COPY_DST,
  });
  device.queue.writeBuffer(lb, 0, lay.buffer, 0, Math.min(lay.byteLength, lb.size));
  const ub = device.createBuffer({ label: 'stream params', size: 16, usage: BU.UNIFORM | BU.COPY_DST });
  device.queue.writeBuffer(ub, 0, new Uint32Array([lay.n || 0, S.id, S.layers, 0]));
  owned.push(lb, ub);
  if (S.late) lateBind(S, device, lb, ub);
  const E = [
    { binding: 0, resource: { buffer: lb } },
    { binding: 1, resource: { buffer: ub } },
    { binding: 2, resource: device.createSampler({ magFilter: 'linear', minFilter: 'linear' }) },
  ];
  [...maps, ...stored].forEach((m, i) => {
    const t = device.createTexture({
      label: 'stream map',
      size: [m.w, m.h],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    device.queue.writeTexture({ texture: t }, m.d, { bytesPerRow: m.w * 4 }, [m.w, m.h]);
    owned.push(t);
    mine.push(t);
    L.push({ binding: 3 + i, visibility: vis, texture: {} });
    E.push({ binding: 3 + i, resource: t.createView() });
    globalThis.__mf?.(m.d);
    m.d = null;
  });
  const layout = device.createBindGroupLayout({ label: 'stream bake', entries: L });
  return { code, layout, bindGroup: device.createBindGroup({ layout, entries: E }), planes: S.planes, owned: mine };
}
/*                                                             */
export async function prepareSurfaces(device, cfg, owned = [], defer = false) {
  const list = reliefLink([...REG.list.values()].map(normalise));
  if (cfg.off) return list;
  await Promise.all(
    list.map(async (S) => {
      try {
        if (!S.detail && !S.spec.stored) throw new Error('no detail function');
        S.bake = await makeBake(device, S, owned);
        const code = S.bake.code;
        const check = async () => {
          const mod = device.createShaderModule({ code, label: 'stream check ' + S.name });
          const info = await mod.getCompilationInfo();
          const err = info.messages.filter((m) => m.type === 'error');
          if (err.length) {
            const lines = code.split('\n');
            throw new Error(
              err
                .slice(0, 3)
                .map((m) => `${m.message} << ${(lines[m.lineNum - 1] || '').trim().slice(0, 140)}`)
                .join(' | '),
            );
          }
        };
        if (defer) S.checked = check().catch((e) => warn(`${S.name}: ${e.message || e}`));
        else await check();
      } catch (e) {
        S.bake = null;
        warn(`${S.name}: ${e.message || e}`);
      }
    }),
  );
  return list;
}

export const STREAM_API = {
  ...RELIEF_API,
  tx_stream: ['S', 'uv: vec2f, dx: vec2f, dy: vec2f', 'TxS'],
  tx_streamLayer: ['L', 'uv: vec2f, k: u32, dx: vec2f, dy: vec2f', 'TxS'],
  tx_streamTri: ['T', 'p: vec3f, n: vec3f, dpx: vec3f, dpy: vec3f', 'TxS'],
};
const fbS = (S) =>
  `TxS(${V3(S.fb.color)}, ${F(S.fb.rough)}, vec3f(0.0, 0.0, 1.0), 0.0, ${F(S.fb.cavity)}, 0.0, ${F(S.fb.extra)}, ${S.lost ? '0.0' : '1.0'}, ${S.mul ? '1.0' : '0.0'})`;
/*                                                                                        */
export function surfaceCode(S, i, need, fetch) {
  return reliefCode(surfaceCode0, S, i, need, fetch, REG.live);
}
function surfaceCode0(S, i, need, fetch) {
  const [ox, oy] = S.origin,
    sx = 1 / S.size[0],
    sy = 1 / S.size[1],
    rep = S.wrap === 'repeat';
  const Q = `(uv - ${V2(ox, oy)}) * ${V2(sx, sy)}`,
    D = V2(sx, sy);
  const P = `${S.pack}u`,
    M = S.mul ? '1.0' : '0.0',
    DP = F(S.depth),
    out = [];
  const K = S.layers > 1 ? `min(k, ${S.layers - 1}u)` : '0u';
  const has = (...a) => a.some((x) => need.has(x));
  if (!fetch) {
    const c = S.pack === 3 ? `vec4f(${S.fb.raw.map(F).join(', ')})` : `vec4f(${V3(S.fb.color)}, ${F(S.fb.rough)})`;
    const a = `vec4f(${F(S.fb.cavity)}, ${F(S.fb.extra)}, 0.0, ${S.lost ? '0.0' : '1.0'})`;
    const tri = `{ var s = ${fbS(S)}; s.n = vec3f(0.0); return s; }`;
    const T = {
      S: ['uv: vec2f, dx: vec2f, dy: vec2f', 'TxS', `return ${fbS(S)};`],
      L: ['uv: vec2f, k: u32, dx: vec2f, dy: vec2f', 'TxS', `return ${fbS(S)};`],
      T: ['p: vec3f, n: vec3f, dpx: vec3f, dpy: vec3f', 'TxS', tri],
      s: ['uv: vec2f, dx: vec2f, dy: vec2f', 'vec4f', `return ${c};`],
      k: ['uv: vec2f, k: u32, dx: vec2f, dy: vec2f', 'vec4f', `return ${c};`],
      l: ['uv: vec2f, lod: f32', 'vec4f', `return ${c};`],
      n: ['uv: vec2f, dx: vec2f, dy: vec2f', 'vec4f', 'return vec4f(0.0, 0.0, 1.0, 0.0);'],
      t: ['p: vec3f, n: vec3f, dpx: vec3f, dpy: vec3f', 'vec4f', `return ${c};`],
      A: ['uv: vec2f, dx: vec2f, dy: vec2f', 'vec4f', `return ${a};`],
      B: ['uv: vec2f, k: u32, dx: vec2f, dy: vec2f', 'vec4f', `return ${a};`],
      m: ['uv: vec2f, e: f32', 'f32', 'return 0.0;'],
      z: ['', 'vec2f', `return ${V2(S.W, S.H)};`],
    };
    return [...need]
      .filter((k) => T[k])
      .map((k) => `fn tx_${k}${i}(${T[k][0]}) -> ${T[k][1]} { ${T[k][2]} }`)
      .join('\n');
  }
  out.push(fetch);
  out.push(`fn tx_w${i}(uv: vec2f) -> vec2f { return ${rep ? `fract(${Q})` : `saturate(${Q})`}; }`);
  out.push(
    `fn tx_e${i}(uv: vec2f) -> f32 { ${rep ? 'return 1.0;' : `let q = ${Q}; return select(0.0, 1.0, all(q >= vec2f(0.0)) && all(q <= vec2f(1.0)));`} }`,
  );
  const get = (k) => `tx_f${i}(tx_w${i}(uv), ${k}, dx * ${D}, dy * ${D})`;
  const A3 = 'uv: vec2f, dx: vec2f, dy: vec2f',
    A4 = 'uv: vec2f, k: u32, dx: vec2f, dy: vec2f';
  if (has('S', 'T'))
    out.push(`fn tx_S${i}(${A3}) -> TxS { return tx_decode(${P}, ${M}, ${DP}, ${get('0u')}, tx_e${i}(uv)); }`);
  if (has('L')) out.push(`fn tx_L${i}(${A4}) -> TxS { return tx_decode(${P}, ${M}, ${DP}, ${get(K)}, tx_e${i}(uv)); }`);
  if (has('s', 't')) out.push(`fn tx_s${i}(${A3}) -> vec4f { return tx_sc(${P}, ${M}, ${get('0u')}); }`);
  if (has('k')) out.push(`fn tx_k${i}(${A4}) -> vec4f { return tx_sc(${P}, ${M}, ${get(K)}); }`);
  if (has('n')) out.push(`fn tx_n${i}(${A3}) -> vec4f { return tx_sn(${P}, ${get('0u')}); }`);
  if (has('A')) out.push(`fn tx_A${i}(${A3}) -> vec4f { return tx_sa(${P}, ${DP}, ${get('0u')}, tx_e${i}(uv)); }`);
  if (has('B')) out.push(`fn tx_B${i}(${A4}) -> vec4f { return tx_sa(${P}, ${DP}, ${get(K)}, tx_e${i}(uv)); }`);
  if (has('l'))
    out.push(
      `fn tx_l${i}(uv: vec2f, lod: f32) -> vec4f { let e = exp2(max(lod, 0.0)) / ${V2(S.W, S.H)}; return tx_sc(${P}, ${M}, tx_f${i}(tx_w${i}(uv), 0u, vec2f(e.x, 0.0), vec2f(0.0, e.y))); }`,
    );
  if (has('m')) out.push(`fn tx_m${i}(uv: vec2f, e: f32) -> f32 { return tx_edge(${Q}, e * abs(${D})); }`);
  if (has('z')) out.push(`fn tx_z${i}() -> vec2f { return ${V2(S.W, S.H)}; }`);
  if (has('t'))
    out.push(`fn tx_t${i}(p: vec3f, n: vec3f, dpx: vec3f, dpy: vec3f) -> vec4f { let w = tx_w3(n); var r = vec4f(0.0);
  if (w.x > 0.0) { r += w.x * tx_s${i}(p.zy, dpx.zy, dpy.zy); } if (w.y > 0.0) { r += w.y * tx_s${i}(p.xz, dpx.xz, dpy.xz); } if (w.z > 0.0) { r += w.z * tx_s${i}(p.xy, dpx.xy, dpy.xy); } return r; }`);
  if (has('T'))
    out.push(`fn tx_T${i}(p: vec3f, n: vec3f, dpx: vec3f, dpy: vec3f) -> TxS { let w = tx_w3(n); var r: TxS;
  if (w.x > 0.0) { let s = tx_S${i}(p.zy, dpx.zy, dpy.zy); r = tx_acc(r, s, w.x, vec3f(0.0, s.n.y, s.n.x)); }
  if (w.y > 0.0) { let s = tx_S${i}(p.xz, dpx.xz, dpy.xz); r = tx_acc(r, s, w.y, vec3f(s.n.x, 0.0, s.n.y)); }
  if (w.z > 0.0) { let s = tx_S${i}(p.xy, dpx.xy, dpy.xy); r = tx_acc(r, s, w.z, vec3f(s.n.x, s.n.y, 0.0)); } return r; }`);
  return out.join('\n');
}
export const lostSurface = (sym) => ({ ...normalise({ name: sym, sym, spec: {} }, -1), lost: true });
export function partsArm(j, p) {
  const k = F(p.o.strength ?? 1),
    sc = F(1 / (p.o.scale ?? 1));
  return p.o.triplanar
    ? `if (j == ${j}u) { o.s = tx_applyTri(o.s, tx_streamTri(${p.sym}, i.pos * ${sc}, i.ng, i.dpx * ${sc}, i.dpy * ${sc}), ${k}); }`
    : `if (j == ${j}u) { o.s = tx_apply(o.s, tx_stream(${p.sym}, q * ${sc}, gx * ${sc}, gy * ${sc}), T, B, ${k}); }`;
}

const VS = `struct TxV { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn tx_vs(@builtin(vertex_index) k: u32) -> TxV { let q = vec2f(f32((k << 1u) & 2u), f32(k & 2u)); var o: TxV; o.p = vec4f(q * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(q.x, 1.0 - q.y); return o; }`;
/*
 */
export function bakeLayout(device) {
  return device.createBindGroupLayout({
    label: 'stream rect',
    entries: [{ binding: 0, visibility: 2, buffer: { hasDynamicOffset: true } }],
  });
}
export async function bakePipeline(device, S, bgl) {
  const n = S.planes,
    f = ['a', 'b', 'c'].slice(0, n);
  const code =
    S.bake.code +
    VS +
    `
struct TxR { r: vec4f, t: vec4f };
@group(0) @binding(0) var<uniform> tx_r: TxR;
struct TxO { ${f.map((c, i) => `@location(${i}) ${c}: vec4f`).join(', ')} };
@fragment fn tx_fs(v: TxV) -> TxO { let p = tx_gen(tx_r.r.xy + v.uv * tx_r.r.zw, tx_r.t.x, u32(tx_r.t.y)); return TxO(${f.map((c) => 'p.' + c).join(', ')}); }`;
  const mod = device.createShaderModule({ code, label: 'stream bake ' + S.name });
  return device.createRenderPipelineAsync({
    label: 'stream bake',
    layout: device.createPipelineLayout({ bindGroupLayouts: [bgl, S.bake.layout] }),
    vertex: { module: mod, entryPoint: 'tx_vs' },
    fragment: { module: mod, entryPoint: 'tx_fs', targets: f.map(() => ({ format: 'rgba8unorm' })) },
  });
}
const MIP =
  VS +
  `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> U: vec4f;
@fragment fn tx_fs(v: TxV) -> @location(0) vec4f {
  let d = U.xy * 0.25; var s = vec4f(0.0); var q = 0.0;
  for (var k = 0; k < 4; k++) {
    let t = textureSampleLevel(src, smp, v.uv + d * vec2f(f32(k & 1) * 2.0 - 1.0, f32(k >> 1) * 2.0 - 1.0), 0.0);
    let n = t.xy * 2.0 - 1.0; s += t; q += dot(n, n) + t.z * t.z;
  }
  s *= 0.25;
  if (U.z > 0.5) { let n = s.xy * 2.0 - 1.0; return vec4f(s.xy, sqrt(max(q * 0.25 - dot(n, n), 0.0)), s.w); }
  return s;
}`;
const SIZES = [256, 512, 1024, 2048, 4096];
const pickSize = (w, h, c) => {
  const m = Math.max(w, h),
    k = Math.min(1, c / m);
  const up = (v) => SIZES.find((s) => s >= v * k * 0.8) || 4096;
  return [Math.min(up(w), Math.max(c, 256)), Math.min(up(h), Math.max(c, 256))];
};
const flatBytes = (S, bc) => {
  const [w, h] = pickSize(S.W, S.H, 4096);
  return (w * h * S.planes * S.layers * (bc ? 1 : 4) * 4) / 3;
};
async function flatBackend(device, list, cfg, slots, o = {}) {
  const owned = [],
    bind = [],
    t0 = performance.now();
  const live = list.filter((S) => S.bake);
  const cap = Math.min(4096, cfg.maxSize || 2048);
  const pick = (w, h, c) => pickSize(w, h, c);
  const items = [];
  for (const S of live) {
    const [w, h] = pick(S.W, S.H, cap);
    S.flat = { w, h, r: [0, 0, 1, 1] };
    items.push({ S, I: S.flat });
    if (S.focus && S.rect && Math.max(S.W, S.H) > cap) {
      const f = S.focus,
        r = [
          (f[0] - S.origin[0]) / S.size[0],
          (f[1] - S.origin[1]) / S.size[1],
          (f[2] - f[0]) / S.size[0],
          (f[3] - f[1]) / S.size[1],
        ];
      if (r[2] > 0 && r[3] > 0) {
        const [fw, fh] = pick(S.W * r[2], S.H * r[3], cap);
        if (fw / r[2] > w * 1.5) {
          S.win = { w: fw, h: fh, r };
          items.push({ S, I: S.win });
        }
      }
    }
  }
  const maxG = Math.max(1, Math.min(o.maxG || 6, slots - 1));
  const keyOf = (I) => I.w + 'x' + I.h;
  let groups;
  for (;;) {
    groups = new Map();
    for (const it of items) {
      const k = keyOf(it.I);
      if (!groups.has(k)) groups.set(k, { w: it.I.w, h: it.I.h, items: [], n: 0 });
      const g = groups.get(k);
      it.I.g = g;
      it.I.l = g.n;
      g.n += it.S.planes * it.S.layers;
      g.items.push(it);
    }
    if (groups.size <= maxG) break;
    const gs = [...groups.values()].sort((a, b) => a.w * a.h - b.w * b.h),
      a = gs[0],
      b = gs[1];
    for (const it of [...a.items, ...b.items]) {
      it.I.w = Math.max(a.w, b.w);
      it.I.h = Math.max(a.h, b.h);
    }
  }
  const bc = !!o.bc;
  const budget = (cfg.flatMB || o.budgetMB || 700) * 1048576;
  const bytes = () => [...groups.values()].reduce((s, g) => s + (g.w * g.h * g.n * (bc ? 1 : 4) * 4) / 3, 0);
  while (bytes() > budget) {
    const g = [...groups.values()].sort((a, b) => b.w * b.h * b.n - a.w * a.h * a.n)[0];
    if (g.w * g.h <= 65536) break;
    g.w >>= 1;
    g.h >>= 1;
  }
  const bgl = bakeLayout(device);
  const pipesP = Promise.all(
    live.map(async (S) => {
      try {
        S.pipe = await bakePipeline(device, S, bgl);
      } catch (e) {
        if (o.defer) {
          if (!S.checked) warn(`${S.name}: ${e.message || e}`);
        } else {
          S.bake = null;
          warn(`${S.name}: ${e.message || e}`);
        }
      }
    }),
  );
  const mmod = device.createShaderModule({ code: MIP, label: 'stream mips' });
  const ml = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 2, texture: {} },
      { binding: 1, visibility: 2, sampler: {} },
      { binding: 2, visibility: 2, buffer: { hasDynamicOffset: true } },
    ],
  });
  const mpipeP = device.createRenderPipelineAsync({
    label: 'stream mips',
    layout: device.createPipelineLayout({ bindGroupLayouts: [ml] }),
    vertex: { module: mmod, entryPoint: 'tx_vs' },
    fragment: { module: mmod, entryPoint: 'tx_fs', targets: [{ format: 'rgba8unorm' }] },
  });
  mpipeP.catch(() => {});
  if (!o.defer) {
    await pipesP;
    await mpipeP;
  }
  const smp = {
    repeat: device.createSampler({
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      maxAnisotropy: 8,
    }),
    clamp: device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 8 }),
  };
  const used = new Set(live.map((S) => S.wrap));
  if (live.some((S) => S.win)) used.add('clamp');
  for (const w of used) bind.push({ name: 'tx_f' + w, type: 'sampler', layout: { sampler: {} }, res: smp[w] });
  let gi = 0,
    dead = false;
  for (const g of groups.values()) {
    g.i = gi++;
    g.levels = Math.floor(Math.log2(Math.max(g.w, g.h))) + 1;
    g.t = device.createTexture({
      label: 'stream flat ' + g.i,
      size: [g.w, g.h, g.n],
      format: 'rgba8unorm',
      mipLevelCount: g.levels,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    owned.push(g.t);
    if (bc) {
      g.out = o.bc.bc7Target(device, g.w, g.h, g.n, g.levels, 'rgba8unorm', 'stream ' + g.i);
      owned.push(g.out);
    }
    bind.push({
      name: 'tx_fa' + g.i,
      type: 'texture_2d_array<f32>',
      layout: { texture: { viewDimension: '2d-array' } },
      res: (g.out || g.t).createView({ dimension: '2d-array' }),
    });
  }
  const encP = bc ? o.bc.bc7Encoder(device) : null;
  encP?.catch(() => {});
  let bakeMs = 0;
  const lateFill = (g, I, S) => {
    const f = S.fb,
      c = f.color,
      ec = (v) => (S.mul ? v * 0.5 : Math.sqrt(Math.max(0, v))),
      er = S.mul ? (f.rough || 0) + 0.5 : (f.rough ?? 0.5);
    const P =
      S.pack === 3
        ? [f.raw]
        : S.pack === 1
          ? [[0.5, 0.5, ec(c[1]), er]]
          : [
              [ec(c[0]), ec(c[1]), ec(c[2]), er],
              [0.5, 0.5, 0, f.cavity ?? 1],
              [f.extra || 0, 0.5, 0, 1],
            ];
    const enc = device.createCommandEncoder();
    for (let k = 0; k < S.layers * S.planes; k++)
      for (let m = 0; m < g.levels; m++)
        enc
          .beginRenderPass({
            colorAttachments: [
              {
                view: g.t.createView({
                  dimension: '2d',
                  baseArrayLayer: I.l + k,
                  arrayLayerCount: 1,
                  baseMipLevel: m,
                  mipLevelCount: 1,
                }),
                loadOp: 'clear',
                storeOp: 'store',
                clearValue: P[k % S.planes].map((v) => Math.min(1, Math.max(0, v || 0))),
              },
            ],
          })
          .end();
    device.queue.submit([enc.finish()]);
  };
  let only = null;
  const fill = async () => {
    await pipesP;
    const mpipe = await mpipeP;
    if (dead) return;
    for (const g of groups.values()) {
      const t = g.t,
        levels = g.levels,
        jobs = [];
      for (const { S, I } of g.items) {
        if (only && S !== only) continue;
        if (!S.bake || !S.pipe) continue;
        if (S.late?.waiting()) {
          S.late.blank = true;
          lateFill(g, I, S);
          continue;
        }
        for (let k = 0; k < S.layers; k++) {
          const r = [
            S.origin[0] + I.r[0] * S.size[0],
            S.origin[1] + I.r[1] * S.size[1],
            I.r[2] * S.size[0],
            I.r[3] * S.size[1],
          ];
          jobs.push({
            S,
            l: I.l + k * S.planes,
            u: [...r, Math.max(Math.abs(r[2]) / g.w, Math.abs(r[3]) / g.h), k, 0, 0],
          });
        }
      }
      const ub = device.createBuffer({
          size: 256 * (jobs.length + levels * 2 + 1),
          usage: GPUBufferUsage.UNIFORM,
          mappedAtCreation: true,
        }),
        A = new Float32Array(ub.getMappedRange());
      jobs.forEach((j, i) => A.set(j.u, i * 64));
      for (let m = 0; m < levels; m++)
        for (let n = 0; n < 2; n++)
          A.set([1 / Math.max(1, g.w >> m), 1 / Math.max(1, g.h >> m), n, 0], (jobs.length + m * 2 + n) * 64);
      ub.unmap();
      const bg = device.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: { buffer: ub, size: 32 } }] });
      const view = (l, m) =>
        t.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, baseMipLevel: m, mipLevelCount: 1 });
      const att = (v) => ({ view: v, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] });
      jobs.forEach((j, i) => {
        const enc = device.createCommandEncoder({ label: 'stream bake' });
        const p = enc.beginRenderPass({
          colorAttachments: Array.from({ length: j.S.planes }, (_, c) => att(view(j.l + c, 0))),
        });
        p.setPipeline(j.S.pipe);
        p.setBindGroup(0, bg, [i * 256]);
        p.setBindGroup(1, j.S.bake.bindGroup);
        p.draw(3);
        p.end();
        for (let c = 0; c < j.S.planes; c++)
          for (let m = 1; m < levels; m++) {
            const mb = device.createBindGroup({
              layout: ml,
              entries: [
                { binding: 0, resource: view(j.l + c, m - 1) },
                { binding: 1, resource: o.defer ? smp[j.S.wrap] : smp.clamp },
                { binding: 2, resource: { buffer: ub, size: 16 } },
              ],
            });
            const q = enc.beginRenderPass({ colorAttachments: [att(view(j.l + c, m))] });
            q.setPipeline(mpipe);
            q.setBindGroup(0, mb, [(jobs.length + m * 2 + (c === 1 ? 1 : 0)) * 256]);
            q.draw(3);
            q.end();
          }
        device.queue.submit([enc.finish()]);
      });
      ub.destroy();
      if (bc) {
        await (await encP).compress(t, { into: g.out });
        t.destroy();
      }
    }
    await device.queue.onSubmittedWorkDone();
    bakeMs = Math.round(performance.now() - t0);
  };
  const fetch = (S, i) => {
    const rd = (I, sm, q, sc, dst) => {
      const base = S.layers > 1 ? `${I.l}u + k * ${S.planes}u` : `${I.l}u`;
      return ['a', 'b', 'c']
        .slice(0, S.planes)
        .map(
          (c, n) =>
            `${dst}.${c} = textureSampleGrad(tx_fa${I.g.i}, tx_f${sm}, ${q}, ${n ? `${base} + ${n}u` : base}, dx * ${sc}, dy * ${sc});`,
        )
        .join(' ');
    };
    const lvl = Math.max(0, Math.log2(S.W / S.flat.g.w));
    let body = `var o: TxQ; ${rd(S.flat, S.wrap, 'q', '1.0', 'o')}`;
    if (S.win) {
      const r = S.win.r;
      body += ` let w = (q - ${V2(r[0], r[1])}) / ${V2(r[2], r[3])}; let e = tx_edge(w, vec2f(0.05));
  if (e > 0.0) { var f: TxQ; ${rd(S.win, 'clamp', 'w', V2(1 / r[2], 1 / r[3]), 'f')} o.a = mix(o.a, f.a, e); o.b = mix(o.b, f.b, e); o.c = mix(o.c, f.c, e); }`;
    }
    if (cfg.debug) body += ` o.dbg = tx_levelTint(${F(Math.round(lvl))});`;
    return `fn tx_f${i}(q: vec2f, k: u32, dx: vec2f, dy: vec2f) -> TxQ { ${body} return o; }`;
  };
  const mb = +(bytes() / 1048576).toFixed(1);
  let ready = Promise.resolve();
  if (o.defer) ready = fill().catch((e) => warn('resident maps: ' + (e.message || e)));
  else await fill();
  let chain = ready;
  for (const S of live)
    if (S.late && !bc) {
      const re = () => {
        const j = (chain = chain
          .then(() => {
            only = S;
            return fill();
          })
          .catch((e) => console.info('stream: ' + S.name + ': ' + (e.message || e)))
          .finally(() => {
            only = null;
            if (S.late.job === j) S.late.job = null;
          }));
        return (S.late.job = j);
      };
      S.late.hook(re);
      ready.then(() => {
        if (S.late.blank && !S.late.waiting() && !S.late.job) re();
      });
    }
  const lv = [];
  for (const S of live) {
    const l = Math.max(0, Math.round(Math.log2(S.W / S.flat.g.w)));
    lv[l] = (lv[l] || 0) + 1;
  }
  return {
    bind,
    owned,
    wgsl: '',
    fetch,
    ready,
    stats: () => ({
      backend: 'flat',
      poolMB: mb,
      usedMB: mb,
      pages: items.length,
      capacity: items.length,
      levels: Array.from(lv, (v) => v || 0),
      baked: items.length,
      pending: 0,
      bakeMs,
      bc7: bc,
      sizes: Object.fromEntries(
        live.map((S) => [S.name, `${S.flat.g.w}x${S.flat.g.h}` + (S.win ? ` + focus ${S.win.g.w}x${S.win.g.h}` : '')]),
      ),
    }),
    dispose() {
      dead = true;
      for (const o of owned) o.destroy();
    },
  };
}

async function hybrid(device, list, cfg, slots, ctx) {
  const live = list.filter((S) => S.bake);
  const ec = ctx?.config,
    inside = !!(cfg.interior ?? REG.interior ?? (ec && ec.cleared && !ec.stage));
  let bc = null;
  if (cfg.compress !== false && device.features.has('texture-compression-bc')) {
    try {
      bc = await import('./texkit_bc7.js');
    } catch {
      bc = null;
    }
  }
  const limit = (cfg.keepMB ?? (inside ? 48 : 96)) * 1048576,
    maxSide = cfg.keepSize ?? 2048;
  const plain = residency(live, cfg, inside);
  const keep = new Set();
  let spent = 0;
  if (cfg.keepAll)
    for (const S of live) {
      keep.add(S);
      spent += flatBytes(S, bc);
    }
  if (limit > 0) {
    const order = live
      .slice()
      .sort(
        (a, b) =>
          (b.spec.resident === true) - (a.spec.resident === true) || flatBytes(a, bc) - flatBytes(b, bc) || a.id - b.id,
      );
    for (const S of order) {
      if (S.spec.resident === false) continue;
      const c = flatBytes(S, bc),
        side = Math.max(S.W, S.H);
      if (__fitIn) {
        if (cfg.keepAll || (S.spec.resident ?? /^TX_foil/i.test(S.sym))) {
          keep.add(S);
          spent += c;
          continue;
        }
      }
      if (S.spec.resident === true ? side <= 4096 : side <= maxSide && spent + c <= limit) {
        keep.add(S);
        spent += c;
      }
    }
  }
  for (const S of keep) if (S.late) plain.add(S);
  const rest = list.filter((S) => !keep.has(S));
  const paged = rest.some((S) => S.bake);
  const o = {
    defer: true,
    bc,
    maxG: __fitIn ? (cfg.keepAll ? 6 : 3) : 3,
    budgetMB: Math.max((limit / 1048576) * 1.5, (spent / 1048576) * 1.5),
  };
  if (!keep.size) return REG.backend(device, list, cfg, slots, ctx);
  const P = paged ? await REG.backend(device, rest, cfg, slots, ctx) : null;
  const pl = new Set([...keep].filter((S) => bc && plain.has(S))),
    ot = [...keep].filter((S) => !pl.has(S)),
    fc = { ...cfg, maxSize: 4096 },
    fs = Math.max(2, slots - 1);
  const Fl = !pl.size
    ? await flatBackend(device, [...keep], fc, fs, o)
    : !ot.length
      ? await flatBackend(device, [...keep], fc, fs, { ...o, bc: null })
      : joinFlat(
          await flatBackend(device, ot, fc, Math.max(2, fs - 1), o),
          renameFlat(await flatBackend(device, [...pl], fc, 2, { ...o, bc: null, maxG: 1 }), 'u'),
          pl,
        );
  if (!P) {
    if (paged) {
      Fl.dispose();
      return null;
    }
    const st = Fl.stats;
    Fl.stats = () => ({ ...st(), backend: 'resident', resident: [...keep].map((S) => S.name) });
    return Fl;
  }
  return {
    core: P.core,
    bind: [...P.bind, ...Fl.bind],
    wgsl: (P.wgsl || '') + (Fl.wgsl || ''),
    fetch: (S, i) => (keep.has(S) ? Fl.fetch(S, i) : P.fetch(S, i)),
    ready: Promise.all([P.ready, Fl.ready]),
    debug: (on) => P.debug?.(on),
    stats: () => {
      const a = P.stats(),
        b = Fl.stats();
      return { ...a, residentMB: b.usedMB, resident: Object.fromEntries(Object.entries(b.sizes)), bc7: b.bc7 };
    },
    dispose() {
      P.dispose();
      Fl.dispose();
    },
  };
}
export async function attachStream(device, ctx, slots) {
  if (!REG.list.size) return null;
  REG.sealed = true;
  REG.errors.length = 0;
  const cfg = streamCfg(ctx?.config),
    t0 = performance.now(),
    owned = [];
  const defer = !cfg.flat && !!REG.backend;
  const list = await prepareSurfaces(device, cfg, owned, defer);
  let B = null;
  if (!cfg.off && list.some((S) => S.bake)) {
    if (defer) {
      try {
        B = await hybrid(device, list, cfg, slots, ctx);
      } catch (e) {
        warn('pool failed, using flat maps: ' + (e.stack || e));
        B = null;
      }
    }
    if (!B) {
      await Promise.all(list.map((S) => S.checked));
      for (const S of list) {
        S.win = null;
        S.pipe = null;
      }
      B = await flatBackend(device, list, cfg, slots);
    }
  }
  B ||= {
    bind: [],
    wgsl: '',
    fetch: () => '',
    ready: Promise.resolve(),
    stats: () => ({ backend: 'off', poolMB: 0, usedMB: 0, pages: 0, capacity: 0, levels: [], baked: 0, pending: 0 }),
    dispose() {},
  };
  lateAttach(B, list);
  const d0 = B.dispose;
  // resident surfaces bake once, so their generator inputs can go
  if (B.stats().backend !== 'off')
    B.ready.then(
      () => {
        for (const S of list)
          if (S.flat && S.pipe && S.bake?.owned && !S.late && !S.spec.layoutMax) {
            for (const t of S.bake.owned) t.destroy();
            S.bake.owned = [];
          }
      },
      () => {},
    );
  B.list = list;
  B.cfg = cfg;
  B.loadMs = Math.round(performance.now() - t0);
  B.code = (S, i, need) => surfaceCode(S, i, need, S.bake && !cfg.off ? B.fetch(S, i) : '');
  B.dispose = () => {
    d0.call(B);
    for (const o of owned) o.destroy();
    REG.sealed = false;
    if (REG.live === B) REG.live = null;
  };
  reliefAttach(REG, B, list, cfg, STREAM_WGSL);
  REG.live = B;
  return B;
}
export function streamStats() {
  const B = REG.live;
  return {
    version: REG.version ?? VERSION,
    surfaces: REG.list.size,
    ...(B ? { ...B.stats(), loadMs: B.loadMs } : { backend: 'none' }),
    ...lateStats(),
    errors: REG.errors.slice(),
  };
}
export function streamDebug(on = true) {
  REG.opts.debug = !!on;
  REG.live?.debug?.(!!on);
}
const API_ = {
  streamSurface,
  streamParts,
  streamConfig,
  streamName,
  streamLayout,
  streamAtlas,
  check: () => lateCheck(REG.live?.list || []),
  stats: streamStats,
  debug: streamDebug,
  ready: async () => {
    await kitReg()?.wait;
    await REG.live?.ready;
  },
  get version() {
    return REG.version ?? VERSION;
  },
};
API_.streamRelease = streamRelease;
REG.api = API_;
if (REG === G.__streamReg) G.__stream = API_;
