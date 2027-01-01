import { FONT } from '../../../../layout.js';
import { FONT_MAP as M, FONT_RECT as R, BOWL_MAP as BM, DOOR_MAP as DM, RELIEF } from './atlas.js';
import { COMMON, WALLFN, f, rect, tight, before, swapIn } from './common.js';

const A1 = '  var n = Q.n; rough += Q.r;',
  A2 = '  s.albedo = max(alb, vec3f(0.0));';
const TILE = 1.3;
export const RELIEF_GAIN = 10;
const TPM = R.front[2] / (M.x1 - M.x0);

const SLOPE = (RELIEF * TPM) / RELIEF_GAIN;

export function stoneMaterial(m, K, tex) {
  const LF = tex.naveStoneFont,
    LF2 = tex.naveStoneFont2,
    LW = tex.naveStoneWalls,
    LL = tex.naveStoneLime,
    LG = tex.naveStoneGrow,
    LD = tex.naveStoneDoor;
  const [dx, dz] = FONT.dir;
  const help =
    COMMON(K, tex) +
    WALLFN() +
    /* wgsl */ `
fn srfNaveStoneLoc(v: vec3f) -> vec3f { return vec3f(v.x * ${f(dz)} - v.z * ${f(dx)}, v.y, v.x * ${f(dx)} + v.z * ${f(dz)}); }
fn srfNaveStoneWld(v: vec3f) -> vec3f { return vec3f(v.x * ${f(dz)} + v.z * ${f(dx)}, v.y, -v.x * ${f(dx)} + v.z * ${f(dz)}); }
fn srfNaveStoneIn(r: vec4f, q: vec2f) -> vec2f { return r.xy + clamp(q, vec2f(0.0), vec2f(1.0)) * r.zw; }
`;
  const body = /* wgsl */ `
let nsK = select(0.0, clamp(srfNaveStoneK(), 0.0, 1.5), fpx > 0.0);
let ns1 = min(nsK, 1.0);
var nsG = vec3f(0.0); var nsSh = 0.0; var nsInd = 0.0; var nsSp = 0.0; var nsFilm = 0.0; var nsOn = 0.0;
var nsRough = -1.0; var nsOld = 1.0; var nsKeep = 1.0;
let nsP = srfNaveStoneLoc(wp - vec3f(${f(FONT.pier[0])}, 0.0, ${f(FONT.pier[1])}));
let nsFont = abs(nsP.x) < 1.2 && nsP.z > -0.8 && nsP.z < 1.5 && wp.y < 3.4;
var nsW = srfNaveStoneWall(wp, si.n);

if (wp.z < -9.8 && wp.z > -27.2 && wp.y < 0.4 && wp.x > -5.2) { nsW.z = 0.0; }
let nsDx = dpdx(wp); let nsDy = dpdy(wp);
if (nsK > 0.0 && (nsFont || nsW.z > 0.0)) {
  nsOn = ns1;
  let kW = srfNaveStoneT(0) * nsK; let kR = srfNaveStoneT(1) * nsK; let kL = srfNaveStoneT(6) * nsK;
  let k1 = min(kW, 1.0);
  let la0 = length(nsDx); let lb0 = length(nsDy); let fp = max(max(la0, lb0) * 0.45, min(la0, lb0));
  let edge = clamp(fp * 12.0, 0.03, 0.25);
  let ln = select(si.n, srfNaveStoneLoc(si.n), nsFont);
  let lp = select(wp, nsP, nsFont);
  let ls = select(F.sunDir.xyz, srfNaveStoneLoc(F.sunDir.xyz), nsFont); let nl = dot(ln, ls);
  let lod = srfNaveStoneLod(fp, ${f(1024 / TILE)});
  let off = vec3f(rnd * 3.1, rnd * 1.7, rnd * 2.3);
  let tp = lp / ${f(TILE)} + off;
  let saDoor = gVary.x < -9.0;
  let calm = select(select(0.0, 1.0, saDoor), 0.6, nsFont);
  let D = srfNaveStoneTri(tp, ln, ${LL}, lod + calm);
  let G = srfNaveStoneTri(lp / 1.1 + off.zxy, ln, ${LG}, lod + 0.25 + calm);
  let tone = D.m.r - 0.5; let thr = D.m.g; let crust = D.m.b;
  let rk = kR * (1.0 - 0.4 * saturate(wear));
  var form = gVary.y * 0.6 - gVary.w * 0.5;
  var stain = 0.0; var alg = 0.0; var lime = 0.0; var lm = 0.0; var rim = 0.0; var gain = 1.0; var grime = 0.0;
  var rel = D.g * 1.8 * rk; var rh = D.h.x; var rc = D.h.y; var body = tone * 0.8; var sh = 0.0;
  var fineK = 1.0; var formK = 0.0; var deep = 0.0; var square = 0.0;
  let upw = smoothstep(0.5, 0.9, si.n.y);
  var c = alb;
  if (nsFont) {
    let bowl = nsP.y > 0.6 && nsP.y < 0.99 && nsP.z > 0.56;
    let v = (${f(M.y1)} - nsP.y) / ${f(M.y1 - M.y0)};
    let ml = min(srfNaveStoneLod(fp, ${f(TPM)}), 4.0);
    var q = srfNaveStoneIn(${rect(R.front)}, vec2f((nsP.x - ${f(M.x0)}) / ${f(M.x1 - M.x0)}, v));
    var T = vec3f(1.0, 0.0, 0.0); var face = abs(ln.z);
    var sc = vec2f(${f(R.front[2] / 1024 / (M.x1 - M.x0))}, ${f(-R.front[3] / 1024 / (M.y1 - M.y0))});
    var mk4: vec4f; var mk5: vec4f; var hr: vec4f; var fm: f32;
    if (bowl) {
      let an2 = atan2(nsP.x, nsP.z - ${f(BM.zc)});
      q = srfNaveStoneIn(${rect(R.bowl)}, vec2f(an2 / ${f(2 * BM.a)} + 0.5, (${f(BM.y1)} - nsP.y) / ${f(BM.y1 - BM.y0)}));
      T = vec3f(cos(an2), 0.0, -sin(an2)); face = 1.0 - abs(ln.y) * 0.6;
      sc = vec2f(${f(R.bowl[2] / 1024 / (2 * BM.a * 0.75))}, ${f(-R.bowl[3] / 1024 / (BM.y1 - BM.y0))});
      mk4 = srfLod(q, ${LF + 1}, max(ml, 1.0)); mk5 = srfLod(q, ${LF2 + 1}, ml); hr = srfLod(q, ${LF}, ml); fm = 0.5;
    } else {
      let sw = smoothstep(0.55, 0.85, abs(ln.x)) * smoothstep(0.4, 0.55, abs(nsP.x));
      let q2 = srfNaveStoneIn(${rect(R.side)}, vec2f((nsP.z - ${f(M.z0)}) / ${f(M.z1 - M.z0)}, v));
      mk4 = srfLod(q, ${LF + 1}, ml); mk5 = srfLod(q, ${LF2 + 1}, ml); fm = srfLod(q, ${LF2}, ml).z;
      if (sw > 0.0) {
        mk4 = mix(mk4, srfLod(q2, ${LF + 1}, ml), sw); mk5 = mix(mk5, srfLod(q2, ${LF2 + 1}, ml), sw);
        fm = mix(fm, srfLod(q2, ${LF2}, ml).z, sw);
      }
      if (sw > 0.5) { q = q2; T = vec3f(0.0, 0.0, 1.0); face = abs(ln.x); sc = vec2f(${f(R.side[2] / 1024 / (M.z1 - M.z0))}, ${f(-R.side[3] / 1024 / (M.y1 - M.y0))}); }
      hr = srfLod(q, ${LF}, ml);
    }
    square = smoothstep(0.15, 0.4, ls.z);
    form = clamp(select(gVary.y * 0.5 - (gVary.w - 0.15) * 0.6 + (fm - 0.5) * 1.8, gVary.y * 1.2 - (gVary.w - 0.2) * 1.6, bowl), -1.0, 1.0);
    formK = k1 * mix(1.0, 0.9, square);
    let uw = smoothstep(0.3, 0.7, face);
    let kb = select(1.0, 0.6, bowl) * kW;
    deep = select(mix(0.2, 1.0, square), 0.0, bowl);
    stain = saturate(smoothstep(0.05, mix(0.85, 0.6, square), mk4.r + (thr - 0.5) * 0.12 * smoothstep(0.0, 0.3, mk4.r)) * kb) * mix(0.85, 1.0, smoothstep(0.4, 1.0, nsP.y));
    let ar = mix(0.5, mix(thr, G.m.b, 0.6), 0.9) - form * 0.2;
    alg = srfNaveStoneCov(saturate(mk4.g * kb * mix(0.95, 1.25, square)), ar, edge + mix(0.08, 0.12, square));
    lime = srfNaveStoneCov(saturate(mk4.b * 0.7 * kb), mix(crust, thr, 0.4), edge + 0.12);
    grime = saturate(mk5.r * (0.85 + 0.3 * thr)) * min(kb, 1.2);
    let lt = 1.0 - 0.65 * min(kL, 1.4);
    lm = smoothstep(lt - 0.1, lt + 0.1, mk5.b + (crust - 0.5) * 0.15) * step(0.05, mk5.b) * step(0.01, kL) * (1.0 - alg) * 0.9;
    rim = 1.0 - smoothstep(lt, lt + 0.3, mk5.b);
    fineK = mix(0.8, 0.9, square);
    let g2 = (hr.xy - 0.5) * 2.0 * ${f(SLOPE * 1.3)};
    var gu = T * g2.x - vec3f(0.0, g2.y, 0.0); gu -= ln * dot(gu, ln);
    rel = gu * uw * rk * 1.1 + D.g * mix(1.4, 0.75, uw) * rk;
    rh = mix(D.h.x, hr.z, uw); rc = mix(D.h.y, hr.w, uw);
    body = (mk5.g - 0.5) * 1.1 + tone * 0.4 * fineK;
    nsKeep = 1.0 - 0.4 * min(kR, 1.0);
    if (nl > 0.04 && rk > 0.0 && uw > 0.0) {
      let l2 = vec2f(dot(ls, T), ls.y) * sc;
      sh = srfNaveStoneSh(q, ${LF}, l2, nl, hr.z, ${f(RELIEF * 1.3)}, ml) * 0.7 * uw * min(rk, 1.0);
    }
    let hi = smoothstep(0.3, 1.8, nsP.y);
    gain = mix(mix(1.8, 2.45, hi), mix(1.0, 1.35, hi), square) * select(1.0, 0.85, bowl);
    nsOld = 1.0 - 0.8 * k1 * select(1.0, 0.3, bowl);
    let vc = mix(si.col.rgb, vec3f(0.27, 0.25, 0.215) * (1.0 - 0.5 * gVary.w), 0.6);
    let base = mix(vc, vec3f(luma(vc)), 0.4) * 0.62 * (0.92 + 0.13 * Q.c) * mix(vec3f(1.0), Q.col, 0.45);
    c = mix(alb, base, 0.8 * k1);
    ao = mix(ao, 0.95, 0.6 * k1);
  } else if (saDoor) {
    let dq = srfNaveStoneIn(${rect(DM.rect)}, vec2f((wp.x - ${f(DM.x0)}) / ${f(DM.x1 - DM.x0)}, (${f(DM.y1)} - wp.y) / ${f(DM.y1 - DM.y0)}));
    let ml = min(srfNaveStoneLod(fp, ${f(DM.rect[2] / (DM.x1 - DM.x0))}), 4.0);
    let dm = srfLod(dq, ${LD + 1}, ml); let up = srfLod(dq, ${LD}, ml).z;
    let bt = clamp((fract(rnd * 5.37 + 0.13) - 0.5) * 1.6 + gVary.y * 0.5, -1.0, 1.0);
    let bh = fract(rnd * 11.71 + 0.41) - 0.5;
    var base = mix(si.col.rgb, vec3f(luma(si.col.rgb)), 0.3) * vec3f(1.05, 1.0, 0.9) * 0.8;
    base *= (1.0 + 0.28 * bt) * vec3f(1.0 + 0.1 * bh, 1.0, 1.0 - 0.14 * bh);
    base *= mix(vec3f(1.0), Q.col, 0.45) * (0.9 + 0.2 * A.r) * (1.0 + (B.g - 0.5) * 0.12);
    base = mix(base, base * vec3f(1.08, 1.0, 0.88), smoothstep(0.35, 0.65, B.r * 0.5 + A.g * 0.5));
    base = mix(base, base * 1.15, si.uv.x * 0.6);
    c = mix(alb, base, k1);
    form = clamp(gVary.w * 0.7 + up * 0.6 - dm.r * 0.4, -1.0, 1.0);
    formK = 0.5 * k1;
    grime = saturate(dm.r * (0.8 + 0.4 * thr)) * min(kW, 1.2);
    stain = saturate((dm.g * (0.72 + 0.3 * thr) + dm.b * 0.4) * kW);
    alg = srfNaveStoneCov(saturate(smoothstep(0.6, 1.0, dm.b) * 0.45 * kW), mix(0.5, G.m.b, 0.8), edge + 0.08);
    let lc = saturate(0.09 + upw * 0.1 + bh * 0.16 - dm.b * 0.2) * kL;
    lm = (1.0 - smoothstep(lc - edge * 0.4, lc + edge * 0.4, G.m.r)) * step(0.01, lc) * (1.0 - alg) * 0.7;
    rim = smoothstep(lc - 0.06, lc, G.m.r);
    fineK = 0.55; body = tone * 0.8; rel = D.g * 1.0 * rk;
    nsKeep = 1.0 - 0.3 * k1;
    ao = mix(ao, 0.95, 0.5 * k1);
  } else {
    let ml = min(srfNaveStoneLod(fp, nsW.w), 3.0);
    let mk4 = srfLod(nsW.xy, ${LW + 1}, ml); let age = srfLod(nsW.xy, ${LW}, ml).z - 0.5;
    let kb = kW;
    let damp = smoothstep(0.5, 0.65, mk4.g + (thr - 0.5) * 0.12);
    stain = saturate((smoothstep(0.1, 0.8, mk4.r + (thr - 0.5) * 0.2) * 0.9 + damp * 0.45 + age * 0.5) * kb);
    alg = srfNaveStoneCov(saturate((smoothstep(0.45, 0.05, wp.y + (thr - 0.5) * 0.3) * smoothstep(0.6, 1.0, mk4.g) * 0.6 + smoothstep(0.6, 1.0, mk4.r) * 0.25 * smoothstep(1.2, 0.3, wp.y)) * kb), G.m.b, edge + 0.04);
    lime = srfNaveStoneCov(saturate((1.0 - smoothstep(0.0, 0.08, abs(mk4.g - 0.48))) * 0.4 * kb), crust, edge + 0.04);
    grime = saturate(-form) * 0.8 * k1;
    let lc = saturate(0.14 + age * 0.5 + upw * 0.12 + (fract(rnd * 7.3) - 0.5) * 0.12 - damp * 0.3) * kL;
    lm = (1.0 - smoothstep(lc - edge * 0.3, lc + edge * 0.3, G.m.r)) * step(0.01, lc) * (1.0 - alg);
    rim = smoothstep(lc - 0.06, lc, G.m.r);
    body += (fract(rnd * 13.7) - 0.5) * 0.16;
    gain = 1.15;
    if (nl > 0.04 && rk > 0.0) { let an3 = abs(ln); var su = tp.xy + 0.71; var l2 = ls.xy;
      if (an3.x > an3.y && an3.x > an3.z) { su = tp.zy; l2 = ls.zy; } else if (an3.y > an3.z) { su = tp.xz + 0.37; l2 = ls.xz; }
      sh = srfNaveStoneSh(su, ${LL}, l2, nl, D.h.x, 0.015, lod) * 0.6 * min(rk, 1.0);
    }
  }
  c *= clamp(1.0 + (body + (rh - 0.5) * 0.8 * fineK) * rk, 0.5, 1.6);
  c *= clamp(1.0 + (0.04 + (rc - 0.62) * 0.9 * rk) * fineK, 0.6, 1.25);
  c *= mix(1.0, gain, k1);
  let cav = saturate(-form); let arr = saturate(form);
  c *= mix(vec3f(1.0), select(vec3f(0.52, 0.50, 0.46), vec3f(0.56, 0.52, 0.46), saDoor), saturate(grime));
  if (formK > 0.0) {
    c *= max(1.0 + (0.22 * arr - 0.4 * cav) * formK, 0.4);
    c = mix(c, vec3f(luma(c)) * 1.05, arr * 0.3 * min(formK, 1.0));
  } else { c = mix(c, c * 1.2 + 0.01, arr * smoothstep(0.3, 0.7, crust) * 0.5 * k1); }
  c *= 1.0 - 0.25 * upw * k1 * (0.5 + thr);
  c *= mix(vec3f(1.0), mix(vec3f(0.46, 0.43, 0.36), vec3f(0.26, 0.27, 0.18), saturate(deep)), stain);
  let la = luma(c);
  let av = saturate(mix(0.5, G.h.x * 1.4 - 0.2 + tone + (thr - 0.5) * 0.6, 0.6 + 0.4 * fineK) + (A.g - 0.5) * 0.6 + (B.g - 0.5) * 0.3);
  var ac = mix(vec3f(0.040, 0.052, 0.018), vec3f(0.115, 0.138, 0.046), av) * (1.0 - 0.45 * cav + 0.3 * arr) * select(0.75, 1.2, nsFont);
  ac = mix(ac, mix(vec3f(0.014, 0.024, 0.005), vec3f(0.040, 0.062, 0.012), av) * (1.0 - 0.4 * cav + 0.3 * arr), deep);
  c = mix(c, mix(c * mix(vec3f(0.55, 0.68, 0.32), vec3f(0.55, 0.85, 0.25), deep), ac, mix(0.65, 0.85, deep)), alg * mix(0.88, 0.97, deep));
  c = mix(c, vec3f(0.30, 0.28, 0.24) * (0.8 + 0.4 * rh), lime * 0.4);
  let lcol = mix(vec3f(0.82, 0.92, 0.82), vec3f(1.05, 0.88, 0.6), smoothstep(0.55, 0.8, G.m.g)) * (0.85 + 0.4 * rim);
  c = mix(c, vec3f(la) * lcol, lm * 0.7);
  alb = mix(alb, c, ns1);
  ao *= 1.0 - 0.2 * saturate(grime) * k1;
  hold -= 0.25 * k1;
  wet *= 1.0 - 0.6 * k1;
  let soak = saturate(stain * 1.2 - 0.5 + alg * 0.5) * select(0.4, 1.0, nsFont);
  nsRough = mix(mix(0.86 + tone * 0.2 - arr * 0.15 + (0.5 - rh) * 0.3, 0.62, soak), 0.92, max(lm, lime));
  let g3 = rel * (1.0 - 0.5 * alg) + G.g * 0.5 * alg;
  nsG = select(g3, srfNaveStoneWld(g3), nsFont);
  let sky = clamp(dot(-nsG, vec3f(0.25, 0.95, 0.2)), -0.6, 0.6);
  let r1 = min(rk, 1.0);
  nsInd = clamp(((rc - 0.62) * 0.8 + 0.04) * fineK + sky * 0.9, -0.5, 0.4) * r1 * (1.0 - 0.5 * alg);
  nsSh = saturate(sh * (1.0 - 0.5 * alg));
  nsSp = mix(-0.3 * (1.0 - soak), -0.6, deep * max(soak, alg)) * ns1;
  nsFilm = mix(mix(-0.6, 0.0, soak), -0.8, deep * max(soak, alg)) * ns1;
}
`;
  const post = /* wgsl */ `
if (nsOn > 0.0) {
  n = norm_safe(n - (Q.n - si.n) * (1.0 - nsKeep) - nsG);
  rough = mix(rough, nsRough, nsOn * 0.8);
  s.aux = srfNaveStoneAux(s.aux, nsSh, nsInd, nsSp);
  if (s.model.w == 0.0) { s.model = vec4f(0.0, 0.0, nsFilm, 6.0); }
}
`;
  let s = before(m.wgsl, A1, tight(body));
  const OLD = 'let damp = saturate(max(max(cone * 0.8, spill), max(seeps, climb * 0.85)))';
  if (s.includes(OLD))
    s = swapIn(s, OLD, 'let damp = saturate(max(max(cone * 0.8 * nsOld, spill), max(seeps, climb * 0.85 * nsOld)))');
  for (const [a, b] of [
    ['smoothstep(0.0, 0.08, dy) * above;', 'smoothstep(0.0, 0.08, dy) * above * nsOld;'],
    ['+ rim * 0.35) * (1.0 - damp * 0.7)', '* nsOld + rim * 0.35) * (1.0 - damp * 0.7)'],
  ])
    if (s.includes(a)) s = swapIn(s, a, b);
  s = before(s, A2, tight(post));
  return { ...m, wgsl: s + tight(help) };
}
