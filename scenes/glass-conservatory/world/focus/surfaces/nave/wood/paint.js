import { DOOR } from '../../../../gen/arch-wing-plan.js';
import { insert, lib, f } from './common.js';

const Z = DOOR.face - 0.32;

export function paint(m, T, K) {
  const A = T.naveWoodDoorA,
    B = T.naveWoodDoorB,
    G = T.naveWoodGrain,
    FL = T.naveWoodFlake,
    BA = T.naveWoodBarrow;
  const help =
    lib(K) +
    /* wgsl */ `
var<private> srfNaveWoodMoss: f32;
fn srfNaveWoodDoor(q: vec2f, l: i32, lod: f32) -> vec4f { return srfLod(clamp(q, vec2f(0.002), vec2f(0.998)), l, lod); }
`;
  const body = /* wgsl */ `
srfNaveWoodMoss = 1.0;
let nf = bsFrame(si);
let base = select(si.col.rgb, vec3f(0.55, 0.5, 0.4), min(si.col.r, min(si.col.g, si.col.b)) > 0.99);
let more = srfNaveWoodD(6);
let rel = saturate(srfNaveWoodS(5));
let p = vec2f(wp.x - ${f(DOOR.cx)}, wp.y);
let onDoor = wp.z < ${f(Z + 0.3)};
let bw = srfNaveWoodBarrow(wp);
let kD = srfNaveWoodS(0); let kB = srfNaveWoodS(3);
let sd = hash22(vec2f(rnd * 71.3, 3.1));
let gq = (nf.uv + sd * 2.0) * srfNaveWoodGS;
if (nf.fp > 0.0 && onDoor && kD > 0.0) {
  let k1 = saturate(kD); let amt = more * 0.08 + (kD - k1) * 0.1;
  let far = smoothstep(0.004, 0.016, nf.fp);
  let gm = srfNaveWoodG(gq, ${G + 1}, nf.dx * srfNaveWoodGS, nf.dy * srfNaveWoodGS);
  let gh = srfNaveWoodG(gq, ${G}, nf.dx * srfNaveWoodGS, nf.dy * srfNaveWoodGS);
  var c = base * (1.0 + (gm.r - 0.5) * 0.18);
  var depth = 0.0; var grime = 0.0; var damp = 0.0; var rub = 0.0; var craze = 0.0; var g3 = vec3f(0.0);
  if (p.y < 2.2 && abs(p.x) < 1.27) {
    let t = vec2f((p.x + 1.28) / 2.56, (2.24 - p.y) / 2.24);
    let lod = log2(max(nf.fp * 420.0, 1.0));
    let a = srfNaveWoodDoor(t, ${A + 1}, lod); let ha = srfNaveWoodDoor(t, ${A}, lod);
    let b = srfNaveWoodDoor(t, ${B + 1}, lod); let hb = srfNaveWoodDoor(t, ${B}, lod);
    rub = b.r; grime = a.g; damp = a.b; craze = b.g;
    depth = a.r + (amt + (gm.r - 0.5) * 0.12 * (1.0 - far)) * smoothstep(0.05, 0.25, a.r);
    let ch = b.b - 0.5;
    c = mix(c, vec3f(luma(c)) * 1.05, saturate(ch * 2.0)) * (1.0 + ch * 0.5);
    let sl = (ha.xy - 0.5) * 2.0 * 0.5 + (hb.xy - 0.5) * 2.0 * 0.6;
    g3 = vec3f(sl.x, -sl.y, 0.0);
  } else {
    let low = 1.0 - smoothstep(0.0, 0.6, p.y - ${f(DOOR.spring)});
    let fq = (nf.uv + sd) / vec2f(0.5, 0.8);
    let fl = srfAt(fq, ${FL + 1}, nf.dx / vec2f(0.5, 0.8), nf.dy / vec2f(0.5, 0.8));
    let e = 0.04 + low * 0.14 + amt;
    depth = srfNaveWoodCov(fl.r, e, 0.02 + nf.fp * 8.0) * 0.6 + srfNaveWoodCov(fl.r, e * 0.5, 0.02 + nf.fp * 8.0) * 0.35;
    grime = saturate(0.15 + 0.4 * low + 0.3 * saturate(si.n.y) + 0.5 * saturate(gVary.w));
    craze = fl.b * 0.5;
  }
  let w = 0.012 + rub * 0.02 + nf.fp * 4.0;
  let u1 = smoothstep(0.3 - w, 0.3 + w, depth); let u2 = smoothstep(0.55 - w, 0.55 + w, depth);
  let u3 = smoothstep(0.8 - w, 0.8 + w, depth);
  let cr = smoothstep(0.4, 0.95, craze) * (1.0 - u1);
  c *= 1.0 - 0.18 * cr - 0.02 * craze;
  let gt = 1.0 + (gm.r - 0.5) * 1.3;
  let under = vec3f(0.17, 0.21, 0.195) * (0.9 + 0.2 * gm.g);
  let primer = vec3f(0.33, 0.205, 0.135) * (0.85 + 0.15 * gt);
  var wood = mix(vec3f(0.21, 0.185, 0.155), vec3f(0.33, 0.215, 0.115), saturate(gm.g * 0.5 + rub * 0.9)) * gt * mix(0.8, 1.0, smoothstep(0.05, 0.6, p.y));
  wood *= 1.0 - 0.5 * gm.b;
  let shade = clamp(luma(base) / 0.40 * (1.0 + 0.4 * (1.0 - smoothstep(0.05, 0.75, p.y))), 0.7, 1.2);
  let lift = 1.0 + 0.12 * (1.0 - smoothstep(0.0, 0.7, p.y));
  var o = c * vec3f(1.18, 1.18, 1.2) * lift;
  o = mix(o, under * shade, u1); o = mix(o, primer * shade, u2); o = mix(o, wood * mix(1.0, shade, 0.5), u3);
  let gk = saturate(grime * (1.0 + more * 0.4));
  o *= 1.0 - gk * vec3f(0.34, 0.37, 0.43) * (1.0 - 0.4 * u1) * (1.0 - 0.5 * saturate(damp));
  let dk = saturate(damp * (1.0 + more * 0.4));
  o *= 1.0 - dk * vec3f(0.36, 0.38, 0.44);
  o = mix(o, vec3f(0.09, 0.09, 0.06) * gt, smoothstep(0.4, 0.8, dk + (gm.g - 0.5) * 0.4) * (1.0 - smoothstep(0.1, 0.3, p.y)) * 0.2);
  srfNaveWoodMoss = mix(1.0, dk * 0.5, k1);
  alb = mix(alb, o, k1);
  let r0 = mix(0.52 + gk * 0.25 + cr * 0.2 - rub * 0.12, 0.85 - rub * 0.3, u3);
  rough = mix(rough, r0, k1); por = mix(por, mix(0.1, 0.7, u3), k1);
  let wg = (gh.xy - 0.5) * 2.0 * (0.12 + 0.8 * u3) * (1.0 - rub * 0.5);
  let nn = srfNaveWoodTilt(si.n, si.n, (g3 + nf.T * wg.x + nf.B * wg.y) * rel * (1.0 - 0.5 * far));
  n = norm_safe(mix(n, nn, k1));
  ao = mix(ao, 1.0 - 0.1 * gk - 0.08 * cr, k1);
  s.model = vec4f(s.model.xy, mix(s.model.z, u3, k1), s.model.w);
} else if (nf.fp > 0.0 && !onDoor && kB > 0.0) {
  let k1 = saturate(kB); let amt = more * 0.1 + (kB - k1) * 0.12;
  let far = smoothstep(0.004, 0.016, nf.fp);
  let fs = vec2f(0.6, 1.1);
  let fq = (nf.uv + sd * 3.0) / fs;
  let fl = srfAt(fq, ${FL + 1}, nf.dx / fs, nf.dy / fs);
  let gm = srfNaveWoodG(gq, ${G + 1}, nf.dx * srfNaveWoodGS, nf.dy * srfNaveWoodGS);
  let gh = srfNaveWoodG(gq, ${G}, nf.dx * srfNaveWoodGS, nf.dy * srfNaveWoodGS);
  let zone = srfNaveWoodN(vec2f(bw.x * 0.9 + bw.z * 0.7, bw.y * 1.3) + sd);
  let bc = floor((-gVary.xz - 7.0) / 4.0); let bf = saturate(-gVary.xz - 8.0 - bc * 4.0);
  let tagged = gVary.x < -4.0; let kind = select(4, i32(bc.y), tagged); let panel = bc.x;
  let w = 0.02 + nf.fp * 8.0;
  var depth = 0.0; var mud = 0.0; var tone = sd.y; var abr = 0.0; var bump = vec2f(0.0); var seam = 0.0;
  let edge = select(saturate(gVary.y), gVary.w, tagged);
  if (kind <= 2) {
    let col = select(0.0, 1.0, kind == 1);
    let t = vec2f((col + clamp(bf.x, 0.01, 0.99)) * 0.5, (panel + clamp(1.0 - bf.y, 0.01, 0.99)) * 0.25);
    let lod = min(log2(max(nf.fp * 600.0, 1.0)), 4.0);
    let a = srfLod(t, ${BA + 1}, lod); let h = srfLod(t, ${BA}, lod);
    depth = a.r + (amt + (gm.r - 0.5) * 0.15) * step(a.r, 0.99) + edge * 0.12 * step(0.15, a.r);
    let sw = 0.07 + nf.fp * 6.0;
    let seamk = max((1.0 - smoothstep(0.0, sw, gVary.y)) * step(0.1, bf.y), (1.0 - smoothstep(0.0, sw, 1.0 - gVary.y)) * step(bf.y, 0.9)) * 0.7;
    mud = a.g; tone = a.b; bump = (h.xy - 0.5) * 2.0;
    if (kind == 2) { if (gVary.y > 0.5) { depth = max(depth, 0.8); } else { seam = 0.7; } } else { seam = seamk; }
  } else {
    let wheel = length(bw.xy - vec2f(0.62, 0.23));
    var peel = 0.1 + wear * 0.2;
    if (srfNaveWoodInBarrow(bw)) {
      let grip = smoothstep(-0.5, -0.8, bw.x);
      let nose = smoothstep(0.35, 0.7, bw.x) * select(1.0, 0.0, kind == 5);
      if (kind == 3) {
        peel = 0.08 + 0.35 * fract(panel * 0.618 + 0.3) + edge * 0.15; abr = smoothstep(0.7, 1.0, bf.x) * 0.5;
        mud = (1.0 - smoothstep(0.0, 0.5, bf.x)) * 0.7; tone = fract(panel * 0.37);
      }
      else if (kind == 5) {
        peel = 0.18 + zone.z * 0.8; abr = 0.2 * smoothstep(0.15, 0.22, wheel);
        mud = smoothstep(0.08, 0.22, wheel) * 0.8;
      }
      else {
        peel = 0.08 + 0.25 * sd.x * sd.x + nose * 0.25 + edge * 0.1 + zone.z * 0.7;
        abr = grip + 0.25 * saturate(si.n.y) * smoothstep(-0.3, -0.55, bw.x);
        mud = (1.0 - smoothstep(0.05, 0.4, bw.y)) * 0.9 + nose * 0.5;
      }
    }
    let pc = clamp(peel + amt, 0.0, 0.9); let ac = clamp(abr, 0.0, 0.97);
    let ao_ = mix(fl.g, fl.r, 0.5);
    depth = max(max(pc - fl.r, ac - ao_) * 5.0 + 0.68, 0.0) * step(0.02, max(pc, ac));
    depth = select(depth, 0.0, max(pc - fl.r, (ac - ao_) - (1.0 - step(0.02, ac))) < -0.08);
    mud = srfNaveWoodCov(mix(fl.g, fl.r, 0.5), saturate(mud) * 0.9, 0.2);
  }
  let u1 = smoothstep(0.4 - w, 0.4 + w, depth); let u2 = smoothstep(0.75 - w, 0.75 + w, depth);
  let gt = 1.0 + (gm.r - 0.5) * 1.0;
  var film = mix(vec3f(0.035, 0.066, 0.055), vec3f(0.12, 0.155, 0.135), tone) * (1.0 + (gm.r - 0.5) * 0.4);
  film *= 1.0 - 0.35 * fl.b * smoothstep(0.1, 0.4, depth) * (1.0 - far);
  let under = vec3f(0.21, 0.195, 0.16) * gt;
  let wood = mix(vec3f(0.17, 0.16, 0.145), vec3f(0.22, 0.15, 0.09), saturate(gm.g * 0.7 + abr * 0.6 - 0.1)) * gt * (0.75 + 0.55 * tone) * (1.0 - 0.5 * gm.b);
  var o = mix(mix(film, under, u1), wood, u2);
  let mk2 = saturate(mud * 1.3 - 0.15 + (fl.g - 0.5) * 0.5 * step(0.02, mud));
  o = mix(o, vec3f(0.07, 0.055, 0.042) * (0.8 + 0.4 * gm.g), mk2 * 0.85);
  o *= 1.0 - 0.6 * seam;
  alb = mix(alb, o, k1);
  rough = mix(rough, mix(mix(0.55, 0.85, u2) - abr * 0.2, 0.92, mk2), k1); por = mix(por, mix(0.15, 0.7, u2), k1);
  let wg = (gh.xy - 0.5) * 2.0 * (0.2 + 1.0 * u2);
  let g3 = nf.T * (wg.x - bump.y * 0.4) + nf.B * (wg.y + bump.x * 0.4);
  n = norm_safe(mix(n, srfNaveWoodTilt(si.n, si.n, g3 * rel), k1));
  ao = mix(ao, clamp(1.0 + (gh.w - 0.52) * 0.8 * (0.3 + u2), 0.6, 1.0), k1);
  s.model = vec4f(gh.z, gh.w, u2, 0.0);
}`;
  return insert(m, body, help, '', 'srfNaveWoodMoss');
}
