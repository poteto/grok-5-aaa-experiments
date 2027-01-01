import { COMMON_WGSL } from '../../engine/common.js';
import { FIELD_WGSL as LT_FIELD } from '../wood/gx/light-field.js';
import { uniformBuffer, texture } from '../../engine/gpu.js';
import { screenPass, E } from '../../engine/fullscreen.js';
import { HDR_FORMAT } from '../../engine/renderer.js';
import { createHalfOcc } from './perf_occ.js';
import { getEnvMap, ENV_WGSL } from '../volumetric/envmap.js';
import { createGroundLight, GL_WGSL } from './groundlight.js';
import { fitCapsules, writeCapsules, CAPS_VEC4, FOXOCC_WGSL } from './foxocc.js';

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
@group(1) @binding(0) var<uniform> A: array<vec4f, 4>;
// A[0] radius, strength, temporal, history valid ; A[1] half-res size ; A[2] canopy strength, frame, 0, 0
// half-res AO texels: xy = octahedral bent normal (view space), z = linear depth (0 = sky), w = visibility
// view-space position straight from reverse-Z depth (perspective, jittered projection)
fn viewPosAt(px: vec2i, depthTex_: texture_depth_2d) -> vec3f {
  let z = linearDepth(textureLoad(depthTex_, px, 0));
  let uv = (vec2f(px) + 0.5) * frame.resolution.zw;
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  return vec3f((ndc + frame.proj[2].xy) * z / vec2f(frame.proj[0][0], frame.proj[1][1]), -z);
}
`;

export function create(r, ctx) {
  const device = r.device;
  const P = { ...AO_DEFAULTS, ...(ctx?.options?.ao || {}) };
  const world = ctx?.world || {};
  const ubo = uniformBuffer(device, 64, 'aoParams');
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
  let radiusW = A[0].x * clamp(viewZ * 0.25, 0.6, 2.5);
  let radiusPx = min(radiusW * projScale / viewZ, 96.0);
  if (radiusPx < 2.0) { return vec4f(octEncode(N), viewZ, 1.0); }

  let noiseS = ign(vec2f(hp) + 5.588238 * (A[2].y % 64.0));
  let noiseJ = ign(vec2f(hp.yx) * 1.37 + 17.0 + 3.588238 * (A[2].y % 64.0));
  let falloffRange = 0.6 * radiusW;
  let falloffFrom = radiusW - falloffRange;
  let falloffMul = -1.0 / falloffRange;
  let falloffAdd = falloffFrom / falloffRange + 1.0;

  var vis = 0.0;
  var bent = vec3f(0.0);
  for (var s = 0; s < SLICES; s++) {
    let phi = (f32(s) + noiseS) / f32(SLICES) * PI;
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
  vis = clamp(vis / f32(SLICES), 0.0, 1.0);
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
    ENV_WGSL +
    GL_WGSL +
    FOXOCC_WGSL +
    LT_FIELD +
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
  let matClass = nt.w;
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
  else if (matClass > 2.5) { alb = vec3f(0.6, 0.6, 0.58); }

  // fur shaders carry their own coat occlusion; screen-space AO on strand depth is noisy, so apply less of it
  let aoS = mix(1.0, pow(ao, A[2].w), A[0].y * select(select(1.0, 0.4, isFur), 0.25, matClass > 0.55 && matClass < 0.65));
  // merged or thin fibers carry their own baked visibility
  var aoC = multiBounce(aoS, alb);
  // keep multi-bounce from erasing contact shadows entirely on bright snow
  aoC = mix(vec3f(aoS), aoC, 0.75);
  // directional sky: bent normal vs geometric normal
  let skyN = skyIrradiance(nw);
  let skyB = skyIrradiance(bnW);
  let dirW = clamp(skyB / max(skyN, vec3f(1e-4)), vec3f(0.6), vec3f(1.4));
  aoC *= mix(vec3f(1.0), dirW, 0.5 * step(0.001, 1.0 - aoS));

  // ---- large-scale sky visibility and local snow bounce ----
  let env = textureSampleLevel(envTex, linearSmp, envUV(wp.xz), 0.0);
  let hag = max(wp.y - env.r, 0.0);
  let guv = glUV(wp.xz, A[3].xy);
  var gl = vec4f(A[3].z, 1.0 - env.b, 0.0, 1.0);
  if (all(guv > vec2f(0.0)) && all(guv < vec2f(1.0))) {
    let e = smoothstep(0.0, 0.08, min(min(guv.x, guv.y), min(1.0 - guv.x, 1.0 - guv.y)));
    gl = mix(gl, textureSampleLevel(glTex, linearSmp, guv, 0.0), e);
  }
  let skyVis = mix(1.0, 1.0 - env.b, A[2].x * exp(-hag / 14.0));
  let wS = clamp(0.5 + 0.5 * nw.y, 0.0, 1.0);       // share of the hemisphere above the horizon
  let shUp = skyIrradiance(vec3f(0.0, 1.0, 0.0));
  let shDn = skyIrradiance(vec3f(0.0, -1.0, 0.0));  // average snow radiance assumed by the sky SH
  let snowAlb = vec3f(0.86, 0.89, 0.93);
  let sunHoriz = frame.sunColor.rgb * max(frame.sunDir.y, 0.0) / PI;
  let bounceL = snowAlb * (sunHoriz * gl.r + shUp * gl.g);
  let bounceAvg = shDn;
  let near = exp(-hag / 6.0);                        // bounce is gathered from nearby snow
  let bl = mix(bounceAvg, bounceL, near * A[2].z);
  let localAmb = wS * shUp * skyVis + (1.0 - wS) * bl * mix(1.0, skyVis, 0.3);
  let avgAmb = wS * shUp + (1.0 - wS) * bounceAvg;
  var largeScale = clamp(localAmb / max(avgAmb, vec3f(1e-4)), vec3f(0.2), vec3f(2.5));
  // fur already models coat occlusion and its own snow bounce
  if (isFur) { largeScale = mix(vec3f(1.0), largeScale, FC[3].x); }
  aoC *= largeScale;

  // ---- fox body occlusion and contact darkening ----
  let onFox = isFur || matClass < 0.5;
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
    let cool = vec3f(0.76, 0.98, 1.36);
    let occ = mix(vec3f(vis), vis * cool, clamp((1.0 - vis) * 1.7, 0.0, 1.0));
    aoC = mix(gtaoC, occ, nearFox) * largeScale;
  }
  if (isFur) {
    // The upper flank sees the dimmer sky; the lower flank, belly and chin see lit snow.
    let up = clamp(nw.y, -1.0, 1.0);
    let g = mix(1.0 + 0.35 * FC[2].x, 1.0 - 0.45 * FC[2].x, smoothstep(-0.5, 0.7, up));
    aoC *= g;
    // The side of the body turned away from the sun faces the dim, blue half of the sky and the snow
    // lying in the fox's own shadow.
    let lh = normalize(vec3f(frame.sunDir.x, 0.0, frame.sunDir.z) + vec3f(1e-5, 0.0, 0.0));
    let away = 1.0 - smoothstep(-0.9, 0.0, dot(nw, lh));
    let skyHue = shUp / max(dot(shUp, lw), 1e-4);
    let hue = mix(vec3f(1.0), skyHue, clamp(FC[3].z * away, 0.0, 1.5));
    aoC *= mix(1.0, FC[3].y, away) * hue;
    // legs sink into the snow
    aoC *= mix(1.0, mix(0.8, 1.0, smoothstep(-0.01, 0.07, wp.y - env.r)), fo.y * min(FC[1].z, 1.0));
  }

  let k = mix(vec3f(1.0), aoC, frac);
  if (frame.params.z == 1.0) { return vec4f(aoC * 0.8, 1.0); }
  if (frame.params.z == 6.0) { return vec4f(vec3f(ao) * 0.8, 1.0); }
  if (frame.params.z == 8.0) { return vec4f(gl.r, gl.g, skyVis, 1.0) * 0.8; }
  if (frame.params.z == 2.0) { return vec4f(vec3f(frac) * 0.8, 1.0); }
  if (frame.params.z == 5.0) { return vec4f(bnW * 0.5 + 0.5, 1.0); }
  var kk = k; if (!onFox && frame.lk[0].x > 0.0) { kk *= mix(1.0, standShade(wp), mix(frame.lk[2].y, 1.0, frac) * select(1.0, 1.0 - frame.lk[3].w, isSnow)); }
  if (!onFox && !isSnow && frame.lk[5].y > 0.0) { kk *= 1.0 - frame.lk[5].y * (1.0 - smoothstep(0.0, frame.lk[5].z, wp.y - env.r)) * mix(select(0.6, frame.fm[11].z, frame.fm[0].w > 0.0), 1.0, frac); }
  // soft occlusion on the snow under brush and around trunk feet, and a calmer foreground
  if (isSnow && ground > 0.0 && frame.params3.z + frame.params3.w > 0.0) {
    let lz = ltZone(wp) * ground * (1.0 - nearFox);
    if (lz > 0.0) {
      let occ = saturate((1.0 - ao) * 2.5);
      kk *= 1.0 - 0.22 * occ * lz * saturate(frame.params3.z);
      let pl = ltPool(wp, 0.5);
      kk *= mix(vec3f(1.0), mix(vec3f(0.90, 0.93, 1.0), vec3f(1.06, 1.04, 1.0), pl), lz * saturate(frame.params3.w));
    }
  }
  // soft cast shadow and paw contact from foxCast(), held to about the depth and colour of nearby tree shade
  if (isSnow && frame.fm[0].w > 0.0 && (fo.y + fo.z) > 0.0) {
    let lost = 1.0 - (1.0 - frame.fm[13].w * fo.y * fo.y) * (1.0 - frame.fm[12].x * fo.z);
    let v = 1.0 - softCap(lost, frame.fm[14].y) * mix(0.6, 1.0, frac);
    kk *= mix(vec3f(v), v * vec3f(0.72, 0.98, 1.5), saturate((1.0 - v) * 2.2) * frame.fm[13].z);
  }
  return vec4f(col.rgb * kk, 1.0);
}`;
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
  const A = new Float32Array(16);
  const glight = createGroundLight(r);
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
      bgs = {};
      valid = false;
    },
    resetHistory() {
      valid = false;
    },
    encode(enc, f, io) {
      if (!env) env = getEnvMap(r, world);
      const histOK = valid && f.historyValid;
      A.set([P.radius, P.strength * (r.settings.aoStrength ?? 1), P.temporal, histOK ? 1 : 0], 0);
      A.set([W, H, 1 / W, 1 / H], 4);
      A.set([P.canopy, r.frameIndex % 1024, P.bounce, P.power], 8);
      glight.encode(enc, f, env);
      A.set([glight.state.origin[0], glight.state.origin[1], 0.5, 0], 12);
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
