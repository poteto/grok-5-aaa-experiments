import { GEOM, CELLS, HEAD, STRIDE } from './api.js';

export const COARSE = 4;

const COMMON = (levels) => /* wgsl */ `
struct U { h: array<vec4f, ${HEAD}>, clip: vec4f, reg: array<vec4i, 2>, k: vec4f, k2: vec4f, k3: vec4f, k4: vec4f, k5: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var srcA: texture_2d_array<f32>;
@group(0) @binding(2) var srcB: texture_2d_array<f32>;
@group(0) @binding(3) var smp: sampler;
fn seamH(i: i32) -> vec4f { return u.h[i]; }
${GEOM}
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
    let w = t.w * step(u.h[5].x, seamSd(cellPos(f)));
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
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = vec2i(g.xy); let n = cdims(); if (any(i >= n)) { return; }
  let cs = u.h[1].z * ${COARSE}.0;
  let R = u.k2.w / cs;
  let r = i32(min(ceil(R * 2.2), 14.0));
  var acc = vec2f(0.0); var hb = vec2f(0.0); var top = vec2f(-100.0);
  for (var b = -r; b <= r; b++) { for (var a = -r; a <= r; a++) {
    let j = i + vec2i(a, b);
    if (any(j < vec2i(0)) || any(j >= n)) { continue; }
    let c = c0[j.x + n.x * j.y];
    let d2 = f32(a * a + b * b);
    let w = exp(-0.5 * d2 / (R * R));
    acc += c.xy * w;
    top = max(top, vec2f(c.z, c.w) - 0.12 * cs * sqrt(d2));
    let w2 = exp(-0.5 * d2 * cs * cs / 64.0);
    hb += vec2f(c.z, 1.0) * w2;
  } }
  var sh = clamp(acc.x / max(acc.y, 1e-3), -u.k3.x, u.k3.x) * u.k2.z * smoothstep(0.0, 0.5, acc.y);
  if (sh > 0.0) { let room = max(top.x - top.y, 0.0) + u.k3.z; sh = sh * room / max(sqrt(sh * sh + room * room), 1e-3); }
  c1[cidx(i)] = vec4f(sh, hb.x / max(hb.y, 1e-4), 0.0, 0.0);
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
  if (ol > 0.01 && u.k5.z > 0.0) {
    var cr = vec2f(-u.k5.y, u.k5.x);
    let nrm = ov / ol;
    if (dot(cr, nrm) > 0.0) { cr = -cr; }
    let al = -dot(cr, nrm);
    let back = clamp(p + cr * (ol / max(al, 0.5)), r.xy + ins, r.zw - ins);
    q = mix(q, back, u.k5.z * smoothstep(0.4, 0.8, al));
  }
  var acc = vec2f(0.0);
  for (var b = -1; b <= 1; b++) { for (var a = -1; a <= 1; a++) {
    let s = clamp(q + vec2f(f32(a), f32(b)) * cs * 0.33, r.xy + ins, r.zw - ins);
    let t = tAt(s); let c = cAt(s);
    let d = clamp(t.y + c.x + (t.x - c.y) * u.k3.y, -u.k.x, u.k.x);
    acc += vec2f(d * t.w, t.w) / 9.0;
  } }
  c2[cidx(i)] = vec4f(acc, 0.0, 0.0);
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
  let sig = (u.k3.w + 0.45 * max(-seamSd(p), 0.0)) / cs;
  let r = i32(min(ceil(sig * 2.0), 8.0));
  var acc = vec2f(0.0); var ws = 0.0;
  for (var b = -r; b <= r; b++) { for (var a = -r; a <= r; a++) {
    let w = exp(-0.5 * f32(a * a + b * b) / (sig * sig));
    acc += c2[cidx(i + vec2i(a, b))].xy * w; ws += w;
  } }
  c3[cidx(i)] = vec4f(acc.x / max(acc.y, 1e-3), acc.y / ws, 0.0, 0.0);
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
${cbil('cAt', 'c1')}
${cbil('eAt', 'c3')}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = vec2i(g.xy); if (any(i >= dims())) { return; }
  let o = idx(i); let p = cellPos(i);
  let ins = u.h[5].x;
  let here = tmp[o]; let c = cAt(p); let e = eAt(p);
  let sd = seamSd(p);
  let shore = stat[o].y;
  let keepS = (1.0 - smoothstep(2.0, 28.0, shore)) * smoothstep(4.0, 16.0, sd) * (1.0 - smoothstep(-1.0, 1.0, c.x));
  let sh = c.x * mix(1.0, u.k4.y, keepS);
  let rough = u.k3.y * smoothstep(1.0, 10.0, shore);
  let d0 = here.y + sh + clamp(here.x - c.y, -4.0, 4.0) * rough;
  let k = smoothstep(ins, ins + u.k.y, sd);
  let d = mix(e.x, d0, k);
  let tr = mix(smoothstep(0.0, 0.9, e.y), here.w, k);
  var w0 = seamWeightOf(p);
  if (sd < 0.0 && u.k4.w > u.h[2].z) {
    let wide = clamp(abs(e.x) * 1.9 / max(u.k5.w, 0.05) - u.h[2].w, u.h[2].z, u.k4.w);
    let y = saturate(1.0 + sd / wide) * (u.h[2].z / (u.h[2].z + u.h[2].w * (1.0 + 0.8 * seamFore(p))));
    w0 = y * y * y * (y * (y * 6.0 - 15.0) + 10.0) * u.h[1].w;
  }
  let w = w0 * tr;
  var dd = w * d * (1.0 - u.k4.x * smoothstep(6.0, 22.0, shore));
  let depth = here.x + here.y - stat[o].z;
  let ch = seamChurn(p, shore, here.w, sol2[o].z) * u.h[1].w;
  let base = dd;
  if (ch > 0.0) { dd += seamHeave(p, u.h[4].x).x * ch * 1.2; }
  mid[o] = vec4f(here.x + dd, here.x, w, dd);
  var hold = smoothstep(0.3, 0.95, here.w);
  let corr = base - here.y;
  hold = min(hold, smoothstep(-3.0, 9.0, stat[o].w));
  hold = min(hold, 1.0 - smoothstep(3.0, 10.0, stat[o].z) * (1.0 - smoothstep(3.0, 9.0, depth)));
  let room = select(smoothstep(-1.0, 3.0, depth), saturate(0.6 * depth / max(-corr, 1.0)), corr < 0.0);
  hold = min(hold, mix(room, 1.0, smoothstep(8.0, 16.0, depth)));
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
  cells[b + 2] = vec4f(s.w * u.h[1].w, tmp[o].z, s.y, s.z);
  cells[b + 3] = m2;
  cells[${HEAD} + dims().x * dims().y * ${STRIDE} + o] = sol2[o];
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
    let flat_ = smoothstep(-u.k.z, u.h[3].x, d) * act;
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
    let f = c2.x * u.h[5].y;
    let inside = m.z;
    B = vec4f(s, B.z, B.w + (y - A.y));
    A = vec4f(dsp.x, y, dsp.y, max(A.w, f));
    let v = mix(C.xz, clamp(c2.zw, vec2f(-6.0), vec2f(6.0)), inside);
    C = vec4f(v.x, C.y, v.y, C.w);
    let keepH = mix(1.0, u.k.w, inside);
    D = vec4f(max(D.x * keepH, f * u.k2.x), max(D.y * keepH, f), max(D.z * keepH, f * 0.6), max(D.w * keepH, f * u.k2.y));
  }
  textureStore(oA, t, l, A); textureStore(oB, t, l, B);
  textureStore(oA, t, l + 4, C); textureStore(oB, t, l + 4, D);
}`;
