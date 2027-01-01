import { swardCull, swardDraw, LODS, MAXC, chunkTotal } from './swardwgsl.js';
import { CELL } from './swardfmt.js';

const SHOTS = ['meadow', 'chapel'];
const MAXF = 3 << 20;
const MAXE = MAXC;
const HEAD = 128;
const MINSEEN = 0.05;
const NV = 8;
const KTOT = chunkTotal();
const OFFS = [],
  FOFF = [];
{
  let o = 0,
    q = 0;
  for (const [, ch, cap] of LODS) {
    OFFS.push(o);
    FOFF.push(q);
    o += cap;
    q += ch * cap;
  }
}
const FTOT = LODS.reduce((a, [, ch, cap]) => a + ch * cap, 0);

const BUCKETS = LODS.flatMap(([n], l) =>
  Array.from({ length: Math.min(5, Math.max(1, n - (n > 2 ? 1 : 0))) }, (_, k) => [l, k]),
);
const NB = BUCKETS.length,
  B0 = LODS.map((_, l) => BUCKETS.findIndex((b) => b[0] === l)),
  BMAX = LODS.map((_, l) => Math.max(...BUCKETS.filter((b) => b[0] === l).map((b) => b[1])));
const XF = 3 << 18,
  XC = 3 << 15;

const TAB = KTOT,
  OCH = KTOT + NB,
  RINFO = OCH + XC,
  FBASE = RINFO + Math.ceil(MAXC / 2),
  KALL = FBASE + Math.ceil((FTOT + XF) / 4);
const FLAG = '0x80000000u';

export const visParams = (P) => ({
  viscull: P('viscull', 1),
  vistrim: P('vistrim', 1),
  visn: P('visn', 0),
  visscale: P('visscale', 1.5),
  vistrimm: P('vistrimm', 0.5),
  vismargin: P('vismargin', 0.02),
  visgrow: P('visgrow', 0),
  visall: P('visall', 0),
});

const eligible = (env, P) => {
  const ctx = env.ctx;
  if (!ctx || typeof ctx.camera !== 'function' || !Array.isArray(ctx.shots) || P('viscull', 1) < 0) return [];
  const travel = (s) => Math.hypot(...[0, 1, 2].map((i) => s.to.position[i] - s.from.position[i]));
  return ctx.shots.filter(
    (s) =>
      s &&
      s.from?.position &&
      s.to?.position &&
      s.mid &&
      s.t1 > s.t0 &&
      ((SHOTS.includes(s.name) && travel(s) < 8) || P('visall', 0)),
  );
};

const LOOKUP = new RegExp(
  'let K = swK[base + ii]; if (fi >= (K.z & 255u)) { return none; } let R = swC[K.x]; let id = K.y + fi; let rank = (f32((K.z >> 8u) + fi) + 0.5) / f32(K.w & 0xffffffu);'
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/ /g, '\\s*'),
);
const VS =
  /@vertex\s+fn\s+vs\s*\(\s*@builtin\(vertex_index\)\s*vi:\s*u32,\s*@builtin\(instance_index\)\s*ii:\s*u32\s*\)\s*->\s*SV\s*\{/;

export const fibreLookupWGSL = /*wgsl*/ `
fn swFibre(k: u32, f: u32) -> vec4u {
  var K: vec4u; let fi = f & 63u; let b = f >> 6u;
  if (b == 0u) { K = swK[k]; } else { let o = swK[${TAB - 1}u + b].xy; K = swK[o.x + (k - o.y)]; }
  if (fi >= (K.z & 255u)) { return vec4u(0u); }
  if ((K.w & ${FLAG}) == 0u) { return vec4u(K.x, K.y + fi, 1u | (((K.z >> 8u) + fi) << 8u), K.w); }
  let e = K.y + fi; let q = swK[${FBASE}u + (e >> 2u)][e & 3u];
  let ci = q & 0x1ffffu; let ix = q >> 17u;
  let r4 = swK[${RINFO}u + (ci >> 1u)]; let r = select(r4.xy, r4.zw, (ci & 1u) == 1u);
  return vec4u(ci, r.x + ix, 1u | (ix << 8u), r.y | (K.w & 0x0f000000u));
}
`;

const PLAIN =
  'let K = swK[base + ii]; if (fi >= (K.z & 255u)) { return none; } let R = swC[K.x]; let id = K.y + fi; let rank = (f32((K.z >> 8u) + fi) + 0.5) / f32(K.w & 0xffffffu);';
const PACKED = `let K = swFibre(base + ii, fi);
  if (K.z == 0u) { return none; }
  let R = swC[K.x];
  let id = K.y;
  let rank = (f32(K.z >> 8u) + 0.5) / f32(K.w & 0xffffffu);`;

export function packedDraw(src) {
  if (/\bswFibre\s*\(/.test(src)) return src;
  const m = LOOKUP.exec(src),
    v = VS.exec(src);
  if (!m || !v) return null;
  const rest = src.slice(m.index + m[0].length),
    body = rest.slice(0, rest.search(/@fragment/) >>> 0);
  if (/(?<![\w.])(K|fi)(?![\w])/.test(body.replace(/\/\/.*$/gm, '').replace(/K\.w >> 24u/g, ''))) return null;
  return src.slice(0, v.index) + fibreLookupWGSL + src.slice(v.index, m.index) + PACKED + rest;
}

const UNI = /*wgsl*/ `
struct VSU {
  vp: mat4x4f, grid: vec4i, lay: vec4u, opt: vec4f, opt2: vec4f, cams: array<vec4f, ${NV}>, pl: array<vec4f, ${NV * 5}>
};
@group(1) @binding(40) var<uniform> vu: VSU;
`;

function sub(src, a, b) {
  if (!src.includes(a)) throw new Error('visible: missing ' + a);
  return src.replace(a, b);
}

function cullVariant(src, alloc) {
  let s = src;
  s = sub(
    s,
    'fn swPut(r: SC, ci: u32, tc: vec2u, n: u32, lod: u32) {',
    `fn swPut(r: SC, ci: u32, tc: vec2u, n: u32, lod: u32) {
  vsPut(r, ci, tc, n, lod);`,
  );
  s = sub(s, 'let c = vec2i(su.w.xy) + vec2i(id.xy);', 'let c = vec2i(su.w.xy) + vec2i(id.xy); vsCell = c;');
  const key = `fn vsKey(r: SC, tc: vec2u) -> u32 { return tc.x * 4u + select(0u, 1u, r.k.w > 0.5) + select(0u, 2u, r.h.w >= 32.0); }
var<private> vsCell: vec2i;
fn vsAt() -> i32 {
  let q = vsCell - vu.grid.xy; if (any(q < vec2i(0)) || any(q >= vu.grid.zw)) { return -1; }
  return ${HEAD} + q.y * vu.grid.z + q.x;
}
@group(1) @binding(42) var<storage, read_write> vsI: array<vec4u>;
`;
  if (alloc) {
    s = sub(
      s,
      'fn swInView(c: vec3f, r: f32) -> bool {',
      `fn swInView(c: vec3f, r: f32) -> bool {
  for (var v = 0; v < i32(vu.opt2.x); v++) {
    var ok = true;
    for (var i = 0; i < 5; i++) {
      let p = vu.pl[v * 5 + i]; if (dot(p.xyz, c) + p.w < -r) { ok = false; }
    }
    if (ok) { return true; }
  }
  return false;
}
fn vsOld(c: vec3f, r: f32) -> bool {`,
    );
    s = sub(
      s,
      'let dist = distance(p, bu.cam.xyz);',
      'var dist = distance(p, bu.cam.xyz); for (var v = 0; v < i32(vu.opt2.x); v++) { dist = min(dist, distance(p, vu.cams[v].xyz) - 0.25); }',
    );
    s = s.replace(/\bgSunVis1?\s*\(/g, 'vsOne(').replace(/\bgAmbient\s*\(/g, 'vsAmb(');
    return (
      UNI +
      key +
      /*wgsl*/ `
fn vsOne(p: vec3f) -> f32 { return 1.0; }
fn vsAmb(p: vec3f, n: vec3f) -> vec3f { return vec3f(1.0); }
@group(1) @binding(41) var<storage, read_write> vsS: array<atomic<u32>>;
fn vsPut(r: SC, ci: u32, tc: vec2u, n: u32, lod: u32) {
  vsI[ci] = vec4u(0u, 0u, tc.x, tc.y);
  let h = vsAt(); if (h < 0) { return; }
  let e = atomicAdd(&vsS[1], 1u); let o = atomicAdd(&vsS[0], (n + 3u) & ~3u);
  if (e >= vu.lay.z || o + n > vu.lay.w) { atomicStore(&vsS[2], 1u); return; }
  let b = vu.lay.x + e * 4u;
  atomicStore(&vsS[b], vsKey(r, tc)); atomicStore(&vsS[b + 1u], o); atomicStore(&vsS[b + 2u], n | (lod << 24u));
  atomicStore(&vsS[b + 3u], atomicLoad(&vsS[h])); atomicStore(&vsS[h], e + 1u);
  vsI[ci] = vec4u(o, n, tc.x, tc.y);
}
` +
      s
    );
  }
  return (
    UNI +
    key +
    /*wgsl*/ `
@group(1) @binding(41) var<storage, read> vsS: array<u32>;
fn vsPut(r: SC, ci: u32, tc: vec2u, n: u32, lod: u32) {
  vsI[ci] = vec4u(0u, 0u, tc.x, tc.y);
  let h = vsAt(); if (h < 0) { return; }
  let k = vsKey(r, tc); var e = vsS[h];
  for (var i = 0; i < 8 && e != 0u; i++) {
    let b = vu.lay.x + (e - 1u) * 4u;
    if (vsS[b] == k) {
      let w = vsS[b + 2u]; vsI[ci] = vec4u(vsS[b + 1u], select(0u, w & 0xffffffu, (w >> 24u) == lod), tc.x, tc.y); return;
    }
    e = vsS[b + 3u];
  }
}
` +
    s
  );
}

const SUBN = LODS.map(([n]) => Math.max(1, Math.floor(16 / n)));
const SUB = `fn vsSub(l: u32) -> f32 { ${LODS.map((_, l) => `if (l == ${l}u) { return ${SUBN[l]}.0; }`).join(' ')} return 1.0; }`;

function idVariant(src, late) {
  src = src.replace(fibreLookupWGSL, '').replace(PACKED, PLAIN);
  const v = VS.exec(src);
  if (!v || !LOOKUP.test(src)) return null;
  const head = src.slice(0, v.index),
    body = src.slice(v.index + v[0].length);
  let end = -1,
    pos = 'w0 + off';
  if (!late) {
    end = body.search(/\/\/ colour/);
    if (end < 0) {
      const m = /(?:let|var) off\s*=[^;]*;/.exec(body);
      if (m) end = m.index + m[0].length;
    }
  } else {
    const m = /(?:let|var) w\s*=\s*w0 \+ off;/.exec(body);
    if (m) {
      end = m.index + m[0].length;
      pos = 'w';
    }
  }
  if (end < 0) return null;
  let g = body.slice(0, end);
  if (!/var none: SV;/.test(g) || !/\boff\b/.test(g) || !/\bw0\b/.test(g)) return null;
  g = g.replace('var none: SV;', 'var none: VSV;');
  g = g.replace(
    LOOKUP,
    (m) =>
      m +
      `
  let vI = vsI[K.x]; let vix = (K.z >> 8u) + fi;
  if (vix >= vI.y) { return none; }
  let vid = vI.x + vix;`,
  );
  const seg = /\b(?:var|let) t0\b/.test(g) && /\bsegs\b/.test(g) ? `t0 * segs * vsSub(lod)` : '0.0';
  return (
    UNI +
    `@group(1) @binding(42) var<storage, read> vsI: array<vec4u>;\n` +
    head +
    /*wgsl*/ `
${SUB}
struct VSV { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) id: u32, @location(1) s: f32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VSV {` +
    g +
    `
  return VSV(vu.vp * vec4f(${pos}, 1.0), vid + 1u, ${seg});
}
@fragment fn fs(i: VSV) -> @location(0) u32 { return i.id | (min(u32(max(i.s, 0.0)), 15u) << 24u); }
`
  );
}

const MARK =
  UNI +
  /*wgsl*/ `
@group(1) @binding(41) var<storage, read_write> vsS: array<atomic<u32>>;
@group(1) @binding(43) var vsT: texture_2d<u32>;
@compute @workgroup_size(8, 8) fn vsMark(@builtin(global_invocation_id) g: vec3u) {
  let d = textureDimensions(vsT); if (g.x >= d.x || g.y >= d.y) { return; }
  let v = textureLoad(vsT, vec2i(g.xy), 0).x; if (v == 0u) { return; }
  let f = (v & 0xffffffu) - 1u; let bit = 1u << ((f & 1u) * 16u + (v >> 24u));
  let a = vu.lay.y + (f >> 1u);
  if ((atomicLoad(&vsS[a]) & bit) == 0u) { atomicOr(&vsS[a], bit); }
}`;

const BSEL = LODS.map((_, l) => `if (l == ${l}u) { b0 = ${B0[l]}u; bm = ${BMAX[l]}u; ns = ${LODS[l][0]}u; }`).join(' ');
const PICK =
  SUB +
  `fn vsBucket(l: u32, m: u32) -> u32 { var b0 = 0u; var bm = 0u; var ns = 1u; ${BSEL}
  if (vu.opt2.y < 0.5) { return b0; } let lo = f32(firstTrailingBit(m)) / vsSub(l) - vu.opt2.z; return b0 + min(u32(max(floor(lo), 0.0)), bm); }`;

const COUNT =
  UNI +
  PICK +
  /*wgsl*/ `
@group(1) @binding(41) var<storage, read_write> vsS: array<atomic<u32>>;
var<workgroup> wC: array<atomic<u32>, 32>;
@compute @workgroup_size(64) fn vsCount(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) li: u32) {
  let e = g.x + g.y * 65536u;
  if (e < min(atomicLoad(&vsS[1]), vu.lay.z)) {
    let b = vu.lay.x + e * 4u; let o = atomicLoad(&vsS[b + 1u]); let w = atomicLoad(&vsS[b + 2u]);
    let n = w & 0xffffffu; let l = w >> 24u;
    var seen = 0u;
    for (var i = 0u; i < n; i++) {
      let f = o + i; let m = (atomicLoad(&vsS[vu.lay.y + (f >> 1u)]) >> ((f & 1u) * 16u)) & 0xffffu;
      if (m != 0u) { seen++; atomicAdd(&wC[vsBucket(l, m)], 1u); }
    }
    atomicAdd(&wC[16u + l], n); atomicAdd(&wC[20u + l], seen);
  }
  workgroupBarrier();
  if (li < 32u) {
    let c = atomicLoad(&wC[li]);
    if (c > 0u) {
      if (li < 16u) { atomicAdd(&vsS[64u + li], c); } else { atomicAdd(&vsS[li - 12u], c); }
    }
  }
}
const BCS = array<u32, ${NB}>(${BUCKETS.map((b) => LODS[b[0]][1] + 'u').join(', ')});
@compute @workgroup_size(1) fn vsLay() {
  var f = ${FTOT}u; var c = ${OCH}u; var need = 0u; var needc = 0u;
  ${BUCKETS.map(([l, k], b) => (k ? `{ let n = atomicLoad(&vsS[${64 + b}]); need += n; needc += (n + BCS[${b}] - 1u) / BCS[${b}]; }` : '')).join('\n  ')}
  let ok = need <= ${XF}u && needc <= ${XC}u; atomicStore(&vsS[3], select(0u, 1u, ok));
  var all = 0u; var seen = 0u;
  for (var l = 0u; l < 4u; l++) {
    all += atomicLoad(&vsS[4u + l]); seen += atomicLoad(&vsS[8u + l]);
  }
  atomicStore(&vsS[12], select(0u, 1u, all > 0u && f32(seen) >= ${MINSEEN} * f32(all)));
  ${BUCKETS.map(([l, k], b) =>
    k
      ? `{ let n = select(0u, atomicLoad(&vsS[${64 + b}]), ok); atomicStore(&vsS[${80 + b}], f); atomicStore(&vsS[${96 + b}], c); f += n; c += (n + BCS[${b}] - 1u) / BCS[${b}]; }`
      : `atomicStore(&vsS[${80 + b}], ${FOFF[l]}u); atomicStore(&vsS[${96 + b}], ${OFFS[l]}u);`,
  ).join('\n  ')}
}`;

const lodSel = LODS.map(
  ([, ch, cap], l) => `if (k >= ${OFFS[l]}u) { l = ${l}u; base = ${OFFS[l]}u; b0 = ${B0[l]}u; }`,
).join('\n  ');
const FILTER =
  UNI +
  PICK +
  /*wgsl*/ `
@group(1) @binding(41) var<storage, read> vsS: array<u32>;
@group(1) @binding(42) var<storage, read> vsI: array<vec4u>;
@group(1) @binding(44) var<storage, read> srcK: array<vec4u>;
@group(1) @binding(45) var<storage, read> srcA: array<u32>;
@group(1) @binding(46) var<storage, read_write> dstK: array<u32>;
@group(1) @binding(47) var<storage, read_write> dstA: array<atomic<u32>>;
@group(1) @binding(48) var<storage, read_write> bA: array<atomic<u32>>;
const BCS = array<u32, ${NB}>(${BUCKETS.map((b) => LODS[b[0]][1] + 'u').join(', ')});
const BBASE = array<u32, ${NB}>(${BUCKETS.map((b) => OFFS[b[0]] + 'u').join(', ')});
const BLOD = array<u32, ${NB}>(${BUCKETS.map((b) => b[0] + 'u').join(', ')});
fn vsMask(f: u32) -> u32 { return (vsS[vu.lay.y + (f >> 1u)] >> ((f & 1u) * 16u)) & 0xffffu; }
var<workgroup> wSum: array<atomic<u32>, ${NB}>;
var<workgroup> wBase: array<u32, ${NB}>;
@compute @workgroup_size(64) fn vsFilter(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) li: u32) {
  let k = g.x + g.y * 65536u;
  var l = 0u; var base = 0u; var b0 = 0u;
  ${lodSel}
  var sel = vec4u(0u); var K = vec4u(0u); var cnt = array<u32, 5>(); var n = 0u;
  if (k < ${KTOT}u && k - base < srcA[l * 5u + 1u]) {
    K = srcK[k]; let st = K.z >> 8u; n = K.z & 255u; let I = vsI[K.x];
    if (st == 0u) { let r = (${RINFO}u * 4u) + K.x * 2u; dstK[r] = I.z; dstK[r + 1u] = I.w; }
    let ok = vsS[3] != 0u; let gr = u32(vu.opt.w); let known = select(0u, I.y, vsS[12] != 0u);
    for (var i = 0u; i < n; i++) {
      let ix = st + i; var v = 1u;
      if (ix < known) {
        let m = vsMask(I.x + ix);
        if (m != 0u) { if (ok) { v = 1u + vsBucket(l, m) - b0; } }
        else {
          v = 0u;
          for (var d = 1u; d <= gr; d++) {
            if ((ix >= d && vsMask(I.x + ix - d) != 0u) || (ix + d < I.y && vsMask(I.x + ix + d) != 0u)) { v = 1u; }
          }
        }
      }
      if (v != 0u) { sel[i >> 3u] |= v << ((i & 7u) * 4u); cnt[v - 1u]++; }
    }
  }
  for (var j = 0u; j < 5u; j++) { if (cnt[j] > 0u) { cnt[j] = atomicAdd(&wSum[b0 + j], cnt[j]); } }
  workgroupBarrier();
  if (li < ${NB}u) {
    let s = atomicLoad(&wSum[li]); if (s > 0u) { wBase[li] = vsS[80u + li] + atomicAdd(&bA[64u + li], s); }
  }
  workgroupBarrier();
  for (var j = 0u; j < 5u; j++) { if (b0 + j < ${NB}u) { cnt[j] += wBase[b0 + j]; } }
  let st = K.z >> 8u;
  for (var i = 0u; i < n; i++) {
    let v = (sel[i >> 3u] >> ((i & 7u) * 4u)) & 15u;
    if (v != 0u) {
      dstK[(${FBASE}u * 4u) + cnt[v - 1u]] = K.x | ((st + i) << 17u); cnt[v - 1u]++;
    }
  }
}
@compute @workgroup_size(64) fn vsHead(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) li: u32) {
  let b = w.y; let j = w.x * 64u + li; let cs = BCS[b]; let n = atomicLoad(&bA[64u + b]); let nk = (n + cs - 1u) / cs;
  let c = vsS[96u + b];
  if (j == 0u) {
    atomicStore(&bA[b * 5u + 1u], nk); dstK[(${TAB}u + b) * 4u] = c; dstK[(${TAB}u + b) * 4u + 1u] = BBASE[b];
    atomicAdd(&dstA[BLOD[b] * 5u + 1u], nk); if (b == 0u) { atomicStore(&dstA[20], srcA[20]); }
  }
  for (var i = j; i < nk; i += 8192u) { let k = (c + i) * 4u;
    dstK[k] = 0u; dstK[k + 1u] = vsS[80u + b] + i * cs; dstK[k + 2u] = min(cs, n - i * cs);
    dstK[k + 3u] = ${FLAG} | (BLOD[b] << 24u);
  }
}`;

const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
function view(c, aspect) {
  const p = Array.from(c.position),
    f = norm3(sub3(c.target, p)),
    r = norm3(cross3(f, c.up || [0, 1, 0])),
    u = cross3(r, f);
  const ty = Math.tan((c.fovY * Math.PI) / 360);
  return { p, f, r, u, ty, tx: ty * aspect };
}
function proj(V, wide = 1, jx = 0, jy = 0, near = 0.1) {
  const row = (a) => [a[0], a[1], a[2], -dot3(a, V.p)];
  const X = row(V.r.map((v, i) => v / (V.tx * wide) + V.f[i] * jx)),
    Y = row(V.u.map((v, i) => v / (V.ty * wide) + V.f[i] * jy)),
    Z = [0, 0, 0, near],
    W = row(V.f);
  const m = new Float32Array(16);
  for (let c = 0; c < 4; c++) m.set([X[c], Y[c], Z[c], W[c]], c * 4);
  return m;
}
function planes(m) {
  const row = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]],
    R3 = row(3),
    out = [];
  for (const [i, sg] of [
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [2, -1],
  ]) {
    const r = row(i),
      p = R3.map((v, q) => v + sg * r[q]),
      l = Math.hypot(p[0], p[1], p[2]) || 1;
    out.push(...p.map((v) => v / l));
  }
  return out;
}
const halton = (i, b) => {
  let f = 1,
    r = 0;
  for (; i > 0; i = Math.floor(i / b)) {
    f /= b;
    r += f * (i % b);
  }
  return r;
};

const storageIn = (code) => (String(code || '').match(/var\s*<\s*storage/g) || []).length;

function fits(env, own) {
  const L = env.device?.limits;
  if (!L) return false;
  const host = storageIn(env.commonWGSL),
    most = Math.max(KALL * 16, (MAXF / 2 + MAXE * 4 + 1500 * 1500) * 4);
  const why =
    own + host > L.maxStorageBuffersPerShaderStage
      ? `${own + host} storage buffers, device has ${L.maxStorageBuffersPerShaderStage}`
      : L.maxStorageBuffersInVertexStage !== undefined && own - 1 + host > L.maxStorageBuffersInVertexStage
        ? 'too few storage buffers in the vertex stage'
        : most > Math.min(L.maxStorageBufferBindingSize, L.maxBufferSize)
          ? 'buffers too large for the device'
          : '';
  if (why) console.warn('visible: off, ' + why);
  return !why;
}

export function planVisible(env, C, P, code, cells) {
  const shots = eligible(env, P);
  if (!shots.length || MAXC > 131072 || LODS.length > 4 || NB > 16 || LODS.some((l) => l[1] > 32 || l[0] > 7))
    return null;
  if (!fits(env, 9)) return null;
  for (let i = 1; i < cells.length; i += 2) if (cells[i] >= 32768) return null;
  try {
    const src = swardDraw({ ...C, vout: false }),
      draw = packedDraw(code),
      id = [idVariant(src, false), idVariant(src, true)].filter(Boolean),
      cull = swardCull(C);
    if (!draw || !id.length) {
      console.warn('visible: sward shader not recognised');
      return null;
    }
    return { shots, draw, id, alloc: cullVariant(cull, true), look: cullVariant(cull, false), bytes: KALL * 16 };
  } catch (e) {
    console.warn(String(e));
    return null;
  }
}

export async function createVisible(env, plan, X) {
  if (!plan) return null;
  const dev = X.dev,
    made = [];
  let V = null;
  try {
    V = await build(env, plan, {
      ...X,
      raw: (n, u) => {
        const b = X.raw(n, u);
        made.push(b);
        return b;
      },
    });
  } catch (e) {
    console.warn('visible: off, ' + e.message);
  }
  if (!V) for (const b of made) b.destroy();
  return V;
}

async function build(env, plan, X) {
  const { dev, raw, B, cb, recb, kb, ab, fb, lb, ib, args, params } = X;
  Object.assign(params, visParams(X.P));
  const ctx = env.ctx,
    G = env.ground;
  const VUB = 64 + 64 + NV * 16 + NV * 5 * 16;
  let bytes = (KALL - KTOT) * 16;
  const mk = (n, u) => {
    bytes += n;
    return raw(n, u);
  };
  const bA = mk(512, 128 | 256 | 8 | 4),
    bArgs = new Uint32Array(128),
    bIdx = [];
  BUCKETS.forEach(([l, skip], b) => {
    const [segs, ch] = LODS[l],
      tip = segs > 2,
      first = bIdx.length;
    for (let i = 0; i < ch; i++)
      for (let s = skip; s < segs; s++) {
        const a = (l << 16) + (((b + 1) * 64 + i) << 4) + s * 2;
        bIdx.push(a, a + 1, a + 2);
        if (!tip || s < segs - 1) bIdx.push(a + 1, a + 3, a + 2);
      }
    bArgs.set([bIdx.length - first, 0, first, 0, 0], b * 5);
  });
  const bIb = mk(bIdx.length * 4, 16 | 8);
  dev.queue.writeBuffer(bIb, 0, new Uint32Array(bIdx));
  const info = mk(MAXC * 16, 128),
    srcK = mk(KTOT * 16, 128),
    srcA = mk(128, 128 | 256 | 8);
  const bu2 = mk(512, 64 | 8),
    su2 = mk(512, 64 | 8),
    vu2 = mk(VUB, 64 | 8),
    vuL = mk(VUB, 64 | 8);
  const swap = (list, bu, su) => list.map((e) => (e[0] === 0 ? [0, e[1], bu] : e[0] === 21 ? [21, e[1], su] : e));
  const B2 = swap(B, bu2, su2);
  const cullList = (b, vu, set, rw) => [
    ...b,
    [22, 'read-only-storage', cb],
    [23, 'storage', recb],
    [24, 'storage', srcK],
    [25, 'storage', srcA],
    [40, 'uniform', vu],
    [41, rw ? 'storage' : 'read-only-storage', set],
    [42, 'storage', info],
  ];
  const filtList = (set) => [
    [40, 'uniform', vuL],
    [41, 'read-only-storage', set],
    [42, 'read-only-storage', info],
    [44, 'read-only-storage', srcK],
    [45, 'read-only-storage', srcA],
    [46, 'storage', kb],
    [47, 'storage', ab],
    [48, 'storage', bA],
  ];
  const markList = (set, t) => [
    [40, 'uniform', vu2],
    [41, 'storage', set],
    [43, 'uint', t],
  ];
  const countList = (set) => [
    [40, 'uniform', vu2],
    [41, 'storage', set],
  ];
  const idList = [
    ...B2,
    [22, 'read-only-storage', fb],
    [23, 'read-only-storage', recb],
    [24, 'read-only-storage', srcK],
    [25, 'read-only-storage', lb],
    [40, 'uniform', vu2],
    [42, 'read-only-storage', info],
  ];
  const nStore = (list) => list.filter((e) => /storage/.test(e[1])).length;
  if (!fits(env, Math.max(nStore(cullList(B2, vu2, null, true)), nStore(idList)))) return null;
  const quiet = (fn) => {
    dev.pushErrorScope('validation');
    try {
      return fn();
    } finally {
      dev.popErrorScope().catch(() => {});
    }
  };
  const layout = (list, vis) =>
    quiet(() =>
      dev.createBindGroupLayout({
        entries: list.map(([binding, type]) => ({
          binding,
          visibility: vis,
          ...(type === 'tex'
            ? { texture: { viewDimension: '2d-array' } }
            : type === 'tex2'
              ? { texture: {} }
              : type === 'uint'
                ? { texture: { sampleType: 'uint' } }
                : type === 'smp'
                  ? { sampler: {} }
                  : { buffer: { type } }),
        })),
      }),
    );
  const bind = (l, list) =>
    dev.createBindGroup({
      layout: l,
      entries: list.map(([binding, type, r]) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
    });
  const L = {
    alloc: layout(cullList(B2, vu2, null, true), 4),
    look: layout(cullList(B2, vu2, null, false), 4),
    filt: layout(filtList(null), 4),
    mark: layout(markList(), 4),
    count: layout(countList(), 4),
    id: layout(idList, 1),
  };
  const module = async (code, label) => {
    const m = quiet(() =>
      dev.createShaderModule({
        code: label === 'vsId' || label === 'swCull' ? code : code.replaceAll('@group(1)', '@group(0)'),
        label,
      }),
    );
    const e = (await m.getCompilationInfo()).messages.filter((q) => q.type === 'error');
    if (e.length) throw new Error(label + ': ' + e.map((q) => q.lineNum + ' ' + q.message).join('\n'));
    return m;
  };
  const own = (mod, l, e) =>
    dev.createComputePipelineAsync({
      layout: quiet(() => dev.createPipelineLayout({ bindGroupLayouts: [l] })),
      compute: { module: mod, entryPoint: e },
    });
  const shared = async (code, l, e) =>
    dev.createComputePipelineAsync({
      layout: quiet(() => dev.createPipelineLayout({ bindGroupLayouts: [env.frameBGL, l] })),
      compute: { module: await module(env.commonWGSL + '\n' + code, e), entryPoint: e },
    });
  const [fm, mm, cm, im] = await Promise.all([
    module(FILTER, 'vsFilter'),
    module(MARK, 'vsMark'),
    module(COUNT, 'vsCount'),
    module(env.commonWGSL + '\n' + plan.id[0], 'vsId').catch((e) => {
      if (plan.id[1]) return module(env.commonWGSL + '\n' + plan.id[1], 'vsId');
      throw e;
    }),
  ]);
  const [alloc, look, filt, head, mark, count, id, lay] = await Promise.all([
    shared(plan.alloc, L.alloc, 'swCull'),
    shared(plan.look, L.look, 'swCull'),
    own(fm, L.filt, 'vsFilter'),
    own(fm, L.filt, 'vsHead'),
    own(mm, L.mark, 'vsMark'),
    own(cm, L.count, 'vsCount'),
    dev.createRenderPipelineAsync({
      layout: quiet(() => dev.createPipelineLayout({ bindGroupLayouts: [env.frameBGL, L.id] })),
      vertex: { module: im, entryPoint: 'vs' },
      fragment: { module: im, entryPoint: 'fs', targets: [{ format: 'r32uint' }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater-equal' },
    }),
    own(cm, L.count, 'vsLay'),
  ]);
  const P = { alloc, look, filt, head, mark, count, id, lay };
  const idG = bind(L.id, idList);
  const sets = new Map();
  let cur = null,
    scratch = null,
    active = null;
  const stats = { shots: {} };
  const sig = (fr, U, SU) =>
    [
      (fr.width / fr.height).toFixed(2),
      U[27],
      U[20],
      U[21],
      U[22],
      U[40],
      U[43],
      U[47],
      U[80],
      U[81],
      U[83],
      ...SU.slice(0, 9),
      SU[11],
      SU[15],
      SU[21],
      SU[48],
      SU[51],
      SU[52],
      SU[54],
      ...SU.slice(64, 68),
      params.visn,
      params.visscale,
      params.vismargin,
      params.vistrimm,
    ].join();
  function frame(t, fr, U) {
    cur = null;
    if (!(params.viscull > 0) || !fr.shot || fr.override) return;
    const name = typeof fr.shot === 'object' ? fr.shot.name : fr.shot;
    const shot = plan.shots.find((s) => s.name === name);
    if (!shot || !(t >= shot.t0 && t <= shot.t1)) return;
    cur = { t, fr, U, shot };
  }
  function onPath(shot, t, fr) {
    const V = view(ctx.camera(Math.min(t, shot.t1 - 1e-4)), fr.width / fr.height),
      m = proj(V),
      s = fr.viewProj;
    if (Math.hypot(...sub3(V.p, fr.camPos)) > 0.01) return false;
    const e = shot.lodEye || shot.mid.position;
    if (Math.hypot(...sub3(e, fr.lodEye)) > 0.01) return false;
    for (let i = 0; i < 16; i++) if (Math.abs(m[i] - s[i]) > 2e-3 * Math.max(1, Math.abs(s[i]))) return false;
    return true;
  }
  function windowOf(views, eye, reach, dmax) {
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    for (const V of views) {
      x0 = Math.min(x0, V.p[0]);
      x1 = Math.max(x1, V.p[0]);
      z0 = Math.min(z0, V.p[2]);
      z1 = Math.max(z1, V.p[2]);
      for (const a of [-1, 0, 1])
        for (const b of [-1, 0, 1]) {
          const d = norm3([0, 1, 2].map((i) => V.f[i] + a * V.r[i] * V.tx + b * V.u[i] * V.ty));
          const x = V.p[0] + d[0] * reach,
            z = V.p[2] + d[2] * reach;
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          z0 = Math.min(z0, z);
          z1 = Math.max(z1, z);
        }
    }
    const mg = 4 + reach * 0.05;
    x0 = Math.max(x0 - mg, G.minX, eye[0] - dmax);
    x1 = Math.min(x1 + mg, G.minX + G.size, eye[0] + dmax);
    z0 = Math.max(z0 - mg, G.minZ, eye[2] - dmax);
    z1 = Math.min(z1 + mg, G.minZ + G.size, eye[2] + dmax);
    const i0 = Math.floor(x0 / CELL),
      j0 = Math.floor(z0 / CELL);
    return [
      i0,
      j0,
      Math.max(0, Math.min(1500, Math.ceil(x1 / CELL) - i0)),
      Math.max(0, Math.min(1500, Math.ceil(z1 / CELL) - j0)),
    ];
  }
  function targets(w, h) {
    if (scratch && scratch.w === w && scratch.h === h) return scratch;
    drop();
    const id = dev.createTexture({ size: [w, h], format: 'r32uint', usage: 16 | 4 }),
      dp = dev.createTexture({ size: [w, h], format: 'depth32float', usage: 16 });
    return (scratch = { w, h, id, dp, idv: id.createView(), dpv: dp.createView() });
  }
  function drop() {
    if (scratch) {
      scratch.id.destroy();
      scratch.dp.destroy();
      scratch = null;
    }
  }
  const zeroArgs = new Uint32Array(32);
  zeroArgs.set(args);
  const zeroB = mk(128, 4 | 8);
  dev.queue.writeBuffer(zeroB, 0, zeroArgs);
  function bake(enc, shot, fr, U, SU, key) {
    const t0 = performance.now(),
      aspect = fr.width / fr.height,
      dur = shot.t1 - shot.t0;
    const at = (u) => shot.t0 + Math.min(dur - 1e-3, Math.max(0, u * dur));
    const eye = [U[20], U[21], U[22]],
      dmax = SU[2] / U[27] + Math.hypot(U[40], U[43]) + 1;
    const bound = Array.from({ length: NV }, (_, i) => view(ctx.camera(at(i / (NV - 1))), aspect));
    const reach = dmax + Math.max(...bound.map((V) => Math.hypot(V.p[0] - eye[0], V.p[2] - eye[2])));
    const grid = windowOf(bound, eye, reach, dmax);
    const nC = grid[2] * grid[3];
    const set = { key, grid, ok: false, shot };
    if (!nC) return set;
    const eAt = HEAD + nC,
      bAt = eAt + MAXE * 4,
      words = bAt + MAXF / 2;
    set.buf = mk(words * 4, 128 | 4 | 8);
    set.words = words;
    const lim = dev.limits.maxTextureDimension2D,
      sc = Math.min(params.visscale, lim / fr.width, lim / fr.height, Math.sqrt(8.5e6 / (fr.width * fr.height)));
    const W = Math.round(fr.width * sc),
      H = Math.round(fr.height * sc),
      T = targets(W, H);
    let travel = 0;
    for (let i = 1; i < NV; i++) travel += Math.hypot(...sub3(bound[i].p, bound[i - 1].p));
    const N = Math.max(2, Math.round(params.visn || Math.min(96, Math.max(48, dur * 9, travel * 30)))),
      wide = 1 + params.vismargin;
    const vuni = (m, opt) => {
      const a = new ArrayBuffer(VUB),
        f = new Float32Array(a);
      f.set(m, 0);
      new Int32Array(a, 64, 4).set(grid);
      new Uint32Array(a, 80, 4).set([eAt, bAt, MAXE, MAXF]);
      f.set(opt, 24);
      f.set([NV, 1, params.vistrimm, 0], 28);
      bound.forEach((V, i) => {
        f.set([...V.p, 1], 32 + i * 4);
        f.set(planes(proj(V, 1.05)), 32 + NV * 4 + i * 20);
      });
      return new Uint8Array(a);
    };
    set.live = vuni(new Float32Array(16), [0, 0, 0, 0]);
    const STRIDE = 2048,
      stage = new Uint8Array(STRIDE * (N + 1)),
      wins = [];
    const put = (i, V, t, m, opt, win) => {
      const o = i * STRIDE,
        b = new Float32Array(stage.buffer, o, 128),
        s = new Float32Array(stage.buffer, o + 512, SU.length);
      b.set(U);
      b.set(planes(proj(V, wide)), 0);
      b.set(V.p, 24);
      b[28] = t;
      b[29] = t;
      b[30] = (2 * V.ty) / fr.height;
      s.set(SU);
      s.set(win, 16);
      stage.set(vuni(m, opt), o + 1024);
      stage.set(new Uint8Array(zeroArgs.buffer), o + 896);
      wins.push(win);
    };
    put(0, bound[NV >> 1], at(0.5), proj(bound[NV >> 1]), [0, 0, 0, 0], grid);
    for (let i = 0; i < N; i++) {
      const t = at(i / (N - 1)),
        V = view(ctx.camera(t), aspect);
      const jx = i === 0 || i === N - 1 ? 0 : ((halton(i, 2) - 0.5) * 2) / W,
        jy = i === 0 || i === N - 1 ? 0 : ((halton(i, 3) - 0.5) * 2) / H;
      put(i + 1, V, t, proj(V, wide, jx, jy), [0, 0, 0, 0], windowOf([V], eye, reach, dmax));
    }
    const sb = dev.createBuffer({ size: stage.byteLength, usage: 4 | 8 });
    dev.queue.writeBuffer(sb, 0, stage);
    const load = (i) => {
      const o = i * STRIDE;
      enc.copyBufferToBuffer(sb, o, bu2, 0, 512);
      enc.copyBufferToBuffer(sb, o + 512, su2, 0, SU.byteLength);
      enc.copyBufferToBuffer(sb, o + 896, srcA, 0, 128);
      enc.copyBufferToBuffer(sb, o + 1024, vu2, 0, VUB);
    };
    const cull = (pipe, g, i) => {
      const p = enc.beginComputePass({ label: 'sward-vis' });
      p.setBindGroup(0, env.frameBG);
      p.setBindGroup(1, g);
      p.setPipeline(pipe);
      p.dispatchWorkgroups(Math.ceil(wins[i][2] / 8), Math.ceil(wins[i][3] / 8));
      p.end();
    };
    const gA = bind(L.alloc, cullList(B2, vu2, set.buf, true)),
      gL = bind(L.look, cullList(B2, vu2, set.buf, false)),
      gM = bind(L.mark, markList(set.buf, T.idv)),
      gC = bind(L.count, countList(set.buf));
    load(0);
    cull(P.alloc, gA, 0);
    for (let i = 1; i <= N; i++) {
      load(i);
      cull(P.look, gL, i);
      const rp = enc.beginRenderPass({
        label: 'sward-vis',
        colorAttachments: [{ view: T.idv, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
        depthStencilAttachment: { view: T.dpv, depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 0 },
      });
      rp.setPipeline(P.id);
      rp.setBindGroup(0, env.frameBG);
      rp.setBindGroup(1, idG);
      rp.setIndexBuffer(ib, 'uint32');
      for (let l = 0; l < LODS.length; l++) rp.drawIndexedIndirect(srcA, l * 20);
      rp.end();
      const p = enc.beginComputePass({ label: 'sward-vis' });
      p.setPipeline(P.mark);
      p.setBindGroup(0, gM);
      p.dispatchWorkgroups(Math.ceil(W / 8), Math.ceil(H / 8));
      p.end();
    }
    {
      const p = enc.beginComputePass({ label: 'sward-vis' });
      p.setPipeline(P.count);
      p.setBindGroup(0, gC);
      p.dispatchWorkgroups(1024, Math.ceil(MAXE / 65536));
      p.setPipeline(P.lay);
      p.dispatchWorkgroups(1);
      p.end();
    }
    const rb = dev.createBuffer({ size: HEAD * 4, usage: 1 | 8 });
    enc.copyBufferToBuffer(set.buf, 0, rb, 0, HEAD * 4);
    const st = (stats.shots[shot.name] = { samples: N, size: [W, H], mb: +((words * 4) / 1e6).toFixed(1) });
    const fail = (why) => {
      set.ok = false;
      st.off = why;
      console.warn(`visible: ${shot.name} draws every fibre (${why})`);
    };
    set.check = new Promise((res) => setTimeout(res, 0))
      .then(() => rb.mapAsync(1))
      .then(() => {
        const a = new Uint32Array(rb.getMappedRange().slice(0));
        rb.destroy();
        sb.destroy();
        Object.assign(st, {
          ms: Math.round(performance.now() - t0),
          fibres: a[0],
          records: a[1],
          overflow: a[2],
          all: [...a.slice(4, 8)],
          seen: [...a.slice(8, 12)],
        });
        const all = st.all.reduce((x, y) => x + y, 0),
          seen = st.seen.reduce((x, y) => x + y, 0);
        if (!all || !a[12] || seen < MINSEEN * all) fail(`${seen} of ${all} fibres seen`);
      })
      .catch((e) => fail('readback failed: ' + (e?.message || e)));
    set.fail = fail;
    set.gLook = bind(L.look, cullList(B, vuL, set.buf, false));
    set.gFilt = bind(L.filt, filtList(set.buf));
    set.ok = true;
    set.peak = W * H * 8;
    stats.scratchMB = +(set.peak / 1e6).toFixed(1);
    return set;
  }
  let bound = null,
    tries = 0;
  return {
    frame,
    cull(enc, SU, win) {
      active = null;
      if (scratch && plan.shots.every((s) => sets.has(s.name))) drop();
      if (!cur || !win[0] || !win[1]) return false;
      const { t, fr, U, shot } = cur;
      if (!onPath(shot, t, fr)) {
        stats.off = (stats.off || 0) + 1;
        return false;
      }
      const key = sig(fr, U, SU);
      let set = sets.get(shot.name);
      if (!set || set.key !== key) {
        if (set) {
          if (tries++ > 6 && !params.visall) return false;
          if (set.buf) {
            const b = set.buf;
            bytes -= set.words * 4;
            setTimeout(() => b.destroy(), 1000);
          }
        }
        dev.pushErrorScope('out-of-memory');
        dev.pushErrorScope('validation');
        try {
          set = bake(enc, shot, fr, U, SU, key);
        } catch (e) {
          set = { key, ok: false };
          stats.shots[shot.name] = { off: e.message };
          console.warn('visible: ' + e.message);
        }
        const made = set;
        for (let i = 0; i < 2; i++)
          dev.popErrorScope().then(
            (e) => {
              if (e) made.fail?.(e.message);
            },
            () => {},
          );
        sets.set(shot.name, set);
        bound = null;
      }
      if (!set.ok) return false;
      const lk = params.visgrow + ',' + params.vistrim;
      if (set.lk !== lk) {
        const f = new Float32Array(set.live.buffer);
        f[27] = params.visgrow;
        f[29] = params.vistrim;
        set.lk = lk;
        bound = null;
      }
      if (bound !== set) {
        dev.queue.writeBuffer(vuL, 0, set.live);
        bound = set;
      }
      enc.copyBufferToBuffer(zeroB, 0, srcA, 0, 128);
      dev.queue.writeBuffer(bA, 0, bArgs);
      const p = enc.beginComputePass({ label: 'sward-cull' });
      p.setBindGroup(0, env.frameBG);
      p.setBindGroup(1, set.gLook);
      p.setPipeline(P.look);
      p.dispatchWorkgroups(Math.ceil(win[0] / 8), Math.ceil(win[1] / 8));
      p.end();
      const q = enc.beginComputePass({ label: 'sward-filter' }),
        gy = Math.ceil(KTOT / 65536);
      q.setBindGroup(0, set.gFilt);
      q.setPipeline(P.filt);
      q.dispatchWorkgroups(1024, gy);
      q.setPipeline(P.head);
      q.dispatchWorkgroups(128, NB);
      q.end();
      active = set;
      return true;
    },
    packed: { args: bA, index: bIb, buckets: BUCKETS },
    draw(pass) {
      if (!active) return false;
      pass.setIndexBuffer(bIb, 'uint32');
      for (let b = 0; b < NB; b++) if (params.vistrim >= 0.5 || !BUCKETS[b][1]) pass.drawIndexedIndirect(bA, b * 20);
      return true;
    },
    async drawn() {
      const rb = dev.createBuffer({ size: 512, usage: 9 });
      const e = dev.createCommandEncoder();
      e.copyBufferToBuffer(bA, 0, rb, 0, 512);
      dev.queue.submit([e.finish()]);
      await rb.mapAsync(1);
      const a = new Uint32Array(rb.getMappedRange());
      let tris = 0;
      const fibres = BUCKETS.map((b, i) => {
        tris += (a[i * 5] * a[i * 5 + 1]) / 3;
        return a[64 + i];
      });
      rb.destroy();
      return { tris, fibres };
    },
    get active() {
      return active && active.shot.name;
    },
    info: () => ({ ...stats, mb: +(bytes / 1e6).toFixed(1), active: active && active.shot.name }),
  };
}
