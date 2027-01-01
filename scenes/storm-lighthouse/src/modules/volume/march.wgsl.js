export const VOL_BEAM_MARCH = /* wgsl */ `
@group(2) @binding(0) var<uniform> vu: VolU;
@group(2) @binding(1) var densTex: texture_3d<f32>;
@group(2) @binding(2) var integTex: texture_3d<f32>;
@group(2) @binding(3) var outTex: texture_storage_2d<rgba16float, write>;
@group(2) @binding(4) var depthTex: texture_depth_2d;

fn volIgn(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }

//
fn volIntegAt(uv: vec2f, z: f32) -> vec4f {
  let s = volDepthToSlice(z) * vu.grid.z;
  let w = (s - 0.5) / vu.grid.z;
  if (s < 1.0) {
    let a = textureSampleLevel(integTex, sampClamp, vec3f(uv, 0.5 / vu.grid.z), 0.0);
    return mix(vec4f(0.0, 0.0, 0.0, 1.0), a, saturate(s));
  }
  return textureSampleLevel(integTex, sampClamp, vec3f(uv, w), 0.0);
}
fn volDensAt(uv: vec2f, z: f32, p: vec3f) -> f32 {
  let s = volDepthToSlice(z);
  if (s >= 1.0) { return volDensityCoarse(p); }
  return textureSampleLevel(densTex, sampClamp, vec3f(uv, s), 0.0).a;
}

//
fn volConeInterval(o: vec3f, d: vec3f, tMax: f32, zMin: f32, zMax: f32) -> vec2f {
  //
  var t0 = 0.0; var t1 = tMax;
  if (abs(d.z) > 1e-6) {
    let ta = (zMin - o.z) / d.z; let tb = (zMax - o.z) / d.z;
    t0 = max(t0, min(ta, tb)); t1 = min(t1, max(ta, tb));
  } else if (o.z < zMin || o.z > zMax) { return vec2f(1.0, 0.0); }
  if (t0 >= t1) { return vec2f(1.0, 0.0); }
  let a = d.x * d.x + d.y * d.y - d.z * d.z;
  let b = o.x * d.x + o.y * d.y - o.z * d.z;
  let c = o.x * o.x + o.y * o.y - o.z * o.z;
  var r0 = t0; var r1 = t0;
  var n = 0;
  if (abs(a) < 1e-7) {
    if (abs(b) > 1e-9) { r0 = -c / (2.0 * b); r1 = r0; n = 1; }
  } else {
    let disc = b * b - a * c;
    if (disc > 0.0) {
      let q = sqrt(disc);
      let ra = (-b - q) / a; let rb = (-b + q) / a;
      r0 = min(ra, rb); r1 = max(ra, rb); n = 2;
    }
  }
  //
  var cuts = array<f32, 4>(t0, t1, t1, t1);
  var m = 1;
  if (n >= 1 && r0 > t0 && r0 < t1) { cuts[m] = r0; m++; }
  if (n == 2 && r1 > t0 && r1 < t1 && r1 > r0) { cuts[m] = r1; m++; }
  cuts[m] = t1;
  var lo = 1e30; var hi = -1e30;
  for (var k = 0; k < m; k++) {
    let sa = cuts[k]; let sb = cuts[k + 1];
    let tm = 0.5 * (sa + sb);
    let pm = o + d * tm;
    if (pm.x * pm.x + pm.y * pm.y <= pm.z * pm.z) { lo = min(lo, sa); hi = max(hi, sb); }
  }
  if (lo > hi) { return vec2f(1.0, 0.0); }
  return vec2f(lo, hi);
}

//
fn volBeamMarchCone(i: i32, ro: vec3f, rd: vec3f, tMax: f32, uv: vec2f, jit: f32, tanB: f32, mode: i32) -> vec3f {
  let fr = volBeamFrame(i);
  let b = volBeamBack();
  let apex = frame.beamOrigin.xyz - fr[2] * b;
  let sx = 1.0 / tanB; let sy = 1.0 / (tanB * 1.25);
  let oc = ro - apex;
  let o = vec3f(dot(oc, fr[0]) * sx, dot(oc, fr[1]) * sy, dot(oc, fr[2]));
  let d = vec3f(dot(rd, fr[0]) * sx, dot(rd, fr[1]) * sy, dot(rd, fr[2]));
  let range = frame.beamColor.w;
  let seg = volConeInterval(o, d, tMax, b, b + range);
  if (seg.x >= seg.y) { return vec3f(0.0); }

  //
  let tc = dot(apex - ro, rd);
  let h = max(length(ro + rd * tc - apex), 0.3);
  let ta = atan((seg.x - tc) / h);
  let tb = atan((seg.y - tc) / h);
  let chord = seg.y - seg.x;
  var nBase = vu.beamC.x;
  //
  if (beamProbe[i].x < 0.5 && beamProbe[i].y > 0.01) { nBase *= 2.0; }
  if (mode == 1) { nBase = 6.0; }
  var N = i32(clamp(nBase * (0.5 + chord / 60.0), 5.0, max(nBase * 2.0, 6.0)));
  if (vu.far.z > 0.0) { N = select(clamp(N, 5, 14), 4, mode == 1); }
  let dth = (tb - ta) / f32(N);
  let cosV = dot(rd, frame.camFwd.xyz);
  var sum = vec3f(0.0);
  for (var k = 0; k < N; k++) {
    let th = ta + (f32(k) + jit) * dth;
    let t = tc + h * tan(th);
    let p = ro + rd * t;
    let v = p - frame.beamOrigin.xyz;
    let bs = volBeamAt(i, v);
    if (mode == 0 && bs.e <= 0.0) { continue; }
    if (mode == 1 && bs.halo <= 0.0) { continue; }
    let z = t * cosV;
    var sigma = 0.0;
    if (vu.far.z > 0.0) { if (mode == 0) { sigma = volBeamMedium(p); } else { sigma = vu.far.w * 0.6; } }
    else { sigma = mix(volDensityCoarse(p), volDensAt(uv, z, p), vu.beamC.z); }
    let Tv = volIntegAt(uv, z).a;
    let tauL = volBeamTau(p);
    let c = dot(bs.dir, -rd);
    let sh = volBeamShadow(i, p);
    let rr = (t - tc) * (t - tc) + h * h;   //
    var L = 0.0;
    if (mode == 0) {
      //
      var bph = mix(volPhaseFog(c), volPhaseSide(c), vu.beamC.w);
      if (vu.far.z > 0.0) { bph = 0.6 * bph / (0.6 + bph); }   //
      let single = bs.e * bph * exp(-tauL) * sh;
      let msE = (bs.core * 0.5 + bs.skirt * 1.5) / bs.r2 * smoothstep(0.0, 1.5, bs.s);
      let ms = msE * volPhaseMS(c) * exp(-tauL * 0.35) * mix(1.0, sh, 0.7) * vu.beamC.y * (1.0 - exp(-tauL * 1.5 - 0.05));
      L = single + ms;
    } else {
      //
      L = bs.halo * volPhaseMS(c) * exp(-tauL * 0.3) * mix(1.0, sh, 0.5) * vu.beamB.y * (1.0 - exp(-tauL * 2.0 - 0.08));
    }
    var fade = 1.0 - smoothstep(range * 0.6, range, bs.s);
    //
    if (vu.far.z > 0.0) { fade *= exp(-max(bs.s - 10.0, 0.0) / 140.0); }
    sum += vec3f(sigma * Tv * L * fade * rr);
  }
  return sum * dth / h * vu.beamA.x * frame.beamColor.rgb;
}

fn volBeamMarch(i: i32, ro: vec3f, rd: vec3f, tMax: f32, uv: vec2f, jit: f32) -> vec3f {
  var L = volBeamMarchCone(i, ro, rd, tMax, uv, jit, vu.beamA.w * 2.0, 0);
  if (vu.beamB.y > 0.0) { L += volBeamMarchCone(i, ro, rd, tMax, uv, fract(jit + 0.5), vu.beamA.w * 4.0, 1); }
  return L;
}

@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let hres = vec2u(vu.misc.yz);
  if (any(id.xy >= hres)) { return; }
  let full = vec2i(frame.resolution.xy);
  let base = vec2i(id.xy) * 2;
  //
  var dmin = 1.0; var dmax = 0.0;
  for (var k = 0; k < 4; k++) {
    let q = min(base + vec2i(k & 1, k >> 1), full - 1);
    let dd = textureLoad(depthTex, q, 0);
    dmin = min(dmin, dd); dmax = max(dmax, dd);
  }
  let pick = select(dmin, dmax, ((id.x + id.y) & 1u) == 0u);
  let uv = (vec2f(base) + 1.0) * frame.resolution.zw;
  let rd = viewRayJittered(uv);
  var tMax = 1e5;
  var zLin = 1e5;
  if (pick > 0.0) {
    zLin = linearDepth(pick);
    tMax = zLin / max(dot(rd, frame.camFwd.xyz), 1e-3);
  }
  let jit = volIgn(vec2f(id.xy));
  var L = vec3f(0.0);
  if (frame.beamOrigin.w > 0.0) {
    for (var i = 0; i < 2; i++) { L += volBeamMarch(i, frame.camPos.xyz, rd, tMax, uv, jit); }
  }
  L = min(L, vec3f(4000.0));
  textureStore(outTex, id.xy, vec4f(L, min(zLin, 6e4)));
}
`;
