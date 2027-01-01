import { AERATED } from './aerated.js';

const COMMONW = /* wgsl */ `
const W_MURK = vec3f(0.75, 0.8, 1.15);      //
`;

export const BRIDGE =
  COMMONW +
  /* wgsl */ `
const W_ABS = AW_ABSORB;
fn wLight(vis: f32) -> AwLight { return awLightFromDiffuse(SUN, SUNC * WSUN * vis, SKYC * WSKY, GNDC * WSKY); }
fn wAer(a: f32, b: f32) -> f32 { return awAeration(a, b); }
fn wSigma(a: f32) -> f32 { return awBubbleScatter(a); }
fn wDepth(fill: f32, a: f32, spray: f32) -> f32 { return awDepth(awMediumSigma(fill, a, spray, 0.0)); }
fn wAt(h: f32) { awSetHeight(h); }
fn wGains(a: f32, b: f32) { awSetGains(a, b); }
fn wStreaks(p: vec3f, v: vec3f, t: f32, a: f32) -> f32 { return awStreaks(p, v, t, a); }
fn wScatterEx(a: f32, liquid: f32, rd: vec3f, n: vec3f, ts: f32, tk: f32, tb: f32, bk: f32, tw: f32, vis: f32, envC: vec3f) -> vec3f {
  var m = awMediumSigma(1.0, max(a, 0.15), 0.0, 0.0);
  if (liquid < 0.5) { m = awMediumSigma(0.0, 0.0, 60.0, 0.0); }
  return awScatterEx(m, wLight(vis), rd, n, ts, tk, tb, bk, tw, envC);
}
fn wWidth(s: vec4f) -> f32 { return awWidthDepth(s); }

fn wBody(tau: f32, rr: vec3f, n: vec3f, vis: f32, ext: f32) -> vec3f {
  let m = awMakeMedium(200.0, 0.0, 0.0, 0.6, 0.7);
  let L = wLight(vis);
  let muS = dot(n, SUN);
  let front = smoothstep(-0.35, 0.35, muS);
  let H = max(tau, 0.5) * max(dot(-rr, n), 0.4);
  let tb = 0.14 * H + 0.045 * tau + 0.5;
  let z = min(tau, 6.0) * 0.25;
  let ts = mix(min(max(H - z, 0.0) * 1.3, tb * 2.0 + 1.0), z * 2.2, front) + ext;
  let tk = mix(tb * 0.9, z + 0.2 * tb, saturate(n.y));
  let chord = H * 1.1;
  return m.albedo * awSourceX(m, L, rr, n * 0.7, ts, tk, tb, max(chord - ts, 0.0), chord * 0.9, vec3f(0.0));
}
fn wRough(a: f32) -> f32 { return awRoughness(a); }
fn wSkyDepth(up: f32, s: vec4f) -> f32 { return awSkyDepth(up, s); }
fn wBodyDepth(s: vec4f, b: f32) -> f32 { return awBodyDepth(s, b); }

fn wScatter(a: f32, liquid: f32, rd: vec3f, n: vec3f, ts: f32, tk: f32, tb: f32, vis: f32, envC: vec3f) -> vec3f {
  var m = awMediumSigma(1.0, max(a, 0.15), 0.0, 0.0);
  if (liquid < 0.5) { m = awMediumSigma(0.0, 0.0, 60.0, 0.0); }
  return awScatterEnv(m, wLight(vis), rd, n, ts, tk, tb, envC);
}
fn wFresnel(c: f32) -> f32 { return awFresnel(c); }
fn wReflect(n: vec3f, v: vec3f, a: f32) -> f32 { return awReflectWeight(n, v, a); }
fn wSpec(n: vec3f, v: vec3f, a: f32) -> vec3f { return awSpecular(n, v, a, wLight(1.0)); }
fn wCoat(a: f32) -> f32 { return awCoat(a); }
fn wShadow(t: f32) -> f32 { return awShadow(t); }

fn wFoamT(c: f32) -> f32 { return awFoam(c).y; }
fn wFoamL(c: f32, n: vec3f, vis: f32) -> vec3f { return awFoamLight(c, n, wLight(1.0), vis, 1.0); }
fn wDrop(cls: f32, r: f32, seed: f32, rd: vec3f, ts: f32, tk: f32, vis: f32) -> vec4f {
  return awDrop(cls, r, 1.0, seed, wLight(1.0), rd, vec3f(0.0), ts, tk, vis);
}
`;

export const FALLBACK =
  COMMONW +
  /* wgsl */ `
const W_ABS = vec3f(0.55, 0.16, 0.20);
fn wAer(a: f32, b: f32) -> f32 { return max(a, b); }
fn wSigma(a0: f32) -> f32 { let a = saturate(a0); return 260.0 * a * a + 12.0 * a; }
fn wDepth(fill: f32, a: f32, spray: f32) -> f32 { return wSigma(a) * fill + spray; }
fn wAt(h: f32) {}
fn wGains(a: f32, b: f32) {}
fn wStreaks(p: vec3f, v: vec3f, t: f32, a: f32) -> f32 { return 1.0; }
fn wWidth(s: vec4f) -> f32 { return min(s.x + s.y, s.z + s.w); }
fn wBody(tau: f32, rr: vec3f, n: vec3f, vis: f32, ext: f32) -> vec3f {
  return wScatter(0.7, 1.0, rr, n, tau * 0.3 + ext, tau * 0.2, tau * 0.2, vis, vec3f(0.0));
}
fn wRough(a: f32) -> f32 { return mix(0.03, 0.1, a); }
fn wScatterEx(a: f32, liquid: f32, rd: vec3f, n: vec3f, ts: f32, tk: f32, tb: f32, bk: f32, tw: f32, vis: f32, envC: vec3f) -> vec3f { return wScatter(a, liquid, rd, n, ts, tk, tb, vis, envC); }
fn wSkyDepth(up: f32, s: vec4f) -> f32 { return (2.0 * up + s.x + s.y + s.z + s.w) / 6.0; }
fn wBodyDepth(s: vec4f, b: f32) -> f32 { return (s.x + s.y + s.z + s.w + b) / 5.0; }
fn wHG(c: f32, g: f32) -> f32 { let g2 = g * g; return (1.0 - g2) / pow(max(1.0 + g2 - 2.0 * g * c, 1e-3), 1.5); }
fn wScatter(a: f32, liquid: f32, rd: vec3f, n: vec3f, ts: f32, tk: f32, tb: f32, vis: f32, envC: vec3f) -> vec3f {
  let cT = dot(rd, SUN); let g = mix(0.75, 0.6, liquid);
  var s = 0.0; var k = 0.55; var b = 1.0; var c = 1.0;
  for (var i = 0; i < 4; i++) {
    s += k * exp(-ts * b) * mix(wHG(cT, g * c), wHG(cT, -0.25 * c), 0.25); k *= 0.62; b *= 0.4; c *= 0.5;
  }
  let form = 1.0 + 0.5 * dot(n, SUN);
  return vec3f(0.97, 0.985, 1.0) * (SUNC * s * 0.36 * vis * form + SKYC * (0.25 + 0.75 / (1.0 + 0.35 * tk)) * 0.75);
}
fn wFresnel(c: f32) -> f32 { let m = 1.0 - saturate(c); let m2 = m * m; return 0.02 + 0.98 * m2 * m2 * m; }
fn wCoat(a: f32) -> f32 { return mix(1.0, 0.5, smoothstep(0.2, 0.8, a)); }
fn wReflect(n: vec3f, v: vec3f, a: f32) -> f32 { return wFresnel(dot(n, v)) * wCoat(a); }
fn wSpec(n: vec3f, v: vec3f, a: f32) -> vec3f {
  let nh = saturate(dot(n, normalize(SUN + v))); return SUNC * (pow(nh, 1200.0) * 1.6 + pow(nh, 150.0) * 0.1) * wCoat(a);
}
fn wShadow(t: f32) -> f32 { return exp(-t * 0.4); }
fn wFoamT(c: f32) -> f32 { return 1.0 - saturate(c) * 0.85; }
fn wFoamL(c: f32, n: vec3f, vis: f32) -> vec3f {
  return (1.0 - wFoamT(c)) * 0.6 * (SUNC * saturate((dot(n, SUN) + 0.35) / 1.35) * vis * 0.75 + SKYC * (0.65 + 0.35 * n.y));
}
fn wDrop(cls: f32, r: f32, seed: f32, rd: vec3f, ts: f32, tk: f32, vis: f32) -> vec4f {
  let a = select(0.6, 0.1, cls > 1.5);
  return vec4f((SUNC * (0.2 + select(0.0, 1.5, seed > 0.92)) * vis * exp(-ts * 0.3) + SKYC * 0.6) * a, a);
}
`;

export function loadShade() {
  return AERATED + '\n' + BRIDGE;
}
