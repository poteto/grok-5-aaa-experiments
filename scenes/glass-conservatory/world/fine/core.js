import { LIB } from './lib.js';

export const PAGE = 128,
  BORDER = 4,
  INNER = 120,
  PER = 8,
  PERL = 64;
const MARGIN = 12,
  GEN = PAGE + 2 * MARGIN;
export const T0 = 48;
export const TSIZE = 4096;
const HDR = 16;
const BLEND = 0.25;
const CH = 2;

export function layout(families) {
  const gens = [],
    charts = [];
  for (const F of families) {
    for (const g of F.gens || [])
      gens.push({
        slope: 1.5,
        cav: 0.5,
        cavR: 0.003,
        fourth: 'metal',
        depth: 0.005,
        cost: 1,
        ...g,
        fam: F.name,
        i: gens.length,
      });
    for (const c of F.charts || []) {
      const g = gens.find((x) => x.name === c.gen);
      if (!g) throw new Error('fine: no generator ' + c.gen);
      const C = { levels: 5, part: 0, bias: 0, ...c, g, id: charts.length, fam: F.name };
      if (C.tile) {
        const top = C.top || 1;
        C.texel = C.tile / (INNER * top * 2 ** (C.levels - 1));
        C.wins = Array.from({ length: C.levels }, (_, l) => top * 2 ** (C.levels - 1 - l));
      } else C.wins = Array.from({ length: C.levels }, (_, l) => (Array.isArray(c.win) ? c.win[l] : c.win) || 16);
      charts.push(C);
    }
  }
  let at = T0 + HDR;
  const stride = CH + Math.max(1, ...charts.map((c) => c.levels));
  for (const C of charts) {
    C.hdr = at;
    at += stride;
  }
  for (const C of charts) {
    C.tab = C.wins.map((w) => {
      const a = at;
      at += Math.ceil((w * w) / 4);
      return a;
    });
  }
  if (at > TSIZE) throw new Error('fine: page table too large ' + at);
  return { gens, charts, end: at, stride };
}

const f = (v) => {
  const s = (+v).toPrecision(7);
  return /[.e]/.test(s) ? s : s + '.0';
};

export function sampleWgsl(L, use = '') {
  const has = (n) => !use || use.includes(n + '(');
  return /* wgsl */ `
${L.charts.map((c) => `const FT_${c.name}: i32 = ${c.id};`).join('\n')}
struct FtS { color: vec3f, rough: f32, slope: vec2f, cavity: f32, extra: f32, k: f32, level: f32 };
fn ftG(i: i32) -> vec4f { return srfB[${T0} + i]; }

fn ftQ() -> vec4f { return srfB[${T0 + 1}]; }

fn ftQ2() -> vec4f { return srfB[${T0 + 15}]; }

fn ftSave() -> vec2f { return srfB[${T0 + 14}].zw; }

fn ftBlend(x: f32) -> f32 { let b = ${f(BLEND)} + 0.5 * ftSave().x; return saturate((x - b) / (1.0 - b)); }
fn ftK(i: i32) -> f32 { return srfB[${T0 + 2} + i / 4][i % 4]; }
fn ftNone() -> FtS { return FtS(vec3f(1.0), 0.0, vec2f(0.0), 1.0, 0.0, 0.0, 99.0); }

fn ftFix() -> f32 { let h = srfB[${T0 + 14}].y; return select(1.0, F.viewport.y / max(h, 1.0), h > 0.0); }
fn ftFoot(dx: vec2f, dy: vec2f) -> f32 {
  let a = length(dx); let b = length(dy); return max(min(a, b), max(a, b) * 0.25) * ftFix();
}
fn ftLevel(id: i32, fp: f32) -> f32 { let h = srfB[ftHdr(id)]; return log2(max(fp, 1e-7) / h.x) + h.w + srfB[${T0}].y; }
fn ftHdr(id: i32) -> i32 { return ${T0 + HDR} + id * ${L.stride || 3}; }

fn ftFind(hd: i32, l: i32, p: vec2f, t0: f32, tiled: bool) -> vec2f {
  let W = srfB[hd + ${CH} + l]; let n = i32(W.z); if (n <= 0) { return vec2f(-1.0, 0.0); }
  let q = p / (t0 * ${INNER}.0 * exp2(f32(l))); let c = floor(q); let r = c - W.xy;
  if (any(r < vec2f(0.0)) || any(r >= vec2f(W.z))) { return vec2f(-1.0, 0.0); }
  let m = ((vec2i(c) % n) + n) % n; let i = m.y * n + m.x;
  let e = srfB[i32(W.w) + (i >> 2u)][i & 3];
  if (e < 1.0) { return vec2f(-1.0, 0.0); }
  let s = floor(e / 256.0); var w = (e - s * 256.0) / 255.0;
  if (!tiled) { let m2 = min(r, W.z - r); w *= saturate(min(m2.x, m2.y) * 1.5); }
  return vec2f(s, w);
}
fn ftAt(slot: f32, l: i32, p: vec2f, t0: f32) -> vec3f {
  let s = i32(slot); let lay = i32(srfB[${T0}].z) + (s >> 6u) * 2; let k = s & ${PERL - 1};
  let q = fract(p / (t0 * ${INNER}.0 * exp2(f32(l))));
  return vec3f((vec2f(f32(k & ${PER - 1}), f32(k >> 3u)) * ${PAGE}.0 + ${BORDER}.0 + q * ${INNER}.0) / 1024.0, f32(lay));
}

fn ftSample(id: i32, p0: vec2f, fp: f32) -> FtS {
  var o = ftNone();
  let G = srfB[${T0}]; if (G.x <= 0.0) { return o; }
  let hd = ftHdr(id); let h = srfB[hd]; let h2 = srfB[hd + 1];
  if (h2.w <= 0.0) { return o; }
  let nl = i32(h.y);
  var lv = log2(max(fp, 1e-7) / h.x) + h.w + G.y;
  let top = h.y - 1.0;
  let out_ = 1.0 - smoothstep(top, top + 1.0, lv - srfB[${T0 + 14}].x);
  if (out_ <= 0.0) { return o; }
  lv = clamp(max(lv, h2.x), 0.0, top);
  let tiled = h2.y > 0.0;
  var p = p0; if (tiled) { p = fract(p0 / h2.y) * h2.y; }
  var l = min(i32(floor(lv)), nl - 1); var fr = select(ftBlend(lv - f32(l)), 0.0, l == nl - 1);
  var A = ftFind(hd, l, p, h.x, tiled);
  while (A.x < 0.0 && l < nl - 1) { l++; fr = 0.0; A = ftFind(hd, l, p, h.x, tiled); }
  if (A.x < 0.0) { return o; }
  let w = mix(1.0, fr, A.y); var ka = 1.0;
  let ta = ftAt(A.x, l, p, h.x);
  var c0 = textureSampleLevel(srfTex, linSamp, ta.xy, i32(ta.z), 0.0);
  var c1 = textureSampleLevel(srfTex, linSamp, ta.xy, i32(ta.z) + 1, 0.0);
  if (w > 0.004) {
    var l2 = l + 1; var B = vec2f(-1.0, 0.0);
    while (l2 < nl) { B = ftFind(hd, l2, p, h.x, tiled); if (B.x >= 0.0) { break; } l2++; }
    if (B.x >= 0.0) { let tb = ftAt(B.x, l2, p, h.x);
      c0 = mix(c0, textureSampleLevel(srfTex, linSamp, tb.xy, i32(tb.z), 0.0), w);
      c1 = mix(c1, textureSampleLevel(srfTex, linSamp, tb.xy, i32(tb.z) + 1, 0.0), w); ka = mix(1.0, B.y, w);
    }
    else { ka = 1.0 - w; }
  }
  o.k = ka * out_ * G.x * h2.w;
  o.level = f32(l) + w;
  o.color = mix(vec3f(1.0), c0.rgb * 2.0, o.k);
  o.rough = (c0.a - 0.5) * o.k;
  let sl = c1.xy * 2.0 - 1.0;
  o.slope = sl * abs(sl) * h.z * o.k;
  o.cavity = mix(1.0, c1.z, o.k);
  o.extra = c1.w * o.k;
  if (G.w > 0.5) { let t = o.level * 0.9; o.color = 0.6 + 0.5 * cos(vec3f(0.0, 2.0, 4.0) + t); }
  return o;
}
${
  has('ftTile')
    ? `
//
fn ftTileAt(hd: i32, l: i32, u: vec2f, lay0: f32) -> vec3f {
  let W = srfB[hd + ${CH} + l]; let q = u * W.z; let c = min(floor(q), vec2f(W.z - 1.0));
  let i = i32(c.y * W.z + c.x); let s = i32(srfB[i32(W.w) + (i >> 2u)][i & 3]) >> 8u; let k = s & ${PERL - 1};
  return vec3f((vec2f(f32(k & ${PER - 1}), f32(k >> 3u)) * ${PAGE}.0 + ${BORDER}.0 + (q - c) * ${INNER}.0) / 1024.0, lay0 + f32((s >> 6u) * 2));
}
fn ftTile(id: i32, p: vec2f, fp: f32) -> FtS {
  var o = ftNone();
  let G = srfB[${T0}]; let hd = ftHdr(id); let h = srfB[hd]; let h2 = srfB[hd + 1];
  if (G.x <= 0.0 || h2.w <= 0.0) { return o; }
  var lv = log2(max(fp, 1e-7) / h.x) + h.w + G.y; let top = h.y - 1.0;
  o.k = (1.0 - smoothstep(top, top + 1.0, lv - srfB[${T0 + 14}].x)) * G.x * h2.w;
  if (o.k <= 0.0) { return ftNone(); }
  lv = clamp(max(lv, h2.x), 0.0, top);
  let l = i32(lv); let w = select(ftBlend(lv - f32(l)), 0.0, lv >= top);
  let u = fract(p * h2.z); let a = ftTileAt(hd, l, u, G.z);
  var c0 = textureSampleLevel(srfTex, linSamp, a.xy, i32(a.z), 0.0);
  var c1 = textureSampleLevel(srfTex, linSamp, a.xy, i32(a.z) + 1, 0.0);
  if (w > 0.004) { let b = ftTileAt(hd, l + 1, u, G.z);
    c0 = mix(c0, textureSampleLevel(srfTex, linSamp, b.xy, i32(b.z), 0.0), w);
    c1 = mix(c1, textureSampleLevel(srfTex, linSamp, b.xy, i32(b.z) + 1, 0.0), w);
}
  o.level = f32(l) + w;
  o.color = mix(vec3f(1.0), c0.rgb * 2.0, o.k); o.rough = (c0.a - 0.5) * o.k;
  let sl = c1.xy * 2.0 - 1.0; o.slope = sl * abs(sl) * h.z * o.k; o.cavity = mix(1.0, c1.z, o.k); o.extra = c1.w * o.k;
  if (G.w > 0.5) { o.color = 0.6 + 0.5 * cos(vec3f(0.0, 2.0, 4.0) + o.level * 0.9); }
  return o;
}`
    : ''
}
${
  has('ftMarch')
    ? `
//
struct FtH { hd: i32, l: i32, t0: f32, per: f32, lay: f32, sc: f32, k: f32, l2: i32, w: f32 };
fn ftHold(id: i32, p: vec2f, fp: f32, sc: f32) -> FtH {
  var o = FtH(0, 0, 1.0, 0.0, 0.0, sc, 0.0, 0, 0.0);
  let G = srfB[${T0}]; let hd = ftHdr(id); let h = srfB[hd]; let h2 = srfB[hd + 1];
  if (G.x <= 0.0 || h2.w <= 0.0) { return o; }
  let nl = i32(h.y);
  let lv = clamp(max(log2(max(fp, 1e-7) / h.x) + h.w + G.y - srfB[${T0 + 14}].x + 0.5, h2.x), 0.0, h.y - 1.0);
  var l = i32(lv);
  o = FtH(hd, l, h.x, h2.z, G.z, sc, G.x * h2.w, l, 0.0);
  let fr = select(smoothstep(0.55, 1.0, lv - f32(l)), 0.0, l >= nl - 1);
  if (h2.y <= 0.0) { var A = ftFind(hd, l, p, h.x, false); var w = fr;
    while (A.x < 0.0 && l < nl - 1) { l++; w = 0.0; A = ftFind(hd, l, p, h.x, false); }
    o.l = l; o.l2 = l; o.k *= select(0.0, 1.0, A.x >= 0.0);
    if (A.x >= 0.0) { w = mix(1.0, w, A.y);
      if (w > 0.01) { var l2 = l + 1; var B = vec2f(-1.0, 0.0);
        while (l2 < nl) { B = ftFind(hd, l2, p, h.x, false); if (B.x >= 0.0) { break; } l2++; }
        if (B.x >= 0.0) {
          o.l2 = l2; o.w = w * B.y; if (o.w > 0.99) { o.l = l2; o.w = 0.0; }
        } else { o.k *= A.y; }
        }
        }
        }
  else { o.l2 = min(l + 1, nl - 1); o.w = fr; }
  return o;
}
fn ftHeightAt(o: FtH, l: i32, p: vec2f, dflt: f32) -> f32 {
  var a: vec3f;
  if (o.per > 0.0) {
    let W = srfB[o.hd + ${CH} + l]; let q = fract(p * o.per) * W.z; let c = min(floor(q), vec2f(W.z - 1.0));
    let i = i32(c.y * W.z + c.x); let s = i32(srfB[i32(W.w) + (i >> 2u)][i & 3]) >> 8u; let k = s & ${PERL - 1};
    a = vec3f((vec2f(f32(k & ${PER - 1}), f32(k >> 3u)) * ${PAGE}.0 + ${BORDER}.0 + (q - c) * ${INNER}.0) / 1024.0, o.lay + f32((s >> 6u) * 2));
  } else { let A = ftFind(o.hd, l, p, o.t0, false); if (A.x < 0.0) { return dflt; } a = ftAt(A.x, l, p, o.t0); }
  let a0 = textureSampleLevel(srfTex, linSamp, a.xy, i32(a.z), 0.0).a;
  return saturate(select(a0 * o.sc, (a0 - 0.2) * 2.5, o.sc > 1.5));
}
fn ftHeight(o: FtH, p: vec2f, dflt: f32) -> f32 {
  var h = 0.0;
  for (var i = 0; i < select(1, 2, o.w > 0.01); i++) {
    let v = ftHeightAt(o, select(o.l, o.l2, i == 1), p, dflt);
    if (i == 0) { h = v; } else { h = mix(h, v, o.w); } }
  return h;
}

fn ftMarch(o: FtH, p: vec2f, v: vec3f, sun: vec3f, depth: f32, mid: f32, n: i32, lit: f32) -> vec4f {
  let run = -v.xy / max(v.z, 0.4) * depth;
  let st = 1.0 / f32(n);
  var z = 0.0; var d = 1.0 - ftHeight(o, p - run * mid, mid); var prev = d;
  for (var i = 0; i < n; i++) {
    if (z >= d) { break; }
    prev = d - z; z += st; d = 1.0 - ftHeight(o, p + run * (z - mid), mid);
  }
  let aft = z - d; let hit = select(z - st * aft / max(aft + prev, 1e-4), 0.0, z <= 0.0);
  let off = run * (hit - mid); let q = p + off; let h0 = 1.0 - hit;
  var sh = 0.0; var occ = 0.0;
  let top = max(1.0 - h0, 0.05);
  if (lit > 0.0 && sun.z > 0.03) { let sr = sun.xy / max(sun.z, 0.2) * depth; let m = max(n / 2, 2);
    for (var i = 1; i <= m; i++) { let x = f32(i) / f32(m); let r = top * x * (0.4 + 0.6 * x) + 0.02;
      sh = max(sh, saturate((ftHeight(o, q + sr * r, h0) - h0 - r) * 8.0) * (1.0 - 0.4 * x));
}
    sh *= lit * smoothstep(0.03, 0.08, sun.z);
}
  for (var i = 0; i < 4; i++) { let a = f32(i) * 1.5708 + 0.6; let r = depth * (0.6 + 0.5 * f32(i & 1));
    occ += saturate((ftHeight(o, q + vec2f(cos(a), sin(a)) * r, h0) - h0) * depth / r);
}
  return vec4f(off, sh, occ * 0.25);
}`
    : ''
}
${
  has('ftBend')
    ? `//
fn ftBend(n: vec3f, t: vec3f, b: vec3f, g: vec2f) -> vec3f { let v = t * g.x + b * g.y; return normalize(n - (v - n * dot(v, n))); }`
    : ''
}
${
  has('ftAdd')
    ? `//
fn ftAdd(s: ptr<function, Surface>, shadow: f32, ind: f32, sp: f32) {
  if ((*s).aux.w == 2.0) { (*s).aux = vec4f(max((*s).aux.x, shadow), (*s).aux.y + ind, (*s).aux.z + sp, 2.0); }
  else if ((*s).aux.w == 0.0) { (*s).aux = vec4f(shadow, ind, sp, 2.0); }
}`
    : ''
}
${
  has('ftFrame')
    ? `
//
fn ftFrame(wp: vec3f, n: vec3f, q: vec2f) -> mat2x3f {
  let d1 = dpdx(wp); let d2 = dpdy(wp); let u1 = dpdx(q); let u2 = dpdy(q);
  let a2 = cross(d2, n); let a1 = cross(n, d1); let sg = select(1.0, -1.0, dot(d1, a2) < 0.0);
  let t = (a2 * u1.x + a1 * u2.x) * sg; let b = (a2 * u1.y + a1 * u2.y) * sg;
  return mat2x3f(t / max(length(t), 1e-20), b / max(length(b), 1e-20));
}`
    : ''
}
`;
}

const JOB = /* wgsl */ `
struct StJob { o: vec2f, texel: f32, per: f32, dst: vec2i, part: u32, idx: u32, sun: vec4f, k: vec4f, k2: vec4f };
`;
const BIND = /* wgsl */ `
@group(0) @binding(0) var<storage, read> st_jobs: array<StJob>;
@group(0) @binding(1) var<storage, read_write> st_tmp: array<vec4u>;
@group(0) @binding(2) var<storage, read> st_lay: array<vec4f>;
@group(0) @binding(3) var st_m0: texture_2d<f32>;
@group(0) @binding(4) var st_m1: texture_2d<f32>;
@group(0) @binding(5) var st_m2: texture_2d<f32>;
@group(0) @binding(6) var st_m3: texture_2d<f32>;
@group(0) @binding(7) var st_samp: sampler;
@group(0) @binding(8) var<uniform> st_R: array<vec4f, 5>;
`;

export function genWgsl(g) {
  return (
    JOB +
    BIND +
    /* wgsl */ `
var<private> st_J: StJob;
fn st_layout(i: u32) -> vec4f { return st_lay[min(i, arrayLength(&st_lay) - 1u)]; }
fn st_layoutCount() -> u32 { return u32(st_R[4].x); }

fn st_map(k: u32, p: vec2f) -> vec4f {
  let r = st_R[min(k, 3u)]; let uv = (p - r.xy) / (r.zw - r.xy);
  switch k { case 0u: { return textureSampleLevel(st_m0, st_samp, uv, 0.0); } case 1u: { return textureSampleLevel(st_m1, st_samp, uv, 0.0); }
    case 2u: { return textureSampleLevel(st_m2, st_samp, uv, 0.0); }
    default: { return textureSampleLevel(st_m3, st_samp, uv, 0.0); }
  }
}
fn st_mapLoad(k: u32, c: vec2i) -> vec4f {
  switch k { case 0u: { return textureLoad(st_m0, clamp(c, vec2i(0), vec2i(textureDimensions(st_m0)) - 1), 0); } case 1u: { return textureLoad(st_m1, clamp(c, vec2i(0), vec2i(textureDimensions(st_m1)) - 1), 0); }
    case 2u: {
      return textureLoad(st_m2, clamp(c, vec2i(0), vec2i(textureDimensions(st_m2)) - 1), 0);
    }
    default: {
      return textureLoad(st_m3, clamp(c, vec2i(0), vec2i(textureDimensions(st_m3)) - 1), 0);
    }
  }
}
` +
    LIB +
    g.wgsl +
    /* wgsl */ `
@compute @workgroup_size(8, 8) fn st_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${GEN}u || id.y >= ${GEN}u) { return; }
  st_J = st_jobs[id.z];
  var p = st_J.o + (vec2f(id.xy) - ${BORDER + MARGIN}.0 + 0.5) * st_J.texel;
  if (st_J.per > 0.0) { p = p - floor(p / st_J.per) * st_J.per; }
  let d = detail(p, st_J.texel, st_J.part);
  let a = d.rough + min(0.25, sqrt(max(d.variance, 0.0)) * 0.35);
  st_tmp[(st_J.idx * ${GEN}u + id.y) * ${GEN}u + id.x] = vec4u(pack4x8unorm(vec4f(d.color * 0.5, a + 0.5)), bitcast<u32>(d.height), pack2x16float(vec2f(saturate(d.cavity), saturate(d.metal))), 0u);
}`
  );
}

export const DERIVE =
  JOB +
  /* wgsl */ `
@group(0) @binding(0) var<storage, read> st_jobs: array<StJob>;
@group(0) @binding(1) var<storage, read> st_tmp: array<vec4u>;
@group(0) @binding(2) var st_out: texture_storage_2d_array<rgba8unorm, write>;
var<private> base: i32;
fn H(c: vec2i) -> f32 { let q = clamp(c, vec2i(0), vec2i(${GEN - 1})); return bitcast<f32>(st_tmp[base + q.y * ${GEN} + q.x].y); }
fn Hf(c: vec2f) -> f32 { return H(vec2i(round(c))); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let J = st_jobs[id.z]; base = i32(J.idx) * ${GEN * GEN};
  let c = vec2i(id.xy) + ${MARGIN}; let v = st_tmp[base + c.y * ${GEN} + c.x];
  let h = bitcast<f32>(v.y); let cm = unpack2x16float(v.z);
  let gx = (H(c + vec2i(1, 0)) - H(c - vec2i(1, 0))) * 0.5; let gy = (H(c + vec2i(0, 1)) - H(c - vec2i(0, 1))) * 0.5;
  let g = clamp(vec2f(gx, gy) / J.texel * J.k2.z / J.k.x, vec2f(-1.0), vec2f(1.0));
  let ge = sign(g) * sqrt(abs(g));
  var cav = cm.x;
  if (J.k.y > 0.0) {
    let R = clamp(J.k.z / J.texel, 1.5, ${MARGIN}.0);
    var occ = 0.0;
    for (var i = 0; i < 8; i++) { let a = f32(i) * 0.785398 + 0.3; let d = vec2f(cos(a), sin(a));
      let r1 = max(1.0, R * 0.4);
      let s1 = (Hf(vec2f(c) + d * r1) - h) / (r1 * J.texel); let s2 = (Hf(vec2f(c) + d * R) - h) / (R * J.texel);
      let s = max(s1, s2); occ += s / sqrt(1.0 + s * s);
    }
    cav *= saturate(1.0 - J.k.y * max(occ / 8.0, 0.0) * 2.0);
  }
  var ex = cm.y;
  if (J.k.w > 1.5) { ex = saturate(h / (2.0 * J.k2.x) + 0.5); }
  else if (J.k.w > 0.5) {
    ex = 0.0; let L = J.sun.xyz;
    if (L.z > 0.02) { let l2 = length(L.xy); let d = L.xy / max(l2, 1e-4); let rise = L.z / max(l2, 1e-3) * J.texel;
      for (var i = 1; i <= 8; i++) {
        let t = f32(i) * 1.4; let dh = Hf(vec2f(c) + d * t) - h - rise * t;
        ex = max(ex, saturate(dh / (J.texel * (0.3 + 0.15 * t))));
      }
    }
  }
  let o = J.dst + vec2i(id.xy); let lay = i32(J.k2.y);
  var c0 = unpack4x8unorm(v.x);
  let mode = floor(J.k2.w / 100.0); let dep = J.k2.w - mode * 100.0;
  if (mode > 1.5) { c0.a = select(0.2 + saturate(h / dep + 0.5) * 0.4, 0.6 + c0.a * 0.4, c0.a > 0.004); }
  else if (mode > 0.5) { c0.a = saturate(h / dep); }
  textureStore(st_out, o, lay, c0);
  textureStore(st_out, o, lay + 1, vec4f(ge * 0.5 + 0.5, cav, ex));
}`;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const nrm = (a) => {
    const l = Math.hypot(...a) || 1;
    return a.map((v) => v / l);
  },
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function viewOf(cam, w, h) {
  const f = nrm(sub(cam.target, cam.position)),
    r = nrm(cross(f, cam.up || [0, 1, 0])),
    u = cross(r, f),
    t = Math.tan(cam.fovY / 2);
  return { e: [...cam.position], f, r, u, ty: t, tx: (t * w) / h, px: (2 * t) / h };
}

function inView(V, c, rad, m = 1.15) {
  return inView3(V, c[0] - V.e[0], c[1] - V.e[1], c[2] - V.e[2], rad, m);
}
function inView3(V, x, y, w, rad, m = 1.15) {
  const z = x * V.f[0] + y * V.f[1] + w * V.f[2];
  if (z < -rad) return false;
  const zz = (z > 0 ? z : 0) * m,
    R = rad * 1.3;
  return (
    Math.abs(x * V.r[0] + y * V.r[1] + w * V.r[2]) <= zz * V.tx + R &&
    Math.abs(x * V.u[0] + y * V.u[1] + w * V.u[2]) <= zz * V.ty + R
  );
}

function groups(Q, n, N, cell = 2) {
  const M = new Map();
  let rmax = 0;
  for (let i = 0; i < Q.length; i += n) {
    const k =
      (Math.floor(Q[i] / cell) + 512) * 1048576 +
      (Math.floor(Q[i + 1] / cell) + 512) * 1024 +
      Math.floor(Q[i + 2] / cell) +
      512;
    let g = M.get(k);
    if (!g) M.set(k, (g = []));
    g.push(i);
    rmax = Math.max(rmax, Q[i + n - 1]);
  }
  const out = new Float32Array(Q.length),
    NN = N ? new Float32Array(Q.length / 2) : null,
    G = [];
  let o = 0;
  for (const g of M.values()) {
    let x = 0,
      y = 0,
      z = 0;
    for (const i of g) {
      x += Q[i];
      y += Q[i + 1];
      z += Q[i + 2];
    }
    x /= g.length;
    y /= g.length;
    z /= g.length;
    let r = 0;
    const s = o;
    for (const i of g) {
      r = Math.max(r, Math.hypot(Q[i] - x, Q[i + 1] - y, Q[i + 2] - z) + Q[i + n - 1]);
      out.set(Q.subarray ? Q.subarray(i, i + n) : Q.slice(i, i + n), o);
      if (NN) {
        NN[o / 2] = N[i / 2];
        NN[o / 2 + 1] = N[i / 2 + 1];
        NN[o / 2 + 2] = N[i / 2 + 2];
      }
      o += n;
    }
    G.push(x, y, z, r, s, o);
  }
  return { src: Q, Q: out, N: NN, G: Float64Array.from(G) };
}
const grouped = (c, Q, n) => (c.grp?.src === Q ? c.grp : (c.grp = groups(Q, n, n === 6 ? c.normals : null)));

export async function createStream(device, L, o) {
  const { texture, layer0, layers, table } = o;
  const U = GPUBufferUsage,
    TU = GPUTextureUsage,
    CS = GPUShaderStage.COMPUTE;
  const cap = (layers >> 1) * PERL,
    BATCH = 24;
  const own = [];
  const keep = (x) => (own.push(x), x);
  const tab = new Float32Array(L.end * 4);
  const jobs = new ArrayBuffer(BATCH * 80),
    jf = new Float32Array(jobs),
    ji = new Int32Array(jobs),
    ju = new Uint32Array(jobs);
  const jobBufs = L.gens.map(() =>
    keep(device.createBuffer({ size: BATCH * 80, usage: U.STORAGE | U.COPY_DST, label: 'fine-jobs' })),
  );
  const allBuf = keep(device.createBuffer({ size: BATCH * 80, usage: U.STORAGE | U.COPY_DST, label: 'fine-jobs' }));
  const tmp = keep(
    device.createBuffer({ size: BATCH * GEN * GEN * 16, usage: U.STORAGE | U.COPY_SRC, label: 'fine-tmp' }),
  );
  const samp = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const blank = keep(
    device.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: TU.TEXTURE_BINDING | TU.COPY_DST }),
  );
  device.queue.writeTexture({ texture: blank }, new Uint8Array([0, 0, 0, 0]), { bytesPerRow: 4 }, [1, 1]);
  const ent = (binding, x) => ({ binding, visibility: CS, ...x });
  const gl = device.createBindGroupLayout({
    entries: [
      ent(0, { buffer: { type: 'read-only-storage' } }),
      ent(1, { buffer: { type: 'storage' } }),
      ent(2, { buffer: { type: 'read-only-storage' } }),
      ...[3, 4, 5, 6].map((i) => ent(i, { texture: {} })),
      ent(7, { sampler: {} }),
      ent(8, { buffer: { type: 'uniform' } }),
    ],
  });
  const dl = device.createBindGroupLayout({
    entries: [
      ent(0, { buffer: { type: 'read-only-storage' } }),
      ent(1, { buffer: { type: 'read-only-storage' } }),
      ent(2, { storageTexture: { access: 'write-only', format: 'rgba8unorm', viewDimension: '2d-array' } }),
    ],
  });
  const outView = texture.createView({
    dimension: '2d-array',
    baseArrayLayer: layer0,
    arrayLayerCount: layers,
    baseMipLevel: 0,
    mipLevelCount: 1,
  });
  const dbg = device.createBindGroup({
    layout: dl,
    entries: [
      { binding: 0, resource: { buffer: allBuf } },
      { binding: 1, resource: { buffer: tmp } },
      { binding: 2, resource: outView },
    ],
  });
  const errors = [];
  const compile = async (code, layout, entryPoint, label) => {
    const module = device.createShaderModule({ code, label });
    try {
      return await device.createComputePipelineAsync({
        label,
        layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
        compute: { module, entryPoint },
      });
    } catch (e) {
      let msg = String(e.message || e);
      try {
        const info = await module.getCompilationInfo();
        const lines = code.split('\n');
        msg =
          info.messages
            .filter((m) => m.type === 'error')
            .slice(0, 5)
            .map((m) => `${m.lineNum}: ${m.message} | ${lines[m.lineNum - 1]}`)
            .join('\n') || msg;
      } catch {}
      errors.push(label + ': ' + msg);
      console.error('fine ' + label + ': ' + msg);
      return null;
    }
  };
  const [derive, ...pipes] = await Promise.all([
    compile(DERIVE, dl, 'main', 'fine-derive'),
    ...L.gens.map((g) => compile(genWgsl(g), gl, 'st_main', 'fine-' + g.name)),
  ]);
  const G = L.gens.map((g, i) => ({ g, pipe: pipes[i], bg: null, lay: null, maps: [] }));
  function setInput(name, { layout: lay, maps } = {}) {
    const S = G.find((x) => x.g.name === name);
    if (!S) return;
    const data = lay && lay.length ? Float32Array.from(lay.flat ? lay.flat() : lay) : new Float32Array(4);
    const lb = keep(
      device.createBuffer({ size: Math.max(16, Math.ceil(data.byteLength / 16) * 16), usage: U.STORAGE | U.COPY_DST }),
    );
    device.queue.writeBuffer(lb, 0, data);
    const R = new Float32Array(20);
    R[16] = lay ? data.length / 4 : 0;
    const views = [0, 1, 2, 3].map((k) => {
      const m = maps?.[k];
      R.set(m?.rect || [0, 0, 1, 1], k * 4);
      if (!m) return blank.createView();
      if (m.view) return m.view;
      if (m.texture) {
        if (m.own) keep(m.texture);
        return m.texture.createView ? m.texture.createView() : m.texture;
      }
      const fmt = m.data instanceof Float32Array ? 'rgba32float' : 'rgba8unorm';
      const t = keep(
        device.createTexture({ size: [m.width, m.height], format: fmt, usage: TU.TEXTURE_BINDING | TU.COPY_DST }),
      );
      device.queue.writeTexture({ texture: t }, m.data, { bytesPerRow: m.width * (fmt === 'rgba32float' ? 16 : 4) }, [
        m.width,
        m.height,
      ]);
      return t.createView();
    });
    const ub = keep(device.createBuffer({ size: 80, usage: U.UNIFORM | U.COPY_DST }));
    device.queue.writeBuffer(ub, 0, R);
    S.bg = bindOf(jobBufs[S.g.i], lb, views, ub);
  }
  function bindOf(jb, lb, views, ub) {
    return device.createBindGroup({
      layout: gl,
      entries: [
        { binding: 0, resource: { buffer: jb } },
        { binding: 1, resource: { buffer: tmp } },
        { binding: 2, resource: { buffer: lb } },
        ...views.map((v, k) => ({ binding: 3 + k, resource: v })),
        { binding: 7, resource: samp },
        { binding: 8, resource: { buffer: ub } },
      ],
    });
  }
  for (const g of L.gens) setInput(g.name, { layout: g.layout, maps: g.maps });
  const free = [];
  for (let i = cap - 1; i >= 0; i--) free.push(i);
  const live = new Map();
  const C = L.charts.map((c) => {
    const P = c.plane;
    let pl = null;
    if (P) {
      const u = nrm(P.u),
        v = nrm(P.v);
      pl = { o: P.o || [0, 0, 0], u, v, n: nrm(cross(u, v)), thick: P.thick || 0.05 };
    }
    return {
      ...c,
      pl,
      on: 1,
      lo: 0,
      org: c.wins.map(() => [0, 0]),
      has: c.wins.map(() => false),
      pts: null,
      boxes: c.boxes || null,
      gain: 1,
    };
  });
  const S = {
    strength: o.hidden ? 0 : 1,
    bias: 0,
    auto: 0,
    debug: 0,
    knobs: new Float32Array(48),
    q: 0.5,
    qNext: null,
    qv: [0.5, 0, 1, 1],
    rv: [0, 0, 4, 0.002],
    reliefK: 1,
    qbias: 0,
    hold: false,
    perFrame: o.perFrame || 6,
    fade: 0.4,
    stats: { generated: 0, total: 0, pending: 0, live: 0, cap, errors },
    dirty: true,
    frame: 0,
  };
  const clamp1 = (v) => Math.min(2, Math.max(1, v));
  const size = (c, l) => c.texel * INNER * 2 ** l;
  const keyOf = (c, l, x, y) => ((c.id * 16 + l) * 65536 + (x + 32768)) * 65536 + (y + 32768);
  const world = (c, a, b) => {
    const P = c.pl;
    return [P.o[0] + P.u[0] * a + P.v[0] * b, P.o[1] + P.u[1] * a + P.v[1] * b, P.o[2] + P.u[2] * a + P.v[2] * b];
  };
  function demand(V, want, pri0, place) {
    for (const c of C) {
      if (!c.on || c.rest || !G[c.g.i].pipe) continue;
      const n00 = want.length;
      ask(c, V, want, pri0, place, place || S.qNext == null ? S.qbias : biasOf(S.qNext));
      if (place) c.asked = want.length - n00;
    }
  }
  function ask(c, V, want, pri0, place, qb) {
    {
      if (!S.baking) qb *= c.follow ?? 1;
      const bias = c.bias + (c.auto || 0) + S.bias + qb + S.auto,
        keep = Math.max(0, qb);
      if (c.extra && S.qv[1] <= 0) return;
      if (c.tile || c.whole) {
        let best = 1e9;
        if (c.pts) {
          const { Q: pts, G: Gr } = grouped(c, c.pts, 4),
            far = c.whole ? 1e9 : (c.texel * 2 ** (c.levels - bias + keep)) / V.px,
            ex = V.e[0],
            ey = V.e[1],
            ez = V.e[2];
          for (let g = 0; g < Gr.length; g += 6) {
            const gx = Gr[g] - ex,
              gy = Gr[g + 1] - ey,
              gz = Gr[g + 2] - ez,
              gr = Gr[g + 3],
              gd = Math.sqrt(gx * gx + gy * gy + gz * gz) - gr;
            if (gd > far || gd * V.px >= best || !inView3(V, gx, gy, gz, gr)) continue;
            for (let i = Gr[g + 4]; i < Gr[g + 5]; i += 4) {
              const x = pts[i] - ex,
                y = pts[i + 1] - ey,
                z = pts[i + 2] - ez,
                r = pts[i + 3],
                d0 = Math.sqrt(x * x + y * y + z * z);
              let d = Math.max(0.05, d0 - r * 0.7);
              if (c.graze) {
                const dd = Math.max(0.05, d0 - r * 0.5);
                d = dd * Math.max(1, (c.graze * dd) / Math.max(Math.abs(y), 0.05));
              }
              if (d * V.px >= best) continue;
              if (inView3(V, x, y, z, r)) best = d * V.px;
            }
          }
        } else best = 0;
        if (c.whole) {
          if (best === 1e9) return;
          const [w, h] = c.whole;
          for (
            let l = c.levels - 1,
              l0 = Math.min(
                c.levels - 1,
                Math.max(0, Math.floor(Math.log2(Math.max(best * (c.scale || 1), 1e-7) / c.texel) + bias)),
              );
            l >= l0;
            l--
          ) {
            const sz = size(c, l);
            if (place) {
              c.org[l] = [-2, -2];
              c.used[l] = true;
            }
            for (let y = 0; y * sz < h - 1e-6; y++)
              for (let x = 0; x * sz < w - 1e-6; x++)
                want.push({ c, l, x, y, pri: pri0 + (c.levels - l) * 10 + (x + y) * 0.01 });
          }
          return;
        }
        const lv0 = Math.log2(Math.max(best, 1e-7) / c.texel) + bias,
          lv = lv0 - keep < c.levels ? Math.min(c.levels - 1, Math.floor(lv0)) : c.levels;
        if (c.only && best > c.only * Math.max(1, S.qv[2])) return;
        for (let l = c.levels - 1; l >= Math.max(0, lv); l--) {
          const n = c.wins[l];
          for (let y = 0; y < n; y++)
            for (let x = 0; x < n; x++) want.push({ c, l, x, y, pri: pri0 + (c.levels - l) * 10 + (x + y) * 0.01 });
        }
        return;
      }
      if (c.samples) {
        const { Q, N, G: Gr } = grouped(c, c.samples, 6),
          best = c.wins.map(() => ({ d: 1e9, a: 0, b: 0 })),
          hits = [];
        const far = (c.texel * 2 ** (c.levels - bias + keep)) / V.px,
          ex = V.e[0],
          ey = V.e[1],
          ez = V.e[2];
        let whole = c.levels;
        const kq = V.px / c.texel;
        for (let g = 0; g < Gr.length; g += 6) {
          const gx = Gr[g] - ex,
            gy = Gr[g + 1] - ey,
            gz = Gr[g + 2] - ez,
            gr = Gr[g + 3],
            gn = Math.sqrt(gx * gx + gy * gy + gz * gz) - gr;
          if (gn > far || !inView3(V, gx, gy, gz, gr)) continue;
          if (c.centre && gn > 0) {
            const gl = Math.min(c.levels - 1, Math.max(0, Math.floor(Math.log2(gn * kq) + bias)));
            if (gl >= c.levels - 3) {
              if (gl < whole)
                for (let i = Gr[g + 4]; i < Gr[g + 5]; i += 6) {
                  const dx = Q[i] - ex,
                    dy = Q[i + 1] - ey,
                    dz = Q[i + 2] - ez,
                    r = Q[i + 5],
                    d = Math.max(0.03, Math.sqrt(dx * dx + dy * dy + dz * dz) - r);
                  if (d > far || !inView3(V, dx, dy, dz, r)) continue;
                  const l = Math.min(c.levels - 1, Math.max(gl, Math.floor(Math.log2(d * kq) + bias)));
                  if (l < whole) whole = l;
                  if (whole === gl) break;
                }
              continue;
            }
          }
          for (let i = Gr[g + 4]; i < Gr[g + 5]; i += 6) {
            const dx = Q[i] - ex,
              dy = Q[i + 1] - ey,
              dz = Q[i + 2] - ez,
              r = Q[i + 5];
            const d = Math.max(0.03, Math.sqrt(dx * dx + dy * dy + dz * dz) - r);
            if (d > far) continue;
            if (!inView3(V, dx, dy, dz, r)) continue;
            if (N && dx * N[i >> 1] + dy * N[(i >> 1) + 1] + dz * N[(i >> 1) + 2] > 0.35 * d) continue;
            hits.push(i, d);
            for (
              let l = Math.min(c.levels - 1, Math.max(0, Math.floor(Math.log2((d * V.px) / c.texel) + bias)));
              l < c.levels;
              l++
            ) {
              if (d >= best[l].d) break;
              best[l].d = d;
              best[l].a = Q[i + 3];
              best[l].b = Q[i + 4];
            }
          }
        }
        const got = (c.got ||= new Uint8Array(c.levels * 4096));
        got.fill(0);
        for (let l = whole; l < c.levels; l++) if (best[l].d === 1e9) best[l].d = far;
        for (let l = c.levels - 1; l >= 0; l--) {
          if (best[l].d === 1e9) break;
          const sz = size(c, l),
            n = c.wins[l];
          const ca = c.centre ? c.centre[0] : best[l].a,
            cb = c.centre ? c.centre[1] : best[l].b;
          let ox = Math.floor(ca / sz - n / 2 + 0.5),
            oy = Math.floor(cb / sz - n / 2 + 0.5);
          if (place) {
            c.org[l] = [ox, oy];
            c.used[l] = true;
          }
          const kk = V.px / c.texel;
          if (l >= whole) {
            for (let y = oy; y < oy + n; y++)
              for (let x = ox; x < ox + n; x++) {
                if (c.mask && !c.mask(x * sz, y * sz, x * sz + sz, y * sz + sz)) continue;
                want.push({ c, l, x, y, pri: pri0 + (c.levels - l) * 10 + 2 });
              }
            continue;
          }
          for (let h = 0; h < hits.length; h += 2) {
            const i = hits[h],
              d = hits[h + 1],
              r = Q[i + 5],
              lv = Math.min(c.levels - 1, Math.max(0, Math.log2(d * kk) + bias)),
              lv2 = Math.log2((d + 2 * r) * kk) + bias;
            if (l < Math.floor(lv) || (l > Math.ceil(lv2) + 1 && l < c.levels - 1)) continue;
            const x0 = Math.max(ox, Math.floor((Q[i + 3] - r) / sz)),
              x1 = Math.min(ox + n - 1, Math.floor((Q[i + 3] + r) / sz));
            const y0 = Math.max(oy, Math.floor((Q[i + 4] - r) / sz)),
              y1 = Math.min(oy + n - 1, Math.floor((Q[i + 4] + r) / sz));
            for (let y = y0; y <= y1; y++)
              for (let x = x0; x <= x1; x++) {
                const k = (l * 64 + x - ox) * 64 + y - oy;
                if (got[k]) continue;
                got[k] = 1;
                if (c.mask && !c.mask(x * sz, y * sz, x * sz + sz, y * sz + sz)) continue;
                want.push({ c, l, x, y, pri: pri0 + (c.levels - l) * 10 + Math.min(5, (d / far) * 5) });
              }
          }
        }
        return;
      }
      if (!c.pl) return;
      const P = c.pl,
        rel = sub(V.e, P.o),
        ea = dot(rel, P.u),
        eb = dot(rel, P.v),
        eh = dot(rel, P.n);
      const fa = dot(V.f, P.u),
        fb = dot(V.f, P.v),
        fl = Math.hypot(fa, fb),
        fn_ = dot(V.f, P.n);
      const hit = Math.abs(fn_) > 1e-3 ? -eh / fn_ : -1;
      for (let l = c.levels - 1; l >= 0; l--) {
        const sz = size(c, l),
          n = c.wins[l],
          tex = c.texel * 2 ** l;
        const reach = (tex * 2 ** (1 - bias + (l === c.levels - 1 ? keep : 0))) / V.px,
          ah = Math.abs(eh);
        const graze = (dd, hh = ah) => (c.graze ? Math.max(1, (c.graze * dd) / Math.max(hh, 0.05)) : 1);
        if (Math.abs(eh) - P.thick > reach) break;
        const half = sz * n * 0.5;
        const outer = Math.sqrt(Math.max(0, reach * reach - eh * eh)),
          inner = Math.sqrt(Math.max(0, (reach * 0.25) ** 2 - eh * eh));
        let nearG = 0;
        {
          const lo = Math.asin(Math.max(-1, Math.min(1, -fn_ * Math.sign(eh || 1)))) + Math.atan(V.ty * 1.1);
          nearG = lo >= 1.5707 ? 0 : lo > 0.01 ? ah / Math.tan(lo) : 1e9;
        }
        let ahead = hit > 0 ? hit * fl : outer * 0.5;
        ahead = Math.min(
          Math.max(ahead, Math.min(inner + half * 0.8, outer * 0.6)),
          Math.max(0, outer - half * 0.5),
          Math.max(half * 0.8 + inner, nearG + half * 0.85),
        );
        const ca = ea + (fl > 1e-4 ? (fa / fl) * ahead : 0),
          cb = eb + (fl > 1e-4 ? (fb / fl) * ahead : 0);
        let ox = Math.floor(ca / sz - n / 2 + 0.5),
          oy = Math.floor(cb / sz - n / 2 + 0.5);
        if (place) {
          c.org[l] = [ox, oy];
          c.used[l] = true;
        }
        const keepIn = l === 0;
        for (let y = oy; y < oy + n; y++)
          for (let x = ox; x < ox + n; x++) {
            const a0 = x * sz,
              b0 = y * sz;
            if (c.rect && (a0 + sz < c.rect[0] || b0 + sz < c.rect[1] || a0 > c.rect[2] || b0 > c.rect[3])) continue;
            if (c.graze) {
              const da = Math.max(a0 - ea, 0, ea - a0 - sz),
                db = Math.max(b0 - eb, 0, eb - b0 - sz);
              const d0 = Math.hypot(da, db, ah),
                d = d0 * graze(d0) * 0.95;
              if (d > reach) continue;
              if (l > 0) {
                const f0 = Math.hypot(
                  Math.max(Math.abs(a0 - ea), Math.abs(a0 + sz - ea)),
                  Math.max(Math.abs(b0 - eb), Math.abs(b0 + sz - eb)),
                  ah,
                );
                const fin = c.wins[l - 1] * sz * 0.25 * 0.8;
                if (f0 * graze(f0) * 1.05 < reach * 0.5 * 2 ** (BLEND - 1.05) && Math.hypot(da, db) < fin + nearG)
                  continue;
              }
              if (c.mask && !c.mask(a0, b0, a0 + sz, b0 + sz)) continue;
              const w = world(c, a0 + sz / 2, b0 + sz / 2),
                rel2 = sub(w, V.e),
                z = dot(rel2, V.f),
                rr = sz * 0.75;
              if (
                z < -rr ||
                Math.abs(dot(rel2, V.r)) > Math.max(z, 0) * V.tx * 1.04 + rr ||
                Math.abs(dot(rel2, V.u)) > Math.max(z, 0) * V.ty * 1.04 + rr * 0.8
              )
                continue;
              want.push({ c, l, x, y, pri: pri0 + (c.levels - l) * 10 + (d / reach) * 5 });
              continue;
            }
            const da = Math.max(a0 - ea, 0, ea - a0 - sz),
              db = Math.max(b0 - eb, 0, eb - b0 - sz),
              dh = Math.max(0, Math.abs(eh) - P.thick);
            const d0 = Math.hypot(da, db, dh),
              d = d0 * graze(d0, ah + P.thick) * 0.9;
            if (d > reach) continue;
            if (!keepIn) {
              const f0 = Math.hypot(
                  Math.max(Math.abs(a0 - ea), Math.abs(a0 + sz - ea)),
                  Math.max(Math.abs(b0 - eb), Math.abs(b0 + sz - eb)),
                  Math.abs(eh) + P.thick,
                ),
                far = f0 * graze(f0, dh) * 1.15;
              const fin = c.wins[l - 1] * sz * 0.25 * 0.8;
              if (far < reach * 0.5 * 2 ** (BLEND - 1.15) && Math.hypot(da, db) < fin + nearG) continue;
            }
            if (c.mask && !c.mask(a0, b0, a0 + sz, b0 + sz)) continue;
            const w = world(c, a0 + sz / 2, b0 + sz / 2);
            if (!inView(V, w, sz * 0.72 + P.thick, 1.05)) continue;
            want.push({ c, l, x, y, pri: pri0 + (c.levels - l) * 10 + (d / reach) * 5 });
          }
      }
    }
  }
  function evict(need) {
    if (free.length >= need) return;
    const old = [...live.values()]
      .filter((p) => p.seen < S.frame && !p.pin)
      .sort((a, b) => a.seen - b.seen || a.l - b.l);
    for (const p of old) {
      if (free.length >= need) break;
      live.delete(p.key);
      free.push(p.slot);
      S.dirty = true;
    }
  }
  function generate(list) {
    for (let s0 = 0; s0 < list.length; s0 += BATCH) {
      const B = list.slice(s0, s0 + BATCH).sort((a, b) => a.c.g.i - b.c.g.i);
      B.forEach((p, i) => {
        const c = p.c,
          g = c.g,
          k = i * 20,
          sz = size(c, p.l),
          cell = p.slot % PERL;
        jf[k] = p.x * sz;
        jf[k + 1] = p.y * sz;
        jf[k + 2] = c.texel * 2 ** p.l;
        jf[k + 3] = c.tile || 0;
        ji[k + 4] = (cell % PER) * PAGE;
        ji[k + 5] = Math.floor(cell / PER) * PAGE;
        ju[k + 6] = c.part;
        ju[k + 7] = i;
        const sun = c.sun || g.sun || [0, 0, 1];
        jf.set([sun[0], sun[1], sun[2], 0], k + 8);
        jf.set([g.slope, g.cav, g.cavR, g.fourth === 'shadow' ? 1 : g.fourth === 'height' ? 2 : 0], k + 12);
        jf.set(
          [g.depth, ((p.slot / PERL) | 0) * 2, g.gain ?? 1, g.march ? (g.marchShared ? 200 : 100) + g.march : 0],
          k + 16,
        );
      });
      device.queue.writeBuffer(allBuf, 0, jobs, 0, B.length * 80);
      const enc = device.createCommandEncoder(),
        pass = enc.beginComputePass();
      for (let i = 0; i < B.length;) {
        const gi = B[i].c.g.i;
        let j = i;
        while (j < B.length && B[j].c.g.i === gi) j++;
        device.queue.writeBuffer(jobBufs[gi], 0, jobs, i * 80, (j - i) * 80);
        pass.setPipeline(G[gi].pipe);
        pass.setBindGroup(0, G[gi].bg);
        pass.dispatchWorkgroups(GEN / 8, GEN / 8, j - i);
        i = j;
      }
      pass.setPipeline(derive);
      pass.setBindGroup(0, dbg);
      pass.dispatchWorkgroups(PAGE / 8, PAGE / 8, B.length);
      pass.end();
      device.queue.submit([enc.finish()]);
    }
    S.stats.total += list.length;
  }
  function write() {
    tab.fill(0, T0 * 4);
    const au = S.autoS ?? S.auto;
    tab.set([S.strength, S.bias + S.qbias + au, layer0, S.debug], T0 * 4);
    tab.set(S.qv, (T0 + 1) * 4);
    tab.set(S.knobs, (T0 + 2) * 4);
    tab[(T0 + 14) * 4] = S.qbias;
    tab[(T0 + 14) * 4 + 1] = S.fixH || 0;
    const on = S.strength > 0 && !S.baking && !!S.away;
    tab[(T0 + 14) * 4 + 2] = on ? Math.min(1, Math.max(0, -S.q)) : 0;
    tab[(T0 + 14) * 4 + 3] = on ? 1 : 0;
    tab.set(S.rv, (T0 + 15) * 4);
    if (S.strength <= 0) tab.fill(0, (T0 + 15) * 4, (T0 + 16) * 4);
    for (const c of C) {
      let lo = 0;
      if (c.tile) {
        lo = c.levels;
        for (let l = c.levels - 1; l >= 0; l--) {
          if ((c.full?.[l] || 0) < c.wins[l] ** 2) break;
          lo = l;
        }
      }
      tab.set(
        [
          c.texel,
          c.levels,
          c.g.slope,
          c.bias + (c.autoS ?? c.auto ?? 0) - (S.baking ? 0 : S.qbias * (1 - (c.follow ?? 1))),
        ],
        c.hdr * 4,
      );
      tab.set(
        [c.tile ? c.lo : 0, c.tile || 0, c.tile ? 1 / c.tile : 0, lo >= c.levels || !c.on ? 0 : c.gain],
        c.hdr * 4 + 4,
      );
      for (let l = 0; l < c.levels; l++) tab.set([c.org[l][0], c.org[l][1], c.wins[l], c.tab[l]], (c.hdr + CH + l) * 4);
    }
    for (const p of live.values()) {
      const c = p.c,
        n = c.wins[p.l],
        [ox, oy] = c.org[p.l];
      if (p.x < ox || p.y < oy || p.x >= ox + n || p.y >= oy + n) continue;
      if (S.exact && p.seen < S.frame && !p.pin) continue;
      const i = (((p.y % n) + n) % n) * n + (((p.x % n) + n) % n);
      tab[c.tab[p.l] * 4 + i] = p.slot * 256 + Math.max(1, Math.round(p.w * 255));
    }
    device.queue.writeBuffer(table, T0 * 16, tab, T0 * 4, tab.length - T0 * 4);
    S.dirty = false;
    S.stats.live = live.size;
  }
  function update(V, dt = 1 / 60, full = false, ahead = null) {
    if (!derive || S.gone) return 0;
    S.frame++;
    for (const c of C) c.used = [];
    const P = S.last;
    if (!full && S.aheadWait && ahead && !S.more) {
      const m = aheadOf(ahead);
      if (m) {
        S.more = { v: ahead, list: m };
        S.dirty0 = true;
      }
    }
    if (
      !full &&
      P &&
      !S.dirty0 &&
      S.frame - P.f < 6 &&
      Math.hypot(V.e[0] - P.V.e[0], V.e[1] - P.V.e[1], V.e[2] - P.V.e[2]) < 0.04 &&
      dot(V.f, P.V.f) > 0.9997 &&
      Math.abs(V.px / P.V.px - 1) < 0.01 &&
      !!ahead === P.ahead &&
      P.bias === S.bias + S.qbias
    ) {
      for (const p of live.values()) if (p.seen >= P.f) p.seen = S.frame;
      return fill(P.miss, dt, false);
    }
    S.dirty0 = false;
    S.aheadWait = false;
    if (full) {
      S.auto = 0;
      S.dirty = true;
    }
    S.exact = full;
    let want = [];
    for (const c of C) {
      c.asked = 0;
      if (full) {
        c.auto = 0;
        c.org = c.wins.map(() => [0, 0]);
      }
    }
    demand(V, want, 0, true);
    const fine1 = full && !S.coarse;
    for (let it = 0; it < 8; it++) {
      let again = false;
      for (const c of C)
        if (c.budget) {
          const bud = c.budget * (c.follow != null && !S.baking ? 1 : S.budK || 1);
          if (c.asked > bud * (fine1 ? 1.01 : 1) && (c.auto || 0) < 3) {
            c.auto = (c.auto || 0) + (fine1 ? Math.min(0.6, 0.01 + 0.6 * Math.log2(c.asked / bud)) : 0.25);
            again = true;
          } else if (!full && it === 0 && c.auto > 0 && c.asked < bud * 0.6) {
            c.auto = Math.max(0, c.auto - 0.05);
            again = true;
          }
        }
      if (!again) break;
      want = [];
      for (const c of C) {
        c.used = [];
        c.asked = 0;
      }
      demand(V, want, 0, true);
      S.dirty = true;
      if (!full) break;
    }
    if (want.length > cap * 0.92 && S.auto < 4) {
      while (want.length > cap * (fine1 ? 0.93 : 0.92) && S.auto < 4) {
        S.auto += fine1 ? Math.min(0.6, 0.02 + 0.8 * Math.log2(want.length / (cap * 0.92))) : 0.25;
        want = [];
        for (const c of C) c.used = [];
        demand(V, want, 0, true);
      }
      S.dirty = true;
    } else if (S.auto > 0 && (full || want.length < cap * 0.5)) {
      S.auto = full ? 0 : Math.max(0, S.auto - 0.05);
      want = [];
      for (const c of C) c.used = [];
      demand(V, want, 0, true);
      while (want.length > cap * 0.92 && S.auto < 4) {
        S.auto += 0.25;
        want = [];
        for (const c of C) c.used = [];
        demand(V, want, 0, true);
      }
      S.dirty = true;
    }
    if (ahead && !full) {
      let more = S.more?.v === ahead ? S.more.list : null;
      if (!more) {
        more = aheadOf(ahead);
        if (more) S.more = { v: ahead, list: more };
        else {
          more = [];
          S.aheadWait = true;
        }
      }
      const here = new Set(want.map((w) => keyOf(w.c, w.l, w.x, w.y)));
      let room = Math.floor(cap * 0.97) - here.size - 8;
      for (const w of more) {
        if (here.has(w.k)) {
          want.push(w);
          continue;
        }
        if (room <= 0) break;
        room--;
        want.push(w);
      }
    }
    const miss = [],
      seen = new Set();
    for (const w of want) {
      const k = keyOf(w.c, w.l, w.x, w.y);
      if (seen.has(k)) continue;
      seen.add(k);
      const p = live.get(k);
      if (p) {
        p.seen = S.frame;
        if (full && p.w < 1) {
          p.w = 1;
          S.dirty = true;
        }
      } else {
        w.key = k;
        miss.push(w);
      }
    }
    miss.sort((a, b) => a.pri - b.pri);
    S.stats.want = seen.size;
    S.last = full ? null : { f: S.frame, V, miss, ahead: !!ahead, bias: S.bias + S.qbias };
    return fill(miss, dt, full);
  }
  function aheadOf(V) {
    const A =
      S.aheadJob?.v === V ? S.aheadJob : (S.aheadJob = { v: V, i: 0, L: [], auto: C.map(() => 0), all: 0, pass: 0 });
    const keepA = S.auto,
      qb = S.qNext == null ? S.qbias : biasOf(S.qNext),
      t0 = performance.now();
    S.auto = A.all;
    while (A.i < C.length) {
      const c = C[A.i],
        keepC = c.auto;
      c.auto = A.auto[A.i];
      if (c.on && !V.rest?.test(c.name) && G[c.g.i].pipe) {
        let P = [];
        ask(c, V, P, 1000, false, qb);
        for (
          let it = 0, bud = c.budget * (c.follow != null ? 1 : S.budK || 1);
          !A.pass && c.budget && it < 4 && P.length > bud;
          it++
        ) {
          c.auto += 0.25;
          P = [];
          ask(c, V, P, 1000, false, qb);
        }
        for (const w of P) A.L.push(w);
      }
      A.auto[A.i] = c.auto;
      c.auto = keepC;
      A.i++;
      if (A.i === C.length && A.pass < 2 && A.L.length > cap * 0.92) {
        A.all += 0.25 * Math.max(1, Math.round(Math.log2(A.L.length / (cap * 0.92)) * 4));
        S.auto = A.all;
        A.pass++;
        A.i = 0;
        A.L = [];
      }
      if (performance.now() - t0 > 1.5) break;
    }
    S.auto = keepA;
    if (A.i < C.length) return null;
    S.aheadJob = null;
    for (const w of A.L) {
      w.k = keyOf(w.c, w.l, w.x, w.y);
      w.pri = 1000 + rank(w);
    }
    return A.L.sort((a, b) => a.pri - b.pri);
  }
  const rank = (w) => {
    const c = w.c,
      tex = c.texel * 2 ** w.l;
    return 20 - 2 * Math.log2(tex * 1000) - 4 * (c.lead || 0) - (w.l === c.levels - 1 ? 6 : 0) + (w.pri % 10) * 0.2;
  };
  function fill(miss, dt, full) {
    let take = miss;
    const burst = S.burst;
    S.burst = false;
    if (!full && burst && !S.hold && miss.length) {
      const now = miss
        .filter((w) => w.pri < 1000)
        .map((w) => ((w.pri = rank(w)), w))
        .sort((a, b) => a.pri - b.pri);
      let cost = 0,
        i = 0;
      while (i < now.length && cost < 160) {
        cost += now[i].c.g.cost;
        now[i++].now = true;
      }
      miss = now.concat(miss.filter((w) => w.pri >= 1000));
      take = miss.slice(0, i);
    } else if (!full && S.hold) take = [];
    else if (!full) {
      let cost = 0,
        i = 0;
      const cap1 =
        S.perFrame *
        (S.spare ?? 1) *
        (miss[0]?.pri >= 1000
          ? clamp1(dt * 60) * (1 + Math.min(1, miss.length / 400))
          : 1 + Math.min(1.5, miss.length / 150));
      while (i < miss.length && cost < cap1) cost += miss[i++].c.g.cost;
      take = miss.slice(0, i);
    }
    evict(take.length);
    take = take.slice(0, free.length);
    if (S.last) S.last.miss = miss.slice(take.length);
    for (const p of take) {
      p.slot = free.pop();
      p.seen = S.frame;
      p.w = full || p.now || p.pri >= 1000 ? 1 : 0.02;
      p.pin = !!p.c.tile && p.l === p.c.levels - 1;
      live.set(p.key, p);
    }
    if (take.length) {
      generate(take);
      S.dirty = true;
    }
    S.busy = false;
    {
      const ease = (a, b) => {
        if (full || burst || a == null) return b;
        const st = Math.max(dt, 1 / 120) * 0.8;
        if (Math.abs(b - a) <= st) {
          if (a !== b) S.dirty = true;
          return b;
        }
        S.busy = S.dirty = true;
        return a + Math.sign(b - a) * st;
      };
      S.autoS = ease(S.autoS, S.auto);
      for (const c of C) if (c.budget) c.autoS = ease(c.autoS, c.auto || 0);
    }
    for (const p of live.values())
      if (p.w < 1) {
        p.w = full ? 1 : Math.min(1, p.w + Math.max(dt, 1 / 120) / S.fade);
        S.dirty = true;
        if (p.w < 1) S.busy = true;
      }
    for (const c of C)
      if (c.tile) {
        c.full = c.wins.map(() => 0);
      }
    for (const p of live.values())
      if (p.c.tile) {
        if (!full || p.pin || p.seen === S.frame) p.c.full[p.l]++;
        if (p.w < 1) p.w = 1;
      }
    for (const c of C)
      if (c.tile) {
        let lo = c.levels;
        for (let l = c.levels - 1; l >= 0; l--) {
          if (c.full[l] < c.wins[l] ** 2) break;
          lo = l;
        }
        const v = full || lo >= c.lo ? lo : Math.max(lo, c.lo - (Math.max(dt, 1 / 120) / S.fade) * 2);
        if (v > lo) S.busy = true;
        if (v !== c.lo) {
          c.lo = v;
          S.dirty = true;
        }
      }
    S.stats.generated = take.length;
    S.stats.pending = miss.length - take.length;
    const sig = C.map((c) => c.org.join()).join(';');
    if (sig !== S.sig) {
      S.sig = sig;
      S.dirty = true;
    }
    if (S.dirty) write();
    return take.length;
  }
  for (const c of C) c.lo = c.levels;
  const pins = [];
  for (const c of C)
    if (c.tile && G[c.g.i].pipe && derive) {
      const l = c.levels - 1,
        n = c.wins[l];
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const p = { c, l, x, y, key: keyOf(c, l, x, y), slot: free.pop(), seen: 0, w: 1, pin: true };
          live.set(p.key, p);
          pins.push(p);
        }
    }
  generate(pins);
  for (const c of C)
    if (c.tile) {
      c.full = c.wins.map(() => 0);
      if (G[c.g.i].pipe) {
        c.full[c.levels - 1] = c.wins[c.levels - 1] ** 2;
        c.lo = c.levels - 1;
      }
    }
  write();
  const chart = (n) => C.find((c) => c.name === n);
  const clampQ = (q) => Math.max(-1, Math.min(1, +q || 0));
  const upOf = (q) => Math.max(0, (q - 0.5) * 2),
    dnOf = (q) => Math.max(0, (0.5 - q) / 1.5);
  const biasOf = (q) => (S.baking ? -0.5 * upOf(q) : 0) + 1.2 * dnOf(q);
  return Object.assign(S, {
    charts: C,
    chart,
    update,
    setInput,
    write,
    L,
    set(k, v) {
      S[k] = v;
      S.dirty = S.dirty0 = true;
      write();
    },
    knob(i, v) {
      S.knobs[i] = v;
      write();
    },
    apply(q) {
      q = clampQ(q);
      if (q === S.q) return;
      S.q = q;
      const up = upOf(q),
        dn = dnOf(q);
      S.qbias = biasOf(q);
      S.qv[0] = q;
      S.qv[1] = up;
      S.qv[2] = 1 + 0.6 * up - 0.6 * dn;
      S.qv[3] = 1;
      S.relief();
      S.perFrame = 6 + 6 * up - 4.5 * dn;
      S.budK = 1 + (S.baking ? 0.4 * up : 0) - 0.5 * dn;
      S.dirty = S.dirty0 = true;
      if (S.qNext == null) S.more = S.aheadJob = null;
    },
    relief() {
      const up = upOf(S.q),
        low = Math.max(0, -S.q),
        k = S.reliefK;
      S.rv[0] = S.away && !S.baking ? 0 : up;
      S.rv[1] = low > 0.005 ? 14 * Math.pow(1.6 / 14, Math.pow(low, 0.65)) : 0;
      S.rv[2] = S.baking ? Math.max(4, Math.round(4 + 8 * up)) : Math.max(4, Math.round(8 * k));
      S.rv[3] = 0.0015 + (S.baking ? 0.0085 : 0.007) * up * k;
    },
    bake(on) {
      if (!!S.baking === on) return;
      S.baking = on;
      const q = S.q;
      S.q = NaN;
      S.apply(q);
    },
    awayFrom(on) {
      if (!!S.away !== on) {
        S.away = on;
        S.relief();
        S.dirty = true;
        write();
      }
    },
    reliefFor(k) {
      if (k !== S.reliefK) {
        S.reliefK = k;
        S.relief();
        S.dirty = true;
      }
    },
    plan(q) {
      const v = q == null ? null : clampQ(q);
      if (v !== S.qNext) {
        S.qNext = v;
        S.more = null;
        S.aheadJob = null;
        S.dirty0 = true;
        S.aheadDone = false;
      }
    },
    pause(on = true) {
      S.hold = !!on;
      if (!on) S.dirty0 = true;
    },
    invalidate(name) {
      for (const p of [...live.values()])
        if (p.c.g.name === name) {
          if (p.pin) generate([p]);
          else {
            live.delete(p.key);
            free.push(p.slot);
          }
        }
      S.dirty = S.dirty0 = true;
    },
    flush() {
      for (const p of [...live.values()])
        if (!p.pin) {
          live.delete(p.key);
          free.push(p.slot);
        }
      S.dirty = S.dirty0 = true;
    },
    levels() {
      const o = {};
      for (const p of live.values()) (o[p.c.name] ||= new Array(p.c.levels).fill(0))[p.l]++;
      return o;
    },
    dispose() {
      S.gone = true;
      for (const x of own) x.destroy();
      own.length = 0;
    },
  });
}
