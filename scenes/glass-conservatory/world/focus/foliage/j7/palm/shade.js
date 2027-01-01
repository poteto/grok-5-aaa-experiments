import { ATLAS } from './species.js';

export const KNOBS = [1.0, 1.08, -0.2, 1.0, 0.8, 1.0, 0.9, 1.0, 0.0, 0.0, 1.08, 0.84, 0, 0.92, 0.0, 0.0];

const f = (v) => v.toFixed(6),
  A = ATLAS;

export const WGSL = /* wgsl */ `
var<private> palmG: vec4f;
const PALM_ORG = vec2f(${f(A.px / A.n)}, ${f(A.py / A.n)});
const PALM_EXT = vec2f(${f((A.sw - 2 * A.px) / A.n)}, ${f((A.sh - 2 * A.py) / A.n)});
const PALM_CELL = vec2f(${f(A.sw / A.n)}, ${f(A.sh / A.n)});

fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let F = botFrame(si);
  let K0 = botK(0); let K1 = botK(1); let K2 = botK(2); let K3 = botK(3);
  let mode = floor(si.extra.x + 0.005); let under = !si.front;
  let gain = clamp((si.col.a - 0.84) / 0.25, -2.4, 0.8) * K2.x;
  let areca = step(64.0, si.extra.z);
  let rnd = fract(si.extra.z); let inst = si.iparams.y;
  palmG = vec4f(gain, K1.x, gain, 0.0);
  if (mode > 62.5) {
    var alb = si.col.rgb; var rough = 0.5; var spec = 0.4; var T = alb * vec3f(0.3, 0.3, 0.15);
    if (mode < 63.5) {
      alb *= 0.9 + 0.2 * tnoise(vec2f(si.uv.x * 2.0 + rnd * 7.0, si.uv.y * 0.6));
      rough = mix(0.5, 0.42, areca);
    } else if (mode < 64.5) {
      let m = si.uv.y * 2.5; let sp = 0.04 + 0.07 * si.extra.w;
      let y = m / sp + 0.25 * tnoise(vec2f(m * 0.7, rnd * 9.0)) + 0.06 * sin(si.uv.x * 6.2832 + rnd * 20.0);
      let ph = fract(y); let node = floor(y);
      let fade = saturate(1.0 - F.fp / sp * 6.0);
      let scar = (1.0 - smoothstep(0.03, 0.09 + F.fp / sp, abs(ph - 0.5))) * fade;
      let bloom = smoothstep(0.5, 0.1, ph) * (0.4 + 0.6 * tnoise(vec2f(si.uv.x * 3.0, m * 4.0 + rnd))) * fade;
      let tone = 0.9 + 0.2 * fract(sin(node * 12.9898 + rnd * 78.2) * 437.585);
      alb = alb * mix(1.0, tone, fade) * (0.92 + 0.16 * tnoise(vec2f(si.uv.x * 6.0, m * 0.8)));
      alb = mix(alb, vec3f(0.17, 0.17, 0.13), bloom * 0.22);
      alb = mix(alb, vec3f(0.20, 0.19, 0.15), scar * 0.75);
      rough = mix(0.45, 0.8, scar); T = vec3f(0.0);
    } else { rough = 0.85; spec = 0.25; T = alb * 0.15; }
    s.albedo = alb; s.transmission = T; s.roughness = rough; s.specular = spec; s.ao = 0.85; s.transFwd = 0.2;
    palmG = vec4f(gain, K1.x * 0.8, gain, 0.0);
    return s;
  }
  let id = floor((si.extra.x - mode) * 512.0 + 0.5); let row = floor(id / ${A.cols}.0); let colm = id - row * ${A.cols}.0;
  let q = saturate(si.uv);
  let uv = vec2f(colm, row) * PALM_CELL + PALM_ORG + q * PALM_EXT;
  let lim = vec2f(${f((A.sw / A.n) * 0.4)});
  let dx = clamp(F.dx * PALM_EXT, -lim, lim); let dy = clamp(F.dy * PALM_EXT, -lim, lim);
  let c4 = botTex0(uv, dx, dy); let n4 = botTex1(uv, dx, dy);
  let tc = c4.rgb * 2.0; let dry = c4.a; let th = n4.z; let wax = n4.w;
  var g = (n4.xy * 2.0 - 1.0) * K1.z;
  let dead = step(61.5, mode);
  let age = si.extra.y - 0.45; let tr = si.extra.w / 0.6;
  let iv = (inst - 0.5) * step(0.0001, inst);
  let along = q.y - 0.5; let x = q.x * 2.0 - 1.0; let ax = abs(x);
  let fz = floor(rnd * 128.0); let fs = floor(fz / 8.0) / 16.0 + inst * 0.618;
  let ls = fract((fz - floor(fz / 8.0) * 8.0) / 8.0 + fs * 3.7 + id * 0.137);
  let H = fract(fs * vec4f(13.73, 29.31, 3.917, 43.17) + vec4f(0.1, 0.37, 0.71, 0.53)) - 0.5;
  let J = fract(ls * vec4f(7.31, 17.17, 31.73, 11.39) + vec4f(0.21, 0.63, 0.37, 0.81)) - 0.5;
  let grouped = step(207.5, id) * step(id, 231.5);
  let fu = (abs(F.dx.x) + abs(F.dy.x)) * 2.0;
  let near = saturate(1.5 - fu * 2.5);
  let dA = (-along * 0.3 + H.x * 0.3 + iv * 0.25 + J.x * 0.12) * (1.0 - dead);
  let hv = vec3f(0.30, -0.03, -0.25) * (H.y * 0.8 + (along * 0.6 + ax * 0.2 - 0.1) * 0.6 + K3.w * 4.0) * (1.0 - dead);
  let face = select(vec3f(0.98, 0.95, 1.30), vec3f(1.12, 1.08, 1.50) * K2.z, under);
  var alb = si.col.rgb * mix(face, vec3f(1.0), dead) * tc * exp2(vec3f(-1.156, -1.071, -1.059) * dA + hv);
  let rw = 0.07 - 0.04 * q.y;
  let rib = (1.0 - smoothstep(rw * 0.5, rw + fu, ax)) * near * (1.0 - grouped) * (1.0 - dead);
  alb = mix(alb, mix(alb * 1.6, vec3f(luma(alb)) * vec3f(1.9, 2.0, 1.4), 0.35), rib * 0.5);
  alb = max(mix(vec3f(luma(alb)), alb, K2.w), vec3f(0.0)) * K0.x;
  let tk = (0.5 - th) * 2.2 + along * 0.7 + H.z * 0.6 + J.y * 0.25;
  var T = si.col.rgb * mix(vec3f(0.98, 0.80, 0.70), vec3f(0.95, 0.78, 0.70), areca) * tr * exp2(vec3f(1.2, 1.0, 1.2) * clamp(tk, -2.0, 0.9) + hv * 0.8) * K0.y;
  T = max(mix(vec3f(luma(T)), T, K2.w), vec3f(0.0));
  T = mix(T, si.col.rgb * vec3f(0.9, 0.7, 0.4) * tc * K0.y, dead);
  let straw = mix(vec3f(0.10, 0.072, 0.042), vec3f(0.16, 0.125, 0.08), saturate(th - 0.4) * 1.5 + rnd * 0.3);
  let live = 1.0 - dry;
  alb = mix(alb, mix(straw, alb, dead), dry);
  T = mix(T, mix(vec3f(0.04, 0.025, 0.012), si.col.rgb * vec3f(0.32, 0.26, 0.18) * tc, dead), dry);
  let hs = clamp(x / max(0.12, fu), -1.0, 1.0);
  let crease = (0.38 + 0.3 * (J.z + 0.5)) * mix(1.15, 0.7, q.y) * (1.0 - grouped) * mix(0.3, 1.0, saturate(1.3 - fu * 4.0));
  let wv = sin(q.y * (7.0 + 5.0 * (J.w + 0.5)) + J.x * 30.0 + hs * 1.3);
  g += vec2f(-(hs * 0.75 + x * 0.35) * crease + J.w * 0.25, -along * 0.3 + x * J.y * 0.5 + wv * 0.07) * K1.z;
  if (under) { g = -g * 0.8; }
  s.n = botBump(F, si.n, g * (1.0 - 0.5 * dry * (1.0 - dead)));
  s.albedo = min(alb, vec3f(0.8));
  s.transmission = T;
  s.ao = 1.0;
  let far = saturate(F.fp * 60.0);
  let seg = saturate(1.0 - abs(q.y - (0.3 + 0.4 * (J.y + 0.5))) * 2.6);
  let wx = saturate(wax * 0.9 + seg * 0.5 - 0.2 - ax * ax * 0.2 + wv * 0.12);
  let gloss = smoothstep(0.35, 0.75, (J.x + 0.5) * 0.7 + (H.w + 0.5) * 0.4) * select(1.0, 0.35, under) * live;
  var s2 = mix(mix(0.13, 0.15, areca), 0.045 + 0.02 * (J.z + 0.5), gloss * (0.4 + 0.6 * wx)) * K1.y * (1.0 + age * 0.3) + 0.05 * far;
  s2 = mix(s2, max(s2, 0.1) * 1.2, select(0.0, 1.0, under)); s2 = mix(s2, 0.35, dry);
  let cut = mix(0.55, 0.8, wx) * select(1.0, 0.85, under) * (1.0 - 0.7 * dry);
  let occ = clamp(gain * 0.5, -0.6, 0.3);
  let sky = 0.4 * gloss * wx / (1.0 + F.fp * 60.0);
  s = botLeaf(s, s2, cut, sky, K0.z + clamp(tk, -1.5, 0.8) * 0.4 + (tr - 1.0) * 0.2, occ);
  s.model.z *= 0.8;
  s.aux.w = 0.5;
  folSpec = vec4f(K0.w * (0.6 + 1.3 * gloss * (0.3 + 1.2 * wx)) * (1.0 - 0.5 * rib), 0.55 * gloss * live * (1.0 - far), 0.0, 0.0);
  let form = K3.z * (clamp(s.n.y, -1.0, 1.0) - 0.1) + (0.25 - ax * ax) * 0.0 * near;
  palmG = vec4f(gain - log(1.0 + occ) + form, K1.x * mix(0.7, 1.2, wx), gain, 0.0);
  return s;
}`;

export const SHADE = /* wgsl */ `
fn xShade(si: SurfaceIn, s0: Surface) -> vec3f {
  let K1 = botK(1); let K2 = botK(2); let K3 = botK(3);
  if (K3.x > 0.5) { gInd = vec3f(0.0); gAlb = vec4f(0.0); return vec3f(4.0, 0.0, 4.0) / max(F.misc.x, 1e-3); }
  var s = s0;
  let b = bsdfPrep(si, s);
  let sl = lightSun(b, si, s);
  var col = vec3f(0.0);
  if (sl.shadow > 0.0) { col = bsdfDirect(b, si, s, F.sunDir.xyz, sl.col); }
  let li = lightAmbient(b, si, s);
  let am = bsdfAmbient(b, si, s, li);
  let k = exp(palmG.x) * K1.w;
  let ind = am.ind * k; let sp = am.sp * k * palmG.y;
  gInd = ind + sp * mix(0.3, 1.0, b.rough);
  gAlb = vec4f(min(am.alb.rgb * exp(palmG.z * 0.5), vec3f(1.0)), am.alb.a);
  return col * exp(clamp(palmG.z, -2.4, 0.6) * K2.y) * K3.y + ind + sp;
}`;
