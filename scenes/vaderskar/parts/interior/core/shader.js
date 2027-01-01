import * as SUNL from './sun.js'; /*sunlight*/

const f = (x) => {
  const s = (+x).toFixed(6);
  return s;
};
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;

export const common = (G) => /* wgsl */ `
struct IU {
  sunM: mat4x4f,
  sun: vec4f,
  shadow: vec4f,
  gain: vec4f,
  misc: vec4f,
  win: array<vec4f, 12>,//
  wcol: array<vec4f, 4>,//
  src: array<vec4f, 4>,
  cBnc: vec4f,          // colour of bounced sun, w gain on all bounced light
  cSun: vec4f,
  tone: vec4f,
  resp: vec4f,
  lobe: vec4f,
  lobe2: vec4f,
  ext: vec4f,
  ext2: vec4f,
  ext3: vec4f,
  curve: vec4f,
  skyP: vec4f,
};
@group(1) @binding(0) var<uniform> U: IU;
@group(1) @binding(1) var tLM: texture_2d_array<f32>;
@group(1) @binding(2) var tSun: texture_depth_2d;
@group(1) @binding(3) var sCmp: sampler_comparison;
@group(1) @binding(4) var sClamp: sampler;
@group(1) @binding(5) var sWrap: sampler;
@group(1) @binding(6) var tAO: texture_2d<f32>;
@group(1) @binding(7) var tRV: texture_2d_array<f32>;

const I_O = ${v3(G.origin)}; const I_C = ${f(G.c)}; const I_S = ${f(G.s)};
const I_ROOM = ${v3(G.room)};
fn iToW(p: vec3f) -> vec3f { return I_O + vec3f(I_C * p.x + I_S * p.z, p.y, -I_S * p.x + I_C * p.z); }
fn iDirW(p: vec3f) -> vec3f { return vec3f(I_C * p.x + I_S * p.z, p.y, -I_S * p.x + I_C * p.z); }
fn iDirR(p: vec3f) -> vec3f { return vec3f(I_C * p.x - I_S * p.z, p.y, I_S * p.x + I_C * p.z); }
fn iToR(p: vec3f) -> vec3f { return iDirR(p - I_O); }
fn iChroma(c: vec3f, k: f32) -> vec3f { return max(mix(vec3f(vkLuma(c)), c, k), vec3f(0.0)); }
fn iSunC() -> vec3f { return frame.sunColor * U.cSun.rgb * param_sun(); }
fn iCh(rb: vec2f) -> vec3f { return vec3f(rb.x, max((1.0 - 0.2126 * rb.x - 0.0722 * rb.y) / 0.7152, 0.0), rb.y); }
fn iSunB(L1: vec4f, L4: vec4f) -> vec3f {
  return L1.a * iChroma(iCh(L4.zw), U.resp.w) * frame.sunColor * U.cBnc.rgb * param_sun() * U.cBnc.w * U.tone.y * param_bounce();
}
fn iBounce(L1: vec4f, L4: vec4f) -> vec3f {
  let c = L1.x * U.src[0].rgb + L1.y * U.src[1].rgb + L1.z * U.src[2].rgb;
  return c * iChroma(iCh(L4.xy), U.tone.w) * param_sky() * U.cBnc.w;
}
fn iCurveL(l: f32) -> f32 {
  let piv = U.misc.x * U.misc.y; let x = l / piv;
  var y = pow(x, U.misc.z) * (x / (x + U.curve.y)) * (1.0 + U.curve.y);
  y = y + U.tone.x * x / (x + 0.25) * 0.5;
  let k = U.tone.z; if (y > k) { y = k + k * log(1.0 + (y - k) / k); }
  return y * piv;
}
fn iCurve(E: vec3f) -> vec3f { let l = max(vkLuma(E), 1e-8); return E * (iCurveL(l) / l); }
fn iClip(p: vec3f) -> vec4f {
  var c = toClip(iToW(p));
  if (p.z > ${f(G.porchZ - 0.02)} && c.w > 0.3) { c.z *= c.w / (c.w - min(0.12, c.w * 0.3)); }
  return c;
}
`;

export const opaque = (G) =>
  common(G) +
  /* wgsl */ `
struct IM { alb: vec4f, p0: vec4f, p1: vec4f, p2: vec4f, p3: vec4f, p4: vec4f };
//
//
@group(2) @binding(0) var<uniform> M: IM;
@group(2) @binding(1) var tC: texture_2d<f32>;
@group(2) @binding(2) var tN: texture_2d<f32>;
@group(2) @binding(3) var tD: texture_2d<f32>;

struct VO { @builtin(position) clip: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) uv: vec4f, @location(3) col: vec4f, @location(4) t: vec4f,
  @location(5) l0: vec4f, @location(6) l1: vec4f, @location(7) l2: vec4f, @location(8) l3: vec4f, @location(9) occ: f32, @location(10) l4: vec4f, @location(12) sl: vec3f };
//
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) col: vec4f, @location(4) t: vec4f, @location(5) lm: vec2f) -> VO {
  var o: VO; o.clip = iClip(p); o.p = p; o.n = n; o.uv = vec4f(uv, lm); o.col = col; o.t = t;
  if (lm.x < 0.0) {
    let q = vec2f(-lm.x, lm.y);
    let c = vec2i(q * vec2f(textureDimensions(tLM)));
    o.l0 = textureLoad(tLM, c, 0, 0); o.l1 = textureLoad(tLM, c, 1, 0); o.l2 = textureLoad(tLM, c, 2, 0); o.l3 = textureLoad(tLM, c, 3, 0); o.l4 = textureLoad(tLM, c, 4, 0);
    o.occ = textureLoad(tAO, vec2i(q * vec2f(textureDimensions(tAO))), 0).r;
    o.sl = slFetch(q);
  }
  return o;
}

${SUNL.wgsl()}

fn iSunVis(p: vec3f, gn: vec3f, px: vec2f) -> f32 {
  if (U.sun.w < 0.5) { return 0.0; }
  let q = (U.sunM * vec4f(p + gn * 0.004, 1.0)).xyz;
  let uv = q.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || q.z > 1.0) { return 0.0; }
  let z = q.z - 0.004 / U.shadow.z;
  let dim = vec2f(textureDimensions(tSun));
  let rot = frameNoise(px) * 6.2831853; let cs = cos(rot); let sn = sin(rot); let R = mat2x2f(cs, sn, -sn, cs);
  //
  let search = 0.05 / U.shadow.y; var bs = 0.0; var bn = 0.0;
  for (var i = 0; i < 8; i++) {
    let a = f32(i) * 2.39996; let r = sqrt((f32(i) + 0.5) / 8.0) * search;
    let s = uv + R * vec2f(cos(a), sin(a)) * r;
    let d = textureLoad(tSun, vec2i(clamp(s * dim, vec2f(0.0), dim - 1.0)), 0);
    if (d < z) { bs += d; bn += 1.0; }
  }
  if (bn == 0.0) { return textureSampleCompareLevel(tSun, sCmp, uv, z); }
  let dist = (z - bs / bn) * U.shadow.z;
  let rad = clamp(dist * 0.0047 * U.shadow.w / U.shadow.y, U.shadow.x * (1.0 + U.shadow.w), search);
  var s = 0.0;
  for (var i = 0; i < 16; i++) {
    let a = f32(i) * 2.39996; let r = sqrt((f32(i) + 0.5) / 16.0) * rad;
    s += textureSampleCompareLevel(tSun, sCmp, uv + R * vec2f(cos(a), sin(a)) * r, z);
  }
  return s / 16.0;
}

// Share of a soft lobe around r that falls inside window k. w = angular half width.
fn iCdf(x: f32) -> f32 { return 0.5 + 0.5 * x / sqrt(1.0 + x * x); }
fn iWinSpec(k: i32, p: vec3f, r: vec3f, w: vec2f, wide: f32) -> f32 {
  let c = U.win[k * 3]; let rt = U.win[k * 3 + 1]; let n = U.win[k * 3 + 2];
  let dn = dot(r, n.xyz); if (dn > -0.03) { return 0.0; }
  let t = dot(c.xyz - p, n.xyz) / dn; if (t <= 0.0) { return 0.0; }
  let h = p + r * t - c.xyz; let q = vec2f(dot(h, rt.xyz), h.y); let e = vec2f(c.w * wide, rt.w);
  //
  let s = max(w * t / max(-dn, 0.25), vec2f(0.01));
  let cx = iCdf((e.x - q.x) / s.x) - iCdf((-e.x - q.x) / s.x);
  let cy = iCdf((e.y - q.y) / s.y) - iCdf((-e.y - q.y) / s.y);
  return cx * cy * n.w * smoothstep(0.03, 0.2, -dn);
}

//
//
fn iWinGGX(k: i32, p: vec3f, n: vec3f, v: vec3f, a: vec2f, f0: f32, vis: f32) -> f32 {
  let c = U.win[k * 3]; let rt = U.win[k * 3 + 1]; let wn = U.win[k * 3 + 2];
  let toC = c.xyz - p; let dc = -dot(toC, wn.xyz); if (dc < 0.05) { return 0.0; }
  var lo = vec4f(vis); var hi = vec4f(vis);
  if (k < 3 && p.z < I_ROOM.z) {
    let uv = p.xz / (2.0 * I_ROOM.xz) + 0.5;
    lo = textureSampleLevel(tRV, sLinear, uv, k * 2, 0.0); hi = textureSampleLevel(tRV, sLinear, uv, k * 2 + 1, 0.0);
    if (dot(lo + hi, vec4f(1.0)) < 0.004) { return 0.0; }
  } else if (vis < 0.003) { return 0.0; }
  let nv = max(dot(n, v), 0.02);
  let dist2 = max(dot(toC, toC), 0.1);
  //
  let sp = c.w * 0.2 / sqrt(dist2);
  let al = sqrt(a * a + vec2f(sp * sp * 0.5)); let a2 = al.x * al.y;
  let area = 4.0 * c.w * rt.w / 18.0;
  let gv = sqrt(nv * nv * (1.0 - a2) + a2);
  var sum = 0.0;
  for (var j = 0; j < 18; j++) {
    let g = vec2f((f32(j % 6) + 0.5) / 6.0, (f32(j / 6) + 0.5) / 3.0);
    let row = mix(lo, hi, saturate(g.y * 2.0 - 0.5));
    let cx = clamp(g.x * 4.0 - 0.5, 0.0, 3.0); let ci = min(i32(cx), 2);
    let seen = mix(row[ci], row[ci + 1], cx - f32(ci));
    if (seen < 0.002) { continue; }
    var l = toC + rt.xyz * ((g.x * 2.0 - 1.0) * c.w) + vec3f(0.0, (g.y * 2.0 - 1.0) * rt.w, 0.0);
    let l2 = max(dot(l, l), 0.05); l *= inverseSqrt(l2);
    let nl = dot(n, l); let cl = -dot(l, wn.xyz);
    if (nl <= 0.0 || cl <= 0.0) { continue; }
    let h = normalize(l + v); let nh = max(dot(n, h), 0.0); let vh = saturate(dot(v, h));
    let hx = (h.x - n.x * nh) / al.x; let hz = (h.z - n.z * nh) / al.y;
    let q = hx * hx + hz * hz + nh * nh;
    let D = 1.0 / (3.14159265 * a2 * q * q);
    let V = 0.5 / (nl * gv + nv * sqrt(nl * nl * (1.0 - a2) + a2));
    let m = 1.0 - vh; let F = f0 + (1.0 - f0) * m * m * m * m * m;
    let rad = mix(U.skyP.z, max(U.skyP.x + U.skyP.y * min(max(l.y, 0.0), 0.5), 0.0), smoothstep(-0.03, 0.05, l.y));
    sum += D * V * F * nl * cl * area / l2 * rad * seen;
  }
  return min(sum, U.skyP.x + U.skyP.y);
}

fn wn_open(k: i32) -> f32 { return U.win[k * 3 + 2].w; }

fn iBoards(p: vec3f, n: vec3f, uv: vec2f) -> vec2f {
  let w = M.p2.x; let mode = M.p2.y;
  var x = p.x; var y = p.z;
  if (mode > 1.5) { x = uv.x * 8.92; y = uv.y * 2.5; }
  else if (abs(n.y) < 0.5) { if (mode < 0.5) { x = p.y; y = p.x + p.z; } else { x = select(p.z, p.x, abs(n.z) > 0.5); y = p.y; } }
  else if (mode < 0.5) { x = p.z; y = p.x; }
  let b = floor(x / w); let fx = fract(x / w);
  let hsh = vkHash2(vec2i(i32(b), 7));
  let edge = min(fx, 1.0 - fx) * w;
  return vec2f(0.9 + 0.2 * hsh, smoothstep(0.0, 0.006, edge));
}

@fragment fn fs(i: VO, @builtin(front_facing) front: bool) -> SurfaceOut {
  let wp = iToW(i.p);
  var gn = normalize(i.n);
  let eye = iToR(frame.camPos); let v = normalize(eye - i.p);
  var alb = M.alb.rgb * i.col.rgb; var rough = M.p0.x; var metal = M.p0.y; var ao = i.col.a; var n = gn; var alpha = 1.0;
  let dpx = dpdx(i.uv.xy); let dpy = dpdy(i.uv.xy);
  if (M.p1.x > 0.5) {
    var c: vec4f; var nm: vec4f; var d: vec4f;
    if (M.p1.y > 0.5) { c = textureSampleGrad(tC, sWrap, i.uv.xy, dpx, dpy); nm = textureSampleGrad(tN, sWrap, i.uv.xy, dpx, dpy); d = textureSampleGrad(tD, sWrap, i.uv.xy, dpx, dpy); }
    else { c = textureSampleGrad(tC, sClamp, i.uv.xy, dpx, dpy); nm = textureSampleGrad(tN, sClamp, i.uv.xy, dpx, dpy); d = textureSampleGrad(tD, sClamp, i.uv.xy, dpx, dpy); }
    if (M.p1.z > 0.5) { alpha = c.a; if (alpha < M.alb.a) { discard; } }
    alb *= c.rgb; rough *= d.x; ao *= d.y; if (M.p2.z > 0.5) { metal = max(metal, d.w); }
    let xy = (nm.xy * 2.0 - 1.0) * M.p0.z * param_relief();
    let tn = vec3f(xy, sqrt(max(1.0 - dot(xy, xy), 0.05)));
    let T = normalize(i.t.xyz - gn * dot(gn, i.t.xyz) + vec3f(1e-6, 0.0, 0.0)); let Bt = cross(gn, T) * i.t.w;
    n = normalize(T * tn.x + Bt * tn.y + gn * tn.z);
  } else if (M.p2.x > 0.0) {
    let b = iBoards(i.p, gn, i.uv.xy); alb *= b.x * mix(0.6, 1.0, b.y);
  }
  if (!front && dot(gn, v) < 0.0) { gn = -gn; n = -n; }
  alb *= param_albedo();
  rough = clamp(rough * param_roughness(), 0.05, 1.0);
  ao = saturate(mix(1.0, ao, param_occlusion()));

  //
  var L0 = i.l0; var L1 = i.l1; var L2 = i.l2; var L3 = i.l3; var L4 = i.l4; var occ = i.occ;
  if (i.uv.z >= 0.0) {
    L0 = textureSampleLevel(tLM, sLinear, i.uv.zw, 0, 0.0);
    L1 = textureSampleLevel(tLM, sLinear, i.uv.zw, 1, 0.0);
    L2 = textureSampleLevel(tLM, sLinear, i.uv.zw, 2, 0.0);
    L3 = textureSampleLevel(tLM, sLinear, i.uv.zw, 3, 0.0);
    L4 = textureSampleLevel(tLM, sLinear, i.uv.zw, 4, 0.0);
    occ = textureSampleLevel(tAO, sLinear, i.uv.zw, 0.0).r;
  }
  let sunC = iSunC();
  let tilt = n - gn; let rg = U.resp.x * M.p4.y * param_relief();
  //
  var Ed = vec3f(0.0); var relief = 1.0; var rsum = 0.0; var wsum = 1e-9;
  for (var k = 0; k < 4; k++) {
    let l = normalize(U.win[k * 3].xyz - i.p);
    let e = L0[k] * U.src[k].rgb;
    let x = dot(tilt, l) / max(dot(gn, l), 0.35) * rg;
    let rr = exp(0.7 * tanh(x / 0.7));
    Ed += e * rr; let w = vkLuma(e); rsum += w * rr; wsum += w;
  }
  Ed *= param_sky();
  let Edoor = L0.a * U.src[3].rgb * param_sky();
  let Es = iSunB(L1, L4);
  var Ei = iBounce(L1, L4) + Es;
  //
  let D = L2.xyz;
  let dl = length(D);
  var rb = 1.0;
  if (dl > 0.01) {
    let Dd = D / dl; let k = min(dl * 1.8, 1.0);
    let tg = Dd - gn * dot(gn, Dd); let tl = length(tg);
    let x = dot(tilt, tg / max(tl, 0.05)) * max(tl, 0.6) * 1.6 * k * rg;
    rb = exp(0.6 * tanh(x / 0.6));
    Ei *= rb;
  }
  { let w = vkLuma(Ei); relief = (rsum + w * rb) / (wsum + w); }
  let isFloor = M.p3.w * smoothstep(0.7, 0.95, gn.y);
  //
  var slT = slTerms(i.uv.zw, i.sl);
  if (U.misc.w < 0.5) { slT = vec3f(occ, 1.0, 1.0); }
  let kd = slContactD(slT, U.resp.z); let ki = slContactC(slT, alb, U.resp.y);
  let Eraw = Ed * kd + Ei * ki;
  let E = iCurve(Eraw);
  let tk = vkLuma(E) / max(vkLuma(Eraw), 1e-8);
  let nv0 = dot(n, v); if (nv0 < 0.03) { n = normalize(n + v * (0.03 - nv0)); }
  let nv = max(dot(n, v), 1e-3);
  let f0 = mix(vec3f(M.p1.w), alb, metal);
  let diff = alb * (1.0 - metal);

  //
  var direct = vec3f(0.0); var sv = 0.0;
  if (slOn()) {
    if (dot(gn, U.sun.xyz) > 0.0) { sv = slSunVis(i.p, gn, i.clip.xy); if (sv > 0.0) { direct = slSun(i.p, gn, n, v, diff, f0, rough, ao, sunC, sv, E); } }
  } else {
  let nl = dot(n, U.sun.xyz);
  if (nl > 0.0 && dot(gn, U.sun.xyz) > 0.0) {
    sv = iSunVis(i.p, gn, i.clip.xy);
    if (sv > 0.0) {
      //
      let x = 0.4 * vkLuma(sunC) * 0.6 * U.gain.x * U.gain.y;
      let k = U.cSun.w / (U.cSun.w + x);
      direct = (diff * nl + ggxSpecular(n, v, U.sun.xyz, max(rough, 0.35), f0) * 0.6) * sunC * sv * 0.88 * k;
    }
  }
  }

  // indirect
  let fe = envBRDF(f0, rough, nv);
  let worn = M.p4.x * smoothstep(0.35, 0.8, gn.y) * (0.25 + 0.75 * (1.0 - smoothstep(0.5, 0.72, rough)));
  let r = reflect(-v, normalize(mix(n, gn, M.p4.x * 0.5)));
  let ow = 0.02 + rough * rough * 0.9;
  let pw = 0.12 + rough * 0.3;
  let lw = mix(vec2f(ow), vec2f(pw * 1.6, pw * 1.3), M.p4.x * step(0.01, worn));
  let fade = max(worn, (1.0 - smoothstep(0.55, 0.9, rough)) * U.lobe.y);
  var ws = vec3f(0.0); var cover = 0.0;
  let q1 = 1.0 - nv; let q5 = q1 * q1 * q1 * q1 * q1;
  let so = saturate(pow(nv + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao);
  var sh = vec3f(0.0); var amb = fe * E;
  if (isFloor > 0.5) {
    //
    let mr = clamp(M.p4.w, 0.3, 0.9); let fr = clamp((mr + (rough - mr) * U.curve.x) * U.lobe.z, 0.25, 1.0); let al = fr * fr;
    let up = vec3f(0.0, 1.0, 0.0);
    let lean = (gn - up) * U.lobe2.z + (n - gn) * U.lobe2.x;
    let fn_ = normalize(up + clamp(vec3f(lean.x, 0.0, lean.z), vec3f(-0.15), vec3f(0.15)));
    for (var k = 0; k < 4; k++) {
      ws += iWinGGX(k, i.p, fn_, v, vec2f(al, al * U.lobe2.w), 0.04, L3[k]) * U.src[k].rgb * U.wcol[k].w;
    }
    let tone = clamp(vkLuma(alb) / max(M.p4.z, 0.02), 0.3, 2.0);
    let board = exp(0.6 * tanh(log(tone) * U.lobe2.y / 0.6));
    sh = ws * param_sky() * U.lobe.x * param_sheen();
    //
    let e0 = max(vkLuma(Eraw), 1e-8); let s0 = max(vkLuma(sh), 1e-9) / 0.4;
    sh *= max(iCurveL(e0 + s0) - iCurveL(e0), 0.0) / s0;
    sh *= board * ao * kd;
    amb *= U.lobe.w * board;
  } else {
    if (fade > 0.0) {
      for (var k = 0; k < 4; k++) {
        let vis = L3[k];
        if (vis > 0.003) {
          let c = iWinSpec(k, i.p, r, lw, 1.0) * fade * vis / wn_open(k);
          ws += c * vkLuma(U.wcol[k].rgb) * U.src[k].rgb * param_sky();
          cover += c;
        }
      }
    }
    let fP = 0.6 * (0.03 + 0.4 * q5 + 0.12 * q1 * q1) * ao;
    let F = mix(fe, max(fe, vec3f(fP)), worn);
    sh = F * ws * tk * param_sheen() * kd;
    amb *= 1.0 - saturate(cover);
  }
  let spec = (amb + sh) * so;
  var ind = diff * E * (1.0 - fe) * ao + spec;
  if (M.p0.w > 0.0) { let q = q1 * q1; ind += (diff + 0.04) * E * M.p0.w * q * q * ao; }
  var col = direct + ind + M.p3.rgb;
  let dbg = i32(U.gain.w);
  if (dbg == 13) { col = 0.5 * ki / (frame.exposure * U.gain.x); }
  if (dbg == 1) { col = alb / (frame.exposure * U.gain.x); }
  else if (dbg == 2) { col = (n * 0.5 + 0.5) / (frame.exposure * U.gain.x); }
  else if (dbg == 3) { col = 0.4 * (E + direct / max(diff, vec3f(0.05))); }
  else if (dbg == 14) { col = 0.4 * E; }
  else if (dbg == 4) { col = 0.4 * Ed; }
  else if (dbg == 5) { col = 0.4 * Es; }
  else if (dbg == 6) { col = vec3f(rough) / (frame.exposure * U.gain.x); }
  else if (dbg == 7) { col = spec; }
  else if (dbg == 8) { col = vec3f(occ * occ) / (frame.exposure * U.gain.x); }
  else if (dbg == 9) { col = 0.4 * Ei; }
  else if (dbg == 10) { col = 0.4 * Edoor; }
  else if (dbg == 12) { col = vec3f(0.5 * L3.x) / (frame.exposure * U.gain.x); }
  else if (dbg == 11) { col = vec3f(0.3 * relief * relief) / (frame.exposure * U.gain.x); }
  let share = vkLuma(direct) / max(vkLuma(col), 1e-6);
  var o = col * U.gain.x;
  if (dbg == 0) {
    //
    let l = max(vkLuma(o) * frame.exposure, 1e-6); let t0 = U.curve.w;
    if (l > t0) { let x = (l - t0) / U.curve.z; o *= (t0 + U.curve.z * x / (1.0 + x)) / l; }
  }
  if (U.ext3.y > 0.5 && dbg == 0) { let l = max(vkLuma(o) * frame.exposure, 1e-6); o *= clamp(pow(l / 0.25, U.ext3.x - 1.0), 0.4, 2.5); }
  return makeOutputLit(o, 1.0, wp, wp, 0.0, share);
}
`;

export const glass = (G) =>
  common(G) +
  /* wgsl */ `
struct GO {
  @builtin(position) clip: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) uv: vec4f, @location(3) col: vec4f
};
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) col: vec4f, @location(5) lm: vec2f) -> GO {
  var o: GO; o.p = p; o.n = n; o.uv = vec4f(uv, lm); o.col = col;
  if (col.a < -0.5) { o.clip = vec4f(p.xy, 1.0, 1.0); } else { o.clip = iClip(p); }
  return o;
}
fn iOutside(uv: vec2f) -> bool {
  let d = sceneDepthRaw(uv); if (d <= 0.0) { return true; }
  let q = iToR(worldFromDepth(uv, d));
  let g = ${f(G.wall + 0.03)};
  if (abs(q.x) < I_ROOM.x + g && abs(q.z) < I_ROOM.z + g && q.y > -0.2 && q.y < I_ROOM.y + 0.25) { return false; }
  if (abs(q.x) < ${f(G.porch[0] + 0.15)} && q.z > ${f(G.porchZ - 0.1)} && q.z < ${f(G.porch[1] + 0.16)} && q.y > -0.2 && q.y < ${f(G.porch[2] + 0.15)}) { return false; }
  return true;
}
fn iGrade(c: vec3f) -> vec3f {
  let l = max(vkLuma(c), 1e-5);
  let x = l / U.ext.x;
  let y = U.ext.y * pow(x, U.ext2.w);
  let t = iChroma(c / l, U.ext.z) * U.ext2.rgb;
  return t * min(y, 12.0) / U.gain.y;
}
fn iStandView(d: vec3f) -> vec3f {
  let up = smoothstep(-0.05, 0.12, d.y);
  let sky = skyRadiance(normalize(vec3f(d.x, max(d.y, 0.05), d.z)));
  let gnd = vec3f(0.10, 0.12, 0.05) * (frame.skyColor + frame.sunColor * 0.45);
  return mix(gnd, sky, up);
}
@fragment fn fs(i: GO) -> SurfaceOut {
  let suv = screenUV(i.clip);
  if (i.col.a < -0.5) {
    let eye = iToR(frame.camPos); let dw = viewRay(suv); let d = iDirR(dw);
    let wp = frame.camPos + dw * 10.0;
    if (iOutside(suv)) { return makeOutputEx(iGrade(sceneColor(suv)), 1.0, wp, wp, 0.0); }
    var glow = vec3f(0.0);
    if (U.ext.w > 0.0) {
      for (var k = 0; k < 4; k++) {
        let c = U.win[k * 3]; let rt = U.win[k * 3 + 1]; let n = U.win[k * 3 + 2];
        let dn = dot(d, n.xyz); if (dn > -0.05) { continue; }
        let t = dot(c.xyz - eye, n.xyz) / dn; if (t <= 0.0) { continue; }
        let h = eye + d * t - c.xyz; let q = vec2f(dot(h, rt.xyz), h.y); let e = vec2f(c.w, rt.w);
        let rad = U.ext3.z * t + 0.01;
        let od = length(max(abs(q) - e, vec2f(0.0)));
        if (od > rad * 8.0) { continue; }
        let fall = (exp(-od / rad) * 0.75 + exp(-od / (rad * 3.0)) * 0.25) * (1.0 - smoothstep(rad * 5.0, rad * 8.0, od));
        let base = clamp(q, -e * 0.85, e * 0.85);
        var seen = 0.0;
        for (var j = 0; j < 6; j++) {
          let a = f32(j) * 2.39996; let o = vec2f(cos(a), sin(a)) * (0.12 + 0.1 * f32(j)) * min(e.y, rad * 2.0 + 0.1);
          let s = clamp(base + o, -e * 0.9, e * 0.9);
          let sp = c.xyz + rt.xyz * s.x + vec3f(0.0, s.y, 0.0);
          let cc = toClip(iToW(sp));
          if (cc.w > 0.0) {
            let u2 = cc.xy / cc.w * vec2f(0.5, -0.5) + 0.5;
            if (all(u2 > vec2f(0.0)) && all(u2 < vec2f(1.0))) {
              if (U.gain.z > 0.5 || sceneDepth(u2) > cc.w - 0.1) { seen += 1.0 / 6.0; }
            }
          }
        }
        glow += U.ext2.rgb * fall * seen;
      }
    }
    return makeOutputEx(glow * U.ext.w * U.ext.y / U.gain.y, 0.0, wp, wp, 0.0);
  }
  let wp = iToW(i.p); var n = normalize(i.n); let v = normalize(iToR(frame.camPos) - i.p);
  if (dot(n, v) < 0.0) { n = -n; }
  let nv = max(dot(n, v), 0.0); let q = 1.0 - nv; let F = 0.04 + 0.96 * q * q * q * q * q;
  let L0 = textureSampleLevel(tLM, sLinear, abs(i.uv.zw), 0, 0.0);
  let L1 = textureSampleLevel(tLM, sLinear, abs(i.uv.zw), 1, 0.0);
  let L4 = textureSampleLevel(tLM, sLinear, abs(i.uv.zw), 4, 0.0);
  let E = (L0.x * U.src[0].rgb + L0.y * U.src[1].rgb + L0.z * U.src[2].rgb + L0.a * U.src[3].rgb) * param_sky() + iBounce(L1, L4) + iSunB(L1, L4);
  let refl = E * min(F * 1.6, 1.0) * U.gain.x;
  let inWall = abs(i.p.x) > I_ROOM.x || i.p.z < -I_ROOM.z;
  if (U.gain.z > 0.5 && inWall) {
    return makeOutputEx(iGrade(iStandView(iDirW(-v))) + refl, 1.0, wp, wp, 0.0);
  }
  return makeOutputEx(refl, 1.0 - (1.0 - F) * 0.95, wp, wp, 0.0);
}
`;

export const SHADOW = /* wgsl */ `
@group(0) @binding(0) var<uniform> SM: mat4x4f;
@vertex fn vs(@location(0) p: vec3f) -> @builtin(position) vec4f { return SM * vec4f(p, 1.0); }
`;
