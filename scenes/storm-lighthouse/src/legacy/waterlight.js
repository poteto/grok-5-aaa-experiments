export const TRANSPORT_SWITCH = /* wgsl */ `
fn tOff(bit: u32) -> bool { return (u32(view.clip.w) & bit) != 0u; }
`;
export const PARCEL_LIGHT =
  TRANSPORT_SWITCH +
  /* wgsl */ `
fn seaKey(p: vec3f) -> f32 { return keyShadow(p, vec3f(0, 1, 0)) * step(0.5, frame.keyDir.w); }
fn foamKnee(c: vec3f, dist: f32) -> vec3f { return c / (1.0 + luminance(c) / mix(1.5, 0.8, smoothstep(200.0, 900.0, dist))); }
fn aeroLight(p: vec3f, n: vec3f, v: vec3f, thick: f32, occ: f32, sh: f32) -> vec3f {
  let L = frame.keyDir.xyz;
  let alb = vec3f(0.73, 0.76, 0.79);
  let dome = normalize(vec3f(L.x, 0.75, L.z));
  let form = mix(1.0, 0.45 + 1.0 * saturate(dot(n, dome) * 0.9 + 0.1), 0.35 + 0.65 * thick);
  var c = ambientDiffuse(normalize(mix(vec3f(0, 1, 0), n, 0.4 + 0.6 * thick))) * form * occ;
  let cs = dot(-v, L);
  let K = mix(frame.keyColor.rgb, vec3f(luminance(frame.keyColor.rgb)), 0.3) * sh;
  if (tOff(8u)) {
    c += K * INV_PI * saturate(L.y + 0.1);
  } else {
    let mi = dot(n, L);
    let diff = saturate(mi * 0.9 + 0.12) * INV_PI * 1.0;
    let thru = min(phaseHG(cs, 0.5), 0.5) * 0.55 * (1.0 - 0.6 * thick) * (0.45 + 0.3 * saturate(0.7 - mi) + 0.25) + 0.07 * INV_PI;
    c += K * (mix(diff * 0.4, diff, thick) + thru);
  }
  c *= alb;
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
