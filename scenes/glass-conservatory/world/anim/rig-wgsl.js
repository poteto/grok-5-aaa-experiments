import { ATTACH_WGSL } from './rig-attach.js';

const POSE = /* wgsl */ `
struct BfPose { A: vec4f, B: vec4f, C: vec4f, D: vec4f };
fn bfPose(i: u32, prev: bool) -> BfPose {
  let n = u32(M.p[0].x); let I = instances[i + n * select(1u, 3u, prev)]; return BfPose(I.m0, I.m1, I.m2, I.params);
}

fn bfWarp(ph: f32) -> f32 {
  let f = fract(ph); let d = M.p[0].w; return select(.5 + .5 * (f - d) / (1. - d), .5 * f / d, f < d);
}
fn bfBase(q: BfPose, side: f32) -> f32 { return mix(q.A.z, .5 * (M.p[0].y + M.p[0].z), q.A.y) + side * q.C.y; }
fn bfSmax(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), .0) / k; return max(a, b) + h * h * k * .25; }
fn bfAngle(q: BfPose, w: f32, side: f32) -> f32 {
  let c = cos(w * TAU);
  let s = mix(M.p[0].z, M.p[0].y, .5 + .5 * c * (1.25 - .25 * c * c));
  var a = mix(q.A.z, s, q.A.y) + side * q.C.y;
  a = mix(a, bfSmax(a, -.10, .1), q.B.x);
  return -bfSmax(-a, -1.53, .06);
}
fn bfWing(q: BfPose, pl: vec2f, hind: f32, side: f32) -> vec3f {
  let amp = q.A.y; let s = max(pl.x, .0); let c = pl.y;
  let rear = saturate((.25 - c) / 1.);
  let rad = length(vec2f(s, c));
  let w0 = bfWarp(q.A.x) * TAU;
  let lag = .026 * rad * rad + .035 * rear * smoothstep(.0, .6, rad);
  let wl = bfWarp(q.A.x - lag);
  var a = bfAngle(q, wl, side);
  let shut = smoothstep(1.05, 1.50, bfBase(q, side));
  let sp = saturate(s / .9);
  let vel = sin(w0 - .3);
  let tw = tanh(1.8 * sin(wl * TAU + .25));
  let twist = amp * (.30 * tw - .10) * sp;
  let cam = (.04 + amp * .06 * vel) * (1. - .75 * shut);
  let cc = saturate((c + .75) / 1.15);
  let bow = 4. * sp * (1. - saturate(s / 1.15));
  var h = cam * 4. * cc * (1. - cc) * min(bow, 1.) - twist * (c - .12);
  h -= (1. - amp) * .02 * rear * rad * (1. - shut);
  let arch = saturate(rad) * (1. - saturate(rad));
  h += .10 * arch * (1. - shut);
  a += amp * smoothstep(.8, 1.3, a) * .08 * (1. - rear);

  h -= hind * (.014 + .016 * amp * (.5 + .5 * vel)) * (.5 + .7 * smoothstep(.0, .5, rad));
  h -= shut * (.01 + .015 * rear * smoothstep(.5, .1, s));
  let ah = mix(a, 1.595, shut);
  let ca = cos(ah); let sa = sin(ah);
  let fold = hind * smoothstep(-.1, -.35, c) * .045 * (1. - shut);
  let o = bfSmax(s * ca - h * sa + .035 - fold, select(.006, .016, hind > .5), .01);
  let u = s * sa + h * ca + .018;
  let b = q.C.x;
  return vec3f(c - u * sin(b), u * cos(b), o);
}
fn bfPlan(q: BfPose, x: f32, y: f32, hind: f32) -> vec2f {
  let back = 1. - q.A.w;
  let osc = q.A.y * .04 * sin(2. * bfWarp(q.A.x) * TAU);
  let r = mix(-M.p[1].x * back + osc, M.p[1].x * .22 * back + osc * .5, hind);
  let cs = cos(r); let sn = sin(r);
  return vec2f(x * cs - y * sn, x * sn + y * cs);
}
fn bfSwing(q: BfPose, x: f32) -> f32 {
  let swing = q.B.w + q.A.y * .18 * sin(bfWarp(q.A.x) * TAU - .5);
  return -swing * smoothstep(.0, .22, M.p[1].y - x);
}
fn bfRotZ(p: vec3f, a: f32) -> vec3f {
  let c = cos(a); let s = sin(a); return vec3f(p.x * c - p.y * s, p.x * s + p.y * c, p.z);
}
fn bfRotY(p: vec3f, a: f32) -> vec3f {
  let c = cos(a); let s = sin(a); return vec3f(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
}
`;

export const VERT =
  ATTACH_WGSL +
  POSE +
  /* wgsl */ `
fn bfProb(base: vec3f, t: f32, feed: f32, show: f32) -> vec3f {
  let th = t * 10.; let r = mix(.019, .005, t);
  let coil = vec3f(sin(th) * r - .004, -.016 + cos(th) * r, .0) * show;
  let e = vec3f(.17 * sin(t * 1.5708), .03 * sin(t * 3.14159) * (1. - t) + (-.2 - base.y) * (t * t * (1.3 - .3 * t)), .0);
  return base + mix(coil, e, smoothstep(.0, 1., saturate(feed * 1.4 - t * .4)));
}
fn materialVertex(v: VIn, inst: Instance, wp: vec3f, n: vec3f) -> vec3f {
  let i = u32(inst.params.x + .5); let N = u32(M.p[0].x);
  let prev = vPrev > .5;
  var X = inst; if (prev) { X = instances[i + N * 2u]; }
  let q = bfPose(i, prev);
  let part = i32(v.extra.x + .5);
  var p = v.pos; var ln = v.nrm;
  var shift = vec3f(.0);
  if (q.D.x > .0) { let T = instances[i + N * 4u]; shift = q.D.x * bfAttach(T.m0.xyz, T.m2, T.m1, T.params, q.D.yz); }
  if (part < 2) {
    let side = v.extra.y; let hd = f32(part);
    let pl = bfPlan(q, v.extra.z, v.extra.w, hd);
    p = bfWing(q, pl, hd, side);
    if (!prev) {
      let e = .02;
      let rx = bfPlan(q, v.extra.z + e, v.extra.w, hd); let ry = bfPlan(q, v.extra.z, v.extra.w + e, hd);
      let t1 = (bfWing(q, rx, hd, side) - p) * vec3f(1., 1., side);
      let t2 = (bfWing(q, ry, hd, side) - p) * vec3f(1., 1., side);
      ln = normalize(cross(t1, t2)) * side;
      vVary = vec4f(normalize(instXformDir(X, t1)), smoothstep(1., 1.5, bfBase(q, side)));
    }
    p.z *= side;
  } else if (part == 2) {
    let piv = vec3f(M.p[1].y, .0, .0); let an = bfSwing(q, v.pos.x);
    p = piv + bfRotZ(v.pos - piv, an); ln = bfRotZ(ln, an);
  } else if (part >= 4 && part <= 7) {
    let org = vec3f(X.m0.w, X.m1.w, X.m2.w);
    let pxu = length(F.camPos.xyz - org) * 2. * F.viewport.w / max(abs(F.proj[1][1]), .1) / max(inst.params.z, 1e-4);
    var o = v.extra.yzw; var c = v.pos; let r = v.uv.y; var vis = 1.;
    let seed = inst.params.y * 40.;
    if (part == 4) {
      let s = v.wind.w; let b = v.wind.xyz; let t = v.uv.x;
      let idle = (1. - q.A.y) * .08 * sin(vTime * 2.3 + seed + s * 1.7) * (.6 + .4 * sin(vTime * .7 + seed));
      let yaw = -(q.B.z * .28 + idle) * s * (.6 + .4 * t);
      let pit = -.10 * cos((bfWarp(q.A.x) - .1 - .05 * t) * TAU) * q.A.y - q.B.y * .22 + idle;
      c = b + bfRotY(bfRotZ(v.pos - b, pit), yaw); o = bfRotY(bfRotZ(o, pit), yaw); ln = o;
      vis = 1. - smoothstep(.07, .15, pxu);
    } else if (part == 5) {
      c = mix(v.wind.xyz, v.pos, smoothstep(.0, 1., q.B.x));
      let on = smoothstep(.0, .3, q.B.x);
      c = mix(vec3f(M.p[1].y * .5, -.01, .0), c, on);
      vis = on * (1. - smoothstep(.05, .10, pxu));
    } else if (part == 6) {
      let hs = smoothstep(.2, .8, q.B.x);
      c = bfProb(v.wind.xyz, v.wind.w, q.B.y, hs);
      let tg = bfProb(v.wind.xyz, min(v.wind.w + .03, 1.), q.B.y, hs) - bfProb(v.wind.xyz, max(min(v.wind.w + .03, 1.) - .06, -.03), q.B.y, hs);
      let nn = normalize(vec2f(-tg.y, tg.x) + vec2f(1e-6, .0));
      o = vec3f(nn * o.y, o.z); ln = normalize(o + vec3f(.0, 1e-6, .0));
      vis = max(hs, saturate(q.B.y * 4.)) * (1. - smoothstep(.035, .08, pxu));
    } else {
      c = v.pos + o * (1. - smoothstep(.012, .03, pxu)); o = vec3f(.0);
    }
    let k = clamp(pxu * .5 / max(r, 2e-3), 1., 6.);
    p = c + o * k * vis;
  }
  if (!prev) { vN = normalize(instXformDir(X, ln)); }
  return instXform(X, p) + shift;
}`;

export const FRAG = /* wgsl */ `
fn bfStruct(t: f32) -> vec3f {
  let m = M.p[2].y < .5;
  let c0 = select(vec3f(.22, .20, .60), vec3f(.0, .16, 1.), m);
  let c1 = select(vec3f(.18, .15, .55), vec3f(.005, .07, 1.), m);
  let c2 = select(vec3f(.16, .12, .45), vec3f(.06, .025, .75), m);
  return mix(mix(c0, c1, saturate(t * 2.)), c2, saturate(t * 2. - 1.));
}
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let part = i32(si.extra.x + .5);
  let gain = M.p[2].w; let seed = si.iparams.y;
  let dx = dpdx(si.uv) * .8; let dy = dpdy(si.uv) * .8;
  let P = si.extra.zw;
  let foot = max(length(dpdx(P)), length(dpdy(P)));
  let bfoot = length(fwidth(si.lp));
  s.aux = vec4f(.0);
  if (part < 2) {
    let side = sign(si.extra.y); let dors = si.front; let sgn = select(-1., 1., dors);
    let n0 = si.n; let T1 = normalize(gVary.xyz - n0 * dot(gVary.xyz, n0)); let T2 = cross(n0 * sgn, T1) * side;
    let shut = gVary.w;
    let rad = length(P);
    let alt = fract(seed * 7.31);
    let dim = vec2f(textureDimensions(matTex0));
    let rotw = M.q[2][part + 1] > .5;
    let wv = vec2f(alt - .5, fract(seed * 5.13) - .5 + side * .1) * .02 * smoothstep(.15, .5, rad);
    let uv = si.uv + select(wv, wv.yx, rotw) * 280. / dim;
    let top = textureSampleGrad(matTex0, anisoSamp, uv, dx, dy);
    let bot = textureSampleGrad(matTex1, anisoSamp, uv, dx, dy);
    let fine = 1. - smoothstep(.003, .012, foot);
    let mid = 1. - smoothstep(.006, .03, foot);
    let fl = P - vec2f(-.06, -.05);
    let flow = normalize(fl);
    let perp = vec2f(-flow.y, flow.x);

    let fc = vec2f(length(fl), atan2(fl.y, fl.x) * length(fl));
    let streak = tnoise4(fc * vec2f(3., 4.5) + seed) - .5;
    let blot = tnoise4(fc * vec2f(.5, .7) + seed * 3.) - .5;
    var g = vec2f(.0); var grain = .0; var rough2 = vec2f(.0);
    if (fine > .0) {
      let stp = 1.5 / dim;
      let hx = textureSampleGrad(matTex1, linSamp, uv + vec2f(stp.x, .0), dx, dy).a - bot.a;
      let hy = textureSampleGrad(matTex1, linSamp, uv + vec2f(.0, stp.y), dx, dy).a - bot.a;
      g = select(vec2f(hx, hy), vec2f(hy, hx), rotw) * 2.2 * fine;
      rough2 = g;
      let ck = 1. - smoothstep(.0011, .0028, foot);
      if (ck > .0) {
        var sc = fc * vec2f(240., 380.);
        let row = floor(sc.x); sc.y += hash11(row) ;
        let hh = hash22(floor(sc) + 400.) - .5;
        grain = (hh.x + .35 - fract(sc.x) * .7) * ck;
      }
    }
    let tex = streak.x * fine * .9 + grain * .35;
    let gp = g + (flow * tex + perp * grain * .5) * .12;
    let n = normalize(n0 - (T1 * gp.x + T2 * gp.y) * sgn);
    var alb = select(bot.rgb, top.rgb, dors);
    alb *= mix(vec3f(.94, .96, 1.02), vec3f(1.06, 1.01, .92), alt) * (.93 + .14 * fract(seed * 13.7));
    alb *= 1. + (streak.y * .28 * fine + blot.x * .12 * mid + grain * .22);
    let wearK = smoothstep(.4, 1., fract(seed * 3.17));
    let worn = smoothstep(.05, .3, tnoise(P * 1.3 + seed * 9. + side * .3) - .5) * wearK * smoothstep(.55, 1., rad) * .5;
    alb = mix(alb, vec3f(luma(alb)) + vec3f(.02, .017, .014), worn * .5);
    let base = smoothstep(.04, .38, rad + blot.y * .1);
    alb *= mix(select(.8, .55, dors), 1., base);

    let pig = pow(max(alb, vec3f(1e-4)), vec3f(1.15)) * 1.15 * gain;
    let pale = smoothstep(.08, .5, max(alb.r, max(alb.g, alb.b)));
    let both = sqrt(max(top.rgb * bot.rgb, vec3f(1e-6)));
    var Tr = pow(mix(alb, both, .35), vec3f(1.25)) * gain * M.p[3].w * mix(.12, 1.3, pale) * (1. - top.a * M.p[3].x);
    Tr *= (1. - .7 * shut) * mix(.4, 1., base);
    s.ao = mix(.65, 1., smoothstep(.02, .2, P.x)) * select(1., mix(1., .35, shut), dors);
    s.n = n; s.albedo = pig; s.roughness = .6 + streak.z * .15; s.specular = .2; s.sheen = .5;
    s.transmission = max(Tr, vec3f(2e-4)); s.transFwd = .12;
    let iri = select(.0, top.a, dors) * M.p[3].x * M.p[3].y * (1. - worn * .6) * (1. + tex * .5 + blot.z * .25) * (1. - .85 * shut);
    if (iri > .005) {

      let tang0 = normalize(T1 * flow.x + T2 * flow.y);
      let cup = (P - vec2f(.42, select(.0, -.40, part == 1))) * vec2f(-.5, -.9);
      let jp = cup + rough2 * 2. + flow * (streak.w * .06 * fine + grain * .08 + blot.w * .06) + perp * blot.x * .06;
      let nj = normalize(n0 - (T1 * jp.x + T2 * jp.y));
      let tang = normalize(tang0 - nj * dot(tang0, nj));
      s.model = vec4f(tang, max(iri, .0)); s.aux = vec4f(nj, .0);
    }
    return s;
  }
  var n = select(-si.n, si.n, si.front);
  ssvGeoN = n;
  s.roughness = .55; s.specular = .25; s.sheen = .6;
  var alb = si.col.rgb;
  if (part == 2) {
    let X = instances[u32(si.iparams.x + .5)];
    let fwd = normalize(vec3f(X.m0.x, X.m1.x, X.m2.x)); let upw = normalize(vec3f(X.m0.y, X.m1.y, X.m2.y));
    let t = si.extra.y; let sd = abs(si.extra.w);
    let th = M.q[0].rgb; let mk = M.q[1].rgb; let abd = M.q[3].rgb; let bel = vec3f(M.q[0].w, M.q[1].w, M.q[2].w);
    let pat = i32(M.p[2].x + .5);
    let near = 1. - smoothstep(.008, .035, bfoot);
    let around = atan2(si.extra.w, si.extra.z);
    let nz = tnoise4(vec2f(t * 1.3, around * .3 + seed)) - .5;
    let isA = smoothstep(.45, .49, t + nz.x * .06);

    let f1 = vnoise(vec2f(t * 22., around * 9. + t * 8.));
    let f2 = vnoise(vec2f(t * 55., around * 26.));
    let fur = mix(.5, f1 * .55 + f2 * .45, near);
    let up = si.extra.z + nz.y * .3 + (fur - .5) * .35;
    var c = mix(th, abd, isA);
    if (pat == 1) {
      c = mix(c, mk, (1. - isA) * (1. - smoothstep(.08, .2, abs(up - .55))));
      c = mix(c, th, smoothstep(.7, .85, up) * isA);
      c = mix(c, th, isA * (1. - smoothstep(.03, .1, abs(up + .1))) * .7);
    } else if (pat == 2) {
      let cell = vec2f(t * 18., abs(around) * 2. + t * 6.); let ci = floor(cell);
      let cf = fract(cell) - .5 + (hash22(ci) - .5) * .4;
      let dots = (1. - smoothstep(.12, .26, length(cf))) * step(select(.8, .5, M.q[0].r < .1), hash12(ci + 3.));
      c = mix(c, mk, mix(.08, dots, near) * (1. - isA) * .85);
    } else { c = mix(c, mk, (1. - smoothstep(.1, .4, abs(up + .1))) * (.25 + nz.z * .5) * .8); }
    c = mix(c, bel, smoothstep(-.35, -.8, up) * .8);

    let ring = fract((t - .47) * 14. + up * .15 + nz.w * .2);
    let rk = isA * near;
    let plate = smoothstep(.0, .25, ring) * (1. - .5 * ring);
    c *= mix(1., .75 + .4 * plate, rk);
    c *= mix(.6 + .8 * fur, .8 + .4 * fur, isA);
    let neckK = smoothstep(.0, .05, min(abs(t - .465), abs(t - .12)));
    c *= mix(.45, 1., neckK);
    let rgt = cross(fwd, upw);
    n = normalize(n - fwd * (ring - .6) * .5 * rk + (rgt * (f2 - .5) + fwd * (f1 - .5)) * mix(.8, .4, isA) * near);
    alb = c; s.ao = mix(.6, 1., smoothstep(-.8, .4, up)) * mix(.6, 1., neckK); s.sheen = 1.6; s.roughness = .9;
    s.specular = .08;
  } else if (part == 3) {
    s.roughness = .3; s.specular = .6; s.clearcoat = .9; s.clearcoatRough = .13; s.sheen = .0;
    let fac = mix(.5, vnoise(si.uv * vec2f(14., 40.)), 1. - smoothstep(.004, .01, bfoot));
    alb *= (.7 + .6 * fac) * mix(.35, 1.1, saturate(1.2 - dot(n, si.v)));
    s.aux.w = 1.; s.n = n; s.albedo = alb * gain; return s;
  } else if (part >= 7) { s.sheen = 1.6; s.roughness = .9; s.specular = .08; }
  s.n = n; s.albedo = alb * gain * (.92 + .16 * seed);
  return s;
}`;

export const SHADE = /* wgsl */ `
fn xShade(si: SurfaceIn, s: Surface) -> vec3f {
  if (s.aux.w > .5 || F.tune.x > .5) { return shade(si, s); }
  let b = bsdfPrep(si, s);
  gtcFree = true;
  let sl = lightSun(b, si, s);
  let L = F.sunDir.xyz; let n = b.n; let v = b.v;
  let li = lightAmbient(b, si, s);
  let NoL = dot(n, L);
  let rim = pow(1. - b.NoV, 3.);
  let iri = s.model.w; let keep = 1. - saturate(iri);
  let vel = (b.diffC * .5 + vec3f(.008, .007, .006)) * s.sheen * keep;
  var col = vec3f(.0);
  var ind = (b.diffC * li.amb + b.T * li.ambB * 1.1 + vel * li.amb * (.3 + rim)) * s.ao;
  var sp = li.specIn * envBRDF(b.f0, b.rough, max(b.NoV, .15)) * s.ao * .4 * keep;
  if (sl.shadow > .0) {
    if (NoL > -.2) {
      let nl0 = max(NoL, 1e-3);
      let h = normalize(L + v); let NoH = saturate(dot(n, h)); let VoH = saturate(dot(v, h));
      let spec = D_GGX(NoH, b.a) * V_SmithGGXCorrelated(b.NoV, nl0, b.a) * F_Schlick(b.f0, VoH) * .7 * keep;
      var dc = b.diffC / PI * sl.col * saturate(NoL * .85 + .15);

      let pk = max(dc.r, max(dc.g, dc.b)); dc *= inverseSqrt(1. + pk * pk * .09);
      col += dc + spec * sl.col * nl0;
    }
    col += vel * rim * sl.col * saturate(NoL + .4) * .2;
    let bl = saturate((-NoL + .2) / 1.05);
    let hg = min(.0932 / pow(1.25 - dot(v, -L), 1.5), 2.5);
    col += b.T * sl.col * bl * ((1. - s.transFwd) / PI + s.transFwd * hg);
  }
  if (iri > .0) {
    let T = s.model.xyz; let nj = normalize(s.aux.xyz - T * .10); let B = cross(nj, T);
    let nv = saturate(dot(nj, v));
    let fade = smoothstep(.0, .6, nv);
    let nl = dot(nj, L);
    if (sl.shadow > .0 && nl > -.2) {
      let h = normalize(L + v);
      let a = dot(h, T) / .42; let c = dot(h, B) / .72; let r2 = a * a + c * c;
      let lobe = exp(-r2 * 1.5); let core = exp(-r2 * 8.);
      let sun = mix(sl.col, vec3f(luma(sl.col)), .6);
      col += sun * iri * smoothstep(-.2, .4, nl) * (bfStruct(saturate(r2 * 1.3 + .1)) * (.03 + .1 * lobe) / PI + bfStruct(.0) * core * .05 / PI) * (.4 + .6 * fade);
    }

    let R = reflect(-v, nj);
    let amb = mix(li.amb, li.specIn, .5);
    let over = .35 + .9 * smoothstep(-.3, .9, R.y + T.y * .5);
    ind += bfStruct(.9 - fade * .8 + (1. - over) * .25) * mix(vec3f(luma(amb)), amb, .4) * iri * (.2 + .52 * fade * sqrt(fade)) * (.5 + .5 * over) * s.ao;
  }
  col *= b.contact;
  gInd = ind + sp * b.rough;
  gAlb = gAlbFor(b.diffC + bfStruct(.4) * iri * .1, b.T, b.hasT);
  return col + ind + sp;
}`;
