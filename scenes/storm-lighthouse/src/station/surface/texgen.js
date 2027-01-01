import { pipeF, submitWait, bg } from './util.js';
import { STATE } from './mat/host.js';
import { LAYER_PLAN, planFits } from './mat-layers.js';
import { createBuffer } from '../../engine/gpu.js';

const NL0 = 20;

const GEN0 = /* wgsl */ `
@group(0) @binding(3) var<uniform> U: vec4f; var<private> LAYER: i32;
fn h3(p: vec3i) -> vec3f { return vec3f(pcg3(bitcast<vec3u>(p + vec3i(4096)))) / 4294967295.0; }
fn wrap(i: vec2i, per: vec2i) -> vec2i { return ((i % per) + per) % per; }
fn gn(p: vec2f, per: vec2i, s: i32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var r: array<f32, 4>;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1); let a = h3(vec3i(wrap(i + o, per), s)).x * TAU;
    r[k] = dot(vec2f(cos(a), sin(a)), f - vec2f(o));
  }
  return mix(mix(r[0], r[1], u.x), mix(r[2], r[3], u.x), u.y) * 1.41;
}
fn fbm(uv: vec2f, per0: vec2i, oct: i32, s: i32) -> f32 {
  var per = per0; var a = 0.5; var t = 0.0;
  for (var i = 0; i < oct; i++) { t += a * gn(uv * vec2f(per) + vec2f(0.0), per, s + i * 7); per *= 2; a *= 0.52; }
  return t;
}
fn fb(uv: vec2f, n: i32, oct: i32, s: i32) -> f32 { return fbm(uv, vec2i(n), oct, s); }
//
var<private> gc: vec2f;
fn vor(uv: vec2f, per: vec2i, s: i32, jit: f32) -> vec4f {
  let p = uv * vec2f(per); let i = vec2i(floor(p)); let f = fract(p);
  var f1 = 9.0; var f2 = 9.0; var id = vec2f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2i(x, y); let h = h3(vec3i(wrap(i + o, per), s));
    let d = vec2f(o) + 0.5 + (h.xy - 0.5) * jit - f; let l = length(d);
    if (l < f1) { f2 = f1; f1 = l; id = vec2f(h.z, fract(h.x * 31.7 + h.z * 7.3)); gc = d; } else if (l < f2) { f2 = l; }
  } }
  return vec4f(f1, f2 - f1, id);
}
//
fn facet(uv: vec2f, per: vec2i, s: i32, tilt: f32) -> vec3f {
  let v = vor(uv, per, s, 0.9);
  let g = v.zw * 2.0 - 1.0;
  return vec3f(dot(g, gc) * tilt + (fract(v.z * 13.1) - 0.5) * tilt * 0.6, v.y, v.w);
}
//
fn drips(uv: vec2f, per: vec2i, s: i32) -> f32 {
  let p = uv * vec2f(per); let i = vec2i(floor(p)); var v = 0.0;
  for (var y = 0; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = i + vec2i(x, y); let a = h3(vec3i(((o % per) + per) % per, s)); let b = h3(vec3i(((o % per) + per) % per, s + 50));
    if (b.z < 0.3) { continue; }
    let top = f32(o.y) + a.y; let len = 0.25 + 1.0 * a.z * a.z + 0.2;
    let t = (top - p.y) / len; if (t < 0.0 || t > 1.0) { continue; }
    let w = (0.18 + 0.6 * b.x * b.x) * (1.0 - 0.7 * t);
    let dx = abs(p.x - (f32(o.x) + a.x)) / w;
    v = max(v, (1.0 - smoothstep(0.2, 1.0, dx)) * pow(1.0 - t, 0.8) * smoothstep(0.0, 0.08, t) * (0.4 + 0.6 * b.y));
  } }
  return v;
}
struct O { @location(0) a: vec4f, @location(1) b: vec4f };
fn gray(c: vec3f, s: f32) -> vec3f { return mix(vec3f(luminance(c)), c, s); }

@fragment fn fs(i: FsOut) -> O {
  let uv = i.uv; LAYER = i32(U.x);
  var c = vec3f(0.2); var slope = vec2f(0.0); var r = 0.6; var h = 0.5; var m = 0.0;
  let w1 = vec2f(fb(uv, 4, 4, 11), fb(uv + 0.37, 4, 4, 23));
  switch (LAYER) {
  case 0: { //
    let q = uv + w1 * 0.02;
    let band = fbm(q, vec2i(2, 10), 5, 3);
    let band2 = fbm(q + vec2f(0.3, 0.1), vec2i(1, 4), 4, 9);
    let fine = fb(uv, 48, 4, 41); let med = fb(uv, 8, 5, 42);
    let rough = smoothstep(-0.05, 0.25, fb(uv, 3, 4, 77));           //
    let jq = uv + vec2f(med, fine) * 0.008;
    //
    let sheet = fbm(uv + w1 * 0.01, vec2i(1, 6), 3, 60) * 2.2 + uv.y * 6.0;
    let sw = fract(sheet); let terr = smoothstep(0.0, 0.12, sw) * (1.0 - sw) ;
    let F1 = facet(jq, vec2i(4, 6), 5, 1.0);
    let F2 = facet(jq, vec2i(11, 15), 6, 0.7);
    let F3 = facet(jq + 0.2, vec2i(28, 40), 8, 0.6);
    let open1 = smoothstep(0.1, 0.3, fb(uv, 4, 3, 79));
    let cr = (1.0 - smoothstep(0.0, 0.022, F1.y)) * open1;
    let cr3 = (1.0 - smoothstep(0.0, 0.05, sw)) * smoothstep(0.05, 0.25, fb(uv, 5, 3, 81));
    let cr2 = (1.0 - smoothstep(0.0, 0.05, F2.y)) * rough * 0.6;
    let quartz = smoothstep(0.26, 0.33, fbm(q, vec2i(2, 16), 4, 55)) * smoothstep(0.05, 0.3, band2);
    h = 0.5 + F1.x * 0.4 * (0.4 + 0.6 * smoothstep(-0.2, 0.2, band2)) + terr * 0.06 * smoothstep(-0.1, 0.3, med) + F2.x * 0.35 * (0.1 + 0.9 * rough) + F3.x * 0.18 * rough - (cr + cr3) * 0.25 - cr2 * 0.1 + fine * 0.05 + med * 0.14;
    let dark = vec3f(0.095, 0.090, 0.086); let lite = vec3f(0.175, 0.162, 0.148);
    c = mix(dark, lite, saturate(0.45 + band * 0.8 + band2 * 0.8 + (F1.z - 0.5) * 0.15));
    c = mix(c, vec3f(0.20, 0.186, 0.17), quartz * 0.3);
    c = mix(c, c * vec3f(1.12, 1.0, 0.88), smoothstep(-0.05, 0.4, fb(q, 3, 4, 91)));
    let cra = max(cr, cr3);
    c *= (1.0 + fine * 0.22 + med * 0.15) * (1.0 - 0.45 * cra) * (1.0 - 0.2 * cr2);
    r = 0.62 + fine * 0.2; m = max(cra, cr2 * 0.7);
  }
  case 1: { //
    let q = uv + w1 * 0.02;
    let med = fb(uv, 12, 5, 18); let fine = fb(uv, 96, 3, 19); let cloud = fb(q, 3, 5, 20); let chip = fb(q, 6, 4, 22);
    let F1 = facet(q + med * 0.02, vec2i(6, 5), 15, 0.6); let F2 = facet(q + fine * 0.01, vec2i(16), 16, 0.5);
    let grain = vor(uv, vec2i(180), 17, 1.0);
    let boss = 1.0 - abs(chip) * 2.0;
    let spall = smoothstep(0.0, 0.2, F1.y) ;
    h = 0.5 + cloud * 0.35 + boss * 0.25 * smoothstep(-0.2, 0.3, cloud) + F1.x * 0.25 * spall + F2.x * 0.12 + med * 0.2 + fine * 0.07;
    let fleck = smoothstep(0.8, 0.95, grain.z) * (1.0 - smoothstep(0.2, 0.6, grain.x));
    c = vec3f(0.255, 0.24, 0.22) * (1.0 + cloud * 0.3 + med * 0.18 + (grain.w - 0.5) * 0.12 - fleck * 0.3);
    let fels = vor(uv, vec2i(110), 23, 1.0);
    c *= mix(vec3f(1.0), vec3f(1.12, 0.97, 0.88), step(0.75, fels.z));
    c = mix(c, c * vec3f(1.10, 0.98, 0.89), saturate(0.5 + fb(uv, 2, 3, 21) * 2.0));
    r = 0.72 + med * 0.2; m = 0.0;
  }
  case 2: { //
    let fine = fb(uv, 96, 3, 29); let med = fb(uv, 12, 5, 28); let cloud = fb(uv + w1 * 0.05, 3, 5, 30);
    let tool = fbm(uv + vec2f(med * 0.01), vec2i(12, 128), 2, 31) * 0.4;
    let pit = vor(uv + w1 * 0.01, vec2i(48), 32, 1.0);
    let pits = (1.0 - smoothstep(0.1, 0.4, pit.x + fine * 0.4)) * step(0.8, pit.z) * smoothstep(-0.1, 0.3, cloud);
    h = 0.5 + cloud * 0.25 + med * 0.12 + tool * 0.12 + fine * 0.06 - pits * 0.25;
    c = vec3f(0.275, 0.263, 0.243) * (1.0 + cloud * 0.3 + med * 0.18 + fine * 0.2 - pits * 0.3);
    r = 0.66 + med * 0.2; m = pits;
  }
  case 3: { //
    let fine = fb(uv, 64, 4, 39); let med = fb(uv, 8, 5, 38); let g = vor(uv, vec2i(90), 37, 1.0);
    h = 0.5 + med * 0.5 + fine * 0.2 + g.x * 0.08;
    c = vec3f(0.19, 0.18, 0.162) * (1.0 + med * 0.4 + fine * 0.3);
    r = 0.9; m = 0.0;
  }
  case 4: { //
    let q = uv + w1 * 0.06;
    let big = fb(q, 4, 6, 40); let sc = vor(q, vec2i(24), 41, 1.0); let fine = fb(uv, 80, 4, 42);
    let run = fbm(uv + w1 * 0.01, vec2i(28, 3), 4, 43);
    let rust = smoothstep(-0.25, 0.35, big * 1.1 + run * 0.7 + (sc.z - 0.5) * 0.08 + fine * 0.15);
    let pit = (1.0 - smoothstep(0.0, 0.3, vor(uv, vec2i(70), 44, 1.0).x));
    h = 0.4 + rust * (0.15 + sc.w * 0.15 + fine * 0.2 - pit * 0.1) + big * 0.2;
    let rc = mix(vec3f(0.09, 0.048, 0.03), vec3f(0.24, 0.115, 0.055), saturate(0.4 + fine * 1.2 + sc.w * 0.5));
    c = mix(vec3f(0.085, 0.083, 0.082) * (1.0 + fine * 0.3), gray(rc, 0.8), rust);
    r = mix(0.45, 0.85, rust); m = rust;
  }
  case 5: { //
    let q = uv + w1 * 0.08;
    let big = fb(q, 4, 6, 50); let fine = fb(uv, 64, 4, 52); let ch = vor(q, vec2i(18), 51, 1.0);
    let run = fbm(uv + w1 * 0.01, vec2i(32, 3), 4, 53);
    let loss = saturate(0.5 + big * 1.3 + (ch.z - 0.5) * 0.35 + fine * 0.25 + run * 0.3);
    let off = smoothstep(0.66, 0.70, loss);
    h = 0.6 - off * 0.2 + fine * 0.08 + big * 0.05;
    //
    c = vec3f(0.85 + big * 0.2 + fine * 0.15, saturate(run * 2.0 + 0.1) * smoothstep(-0.1, 0.2, big), saturate(0.5 + fine * 1.5 + (ch.w - 0.5)));
    r = 0.48 + fine * 0.2; m = loss;
  }
  case 6: { //
    let q = uv + w1 * 0.03;
    let run = fbm(q, vec2i(24, 2), 5, 60); let big = fb(q, 4, 5, 61); let fine = fb(uv, 80, 4, 62);
    let pat = saturate(0.62 + run * 0.9 + big * 0.8 + fine * 0.3);
    let bare = smoothstep(0.35, 0.15, pat);
    c = mix(mix(vec3f(0.06, 0.10, 0.09), vec3f(0.13, 0.19, 0.165), saturate(pat * 1.2 - 0.1 + fine * 0.6)), vec3f(0.20, 0.14, 0.08), bare);
    c = gray(c, 0.65);
    h = 0.5 + big * 0.2 + fine * 0.1 + run * 0.1; r = mix(0.7, 0.38, bare); m = bare;
  }
  case 7: { //
    //
    let gap = 1.0; let ph2 = vec3f(0.5);
    let q = uv;
    let q2 = vec2f(q.x + fb(q, 4, 3, 71) * 0.03, q.y);
    let grain = fbm(q2, vec2i(160, 6), 3, 72); let ring = fbm(q2, vec2i(48, 3), 3, 73);
    let ck = smoothstep(0.35, 0.45, fbm(q2, vec2i(96, 4), 2, 74));
    h = 0.5 * gap + 0.1 + grain * 0.12 + ring * 0.1 - ck * 0.2 + ph2.z * 0.05 * gap;
    c = mix(vec3f(0.13, 0.115, 0.10), vec3f(0.20, 0.19, 0.175), saturate(0.5 + ring + (ph2.z - 0.5) * 0.6)) * (1.0 + grain * 0.5) * (0.3 + 0.7 * gap) * (1.0 - ck * 0.5);
    r = 0.75; m = 1.0 - gap;
  }
  case 8: { //
    let row = floor(uv.y * 10.0); let x = uv.x * 8.0 + fract(row * 0.5) + 0.0; let col = (i32(floor(x)) + 8) % 8;
    let sh = h3(vec3i(col, i32(row), 80)); let fu = fract(x); let fv = fract(uv.y * 10.0);
    let cl = fbm(uv, vec2i(8, 24), 5, 81); let edge = smoothstep(0.0, 0.025, min(fu, 1.0 - fu));
    h = (0.75 - fv * 0.4 + (sh.x - 0.5) * 0.1 + cl * 0.1) * (0.7 + 0.3 * edge);
    c = vec3f(0.075, 0.082, 0.092) * (0.8 + sh.y * 0.45 + cl * 0.4) * mix(0.5, 1.0, edge);
    r = 0.45 + sh.z * 0.2; m = (1.0 - edge);
  }
  case 9: { //
    let q = uv + w1 * 0.05;
    let clump = vor(q, vec2i(20), 90, 1.0); let big = fb(q, 4, 5, 91); let tuss = fb(q, 16, 4, 92);
    var blades = 0.0;
    blades += fbm(q + vec2f(tuss * 0.02), vec2i(256, 48), 2, 93);
    blades += fbm((q).yx + vec2f(big * 0.02), vec2i(256, 48), 2, 94);
    h = 0.5 + tuss * 0.6 + (1.0 - clump.x) * 0.2 + blades * 0.25 + big * 0.3;
    let dry = saturate(0.35 + big * 1.5 + (clump.z - 0.5) * 0.4);
    c = mix(vec3f(0.065, 0.085, 0.035), vec3f(0.15, 0.13, 0.075), dry);
    c = mix(vec3f(0.05, 0.042, 0.032), c, smoothstep(0.2, 0.5, h + 0.1));
    c *= 1.0 + blades * 0.6; c = gray(c, 0.8);
    r = 0.85; m = dry;
  }
  case 10: { //
    let s = sin((uv.x * 3.0 + uv.y * 3.0) * TAU); let st = pow(0.5 + 0.5 * s, 0.6);
    let fib = fbm(vec2f(uv.x + uv.y, uv.y - uv.x), vec2i(64, 8), 2, 100);
    h = st * 0.8 + fib * 0.15; c = vec3f(0.19, 0.155, 0.11) * (0.45 + 0.6 * st) * (1.0 + fib * 0.6); r = 0.85; m = 0.0;
  }
  case 11: { //
    let q = uv + w1 * 0.08;
    c = vec3f(0.5 + fb(q, 4, 7, 110) * 0.9, 0.5 + fb(q, 8, 6, 111) * 0.9, 0.5 + fb(uv + w1.yx * 0.1, 16, 5, 112) * 0.9);
    r = saturate(0.5 + fbm(q, vec2i(3, 10), 6, 113) * 1.1);
    let F = facet(uv + w1 * 0.015, vec2i(7, 12), 114, 1.0);
    h = 0.5 + F.x * 0.5 + fb(q, 12, 5, 115) * 0.3;
    m = saturate(0.5 + (F.z - 0.5)) * smoothstep(0.0, 0.08, F.y) ;
  }
  case 12: { //
    let q = uv + w1 * 0.06;
    let cell = vor(q, vec2i(10), 120, 1.0); let rag = fb(uv, 24, 5, 121); let big = fb(q, 3, 5, 122);
    let lich = saturate(0.55 - cell.x * 0.9 + rag * 1.0 + (cell.z - 0.5) * 0.3 + big * 1.4);
    let moss = saturate(0.5 + fb(q, 8, 6, 123) * 1.6);
    let cush = 1.0 - vor(q, vec2i(28), 124, 1.0).x;
    let scab = saturate(0.5 + fb(uv - w1 * 0.04, 12, 6, 125) * 1.5);
    c = vec3f(lich, moss, scab); r = cush;
    h = 0.5 + (cush - 0.5) * 0.4 + rag * 0.6; m = saturate(0.5 + fb(uv, 64, 3, 126) * 1.5);
  }
  case 13: { //
    let q = vec2f(uv.x + fb(uv, 4, 4, 130) * 0.04, uv.y);
    let s1 = saturate(0.5 + fbm(q, vec2i(24, 3), 5, 131) * 1.5);
    let s2 = saturate(0.5 + fbm(q + 0.21, vec2i(64, 3), 3, 132) * 1.5);
    let s3 = saturate(0.5 + fbm(q + 0.53, vec2i(10, 2), 5, 133) * 1.4);
    let s4 = saturate(0.5 + fbm(q, vec2i(48, 8), 3, 134) * 1.5);
    c = vec3f(s1, s2, s3); r = s4; h = s1 * 0.6 + s2 * 0.4; m = 0.0;
  }
  case 15: { //
    c = vec3f(0.5 + fb(uv + w1 * 0.03, 3, 5, 150) * 1.3, 0.5 + fb(uv, 6, 5, 151) * 1.3, 0.5 + fb(uv, 24, 4, 152) * 1.3);
    r = saturate(0.5 + fb(uv + w1 * 0.05, 2, 3, 153) * 1.6); h = 0.5 + fb(uv, 4, 4, 154) * 0.8; m = 0.0;
  }
  case 16: { //
    let q = vec2f(uv.x + fbm(uv, vec2i(3, 4), 3, 160) * 0.05, uv.y);
    let s1 = fbm(q, vec2i(7, 1), 6, 161); let s2 = fbm(q + 0.4, vec2i(16, 3), 5, 162);
    let env = fb(uv, 3, 4, 163);
    c = vec3f(0.5 + s1 * 1.5 + s2 * 0.5, 0.5 + s2 * 1.5, 0.5 + env * 1.5); r = saturate(0.5 + fbm(q, vec2i(32, 6), 3, 164) * 1.5); h = 0.5; m = 0.0;
  }
  case 17: { //
    let q = vec2f(uv.x + fbm(uv, vec2i(6, 8), 3, 170) * 0.006, uv.y);
    let clus = saturate(0.5 + fb(uv, 4, 3, 171) * 1.8);
    var dark = 0.0; var pale = 0.0;
    for (var k = 0; k < 3; k++) {
      let nx = 40 + k * 17; let ny = 2 + (k & 1);
      let p = q + vec2f(f32(k) * 0.31, f32(k) * 0.17);
      let d = drips(p, vec2i(nx, ny), 180 + k * 3);
      dark = max(dark, d * smoothstep(0.25, 0.6, clus + f32(k) * 0.08 - 0.1));
      if (k < 2) { pale = max(pale, drips(p + 0.47, vec2i(nx + 9, 3), 200 + k * 3)); }
    }
    c = vec3f(dark, pale * smoothstep(0.7, 0.4, clus), 0.5 + fbm(uv, vec2i(20, 28), 5, 172) * 1.2); r = clus; h = 0.5; m = 0.0;
  }
  case 18: { //
    let jag = fb(uv, 16, 4, 190); let grit = fb(uv, 96, 3, 191); let med = fb(uv, 6, 5, 192); let zone = fb(uv, 3, 4, 193);
    let q = uv + vec2f(jag * 0.01 + med * 0.012, jag * 0.012 + grit * 0.003);
    let A = facet(q, vec2i(4, 7), 194, 1.0); let B = facet(q + 0.21, vec2i(9, 15), 195, 1.0); let C = facet(q + 0.43, vec2i(30, 36), 196, 1.0);
    let broken = smoothstep(-0.08, 0.22, zone);
    let open = smoothstep(-0.06, 0.2, fb(uv, 6, 3, 197));
    let part = smoothstep(0.3, 0.38, fbm(q, vec2i(3, 14), 4, 198)) * (1.0 - smoothstep(0.0, 0.3, med));
    let cr = (1.0 - smoothstep(0.0, 0.035 + jag * 0.04, A.y)) * open; let cr2 = (1.0 - smoothstep(0.0, 0.06, B.y)) * broken * smoothstep(0.0, 0.2, med);
    let e1 = smoothstep(0.0, 0.15, A.y); let e2 = smoothstep(0.0, 0.2, B.y);
    h = 0.4 + (A.x * 0.5 + e1 * 0.08) * (0.7 + 0.3 * open) + (B.x * 0.4 + e2 * 0.08) * (0.45 + 0.5 * broken) + C.x * 0.25 * (0.4 + 0.6 * broken) + med * 0.2 + jag * 0.1 + grit * 0.05 - cr * 0.2;
    c = vec3f(0.5 + (A.z - 0.5) * 0.35 + (B.z - 0.5) * 0.3 + med * 0.5, 0.5 + fb(uv, 10, 5, 199) * 1.2 + grit * 0.5, saturate(0.5 + zone * 2.0));
    r = saturate(0.5 - (h - 0.45) * 2.5);
    m = saturate(max(max(cr, cr2 * 0.5), part * 0.5) + (1.0 - e1) * 0.15 * open);
  }
  case 19: { //
    //
    let jag = fb(uv, 20, 3, 220); let zone = fb(uv, 3, 3, 221); let grit = fb(uv, 64, 3, 222);
    let q = uv + vec2f(jag * 0.004, jag * 0.003);
    let rows = 6.0;
    let yy = fract(q.y) * rows; let row = floor(yy); let rh = h3(vec3i(i32(row), 3, 229));
    let cols = 3.0 + floor(rh.x * 3.0);
    let shear = (rh.y - 0.5) * 0.8;
    let fy0 = fract(yy);
    let xx = fract(q.x + rh.z) * cols + shear * fy0;
    let cix = i32(floor(xx)) % i32(cols); let fx = fract(xx);
    let A = h3(vec3i(cix + i32(cols), i32(row), 230)); let B = vor(q + 0.3, vec2i(9, 16), 224, 1.0); let gb = gc;
    let ex = min(fx, 1.0 - fx) / cols * 7.0; let ey = min(fy0, 1.0 - fy0);
    let brk = smoothstep(-0.05, 0.1, zone + (A.z - 0.5) * 0.3);
    let gateY = smoothstep(-0.1, 0.15, fbm(uv, vec2i(5, 3), 2, 225)); let gateX = step(0.4, fract(A.x * 9.1));
    let jy = (1.0 - smoothstep(0.0, 0.05, ey)) * gateY; let jx = (1.0 - smoothstep(0.0, 0.05, ex)) * gateX * (0.4 + 0.6 * brk);
    let jb = (1.0 - smoothstep(0.0, 0.08, B.y)) * brk * smoothstep(0.0, 0.2, fb(uv, 10, 2, 226));
    let lip = (1.0 - smoothstep(0.0, 0.25, 1.0 - fy0)) * step(0.3, A.y);
    let foot = (1.0 - smoothstep(0.0, 0.3, fy0)) * gateY;
    slope = ((A.xy - 0.5) * 1.2 + (rh.yx - 0.5) * vec2f(0.3, 0.6)) * 0.65 + (fract(B.zw * 5.17) - 0.5) * (0.1 + 0.35 * brk) - vec2f(0.0, lip * 0.5 - foot * 0.3) + grit * 0.12;
    h = 0.5 + (A.y - 0.5) * 0.25 + (rh.x - 0.5) * 0.2 - jy * 0.3 - jx * 0.3 - jb * 0.15 - foot * 0.1 + grit * 0.05;
    c = vec3f(0.5 + (A.z - 0.5) * 0.3 + (rh.z - 0.5) * 0.3 + (B.w - 0.5) * 0.15 * brk + grit * 0.3, 0.5 + fb(uv, 16, 4, 227) * 1.1, brk);
    r = A.x; m = saturate(max(max(jy, jx), max(jb * 0.7, foot * 0.4)));
  }
  default: { //
    let q = uv + w1 * 0.07;
    let a1 = fb(q, 3, 7, 140); let F = facet(uv + fb(uv, 32, 3, 145) * 0.006, vec2i(8, 13), 141, 1.0);
    let ridge = 1.0 - abs(fb(q, 6, 6, 142)) * 3.0;
    h = 0.5 + a1 * 0.6 + F.x * 0.4 * smoothstep(0.0, 0.3, fb(uv, 3, 2, 146));
    c = vec3f(saturate(0.5 + fb(q, 5, 6, 143) * 1.2), saturate(0.5 + fb(uv, 12, 4, 144) * 1.3), saturate(ridge));
    r = F.z; m = (1.0 - smoothstep(0.0, 0.025, F.y)) * smoothstep(0.15, 0.35, a1) * 0.5;
  }
  }
  var o: O; o.a = vec4f(c, r); o.b = vec4f(h, m, slope); return o;
}`;

const DERIVE = /* wgsl */ `
@group(0) @binding(3) var<uniform> U: vec4f; var<private> LAYER: i32; var<private> N: i32; var<private> K: f32;
@group(0) @binding(0) var A: texture_2d<f32>; @group(0) @binding(1) var B: texture_2d<f32>;
struct O { @location(0) a: vec4f, @location(1) b: vec4f };
fn H(p: vec2i) -> f32 { return textureLoad(B, (p + N) % N, 0).x; }
@fragment fn fs(i: FsOut) -> O {
  LAYER = i32(U.x); N = i32(U.y); K = U.z;
  let p = vec2i(i.pos.xy); let a = textureLoad(A, p, 0); let b = textureLoad(B, p, 0);
  let gx = (H(p + vec2i(1, 0)) - H(p - vec2i(1, 0))) * 0.5 + (H(p + vec2i(2, 0)) - H(p - vec2i(2, 0))) * 0.125;
  let gy = (H(p + vec2i(0, 1)) - H(p - vec2i(0, 1))) * 0.5 + (H(p + vec2i(0, 2)) - H(p - vec2i(0, 2))) * 0.125;
  var o: O;
  o.a = vec4f(select(sqrt(saturate3(a.rgb)), saturate3(a.rgb), LAYER >= 11 || LAYER == 5), saturate(a.a));
  var g = clamp(vec2f(gx, gy) * K * f32(N) / 1024.0, vec2f(-1.0), vec2f(1.0));
  if (LAYER == 19) { g = clamp(b.zw, vec2f(-1.0), vec2f(1.0)); }   //
  o.b = vec4f(g * 0.5 + 0.5, saturate(b.x), saturate(b.y)); return o;
}`;

const KS = [16, 16, 18, 12, 14, 12, 10, 14, 16, 10, 12, 24, 10, 10, 30, 10, 10, 34, 30, 1];

export async function buildTextures(ctx, N = 1024, full = false) {
  const extra = STATE.layers,
    env = { ...STATE.env, ctx, device: ctx.device, services: ctx.services };
  ctx.services.materials = STATE;
  const NL = NL0 + extra.length;
  const plan = (STATE.plan = !full && STATE.setCode && planFits(extra, STATE.env?.opts) ? LAYER_PLAN : null),
    slot = (l) => (plan ? plan.at(l) : l);
  const extraGen = extra.filter((l) => !l.upload);
  const extraLibs = [...new Set(extraGen.map((l) => l.lib).filter(Boolean))].join('\n');
  const gHead = GEN0.slice(0, GEN0.indexOf('switch (LAYER) {'));
  const gxP = extraGen.length
    ? pipeF(
        ctx,
        '// #include math\n' +
          gHead.replace('struct O {', extraLibs + '\nstruct O {') +
          'switch (LAYER) {' +
          extraGen.map((l) => `case ${l.id}: { ${l.code}\n}`).join('\n') +
          'default: {} }\n  var o: O; o.a = vec4f(c, r); o.b = vec4f(h, m, slope); return o;\n}',
        'sfTexGenX',
        ['rgba16float', 'rgba16float'],
      )
    : null;
  const enc = extra
      .filter((l) => !l.raw)
      .map((l) => ` || LAYER == ${l.id}`)
      .join(''),
    au = extra
      .filter((l) => l.authored)
      .map((l) => ` || LAYER == ${l.id}`)
      .join('');
  const der = DERIVE.replace('LAYER >= 11 || LAYER == 5', `!(false${enc}) && (LAYER >= 11 || LAYER == 5)`).replace(
    'LAYER == 19',
    'LAYER == 19' + au,
  );
  const d = ctx.device,
    mips = Math.log2(N) + 1,
    T = GPUTextureUsage;
  const mk = (label, n = NL) =>
    d.createTexture({
      label,
      size: [N, N, n],
      format: 'rgba8unorm',
      mipLevelCount: mips,
      usage: T.TEXTURE_BINDING | T.RENDER_ATTACHMENT | T.COPY_DST,
    });
  const A = mk('sfTexA', plan?.a),
    B = mk('sfTexB', plan?.b);
  const spare = plan && d.createTexture({ size: [N, N], format: 'rgba8unorm', usage: T.RENDER_ATTACHMENT });
  const refused = async () => {
    if (!plan) return false;
    await STATE.built;
    if (STATE.plan) return false;
    [A, B, spare, ...scratch].forEach((t) => t.destroy());
    return true;
  };
  const scratch = [0, 1].map(() =>
      d.createTexture({ size: [N, N], format: 'rgba16float', usage: T.TEXTURE_BINDING | T.RENDER_ATTACHMENT }),
    ),
    tmp = scratch.map((t) => t.createView());
  const p1 = pipeF(ctx, '// #include math\n' + GEN0, 'sfTexGen', ['rgba16float', 'rgba16float']);
  const p2 = pipeF(ctx, '// #include math\n' + der, 'sfTexDerive', ['rgba8unorm', 'rgba8unorm']);
  const [g1, g2, gx] = await Promise.all([p1, p2, gxP]);
  const at = (view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] });
  const gone = new Set(
    STATE.env?.opts?.matAB || STATE.env?.opts?.matLegacy
      ? []
      : (STATE.list || []).filter((m) => !m.gate).flatMap((m) => m.replace || []),
  );
  const skip = new Set([
    ...(gone.has(0) && gone.has(16) ? [0, 18, 19] : []),
    ...(gone.has(1) && gone.has(7) ? [9, 16] : []),
  ]);
  for (const m of STATE.list || []) for (const l of m.keep || []) skip.delete(l);
  let batch = d.createCommandEncoder(),
    queued = 0;
  const flush = () => {
    if (!queued) return;
    d.queue.submit([batch.finish()]);
    batch = d.createCommandEncoder();
    queued = 0;
  };
  const order = Array.from({ length: NL }, (_, l) => l),
    up = (l) => (l >= NL0 && extra[l - NL0].upload ? 1 : 0);
  for (const l of order.sort((a, b) => up(a) - up(b))) {
    const X = l >= NL0 ? extra[l - NL0] : null;
    if (X && X.upload) {
      flush();
      if (await refused()) return buildTextures(ctx, N, true);
      await STATE.built;
      const { a, b } = await X.upload(N, { ...env, B: STATE.mods.find((b) => X.cname.startsWith(b.mod.name + '_')) });
      [
        [A, a],
        [B, b],
      ].forEach(([t, v]) =>
        d.queue.writeTexture({ texture: t, origin: [0, 0, slot(l)] }, v, { bytesPerRow: N * 4 }, [N, N, 1]),
      );
      continue;
    }
    if ((!X && skip.has(l)) || slot(l) < 0) continue;
    const pipe = X ? gx : g1;
    const u = createBuffer(d, Float32Array.of(l, N, X ? X.k : KS[l], 0), GPUBufferUsage.UNIFORM);
    ((e) => {
      let p = e.beginRenderPass({ colorAttachments: [at(tmp[0]), at(tmp[1])] });
      p.setPipeline(pipe);
      p.setBindGroup(
        0,
        d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 3, resource: { buffer: u } }] }),
      );
      p.draw(3);
      p.end();
      const av = (t) =>
        t.createView({
          dimension: '2d',
          baseMipLevel: 0,
          mipLevelCount: 1,
          baseArrayLayer: slot(l),
          arrayLayerCount: 1,
        });
      p = e.beginRenderPass({
        colorAttachments: [
          at(av(A)),
          plan && slot(l) >= plan.b ? { ...at(spare.createView()), storeOp: 'discard' } : at(av(B)),
        ],
      });
      p.setPipeline(g2);
      p.setBindGroup(
        0,
        d.createBindGroup({
          layout: g2.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: tmp[0] },
            { binding: 1, resource: tmp[1] },
            { binding: 3, resource: { buffer: u } },
          ],
        }),
      );
      p.draw(3);
      p.end();
    })(batch);
    queued++;
  }
  flush();
  if (await refused()) return buildTextures(ctx, N, true);
  scratch.forEach((t) => t.destroy());
  spare?.destroy();
  const me = d.createCommandEncoder();
  ctx.engine.mipGen.generate(me, A);
  ctx.engine.mipGen.generate(me, B);
  d.queue.submit([me.finish()]);
  return { A: A.createView({ dimension: '2d-array' }), B: B.createView({ dimension: '2d-array' }), size: N };
}
