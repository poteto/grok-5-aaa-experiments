import { COMMON, COC } from './common.js';

export const MB_TILE = 16;

const MB_COMMON =
  COMMON +
  COC +
  /* wgsl */ `
// half-extent of the blur streak in pixels for a velocity in uv/frame
fn blurVec(v: vec2f) -> vec2f {
  var b = v * frame.resolution.xy * U.d.x * 0.5;
  let l = length(b);
  if (l > U.d.y) { b *= U.d.y / l; }
  return b;
}
`;

export const MB_TILE_WGSL =
  MB_COMMON +
  /* wgsl */ `
@group(1) @binding(0) var velTex: texture_2d<f32>;
@group(1) @binding(1) var<uniform> U: PostU;
@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {
  let t = vec2i(i.pos.xy) * ${MB_TILE};
  let dim = vec2i(textureDimensions(velTex)) - 1;
  var best = vec2f(0.0); var bl = 0.0;
  for (var y = 0; y < ${MB_TILE}; y += 2) {
    for (var x = 0; x < ${MB_TILE}; x += 2) {
      let q = min(t + vec2i(x + ((y >> 1) & 1), y), dim);
      let v = textureLoad(velTex, q, 0).xy;
      let l = dot(v, v);
      if (l > bl) { bl = l; best = v; }
    }
  }
  return vec4f(blurVec(best), 0.0, 0.0);
}`;

export const MB_NEIGH_WGSL =
  MB_COMMON +
  /* wgsl */ `
@group(1) @binding(0) var tileTex: texture_2d<f32>;
@group(1) @binding(1) var<uniform> U: PostU;
@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy);
  let dim = vec2i(textureDimensions(tileTex));
  var best = vec2f(0.0); var bl = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let v = textureLoad(tileTex, clamp(p + vec2i(x, y), vec2i(0), dim - 1), 0).xy;
    // diagonal neighbors only count if their streak points toward us
    let l = dot(v, v);
    if (l > bl) {
      if (x != 0 && y != 0 && abs(dot(normalize(v + 1e-6), normalize(vec2f(f32(x), f32(y))))) < 0.5) { continue; }
      bl = l; best = v;
    }
  } }
  return vec4f(best, 0.0, 0.0);
}`;

export const MB_GATHER_WGSL =
  MB_COMMON +
  /* wgsl */ `
@group(1) @binding(0) var colTex: texture_2d<f32>;
@group(1) @binding(1) var velTex: texture_2d<f32>;
@group(1) @binding(2) var depthTex: texture_depth_2d;
@group(1) @binding(3) var neighTex: texture_2d<f32>;
@group(1) @binding(4) var<uniform> U: PostU;

fn cone(d: f32, l: f32) -> f32 { return clamp(1.0 - d / max(l, 1e-3), 0.0, 1.0); }
fn cyl(d: f32, l: f32) -> f32 { return 1.0 - smoothstep(0.95 * l, 1.05 * l, d); }
fn softDepth(za: f32, zb: f32) -> f32 { return clamp(1.0 - (za - zb) / (0.02 * min(za, zb) + 0.03), 0.0, 1.0); }
fn zAt(p: vec2i) -> f32 { let d = textureLoad(depthTex, p, 0); return select(linearDepth(d), 1e5, d <= 0.0); }

fn depthCmp(za: f32, zb: f32) -> vec2f {
  // x: a in front of b, y: b in front of a (soft)
  let e = 0.01 * min(za, zb) + 0.02;
  return clamp(vec2f(0.5) + vec2f(zb - za, za - zb) / e, vec2f(0.0), vec2f(1.0));
}
fn spreadCmp(offLen: f32, spread: vec2f) -> vec2f {
  return clamp(spread - vec2f(offLen) + 1.0, vec2f(0.0), vec2f(1.0));
}
fn sampleW(za: f32, zb: f32, offLen: f32, sa: f32, sb: f32) -> f32 {
  let dc = depthCmp(za, zb);
  let sc = spreadCmp(offLen, vec2f(sa, sb));
  return dot(dc, sc);
}

@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy);
  let dim = vec2i(textureDimensions(colTex));
  let size = vec2f(dim);
  let c0 = textureLoad(colTex, p, 0);
  let vn = textureLoad(neighTex, min(p / ${MB_TILE}, vec2i(textureDimensions(neighTex)) - 1), 0).xy;
  let ln = length(vn);
  if (ln < 0.5 || U.h.x < 0.5) { return c0; }

  var vc = blurVec(textureLoad(velTex, p, 0).xy);
  var zc = zAt(p);
  let cc = c0.a;
  // Resolved coverage says this pixel holds subject, but its single depth sample missed: take the
  // subject's velocity and depth from a neighbor so the blur does not speckle along fur edges.
  if (cc > 0.25 && covD(textureLoad(depthTex, p, 0)) < 0.5) {
    var bd = 0.0; var bp = p;
    for (var k = 0; k < 8; k++) {
      let o = vec2i(i32(k & 1) * 2 - 1, i32((k >> 1) & 1) * 2 - 1) * (1 + (k >> 2) * 2);
      let q = clamp(p + o, vec2i(0), dim - 1);
      let d = textureLoad(depthTex, q, 0);
      if (d > bd) { bd = d; bp = q; }
    }
    if (covD(bd) >= 0.5) { vc = blurVec(textureLoad(velTex, bp, 0).xy); zc = linearDepth(bd); }
  }
  let lc = length(vc);
  // low-discrepancy jitter, kept narrow so thin legs do not break into grain
  let j = 0.5 + (fract(ign(vec2f(p)) + U.c.w * 0.618034) - 0.5) * 0.6;
  let S = i32(clamp(ceil(ln * 0.6), 3.0, 8.0));   // pairs
  // one direction per pixel: its own when it moves fast itself, else the neighborhood's
  let dir = select(vn, vc, lc > 2.0 && lc > 0.5 * ln);
  let ld = length(dir);
  var acc = vec4f(0.0);
  var accA = 0.0;
  for (var s = 0; s < S; s++) {
    let t = (f32(s) + j) / f32(S);
    let offLen = ld * t;
    var pc: array<vec4f, 2>; var pw: array<f32, 2>; var pz: array<f32, 2>; var pl: array<f32, 2>;
    for (var side = 0; side < 2; side++) {
      let sg = select(-1.0, 1.0, side == 0);
      let sp = vec2f(p) + 0.5 + dir * t * sg;
      let q = clamp(vec2i(floor(sp)), vec2i(0), dim - 1);
      let cs4 = textureSampleLevel(colTex, linearSmp, sp / size, 0.0);
      var ls = length(blurVec(textureLoad(velTex, q, 0).xy));
      let ds = textureLoad(depthTex, q, 0);
      var zs = select(linearDepth(ds), 1e5, ds <= 0.0);
      // same repair for taps, and the reverse case (a stray subject sample under little coverage)
      let tc = covD(ds);
      if (cs4.a > 0.5 && tc < 0.5) { zs = U.b.x; ls = select(ln * 0.75, lc, cc > 0.5); }
      if (cs4.a < 0.5 && tc >= 0.5) { zs = max(zs, U.b.x * 2.0); ls = select(lc, 0.0, cc > 0.5); }
      pc[side] = cs4; pw[side] = sampleW(zs, zc, offLen, ls, lc); pz[side] = zs; pl[side] = ls;
    }
    // mirror the pair when one side is occluded or slower, so the blur stays symmetric and solid
    let b0 = pz[0] > pz[1] && pl[1] > pl[0];
    let b1 = pz[1] > pz[0] && pl[0] > pl[1];
    let w0 = select(pw[0], pw[1], b0); let w1 = select(pw[1], pw[0], b1);
    acc += vec4f(pc[0].rgb * w0 + pc[1].rgb * w1, w0 + w1);
    accA += pc[0].a * w0 + pc[1].a * w1;
  }
  acc /= f32(S * 2);
  accA /= f32(S * 2);
  // pixels whose own blur is short keep their center; coverage from neighbors fills in
  let centerW = clamp(1.0 - acc.w, 0.0, 1.0);
  let res = acc.rgb + c0.rgb * centerW;
  let wsum = acc.w + centerW;
  return vec4f(res / max(wsum, 1e-4), (accA + c0.a * centerW) / max(wsum, 1e-4));
}`;
