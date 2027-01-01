import { COMMON } from './common.js';

export const BORDER = 1;
const HEAD = 16,
  TAB = 65536,
  PROBE = 12,
  RANGES = 256;
const TAB0 = HEAD + RANGES,
  WORDS = TAB0 + TAB;
const CN = 24,
  CS = 8,
  OFF = 6;
export const F = (v) => (+v).toExponential(6);
const DETAIL = COMMON.slice(0, COMMON.indexOf('struct TxS'));

const hashWGSL = /* wgsl */ `
fn txh_hash(s: u32, x: u32, y: u32) -> u32 {
  var h = (s * 0x9E3779B1u) ^ (x * 0x85EBCA77u) ^ (y * 0xC2B2AE3Du);
  h ^= h >> 15u; h *= 0x2C1B3C6Du; h ^= h >> 12u; return h & ${TAB - 1}u;
}`;
const hashJS = (s, x, y) => {
  let h = (Math.imul(s, 0x9e3779b1) ^ Math.imul(x, 0x85ebca77) ^ Math.imul(y, 0xc2b2ae3d)) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h = (h ^ (h >>> 12)) >>> 0;
  return h & (TAB - 1);
};

export function channelsOf(apply, snow) {
  const A = apply.replace(/\/\/[^\n]*/g, '');
  const m = /fn\s+\w+_apply\s*\(\s*(\w+)\s*:/.exec(A),
    s = m ? m[1] : 's';
  const all = new RegExp(`(?<![.\\w])${s}\\b(?!\\s*[.:])`).test(A.replace(/fn\s+\w+_apply\s*\([^)]*\)/, ''));
  const has = (c) => all || new RegExp(`(?<![.\\w])${s}\\s*\\.\\s*${c}\\b`).test(A);
  const L = [];
  if (has('slope')) L.push('sx', 'sy');
  if (snow && has('shadow')) L.push('shadow');
  if (has('color')) {
    const uses = [...A.matchAll(new RegExp(`(?<![.\\w])${s}\\s*\\.\\s*color\\s*(\\.\\s*\\w+)?`, 'g'))].map((u) =>
      (u[1] || '').replace(/[.\s]/g, ''),
    );
    const one = !all && uses.length && uses.every((u) => u.length === 1 && u === uses[0][0]);
    if (one) L.push('c' + ({ r: 'r', x: 'r', g: 'g', y: 'g', b: 'b', z: 'b' }[uses[0][0]] || 'g'));
    else L.push('cr', 'cg', 'cb');
  }
  for (const c of ['cavity', 'height', 'rough', 'metal', 'variance']) if (has(c)) L.push(c);
  if (!L.length) L.push('cavity');
  return L;
}
const NEUTRAL = {
  sx: '0.0',
  sy: '0.0',
  shadow: '1.0',
  cr: '1.0',
  cg: '1.0',
  cb: '1.0',
  cavity: '1.0',
  height: '0.0',
  rough: '0.0',
  metal: '0.0',
  variance: '0.0',
  rv: '0.0',
};

const ENC = {
  sx: (v) => `txg_es(${v})`,
  sy: (v) => `txg_es(${v})`,
  shadow: (v) => v,
  cr: (v) => `${v} * 0.5`,
  cg: (v) => `${v} * 0.5`,
  cb: (v) => `${v} * 0.5`,
  cavity: (v) => v,
  height: (v) => `${v} * 0.5 + 0.5`,
  rough: (v) => `${v} + 0.5`,
  metal: (v) => v,
  variance: (v) => `sqrt(saturate(${v} * 2.0))`,
};

const DEC = {
  sx: (v) => `txh_ds(${v})`,
  sy: (v) => `txh_ds(${v})`,
  shadow: (v) => v,
  cr: (v) => `${v} * 2.0`,
  cg: (v) => `${v} * 2.0`,
  cb: (v) => `${v} * 2.0`,
  cavity: (v) => v,
  height: (v) => `${v} * 2.0 - 1.0`,
  rough: (v) => `${v} - 0.5`,
  metal: (v) => v,
  variance: (v) => `${v} * ${v} * 0.5`,
};

export function pack(list) {
  const per = list.map(({ apply, snow }) => {
    let ch = channelsOf(apply, snow);
    const A = apply.replace(/\/\/[^\n]*/g, ''),
      s = (/fn\s+\w+_apply\s*\(\s*(\w+)\s*:/.exec(A) || [0, 's'])[1];
    const fold = new RegExp(
      `${s}\\.rough(\\s*\\*\\s*\\w+)?\\s*\\+\\s*${s}\\.variance|${s}\\.variance\\s*\\+\\s*${s}\\.rough`,
      'g',
    );
    if (
      !snow &&
      ch.includes('rough') &&
      ch.includes('variance') &&
      (A.match(new RegExp(`${s}\\.variance`, 'g')) || []).length === (A.match(fold) || []).length
    )
      ch = ch.map((c) => (c === 'rough' ? 'rv' : c)).filter((c) => c !== 'variance');
    return ch;
  });
  const slots = [];
  for (const ch of per)
    for (const c of ch)
      if (!slots.some((q) => q.includes(c))) {
        const i = per.filter((o) => !o.includes(c)).length
          ? slots.findIndex(
              (q) =>
                q.every((d) => per.every((o) => !(o.includes(c) && o.includes(d)))) &&
                !q.some((d) => /^s|^c[rgb]/.test(d)) &&
                !/^s|^c[rgb]/.test(c),
            )
          : -1;
        if (i >= 0) slots[i].push(c);
        else slots.push([c]);
      }
  return { slots, per };
}
ENC.rv = (v) => `${v} * 0.5 + 0.5`;
DEC.rv = (v) => `${v} * 2.0 - 1.0`;

export function layout(pk, { size, mb, base = 0, tex, smp, shift, band, page = 64, max = 9000, sharp = 0.4 }) {
  const { slots, per } = pk,
    tile = page + 2 * BORDER;
  const grid = Math.floor(size / tile),
    n = grid * grid;
  const extra = slots.length % 4,
    side = tex === 'txh_a' && slots.length > 8 && extra > 0 && extra < 3;
  let order = slots;
  if (side) {
    const rank = (q) => {
      const i = ['metal', 'rv', 'variance', 'rough', 'height'].indexOf(q[0]);
      return i < 0 ? 9 : i;
    };
    const moved = [...slots].sort((a, b) => rank(a) - rank(b)).slice(0, extra);
    order = [...slots.filter((q) => !moved.includes(q)), ...moved];
  }
  const planes = side ? slots.length >> 2 : Math.ceil(slots.length / 4);
  const stile = page / 2 + 2 * BORDER,
    ssize = grid * stile;
  const bytes = size * size * 4 * planes + (side ? ssize * ssize * 4 : 0);
  const layers = Math.max(
    1,
    Math.min(Math.floor((256 - base) / planes), Math.floor((mb * 1048576) / bytes), Math.ceil(max / n)),
  );
  return {
    slots: order,
    chans: per,
    planes,
    side,
    stile,
    ssize,
    grid,
    per: n,
    layers,
    base,
    size,
    tex,
    smp,
    shift,
    band,
    page,
    tile,
    max,
    sharp,
    bytes: bytes * layers,
  };
}

const CH = Object.keys(NEUTRAL);

export function sampleWGSL(group, binding, L) {
  const PAGE = L.page,
    TILE = L.tile;
  const get = (c) => {
    const i = L.slots.findIndex((q) => q.includes(c));
    return i < 0 ? null : `r.p${i >> 2}.${'xyzw'[i & 3]}`;
  };
  const val = (c) => {
    if (c === 'rough' && get('rv')) {
      if (!get('rough')) return val('rv');
      const k = L.slots.findIndex((q) => q.includes('rough'));
      return `select(${DEC.rough(get('rough'))}, ${DEC.rv(get('rv'))}, (txh_b[5][part] & ${1 << CH.indexOf('rv')}u) != 0u)`;
    }
    const i = L.slots.findIndex((q) => q.includes(c));
    if (i < 0) return NEUTRAL[c];
    const d = DEC[c](get(c));
    if (L.slots[i].length === 1) return d;
    return `select(${NEUTRAL[c]}, ${d}, (txh_b[5][part] & ${1 << CH.indexOf(c)}u) != 0u)`;
  };
  const col = ['cr', 'cg', 'cb'].map((c) =>
    get(c) ? val(c) : get('cr') || get('cg') || get('cb') ? val(['cr', 'cg', 'cb'].find(get)) : '1.0',
  );
  const P = [...Array(L.planes + (L.side ? 1 : 0)).keys()];
  const tap = (i) =>
    i < L.planes
      ? `textureSampleLevel(${L.tex}, ${L.smp}, uv, z + ${i * L.layers}, 0.0)`
      : `textureSampleLevel(txh_c, ${L.smp}, (vec2f(f32(k % ${L.grid}u), f32(k / ${L.grid}u)) * ${L.stile}.0 + ${BORDER}.0 + f * ${PAGE / 2}.0) / ${L.ssize}.0, z, 0.0)`;
  return /* wgsl */ `
@group(${group}) @binding(${binding}) var<storage, read> txh_b: array<vec4u>;
${L.tex === 'txh_a' ? `@group(${group}) @binding(${binding + 1}) var txh_a: texture_2d_array<f32>;` : ''}
${L.side ? `@group(${group}) @binding(${binding + 2}) var txh_c: texture_2d_array<f32>;` : ''}
${hashWGSL}
var<private> txh_lev: f32 = -1.0;
fn txh_h(i: u32) -> vec4f { return bitcast<vec4f>(txh_b[i]); }
fn txh_ds(e: f32) -> f32 { let q = (e * 255.0 - 128.0) / 127.0; return q * abs(q) * 4.0; }
fn txh_find(s: u32, c: vec2i) -> u32 {
  let x = bitcast<u32>(c.x); let y = bitcast<u32>(c.y); var h = txh_hash(s, x, y);
  for (var i = 0; i < ${PROBE}; i++) {
    let e = txh_b[${TAB0}u + h];
    if (e.w == 0u) { return 0u; }
    if (e.x == s && e.y == x && e.z == y) { return e.w; }
    h = (h + 1u) & ${TAB - 1}u;
  }
  return 0u;
}
struct TxhR { ${P.map((i) => `p${i}: vec4f`).join(', ')} };
fn txh_fetch(e: u32, f: vec2f) -> TxhR {
  let slot = (e & 0xffffu) - 1u; let k = slot % ${L.per}u; let z = i32(slot / ${L.per}u) + ${L.base};
  let uv = (vec2f(f32(k % ${L.grid}u), f32(k / ${L.grid}u)) * ${TILE}.0 + ${BORDER}.0 + f * ${PAGE}.0) / ${L.size}.0;
  return TxhR(${P.map(tap).join(', ')});
}
fn txh_tint(l: f32) -> vec3f { let h = fract(l * 0.137 + 0.02); return saturate(abs(fract(vec3f(h) + vec3f(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0); }
// surf identifies the surface; part picks its texel size and reach
fn txh_sample(surf: u32, part: u32, p: vec2f, foot: f32, lf: f32, depth: f32) -> TxS {
  var s = tx_none();
  let reach = txh_h(3u)[part];
  if (foot >= reach) { return s; }
  let H = txh_h(0u);
  if (H.x <= 0.0) { return s; }
  let lt = txh_h(2u)[part]; let top = i32(txh_h(4u)[part]);
  let lod = clamp(log2(max(lf, 1e-7)) - lt + H.z + ${F(L.shift)}, 0.0, f32(top));
  let fl = floor(lod);
  var l = max(i32(fl), i32(H.w)); var e = 0u;
  let base = surf << 4u;
  let t0 = p * (exp2(-lt) / ${PAGE}.0);
  var q = t0 * exp2(-f32(l));
  for (; l <= top; l++) { let c = vec2i(floor(q)); e = txh_find(base | u32(l), c); if (e != 0u) { break; } q *= 0.5; }
  if (e == 0u) { return s; }
  var w = f32(e >> 16u) / 255.0;
  if (f32(l) == fl) { w *= 1.0 - saturate((lod - fl - ${F(1 - L.band)}) * ${F(1 / L.band)}); }
  var r: TxhR; var lev = f32(l);
  var e2 = 0u; var q2 = q * 0.5; var l2 = l + 1;
  if (w < 0.99) { for (; l2 <= top; l2++) { e2 = txh_find(base | u32(l2), vec2i(floor(q2))); if (e2 != 0u) { break; } q2 *= 0.5; } }
  if (e2 == 0u) { r = txh_fetch(e, fract(q)); }
  else {
    r = txh_fetch(e2, fract(q2)); lev = f32(l2);
    if (w > 0.01) { let a = txh_fetch(e, fract(q)); ${P.map((i) => `r.p${i} = mix(r.p${i}, a.p${i}, w);`).join(' ')} lev = mix(lev, f32(l), w); }
  }
  s.color = vec3f(${col.join(', ')}); s.rough = ${val('rough')}; s.slope = vec2f(${val('sx')}, ${val('sy')}); s.cavity = ${val('cavity')}; s.metal = ${val('metal')};
  s.shadow = ${val('shadow')}; s.variance = ${val('variance')}; s.height = (${val('height')}) * depth;
  s.k = H.x * (1.0 - smoothstep(reach * 0.6, reach, foot));
  if (e2 == 0u && w < 0.99) { s.k *= max(w, 0.002); }
  txh_lev = lev;
  return s;
}
`;
}

const JOB = /* wgsl */ `struct TxgJ { c: vec4i, d: vec4f, e: vec4f, o: vec4i, m: vec4u };`;

function genWGSL(gen, maps, apron, coarse, L) {
  const PAGE = L.page,
    TILE = L.tile;
  const N = TILE + 2 * apron,
    S = N * N + (coarse ? CN * CN : 0);
  return (
    DETAIL +
    JOB +
    /* wgsl */ `
@group(0) @binding(0) var<storage, read> txg_j: array<TxgJ>;
@group(0) @binding(1) var<storage, read_write> txg_o: array<vec4u>;
${
  maps
    ? `@group(0) @binding(2) var txg_m: texture_2d_array<f32>;
@group(0) @binding(3) var txg_s: sampler;
fn st_map(k: u32, p: vec2f) -> vec4f { return textureSampleLevel(txg_m, txg_s, p, i32(k), 0.0); }`
    : `fn st_map(k: u32, p: vec2f) -> vec4f { return vec4f(0.5); }`
}
${gen}
@compute @workgroup_size(8, 8, 1) fn txg_main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= ${N}u || g.y >= ${N}u) { return; }
  let j = txg_j[g.z];
  let t = j.c.xy * ${PAGE} + vec2i(g.xy) - ${BORDER + apron};
  var part = u32(j.c.w);
  if (j.o.w > 0) { let q = vec2u(clamp((vec2i(g.xy) - ${BORDER + apron}) * 8 / ${PAGE}, vec2i(0), vec2i(7))); let b = q.y * 8u + q.x; part = select(part, u32(j.o.w - 1), ((j.m[b / 32u] >> (b % 32u)) & 1u) != 0u); }
  let d = detail((vec2f(t) + 0.5) * j.d.x, j.d.x, part);
  txg_o[g.z * ${S}u + g.y * ${N}u + g.x] = vec4u(bitcast<u32>(d.height), pack4x8unorm(vec4f(d.color * 0.5, d.rough + 0.5)),
    pack4x8unorm(vec4f(d.cavity, d.metal, 1.0, 0.0)), bitcast<u32>(d.variance));
}
${
  coarse
    ? `// heights on a coarser grid reaching toward the sun, for shadows longer than the apron
@compute @workgroup_size(8, 8, 1) fn txg_far(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= ${CN}u || g.y >= ${CN}u) { return; }
  let j = txg_j[g.z]; if (j.e.w <= 0.0) { return; }
  let run = max(length(j.e.xy), 1e-4); let dir = j.e.xy / run;
  let ctr = (vec2f(j.c.xy) + 0.5) * ${PAGE}.0 * j.d.x + dir * j.e.w * ${OFF}.0;
  let p = ctr + (vec2f(g.xy) + 0.5 - ${CN / 2}.0) * j.e.w;
  txg_o[g.z * ${S}u + ${N * N}u + g.y * ${CN}u + g.x] = vec4u(bitcast<u32>(detail(p, j.e.w, u32(j.c.w)).height), 0u, 0u, 0u);
}`
    : ''
}`
  );
}

function derWGSL(apron, L, coarse) {
  const PAGE = L.page,
    TILE = L.tile;
  const N = TILE + 2 * apron,
    S = N * N + (coarse ? CN * CN : 0);
  const src = {
    sx: 'sl.x',
    sy: 'sl.y',
    shadow: 'sh',
    cr: 'ca.x',
    cg: 'ca.y',
    cb: 'ca.z',
    cavity: 'b.x',
    height: 'hn',
    rough: 'ca.w',
    metal: 'b.y',
    variance: 'vr',
    rv: 'ca.w + vr',
  };
  const out = [];
  const enc = (k) => {
    const q = L.slots[k];
    if (!q) return '0.0';
    let e = ENC[q[0]](`(${src[q[0]]})`);
    for (const c of q.slice(1)) e = `select(${e}, ${ENC[c](`(${src[c]})`)}, (j.m.z & ${1 << CH.indexOf(c)}u) != 0u)`;
    return e;
  };
  for (let i = 0; i < L.planes; i++)
    out.push(
      `textureStore(txg_p, o, j.o.z + ${i * L.layers}, vec4f(${[0, 1, 2, 3].map((k) => enc(i * 4 + k)).join(', ')}));`,
    );
  if (L.side) {
    out.push(`let sg = vec2i(g.xy) - ${BORDER};
  let sx = select((sg.x + 2) / 2, select(0, ${L.stile - 1}, sg.x >= ${PAGE}), sg.x < 0 || sg.x >= ${PAGE}); let sy = select((sg.y + 2) / 2, select(0, ${L.stile - 1}, sg.y >= ${PAGE}), sg.y < 0 || sg.y >= ${PAGE});
  if (((sg.x & 1) == 0 || sg.x < 0) && ((sg.y & 1) == 0 || sg.y < 0)) { textureStore(txg_q, (j.o.xy / ${TILE}) * ${L.stile} + vec2i(sx, sy), j.o.z, vec4f(${[0, 1, 2, 3].map((k) => enc(L.planes * 4 + k)).join(', ')})); }`);
  }
  return (
    JOB +
    /* wgsl */ `
@group(0) @binding(0) var<storage, read> txg_j: array<TxgJ>;
@group(0) @binding(1) var<storage, read> txg_i: array<vec4u>;
@group(0) @binding(2) var txg_p: texture_storage_2d_array<rgba8unorm, write>;
${L.side ? '@group(0) @binding(3) var txg_q: texture_storage_2d_array<rgba8unorm, write>;' : ''}
var<private> txg_base: u32;
fn txg_es(v: f32) -> f32 { return (sign(v) * sqrt(min(abs(v) / 4.0, 1.0)) * 127.0 + 128.0) / 255.0; }
fn txg_at(i: vec2i) -> vec4u { let c = clamp(i, vec2i(0), vec2i(${N - 1})); return txg_i[txg_base + u32(c.y * ${N} + c.x)]; }
fn txg_h(i: vec2i) -> f32 { let c = clamp(i, vec2i(0), vec2i(${N - 1})); return bitcast<f32>(txg_i[txg_base + u32(c.y * ${N} + c.x)].x); }
fn txg_hb(p: vec2f) -> f32 { let i = vec2i(floor(p)); let f = fract(p); return mix(mix(txg_h(i), txg_h(i + vec2i(1, 0)), f.x), mix(txg_h(i + vec2i(0, 1)), txg_h(i + vec2i(1, 1)), f.x), f.y); }
fn txg_c(i: vec2i) -> f32 { let c = clamp(i, vec2i(0), vec2i(${CN - 1})); return bitcast<f32>(txg_i[txg_base + ${N * N}u + u32(c.y * ${CN} + c.x)].x); }
fn txg_cb(p: vec2f) -> f32 { let i = vec2i(floor(p)); let f = fract(p); return mix(mix(txg_c(i), txg_c(i + vec2i(1, 0)), f.x), mix(txg_c(i + vec2i(0, 1)), txg_c(i + vec2i(1, 1)), f.x), f.y); }
@compute @workgroup_size(8, 8, 1) fn txg_main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= ${TILE}u || g.y >= ${TILE}u) { return; }
  let j = txg_j[g.z]; txg_base = g.z * ${S}u;
  let i = vec2i(g.xy) + ${apron}; let e = txg_i[txg_base + u32(i.y * ${N} + i.x)];
  let h = bitcast<f32>(e.x); let t = j.d.x;
  // one-texel differences, as the live host takes them
  let sl = clamp(vec2f(txg_h(i + vec2i(1, 0)) - h, txg_h(i + vec2i(0, 1)) - h) / t * j.d.z, vec2f(-16.0), vec2f(16.0));
  // a little pre-sharpening makes up for bilinear filtering
  let n0 = txg_at(i + vec2i(1, 0)); let n1 = txg_at(i - vec2i(1, 0)); let n2 = txg_at(i + vec2i(0, 1)); let n3 = txg_at(i - vec2i(0, 1));
  let b0 = unpack4x8unorm(e.z); let k0 = unpack4x8unorm(e.y);
  let bm = (unpack4x8unorm(n0.z) + unpack4x8unorm(n1.z) + unpack4x8unorm(n2.z) + unpack4x8unorm(n3.z)) * 0.25;
  let km = (unpack4x8unorm(n0.y) + unpack4x8unorm(n1.y) + unpack4x8unorm(n2.y) + unpack4x8unorm(n3.y)) * 0.25;
  let c0 = saturate(k0 + (k0 - km) * ${F(L.sharp)}); let b = saturate(b0 + (b0 - bm) * ${F(L.sharp)});
  let ca = vec4f(c0.rgb * 2.0, c0.a - 0.5);
  let vr = bitcast<f32>(e.w); let hn = clamp(h / j.d.y, -1.0, 1.0);
  var sh = 1.0;
  ${
    coarse
      ? `let run = length(j.e.xy);
  if (j.d.w > 0.0 && run > 1e-3 && j.e.z > 0.0) {
    let dir = j.e.xy / run; let rise = j.e.z / run; var occ = 0.0;
    let near = min(j.d.w, ${apron}.0 * t);
    for (var k = 1; k <= 6; k++) {
      let u = f32(k) / 6.0; let a = max(near * u * u, t * f32(k) * 0.75);
      if (a > near + 0.5 * t) { break; }
      occ = max(occ, saturate((txg_hb(vec2f(i) + dir * (a / t)) - h - rise * a) / max(a * 0.15, t)));
    }
    if (j.e.w > 0.0) {
      let cs = j.e.w; let here = (vec2f(g.xy) - ${BORDER}.0 + 0.5 - ${PAGE / 2}.0) * t / cs - dir * ${OFF}.0 + ${CN / 2}.0 - 0.5;
      let h0 = max(h, txg_cb(here) - cs * 0.1);
      let far = min(j.d.w, cs * ${2 * OFF}.0);
      for (var k = 1; k <= 8; k++) {
        let u = f32(k) / 8.0; let a = mix(near, far, u * u);
        occ = max(occ, saturate((txg_cb(here + dir * (a / cs)) - h0 - rise * a) / max(a * 0.15, t)));
      }
    }
    sh = 1.0 - occ;
  }`
      : ''
  }
  let o = j.o.xy + vec2i(g.xy);
  ${out.join('\n  ')}
}`
  );
}

export async function compile(dev, code, layout, label, entry = 'txg_main') {
  const P = GPUDevice.prototype;
  dev.pushErrorScope('validation');
  const module = P.createShaderModule.call(dev, { code, label });
  const err = await dev.popErrorScope();
  if (err) {
    let msg = err.message;
    try {
      const info = await module.getCompilationInfo();
      const lines = code.split('\n');
      const m = info.messages.filter((m) => m.type === 'error');
      if (m.length)
        msg = m
          .slice(0, 3)
          .map((m) => `${m.message} [${(lines[m.lineNum - 1] || '').trim().slice(0, 100)}]`)
          .join(' | ');
    } catch {}
    throw new Error(msg);
  }
  const mk = (e) => P.createComputePipelineAsync.call(dev, { label, layout, compute: { module, entryPoint: e } });
  return Array.isArray(entry) ? Promise.all(entry.map(mk)) : mk(entry);
}

const JW = 20,
  PER = 32;
const word = (p) => ((p.slot + 1) | (Math.round(Math.min(p.fade, p.w) * 255) << 16)) >>> 0;
export class Pool {
  constructor(dev, { name, L, apron = 1, maps = null, coarse = false, batch = 32 }) {
    Object.assign(this, { dev, name, L, apron, maps, coarse });
    this.cap = Math.min(L.max, L.per * L.layers);
    this.bytes = L.bytes + WORDS * 16;
    this.buf = dev.createBuffer({
      label: 'tex ' + name,
      size: WORDS * 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.cpu = new ArrayBuffer(WORDS * 16);
    this.u = new Uint32Array(this.cpu);
    this.f = new Float32Array(this.cpu);
    this.batch = batch;
    this.N = L.tile + 2 * apron;
    this.scratch = dev.createBuffer({
      label: 'tex scratch',
      size: (this.N * this.N + (coarse ? CN * CN : 0)) * 16 * this.batch,
      usage: GPUBufferUsage.STORAGE,
    });
    this.jstride = Math.ceil((this.batch * JW * 4) / 256) * 256;
    this.jobs = dev.createBuffer({
      label: 'tex jobs',
      size: this.jstride * PER,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.jb = new ArrayBuffer(this.jstride * PER);
    this.ji = new Int32Array(this.jb);
    this.ju = new Uint32Array(this.jb);
    this.jf = new Float32Array(this.jb);
    const C = 4,
      ro = (b) => ({ binding: b, visibility: C, buffer: { type: 'read-only-storage' } }),
      rw = (b) => ({ binding: b, visibility: C, buffer: { type: 'storage' } });
    this.gl = dev.createBindGroupLayout({
      entries: [
        ro(0),
        rw(1),
        ...(maps
          ? [
              { binding: 2, visibility: C, texture: { viewDimension: '2d-array' } },
              { binding: 3, visibility: C, sampler: {} },
            ]
          : []),
      ],
    });
    const st = (b) => ({
      binding: b,
      visibility: C,
      storageTexture: { access: 'write-only', format: 'rgba8unorm', viewDimension: '2d-array' },
    });
    this.dl = dev.createBindGroupLayout({ entries: [ro(0), ro(1), st(2), ...(L.side ? [st(3)] : [])] });
    if (L.side) {
      const t = dev.createTexture({
        label: 'tex side',
        size: [L.ssize, L.ssize, L.layers],
        format: 'rgba8unorm',
        usage: 4 | 8,
      });
      this.side = t.createView({ dimension: '2d-array' });
    }
    this.smp = dev.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
    });
    this.groups = [];
    if (!L.shared) {
      this.tex = dev.createTexture({
        label: 'tex atlas',
        size: [L.size, L.size, L.layers * L.planes],
        format: 'rgba8unorm',
        usage: 4 | 8,
      });
      this.attach(this.tex);
      this.view = this.tex.createView({ dimension: '2d-array' });
    }
    this.ready = compile(
      dev,
      derWGSL(apron, L, coarse),
      dev.createPipelineLayout({ bindGroupLayouts: [this.dl] }),
      'tex derive',
    ).then((p) => {
      this.der = p;
    });
    this.ready.catch(() => {});
    this.parts = [];
    this.mats = [];
    this.slots = new Array(this.cap).fill(null);
    this.map = new Map();
    this.fading = new Set();
    this.frame = 0;
    this.st = { generated: 0, total: 0, pending: 0, bias: 0 };
    this.ms = (0.01 * (L.page * L.page)) / 1024;
    this.clear();
  }
  attach(tex) {
    this.store = tex.createView({ dimension: '2d-array', baseMipLevel: 0, mipLevelCount: 1 });
    this.groups = [];
  }
  group(b) {
    if (this.groups[b]) return this.groups[b];
    const jb = { binding: 0, resource: { buffer: this.jobs, offset: b * this.jstride, size: this.jstride } };
    const g = [jb, { binding: 1, resource: { buffer: this.scratch } }];
    if (this.maps) g.push({ binding: 2, resource: this.maps.view }, { binding: 3, resource: this.smp });
    return (this.groups[b] = {
      g: this.dev.createBindGroup({ layout: this.gl, entries: g }),
      d: this.dev.createBindGroup({
        layout: this.dl,
        entries: [
          jb,
          { binding: 1, resource: { buffer: this.scratch } },
          { binding: 2, resource: this.store },
          ...(this.side ? [{ binding: 3, resource: this.side }] : []),
        ],
      }),
    });
  }
  async material(name, M, parts, sun, mi = 0) {
    const S = M.SPEC,
      texel = S.texel || 0.00025,
      reach = S.reach || 0.008;
    const m = {
      name,
      texel,
      depth: S.depth || 0.01,
      ns: S.normalStrength ?? 1,
      reach,
      sr: sun ? S.shadowReach || 0.02 : 0,
      sun: sun || [0, 0, 0],
      top: Math.max(1, Math.min(13, Math.ceil(Math.log2(reach / texel) + this.L.shift + 0.5))),
    };
    m.bits = (this.L.chans[mi] || []).reduce((b, c) => b | (1 << CH.indexOf(c)), 0);
    m.parts = parts;
    m.gi = mi;
    const r = await compile(
      this.dev,
      genWGSL(M.GEN, !!this.maps, this.apron, this.coarse, this.L),
      this.dev.createPipelineLayout({ bindGroupLayouts: [this.gl] }),
      'tex ' + name,
      this.coarse ? ['txg_main', 'txg_far'] : 'txg_main',
    );
    if (this.coarse) [m.pipe, m.far] = r;
    else m.pipe = r;
    for (const p of parts) {
      this.parts[p] = m;
      this.f[8 + p] = Math.log2(texel);
      this.f[12 + p] = reach;
      this.f[16 + p] = m.top;
      this.u[20 + p] = m.bits;
    }
    this.mats.push(m);
    this.dirty = true;
    return m;
  }
  setRanges(a, b) {
    [a, b].forEach((list, k) => {
      list.slice(0, RANGES / 2).forEach((r, i) => this.u.set(r, (HEAD + (k * RANGES) / 2 + i) * 4));
      this.f[5 + k] = Math.min(list.length, RANGES / 2);
    });
    this.dirty = true;
  }
  setHost(v) {
    this.f.set(v.slice(0, 32), 32);
    this.hd = true;
    this.flush();
  }
  setMerge(v) {
    if (this.f[7] !== v) {
      this.f[7] = v;
      this.hd = true;
    }
  }
  setHead(k, debug, bias) {
    if (this.f[0] !== Math.fround(k) || this.f[1] !== debug || this.f[2] !== Math.fround(bias)) {
      this.f[0] = k;
      this.f[1] = debug;
      this.f[2] = bias;
      this.hd = true;
    }
  }
  flush() {
    if (this.dirty) {
      this.dirty = this.hd = false;
      this.dev.queue.writeBuffer(this.buf, 0, this.cpu);
    } else if (this.hd) {
      this.hd = false;
      this.dev.queue.writeBuffer(this.buf, 0, this.cpu, 0, HEAD * 16);
    }
  }
  learn(n) {
    if (n < 200 || this.timing || (this.timed || 0) > 8) return;
    const q = this.dev.queue,
      t = performance.now();
    this.timing = true;
    q.onSubmittedWorkDone().then(
      () => {
        this.timing = false;
        this.timed = (this.timed || 0) + 1;
        const v = Math.min(0.5, Math.max(0.003, (performance.now() - t) / n));
        this.best = Math.min(this.best || 1, v);
        this.ms = Math.min(0.2, this.best);
      },
      () => {
        this.timing = false;
      },
    );
  }
  static key(s, l, x, y) {
    return s * 16 + l + ',' + x + ',' + y;
  }
  run(list) {
    if (!list.length) return;
    list.sort((a, b) => (a.m === b.m ? 0 : a.m.name < b.m.name ? -1 : 1));
    const L = this.L;
    for (let i = 0; i < list.length;) {
      const enc = this.dev.createCommandEncoder({ label: 'tex fill' }),
        pass = enc.beginComputePass();
      let b = 0;
      for (; b < PER && i < list.length; b++) {
        const m = list[i].m;
        let n = 0,
          far = false;
        while (n < this.batch && i < list.length && list[i].m === m) {
          const p = list[i++],
            o = (b * this.jstride) / 4 + n * JW,
            t = m.texel * 2 ** p.l;
          let cs = 0;
          if (this.coarse && m.sr > this.apron * t * 1.5) {
            cs = Math.max(t * CS, m.sr / (2 * OFF));
            far = true;
          }
          this.ji[o] = p.x;
          this.ji[o + 1] = p.y;
          this.ji[o + 2] = p.slot;
          this.ji[o + 3] = p.part;
          this.jf[o + 4] = t;
          this.jf[o + 5] = m.depth;
          this.jf[o + 6] = m.ns;
          this.jf[o + 7] = m.sr;
          this.jf[o + 8] = m.sun[0];
          this.jf[o + 9] = m.sun[1];
          this.jf[o + 10] = m.sun[2];
          this.jf[o + 11] = cs;
          const k = p.slot % L.per;
          this.ji[o + 12] = (k % L.grid) * L.tile;
          this.ji[o + 13] = Math.floor(k / L.grid) * L.tile;
          this.ji[o + 14] = L.base + Math.floor(p.slot / L.per);
          const pm = this.partMap ? this.partMap(p) : null;
          if (pm) {
            this.ji[o + 3] = pm.a;
            this.ji[o + 15] = pm.b + 1;
            this.ju[o + 16] = pm.m0;
            this.ju[o + 17] = pm.m1;
          } else {
            this.ji[o + 15] = 0;
            this.ju[o + 16] = 0;
            this.ju[o + 17] = 0;
          }
          this.ju[o + 18] = m.bits;
          this.ju[o + 19] = 0;
          n++;
        }
        const G = this.group(b);
        pass.setPipeline(m.pipe);
        pass.setBindGroup(0, G.g);
        pass.dispatchWorkgroups(Math.ceil(this.N / 8), Math.ceil(this.N / 8), n);
        if (far) {
          pass.setPipeline(m.far);
          pass.setBindGroup(0, G.g);
          pass.dispatchWorkgroups(Math.ceil(CN / 8), Math.ceil(CN / 8), n);
        }
        pass.setPipeline(this.der);
        pass.setBindGroup(0, G.d);
        pass.dispatchWorkgroups(Math.ceil(L.tile / 8), Math.ceil(L.tile / 8), n);
      }
      pass.end();
      this.dev.queue.writeBuffer(this.jobs, 0, this.jb, 0, b * this.jstride);
      this.dev.queue.submit([enc.finish()]);
    }
    this.st.total += list.length;
    this.learn(list.length);
  }
  table() {
    const u = this.u;
    u.fill(0, TAB0 * 4, WORDS * 4);
    let lo = 13;
    for (const p of this.map.values()) {
      if (!p.show) continue;
      const s = ((p.s << 4) | p.l) >>> 0,
        x = p.x >>> 0,
        y = p.y >>> 0;
      let h = hashJS(s, x, y);
      p.at = -1;
      for (let i = 0; i < PROBE; i++) {
        const o = (TAB0 + h) * 4;
        if (!u[o + 3]) {
          u[o] = s;
          u[o + 1] = x;
          u[o + 2] = y;
          u[o + 3] = word(p);
          p.at = o;
          break;
        }
        h = (h + 1) & (TAB - 1);
      }
      if (p.at >= 0 && p.l < lo) lo = p.l;
    }
    this.f[3] = lo;
    this.dirty = true;
    this.evicted = false;
  }
  alloc(d, want) {
    let slot = this.free.pop();
    if (slot === undefined) {
      if (!this.victims)
        this.victims = this.slots.filter((p) => p && !want.has(p.key)).sort((a, b) => b.used - a.used || a.l - b.l);
      const v = this.victims.pop();
      if (!v) return null;
      if (v.show) this.evicted = true;
      this.map.delete(v.key);
      this.fading.delete(v);
      slot = v.slot;
    }
    const p = {
      key: d.key,
      s: d.s,
      part: d.part,
      l: d.l,
      x: d.x,
      y: d.y,
      m: this.parts[d.part],
      slot,
      used: this.frame,
      fade: 1,
      w: d.w ?? 1,
      show: true,
    };
    this.slots[slot] = p;
    this.map.set(p.key, p);
    return p;
  }
  settle(want, limit = Infinity) {
    this.frame++;
    this.victims = null;
    this.fading.clear();
    const jobs = [],
      later = [];
    for (const p of this.map.values()) {
      p.fade = 1;
      p.show = want.has(p.key);
    }
    for (const d of want.values()) {
      let p = this.map.get(d.key);
      if (!p) {
        if (jobs.length >= limit) {
          later.push(d);
          continue;
        }
        p = this.alloc(d, want);
        if (!p) continue;
        jobs.push(p);
      }
      p.used = this.frame;
      p.show = true;
      p.w = d.w ?? 1;
    }
    this.run(jobs);
    this.st.generated = jobs.length;
    this.st.pending = later.length;
    this.table();
    this.flush();
    this.later = later;
    return jobs.length;
  }
  touch(want) {
    let changed = false;
    for (const d of want.values()) {
      const p = this.map.get(d.key);
      if (!p) continue;
      p.used = this.frame;
      const w = d.w ?? 1;
      if (w !== p.w) {
        p.w = w;
        if (p.at >= 0 && p.show) {
          this.u[p.at + 3] = word(p);
          this.dirty = true;
        }
      }
      if (!p.show) {
        p.show = true;
        changed = true;
      }
    }
    if (changed) this.table();
  }
  stream(list, want, dt, fadeT = 0.15) {
    this.frame++;
    this.victims = null;
    let changed = false;
    for (const p of this.fading) {
      p.fade = Math.min(1, p.fade + dt / fadeT);
      if (p.fade >= 1) this.fading.delete(p);
      if (p.at >= 0 && p.show) {
        this.u[p.at + 3] = word(p);
        this.dirty = true;
      }
    }
    const jobs = [];
    for (const d of list) {
      if (this.map.has(d.key)) continue;
      const p = this.alloc(d, want);
      if (!p) break;
      p.fade = d.now ? 1 : 0.25;
      if (p.fade < 1) this.fading.add(p);
      jobs.push(p);
      changed = true;
    }
    this.run(jobs);
    this.st.generated = jobs.length;
    if (changed) this.table();
    this.flush();
  }
  prepare(list, want, ahead) {
    this.frame++;
    this.victims = null;
    this.evicted = false;
    const jobs = [];
    const keep = { has: (k) => want.has(k) || ahead.has(k) };
    for (const d of list) {
      if (this.map.has(d.key)) continue;
      const p = this.alloc(d, keep);
      if (!p) break;
      p.show = false;
      jobs.push(p);
    }
    this.run(jobs);
    this.st.generated = jobs.length;
    if (this.evicted) {
      this.table();
      this.flush();
    }
    return jobs.length;
  }
  clear() {
    this.map.clear();
    this.fading.clear();
    this.slots.fill(null);
    this.free = [];
    for (let i = this.cap - 1; i >= 0; i--) this.free.push(i);
    this.st.pending = 0;
    this.table();
    this.flush();
  }
  stats() {
    const levels = [];
    let shown = 0;
    for (const p of this.map.values())
      if (p.show) {
        shown++;
        levels[p.l] = (levels[p.l] || 0) + 1;
      }
    return {
      poolMB: +(this.bytes / 1048576).toFixed(1),
      usedMB: +(((this.map.size / this.cap) * this.L.bytes) / 1048576).toFixed(1),
      pages: shown,
      cached: this.map.size,
      capacity: this.cap,
      levels: Array.from(levels, (v) => v || 0),
      generated: this.st.generated,
      totalGenerated: this.st.total,
      pending: this.st.pending,
      bias: +this.st.bias.toFixed(2),
      pageMs: +(this.ms || 0).toFixed(4),
      channels: this.L.slots.map((q) => q.join('/')).join(' '),
    };
  }
}
export const rangeWGSL = /* wgsl */ `
fn txh_item(vi: u32, dense: bool) -> u32 {
  let H = txh_h(1u); let n = u32(select(H.y, H.z, dense)); let o = ${HEAD}u + select(0u, ${RANGES / 2}u, dense); var lo = 0u; var hi = n;
  while (lo < hi) { let m = (lo + hi) / 2u; if (txh_b[o + m].x <= vi) { lo = m + 1u; } else { hi = m; } }
  if (lo == 0u) { return 0u; } return txh_b[o + lo - 1u].y;
}`;
