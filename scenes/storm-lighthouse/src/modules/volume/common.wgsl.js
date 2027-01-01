import { LOOK_ATMO_WGSL } from '../look/atmo.wgsl.js';
export const VOL_COMMON =
  /* wgsl */ `
struct VolU {
  grid: vec4f,
  range: vec4f,
  jitter: vec4f,
  fogA: vec4f,
  fogB: vec4f,
  beamA: vec4f,
  beamB: vec4f,
  beamC: vec4f,
  stackFb: vec4f,
  wind: vec4f,
  misc: vec4f,
  far: vec4f,
  farSea: vec4f,
};

const VOL_LOOP: f32 = 24.0;

fn volSliceToDepth(s: f32) -> f32 { return vu.range.x * (exp(vu.grid.w * s) - 1.0) / vu.range.y; }
fn volDepthToSlice(z: f32) -> f32 { return log(1.0 + max(z, 0.0) / vu.range.x * vu.range.y) / vu.grid.w; }

fn volHG(c: f32, g: f32) -> f32 {
  let g2 = g * g;
  let d = (1.0 - g) * (1.0 - g) + 2.0 * g * (1.0 - c);
  return (1.0 - g2) / (4.0 * PI * d * sqrt(max(d, 1e-6)));
}
fn volDraine(c: f32, g: f32, a: f32) -> f32 {
  return volHG(c, g) * (1.0 + a * c * c) / (1.0 + a * (1.0 + 2.0 * g * g) / 3.0);
}
fn volPhaseFog(c: f32) -> f32 {
  return 0.42 * volHG(c, 0.93) + 0.58 * volDraine(c, 0.56, 6.0);
}
fn volPhaseSide(c: f32) -> f32 { return mix(volHG(c, 0.6), volHG(c, -0.25), 0.2); }
fn volPhaseKey(c: f32) -> f32 { return mix(volHG(c, 0.7), volHG(c, 0.3), 0.4); }
fn volPhaseMS(c: f32) -> f32 { return mix(volHG(c, 0.45), volHG(c, -0.2), 0.25); }

fn volSkyAmbient(dir: vec3f, g: f32) -> vec3f {
  let c0 = skySH[0].rgb * (0.282095 / PI);
  let c1 = (skySH[1].rgb * dir.y + skySH[2].rgb * dir.z + skySH[3].rgb * dir.x) * (0.488603 / (2.0 * PI / 3.0));
  let c2 = (skySH[4].rgb * 1.092548 * dir.x * dir.y + skySH[5].rgb * 1.092548 * dir.y * dir.z
    + skySH[6].rgb * 0.315392 * (3.0 * dir.z * dir.z - 1.0) + skySH[7].rgb * 1.092548 * dir.x * dir.z
    + skySH[8].rgb * 0.546274 * (dir.x * dir.x - dir.y * dir.y)) / (PI / 4.0);
  return max(c0 + c1 * g + c2 * g * g, vec3f(0.0)) * frame.keyColor.w;
}

fn volSeaHeight(xz: vec2f) -> vec2f {
  if (vu.misc.x < 0.5 || oceanShared.params.x > 0.5) {
    let d = oceanDisplaceAt(xz);
    return vec2f(oceanHeightAt(xz), d.w);
  }
  var h = 0.0;
  for (var k = 0; k < 4; k++) {
    let a = f32(k) * 0.7; let dir = vec2f(cos(a * 0.3), sin(a * 0.3));
    let wl = 160.0 / pow(1.6, f32(k)); let kk = TAU / wl; let w = sqrt(9.81 * kk);
    let amp = 4.0 / pow(1.7, f32(k));
    let ph = dot(dir, xz) * kk - w * frame.camPos.w * floor(24.0 * w / TAU + 0.5) * TAU / (24.0 * w);
    h += amp * sin(ph);
  }
  return vec2f(h, saturate(h / 6.0));
}

fn volStackField(xz: vec2f) -> vec2f {
  if (vu.stackFb.w < 0.5 || stackFieldAt(vec2f(0.0)).x < 5000.0) {
    let f = stackFieldAt(xz);
    return f.xy;
  }
  let r = vu.stackFb.xy;
  let q = xz / r;
  let l = length(q);
  let d = (l - 1.0) * min(r.x, r.y);
  return vec2f(d, select(-100.0, vu.stackFb.z, l < 1.0));
}

fn volWindCoord(p: vec3f) -> vec3f {
  return vec3f(dot(p.xz, vu.wind.xy), p.y, dot(p.xz, vu.wind.zw));
}
const VOL_TRAVEL: f32 = 648.0;

struct VolDensity { sigma: f32, spray: f32, haze: f32, squall: f32 };

fn volRemap(x: f32, a: f32, b: f32) -> f32 { return saturate((x - a) / (b - a)); }

fn volBank(wc: vec3f, ph: f32) -> vec4f {
  let uvw = vec3f(wc.x / (VOL_TRAVEL * 0.5) - ph * 2.0, wc.y / 160.0 + ph, wc.z / 170.0);
  return volNoise(uvw);
}

fn volDensity(p: vec3f) -> VolDensity {
  let t = vu.misc.w;
  let ph = t / VOL_LOOP;
  var wc = volWindCoord(p);
  let y = p.y;
  let gust = frame.wind.w;

  if (vu.far.z > 0.0) {
    let dist0 = length(p - frame.camPos.xyz);
    if (dist0 > 450.0 || (y > 100.0 && vu.fogA.z <= 0.0)) {
      var f: VolDensity;
      f.haze = lookHaze(p, dist0); f.squall = lookSquall(p, dist0);
      f.sigma = f.haze + f.squall; f.spray = 0.0;
      return f;
    }
  }
  var sea = vec2f(0.0);
  if (y < 40.0) { sea = volSeaHeight(p.xz); }
  let hs = max(y - sea.x, 0.0);
  let sf = volStackField(p.xz);
  let sd = max(sf.x, 0.0);

  let wq = volNoise(vec3f(wc.x / (VOL_TRAVEL * 0.5) - ph * 2.0, wc.y / 120.0, wc.z / 210.0) + vec3f(0.21, 0.63, 0.11));
  let warp = (wq.ag - 0.5) * vec2f(60.0, 40.0);
  wc = vec3f(wc.x + warp.x * 0.5, wc.y, wc.z + warp.y);

  let nb = volBank(wc, ph);
  let nb2 = volNoise(vec3f(wc.x / (VOL_TRAVEL * 0.25) - ph * 4.0, wc.y / 60.0 - ph, wc.z / 70.0) + 0.37);
  let nb3 = volNoise(vec3f(wc.x / (VOL_TRAVEL * 0.125) - ph * 8.0, wc.y / 26.0 + ph * 2.0, wc.z / 30.0) + 0.71);

  let hfog = exp(-max(y - frame.fog.z, 0.0) * frame.fog.y);
  var sigma = frame.fog.x * vu.fogA.x * hfog * (0.5 + 1.0 * nb2.a);
  var haze = 0.0; var sq = 0.0;
  let dist = length(p - frame.camPos.xyz);
  if (vu.far.z > 0.0) { haze = lookHaze(p, dist); sq = lookSquall(p, dist); sigma = haze + sq; }

  let cover = volRemap(nb.r * 0.7 + nb.a * 0.5 - 0.1, 0.54, 0.7);
  let bankTop = 6.0 + 26.0 * cover * (0.6 + 0.6 * nb2.g);
  let hRel = y / max(bankTop, 1.0);
  var bank = cover * (1.0 - smoothstep(0.35, 1.0, hRel));
  let erode = (1.0 - nb2.r) * 0.55 + (1.0 - nb3.g) * 0.3;
  bank = volRemap(bank, min(erode * (0.4 + 0.6 * hRel), 0.95), 1.0) * step(hRel, 1.0);
  bank *= 0.6 + 0.8 * nb3.r;
  sigma += vu.fogA.y * bank;

  let shear = wc.x + y * 1.8;
  if (vu.fogA.z > 0.0) {
  let rn = volNoise(vec3f(shear / (VOL_TRAVEL * 0.5) - ph * 2.0, y / 500.0 + ph * 3.0, wc.z / 110.0));
  let rn2 = volNoise(vec3f(shear / (VOL_TRAVEL * 0.125) - ph * 8.0, y / 160.0 + ph * 6.0, wc.z / 24.0));
  let curtain = volRemap(rn.a * 0.7 + rn.g * 0.5 - 0.1, 0.45, 0.75);
  let rainS = vu.fogA.z * frame.fogColor.w * (0.35 + 1.6 * curtain * (0.6 + 0.8 * rn2.r)) * exp(-max(y, 0.0) / 300.0) * (0.8 + 0.4 * gust);
  sigma += rainS;
  }

  var spray = 0.0;
  if (hs < 50.0) {
    let sn = volNoise(vec3f(wc.x / (VOL_TRAVEL * 0.125) - ph * 8.0, hs / 18.0 - ph * 2.0, wc.z / 16.0));
    let sn2 = volNoise(vec3f(wc.x / (VOL_TRAVEL * 0.0625) - ph * 16.0, hs / 9.0 - ph * 3.0, wc.z / 7.0) + 0.5);
    let gustN = volRemap(nb2.g * 0.6 + nb.a * 0.5 - 0.05, 0.35, 0.7);
    var streak = volRemap(sn.r * 0.6 + sn2.r * 0.5 + sn.b * 0.2 - 0.15, 0.4, 0.75);
    streak *= streak * (0.25 + 1.6 * gustN);
    let crest = 0.35 + 1.3 * saturate(sea.y);
    let hS = 3.0 + 4.0 * gustN * crest;
    spray = vu.fogA.w * exp(-hs / hS) * (0.12 + 2.2 * streak) * crest * (0.75 + 0.5 * gust);
    spray += vu.fogA.w * 0.25 * exp(-hs / 10.0) * (0.3 + 1.2 * gustN);

  }

  var smist = 0.0;
  if (sd < 140.0 && y < 100.0) {
    let radial = p.xz / max(length(p.xz), 1e-3);
    let windward = saturate(-dot(radial, vu.wind.xy));
    let lee = saturate(dot(radial, vu.wind.xy));
    let P = 6.0;
    let ph0 = fract(t / P + nb.g * 0.7);
    let ph1 = fract(ph0 + 0.5);
    let w0 = 1.0 - abs(2.0 * ph0 - 1.0);
    let vel = vec3f(vu.wind.x * 10.0, 6.0, vu.wind.y * 10.0);
    let q0 = (p - vel * ph0 * P) / vec3f(34.0, 26.0, 34.0);
    let q1 = (p - vel * ph1 * P) / vec3f(34.0, 26.0, 34.0) + 0.41;
    let s0 = volNoise(q0); let s1 = volNoise(q1);
    var pn = mix(s1.r * 0.7 + s1.b * 0.3, s0.r * 0.7 + s0.b * 0.3, w0);
    pn = 0.5 + (pn - 0.5) / sqrt(w0 * w0 + (1.0 - w0) * (1.0 - w0));
    let plume = volRemap(pn, 0.42, 0.68);
    let ring = exp(-sd / (10.0 + 18.0 * lee + 8.0 * windward));
    let rise = 6.0 + 20.0 * windward * windward + 6.0 * lee;
    let hy = max(y - sea.x, 0.0);
    let vert = exp(-hy / rise) * (1.0 - smoothstep(rise * 0.9, rise * 1.6 + 6.0, hy));
    smist = vu.fogB.x * ring * vert * (0.3 + 2.0 * plume * plume) * (0.5 + 1.2 * windward + 0.4 * lee);
    let along = dot(p.xz, vu.wind.xy);
    let across = abs(dot(p.xz, vu.wind.zw) + warp.y * 0.3);
    let wake = saturate(along / 30.0) * exp(-across * across / (2.0 * 18.0 * 18.0)) * exp(-max(along - 30.0, 0.0) / 80.0);
    smist += vu.fogB.x * 0.4 * wake * exp(-max(y - sea.x, 0.0) / 10.0) * (0.3 + 1.2 * plume);
  }

  var o: VolDensity;
  o.haze = haze; o.squall = sq;
  if (vu.far.z > 0.0) {
    let k = 1.0 - smoothstep(250.0, 450.0, dist);
    sigma = haze + sq + (sigma - haze - sq) * k; spray *= k; smist *= k;
  }
  o.spray = spray + smist;
  o.sigma = max(sigma + o.spray, 0.0);
  return o;
}

fn volDensityCoarse(p: vec3f) -> f32 {
  let ph = vu.misc.w / VOL_LOOP;
  let wc = volWindCoord(p);
  let y = max(p.y, 0.0);
  let nb = volBank(wc, ph);
  let cover = volRemap(nb.r * 0.7 + nb.a * 0.5 - 0.1, 0.54, 0.7);
  var s = frame.fog.x * vu.fogA.x * exp(-y * frame.fog.y);
  s += vu.fogA.y * cover * 0.7 * (1.0 - smoothstep(5.0, 6.0 + 26.0 * cover, y));
  s += vu.fogA.z * frame.fogColor.w * 0.7 * exp(-y / 300.0);
  s += vu.fogA.w * 0.5 * exp(-y / 6.0);
  return s;
}

fn volHeightFogTau(y0: f32, dy: f32, len: f32, s0: f32, k: f32) -> f32 {
  let a = s0 * exp(-max(y0, 0.0) * k);
  let kdy = k * dy;
  if (abs(kdy * len) < 1e-3) { return a * len; }
  return a * (1.0 - exp(-kdy * len)) / kdy;
}

fn volBeamMedium(p: vec3f) -> f32 {
  if (vu.far.z <= 0.0) { return volDensityCoarse(p); }
  let ph = vu.misc.w / VOL_LOOP;
  let wc = volWindCoord(p);
  let n = volNoise(vec3f((wc.x + p.y * 1.2) / (VOL_TRAVEL * 0.25) - ph * 4.0, p.y / 120.0 + ph, wc.z / 140.0));
  let m = volNoise(vec3f((wc.x + p.y) / (VOL_TRAVEL * 0.25) - ph * 4.0 + 0.37, p.y / 160.0 + 0.3, wc.z / 220.0 + 0.4)).a;
  let gusts = smoothstep(0.32, 0.68, m * 0.65 + n.a * 0.35);
  return vu.far.w * exp(-max(p.y, 0.0) / 250.0) * (0.65 + 0.7 * gusts) * (0.8 + 0.4 * saturate((n.r - 0.5) * 2.5));
}
` + LOOK_ATMO_WGSL;
