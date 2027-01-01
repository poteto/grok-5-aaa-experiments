export const FL_SHIM = `

fn flP(i: i32) -> vec4f {
  switch i {
    case 0: { return vec4f(0.0); }
    case 1: { return vec4f(160.0, 1280.0, 12800.0, 14.0); }
    case 2: { return vec4f(1.0, 1.0, 1.0, 0.6); }
    case 3: { return vec4f(skyIrradiance(vec3f(0.0, 1.0, 0.0)), 1.0); }
    case 4: { return vec4f(skyIrradiance(vec3f(0.0, -1.0, 0.0)), 1.0); }
    case 5: { return vec4f(0.00025, 0.002, 0.0, 0.0); }
    case 6: { return vec4f(0.05, 0.0, 1.0, 1.0); }
    case 7: { return vec4f(1.0, 1.0, 1.0, 0.0); }
    case 8: { return vec4f(0.1, 10.0, 5.0, 40.0); }
    case 16: { return vec4f(0.0, 1.0, 1.0, 1.0); }
    default: { return vec4f(0.0); }
  }
}
struct FlLand { a: vec4f, b: vec4f, tex: f32 };
fn flLandAt(xz: vec2f) -> FlLand { var o: FlLand; o.a = vec4f(0.0, -1000.0, 1.0, 1.0); o.b = vec4f(0.0, 1.0, 0.5, 0.0); o.tex = 1.0; return o; }
fn flLandA(xz: vec2f) -> vec4f { return vec4f(0.0, -1000.0, 1.0, 1.0); }
fn flOn() -> f32 { return 0.0; }
fn flGobo(p: vec3f) -> f32 { return 1.0; }

const FL_LW = vec3f(0.2126, 0.7152, 0.0722);
const FL_SNOW = 1.0; const FL_BARK = 3.0; const FL_ROCK = 4.0; const FL_LEAF = 0.5; const FL_TWIG = 0.6; const FL_GROUND = 5.0;
fn flLum(c: vec3f) -> f32 { return dot(c, FL_LW); }
fn flSat(c: vec3f, s: f32) -> vec3f { return max(mix(vec3f(flLum(c)), c, s), vec3f(0.0)); }

// Height of the ground under xz, from the baked map.
fn flGround(xz: vec2f) -> f32 { return flLandA(xz).x; }

fn flCeil(a: vec4f, y: f32, bias: f32) -> f32 {
  let w = max(a.z, 0.02);
  return smoothstep(-w, w, y + bias - a.y);
}
// Sun passing the land itself (ridges, hills), at any distance.
fn flLandVis(p: vec3f) -> f32 {
  let k = flP(0).y;
  if (k <= 0.0) { return 1.0; }
  let a = flLandA(p.xz);
  return mix(1.0, flCeil(a, max(p.y, a.x), flP(17).x), k);
}
// Share of the lookup that lies beyond the shadow cascades.
fn flBeyond(p: vec3f) -> f32 { let s = frame.cascadeSplits.w; return smoothstep(s * 0.85, s, viewDepth(p)); }
// Sun through distant woods, broken into world-fixed flecks.
fn flFarCanopy(p: vec3f, l: FlLand) -> f32 {
  let k = flP(0).z;
  if (k <= 0.0) { return 1.0; }
  let h = max(p.y - l.a.x, 0.0) / max(flP(1).w, 1.0);
  var t = mix(l.b.y, 1.0, smoothstep(0.2, 1.1, h));
  let B = flP(16);
  if (B.x > 0.0 && t < 0.98) {
    let L = frame.sunDir.xyz; let ax = normalize(vec2f(-L.z, L.x));
    let q = vec2f(dot(p.xz, ax), dot(p.xz, L.xz) * 0.25 + p.y * 2.0) * B.y;
    let d = length(p - frame.camPos.xyz);
    let pxw = d * 2.0 * frame.resolution.w / abs(frame.proj[1][1]);
    let n1 = textureSampleLevel(noiseTex, repeatSmp, q * 0.012, 0.0).r;
    let n2 = textureSampleLevel(noiseTex, repeatSmp, q * 0.05 + 0.3, 0.0).g;
    let fine = 1.0 - smoothstep(0.3, 1.5, pxw);
    let n = (n1 - 0.5) * 2.2 + (n2 - 0.5) * 2.0 * fine;
    let amt = B.x * (1.0 - smoothstep(2.0, 8.0, pxw));
    t = mix(t, smoothstep(0.0, 1.0, saturate(t + n * 1.2 * (1.0 - abs(2.0 * t - 1.0) * 0.6))), amt);
  }
  return mix(1.0, t, k);
}
fn flKeyL(p: vec3f, l: FlLand) -> f32 {
  let P = flP(0);
  var v = mix(1.0, flCeil(l.a, max(p.y, l.a.x), flP(17).x * max(1.0, l.tex)), P.y);
  let b = flBeyond(p);
  if (b > 0.0) { v *= mix(1.0, flFarCanopy(p, l), b); }
  return v * flGobo(p);
}
fn flKey(p: vec3f) -> f32 {
  if (flOn() <= 0.0) { return 1.0; }
  return flKeyL(p, flLandAt(p.xz));
}

// Sky visibility at p from terrain and canopy, 0..1.
fn flSkyL(p: vec3f, l: FlLand) -> f32 {
  let h = max(p.y - l.a.x, 0.0);
  let open = smoothstep(0.0, 1.0, h / max(flP(1).w * 1.2, 1.0)) * saturate(l.b.x * 3.0);
  let v = mix(l.a.w, max(l.a.w, 0.95), open);
  return mix(1.0, v, flP(2).z);
}
fn flSkyVis(p: vec3f) -> f32 { return flSkyL(p, flLandAt(p.xz)); }

// Radiance leaving the snow around p.
fn flBounceL(p: vec3f, l: FlLand) -> vec3f {
  let up = flP(3).rgb;
  let sun = frame.sunColor.rgb * max(frame.sunDir.y, 0.03) / PI;
  let near = vec3f(0.88, 0.91, 0.95) * (sun * l.b.z + up * mix(1.0, l.a.w, flP(2).z));
  let h = max(p.y - l.a.x, 0.0);
  return mix(near, flP(4).rgb, 1.0 - exp(-h / 25.0)) * flP(2).y;
}
fn flBounce(p: vec3f) -> vec3f { return flBounceL(p, flLandAt(p.xz)); }

fn flMulti(v: f32, alb: vec3f) -> vec3f {
  let a = 2.0404 * alb - 0.3324; let b = -4.7951 * alb + 0.6417; let c = 2.7552 * alb + 0.6903;
  return max(vec3f(v), ((v * a + b) * v + c) * v);
}
// Indirect irradiance / pi arriving on a surface facing n: sky above, snow below.
fn flAmbL(p: vec3f, n: vec3f, l: FlLand) -> vec3f {
  let sh = skyIrradiance(n);
  let w = saturate(0.5 + 0.5 * n.y);
  let up = flP(3).rgb; let avg = max(flP(4).rgb, vec3f(1e-4));
  let vis = flSkyL(p, l);
  // what the land and trunks hide returns as dim light off them
  let sky = max(sh - (1.0 - w) * avg, up * w * 0.35) * flP(2).x;
  let hid = (1.0 - vis) * w;
  let bo = flBounceL(p, l);
  return sky * vis + bo * (1.0 - w) + hid * (bo * 0.45 + up * 0.1);
}
fn flAmbient(p: vec3f, n: vec3f, ao: f32) -> vec3f { return flAmbL(p, n, flLandAt(p.xz)) * ao * flP(3).w; }
fn flSunColor() -> vec3f { return frame.sunColor.rgb * flP(4).w; }

// Self-shadowing of relief finer than the shadow map, from cavity visibility (Chan 2018).
fn flMicro(nl: f32, ao: f32) -> f32 {
  let ap = 2.0 * ao * ao;
  return mix(1.0, saturate(abs(nl) + ap - 1.0), flP(2).w);
}

// ---- air ----
fn flOD(h0: f32, dy: f32, d: f32, k: f32) -> f32 {
  let a = exp(clamp(-k * h0, -30.0, 6.0));
  let x = clamp(k * dy, -30.0, 30.0);
  var i = 1.0 - 0.5 * x;
  if (abs(x) > 1e-3) { i = (1.0 - exp(-x)) / x; }
  return a * i * d;
}
// Optical depth of the air between camera and p: x clear air and haze, y low mist.
fn flAirOD(ro: vec3f, rd: vec3f, d: f32) -> vec2f {
  let A = flP(5); let B = flP(6);
  return vec2f(A.x * flOD(ro.y - A.z, rd.y * d, d, A.y), A.w * flOD(ro.y - B.y, rd.y * d, d, B.x));
}
const FL_RAY = vec3f(0.55, 1.0, 2.1);   // spectral shape of extinction in clear air, relative to green
fn flAirTrans(od: vec2f) -> vec3f { return exp(-(od.x * FL_RAY + vec3f(od.y))); }
// Radiance of an endless path through the air along rd.
fn flAirLight(rd: vec3f, vis: f32) -> vec3f {
  let B = flP(6);
  let hz = normalize(vec3f(rd.x, clamp(rd.y, 0.015, 0.5), rd.z));
  let sky = skyRadianceLod(hz, 3.0);
  let c = dot(rd, frame.sunDir.xyz);
  let up = flP(3).rgb;
  // shaded air keeps the sky's share only
  let shade = up * vec3f(0.85, 0.97, 1.2) * 0.9;
  return mix(min(shade, sky), sky, saturate(mix(1.0, vis, B.z))) * flP(7).rgb * B.w;
}
fn flAirT(p: vec3f) -> f32 {
  let ro = frame.camPos.xyz; let v = p - ro; let d = max(length(v), 1e-3);
  return flAirTrans(flAirOD(ro, v / d, d)).g;
}
// Only for colour drawn after the air pass (transparents). Opaque surfaces get air automatically.
fn flAir(c: vec3f, p: vec3f) -> vec3f {
  let ro = frame.camPos.xyz; let v = p - ro; let d = max(length(v), 1e-3); let rd = v / d;
  let T = flAirTrans(flAirOD(ro, rd, d));
  return c * T + flAirLight(rd, 1.0) * (1.0 - T);
}

// ---- cascades ----
fn flTap(ci: i32, p: vec3f, n: vec3f, rot: f32, taps: i32) -> f32 {
  let texel = frame.cascadeTexel[ci]; let L = frame.sunDir.xyz;
  let nl = saturate(dot(n, L)); let sn = sqrt(1.0 - nl * nl);
  let M = frame.shadowMat[ci];
  let sp = M * vec4f(p + n * texel * (0.8 + 1.6 * sn) + L * texel * 0.5, 1.0);
  let uv = sp.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.001)) || any(uv > vec2f(0.999)) || sp.z <= 0.0) { return -1.0; }
  let dim = f32(textureDimensions(shadowMap).x);
  let z = sp.z + texel * 0.6 / frame.cascadeDepth[ci];
  // receiver plane slope keeps wide kernels off the surface at grazing light
  let r0 = vec3f(M[0].x, M[1].x, M[2].x); let r1 = vec3f(M[0].y, M[1].y, M[2].y); let r2 = vec3f(M[0].z, M[1].z, M[2].z);
  let s0 = dot(r0, r0); let s1 = dot(r1, r1); let s2 = dot(r2, r2);
  let gz = sqrt(s2) / max(dot(n, r2) / sqrt(s2), 0.15);
  let dz = clamp(vec2f(-2.0 * dot(n, r0) / s0, 2.0 * dot(n, r1) / s1) * gz, vec2f(-8.0), vec2f(8.0));
  let rad = max(frame.params.x, 1.0) / dim;
  var s = 0.0;
  let cs = cos(rot); let si = sin(rot);
  for (var i = 0; i < taps; i++) {
    let a = f32(i) * 2.39996; let r = sqrt((f32(i) + 0.5) / f32(taps)) * rad;
    let o0 = vec2f(cos(a), sin(a)) * r; let o = vec2f(o0.x * cs - o0.y * si, o0.x * si + o0.y * cs);
    s += textureSampleCompareLevel(shadowMap, shadowSmp, uv + o, ci, z + dot(dz, o));
  }
  return s / f32(taps);
}
fn flCasc(p: vec3f, n: vec3f, px: vec2f, taps: i32) -> f32 {
  let vd = viewDepth(p);
  var ci = cascadeIndex(vd);
  let rot = fract(52.9829189 * fract(dot(px + 5.588238 * (frame.misc.x % 64.0), vec2f(0.06711056, 0.00583715)))) * TAU;
  var s = flTap(ci, p, n, rot, taps);
  for (var k = 0; k < 3; k++) { if (s < 0.0 && ci < 3) { ci++; s = flTap(ci, p, n, rot, taps); } }
  if (s < 0.0) { return 1.0; }
  let split = frame.cascadeSplits[ci];
  let t = saturate((vd - split * 0.88) / (split * 0.12));
  if (t > 0.0 && ci < 3) { let s2 = flTap(ci + 1, p, n, rot, 4); if (s2 >= 0.0) { s = mix(s, s2, t); } }
  if (ci == 3) { s = mix(s, 1.0, smoothstep(split * 0.85, split, vd)); }
  return s;
}
// Full sun visibility: shadow cascades near, land and distant woods everywhere.
fn flSunVis(p: vec3f, n: vec3f, px: vec2f) -> f32 {
  let k = flKey(p);
  if (k <= 0.001) { return 0.0; }
  return k * flCasc(p, n, px, 8);
}
// One or two taps, for vertex shaders, twigs and particles.
fn flSunVisCheap(p: vec3f) -> f32 {
  let k = flKey(p);
  if (k <= 0.001) { return 0.0; }
  var ci = cascadeIndex(viewDepth(p));
  for (var i = 0; i < 4; i++) {
    if (ci > 3) { break; }
    let sp = frame.shadowMat[ci] * vec4f(p, 1.0);
    let uv = sp.xy * vec2f(0.5, -0.5) + 0.5;
    if (all(uv > vec2f(0.001)) && all(uv < vec2f(0.999)) && sp.z > 0.0) {
      let o = 1.2 / f32(textureDimensions(shadowMap).x);
      let s = 0.5 * (textureSampleCompareLevel(shadowMap, shadowSmp, uv + vec2f(o, 0.5 * o), ci, sp.z) + textureSampleCompareLevel(shadowMap, shadowSmp, uv - vec2f(o, 0.5 * o), ci, sp.z));
      return k * mix(s, 1.0, flBeyond(p));
    }
    ci++;
  }
  return k;
}

// ---- surfaces ----
struct FlSurf {
  p: vec3f, n: vec3f, ng: vec3f, albedo: vec3f,
  rough: f32, ao: f32, f0: f32, trans: f32, snow: f32, vis: f32, wrap: f32,
};
struct FlOut { color: vec3f, direct: vec3f, ambient: vec3f, vis: f32 };
fn flSurf(p: vec3f, n: vec3f, albedo: vec3f) -> FlSurf {
  var s: FlSurf; s.p = p; s.n = n; s.ng = n; s.albedo = albedo;
  s.rough = 0.8; s.ao = 1.0; s.f0 = 0.04; s.trans = 0.0; s.snow = 0.0; s.vis = 1.0; s.wrap = 0.0;
  return s;
}
fn flF(f0: f32, c: f32) -> f32 { let m = saturate(1.0 - c); let m2 = m * m; return f0 + (1.0 - f0) * m2 * m2 * m; }
fn flSpec(n: vec3f, v: vec3f, l: vec3f, rough: f32, f0: f32) -> f32 {
  let h = normalize(v + l); let nl = max(dot(n, l), 1e-4); let nv = max(dot(n, v), 1e-3); let nh = saturate(dot(n, h));
  let a = max(rough * rough, 0.01); let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0;
  let D = a2 / (PI * d * d);
  let V = 0.5 / max(nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2), 1e-4);
  return min(D * V * flF(f0, dot(v, h)) * nl, 8.0);
}
// Rough diffuse (energy-preserving Oren-Nayar fit), times N.L, divided by pi.
fn flDiff(n: vec3f, v: vec3f, l: vec3f, rough: f32, nl: f32) -> f32 {
  let nv = max(dot(n, v), 0.02);
  let s = dot(l, v) - nl * nv;
  let st = select(s, s / max(max(nl, nv), 0.05), s > 0.0);
  let A = 1.0 / (1.0 + 0.2878 * rough);
  return max(nl, 0.0) * A * (1.0 + rough * st) / PI;
}
// Snow response (fitted to a Monte Carlo reference), times N.L.
fn flSnowBRDF(n: vec3f, l: vec3f, v: vec3f) -> vec3f {
  let nb = select(n, normalize(n + l * (0.12 - dot(n, l))), dot(n, l) < 0.12);
  let di = dot(nb, l); let dv = dot(nb, v);
  let I = clamp(di, 0.04, 1.0); let O = clamp(dv, 0.04, 1.0);
  let H = clamp(dot(l, v) - di * dv, -1.0, 1.0);
  let T = max(1.0 + H + I * O, 0.0); let D1 = 0.0214583 + T; let io = vec2f(I, O);
  let R = 1.0 - 0.853689 / (1.0 + io * (1.55898 + 6.79719 * io)); let S = I + O;
  let nf = -0.0566573 / (I + 0.1) + 1.37313 + I * (-0.562924 + 0.308677 * I);
  let F = nf * ((0.0946763 * inverseSqrt(D1) / D1 + 0.269462 / (0.103356 + T)) / (S + 0.188658) + 1.15 * R.x * R.y);
  let G = (0.944918 + 0.127841 * I) * (0.937358 + (0.478442 * I - 0.220266) * (O - 0.6667) + H * ((0.0682704 * H * H * H + 0.258476) / (S + 0.063806) - 0.485782 / (0.3 + T)));
  let Lo = (0.499938 + I + 0.1576 * (1.0 - I)) * (0.428571 + 0.857143 * O);
  return min(max(vec3f(mix(F, G, 0.8)) - vec3f(0.0224834, 0.0151269, 0.0103259) * Lo, vec3f(0.0)) / PI, vec3f(0.6));
}

fn flLightV(s: FlSurf, v: vec3f, vis: f32, l: FlLand) -> FlOut {
  let L = frame.sunDir.xyz; let E = flSunColor(); let B = flP(16);
  let nl = dot(s.n, L); let ngl = dot(s.ng, L);
  let term = smoothstep(-0.12 - s.wrap * 0.5, 0.12, ngl);
  var o: FlOut; o.vis = vis * s.vis;
  var d = vec3f(0.0);
  if (o.vis > 0.001) {
    let mic = mix(flMicro(nl, s.ao), 1.0, s.snow * 0.7);
    let sh = o.vis * term * mic;
    if (s.snow < 0.999) {
      let w = s.wrap;
      var df = flDiff(s.n, v, L, s.rough, nl);
      if (w > 0.0) { df = max(df, saturate((nl + w) / (1.0 + w)) / ((1.0 + w) * PI)); }
      d = (s.albedo * df + vec3f(flSpec(s.n, v, L, s.rough, s.f0) * B.z * step(0.0, nl))) * sh;
      if (s.trans > 0.0) {
        let back = pow(saturate(dot(v, -L)), 4.0);
        d += s.albedo * s.albedo * (s.trans * B.w * o.vis * (saturate(0.3 - nl) * 0.5 + back * 0.8) / PI) * 2.0;
      }
    }
    if (s.snow > 0.001) {
      let gate = smoothstep(-0.03, 0.08, ngl);
      let irr = mix(max(nl, 0.0), max((nl + 0.3) / 1.3, 0.0), 0.4) * gate;
      var sn = flSnowBRDF(s.n, L, v) * irr * s.albedo * o.vis * mic;
      sn += vec3f(flSpec(s.n, v, L, 0.6, 0.018)) * 0.3 * o.vis * gate;
      if (s.trans > 0.0) { sn += vec3f(0.75, 0.88, 1.0) * s.trans * o.vis * (1.0 - gate * 0.7) * (0.08 + 0.12 * pow(saturate(dot(v, -L)), 4.0)) / PI * 2.0; }
      d = mix(d, sn, s.snow);
    }
    d *= E;
  }
  let amb = flAmbL(s.p, s.n, l) * flP(3).w;
  let occ = flMulti(s.ao, s.albedo);
  let snowOcc = exp(-vec3f(1.0, 0.75, 0.5) * (1.0 - s.ao) * 0.9);
  var a = s.albedo * amb * mix(occ, snowOcc, s.snow);
  // sky reflection, occluded
  let nv = max(dot(s.n, v), 1e-3);
  let r = reflect(-v, s.n);
  let fr = s.f0 + (max(1.0 - s.rough, s.f0) - s.f0) * pow(1.0 - nv, 5.0);
  let so = saturate(pow(nv + s.ao, exp2(-16.0 * s.rough - 1.0)) - 1.0 + s.ao);
  let env = mix(flBounceL(s.p, l), skyRadianceLod(r, s.rough * 6.0) * flSkyL(s.p, l) * flP(2).x, smoothstep(-0.1, 0.25, r.y));
  a += env * fr * so * mix(1.0 - 0.6 * s.rough, 0.15, s.snow) * B.z;
  o.direct = d; o.ambient = a; o.color = d + a;
  return o;
}
fn flLight(s: FlSurf, px: vec2f) -> FlOut {
  let l = flLandAt(s.p.xz);
  let v = normalize(frame.camPos.xyz - s.p);
  var vis = 0.0;
  if (dot(s.ng, frame.sunDir.xyz) > -0.12 - s.wrap * 0.5 || s.trans > 0.0) {
    vis = 1.0; if (flOn() > 0.0) { vis = flKeyL(s.p, l); }
    if (vis * s.vis > 0.001) { vis *= flCasc(s.p, s.ng, px, 8); }
  }
  return flLightV(s, v, vis, l);
}
// One call: lit radiance, with the ambient share recorded for gOut()/flOut().
fn flShade(s: FlSurf, px: vec2f) -> vec3f {
  let o = flLight(s, px);
  setAmbientFraction(o.ambient, o.color);
  return o.color;
}
// Snow lying on ground or on objects. tint multiplies fresh snow albedo (use vec3f(1.0)).
fn flSnow(p: vec3f, n: vec3f, ng: vec3f, ao: f32, tint: vec3f, px: vec2f) -> vec3f {
  var s = flSurf(p, n, vec3f(0.93, 0.95, 0.97) * tint); s.ng = ng; s.ao = ao; s.snow = 1.0; s.rough = 0.6; s.f0 = 0.018;
  return flShade(s, px);
}
// Twigs, grass, needles: t along the fibre, n outward from the clump. Safe in vertex and compute shaders.
fn flFiber(p: vec3f, t: vec3f, n: vec3f, albedo: vec3f, ao: f32, trans: f32) -> vec3f {
  let l = flLandAt(p.xz);
  let L = frame.sunDir.xyz; let v = normalize(frame.camPos.xyz - p);
  let vis = flSunVisCheap(p + L * 0.05);
  let tl = dot(t, L); let kk = sqrt(max(1.0 - tl * tl, 0.0));
  let side = saturate(dot(n, L) * 0.5 + 0.5);
  let back = pow(saturate(dot(v, -L) * 0.8 + 0.2), 4.0);
  let d = albedo * flSunColor() * vis * (kk * mix(0.35, 1.0, side) * 0.32 / PI * 1.6 + trans * flP(16).w * back * 0.5 / PI * (0.5 + albedo)) * mix(0.5, 1.0, ao);
  let a = albedo * flAmbL(p, n, l) * flP(3).w * flMulti(ao, albedo);
  setAmbientFraction(a, d + a);
  return d + a;
}
// Distant crowns and forest seen as a mass. depth 0 at the outer surface .. 1 deep inside.
fn flCanopy(p: vec3f, n: vec3f, albedo: vec3f, depth: f32, snow: f32) -> vec3f {
  let l = flLandAt(p.xz);
  let L = frame.sunDir.xyz; let v = normalize(frame.camPos.xyz - p);
  let vis = flSunVisCheap(p);
  let nl = dot(n, L);
  let self_ = exp(-depth * 3.0) * saturate(nl * 0.7 + 0.35);
  let c = dot(v, -L);
  let ph = 0.7 + 1.6 * pow(saturate(c), 6.0) * (1.0 - depth);
  let alb = mix(albedo, vec3f(0.85, 0.88, 0.92), snow);
  let d = alb * flSunColor() * vis * self_ * ph * 0.55 / PI;
  let a = alb * flAmbL(p, n, l) * flP(3).w * exp(-depth * 1.5);
  setAmbientFraction(a, d + a);
  return d + a;
}
// G-buffer output for surfaces lit through this interface.
fn flOut(color: vec3f, vel: vec2f, n: vec3f, rough: f32, cls: f32) -> GOut {
  return gOut(color, vel, n, rough, cls + select(0.0, 8.0, flOn() > 0.0));
}
`;
export const hasLight = (common) => common.includes('fn flShade(');

const HOSTED = FL_SHIM.replace(
  'case 3: { return vec4f(skyIrradiance(vec3f(0.0, 1.0, 0.0)), 1.0); }',
  'case 3: { return vec4f(skyIrradiance(vec3f(0.0, 1.0, 0.0)), 1.5); }',
)
  .replace(
    'fn flLandVis(p: vec3f) -> f32 {',
    'fn flLandVis(p: vec3f) -> f32 { return landShade(p); }\nfn flLandVis0(p: vec3f) -> f32 {',
  )
  .replace(
    'fn flKey(p: vec3f) -> f32 {',
    'fn flKey(p: vec3f) -> f32 { return landShade(p); }\nfn flKey0(p: vec3f) -> f32 {',
  )
  .replace(
    'fn flGround(xz: vec2f) -> f32 { return flLandA(xz).x; }',
    'fn flGround(xz: vec2f) -> f32 { return landGround(xz); }',
  );
export const withLight = (common) =>
  hasLight(common) ? common : common + (common.includes('fn landShade(') ? HOSTED : FL_SHIM);

export const landVisWGSL = (common) =>
  '\nfn hostLandVis(p: vec3f) -> f32 { return ' +
  (hasLight(common)
    ? common.includes('fn flKey(')
      ? 'flKey(p)'
      : 'flLandVis(p)'
    : common.includes('fn landShade(')
      ? 'landShade(p)'
      : '1.0') +
  '; }\n';
