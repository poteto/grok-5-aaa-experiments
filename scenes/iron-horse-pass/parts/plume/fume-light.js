import { FLM, flmWGSL } from './fume-light-transport.js';
import { WL, wlWGSL } from './wisp-light-ctl.js';
//
//
//
//
//
//
//

export const FL = {
  fLight: 1.0, //
  flKey: 1.0, //
  flMulti: 1.0, //
  flSky: 1.0, //
  flTrans: 1.0, //
  flSun: 0.6, //
  flUp: 1.0, //
  flRake: 0.8, //
  flReach: 1.0, //
  flSwell: 0.6, //
  flTermN: 1.4, //
  flKeepN: 1.0, //
  flCrown: 0.8, //
  flRoundN: 1.0, //
  flDeepN: 1.0, //
  flCrispN: 0.5, //
  flOpenN: 0.09, //
  flBias: -0.12, //
  flBiasN: 0.0, //
  flTerm: 0.9, //
  flShade: 0.46, //
  flShadeN: 0.53, //
  flMid: 0.74, //
  flLit: 0.925, //
  flRelN: 0.8, //
  flRelM: 0.9, //
  flRelF: 0.8, //
  flRelA: 1.0, //
  flOld: 0.3, //
  flOldN: 0.5, //
  flSoft: 0.0, //
  flMixN: 1.0,
  flMixM: 1.0,
  flMixF: 0.8, //
  flCool: 1.0, //
  flBounce: 1.0, //
  flRim: 1.0, //
  flAiry: 1.0, //
  flSoot: 0.7, //
  flVary: 1.0, //
  flBiasF: 0.0, //
  ...FLM,
  ...WL, //
  flDbg: 0, //
};
export const FL_LIVE = Object.keys(FL);

//
//
export const FL_KEYS = [
  [-40, 1, 1.1, 1, -0.05],
  [3, 1, 1.1, 1, -0.05],
  [5.5, 1, 1, 1, 0],
  [10, 1, 1, 1, 0],
  [14, 1, 1, 1, 0],
  [18, 1, 1, 1, 0],
  [22, 1, 1, 1, 0],
  [40, 1, 1, 1, 0],
];

const f = (v) => (+v).toFixed(4);
const keysWGSL = () => {
  const row = (r) => `vec4f(${[r[1], r[2], r[3], r[4] || 0].map(f).join(', ')})`;
  let s = `fn flKeys(te: f32) -> vec4f {\n  var o = ${row(FL_KEYS[0])};\n`;
  for (let i = 1; i < FL_KEYS.length; i++) {
    const a = FL_KEYS[i - 1],
      b = FL_KEYS[i];
    if (row(a) !== row(b)) s += `  o = mix(o, ${row(b)}, smoothstep(${f(a[0])}, ${f(b[0])}, te));\n`;
  }
  return s + '  return o;\n}\n';
};

//
const keyWGSL = (K) => /*wgsl*/ `
fn flKeyDir(rd: vec3f) -> vec3f {
  let k = normalize(frame.sunDir.xyz * ${K.flSun} + vec3f(0.0, ${K.flUp}, 0.0));
  return normalize(k - rd * dot(k, rd) * ${K.flRake} + vec3f(0.0, 1e-3, 0.0));
}
`;

//
export const flCauli = (code, K) => {
  const a = 'o.b = vec4f(th, r, L.root.w, 1.0);';
  if (!code.includes(a)) return code;
  return (
    code.replace(
      a,
      'o.b = vec4f(th, r, L.root.w, flCarry(p, rd, L.root, n0, L.n.xyz, lv, key, bn * bk_, crease, L.c));',
    ) +
    keyWGSL(K) +
    /*wgsl*/ `
fn flCarry(p: vec3f, rd: vec3f, root: vec4f, n0: vec3f, np: vec3f, lv: f32, key0: vec3f, bn: vec3f, crease: f32, lc: vec4f) -> f32 {
  if (${K.fLight} <= 0.0) { return 1.0; }
  let k = flKeyDir(rd);
  let q = (p - root.xyz) / max(root.w, 0.05);
  // the cluster's own crown, with a share of the lobe it was hit on
  // seen from above more crowns show, so the ramp is centred for the view
  let sub = normalize(n0 * mix(1.0, 0.6, step(1.5, lv)) + np * step(0.5, lv) * mix(0.5, 1.2, step(1.5, lv)) + vec3f(0.0, 1e-3, 0.0));
  var c = dot(q, k) * 1.0 + 0.75 * dot(sub, k) - 0.35 + 1.0 * clamp(rd.y, -0.3, 0.3);
  // up close each broad lobe turns as one rounded body under the light the lobes already carry
  let fy = length(vec3f(frame.viewProj[0].y, frame.viewProj[1].y, frame.viewProj[2].y));
  let nr = 1.0 - smoothstep(0.03, 0.052, length(pu.o.xyz - frame.camPos.xyz) * 2.0 / (720.0 * fy));
  if (nr > 0.0) {
    var kk = key0 - rd * dot(key0, rd) + vec3f(0.0, 0.25, 0.0);
    kk = kk - rd * dot(kk, rd) + vec3f(0.0, 0.02, 0.0); kk = kk / max(length(kk), 0.05);
    // curls ride on a broad lobe; find that lobe again so it turns as one body
    let curl = step(1.5, lv);
    let pr = max(lc.w, 0.02) * mix(1.0, mix(1.9, 2.6, step(2.5, lv)), curl);
    let pc = lc.xyz - np * lc.w * mix(1.3, 2.2, step(2.5, lv)) * curl;
    let o = (p - pc) / pr; let od = o - rd * dot(o, rd);
    let own = n0 - rd * dot(n0, rd);
    let qd = q - rd * dot(q, rd);
    let rn = 1.15 * dot(od, kk) + 0.5 * curl * dot(own, kk) + 0.4 * dot(qd, kk) + 0.25 * dot(bn, kk) - 0.32 - 0.25 * (crease - 0.3) * step(0.5, lv);
    c = mix(c, rn, nr);
  }
  c = select(clamp(c, -1.2, 1.2), 0.0, (bitcast<u32>(c) & 0x7f800000u) == 0x7f800000u);
  return 2.5 + c;
}
`
  );
};

export const flWGSL = (K, NS) => /*wgsl*/ `
const FLLW = vec3f(0.2126, 0.7152, 0.0722);
${keysWGSL()}${keyWGSL(K)}
// relief carried through the march: weighted log ratio of shaded to unshaded light, and weight
var<private> fumeRel: vec4f;
fn flStep(w: f32, J: vec3f, J0: vec3f) {
  if (${K.fLight} <= 0.0) { return; }
  fumeRel.x += w * clamp(log(max(J.g, 1e-4) / max(J0.g, 1e-4)), -1.5, 1.5); fumeRel.y += w;
}
fn flLobe(fe: f32, k: f32) { fumeRel.z = fe; fumeRel.w = k; }
// display value <-> exposed linear light, the inverse of the engine's view curve
fn flLin(v: f32) -> f32 { let y = pow(clamp(v, 0.02, 0.985), 2.2); let z = pow(max(pow(y, -0.85) - 1.0, 1e-4), -1.17647); return pow(z, 0.68966) / 1.6; }
fn flVal(x: f32) -> f32 { let z = pow(max(x, 1e-5) * 1.6, 1.45); let y = z * pow(1.0 + pow(z, 0.85), -1.17647); return pow(y, 0.4545); }
fn flE(l: vec3f) -> f32 { let g = toG(l); if (!inG(g)) { return 0.0; } return textureSampleLevel(dens, sLin, g, 0.0).x; }
fn flH(n: f32) -> f32 { return fract(sin(n * 127.1 + 3.7) * 43758.5453); }
// firing cycle over emission time: a burst builds over about a second and clears over the next two or three
fn flFire(te: f32) -> f32 {
  let x = te / 3.6 + 0.3 * sin(te * 0.37); let i = floor(x); let u = x - i;
  return (0.55 + 0.45 * flH(i)) * smoothstep(0.0, 0.3, u) * (1.0 - smoothstep(0.45, 1.0, u));
}
// Form of the billow the ray meets first among the heads: x place along k (-1..1), y presence, z nearness to its outline.
fn flSwells(l: vec3f, ld: vec3f, u: f32, k: vec3f) -> vec3f {
  let hr = pu.hrange[u32(clamp(u * ${NS}.0, 0.0, ${NS - 1}.0))];
  let i0 = u32(hr.x); let cnt = min(u32(hr.y), 16u);
  var s = 0.0; var e = 0.0; var ws = 1e-6; var acc = 0.0;
  for (var i = 0u; i < 16u; i++) {
    if (i >= cnt) { break; }
    let c = pu.heads[(i0 + i) * 2u]; let a = pu.heads[(i0 + i) * 2u + 1u];
    let sc = vec3f(1.0 / max(a.w, 0.8), 1.0, 1.0) / (c.w * 1.1);
    let r = (l - c.xyz) * sc; let dn = normalize(ld * sc);
    let al_ = dot(r, dn); let q = r - dn * al_;
    let dd = dot(q, q); if (dd > 3.0) { continue; }
    let v = exp(-1.4 * dd) * a.x * (1.0 - smoothstep(1.8, 3.0, dd)) * (1.0 - smoothstep(0.3, 1.0, a.y));
    // heads nearer the viewer and nearer the sample lead
    let w = v * v * v * exp(clamp(al_ * 1.2 - 0.8 * abs(al_), -4.0, 2.0)) * c.w;
    s += w * dot(q, k); e += w * sqrt(dd); ws += w; acc = max(acc, v);
  }
  return vec3f(clamp(1.3 * s / ws, -1.0, 1.0), smoothstep(0.05, 0.35, acc), e / ws);
}
${flmWGSL(K, NS)}${wlWGSL(K)}
// The light groups. key, multi, sky and trans are 0..1; form is -1 (underside) .. 1 (lit top).
struct FLG { key: f32, multi: f32, sky: f32, trans: f32, form: f32, thick: f32, billow: f32, broad: f32, rim: f32, sw: f32 };

// cls: share of billow form, shift and width of the terminator, share of near-view treatment
// bil: billow form carried from the lobe pass and its weight; rim: openness toward the sun on screen
fn flGroups(l: vec3f, l0: vec3f, ld: vec3f, R: f32, u: f32, al: f32, age: f32, rel: f32, open_: f32, cls: vec4f, solid: f32, bil: vec2f, rim: f32) -> FLG {
  var G: FLG;
  let L = ldir(frame.sunDir.xyz);
  let mu = dot(ld, L);
  let sp = spineAt(u);
  var k = ldir(flKeyDir(wdir(ld)));
  // in the rising column the key leans to the upwind side
  let colm = 1.0 - smoothstep(0.15, 0.9, age);
  k = normalize(k + vec3f(-0.9, 0.0, 0.0) * colm);
  let side = normalize(cross(k, ld) + vec3f(1e-4, 0.0, 0.0));
  let refd = 2.2 / max(R, 0.6);
  // mass on the lit and on the shaded side, at two scales
  var A = 0.0; var B = 0.0; var a1 = 0.0; var b1 = 0.0;
  let rc = R * ${K.flReach};
  var D = array<f32, 6>(0.18, 0.42, 0.75, 1.15, 1.65, 2.3);
  var Wt = array<f32, 6>(0.3, 0.4, 0.5, 0.6, 0.7, 0.8);
  for (var i = 0; i < 6; i++) {
    let o = k * D[i] * rc; let sd = side * (0.4 * D[i] * rc) * select(-1.0, 1.0, (i & 1) == 0);
    let ea = flE(l + o + sd); let eb = flE(l - o - sd);
    let ma = ea / (ea + refd) * Wt[i]; let mb = eb / (eb + refd) * Wt[i];
    A += ma; B += mb;
    if (i < 3) { a1 += ma; b1 += mb; }
  }
  let tot = A + B;
  let conf = smoothstep(0.05, 0.5, tot);
  let geo = clamp(dot(vec3f(0.0, l.yz - sp.xy), k) / (R * 1.2), -1.0, 1.0);
  let broad = mix(geo, (B - A) / (tot + 0.08), conf);
  let near_ = mix(geo, (b1 - a1) / (a1 + b1 + 0.06), conf);
  let sw = flSwells(l0, ld, u, k);
  G.sw = mix(near_, sw.x, sw.y);
  var swell = mix(near_, mix(0.5 * near_ + 0.6 * sw.x, 0.2 * near_ + 0.85 * sw.x - 0.1, cls.w), sw.y);
  swell = mix(swell, bil.x, bil.y);
  G.billow = swell; G.broad = broad;
  var form0 = 1.25 * (mix(broad, swell, saturate(${K.flSwell} * cls.x)) + ${K.flBias} + cls.y);
  // up close every billow runs its own ramp from crown to underside, shifted by its place in the body
  let own_ = 0.85 * ${K.flCrown} * swell + 0.85 * (broad - 0.4) + ${K.flBiasN};
  form0 = mix(form0, own_, cls.w);
  let form = clamp(form0 + rel, -1.4, 1.4);
  G.form = form;
  // thickness along the view
  var tv = flE(l);
  for (var i = 1; i < 4; i++) { let o = ld * (f32(i) * 0.45 * R); tv += flE(l + o) + flE(l - o * 0.6); }
  // lobes can stand outside the density volume; count them as solid
  G.thick = max(tv * 0.4 * R, 4.0 * solid);
  let thick = smoothstep(0.3, 4.0, G.thick);
  // optical depth toward the true sun, normalised
  var ts = 0.0;
  for (var i = 1; i < 4; i++) { let e = flE(l + L * (f32(i * i) * 0.35 * R)); ts += e / (e + refd); }
  let selfv = 1.0 - 0.4 * smoothstep(0.6, 2.6, ts);
  let back = smoothstep(0.0, 0.8, mu);
  // direct sun: a soft terminator across the body that keeps turning inside the lit side
  let tw = 0.55 * ${K.flTerm} * cls.z;
  let kt = smoothstep(0.15 - tw, 0.15 + tw, form);
  let kr = saturate(0.5 + 0.5 * (form - 0.15) / (tw * 2.0));
  G.key = mix(kt, kr, 0.1 + 0.4 * cls.w) * mix(1.0, selfv, 0.5 - 0.3 * cls.w);
  // multiply scattered sun: falls off slowly through the whole depth and gathers in thick steam
  let fm_ = mix(form0, form, 0.5);
  G.multi = mix(0.2 + 0.8 * smoothstep(-1.1, 0.8, fm_), 0.12 + 0.88 * saturate(0.5 + 0.42 * fm_), 0.4 + 0.6 * cls.w) * mix(0.85, 1.0, thick) * mix(1.0, 0.85 + 0.15 * selfv, back);
  // sky: open above, closed underneath
  G.sky = 0.5 + 0.5 * smoothstep(-1.0, 0.6, broad);
  // transmission: light thrown forward through thin vapor and along the sun-facing rim
  let thin = 1.0 - smoothstep(0.2, 0.8, al);
  let edge = max(0.8 * (1.0 - smoothstep(0.1, 1.2, G.thick)), 0.8 * open_);
  let face = smoothstep(-0.7, 0.6, dot(normalize(vec3f(0.0, l.yz - sp.xy) + vec3f(1e-3)), normalize(L + vec3f(0.0, 0.5, 0.0))));
  let ph = 0.2 + 0.8 * smoothstep(-0.4, 0.6, mu);
  let side_ = max(0.7 * face, smoothstep(-0.4, 0.6, form0));
  G.trans = saturate(max(thin * 0.8, edge * (1.0 - 0.7 * cls.w)) * ph * mix(0.25, 1.0, side_));
  // rim on the silhouette: the volume thins out toward the sun's side of the screen
  let ls = L - ld * mu + vec3f(0.0, 0.35, 0.0);
  let sd2 = normalize(ls - ld * dot(ls, ld) + vec3f(0.0, 1e-3, 0.0));
  let e1 = flE(l + sd2 * 0.35 * R); let e2 = flE(l + sd2 * 0.7 * R); let e0 = flE(l - sd2 * 0.3 * R);
  let vr = saturate(2.0 * (e0 - 0.5 * (e1 + e2)) / (e0 + 0.5 * refd) - 0.3) * (1.0 - smoothstep(0.0, 0.5 * refd, e2)) * smoothstep(0.3, 1.0, e0 / refd);
  G.rim = max(rim, 0.7 * vr * (1.0 - solid) * (1.0 - 0.5 * smoothstep(0.85, 0.98, al))) * smoothstep(0.12, 0.35, mu) * ${K.flRim};
  return G;
}

fn flComp(col: vec3f, al: f32, ro: vec3f, rd: vec3f, z: f32, pa: f32, fpos: vec2f, ka: vec4f, kb: vec4f, kcov: f32, src: vec3f, ww: f32) -> vec3f {
  if (${K.fLight} <= 0.0) { return col; }
  let o = flComp0(col, al, ro, rd, z, pa, fpos, ka, kb, kcov, src, ww);
  let b = bitcast<vec3u>(o) & vec3u(0x7f800000u);
  return finite3(select(clamp(o, vec3f(0.0), vec3f(200.0)), finite3(col), any(b == vec3u(0x7f800000u))));
}
fn flComp0(col: vec3f, al: f32, ro: vec3f, rd: vec3f, z: f32, pa: f32, fpos: vec2f, ka: vec4f, kb: vec4f, kcov: f32, src: vec3f, ww: f32) -> vec3f {
  if (${K.fLight} <= 0.0) { return col; }
  let ex = max(frame.tm.y, 0.05);
  let y0 = max(dot(col, FLLW), 1e-4);
  let v0 = flVal(y0 * ex);
  let p = ro + rd * z; let l0 = loc(p); let ld = ldir(rd);
  let u = toU(l0.x); let sp = spineAt(u); let fc = flowAt(u); let bd = bodyAt(u);
  let R = clamp(bd.x, 0.5, 10.0);
  let age = max(fc.w, 0.0);
  let work = saturate(2.0 * fc.x);
  // view class from the size of a pixel at the stack and the angle to the sun
  let fy = length(vec3f(frame.viewProj[0].y, frame.viewProj[1].y, frame.viewProj[2].y));
  let toS = pu.o.xyz - ro; let dS = length(toS);
  let pxm = dS * 2.0 / (720.0 * fy);
  let mid = smoothstep(0.03, 0.052, pxm); let far = smoothstep(0.11, 0.18, pxm); let nr = 1.0 - mid;
  let muS = dot(toS / max(dS, 1e-3), frame.sunDir.xyz);
  let front = smoothstep(0.3, 0.8, -muS);

  // relief group, kept near zero mean
  let piv = mix(mix(0.0, 0.55, mid), 0.3, far);
  let oldr = log(max(y0 * ex, 0.05)) - piv;
  var rel = 1.6 * (fumeRel.x / max(fumeRel.y, 1e-3) - mix(mix(0.0, 0.05, mid), 0.35, far)) + 0.15 * exp(-age / 1.5);
  var open_ = 0.0; var rim = 0.0; var bil = vec2f(0.0); var lobe = 0.0; var kr_ = 0.0; var occ = 0.0; var avg_ = 0.15; var rnd = 0.0; var slope = 0.0;
  var lb = l0;
  if (kcov > 0.01 && kb.w > 0.5) {
    let kd = vec2i(textureDimensions(kA));
    let rpx = clamp(kb.z * 0.6 / (kb.x * pa), 3.0, 48.0);
    var bs = 0.0; var bw = 0.0; var ns = ka.x; var nw = 1.0; var op = 0.0;
    var cs = kb.w - 2.5; var cw = 1.0;
    let rot = ign(fpos) * 6.2832;
    for (var j = 0; j < 10; j++) {
      let an = rot + f32(j) * 2.39996; let fr_ = 0.15 + 0.1 * f32(j);
      let q = clamp(vec2i(fpos + vec2f(cos(an), sin(an)) * rpx * fr_), vec2i(0), kd - 1);
      let a_ = textureLoad(kA, q, 0);
      bs += a_.x * a_.y; bw += a_.y;
      if (j < 3) {
        ns += a_.x * a_.y; nw += a_.y;
        let b_ = textureLoad(kB, q, 0);
        // ease the seam where two clusters meet
        let wj = a_.y * (1.0 - smoothstep(0.3, 1.2, abs(b_.x - kb.x) / kb.z)) * step(1.2, b_.w);
        cs += (b_.w - 2.5) * wj; cw += wj;
      }
      if (j < 6) { op += 1.0 - saturate(a_.y * 2.0); }
    }
    let avg = mix(0.15, bs / max(bw, 1e-3), saturate(bw / 4.0));
    avg_ = avg;
    open_ = smoothstep(0.3, 0.9, op / 6.0) * kcov;
    if (kb.w > 1.2) { bil = vec2f(cs / cw, fumeRel.w * mix(0.25, 0.9, nr)); }
    lb = mix(l0, loc(ro + rd * kb.x), kcov);
    // high-passed lobe relief
    let ks = mix(ka.x, ns / nw, ${K.flSoft} * nr);
    var kr = 1.5 * (ks - avg) + 0.5 * (avg - 0.15) + 0.4 * (fumeRel.z - 0.3 - 0.9 * (ka.x - 0.15));
    kr = select(kr * mix(0.85, 1.0, mid), kr, kr > 0.0);
    rel = mix(rel, kr, fumeRel.w); kr_ = (ka.x - avg) * fumeRel.w;
    // the full lobe shading
    let lf = fumeRel.z - 0.3 - 0.5 * ${K.flSoft} * (ka.x - ns / nw);
    lobe = select(lf / (1.0 - 0.9 * lf), lf, lf > 0.0) * fumeRel.w;
    // openness of the silhouette toward the sun's side of the screen
    let hp = ro + rd * kb.x;
    if (nr > 0.0) {
      // up close: the carried rounding eased only across seams, and shade where a nearer billow overlaps this one
      let q0 = frame.viewProj * vec4f(hp, 1.0); let q1 = frame.viewProj * vec4f(hp + flKeyDir(rd) * kb.z, 1.0);
      let up2 = normalize((q1.xy / q1.w - q0.xy / q0.w) * vec2f(0.5, -0.5) * vec2f(kd) + vec2f(0.0, -0.01));
      let cpx = clamp(kb.z / (kb.x * pa), 6.0, 90.0);
      var o_ = 0.0; var ow = 0.0; var rs = 0.0; var rw2 = 0.0; var sl = 0.0; var slw = 0.0;
      for (var j = 0; j < 12; j++) {
        let an = rot + f32(j) * 2.39996; let fr_ = 0.1 + 0.06 * f32(j);
        let dir = vec2f(cos(an), sin(an));
        let b_ = textureLoad(kB, clamp(vec2i(fpos + dir * cpx * fr_), vec2i(0), kd - 1), 0);
        let hit = b_.w > 0.5;
        let dd = (kb.x - b_.x) / kb.z;
        let wj = 0.6 + 0.6 * saturate(dot(dir, up2));
        o_ += wj * select(0.0, smoothstep(0.15, 0.7, dd) * (1.0 - smoothstep(1.2, 3.0, dd)), hit); ow += wj;
        if (b_.w > 1.2 && abs(dd) < 1.0) { rs += b_.w - 2.5; rw2 += 1.0; }
        // slope of the surface along the key at the scale of one lobe
        let sg = select(-1.0, 1.0, (j & 1) == 0);
        let fr2 = 0.08 + 0.03 * f32(j);
        let off = (up2 * sg + vec2f(-up2.y, up2.x) * 0.5 * sin(an)) * cpx * fr2;
        let b2 = textureLoad(kB, clamp(vec2i(fpos + off), vec2i(0), kd - 1), 0);
        let g2 = clamp(select(0.8, (b2.x - kb.x) / (fr2 * kb.z), b2.w > 0.5), -1.2, 1.2);
        sl += sg * g2; slw += 1.0;
      }
      occ = saturate(2.0 * o_ / ow) * fumeRel.w;
      slope = clamp(1.3 * sl / slw - 0.3, -1.0, 1.0) * fumeRel.w;
      if (kb.w > 1.2) { rnd = (cs / cw - 0.55 * rs / max(rw2, 1.0) * saturate(rw2 / 4.0)) * fumeRel.w; }
    }
    let sdir3 = normalize(frame.sunDir.xyz + vec3f(0.0, 0.35, 0.0));
    let c0 = frame.viewProj * vec4f(hp, 1.0); let c1 = frame.viewProj * vec4f(hp + sdir3 * kb.z * 0.5, 1.0);
    var s2 = (c1.xy / c1.w - c0.xy / c0.w) * vec2f(0.5, -0.5) * vec2f(kd);
    s2 = normalize(s2 + vec2f(0.0, -0.5));
    let t2 = vec2f(-s2.y, s2.x);
    var ro_ = 0.0;
    var rw_ = 0.0;
    for (var j = 0; j < 8; j++) {
      let fj = f32(j); let an = (fj - 3.5) * 0.62 + 0.3 * (rot - 3.14) * 0.3;
      let dir = s2 * cos(an) + t2 * sin(an); let rr = rpx * (0.2 + 0.13 * f32((j * 3) % 4));
      let a_ = textureLoad(kA, clamp(vec2i(fpos + dir * rr), vec2i(0), kd - 1), 0);
      let wj = 0.25 + 0.75 * saturate(0.3 + cos(an));
      ro_ += wj * (1.0 - saturate(a_.y * 1.5)); rw_ += wj;
    }
    rim = smoothstep(0.02, 0.42, ro_ / rw_) * kcov;
  }
  rel += mix(${K.flOldN}, ${K.flOld}, mid) * clamp(oldr - rel, -1.5, 1.5) * 0.5;
  // the thinning tail keeps less contrast
  let airy = saturate(${K.flAiry}) * max(smoothstep(mix(2.2, 3.5, mid) + 3.0 * far, mix(5.0, 7.0, mid) + 5.0 * far, age), smoothstep(0.0, 0.6, mixAt(u).x));
  let rg = mix(mix(${K.flRelN}, ${K.flRelM}, mid), ${K.flRelF}, far) * (1.0 - 0.3 * airy);
  rel = tanh(rel * 1.2) * rg;

  // steady the sample point: pull it part of the way toward the sheet through the spine
  let cs_ = vec3f(l0.x, sp.xy);
  let dzs = clamp(dot(cs_ - l0, ld), -1.5 * R, 1.5 * R);
  let l = l0 + ld * dzs * 0.5;
  let te = pu.o.w - age;
  let KY = flKeys(te);
  let kx = max(KY.y - 1.0, 0.0);
  let cls = mix(mix(vec4f(1.0, 0.0, ${K.flTermN}, 1.0), vec4f(0.9, -0.13 + 0.22 * front + KY.w, 1.0, 0.0), mid), vec4f(0.8, 0.05 + KY.w, 1.0, 0.0), far);
  let relN = mix(rel, lobe * ${K.flRelN} * 1.3, fumeRel.w * nr);
  let G = flGroups(l, lb, ld, R, u, al, age, relN, open_, cls, kcov * (1.0 - open_), bil, rim);
  let vis = terrainSunVis(p);

  let Rm = clamp(bd.x, 0.8, 16.0);
  let lm_ = l0 + ld * clamp(dot(cs_ - l0, ld), -2.0 * Rm, 2.0 * Rm) * 0.3;
  let agm = max(flowAt(toU(lm_.x)).w, 0.0);
  let upv = smoothstep(0.05, 0.2, toS.y / max(dS, 1e-3)) * far;
  let rfm = clamp(fumeRel.x / max(fumeRel.y, 1e-3) - 0.47 - 0.12 * upv, -0.8, 0.8);
  let rl = mix(1.2 * (rel - 0.22), 1.8 * rfm, far);
  let MS = flLight(lm_, ld, Rm, -${K.flLobeT} * rl - 0.8 * (G.sw - 0.15) - KY.w * 4.0 - ${K.flBiasF} * far - 0.4 * front * (1.0 - far), 0.98);
  // mix of the groups
  let gK = G.key * ${K.flKey} * vis; let gM = G.multi * ${K.flMulti} * mix(0.4, 1.0, vis); let gS = G.sky * ${K.flSky};
  let gT = G.trans * ${K.flTrans} * vis;
  var m = saturate(0.6 * gK + 0.32 * gM + 0.08 * gS);
  // light that travelled through the density joins the mix
  let tr = saturate(MS.sun * ${K.flKey} + MS.ms * ${K.flMulti}) * vis;
  let trm = pow(saturate((tr * (1.0 - ${K.flAmb}) + ${K.flAmb} * MS.sky * ${K.flSky}) * ${K.flExpo}), ${K.flGam});
  m = mix(m, mix(trm, smoothstep(0.15, 0.9, trm), 0.6), saturate(${K.flTr}) * MS.conf * (1.0 - 0.5 * upv));

  // authored response: shade, middle and lit tone
  let frM = front * (1.0 - far);
  let tS = mix(${K.flShadeN}, ${K.flShade}, mid) - 0.06 * far + 0.05 * frM; let tM = ${K.flMid} + 0.05 * far; let tL = ${K.flLit} + 0.008 * nr;
  var v = select(mix(tM, tL, (m - 0.5) * 2.0), mix(tS, tM, m * 2.0), m < 0.5);
  v = tM + (v - tM) * KY.y;
  // each billow keeps its own crown and underside inside both the lit and the shaded band
  let shadeK = 1.0 - smoothstep(0.15, 0.6, m);
  v += ${K.flCrown} * mix(0.03, 0.035, mid) * G.billow * (1.0 - 0.5 * airy);
  v += 0.07 * mid * (1.0 - 0.5 * upv) * clamp(MS.vert - 0.2, -1.0, 0.7);
  v += relN * ${K.flRelA} * (0.19 + 0.08 * frM) * mix(0.85, 1.0, smoothstep(0.1, 0.5, m));
  // up close the earlier shading carries the lobes; each lobe turns from crown to underside
  var vk = v0; var post = 0.0;
  if (nr > 0.0) {
    let kw_ = fumeRel.w;
    let young_ = 1.0 - 0.4 * smoothstep(3.5, 8.0, age);
    // rounding of the lobe in hand, or of the head outside the lobes
    let rn = mix(0.8 * G.sw, 1.4 * rnd + 0.3 * slope, kw_);
    let det = clamp(kr_, -0.8, 0.8);
    let upn = smoothstep(0.05, 0.22, toS.y / max(dS, 1e-3));
    // light that reached this part of the body; the neck above the stack stays light and broken
    let neck = 1.0 - smoothstep(0.4, 1.6, agm);
    let mf_ = clamp(2.0 * (MS.sun + MS.ms - 0.4) + ${K.flBiasN}, -1.2, 1.2) * ${K.flTrN} * (1.0 - 0.8 * neck);
    // the lobe shading before it was squeezed under the highlights
    let raw = clamp((ka.x - 0.3) * 1.2, -1.2, 1.2) * kw_;
    let x = rn + 0.9 * det + 0.2 * raw - 0.35 * occ + 0.1 * upn - 0.1;
    // level of the surroundings
    let lvl = v0 - 0.16 * det;
    let cw2 = mix(0.8, 0.35, saturate(${K.flCrispN}));
    let crn = smoothstep(0.3 - cw2, 0.3 + cw2, x + 0.5 * mf_);
    let turn = mix(clamp(x, -1.3, 1.3), crn * 1.7 - 0.85 + 0.3 * clamp(x - 0.35, -1.0, 1.0), 0.5 * saturate(${K.flCrispN}));
    // gather the surroundings toward one level, so every lobe shows its own turn
    var b0 = 0.78 + (lvl - 0.76) * (1.0 - 6.0 * ${K.flOpenN}) + 0.08 * upn + 0.03 * neck;
    let amp = 0.15 * ${K.flRoundN} * mix(0.65, 1.0, kw_);
    var vn = b0 + amp * turn + mix(0.13, 0.2, upn) * mf_ + mix(0.05, 0.16, upn) * clamp(MS.vert - 0.2, -1.0, 1.0) * (1.0 - neck) + 0.07 * upn * clamp(1.3 * (G.broad - 0.25), -1.0, 1.0) * (1.0 - neck);
    vn += ${K.flDeepN} * select(0.12, 0.05, det > 0.0) * det;
    vn -= 0.05 * ${K.flDeepN} * occ;
    // hold the deepest shade off black
    if (vn < 0.54) { vn = 0.54 + (vn - 0.54) * 0.7; }
    vk = mix(v0, vn, young_);
    // narrow creases between lobes survive inside the lit domes
    post = (0.10 * min(det, 0.0) + 0.04 * min(rn, 0.0)) * ${K.flDeepN} * kw_ * young_;
    v = mix(v, vk, ${K.flKeepN} * nr);
  }
  // soft light returned into the lower shade from below and through the thinner underside
  let low = smoothstep(-0.3, -1.0, G.broad) * 0.6 + 0.4 * smoothstep(-0.4, -1.0, G.billow);
  let bnc = ${K.flBounce} * shadeK * (0.03 * low + 0.025 * (1.0 - smoothstep(0.5, 4.0, G.thick)) + 0.02 * open_);
  v += bnc * (1.0 - 0.8 * nr);
  // airy tail
  v = mix(v, tM + 0.06 + (v - tM) * 0.75, airy * mix(1.0, 0.3, far) * (1.0 - nr) * (1.0 - saturate(2.0 * kx)));
  // transmission lifts thin vapor toward the lit tone
  v = mix(v, max(v, tL + 0.01), saturate(gT * mix(0.8, 0.2, nr) * (1.0 - saturate(1.5 * kx) * (1.0 - smoothstep(-0.2, 0.5, G.broad)))));

  // medium: warm grey soot in the young core, varying with firing along the trail
  // read on a steadier point and blurred along the trail, so overlapping billows show no seam
  let ls = l0 + ld * dzs * 0.8; let us = toU(ls.x + 0.5 * (ls.y - sp.x));
  let ags = max(0.5 * age + 0.5 * flowAt(us).w, 0.0); let tes = pu.o.w - ags;
  let fire = 0.5 * flFire(tes) + 0.25 * flFire(tes - 0.5) + 0.25 * flFire(tes + 0.5);
  let core = smoothstep(0.5, 0.98, al) * (1.0 - open_);
  let young = exp(-max(ags - 0.1, 0.0) / (0.7 + 1.1 * fire));
  let soot = saturate(${K.flSoot} * KY.z * young * (0.45 + 0.7 * fire) * mix(0.6, 1.0, core)) * work;
  v -= soot * mix(mix(0.02 * exp(-1.2 * ags), 0.15, mid), 0.1, far) * mix(0.4, 1.0, smoothstep(0.45, 0.8, v)) * (1.0 - 0.7 * nr * smoothstep(0.8, 0.9, v));
  let vary = (dAt(u).x * 0.6 + clamp(mixAt(u).z, -1.0, 1.0) * 0.5) * smoothstep(0.8, 2.5, age);
  v += ${K.flVary} * 0.03 * vary * (1.0 - 0.7 * nr);
  v *= KY.x;
  // stretches keyed for more contrast keep it through the later steps
  v -= kx * 0.15 * (1.0 - smoothstep(0.48, 0.72, v - 0.05 * relN)) * mid;
  // against the sun the thick core sits a touch lower, so the rim reads
  v -= 0.025 * ${K.flRim} * smoothstep(0.15, 0.4, muS) * smoothstep(0.85, 0.98, al) * smoothstep(0.75, 0.9, v) * (1.0 - far) * mid;
  // forward-scattered rim
  let gR = saturate(G.rim * ${K.flTrans}) * vis;
  v = mix(v, max(v, min(tL + 0.03 * mid, v + mix(0.3, 0.15, nr))), 0.9 * gR * mix(1.0, 0.6, nr) * mix(1.0, smoothstep(-0.3, 0.4, G.broad), saturate(2.5 * kx)));
  // shoulder that holds highlights under clipping, and a toe under the shade
  let kn = tL - mix(0.035, 0.045, nr);
  if (v > kn) { let e = v - kn; v = kn + e / (1.0 + e / (mix(0.055, 0.05, nr) + 0.02 * gR * mid)); }
  v += post * nr * smoothstep(0.75, 0.9, v);
  let toe = tS - 0.02 - 0.12 * nr - 0.3 * kx;
  if (v < toe) { let e = toe - v; v = toe - e / (1.0 + e / 0.13); }

  // colour of the mix
  let cK = vec3f(1.09, 1.0, 0.89); let cM = vec3f(1.01, 1.0, 0.99); let cS = mix(vec3f(1.0), vec3f(0.84, 0.975, 1.24), ${K.flCool}); let cT = vec3f(1.06, 1.0, 0.92);
  let wk = 1.6 * gK; let wm = 0.4 * gM; let wsk = 0.3 * gS; let wt = 0.8 * max(gT, gR);
  var ch = (cK * wk + cM * wm + cS * wsk + cT * wt) / (wk + wm + wsk + wt);
  ch = mix(ch, cS, 0.5 * (1.0 - smoothstep(tS, tM, v)));
  ch = mix(ch, vec3f(1.05, 0.995, 0.94), soot * 0.7);
  let ch0 = col / y0;
  ch = mix(ch0, ch, mix(0.7, 0.3, smoothstep(tM - 0.05, tL - 0.05, v)));
  // up close the earlier colour stays and only the shade cools
  let chn = ch0 * mix(vec3f(1.0), vec3f(0.92, 0.99, 1.11), ${K.flCool} * (1.0 - smoothstep(tS, tM + 0.04, v))) * mix(vec3f(1.0), vec3f(1.03, 1.0, 0.96), soot);
  ch = mix(ch, chn, nr);
  ch /= max(dot(ch, FLLW), 1e-3);

  if (${K.flDbg} > 0.5) {
    var dv = G.key; let di = i32(${K.flDbg} + 0.5);
    if (di == 2) { dv = G.multi; } if (di == 3) { dv = G.sky; } if (di == 4) { dv = G.trans; } if (di == 5) { dv = G.form * 0.5 + 0.5; } if (di == 6) { dv = relN + 0.5; } if (di == 7) { dv = m; } if (di == 8) { dv = soot; } if (di == 9) { dv = G.billow * 0.5 + 0.5; } if (di == 10) { dv = G.rim; } if (di == 11) { dv = bil.x * 0.5 + 0.5; } if (di == 12) { dv = bil.y; } if (di == 13) { dv = G.broad * 0.5 + 0.5; } if (di == 15) { dv = occ; } if (di == 16) { dv = G.sw * 0.5 + 0.5; } if (di == 17) { dv = ka.x * 0.5 + 0.5; } if (di == 18) { dv = fumeRel.z * 0.5 + 0.5; } if (di == 19) { dv = fumeRel.x / max(fumeRel.y, 1e-3) * 0.5 + 0.5; } if (di == 20) { dv = age / 20.0; } if (di == 21) { dv = rnd * 0.5 + 0.5; } if (di == 23) { dv = MS.sun + MS.ms; } if (di == 24) { dv = MS.tau / 8.0; } if (di == 25) { dv = MS.sky; } if (di == 27) { dv = MS.conf; } if (di == 28) { dv = MS.vert * 0.5 + 0.5; } if (di == 22) { dv = slope * 0.5 + 0.5; }
    return vec3f(flLin(0.1 + 0.8 * saturate(dv)) / ex);
  }
  let w = saturate(${K.fLight}) * mix(mix(${K.flMixN}, ${K.flMixM}, mid), ${K.flMixF}, far) * work;
  // keep the deepest shade the earlier light found
  v = mix(v, min(v, v0), 0.6 * smoothstep(0.0, 0.15, v - v0) * (1.0 - smoothstep(0.4, 0.6, v0)) * mid * (1.0 - 0.7 * gR) * (1.0 - 0.3 * airy));
  var vo = mix(v0, v, w);
  // far away the earlier light keeps its body and the broad form deepens it
  let fv = clamp(1.3 * (MS.vert - 0.2), -1.0, 0.8);
  vo += far * w * 0.10 * fv * (1.0 - smoothstep(0.88, 0.93, vo) * step(0.0, fv));
  // looking up under a distant trail its billows keep their scalloped relief against the sky
  vo += upv * w * 0.03 * clamp(G.form - 0.2, -0.8, 0.6);
  // hold the range of light to shade near that of sunlit steam in photographs
  let wq = saturate(${K.fLight}) * work;
  let lo_q = ${K.flLo} - 0.05 * smoothstep(0.1, 0.4, muS) + 0.005 * upv + 0.07 * frM;
  var vq = vo;
  if (vq < lo_q + 0.1) { let e = lo_q + 0.1 - vq; vq = lo_q + 0.1 - e / (1.0 + e / ${K.flToe}); }
  vo = mix(vo, vq, wq);
  var cho = mix(ch0, ch, w);
  if (${K.wlS} > 0.0) { let wl = wlLight(vo, cho, MS.tau, MS.conf, G.thick, al, open_, rim, G.broad, dot(rd, frame.sunDir.xyz), vis, age); cho = wl.xyz; vo = wl.w; }
  return cho * flLin(vo) / ex;
}
`;
