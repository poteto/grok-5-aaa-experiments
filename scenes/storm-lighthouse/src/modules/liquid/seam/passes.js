import { GEOM, CELLS, HEAD, STRIDE, XLEN } from './api.js';

export const COARSE = 4;

const COMMON = (levels) => /* wgsl */ `
struct U { h: array<vec4f, ${HEAD}>, clip: vec4f, reg: array<vec4i, 2>, k: vec4f, k2: vec4f, k3: vec4f, k4: vec4f, k5: vec4f, k6: vec4f, x: array<vec4f, ${XLEN}> };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var srcA: texture_2d_array<f32>;
@group(0) @binding(2) var srcB: texture_2d_array<f32>;
@group(0) @binding(3) var smp: sampler;
fn seamH(i: i32) -> vec4f { return u.h[i]; }
fn seamX(i: i32) -> vec4f { return u.x[i]; }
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
    let d = clamp(t.y + mix(c.x, c.z, u.k6.x) + (t.x - c.y) * u.k3.y, -u.k.x, u.k.x);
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
  let settle = u.k6.x;
  let sh = mix(c.x * mix(1.0, u.k4.y, keepS) * (1.0 - u.k6.w), c.z, settle * mix(0.6, 1.0, smoothstep(0.0, 10.0, shore)));
  var rough = u.k3.y * smoothstep(1.0, 10.0, shore);
  var cr: SeamCr; var pre9 = 0.0;
  if (seamX(1).w > 0.0) {
    cr = seamCrAt(p);
    let pre = seamX(5).z * cr.a.w;
    if (pre > 0.0) {
      let ahead = smoothstep(cr.b.x * 0.8, cr.b.x * 1.6, cr.a.x);
      let behind = 1.0 - smoothstep(-45.0, -20.0, cr.a.x);
      let flank = 1.0 - seamCrBody(cr);
      pre9 = pre * max(max(ahead, 0.5 * behind), flank) * smoothstep(-2.0, 5.0, shore);
    }
  }
  var d0 = here.y + sh + clamp(here.x - c.y, -4.0, 4.0) * rough;
  if (pre9 > 0.0) {
    d0 += clamp(here.x - c.y, -3.0, 3.0) * 0.6 * pre9;
  }
  let k = smoothstep(ins, ins + u.k.y, sd);
  let d = mix(e.x, d0, k);
  let tr = mix(smoothstep(0.0, 0.9, e.y), here.w, k);
  var w0 = seamWeightOf(p);
  if (sd < 0.0 && u.k4.w > u.h[2].z) {
    let wide = clamp(abs(e.x) * 1.9 / max(u.k5.w, 0.05) - u.h[2].w, u.h[2].z, u.k4.w);
    let y = saturate(1.0 + sd / wide) * (u.h[2].z / (u.h[2].z + u.h[2].w));
    w0 = y * y * y * (y * (y * 6.0 - 15.0) + 10.0) * u.h[1].w;
  }
  let w = w0 * tr;
  var give = u.k4.x * smoothstep(3.0, 16.0, shore);
  if (u.h[3].w < 0.5 && u.k4.x > 0.0) { give = max(give, saturate(u.k4.x * 1.6) * smoothstep(2.0, 7.0, d) * (1.0 - smoothstep(10.0, 24.0, shore))); }
  let gd = seamGuard(p);
  var dd = w * d * (1.0 - give) * (1.0 - gd);
  if (cr.a.w > 0.001 && seamX(6).x > 0.0) {
    let flank = 1.0 - seamCrBody(cr);
    let ahead = smoothstep(cr.b.x * 1.0, cr.b.x * 2.0, cr.a.x);
    let fill = seamX(6).x * cr.a.w * max(flank, ahead * 0.7) * (1.0 - gd) * u.h[1].w;
    dd += max(-dd, 0.0) * saturate(fill);
  }
  if (seamX(1).w > 0.0) {
    let inner = smoothstep(-4.0, 8.0, sd) * smoothstep(0.3, 0.9, here.w);
    let free = mix(1.0, smoothstep(0.0, 8.0, shore) * smoothstep(0.4, 0.9, here.w), smoothstep(-8.0, 2.0, sd));
    dd += seamCrAdd(cr, here.x + dd, inner) * free * (1.0 - gd) * u.h[1].w;
  }
  let depth = here.x + here.y - stat[o].z;
  var ch = seamChurn(p, shore, here.w, sol2[o].z % 2.0) * u.h[1].w;
  if (cr.a.w > 0.001 && seamX(5).z > 0.0) {
    let around = max(1.0 - seamCrBody(cr), smoothstep(cr.b.x * 0.8, cr.b.x * 1.6, cr.a.x));
    ch = max(ch, seamX(5).z * 0.8 * cr.a.w * around * smoothstep(-30.0, -8.0, sd) * smoothstep(0.2, 0.8, here.w) * (1.0 - gd) * u.h[1].w);
  }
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
  var x2 = sol2[o]; let fall = floor(x2.z / 2.0); x2.z -= fall * 2.0;
  let thin = seamX(6).y * (1.0 - smoothstep(3.0, 14.0, m2.z)) * (1.0 - 0.5 * fall / 15.0);
  cells[b + 2] = vec4f(s.w * u.h[1].w * (1.0 - thin), tmp[o].z * (1.0 - 0.8 * seamQuiet(cellPos(i))) * (1.0 - thin), s.y, s.z);
  cells[b + 3] = m2;
  cells[${HEAD} + dims().x * dims().y * ${STRIDE} + o] = x2;
  cells[${HEAD} + dims().x * dims().y * ${STRIDE + 1} + o] = vec4f(fall / 15.0, 0.0, 0.0, 0.0);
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
  let inG = all(p > glo) && all(p < ghi);
  var cr: SeamCr; var look = vec4f(0.0); var cw = 0.0;
  if (seamX(1).w > 0.0) {
    cr = seamCrAt(p + A.xz);
    if (cr.a.w > 0.001) {
      let free = act * seamCrOpen(p) * seamCrCarry(cr) * (1.0 - smoothstep(0.0, 10.0, d));
      if (free > 0.0) {
        cw = cr.a.w * seamCrEnv(cr.a.x, cr.b.x, seamX(4).w) * free;
        look = seamCrLook(cr) * free;
      }
    }
  }
  if (inG || cw > 0.0 || look.w > 0.0) {
    let flat_ = max(select(0.0, smoothstep(-u.k.z, u.h[3].x, d) * act, inG), 0.8 * saturate(cw * 1.5));
    let q0 = p + A.xz;
    let dsp = A.xz * (1.0 - flat_);
    let q = p + dsp;
    let e = max(sp, 1.0);
    let rimD = min(min(p.x - glo.x, p.y - glo.y), min(ghi.x - p.x, ghi.y - p.y));
    let gin = smoothstep(1.0, 8.0, rimD);
    var m = vec4f(A.y, A.y, 0.0, 0.0); var g = vec2f(0.0); var y = A.y;
    if (inG) {
      m = mAt(q);
      g = vec2f((mAt(q + vec2f(e, 0.0)).w - mAt(q - vec2f(e, 0.0)).w), (mAt(q + vec2f(0.0, e)).w - mAt(q - vec2f(0.0, e)).w)) / (2.0 * e);
      y = A.y + m.w;
      if (flat_ > 0.0) { y += m.y - mAt(q0).y; }
    }
    if (gin < 1.0 && seamX(1).w > 0.0) {
      let k = act * seamCrOpen(p);
      let a0 = seamCrAdd(seamCrAt(q), A.y, 0.0) * k;
      var g2 = vec2f(0.0);
      if (cw > 0.0) {
        let dir = seamX(0).zw; let h = 1.5;
        g2 = dir * (seamCrAdd(seamCrAt(q + dir * h), A.y + dot(B.xy, dir) * h, 0.0) - seamCrAdd(seamCrAt(q - dir * h), A.y - dot(B.xy, dir) * h, 0.0)) / (2.0 * h) * k;
      }
      y = mix(A.y + a0, y, gin); g = mix(g2, g, gin);
    }
    var s = B.xy + g;
    let lim = mix(1.6, 2.2, saturate(cw));
    let sl = length(s); if (sl > lim) { s *= lim / sl; }
    var c2 = vec4f(0.0); if (inG) { c2 = seamCell(q, 2); }
    let f = c2.x * u.h[5].y * (1.0 - u.k6.z);
    var thin = 0.0;
    if (inG && seamX(6).y > 0.0) { thin = seamX(6).y * (1.0 - smoothstep(3.0, 14.0, seamCell(q, 3).z)) * smoothstep(-12.0, 0.0, d) * (1.0 - seamGuard(q)) * act; }
    let inside = m.z;
    let seen = mix(mix(1.0, u.k6.y, saturate(inside)), 0.6, saturate(cw));
    B = vec4f(s, B.z, B.w + (y - A.y) * seen);
    let quiet = max(seamQuiet(q), 0.6 * look.x);
    let keepH = mix(1.0, u.k.w, inside) * (1.0 - 0.85 * quiet) * (1.0 - thin);
    let lipF = look.z * seamX(6).w * u.h[5].y;
    A = vec4f(dsp.x, y, dsp.y, max(max(A.w * (1.0 - 0.85 * quiet) * (1.0 - thin), f), lipF));
    var v = C.xz;
    if (inG) { v = mix(C.xz, clamp(mix(c2.zw, seamExt(q).xy, u.h[15].w), vec2f(-6.0), vec2f(6.0)), inside); }
    C = vec4f(v.x, C.y, v.y, C.w);
    D = vec4f(max(max(D.x * keepH, f * u.k2.x), lipF), max(D.y * keepH, max(f, lipF * 0.6)), max(D.z * keepH, f * 0.5), max(D.w * keepH * (1.0 - quiet), f * u.k2.y));
  }
  textureStore(oA, t, l, A); textureStore(oB, t, l, B);
  textureStore(oA, t, l + 4, C); textureStore(oB, t, l + 4, D);
}`;
