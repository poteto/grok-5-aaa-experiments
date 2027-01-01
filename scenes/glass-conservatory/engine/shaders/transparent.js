import { DEFAULT_VERTEX } from './materials.js';

export const GLASS =
  DEFAULT_VERTEX +
  /* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface { return defaultSurface(si); }
fn transparentShade(si: SurfaceIn) -> vec4f {
  let f0 = M.p[1].y;
  let w1 = tnoise4(si.wp.xz * 0.35 + si.wp.y * 0.21) - 0.5;
  let w2 = tnoise4(si.uv * 1.3 + 0.5) - 0.5;
  let n = norm_safe(si.n + vec3f(w1.x + w2.x, w1.y, w2.z + w1.z) * 0.05 * M.p[2].x);
  let NoV = clamp(dot(n, si.v), 0.0, 1.0);
  let Fr = f0 + (1.0 - f0) * pow(1.0 - NoV, 5.0);
  let R = reflect(-si.v, n);
  let streak = tfbm(vec2f(si.uv.x * 3.0, si.uv.y * 0.15 + 0.3));
  let edge = si.extra.x;
  let dirt = clamp(M.p[1].z * (smoothstep(0.5, 0.85, streak) + edge * edge * M.p[2].z), 0.0, 1.0);
  let drops = voronoi(si.uv * 40.0);
  let cond = M.p[1].w * smoothstep(0.35, 0.75, tfbm(si.uv * 0.8 + 4.0) + edge * 0.3);
  let dropMask = smoothstep(0.32, 0.2, drops.x) * step(1.0 - cond * 1.4, drops.z);
  let rough = clamp(M.p[1].x + dirt * 0.4 + cond * 0.3, 0.02, 1.0);
  let env = textureSampleLevel(envTex, linSamp, R, rough * 6.0).rgb * M.p[2].y;
  let L = F.sunDir.xyz;
  let hv = normalize(L + si.v);
  let NoL = max(dot(n, L), 0.0);
  let sh = sunShadowCheap(si.wp + L * 0.05);
  let a = max(rough * rough, 0.003);
  let glint = F.sunColor.rgb * min(D_GGX(max(dot(n, hv), 0.0), a) * V_SmithGGXCorrelated(max(NoV, 1e-3), max(NoL, 1e-3), a), 60.0) * NoL * sh;
  let amb = probeAmbient(si.wp, n).rgb;
  let scatterLit = F.sunColor.rgb * sh * 0.3 * (0.3 + 0.7 * abs(dot(n, L))) / PI + amb;
  let haze = clamp(dirt * 0.35 + cond * 0.45 + dropMask * 0.35, 0.0, 0.9);
  let opacity = clamp(1.0 - (1.0 - Fr) * (1.0 - haze) * (1.0 - M.p[0].w), 0.0, 1.0);
  let col = (env + glint) * Fr + scatterLit * haze * M.p[0].rgb + dropMask * amb * 0.2;
  return vec4f(col, opacity);
}
`;

export const WATER =
  DEFAULT_VERTEX +
  /* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface { return defaultSurface(si); }
fn rippleH(p: vec2f, t: f32) -> f32 {
  var h = 0.0;
  let k = TAU / 24.0;
  for (var i = 0; i < 10; i++) {
    let fi = f32(i);
    let period = 24.0 / (6.0 + floor(hash11(fi) * 5.0));
    let ph = t / period + hash11(fi * 7.1);
    let cyc = floor(ph); let lt = fract(ph) * period;
    let c = (hash22(vec2f(fi, cyc)) - 0.5) * 2.0 * M.p[2].z * 0.8 + M.p[2].xy;
    let d = length(p - c);
    let front = lt * 0.35;
    h += sin((d - front) * 60.0) * exp(-abs(d - front) * 9.0) * exp(-lt * 1.6) * 0.0015 * step(d, front + 0.2);
  }
  h += (tnoise(p * 0.9 + vec2f(t * k * 0.7, t * k * 0.3) * 0.05) - 0.5) * 0.004;
  h += (tnoise(p * 2.3 - vec2f(t * k * 0.5, -t * k * 0.9) * 0.05) - 0.5) * 0.002;
  return h * M.p[1].z;
}
fn transparentShade(si: SurfaceIn) -> vec4f {
  let e = 0.01;
  let p = si.wp.xz;
  let h0 = rippleH(p, si.time);
  let hx = rippleH(p + vec2f(e, 0.0), si.time); let hz = rippleH(p + vec2f(0.0, e), si.time);
  let n = normalize(vec3f(-(hx - h0) / e, 1.0, -(hz - h0) / e));
  let NoV = max(dot(n, si.v), 1e-3);
  let Fr = 0.02 + 0.98 * pow(1.0 - NoV, 5.0);
  let R = reflect(-si.v, n);
  let env = textureSampleLevel(envTex, linSamp, R, M.p[1].x * 6.0).rgb;
  let L = F.sunDir.xyz;
  let sh = sunShadow(si.wp, vec3f(0.0, 1.0, 0.0), si.fragCoord);
  let hv = normalize(L + si.v);
  let a = max(M.p[1].x * M.p[1].x, 0.002);
  let NoL = max(dot(n, L), 0.0);
  let spec = min(D_GGX(max(dot(n, hv), 0.0), a) * V_SmithGGXCorrelated(NoV, NoL, a), 200.0) * NoL;
  let amb = probeAmbient(si.wp, vec3f(0.0, 1.0, 0.0)).rgb;
  let body = M.p[0].rgb * (amb + F.sunColor.rgb * sh * max(L.y, 0.0) / PI);
  let col = env * Fr + F.sunColor.rgb * spec * Fr * sh + body * (1.0 - Fr);
  let opacity = clamp(Fr + (1.0 - Fr) * (1.0 - M.p[0].w), 0.0, 1.0);
  return vec4f(col, opacity);
}
`;
