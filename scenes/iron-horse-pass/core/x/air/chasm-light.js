import { scarpLight } from '../../../parts/terrain/scarp4/mix-frame-light.js';
//
//
//
//
//
const EV = [
  [16, 1.03],
  [18.5, 1.05],
  [22.3, 1],
  [24.7, 1.08],
  [26.8, 1.06],
];
//
export function chasmLightFinish(h) {
  if (!h) return h;
  return {
    ...h,
    finalUniform(u, info) {
      h.finalUniform?.(u, info);
      if (info.clean || u[5] <= 0 || info.fr.t < 16) return;
      let g = 1;
      for (const [t, k] of EV) if (info.fr.t >= t) g = k;
      u[2] *= g;
    },
  };
}
//
const LEAN = [
  [
    'fn sdl_at(uv: vec2f) -> vec3f {\n  let q = clamp(vec2i(uv * frame.res.xy), vec2i(0), vec2i(frame.res.xy) - 1);\n  return worldAt((vec2f(q) + 0.5) * frame.res.zw, textureLoad(tDepth, q, 0));\n}',
    'const SDL_TAPS = array<vec2f, 8>(vec2f(0.955336,0.295520),vec2f(0.209952,0.398021),vec2f(-0.295524,0.955335),vec2f(-0.398021,0.209950),vec2f(-0.955334,-0.295527),vec2f(-0.209949,-0.398022),vec2f(0.295531,-0.955333),vec2f(0.398023,-0.209947));\nfn sdl_at(B: ClRay, uv: vec2f) -> vec3f {\n  let q = clamp(vec2i(uv * frame.res.xy), vec2i(0), vec2i(frame.res.xy) - 1);\n  let u = (vec2f(q) + 0.5) * frame.res.zw;\n  return (B.o + B.x * u.x + B.y * u.y) / max(textureLoad(tDepth, q, 0), 1e-7);\n}',
  ],
  [
    '  for (var i = 0; i < 8; i++) {\n    let a = f32(i) * 0.7854 + 0.3;\n    let s = select(0.45, 1.0, (i & 1) == 0);\n    let o = uv + vec2f(cos(a), sin(a)) * ru * s * asp;\n    let v = sdl_at(o) - p;',
    '  let B = cl_ray(); let pc = ray.xyz * t; let sc = ru * asp;\n  for (var i = 0; i < 8; i++) {\n    let s = select(0.45, 1.0, (i & 1) == 0);\n    let o = uv + SDL_TAPS[i] * sc;\n    let v = sdl_at(B, o) - pc;',
  ],
];
const lean = (src) => LEAN.reduce((s, [a, b]) => (s.includes(a) ? s.replace(a, () => b) : s), src);
export const CL_WGSL = lean(
  scarpLight(/*wgsl*/ `
const CL_on = 1.0000;
const CL_shade = 0.9000;
const CL_soft = 0.6000;
const CL_slant = 0.5000;
const CL_nl = 0.7000;
const CL_amb = 0.2000;
const CL_bounce = 0.1000;
const CL_cue = 0.5000;
const CL_floor = 0.3300;
const CL_drift = 1.5000;
const CL_wob = 0.3000;
const CL_tint = 0.7000;
const CL_cav = 0.7000;
const CL_cavR = 7.0000;
const CL_A = array<vec4f, 10>(vec4f(260.0000,-10.0000,-150.0000,0.5000),vec4f(260.0000,-60.0000,140.0000,0.3000),vec4f(-50.0000,-50.0000,-300.0000,1.0000),vec4f(-240.0000,0.0000,-170.0000,0.7000),vec4f(-520.0000,20.0000,-230.0000,1.0000),vec4f(-300.0000,-40.0000,150.0000,0.5000),vec4f(300.0000,-20.0000,-800.0000,1.0000),vec4f(-700.0000,80.0000,-1500.0000,0.8000),vec4f(-1250.0000,150.0000,-350.0000,0.8000),vec4f(100.0000,20.0000,-1800.0000,1.0000));
const CL_B = array<vec4f, 10>(vec4f(200.0000,90.0000,0.9689,0.2474),vec4f(220.0000,80.0000,0.9801,0.1987),vec4f(450.0000,170.0000,0.9553,-0.2955),vec4f(170.0000,85.0000,0.9888,0.1494),vec4f(300.0000,120.0000,0.9553,0.2955),vec4f(170.0000,100.0000,0.9553,-0.2955),vec4f(420.0000,220.0000,0.9801,-0.1987),vec4f(500.0000,280.0000,0.9801,0.1987),vec4f(400.0000,220.0000,0.9553,0.2955),vec4f(500.0000,300.0000,1.0000,0.0000));
fn cl_w() -> f32 { if (frame.tm.z < 0.5 || frame.tm.w > 0.5) { return 0.0; } return CL_on * smoothstep(15.9, 16.0, frame.camPos.w); }
fn cl_n(q: vec2f) -> f32 { return (noise3(vec3f(q, 0.61)).r - 0.514) * 3.47; }
// world offset per unit of 1/depth, linear in uv: replaces a matrix product per tap
// the composed light of the look replaces this layout entirely
fn cl_gone() -> bool { return bd_on() >= 1.0; }
struct ClRay { o: vec3f, x: vec3f, y: vec3f };
fn cl_ray() -> ClRay { let m = frame.invViewProj; let k = 1.0 / m[2].w; return ClRay((m[3].xyz - m[0].xyz + m[1].xyz) * k, m[0].xyz * (2.0 * k), m[1].xyz * (-2.0 * k)); }
fn cl_dist(B: ClRay, uv: vec2f) -> f32 { let d = textureLoad(tDepth, clamp(vec2i(uv * frame.res.xy), vec2i(0), vec2i(frame.res.xy) - 1), 0); if (d <= 0.0) { return 1e6; } return length(B.o + B.x * uv.x + B.y * uv.y) / d; }
const CL_TAPS = array<vec2f, 8>(vec2f(0.955336,0.295520),vec2f(0.233279,0.442245),vec2f(-0.295524,0.955335),vec2f(-0.442246,0.233278),vec2f(-0.955334,-0.295527),vec2f(-0.233276,-0.442247),vec2f(0.295531,-0.955333),vec2f(0.442248,-0.233275));
fn cl_cloud(p: vec3f) -> f32 {
  if (cl_gone()) { return 0.0; }
  let sd = frame.sunDir.xyz; let k = sd.xz / max(sd.y, 0.2) * CL_slant;
  let dr = vec2f(1.0, 0.3) * (frame.camPos.w - 28.0) * CL_drift;
  var s = 0.0; var nz = 0.0; var have = false;
  for (var i = 0; i < 10; i++) {
    let A = CL_A[i]; let B = CL_B[i];
    let q = p.xz - dr - k * clamp(p.y - A.y, -150.0, 250.0) - A.xz;
    let l = length(vec2f(q.x * B.z + q.y * B.w, q.y * B.z - q.x * B.w) / B.xy);
    if (l > 1.8) { continue; }
    if (!have) { let g = (p.xz - dr - k * clamp(p.y, -150.0, 400.0)) / 1400.0; nz = (cl_n(g) * 0.8 + cl_n(g * 2.9 + 0.3) * 0.3) * CL_wob; have = true; }
    s = max(s, A.w * (1.0 - smoothstep(CL_soft, 1.2, l + nz)));
  }
  return s;
}
fn cl_surf(c0: vec3f, uv: vec2f, ray: vec4f) -> vec3f {
  let w = cl_w(); if (w <= 0.0) { return c0; }
  let t = ray.w; let p = frame.camPos.xyz + ray.xyz * t;
  let c = max(c0, vec3f(0.0)); let y = lum(c);
  let s = cl_cloud(p) * CL_shade;
  let mx = max(c.r, max(c.g, c.b)); let mn = min(c.r, min(c.g, c.b)); let sat = (mx - mn) / max(mx, 1e-4);
  var rm = 0.0;
  let zone = (1.0 - smoothstep(150.0, 220.0, p.x)) * smoothstep(-330.0, -260.0, p.x) * smoothstep(-160.0, -100.0, p.z) * (1.0 - smoothstep(160.0, 220.0, p.z)) * (1.0 - smoothstep(5.0, 25.0, p.y));
  if (zone > 0.0) {
    let fallz = (1.0 - smoothstep(22.0, 40.0, abs(p.x - 24.0))) * smoothstep(-80.0, -60.0, p.z) * (1.0 - smoothstep(60.0, 120.0, p.z)) * (1.0 - smoothstep(-66.0, -60.0, p.y));
    let green = smoothstep(0.02, 0.12, (c.g - c.r) / max(mx, 1e-4));
    rm = (1.0 - smoothstep(0.62, 0.8, sat)) * (1.0 - green) * (1.0 - fallz) * zone;
    if (rm >= 0.01 && p.y > -75.0) {
      let tc = litT(p); let hk = p.y - tc.z;
      rm *= 1.0 - (1.0 - smoothstep(8.0, 20.0, abs(tc.y))) * smoothstep(-70.0, -50.0, hk) * (1.0 - smoothstep(180.0, 230.0, tc.x)) * smoothstep(-90.0, -60.0, tc.x);
    }
  }
  if (s < 0.003 && rm < 0.01) { return c0; }
  let up = vec3f(0.0, 1.0, 0.0);
  let vis = terrainSunVis(p + up * (2.0 + t * 0.01) - ray.xyz);
  // the darkest pixels are mostly out of the sun already
  let D = frame.sunE.rgb * CL_nl * vis * mix(1.0, smoothstep(0.01, 0.08, y), CL_cue);
  var A = vec3f(CL_amb) * vec3f(0.8, 1.0, 1.35);
  if (s > 0.0 || vis > 0.0) { A = max(ambientAvg(p + up * 3.0), A); }
  var g = vec3f(1.0);
  if (s > 0.0) {
    g = (A * (1.0 - CL_bounce * s) + D * (1.0 - s)) / max(A + D, vec3f(1e-4));
    g = mix(vec3f(lum(g)), g, CL_tint);
    g *= max(1.0, CL_floor / max(lum(g), 1e-3));
  }
  if (rm > 0.01) {
    let vm = frame.viewProjNJ; let fy = length(vec3f(vm[0].y, vm[1].y, vm[2].y));
    let R = CL_cavR * clamp(t / 200.0, 0.5, 2.0);
    let ru = clamp(R * fy * 0.5 / t, 0.004, 0.05);
    let asp = vec2f(frame.res.y / frame.res.x, 1.0);
    var occ = 0.0; let B = cl_ray(); let sc = ru * asp;
    for (var i = 0; i < 8; i++) {
      let dd = t - cl_dist(B, uv + CL_TAPS[i] * sc);
      occ += clamp(dd / R, -1.0, 1.0) * (1.0 - smoothstep(R * 1.5, R * 3.0, abs(dd)));
    }
    let ao = mix(1.0, 1.0 - clamp(CL_cav * occ * 0.325, 0.0, 0.6), rm);
    g *= mix(ao, 1.0, 0.6 * lum(D) / max(lum(A + D), 1e-4));
  }
  return mix(c0, c * g, w);
}
`),
);
