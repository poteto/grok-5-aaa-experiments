import { lazy, shelf } from '../../engine/compile.js';

import { shader } from '../../engine/gpu.js';
import { HDR_FORMAT, VEL_FORMAT, DEPTH_FORMAT } from '../../engine/renderer.js';
import { FX_COMMON } from './common.js';

export const CLOUD_FLOATS = 32;
export const KERNEL_FLOATS = 8;

const WGSL =
  FX_COMMON +
  /* wgsl */ `
struct Cloud {
  lo: vec4f,     // bounds min, kernel start
  hi: vec4f,     // bounds max, kernel count
  nf: vec4f,     // noise frame origin xyz, noise scale (1/m)
  nv: vec4f,     // xyz breath puff centre, w kind (0 breath, 1 powder)
  ax: vec4f,     // plume axis (unit), stretch along axis
  pr: vec4f,     // x erosion, y warp, z wispiness, w extinction scale
  vel: vec4f,    // mean velocity, max steps
  lit: vec4f,    // x breath puff radius, y powder multiple-scatter, z phase g, w seed
};
struct Kernel { c: vec4f, p: vec4f };  // c.xyz center, c.w radius; p.x weight (extinction 1/m), p.y age01, p.z sun optical depth at center, p.w sky occlusion
@group(2) @binding(0) var<storage, read> clouds: array<Cloud>;
@group(2) @binding(1) var<storage, read> kernels: array<Kernel>;
@group(2) @binding(2) var nA: texture_3d<f32>;
@group(2) @binding(3) var nB: texture_3d<f32>;
@group(2) @binding(4) var depthTex: texture_depth_2d;
@group(2) @binding(5) var<uniform> FU: array<vec4f, 4>;

struct VO {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,
  @location(1) @interpolate(flat) id: u32,
  @location(2) @interpolate(flat) fog: vec4f,
};

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let C = clouds[ii];
  var o: VO;
  o.id = ii;
  let corners = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  let k = corners[vi];
  let near = frame.camFwd.w * 2.0;
  var lo = vec2f(1e9); var hi = vec2f(-1e9); var zmin = 1e9; var behind = false;
  for (var j = 0; j < 8; j++) {
    let s = vec3f(f32(j & 1), f32((j >> 1) & 1), f32((j >> 2) & 1));
    let w = mix(C.lo.xyz, C.hi.xyz, s);
    let q = (frame.view * vec4f(w, 1.0)).xyz;
    if (-q.z < near) { behind = true; }
    let pp = q.xy / max(-q.z, near);
    lo = min(lo, pp); hi = max(hi, pp);
    zmin = min(zmin, -q.z);
  }
  let c = (C.lo.xyz + C.hi.xyz) * 0.5;
  if (behind) {
    let w = frame.invViewProj * vec4f(k, 0.5, 1.0);
    o.wp = w.xyz / w.w;
    o.pos = vec4f(k, 0.0, 1.0);
    o.pos = frame.viewProj * vec4f(o.wp, 1.0);
    o.pos = vec4f(o.pos.xy, o.pos.w * 0.5, o.pos.w);
  } else {
    let d = max(zmin, near);
    let pp = clamp(mix(lo, hi, k * 0.5 + 0.5), vec2f(-4.0), vec2f(4.0));
    let vp = vec3f(pp * d, -d);
    let invV = transpose(mat3x3f(frame.view[0].xyz, frame.view[1].xyz, frame.view[2].xyz));
    o.wp = invV * vp + frame.camPos.xyz;
    o.pos = frame.viewProj * vec4f(o.wp, 1.0);
  }
  o.fog = fxFog(c);
  return o;
}


struct Env { d: f32, age: f32, od: f32, occ: f32, g: vec3f };

fn envelope(C: Cloud, p: vec3f) -> Env {
  var e: Env; e.d = 0.0; e.age = 0.0; e.od = 0.0; e.occ = 0.0; e.g = vec3f(0.0);
  let n = u32(C.hi.w); let s0 = u32(C.lo.w);
  var wsum = 0.0;
  let merge = select(0.35, 0.6, C.nv.w > 0.5);
  for (var i = 0u; i < n; i++) {
    let K = kernels[s0 + i];
    let dv = p - K.c.xyz;
    let r2 = K.c.w * K.c.w;
    let q2 = dot(dv, dv) / r2;
    if (q2 < 1.0) {
      let f = 1.0 - q2; let w = f * f * K.p.x;
      // smooth union: overlapping kernels merge into one body without stacking density
      e.d = max(e.d, w) + merge * min(e.d, w);
      e.age += w * K.p.y; e.occ += w * K.p.w;
      // sun optical depth: kernel center value, shifted along the sun direction inside the kernel
      e.od += w * max(K.p.z - dot(dv, frame.sunDir.xyz) * K.p.x * 0.55, 0.0);
      e.g += w * dv / K.c.w;
      wsum += w;
    }
  }
  if (wsum > 0.0) { let iw = 1.0 / wsum; e.age *= iw; e.od *= iw; e.occ *= iw; e.g *= iw; }
  return e;
}

// Ray interval covered by the (warp-expanded) kernels.
fn kernelSpan(C: Cloud, ro: vec3f, rd: vec3f, margin: f32) -> vec2f {
  let n = u32(C.hi.w); let s0 = u32(C.lo.w);
  var span = vec2f(1e9, -1e9);
  for (var i = 0u; i < n; i++) {
    let K = kernels[s0 + i];
    let oc = K.c.xyz - ro;
    let b = dot(oc, rd);
    let r = K.c.w + margin;
    let h2 = r * r - (dot(oc, oc) - b * b);
    if (h2 > 0.0) { let h = sqrt(h2); span = vec2f(min(span.x, b - h), max(span.y, b + h)); }
  }
  return span;
}

struct Dens { d: f32, od: f32, occ: f32, g: vec3f, wisp: f32 };

fn cloudDensity(C: Cloud, p: vec3f, fp: f32) -> Dens {
  var o: Dens; o.d = 0.0;
  let kind = C.nv.w;
  var m = p - C.nf.xyz;
  let ax = C.ax.xyz;
  m = m + ax * dot(m, ax) * (C.ax.w - 1.0);
  let nc = m * C.nf.w;
  // mip from the sample footprint (step length / pixel size) so fine noise does not alias
  let lod = clamp(log2(max(fp * C.nf.w * 128.0, 1.0)) - 0.5, 0.0, 4.0);
  // curl warp (bends the envelope into rolling billows), growing with age on the CPU side
  var w1 = textureSampleLevel(nB, repeatSmp, nc * 0.5 + C.lit.w, 0.0).xyz * 2.0 - 1.0;
  // bounded warp: |w1| <= 1, so the envelope never leaves the warp-padded bounds
  w1 = w1 / max(length(w1), 1.0);
  let pw = p + w1 * C.pr.y;
  let e = envelope(C, pw);
  if (e.d <= 1e-4) { return o; }
  let a = textureSampleLevel(nA, repeatSmp, nc + w1 * 0.7, lod);
  let en = clamp(e.d / max(C.pr.w, 1e-4), 0.0, 1.5);
  let ero = C.pr.x * (0.55 + 0.9 * e.age);
  var d: f32;
  if (kind < 0.5) {
    // breath: billowy core near the nose, breaking into ridged wisps and filaments as it ages
    let fine = textureSampleLevel(nA, repeatSmp, nc * 1.9 + w1 * 0.4 + 0.37, lod + 0.9).b;
    let wisp = smoothstep(0.4, 0.85, a.b) * 0.8 + smoothstep(0.45, 0.85, fine) * 0.4;
    let billow = a.r * 1.1 - 0.1;
    let shape = mix(billow, wisp, C.pr.z);
    // vapor stays proportional to the envelope so the core never flattens into a solid body
    let v = en * 1.1 + (shape - 0.5) * 2.0 - ero;
    d = clamp(v * 1.3, 0.0, 1.4) * smoothstep(0.02, 0.4, en);
    d *= mix(1.0, 0.25 + 1.6 * wisp, C.pr.z * 0.85);
    o.wisp = wisp;
  } else {
    // powder: ragged clumps broken into granules; the dense root holds together, thin edges crumble
    let gr = textureSampleLevel(nB, repeatSmp, nc * 0.9 + w1 * 0.2 + 0.21, lod).a;
    let grain = smoothstep(0.3, 0.72, gr);
    let clump = (a.g - 0.48) * 2.2 + (a.a - 0.49) * 2.4;
    let v = en * 1.05 + clump * (0.55 + 0.4 * e.age) + (grain - 0.45) * 0.7 - ero;
    d = clamp(v * 1.4, 0.0, 1.3) * smoothstep(0.02, 0.4, en);
    d *= 0.45 + 1.2 * grain;
    o.wisp = clamp(grain * 0.7 + clump * 0.4 + 0.15, 0.0, 1.0);
  }
  o.d = d * C.pr.w;
  o.od = e.od * 0.8;
  o.occ = e.occ;
  o.g = e.g;
  return o;
}

struct FO { @location(0) c: vec4f, @location(1) v: vec2f };
struct MO { c: vec4f, v: vec2f, z: f32, sd: f32 };

// scene depth for this fragment; FU[0].w = render scale (1 full res, 2 half res)
fn sceneDepthAt(fc: vec2f) -> f32 {
  let sc = i32(FU[0].w);
  let dim = vec2i(textureDimensions(depthTex)) - 1;
  if (sc <= 1) { return textureLoad(depthTex, vec2i(fc), 0); }
  let p = vec2i(fc) * sc;
  // farthest of the 2x2 footprint keeps vapor from being clipped early at silhouettes; upsample restores edges
  var d = textureLoad(depthTex, min(p, dim), 0);
  d = min(d, textureLoad(depthTex, min(p + vec2i(1, 0), dim), 0));
  d = min(d, textureLoad(depthTex, min(p + vec2i(0, 1), dim), 0));
  d = min(d, textureLoad(depthTex, min(p + vec2i(1, 1), dim), 0));
  return d;
}

fn march(i: VO) -> MO {
  var o: MO;
  let C = clouds[i.id];
  let ro = frame.camPos.xyz;
  let rd = normalize(i.wp - ro);
  let inv = 1.0 / select(rd, vec3f(1e-6), abs(rd) < vec3f(1e-6));
  let ta = (C.lo.xyz - ro) * inv; let tb = (C.hi.xyz - ro) * inv;
  let tn = min(ta, tb); let tf = max(ta, tb);
  var t0 = max(max(tn.x, tn.y), max(tn.z, 0.0));
  var t1 = min(tf.x, min(tf.y, tf.z));
  if (t1 <= t0) { discard; }
  let span = kernelSpan(C, ro, rd, C.pr.y + 0.005);
  t0 = max(t0, span.x); t1 = min(t1, span.y);
  let sd = sceneDepthAt(i.pos.xy);
  let sceneT = linearDepth(sd) / max(dot(rd, frame.camFwd.xyz), 1e-4);
  o.sd = sd;
  t1 = min(t1, sceneT);
  if (t1 <= t0) { discard; }
  let steps = i32(min(FU[0].x, C.vel.w));
  let len = t1 - t0;
  let n = clamp(i32(ceil(len / FU[0].z)), 3, steps);
  let dt = len / f32(n);
  let jit = 0.5 + (ignT(i.pos.xy) - 0.5) * 0.7;
  let pxA = FU[0].w * 2.0 / (frame.proj[1][1] * frame.resolution.y);
  let cosT = dot(rd, frame.sunDir.xyz);
  let kind = C.nv.w;
  let g = C.lit.z;
  // scene shadow: two soft samples along the span, blended per step
  var shA: f32; var shB: f32;
  if (kind > 0.5) {
    // light diffuses through dense snow, so a shadow edge inside powder is broad and lifted
    let rot = ignT(i.pos.xy + 17.0);
    shA = 0.12 + 0.7 * fxShadowWide(ro + rd * (t0 + len * 0.3), 0.12, rot);
    shB = 0.12 + 0.7 * fxShadowWide(ro + rd * (t0 + len * 0.7), 0.12, rot + 0.37);
  } else {
    shA = fxShadowSoft(ro + rd * (t0 + len * 0.3), 0.04);
    shB = fxShadowSoft(ro + rd * (t0 + len * 0.7), 0.04);
  }
  let skyUp = skyIrradiance(vec3f(0.0, 1.0, 0.0));
  let skySide = skyIrradiance(normalize(vec3f(-rd.x, 0.3, -rd.z)));
  let bounce = skyUp * 0.8 + frame.sunColor.rgb * max(frame.sunDir.y, 0.0) * 0.85 / PI * (0.5 + 0.5 * shA);
  let ph0 = fxVaporPhase(cosT, g);
  let ph1 = fxVaporPhase(cosT, g * 0.5);
  let ph2 = fxVaporPhase(cosT, g * 0.25);
  let ms = 0.5 * C.lit.y + 0.3;
  // Breath is shaded against the brightness of sunlit snow: a glowing lit crown above it and a cooler,
  // dimmer underside below it, so the puff separates from bright snow and from darker grass alike.
  let snowLit = fxLuma(skyUp + frame.sunColor.rgb * max(frame.sunDir.y, 0.12) * 0.85 / PI);
  let sunTint = frame.sunColor.rgb / max(fxLuma(frame.sunColor.rgb), 1e-4);
  let skyTint = skyUp / max(fxLuma(skyUp), 1e-4);
  let crown = mix(vec3f(1.0), sunTint, 0.5) * snowLit * (1.7 + 1.0 * smoothstep(0.3, 0.95, cosT));
  let under = mix(vec3f(1.0), skyTint, 0.6) * snowLit * 0.75;
  let shC = select(1.0, fxShadowSoft(C.nv.xyz + vec3f(0.0, 0.05, 0.0), 0.1), kind < 0.5);
  let lightDir = normalize(vec3f(frame.sunDir.x * 0.5, 1.0, frame.sunDir.z * 0.5));
  // Powder granules: one world-anchored sample per ray on the plane through the burst origin, so fine
  // structure survives integration along the ray and does not swim when the camera moves.
  var gmask = 1.0; var gshade = 1.0;
  if (kind > 0.5) {
    let tc = max(dot(C.nf.xyz - ro, frame.camFwd.xyz) / max(dot(rd, frame.camFwd.xyz), 0.1), 0.1);
    let gp = (ro + rd * tc - C.nf.xyz) * 3.6 + C.lit.w;
    let gl = log2(max(tc * pxA * 3.6 * 128.0, 1e-4));
    let g1 = textureSampleLevel(nB, repeatSmp, gp, max(gl, 0.0)).a;
    let g2 = textureSampleLevel(nA, repeatSmp, gp * 0.4 + 0.5, max(gl - 1.3, 0.0)).g;
    let gm = smoothstep(0.3, 0.68, g1 * 0.65 + g2 * 0.4 - 0.02);
    gmask = 0.7 + 0.65 * gm;
    gshade = 0.92 + 0.15 * gm;
  } else {
    // Breath strands: one warped, low-frequency sample per ray on the plane through the puff centre, so soft
    // strands and gaps survive integration along the ray. Stronger when looking along the plume.
    let tc = max(dot(C.nv.xyz - ro, frame.camFwd.xyz) / max(dot(rd, frame.camFwd.xyz), 0.1), 0.1);
    var m = ro + rd * tc - C.nf.xyz;
    m = m + C.ax.xyz * dot(m, C.ax.xyz) * (C.ax.w - 1.0);
    let gp = m * C.nf.w * 0.55 + C.lit.w;
    let gl = log2(max(tc * pxA * C.nf.w * 0.55 * 128.0, 1e-4));
    let wv = textureSampleLevel(nB, repeatSmp, gp * 0.7, 0.0).xyz * 2.0 - 1.0;
    let f1 = textureSampleLevel(nA, repeatSmp, gp + wv * 0.45, max(gl + 1.0, 0.0));
    let fm = smoothstep(0.38, 0.68, f1.a * 0.6 + f1.b * 0.4 - 0.04);
    let along = smoothstep(0.4, 0.95, abs(dot(rd, C.ax.xyz)));
    gmask = mix(1.0, 0.45 + 1.6 * fm, 0.6 + 0.4 * along);
  }
  var T = 1.0; var acc = vec3f(0.0); var tw = 0.0; var ww = 0.0;
  for (var s = 0; s < n; s++) {
    let u = (f32(s) + jit) / f32(n);
    let t = t0 + u * len;
    let p = ro + rd * t;
    let dd = cloudDensity(C, p, max(dt * select(1.0, 0.5, kind > 0.5), t * pxA));
    if (dd.d <= 1e-4) { continue; }
    // soft intersection with scene depth
    let soft = clamp((sceneT - t) / 0.05, 0.0, 1.0);
    let sig = dd.d * soft * gmask;
    let sh = mix(shA, shB, clamp((u - 0.3) / 0.4, 0.0, 1.0));
    let od = dd.od;
    var sunS = (ph0 * exp(-od) + ms * ph1 * exp(-od * 0.4) + ms * ms * ph2 * exp(-od * 0.16)) * sh * FU[1].x;
    let up = clamp(dd.g.y * 1.5, -1.0, 1.0);
    var amb = mix(bounce, skyUp, up * 0.5 + 0.5) * 0.75 + skySide * 0.25;
    amb *= (1.0 - 0.35 * dd.occ) * FU[1].y;
    if (kind > 0.5) {
      // snow powder: albedo ~1, light diffuses deep; energy-conserving diffuse multiple-scatter floor
      let deep = exp(-od * 0.18) * (1.0 - exp(-od * 1.5 - 0.3));
      sunS += sh * deep * 0.22 * (0.6 + 0.8 * phaseHG(cosT, 0.3) * PI);
      // granules catch light unevenly
      sunS *= (0.7 + 0.6 * dd.wisp) * gshade;
      amb *= (1.05 + 0.2 * up) * (0.8 + 0.4 * dd.wisp) * gshade;
    } else {
    }
    var S = frame.sunColor.rgb * sunS + amb;
    // fine powder glows when the sun is behind it; the glow is kept near white so thin haze does not turn brown
    if (kind > 0.5) { S += mix(vec3f(1.0), sunTint, 0.4) * snowLit * 0.5 * sh * smoothstep(0.3, 0.95, cosT) * exp(-od * 0.3); }
    if (kind < 0.5) {
      let hgt = dot(p - C.nv.xyz, lightDir) / C.lit.x;
      let k = smoothstep(-0.9, 0.7, hgt * 0.8 + dd.g.y * 0.6 + (dd.wisp - 0.4) * 0.9);
      let lit = mix(under, crown, k) * mix(0.85, 1.0, shC);
      S = mix(lit, S, 0.4);
    }
    let a = 1.0 - exp(-sig * dt);
    acc += T * a * S;
    tw += T * a * t; ww += T * a;
    T *= 1.0 - a;
    if (T < 0.02) { break; }
  }
  var alpha = 1.0 - T;
  if (alpha < 0.003) { discard; }
  var col = acc * i.fog.a + i.fog.rgb * alpha;
  if (kind < 0.5) {
    // soft ceiling on opacity keeps breath translucent from any angle, including end-on views down the plume
    let knee = 0.4;
    if (alpha > knee) { let a2 = knee + 0.35 * (1.0 - exp(-(alpha - knee) / 0.35)); col *= a2 / alpha; alpha = a2; }
  }
  let th = tw / max(ww, 1e-5);
  let wpm = ro + rd * th;
  o.z = th * dot(rd, frame.camFwd.xyz);
  o.v = velocityOf(frame.viewProjNJ * vec4f(wpm, 1.0), frame.prevViewProjNJ * vec4f(wpm - C.vel.xyz * frame.misc.y, 1.0));
  o.c = vec4f(col, alpha);
  return o;
}

@fragment fn fs(i: VO) -> FO {
  let m = march(i);
  var o: FO; o.c = m.c; o.v = m.v;
  return o;
}

struct FO2 { @location(0) c: vec4f, @location(1) d: vec4f, @location(2) s: vec2f };
@fragment fn fsOff(i: VO) -> FO2 {
  let m = march(i);
  var o: FO2; o.c = m.c;
  o.d = vec4f(m.z * m.c.a, m.c.a, m.v * m.c.a);
  o.s = vec2f(m.sd, 1.0);
  return o;
}
`;

const COMP = /* wgsl */ `
@group(2) @binding(0) var cTex: texture_2d<f32>;
@group(2) @binding(1) var dTex: texture_2d<f32>;
@group(2) @binding(2) var depthTex: texture_depth_2d;
@group(2) @binding(3) var<uniform> CU: vec4f;   // x scale, y depth-write alpha threshold, z alpha for full vapor depth
@group(2) @binding(4) var sTex: texture_2d<f32>;

struct CV { @builtin(position) pos: vec4f };
@vertex fn vsFull(@builtin(vertex_index) i: u32) -> CV {
  var o: CV;
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  return o;
}
struct Up { c: vec4f, d: vec4f };
fn upsample(fc: vec2f) -> Up {
  let sc = CU.x;
  let dim = vec2i(textureDimensions(cTex)) - 1;
  let fdim = vec2i(textureDimensions(depthTex)) - 1;
  let z = linearDepth(textureLoad(depthTex, vec2i(fc), 0));
  let hp = fc / sc - 0.5;
  let hb = vec2i(floor(hp));
  let hf = hp - floor(hp);
  var c = vec4f(0.0); var d = vec4f(0.0); var ws = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let q = clamp(hb + o, vec2i(0), dim);
    let bw = select(1.0 - hf.x, hf.x, o.x == 1) * select(1.0 - hf.y, hf.y, o.y == 1);
    let qz = linearDepth(textureLoad(depthTex, min(q * i32(sc), fdim), 0));
    let w = bw / (0.02 + abs(qz - z) / max(z, 1e-3) * 8.0) + 1e-5 * bw;
    c += textureLoad(cTex, q, 0) * w; d += textureLoad(dTex, q, 0) * w; ws += w;
  }
  var u: Up; u.c = c / ws; u.d = d / ws;
  return u;
}
struct FO { @location(0) c: vec4f, @location(1) v: vec2f };
@fragment fn fsComp(i: CV) -> FO {
  let u = upsample(i.pos.xy);
  if (u.c.a < 0.002) { discard; }
  var o: FO; o.c = u.c; o.v = vec2f(0.0);
  return o;
}
struct DO { @location(0) v: vec2f, @builtin(frag_depth) z: f32 };
@fragment fn fsDepth(i: CV) -> DO {
  // depth is bound for writing here, so no scene-depth test; a 4x4 tent over the half-res buffer
  // smooths march jitter so the vapor depth (and its CoC) varies smoothly
  let hp = i.pos.xy / CU.x - 0.5;
  let hb = vec2i(floor(hp));
  let dim = vec2i(textureDimensions(dTex)) - 1;
  var d = vec4f(0.0); var sd = 0.0; var sw = 0.0; var ws = 0.0;
  for (var y = -1; y <= 2; y++) { for (var x = -1; x <= 2; x++) {
    let q = hb + vec2i(x, y);
    let w2 = max(vec2f(0.0), 1.5 - abs(vec2f(q) - hp) * 0.75);
    let bw = w2.x * w2.y;
    let qc = clamp(q, vec2i(0), dim);
    d += textureLoad(dTex, qc, 0) * bw; ws += bw;
    let s = textureLoad(sTex, qc, 0).xy;
    sd += s.x * bw; sw += s.y * bw;
  } }
  d /= ws;
  if (d.y < CU.y || sw <= 1e-4) { discard; }
  sd /= sw;
  let zc = frame.camFwd.w / max(d.x / d.y, 1e-3);
  // reverse-Z depth is linear in circle of confusion: blend background -> vapor depth with coverage
  let k = smoothstep(CU.y, CU.z, d.y);
  var o: DO;
  o.z = mix(sd, max(zc, sd), k);
  o.v = d.zw / d.y;
  if (o.z <= sd) { discard; }
  return o;
}
`;

export function createCloudRenderer(r, noise, maxClouds = 64, maxKernels = 2048) {
  {
    const pre = shelf.take(r, 'cloud', maxClouds === 64 && maxKernels === 2048 ? noise : false);
    if (pre) return pre;
  }
  const device = r.device;
  const offscreen = !!r.transparentHooks;
  const SCALE = 2;
  const cbuf = device.createBuffer({
    size: maxClouds * CLOUD_FLOATS * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    label: 'fxClouds',
  });
  const kbuf = device.createBuffer({
    size: maxKernels * KERNEL_FLOATS * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    label: 'fxKernels',
  });
  const ubo = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const params = new Float32Array(16);
  params[0] = 12;
  params[2] = 0.016;
  params[3] = offscreen ? SCALE : 1;
  params[4] = 2.5;
  params[5] = 1.7;
  device.queue.writeBuffer(ubo, 0, params);
  const V = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: V, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: V, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float', viewDimension: '3d' } },
      { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float', viewDimension: '3d' } },
      { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
      { binding: 5, visibility: V, buffer: { type: 'uniform' } },
    ],
  });
  const mod = shader(device, r.commonWGSL + WGSL, 'fxCloud');
  const over = {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  };
  const pipe = (offscreen ? (d) => lazy(device, d) : (d) => device.createRenderPipeline(d))({
    label: 'fxCloud',
    layout: r.pipelineLayout([layout]),
    vertex: { module: mod, entryPoint: 'vs' },
    fragment: {
      module: mod,
      entryPoint: 'fs',
      targets: [
        { format: HDR_FORMAT, blend: over },
        { format: VEL_FORMAT, writeMask: 0 },
      ],
    },
    depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'always' },
  });
  let offPipe,
    compPipe,
    depthPipe,
    compLayout,
    depthLayout,
    cubo,
    off = null;
  if (offscreen) {
    offPipe = device.createRenderPipeline({
      label: 'fxCloudOff',
      layout: r.pipelineLayout([layout]),
      vertex: { module: mod, entryPoint: 'vs' },
      fragment: {
        module: mod,
        entryPoint: 'fsOff',
        targets: [
          { format: 'rgba16float', blend: over },
          { format: 'rgba16float', blend: over },
          { format: 'rg16float' },
        ],
      },
    });
    const cmod = shader(device, r.commonWGSL + COMP, 'fxCloudComp');
    compLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      ],
    });
    depthLayout = device.createBindGroupLayout({
      entries: [
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
      ],
    });
    compPipe = device.createRenderPipeline({
      label: 'fxCloudComp',
      layout: r.pipelineLayout([compLayout]),
      vertex: { module: cmod, entryPoint: 'vsFull' },
      fragment: {
        module: cmod,
        entryPoint: 'fsComp',
        targets: [
          { format: HDR_FORMAT, blend: over },
          { format: VEL_FORMAT, writeMask: 0 },
        ],
      },
      depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'always' },
    });
    depthPipe = device.createRenderPipeline({
      label: 'fxCloudDepth',
      layout: r.pipelineLayout([depthLayout]),
      vertex: { module: cmod, entryPoint: 'vsFull' },
      fragment: { module: cmod, entryPoint: 'fsDepth', targets: [{ format: VEL_FORMAT }] },
      depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'greater' },
    });
    cubo = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(cubo, 0, new Float32Array([SCALE, 0.04, 0.6, 0]));
  }
  function ensureOff() {
    const w = Math.ceil(r.width / SCALE),
      h = Math.ceil(r.height / SCALE);
    if (off && off.w === w && off.h === h && off.depthView === r.views.depth) return;
    if (off) {
      off.c.destroy();
      off.d.destroy();
      off.s.destroy();
    }
    const U = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    const c = device.createTexture({ size: [w, h], format: 'rgba16float', usage: U, label: 'fxCloudC' });
    const d = device.createTexture({ size: [w, h], format: 'rgba16float', usage: U, label: 'fxCloudD' });
    const s = device.createTexture({ size: [w, h], format: 'rg16float', usage: U, label: 'fxCloudS' });
    const cv = c.createView(),
      dv = d.createView(),
      sv = s.createView();
    off = {
      w,
      h,
      c,
      d,
      s,
      cv,
      dv,
      sv,
      depthView: r.views.depth,
      compBG: device.createBindGroup({
        layout: compLayout,
        entries: [
          { binding: 0, resource: cv },
          { binding: 1, resource: dv },
          { binding: 2, resource: r.views.depth },
          { binding: 3, resource: { buffer: cubo } },
        ],
      }),
      depthBG: device.createBindGroup({
        layout: depthLayout,
        entries: [
          { binding: 1, resource: dv },
          { binding: 3, resource: { buffer: cubo } },
          { binding: 4, resource: sv },
        ],
      }),
    };
  }
  function ensureBG() {
    if (self.depthView !== r.views.depth) {
      self.depthView = r.views.depth;
      self.bg = device.createBindGroup({
        layout,
        entries: [
          { binding: 0, resource: { buffer: cbuf } },
          { binding: 1, resource: { buffer: kbuf } },
          { binding: 2, resource: noise.viewA },
          { binding: 3, resource: noise.viewB },
          { binding: 4, resource: r.views.depth },
          { binding: 5, resource: { buffer: ubo } },
        ],
      });
    }
  }
  const self = {
    pipe,
    offPipe,
    cbuf,
    kbuf,
    ubo,
    layout,
    params,
    maxClouds,
    maxKernels,
    offscreen,
    cdata: new Float32Array(maxClouds * CLOUD_FLOATS),
    kdata: new Float32Array(maxKernels * KERNEL_FLOATS),
    bg: null,
    depthView: null,
    count: 0,
    rect: null,
    encoded: false,
    upload(nc, nk) {
      self.count = nc;
      if (nc) device.queue.writeBuffer(cbuf, 0, self.cdata, 0, nc * CLOUD_FLOATS);
      if (nk) device.queue.writeBuffer(kbuf, 0, self.kdata, 0, nk * KERNEL_FLOATS);
    },
    encode(enc) {
      self.encoded = false;
      if (!offscreen || !(self.count || self.extra?.count)) return;
      ensureOff();
      ensureBG();
      const pass = enc.beginRenderPass({
        colorAttachments: [
          { view: off.cv, clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'store' },
          { view: off.dv, clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'store' },
          { view: off.sv, clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'store' },
        ],
      });
      pass.setBindGroup(0, r.frameBG);
      if (self.count || !r.opts?.perfLoad) {
        pass.setPipeline(offPipe);
        pass.setBindGroup(1, r.emptyBG);
        pass.setBindGroup(2, self.bg);
        pass.draw(6, self.count);
      }
      if (self.extra?.count) self.extra.drawOff(pass);
      pass.end();
      self.encoded = true;
    },
    scissor(pass) {
      const R = self.rect;
      if (!R) return true;
      const x0 = Math.max(0, Math.floor(R[0] * r.width)),
        y0 = Math.max(0, Math.floor(R[1] * r.height));
      const x1 = Math.min(r.width, Math.ceil(R[2] * r.width)),
        y1 = Math.min(r.height, Math.ceil(R[3] * r.height));
      if (x1 <= x0 || y1 <= y0) return false;
      pass.setScissorRect(x0, y0, x1 - x0, y1 - y0);
      return true;
    },
    draw(pass) {
      if (!self.count && !self.extra?.count) return;
      if (offscreen) {
        if (!self.encoded || !self.scissor(pass)) return;
        pass.setPipeline(compPipe);
        pass.setBindGroup(1, r.emptyBG);
        pass.setBindGroup(2, off.compBG);
        pass.draw(3);
        pass.setScissorRect(0, 0, r.width, r.height);
        return;
      }
      ensureBG();
      pass.setPipeline(pipe);
      pass.setBindGroup(1, r.emptyBG);
      pass.setBindGroup(2, self.bg);
      pass.draw(6, self.count);
    },
    drawDepth(pass) {
      if (!offscreen || !self.encoded || (!self.count && !self.extra?.count) || !self.scissor(pass)) return;
      pass.setPipeline(depthPipe);
      pass.setBindGroup(1, r.emptyBG);
      pass.setBindGroup(2, off.depthBG);
      pass.draw(3);
      pass.setScissorRect(0, 0, r.width, r.height);
    },
  };
  return self;
}
