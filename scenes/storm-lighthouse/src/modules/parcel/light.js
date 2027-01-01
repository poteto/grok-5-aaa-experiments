import { TRANSPORT_SWITCH } from './transport.js';
export const PARCEL_LIGHT =
  TRANSPORT_SWITCH +
  /* wgsl */ `
fn seaKey(p: vec3f) -> f32 { return keyShadow(p, vec3f(0, 1, 0)) * step(0.5, frame.keyDir.w); }
fn seaKeySoft(p: vec3f) -> f32 {
  if (frame.keyDir.w < 0.5) { return 0.0; }
  let Lh = normalize(frame.keyDir.xz + 1e-5); let sd = vec2f(-Lh.y, Lh.x);
  let r = clamp(length(p.xz) * 0.12, 4.0, 20.0);
  let c0 = frame.keyShadowMat * vec4f(p, 1.0);
  let rim = max(smoothstep(0.6, 0.95, max(abs(c0.x), abs(c0.y))), 1.0 - smoothstep(0.05, 0.3, c0.z));
  let far9 = select(rim, 1.0, c0.z >= 1.0);
  var vf = 0.0;
  if (far9 > 0.0) {
    if (lookOn() && lookHasMaps()) {
      for (var k = 0; k < 3; k++) {
        let q = f32(k) - 1.0; let o = sd * q * r * 1.2;
        vf += lookCeiling(p + vec3f(o.x, 12.0 + (f32(k % 2) - 0.5) * r * 0.4, o.y), 2, r * 0.5);
      }
      vf = vf / 3.0 * sunGate(p);
    } else { vf = keyShadow(p, vec3f(0, 1, 0)); }
    if (far9 >= 1.0) { return vf; }
  }
  var s = 0.0;
  for (var k = 0; k < 5; k++) {
    let a = f32(k) * 2.39996; let rr = r * sqrt((f32(k) + 0.5) / 5.0);
    let o = (sd * cos(a) + Lh * sin(a)) * rr;
    let c = frame.keyShadowMat * vec4f(p + vec3f(o.x, sin(a) * rr * 0.3, o.y), 1.0);
    s += textureSampleCompareLevel(keyShadowMap, sampShadow, clamp(c.xy * vec2f(0.5, -0.5) + 0.5, vec2f(0.0), vec2f(1.0)), c.z + 0.0005);
  }
  var v = s / 5.0 * sunGate(p);
  v = mix(v, vf, rim);
  return v;
}
fn foamKnee(c: vec3f, dist: f32) -> vec3f { return c / (1.0 + luminance(c) / (mix(2.6, 1.0, smoothstep(200.0, 800.0, dist)) * frame.ev3.z)); }
fn aeroLight(p: vec3f, n: vec3f, v: vec3f, thick: f32, occ: f32, sh: f32) -> vec3f {
  let L = frame.keyDir.xyz;
  let alb = vec3f(0.80, 0.82, 0.84);
  let dome = normalize(vec3f(L.x, 0.9, L.z));
  let form = mix(1.0, 0.55 + 0.8 * saturate(dot(n, dome) * 0.9 + 0.1), 0.35 + 0.65 * thick);
  var c = ambientDiffuse(normalize(mix(vec3f(0, 1, 0), n, 0.5 + 0.5 * thick))) * occ * form * 1.25;
  let cs = dot(-v, L);
  let K = frame.keyColor.rgb * sh;
  if (tOff(8u)) {
    c += K * INV_PI * saturate(L.y + 0.1);
  } else {
    let mi = dot(n, L);
    let diff = saturate((mi + 0.12) / 1.12) * INV_PI;
    let thru = (min(phaseHG(cs, 0.6), 1.2) * 0.35 + 0.02) * (1.0 - 0.7 * thick);
    c += K * (diff * mix(0.6, 1.0, thick) + thru);
  }
  c *= alb;
  if (frame.ev8.x > 0.5) { c = mix(vec3f(luminance(c)) * vec3f(0.97, 1.0, 1.04), c, 0.35); }
  if (frame.flashPos.w > 0.0 && !tOff(16u)) {
    let f = flashLight(p);
    c += alb * frame.flashColor.rgb * (0.22 * min(f.w, 4.0)) * INV_PI * saturate(dot(n, f.xyz) * 0.8 + 0.15) * occ;
  }
  if (frame.beamOrigin.w > 0.0) {
    for (var b = 0; b < 2; b++) {
      let bl = beamLight(b, p);
      if (bl.w > 0.0) { c += alb * frame.beamColor.rgb * bl.w * INV_PI * saturate(dot(n, bl.xyz) * 0.7 + 0.3) * 0.6; }
    }
  }
  return c;
}
`;

export const BODY = /* wgsl */ `
//
//
fn aeratedR(bg: f32, h: f32) -> vec3f {
  let be = bg + 0.1;
  let q = vec3f(0.358, 0.080, 0.115) / be;
  let k = max(sqrt(9.45 * q * (1.0 + 3.15 * q)), vec3f(0.02));
  let ri = 1.0 / (1.0 + 0.484 * sqrt(q * (1.0 + q)) + 67.0 * q);
  let e = exp(-1.146 * k * 0.317 * be * h);
  let r = ri * (1.0 - e);
  return 0.817 * r / (1.0 - ri * ri * e);
}
`;
