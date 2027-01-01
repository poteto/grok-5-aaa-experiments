import { REC, HDR, EXT, LAT } from './skeleton.js';
import { NX, NY, LATI } from './wingrig.js';
import { NPLATE } from './hero.js';
import { TAG } from './blur.js';

const LATW = /* wgsl */ `
const CRT_REC = ${REC}u; const CRT_HDR = ${HDR}u; const CRT_EXT = ${EXT}u; const CRT_LAT = ${LAT}u;
fn crtNode(b: u32, i: i32, j: i32) -> vec3f {
  let k = u32(j * ${NX} + i); let I = instances[b + (k >> 2u)];
  switch (k & 3u) {
    case 0u: { return I.m0.xyz; }
    case 1u: { return I.m1.xyz; }
    case 2u: { return I.m2.xyz; }
    default: { return I.params.xyz; }
  }
}
struct CrtS { p: vec3f, tx: vec3f, ty: vec3f };

fn crtLat(b: u32, q: vec2f) -> CrtS {
  let f = clamp((q - M.p[2].xy) / M.p[2].zw, vec2f(1.), vec2f(${(NX - 2.001).toFixed(3)}, ${(NY - 2.001).toFixed(3)}));
  let fi = floor(f); let t = f - fi; let t2 = t * t; let t3 = t2 * t; let o = 1. - t;
  let w0 = o * o * o / 6.; let w1 = (3. * t3 - 6. * t2 + 4.) / 6.; let w2 = (-3. * t3 + 3. * t2 + 3. * t + 1.) / 6.;
  let w3 = t3 / 6.;
  let g0 = -.5 * o * o; let g1 = 1.5 * t2 - 2. * t; let g2 = -1.5 * t2 + t + .5; let g3 = .5 * t2;
  var wx = array<f32, 4>(w0.x, w1.x, w2.x, w3.x); var wy = array<f32, 4>(w0.y, w1.y, w2.y, w3.y);
  var gx = array<f32, 4>(g0.x, g1.x, g2.x, g3.x); var gy = array<f32, 4>(g0.y, g1.y, g2.y, g3.y);
  var S = CrtS(vec3f(0.), vec3f(0.), vec3f(0.));
  for (var j = 0; j < 4; j++) { for (var i = 0; i < 4; i++) {
      let c = crtNode(b, i32(fi.x) + i - 1, i32(fi.y) + j - 1);
      S.p += c * (wx[i] * wy[j]); S.tx += c * (gx[i] * wy[j]); S.ty += c * (wx[i] * gy[j]);
    } }
  return S;
}
fn crtPlan(v: VIn, H0: Instance, H1: Instance, hind: bool) -> vec2f {
  let rot = select(H0.m2.xy, H0.m2.zw, hind); let piv = select(H1.m1.xy, H1.m1.zw, hind); let d = v.nrm.xy - piv;
  return piv + vec2f(d.x * rot.x - d.y * rot.y, d.x * rot.y + d.y * rot.x);
}
`;
export const HVERT =
  LATW +
  /* wgsl */ `
fn crtQmul(a: vec4f, b: vec4f) -> vec4f {
  return vec4f(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz));
}
fn crtQrot(q: vec4f, v: vec3f) -> vec3f { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
struct CrtDQ { r: vec4f, t: vec3f };

fn crtDQ(A: Instance, B: Instance, wa: f32) -> CrtDQ {
  let qa = A.params; var qb = B.params; if (dot(qa, qb) < 0.) { qb = -qb; }
  let da = .5 * crtQmul(vec4f(A.m0.w, A.m1.w, A.m2.w, 0.), qa);
  let db = .5 * crtQmul(vec4f(B.m0.w, B.m1.w, B.m2.w, 0.), qb);
  var r = qa * wa + qb * (1. - wa); let l = 1. / max(length(r), 1e-6); r *= l; let d = (da * wa + db * (1. - wa)) * l;
  return CrtDQ(r, 2. * (r.w * d.xyz - d.w * r.xyz + cross(r.xyz, d.xyz)));
}
fn crtSmax(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.) / k; return max(a, b) + h * h * k * .25; }
fn crtK(z: f32) -> f32 { let a = 1. - saturate(z); return a * a * a * (1. + 3. * saturate(z)); }

fn materialVertex(v: VIn, inst: Instance, wp: vec3f, n: vec3f) -> vec3f {
  let N = u32(M.p[0].x); let prev = vPrev > .5;
  let r = N + (vInst * 2u + select(0u, 1u, prev)) * CRT_REC;
  let X = instances[r + 2u]; let H0 = instances[r]; let H1 = instances[r + 1u];
  let part = i32(v.extra.x + .5);
  var p = v.pos; var ln = v.nrm;
  let pxu = length(F.camPos.xyz - vec3f(inst.m0.w, inst.m1.w, inst.m2.w)) * 2. * F.viewport.w / max(abs(F.proj[1][1]), .1) / max(H0.params.w, 1e-4);
  if (part < 2) {
    let side = v.extra.y; let hind = part == 1;
    let rot = select(H0.m2.xy, H0.m2.zw, hind);
    let S = crtLat(r + CRT_LAT + select(0u, ${LATI}u, side > 0.), crtPlan(v, H0, H1, hind));
    var P = S.p; let tx = S.tx; let ty = S.ty;
    let nn = normalize(cross(tx, ty) + vec3f(0., 1e-9, 0.));
    let W = select(H0.m0, H0.m1, side > 0.);
    if (hind) { P -= nn * mix(.011, .006, W.w); }
    let Bd = instances[r + CRT_EXT + 1u].m0;
    let tb = saturate((M.p[1].z - P.x) / (M.p[1].z - Bd.x));
    let br = Bd.w * (1. - .5 * tb * tb) * smoothstep(Bd.x - .08, Bd.x + .06, P.x) * smoothstep(M.p[1].x + .04, M.p[1].y, P.x);
    let dyb = (P.y - Bd.y * tb) / max(br * 1.2, 1e-3);
    let wrap = smoothstep(.25, .9, W.x);
    let lim = max(.004, br * sqrt(saturate(1. - dyb * dyb)) * wrap) + select(0., .007, hind);
    P.z = crtSmax(P.z, lim, .012);
    let m = vec3f(1., 1., side);
    p = P * m;
    if (!prev) {
      ln = nn * m; vExtra.y = side * (1. + W.w);
      let pl = H0.params.xy; let mu = cos(W.x);
      let mn = normalize(instXformDir(X, vec3f(mu * pl.y, mu * pl.x, -sin(W.x) * side)));
      let key = normalize(F.sunDir.xyz + vec3f(0., .8, 0.));
      vExtra.x = f32(part) + .4 * clamp(dot(normalize(instXformDir(X, ln)) - mn, key) * 3., -1., 1.);
      let t1 = (tx * rot.x / M.p[2].z + ty * rot.y / M.p[2].w) * m;
      vVary = vec4f(normalize(instXformDir(X, t1)), mix(v.col.r, v.col.g, H0.params.z));
    }
  } else {
    let A = instances[r + CRT_HDR + u32(v.wind.x + .5)]; let B = instances[r + CRT_HDR + u32(v.wind.y + .5)];
    let E = instances[r + CRT_EXT];
    let rad = v.wind.w; var lp = v.pos;
    let D = crtDQ(A, B, v.wind.z);
    if (rad > 0.) {
      var vis = 1. - smoothstep(.03, .06, pxu); var k = clamp(pxu * .8 / max(rad, .003), 1., 4.);
      if (part == 6) { vis = 1. - smoothstep(.014, .028, pxu); k = clamp(pxu * .7 / .0024, 1., 5.); }
      if (part == 4) {
        vis = 1. - smoothstep(.04, .08, pxu); k = clamp(max(rad, pxu * .62 + max(rad - .0019, 0.) * .8) / rad, 1., 12.);
      }
      lp = vec3f(v.pos.xy * rad * k * vis, v.pos.z * rad * vis);
      if (part == 9) { lp = v.pos * rad * clamp(pxu * .5 / .004, 1., 1.8) * (1. - smoothstep(.014, .024, pxu)); }
      p = crtQrot(D.r, lp) + D.t;
      if (!prev) { vVary = vec4f(normalize(instXformDir(X, crtQrot(D.r, vec3f(0., 0., 1.)))), saturate(1. / k)); }
    } else {
      let ta = saturate((M.p[1].z - v.pos.x) / (M.p[1].z - M.p[1].w));
      let lagv = E.params.w * .7 + E.params.z * .4;
      if (part == 7 || part == 10) {
        let o2 = v.extra.yzw * (1. - smoothstep(.016, .03, pxu));
        lp += o2 + vec3f(-.15, .35, 0.) * length(o2) * lagv * v.uv.x;
      }
      if (part == 2 || part == 7) {
        let wm = sin(3.1416 * ta) * saturate(.3 - v.nrm.y);
        lp.y += wm * .012 * lagv; lp.z *= 1. + wm * .08 * abs(lagv);
        let bulge = (1. - E.m1.w) * .5 * sin(3.1416 * ta);
        lp = vec3f(lp.x, lp.y + v.nrm.y * .04 * bulge, lp.z * (1. + bulge));
      }
      let nk = M.p[1].y; let wst = M.p[1].z; let sa = E.m1.w;
      let ka = smoothstep(wst + .02, wst - .04, v.pos.x); let kh = smoothstep(nk - .01, nk + .01, v.pos.x);
      let kr = mix(mix(E.m1.z, inverseSqrt(sa), ka), 1., kh);
      lp = vec3f(clamp(lp.x, wst, nk) * E.m1.y + max(lp.x - nk, 0.) + min(lp.x - wst, 0.) * sa, lp.yz * kr);
      p = crtQrot(D.r, lp) + D.t;
      if (E.params.x > 0. && ta > 0.) {
        let g = dot(p, E.m2.xyz) - E.m2.w; let wdt = .03;
        let push = min(max(-g + .004, 0.) + .006 * crtK(max(g, 0.) * max(g, 0.) / (wdt * wdt)), .022) * E.params.x;
        p += E.m2.xyz * push;
      }
      if (!prev) { vVary = vec4f(normalize(instXformDir(X, crtQrot(D.r, vec3f(1., 0., 0.)))), 1.); }
    }
    ln = crtQrot(D.r, v.nrm);
  }
  if (!prev) { vN = normalize(instXformDir(X, ln)); }
  return instXform(X, p);
}`;

const OPT = /* wgsl */ `
fn crtU(uv: vec2f) -> vec2f { return vec2f(uv.x, uv.y * .5); }
fn crtD(uv: vec2f) -> vec2f { return vec2f(uv.x, .5 + uv.y * .5); }
fn crtDark(a: vec3f) -> f32 { return 1. - smoothstep(.03, .16, max(a.r, max(a.g, a.b))); }

fn crtTrans(top: vec3f, bot: vec3f, d: f32) -> vec3f {
  let both = sqrt(max(top * bot, vec3f(1e-7)));
  let tc = pow(max(both / max(max(both.r, max(both.g, both.b)), .03), vec3f(1e-3)), vec3f(1.2)) * vec3f(1., .72, .36);
  return min(tc * d * M.p[0].z * mix(.6, 1., smoothstep(.15, .6, d)), vec3f(.6));
}
fn crtSoft(c: vec3f, k: f32) -> vec3f {
  let m = max(c.r, max(c.g, c.b)) * F.misc.x / k; return c * inverseSqrt(1. + m * m);
}

fn crtAmb(a: vec3f, T: vec3f, dark: f32, amb: vec3f, ambB: vec3f) -> vec3f { return a * mix(1., .8, dark) * amb * .7 + T * ambB * 1.1; }
fn crtSun(a: vec3f, T: vec3f, dark: f32, sun: vec3f, NoL: f32, cv: f32) -> vec3f {
  var c = crtSoft(a * mix(.36, .3, dark) / PI * mix(sun, vec3f(luma(sun)), .3) * pow(saturate((NoL + .05) / 1.05), 1.2), 1.6);
  let hg = min(.0932 / pow(1.25 - cv, 1.5), 2.5);
  return c + crtSoft(T * sun * pow(saturate((-NoL + .05) / 1.05), .8) * (.7 / PI + .3 * hg) * 1.8, 2.2);
}
`;
export const HFRAG =
  OPT +
  /* wgsl */ `
fn crtSpot(q: vec2f, c: vec2f, r: vec2f) -> f32 { return 1. - smoothstep(.6, 1.1, length((q - c) / r)); }

fn crtPale(x: f32, up: f32, nz: f32) -> f32 {
  let tt = (M.p[1].y - x) / (M.p[1].y - M.p[1].z); let ta = saturate((M.p[1].z - x) / (M.p[1].z - M.p[1].w));
  let isA = smoothstep(M.p[1].z + .015, M.p[1].z - .02, x + nz * .01);
  let u = up + nz * .08;
  let under = smoothstep(.0, -.35, u + .35 * smoothstep(.1, 1., tt));
  let an = acos(clamp(up, -1., 1.));
  let q = vec2f(tt + nz * .03, an + nz * .05);
  var mk = (1. - smoothstep(.02, .07, abs(q.y - .62 - .1 * tt))) * smoothstep(.3, .45, tt) * (1. - smoothstep(.75, .95, tt)) * .6;
  mk = max(mk, crtSpot(q, vec2f(.07, .34), vec2f(.035, .1)) * .8);
  mk = max(mk, crtSpot(q, vec2f(.2, .52), vec2f(.04, .1)) * .7);
  mk = max(mk, crtSpot(q, vec2f(-.16, .3), vec2f(.04, .12)) * .7);
  mk = max(mk, crtSpot(q, vec2f(.14, 1.3), vec2f(.05, .1)) * .6);
  let e = mix(.9, .86, smoothstep(0., .4, ta)) + .02 * smoothstep(.7, 1., ta);
  let ab = 1. - smoothstep(e - .04, e + .04, u);
  return mix(max(under, mk), ab, isA);
}
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let part = i32(round(si.extra.x)); let gain = M.p[0].w; let seed = si.iparams.y;
  let calm = 1. - si.iparams.x;
  let dx = dpdx(si.uv); let dy = dpdy(si.uv); let P = si.extra.zw;
  let foot = max(length(dpdx(P)), length(dpdy(P))); let bfoot = length(fwidth(si.lp));
  s.aux = vec4f(0.); s.model = vec4f(0.);
  if (part < 2) {
    let side = sign(si.extra.y); let dors = si.front; let sgn = select(-1., 1., dors); let n0 = si.n;
    let T1 = norm_safe(gVary.xyz - n0 * dot(gVary.xyz, n0)); let T2 = cross(n0 * sgn, T1) * side;
    let shut = saturate(abs(si.extra.y) - 1.); let over = gVary.w; let lean = (si.extra.x - f32(part)) * 2.5 * sgn;
    let dim = vec2f(textureDimensions(matTex0)); let uv = clamp(si.uv, 1. / dim, 1. - 1. / dim);
    let gk = mix(1.2, .9, calm); let gx = dx * gk; let gy = dy * gk; let h2 = vec2f(1., .5); let uk = M.p[3].w;
    let top = textureSampleGrad(matTex0, anisoSamp, uv, gx, gy);
    let bot = srgbToLinear(textureSampleGrad(matTex1, anisoSamp, crtU(uv), gx * h2, gy * h2).rgb);
    let dat = textureSampleGrad(matTex1, anisoSamp, crtD(uv), gx * h2, gy * h2).rgb;
    let fl = P - vec2f(-.06, select(-.04, .0, part == 1)); let rad = length(fl); let flow = fl / max(rad, 1e-4);
    let perp = vec2f(-flow.y, flow.x);
    let fc = vec2f(rad, atan2(fl.y, fl.x) * .6); let off = vec2f(seed * 7.1, side * .37 + f32(part) * .5);
    let fine = (1. - smoothstep(.004, .014, foot)) * calm;
    let streak = (tnoise4(fc * vec2f(2.5, 9.) + off) - .5) * fine;
    var g = vec2f(0.); var gc = vec2f(0.);
    let rk = (1. - smoothstep(.015, .04, foot)) * calm;
    if (rk > 0.) {
      let sr = max(max(.002, foot * 1.2), 1.5 / (dim.x * uk)); let stp = sr * uk;
      let h0 = textureSampleGrad(matTex1, linSamp, crtD(uv), gx * h2, gy * h2).r;
      let hx = textureSampleGrad(matTex1, linSamp, crtD(uv + vec2f(stp, 0.)), gx * h2, gy * h2).r - h0;
      let hy = textureSampleGrad(matTex1, linSamp, crtD(uv + vec2f(0., stp)), gx * h2, gy * h2).r - h0;
      g = clamp(vec2f(hx, -hy) / sr * .006, vec2f(-.5), vec2f(.5)) * rk;
      let sc2 = .02 * uk; let bw = vec2f(sc2 * 1.5, 0.) * h2; let bh = vec2f(0., sc2 * 1.5) * h2;
      let cx = textureSampleGrad(matTex1, linSamp, crtD(uv + vec2f(sc2, 0.)), bw, bh).r - textureSampleGrad(matTex1, linSamp, crtD(uv - vec2f(sc2, 0.)), bw, bh).r;
      let cy = textureSampleGrad(matTex1, linSamp, crtD(uv + vec2f(0., sc2)), bw, bh).r - textureSampleGrad(matTex1, linSamp, crtD(uv - vec2f(0., sc2)), bw, bh).r;
      gc = clamp(vec2f(cx, -cy) / .04 * .05, vec2f(-.2), vec2f(.2)) * rk;
    }
    var grain = 0.; var jit = vec2f(0.);
    let ck = (1. - smoothstep(.0007, .0016, foot)) * calm;
    if (ck > 0.) {
      var sc = vec2f(rad * 260., atan2(fl.y, fl.x) * rad * 420.); let row = floor(sc.x); sc.y += hash11(row + 100.);
      let hh = hash22(floor(sc) + 500.) - .5; grain = (hh.x + (.5 - fract(sc.x)) * .8) * ck; jit = hh * ck;
    }
    let ctr = select(vec2f(.5, -.08), vec2f(.25, -.38), part == 1);
    let dish = (P - ctr) * vec2f(.75, .95);
    let pleat = sin(atan2(fl.y, fl.x) * 34. + rad * 3.) * .07 * smoothstep(.15, .6, rad) * (1. - smoothstep(.012, .03, foot)) * calm;
    let gp = g + gc + dish + perp * pleat + (flow * (streak.x * .8 + jit.x) + perp * (streak.y * .6 + jit.y)) * .07;
    s.n = normalize(n0 - (T1 * gp.x + T2 * gp.y) * sgn);
    let alb = select(bot, top.rgb, dors) * (1. + streak.z * .06 + grain * .15);
    let dark = crtDark(alb);
    let Tr = crtTrans(top.rgb, bot, dat.b) * (1. - .45 * over) * (1. - .35 * shut) * (1. + grain * .2);
    s.ao = mix(.55, 1., smoothstep(.02, .3, rad)) * select(1., mix(1., .2, shut), dors) * select(1., 1. - .35 * over, dors && part == 1);
    let key = normalize(F.sunDir.xyz + vec3f(0., .8, 0.));
    s.emissive = vec3f(lean + dot(s.n - n0, key) * 2.2, 0., 0.);
    s.albedo = alb * gain; s.roughness = .7; s.specular = .2;
    s.sheen = select(.7, .7 + 1.2 * min(top.a, .4), dors);
    s.transmission = max(Tr, vec3f(2e-4)); s.transFwd = .3;
    s.model = vec4f(normalize(T1 * flow.x + T2 * flow.y), select(0., smoothstep(.5, .9, top.a) * M.p[0].y, dors));
    s.clearcoat = dark; s.aux = vec4f(0.);
    return s;
  }
  let n = select(-si.n, si.n, si.front); ssvGeoN = n;
  s.n = n; s.roughness = .6; s.specular = .25; s.sheen = .4; s.transmission = vec3f(1e-4);
  s.model = vec4f(norm_safe(gVary.xyz), 0.);
  var alb = si.col.rgb;
  let near = 1. - smoothstep(.004, .016, bfoot); let tk = 1. - smoothstep(.012, .035, bfoot);
  if (part == 2 || part == 7) {
    let lp = si.lp; let ang = atan2(lp.z, lp.y + .011 * smoothstep(M.p[1].z, M.p[1].z - .1, lp.x)); let up = cos(ang);
    let nz = tnoise(vec2f(lp.x * 9., ang * .4) + seed) - .5;
    let ta = saturate((M.p[1].z - lp.x) / (M.p[1].z - M.p[1].w)); let isA = smoothstep(M.p[1].z, M.p[1].z - .02, lp.x);
    let pale = crtPale(lp.x, up, nz);
    let dk = mix(M.q[0].rgb, M.q[1].rgb, isA);
    let cr = mix(M.q[2].rgb, vec3f(M.q[0].w, M.q[1].w, M.q[2].w), smoothstep(0., -.8, up));
    let mot = vnoise(vec2f(lp.x * 55., ang * 5. + 3.)) * .6 + vnoise(vec2f(lp.x * 140., ang * 16.)) * .4;
    let buff = cr * mix(vec3f(.62, .6, .56), vec3f(.6, .54, .44) * (.7 + .6 * mot) * mix(1.05, .8, ta), isA);
    var c = mix(dk, buff, pale);
    let seg = fract(${NPLATE}. * (ta * .85 + ta * ta * .15) + nz * .08 + .06 * up);
    let onA = isA * smoothstep(.03, .12, ta);
    let flank = (1. - smoothstep(.03, .13, abs(up + .38 + nz * .1))) * onA * (.55 + .45 * smoothstep(.1, .4, seg));
    let line = (1. - smoothstep(.0, .14, seg)) * onA;
    c = mix(c, dk * 2.5 + c * .2, saturate(flank * .75 + line * mix(.3, .6, tk) * smoothstep(-.9, -.2, up)));
    c = mix(c, dk * 2., isA * smoothstep(.88, 1., ta) * .6);
    if (part == 2) {
      let f1 = vnoise(vec2f(lp.x * 90., ang * 40. + lp.x * 20.)); let f2 = vnoise(vec2f(lp.x * 200., ang * 90.));
      let clump = vnoise(vec2f(lp.x * 45., ang * 7.)) - .5;
      let fur = mix(.5, f1 * .5 + f2 * .5, near);
      c *= (.65 + .7 * fur) * (1. + clump * mix(.5, .4, isA) * tk) * mix(1., mix(.8, 1.08, smoothstep(0., .7, seg)), isA * tk);
      s.ao = si.col.a * mix(.7, 1., smoothstep(-.9, .3, up)) * mix(.6, 1., smoothstep(0., .02, abs(lp.x - M.p[1].y))) * mix(.75, .9, isA);
      let rgt = norm_safe(cross(gVary.xyz, n));
      s.n = normalize(n + (rgt * (f2 - .5) + gVary.xyz * (f1 - .5)) * .5 * near + rgt * clump * .5 * tk);
    } else {
      c *= mix(.55, 1.25, si.uv.x) * (.7 + .6 * si.uv.y); s.ao = mix(.5, 1., si.uv.x);
      s.transmission = (c * .4 + .002) * si.uv.x + 1e-4;
    }
    alb = c; s.sheen = 1.; s.aux.w = 1.;
  } else if (part == 3) {
    let d = normalize(si.extra.yzw); let fk = 1. - smoothstep(.0006, .0016, bfoot);
    let fac = mix(.5, smoothstep(.1, .6, voronoi((d.xy + vec2f(d.y * .37, 0.)) * 34.).x), fk);
    alb = si.col.rgb * (.85 + .3 * fac) * mix(1.2, .75, smoothstep(-.8, .8, d.y)) * (1. - .6 * smoothstep(.95, .995, dot(n, si.v)));
    s.ao = mix(.4, 1., smoothstep(.0, .5, abs(d.z))); s.roughness = .35; s.transmission = vec3f(0.); s.aux.w = 2.;
  } else if (part == 8 || part == 10) {
    if (part == 10) { alb *= mix(.65, 1.15, si.uv.x); } else {
      alb *= .8 + .4 * vnoise(si.lp.xy * 300. + si.lp.z * 200.);
    }
    s.sheen = 1.1; s.aux.w = 1.;
  } else {
    if (part == 5) {
      alb *= .85 + .3 * vnoise(vec2f(si.uv.x * 80., si.uv.y * 6.)); s.ao = mix(1., .7, smoothstep(.6, .85, si.uv.x));
    }
    s.aux.w = select(3., 4., part == 4);
  }
  s.albedo = alb * gain;
  return s;
}`;

export const HSHADE = /* wgsl */ `
fn crtVelvet(NoH: f32, NoV: f32, NoL: f32, r: f32) -> f32 {
  let inv = 1. / r; let s2 = max(1. - NoH * NoH, .0078125);
  return (2. + inv) * pow(s2, inv * .5) / 6.2832 / (4. * (NoL + NoV - NoL * NoV) + .05);
}
fn xShade(si: SurfaceIn, s: Surface) -> vec3f {
  if (F.tune.x > .5) { return shade(si, s); }
  let b = bsdfPrep(si, s); gtcFree = true; let sl = lightSun(b, si, s); let li = lightAmbient(b, si, s);
  let L = F.sunDir.xyz; let n = b.n; let v = b.v; let NoL = dot(n, L); let h = normalize(L + v);
  let NoH = saturate(dot(n, h));
  let T = norm_safe(s.model.xyz - n * dot(s.model.xyz, n));
  var col = vec3f(0.); var ind = vec3f(0.); let kind = s.aux.w; let graze = pow(1. - b.NoV, 3.);
  if (kind < .5) {
    let dark = s.clearcoat;
    let sh = (b.diffC * .35 + vec3f(.004, .0036, .0032) * (.5 + dark)) * s.sheen;
    let form = clamp(1. + 1.05 * s.emissive.x, .45, 1.7);
    let B = cross(n, T);
    let sky = normalize(vec3f(L.x * .6, 1., L.z * .6)); let hs = normalize(sky + v);
    let sx = dot(hs, T) / .35; let sy = dot(hs, B) / .7; let skyS = exp(-(sx * sx + sy * sy));
    let silk = (b.diffC * .3 + vec3f(.011, .0098, .009)) * s.sheen;
    ind = (crtAmb(b.diffC, b.T, dark, li.amb, li.ambB) * form + sh * li.amb * (1.2 * graze) + silk * (li.amb + li.specIn) * skyS * .9) * s.ao;
    if (sl.shadow > 0.) {
      let nl = saturate(NoL);
      col += crtSun(b.diffC, b.T, dark, sl.col, NoL, dot(v, -L)) * mix(1., form, .85) * mix(.75, 1., s.ao);
      if (NoL > -.1) {
        let x = dot(h, T) / .3; let y = dot(h, B) / .6; let an = exp(-(x * x + y * y));
        col += sh * sl.col * (crtVelvet(NoH, b.NoV, nl, .5) * nl * .6 + an * nl * .05);
        col += vec3f(.1, .25, 1.) * s.model.w * sl.col * an * nl * .5;
      }
    }
    col = crtSoft(col, 4.);
  } else if (kind < 1.5) {
    let sh = b.diffC * .5 + vec3f(.002, .0018, .0016);
    let soft = pow(1. - b.NoV, 2.);
    ind = (b.diffC * li.amb * .95 + sh * li.amb * soft * .7 * s.sheen + b.T * li.ambB) * s.ao;
    if (sl.shadow > 0.) {
      col += b.diffC / PI * sl.col * saturate((NoL + .45) / 1.45) * .6;
      let th = dot(T, h); let kk = pow(sqrt(max(1. - th * th, 0.)), 16.);
      col += sh * kk * sl.col * saturate(NoL + .3) * .08;
      col += sh * sl.col * crtVelvet(NoH, b.NoV, saturate(NoL + .3), .5) * saturate(NoL + .3) * .7;
      col += (b.T + sh * .15) * sl.col * saturate(.3 - NoL) * (.25 + pow(saturate(dot(v, -L)), 4.)) * s.ao;
    }
    col = crtSoft(col, 1.6);
  } else if (kind < 2.5) {
    let R = reflect(-v, n); let fr = .04 + .4 * pow(1. - b.NoV, 5.);
    ind = (b.diffC * li.amb * 1.2 + mix(li.amb * .3, li.amb * 1.5 + li.specIn * .4, smoothstep(-.2, .8, R.y)) * fr * 1.5) * s.ao;
    if (sl.shadow > 0.) { col = b.diffC / PI * sl.col * saturate((NoL + .3) / 1.3) + sl.col * pow(NoH, 90.) * .06; }
    col = crtSoft(col, 1.5);
  } else if (kind > 3.5) {
    ind = (b.diffC + .008) * (li.amb + li.ambB) * .5; col = (b.diffC + .008) * sl.col * .05;
  } else {
    ind = (b.diffC * li.amb * .8 + li.specIn * envBRDF(b.f0, .5, max(b.NoV, .15)) * .35) * s.ao;
    if (sl.shadow > 0.) {
      let th = dot(T, h); let kk = pow(sqrt(max(1. - th * th, 0.)), 30.);
      col = b.diffC / PI * sl.col * saturate((NoL + .3) / 1.3) * .5 + (vec3f(.012) + b.diffC * .3) * kk * sl.col * saturate(NoL + .3) * .06;
    }
    col = crtSoft(col, 1.8);
  }
  col *= b.contact;
  if (si.iparams.w > 0.) { col = mix(col, vec3f(luma(col)), .2) * .8; ind = mix(ind, vec3f(luma(ind)), .2) * .85; }
  let fast = si.iparams.x;
  gInd = ind * (1. - .7 * fast);
  gAlb = gAlbFor(b.diffC, b.T, b.hasT);
  if (fast > 0. && kind < .5) { gAlb.a = select(${TAG[0]}., ${TAG[1]}., si.extra.y > 0.) / 255.; }
  return col + ind;
}`;
