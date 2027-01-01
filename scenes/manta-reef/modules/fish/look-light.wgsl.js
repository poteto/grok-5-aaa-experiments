import { lookConsts, CAL } from './look-config.js';
import { FISH_WATER_WGSL } from '../water/fishwater.js';

export const FISH_LIGHT_WGSL = `
//
//
struct FishLight { back: vec4f, sun: vec4f, up: vec4f, dn: vec4f, gain: vec4f, veil: vec4f };
fn lkApply(c: vec3f, gain: vec4f, veil: vec4f, back: vec3f) -> vec3f {
  //
  let warmG = veil.x * clamp((c.r - c.b) / max(c.r, 1e-4), 0.0, 1.0);
  var o = max(c * mix(gain.xyz, max(gain.xyz, vec3f(1.0)), 0.7 * warmG), vec3f(0.0));
  if (veil.z < 0.0) {
    //
    let lr0 = max(dot(o, FISH_LW), 1e-5);
    o *= exp2(min(-veil.z * max(log2(veil.w / lr0), 0.0), 2.5));
    return mix(o, back, veil.y);
  }
  let l = max(dot(o, FISH_LW), 0.75 * max(o.r, max(o.g, o.b)));
  let ex = max(l - veil.w, 0.0);
  o *= (min(l, veil.w) + ex / (1.0 + ex / max(0.6 * veil.w, 1e-4))) / max(l, 1e-6);
  var res = mix(o, back, veil.y);
  if (veil.z > 0.0) {
    //
    let lr = dot(res, FISH_LW);
    let wq = clamp(back / max(dot(back, FISH_LW), 1e-4), vec3f(0.5), vec3f(1.8));
    res = mix(res, lr * wq / dot(wq, FISH_LW), veil.z);
  }
  return res;
}
`;

export const LIGHT_PASS_WGSL =
  lookConsts() +
  FISH_WATER_WGSL +
  `
@group(2) @binding(0) var<storage, read> fishInst: array<vec4f>;
@group(2) @binding(1) var<storage, read> fishList: array<u32>;
@group(2) @binding(2) var<storage, read_write> fishOut: array<FishLight>;
//
const LK_CAL = array<vec2f, 12>(${CAL.map(([a, b]) => `vec2f(${a.toFixed(3)}, ${b.toFixed(3)})`).join(', ')});
//
fn near8(own: f32) -> f32 { return log2(0.2 + 0.8 * max(own, 0.0)); }
fn lkFlat(v: vec3f) -> vec3f { return normalize(vec3f(v.x, 0.0, v.z) + vec3f(1e-5, 0.0, 0.0)); }

@compute @workgroup_size(64) fn csLight(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= arrayLength(&fishOut)) { return; }
  let idx = fishList[g.x];
  if (idx >= arrayLength(&fishOut)) { return; }
  let b = idx * 7u;
  let ps = fishInst[b]; let fr = fishInst[b + 1u]; let an = fishInst[b + 2u]; let an2 = fishInst[b + 3u];
  let mi = fishInst[b + 4u]; let la = fishInst[b + 5u]; let lb4 = fishInst[b + 6u];
  let p = ps.xyz; let len = ps.w;
  let lc = lightCtx(p);
  let L = frame.sunDir.xyz;
  var sh = vec3f(1.0, 1.0, 0.0);
  let f = fr.xyz * (0.3 * len);
  let o = p + L * (0.01 + 0.2 * len);
  let s0 = sunShadow(o + f, L); let s1 = sunShadow(o - f, L);
  if (mi.z < 40.0 || (mi.x < 7.5 && mi.z < 240.0)) { sh = vec3f(s0, s1, 1.0); }
  let vis = 0.5 * (s0 + s1);
  let FW = wFishAt(p);
  let FK = wFishK(); let FK2 = wFishK2();
  let back = FW.xyz;
  let lb = max(dot(back, FISH_LW), 1e-4);
  let sp = u32(mi.x);
  let forager = an2.z > 3.5;
  if (sp >= 8u && !forager) {
    //
    //
    let RK = wFishK3();
    var calR = LK_CAL; let CR = calR[min(sp, 11u)];
    let irrR = mix(lc.dn, lc.up, 0.5) + lc.sun * 0.12;
    let nomR = max(dot(irrR / PI * CR.x * mix(0.6, 1.0, vis), FISH_LW), 1e-4);
    let cR = near8(nomR / (1.19 * lb));
    let wantR = max(cR, RK.x);
    let stR = clamp(log2(max((exp2(wantR) - 0.2) / 0.8, 0.05) / max(nomR / (1.19 * lb), 1e-3)), 0.0, RK.y);
    let gR = exp2(stR);
    fishOut[idx] = FishLight(vec4f(back, sh.x), vec4f(lc.sun, sh.y), vec4f(lc.up, sh.z), vec4f(lc.dn, vis), vec4f(vec3f(gR), 0.0), vec4f(0.0, 0.0, -max(RK.z, 1e-3), nomR * gR));
    return;
  }
  if (sp >= 8u || forager) {
    fishOut[idx] = FishLight(vec4f(back, sh.x), vec4f(lc.sun, sh.y), vec4f(lc.up, sh.z), vec4f(lc.dn, vis), vec4f(1.0, 1.0, 1.0, 0.0), vec4f(0.0, 0.0, 0.0, 1e3));
    return;
  }
  let cruise = sp == 0u || sp == 4u;
  let jack = sp == 4u;
  let small = sp != 0u && sp != 4u && sp != 7u;
  var dv = p - frame.camPos.xyz; let r = max(length(dv), 1e-3); dv /= r;

  let Z = normalize(fr.xyz);
  let X = normalize(cross(vec3f(0.0, 1.0, 0.0), Z) + vec3f(1e-5, 0.0, 0.0));
  let Y = cross(Z, X);
  let Xr = X * cos(fr.w) + Y * sin(fr.w);
  //
  let side = dot(Xr, -dv);
  let sgn = clamp(side * 4.0, -1.0, 1.0);
  let Nf = Xr * sgn;
  let az = lkFlat(L);
  let toward = dot(lkFlat(dv), az);   //
  //
  let facing = dot(Nf, az) + toward * 0.85;
  //
  let climb = clamp(Nf.y * 5.0, -1.2, 1.6);
  //
  let Q = p * 2.2;
  let field = 0.6 * sin(Q.x * 1.3 + 1.1 * sin(Q.z * 0.9)) + 0.6 * sin(Q.z * 1.6 + Q.y * 1.9 + 0.7 * sin(Q.x * 0.8));
  let own = lb4.x + lb4.y - 1.0;
  //
  let att = clamp(1.1 * facing + 0.7 * (climb - select(0.0, 0.3, jack)), -0.6, 0.6);
  let drive = tanh(att + select(0.0, 0.1, sp == 0u) + LK_field * field + LK_own * own + 0.12 * sin(an.x) + 0.25 * (abs(side) - 0.7));

  let near = 1.0 - smoothstep(3.0, 7.0, r);
  let haze = smoothstep(LK_hazeStart, LK_hazeEnd, r);
  let bl = smoothstep(LK_backFrom, LK_backTo, dv.y + 0.04 * toward) * mix(0.5, 1.0, la.z);

  var cal = LK_CAL; let C = cal[min(sp, 11u)];
  let irr = mix(lc.dn, lc.up, 0.5) + lc.sun * 0.12;
  var nom = irr / PI * C.x * mix(0.6, 1.0, vis) + back * C.y * mix(0.75, 1.0, vis);
  nom = max(nom, vec3f(1e-4));
  let own0 = dot(nom, FISH_LW) / (1.19 * lb);
  let c0 = near8(own0);

  //
  let depth = clamp((p.y + 8.5) * 0.06, -0.1, 0.1) * LK_k;
  let snap = sp == 7u;
  var d = LK_spread * select(0.7, 1.0, cruise) * drive * select(1.0, 1.0 - 0.5 * LK_tame, snap) + depth;
  d += select(select(LK_pigBase, LK_jackBase, jack), LK_base, sp == 0u);
  //
  //
  let vr = an2.z - 2.0 * floor((an2.z + 0.5) / 2.0);
  let closeF = select(0.0, LK_tame * (1.0 - smoothstep(3.0, 8.0, r)) * smoothstep(0.7, 0.8, vr), sp == 0u);
  let flash = select(0.0, smoothstep(0.7, 1.25, climb - select(0.0, 0.35, jack) + 0.6 * field + 0.6 * facing + 0.3 * own) * vis, cruise) * (1.0 - 0.7 * closeF);
  if (cruise) {
    //
    let sil = c0 + d + clamp(-LK_backlit + select(0.35, 0.2, jack) * drive - c0 - d, -3.0, 0.0);
    d = mix(d, sil - c0, bl * LK_backMix * select(0.75, LK_jackBack, jack) * mix(1.0, 0.7, near));
    d += LK_flash * flash * (1.0 - 0.4 * bl);
  } else if (small) { d -= LK_warmFar * smoothstep(3.0, 10.0, r); }
  var veil = (LK_haze0 + LK_haze * haze) * select(select(select(1.0, 0.6, sp == 0u), 0.7, sp == 7u), 0.5, small);
  var fade = 0.0;
  var ceilK = 1.0;
  let farC = smoothstep(4.0, 16.0, r);
  if (snap) {
    //
    let below = smoothstep(0.05, 0.5, dv.y);
    let closeS = 1.0 - smoothstep(3.5, 8.5, r);
    let excess = clamp(c0 + d - 0.3, 0.0, 1.0);
    d -= LK_tame * (0.18 + closeS * (0.1 + 0.2 * below + 0.3 * excess));
    let farS = smoothstep(10.0, 22.0, r);
    veil += LK_tame * 0.1 * farS;
    fade = LK_tame * (0.03 * closeS + 0.18 * farS);
    ceilK = 1.0 - LK_tame * (0.25 + 0.15 * closeS);
  } else if (small) {
    fade = LK_fade * 0.35 * farC;
    veil += LK_fade * 0.05 * farC;
  } else if (sp == 0u) {
    d -= (0.2 + 0.4 * clamp(c0 + d - 0.3, 0.0, 1.0)) * closeF;
    fade = 0.12 * closeF + LK_fade * 0.15 * smoothstep(12.0, 22.0, r);
    ceilK = 1.0 - 0.45 * closeF;
  }
  //
  let added = cruise && la.x > 0.5;
  let sink = select(0.0, smoothstep(8.0, 22.0, r), added);
  if (added) {
    d += la.y * (1.0 - 0.6 * sink);
    d -= 0.08 + 0.5 * max(c0 + d - 0.3, 0.0) + 0.3 * min(c0 + d + 0.9, 0.0);
    veil = min(veil + 0.05 + 0.45 * sink, 0.7);
    fade = max(fade, 0.1 + 0.6 * sink);
    ceilK *= 0.7 - 0.25 * sink;
  }
  //
  //
  let fleck = 1.0 - smoothstep(8.0, 20.0, mi.z);
  if (small) {
    d -= 0.5 * max(c0 + d - 0.6, 0.0);
    ceilK *= 0.9;
    veil = min(veil + 0.12 * smoothstep(10.0, 22.0, r) + 0.45 * fleck, 0.8);
  } else if (cruise && !added) {
    d -= 0.7 * max(c0 + d - 0.2, 0.0);
    d -= 0.150 * smoothstep(6.0, 14.0, r) * (1.0 - 0.6 * bl);
    //
    let tone_ = fract(an2.w * 13.37) - 0.5;
    d += 0.5 * tone_;
    ceilK *= 0.75 * (1.0 + 0.4 * tone_);
    veil = min(veil + 0.2 * smoothstep(14.0, 30.0, r) + 0.4 * fleck, 0.85);
  } else if (snap) {
    d -= 0.4 * max(c0 + d - 0.7, 0.0);
    veil = min(veil + 0.15 * smoothstep(14.0, 28.0, r) + 0.4 * fleck, 0.8);
  }
  //
  let cc = c0 + d;
  let lean = tanh((cc + mix(0.2, -0.25, bl)) * 6.0);
  let m = LK_keep * select(select(0.6, 0.8, small), 1.0, cruise);
  let apart = lean * sqrt(cc * cc + m * m) ;
  let held = mix(apart, cc, smoothstep(m, 2.5 * m + 1e-3, abs(cc)));
  d += clamp(held - cc, -0.35, 0.4) * smoothstep(4.0, 10.0, r) * (1.0 - sink) * (1.0 - fleck);
  //
  d += clamp((c0 + d) * veil * 0.6, -0.2, 0.2) * (1.0 - sink);
  //
  //
  let mid2 = smoothstep(6.0, 12.0, r);
  veil *= mix(1.0, FK2.x, mid2);
  var cc2 = c0 + d;
  let ap = FK.z * mid2;
  let lean2 = tanh((cc2 + mix(0.15, -0.3, bl)) * 5.0);
  cc2 = mix(lean2 * sqrt(cc2 * cc2 + ap * ap), cc2, smoothstep(ap, 2.5 * ap + 1e-3, abs(cc2)));
  let stops = clamp(log2(max((exp2(cc2) - 0.2) / 0.8, 0.05) / max(own0, 1e-3)), -mix(3.0, FK2.z, mid2), mix(1.2, FK2.z, mid2));
  //
  let wq = clamp(back / lb, vec3f(0.4), vec3f(2.0));
  let hk = LK_hue * (0.3 + 0.7 * haze) * select(select(0.6, 0.3, sp == 7u), select(0.6, 0.0, sp == 0u), cruise);
  var gain = mix(vec3f(1.0), wq / max(dot(wq, FISH_LW), 1e-3), hk) * exp2(stops);
  if (added) {
    //
    let tn = (la.x - 1.5) * 2.0 * (1.0 - sink);
    gain *= vec3f(1.0 + 0.16 * tn, 1.0 + 0.03 * tn, 1.0 - 0.12 * tn);
  }
  //
  let nomL = dot(nom, FISH_LW) * exp2(stops);
  //
  let ceil = select(max(nomL, 0.5 * lb), max(min(nomL, 1.4 * lb), 0.5 * lb), cruise) * select(LK_ceil * 1.5, LK_ceil, cruise) * (1.0 + 0.3 * flash) * ceilK;
  fishOut[idx] = FishLight(vec4f(back, sh.x), vec4f(lc.sun, sh.y), vec4f(lc.up, sh.z), vec4f(lc.dn, vis), vec4f(gain, flash * (1.0 - 0.7 * sink) * (1.0 - fleck) * 0.500), vec4f(select(0.0, LK_k, sp == 0u) * (1.0 - sink), veil, fade, ceil));
}
`;
