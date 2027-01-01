import { detailCode } from './detail.js';

export const LEAFMM = [62, 152];

const VS = `@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(q * 2.0 - 1.0, 0.0, 1.0); }`;

const U = `struct U { size: vec2u, part: u32, mode: u32, mm: vec2f, bump: f32, leaf: f32, src: vec4f, dst: vec4f, k: vec4f, g: vec4f, rect: vec4f, o: vec4f, e: vec4f, win: vec4f, x: vec4f, y: vec4f, z: vec4f };
@group(0) @binding(0) var<uniform> u: U;`;

const SRC = `
@group(0) @binding(4) var tC: texture_2d_array<f32>;
@group(0) @binding(5) var tD: texture_2d_array<f32>;
@group(0) @binding(6) var sm: sampler;
fn lq(q: vec2f) -> vec2f {
  let c = clamp(q, vec2f(0.004), vec2f(0.996)); return select(c, c * 0.9375 + 0.03125, u.src.w > 0.5);
}
fn col(q: vec2f, l: f32) -> vec3f {
  if (u.src.z > 0.5) {
    let c = textureSampleLevel(tD, sm, lq(q), u32(u.src.x), l).rgb; return c * c;
  }
  return textureSampleLevel(tC, sm, lq(q), u32(u.src.x), l).rgb;
}
fn tr(q: vec2f, l: f32) -> f32 {
  let c = textureSampleLevel(tD, sm, lq(q), u32(u.src.y), l); return select(c.x, c.z, u.src.z > 0.5);
}
fn L(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
//
fn src(q: vec2f, l: f32) -> vec3f {
  if (u.src.z > 1.5) { let c = clamp(q, vec2f(0.0), vec2f(0.9999)); let k = floor(c * 2.0);
    return textureSampleLevel(tC, sm, (c * 2.0 - k) * 0.9375 + 0.03125, u32(u.src.x) + u32(k.x) + 2u * u32(k.y), max(l - 1.0, 0.0)).rgb;
  }
  return textureSampleLevel(tC, sm, q, u32(u.src.x), l).rgb;
}
`;

const MAP = `
fn uq(fc: vec2f) -> vec2f {
  var q = u.rect.xy + fc / 512.0 * u.rect.zw;
  q.x = select(clamp(q.x, u.win.x, u.win.z), fract(q.x), u.o.y > 0.5);
  q.y = select(clamp(q.y, u.win.y, u.win.w), fract(q.y), u.o.z > 0.5);
  return q;
}
`;

const FIELD =
  VS +
  U +
  SRC +
  `
const AN = vec2f(1.0, 0.45);
fn ring(q: vec2f, r: f32, l: f32) -> vec4f { var a = vec4f(col(q, l), tr(q, l));
  for (var k = 0; k < 8; k++) {
    let an = f32(k) * 0.7854; let o = vec2f(cos(an), sin(an)) * r * AN; a += vec4f(col(q + o, l), tr(q + o, l));
  }
  return a / 9.0;
}
fn side(y: f32) -> f32 { return 0.5 * (tr(vec2f(0.29, y), 4.0) + tr(vec2f(0.71, y), 4.0)); }
fn ribW(y: f32) -> f32 {
  let tc = tr(vec2f(0.5, y), 2.5); let ts = side(y);
  if (ts - tc < 0.15) { return 0.0; }
  let th = tc + (ts - tc) * 0.2;
  var w = 0.0;
  for (var sg = -1.0; sg <= 1.0; sg += 2.0) {
    var prev = tc; var e = 0.16;
    for (var k = 1; k <= 20; k++) { let o = f32(k) * 0.008; let t = tr(vec2f(0.5 + sg * o, y), 2.5);
      if (t > th) { e = o - 0.008 * (t - th) / max(t - prev, 1e-3); break; } prev = t; }
    w += e * 0.5;
  }
  return w;
}
struct FO { @location(0) a: vec4f };
@fragment fn fs(@builtin(position) fc: vec4f) -> FO {
  let q = fc.xy / 512.0;
  var blw = ring(q, 0.03, 3.0).a;
  let ts = side(q.y);
  var rib = 0.0;
  if (abs(q.x - 0.5) < 0.2) {
    var hw = 0.0; for (var k = -2; k <= 2; k++) { hw += ribW(q.y + f32(k) * 0.012) * 0.2; }
    let tp = clamp((q.y - 0.38) / 0.58, 0.0, 1.0);
    hw = min(hw * 0.8, 0.1 * pow(1.0 - tp, 1.6) + 0.008);
    rib = clamp(0.5 + (hw - abs(q.x - 0.5)) * mix(10.0, 16.0, tp), 0.0, 1.0) * step(0.004, hw);
  }
  blw = max(blw, ts * (1.0 - smoothstep(0.15, 0.25, abs(q.x - 0.5))));
  return FO(vec4f(0.0, rib, 0.0, clamp(blw, 0.0, 1.0)));
}
`;

const gen = (kinds) =>
  detailCode(kinds) +
  U +
  SRC +
  MAP +
  `
@group(0) @binding(1) var<storage, read_write> G: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> Wt: array<vec4f>;
@group(0) @binding(7) var tF: texture_2d<f32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let q = uq(vec2f(id.xy) + 0.5);
  let tx = u.mm * u.rect.zw / 512.0;
  var p = q * u.mm; var part = u.part; var amt = 1.0;
  gPer = u.mm;
  var w4 = vec4f(1.0);
  gMid = max(u.e.w, 0.001);
  ${
    kinds.includes(9)
      ? `  let qc = clamp(q, vec2f(0.0), vec2f(1.0)); p = qc * u.mm;
  gF = textureSampleLevel(tF, sm, clamp(qc, vec2f(0.001), vec2f(0.999)), 0.0); let gOld = col(qc, 0.0);
  let wgt = step(abs(qc.x - 0.5), leafHalf(qc.y));
  w4 = vec4f(gOld * wgt, wgt);`
      : `
let old = src(q, 0.0);
w4 = vec4f(old + 0.002, 1.0);
if (u.mode == 2u) {
  let pod = min(floor(q.x * 4.0), 3.0); gPer = vec2f(u.mm.x * 0.25, u.mm.y);
  p = vec2f(q.x * 4.0 - pod, q.y) * gPer; part = u.part + u32(pod);
} else if (u.mode == 5u) {
  let b = min(floor(q.y * 4.0), 3.0); gPer = vec2f(u.mm.x, u.mm.y * 0.25);
  p = vec2f(q.x, q.y * 4.0 - b) * gPer; part = u.part + u32(b);
  //
  let wide = textureSampleLevel(tC, sm, q, u32(u.src.x), 4.0).rgb;
  amt = 1.0 - smoothstep(0.04, 0.12, (wide.g / max(wide.r, 1e-3) - old.g / max(old.r, 1e-3)) / max(wide.g / max(wide.r, 1e-3), 1e-3));
} else if (u.mode == 3u) {
  //
  let b = min(floor(q.y * 10.0), 5.0);
  gPer = vec2f(u.mm.x, select(select(10.0, 15.0, b == 4.0), 3.0, b == 5.0));
  gKind = select(select(0u, 1u, b == 4.0), 2u, b == 5.0);
  p = vec2f(q.x, clamp((q.y * 10.0 - b - 0.04) / 0.92, 0.0, 1.0)) * gPer; part = u.part + u32(b);
  if (b < 2.0) { w4 *= 0.1; }
} else if (u.o.x > 0.5) { gPer = u.mm.yx; p = p.yx; }
`
  }
  var D = detailIn(p * 0.001, max(tx.x, tx.y) * 0.001, part);
  ${
    kinds.includes(9)
      ? ''
      : `  if (u.mode == 6u) {
    //
    let l0 = L(old); let l1 = L(textureSampleLevel(tC, sm, q, u32(u.src.x), 4.5).rgb);
    let rel = clamp(l0 / max(l1, 1e-3), 0.4, 1.8);
    let cv = textureSampleLevel(tC, sm, q, u32(u.src.x), 1.0).rgb;
    let gapw = 1.0 - smoothstep(0.7, 1.0, L(cv) / max(l1, 1e-3));
    let tone = vn(p, vec2f(14.0, 14.0), 1200u) - 0.5;
    let k6 = pow(rel, 0.7 * gMid) * (1.0 - 0.15 * gapw * min(gMid, 1.3)) * (1.0 + 0.35 * tone * gMid);
    D.color = vec3f(k6, k6 * mix(1.0, k6, 0.1), k6 * mix(1.0, k6, 0.2));
    D.height = (rel - 1.0) * 0.003 * gMid; D.cavity = 1.0 - 0.5 * gapw * min(gMid, 1.3); D.rough = 0.0;
    if (q.y < 0.6) { amt = 0.0; w4 *= 0.0; }
  }
  if (u.y.x > 0.0) {
    //
    let lv = log2(max(u.y.y, 1.0));
    let r = u.y.y / 512.0 * u.z.xy;
    let ln = max(lv - 3.0, 0.0);
    let c0 = src(q, ln); let l0 = L(c0) + 0.01;
    var acc = l0; var ws = 1.0;
    for (var k = 0; k < 16; k++) { let an = f32(k) * 2.39996; let rr = sqrt((f32(k) + 0.5) / 16.0);
      let o = vec2f(cos(an), sin(an)) * rr; let l = L(src(q + o * r * 1.5, lv - 1.5)) + 0.01;
      //
      let dl = log(l / l0) / 0.9; let w = exp(-dl * dl);
      acc += l * w; ws += w;
}
    let rel = clamp(l0 / (acc / ws), 0.55, 1.8);
    let M = min(gMid, 1.5);
    let k7 = clamp(pow(rel, u.y.x * M), 0.6, 1.6);
    //
    let pale = u.z.z * smoothstep(0.45, 0.75, c0.g / max(c0.r, 1e-3));
    D.color = mix(D.color, vec3f(1.0), pale * 0.8);
    D.color *= k7; D.height += (rel - 1.0) * 0.0015 * M; D.cavity *= 1.0 - 0.15 * clamp(1.0 - rel, 0.0, 1.0);
  }
`
  }
  D.color = mix(vec3f(1.0), D.color, u.k.x * amt); D.rough *= amt * u.e.y; D.height *= amt;
  D.cavity = mix(1.0, D.cavity, amt);
  let i = u32(u.dst.w) * 262144u + id.y * 512u + id.x;
  Wt[i] = w4;
  let gi = (id.y * 512u + id.x) * 3u;
  G[gi] = vec4f(D.color, D.rough); G[gi + 1u] = vec4f(D.height * 1000.0, D.cavity, D.metal, 0.0);
  G[gi + 2u] = vec4f(select(D.height * 1000.0, gRelief, u.mode == 2u), 0.0, 0.0, 0.0);
}
`;

const DER =
  U +
  `
@group(0) @binding(1) var<storage, read> G: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> O: array<vec4f>;
fn at(c: vec2i) -> u32 {
  var w = clamp(c, vec2i(0), vec2i(511));
  if (u.leaf < 0.5) { w = ((c % 512) + 512) % 512; }
  return u32(w.y * 512 + w.x) * 3u;
}
fn H(c: vec2i) -> f32 { return G[at(c) + 2u].x; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy); let tx = u.mm * u.rect.zw / 512.0; let o = at(c);
  let g = clamp(vec2f(H(c + vec2i(1, 0)) - H(c - vec2i(1, 0)), H(c + vec2i(0, 1)) - H(c - vec2i(0, 1))) / (2.0 * tx), vec2f(-3.0), vec2f(3.0)) * u.bump;
  var n = normalize(vec3f(-g, 1.0)).xy; let m = length(n); if (m > 0.92) { n *= 0.92 / m; }
  let b = G[o + 1u];
  let d = o + u32(u.dst.w) * 786432u;
  O[d] = vec4f(clamp(G[o].rgb, vec3f(0.08), vec3f(6.0)), G[o].a); O[d + 1u] = vec4f(n, b.y, b.z);
}
`;

const HGT =
  U +
  `
@group(0) @binding(1) var<storage, read> G: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> O: array<vec2f>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let q = (vec2f(id.xy) + 0.5) / 512.0;
  var l = (q - u.rect.xy) / u.rect.zw;
  if (u.o.y > 0.5) { l.x = fract(l.x); }
  if (any(l < vec2f(0.0)) || any(l >= vec2f(1.0)) || (u.mode == 6u && q.y < 0.6)) { return; }
  let c = min(vec2u(l * 512.0), vec2u(511u));
  let g = G[(c.y * 512u + c.x) * 3u + 1u];
  O[id.y * 512u + id.x] = vec2f(g.x, 1.0 - g.y);
}
`;

const SUM =
  U +
  `
@group(0) @binding(1) var<storage, read> O: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> M: array<vec4f>;
@group(0) @binding(3) var<storage, read> Wt: array<vec4f>;
var<workgroup> A: array<vec4f, 256>; var<workgroup> B: array<vec4f, 256>; var<workgroup> C: array<vec4f, 256>;
var<workgroup> A2: array<vec4f, 256>; var<workgroup> C2: array<vec4f, 256>;
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) li: u32) {
  let n = 262144u * u32(u.e.x); var a = vec4f(0.0); var b = vec4f(0.0); var c = vec4f(0.0); var a2 = vec4f(0.0); var c2 = vec4f(0.0);
  for (var i = li * 2u; i < n; i += 512u) { let q = O[i * 3u + 1u]; let w = Wt[i]; let s2 = select(0.0, q.w, u.x.z > 0.5); let o = O[i * 3u];
    a += o * w * (1.0 - s2); c += w * (1.0 - s2); a2 += o * w * s2; c2 += w * s2; b += vec4f(q.z, q.w, 1.0, 0.0) * w.w; }
  A[li] = a; B[li] = b; C[li] = c; A2[li] = a2; C2[li] = c2; workgroupBarrier();
  for (var s = 128u; s > 0u; s >>= 1u) { if (li < s) { A[li] += A[li + s]; B[li] += B[li + s]; C[li] += C[li + s]; A2[li] += A2[li + s]; C2[li] += C2[li + s]; } workgroupBarrier(); }
  if (li == 0u) { M[0] = A[0] / max(C[0], vec4f(1e-3)); M[1] = B[0] / max(B[0].z, 1.0); M[2] = select(M[0], A2[0] / max(C2[0], vec4f(1e-3)), u.x.z > 0.5); }
}`;

const PACK =
  VS +
  U +
  MAP +
  `
@group(0) @binding(1) var<storage, read> O: array<vec4f>;
@group(0) @binding(2) var<storage, read> M: array<vec4f>;
@group(0) @binding(4) var tC: texture_2d_array<f32>;
@group(0) @binding(5) var tD: texture_2d_array<f32>;
@group(0) @binding(6) var sm: sampler;
fn nrm(a: vec2f, b: vec2f) -> vec2f {
  var n = (a * 2.0 - 1.0) * u.k.z + b * u.k.y; let m = length(n); if (m > 0.95) { n *= 0.95 / m; }
  return n * 0.5 + 0.5;
}
//
fn big(t: texture_2d_array<f32>, q: vec2f, l: u32) -> vec4f {
  let x = q * 512.0 - 0.5; let i = floor(x); let f = x - i; let f2 = f * f; let f3 = f2 * f;
  let w0 = -0.5 * f + f2 - 0.5 * f3; let w1 = 1.0 - 2.5 * f2 + 1.5 * f3; let w2 = 0.5 * f + 2.0 * f2 - 1.5 * f3;
  let w3 = -0.5 * f2 + 0.5 * f3;
  let w12 = w1 + w2; let c = i + 0.5;
  let p0 = (c - 1.0) / 512.0; let p3 = (c + 2.0) / 512.0; let p12 = (c + w2 / w12) / 512.0;
  let r = textureSampleLevel(t, sm, vec2f(p12.x, p0.y), l, 0.0) * (w12.x * w0.y) + textureSampleLevel(t, sm, vec2f(p0.x, p12.y), l, 0.0) * (w0.x * w12.y)
  + textureSampleLevel(t, sm, p12, l, 0.0) * (w12.x * w12.y) + textureSampleLevel(t, sm, vec2f(p3.x, p12.y), l, 0.0) * (w3.x * w12.y)
  + textureSampleLevel(t, sm, vec2f(p12.x, p3.y), l, 0.0) * (w12.x * w3.y);
  return clamp(r / (w12.x * (w0.y + w12.y + w3.y) + w12.y * (w0.x + w3.x)), vec4f(0.0), vec4f(1.0));
}
fn rd(t: texture_2d_array<f32>, fc: vec2f, l: u32) -> vec4f {
  if (u.e.z < 0.5) { return textureLoad(t, vec2i(fc), l, 0); }
  return big(t, uq(fc), l);
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let c = vec2i(fc.xy); let o = (u32(c.y * 512 + c.x) + u32(u.dst.w) * 262144u) * 3u;
  let a = O[o]; let b = O[o + 1u];
  let s2 = select(0.0, b.w, u.x.z > 0.5); let mean = mix(M[0], M[2], s2);
  let gain = mix(u.g.rgb, vec3f(1.0) + (u.g.rgb - 1.0) * 0.4, select(0.0, 1.0 - s2, u.x.z > 0.5));
  var cm = a.rgb / mix(vec3f(1.0), max(mean.rgb, vec3f(0.05)), u.x.x) * gain; let ro = a.a - mean.a;
  var cv = (b.z - M[1].x) * u.k.w;
  let mode = u32(u.dst.z);
  let cl = u32(u.src.x); let dl = u32(u.dst.x); let ml = u32(u.dst.y);
  switch mode {
    case 1u: { let s = rd(tC, fc.xy, cl); return vec4f(s.rgb * cm, s.a); }
    case 2u: {
      let s = rd(tD, fc.xy, dl);
      return vec4f(nrm(s.xy, b.xy), clamp(s.z + ro, 0.0, 1.0), clamp(s.w - ro * u.g.w, 0.0, 1.0));
    }
    case 3u: { let s = rd(tD, fc.xy, ml); return vec4f(s.xy, clamp(s.z + cv, 0.0, 1.0), s.w); }
    case 4u: {
      let s = textureLoad(tD, c, cl, 0); return vec4f(sqrt(clamp(s.rgb * s.rgb * cm, vec3f(0.0), vec3f(1.0))), s.a);
    }
    case 5u: { let s = textureLoad(tD, c, dl, 0); return vec4f(nrm(s.xy, b.xy), clamp(s.z + cv, 0.0, 1.0), s.w); }
    default: { let s = textureLoad(tD, c, ml, 0); let tl = clamp(dot(cm / gain, vec3f(0.2126, 0.7152, 0.0722)), 0.3, 2.5);
      return vec4f(clamp(s.x + ro, 0.0, 1.0), clamp(s.y - ro * u.g.w, 0.0, 1.0), clamp(s.z * pow(tl, u.x.y), 0.0, 1.0), s.w);
    }
  }
}
`;
const MIP = `
@group(0) @binding(0) var t: texture_2d<f32>; @group(0) @binding(1) var s: sampler;
struct O { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> O {
  let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return O(vec4f(q * 2.0 - 1.0, 0.0, 1.0), vec2f(q.x, 1.0 - q.y));
}
@fragment fn fs(i: O) -> @location(0) vec4f { return textureSampleLevel(t, s, i.uv, 0.0); }
`;

async function mod(d, code, label) {
  d.pushErrorScope('validation');
  const m = d.createShaderModule({ code, label });
  d.popErrorScope().catch(() => {});
  const e = (await m.getCompilationInfo()).messages.filter((x) => x.type === 'error');
  if (e.length)
    throw new Error(
      label +
        ': ' +
        e
          .slice(0, 6)
          .map((x) => `${x.lineNum}: ${x.message}`)
          .join('\n'),
    );
  return m;
}

const MEMBERS = { leaf: [9], rest: [0, 3, 2, 4, 5, 8, 10, 11, 12, 15, 16] };
const FAMILY = (k) => Object.keys(MEMBERS).find((f) => MEMBERS[f].includes(k));

export function prepare(d, only, forHeight = false) {
  const cp = async (c, l) =>
    d.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: await mod(d, c, 'fine-produce-' + l), entryPoint: 'main' },
    });
  const rp = (m, ...f) =>
    d.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module: m, entryPoint: 'vs' },
      fragment: { module: m, entryPoint: 'fs', targets: f.map((format) => ({ format })) },
    });
  const two = async (c, l) => {
    const m = await mod(d, c, 'fine-produce-' + l);
    return Promise.all([rp(m, 'rgba8unorm-srgb'), rp(m, 'rgba8unorm')]);
  };
  const fams = Object.keys(MEMBERS).filter((f) => !only || only.some((k) => MEMBERS[f].includes(k)));
  const p = Promise.all([
    Promise.all(fams.map((f) => cp(gen(MEMBERS[f]), f))).then((L) => Object.fromEntries(fams.map((f, i) => [f, L[i]]))),
    forHeight ? null : cp(DER, 'der'),
    forHeight ? null : cp(SUM, 'sum'),
    forHeight ? [] : two(PACK, 'pack'),
    forHeight ? [] : two(MIP, 'mip'),
    fams.includes('leaf') ? mod(d, FIELD, 'fine-produce-field').then((m) => rp(m, 'rgba16float')) : null,
    forHeight ? cp(HGT, 'height') : null,
  ]);
  p.catch(() => {});
  return p;
}

export async function bake(d, C0, D0, jobs, grow = 0, pipes = prepare(d), only = false) {
  const N = C0.width,
    levels = C0.mipLevelCount,
    c0 = C0.depthOrArrayLayers,
    d0 = D0.depthOrArrayLayers;
  if (N !== 512 || D0.width !== 512 || C0.format !== 'rgba8unorm-srgb' || D0.format !== 'rgba8unorm')
    throw new Error('unexpected props textures');
  const first = c0,
    c1 = c0 + grow,
    d1 = d0 + grow * 2,
    up = (l) => (l >= c0 * 2 ? l + grow * 2 : l);
  if (d1 > d.limits.maxTextureArrayLayers) throw new Error('too many texture layers');
  if (!only && (!(C0.usage & 1) || !(D0.usage & 1))) throw new Error('props textures cannot be copied');
  const [pg, pd, ps, [pkC, pkD], [pmC, pmD], pf, ph] = await pipes;
  const tmp = [],
    keep = [];
  const T_ = (x) => (tmp.push(x), x);
  d.pushErrorScope('out-of-memory');
  d.pushErrorScope('validation');
  let C,
    D,
    err = null;
  const HB = new Map(),
    heights = new Map();
  try {
    const mk = (T, n) => {
      const t = d.createTexture({
        label: 'fine-produce',
        size: [N, N, n],
        mipLevelCount: levels,
        format: T.format,
        usage: 1 | 2 | 4 | 16,
      });
      keep.push(t);
      return t;
    };
    if (!only) {
      C = mk(C0, c1);
      D = mk(D0, d1);
    }
    const S4 = !only && jobs.some((j) => (j.to && j.to.quad) || j.four) ? 4 : 1;
    const G = T_(d.createBuffer({ size: N * N * 48, usage: 128 })),
      O = T_(d.createBuffer({ size: N * N * 48 * S4, usage: 128 })),
      M = T_(d.createBuffer({ size: 48, usage: 128 })),
      Wt = T_(d.createBuffer({ size: N * N * 16 * S4, usage: 128 }));
    const slots = jobs.reduce((n, j) => n + ((j.to && j.to.quad) || j.four ? 17 : 5), 0);
    const UB = new ArrayBuffer(slots * 256),
      uf = new Float32Array(UB),
      uu = new Uint32Array(UB),
      ub = T_(d.createBuffer({ size: UB.byteLength, usage: 64 | 8 }));
    let ui = 0;
    const slot = (t, s, out = 0) => {
      const o = ui * 64;
      uu.set([N, N, t.kind * 16 + (t.seed || 0), t.mode], o);
      uf.set([t.mm[0], t.mm[1], t.bump ?? 1, s.clamp ? 1 : 0], o + 4);
      uf.set(
        [
          t.four && out ? s.col : t.col,
          t.mat,
          t.four ? 2 : t.lod ? 1 : 0,
          t.quad ? 1 : 0,
          t.four ? s.rel : t.rel,
          t.four ? s.mat : t.mat,
          out,
          s.i,
          ...(t.k || [1, 1, 1, 1]),
          ...(t.g || [1, 1, 1, 0]),
          ...s.rect,
          t.turn ? 1 : 0,
          s.wu,
          s.wv,
          0,
          s.n,
          t.rough ?? 1,
          t.to ? 1 : 0,
          t.mid ?? 1,
          ...s.win,
          t.norm ?? 1,
          t.thru || 0,
          t.mode === 1 ? 1 : 0,
          0,
          t.lift || 0,
          t.scale || 16,
          0,
          0,
          ...(t.axis || [1, 1]),
          t.pale || 0,
          0,
        ],
        o + 8,
      );
      return { buffer: ub, offset: 256 * ui++, size: 208 };
    };
    const bg = (p, r) =>
      d.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: Object.entries(r).map(([binding, resource]) => ({ binding: +binding, resource })),
      });
    const view = (t, l, m = 0) =>
      t.createView({ dimension: '2d', baseMipLevel: m, mipLevelCount: 1, baseArrayLayer: l, arrayLayerCount: 1 });
    const smp = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const cs = d.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
    });
    const vC = C0.createView({ dimension: '2d-array' }),
      vD = D0.createView({ dimension: '2d-array' });
    const fT = () => T_(d.createTexture({ size: [N, N], format: 'rgba16float', usage: 4 | 16 })).createView();
    const fA = fT();
    const e = d.createCommandEncoder();
    for (let m = 0; m < (only ? 0 : levels); m++) {
      const s = Math.max(1, N >> m);
      e.copyTextureToTexture({ texture: C0, mipLevel: m }, { texture: C, mipLevel: m }, [s, s, c0]);
      e.copyTextureToTexture({ texture: D0, mipLevel: m }, { texture: D, mipLevel: m }, [s, s, c0 * 2]);
      if (d0 > c0 * 2)
        e.copyTextureToTexture(
          { texture: D0, mipLevel: m, origin: [0, 0, c0 * 2] },
          { texture: D, mipLevel: m, origin: [0, 0, c1 * 2] },
          [s, s, d0 - c0 * 2],
        );
    }
    const pass = (v, p, g) => {
      const r = e.beginRenderPass({
        colorAttachments: [].concat(v).map((view) => ({ view, loadOp: 'clear', storeOp: 'store' })),
      });
      r.setPipeline(p);
      r.setBindGroup(0, g);
      r.draw(3);
      r.end();
    };
    const mips = (T, l) => {
      const pm = T === C ? pmC : pmD;
      for (let m = 1; m < levels; m++) pass(view(T, l, m), pm, bg(pm, { 0: view(T, l, m - 1), 1: smp }));
    };
    for (const t of jobs) {
      const to = t.to,
        n = (to && to.quad) || t.four ? 4 : 1,
        parts = [];
      for (let i = 0; i < n; i++) {
        if (t.four) {
          parts.push({
            i,
            n,
            rect: [((i & 1) - 1 / 30) / 2, ((i >> 1) - 1 / 30) / 2, (0.5 * 512) / 480, (0.5 * 512) / 480],
            win: [0.001, 0.001, 0.999, 0.999],
            wu: 0,
            wv: 0,
            clamp: true,
            col: t.col + i,
            rel: (t.col + i) * 2,
            mat: (t.col + i) * 2 + 1,
          });
          continue;
        }
        if (!to) {
          const g = t.quad ? 1 / 0.9375 : 1,
            o = t.quad ? -0.03125 / 0.9375 : 0;
          parts.push({
            i,
            n,
            rect: [o, o, g, g],
            win: [-1, -1, 2, 2],
            wu: 0,
            wv: 0,
            clamp: t.mode === 1 || t.mode === 2 || t.clamp,
            col: t.lod ? up(t.col) : t.col,
            rel: up(t.rel),
            mat: up(t.mat),
          });
          continue;
        }
        const [x, y, w, h] = to.rect,
          h2 = 0.5 / 512;
        let rect = [x, y, w, h];
        if (n === 4)
          rect = [
            x + (((i & 1) - 1 / 30) * w) / 2,
            y + (((i >> 1) - 1 / 30) * h) / 2,
            ((w / 2) * 512) / 480,
            ((h / 2) * 512) / 480,
          ];
        const l = (to.at ?? first + to.col) + i;
        parts.push({
          i,
          n,
          rect,
          win: [x + h2, y + h2, x + w - h2, y + h - h2],
          wu: to.tile && w === 1 ? 1 : 0,
          wv: to.tile && h === 1 ? 1 : 0,
          clamp: n === 4 || !to.tile,
          col: l,
          rel: l * 2,
          mat: l * 2 + 1,
        });
      }
      const fam = FAMILY(t.kind),
        P = pg[fam];
      for (const s of parts) {
        const s0 = slot(t, only ? { ...s, i: 0 } : s);
        if (t.mode === 1) pass([fA], pf, bg(pf, { 0: s0, 4: vC, 5: vD, 6: cs }));
        const c = e.beginComputePass();
        c.setPipeline(P);
        c.setBindGroup(
          0,
          bg(P, {
            0: s0,
            1: { buffer: G },
            3: { buffer: Wt },
            4: vC,
            ...(fam === 'leaf' ? { 5: vD, 7: fA } : {}),
            6: cs,
          }),
        );
        c.dispatchWorkgroups(N / 8, N / 8);
        if (!only) {
          c.setPipeline(pd);
          c.setBindGroup(0, bg(pd, { 0: s0, 1: { buffer: G }, 2: { buffer: O } }));
          c.dispatchWorkgroups(N / 8, N / 8);
        }
        if (t.keep !== undefined) {
          if (!HB.has(t.keep)) HB.set(t.keep, T_(d.createBuffer({ size: N * N * 8, usage: 128 | 4 })));
          c.setPipeline(ph);
          c.setBindGroup(0, bg(ph, { 0: s0, 1: { buffer: G }, 2: { buffer: HB.get(t.keep) } }));
          c.dispatchWorkgroups(N / 8, N / 8);
        }
        c.end();
      }
      if (only) continue;
      {
        const c = e.beginComputePass();
        c.setPipeline(ps);
        c.setBindGroup(0, bg(ps, { 0: slot(t, parts[0]), 1: { buffer: O }, 2: { buffer: M }, 3: { buffer: Wt } }));
        c.dispatchWorkgroups(1);
        c.end();
      }
      for (const s of parts) {
        const outs = t.lod
          ? [
              [D, s.col, 4],
              [D, s.rel, 5],
              [D, s.mat, 6],
            ]
          : [
              [C, s.col, 1],
              [D, s.rel, 2],
              [D, s.mat, 3],
            ];
        for (const [T, l, out] of outs) {
          const pk = T === C ? pkC : pkD;
          pass(view(T, l), pk, bg(pk, { 0: slot(t, s, out), 1: { buffer: O }, 2: { buffer: M }, 4: vC, 5: vD, 6: cs }));
          mips(T, l);
        }
      }
    }
    for (const [key, b] of HB) {
      const r = T_(d.createBuffer({ size: N * N * 8, usage: 1 | 8 }));
      e.copyBufferToBuffer(b, 0, r, 0, N * N * 8);
      heights.set(key, r);
    }
    d.queue.writeBuffer(ub, 0, UB);
    d.queue.submit([e.finish()]);
    for (const [key, r] of heights) {
      await r.mapAsync(1);
      heights.set(key, new Float32Array(r.getMappedRange().slice(0)));
      r.unmap();
    }
  } catch (x) {
    err = x;
  }
  const v = await d.popErrorScope(),
    o = await d.popErrorScope();
  for (const b of tmp) b.destroy();
  err = err || v || o;
  if (err) {
    for (const t of keep) t.destroy();
    throw new Error(err.message || String(err));
  }
  const added = c1 - c0 + d1 - d0;
  return { col: C, data: D, added, heights, mb: (added * N * N * 4 * 4) / 3 / 1e6 };
}

export async function heights(d, C0, D0, jobs) {
  return (
    await bake(
      d,
      C0,
      D0,
      jobs,
      0,
      prepare(
        d,
        jobs.map((j) => j.kind),
        true,
      ),
      true,
    )
  ).heights;
}
