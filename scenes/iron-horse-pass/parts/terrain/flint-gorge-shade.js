//
//
import { PAL, v3, f4 } from './ledge/kit.js';
import { KEY, KEY_MIX, KEY_TURN } from './flint-gorge-frame.js';
import { WAS, wasTable } from './flint-gorge-cut.js';
import { JOIN_TUNE, joinWGSL } from './scarp4/mix-join-shade.js';

export const CRAG_TUNE = {
  cg: 0.92,
  csun: 1.0,
  cgrain: 0.8,
  camb: 1.3,
  ckey: 0.7,
  ccon: 1.15,
  cmoss: 0.9,
  cfill: 0.0,
  ctone: 1.1,
  cresp: 1.5,
  crel: 1.1,
  csh: 0.85,
  tg: 0.75,
  rg: 0.85,
  cdbg: 0,
  cdir: 0.5,
  fg: 0.62,
  ccalm: 0.95,
  fsun: 0.7,
  ...JOIN_TUNE,
};

//
//
const cutWGSL = (K, S) =>
  !S?.floor
    ? 'fn fgLift(p: vec3f) -> f32 { return 0.0; }\nfn fgOwn(p: vec3f) -> f32 { return 1.0; }'
    : /*wgsl*/ `
var<private> FG_WAS = array<f32, ${WAS.nx * WAS.nz}>(${wasTable(S.floor)
        .map((v) => v.toFixed(1))
        .join(',')});
fn fgLift(p: vec3f) -> f32 {
  let g = (p.xz - vec2f(${f4(WAS.x0)}, ${f4(WAS.z0)})) / ${f4(WAS.st)};
  if (g.x < 0.0 || g.y < 0.0 || g.x >= ${f4(WAS.nx - 1)} || g.y >= ${f4(WAS.nz - 1)}) { return 0.0; }
  let i = vec2i(g); let u = fract(g); let k = i.y * ${WAS.nx} + i.x;
  let w = mix(mix(FG_WAS[k], FG_WAS[k + 1], u.x), mix(FG_WAS[k + ${WAS.nx}], FG_WAS[k + ${WAS.nx + 1}], u.x), u.y);
  return max(w + 3.0 - p.y, 0.0) * smoothstep(-130.0, -115.0, w);
}
fn fgOwn(p: vec3f) -> f32 { return saturate(0.5 + (p.y - lgMapA(p.xz).y) / 2.5); }
`;
export const cragWGSL = (K, LK, S) => {
  const k = (n) => f4(K[n]);
  return (
    cutWGSL(K, S) +
    joinWGSL(K) +
    (S
      ? /*wgsl*/ `
@group(1) @binding(14) var fgA: texture_2d<f32>;
@group(1) @binding(15) var fgB: texture_2d<f32>;
const FG_INV = vec2f(${(1 / (S.W * S.px)).toFixed(7)}, ${(1 / (S.H * S.px)).toFixed(7)});
`
      : 'const FG_INV = CL_INV;\n') +
    /*wgsl*/ `
fn fgKey(T: vec3f, cn: vec3f) -> vec3f {
  let L = frame.sunDir.xyz;
  let lu = dot(L, T); let ln = dot(L, cn);
  let k = mix(vec3f(lu, L.y, max(ln, 0.2)), ${v3(KEY)}, ${f4(KEY_MIX)});
  var a = atan2(k.x, k.z) - atan2(lu, ln);
  a = clamp(atan2(sin(a), cos(a)), -${f4(KEY_TURN)}, ${f4(KEY_TURN)});
  let c = cos(a); let s = sin(a);
  return normalize(T * (lu * c + ln * s) + vec3f(0.0, L.y, 0.0) + cn * (ln * c - lu * s));
}

fn fgLight(alb: vec3f, p: vec3f, n: vec3f, bn: vec3f, Lk: vec3f, ao: f32, sky: f32, vis: f32) -> vec3f {
  let L = frame.sunDir.xyz;
  let nl = dot(n, Lk);
  let d = max(nl, 0.0) * mix(1.0, smoothstep(0.05, 0.6, nl) * 1.15, ${k('ckey')});
  let q = p + bn * 2.0 + vec3f(0.0, 1.0, 0.0);
  let lift = vec3f(0.0, fgLift(q + bn * 4.0), 0.0);
  var sun = terrainVisN(q + bn * 4.0 + lift, bn);
  if (lift.y > 0.0) { sun *= mix(1.0, fgOwn(q + bn * 3.0), saturate(lift.y / 4.0)); }
  sun = mjSun(sun, q, bn);
  if (sun > 0.001) { sun *= lgShadow(p + bn * 3.0 + L * 4.0 + vec3f(0.0, 1.0, 0.0), bn); }
  if (sun > 0.001) { sun *= dynShadow(p + bn * 0.1, bn) * steamShadow(q) * sunAtt(q); }
  let above = p.y - lgMapA(p.xz).z;
  let deepK = (1.0 - smoothstep(250.0, 600.0, length(p.xz))) * (1.0 - smoothstep(20.0, 110.0, above));
  var amb = lgAmb(p + lift, n, bn, sky) * ao * (1.0 + ${f4(LK.deep)} * deepK) * trainOcc(p, bn);
  amb = mix(amb, vec3f(dot(amb, vec3f(0.3, 0.55, 0.15))) * vec3f(1.04, 1.0, 0.97), 0.4);
  amb = mjAmb(amb, p, n, bn, sky, ao * (1.0 + ${f4(LK.deep)} * deepK));
  let key = frame.sunE.rgb * vec3f(0.93, 0.99, 1.08);
  // a weak key of the same bearing reaches faces the sun misses, so their masses still part into light and shade
  let fill = ${k('cfill')} * d * vis * (1.0 - saturate(sun * 1.5)) + mjFill(n, bn, Lk, sun * d, vis, ao);
  return alb * (key * (d * sun * vis * ${k('csun')} + fill) + amb) + mjGloss(p, n, amb, ao);
}

// lgLight for the floor and the rubble on it
fn fgFloor(alb: vec3f, p: vec3f, n: vec3f, gn: vec3f, bn: vec3f, ao: f32, sky: f32, vis: f32, wrap: f32) -> vec3f {
  let lift = fgLift(p);
  if (lift <= 0.0) { return lgLight(alb, p, n, gn, bn, ao, sky, 1.0, vis, wrap); }
  let L = frame.sunDir.xyz; let nl = dot(n, L); let up = vec3f(0.0, lift, 0.0);
  let d = max((nl + wrap) / (1.0 + wrap), 0.0) * smoothstep(-0.15, 0.1, dot(gn, L) + wrap);
  var sun = 0.0;
  if (d > 0.0) {
    let q = p + gn * 0.6 + vec3f(0.0, 0.4, 0.0);
    sun = terrainVisN(q + gn * 1.5 + up, gn) * mix(1.0, fgOwn(q + gn), saturate(lift / 4.0)) * vis;
    if (sun > 0.001) { sun *= lgShadow(p, gn); }
    if (sun > 0.001) { sun *= dynShadow(p + gn * 0.1, gn) * steamShadow(q) * sunAtt(q); }
  }
  let amb = lgAmb(p + up, n, bn, sky) * ao * (1.0 + ${f4(LK.deep)}) * trainOcc(p, gn);
  return alb * (frame.sunE.rgb * vec3f(0.93, 0.99, 1.08) * (d * sun * ${k('fsun')}) + amb);
}

fn fgShade(i: LgIn, uv: vec2f, gx: vec2f, gy: vec2f, tin: vec3f) -> vec3f {
  let p = i.p; let gn = i.n; let cn = normalize(vec3f(i.bn.x, 0.0, i.bn.z)); let fp = i.px;
  let T = normalize(vec3f(tin.x, 0.0, tin.z)); let B = vec3f(0.0, 1.0, 0.0);
  MJ_K = saturate(i.fresh); MJ_Y = p.y; MJ_B = normalize(cn - T * ((i.turf * 255.0 - 128.0) / 100.0) + vec3f(0.0, tin.y * 2.0, 0.0));
  let mk1 = MJ_K;
  let Lk = fgKey(T, cn);
  let q = uv * FG_INV;
  let a = textureSampleGrad(${S ? 'fgA' : 'clA'}, clS, q, gx * FG_INV * 0.8, gy * FG_INV * 0.8);
  let b = textureSampleGrad(${S ? 'fgB' : 'clB'}, clS, q, gx * FG_INV, gy * FG_INV);
  let sl = clDec(a.xy);
  let occ = a.z; let tone = (a.w - 0.5) * 2.0;
  let vis0 = mix(1.0, saturate(b.x * 1.03), ${k('csh')} * mix(1.0, ${k('jvis')}, mk1)); let moss = b.y; let soil = b.z;
  var n0 = normalize(cn - (T * sl.x + B * sl.y) * ${k('crel')});
  // where the panel runs edge-on (treads, returns) the mesh takes over
  let edgeOn = 1.0 - smoothstep(0.4, 0.65, dot(gn, cn));
  n0 = normalize(mix(n0, gn, edgeOn * 0.8));

  // detail of the shared granite, laid on the plane nearest the face so that nothing stretches
  let lim = fp * 4.0;
  let dx = i.dx * min(1.0, lim / max(length(i.dx), 1e-6)); let dy = i.dy * min(1.0, lim / max(length(i.dy), 1e-6));
  let nz = lgNoise(p / 23.0); let nb = lgNoise(p / 90.0 + 0.37); let nf = lgNoise(p / 5.0 + 0.61);
  let sn = normalize(mix(n0, gn, 0.5) + cn * 0.25 + nz.xyz * 0.05);
  var f0 = 0; var s0 = -9.0;
  for (var f = 0; f < 13; f++) { let s = dot(sn, LM_N[f]); if (s > s0) { s0 = s; f0 = f; } }
  let brk = saturate(i.dmg);
  let R = lmGet(f0, select(3, 0, brk + nz.x * 0.15 + edgeOn * 0.3 > 0.5), p * 1.15, dx * 1.15, dy * 1.15);
  let far = smoothstep(0.1, 0.35, fp);
  // the broad sound faces of the recomposed walls keep nearly all the grain of the corridors
  let calmK = ${S ? `mix(${k('ccalm')}, 1.0, saturate(brk * 2.5 + edgeOn))` : '1.0'};
  let mg = mix(1.0, ${k('jgrain')}, mk1); let mc1 = mix(1.0, ${k('jcon')}, mk1);
  var g2 = R.g * mg * ${k('cgrain')} * (0.9 + 0.3 * brk + 0.6 * edgeOn) * (1.0 + 0.5 * far) * calmK;
  var tv = mg * (R.a.z - 0.5) * 1.7 * (1.0 + 0.4 * far) * (1.0 + 0.4 * edgeOn) * mix(1.0, calmK, 0.6);
  var cav = R.a.w;

  let tw = 0.06 + fp * 0.35;
  let up = smoothstep(0.6, 0.85, n0.y + 0.08 * nz.x);
  let sk = lmC(0.5 + nf.x * 0.12 + tv * 0.5, saturate(max(soil, up * 0.4)), tw);
  if (sk > 0.0) {
    let sc = textureSampleGrad(lmT, lmS, p.xz * 0.06, 2, dx.xz * 0.06, dy.xz * 0.06);
    tv = mix(tv, (sc.z - 0.5) * 2.0, sk * 0.8); cav = mix(cav, sc.w, sk * 0.8);
    g2 = mix(g2, vec3f(sc.x - 0.5, 0.0, sc.y - 0.5) * 2.5, sk * 0.8);
  }
  g2 -= n0 * dot(g2, n0);
  let n = normalize(n0 - g2);

  var c = ${v3(PAL.mid)} * max(0.35, 1.0 + tone * ${k('ctone')} * (1.0 - 0.5 * edgeOn) + tv * 0.8 + nb.y * 0.05);
  c *= mix(vec3f(0.97, 1.0, 1.04), vec3f(1.03, 1.0, 0.97), saturate(0.5 + nb.x * 0.5 + tone * 0.6));
  c *= 1.0 - 0.25 * saturate(R.b.y) * (1.0 - up);
  c = mix(c, ${v3(PAL.scree)} * (1.0 + tv), sk * 0.7);

  let above = i.above;
  let low = 0.8 * (1.0 - smoothstep(0.3, 5.0 + nz.y * 1.5, above + nf.y)) * (1.0 - smoothstep(6.0, 16.0, lgMapA(p.xz).w));
  // on the lower walls spray soaks the rock beside the fall and drains down its hollows
  let soak = saturate(i.wet * ${k('jwet')} * 1.4 + (0.62 - occ) * 1.2 * saturate(i.wet * 2.0) + nz.x * 0.12 * saturate(i.wet * 3.0)) * mk1;
  MJ_W = soak;
  let wet = max(saturate(i.wet * 0.8) * (1.0 - mk1) + soak * 0.75, low * (1.0 - 0.4 * mk1));
  let scour = (1.0 - mk1) * saturate(i.wet * 1.3) * smoothstep(0.7, 0.95, occ) * smoothstep(3.0, 10.0, above);
  c *= mix(1.0, 0.65, wet * (1.0 - 0.6 * scour)) * (1.0 + 0.12 * scour);
  c *= clamp(1.0 + ((occ - 0.7) * 0.8 + (cav - 0.75) * 0.5) * ${k('ccon')} * mc1, 0.5, 1.25) * mix(1.0, ${k('jalb')}, mk1);

  let mk = saturate(max(moss, up * (0.1 + 0.4 * nz.y)) * 1.05) * (1.0 - 0.7 * wet) * smoothstep(1.0, 4.0, above) * ${k('cmoss')};
  let turf = lmC(0.5 + nf.z * 0.16 + nf.w * 0.1 + nz.y * 0.1 + tv * 0.6 + (R.b.z - 0.5) * 0.45, mk, tw);
  let mc = mix(${v3(PAL.turfDry)} * 0.9, vec3f(0.058, 0.064, 0.037), saturate(0.55 + 0.3 * nz.z)) * clamp(1.0 + tv * 1.6 + nf.y * 0.2, 0.5, 1.6);
  c = mix(c, mc, turf);

  let nl = dot(n0, Lk);
  let rise = max(nl, 0.0) * inverseSqrt(max(1.0 - nl * nl, 0.05));
  let sh = smoothstep(-0.05, 0.25, R.b.x * R.b.x * 2.5 * ${k('cgrain')} - 0.12 - max(rise, 0.3));
  let vis = vis0 * (1.0 - 0.45 * mg * sh * (1.0 - 0.5 * turf) * calmK);

  let oc = clamp(0.85 + (occ - 0.68) * 1.5 * ${k('ccon')} * mc1, 0.3, 1.25) * mix(clamp(cav * 1.3, 0.65, 1.15), 1.0, 1.0 - mc1);
  // sky from above and a soft key keep the masses readable in shade
  var resp = clamp(1.0 + dot(n - cn, normalize(Lk + vec3f(0.0, 0.8, 0.0))) * ${k('cresp')} * mc1, 0.4, 1.9);
  // form in shade: a fill from high on the sun's side, taken about its mean so that no stretch darkens overall
  let fd = normalize(vec3f(Lk.x, 0.0, Lk.z) + vec3f(0.0, 0.9, 0.0) - cn * 0.2);
  resp *= clamp(1.0 + ${k('cdir')} * (dot(n, fd) - dot(cn, fd) - 0.12), 0.6, 1.5);
  let nn = normalize(mix(n, n0, turf * 0.4));
  ${['', 'return vec3f(vis) * 0.3;', 'return vec3f(occ) * 0.3;', 'return vec3f(edgeOn, sk, turf) * 0.3;'][K.cdbg]}
  return fgLight(c * 0.8 * ${k('cg')} * ${f4(LK.gain)}, p, nn, cn, Lk, oc * resp * ${k('camb')} * mix(0.6, 1.0, i.ao), i.sky, vis);
}
`
  );
};
