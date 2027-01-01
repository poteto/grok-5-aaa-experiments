//
//

import { airTrim } from '../eng/airfix.js';
import { giDesign } from '../gi/design.js';
import { openCode } from '../eng/open-warp.js';
import { MORE, MORE_F, MF, MG, moreDecl, MORE_FOG, MORE_FIN, fit } from './open-light-more.js';

export const K = {
  on: 1,
  shade: 0.9,
  floor: 0.32,
  cover: 0.9,
  bounce: 1.6,
  bwarm: 1.0,
  rock: 0.8,
  rockHi: 0.7,
  forest: 0.35,
  larch: 0.25,
  mist: 0.6,
  sky: 0.7,
  air: 0.8,
  sun: 1.2,
  dbg: 0,
  pool: 1.0,
  //
  leHi: 0.5,
  leLo: 0.4,
  leMid: 0.0,
  clar: 0.15,
  con: 0.25,
  sat: 1.16,
  split: 1.2,
  dens: 0.6,
  ev: 1.25,
  vig: 0.45,
  bloom: 0.12,
  toe: 0.015,
  green: 0.6,
  amber: 0.6,
  blue: 0.5,
  shld: 0.45,
  falls: 0.6,
  fshade: 0.45,
  gwarm: 1.0,
  shape: 0.5,
  form: 0.6,
  side: 0.7,
  foot: 0.5,
  glowc: 0.5,
  gm: 0,
  tilt: 0,
  skyG: 0,
  farG: 0,
  ...MORE,
  ...MORE_F,
};

//
export const S = [
  //
  [-160, -5, 45, 1.0, 50, 26, -25, 40],
  [-290, -5, -75, 1.0, 70, 55, 20, 60],
  [-240, 15, -175, 1.0, 45, 50, 30, 80],
  [-560, 25, -230, 1.0, 110, 90, 0, 120],
  [-1000, 170, -620, 1.0, 200, 160, 0, 200],
  [-980, 100, -80, 0.8, 150, 110, 0, 200],
  [-420, 70, -380, 0.8, 70, 70, 0, 120],
  //
  [-50, -30, 30, 1.0, 55, 45, 0, 55],
  [75, -45, -5, 1.0, 60, 50, 0, 50],
  [175, 0, -75, 0.9, 45, 50, 0, 50],
  [240, -30, 10, 0.7, 40, 40, 0, 60],
  [100, -50, -500, 0.9, 220, 100, -10, 200],
  [450, 100, -1100, 1.0, 200, 220, 0, 200],
  [-300, 20, -650, 0.9, 160, 120, 0, 200],
  [100, 150, -2600, 1.0, 500, 400, 0, 400],
  [-700, 150, -1300, 0.8, 250, 200, 0, 300],
];
const NS = 16;
//
export const SHOTS = [
  [0, 1, 1, 1, 0.45, 0.5, 0.8, 0],
  [4.5, 0.85, 1, 0.6, 0.5, 0.5, 0.8, 0],
  [7.5, 1, 1, 1, 0.45, 0.6, 0.8, 0],
  [12.5, 1, 1, 1, 0.5, 0.55, 0.8, 0],
  [16, 1, 1, 0.9, 0.55, 0.5, 0.7, 0],
  [18.5, 1.02, 1, 0.85, 0.5, 0.45, 0.6, 0],
  [22.3, 0.9, 1, 0.7, 0.5, 0.6, 0.8, 0],
  [24.7, 1.02, 1, 0.85, 0.5, 0.45, 0.6, 0],
  [26.8, 1.02, 1, 0.85, 0.5, 0.5, 0.6, 0],
];
const G0 = {
  gm: 1,
  tilt: 0.35,
  skyG: 1,
  farG: 1,
  rock: 0.4,
  rockHi: 0.35,
  floor: 0.36,
  cover: 0.85,
  sun: 1.18,
  clar: 0.22,
  leHi: 0.45,
  bwarm: 0.8,
  amber: 0.35,
  split: 1.0,
  form: 0.8,
};
const G = {
  ...G0,
  rock: 0.6,
  rockHi: 0.55,
  clar: 0.12,
  sun: 1.12,
  form: 0.6,
  leLo: 0.65,
  shape: 0.38,
  floor: 0.42,
  farG: 0.35,
  air: 0.35,
  mist: 0.35,
  sat: 1.08,
};
//
export const KO = {
  16: { ...G0, tilt: 0.45, sun: 1.3, skyG: 0.5, farG: 0.6 },
  18.5: { ...G, farG: 0.55, air: 0.45, mist: 0.4, gwarm: 1.4, falls: 0.6, fshade: 0.42 },
  22.3: { skyG: 0.5, farG: 0.5 },
  24.7: { ...G, falls: 0.52, fshade: 0.38 },
  26.8: { ...G, falls: 0.48, fshade: 0.34 },
};
const GP = {
  7: [-62, -35, 40, 1.0, 75, 70, 0, 48],
  8: [85, -62, 5, 1.0, 60, 60, 0, 32],
  9: [180, 45, -125, 1.0, 70, 70, 0, 90],
  10: [160, -30, -10, 0.9, 35, 50, 0, 40],
};
//
export const OVR = {
  12.5: { 7: [-40, -20, 0, 1.0, 40, 20, 0, 40], 0: [-150, -5, 40, 0.6, 40, 22, -25, 30] },
  16: { 7: [-60, -11, 30, 1.0, 45, 40, 0, 10], 8: [-50, -2, 12, 1.0, 50, 22, 0, 8] },
  18.5: GP,
  24.7: GP,
  26.8: GP,
};
fit(K, SHOTS, KO, OVR, NS);
giDesign(K, S, SHOTS, KO, OVR, NS);

const FK = [
  'on',
  'shade',
  'floor',
  'cover',
  'bounce',
  'bwarm',
  'rock',
  'rockHi',
  'forest',
  'larch',
  'mist',
  'sky',
  'air',
  'sun',
  'dbg',
  'pool',
  'form',
  'side',
  'foot',
  'glowc',
  'gm',
  'tilt',
  'skyG',
  'farG',
];
const GK = [
  'on',
  'leHi',
  'leLo',
  'leMid',
  'clar',
  'con',
  'sat',
  'split',
  'dens',
  'toe',
  'green',
  'amber',
  'blue',
  'shld',
  'dbg',
  'ev',
  'falls',
  'fshade',
  'gwarm',
  'shape',
];
const decl = (L, a) => L.map((k, i) => `fn bk_${k}() -> f32 { return pu.${a}[${i >> 2}][${i & 3}]; }`).join('\n');

const FOG = /*wgsl*/ `
${decl(FK, 'k')}
${moreDecl(MF, 'k', 6 + NS * 3)}
fn bd_on() -> f32 { if (frame.tm.z < 0.5 || frame.tm.w > 0.5) { return 0.0; } return bk_on(); }
fn bd_n(q: vec2f) -> f32 { return (noise3(vec3f(q, 0.37)).r - 0.514) * 3.47; }
// 0 sun .. 1 full cloud shade. Each pool carries its reciprocal radii and a bounding radius.
var<private> bmBoost: f32;
var<private> bmFill: f32;
fn bd_cloud(p: vec3f) -> f32 {
  let sd = frame.sunDir.xyz; let k = sd.xz / max(sd.y, 0.2) * 0.25;
  let dr = vec2f(0.8, 0.3) * (frame.camPos.w - 16.0);
  let pd = p.xz - dr;
  let g = pd - k * clamp(p.y, -150.0, 600.0);
  let tilt = bk_tilt();
  var nz = 0.0; var have = false;
  var o = 0.0; bmBoost = 0.0; bmFill = 0.0; var cut = 0.0;
  let cnt = i32(pu.b.x);
  for (var i = 0; i < cnt; i++) {
    let A = pu.k[6 + i * 3]; let C = pu.k[8 + i * 3];
    let hy = p.y - A.y;
    let q = pd - k * clamp(hy, -100.0, 200.0) - A.xz;
    let qy = hy - q.x * tilt;
    if (dot(q, q) + qy * qy > C.y || (A.w > 0.0 && A.w <= o && C.z == 0.0)) { continue; }
    let B = pu.k[7 + i * 3];
    let l = length(vec3f(q.x * B.x + q.y * B.y, q.y * B.z - q.x * B.w, qy * C.x));
    if (l > 1.7) { continue; }
    if (!have) { nz = bd_n(g / 700.0) * 0.7 + bd_n(g / 240.0 + 0.4) * 0.3; have = true; }
    let e = 1.0 - smoothstep(0.55 - C.w * 0.5, 1.1 + C.w * 0.4, l + nz * 0.22);
    bmBoost += C.z * e; bmFill = max(bmFill, C.w * e);
    if (A.w < 0.0) { cut = max(cut, -A.w * e); } else { o = max(o, A.w * e); }
  }
  let far = smoothstep(1800.0, 3200.0, length(p.xz));
  if (far > o) {
    let cv = smoothstep(-0.1, 0.5, bd_n(g / 6000.0 + 0.2) + bd_n(g / 2200.0) * 0.35);
    o = max(o, far * max(cv, smoothstep(650.0, 1100.0, p.y)));
  }
  o *= 1.0 - cut;
  // the head of the train travels in light
  if (o < bk_pool() && distance(p, frame.trainPos.xyz) < 160.0) {
    let tc = litT(p);
    if (tc.w > 0.5) {
      let ds = tc.x - frame.trainPos.w;
      let along = smoothstep(-80.0, -45.0, ds) * (1.0 - smoothstep(10.0, 35.0, ds));
      if (along > 0.0) {
        if (!have) { nz = bd_n(g / 700.0) * 0.7 + bd_n(g / 240.0 + 0.4) * 0.3; have = true; }
        let lat = 1.0 - smoothstep(4.0, 12.0, abs(tc.y) + nz * 3.0);
        let hgt = smoothstep(-40.0, -15.0, p.y - tc.z) * (1.0 - smoothstep(15.0, 30.0, p.y - tc.z));
        o = max(o, along * lat * hgt * bk_pool());
      }
    }
  }
  return (1.0 - o) * bk_cover();
}
fn bd_wp(uv: vec2f, fb: vec3f) -> vec3f {
  let d = textureLoad(tDepth, clamp(vec2i(uv * frame.res.xy), vec2i(0), vec2i(frame.res.xy) - 1), 0);
  if (d <= 0.0) { return fb; }
  return worldAt(uv, d);
}
// What the relighting takes from the place alone, apart from the colour found there.
struct BG { onTrain: f32, works: f32, lit: f32, s: f32, near: f32, wv: f32, fm: f32, hv: f32, A0: vec3f, A: vec3f, amt: f32, bl: f32, form: f32, gz: f32, side: f32, t: f32, gorge: f32, boost: f32, arch: f32, head: f32, fill: f32 };
${MORE_FOG}
fn bd_geo(uv: vec2f, ray: vec4f) -> BG {
  var G: BG;
  let t = ray.w; let p = frame.camPos.xyz + ray.xyz * t;
  G.t = t;
  let sd = frame.sunDir.xyz; let up = vec3f(0.0, 1.0, 0.0);
  let tc = litT(p);
  if (tc.w > 0.5) {
    let h = p.y - tc.z; let al = abs(tc.y);
    G.onTrain = (1.0 - smoothstep(1.8, 2.6, al)) * smoothstep(-0.1, 0.3, h) * (1.0 - smoothstep(5.0, 6.0, h)) * step(frame.trainPos.w - frame.flags.y - 4.0, tc.x) * step(tc.x, frame.trainPos.w + 4.0);
    G.works = (1.0 - smoothstep(5.0, 9.0, al)) * smoothstep(-75.0, -60.0, h) * (1.0 - smoothstep(8.0, 14.0, h));
  }
  let near = 1.0 - smoothstep(900.0, 2500.0, t);
  G.near = near;
  // broad normal from depth
  var n = -ray.xyz; var valid = 0.0; var cav = 0.0;
  if (near > 0.0) {
    let vm = frame.viewProjNJ; let fy = length(vec3f(vm[0].y, vm[1].y, vm[2].y));
    let asp = vec2f(frame.res.y / frame.res.x, 1.0);
    let R = clamp(t * 0.035, 0.6, 40.0);
    let ru = clamp(R * fy * 0.5 / t, 0.004, 0.05);
    let ox = vec2f(ru * asp.x, 0.0); let oy = vec2f(0.0, ru);
    let pa = bd_wp(uv + ox, p); let pb = bd_wp(uv - ox, p); let pc = bd_wp(uv + oy, p); let pd = bd_wp(uv - oy, p);
    let la = distance(pa, p); let lb = distance(pb, p); let lc = distance(pc, p); let ld = distance(pd, p);
    var dx = pa - p; if (lb < la || la < 1e-4) { dx = p - pb; }
    var dy = pc - p; if (ld < lc || lc < 1e-4) { dy = p - pd; }
    n = cross(dy, dx); let nl = length(n);
    n = select(-ray.xyz, n / max(nl, 1e-8), nl > 1e-8);
    if (dot(n, ray.xyz) > 0.0) { n = -n; }
    let dq = (vec4f(distance(pa, frame.camPos.xyz), distance(pb, frame.camPos.xyz), distance(pc, frame.camPos.xyz), distance(pd, frame.camPos.xyz)) - t) / R;
    let ad = abs(dq);
    valid = 1.0 - smoothstep(1.0, 2.5, max(max(ad.x, ad.y), max(ad.z, ad.w)));
    cav = clamp(dot(dq, vec4f(0.25)), -1.0, 1.0) * valid;
    n = normalize(mix(-ray.xyz, n, valid) + vec3f(0.0, 0.001, 0.0));
  }
  let vis = terrainSunVis(p + up * (1.5 + t * 0.006) - ray.xyz * (0.5 + t * 0.004));
  var ovis = 1.0;
  if (t < 700.0) { ovis = objShadow1(p - ray.xyz * (0.3 + t * 0.004) + sd * (0.5 + t * 0.01)); }
  G.s = bd_cloud(p) * bk_shade() * (1.0 - G.onTrain);
  G.boost = bmBoost * (1.0 - select(1.0, 0.6, bmBoost > 0.0) * G.onTrain); G.arch = bm_arch(p); G.head = bm_head(p, tc); G.fill = max(bmFill, G.works);
  G.lit = mix(0.4, 1.0, vis) * mix(0.5, 1.0, ovis);
  if (near > 0.0) { G.wv = noise3(p / vec3f(160.0, 400.0, 160.0)).r - 0.514; }
  {
    let q = p / 420.0;
    let m = (noise3(q).r - 0.514) * 3.47;
    let m2 = (noise3(q * 0.8 + vec3f(sd.x, 0.0, sd.z) * 0.06).r - 0.514) * 3.47;
    let ahead = (noise3(q + vec3f(sd.x, 0.3, sd.z) * 0.05).r - 0.514) * 3.47;
    // a mass is lit on the flank that faces the sun
    let flank = clamp((m - ahead) * 2.2, -1.0, 1.0);
    G.fm = clamp(m * 0.55 + flank * 0.7, -1.3, 1.1);
    G.hv = saturate(0.5 + m2 * 0.8);
  }
  let F = fieldCoarse(p + n * 2.0 + up * 2.0);
  G.A0 = max(fieldM(F), vec3f(0.02));
  G.A = max(G.A0, vec3f(0.14) * vec3f(0.8, 1.0, 1.35));
  G.gorge = (1.0 - smoothstep(-30.0, 10.0, p.y)) * (1.0 - smoothstep(250.0, 450.0, length(p.xz)));
  if (near > 0.0) {
    // warm bounce: the warm share of the baked light, plus light thrown back from sunlit ground and walls
    let bdir = normalize(vec3f(-sd.x, -0.3, -sd.z));
    let Eb = fieldE(F, bdir);
    let warmShare = saturate((Eb.r - Eb.b * 0.8) / max(Eb.r, 1e-3) * 2.0);
    let face = saturate(dot(n, bdir) * 0.5 + 0.55);
    G.amt = bk_bounce() * (0.4 + 0.6 * face) * (0.7 + 0.5 * warmShare) * (0.55 + 0.9 * G.gorge) * near * (1.0 - 0.7 * G.onTrain) * mix(1.0, 0.85, bk_gm());
    // split the baked light into sky and bounced sun by its colour, and raise the bounced share
    let En = fieldE(F, n);
    let wb = saturate((En.r / max(En.b, 1e-4) - 0.48) / 1.8);
    G.bl = 0.025 + 0.45 * min(lum(En) * wb + 0.3 * lum(Eb), 0.3);
    // form in shade: part of the fill acts as a soft light from its dominant direction
    let dom = F.g.yzw / max(F.g.x, 1e-3);
    let dl = length(dom);
    let fd = normalize(dom / max(dl, 1e-3) + vec3f(0.0, 0.6, 0.0));
    G.form = clamp(((dot(n, fd) - 0.3) * 0.8 + cav * 0.4) * valid, -1.0, 1.0) * bk_form() * near * (1.0 - G.onTrain);
    // light thrown across the gorge from the sunlit walls fills its shade
    let gz = (1.0 - smoothstep(-45.0, -10.0, p.y)) * (1.0 - smoothstep(140.0, 260.0, abs(p.x - 25.0))) * (1.0 - smoothstep(150.0, 300.0, abs(p.z)));
    if (gz > 0.0) {
      G.gz = gz * bk_bounce() * 0.45 * (1.0 - G.onTrain) * (1.0 - G.works) * smoothstep(-150.0, -80.0, p.y);
      G.side = saturate(dot(n, normalize(vec3f(sign(25.0 - p.x) * 0.8, -0.45, 0.35))) * 0.8 + 0.45);
    }
  }
  return G;
}
fn bd_apply(c0: vec3f, G: BG) -> vec3f {
  let t = G.t; let s = G.s;
  var c = max(c0, vec3f(0.0));
  let y = max(lum(c), 1e-5);
  let mx = max(c.r, max(c.g, c.b)); let mn = min(c.r, min(c.g, c.b)); let im = 1.0 / max(mx, 1e-4); let sat = (mx - mn) * im;
  // material guesses
  let green = smoothstep(0.0, 0.10, (c.g - c.r) * im) * smoothstep(0.0, 0.15, (c.g - c.b) * im);
  let gold = smoothstep(0.62, 0.80, sat) * smoothstep(0.0, 0.1, (c.r - c.g) * im) * smoothstep(0.35, 0.5, c.g / max(c.r, 1e-4));
  let fol = max(green, gold) * (1.0 - G.works);
  let rock = (1.0 - smoothstep(0.55, 0.75, sat)) * (1.0 - green) * (1.0 - G.works) * G.near;
  let gm = bk_gm();
  // rock: compress face-to-face contrast around a held mid value
  let rk = rock * bk_rock();
  if (rk > 0.0) {
    let e = log2(y / 0.16);
    let de = select(-e * 0.3 * rk, -e * bk_rockHi() * 0.5 * rk, e > 0.0);
    c *= exp2(clamp(de, -1.5, 1.6) * mix(1.0, smoothstep(-5.5, -3.0, e), gm * select(1.0, 0.6, frame.camPos.w > 18.5)));
    c *= 1.0 + G.wv * 0.9 * rk;
  }
  // forest stands as masses
  let fk = fol * bk_forest();
  if (fk > 0.0) {
    c *= exp2(G.fm * fk);
    // larch hue varies by stand: amber to russet, a little less lemon
    c *= mix(vec3f(1.0), mix(vec3f(1.10, 0.86, 0.80), vec3f(0.92, 1.0, 1.05), G.hv), gold * bk_larch());
  }
  let lit = G.lit * smoothstep(0.02, 0.15, y);
  let D = frame.sunE.rgb * 0.6 * lit;
  let yc = max(lum(c), 1e-5);
  let inShade = 1.0 - smoothstep(0.04, 0.3, yc);
  var g = (G.A * (1.0 - 0.15 * s) + D * (1.0 - s) * mix(bk_sun(), 1.0, s)) / max(G.A + D, vec3f(1e-4));
  let gl = lum(g);
  g = mix(vec3f(gl), g, 0.7);
  g *= max(1.0, bk_floor() / max(gl, 1e-3));
  g *= mix(vec3f(1.0), vec3f(0.88, 0.98, 1.14), s * lit * (1.0 - 0.6 * G.gorge * (1.0 - gm)));
  var add = vec3f(0.0);
  if (inShade > 0.0 && G.amt > 0.0) {
    let alb = clamp(c / max(G.A0, vec3f(0.08)), vec3f(0.0), vec3f(0.5));
    let alb2 = mix(vec3f(lum(alb)), alb, 0.6) + vec3f(0.03);
    add = alb2 * mix(vec3f(1.0), vec3f(1.5, 0.93, 0.52), bk_bwarm()) * (G.bl * G.amt * (1.0 - 0.35 * fol) * inShade);
  }
  c = c * g + add;
  // gorge: granite keeps a neutral to cool body
  if (gm > 0.0) {
    let yy = lum(c);
    let shd = max(s * lit, inShade);
    c = mix(c, mix(vec3f(yy), c, 0.72) * mix(vec3f(1.0), vec3f(0.96, 1.0, 1.06), shd), rock * gm * (0.6 + 0.3 * shd));
  }
  if (G.form != 0.0) { c *= exp2(G.form * max(inShade, s * lit) * (1.0 - 0.6 * fol)); }
  // far range: each mass splits into a lit and a shaded side
  let farw = smoothstep(1200.0, 3000.0, t) * bk_side();
  if (farw > 0.0) {
    let sd2 = clamp((log2(y / 0.25)) * 0.35, -0.8, 0.6);
    c *= exp2(sd2 * farw);
    c *= mix(vec3f(1.0), vec3f(1.10, 1.0, 0.90), farw * saturate(sd2 * 2.0) * bk_glowc() * 2.0);
  }
  let fg = smoothstep(700.0, 2500.0, t) * bk_farG();
  if (fg > 0.0) {
    let e3 = clamp(log2(y / 0.3) * 0.4, -1.0, 0.5);
    c *= exp2(e3 * fg) * mix(vec3f(1.0), vec3f(0.9, 0.98, 1.12), fg * saturate(-e3 + 0.3));
  }
  if (G.gz > 0.0) {
    let shaded = max(s * lit, 1.0 - smoothstep(0.03, 0.2, yc));
    let glow = G.gz * (1.0 - 0.6 * fol) * shaded * (0.3 + 0.7 * G.side);
    c *= mix(vec3f(1.0), mix(vec3f(1.55, 1.2, 0.92), vec3f(1.5, 1.18, 0.92), gm), saturate(glow * mix(1.0, 0.25 + G.side * G.side * 1.8, gm)));
  }
  c = bm_gain(c, max(c0, vec3f(0.0)), G, y, lit, rock, sat);
  return mix(c0, c, bk_on());
}
fn bd_surf(c0: vec3f, uv: vec2f, ray: vec4f, fc: vec2f) -> vec3f {
  if (bd_on() <= 0.0) { return c0; }
  return bd_apply(c0, bd_geo(uv, ray));
}
fn bd_fog(F: vec4f, r: vec4f) -> vec4f {
  let w = bd_on(); if (w <= 0.0 || F.a > 0.995) { return F; }
  let o = frame.camPos.xyz;
  let sky = mdFar(r.w);
  let t = select(r.w, 2500.0, sky);
  let low = select(1.0, 1.0 - smoothstep(0.0, 0.12, r.y), sky);
  var s = 0.0;
  if (low > 0.0) {
    s = bd_cloud(o + r.xyz * t * 0.92) * 0.65 + bd_cloud(o + r.xyz * t * 0.55) * 0.45;
    s = s / 1.1;
  }
  let op = 1.0 - F.a;
  let src = lum(F.rgb) / max(op, 0.02);
  let misty = smoothstep(0.25, 0.7, src) * smoothstep(0.05, 0.3, op);
  let k = s * bk_mist() * low * mix(0.5, 1.0, misty);
  var L = F.rgb * mix(vec3f(1.0), vec3f(0.42, 0.50, 0.66), k);
  // layered air: deeper, cooler distance
  let dist = smoothstep(600.0, 5000.0, t) * low;
  L *= mix(vec3f(1.0), vec3f(0.86, 0.97, 1.16), dist * bk_air() * (1.0 - misty * 0.6));
  // blue air banked at the foot of the range, thinner over the summits
  var T = F.a;
  if (!sky) {
    let pw = o + r.xyz * t;
    let ft = smoothstep(500.0, 2500.0, t) * (1.0 - smoothstep(100.0, 900.0, pw.y)) * bk_foot() * (1.0 - misty);
    let a = 0.22 * ft + 0.16 * bk_farG() * smoothstep(600.0, 3000.0, t) * (1.0 - smoothstep(300.0, 1400.0, pw.y)) * (1.0 - misty * 0.7);
    let srcC = clamp(F.rgb / max(op, 0.05), vec3f(0.15), vec3f(1.0));
    L = L * (1.0 - a) + lum(srcC) * vec3f(0.72, 1.0, 1.5) * a;
    T = T * (1.0 - a * w);
  }
  L *= mix(vec3f(1.0), vec3f(0.66, 0.80, 1.08), saturate(bk_farG()) * smoothstep(800.0, 4000.0, t) * low * (1.0 - 0.4 * misty));
  if (!sky && bm_relief() > 0.0) {
    let thin = 0.28 * bm_relief() * smoothstep(800.0, 3000.0, t) * (1.0 - misty * 0.7);
    L *= 1.0 - thin; T = mix(T, 1.0, thin * w);
  }
  return vec4f(mix(F.rgb, L, w), T);
}
fn bd_sky(c: vec3f, r: vec3f) -> vec3f {
  let w = bd_on() * bk_sky(); if (w <= 0.0) { return c; }
  let y = max(lum(c), 1e-4);
  let blueness = saturate((c.b - c.r) / max(c.b, 1e-4) * 1.8);
  let hgt = smoothstep(0.0, 0.5, r.y);
  // polarised clear sky
  var o = mix(vec3f(y), c, 1.0 + 0.12 * blueness);
  o *= 1.0 - (0.15 + 0.35 * hgt) * blueness;
  // clouds: firmer modelling
  let cl = 1.0 - blueness;
  let e = log2(y / 0.6);
  o *= exp2(clamp(e * 0.35, -0.6, 0.4) * cl);
  let sg = bk_skyG();
  if (sg > 0.0) {
    let bl2 = saturate((c.b - c.r) / max(c.b, 1e-4) * 2.2);
    let h2 = smoothstep(0.02, 0.4, r.y);
    o = mix(o, max(mix(vec3f(lum(o)), o, 1.3), vec3f(0.0)) * vec3f(0.92, 0.98, 1.06) * (1.0 - 0.12 - 0.3 * h2), bl2 * sg);
    o *= exp2(clamp(e * 0.3, -0.5, 0.3) * (1.0 - bl2) * sg);
  }
  o *= exp2(bm_skyEv() * saturate((o.b - o.r) / max(o.b, 1e-4) * 1.8));
  return mix(c, max(o, vec3f(0.0)), w);
}
`;

let FOGSRC = '',
  FINSRC = '';
const swp = (src, a, b) => {
  if (!src.includes(a)) console.warn('bold: missing ' + a);
  return src.replace(a, () => b);
};
export function boldFog(src) {
  const sw = (a, b) => {
    src = swp(src, a, b);
  };
  sw('struct PU { a: vec4f };', `struct PU { a: vec4f, b: vec4f, m: mat4x4f, k: array<vec4f, ${6 + NS * 3 + 3}> };`);
  sw('fn comp(fc: vec2f, F: vec4f) -> vec4f {', FOG + 'fn comp(fc: vec2f, F: vec4f) -> vec4f {');
  sw(
    'var F = x_ca_sep(fogInt(frame.camPos.xyz, r.xyz, r.w, 10, ign(fc.xy)), uv, r, fc.xy);',
    'var F = bd_fog(x_ca_sep(fogInt(frame.camPos.xyz, r.xyz, r.w, 10, ign(fc.xy)), uv, r, fc.xy), r);',
  );
  sw(
    'return comp(fc.xy, x_ca_sep(fogInt(frame.camPos.xyz, r.xyz, r.w, 24, ign(fc.xy)), fc.xy * frame.res.zw, r, fc.xy));',
    'return comp(fc.xy, bd_fog(x_ca_sep(fogInt(frame.camPos.xyz, r.xyz, r.w, 24, ign(fc.xy)), fc.xy * frame.res.zw, r, fc.xy), r));',
  );
  sw('let r = ray.xyz; c = fgSky(r, fc);', 'let r = ray.xyz; c = bd_sky(fgSky(r, fc), r);');
  sw(
    'return vec4f(fogApply(c, F, frame.camPos.xyz, ray.xyz, ray.w), 1.0);',
    'return vec4f(bm_range(fogApply(c, F, frame.camPos.xyz, ray.xyz, ray.w), ray.w), 1.0);',
  );
  sw(
    'c = cl_surf(textureLoad(tScene, ip, 0).rgb, uv, ray);',
    'c = bd_surf(cl_surf(textureLoad(tScene, ip, 0).rgb, uv, ray), uv, ray, fc);',
  );
  //
  sw(
    'let s = cl_cloud(p) * CL_shade;',
    'var s = 0.0; if (bd_on() < 1.0) { s = cl_cloud(p) * CL_shade * (1.0 - bd_on()); }',
  );
  //
  const i0 = src.indexOf('    var occ = 0.0;'),
    i1 = src.indexOf('    let ao = mix(1.0, 1.0 - clamp(CL_cav');
  if (i0 > 0 && i1 > i0)
    src =
      src.slice(0, i0) +
      `    if (bdOcc < -50.0) {
      var o8 = 0.0; let B = cl_ray(); let sc = ru * asp;
      for (var i = 0; i < 8; i++) {
        let dd = t - cl_dist(B, uv + CL_TAPS[i] * sc);
        o8 += clamp(dd / R, -1.0, 1.0) * (1.0 - smoothstep(R * 1.5, R * 3.0, abs(dd)));
      }
      bdOcc = o8;
    }
    let occ = bdOcc;
` +
      src.slice(i1);
  sw(
    'fn cl_surf0(',
    `var<private> bdOcc: f32 = -100.0;
fn cl_surf0(`,
  );
  FOGSRC = src;
  return src;
}

const HO = { lo: '-1.0', hi: '2.0', sig: '1.0', dep: '40.0', span: '0.6' };
//
//
const HALF = /*wgsl*/ `
@group(1) @binding(2) var tG: texture_2d<f32>;
@group(1) @binding(3) var tG2: texture_2d<f32>;
const BD_E = vec3f(0.002);
fn bd_l(c: vec3f) -> f32 { return clamp(log2(max(lum(c), 1e-4)), -13.0, 8.0); }
fn bd_gain(a: vec3f, b: vec3f) -> vec3f { return clamp(log2((max(b, vec3f(0.0)) + BD_E) / (a + BD_E)), vec3f(-5.0), vec3f(5.0)); }
struct GO { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fsGain(@builtin(position) fc: vec4f) -> GO {
  let mx = vec2i(frame.res.xy) - 1;
  var ip = min(vec2i(fc.xy) * 2, mx); var d = textureLoad(tDepth, ip, 0);
  if (d <= 0.0) {
    let q = min(ip + 1, mx); d = textureLoad(tDepth, q, 0);
    if (d <= 0.0) { return GO(vec4f(0.0, 0.0, 0.0, -20.0), vec4f(0.0, 0.0, 0.0, -19.0)); }
    ip = q;
  }
  let f = vec2f(ip) + 0.5; let uv = f * frame.res.zw; let ray = rayAt(uv, d);
  let c0 = max(textureLoad(tScene, ip, 0).rgb, vec3f(0.0));
  let l0 = bd_l(c0);
  var lo = c0; var hi = c0; var ll = l0; var lh = l0;
  for (var k = 1; k < 4; k++) {
    let q = min(ip + vec2i(k & 1, k >> 1), mx); let sd = textureLoad(tDepth, q, 0);
    if (abs(sd - d) < 0.05 * d) {
      let c = max(textureLoad(tScene, q, 0).rgb, vec3f(0.0)); let l = bd_l(c);
      if (l < ll) { ll = l; lo = c; } if (l > lh) { lh = l; hi = c; }
    }
  }
  let grow = max(${HO.span} - (lh - ll), 0.0) * 0.5;
  lo *= exp2(-grow); hi = hi * exp2(grow) + 0.0005; ll -= grow; lh = bd_l(hi);
  let G = bd_geo(uv, ray);
  let a = bd_apply(cl_surf(lo, uv, ray), G);
  let b = bd_apply(cl_surf(hi, uv, ray), G);
  return GO(vec4f(bd_gain(lo, a), ll), vec4f(bd_gain(hi, b), lh));
}
var<private> bdG: vec3f;
fn bd_up(c0: vec3f) -> vec3f { return max((max(c0, vec3f(0.0)) + BD_E) * exp2(bdG) - BD_E, vec3f(0.0)); }
@fragment fn fsCompB(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let ip = vec2i(fc.xy); let mx = vec2i(frame.res.xy) - 1; let d = textureLoad(tDepth, ip, 0);
  let hs = vec2i(textureDimensions(tPrev)) - 1; let q = (fc.xy - 0.5) * 0.5; let b = vec2i(floor(q)); let fr = fract(q);
  let c0 = textureLoad(tScene, ip, 0).rgb; let l = bd_l(max(c0, vec3f(0.0)));
  var acc = vec4f(0.0); var ws = 0.0; var ga = vec3f(0.0); var gw = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1); let c = clamp(b + o, vec2i(0), hs);
    let bw = mix(1.0 - fr, fr, vec2f(o)); let bl = bw.x * bw.y;
    if (bl <= 0.0) { continue; }
    let s = textureLoad(tPrev, c, 0); let sd = textureLoad(tDepth, min(c * 2, mx), 0);
    let rel = abs(sd - d) / max(max(sd, d), 1e-7);
    let w = (bl + 0.01) / (0.02 + rel * rel * 20.0);
    acc += s * w; ws += w;
    if (d > 0.0) {
      let g = textureLoad(tG, c, 0); let h = textureLoad(tG2, c, 0);
      let u = clamp((l - g.a) / max(h.a - g.a, 0.05), ${HO.lo}, ${HO.hi});
      let out = max(max(g.a - l, l - h.a), 0.0);
      let v = (bl + 0.05) * (exp(-rel * ${HO.dep} - out * out * ${HO.sig}) + 1e-5);
      ga += mix(g.rgb, h.rgb, u) * v; gw += v;
    }
  }
  bdG = ga / max(gw, 1e-12);
  return compB(fc.xy, acc / ws, d, c0);
}
`;
const halfSrc = () => {
  const a = FOGSRC.indexOf('fn comp(fc: vec2f, F: vec4f) -> vec4f {'),
    b = FOGSRC.indexOf('@fragment fn fsComp(');
  let f = FOGSRC.slice(a, b);
  f = swp(f, 'fn comp(fc: vec2f, F: vec4f) -> vec4f {', 'fn compB(fc: vec2f, F: vec4f, d: f32, c0: vec3f) -> vec4f {');
  f = swp(f, 'let ip = vec2i(fc); let d = textureLoad(tDepth, ip, 0); ', '');
  f = swp(f, 'c = bd_surf(cl_surf(textureLoad(tScene, ip, 0).rgb, uv, ray), uv, ray, fc);', 'c = bd_up(c0);');
  return FOGSRC + f + HALF;
};
//
export function boldPre(eng) {
  if (eng.baking) return;
  const d = eng.device,
    two = [{ format: 'rgba16float' }, { format: 'rgba16float' }];
  const lm = d.createShaderModule({ code: FINSRC, label: 'final-local' });
  const pre = (eng.boldPre = {
    local: d.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module: lm, entryPoint: 'vsF' },
      fragment: { module: lm, entryPoint: 'fsLocal', targets: two },
    }),
  });
  pre.local.catch(() => {});
  if (eng.accumulate) return;
  const bgl = d.createBindGroupLayout({
    entries: [0, 1, 2, 3].map((i) =>
      i ? { binding: i, visibility: 3, texture: {} } : { binding: 0, visibility: 3, buffer: {} },
    ),
  });
  const m = d.createShaderModule({ code: openCode(airTrim(d, halfSrc()), 'fog'), label: 'fog-gain' });
  const mkp = (e, l, n) =>
    d.createRenderPipelineAsync({
      layout: d.createPipelineLayout({ bindGroupLayouts: [eng.bgl, l, eng.tbgl] }),
      vertex: { module: m, entryPoint: 'vsF' },
      fragment: { module: m, entryPoint: e, targets: two.slice(0, n) },
    });
  pre.bgl = bgl;
  pre.half = Promise.all([mkp('fsGain', eng.pubgl, 2), mkp('fsCompB', bgl, 1)]);
  pre.half.catch(() => {});
}
async function installHalf(X, eng) {
  const d = eng.device,
    bgl = eng.boldPre.bgl;
  let gp, cp, st;
  try {
    [gp, cp] = await eng.boldPre.half;
  } catch (e) {
    console.warn('bold: ' + e.message);
    return;
  }
  const free = () => {
    st?.tex.forEach((t) => t.destroy());
    st = null;
  };
  X.composite = (e, k) => {
    if (!gp || eng.gu[24] < 1) return false;
    const T = eng.T;
    if (!st || st.T !== T || st.u !== eng.fogU) {
      free();
      const tex = [0, 1].map(() =>
        d.createTexture({
          size: [Math.ceil(eng.iw / 2), Math.ceil(eng.ih / 2)],
          format: 'rgba16float',
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        }),
      );
      const v = tex.map((t) => t.createView());
      st = {
        T,
        u: eng.fogU,
        tex,
        v,
        bg: T.fogV.map((f) =>
          d.createBindGroup({
            layout: bgl,
            entries: [{ buffer: eng.fogU }, f, v[0], v[1]].map((resource, binding) => ({ binding, resource })),
          }),
        ),
      };
    }
    eng.fullPass(e, st.v, gp, [eng.mainView.bg, T.fogBG[k], T.sceneBG], 'clear', 'composite');
    eng.fullPass(e, T.hdrV, cp, [eng.mainView.bg, st.bg[k], T.sceneBG], 'clear', 'composite');
    return true;
  };
  const dis = X.dispose;
  X.dispose = (...a) => {
    free();
    dis?.(...a);
  };
}

const FIN = /*wgsl*/ `
${decl(GK, 'k')}
${moreDecl(MG, 'x', 0)}
@group(0) @binding(4) var tL1: texture_2d<f32>;
@group(0) @binding(5) var tE0: texture_2d<f32>;
@group(0) @binding(6) var tDp: texture_depth_2d;
@group(0) @binding(7) var tE1: texture_2d<f32>;
@group(1) @binding(0) var tL2: texture_2d<f32>;
const BD_TAPS = array<vec2f, 8>(${Array.from({ length: 8 }, (_, i) => {
  const a = i * 2.39996,
    r = 0.02 + 0.07 * Math.sqrt((i + 0.5) / 8);
  return `vec2f(${(Math.cos(a) * 0.5625 * r).toFixed(5)}, ${(Math.sin(a) * r).toFixed(5)})`;
}).join(', ')});
fn bd_world(c: vec3f, uv: vec2f, ip: vec2i) -> vec3f {
  var o = c;
  let d = textureLoad(tDp, vec2i(uv * pu.k[6].xy), 0);
  if (d > 0.0) {
    let q = pu.inv * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, d, 1.0); let p = q.xyz / q.w;
    // falls: water is drawn after the composite, so it takes its share of the composed light here
    let fz = (1.0 - smoothstep(28.0, 44.0, abs(p.x - 28.0))) * smoothstep(-260.0, -200.0, p.z) * (1.0 - smoothstep(90.0, 140.0, p.z)) * (1.0 - smoothstep(-60.0, -54.0, p.y));
    if (fz > 0.0) {
      let y = max(L_(c), 1e-4);
      let mx = max(c.r, max(c.g, c.b)); let mn = min(c.r, min(c.g, c.b));
      let white = (1.0 - smoothstep(0.4, 0.65, (mx - mn) / max(mx, 1e-4))) * smoothstep(-0.15, 0.05, (c.b - c.r) / max(mx, 1e-4)) * smoothstep(0.08, 0.4, y);
      let e = log2(y / 0.7);
      // hold the lip bright, open the body of the water downward and keep its strands
      let nb = bd_lg(textureSampleLevel(tL1, sl, uv, 0.0).rgb / 2.95 * pu.a.z);
      let det = clamp(log2(y) - nb, -1.0, 1.0);
      let comp = (-max(e, 0.0) * 0.45 - 0.68 + det * 0.5) * bk_falls();
      let sh = (1.0 - smoothstep(-105.0, -72.0, p.y + (p.x - 27.0) * 0.9)) * bk_fshade();
      let m = fz * white;
      o = c * exp2(clamp(comp, -1.8, 0.3) * m) * mix(vec3f(1.0), vec3f(0.58, 0.62, 0.70), sh * m);
    }
  if (bk_gwarm() > 1.0) {
    let fw = smoothstep(900.0, 3000.0, length(p.xz)) * (bk_gwarm() - 1.0);
    let y = max(L_(o), 1e-4);
    let e = clamp(log2(y / 0.6), -2.0, 2.0);
    let cool = mix(vec3f(y), o, 0.75) * vec3f(0.86, 0.98, 1.16);
    o = mix(o, cool * exp2(e * 0.35 - 0.25), saturate(fw) * (1.0 - 0.5 * smoothstep(0.5, 2.0, e)));
  }
  }
  // broad shaping of the frame around the subject
  let fc = pu.k[5];
  let r = length((uv - fc.xy) * vec2f(1.3, 1.0));
  o *= exp2(-bk_shape() * fc.z * smoothstep(0.25, 0.95, r));
  return o;
}
fn bd_lg(c: vec3f) -> f32 { return log2(max(L_(c), 1e-4)); }
fn bd_ev(base: f32) -> f32 {
  let d = base - (-2.3 + bk_leMid());
  let hi = max(d - 1.0, 0.0); let lo = max(-d - 1.6, 0.0);
  return clamp(bk_leLo() * lo * lo / (lo + 0.7) - bk_leHi() * hi * hi / (hi + 0.7), -1.3, 1.4);
}
// Local exposure is solved on a coarse grid for eight brightness levels; each pixel reads between two of them.
const BD_L0 = -7.0; const BD_LS = 1.25;
struct LO { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fsLocal(@builtin(position) fc: vec4f) -> LO {
  let uv = fc.xy * pu.k[6].zw; let k = pu.a.z;
  let b = bd_lg(textureSampleLevel(tL2, sl, uv, 0.0).rgb * k);
  var v: array<f32, 8>; var mean = 0.0;
  for (var i = 0; i < 8; i++) {
    v[i] = bd_lg(textureSampleLevel(tL1, sl, uv + BD_TAPS[i], 0.0).rgb / 2.95 * k); mean += v[i] / 8.0;
  }
  let m0 = mix(mean, b, 0.4);
  var r: array<f32, 8>;
  for (var j = 0; j < 8; j++) {
    let l = BD_L0 + f32(j) * BD_LS;
    var acc = l * 0.15 + b * exp(-(b - l) * (b - l) * 0.3); var ws = 0.15 + exp(-(b - l) * (b - l) * 0.3);
    for (var i = 0; i < 8; i++) { let dd = (v[i] - l) / 1.3; let wt = exp(-0.5 * dd * dd); acc += v[i] * wt; ws += wt; }
    r[j] = bd_ev(mix(m0, acc / ws, 0.7));
  }
  return LO(vec4f(r[0], r[1], r[2], r[3]), vec4f(r[4], r[5], r[6], r[7]));
}
${MORE_FIN}
fn bd_local(c: vec3f, uv: vec2f, k: f32) -> vec3f {
  let l = clamp(bd_lg(c), -10.0, 4.0);
  let x = clamp((l - BD_L0) / BD_LS, 0.0, 7.0);
  let A = textureSampleLevel(tE0, sl, uv, 0.0); let B = textureSampleLevel(tE1, sl, uv, 0.0);
  var ev = dot(A, saturate(1.0 - abs(vec4f(0.0, 1.0, 2.0, 3.0) - x))) + dot(B, saturate(1.0 - abs(vec4f(4.0, 5.0, 6.0, 7.0) - x)));
  if (ev > 0.0) { ev *= smoothstep(-10.0, -7.5, l); }
  let a0 = bd_lg(textureSampleLevel(tL1, sl, uv, 0.0).rgb / 2.95 * k);
  let wa = exp(-(a0 - l) * (a0 - l) * 0.5);
  ev += clamp(l - a0, -1.5, 1.5) * bk_clar() * wa + bm_local(l, a0, uv.y);
  return c * exp2(ev);
}
fn bd_grade(c0: vec3f, G: GradeU) -> vec3f {
  let w = bk_on(); if (w <= 0.0) { return gradeLook(c0, G); }
  var c = max(c0, vec3f(0.0));
  let l = L_(c); let ov = max(l - 1.2, 0.0);
  c *= (min(l, 1.2) + ov / (1.0 + ov * bk_shld())) / max(l, 1e-5);
  // split tone in scene light
  let sp = bk_split();
  let tw = smoothstep(0.02, 0.7, l);
  c *= mix(mix(vec3f(1.0), vec3f(0.90, 1.0, 1.10), sp), mix(vec3f(1.0), vec3f(1.05, 1.0, 0.93), sp), tw);
  var o = gradeBase(c, G);
  var y = L_(o);
  // print curve
  let yc = saturate(y);
  let sc = yc * yc * (3.0 - 2.0 * yc);
  var y2 = mix(yc, sc, bk_con() * 2.0);
  y2 = bk_toe() + y2 * (1.0 - bk_toe());
  o = o * (y2 / max(y, 1e-4)) ;
  o = max(o, vec3f(bk_toe() * 0.6));
  y = L_(o);
  let mx = max(o.x, max(o.y, o.z)); let mn = min(o.x, min(o.y, o.z)); let ch = mx - mn; let st = ch / max(mx, 1e-3);
  let gw = smoothstep(0.04, 0.25, o.x - o.z) * smoothstep(-0.02, 0.1, o.x - o.y) * smoothstep(0.25, 0.6, st);
  let vw = smoothstep(0.0, 0.06, o.y - o.x) * smoothstep(0.0, 0.08, o.y - o.z) * smoothstep(0.12, 0.4, st);
  let bw = smoothstep(0.03, 0.18, o.z - o.x) * smoothstep(0.15, 0.5, st);
  // hue steering
  o += vec3f(0.03, -0.012, -0.01) * gw * bk_amber() * (0.5 + ch);
  o += vec3f(-0.025, 0.0, 0.022) * vw * bk_green();
  o += vec3f(-0.015, 0.008, 0.0) * bw * bk_blue();
  o = max(o, vec3f(0.0));
  y = L_(o);
  let s = bk_sat() - (bk_sat() - 1.0) * smoothstep(0.35, 0.8, ch) - 0.2 * gw * smoothstep(0.55, 0.85, st);
  o = max(y + (o - y) * s, vec3f(0.0));
  // subtractive density
  o *= 1.0 - bk_dens() * 0.22 * saturate(ch * 1.6) * (0.4 + 0.6 * max(bw, vw));
  let hi = max(o.x, max(o.y, o.z)); if (hi > 1.0) { let yy = min(L_(o), 0.999); o = yy + (o - yy) * ((1.0 - yy) / max(hi - yy, 1e-4)); }
  return saturate(o);
}
`;

export function boldFinal(src) {
  const sw = (a, b) => {
    if (!src.includes(a)) console.warn('bold: missing ' + a);
    src = src.replace(a, () => b);
  };
  sw('g2: vec4f }', 'g2: vec4f, k: array<vec4f, 7>, inv: mat4x4f, x: array<vec4f, 1> }');
  sw('@fragment fn fs(', FIN + '@fragment fn fs(');
  sw(
    'c *= pu.a.z;',
    'c *= pu.a.z;\n  if (g > 0.0 && pu.a.w > 0.0 && bk_on() > 0.0) { c = mix(c, bd_local(bd_world(c, uv, ip), uv, pu.a.z), bk_on()); }',
  );
  sw('o = gradeLook(c, gradeU());', 'o = bd_grade(c, gradeU());');
  FINSRC = src;
  return src;
}

export async function boldExt(base, eng) {
  if (!base || eng.baking) return base;
  const B = (eng.bold = {
    K: { ...K },
    S: S.map((s) => s.slice()),
    SHOTS: SHOTS.map((s) => s.slice()),
    OVR: JSON.parse(JSON.stringify(OVR)),
    KO: JSON.parse(JSON.stringify(KO)),
  });
  eng.params?.watch?.('bold.amt', 1, (v) => {
    B.K.on = v;
  });
  const shot = (t) => {
    let r = B.SHOTS[0];
    for (const s of B.SHOTS) if (t >= s[0]) r = s;
    return r;
  };
  const d = eng.device;
  let LS, lp;
  const local = (T) => {
    if (LS?.T === T) return LS;
    LS?.tex.forEach((t) => t.destroy());
    const w = Math.max(1, Math.ceil(eng.w / 8)),
      h = Math.max(1, Math.ceil(eng.h / 8));
    const tex = [0, 1].map(() =>
      d.createTexture({
        size: [w, h],
        format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      }),
    );
    return (LS = { T, w, h, tex, v: tex.map((t) => t.createView()) });
  };
  if (!eng.boldPre) boldPre(eng);
  lp = await eng.boldPre.local;
  const X = {
    ...base,
    fogFloats: 24 + (6 + NS * 3 + 3) * 4,
    finalFloats: 68,
    finalInputs: (k, T) => {
      const L = local(T);
      return [T.bl[2].v, L.v[0], T.depthV, L.v[1]];
    },
    fogUniform(u, info) {
      base.fogUniform?.(u, info);
      const sh = shot(info.fr.t),
        k = { ...B.K, ...B.KO[sh[0]] };
      FK.forEach((n, i) => {
        u[24 + i] = k[n];
      });
      MF.forEach((n, i) => {
        u[48 + NS * 12 + i] = k[n];
      });
      if (info.clean) u[24] = 0;
      u[25] *= sh[2];
      u[28] *= sh[3];
      let n = 0;
      for (let i = 0; i < NS; i++) {
        const s = B.OVR[sh[0]]?.[i] || B.S[i];
        if (!s || !(s[3] || s[8])) continue;
        const a = (s[6] * Math.PI) / 180,
          co = Math.cos(a),
          si = Math.sin(a),
          r = 1.7 * Math.max(s[4], s[5], s[7]);
        u.set(
          [s[0], s[1], s[2], s[3], co / s[4], si / s[4], co / s[5], si / s[5], 1 / s[7], r * r, s[8] || 0, s[9] || 0],
          48 + n * 12,
        );
        n++;
      }
      u[4] = n;
    },
    finalUniform(u, info) {
      base.finalUniform?.(u, info);
      const sh = shot(info.fr.t),
        k = { ...B.K, ...B.KO[sh[0]] };
      GK.forEach((n, i) => {
        u[20 + i] = k[n];
      });
      MG.forEach((n, i) => {
        u[64 + i] = k[n];
      });
      u.set(sh.slice(4, 8), 40);
      u.set([eng.iw, eng.ih, 1 / LS.w, 1 / LS.h], 44);
      u.set(eng.U.subarray(48, 64), 48);
      if (info.clean || u[5] <= 0 || k.on <= 0) {
        u[20] = 0;
        return;
      }
      u[2] *= 1 + (k.ev * sh[1] - 1) * k.on;
      if (u[3] > 0) u[3] += (k.bloom - u[3]) * k.on;
      u[4] += (k.vig - u[4]) * k.on;
    },
  };
  X.beforeFinal = (e) => {
    if (!lp || eng.fu[20] <= 0) return;
    const L = local(eng.T);
    if (L.u !== eng.finU) {
      L.u = eng.finU;
      L.bg = [
        d.createBindGroup({
          layout: lp.getBindGroupLayout(0),
          entries: [
            [0, { buffer: eng.finU }],
            [1, eng.sLin],
            [4, eng.T.bl[2].v],
          ].map(([binding, resource]) => ({ binding, resource })),
        }),
        d.createBindGroup({ layout: lp.getBindGroupLayout(1), entries: [{ binding: 0, resource: eng.T.bl[5].v }] }),
      ];
    }
    eng.fullPass(e, L.v, lp, L.bg, 'clear', 'final');
  };
  const dis = X.dispose;
  X.dispose = (...a) => {
    LS?.tex.forEach((t) => t.destroy());
    LS = null;
    dis?.(...a);
  };
  if (eng.boldPre.half) await installHalf(X, eng);
  return X;
}
