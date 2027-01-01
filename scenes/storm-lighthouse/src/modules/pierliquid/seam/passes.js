import { GEOM, CELLS, HEAD, STRIDE } from './api.js';
import { SITE } from './site.js';
import { TABLE, CREST_WGSL } from './crest.js';

export const COARSE = 4;

const COMMON = (levels) => /* wgsl */ `
struct U { h: array<vec4f, ${HEAD}>, clip: vec4f, reg: array<vec4i, 2>, k: vec4f, k2: vec4f, k3: vec4f, k4: vec4f, k5: vec4f, k6: vec4f, k7: vec4f, k8: vec4f, k9: vec4f, k10: vec4f, cr: array<vec4f, ${TABLE}> };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var srcA: texture_2d_array<f32>;
@group(0) @binding(2) var srcB: texture_2d_array<f32>;
@group(0) @binding(3) var smp: sampler;
fn seamH(i: i32) -> vec4f { return u.h[i]; }
fn seamT(i: i32) -> vec4f { return u.cr[i]; }
${GEOM}${CREST_WGSL}
fn lvHalf(l: i32) -> f32 { return select(${levels[1].toFixed(1)}, ${levels[0].toFixed(1)}, l == 0); }
fn lvOf(p: vec2f) -> i32 { let r = abs(p - u.clip.xy); return select(1, 0, max(r.x, r.y) < ${levels[0].toFixed(1)} * 0.9); }
fn lvUV(p: vec2f, l: i32) -> vec2f { return (p - u.clip.xy) / (2.0 * lvHalf(l)) + 0.5; }
fn hA(p: vec2f) -> vec4f { let l = lvOf(p); return textureSampleLevel(srcA, smp, lvUV(p, l), l, 0.0); }
fn hostAt(p: vec2f) -> vec4f {
  var q = p;
  for (var i = 0; i < 3; i++) { q = p - hA(q).xz; }
  return hA(q);
}
fn slideAt(p: vec2f) -> vec2f { return seamSlide(p); }
fn cellPos(i: vec2i) -> vec2f { return u.h[1].xy + (vec2f(i) + 0.5) * u.h[1].z; }
fn dims() -> vec2i { return vec2i(u.h[2].xy); }
fn cdims() -> vec2i { return (dims() + ${COARSE - 1}) / ${COARSE}; }
fn idx(i: vec2i) -> i32 { let n = dims(); let c = clamp(i, vec2i(0), n - 1); return c.x + n.x * c.y; }
fn cidx(i: vec2i) -> i32 { let n = cdims(); let c = clamp(i, vec2i(0), n - 1); return c.x + n.x * c.y; }
//
//
//
fn keptAt(p: vec2f) -> f32 {
  let al = dot(p - u.k7.xy, u.k5.xy);
  let rag = seamRag(p * 0.5) * 5.0;
  let back = u.k7.w * smoothstep(u.k8.x, u.k8.y, u.k7.z - al + rag);
  //
  let a = vec2f(${SITE.spine[0].map((v) => v.toFixed(1))}); let b = vec2f(${SITE.spine[1].map((v) => v.toFixed(1))});
  let L = length(b - a); let ax = (b - a) / L; let nrm = -vec2f(${SITE.sea.map((v) => v.toFixed(2))});
  let across = dot(p - a, nrm); let past = dot(p - a, ax) - L;
  let lee = u.k9.x * smoothstep(u.k8.z, u.k8.w, across + rag - 0.5 * max(past, 0.0));
  return 1.0 - max(back, lee);
}
`;
const bilinear = (name, arr) => /* wgsl */ `
fn ${name}(p: vec2f) -> vec4f {
  let n = dims(); let f = clamp((p - u.h[1].xy) / u.h[1].z - 0.5, vec2f(0.0), vec2f(n) - 1.001);
  let i = vec2i(f); let w = f - vec2f(i); let o = i.x + n.x * i.y;
  return mix(mix(${arr}[o], ${arr}[o + 1], w.x), mix(${arr}[o + n.x], ${arr}[o + n.x + 1], w.x), w.y);
}`;
const cbil = (name, arr) => /* wgsl */ `
fn ${name}(p: vec2f) -> vec4f {
  let n = cdims(); let f = clamp((p - u.h[1].xy) / (u.h[1].z * ${COARSE}.0) - 0.5, vec2f(0.0), vec2f(n) - 1.001);
  let i = vec2i(f); let w = f - vec2f(i); let o = i.x + n.x * i.y;
  return mix(mix(${arr}[o], ${arr}[o + 1], w.x), mix(${arr}[o + n.x], ${arr}[o + n.x + 1], w.x), w.y);
}`;

export const PASS1 = (levels) =>
  COMMON(levels) +
  /* wgsl */ `
@group(0) @binding(4) var<storage, read> sol: array<vec4f>;   //
@group(0) @binding(5) var<storage, read> trust: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> tmp: array<vec4f>; //
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = vec2i(g.xy); if (any(i >= dims())) { return; }
  let o = idx(i); let p = cellPos(i);
  let sl = slideAt(p);
  let a = hostAt(p + sl);
  tmp[o] = vec4f(a.y, sol[o].x - a.y, a.w, trust[o].x);
}`;

export const PASSC1 = (levels) =>
  COMMON(levels) +
  /* wgsl */ `
@group(0) @binding(4) var<storage, read> tmp: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> c0: array<vec4f>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = vec2i(g.xy); if (any(i >= cdims())) { return; }
  var acc = vec3f(0.0); var top = -100.0;
  for (var b = 0; b < ${COARSE}; b++) { for (var a = 0; a < ${COARSE}; a++) {
    let f = i * ${COARSE} + vec2i(a, b);
    let t = tmp[idx(f)];
    let w = t.w * step(u.h[5].x, seamSd(cellPos(f))) * mix(0.25, 1.0, keptAt(cellPos(f)));
    acc += vec3f(-t.y * w, w, t.x);
    if (w > 0.5) { top = max(top, t.x + t.y); }
  } }
  c0[cidx(i)] = vec4f(acc / ${COARSE * COARSE}.0, top);
}`;

export const PASSC2 = (levels) =>
  COMMON(levels) +
  /* wgsl */ `
@group(0) @binding(4) var<storage, read> c0: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> c1: array<vec4f>;
@group(0) @binding(6) var<storage, read> baked: array<f32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = vec2i(g.xy); let n = cdims(); if (any(i >= n)) { return; }
  let cs = u.h[1].z * ${COARSE}.0;
  let R = u.k2.w / cs;
  let r = i32(min(ceil(R * 2.2), 14.0));
  var acc = vec2f(0.0); var hb = vec2f(0.0); var top = vec2f(-100.0); var loc = vec2f(0.0);
  let r2max = f32(r * r);
  let iR = 0.5 / (R * R); let iH = 0.5 * cs * cs / 64.0; let iL = 0.5 * cs * cs / 49.0;
  for (var b = -r; b <= r; b++) { for (var a = -r; a <= r; a++) {
    let d2 = f32(a * a + b * b);
    let j = i + vec2i(a, b);
    if (d2 > r2max || any(j < vec2i(0)) || any(j >= n)) { continue; }
    let c = c0[j.x + n.x * j.y];
    acc += c.xy * exp(-d2 * iR);
    top = max(top, vec2f(c.z, c.w) - 0.12 * cs * sqrt(d2));
    hb += vec2f(c.z, 1.0) * exp(-d2 * iH);
    loc += c.xy * exp(-d2 * iL);
  } }
  var sh = clamp(acc.x / max(acc.y, 1e-3), -u.k3.x, u.k3.x) * u.k2.z * smoothstep(0.0, 0.5, acc.y);
  if (sh > 0.0) { let room = max(top.x - top.y, 0.0) + u.k3.z; sh = sh * room / max(sqrt(sh * sh + room * room), 1e-3); }
  sh = clamp(sh + baked[cidx(i)] * u.k2.z * u.k4.z, -u.k3.x, u.k3.x);
  let ls = clamp(loc.x / max(loc.y, 1e-3), -u.k3.x, u.k3.x) * min(u.k2.z * 1.1, 1.0);
  c1[cidx(i)] = vec4f(sh, hb.x / max(hb.y, 1e-4), mix(sh, ls, smoothstep(0.0, 0.5, loc.y)), 0.0);
}`;

export const PASSC3 = (levels) =>
  COMMON(levels) +
  /* wgsl */ `
@group(0) @binding(4) var<storage, read> tmp: array<vec4f>;
@group(0) @binding(5) var<storage, read> c1: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> c2: array<vec4f>;
${bilinear('tAt', 'tmp')}
${cbil('cAt', 'c1')}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = vec2i(g.xy); if (any(i >= cdims())) { return; }
  let cs = u.h[1].z * ${COARSE}.0;
  let p = u.h[1].xy + (vec2f(i) + 0.5) * cs;
  let r = u.h[0]; let ins = u.h[5].x + 1.0;
  var q = clamp(p, r.xy + ins, r.zw - ins);
  let ov = p - q; let ol = length(ov);
  var along = 0.0;
  if (ol > 0.01 && u.k5.z > 0.0) {
    var cr = vec2f(-u.k5.y, u.k5.x);
    let nrm = ov / ol;
    if (dot(cr, nrm) > 0.0) { cr = -cr; }
    let al = -dot(cr, nrm);
    let lo = r.xy + ins; let hi = r.zw - ins;
    let inv = 1.0 / select(cr, vec2f(1e-4), abs(cr) < vec2f(1e-4));
    let ta = (lo - p) * inv; let tb = (hi - p) * inv;
    let tn = min(ta, tb); let tf = max(ta, tb);
    let t0 = max(max(tn.x, tn.y), 0.0); let t1 = min(tf.x, tf.y);
    let hit = t0 <= t1;
    let back = clamp(p + cr * select(ol / max(al, 0.5), t0 + 2.0, hit), lo, hi);
    along = u.k5.z * smoothstep(0.3, 0.7, al);
    q = mix(q, back, along);
  }
  var acc = vec2f(0.0);
  for (var b = -1; b <= 1; b++) { for (var a = -1; a <= 1; a++) {
    let s = clamp(q + vec2f(f32(a), f32(b)) * cs * 0.33, r.xy + ins, r.zw - ins);
    let t = tAt(s); let c = cAt(s);
    let d = clamp(t.y + mix(c.x, c.z, u.k6.x) + (t.x - c.y) * u.k3.y, -u.k.x, u.k.x);
    acc += vec2f(d * t.w, t.w) / 9.0;
  } }
  c2[cidx(i)] = vec4f(acc * mix(1.0, keptAt(q), 0.8), along, 0.0);
}`;
export const PASSC4 = (levels) =>
  COMMON(levels) +
  /* wgsl */ `
@group(0) @binding(4) var<storage, read> c2: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> c3: array<vec4f>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = vec2i(g.xy); if (any(i >= cdims())) { return; }
  let cs = u.h[1].z * ${COARSE}.0;
  let p = u.h[1].xy + (vec2f(i) + 0.5) * cs;
  let out_ = max(-seamSd(p), 0.0);
  let al = c2[cidx(i)].z * u.k9.z;
  let sig = (u.k3.w + 0.45 * out_) / cs;
  let sigA = (u.k3.w + 0.45 * out_ * (1.0 - 0.7 * al)) / cs;
  let r = i32(min(ceil(sig * 2.0), 8.0));
  var acc = vec2f(0.0); var ws = 0.0;
  let dir = u.k5.xy;
  for (var b = -r; b <= r; b++) { for (var a = -r; a <= r; a++) {
    let v = vec2f(f32(a), f32(b)); let x = dot(v, dir); let y = dot(v, vec2f(-dir.y, dir.x));
    let w = exp(-0.5 * (x * x / (sigA * sigA) + y * y / (sig * sig)));
    acc += c2[cidx(i + vec2i(a, b))].xy * w; ws += w;
  } }
  c3[cidx(i)] = vec4f(acc.x / max(acc.y, 1e-3), acc.y / ws, al, 0.0);
}`;

export const PASS2 = (levels) =>
  COMMON(levels) +
  /* wgsl */ `
@group(0) @binding(4) var<storage, read> tmp: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> mid: array<vec4f>;
@group(0) @binding(6) var<storage, read> c1: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> mid2: array<vec4f>;
@group(0) @binding(8) var<storage, read> c3: array<vec4f>;
@group(0) @binding(9) var<storage, read> stat: array<vec4f>;
@group(0) @binding(10) var<storage, read> sol2: array<vec4f>;
@group(0) @binding(11) var<storage, read_write> built: array<vec4f>;
${cbil('cAt', 'c1')}
${cbil('eAt', 'c3')}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = vec2i(g.xy); if (any(i >= dims())) { return; }
  let o = idx(i); let p = cellPos(i);
  let ins = u.h[5].x;
  let here = tmp[o]; let c = cAt(p); let e = eAt(p);
  let sd = seamSd(p);
  let shore = stat[o].y;
  let B4 = built[o]; let T5 = seamT(5);
  let ebb = B4.w * smoothstep(-8.0, 0.0, sd);
  let keepS = (1.0 - smoothstep(2.0, 28.0, shore)) * smoothstep(4.0, 16.0, sd) * (1.0 - smoothstep(-1.0, 1.0, c.x));
  let settle = u.k6.x;
  var sh = mix(c.x * mix(1.0, u.k4.y, keepS), c.z, settle * mix(0.6, 1.0, smoothstep(0.0, 10.0, shore)));
  if (ebb > 0.0 && keepS > 0.0) { sh = mix(sh, max(c.x, min(sh, B4.z - (here.x + here.y))), ebb); }
  let rough = u.k3.y * smoothstep(1.0, 10.0, shore);
  var d0 = here.y + sh + clamp(here.x - c.y, -4.0, 4.0) * rough;
  let solved = here.x + here.y;
  let qa = dot(p, u.k5.xy); let qc = dot(p, vec2f(-u.k5.y, u.k5.x));
  let tng = 0.5 + 0.32 * sin(qc * 0.55 + 1.7 * sin(qa * 0.13 + qc * 0.21)) + 0.18 * sin(qc * 1.3 + qa * 0.4 + u.h[4].x * 1.5);
  var sunk = 0.0;
  if (ebb > 0.0) {
    let ex = max(solved - B4.z, 0.0);
    sunk = max(ex * (1.0 - T5.x * (0.4 + 1.2 * tng)) * ebb + min(sh, 0.0) * ebb, 0.0);
    d0 -= sunk;
    d0 += clamp(here.x - c.y, -3.0, 3.0) * u.k10.w * ebb * (1.0 - saturate(rough));
  }
  if (T5.y > 0.0 && B4.x < 12.0) {
    let hi = solved - max(here.x, T5.z);
    let sh9 = (1.0 - smoothstep(0.0, 5.0 + 6.0 * tng, B4.x)) * smoothstep(1.0, 6.0, hi) * T5.y * (1.0 - 0.6 * ebb);
    let cut9 = min(max(hi, 0.0) * 0.45, 3.5) * sh9 * (0.5 + 0.8 * tng);
    d0 -= cut9; sunk += cut9;
  }
  let k = smoothstep(ins, ins + u.k.y, sd);
  let d = mix(e.x, d0, k);
  let tr = mix(smoothstep(0.0, 0.9, e.y), here.w, k);
  var w0 = seamWeightOf(p);
  if (sd < 0.0 && u.k4.w > u.h[2].z) {
    let wide = max(clamp(abs(e.x) * 1.9 / max(u.k5.w, 0.05) - u.h[2].w, u.h[2].z, u.k4.w), mix(u.h[2].z, u.k4.w, e.z * u.k6.w));
    let y = saturate(1.0 + sd / wide) * (u.h[2].z / (u.h[2].z + u.h[2].w));
    w0 = y * y * y * (y * (y * 6.0 - 15.0) + 10.0) * u.h[1].w;
  }
  let w = w0 * tr;
  let bd = B4.x;
  var kept = mix(1.0, keptAt(p), smoothstep(u.k9.y * 0.4, u.k9.y, min(shore, bd + 4.0)));
  if (dot(p - u.k7.xy, u.k5.xy) < 0.0) { kept = max(kept, smoothstep(2.0, 6.0, -c.z) * (1.0 - smoothstep(20.0, 34.0, min(shore, bd + 4.0))) * (1.0 - ebb)); }
  let back9 = saturate(u.k10.z) * smoothstep(0.25, 0.95, ebb * (1.25 - 0.5 * tng)) * smoothstep(0.3, 0.8, here.w) * smoothstep(0.5, 3.0, bd);
  kept = min(kept, 1.0 - back9);
  built[o].y = kept;
  var give = max(u.k4.x * smoothstep(3.0, 16.0, shore), 1.0 - kept);
  let bare = max(u.k4.x * 1.6, u.k9.w);
  if (u.h[3].w < 0.5 && bare > 0.0) { give = max(give, saturate(bare) * smoothstep(2.0, 7.0, d) * (1.0 - smoothstep(10.0, 24.0, min(shore, bd + 4.0)))); }
  var dd = w * d * (1.0 - give);
  if (back9 > 0.0 && d < 0.0) { dd = mix(dd, w * d, 0.35 * back9 * (1.0 - smoothstep(4.0, 16.0, shore))); }
  if (back9 > 0.0 && d > 0.0) { dd = max(dd, w * (d - 1.5) * (1.0 - smoothstep(8.0, 24.0, shore)) * saturate(back9 * 1.5)); }
  let CR = seamCrAt(p);
  var ridge = 0.0;
  if (CR.s > 0.0 && CR.u > -70.0 && CR.u < 50.0) {
    let h3 = seamT(3);
    let amp = CR.top - CR.low;
    let fu = CR.u / h3.z; let bu = -CR.u / h3.w;
    let front = exp(-fu * fu * 1.1) * (1.0 - 0.25 * smoothstep(0.2, 1.0, fu));
    let rear = exp(-pow(max(bu, 0.0), 1.5));
    let pr = select(rear, front, CR.u > 0.0);
    let y0 = here.x + dd;
    let relief = clamp(here.x - c.y, -2.5, 2.5) * 0.35;
    let y1 = CR.low + amp * pr + relief;
    let win = smoothstep(-65.0, -30.0, CR.u) * (1.0 - smoothstep(h3.z * 1.3, h3.z * 2.8, CR.u));
    let gl = u.h[1].xy; let gh = gl + u.h[2].xy * u.h[1].z;
    let ge = min(min(p.x - gl.x, gh.x - p.x), min(p.y - gl.y, gh.y - p.y));
    ridge = saturate(CR.s * h3.x) * win * smoothstep(2.0, 22.0, ge) * smoothstep(2.0, 12.0, min(shore, bd + 3.0)) * smoothstep(0.2, 0.8, here.w);
    let dy = clamp(y1 - y0, -5.0, 9.0);
    dd += dy * ridge * select(0.6, 1.0, dy > 0.0 || CR.u > 0.0);
  }
  let depth = here.x + here.y - stat[o].z;
  let ch = seamChurn(p, shore, here.w, sol2[o].z % 2.0) * u.h[1].w;
  let base = dd;
  if (ch > 0.0) { dd += seamHeave(p, u.h[4].x).x * ch * 1.2; }
  mid[o] = vec4f(here.x + dd, here.x, w, dd);
  var hold = smoothstep(0.3, 0.95, here.w);
  let corr = base - here.y;
  hold = min(hold, smoothstep(-3.0, mix(9.0, 5.0, settle), stat[o].w));
  hold = min(hold, 1.0 - smoothstep(3.0, 10.0, stat[o].z) * (1.0 - smoothstep(3.0, 9.0, depth)));
  let room = select(smoothstep(-1.0, 3.0, depth), saturate(0.6 * depth / max(-corr, 1.0)), corr < 0.0);
  hold = min(hold, mix(room, 1.0, smoothstep(8.0, 16.0, depth)));
  if (settle > 0.0 && corr < 0.0 && stat[o].z > -90.0) {
    let sink = saturate((depth - 1.0) / max(-corr, 1.0)) * smoothstep(2.5, 6.0, depth) * smoothstep(0.3, 0.9, here.w) * (1.0 - smoothstep(3.0, 8.0, stat[o].z));
    hold = max(hold, sink * saturate(settle * 1.25));
  }
  hold = min(hold, smoothstep(0.0, 6.0, bd));
  hold = max(hold, max(1.0 - kept, saturate(ridge * 2.0)) * smoothstep(0.3, 0.9, here.w));
  var loose = max(saturate(ebb * 1.5), saturate(sunk * 2.0)) * smoothstep(0.15, 0.6, here.w) * smoothstep(0.0, 1.5, bd);
  if (corr < 0.0 && stat[o].z > -90.0) { loose *= mix(saturate(0.8 * depth / max(-corr, 1.0)), 1.0, smoothstep(8.0, 16.0, depth)); }
  hold = max(hold, loose);
  mid2[o] = vec4f(sh * u.h[1].w, here.w, shore, hold);
}`;

export const PASS3 = (levels) =>
  COMMON(levels) +
  /* wgsl */ `
@group(0) @binding(4) var<storage, read> sol: array<vec4f>;
@group(0) @binding(5) var<storage, read> tmp: array<vec4f>;
@group(0) @binding(6) var<storage, read> mid: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> cells: array<vec4f>;
@group(0) @binding(8) var<storage, read> mid2: array<vec4f>;
@group(0) @binding(9) var<storage, read> sol2: array<vec4f>;
@group(0) @binding(10) var<storage, read> built: array<vec4f>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = vec2i(g.xy); if (any(i >= dims())) { return; }
  if (i.x < ${HEAD} && i.y == 0) { cells[i.x] = u.h[i.x]; }
  let o = idx(i); let c = u.h[1].z;
  let m = mid[o];
  let e = 1;
  let dx = (mid[idx(i + vec2i(e, 0))].xy - mid[idx(i - vec2i(e, 0))].xy) / (2.0 * c);
  let dz = (mid[idx(i + vec2i(0, e))].xy - mid[idx(i - vec2i(0, e))].xy) / (2.0 * c);
  let b = ${HEAD} + o * ${STRIDE};
  let s = sol[o]; let m2 = mid2[o];
  cells[b] = vec4f(m.x, m.y, s.x, m.z);
  cells[b + 1] = vec4f(dx.x, dz.x, dx.y, dz.y);
  var fo = s.w;
  if (u.cr[1].w > 0.0) {
    let T = seamCrTerms(seamCrAt(cellPos(i)));
    fo = max(fo * (1.0 - 0.7 * T.y * u.cr[2].z), T.x * 0.75 * u.cr[2].w * u.k10.x);
  }
  cells[b + 2] = vec4f(fo * u.h[1].w, tmp[o].z, s.y, s.z);
  cells[b + 3] = m2;
  var x2 = sol2[o]; let fall = floor(x2.z / 2.0); x2.z -= fall * 2.0;
  cells[${HEAD} + dims().x * dims().y * ${STRIDE} + o] = x2;
  let bd = built[o].x; let kept = built[o].y;
  cells[${HEAD} + dims().x * dims().y * ${STRIDE + 1} + o] = vec4f(fall / 15.0, mix(kept, smoothstep(0.2, 0.8, kept), step(0.99, max(u.k7.w, u.k9.x))), 1.0 - smoothstep(0.0, 2.0, bd), bd);
}`;

export const PASS4 = (levels, clip) =>
  COMMON(levels).replace('fn seamH(i: i32) -> vec4f { return u.h[i]; }', '') +
  /* wgsl */ `
@group(0) @binding(4) var<storage, read> cells: array<vec4f>;
@group(0) @binding(5) var<storage, read> mid: array<vec4f>;
@group(0) @binding(6) var oA: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(7) var oB: texture_storage_2d_array<rgba16float, write>;
fn seamH(i: i32) -> vec4f { if (i < ${HEAD}) { return u.h[i]; } return cells[i]; }
${CELLS}
${bilinear('mAt', 'mid')}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let l = i32(g.z); let R = u.reg[l];
  if (i32(g.x) >= R.z || i32(g.y) >= R.w) { return; }
  let t = R.xy + vec2i(g.xy);
  let hf = lvHalf(l); let sp = 2.0 * hf / ${clip}.0;
  let p = u.clip.xy + ((vec2f(t) + 0.5) / ${clip}.0 * 2.0 - 1.0) * hf;
  var A = textureLoad(srcA, t, l, 0); var B = textureLoad(srcB, t, l, 0);
  var C = textureLoad(srcA, t, l + 2, 0); var D = textureLoad(srcB, t, l + 2, 0);
  let act = u.h[1].w;
  let d = seamSd(p);
  let glo = u.h[1].xy; let ghi = glo + u.h[2].xy * u.h[1].z;
  let sl0 = slideAt(p);
  if (dot(sl0, sl0) > 1e-4) {
    let uv = lvUV(p + sl0, l);
    A = textureSampleLevel(srcA, smp, uv, l, 0.0); B = textureSampleLevel(srcB, smp, uv, l, 0.0);
    C = textureSampleLevel(srcA, smp, uv, l + 2, 0.0); D = textureSampleLevel(srcB, smp, uv, l + 2, 0.0);
    let dir = u.h[12].zw; let e = 2.0;
    let g = vec2f(dot(slideAt(p + vec2f(e, 0.0)) - slideAt(p - vec2f(e, 0.0)), dir), dot(slideAt(p + vec2f(0.0, e)) - slideAt(p - vec2f(0.0, e)), dir)) / (2.0 * e);
    B = vec4f(B.xy + g * dot(B.xy, dir), B.zw);
  }
  if (all(p > glo) && all(p < ghi)) {
    var flat_ = smoothstep(-u.k.z, u.h[3].x, d) * act;
    var kept = 1.0;
    if (d > -u.k.z) { kept = seamCellF(p).y; flat_ *= kept; }
    let q0 = p + A.xz;
    let dsp = A.xz * (1.0 - flat_);
    let q = p + dsp;
    let m = mAt(q);
    var y = A.y + m.w;
    if (flat_ > 0.0) { y += m.y - mAt(q0).y; }
    let e = max(sp, 1.0);
    let gx = (mAt(q + vec2f(e, 0.0)).w - mAt(q - vec2f(e, 0.0)).w) / (2.0 * e);
    let gz = (mAt(q + vec2f(0.0, e)).w - mAt(q - vec2f(0.0, e)).w) / (2.0 * e);
    var s = B.xy + vec2f(gx, gz);
    let sl = length(s); if (sl > 1.6) { s *= 1.6 / sl; }
    let c2 = seamCell(q, 2);
    let f = c2.x * u.h[5].y * (1.0 - u.k6.z);
    let inside = m.z;
    B = vec4f(s, B.z, B.w + (y - A.y) * mix(1.0, u.k6.y, saturate(inside)));
    A = vec4f(dsp.x, y, dsp.y, max(A.w, f));
    let v = mix(C.xz, clamp(mix(c2.zw, seamExt(q).xy, u.h[15].w), vec2f(-6.0), vec2f(6.0)), inside * kept);
    C = vec4f(v.x, C.y, v.y, C.w);
    let keepH = mix(1.0, u.k.w, inside * kept);
    D = vec4f(max(D.x * keepH, f * u.k2.x), max(D.y * keepH, f), max(D.z * keepH, f * 0.6), max(D.w * keepH, f * u.k2.y));
  }
  textureStore(oA, t, l, A); textureStore(oB, t, l, B);
  textureStore(oA, t, l + 4, C); textureStore(oB, t, l + 4, D);
}`;
