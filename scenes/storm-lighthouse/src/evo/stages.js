import { evx } from './params.js';

export const EV_SKY = evx(/* wgsl */ `
fn evSkyFbm(p: vec2f, o: f32) -> f32 {
  var q = p + o; var a = 0.5; var s = 0.0;
  for (var i = 0; i < 5; i++) { s += a * (texNoise(q).r - 0.5); q = vec2f(q.x * 1.9 - q.y * 0.8, q.x * 0.8 + q.y * 1.9) * 1.05 + 0.31; a *= 0.55; }
  return s * 4.0;
}
fn evSky(c: vec3f, d: vec3f, form: f32, mass: f32, env: f32) -> vec3f {
  if ($on < 0.5) { return c; }
  let el = max(d.y, 0.0);
  let l = max(luminance(c), 1e-4);
  let pivot = 0.09;
  var o = c * pow(clamp(l / pivot, 0.1, 12.0), $skyCon - 1.0);
  let mode = i32($skyMode + 0.5);
  let L = frame.keyDir.xyz;
  let hd = normalize(d.xz + vec2f(1e-6, 0.0));
  let az = dot(hd, normalize(L.xz + 1e-5));
  let side = 1.0 + (0.35 + 0.5 * $skyGlow) * (az * 0.6);
  let fm = pow(clamp(form, 0.5, 2.0), 0.8 * $skyCon);
  let ms = pow(clamp(mass, 0.5, 2.0), 0.35 * $skyCon);
  let tint = vec3f(0.90, 0.99, 1.12);
  if (mode > 0) {
    var m = 0.0;
    let fp = d.xz / (el + 0.10);
    if (mode == 1) {
      let n = evSkyFbm(fp * 0.12, 0.7);
      m = 0.16 * (1.0 + 2.0 * el) / 1.4 * mix(1.0, fm * ms, 0.7) * (1.0 + 0.3 * n * $skyCon) * side;
    } else if (mode == 2) {
      let n = evSkyFbm(fp * 0.10, 0.4);
      let band = exp(-max(el + 0.02 * n, 0.0) / 0.09);
      m = mix(0.065, 0.28, band) * mix(fm * ms, 1.0, band * 0.7) * (1.0 + 0.5 * n * (1.0 - band) * $skyCon) * side;
    } else {
      let q = vec2f(fp.x * 0.08, fp.y * 0.16);
      let w = evSkyFbm(q * 0.6, 1.3);
      let qq = q + w * 0.03;
      let n = evSkyFbm(qq, 0.1) * 1.6;
      let n2 = evSkyFbm(qq + normalize(L.xz + 1e-5) * 0.02, 0.1) * 1.6;
      let cov = smoothstep(-0.7, 0.8, n);
      let lit = clamp((n - n2) * 2.5, -1.0, 1.0);
      let fade = smoothstep(0.0, 0.10, el);
      m = 0.15 * exp2(mix(0.0, (mix(0.9, -1.0, cov) + 0.5 * lit) * $skyCon, fade)) * mix(1.0, fm, 0.4) * side;
    }
    o = mix(o, tint * max(m, 0.005), $skyMix);
  }
  o *= 1.0 + 0.2 * az * select(0.0, 1.0, mode == 0);
  o *= exp2($skyGrad * (smoothstep(0.0, 0.35, el) - 0.4) * 1.6);
  o *= vec3f(1.0 - $skyCool, 1.0, 1.0 + $skyCool);
  o *= $skyGain;
  return mix(c, o, mix(1.0, $skyEnv, env));
}
`);

export const EV_FOAM = evx(/* wgsl */ `
fn evFoam(amt: f32, thick: f32, fld: f32, crest: f32, A: vec4f, B: vec4f, S: vec4f, far: f32) -> vec2f {
  let mode = i32($foamMode + 0.5);
  let e = $foamEdge + 0.25 * far;
  var v = 0.0; var cov = 0.0; var rel = 0.0;
  let base = saturate(amt) * 0.45 + thick * 0.35;
  if (mode == 1) {
    cov = base * 0.8 + fld * 0.9 + $foamCov - 0.12;
    let holes = (A.r * 0.8 + B.r * 1.0 + B.g * 0.5) * (0.5 + $foamHoles);
    v = cov - 0.5 + A.g * 0.7 + holes * (1.0 - 0.5 * smoothstep(0.8, 1.2, cov));
    rel = A.b * 0.8 + B.b * 1.0 + B.g * 0.4;
  } else if (mode == 2) {
    cov = base * 0.8 + fld * 0.6 + $foamCov - 0.08;
    let st = S.g * 1.3 + S.r * 0.9 + S.a * 0.5;
    v = cov - 0.5 + st * 1.2 + (B.r * 0.8 + A.r * 0.3) * (0.4 + $foamHoles);
    rel = S.b * 0.8 + B.b * 0.8;
  } else {
    let roll = smoothstep(0.6, 1.6, crest + fld * 1.5 + A.g);
    cov = max(base * 0.9, roll * 0.75) + $foamCov + fld * 0.5 - 0.1;
    let lace = A.r * 1.0 + B.r * 1.2;
    v = cov - 0.5 + lace * (0.6 + $foamHoles) * (1.0 - 0.7 * roll) + A.g * 0.5 + S.g * 0.4;
    rel = A.b + B.b * 1.0 + roll * 0.3;
  }
  let a = smoothstep(-e, e, v);
  return vec2f(mix(a, saturate(cov - 0.1), far * 0.8), rel);
}
fn evSeaTint() -> vec3f {
  let h = $seaHue;
  let t = select(vec3f(-0.25, 0.12, 0.05) * -h, vec3f(-0.2, -0.04, 0.3) * h, h > 0.0);
  return max(vec3f(1.0) + t, vec3f(0.2));
}
`);
