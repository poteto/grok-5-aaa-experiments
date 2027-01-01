const INJECT =
  '\n// #include gilair\n' +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> vu: VolU;
@group(2) @binding(1) var histTex: texture_3d<f32>;
@group(2) @binding(2) var outTex: texture_storage_3d<rgba16float, write>;

fn volKeyShadow(p: vec3f) -> f32 {
  if (frame.keyDir.w < 0.5) { return 1.0; }
  let c = frame.keyShadowMat * vec4f(p, 1.0);
  let uv = c.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || c.z <= 0.0 || c.z >= 1.0) { return 1.0; }
  return textureSampleCompareLevel(keyShadowMap, sampShadow, uv, c.z + 0.0008);
}

fn volShadeStorm(p: vec3f, dir: vec3f) -> vec4f {
  let d = volDensity(p);
  if (d.sigma < 1e-7) { return vec4f(0.0); }
  let mist = max(d.sigma - d.haze - d.squall, 0.0);
  let gA = gairFog(p, dir);
  let air = lookAirlight(dir, p) * gA;
  //
  var key = vec3f(0.0);
  let L = frame.keyDir.xyz;
  let c = dot(dir, L); var vis = 1.0;
  if (frame.keyDir.w > 0.5) {
    vis = volKeyShadow(p);
    vis = mix(vis, 1.0, 0.1) * sunGate(p);
    //
    let phs = min(mix(volHG(c, 0.75), volHG(c, 0.3), 0.5), 1.0);
    key = frame.keyColor.rgb * vis * phs * vu.fogB.z;
  }
  let sqc = air * 0.85;
  let lv = frame.beamOrigin.xyz - p;
  let ld2 = dot(lv, lv) + 4.0;
  let glow = frame.beamColor.rgb * vu.beamB.z * min(volPhaseFog(dot(dir, lv * inverseSqrt(ld2))), 0.3) / ld2 * exp(-sqrt(ld2) * 0.004);
  let amb = volSkyAmbient(dir, 0.35) * vu.fogB.y * gA;
  //
  let lost = (1.0 - vis) * 0.5 * smoothstep(0.0, 0.9, c);
  let S = d.haze * (air * (1.0 - lost) + glow) + d.squall * (sqc + key * 0.2 + glow) + mist * vec3f(0.95, 0.98, 1.0) * (mix(amb, air, 0.3) + key * 0.6 + glow);
  let cd = distance(p, frame.camPos.xyz);
  let shaft = key * 0.00008 * exp(-max(p.y, 0.0) / 90.0) * smoothstep(60.0, 300.0, cd) * (1.0 - smoothstep(1100.0, 1900.0, cd));
  return vec4f(S + shaft, d.sigma);
}

fn volShade(p: vec3f, dir: vec3f) -> vec4f {
  if (vu.far.z > 0.0) { return volShadeStorm(p, dir); }
  let d = volDensity(p);
  let sigma = d.sigma;
  if (sigma < 1e-7) { return vec4f(0.0); }
  let albedo = vec3f(0.92, 0.96, 1.0);

  //
  let up1 = volDensityCoarse(p + vec3f(0.0, 10.0, 0.0));
  let up2 = volDensityCoarse(p + vec3f(0.0, 30.0, 0.0));
  let tauAbove = sigma * 4.0 + up1 * 14.0 + up2 * 25.0 + volHeightFogTau(p.y + 45.0, 1.0, 400.0, frame.fog.x * vu.fogA.x + vu.fogA.z * 0.6, frame.fog.y * 0.5);
  //
  let tSky = 1.0 / (1.0 + 0.75 * tauAbove * 0.8);
  let sf = volStackField(p.xz);
  var rockOcc = vec3f(1.0 - 0.5 * exp(-max(sf.x, 0.0) / 7.0) * (1.0 - smoothstep(28.0, 40.0, p.y)));
  if (gairOn()) { rockOcc = gairFog(p, dir); }
  let sprayFrac = saturate(d.spray / max(sigma, 1e-6));
  var amb = volSkyAmbient(dir, 0.35) * mix(tSky, 1.0, 0.15) * rockOcc * vu.fogB.y;
  amb *= 1.0 + 0.15 * sprayFrac;

  //
  var key = vec3f(0.0);
  if (frame.keyDir.w > 0.5) {
    let L = frame.keyDir.xyz;
    let sh = volKeyShadow(p);
    let c = dot(dir, L);
    let k1 = volDensity(p + L * 8.0).sigma;
    let k2 = volDensityCoarse(p + L * 28.0);
    let tauK = sigma * 3.0 + k1 * 12.0 + k2 * 30.0 + volHeightFogTau(p.y + L.y * 45.0, max(L.y, 0.05), 800.0, frame.fog.x * vu.fogA.x, frame.fog.y);
    var ms = 0.0; var a = 1.0; var b = 1.0; var g = 1.0;
    for (var o = 0; o < 3; o++) {
      ms += a * mix(volPhaseKey(c), volPhaseMS(c), 1.0 - g) * exp(-tauK * b);
      a *= 0.5; b *= 0.45; g *= 0.5;
    }
    key = frame.keyColor.rgb * sh * ms * vu.fogB.z;
  }

  //
  let lv = frame.beamOrigin.xyz - p;
  let ld2 = dot(lv, lv) + 1.0;
  let ldir = lv * inverseSqrt(ld2);
  let glow = frame.beamColor.rgb * vu.beamB.z * volPhaseFog(dot(dir, ldir)) / ld2 * exp(-sqrt(ld2) * 0.004);

  let S = sigma * albedo * (amb + key + glow);
  return vec4f(S, sigma);
}

fn froxelInject(id: vec3u) {
  let gs = vec3u(vu.grid.xyz);
  if (any(id >= gs)) { return; }
  let g = vec3f(id);
  let reset = frame.params.w < 0.5;
  let nS = select(1, i32(vu.range.w), reset);
  //
  let cuv = (g.xy + 0.5) / vu.grid.xy;
  let cz = volSliceToDepth((g.z + 0.5) / vu.grid.z);
  let cdir = viewRay(cuv);
  let cp = frame.camPos.xyz + cdir * (cz / max(dot(cdir, frame.camFwd.xyz), 1e-3));
  var h = vec4f(0.0); var hasH = false;
  if (!reset) {
    let dt = clamp(frame.camFwd.w, 0.0, 0.1);
    let pp = cp - vec3f(vu.wind.x, 0.0, vu.wind.y) * 27.0 * dt * 0.8;
    let pc = frame.prevViewProjNJ * vec4f(pp, 1.0);
    if (pc.w > 0.0) {
      let puv = vec2f(pc.x / pc.w * 0.5 + 0.5, 0.5 - pc.y / pc.w * 0.5);
      let uvw = vec3f(puv, volDepthToSlice(pc.w));
      if (all(uvw > vec3f(0.0)) && all(uvw < vec3f(1.0))) {
        h = textureSampleLevel(histTex, sampClamp, uvw, 0.0);
        hasH = true;
      }
    }
  }
  //
  if (hasH && (((id.x / 8u) + (id.y / 8u) + id.z + u32(vu.jitter.w)) & 1u) != 0u) { textureStore(outTex, id, h); return; }
  var acc = vec4f(0.0);
  for (var k = 0; k < nS; k++) {
    var j = vu.jitter.xyz;
    if (nS > 1) {
      let fk = f32(k);
      j = fract(vec3f(0.5, 0.5, 0.5) + fk * vec3f(0.7548776662, 0.5698402910, 0.6180339887) + vu.jitter.xyz);
    }
    let cell = g + vec3f(0.5) + (j - 0.5) * vec3f(0.9, 0.9, 1.0);
    let uv = cell.xy / vu.grid.xy;
    let z = volSliceToDepth(cell.z / vu.grid.z);
    let dir = viewRay(uv);
    let p = frame.camPos.xyz + dir * (z / max(dot(dir, frame.camFwd.xyz), 1e-3));
    acc += volShade(p, dir);
  }
  acc /= f32(nS);

  let res = select(acc, mix(h, acc, 1.0 - (1.0 - vu.range.z) * (1.0 - vu.range.z)), hasH);
  textureStore(outTex, id, res);
}
`;

const INTEGRATE = /* wgsl */ `
fn volFastLight(p: vec3f, dir: vec3f, sigma: f32) -> vec3f {
  var L = vec3f(0.0);
  if (vu.far.z > 0.0) {
    if (frame.flashPos.w <= 0.0) { return L; }
    let v = frame.flashPos.xyz - p;
    let r2 = dot(v, v);
    let l = v * inverseSqrt(max(r2, 1.0));
    let c = dot(dir, l);
    let fall = exp(-sqrt(r2) / 420.0);
    var vis = 1.0;
    if (fall > 0.02) { vis = lookCeiling1(p + vec3f(0.0, 6.0, 0.0), 3); }
    let phase = mix(volHG(c, 0.5), 1.0 / (4.0 * PI), 0.35) * 4.0 * PI;
    return frame.flashColor.rgb * frame.flashPos.w * (0.002 + 0.25 * fall) * phase * mix(0.3, 1.0, vis) * vu.fogB.w * sigma;
  }
  if (frame.flashPos.w > 0.0) {
    let fl = flashLight(p);
    let c = dot(dir, fl.xyz);
    let ph = mix(volPhaseFog(c), 1.0 / (4.0 * PI), 0.4);
    let f1 = volDensityCoarse(p + fl.xyz * 10.0);
    let f2 = volDensityCoarse(p + fl.xyz * 30.0);
    let tauF = sigma * 4.0 + f1 * 14.0 + f2 * 30.0;
    var selfSh = 0.65 * exp(-tauF * 1.5) + 0.35 * exp(-tauF * 0.35);
    var rock = 1.0;
    if (p.y < 60.0 && length(p.xz) < 160.0) {
      for (var k = 1; k <= 4; k++) {
        let q = p + fl.xyz * (f32(k) * 12.0);
        let sf = volStackField(q.xz);
        rock = min(rock, 1.0 - (1.0 - smoothstep(-2.0, 4.0, sf.x)) * (1.0 - smoothstep(sf.y - 4.0, sf.y + 2.0, q.y)));
      }
    }
    selfSh *= mix(0.35, 1.0, rock);
    L += frame.flashColor.rgb * fl.w * ph * vu.fogB.w * 4.0 * PI * 0.25 * selfSh;
  }
  return L * sigma;
}

fn froxelIntegrate(id: vec3u) {
  let gs = vec3u(vu.grid.xyz);
  if (id.x >= gs.x || id.y >= gs.y) { return; }
  let uv = (vec2f(id.xy) + 0.5) / vu.grid.xy;
  let dir = viewRay(uv);
  let invCos = 1.0 / max(dot(dir, frame.camFwd.xyz), 1e-3);
  var L = vec3f(0.0);
  var T = 1.0;
  var zPrev = 0.0;
  for (var k = 0u; k < gs.z; k++) {
    let z1 = volSliceToDepth(f32(k + 1u) / vu.grid.z);
    let len = (z1 - zPrev) * invCos;
    let c = textureLoad(histTex, vec3u(id.xy, k), 0);
    let sigma = max(c.a, 0.0);
    let zm = 0.5 * (z1 + zPrev);
    let p = frame.camPos.xyz + dir * zm * invCos;
    let S = c.rgb + volFastLight(p, dir, sigma);
    let tr = exp(-sigma * len);
    var integ: vec3f;
    if (sigma * len > 1e-4) { integ = S * (1.0 - tr) / sigma; } else { integ = S * len * (1.0 - 0.5 * sigma * len); }
    L += T * integ;
    T *= tr;
    textureStore(outTex, vec3u(id.xy, k), vec4f(L, T));
    zPrev = z1;
  }
}
`;

const FROXEL =
  INJECT +
  INTEGRATE +
  /* wgsl */ `
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) id: vec3u, @builtin(num_workgroups) groups: vec3u) {
  if (groups.z > 1u) { froxelInject(id); } else { froxelIntegrate(id); }
}
`;
export const VOL_FROXEL_INJECT = FROXEL;
export const VOL_FROXEL_INTEGRATE = FROXEL;
