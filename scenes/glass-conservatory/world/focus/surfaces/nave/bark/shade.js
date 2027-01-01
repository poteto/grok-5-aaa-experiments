import { SKIN } from './skin.js';
import { TAG, TAG_F, LOOP } from './mesh.js';

const f = (v) => (+v).toFixed(5),
  v3 = (a) => `vec3f(${a.map(f).join(', ')})`;

export function surfaceCode(Lo) {
  const { W, H, PAD, GW, GH, HMAX } = SKIN,
    CWID = W + 2 * PAD;
  return /* wgsl */ `
const srfNaveBarkG = vec2f(${f(GW)}, ${f(GH)});
const srfNaveBarkMean = ${v3(SKIN.col)};
var<private> srfNaveBarkOn: f32 = 0.0;
var<private> srfNaveBarkT: vec4f;
var<private> srfNaveBarkM: vec4f;
var<private> srfNaveBarkQ: vec4f;

fn srfNaveBarkKnob(i: i32) -> f32 { return max(1.0 + srfNaveBarkD(i), 0.0); }
fn srfNaveBarkFold(v: f32) -> f32 {
  if (v >= 0.0) { return min(v, ${f(GH)}); }
  let m = -v - ${f(2 * LOOP)} * floor(-v / ${f(2 * LOOP)});
  return select(${f(2 * LOOP)} - m, m, m < ${f(LOOP)});
}

fn srfNaveBarkAt(q: vec2f, c: f32) -> vec2f {
  let u = fract(q.x / ${f(GW)}); let v = srfNaveBarkFold(q.y) / ${f(GH)};
  return vec2f(c * ${f(CWID)} + ${f(PAD)} + u * ${f(W)}, ${f(Lo.y0 + PAD)} + (1.0 - v) * ${f(H)}) / vec2f(${f(Lo.W)}, ${f(Lo.H)});
}
fn srfNaveBarkGr(g: vec2f) -> vec2f {
  let s = g * vec2f(${f(W / GW / Lo.W)}, ${f(-H / GH / Lo.H)});
  let lim = ${f(40 / Lo.W)}; return s * min(1.0, lim / max(length(s), 1e-9));
}
fn srfNaveBarkH(q: vec2f, lod: f32) -> f32 {
  return textureSampleLevel(matTex0, linSamp, srfNaveBarkAt(q, 0.0), lod).a * ${f(HMAX)};
}

fn srfNaveBarkSurf(si: SurfaceIn, d1: vec3f, d2: vec3f, u1: vec2f, u2: vec2f) -> Surface {
  var s = defaultSurface(si);
  let loose = si.uv.x > ${f(TAG_F - 16)};
  let q0 = vec2f(si.uv.x - select(${f(TAG)}, ${f(TAG_F)}, loose), si.uv.y);
  let n = si.n; let fp = max(length(d1), length(d2));
  let a2 = cross(d2, n); let a1 = cross(n, d1); let sg = select(1.0, -1.0, dot(d1, a2) < 0.0);
  var T = norm_safe((a2 * u1.x + a1 * u2.x) * sg); var B = norm_safe((a2 * u1.y + a1 * u2.y) * sg);
  if (loose) { let up = vec3f(0.0, 1.0, 0.0); T = norm_safe(cross(up, n)); B = cross(n, T); }
  let con = 1.15 * srfNaveBarkKnob(1); let kView = srfNaveBarkKnob(4); let kSh = srfNaveBarkKnob(5);
  let kLife = srfNaveBarkKnob(6);
  let fine = 1.0 - smoothstep(0.004, 0.016, fp);
  let lod = log2(max(fp * 1000.0, 1.0));
  var gx = srfNaveBarkGr(u1); var gy = srfNaveBarkGr(u2);
  if (loose) { let e = srfNaveBarkGr(vec2f(max(fp, 0.004), 0.0)).x; gx = vec2f(e, 0.0); gy = vec2f(0.0, e * ${f(Lo.W / Lo.H)}); }

  let vt = vec3f(dot(si.v, T), dot(si.v, B), dot(si.v, n));
  var q = q0;
  if (!loose && fine > 0.0 && kView > 0.0 && vt.z > 0.1) {
    let base = srfNaveBarkH(q0, 3.5);
    let run = -vt.xy / max(vt.z, 0.35) * min(kView, 1.5) * fine;
    let top = 0.008; var z = top; var prev = 0.0; var hit = -top;
    for (var i = 0; i <= 8; i++) {
      z = top - f32(i) * (2.0 * top / 8.0);
      let dz = z - (srfNaveBarkH(q0 - run * z, lod + 0.5) - base);
      if (dz <= 0.0) { hit = select(z + (2.0 * top / 8.0) * (-dz) / max(prev - dz, 1e-5), z, i == 0); break; }
      prev = dz;
    }
    q = q0 - run * hit;
  }
  let pa = srfNaveBarkAt(q, 0.0); let pc = srfNaveBarkAt(q, 1.0);
  let A = textureSampleGrad(matTex0, anisoSamp, pa, gx, gy);
  let Bm = textureSampleGrad(matTex1, anisoSamp, pa, gx, gy);
  let Cm = textureSampleGrad(matTex0, anisoSamp, pc, gx, gy);
  let Dm = textureSampleGrad(matTex1, anisoSamp, pc, gx, gy);

  var alb = A.rgb * A.rgb * 0.5;
  var vis = Bm.b; let moss = Bm.a;
  if (!loose && kView > 0.0) {
    let ob = Dm.rgb * Dm.rgb * 0.25;
    let fr = luma(alb) * (0.35 + 0.65 * vis);
    let wx = smoothstep(0.25, 1.0, abs(vt.x) / max(vt.z, 0.2) / 1.73);
    let wy = smoothstep(0.25, 1.0, -vt.y / max(vt.z, 0.2) / 1.19);
    var seen = mix(fr, select(ob.x, ob.y, vt.x > 0.0), wx);
    seen = mix(seen, ob.z, wy * (1.0 - 0.5 * wx));
    alb *= clamp(mix(1.0, seen / max(fr, 1e-3), min(kView, 1.5)), 0.5, 1.8);
  }
  var rel = alb / srfNaveBarkMean;
  let rl = max(luma(rel), 1e-3);
  rel = mix(vec3f(rl), rel, 0.8) * (pow(rl, con) / rl);
  let wet = si.extra.z * 0.8;
  let dry = si.col.rgb * 1.03;
  var own = mix(dry, wetAlbedo(dry, 0.8), wet) * vec3f(0.95, 0.88, 0.8);
  own = mix(vec3f(luma(own)), own, 0.8);
  let gain = 1.22 * srfNaveBarkKnob(0);
  var col = own * rel;
  col *= clamp(1.0 + (vis - ${f(SKIN.vis)}) * 1.2 * con, 0.6, 1.3);
  var mc = alb * (luma(own) / luma(srfNaveBarkMean)) * 1.15; mc = mix(vec3f(luma(mc)), mc, 0.75);
  col = mix(col, mc, moss * saturate(kLife));
  if (kLife < 1.0) { col = mix(col, own * luma(rel), moss * (1.0 - kLife)); }
  let damp = saturate(Cm.b * kLife) * (1.0 - 0.6 * moss);
  col = mix(col, wetAlbedo(col, 0.8) * 1.3, damp * 0.7);
  s.albedo = col * gain;

  var tn = (Bm.xy * 2.0 - 1.0) * con * mix(0.6, 1.0, fine) * (1.0 - 0.4 * damp);
  if (loose) { tn *= 0.3; }
  let tl = length(tn); if (tl > 0.95) { tn *= 0.95 / tl; }
  s.n = norm_safe(T * tn.x + B * tn.y + n * sqrt(max(1.0 - dot(tn, tn), 0.05)));

  if (loose) { vis = max(vis, 0.9); }
  let occ = clamp(1.0 + (vis - ${f(SKIN.vis)}) * 2.0 * con, 0.45, 1.45);
  let sky = clamp(1.0 + (Dm.a - ${f(SKIN.up)}) * 1.6 * con + (s.n.y - n.y) * 0.6 * con, 0.5, 1.6);
  s.ao = clamp(si.col.a * 0.80 * occ, 0.0, 1.0);

  let rc = Cm.a;
  s.roughness = mix(mix(0.7, 0.95, rc), 0.55, damp * 0.7);
  s.specular = mix(0.25, 0.4, damp);

  let t2 = Cm.xy * 2.0 - 1.0; let coh = saturate(length(t2) * 1.3);
  let an = 0.5 * atan2(t2.y, t2.x + 1e-5);
  var ft = T * cos(an) + B * sin(an);
  if (loose) { ft = B; }

  let sh = mix(1.0, clamp(1.0 + (vis - ${f(SKIN.vis)}) * 1.5, 0.45, 1.3), saturate(kSh));
  srfNaveBarkOn = 1.0;
  srfNaveBarkT = vec4f(ft, select(coh, 1.0, loose) * (1.0 - moss));
  srfNaveBarkM = vec4f(n, sh);
  srfNaveBarkQ = vec4f(select(sky, 1.0, loose), select(0.0, 1.0, loose), damp, rc);
  s.model = vec4f(0.0, 0.0, -0.7, 6.0);
  return s;
}
`;
}

export function entry(prev) {
  return /* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface {
  let d1 = dpdx(si.wp); let d2 = dpdy(si.wp); let u1 = dpdx(si.uv); let u2 = dpdy(si.uv);
  srfNaveBarkOn = 0.0;
  var q = si; var s = defaultSurface(si);
  let mine = si.uv.x > ${f(TAG - 16)} && abs(si.extra.x - 2.0) < 0.1;
  var k = 0.0;
  if (mine) {
    let loose = si.uv.x > ${f(TAG_F - 16)};
    q.uv = vec2f(si.uv.x - select(${f(TAG)}, ${f(TAG_F)}, loose) + select(64.0, 128.0, loose), si.uv.y - ${f(SKIN.GH - 2.2)});
    if (max(length(d1), length(d2)) > 1e-7) { k = saturate(srfNaveBarkK()); }
  }
  if (k < 1.0) { s = ${prev}(q); }
  if (k > 0.0) {
    let m = srfNaveBarkSurf(si, d1, d2, u1, u2);
    if (k >= 1.0) { s = m; } else {
      s.albedo = mix(s.albedo, m.albedo, k); s.n = norm_safe(mix(s.n, m.n, k)); s.ao = mix(s.ao, m.ao, k);
      s.roughness = mix(s.roughness, m.roughness, k); s.specular = mix(s.specular, m.specular, k);
      s.aux = vec4f(s.aux.x * (1.0 - k), s.aux.y * (1.0 - k), s.aux.z * (1.0 - k), s.aux.w);
      srfNaveBarkOn = k;
    }
  }
  return s;
}
`;
}

export const SHADE = /* wgsl */ `
fn srfNaveBarkShade(si: SurfaceIn, s0: Surface) -> vec3f {
  var s = s0;
  let kF = srfNaveBarkKnob(3); let kTurn = 0.0 * srfNaveBarkKnob(2);
  let N = srfNaveBarkM.xyz; let sh = srfNaveBarkM.w; let ft = srfNaveBarkT.xyz; let coh = srfNaveBarkT.w * min(kF, 1.0);
  let loose = srfNaveBarkQ.y; let damp = srfNaveBarkQ.z;
  let L = F.sunDir.xyz; let V = si.v;
  let b = bsdfPrep(si, s);
  let nl = dot(N, L);
  let wrapK = (0.12 + 0.25 * loose) * min(kF, 1.5);
  var col = vec3f(0.0);
  let macroL = saturate((nl + wrapK) / (1.0 + wrapK));
  if (macroL > 0.0) {
    ssvLeaf = 0.0;
    var shadow = sunShadow(si.wp, select(N, L, nl < 0.05), si.fragCoord);
    let inside = glassHouseMask(si.wp);
    shadow *= mix(F.look[0].y, 1.0, inside);
    let sun = F.sunColor.rgb * shadow * mix(vec3f(1.0), F.skyHorizon.rgb, inside);
    if (shadow > 0.0) {
      let base = bsdfDirectBase(b, si, s, L, sun);
      let tl = dot(ft, L); let tv = dot(ft, V);
      let kk = sqrt(max(1.0 - tl * tl, 0.0));
      let lam = saturate((dot(b.n, L) + 0.04) / 1.04);
      let gate = smoothstep(-wrapK, 0.3, nl);
      let dif = mix(lam, kk * (0.1 + 0.9 * lam) * 1.3, 0.3 * coh) * mix(gate, macroL, 0.35);
      let hv = normalize(L + V); let th = dot(ft, hv);
      let sheen = pow(sqrt(max(1.0 - th * th, 0.0)), mix(24.0, 60.0, damp)) * (0.012 + 0.03 * damp) * coh;
      let fwd = pow(saturate(dot(V, -L) * 0.5 + 0.5), 6.0) * pow(1.0 - saturate(dot(N, V)), 2.0) * (0.15 + 0.3 * loose);
      let tint = b.diffC * b.diffC / max(luma(b.diffC), 1e-3);
      let fib = (b.diffC / PI * dif * 1.05 + (b.diffC * 0.5 + 0.02) * sheen * gate + tint / PI * fwd * 0.6) * sun * b.contact;
      col = mix(base, fib, saturate(kF) * mix(0.6, 1.0, coh));
      col *= sh * 0.6;
    }
  }
  let li = lightAmbient(b, si, s);
  var am = bsdfAmbient(b, si, s, li);
  var turn = 1.0;
  if (F.probeMin.w > 0.5 && kTurn > 0.0) {
    let ps = probeFetch(si.wp - N * 0.3, N);
    let c0 = max(luma(ps.c0.rgb), 1e-4);
    let dirv = vec3f(luma(ps.cx.rgb), luma(ps.cy.rgb), luma(ps.cz.rgb)) / c0;
    let hz = vec3f(dirv.x, dirv.y * 0.5, dirv.z); let hl = length(hz);
    let dn = hz / max(hl, 0.25);
    turn = clamp(1.0 + 0.4 * kTurn * dot(dn, N), 0.65, 1.5);
  }
  var ind = am.ind * turn * srfNaveBarkQ.x;
  let rim = pow(1.0 - saturate(dot(N, V)), 3.0);
  ind += b.diffC * li.amb * rim * 0.25 * min(kF, 1.5) * s.ao;
  let sp = am.sp * mix(1.0, 0.5, saturate(kF) * (1.0 - damp));
  gInd = ind + sp * mix(0.3, 1.0, b.rough);
  gAlb = am.alb;
  if (F.tune.x > 0.5) { gInd = vec3f(0.0); if (F.tune.x < 1.5) { return ind; } return b.diffC * 0.5 / F.misc.x; }
  return col + ind + sp;
}
`;
