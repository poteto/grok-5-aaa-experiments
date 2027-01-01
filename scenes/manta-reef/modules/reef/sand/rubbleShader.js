import { sandRubbleWGSL } from '../material/sand/index.js';
const COMMON = `
struct RInst { a: vec4f, q: vec4f, c: vec4f, e: vec4f };
fn qrot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
fn rStretch(I: RInst) -> vec3f { return vec3f(clamp(I.e.z, 0.5, 2.0), 1.0, 1.0); }
`;

export const RUBBLE_SHADOW_WGSL =
  COMMON +
  `
@group(1) @binding(0) var<storage, read> rInst: array<RInst>;
@vertex fn vsShadow(v: VIn, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let I = rInst[ii];
  let w = I.a.xyz + qrot(I.q, v.pos * rStretch(I) * I.a.w);
  return shadowView.viewProj * vec4f(w, 1.0);
}
`;

const RUBBLE_BASE =
  COMMON +
  `
@group(2) @binding(0) var<storage, read> rInst: array<RInst>;
struct ROut {
  @builtin(position) clip: vec4f,
  //
  @location(0) @interpolate(perspective, centroid) wpos: vec3f,
  @location(1) @interpolate(perspective, centroid) n: vec3f,
  @location(2) @interpolate(perspective, centroid) lpos: vec3f,
  @location(3) @interpolate(perspective, centroid) col: vec4f,
  @location(4) @interpolate(perspective, centroid) ext: vec4f,
  @location(5) @interpolate(flat) tint: vec4f,
  @location(6) @interpolate(flat) e: vec4f,
  @location(7) @interpolate(perspective, centroid) uv: vec2f,
  @location(8) @interpolate(flat) kind: f32,
};
//
//
fn rCups(uv: vec2f, cols: f32, pitch: f32, seed: f32) -> vec4f {
  let rowF = uv.x / pitch;
  let row = floor(rowF);
  let colF = uv.y * cols + 0.5 * (row - 2.0 * floor(row * 0.5));
  let colI = floor(colF);
  let h = hash22(vec2f(colI - cols * floor(colI / cols) + seed * 37.0, row));
  let q = vec2f(fract(rowF) - 0.5, fract(colF) - 0.5) + (h - 0.5) * 0.25;
  //
  let e = vec2f(q.x / select(0.42, 0.55, q.x > 0.0), q.y / 0.38) * (0.85 + 0.3 * h.x);
  let d = length(e);
  let cup = 1.0 - smoothstep(0.55, 1.0, d);
  let open = 1.0 - smoothstep(0.2, 0.5, length(e - vec2f(0.25, 0.0)));
  let g = -e / max(d, 1e-3) * smoothstep(0.4, 0.8, d) * cup * 2.0;
  return vec4f(cup, open * step(0.15, h.y), g.x, g.y);
}
//
fn rPlate(uv: vec2f, seed: f32) -> vec4f {
  let rr = max(length(uv), 1e-3);
  let rad = uv / rr; let tg = vec2f(-rad.y, rad.x);
  let ra = atan2(uv.y, uv.x);
  let ph = ra * 70.0 + vnoise2(uv * 70.0 + seed * 9.0) * 2.5;
  let q = vec2f(rr / 0.007, ra * rr / 0.006);
  let hh = hash22(floor(q) + seed * 31.0);
  let e = (fract(q) - 0.5 - (hh - 0.5) * 0.4) * vec2f(0.8, 1.1);
  let d = length(e);
  let on = step(0.25, hh.x);
  let knob = (1.0 - smoothstep(0.15, 0.5, d)) * on;
  let open = (1.0 - smoothstep(0.05, 0.16, d)) * on;
  let g = -e / max(d, 1e-3) * 0.5 * smoothstep(0.1, 0.3, d) * knob;
  let gr = rad * g.x + tg * (g.y + cos(ph) * 0.25 * smoothstep(0.01, 0.04, rr));
  return vec4f((0.5 + 0.5 * sin(ph)) * 0.45 + knob * 0.55, gr, open);
}
fn rSafeNorm(v: vec3f) -> vec3f { let l2 = dot(v, v); return select(vec3f(0.0, 1.0, 0.0), v * inverseSqrt(max(l2, 1e-12)), l2 > 1e-10); }
//
fn rFrame(n: vec3f, dpx: vec3f, dpy: vec3f, dux: vec2f, duy: vec2f, g: vec2f) -> vec3f {
  let r1 = cross(dpy, n); let r2 = cross(n, dpx);
  let det = dot(dpx, r1);
  let T = r1 * dux.x + r2 * duy.x; let B = r1 * dux.y + r2 * duy.y;
  let tl = length(T); let bl = length(B);
  if (abs(det) > 1e-14 && tl > 1e-12 && bl > 1e-12) { return clamp((T / tl * g.x + B / bl * g.y) * sign(det), vec3f(-1.5), vec3f(1.5)); }
  return vec3f(0.0);
}
@vertex fn vs(v: VIn, @builtin(instance_index) ii: u32) -> ROut {
  let I = rInst[ii];
  var o: ROut;
  let st = rStretch(I);
  o.wpos = I.a.xyz + qrot(I.q, v.pos * st * I.a.w);
  o.clip = frame.viewProj * vec4f(o.wpos, 1.0);
  o.n = qrot(I.q, v.normal / st);
  o.lpos = v.pos * st + I.e.x * 17.0;
  //
  o.col = v.color; o.ext = v.extra;
  if (v.extra.w < 1.5) { o.ext.x = clamp((o.wpos.y - I.a.y + I.c.w) / max(0.025 * I.a.w, 1e-3), 0.0, 2.0); } o.kind = v.extra.w; o.tint = I.c; o.e = I.e; o.uv = v.uv;
  return o;
}

@fragment fn fs(i: ROut) -> @location(0) vec4f {
  var n = rSafeNorm(i.n);
  //
  let vcol = clamp(i.col, vec4f(0.0), vec4f(1.2, 1.2, 1.2, 1.0));
  let ext = clamp(i.ext, vec4f(0.0), vec4f(2.0, 32.0, 1.0, 8.0));
  let uv = clamp(i.uv, vec2f(-1.0), vec2f(1.0));
  let kind = i32(i.kind + 0.5);
  let px = distance(i.wpos, frame.camPos.xyz) * 2.0 / max(frame.proj[1][1] * frame.resolution.y, 1e-3);
  let lp = clamp(i.lpos, vec3f(-64.0), vec3f(64.0));
  let seed = i.e.x; let coat = i.e.y;
  var alb = i.tint.rgb * vcol.rgb;
  var rough = 0.88; var spec = 0.12;   //
  let fine = 1.0 - smoothstep(0.0015, 0.006, px);
  let mid = 1.0 - smoothstep(0.008, 0.025, px);
  //
  let dpx = dpdx(i.wpos); let dpy = dpdy(i.wpos);
  let dux = dpdx(i.uv); let duy = dpdy(i.uv);

  if (kind >= 3 && kind <= 6) {
    //
    let n1 = vnoise3(lp * 120.0 + seed * 11.0);
    rough = 0.55; spec = 0.13;
    if (kind == 3) {
      rough = 0.85; spec = 0.12;
      if (ext.x > 1.5) { alb = mix(alb, vec3f(0.78, 0.74, 0.70), 0.5); rough = 0.5; spec = 0.15; }
      else {
        alb *= mix(1.0, 0.945 + 0.125 * cos(ext.y * TAU), mid);
        alb = mix(alb, alb * vec3f(0.78, 0.62, 0.55), smoothstep(0.55, 0.8, 0.5 + 0.5 * sin(ext.z * 14.0 + seed * 20.0 + n1 * 3.0)) * 0.6 * step(0.4, seed));
      }
    } else if (kind == 4) {
      alb = mix(alb, alb * vec3f(0.55, 0.38, 0.25), smoothstep(0.55, 0.62, vnoise2(uv * vec2f(30.0, 12.0) + seed * 9.0)) * mid * 0.8);
    } else if (kind == 5) {
      alb = mix(alb, vec3f(0.42, 0.28, 0.16), smoothstep(0.45, 0.65, n1) * 0.55 * step(0.3, seed));
      rough = 0.4; spec = 0.15;
    } else { alb *= 0.95 + 0.1 * n1; rough = 0.8; spec = 0.08; }
    alb = mix(alb, alb * vec3f(0.72, 0.70, 0.55), clamp(coat * 2.0, 0.0, 1.0) * smoothstep(0.4, 0.7, n1));
  } else {
    //
    let p = lp * (1.0 + seed);
    let brk = ext.z;   //
    var k2 = 0.5; var bump = vec3f(0.0);
    if (mid > 0.0) {
      k2 = vnoise3(p * 70.0 + 3.1);
      //
      let q = p * vec3f(300.0, 350.0, 270.0) + k2 * 6.0;
      bump = cos(q) * sin(q.yzx) * 0.4 * (1.0 - smoothstep(0.004, 0.012, px));
      if (fine > 0.0) { alb *= 1.0 - 0.22 * smoothstep(0.72, 0.87, vnoise3(p * 480.0)) * fine; }
    }
    alb *= 1.0 + (k2 - 0.5) * 0.4 * mid;
    var cupMask = 0.0; var plateSand = 0.0; var g2 = vec2f(0.0);
    let cAA = (1.0 - smoothstep(0.0018, 0.006, px)) * (1.0 - brk);
    if (kind == 1) {
      //
      let cols = max(floor(ext.y + 0.5), 3.0);
      let kAA = (1.0 - smoothstep(0.005, 0.013, px)) * (1.0 - brk);
      if (kAA > 0.0) {
        let kc = rCups(uv, max(floor(cols * 0.4), 3.0), 0.024, seed);
        alb *= 1.0 + (0.2 * kc.x - 0.12) * kAA;
        g2 = kc.zw * 0.5 * kAA;
        cupMask = kc.x * kAA;
      }
      if (cAA > 0.0) {
        let cu = rCups(uv, cols, 0.008, seed);
        cupMask = max(cupMask, cu.x * cAA);
        alb *= 1.0 + (0.16 * cu.x - 0.4 * cu.y - 0.06) * cAA;
        g2 += cu.zw * cAA;
      }
      //
      plateSand = (1.0 - smoothstep(0.0, 0.8, ext.x + (k2 - 0.5) * 0.8)) * 0.55;
    }
    if (cAA > 0.0) {
      if (kind == 7) {
        let pl = rPlate(uv, seed);
        let a = cAA * smoothstep(0.3, 0.7, n.y);
        alb *= 1.0 + (0.22 * (pl.x - 0.5) - 0.3 * pl.w) * a;
        g2 = pl.yz * a;
        plateSand = (1.0 - pl.x) * 0.25 * a;
      }
    }
    if (mid > 0.0 && (kind == 1 || kind == 7)) { bump += rFrame(n, dpx, dpy, dux, duy, g2) * 0.6; }
    //
    let up = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
    let c0 = vnoise3(p * 9.0 + 7.0);
    let c1 = c0 * 0.3 + vnoise3(p * 22.0 + seed * 13.0) * 0.45 + k2 * 0.25;
    if (kind == 7) {
      //
      let rim = clamp(ext.x, 0.0, 1.0); let hy = (ext.y - 16.0) * 0.001;
      plateSand = clamp(plateSand + smoothstep(0.55, 1.0, rim + (c1 - 0.5) * 0.6) * 0.55
        + (1.0 - smoothstep(0.004, 0.012, hy + (c1 - 0.5) * 0.006)) * 0.8 + smoothstep(0.62, 0.8, c1) * 0.35, 0.0, 0.9);
    }
    let ccaT = 0.66 - coat * 0.2;
    let cca = smoothstep(ccaT, ccaT + 0.06, c1) * smoothstep(0.2, 0.6, up + 0.3) * (1.0 - brk);
    let ccaEdge = 1.0 - smoothstep(0.0, 0.03, abs(c1 - ccaT));
    alb = mix(alb, mix(vec3f(0.30, 0.20, 0.19), vec3f(0.24, 0.18, 0.18), smoothstep(0.35, 0.65, c0)) * (0.85 + 0.3 * k2), cca * 0.8);
    alb = mix(alb, vec3f(0.42, 0.36, 0.36), ccaEdge * 0.35 * coat);
    let turfN = 1.0 - c0 * 0.6 - (k2 - 0.5) * 0.3 - 0.2 + (vnoise3(p * 14.0 + 5.0) - 0.5) * 0.5;
    let turf = smoothstep(0.5, 0.68, turfN + (up - 0.5) * 0.25) * coat * (1.0 - cca) * (1.0 - brk) * (1.0 - 0.5 * cupMask);
    alb = mix(alb, vec3f(0.21, 0.18, 0.125) * (0.8 + 0.4 * k2), turf * 0.5);
    alb = mix(alb, vec3f(0.54, 0.49, 0.40), smoothstep(0.5, 0.95, n.y) * 0.35 * (1.0 - cca * 0.7));
    alb = mix(alb, vec3f(0.52, 0.47, 0.38) * (0.94 + 0.12 * k2), plateSand);
    spec = mix(spec, 0.04, clamp(cca * 0.8 + turf, 0.0, 1.0));
    n = rSafeNorm(n - bump * (1.0 - plateSand * 0.7));
    //
    if (kind == 1) { alb *= mix(0.66, 1.1, smoothstep(-0.3, 0.85, n.y)); }
  }
  var s = defaultSurface(clamp(alb, vec3f(0.0), vec3f(1.0)), n);
  s.roughness = rough; s.specular = spec;
  //
  s.ao = clamp(vcol.a * i.e.w * mix(0.7, 1.0, smoothstep(-0.2, 0.6, n.y + 0.3)), 0.35, 1.0);
  //
  let away = 1.0 - saturate(dot(n, frame.sunDir.xyz));
  s.emission = s.albedo * ambientIrradiance(i.wpos, vec3f(0.0, 1.0, 0.0)) * (0.35 * away * s.ao / PI);
  return vec4f(shadeSurface(s, i.wpos), 1.0);
}
`;
export const RUBBLE_WGSL = sandRubbleWGSL(RUBBLE_BASE);
