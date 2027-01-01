import { COMMON, COC } from './common.js';

const DOF_DEPTH = /* wgsl */ `
fn farMin(m: f32, q: f32) -> f32 { return select(m, min(m, q), q > 0.5); }
// 4x4 coc block starting at p0 (top-left), from 4 gathers. Row-major.
fn cocBlock(t: texture_depth_2d, s: sampler, p0: vec2i) -> array<f32, 16> {
  let inv = 1.0 / vec2f(textureDimensions(t));
  var b: array<f32, 16>;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1) * 2;
    // gather at the shared corner of a 2x2: x=(0,1) y=(1,1) z=(1,0) w=(0,0)
    let g = textureGather(t, s, vec2f(p0 + o + 1) * inv);
    let i = o.y * 4 + o.x;
    b[i] = cocD(g.w); b[i + 1] = cocD(g.z); b[i + 4] = cocD(g.x); b[i + 5] = cocD(g.y);
  }
  return b;
}
fn cocFill(b: ptr<function, array<f32, 16>>, x: i32, y: i32) -> f32 {
  let c = (*b)[y * 4 + x];
  if (c <= 0.5) { return c; }
  var m = c;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) { m = farMin(m, (*b)[(y + j) * 4 + x + i]); } }
  return m;
}
`;
const DOF_COMMON =
  COMMON +
  COC +
  DOF_DEPTH +
  /* wgsl */ `
@group(1) @binding(7) var<uniform> U: PostU;
`;

export const DOF_PRE_WGSL =
  DOF_COMMON +
  /* wgsl */ `
@group(1) @binding(0) var colTex: texture_2d<f32>;
@group(1) @binding(1) var depthTex: texture_depth_2d;
@group(1) @binding(2) var gatherSmp: sampler;
struct POut { @location(0) far: vec4f, @location(1) near: vec4f, @location(2) nc: vec4f };
@fragment fn fsMain(i: FSOut) -> POut {
  let p = vec2i(i.pos.xy) * 2;
  let dim = vec2i(textureDimensions(colTex));
  var fc = vec3f(0.0); var fw = 0.0; var fcoc = 0.0;
  var nc = vec3f(0.0); var nw = 0.0; var ncoc = 0.0; var nmax = 0.0;
  var cb = cocBlock(depthTex, gatherSmp, p - 1);
  var nblk = 0.0;
  for (var k = 0; k < 16; k++) { nblk = max(nblk, -cb[k] * 0.5); }
  for (var k = 0; k < 4; k++) {
    let q = min(p + vec2i(k & 1, k >> 1), dim - 1);
    let c4 = textureLoad(colTex, q, 0);
    var c = sanitize(c4.rgb);
    let coc = cocFill(&cb, 1 + (k & 1), 1 + (k >> 1)) * 0.5;
    let l = luma(c) * U.a.x;
    c *= 1.0 / (1.0 + max(l - 32.0, 0.0) * 0.015);
    // temporally resolved near coverage, so a jittered depth edge does not shimmer
    let nearW = sat1(c4.a - 1.0);
    // keep subject color out of the background layer
    let open = 1.0 - sat1(c4.a * 1.6);
    let fk = (1.0 - nearW) * (0.15 + max(coc, 0.0)) * (0.002 + open * open);
    fc += c * fk; fw += fk; fcoc += max(coc, 0.0) * fk;
    nc += c * nearW; nw += nearW; ncoc += nblk * nearW;
    nmax = max(nmax, max(-coc, 0.0) * step(0.5, nearW));
  }
  var o: POut;
  o.far = select(vec4f(0.0), vec4f(fc / max(fw, 1e-6), max(fcoc / max(fw, 1e-6), 0.01)), fw > 1e-5);
  o.near = vec4f(nc, nw) * 0.25;
  o.nc = vec4f(ncoc * 0.25, nmax, 0.0, 0.0);
  return o;
}`;

export const DOF_MIP_WGSL =
  DOF_COMMON +
  /* wgsl */ `
@group(1) @binding(0) var farTex: texture_2d<f32>;
@group(1) @binding(1) var nearTex: texture_2d<f32>;
@group(1) @binding(2) var ncTex: texture_2d<f32>;
struct MOut { @location(0) far: vec4f, @location(1) near: vec4f, @location(2) nc: vec4f };
@fragment fn fsMain(i: FSOut) -> MOut {
  let p = vec2i(i.pos.xy) * 2;
  let dim = vec2i(textureDimensions(farTex));
  var f = vec4f(0.0); var fw = 0.0; var n = vec4f(0.0); var c = vec2f(0.0);
  for (var k = 0; k < 4; k++) {
    let q = min(p + vec2i(k & 1, k >> 1), dim - 1);
    let ff = textureLoad(farTex, q, 0);
    let w = (ff.a + 0.15) * step(1e-3, ff.a);
    f += ff * w; fw += w;
    n += textureLoad(nearTex, q, 0);
    let cc = textureLoad(ncTex, q, 0).xy;
    c.x += cc.x; c.y = max(c.y, cc.y);
  }
  var o: MOut;
  o.far = select(vec4f(0.0), f / max(fw, 1e-8), fw > 1e-7);
  o.near = n * 0.25;
  o.nc = vec4f(c.x * 0.25, c.y, 0.0, 0.0);
  return o;
}`;

export const DOF_TILE = 8;
export const DOF_TILE_WGSL =
  DOF_COMMON +
  /* wgsl */ `
@group(1) @binding(0) var ncTex: texture_2d<f32>;  // mip 2 (4x4 half-res px per texel)
fn tileMax(t: vec2i, dim: vec2i) -> f32 {
  var m = 0.0;
  for (var k = 0; k < 4; k++) {
    m = max(m, textureLoad(ncTex, clamp(t * 2 + vec2i(k & 1, k >> 1), vec2i(0), dim - 1), 0).y);
  }
  return m;
}
@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy);
  let dim = vec2i(textureDimensions(ncTex));
  var nmax = tileMax(p, dim);
  let R = min(i32(ceil(U.b.z * 0.5 / ${DOF_TILE}.0)), 3);
  for (var y = -R; y <= R; y++) { for (var x = -R; x <= R; x++) {
    if (x == 0 && y == 0) { continue; }
    let d = length(max(abs(vec2f(f32(x), f32(y))) - 1.0, vec2f(0.0))) * ${DOF_TILE}.0;
    let t = tileMax(p + vec2i(x, y), dim);
    if (t > d) { nmax = max(nmax, t); }
  } }
  return vec4f(nmax, 0.0, 0.0, 0.0);
}`;

const RINGS = [
  [6, 0.36],
  [10, 0.68],
  [14, 0.97],
];
const TAPS = [];
RINGS.forEach(([n, r], ri) => {
  for (let k = 0; k < n; k++) TAPS.push([((k + 0.5 * (ri & 1)) / n) * Math.PI * 2, r, ri]);
});

export const BLADES = 9;
const ap = (a) => {
  const seg = (Math.PI * 2) / BLADES;
  const x = ((((a + 0.3) % seg) + seg) % seg) - seg / 2;
  return (Math.cos(seg / 2) / Math.cos(x)) * 0.65 + 0.35;
};
const tapSrc = TAPS.map(
  ([a, r, ri]) =>
    `vec4f(${(Math.cos(a) * ap(a)).toFixed(5)}, ${(Math.sin(a) * ap(a)).toFixed(5)}, ${r.toFixed(3)}, ${ri}.0)`,
).join(',\n  ');

const ringW = RINGS.map(([n, r], i) => {
  const r0 = i ? RINGS[i - 1][1] : 0.18;
  const r1 = i < RINGS.length - 1 ? (r + RINGS[i + 1][1]) / 2 : 1.08;
  const rm = i ? (RINGS[i - 1][1] + r) / 2 : 0.18;
  return ((r1 * r1 - rm * rm) / n).toFixed(5);
});

export const DOF_GATHER_WGSL =
  DOF_COMMON +
  /* wgsl */ `
@group(1) @binding(0) var farTex: texture_2d<f32>;
@group(1) @binding(1) var nearTex: texture_2d<f32>;
@group(1) @binding(2) var ncTex: texture_2d<f32>;
@group(1) @binding(3) var tileTex: texture_2d<f32>;
struct GOut2 { @location(0) far: vec4f, @location(1) near: vec4f };

const NT: i32 = ${TAPS.length};
const TAPS = array<vec4f, ${TAPS.length}>(
  ${tapSrc});
const RINGW = array<f32, 3>(${ringW.join(', ')});

@fragment fn fsMain(i: FSOut) -> GOut2 {
  let p = vec2i(i.pos.xy);
  let uv = i.uv;
  var f0 = textureLoad(farTex, p, 0);
  if (f0.a < 0.4) {
    // fill the background layer a few pixels in behind the subject edge
    let d1 = vec2i(textureDimensions(farTex, 1)) - 1;
    let d2 = vec2i(textureDimensions(farTex, 2)) - 1;
    let b1 = (p - 1) >> vec2u(1u); let b2 = (p - 2) >> vec2u(2u);
    var best = vec4f(0.0);
    for (var k = 0; k < 4; k++) {
      let o2 = vec2i(k & 1, k >> 1);
      let s1 = textureLoad(farTex, clamp(b1 + o2, vec2i(0), d1), 1);
      if (s1.a > best.a) { best = s1; }
      let s2 = textureLoad(farTex, clamp(b2 + o2, vec2i(0), d2), 2);
      if (s2.a > best.a * 1.5) { best = s2; }
    }
    if (best.a > 1.5) { f0 = best; }
  }
  var o: GOut2;
  o.far = f0;
  o.near = vec4f(0.0);
  let aspect = vec2f(frame.resolution.x / frame.resolution.y, 1.0);
  let catOff = (uv - 0.5) * aspect * U.h.w;
  let pxToUv = U.i.zw;
  let rot = ign(vec2f(p)) * 0.6283185;
  let cs = cos(rot); let sn = sin(rot);
  let rm = mat2x2f(cs, sn, -sn, cs);

  // ===== far field =====
  let fc = f0.a;
  if (fc > 0.5) {
    let R = fc;
    // tap spacing ~ 0.36 R; read the mip that covers it
    let lod = clamp(log2(max(R * 0.42, 1.0)), 0.0, 2.0);
    let soft = max(R * 0.3, 0.75);
    var acc = f0.rgb * 0.04;
    var wsum = 0.04;
    let nT = NT;
    for (var k = 0; k < nT; k++) {
      let tp = TAPS[k];
      let kk = (rm * tp.xy) * tp.z;
      let cw = 1.0 - smoothstep(0.92, 1.08, length(kk + catOff));
      let s = textureSampleLevel(farTex, linearSmp, uv + kk * R * pxToUv, lod);
      let dist = tp.z * R;
      // scatter-as-gather: tap counts if its own disk reaches this pixel; sharper taps in front are rejected
      let reach = sat1((s.a - dist) / soft + 1.0);
      let rim = 1.0 + 0.2 * tp.w * 0.5;
      let w = reach * cw * rim * RINGW[i32(tp.w)] * step(1e-3, s.a);
      acc += s.rgb * w; wsum += w;
    }
    o.far = vec4f(acc / wsum, fc);
  }

  // ===== near field =====
  let nR = textureLoad(tileTex, min(p / ${DOF_TILE}, vec2i(textureDimensions(tileTex)) - 1), 0).x;
  if (nR > 0.75) {
    let n0 = textureLoad(nearTex, p, 0);
    let R = nR;
    let lod = clamp(log2(max(R * 0.42, 1.0)), 0.0, 2.0);
    let soft = max(R * 0.3, 0.75);
    var acc = n0.rgb * 0.04;
    var wsum = n0.a * 0.04;
    var tot = 0.04;
    for (var k = 0; k < NT; k++) {
      let tp = TAPS[k];
      let kk = (rm * tp.xy) * tp.z;
      let suv = uv + kk * R * pxToUv;
      let s = textureSampleLevel(nearTex, linearSmp, suv, lod);
      // CoC from the coarsest mip and a wide falloff keep jittered depth from shimmering on crests
      let sc = textureSampleLevel(ncTex, linearSmp, suv, 2.0).x / max(textureSampleLevel(nearTex, linearSmp, suv, 2.0).a, 1e-4);
      let reach = sat1((sc - tp.z * R) / (soft * 2.0) + 0.85);
      let area = clamp((R * R) / max(sc * sc, 0.5), 1.0, 6.0);
      let kw = RINGW[i32(tp.w)];
      let w = reach * area * kw;
      acc += s.rgb * w; wsum += s.a * w;
      tot += kw;
    }
    o.near = vec4f(acc / max(wsum, 1e-5), sat1(wsum / tot * 1.15));
  }
  return o;
}`;

export const DOF_POST_WGSL =
  DOF_COMMON +
  /* wgsl */ `
@group(1) @binding(0) var farTex: texture_2d<f32>;
@group(1) @binding(1) var nearTex: texture_2d<f32>;
struct GOut3 { @location(0) far: vec4f, @location(1) near: vec4f };
@fragment fn fsMain(i: FSOut) -> GOut3 {
  let ts = U.i.zw;
  let c = textureSampleLevel(farTex, linearSmp, i.uv, 0.0);
  var fa = vec3f(0.0); var fw = 0.0; var na = vec4f(0.0);
  for (var k = 0; k < 4; k++) {
    let o = (vec2f(f32(k & 1), f32(k >> 1)) - 0.5) * ts;
    let f = textureSampleLevel(farTex, linearSmp, i.uv + o, 0.0);
    let w = step(1e-3, f.a) / (1.0 + abs(f.a - c.a) * 0.75);
    fa += f.rgb * w; fw += w;
    let n = textureSampleLevel(nearTex, linearSmp, i.uv + o, 0.0);
    na += vec4f(n.rgb * n.a, n.a) * 0.25;
  }
  var o: GOut3;
  o.far = vec4f(select(c.rgb, fa / max(fw, 1e-5), fw > 1e-4 && c.a > 1e-3), c.a);
  o.near = vec4f(na.rgb / max(na.a, 1e-4), na.a);
  return o;
}`;

export const DOF_COV_WGSL =
  DOF_COMMON +
  /* wgsl */ `
@group(1) @binding(0) var colTex: texture_2d<f32>;
@group(1) @binding(1) var depthTex: texture_depth_2d;
@group(1) @binding(2) var gatherSmp: sampler;
@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy);
  let inv = 1.0 / vec2f(textureDimensions(depthTex));
  let f = vec2f(p);
  let g0 = layD4(textureGather(depthTex, gatherSmp, f * inv));
  let g1 = layD4(textureGather(depthTex, gatherSmp, (f + vec2f(1.0, 0.0)) * inv));
  let g2 = layD4(textureGather(depthTex, gatherSmp, (f + vec2f(0.0, 1.0)) * inv));
  let g3 = layD4(textureGather(depthTex, gatherSmp, (f + 1.0) * inv));
  let cov = (dot(g0, vec4f(2.0, 4.0, 2.0, 1.0)) + g1.z + 2.0 * g1.y + g2.x + 2.0 * g2.y + g3.y) / 16.0;
  return vec4f(sanitize(textureLoad(colTex, p, 0).rgb), cov);
}`;

export const DOF_COMPOSITE_WGSL =
  COC +
  /* wgsl */ `
fn dofComposite(p: vec2i, uv: vec2f, c0: vec3f, cov: f32, ncov: f32) -> vec4f {
  if (U.g.w < 0.5) { return vec4f(c0, 0.0); }
  let near = textureSampleLevel(dofNear, linearSmp, uv, 0.0);
  var col = c0;
  var blur = 0.0;
  if (cov < 0.998) {
    let hp = uv * U.i.xy - 0.5;
    let hb = vec2i(floor(hp));
    let hf = fract(hp);
    let hdim = vec2i(textureDimensions(dofFar)) - 1;
    let coc = cocD(textureLoad(dofDepth, p, 0)) * 0.5;
    var fa = vec4f(0.0); var fw = 0.0;
    for (var k = 0; k < 4; k++) {
      let o = vec2i(k & 1, k >> 1);
      let q = clamp(hb + o, vec2i(0), hdim);
      let bw = select(1.0 - hf.x, hf.x, o.x == 1) * select(1.0 - hf.y, hf.y, o.y == 1) + 1e-3;
      let f = textureLoad(dofFar, q, 0);
      // on open background prefer matching CoC; on subject edges take whatever background is there
      let match1 = 1.0 / (0.15 + abs(f.a - coc));
      let w = bw * mix(match1, 1.0, sat1(cov * 8.0 + step(coc, 0.4))) * smoothstep(0.2, 0.45, f.a);
      fa += f * w; fw += w;
    }
    if (fw > 1e-4) {
      let fb = fa / fw;
      let open = 1.0 - cov;
      col = mix(fb.rgb, c0, cov);
      if (cov > 0.002 && U.l.y > 0.0) {
        // swap the sharp background share for the blurred one: C + (1 - a) (Bblur - Bsharp)
        let fs = textureSampleLevel(dofFarS, linearSmp, uv, 0.0);
        let ok = smoothstep(0.6, 1.2, fs.a) * smoothstep(1.5, 3.0, fb.a);
        let un = max(c0 + open * (fb.rgb - fs.rgb), vec3f(0.0));
        let lay = mix(fb.rgb, un, smoothstep(0.0, 0.25, cov));
        col = mix(col, lay, ok * U.l.y);
      }
      blur = open * fb.a * 2.0;
    }
  }
  // Inside the near field the blurred layer fully replaces the sharp image.
  var a = near.a;
  if (a > 0.0) { a = max(a, ncov * sat1(a * 1.5)); }
  col = mix(col, near.rgb, a);
  return vec4f(col, max(blur, a * 8.0));
}
`;
