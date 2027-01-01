import { COMMON_WGSL } from '../../engine/common.js';
import { uniformBuffer, texture } from '../../engine/gpu.js';
import { screenPass, E } from '../../engine/fullscreen.js';
import { HDR_FORMAT } from '../../engine/renderer.js';
import { createHalfOcc } from './occ.js';
import { createTrace } from './trace/index.js';
import { RL_COMP } from './remaster.js';
import { createGroundLight, GL_WGSL } from './ground.js';
import { fitCapsules, writeCapsules, CAPS_VEC4, FOXOCC_WGSL } from '../../modules/ao/foxocc.js';

export const AO_DEFAULTS = {
  radius: 1.1,
  strength: 1.0,
  slices: 2,
  steps: 4,
  temporal: 0.9,
  canopy: 1.0,
  bounce: 1.0,
  power: 1.25,
  foxOcc: 2.0,
  foxSelf: 1.0,
  contact: 0.6,
  contactFloor: 0.32,
  foxForm: 0.35,
  shadeFill: 0.82,
  shadeCool: 0.5,
  furOwnsForm: null,
};

const CLEAR = [0, 0, 0, 1];

const AO_COMMON = /* wgsl */ `
@group(1) @binding(0) var<uniform> A: array<vec4f, 5>;
// A[0] radius, strength, temporal, history valid ; A[1] half-res size ; A[2] canopy strength, frame, 0, 0 ; A[4] legacy sky occlusion, legacy bounce, crater lift, gain inside the pool
// half-res AO texels: xy = octahedral bent normal (view space), z = linear depth (0 = sky), w = visibility
// view-space position straight from reverse-Z depth (perspective, jittered projection)
fn viewPosAt(px: vec2i, depthTex_: texture_depth_2d) -> vec3f {
  let z = linearDepth(textureLoad(depthTex_, px, 0));
  let uv = (vec2f(px) + 0.5) * frame.resolution.zw;
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  return vec3f((ndc + frame.proj[2].xy) * z / vec2f(frame.proj[0][0], frame.proj[1][1]), -z);
}
`;

export function createAO(r, ctx, cfg, focusOf) {
  const device = r.device;
  const P = { ...AO_DEFAULTS, ...(ctx?.options?.ao || {}), ...cfg };
  const world = ctx?.world || {};
  const ubo = uniformBuffer(device, 80, 'aoParams');
  const gtao = screenPass(
    r,
    'gtao',
    AO_COMMON +
      /* wgsl */ `
@group(1) @binding(1) var depthTex: texture_depth_2d;
@group(1) @binding(2) var normTex: texture_2d<f32>;

const SLICES: i32 = ${P.slices};
const STEPS: i32 = ${P.steps};

fn fastAcos(x: f32) -> f32 {
  let a = abs(x);
  var r = -0.156583 * a + 1.570796;
  r *= sqrt(1.0 - a);
  return select(PI - r, r, x >= 0.0);
}

@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {
  let hp = vec2i(i.pos.xy);
  let fdim = vec2i(frame.resolution.xy);
  let px = min(hp * 2, fdim - 1);
  let d = textureLoad(depthTex, px, 0);
  if (d <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let P = viewPosAt(px, depthTex);
  let nw = octDecode(textureLoad(normTex, px, 0).xy);
  let N = normalize((frame.view * vec4f(nw, 0.0)).xyz);
  let V = normalize(-P);
  let viewZ = -P.z;

  // screen-space radius in full-res pixels
  let projScale = frame.proj[1][1] * 0.5 * frame.resolution.y;
  // radius follows the footprint of a pixel, so close, telephoto and wide views all get occlusion at their scale
  let pxw = viewZ / projScale;
  let radiusW = clamp(A[0].x * max(viewZ * 0.25, 0.6), pxw * 24.0, pxw * 90.0 * frame.resolution.y / 1000.0);
  let radiusPx = radiusW / pxw;
  if (radiusPx < 2.0) { return vec4f(octEncode(N), viewZ, 1.0); }

  let noiseS = ign(vec2f(hp) + 5.588238 * (A[2].y % 64.0));
  let noiseJ = ign(vec2f(hp.yx) * 1.37 + 17.0 + 3.588238 * (A[2].y % 64.0));
  let falloffRange = 0.6 * radiusW;
  let falloffFrom = radiusW - falloffRange;
  let falloffMul = -1.0 / falloffRange;
  let falloffAdd = falloffFrom / falloffRange + 1.0;

  var vis = 0.0;
  var bent = vec3f(0.0);
  // out of focus, one slice a frame is enough; the temporal pass gathers the rest
  let ns = select(SLICES, 1, flSoft(viewZ) > 0.5 && A[0].w > 0.5);
  for (var s = 0; s < ns; s++) {
    let phi = (f32(s) + noiseS) / f32(ns) * PI;
    let omega = vec2f(cos(phi), sin(phi));
    let dirV = vec3f(omega.x, -omega.y, 0.0);   // screen y down -> view y up
    let orthoDir = dirV - dot(dirV, V) * V;
    let axis = normalize(cross(orthoDir, V));
    let projN = N - axis * dot(N, axis);
    let projNLen = length(projN);
    let sgnN = sign(dot(orthoDir, projN));
    let cosN = clamp(dot(projN, V) / max(projNLen, 1e-5), 0.0, 1.0);
    let n = sgnN * fastAcos(cosN);
    let lowH0 = cos(n + PI * 0.5);
    let lowH1 = cos(n - PI * 0.5);
    var hc0 = lowH0; var hc1 = lowH1;
    for (var k = 0; k < STEPS; k++) {
      var st = (f32(k) + fract(noiseJ + f32(s) * 0.618034)) / f32(STEPS);
      st = st * st;
      let off = omega * max(st * radiusPx, f32(k + 1) * 1.5);
      let o = vec2i(round(off));
      let p0 = clamp(px + o, vec2i(0), fdim - 1);
      let p1 = clamp(px - o, vec2i(0), fdim - 1);
      let s0 = viewPosAt(p0, depthTex) - P;
      let s1 = viewPosAt(p1, depthTex) - P;
      let l0 = length(s0); let l1 = length(s1);
      var c0 = dot(s0, V) / max(l0, 1e-5);
      var c1 = dot(s1, V) / max(l1, 1e-5);
      let w0 = clamp(l0 * falloffMul + falloffAdd, 0.0, 1.0);
      let w1 = clamp(l1 * falloffMul + falloffAdd, 0.0, 1.0);
      c0 = mix(lowH0, c0, w0);
      c1 = mix(lowH1, c1, w1);
      // thin-occluder heuristic: let the horizon relax slightly when later samples fall away
      hc0 = select(max(hc0, c0), mix(hc0, c0, 0.08), c0 < hc0 && w0 > 0.0);
      hc1 = select(max(hc1, c1), mix(hc1, c1, 0.08), c1 < hc1 && w1 > 0.0);
    }
    var h0 = -fastAcos(hc1);
    var h1 = fastAcos(hc0);
    h0 = n + clamp(h0 - n, -PI * 0.5, PI * 0.5);
    h1 = n + clamp(h1 - n, -PI * 0.5, PI * 0.5);
    let sinN = sin(n);
    let a0 = (cosN + 2.0 * h0 * sinN - cos(2.0 * h0 - n)) * 0.25;
    let a1 = (cosN + 2.0 * h1 * sinN - cos(2.0 * h1 - n)) * 0.25;
    vis += projNLen * (a0 + a1);
    // bent normal (Jimenez 2016, algorithm 2)
    let t0 = (6.0 * sin(h0 - n) - sin(3.0 * h0 - n) + 6.0 * sin(h1 - n) - sin(3.0 * h1 - n) + 16.0 * sinN - 3.0 * (sin(h0 + n) + sin(h1 + n))) / 12.0;
    let t1 = (-cos(3.0 * h0 - n) - cos(3.0 * h1 - n) + 8.0 * cos(n) - 3.0 * (cos(h0 + n) + cos(h1 + n))) / 12.0;
    // rotate from (dir, view) slice frame into view space
    let bx = normalize(orthoDir);
    bent += (bx * t0 + V * t1) * projNLen;
  }
  vis = clamp(vis / f32(ns), 0.0, 1.0);
  let bn = normalize(bent + N * 1e-3);
  return vec4f(octEncode(bn), viewZ, vis);
}`,
    ['rgba16float'],
    { entries: [E.ubo(0), E.depth(1), E.tex(2)] },
  );
  const temporal = screenPass(
    r,
    'aoTemporal',
    AO_COMMON +
      /* wgsl */ `
@group(1) @binding(1) var curTex: texture_2d<f32>;
@group(1) @binding(2) var histTex: texture_2d<f32>;
@group(1) @binding(3) var velTex: texture_2d<f32>;
@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {
  let hp = vec2i(i.pos.xy);
  let hd = vec2i(textureDimensions(curTex));
  let c0 = textureLoad(curTex, hp, 0);
  let dc = c0.z;
  if (dc <= 0.0) { return c0; }
  var acc = vec4f(0.0); var wsum = 0.0;
  var lo = 1e9; var hi = -1e9;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let q = clamp(hp + vec2i(x, y), vec2i(0), hd - 1);
    let c = textureLoad(curTex, q, 0);
    let w = exp(-abs(c.z - dc) / max(dc * 0.03, 1e-3)) * select(0.6, 1.0, x == 0 && y == 0);
    acc += vec4f(octDecode(c.xy), c.w) * w; wsum += w;
    if (w > 0.2) { lo = min(lo, c.w); hi = max(hi, c.w); }
  } }
  let cur = acc / max(wsum, 1e-5);
  var outv = cur;
  let px = min(hp * 2, vec2i(frame.resolution.xy) - 1);
  let huv = i.uv - textureLoad(velTex, px, 0).xy;
  if (A[0].w > 0.5 && all(huv > vec2f(0.0)) && all(huv < vec2f(1.0))) {
    // depth-aware bilinear fetch of history so disocclusions and silhouettes do not bleed
    let hpf = huv * vec2f(hd) - 0.5;
    let base = vec2i(floor(hpf));
    let fr = hpf - floor(hpf);
    var hacc = vec4f(0.0); var hw = 0.0;
    for (var k = 0; k < 4; k++) {
      let o = vec2i(k & 1, k >> 1);
      let h = textureLoad(histTex, clamp(base + o, vec2i(0), hd - 1), 0);
      let bw = select(1.0 - fr.x, fr.x, o.x == 1) * select(1.0 - fr.y, fr.y, o.y == 1);
      let w = bw * exp(-abs(h.z - dc) / max(dc * 0.05, 1e-3)) * step(1e-6, h.z);
      hacc += vec4f(octDecode(h.xy), h.w) * w; hw += w;
    }
    if (hw > 0.05) {
      var h = hacc / hw;
      h.w = clamp(h.w, lo - 0.03, hi + 0.03);
      outv = mix(cur, h, A[0].z * min(hw * 1.5, 1.0));
    }
  }
  return vec4f(octEncode(normalize(outv.xyz)), dc, outv.w);
}`,
    ['rgba16float'],
    { entries: [E.ubo(0), E.tex(1), E.tex(2), E.tex(3)] },
  );
  const applySrc =
    AO_COMMON +
    GL_WGSL +
    FOXOCC_WGSL +
    RL_COMP +
    /* wgsl */ `
@group(1) @binding(1) var aoTex: texture_2d<f32>;
@group(1) @binding(2) var depthTex: texture_depth_2d;
@group(1) @binding(3) var normTex: texture_2d<f32>;
@group(1) @binding(4) var colTex: texture_2d<f32>;
@group(1) @binding(5) var envTex: texture_2d<f32>;
@group(1) @binding(6) var glTex: texture_2d<f32>;

fn multiBounce(v: f32, albedo: vec3f) -> vec3f {
  let a = 2.0404 * albedo - 0.3324;
  let b = -4.7951 * albedo + 0.6417;
  let c = 2.7552 * albedo + 0.6903;
  return max(vec3f(v), ((v * a + b) * v + c) * v);
}

// Fine self-shadowing of relief: a short march toward the sun through the depth buffer.
fn flContact(wp: vec3f, n: vec3f, px: vec2f, z: f32) -> f32 {
  let K = flP(14);
  let pxw = z * 2.0 * frame.resolution.w / abs(frame.proj[1][1]);
  let len = clamp(pxw * K.y, 0.03, 6.0);
  let L = frame.sunDir.xyz;
  let o = wp + n * pxw * 1.5;
  let c0 = frame.viewProj * vec4f(o, 1.0); let c1 = frame.viewProj * vec4f(o + L * len, 1.0);
  let j = ignT(px);
  let thick = len * 0.35;
  var occ = 0.0;
  for (var i = 0; i < 6; i++) {
    let t = (f32(i) + j) / 6.0; let tt = t * t * 0.7 + t * 0.3;
    let c = mix(c0, c1, tt);
    if (c.w <= 0.0) { break; }
    let uv = c.xy / c.w * vec2f(0.5, -0.5) + 0.5;
    if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { break; }
    let sd = linearDepth(textureLoad(depthTex, vec2i(uv * frame.resolution.xy), 0));
    let dz = c.w - sd;
    if (dz > pxw * 0.75 && dz < thick) { occ = max(occ, 1.0 - tt * tt); if (occ > 0.9) { break; } }
  }
  return occ;
}
// Fine relief of a surface, read from its own normals at full resolution. x: how far this point turns toward
// the brighter side of the sky against its surroundings. y: how far it lies in a crease (positive) or on a ridge.
fn flRelief(px: vec2i, n: vec3f, z: f32, cls: f32) -> vec2f {
  let lim = vec2i(frame.resolution.xy) - 1;
  let s = max(i32(round(frame.resolution.y / 360.0)), 2);
  var mean = n; var cnt = 1.0; var cav = 0.0; var cw = 0.0;
  let tol = 0.01 + z * 0.012;
  for (var k = 0; k < 4; k++) {
    let r = s;
    let o = vec2i(select(select(0, -1, k == 1), 1, k == 0), select(select(0, -1, k == 3), 1, k == 2));
    let q = clamp(px + o * r, vec2i(0), lim);
    let t = textureLoad(normTex, q, 0);
    if (abs(t.w - cls) > 0.05) { continue; }
    let zq = linearDepth(textureLoad(depthTex, q, 0));
    let w = saturate(1.0 - abs(zq - z) / (tol * f32(r)));
    if (w <= 0.0) { continue; }
    let nq = octDecode(t.xy);
    mean += nq * w; cnt += w;
    // normals that lean toward each other across the gap mark a crease
    let dv = (vec4f(f32(o.x), -f32(o.y), 0.0, 0.0) * frame.view).xyz;
    cav += dot(nq - n, dv) * -w; cw += w;
  }
  let L = frame.sunDir.xyz;
  let kd = normalize(vec3f(L.x * 0.7, 1.0, L.z * 0.7));
  let fade = saturate(cw / 2.0);
  return vec2f(dot(n - mean / cnt, kd), cav / max(cw, 1.0)) * fade;
}
// follows x closely, then bends smoothly toward cap
fn softCap(x: f32, cap: f32) -> f32 { let t = x / cap; return x / pow(1.0 + t * t * t, 1.0 / 3.0); }

@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy);
  let col = textureLoad(colTex, px, 0);
  let d = textureLoad(depthTex, px, 0);
  if (frame.params.z == 7.0 || frame.params.z >= 9.0) { return vec4f(col.rgb, 1.0); }
  if (d <= 0.0) { return vec4f(col.rgb, 1.0); }
  let dc = linearDepth(d);
  let nt = textureLoad(normTex, px, 0);
  let nw = octDecode(nt.xy);
  let nv = normalize((frame.view * vec4f(nw, 0.0)).xyz);
  // bilateral upsample from the packed half-res AO (depth + bent normal weights)
  let hdim = vec2i(textureDimensions(aoTex));
  let hpf = (vec2f(px) - 0.5) * 0.5;
  let base = vec2i(floor(hpf));
  let fr = hpf - floor(hpf);
  var acc = vec4f(0.0); var wsum = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let s = textureLoad(aoTex, clamp(base + o, vec2i(0), hdim - 1), 0);
    let bw = select(1.0 - fr.x, fr.x, o.x == 1) * select(1.0 - fr.y, fr.y, o.y == 1);
    let bq = octDecode(s.xy);
    let nw8 = max(dot(bq, nv), 0.0);
    let w = (bw + 0.02) * exp(-abs(s.z - dc) / max(dc * 0.02, 1e-3)) * (0.1 + nw8 * nw8 * nw8 * nw8) * step(1e-6, s.z);
    acc += vec4f(bq, s.w) * w; wsum += w;
  }
  var ao = 1.0; var bnV = nv;
  if (wsum > 1e-4) { let s = acc / wsum; ao = s.a; bnV = normalize(s.xyz); }
  let bnW = normalize((vec4f(bnV, 0.0) * frame.view).xyz);

  let wp = worldFromDepth(i.uv, d);
  let own = nt.w > 7.5;
  let matClass = select(nt.w, nt.w - 8.0, own);
  // ambient fraction
  let isFur = matClass > 1.5 && matClass < 2.5;
  let exported = col.a < 0.995;
  let lw = vec3f(0.2126, 0.7152, 0.0722);
  var frac: f32;
  if (exported) {
    frac = clamp((col.a - 0.02) / 0.96, 0.0, 1.0);
  } else {
    let nl = max(dot(nw, frame.sunDir.xyz), 0.0);
    let sh = sunShadowCheap(wp + nw * 0.02);
    let direct = dot(frame.sunColor.rgb, lw) * nl * sh / PI;
    let amb = dot(skyIrradiance(nw), lw);
    frac = amb / max(amb + direct, 1e-5);
    if (isFur) {
      // no exported share: fur brighter than its ambient could be is treated as sunlit, which spares the rim
      let ambMax = amb * 0.45;
      frac = min(frac, clamp(ambMax / max(dot(col.rgb, lw), 1e-5), 0.0, 1.0));
    }
  }

  // albedo guess per material class for multi-bounce
  var alb = vec3f(0.5);
  if (matClass > 0.75 && matClass < 1.5) { alb = vec3f(0.85, 0.88, 0.92); }
  else if (matClass > 1.5 && matClass < 2.5) { alb = vec3f(0.45, 0.25, 0.15); }
  else if (matClass > 3.5) { alb = vec3f(0.25, 0.24, 0.23); }
  else if (matClass > 2.5) { alb = vec3f(0.6, 0.6, 0.58); }

  // fur shaders carry their own coat occlusion; screen-space AO on strand depth is noisy, so apply less of it
  let aoS = mix(1.0, pow(ao, A[2].w), A[0].y * select(select(1.0, 0.4, isFur), 0.25, matClass > 0.55 && matClass < 0.65));
  // merged or thin fibers carry their own baked visibility
  var aoC = multiBounce(aoS, alb);
  // share of this ground snow that was moved, as the ground shader marks it
  let moved = select(0.0, saturate((nt.z - 0.6) / 0.3), !own && abs(matClass - 1.0) < 0.05 && nt.z > 0.59);
  // keep multi-bounce from erasing contact shadows entirely on bright snow
  aoC = mix(vec3f(aoS), aoC, 0.75);
  if (moved > 0.0) { aoC = mix(aoC, max(aoC, vec3f(0.7)), moved * saturate(A[4].z)); }
  // directional sky: bent normal vs geometric normal
  let skyN = skyIrradiance(nw);
  let skyB = skyIrradiance(bnW);
  let dirW = clamp(skyB / max(skyN, vec3f(1e-4)), vec3f(0.6), vec3f(1.4));
  aoC *= mix(vec3f(1.0), dirW, 0.5 * step(0.001, 1.0 - aoS) * select(1.0, 0.5, flP(55).x > 0.0));

  // ---- large-scale sky visibility and local snow bounce ----
  var land: FlLand; land.a = flLandF(wp.xz); land.b = flLandFB(wp.xz); land.tex = 1.0;
  let G = A[4];
  let env = vec4f(land.a.x, 0.0, land.b.x, 0.0);
  let hag = max(wp.y - env.r, 0.0);
  let guv = glUV(wp.xz, A[3].xy);
  var gl = vec4f(land.b.z, land.a.w, 0.0, 1.0);
  let isSn = matClass > 0.75 && matClass < 1.5;
  let isGnd = isSn && (!own || hag < 0.25);
  var GP: FlGI; GP.w = 0.0;
  if (!isFur && dc < 400.0) { GP = giFetch(wp.xz + select(nw.xz * 0.25, vec2f(0.0), isGnd), select(hag, 0.0, isGnd && hag < 0.5)); }
  let gw = GP.w;
  var ge = vec2f(0.0); var gb = 0.0; var gTone = vec3f(1.0);
  if (gw > 0.0) {
    ge = giEval(GP, nw);
    if (flP(91).w > 0.0 && own && matClass > 2.5 && matClass < 3.5) { ge = giSolid(GP, wp.xz, hag, nw, nw); gTone = giMixS(GP, ge, nw, flP(96).w) / max(giMix(ge), vec3f(1e-4)); }
    gb = 0.0;
  }
  if (flP(52).w <= 0.0 && all(guv > vec2f(0.0)) && all(guv < vec2f(1.0))) {
    let e = smoothstep(0.0, 0.08, min(min(guv.x, guv.y), min(1.0 - guv.x, 1.0 - guv.y)));
    gl = mix(gl, textureSampleLevel(glTex, linearSmp, guv, 0.0), e);
  }
  let skyVis = mix(1.0, flSkyL(wp, land), A[2].x);
  let wS = clamp(0.5 + 0.5 * nw.y, 0.0, 1.0);
  let shUp = flP(3).rgb;
  let shDn = max(flP(4).rgb, vec3f(1e-4));
  let sunHoriz = frame.sunColor.rgb * max(frame.sunDir.y, 0.03) / PI;
  let bounceL = vec3f(0.88, 0.91, 0.95) * (sunHoriz * gl.r + shUp * gl.g) * flP(2).y;
  let near = exp(-hag / 8.0);
  let bl = mix(shDn, bounceL, near * A[2].z);
  let avgAmb = wS * shUp + (1.0 - wS) * shDn;
  var largeScale = vec3f(1.0);
  if (gw < 1.0) {
  if (own) {
    // the surface already holds baked occlusion and bounce; add only the live variation of bounce
    let baked = flBounce0(wp, land);
    largeScale = clamp((wS * shUp + (1.0 - wS) * bl) / max(wS * shUp + (1.0 - wS) * baked, vec3f(1e-4)), vec3f(0.6), vec3f(1.6));
    largeScale = mix(vec3f(1.0), largeScale, near);
  } else {
    let sv = mix(1.0, skyVis, G.x);
    let localAmb = wS * shUp * sv + (1.0 - wS) * mix(shDn, bl, G.y) + (1.0 - sv) * wS * bl * 0.4;
    largeScale = clamp(localAmb / max(avgAmb, vec3f(1e-4)), vec3f(0.3), vec3f(2.2));
  }
  }
  if (gw > 0.0) {
    var ls = vec3f(1.0);
    if (!own || isGnd) {
      // the ground was lit by the open sky; carry it over to the probes
      let ref0 = max(select(skyN, mix(skyN, skyIrradiance(vec3f(0.0, 1.0, 0.0)), 0.5), isGnd), vec3f(1e-4));
      ls = clamp(giPre(giMix(ge), select(0.0, 1.0, isSn)) / select(vec3f(1.0), GI_GROUND, isGnd) / ref0, vec3f(0.0), vec3f(4.0));
    }
    largeScale = mix(largeScale, ls, gw);
    // the ground reports 0.8 of its ambient share
    if (isSn) { largeScale = max(vec3f(1.0) + (largeScale - 1.0) * mix(1.0, 1.25, gw), vec3f(0.0)); }
  }
  if (isFur) { largeScale = mix(vec3f(1.0), largeScale, FC[3].x); }
  aoC *= largeScale;

  // ---- fox body occlusion and contact darkening ----
  let onFox = isFur || (matClass < 0.25 && !own);
  let isSnow = matClass > 0.75 && matClass < 1.5;
  var fo = vec3f(0.0);
  // snow well above the ground (clumps in the coat, spray) is not ground under the fox
  let ground = 1.0 - smoothstep(0.25, 0.45, hag);
  if (onFox || (isSnow && ground > 0.0)) { fo = foxOcc(wp, select(normalize(nw + vec3f(0.0, 1.0, 0.0)), nw, onFox), onFox); }
  if (isSnow) { fo *= ground; }
  if (onFox && fo.x > 0.0) {
    // what the body hides is replaced by dim light bounced off the coat
    let v = 1.0 - min(fo.x * FC[1].z * select(0.5, 1.0, isFur), 0.7);
    aoC *= mix(vec3f(0.30, 0.24, 0.20), vec3f(1.0), v);
  }
  // Snow anywhere near the fox, including where only GTAO sees the body (crater walls, thrown snow).
  var nearFox = 0.0;
  if (isSnow && FC[1].x > 0.0) { nearFox = 1.0 - smoothstep(FC[0].w + 0.4, FC[0].w + 1.0, length(wp - FC[0].xyz)); }
  if (nearFox > 0.0) {
    // Snow under the fox still gathers sky light from the open sides and light scattered through the
    // surrounding snow. That scattered light has travelled through ice, so it is cooler than open shade.
    let gtaoC = aoC / max(largeScale, vec3f(1e-3));
    let gtaoV = dot(gtaoC, lw);
    let lost = 1.0 - (1.0 - clamp(fo.x * FC[1].y, 0.0, 1.0)) * (1.0 - FC[1].w * fo.y * mix(1.0, 0.35, frame.fm[0].w));
    // GTAO and the capsules see the same body. GTAO alone is held higher, since at grazing angles it
    // overestimates occlusion in crater walls.
    let room = max(1.0 - FC[2].w, 1e-3);
    let eased = max(softCap(lost, room), softCap(max(1.0 - gtaoV, 0.0), room * 0.85));
    let vis = 1.0 - eased + max(gtaoV - 1.0, 0.0);
    let cool = vec3f(0.84, 0.99, 1.24);
    let occ = mix(vec3f(vis), vis * cool, clamp((1.0 - vis) * 1.7, 0.0, 1.0));
    aoC = mix(gtaoC, occ, nearFox) * largeScale;
  }
  if (isFur) {
    // The upper flank sees the dimmer sky; the lower flank, belly and chin see lit snow.
    let up = clamp(nw.y, -1.0, 1.0);
    let g = mix(1.0 + 0.35 * FC[2].x, 1.0 - 0.45 * FC[2].x, smoothstep(-0.5, 0.7, up));
    let gk = 1.0 - flP(52).w;
    aoC *= mix(1.0, g, gk);
    // The side of the body turned away from the sun faces the dim, blue half of the sky and the snow
    // lying in the fox's own shadow.
    let lh = normalize(vec3f(frame.sunDir.x, 0.0, frame.sunDir.z) + vec3f(1e-5, 0.0, 0.0));
    let away = 1.0 - smoothstep(-0.9, 0.0, dot(nw, lh));
    let skyHue = shUp / max(dot(shUp, lw), 1e-4);
    let hue = mix(vec3f(1.0), skyHue, clamp(FC[3].z * away, 0.0, 1.5));
    aoC *= mix(vec3f(1.0), mix(1.0, FC[3].y, away) * hue, gk);
    // legs sink into the snow
    aoC *= mix(1.0, mix(0.8, 1.0, smoothstep(-0.01, 0.07, wp.y - env.r)), fo.y * min(FC[1].z, 1.0));
  }

  let k = mix(vec3f(1.0), aoC, frac);
  if (frame.params.z == 1.0) { return vec4f(aoC * 0.8, 1.0); }
  if (frame.params.z == 6.0) { return vec4f(vec3f(ao) * 0.8, 1.0); }
  if (frame.params.z == 8.0) { return vec4f(gl.r, gl.g, skyVis, 1.0) * 0.8; }
  if (frame.params.z == 2.0) { return vec4f(vec3f(frac) * 0.8, 1.0); }
  if (frame.params.z == 5.0) { return vec4f(bnW * 0.5 + 0.5, 1.0); }
  var kk = k;
  let soft = flSoft(dc);
  {
    let F = flP(55);
    let hard = own && matClass > 2.5;
    let kr = select(select(0.0, F.w, isSnow), F.x, hard) * (1.0 - smoothstep(80.0, 160.0, dc)) * (1.0 - soft);
    if (kr > 0.0) {
      let rl = flRelief(px, nw, dc, nt.w);
      let turn = clamp(rl.x * kr * 1.6, -0.4, 0.4);
      let cv = rl.y * F.y * select(0.5, 1.0, hard); let crease = clamp(select(cv * 0.3, cv, cv > 0.0), -0.08, 0.45);
      // creases lose sky and some sun; ridges catch a little more
      let ga = (1.0 + turn) * (1.0 - crease);
      let gd0 = (1.0 + 0.5 * turn) * (1.0 - 0.6 * crease);
      kk *= max(mix(gd0, ga, frac), 0.3);
    }
  }
  // fine contact shadows on the direct share
  let K = flP(14);
  if (K.x > 0.0 && !isFur && frac < 0.9 && flP(34).x > 0.6) {
    var w = select(K.w, 1.0, own);
    if (isSnow && !own) { w = K.z; }
    if (matClass > 0.4 && matClass < 0.7) { w *= 0.4; }
    // only where relief is fine enough to need it and near enough to show
    w *= K.x * smoothstep(0.0, 0.15, dot(nw, frame.sunDir.xyz) + 0.05) * (1.0 - smoothstep(60.0, 120.0, dc)) * (1.0 - soft);
    if (isSnow && !own && ao > 0.97) { w = 0.0; }
    w *= 1.0 - 0.7 * moved * saturate(flP(27).z);
    if (w > 0.05) { kk *= 1.0 - (1.0 - frac) * w * flContact(wp, nw, i.pos.xy, dc); }
  }
  // soft cast shadow and paw contact from foxCast(), held to about the depth and colour of nearby tree shade
  var fcast = vec3f(1.0);
  if (isSnow && frame.fm[0].w > 0.0 && (fo.y + fo.z) > 0.0) {
    let lost = 1.0 - (1.0 - frame.fm[13].w * fo.y * fo.y) * (1.0 - frame.fm[12].x * fo.z);
    let v = 1.0 - softCap(lost, frame.fm[14].y) * mix(0.6, 1.0, frac);
    fcast = mix(vec3f(v), v * vec3f(0.82, 0.99, 1.32), saturate((1.0 - v) * 2.2) * frame.fm[13].z);
    kk *= fcast;
  }
  var outc = col.rgb * kk;
  // direct light alone
  if (flP(91).w < 0.0) { outc *= 1.0 - select(frac, saturate(frac / 0.8), isSnow); }
  if (flP(91).w > 0.0) { return vec4f(giView(wp, nw, land, ge, gw, isFur, aoC / max(largeScale, vec3f(0.05)) * gTone, col.rgb), 1.0); }
  if (flP(92).x > 0.0) { outc = rlComp(outc, select(frac, saturate(frac / 0.8), isSnow), matClass, own, wp, nw, dc, hag, gl.r, ao, gw, gb); }
  // split of the two sources: gold in sun, blue in shade. The ground reports 0.8 of its ambient share.
  let D = flP(28); let S = flP(29);
  let fa = select(frac, saturate(frac / 0.8), isSnow);
  var gd = D.rgb; var gs = S.rgb;
  if (isSnow && dc < 300.0 && flP(77).g > 0.0) { gd *= mix(flP(77).rgb, vec3f(1.0), smoothstep(100.0, 300.0, dc)); }
  // shade on the land of the middle distance
  let mid = flP(76).w;
  if (mid > 0.0 && mid != 1.0 && dc > 40.0 && !onFox) { gs *= mix(1.0, mid, smoothstep(40.0, 90.0, dc) * (1.0 - smoothstep(250.0, 600.0, dc))); }
  // the middle distance keeps some warmth, varying from slope to slope
  if (dc > 40.0 && !onFox && flP(77).w > 0.0) { gs *= mix(vec3f(1.0), flPatchTint(wp, dc), select(1.0, 0.6, isSnow) * (1.0 - flAlpW(wp))); }
  let M = flP(39);
  if (isSnow && M.x > 0.0 && fa < 0.9) {
    let v = normalize(frame.camPos.xyz - wp);
    gd *= 1.0 + flSheen(normalize(mix(nw, vec3f(0.0, 1.0, 0.0), 0.4)), v) * 0.5 * (1.0 - moved * saturate(flP(27).z));
  }
  // far sunlit slopes carry through the air
  let Y = flP(32);
  if (Y.y > 0.0 && (isSnow || matClass > 3.5)) { gd *= 1.0 + Y.y * smoothstep(120.0, Y.z, dc); }
  let sc = flP(20).w;
  if (sc > 0.0 && dc > 60.0) {
    // wide shots: the middle ground eases a little under the summits
    gd *= mix(vec3f(1.0), vec3f(0.82, 0.84, 0.88), sc * smoothstep(60.0, 200.0, dc) * (1.0 - flAlpW(wp)));
  }
  if (dc > 900.0 && M.w > 0.0) { gd *= flPeakSun(wp, dc); gs *= flPeakShade(wp, dc); }
  // thin twig shade on snow reads as shade: part-lit snow leans toward the cool side and a little deeper
  var fs = fa;
  if (isSnow) { let dp = flP(20).z * (1.0 - max(nearFox, moved * saturate(A[4].z))); fs = mix(fa, smoothstep(0.3, 0.85, fa), dp); gd *= 1.0 - 0.5 * dp * smoothstep(0.45, 0.9, fa); }
  // warmth drains from sunlit surfaces with distance; the lit summits keep theirs
  if (dc > 40.0 && !onFox) {
    let dw = flDrainW(dc) * (1.0 - flAlpW(wp));
    gd *= mix(vec3f(1.0), vec3f(0.9, 1.01, 1.22), dw);
  }
  // Trunks and brush in shade: plainer than open snow, rounder, and deeper on the side away from the sun.
  let WF = flP(76);
  if (own && !isSnow && (WF.x > 0.0 || flP(72).w > 0.0)) {
    let bark = matClass > 2.5 && matClass < 3.5; let brush = matClass > 0.3 && matClass < 0.75;
    if (bark || brush) {
      gs *= flWoodTint(dc);
      let w = WF.x * (1.0 - smoothstep(150.0, 500.0, dc));
      if (w > 0.0) {
        let lh = normalize(frame.sunDir.xz + vec2f(1e-5, 0.0));
        let side = dot(nw.xz, lh);
        let grove = textureSampleLevel(noiseTex, repeatSmp, vec2f(dot(wp.xz, vec2f(-lh.y, lh.x)) / 90.0, (hag - dot(wp.xz, lh) * frame.sunDir.y) / 120.0 + dot(wp.xz, lh) / 400.0), 0.0).r;
        let g2 = smoothstep(0.35, 0.65, grove);
        let lead = smoothstep(-0.5, 0.8, side + (g2 - 0.5) * 0.6);
        let k = select(0.5, 1.0, bark) * w * (1.0 - gw);
        let form = mix(1.0 - WF.y, 1.0 + 1.3 * WF.y, lead) * mix(0.9, 1.15, g2) * mix(0.92, 1.08, smoothstep(0.0, 6.0, hag));
        gs *= mix(vec3f(1.0), mix(vec3f(0.97, 1.0, 1.06), vec3f(1.08, 1.0, 0.88), lead) * form, saturate(k));
      }
    }
  }
  var tint = mix(gd, gs, fs);
  if (onFox) { tint = mix(vec3f(1.0), tint, D.w); }
  outc *= tint;
  if (dc > 100.0 && !onFox) { outc = flWideFade(outc, wp, dc, flAlpW(wp) * 0.7); outc = flWideNear(outc, dc, fa); if (dc > 800.0) { outc = flWideForm(outc, wp, nw, fa); } }
  // sunlit snow seen against the sun gathers warmth from every layer of light; hold it to a gentle gold
  let hold = flP(75).y;
  if (isSnow && hold > 0.0 && fa < 0.8 && dc < 400.0) {
    let l = max(dot(outc, lw), 1e-5); let w = (outc.r - outc.b) / l;
    let over = max(w - max(0.42, flP(103).x), 0.0);
    if (over > 0.0) { outc = mix(outc, vec3f(l), saturate(hold * (over - over / (1.0 + over * 3.0)) / max(w, 1e-3))); }
  }
  // Through the long lens the tones step back evenly: the deepest darks of the nearest trunks open a little,
  // the trunks behind them hold their depth, and broken shade of the wood runs on over the snow behind.
  let CS = flP(78);
  if (CS.x > 0.0 && !onFox) {
    let b = max(dc - flP(74).z, 0.0);
    let ref_ = max(flP(46).z, 1e-3);
    let l = max(dot(outc, lw), 1e-5); let x = l / ref_;
    var y = x;
    let woody = own && !isSnow;
    if (woody) {
      let fl0 = 0.07 * CS.y;
      let lifted = sqrt(x * x + fl0 * fl0 * (1.0 - smoothstep(20.0, 50.0, b)));
      let rear = smoothstep(15.0, 55.0, b);
      let back_ = smoothstep(100.0, 240.0, b);
      y = mix(lifted, x * (1.0 - CS.z * (1.0 - back_) * (1.0 - 0.6 * smoothstep(0.15, 0.5, x))), rear);
      // further back the darks of each layer rise again
      let fl1 = 0.3 * back_ * CS.y; y = sqrt(y * y + fl1 * fl1);
    } else if (isSnow && own && b > 20.0) {
      let w = smoothstep(30.0, 100.0, b) * CS.w * (1.0 - smoothstep(150.0, 280.0, b));
      let sh = flRearShade(wp);
      // lit snow takes the broken shade; the darkest snow deepens a little more
      let lit = 1.0 - smoothstep(0.4, 0.9, fa);
      y = x * max(mix(1.0, mix(mix(0.55, 0.42, lit), 1.0, sh * 0.9), w), 0.3);
      let fl2 = 0.36 * smoothstep(120.0, 260.0, b) * CS.y; y = sqrt(y * y + fl2 * fl2);
    }
    // far land glimpsed through the wood keeps its form
    let fk = flP(79).x * smoothstep(150.0, 500.0, b);
    if (fk > 0.0) { let piv = 0.55; y = piv * pow(max(y, 1e-3) / piv, 1.0 + 0.3 * fk) * mix(1.0, mix(0.8, 1.25, flPatch(wp * 1.7)), saturate(fk)); let e = max(y - 0.8, 0.0); y = mix(y, min(y, 0.8) + e / (1.0 + e * 1.5), saturate(fk)); }
    outc *= mix(1.0, max(y, 1e-4) / x, saturate(CS.x));
  }
  // Through the long lens the land behind the hunt sinks into cooler, quieter half light, so the fox stands off it.
  let bk = flP(55).z;
  if (bk > 0.0 && dc > 80.0 && !onFox) {
    let w = bk * smoothstep(80.0, 350.0, dc);
    let l = max(dot(outc, lw), 1e-5); let ref_ = max(flP(46).z, 1e-3);
    let x = l / ref_;
    // bright slopes lose the most; the order of light and shade holds
    let held = x / (1.0 + 1.8 * x) * 1.2;
    let cool = mix(outc / l, vec3f(0.74, 1.01, 1.62), mix(0.7, 0.5, smoothstep(0.5, 1.5, x)));
    outc = mix(outc, cool * min(held, x * 0.92) * ref_, w);
  }
  // In the wide shot the fox walks through an opening of sun, with broken shade on the snow around it.
  let PW = flP(61);
  if (PW.x > 0.0 && !onFox && dc < 80.0) {
    let inside = flPool(wp) * (1.0 - smoothstep(1.0, 3.0, hag));
    if (inside > 0.0) {
      let lit = 1.0 - smoothstep(0.55, 0.95, fa);
      if (isSnow) {
        // the snow there settles toward one even, plainer value; the fox's own shadow and contact stay
        let own_ = fcast * mix(vec3f(1.0), k, saturate(fo.x * 3.0));
        let c0 = outc / max(own_, vec3f(0.05));
        let seat = own_ * own_;
        let l = max(dot(c0, lw), 1e-5); let ref_ = max(flP(46).z * 1.25, 1e-3) * A[4].w;
        let even = ref_ * pow(l / ref_, 0.85);
        let calmC = mix(c0 / l, flP(49).rgb, 0.6 * (1.0 - lit));
        outc = mix(outc, mix(calmC, vec3f(1.0), 0.15) * even * mix(own_, seat, 0.6), inside * 0.65);
      } else { outc *= mix(1.0, A[4].w, inside * lit); }
    }
  }
  return vec4f(outc, 1.0);
}`;
  const trace =
    ctx?.options?.trace === false || ctx?.options?.trace === 0
      ? null
      : createTrace(
          r,
          ctx,
          applySrc,
          [E.ubo(0), E.tex(1), E.depth(2), E.tex(3), E.tex(4), E.tex(5), E.tex(6), E.ubo(7)],
          (code, entries) => screenPass(r, 'aoApply', code, [HDR_FORMAT], { entries }),
        );
  trace?.arm(() => (caps ||= fitCapsules(world.fox)));
  const occ = createHalfOcc(
    r,
    AO_COMMON,
    applySrc,
    [E.ubo(0), E.tex(1), E.depth(2), E.tex(3), E.tex(4), E.tex(5), E.tex(6), E.ubo(7)],
    ctx?.options?.aoHalfOcc !== false,
  );
  const apply = screenPass(r, 'aoApply', occ.code, [HDR_FORMAT], { entries: occ.entries });
  let W = 0,
    H = 0,
    raw,
    rawV,
    hist = [],
    histV = [],
    idx = 0,
    valid = false;
  let bgs = {},
    env = null;
  const A = new Float32Array(20);
  const glight = createGroundLight(r, focusOf);
  const capUbo = uniformBuffer(device, CAPS_VEC4 * 16, 'aoFoxCaps');
  const FC = new Float32Array(CAPS_VEC4 * 4);
  let caps = null;
  return {
    params: P,
    resize(w, h) {
      W = Math.ceil(w / 2);
      H = Math.ceil(h / 2);
      raw?.destroy();
      hist.forEach((t) => t.destroy());
      const U = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
      raw = texture(device, W, H, 'rgba16float', U, { label: 'aoRaw' });
      rawV = raw.createView();
      hist = [0, 1].map((k) => texture(device, W, H, 'rgba16float', U, { label: 'aoHist' + k }));
      histV = hist.map((t) => t.createView());
      occ.resize(W, H);
      trace?.reset();
      bgs = {};
      valid = false;
    },
    resetHistory() {
      valid = false;
    },
    encode(enc, f, io) {
      if (!env)
        env = {
          view: device
            .createTexture({ size: [1, 1], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING })
            .createView(),
        };
      const histOK = valid && f.historyValid;
      A.set([P.radius, P.strength * (r.settings.aoStrength ?? 1), P.temporal, histOK ? 1 : 0], 0);
      A.set([W, H, 1 / W, 1 / H], 4);
      A.set([P.canopy, r.frameIndex % 1024, P.bounce, P.power], 8);
      if (!world.light?.gi?.on) glight.encode(enc, f, env);
      A.set([glight.state.origin[0], glight.state.origin[1], 0.5, 0], 12);
      const LP = world.light?.params;
      A.set([LP?.oldOcc ?? 0.8, LP?.oldBounce ?? 0.8, LP?.crater ?? 0, LP?.poolGain ?? 1], 16);
      device.queue.writeBuffer(ubo, 0, A);
      if (!caps) caps = fitCapsules(world.fox);
      const st = r.settings.aoStrength ?? 1;
      if (caps.length) writeCapsules(world.fox, caps, f.time, FC);
      FC[4] = (P.foxOcc + P.foxSelf + P.contact) * st > 0 ? caps.length : 0;
      const own = P.furOwnsForm ?? world.fur?.params?.contrast !== undefined;
      FC.set(
        [
          P.foxOcc * st,
          P.foxSelf * st * (own ? 0.5 : 1),
          P.contact * st,
          P.foxForm * st * (own ? 0.75 : 1.3),
          0,
          0.7,
          P.contactFloor,
        ],
        5,
      );
      FC.set([own ? 0.25 : 0.5, 1 + (P.shadeFill - 1) * st, P.shadeCool * st, 0], 12);
      device.queue.writeBuffer(capUbo, 0, FC);
      if (!bgs.gtao) {
        bgs.gtao = gtao.bind([{ buffer: ubo }, r.views.depth, r.views.normal]);
        bgs.temp = [0, 1].map((k) => temporal.bind([{ buffer: ubo }, rawV, histV[k ^ 1], r.views.vel]));
      }
      if (trace?.on) {
        trace.encode(enc, f, io, FC, [
          { buffer: ubo },
          histV[idx],
          r.views.depth,
          r.views.normal,
          io.src(),
          env.view,
          glight.state.view,
          { buffer: capUbo },
        ]);
        io.swap();
        valid = false;
        return;
      }
      gtao.run(enc, bgs.gtao, [rawV], CLEAR);
      temporal.run(enc, bgs.temp[idx], [histV[idx]], CLEAR);
      occ.run(enc, ubo, env.view, capUbo);
      const key = io.color() + idx;
      if (!bgs[key])
        bgs[key] = apply.bind([
          { buffer: ubo },
          histV[idx],
          r.views.depth,
          r.views.normal,
          io.src(),
          env.view,
          glight.state.view,
          { buffer: capUbo },
          ...occ.res,
        ]);
      apply.run(enc, bgs[key], [io.dst()], CLEAR);
      io.swap();
      idx ^= 1;
      valid = true;
    },
  };
}
