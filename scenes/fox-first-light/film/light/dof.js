import { COMMON, COC } from '../../modules/post/common.js';
const sub = (s, a, b) => {
  if (!s.includes(a)) throw new Error('light: missing ' + a.slice(0, 80));
  return s.split(a).join(b);
};
const XU = /* wgsl */ `
struct LensU {
  a: vec4f,  // x 1 for the lighter gather, y far taps, z near taps
  b: vec4f,  // x share of the shaped falloff, y focus, z metres behind focus where it reaches 63%, w its exponent
  c: vec4f,  // xy output size, zw 1/size
  d: vec4f,  // x bokeh rim, y layering, z highlight glow, w onset
  e: vec4f,  // x subject presence, y rim ease, z focus hold px, w debug
  f: vec4f,  // x background exposure, y background chroma, z subject chroma, w shadow open on subject
  g: vec4f,  // x subject sharpening gain, y share of the tone changes kept off the subject, z mip bias, w share of defocused depth weights
  h: vec4f,  // x blur gain near focus relative to the far gain, yz ramp (in CoC share u), w
};
@group(1) @binding(11) var<uniform> X: LensU;
fn lin(p: vec2i, dim: vec2u) -> vec2i { return clamp(vec2i((vec2f(p) + 0.5) * X.c.zw * vec2f(dim)), vec2i(0), vec2i(dim) - 1); }
// raw thin-lens CoC, full-res px
fn lraw(d: f32) -> f32 { return U.b.y - d * U.l.x; }
fn lhold(m: f32) -> f32 { let h = X.e.z; return mix(max(m - h * smoothstep(0.0, h * 2.0 + 1e-3, m), 0.0), m, smoothstep(h * 2.0, h * 8.0 + 1e-3, m)); }
// Far blur radius: the thin-lens circle of confusion, eased under a limit.
fn lfar(c: f32) -> f32 {
  var s = lhold(c);
  // in the closer shots focus falls off gradually over the metres behind the subject
  if (X.b.x > 0.0) {
    let m = max(X.b.y * c / max(U.b.y - c, U.b.y * 1e-3) - 1.0, 0.0);
    s = mix(s, U.b.y * (1.0 - exp(-pow(m / X.b.z, X.b.w))), X.b.x);
  }
  let r = s / U.b.z; let r2 = r * r;
  return s * inverseSqrt(sqrt(1.0 + r2 * r2));
}
fn lshape(c: f32) -> f32 { if (c < 0.0) { return -min(-nearCap(-lhold(-c)), U.b.z); } return lfar(c); }
`;

export const LCOC = sub(
  sub(
    COC,
    'fn nearD(d: f32) -> f32 { return smoothstep(0.7, 2.5, -cocD(d)); }',
    'fn nearD(d: f32) -> f32 { let t = sat1(d * U.e.w + U.h.z); return t * t * (3.0 - 2.0 * t); }',
  ),
  'fn nearD4(d: vec4f) -> vec4f { return smoothstep(vec4f(0.7), vec4f(2.5), -cocD4(d)); }',
  'fn nearD4(d: vec4f) -> vec4f { let t = clamp(d * U.e.w + U.h.z, vec4f(0.0), vec4f(1.0)); return t * t * (3.0 - 2.0 * t); }',
);

const LC = COMMON + LCOC + XU + '@group(1) @binding(7) var<uniform> U: PostU;\n';

const DC =
  LC +
  /* wgsl */ `
// far alpha holds the raw CoC in half-res px; blur radius is its shaped, limited form
fn lrad(a: f32) -> f32 { if (X.b.x > 0.0) { return a; } return lfar(a * 2.0) * 0.5; }
`;

export const PRE_WGSL =
  DC +
  /* wgsl */ `
@group(1) @binding(0) var colTex: texture_2d<f32>;
@group(1) @binding(1) var depthTex: texture_depth_2d;
struct POut { @location(0) far: vec4f, @location(1) near: vec4f, @location(2) nc: vec4f };
@fragment fn fsMain(i: FSOut) -> POut {
  let p = vec2i(i.pos.xy) * 2;
  let dim = vec2i(textureDimensions(colTex));
  let dd = textureDimensions(depthTex);
  var fc = vec3f(0.0); var fw = 0.0; var fcoc = 0.0;
  var nc = vec3f(0.0); var nw = 0.0; var ncoc = 0.0; var nmax = 0.0;
  for (var k = 0; k < 4; k++) {
    let q = min(p + vec2i(k & 1, k >> 1), dim - 1);
    let c4 = textureLoad(colTex, q, 0);
    var c = sanitize(c4.rgb);
    c *= 1.0 / (1.0 + max(luma(c) * U.a.x - 32.0, 0.0) * 0.015);
    let raw = lraw(textureLoad(depthTex, lin(q, dd), 0));
    let nearW = sat1(c4.a - 1.0);
    let open = 1.0 - sat1(c4.a * 1.6);
    let r = select(max(raw, 0.0), lfar(max(raw, 0.0)), X.b.x > 0.0) * 0.5;
    let fk = (1.0 - nearW) * (0.15 + r) * (0.002 + open * open);
    fc += c * fk; fw += fk; fcoc += r * fk;
    if (nearW > 0.0) {
      let n = max(-lshape(raw), 0.0) * 0.5;
      nc += c * nearW; nw += nearW; ncoc += n * nearW;
      nmax = max(nmax, n * step(0.5, nearW));
    }
  }
  var o: POut;
  o.far = select(vec4f(0.0), vec4f(fc / max(fw, 1e-6), max(fcoc / max(fw, 1e-6), 0.01)), fw > 1e-5);
  o.near = vec4f(nc, nw) * 0.25;
  o.nc = vec4f(ncoc * 0.25, nmax, 0.0, 0.0);
  return o;
}`;

export const MIP_WGSL =
  DC +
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
  // the coarsest level stores the resolved radius, so the gather reads it with one fetch
  o.nc = vec4f(select(c.x * 0.25, c.x / max(n.a, 4e-4), f32(dim.x) < U.i.x * 0.75), c.y, 0.0, 0.0);
  return o;
}`;

export const TILE = 8;
export const TILE_WGSL =
  DC +
  /* wgsl */ `
@group(1) @binding(0) var ncTex: texture_2d<f32>;   // mip 2
@group(1) @binding(1) var farTex: texture_2d<f32>;  // mip 2
@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy) * 2;
  let dim = vec2i(textureDimensions(ncTex)) - 1;
  var nm = 0.0; var lo = 1e3; var hi = 0.0;
  for (var k = 0; k < 4; k++) {
    let q = min(p + vec2i(k & 1, k >> 1), dim);
    nm = max(nm, textureLoad(ncTex, q, 0).y);
    let a = textureLoad(farTex, q, 0).a;
    if (a > 0.6) { lo = min(lo, a); hi = max(hi, a); }
  }
  return vec4f(nm, lo, hi, 0.0);
}`;
export const TILED_WGSL =
  DC +
  /* wgsl */ `
@group(1) @binding(0) var tileTex: texture_2d<f32>;
@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy);
  let dim = vec2i(textureDimensions(tileTex)) - 1;
  var c = textureLoad(tileTex, p, 0);
  let R = min(i32(ceil(min(U.b.z, select(U.b.z, U.j.w * 1.5, U.j.w > 0.0)) * 0.5 / ${TILE}.0)), 3);
  let E = max(R, 1);
  for (var y = -E; y <= E; y++) { for (var x = -E; x <= E; x++) {
    let t = textureLoad(tileTex, clamp(p + vec2i(x, y), vec2i(0), dim), 0);
    let k = max(abs(x), abs(y));
    if (k <= R && t.x > f32(k - 1) * ${TILE}.0) { c.x = max(c.x, t.x); }
    if (k <= 1) { c.y = min(c.y, t.y); c.z = max(c.z, t.z); }
  } }
  return vec4f(c.x, select(lrad(c.y), 0.0, c.z == 0.0), lrad(c.z), 0.0);
}`;

export function steadyTAA(src) {
  const E = [
    [
      'let defocus = smoothstep(1.5, 5.0, cocC) * U.g.w;',
      'let bgS = U.g.x * smoothstep(U.b.x * 1.3 + 3.0, U.b.x * 1.8 + 10.0, zC);\n  let defocus = smoothstep(1.5, 5.0, cocC) * U.g.w * (1.0 - 0.7 * U.g.x);',
    ],
    [
      'let disocc = max(smoothstep(0.08, 0.25, rel) * smoothstep(0.75, 3.0, speed), uncovered);',
      'let disocc = max(smoothstep(0.08, 0.25, rel) * smoothstep(0.75, 3.0, speed), uncovered) * (1.0 - bgS * smoothstep(U.b.x * 1.3 + 3.0, U.b.x * 1.8 + 10.0, zHistFar));',
    ],
    [
      'var gamma = mix(1.0, 1.3, still) + select(0.0, 0.3, isFur) * still;',
      'var gamma = mix(1.0, 1.3, max(still, bgS)) + select(0.0, 0.3, isFur) * still;',
    ],
    [
      'o.color = vec4f(sanitize(textureLoad(curTex, px, 0).rgb), layD(dC));',
      'var cv0 = 0.0; for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { cv0 += layD(textureLoad(depthTex, clamp(px + vec2i(x, y), vec2i(0), dim - 1), 0)) * f32((2 - abs(x)) * (2 - abs(y))); } }\n    o.color = vec4f(sanitize(textureSampleLevel(curTex, linearSmp, i.uv, 0.0).rgb), cv0 / 16.0);',
    ],
    [
      'alpha = clamp(alpha + clipDist * 0.06 * (1.0 - defocus), 0.0, 1.0);',
      'alpha = clamp(alpha * (1.0 - 0.3 * bgS) + clipDist * 0.06 * (1.0 - max(defocus, 0.7 * bgS)), 0.0, 1.0);',
    ],
  ];
  for (const [a, b] of E) src = src.replace(a, () => b);
  return src;
}

const kern = (n, ph) =>
  Array.from({ length: n }, (_, k) => {
    const r = Math.sqrt((k + 0.5) / n),
      a = k * 2.39996323 + ph;
    return `vec3f(${(Math.cos(a) * r).toFixed(4)}, ${(Math.sin(a) * r).toFixed(4)}, ${r.toFixed(4)})`;
  }).join(',');

export const GATHER = [
  [16, 10, 1.2],
  [10, 6, 1.4],
];
export const gatherWGSL = () => {
  const [[NT, NN], [LT, LN]] = GATHER,
    sp = (n) => Math.sqrt(Math.PI / n).toFixed(3);
  return (
    DC +
    /* wgsl */ `
@group(1) @binding(0) var farTex: texture_2d<f32>;
@group(1) @binding(1) var nearTex: texture_2d<f32>;
@group(1) @binding(2) var ncTex: texture_2d<f32>;
@group(1) @binding(3) var tileTex: texture_2d<f32>;
@group(1) @binding(4) var gsmp: sampler;
struct GOut2 { @location(0) far: vec4f, @location(1) near: vec4f };
const TAPS = array<vec3f, ${NT + LT}>(${kern(NT, 0)},${kern(LT, 0)});
const NTAPS = array<vec3f, ${NN + LN}>(${kern(NN, 1)},${kern(LN, 1)});

@fragment fn fsMain(i: FSOut) -> GOut2 {
  let p = vec2i(i.pos.xy);
  let uv = i.uv;
  let lite = X.a.x > 0.5; let NT = i32(X.a.y); let NN = i32(X.a.z);
  let o0 = select(0, ${NT}, lite); let o1 = select(0, ${NN}, lite);
  var f0 = textureLoad(farTex, p, 0);
  if (f0.a < 0.4) {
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
    if (best.a > 1.2) { f0 = best; }
  }
  var o: GOut2;
  o.far = f0; o.near = vec4f(0.0);
  let aspect = vec2f(X.c.x * X.c.w, 1.0);
  let catOff = (uv - 0.5) * aspect * U.h.w;
  let pxToUv = U.i.zw;
  let rot = ign(vec2f(p)) * 6.2831853 * (1.0 - U.g.x * 0.6);
  let rm = mat2x2f(cos(rot), sin(rot), -sin(rot), cos(rot));
  let tile = textureLoad(tileTex, min(p / ${TILE}, vec2i(textureDimensions(tileTex)) - 1), 0);

  var fc = lrad(f0.a);
  // gaps between twigs take the radius of the twigs beside them, so brush blurs as one body
  if (X.h.w > 0.0 && f0.a > 0.4) {
    let g0 = textureGather(3, farTex, gsmp, (vec2f(p)) * pxToUv); let g1 = textureGather(3, farTex, gsmp, (vec2f(p) + 1.0) * pxToUv);
    let m = min(select(vec4f(1e4), g0, g0 > vec4f(0.25)), select(vec4f(1e4), g1, g1 > vec4f(0.25)));
    fc = mix(fc, min(fc, lrad(min(min(m.x, m.y), min(m.z, m.w)))), X.h.w);
  }
  if (fc > 0.4) {
    let ts = textureSampleLevel(tileTex, linearSmp, uv, 0.0);
    let lo = select(fc, min(ts.y, fc), ts.y > 0.0); let hi = max(ts.z, fc);
    let range = hi - lo;
    let lay = X.d.y * smoothstep(0.7, 2.2, range) * smoothstep(0.15, 0.4, range / max(hi, 1e-3));
    let split = 0.5 * (lo + hi);
    let band = max(0.3 * range, 0.3);
    let R = max(fc, 0.75);
    let spacing = R * select(${sp(NT)}, ${sp(LT)}, lite);
    let lod = clamp(log2(max(spacing * X.g.z, 1.0)), 0.0, 2.0);
    let soft = max(spacing, 0.7);
    let w0 = 0.5;
    var A = vec4f(f0.rgb, 1.0) * w0; var Az = f0.a * w0;
    var F = vec4f(0.0); var Fz = 0.0; var B = vec4f(0.0); var Bz = 0.0;
    let ex = U.a.x;
    for (var k = 0; k < NT; k++) {
      let tp = TAPS[o0 + k];
      let kk = rm * tp.xy;
      let cw = 1.0 - smoothstep(0.9, 1.1, length(kk + catOff));
      let s = textureSampleLevel(farTex, linearSmp, uv + kk * R * pxToUv, lod);
      let valid = step(1e-3, s.a);
      let sr = lrad(s.a);
      let dist = tp.z * R;
      let reach = sat1((sr - dist) / soft + 0.6) * valid;
      let prof = (1.0 + X.d.x * smoothstep(0.5, 1.0, dist / max(sr, 0.5))) * (1.0 + X.d.z * smoothstep(0.6, 2.0, luma(s.rgb) * ex));
      let w = reach * cw * prof;
      A += vec4f(s.rgb * w, w); Az += s.a * w;
      if (lay > 0.0) {
        let fr = 1.0 - smoothstep(split - band, split + band, sr);
        let rr = max(sr, 0.7);
        let wf = fr * reach * min((R * R) / (rr * rr), 4.0);
        F += vec4f(s.rgb * wf, wf); Fz += s.a * wf;
        let wb = (1.0 - fr) * valid * max(reach, 0.2) * cw * prof;
        B += vec4f(s.rgb * wb, wb); Bz += s.a * wb;
      }
    }
    var col = A.rgb / A.w; var z = Az / A.w;
    if (lay > 0.0 && B.w > 0.5) {
      let fa = sat1(F.w / f32(NT));
      let iw = 1.0 / max(F.w, 1e-4);
      let m = lay * smoothstep(0.5, 4.0, B.w);
      col = mix(col, mix(B.rgb / B.w, F.rgb * iw, fa), m);
      z = mix(z, mix(Bz / B.w, Fz * iw, fa), m);
    }
    o.far = vec4f(col, max(z, 0.5 * f0.a));
  }

  let nR = tile.x;
  if (nR > 0.6) {
    let n0 = textureLoad(nearTex, p, 0);
    let spacing = nR * select(${sp(NN)}, ${sp(LN)}, lite);
    let lod = clamp(log2(max(spacing * 1.3, 1.0)), 0.0, 2.0);
    let soft = max(spacing * 1.5, 1.0);
    var acc = n0 * 0.5;
    for (var k = 0; k < NN; k++) {
      let tp = NTAPS[o1 + k];
      let suv = uv + (rm * tp.xy) * nR * pxToUv;
      let s = textureSampleLevel(nearTex, linearSmp, suv, lod);
      let sc = textureSampleLevel(ncTex, linearSmp, suv, 2.0).x;
      let reach = sat1((sc - tp.z * nR) / soft + 0.7);
      let rr = max(sc, 0.7);
      acc += s * (reach * min((nR * nR) / (rr * rr), 4.0));
    }
    o.near = vec4f(acc.rgb / max(acc.a, 1e-5), sat1(acc.a / (f32(NN) + 0.5) * 1.15));
  }
  return o;
}`
  );
};

export const POST_WGSL =
  DC +
  /* wgsl */ `
@group(1) @binding(0) var farTex: texture_2d<f32>;
@group(1) @binding(1) var nearTex: texture_2d<f32>;
struct GOut3 { @location(0) far: vec4f, @location(1) near: vec4f };
@fragment fn fsMain(i: FSOut) -> GOut3 {
  let ts = U.i.zw;
  let c = textureSampleLevel(farTex, linearSmp, i.uv, 0.0);
  var fa = vec4f(0.0); var fw = 0.0; var na = vec4f(0.0);
  let sp = mix(0.5, 1.0, smoothstep(1.0, 6.0, c.a));
  for (var k = 0; k < 4; k++) {
    let o = (vec2f(f32(k & 1), f32(k >> 1)) - 0.5) * 2.0 * sp * ts;
    let f = textureSampleLevel(farTex, linearSmp, i.uv + o, 0.0);
    let w = step(1e-3, f.a) / (1.0 + max(abs(f.a - c.a) - 0.5, 0.0) * 0.5);
    fa += f * w; fw += w;
    let n = textureSampleLevel(nearTex, linearSmp, i.uv + o, 0.0);
    na += vec4f(n.rgb * n.a, n.a) * 0.25;
  }
  var o: GOut3;
  o.far = select(c, fa / max(fw, 1e-5), fw > 1e-4 && c.a > 1e-3);
  o.near = vec4f(na.rgb / max(na.a, 1e-4), na.a);
  return o;
}`;

export const COMP =
  LCOC +
  XU +
  /* wgsl */ `
fn lensDepth(t: texture_depth_2d, q: vec2i) -> f32 { return textureLoad(t, q, 0); }
fn lensRad(a: f32) -> f32 { return lfar(max(a, 0.0)); }
fn lensSt(a: f32) -> f32 { if (X.b.x > 0.0) { return a; } return lfar(max(a, 0.0)); }
fn dofComposite(p: vec2i, uv: vec2f, c0: vec3f, cov: f32, ncov: f32) -> vec4f {
  if (U.g.w < 0.5) { return vec4f(c0, 0.0); }
  let near = textureSampleLevel(dofNear, linearSmp, uv, 0.0);
  var col = c0; var blur = 0.0;
  let raw = lraw(lensDepth(dofDepth, lin(p, textureDimensions(dofDepth))));
  let sc = X.c.y / 1080.0;
  // gentle onset of defocus at full resolution
  let ac = abs(lshape(raw));
  let onset = smoothstep(0.4 * sc, 1.4 * sc, ac) * X.d.w * cov;
  var c1 = c0;
  if (onset > 0.02 && cov > 0.002) {
    let r = clamp(ac, 0.6, 2.2) * X.c.zw;
    let a4 = cov + ncov;
    var acc = vec4f(c0, 1.0);
    for (var k = 0; k < 4; k++) {
      let o = vec2f(select(-0.92, 0.92, (k & 1) == 1), select(-0.38, 0.38, (k & 2) == 2));
      let s = textureSampleLevel(dofColor, linearSmp, uv + select(o, vec2f(-o.y, o.x), k == 1 || k == 2) * r, 0.0);
      let w = sat1(1.0 - abs(s.a - a4) * 2.0);
      acc += vec4f(s.rgb * w, w);
    }
    c1 = mix(c0, acc.rgb / acc.w, onset);
    col = c1; blur = ac * onset;
  }
  if (cov < 0.998) {
    let coc = lensRad(raw) * 0.5;
    var fa = vec4f(0.0); var fw = 0.0;
    let edge = sat1(cov * 8.0 + step(coc, 0.4));
    // where the four texels agree the weighted fetch equals one bilinear fetch
    let hp = uv * U.i.xy - 0.5;
    let hb = vec2i(floor(hp));
    let ga = textureGather(3, dofFar, dofGather, (vec2f(hb) + 1.0) * U.i.zw);
    let gmin = min(min(ga.x, ga.y), min(ga.z, ga.w));
    let gdev = abs(vec4f(lensSt(ga.x * 2.0), lensSt(ga.y * 2.0), lensSt(ga.z * 2.0), lensSt(ga.w * 2.0)) * 0.5 - coc);
    if (gmin > 0.45 && (edge >= 1.0 || max(max(gdev.x, gdev.y), max(gdev.z, gdev.w)) < 0.75)) {
      fa = textureSampleLevel(dofFar, linearSmp, uv, 0.0); fw = 1.0;
    } else {
    let hf = fract(hp);
    let hdim = vec2i(textureDimensions(dofFar)) - 1;
    for (var k = 0; k < 4; k++) {
      let o = vec2i(k & 1, k >> 1);
      let f = textureLoad(dofFar, clamp(hb + o, vec2i(0), hdim), 0);
      let bw = select(1.0 - hf.x, hf.x, o.x == 1) * select(1.0 - hf.y, hf.y, o.y == 1) + 1e-3;
      let m1 = 1.0 / (1.0 + max(abs(lensSt(f.a * 2.0) * 0.5 - coc) - 0.75, 0.0) * 1.5);
      let w = bw * mix(m1, 1.0, edge) * smoothstep(0.2, 0.45, f.a);
      fa += f * w; fw += w;
    }
    }
    if (fw > 1e-4) {
      let fb = fa / fw;
      let open = 1.0 - cov;
      col = mix(fb.rgb, c1, cov);
      if (cov > 0.002 && U.l.y > 0.0) {
        let fs = textureSampleLevel(dofFarS, linearSmp, uv, 0.0);
        let ok = smoothstep(0.6, 1.2, fs.a) * smoothstep(1.5, 3.0, fb.a);
        let un = max(c1 + open * (fb.rgb - fs.rgb), vec3f(0.0));
        col = mix(col, mix(fb.rgb, un, smoothstep(0.0, 0.25, cov)), ok * U.l.y);
      }
      blur = max(blur, open * lensSt(fb.a * 2.0));
    }
  }
  var a = near.a;
  if (a > 0.0) { a = max(a, ncov * sat1(a * 1.5)); }
  col = mix(col, near.rgb, a);
  return vec4f(col, max(blur, a * 8.0));
}
`;
