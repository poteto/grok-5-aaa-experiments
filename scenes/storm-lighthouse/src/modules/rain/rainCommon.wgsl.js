export const RAIN_COMMON_WGSL = /* wgsl */ `
struct RainParams {
  wind: vec4f,     //
  fall: vec4f,     //
  look: vec4f,     //
  light: vec4f,    //
  sheet: vec4f,    //
  misc: vec4f,     //
  camVel: vec4f,   //
  beam: vec4f,     //
  splash: vec4f,   //
  veil: vec4f,     //
  flash: vec4f,    //
  gust: vec4f,     //
  splashC: vec4f,  //
  splashL: vec4f,  //
  tower: vec4f,    //
};
@group(2) @binding(0) var<uniform> rp: RainParams;

fn rWind3() -> vec3f { return vec3f(rp.wind.x, 0.0, rp.wind.y); }
fn rPerp3() -> vec3f { return vec3f(-rp.wind.y, 0.0, rp.wind.x); }
fn rFallDir() -> vec3f { return normalize(rWind3() * rp.wind.z + vec3f(0.0, -rp.fall.x, 0.0)); }

//
//
//
fn sheetCoord(p: vec3f) -> vec3f {
  let t = rp.fall.w;
  let along = dot(p, rWind3()) - rp.wind.z * t;
  let y = p.y + rp.fall.x * t;
  let q = along + rp.camVel.w * y;
  return vec3f(q / rp.sheet.y, y / rp.sheet.z, dot(p, rPerp3()) / (rp.sheet.y * 1.7));
}

fn rainSheet(p: vec3f) -> f32 {
  let c = sheetCoord(p);
  let n1 = volNoise(c).a;
  let n2 = volNoise(vec3f(c.x * 2.0 + 0.37, c.y * 2.0 + 0.11, c.z * 2.0 + 0.71)).a;
  let n3 = volNoise(vec3f(c.x * 5.0 + 0.13, c.y * 3.0 + 0.51, c.z * 4.0 + 0.29)).r;
  return n1 * 0.64 + n2 * 0.30 + n3 * 0.20;
}

//
fn rainSquall(p: vec3f) -> f32 {
  let c = sheetCoord(p);
  return volNoise(vec3f(c.x * 0.5 + 0.61, c.y * 0.5 + 0.23, c.z * 0.5 + 0.17)).a;
}

fn rainDensity(p: vec3f) -> f32 {
  let n = rainSheet(p);
  let sq = smoothstep(0.40, 0.62, rainSquall(p));
  let sheets = smoothstep(0.46, 0.64, n) * (0.55 + 0.6 * sq);
  let g = rp.sheet.w;
  let base = mix(0.75, 0.16, rp.sheet.x);
  return saturate(base + sheets * rp.sheet.x * (0.75 + 0.45 * g)) * rp.fall.z;
}

//
//
//
fn rainPhase(cosT: f32) -> f32 {
  let th = acos(clamp(cosT, -1.0, 1.0));
  let fwd = 1.2 * exp(-sqr(th / 0.55));
  let mid = 0.08 * exp(-sqr(th / 1.1));
  let bow = 0.08 * exp(-sqr((th - 2.42) / 0.07));
  return fwd + mid + bow + 0.025;
}

//
//
fn rainBeamVis(i: i32, p: vec3f) -> f32 {
  if (rp.beam.w > 0.5) { return 1.0; }
  let sh = beamShadow(i, p);
  if (sh > 0.01) { return sh; }
  let bd = beamDirI(i);
  let side = normalize(cross(bd, vec3f(0.0, 1.0, 0.0)));
  let up = cross(side, bd);
  let o = frame.beamOrigin.xyz + bd * 5.0;
  var open = beamShadow(i, o);
  open = max(open, beamShadow(i, o + side * 0.15));
  open = max(open, beamShadow(i, o - side * 0.15));
  open = max(open, beamShadow(i, o + up * 0.15));
  open = max(open, beamShadow(i, o - up * 0.15));
  return select(sh, 1.0, open < 0.01);
}

struct RainLight { amb: vec3f, direct: vec3f, flash: vec3f, beam: vec3f };

//
//
fn rainRadiance(p: vec3f, V: vec3f, glint: f32) -> RainLight {
  var o: RainLight;
  //
  //
  //
  let up = vec3f(0.0, 1.0, 0.0);
  let envF = envRadiance(normalize(-V + up * 0.35), 0.8);
  let envUp = envRadiance(normalize(up - V * 0.4), 0.85);
  let sky = shIrradiance(up) * INV_PI;
  o.amb = (envF * 0.45 + envUp * 0.35 + sky * 0.20) * rp.light.x * frame.keyColor.w;
  var d = vec3f(0.0);
  if (frame.keyDir.w > 0.5) {
    d += 0.06 * sunGate(p) * frame.keyColor.rgb * rainPhase(dot(-frame.keyDir.xyz, V)) * rp.light.w;
  }
  o.direct = d;

  //
  var f = vec3f(0.0);
  if (frame.flashPos.w > 0.0) {
    let fl = flashLight(p);
    let deck = frame.flashDir.w * 0.2;
    f = frame.flashColor.rgb * (fl.w * (rainPhase(dot(-fl.xyz, V)) * 1.6 + 0.12) + deck) * rp.light.z;
  }
  o.flash = f;

  var b = vec3f(0.0);
  if (frame.beamOrigin.w > 0.0) {
    for (var i = 0; i < 2; i++) {
      let bl = beamLight(i, p);
      if (bl.w > 0.0) {
        b += frame.beamColor.rgb * bl.w * rainBeamVis(i, p) * rainPhase(dot(-bl.xyz, V)) * glint;
      }
    }
  }
  o.beam = b * rp.light.y;
  return o;
}

//
fn softKnee(c: vec3f, k: f32) -> vec3f {
  let l = maxComp(c);
  return c * (1.0 / (1.0 + l / k));
}
`;
