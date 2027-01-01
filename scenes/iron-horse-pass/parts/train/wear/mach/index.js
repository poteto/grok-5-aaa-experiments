//
import { LOCO as L } from '../../model/locoSpec.js';
import { TAG, WHEEL } from '../../model/locoWheel.js';
import { LB, SB } from '../../model/locoRig.js';
import { RAIL_C } from '../../model/parts.js';
import { K } from '../../hero/locoMap.js';
import { MACH, SEED, MK, BW, FEED, REV, HEATER, CHECK } from './map.js';
export const TUNE = {
  gA: 0.85,
  gG: 0.8,
  door: 0.85,
  doorG: 0.6,
  dog: 0.7,
  dogG: 0.5,
  tyre: 0.16,
  tyreN: 0.15,
  tyreG: 2.1,
  tyreC: 0.65,
  rust: 0.45,
  rod: 0.13,
  rodG: 2.5,
  rodC: 0.38,
  link: 0.6,
  spoke: 1.3,
  spokeG: 1.8,
  spFar: 1.675,
  spG: 1.375,
  weight: 1.2,
  wFar: 1.34,
  hub: 1.3,
  deep: 0.35,
  wear: 1.0,
  rim: 0.064,
  cast: 1.3,
  castG: 1.1,
  clad: 2.2,
  cladG: 0.7,
  cu: 0.75,
  br: 0.36,
  forged: 0.55,
  frame: 1.6,
  frameG: 1.0,
  rear: 2.8,
  web: 1.2,
  pump: 0.75,
  lag: 2.0,
  lagG: 0.9,
  drum: 4.5,
  drumG: 2.5,
  dirt: 1.0,
  edge: 1.2,
  soot: 1.0,
  lime: 0.15,
  limeK: 0.8,
  rustK: 0.7,
  filmK: 0.45,
  oilK: 1.0,
  farK: 1.0,
  shade: 1.5,
};
const U = (k) => {
  if (!(k in TUNE)) throw new Error(k);
  return `(${(+TUNE[k]).toFixed(3)})`;
};
const f = (v) => (+v).toFixed(4),
  k = (n) => `${MK[n]}u`;
const my = (a) => L.boilerY + Math.cos(a) * (L.smokeboxR + 0.06),
  sp = L.cyl - 0.05;
const SITES = [
  [CHECK.s + 0.02, CHECK.y - 0.04, -0.08, 0.16],
  [CHECK.s, CHECK.y - 0.165, -0.06, 0.12],
  [CHECK.s - 0.02, CHECK.y + 0.085, -0.09, 0.12],
  [CHECK.s + 0.4, 2.7, 0.25, 0.1],
  [6.3, 2.7, -0.08, 0.05],
  [6.6, 2.715, 0.18, 0.1],
  [7.9, 2.78, 0.26, 0.1],
  [8.6, 2.81, 0.24, 0.1],
  [8.9, 2.825, 0.14, 0.1],
  [3.5, my(1.45), 0.12, 0.35],
  [3.5, my(1.75), 0.1, 0.2],
  [3.5, my(2.2), 0.16, 0.2],
  [sp - 0.06, L.boilerY - 0.42, 0.16, 0.3],
  [sp - 0.03, 1.9, 0.2, 0.25],
  [sp, 2.3, 0.16, 0.2],
  [HEATER.s - 0.04, HEATER.y - 0.12, -0.08, 0.15],
  [FEED.s - 0.33, FEED.y + 0.09, -0.1, 0.26],
  [FEED.s - 0.47, FEED.y + 0.04, -0.08, 0.16],
  [REV.s + 0.4, REV.y + 0.05, 0.12, 0.4],
  [REV.s + 0.05, REV.y - 0.09, -0.06, 0.2],
  [REV.s - 1.27, L.runY + 0.06, 0.1, 0.1],
  [L.main - 2.46, L.R + 1.08, 0.2, 0.4],
  [6.9, 3.155, 0.16, 0.05],
  [8.2, 3.16, 0.22, 0.05],
  [10.8, 3.16, 0.18, 0.05],
];
const f3 = (v) => String(+(+v).toFixed(3));
const SS = SITES.map((s, n) => [...s, n]).sort((a, b) => a[0] - b[0]);
const BAND = (() => {
  let o = '';
  for (let x = 2; x < 12; x += 1) {
    const hit = SS.map(([s, , r], i) => (Math.abs(s - x - 0.5) < 0.5 + Math.abs(r) * 1.4 + 0.03 ? i : -1)).filter(
      (i) => i >= 0,
    );
    if (hit.length) o += `case ${x}: { a = ${hit[0]}; b = ${hit[hit.length - 1] + 1}; } `;
  }
  return o;
})();
export const src = () =>
  !MACH
    ? ''
    : `
const wmJ = array<vec4f, ${SS.length}>(${SS.map((s) => `vec4f(${s.slice(0, 4).map(f3).join(',')})`).join(',')});
const wmK = array<f32, ${SS.length}>(${SS.map((s) => f3(s[4])).join(',')});
fn wmN(v: vec4f) -> vec4f { return saturate((v - 0.5) * 3.0 + 0.5); }
fn wmH(x: f32) -> f32 { return fract(sin(x * 127.1) * 43758.5453); }
fn wmV(x: f32) -> f32 { let i = floor(x); let t = fract(x); return mix(wmH(i), wmH(i + 1.0), t * t * (3.0 - 2.0 * t)); }
fn wmRun(q: vec2f, c: vec2f, r: f32, l: f32, lane: f32, m: f32) -> f32 {
let d = q - c; let dn = max(-d.y, 0.0);
let core = saturate(1.0 - length(d * vec2f(1.0, 1.5)) / r) * (0.36 + 0.64 * m);
let t = dn / (l * (0.15 + 1.05 * lane));
let drip = saturate(1.4 - 1.4 * abs(d.x) / r) * saturate(1.0 - t) * smoothstep(0.4, 0.8, lane) * (1.0 - smoothstep(0.0, 0.5 * r, d.y));
return max(core, drip);
}
fn wmDrip(d: vec2f, x0: f32, l: f32, w0: f32, e: f32) -> f32 {
let t = -d.y / l; let s = saturate(t);
let wd = w0 * (1.0 - 0.7 * s) + w0 * 0.8 * exp(-s * 8.0); let wc = max(wd, e * 0.7);
let x = abs(d.x - x0 - (wmV(d.y * 18.0 + x0 * 90.0) - 0.5) * 0.012 * s);
return (1.0 - smoothstep(wc - e * 0.6, wc + e * 0.6, x)) * (1.0 - smoothstep(0.55, 1.0, t)) * step(0.0, t) * mix(1.0, wd / wc, 0.5);
}
fn wmLeak(d: vec2f, r: f32, l: f32, sd: f32, px: f32) -> f32 {
if (abs(d.x) > r + 0.02 || d.y > 0.05 || d.y < -l) { return 0.0; }
let e = max(px, 0.002);
let span = 1.0 - smoothstep(0.5 * r, r, abs(d.x));
let th = (0.005 + 0.012 * wmV(d.x * 40.0 + sd)) * (0.4 + 0.6 * span); let tc = max(th, e);
let crust = (1.0 - smoothstep(tc - e * 0.6, tc + e * 0.6, abs(d.y + (wmV(d.x * 20.0 + sd) - 0.5) * 0.015))) * span * smoothstep(0.2, 0.45, wmV(d.x * 18.0 + sd * 2.0)) * mix(1.0, th / tc, 0.5);
let h = vec3f(wmH(sd), wmH(sd + 3.1), wmH(sd + 8.7));
var o = wmDrip(d, r * (h.x - 0.5) * 0.5, l, 0.011, e);
o = max(o, wmDrip(d, r * (0.35 + 0.35 * h.y), l * (0.35 + 0.35 * h.z), 0.008, e));
o = max(o, wmDrip(d, -r * (0.3 + 0.4 * h.z), l * (0.2 + 0.4 * h.y), 0.007, e));
return max(crust, o);
}
fn wmSites(q: vec2f, g: f32, lane: f32, m: f32, px: f32) -> vec2f {
var o = vec2f(0.0); var a = 0; var b = 0;
switch i32(floor(q.x)) { ${BAND}default: {} }
for (var n = a; n < b; n++) {
let j = wmJ[n]; let r = abs(j.z) * g; let d = q - j.xy;
if (abs(d.x) > r + 0.02 || d.y > max(r, 0.05) || d.y < -max(r, j.w * 1.2 * g)) { continue; }
if (j.z < 0.0) { o.y = max(o.y, wmLeak(d, -j.z, j.w, wmK[n] * 7.3 + 1.0, px)); }
else { o.x = max(o.x, wmRun(q, j.xy, r, j.w * g, lane, m) * (0.75 + 0.35 * fract(wmK[n] * 0.618 + 0.9))); }
}
return o;
}
fn wmCover(c: vec3f, r: f32, w: f32) { let x = saturate(w); hlCover(c, r, x); gm.coat *= 1.0 - 0.9 * x; gm.gain *= 1.0 - 0.6 * x; gm.sun *= 1.0 - 0.7 * x; }
`;
export const surf = () =>
  !MACH
    ? ''
    : `  if (!tender) {
let wmF = smoothstep(0.006, 0.012, px);
let wmG = 1.0 + 0.2 * smoothstep(0.015, 0.04, px);
let wq = i.lp.xyz; let fw = clamp(px * 4.0, 0.03, 0.25);
if (bi != 0u && bi < 37u && bi != ${LB.leadTruck}u && bi != ${LB.trailTruck}u) {
let wh = bi <= 4u || bi == ${LB.leadWheel}u || bi == ${LB.trailWheel}u;
let fr = smoothstep(0.3, 0.85, qn.z * sign(wq.z));
if (wh && mid == 4u && sub == 1u && fr > 0.0) {
let R = select(select(${f(L.R)}, ${f(L.Rl)}, bi == ${LB.leadWheel}u), ${f(L.Rt)}, bi == ${LB.trailWheel}u);
let th = select(${f(WHEEL.tyre)}, 0.07, bi > 4u); let rad = length(wq.xy); let t = (R - rad) / th;
let nz = saturate((noise3(vec3f(wq.xy * 0.7, f32(bi) * 0.23 + t * 0.1)) - 0.5) * 2.6 + 0.5);
let amt = mix(${U('tyreN')}, 1.0, wmF) * fr;
let oil = smoothstep(0.55 - fw, 0.55 + fw, nz.x - 0.12 + 0.15 * (wq.x / R) + 0.1 * (t - 0.5));
let ru = smoothstep(0.55 - fw, 0.55 + fw, nz.y - 0.1 + 0.4 * (t - 0.6)) * ${U('rust')};
let band = 1.0 - 0.45 * smoothstep(0.55, 1.0, t);
var col = vec3f(0.97, 1.0, 1.04) * ${U('tyre')} * wmG * band * (0.7 + 0.6 * nz.z);
col = mix(mix(col, vec3f(0.075, 0.045, 0.03) * wmG, ru), vec3f(0.012, 0.011, 0.01), oil * 0.8);
gm.calb = mix(gm.calb, col, amt); gm.cov = mix(gm.cov, ${U('tyreC')}, amt); gm.cr = mix(gm.cr, 0.5, amt); gm.fill = mix(gm.fill, 1.0, amt);
gm.gain *= mix(1.0, ${U('tyreG')} * (1.3 - 0.8 * nz.y) * (1.0 - 0.6 * ru), amt);
} else if (wh && mid == 2u) {
let own = bi <= 4u && px < 0.04;
let nz = saturate((noise3(vec3f(wq.xy * 0.7, f32(bi) * 0.31)) - 0.5) * 2.4 + 0.5);
if (own) { gm.n = qn; }
if (tg == ${TAG.weight}u || tg >= 102u) {
let w = mix(${U('weight')}, ${U('wFar')}, wmF) * (0.85 + 0.3 * nz.x); gm.alb *= w; gm.calb *= w;
} else {
let deep = saturate((${f(BW.face)} - (abs(wq.z) - ${f(RAIL_C)})) / ${f(BW.face - BW.back)});
let w = select(${U('hub')}, ${U('spoke')}, tg == ${TAG.spoke}u) * mix(1.0, ${U('spFar')} * wmG * (0.75 + 0.5 * nz.x), wmF);
let e = i.lp.w * ${U('wear')};
gm.alb *= w * (1.0 + e); gm.gain *= mix(${U('spokeG')}, ${U('spokeG')} * ${U('spG')}, wmF) * (1.0 + e); gm.cov *= 0.5; gm.coat = saturate(gm.coat + 0.3 * e);
if (own) { gm.ao = i.col.a * mix(1.0, mix(${U('deep')}, 0.6, wmF), deep * (1.0 - 0.6 * fr)); }
if (tg == ${TAG.rim}u) { hlCover(vec3f(0.95, 0.97, 1.0) * ${U('rim')} * wmG * (0.6 + 0.8 * nz.y), 0.5, wmF * fr * 0.7); }
}
} else if (mid == 3u && sub != 2u && wmF > 0.0) {
let amt = 0.85 * wmF;
let rl = (bi + 140u - ${LB.side(0)}u) % 14u;
let along = select(wq, wq.yxz, rl == ${SB.lever}u);
let nz = saturate((noise3(vec3f(along.x * 0.4, along.y * 1.6, f32(bi) * 0.37)) - 0.5) * 2.6 + 0.5);
let oil = max(smoothstep(0.58 - fw, 0.58 + fw, nz.x - 0.12 + 0.25 * (1.0 - smoothstep(0.1, 0.35, length(along.xy)))), saturate(hA.y) * 0.6);
let ru = smoothstep(0.6 - fw, 0.6 + fw, nz.y) * ${U('rust')} * 0.7;
var s = select(select(1.0, 0.6, sub == 3u || sub == 1u), 0.25, sub == 5u || tg == ${K.web}u);
if (wh || rl >= 4u) { s *= select(${U('link')}, ${U('link')} * 0.75, rl == ${SB.xhead}u && !wh); }
let face = 0.5 + 0.5 * smoothstep(0.2, 0.8, abs(qn.z));
var col = vec3f(0.95, 0.99, 1.05) * ${U('rod')} * wmG * s * face * (0.75 + 0.5 * nz.z);
col = mix(mix(col, vec3f(0.06, 0.038, 0.026), ru), vec3f(0.01), oil * 0.75);
gm.calb = mix(gm.calb, col, amt); gm.cov = mix(gm.cov, max(${U('rodC')}, oil * 0.8), amt); gm.cr = mix(gm.cr, 0.5, amt); gm.fill = mix(gm.fill, 1.0, amt);
gm.gain *= mix(1.0, ${U('rodG')} * (0.5 + 0.5 * s) * (0.5 + 0.8 * nz.z + 0.4 * (1.0 - nz.x)), amt); gm.cap *= mix(1.0, 1.6, amt); gm.f0 = mix(gm.f0, max(gm.f0, vec3f(0.36) * s), amt * (1.0 - oil));
}
} else if (mid == 1u && -i.vp.x < ${f(L.barrelBack)}) {
if (tg == ${K.dog}u) { gm.alb *= ${U('dog')}; gm.gain *= ${U('dogG')}; gm.coat *= 0.5; }
else if (tg == ${K.door}u || tg == ${K.ring}u) { gm.alb *= ${U('door')}; gm.gain *= ${U('doorG')}; gm.coatR = max(gm.coatR, 0.4); }
else { gm.alb *= ${U('gA')}; gm.calb *= ${U('gA')}; gm.gain *= ${U('gG')}; }
} else if (i.mat.w >= ${SEED}u && bi == 0u && mid != 9u && mid != 12u) {
let c = (i.mat.w - ${SEED}u) >> 2u;
let hs = fract(f32(i.mat.w) * 0.618 + 0.21);
let ws = -i.vp.x; let q = vec2f(ws + (abs(i.vp.z) - 1.07) * 0.25, i.vp.y); let p = i.vp + hs * 0.7;
let n0 = wmN(noise3(p * vec3f(0.3, 0.4, 0.35)));
let n1 = wmN(noise3(vec3f(i.vp.x * 2.4 + i.vp.y * 0.3, i.vp.y * 0.25, i.vp.z * 2.4) + 0.37));
let n2 = wmN(noise3(p * 1.3 + 0.61));
let dk = ${U('dirt')}; let w = clamp(px * 10.0, 0.08, 0.25);
let up = smoothstep(0.3, 0.85, qn.y + (n2.x - 0.5) * 0.4);
let tone = 1.0 + ((hs - 0.5) * 0.6 + (n0.x - 0.5) * 1.1) * dk;
let e = i.lp.w * ${U('edge')} * smoothstep(0.35, 0.65, n2.y) * dk;
let metal = c == ${k('copper')} || c == ${k('brass')};
let steel = c == ${k('forged')} || c == ${k('steel')} || c == ${k('bright')};
let frame = c == ${k('frame')} || c == ${k('web')};
let pump = select(0.0, 1.0, ws > ${f(FEED.s - 0.7)} && ws < 3.5 && i.vp.y < 2.12 && i.vp.y > 1.3 && i.vp.z > 0.7 && i.vp.z < 1.32);
var heat = 0.0;
let cu = c == ${k('copper')};
if (metal) {
let tn = saturate(0.55 + (n0.x - 0.5) * 0.35 + (n0.y - 0.5) * 0.15 + 0.12 * smoothstep(8.0, 11.5, ws) + 0.3 * (1.0 - i.col.a)) * dk;
gm.f0 = mix(gm.f0, vec3f(dot(gm.f0, vec3f(0.3, 0.6, 0.1))), 0.4);
if (cu) {
gm.f0 *= mix(vec3f(0.85, 0.8, 0.78), vec3f(0.5, 0.5, 0.52), tn); gm.r = gm.r + 0.04 + 0.16 * tn;
gm.gain *= ${U('cu')} * mix(1.3, 0.75, tn);
gm.calb = mix(vec3f(0.045, 0.032, 0.026), vec3f(0.022, 0.02, 0.019), tn); gm.cov = mix(0.4, 0.7, tn);
} else {
gm.f0 *= mix(vec3f(0.85, 0.82, 0.8), vec3f(0.6, 0.58, 0.56), tn); gm.r += 0.06 + 0.1 * tn; gm.gain *= ${U('br')} * mix(1.1, 0.75, tn);
hlCover(vec3f(0.026, 0.023, 0.02), 0.7, 0.5 * tn);
}
} else if (steel) {
let grime = smoothstep(0.55 - w, 0.55 + w, n1.x * 0.5 + n0.y * 0.5) * dk;
gm.gain *= select(1.0, ${U('forged')}, c == ${k('forged')}) * tone; gm.cov = saturate(max(gm.cov, 0.5 * grime));
gm.r += 0.14 * grime;
} else if (c != ${k('trim')}) {
var a = ${U('cast')}; var gn = ${U('castG')};
if (c == ${k('clad')}) { a = ${U('clad')}; gn = ${U('cladG')}; gm.coatR = max(gm.coatR, 0.26); gm.sun *= 0.5; heat = select(0.0, 1.0, ws > 3.5); }
else if (c == ${k('drum')}) { a = ${U('drum')}; gn = ${U('drumG')}; gm.coatR = max(gm.coatR, 0.3); gm.sun *= 0.5; heat = 0.6; }
else if (c == ${k('lag')}) { gm.alb = vec3f(0.022, 0.023, 0.025); gm.n = qn; gm.ao = i.col.a; a = ${U('lag')} * mix(1.0, 1.4, wmF); gn = ${U('lagG')}; gm.cov = 0.1; gm.coat = 0.6; gm.coatR = 0.36; gm.sheen = 1.0; gm.gain = 0.7; gm.sun = 0.3; heat = 1.0; }
else if (c == ${k('frame')}) { let rr = mix(1.0, ${U('rear')}, smoothstep(6.0, 7.0, ws) * (1.0 - wmF)); a = ${U('frame')} * rr * mix(1.0, 0.7, wmF); gn = ${U('frameG')} * rr; gm.coat = max(gm.coat, 0.5); }
else if (c == ${k('web')}) { a = ${U('web')} * mix(1.0, ${U('rear')}, smoothstep(6.0, 7.0, ws) * (1.0 - wmF)); gn = 0.8; }
if (c == ${k('cast')} && i.vp.y > ${f(HEATER.y - 0.3)} && abs(ws - ${f(HEATER.s)}) < 0.4) { a *= 1.8; gn *= 1.6; }
if (abs(ws - ${f(FEED.s)}) < 0.55 && abs(i.vp.y - ${f(FEED.y)}) < 0.3) { gm.fill *= ${U('pump')}; }
gm.alb *= a * max(tone, 0.3) * (1.0 + e); gm.gain *= gn * (1.0 + 0.8 * e) * (1.0 + (n0.y - 0.5) * 0.9 * dk);
gm.coat = saturate(gm.coat * (1.0 + (n0.y - 0.5) * 0.8 * dk)); gm.coatR = clamp(gm.coatR + (n2.x - 0.5) * 0.14 * dk, 0.12, 0.7);
}
if (c != ${k('trim')} && ws < ${f(L.cabFront + 0.02)} && px < 0.06) {
let on = dk * (1.0 - smoothstep(0.04, 0.06, px)) * select(1.0, 0.45, frame || c == ${k('bright')}); let fk = mix(1.0, ${U('farK')}, wmF);
let ck = mix(1.0, ${U('shade')}, pump * (1.0 - 0.4 * wmF)) * fk;
let u = ws + abs(i.vp.z) * 0.8 + (n2.x - 0.5) * 0.03;
let lane = saturate((mix(wmV(u * 38.0) * 0.5 + wmV(u * 13.0 + 7.0) * 0.5, wmV(u * 11.0 + 3.0), wmF) - 0.5) * 1.5 + 0.5 + (n1.x - 0.5) * 0.3);
let m = saturate(n2.x * 0.4 + lane * 0.6);
var J = wmSites(q, 1.0 + 0.4 * wmF, lane, m, px);
if (abs(ws - ${f(CHECK.s)}) < 0.2 && abs(i.vp.z) > 1.26) { J = vec2f(0.0); }
let brk = (n2.x - 0.5) * 0.3 + (n2.y - 0.5) * 0.15; let sw2 = w * 2.0;
let film = smoothstep(0.62 - w * 3.0, 0.62 + w * 3.0, n0.y * 0.5 + n0.x * 0.15 + n1.x * 0.25 + n2.x * 0.1 + 0.15 * up + 0.1 * pump) * on;
wmCover(vec3f(1.0, 0.97, 0.93) * 0.06 * ck, 0.85, film * ${U('filmK')} * select(select(1.0, 0.5, steel), 0.15, metal));
let ht = heat * smoothstep(0.5 - w * 3.0, 0.5 + w * 3.0, n0.z * 0.4 + n1.x * 0.4 + lane * 0.2) * on;
wmCover(vec3f(0.045, 0.035, 0.029) * ck, 0.85, 0.55 * ht);
let zone = ((1.0 - smoothstep(4.4, 7.0, ws)) * smoothstep(2.2, 3.9, i.vp.y) * 0.75 + 0.4 * (1.0 - smoothstep(0.3, 1.6, length(q - vec2f(${f(L.stack)}, 4.3))))) * mix(0.5, 1.0, smoothstep(2.3, 2.8, ws));
let so = zone * 0.8 + (n2.x - 0.5) * 0.45 + (n1.x - 0.5) * 0.35 + (lane - 0.5) * 0.4 + 0.12 * up - 0.22;
let sm = smoothstep(-0.2 - w, 0.2 + w, so) * smoothstep(0.0, 0.2, zone) * on * ${U('soot')};
wmCover(vec3f(1.0, 0.98, 0.96) * 0.06 * ck, 0.9, 0.7 * (1.0 - smoothstep(4.4, 6.0, ws)) * smoothstep(2.3, 2.8, ws) * smoothstep(2.0, 2.4, i.vp.y) * (1.0 - 0.6 * smoothstep(3.0, 3.9, i.vp.y)) * (1.0 - sm) * smoothstep(0.3, 0.7, n1.x * 0.6 + n2.x * 0.4) * on);
gm.alb *= 1.0 - 0.5 * sm; wmCover(vec3f(1.0, 0.97, 0.94) * 0.012, 0.95, 0.8 * sm); gm.coatR += 0.2 * sm;
let jg = smoothstep(0.0, 0.1, J.x) * on;
if (metal) { gm.gain *= 1.0 - 0.35 * saturate(J.x * 1.5) * on; gm.r += 0.1 * saturate(J.x); }
let gr = smoothstep(0.05, 0.6, J.x + brk) * jg;
let ru = smoothstep(0.4 - sw2 * 1.5, 0.4 + sw2 * 1.5, J.x + brk) * jg * select(select(1.0, 0.5, steel), 0.3, metal);
wmCover(vec3f(0.011, 0.0105, 0.01), 0.8, select(0.7, 0.45, metal) * gr);
wmCover(vec3f(0.058, 0.04, 0.031) * (0.75 + 0.5 * n2.y) * ck, 0.9, ${U('rustK')} * ru);
let sc = J.y * on;
let lc = vec3f(1.0, 0.97, 0.92) * ${U('lime')} * (0.85 + 0.3 * n2.y) * ck; let lw2 = ${U('limeK')} * sc;
gm.calb = mix(gm.calb, lc, select(lw2, 1.0, gm.cov <= 0.0)); gm.cr = mix(gm.cr, 0.9, lw2); gm.cov = mix(gm.cov, 1.0, lw2); gm.coat *= 1.0 - lw2;
let ov = max(0.8 * wmRun(q, vec2f(${f(REV.s - 0.45)}, ${f(REV.y - 0.02)}), 0.16, 0.45, lane, m),
max(wmRun(q, vec2f(${f(FEED.s - 0.1)}, ${f(FEED.y - 0.08)}), 0.18, 0.6, lane, m), wmRun(q, vec2f(${f(FEED.s + 0.2)}, ${f(FEED.y - 0.02)}), 0.22, 0.5, lane, m)) * pump + pump * (1.0 - smoothstep(1.45, 1.6, i.vp.y)) * (0.3 + 0.6 * n0.y));
let seep = 0.8 * wmLeak(q - vec2f(${f(sp + 0.03)}, 1.875), 0.1, 0.26, 5.1, px);
let oil = max(smoothstep(0.3 - sw2, 0.3 + sw2, ov + brk) * smoothstep(0.0, 0.1, ov), seep) * on * ${U('oilK')};
if (steel) { hlCover(vec3f(0.008), 0.5, 0.6 * oil); gm.gain *= 1.0 - 0.3 * oil; }
else {
gm.alb *= 1.0 - 0.8 * oil; gm.cov *= 1.0 - oil; gm.coat = max(gm.coat, oil); gm.coatR = mix(gm.coatR, 0.16, oil);
gm.gain = mix(gm.gain, max(gm.gain, 0.8) * mix(1.3, 2.2, pump), oil);
}
}
}
}`;
//
export const light = () =>
  !MACH
    ? ''
    : `  if (!tender && bi != 0u && bi < 37u && Li.sv > 0.0 && px > 0.006) {
    let g = smoothstep(0.006, 0.012, px) * smoothstep(0.96, 0.99, dot(ng, normalize(Li.v + Li.l)));
    gm.sun *= 1.0 - 0.75 * g; gm.cap *= 1.0 - 0.3 * g; gm.calb *= 1.0 - 0.3 * g; gm.alb *= 1.0 - 0.3 * g;
  }`;
