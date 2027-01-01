import * as FH from '../l2/feat-hard.js';
import * as A from './l2-hard-gen.js';
import { MATS } from './mats.js';
import './hard-names.js';
import { off, streamOn } from '../l2/kit.js';
const STREAM = { 'hard.atlas': A.SPEC },
  LIVE = streamOn() && !off('hard') && !globalThis.__cfg?.stream?.off,
  BUDGET = {
    kind: 'texture',
    cost: [
      [0, 0],
      [1, 0.05],
    ],
    weight: 1,
    min: 0,
    max: 1,
  },
  bits = (l) => l.reduce((m, k) => m | (1 << k), 0),
  MASK = bits([0, 1, 5, 9, 12, 13, 14, 16, 19, 20]),
  OWN = bits([0, 5, 12, 13, 14, 19, 20]),
  F = (v) => (+v).toFixed(5),
  V2 = (a, b) => `vec2f(${F(a)}, ${F(b)})`,
  HW = FH.HULL.w,
  HH = FH.HULL.h,
  K = {
    hull: 1.14,
    deck: 0.925,
    steel: 1.042,
    paint: 0.956,
    plate: 0.859,
    splate: 1.013,
    mach: 0.965,
    rail: 0.975,
    misc: 1.008,
  },
  pick = (names) =>
    names.map((n) => {
      const i = FH.WGSL.indexOf('fn ' + n + '(');
      let j = FH.WGSL.indexOf('{', i),
        d = 0;
      for (; j < FH.WGSL.length; j++)
        if (FH.WGSL[j] === '{') d++;
        else if (FH.WGSL[j] === '}' && --d === 0) break;
      return FH.WGSL.slice(i, j + 1);
    }).join(`
`);
function trim(code) {
  return code.includes('fn lh_own(') ? code.replace(/case (0|5|12|13|14|19|20)u: \{[^]*?\n    \}\n/g, '') : code;
}
function wgsl({ stream, frame } = {}) {
  if (!stream || !frame) return '';
  const id = (n) => MATS.id(n) + 'u';
  return (
    pick(['fh_hash', 'fh_hullVar', 'fh_plateVar']) +
    `
const lh_Z = 128.0 / 255.0;
fn lh_own(kind: u32, ex: f32, aux: f32, ext: vec2f) -> bool {
  return ((1u << kind) & ${OWN}u) != 0u || (kind == 9u && ex > 0.5) || (kind == 1u && (ex > 2.5 || (ex > 0.5 && ex < 1.5 && min(ext.x, ext.y) > 0.18 && aux < 0.5)));
}
fn lh_sw(v: vec2f, b: bool) -> vec2f { return select(v, v.yx, b); }
fn lh_fill(b: vec2f, L: vec2f) -> f32 { let v = -dot(b, L); return 1.0 + 0.5 * v / sqrt(0.25 + v * v); }
fn lh_band(d: f32, w: f32) -> f32 { let ww = max(w, fp * 0.7); return (1.0 - smoothstep(ww * 0.4, ww * 1.2, abs(d))) * sqrt(w / ww); }
fn lh_over(s0: S, c: f32, col: vec3f, metal: f32, r: f32) -> S { var s = s0; let k = saturate(c); s.alb = mix(s.alb, col, k); s.metal = mix(s.metal, metal, k); s.rough = mix(s.rough, r, k); return s; }
const lh_GS = ${V2(...A.GS)};
const lh_FS = lh_GS - 0.04;
fn lh_tile(k: i32) -> vec2f { return vec2f(f32(k % 4), f32(k / 4)) * lh_GS + vec2f(0.0, ${F(A.GY)}); }
fn lh_map(a: f32, H: f32, C: f32, v: i32, lg: bool) -> f32 {
  let x = abs(a); let hi = H - 0.042; let hc = C - 0.042; var y = hc + (x - hi);
  if (x < hi) {
    if (v == 5 || (v == 4 && !lg)) { y = x * hc / hi; }
    else if (v == 2) {
      let pr = select(0.5, 0.55, lg); let b = 0.02; let p0 = pr * hi; let p1 = pr * hc;
      if (x < p0 - b) { y = x * (p1 - b) / (p0 - b); } else if (x < p0 + b) { y = p1 + x - p0; } else { y = p1 + b + (x - p0 - b) * (hc - p1 - b) / (hi - p0 - b); }
    } else {
      let o = 0.04; let m = select(0.0, 0.045, v == 1 && lg);
      if (x < m) { y = x; } else if (x > hi - o) { y = hc - (hi - x); } else { y = m + (x - m) * (hc - o - m) / max(hi - o - m, 1e-3); }
    }
  }
  return y * sign(a);
}
fn lh_row(a: f32, H: f32, C: f32) -> f32 {
  let i0 = H - 0.025; let i1 = C - 0.025;
  let n0 = max(floor(2.0 * i0 / 0.1 + 0.5), 1.0); let n1 = max(floor(2.0 * i1 / 0.1 + 0.5), 1.0);
  let s0 = 2.0 * i0 / n0; let s1 = 2.0 * i1 / n1;
  let j = clamp(floor((a + i0) / s0 + 0.5), 0.0, n0);
  return floor(j / n0 * n1 + 0.5) * s1 - i1 + clamp(a - (j * s0 - i0), -s1 * 0.5, s1 * 0.5);
}

fn l2hard(s0: S, kind: u32, c0: vec3f, r0: f32, m0: f32, wear: f32, ex: f32, uv: vec2f, ext: vec2f, sd: f32, aux: f32, P: vec3f, N: vec3f) -> S {
  let mk = fract(ex); let named = mk > 0.2; let pad = kind == 4u && named;
  if (((1u << kind) & ${MASK}u) == 0u && !pad) { return s0; }
  var s = s0;
  let rail = kind == 1u && ex > 2.5; let paint = kind == 1u && !rail; let mach = kind == 5u; let steel = kind == 0u; let hull = kind == 12u;
  let deck = kind == 9u && ex > 0.5;
  if (aux > 0.99 && !rail) { if (steel || mach) { s.alb *= 1.0 + 0.1 * sd; s.rough -= 0.06; } else if (kind == 14u) { s.alb = mix(c0, vec3f(0.03), step(0.5, fract((uv.x + uv.y) / 0.12))); s.metal = 0.0; } if (kind <= 5u || hull) { s.alb *= select(1.15, 1.18, paint); s.rough -= 0.06; } return s; }
  let wk = saturate(u.k2.y);
  let hasE = ext.x > 0.0 && ext.y > 0.0;
  let toe = mach && mk > 0.1 && !named; let foot = mach && named && ex > 1.0;
  let ed = select(vec2f(9.0), max(min(uv, ext - uv), vec2f(0.0)), hasE);
  let e = min(ed.x, ed.y);
  let mn = select(1.0, min(ext.x, ext.y), hasE);
  let lum = dot(c0, vec3f(0.3, 0.6, 0.1));
  let sid = i32(floor(sd * 4095.0 + 0.01));
  let rnd = vec2f(fract(sd * 91.37 + 0.13), fract(sd * 47.11 + 0.71));

  var sw = hasE && ext.y > ext.x;
  var at = vec2f(0.0); var gs = vec2f(1.0); var fk = -1;
  let geoB = abs(aux - 0.375) < 0.05;
  var geo = select(0.0, 1.0, abs(aux - 0.25) < 0.05 || geoB);
  var bd = 9.0; var bR = 0.007; var pk = 0.0; var back = false; var ptone = 1.0; var prgh = 0.0;
  let panel = hasE && ((paint && ex > 0.5 && ex < 1.5 && mn > 0.18 && aux < 0.5) || (steel && mn > 0.3 && (hdCurv < 2.0 || geo > 0.5)));
  let gain = select(1.025, 0.965, u.toL[3].z > 2.0);
  //                                                                         
  let lite = !hull && !deck && !panel && !named && !toe && fp > 0.0015 && !rail && (kind < 6u || kind == 16u) && (mn < 0.08 || lum < 0.2);
  if (lite && steel) { s.alb = c0 * (0.93 + 0.08 * sd) * (0.88 + 0.24 * rnd.x) * ${F(K.steel)} * gain; s.rough = r0 + 0.01 + (rnd.y - 0.5) * 0.1; return s; }
  if (lite && mach) { s.alb = c0 * (0.93 + 0.14 * rnd.x) * ${F(K.mach)} * gain; s.rough = r0 + 0.04 + (rnd.y - 0.5) * 0.08; return s; }
  var site = 0.0;
  if (!hull && !deck && !panel && !steel) {
    site = max(max(1.0 - smoothstep(0.8, 2.6, distance(P, vec3f(3.4, 5.0, 0.4))), 1.0 - smoothstep(1.2, 3.2, distance(P, vec3f(-0.6, 1.4, 2.2)))),
      (1.0 - smoothstep(2.2, 3.4, abs(P.x))) * smoothstep(2.8, 3.8, P.z) * (1.0 - smoothstep(5.4, 6.4, P.y)));
  }
  var farK = 0.35;

  if (hull) {
    sw = false;
    let cs = ${V2(HW, HH)};
    let fc = vec2f(uv.x / cs.x - 0.5, uv.y / cs.y); let cf = floor(fc); let I = vec2i(cf);
    let p = (fc - cf - 0.5) * cs; let k = select(0, 1, p.y > 0.0);
    let v = fh_hullVar(I.x, I.y, k);
    let gi = i32(floor(cf.x / 3.0 + 0.01)); let sh = fh_hash(gi, I.y >> 1, 101); let by = fh_hash(I.x, I.y, 102 + k);
    let uz = max(1.0 - smoothstep(1.0, 2.8, distance(P, vec3f(3.6, 5.0, 1.2))), 1.0 - smoothstep(1.5, 3.5, distance(P, vec3f(-1.0, 1.5, 3.5))));
    let n = select(select(0, 1, sh < 0.4), 2, by < uz * 0.8);
    let cell = (v * ${A.NI} + n) * 2 + k;
    at = vec2f(f32(cell % ${A.HCOLS}), f32(cell / ${A.HCOLS})) * ${V2(...A.HC)} + ${F(A.GUT)} + vec2f(p.x + cs.x * 0.5, p.y + select(cs.y * 0.5, 0.0, k == 1));
    let fin = fract(sh * 7.31); ptone = (0.84 + 0.32 * fin) * (0.94 + 0.12 * fract(by * 13.7)); prgh = (0.5 - fin) * 0.16;
    bR = 0.0065 * (1.0 + 0.4 * smoothstep(0.001, 0.004, fp)); bd = min(length(vec2f(abs(p.x) - ${F(HW / 2 - 0.061)}, p.y - clamp(floor(p.y / 0.09 + 0.5), -3.0, 3.0) * 0.09)), length(vec2f(p.x - clamp(floor(p.x / 0.045 + 0.5), -1.0, 1.0) * 0.045, abs(p.y) - ${F((HH / 2 - 0.096) * 0.5 + (HH / 2 - 0.096) * 0.5 - 0.028 + 0.015)})));
    let rr = length(P.xz);
    geo = max(geo, smoothstep(0.0015, 0.004, rr - 4.38));
  } else if (deck) {
    sw = false; farK = 0.0;
    let D = ${V2(...A.DP)};
    let p = uv - floor(uv / D) * D + vec2f(select(0.0, D.x, fh_hash(i32(floor(uv.x / D.x)), i32(floor(uv.y / D.y)), 7) > 0.5), 0.0);
    at = p + ${V2(A.GUT, A.DY + A.GUT)};
    let ci = vec3i(floor(vec3f(uv.x, uv.x * 0.5 + uv.y * 0.866, uv.x * 0.5 - uv.y * 0.866) / 0.9));
    let tr = saturate(1.2 - length((uv - vec2f(-0.3, 1.6)) / vec2f(2.4, 2.6)));
    ptone = (0.82 + 0.36 * fh_hash(ci.x, ci.y, ci.z)) * (0.95 + 0.15 * tr); prgh = -0.12 * tr;
    geo = max(geo, step(0.004, -0.018 - P.y));
  } else if (panel) {
    back = hdMat == ${id('panelM')} && mn > 0.42;
    let n = max(floor(ext / select(0.5, 0.32, back) + 0.5), vec2f(1.0));
    let cs = ext / n; let sc = clamp(min(cs.x, cs.y) / 0.4, 0.6, 1.0);
    let ci = clamp(floor(uv / cs), vec2f(0.0), n - 1.0); let I = vec2i(ci);
    let v = fh_plateVar(I.x, I.y, sid, back);
    sw = cs.y > cs.x;
    let H = lh_sw(cs, sw) / sc * 0.5; let q = lh_sw(uv - (ci + 0.5) * cs, sw) / sc;
    let asp = H.x / H.y;
    let ai = select(select(0, 1, asp > 1.24), 2, asp > 1.62);
    let C = vec2f(select(select(1.1, 1.4, ai == 1), 1.9, ai == 2), 1.0) * 0.22;
    let hr = fh_hash(I.x, I.y, sid + 77);
    let cell = select(0, 18, steel) + ai * 6 + v;
    var m = vec2f(lh_map(q.x, H.x, C.x, v, true), lh_map(q.y, H.y, C.y, v, false));
    let eq = H - abs(q);
    if (min(eq.x, eq.y) < 0.04) {
      if (eq.x < eq.y) { m.y = lh_row(q.y, H.y, C.y); } else { m.x = lh_row(q.x, H.x, C.x); }
      let ins = H - 0.025; let stp = 2.0 * ins / max(floor(2.0 * ins / 0.1 + 0.5), vec2f(1.0));
      let cc = clamp(floor((abs(q) + ins) / stp + 0.5) * stp - ins, -ins, ins);
      bd = min(length(abs(q) - vec2f(ins.x, cc.y)), length(abs(q) - vec2f(cc.x, ins.y))) * sc;
    }
    bR = 0.0075 * sc * (1.0 + 0.25 * smoothstep(0.001, 0.004, fp));
    let fl = select(vec2f(1.0), vec2f(-1.0), fract(vec2f(hr * 7.0, hr * 13.0)) > vec2f(0.5));
    gs = fl / sc;
    at = (vec2f(f32(cell % ${A.PCOLS}), f32(cell / ${A.PCOLS})) + 0.5) * ${V2(...A.PC)} + vec2f(0.0, ${F(A.PY)}) + m * fl;
    pk = select(0.9, 1.0, mn > 0.3);
    ptone = 0.88 + 0.24 * fract(hr * 31.7);
  } else if (!lite) {
    var p = vec2f(0.0); var o = floor(rnd * vec2f(2.0, 2.0)) * vec2f(0.31, 0.19);
    if (rail) { sw = ext.y > ext.x * 1.5; fk = 4; }
    else if (paint) { if (named) { sw = abs(hdB.z) > abs(hdT.z); } fk = 3; }
    else if (mach) {
      let curved = hdCurv > 2.0;
      fk = select(select(11, 1, named || (hdMat == ${id('mach')} && mn > 0.05)), 2, curved || toe);
      if (!curved && !named && rnd.y < 0.3) { sw = !sw; }
      if (foot && ext.x < 1.0) { fk = 10; sw = false; }
    }
    else if (kind == 16u || pad) { fk = 5; }
    else if (kind == 20u) { fk = 7; sw = false; o = floor(rnd * 2.0) * 0.08 - 0.02; farK = 0.0; }
    else if (kind == 13u) { fk = 8; sw = false; o = vec2f(floor(rnd.x * 2.0) * 0.2, 0.14 - 0.02); farK = 0.0; }
    else if (kind == 19u) { fk = 9; sw = false; farK = 0.0; }
    else if (kind == 14u) { fk = 3; }
    else { fk = 0; }
    if (hasE && fk != 7 && fk != 8) { let room = lh_FS - lh_sw(ext, sw); o = select(o, floor(rnd * 2.0) * min(max(room, vec2f(0.0)), vec2f(0.12, 0.08)), room > vec2f(0.0)); }
    p = lh_sw(uv, sw) + o;
    if (fk == 9) { p = vec2f(uv.x + floor(rnd.x * 3.0) * 0.0508 - 0.02, uv.y - select(0.04, ext.y, ext.x > 0.0) * 0.5 + 0.23 + floor(rnd.y * 2.0) * 0.1); }
    let m = fract(p / lh_FS * 0.5);
    gs = select(vec2f(-1.0), vec2f(1.0), m < vec2f(0.5));
    at = lh_tile(fk) + 0.02 + (1.0 - abs(m * 2.0 - 1.0)) * lh_FS;
    if (fk == 10) { at = lh_tile(10) + clamp(uv, vec2f(0.0), lh_GS - 0.01); gs = vec2f(1.0); }
  }

  let bias = exp2(farK * smoothstep(0.0015, 0.003, fp));
  let dx = lh_sw(gdx, sw) * gs * bias; let dy = lh_sw(gdy, sw) * gs * bias;
  var t = vec4f(0.5);
  if (lite) { t = vec4f(lh_Z, lh_Z, 0.5, 0.0); }
  else { t = tx_sample(TX_hard_atlas, at, dx, dy); }
  var b = lh_sw((t.xy - lh_Z) * ${F(2 * A.SLOPE)} * sign(gs), sw);
  let c = t.z * 2.0;
  let Lf = normalize(l2L * 0.5 + vec3f(0.0, 0.6, 0.3) + l2V * 0.3);
  let L = vec2f(dot(Lf, hdT), dot(Lf, hdB));

  if (fk < 0 && !lite) {
    let head = saturate((bR - bd) / max(fp, 1e-4) + 0.5) * min(1.0, bR * 2.5 / fp);
    let keep = select(1.0 - geo, select(1.0, 0.0, geoB), bd < bR * 1.8);
    let bf = b;
    b = mix(select(b, b * 0.12, length(b) > 0.12), b, keep);
    if (deck) {
      var bar = saturate((t.w - 0.05) / 0.75);
      var wallc = 0.18; var wb = vec2f(0.0); var deep = 0.0;
      if (geo > 0.5) { //                                            
        let z = saturate((-0.018 - P.y) / 0.025);
        bar = 1.0 - smoothstep(0.05, 0.3, z); deep = 1.0 - z; wallc = mix(0.16, 0.75, deep * deep);
      }
      else if (bar < 0.99) {
        //                                                                     
        let vt = vec2f(dot(l2V, hdT), dot(l2V, hdB)) / max(abs(dot(l2V, N)), 0.3);
        let g3 = (uv - vt * 0.03) / 0.1; let f3 = fract(vec3f(g3.y * 1.1547005, g3.x + g3.y * 0.5773503, g3.x - g3.y * 0.5773503));
        let d3 = select(f3 - 1.0, f3, f3 < vec3f(0.5)) * 0.0866; let a3 = abs(d3);
        var dd = d3.x; var nn = vec2f(0.0, 1.0);
        if (a3.y < a3.x && a3.y <= a3.z) { dd = d3.y; nn = vec2f(0.866, 0.5); } else if (a3.z < a3.x) { dd = d3.z; nn = vec2f(0.866, -0.5); }
        deep = saturate((0.0125 - abs(dd)) / max(fp, 0.001) + 0.5);
        wb = -nn * sign(dd) * 0.8; wallc = mix(0.16, 0.7 * lh_fill(wb, L * 2.0), deep);
      }
      let top = 1.12 * c * ptone * lh_fill(b, L * 1.4);
      s.alb = c0 * mix(wallc, top, bar) * ${F(K.deck)} * gain;
      s.rough = mix(0.8, r0 + prgh - min(length(b), 1.0) * 0.08 - (c - 1.0) * 0.4, bar) + 0.048;
      s.metal = m0 * bar;
      s.ao = mix(mix(0.4, 0.8, deep), 1.0, max(bar, geo * 0.6));
      s.bump = mix(wb * 1.2, b, bar);
      return s;
    }
    let lnd = saturate((t.w - 0.4) / 0.35);
    if (hull) {
      s.alb = mix(c0 * ptone, vec3f(0.72, 0.72, 0.74), head * 0.8) * mix(c, max(c, 0.55 + 0.5 * c), geo) * ${F(K.hull)} * gain * lh_fill(bf, L * 1.6);
      s.rough = mix(r0 + prgh + (0.5 - lnd) * 0.08 + clamp(1.0 - c, -0.3, 0.3) * 0.15, 0.3, head);
      s.metal = m0; s.ao = mix(1.0, saturate(c + 0.25), 0.6 * (1.0 - geo)); s.bump = b;
      return s;
    }
    if (paint) { s.alb = c0 * (0.90 + 0.07 * sd) * ${F(K.plate)}; s.rough = r0 + 0.04; s.metal = 0.0; s.ao = 1.0; }
    else { s.alb = c0 * (0.93 + 0.08 * sd) * ${F(K.splate)}; s.rough = r0 + 0.01; }
    var tone = mix(1.0, c / select(0.89, 0.91, steel), pk) * ptone;
    let dk = 1.0 - smoothstep(0.1, 0.25, lum); tone = max(1.0 + (tone - 1.0) * (1.0 + dk * 0.8), 0.1);
    s = lh_over(s, select(0.0, lnd * 0.85, back), vec3f(0.46, 0.47, 0.49), 0.5, 0.36);
    s = lh_over(s, head, select(vec3f(0.62, 0.63, 0.65), vec3f(0.8), steel), 1.0, 0.3);
    s.alb *= tone * lh_fill(bf * pk, L * 1.6) * gain;
    s.rough += (0.4 - lnd) * 0.1 * pk;
    s.ao *= mix(1.0, saturate(tone + 0.2), 0.7);
    s.bump = b * pk;
    return s;
  }

  let d = c - 1.0;
  if (steel) {
    let part = 0.88 + 0.24 * rnd.x;
    s.alb = c0 * (0.93 + 0.08 * sd) * part * (1.0 + d * 1.3) * ${F(K.steel)} * gain;
    s.rough = r0 + 0.01 - d * 0.5 + t.w * 0.06 + (rnd.y - 0.5) * 0.1;
    s.bump = b;
    if (mn > 0.04) {
      let a = -select(vec2f(0.0, sign(uv.y - ext.y * 0.5)), vec2f(sign(uv.x - ext.x * 0.5), 0.0), ed.x < ed.y) * lh_band(e - 0.004, 0.005) * 0.8;
      s.alb *= (1.0 + lh_band(e - 0.003, 0.004) * 0.25) * lh_fill(a, L * 1.2); s.bump += a;
    }
    let p = lh_sw(uv, sw); let E = lh_sw(ext, sw);
    if (hasE && E.x > 1.2 && E.y > 0.035 && E.y < 0.3) {
      let n = max(round(E.x / 1.1), 2.0); let sp = E.x / n;
      let jj = clamp(round(p.x / sp), 1.0, n - 1.0); let x = p.x - jj * sp;
      s.alb *= 0.93 + 0.14 * fh_hash(i32(p.x / sp), sid, 61);
      let hl = 0.07; let strap = saturate((hl - abs(x)) / fp + 0.5);
      if (abs(x) < hl + 0.02) {
        let edgeS = ln(abs(x) - hl, 0.003);
        s.alb *= mix(1.0, 0.78, strap) * (1.0 - edgeS * 0.6) * (1.0 - ln(x, 0.002) * 0.5);
        let r = vec2f(abs(x) - 0.038, p.y - E.y * 0.5); let l = length(r); let R = min(0.008, E.y * 0.18);
        let hd = saturate((R - l) / fp + 0.5) * min(1.0, R * 3.0 / fp);
        s.alb = mix(s.alb * (1.0 - 0.5 * saturate((R * 1.5 - l) / fp + 0.5)), c0 * 1.2 * gain, hd);
        s.bump += lh_sw(vec2f(-sign(x) * edgeS * 0.8, 0.0) - r * vec2f(sign(x), 1.0) / R * hd * 0.6, sw);
      }
    }
    return s;
  }
  if (mach) {
    let dark = 1.0 - smoothstep(0.2, 0.4, lum);
    let g = d * select(1.2, 0.6, r0 < 0.2) * select(1.0, 1.3, named) * (1.0 + dark * 0.2);
    let st = max(site, saturate(ex));
    s.alb = c0 * (0.93 + 0.14 * rnd.x) * (1.0 + g) * ${F(K.mach)} * gain;
    s.rough = r0 + 0.04 + (rnd.y - 0.5) * 0.08 - g * 0.6 + t.w * 0.08 * st - select(0.0, 0.04, ex > 0.5);
    s.metal = m0; s.bump = b;
    let edge = (1.0 - smoothstep(0.0, 0.004, e)) * step(0.012, mn);
    s.alb *= 1.0 + edge * 0.15; s.rough -= edge * 0.06;
    if (hasE && mn > 0.12 && hdCurv < 2.0 && !named && r0 > 0.2) {
      let ins = min(0.03, mn * 0.12);
      let dir = select(vec2f(0.0, sign(uv.y - ext.y * 0.5)), vec2f(sign(uv.x - ext.x * 0.5), 0.0), ed.x < ed.y);
      s.alb *= 1.0 - ln(e - ins, 0.0008) * 0.22;
      s.bump -= dir * (1.0 - smoothstep(0.0, 0.002, abs(e - ins))) * 0.2 * fade(0.006);
    }
    let sc = select(min(c0 * 1.15 + 0.05, vec3f(0.95)), vec3f(0.55), dark > 0.5 || foot || toe);
    var w = t.w * (0.25 + 0.75 * st) * wk;
    if (fk == 10) { return lh_over(s, t.w * wk * 0.85, mix(c0 * 0.55, vec3f(0.8), smoothstep(0.6, 1.0, t.w)), 1.0, 0.4); }
    if (toe) { w = t.w * 1.8 * wk; }
    s = lh_over(s, w * 0.8, sc, 1.0, 0.36);
    return lh_over(s, edge * dark * saturate(0.5 + d * 6.0) * (0.35 + 0.5 * st) * wk, vec3f(0.72, 0.73, 0.75), 1.0, 0.35);
  }
  if (kind == 1u || kind == 14u) {
    var amt = 0.0; var k = 1.0;
    if (rail) {
      let p = lh_sw(uv, sw); let E = max(lh_sw(ext, sw), vec2f(0.005));
      let base = c0 * (0.96 + 0.07 * sd);
      let n = max(round(E.x / 0.5), 1.0); let span = E.x / n;
      let j = clamp(floor(p.x / span), 0.0, n - 1.0);
      let h = h2(vec2f(j, floor(sd * 997.0)));
      let gc = select((j + 0.5 + (h - 0.5) * 0.25) * span, 0.3, named);
      let gl = select(min(0.12 + 0.08 * fract(h * 37.7), span * 0.36), 0.2, named);
      let tt = (p.x - gc) / gl;
      let tp = distance(P, vec3f(3.20, 5.48, -0.80)) / 0.18;
      let hot = saturate(1.3 - tp * tp);
      let grip = max(saturate(1.3 - tt * tt) * select(step(0.15, E.x), 0.0, n > 2.0 && fract(h * 91.3) < 0.12 && !named), hot) * wk;
      let pitch = E.y / max(round(E.y / 0.012), 1.0); let f = fract(p.y / pitch) - 0.5;
      let rub = saturate(grip * (0.7 - d * 1.5));
      s.alb = base * 0.97 * (1.0 + d * (0.5 + grip)) * (1.0 - (lh_band((0.5 - abs(f)) * pitch, pitch * 0.07) - 0.14) * 0.14) * mix(vec3f(1.0), vec3f(0.62, 0.58, 0.54), rub * 0.8);
      s.metal = 0.0; s.rough = r0 + 0.034 - rub * 0.1 - d * 0.3; s.ao = 1.0;
      s.bump = lh_sw(vec2f(0.0, -f * 0.12 * (1.0 - smoothstep(pitch * 0.22, pitch * 0.55, fp))), sw) + b;
      amt = saturate(grip * 1.4 - 0.1) * (1.05 - 0.4 * abs(f)) + hot * 0.3; k = ${F(K.rail)} * gain;
    } else if (paint) {
      let hw = saturate(max(step(1.5, ex), site * 0.7)) * wk;
      let a = select(0.0, lh_band(e - 0.004, 0.004), mn > 0.03 && hdCurv < 2.0);
      let dark = 1.0 - smoothstep(0.12, 0.3, lum);
      let wz = (0.6 + 0.9 * max(hw, wear * 0.6)) * wk;
      s.alb *= (1.0 + a * 0.25) * (0.96 + 0.08 * rnd.x) * (1.0 + mix(d, -d * 1.3, dark) * wz);
      s.rough += -a * 0.08 - d * 0.5; s.bump += b;
      if (hasE && mn > 0.3 && max(ext.x, ext.y) > 0.9 && hdCurv < 2.0 && !named) {
        let n = max(round(ext / 0.6), vec2f(1.0)); let cs = ext / n; let ci = min(floor(uv / cs), n - 1.0);
        let q = uv - (ci + 0.5) * cs; let eq = cs * 0.5 - abs(q); let pe = min(eq.x, eq.y);
        s.alb *= (0.92 + 0.16 * fh_hash(i32(ci.x), i32(ci.y), sid + 300)) * (1.0 - ln(pe, 0.003) * 0.7);
        let r = abs(q) - (cs * 0.5 - 0.025); let l = length(r);
        let hd = saturate((0.007 - l) / fp + 0.5) * min(1.0, 0.02 / fp);
        s.alb *= 1.0 - 0.5 * saturate((0.011 - l) / fp + 0.5) * min(1.0, 0.03 / fp);
        s = lh_over(s, hd, vec3f(0.6, 0.61, 0.63), 1.0, 0.3);
      }
      let near = (1.0 - smoothstep(0.0, min(0.005 + 0.01 * wear + 0.008 * hw, mn * 0.25), e)) * step(0.015, mn);
      amt = near * saturate(0.35 + wear * 0.6 + hw * 0.4) * wk; k = ${F(K.paint)} * gain;
    } else {
      let st2 = fract((uv.x + uv.y) / 0.12);
      let stripe = saturate((0.25 - abs(st2 - 0.75)) / max(fp / 0.12, 1e-3) + 0.5);
      s.alb = mix(c0, vec3f(0.03), stripe) * 0.98 * (1.0 + select(d, -d * 3.0, stripe > 0.5)); s.metal = 0.0; s.rough = r0 - d * 0.4; s.bump = b;
      amt = 0.5 * wear * wk;
    }
    if (amt > 0.02) {
      let th = 0.64 - amt * 0.16; let cw = clamp(fp * 12.0, 0.008, 0.15); let on = smoothstep(0.0, 0.15, amt);
      s = lh_over(s, smoothstep(th - 0.03 - cw, th - 0.03 + cw, t.w) * 0.6 * on, mix(s.alb, vec3f(0.32, 0.30, 0.19), 0.6), 0.0, 0.6);
      let ch = smoothstep(th - cw, th + cw, t.w) * on;
      s = lh_over(s, ch, vec3f(0.55, 0.56, 0.57), 1.0, 0.35); s.bump *= 1.0 - ch;
    }
    s.alb *= k;
    return s;
  }
  if (kind == 16u) {
    let dark = 1.0 - smoothstep(0.1, 0.3, lum);
    s.alb *= 1.03 * (1.0 + d * 1.8) * (1.0 + t.w * mix(-0.2, 0.8, dark) * (0.5 + wear)); s.rough += t.w * 0.15 - d; s.bump = b;
  } else if (kind == 20u || kind == 13u || kind == 19u) {
    let inner = select(1.0, select(step(0.015, e), smoothstep(0.02, 0.025, e), kind == 20u), kind != 19u);
    let h = t.w * inner;
    s.alb = mix(c0 * c * ${F(K.misc)}, vec3f(0.015), h); s.metal = mix(m0, 0.0, h); s.ao = 1.0 - h * 0.75;
    s.rough = mix(r0 - d * 0.5, select(0.9, r0, kind == 19u), h); s.bump = b * inner;
  } else if (pad) { //                           
    s.alb = mix(vec3f(0.085, 0.082, 0.078) * (1.0 + d * 4.0), vec3f(0.2, 0.19, 0.175), saturate(t.w * 1.5)); s.rough = 0.85 - t.w * 0.15; s.metal = 0.0; s.bump = b * 4.0;
  } else { s.alb *= c; s.bump += b; }
  return s;
}
`
  );
}
export { BUDGET, LIVE, STREAM, trim, wgsl };
