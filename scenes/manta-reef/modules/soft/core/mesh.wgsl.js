export const MESH_STRIDE = 84;
export const MESH_LAYOUT = {
  arrayStride: MESH_STRIDE,
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' },
    { shaderLocation: 1, offset: 12, format: 'float32x3' },
    { shaderLocation: 2, offset: 24, format: 'float32x2' },
    { shaderLocation: 3, offset: 32, format: 'uint32x2' },
    { shaderLocation: 4, offset: 40, format: 'float32x2' },
    { shaderLocation: 5, offset: 48, format: 'float32x4' },
    { shaderLocation: 6, offset: 64, format: 'float32x4' },
    { shaderLocation: 7, offset: 80, format: 'uint32' },
  ],
};
export const meshCommon = (G) => `
@group(${G}) @binding(0) var<storage, read> mNodes: array<vec4f>;
@group(${G}) @binding(1) var<storage, read> mSolved: array<vec4f>;
struct MIn {
  @location(0) pos: vec3f, @location(1) nrm: vec3f, @location(2) uv: vec2f,
  @location(3) nodes: vec2u, @location(4) wa: vec2f, @location(5) ext: vec4f,
  @location(6) thin: vec4f, @location(7) seed: u32,
};
fn mq(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
fn mSkin(n: u32, p: vec3f) -> vec3f { return mSolved[n * 2u].xyz + mq(mSolved[n * 2u + 1u], p - mNodes[n * 8u].xyz); }
struct MOut { pos: vec3f, nrm: vec3f, off: vec3f };
fn mSkinDir(n: u32, d: vec3f) -> vec3f { return mq(mSolved[n * 2u + 1u], d); }
fn meshSkin(v: MIn) -> MOut {
  var o: MOut;
  let a = mSkin(v.nodes.x, v.pos);
  let na = mq(mSolved[v.nodes.x * 2u + 1u], v.nrm);
  let oa = mSkinDir(v.nodes.x, v.thin.xyz);
  if (v.wa.x > 0.001) {
    let b = mSkin(v.nodes.y, v.pos);
    let nb = mq(mSolved[v.nodes.y * 2u + 1u], v.nrm);
    o.pos = mix(a, b, v.wa.x); o.nrm = normalize(mix(na, nb, v.wa.x));
    o.off = mix(oa, mSkinDir(v.nodes.y, v.thin.xyz), v.wa.x);
  } else { o.pos = a; o.nrm = na; o.off = oa; }
  return o;
}
//
//
fn thinWiden(pos: vec3f, off: vec3f, thinW: f32, minR: f32) -> vec4f {
  let r = abs(thinW);
  if (r <= 0.0 || r >= minR) { return vec4f(pos, 1.0); }
  let k = minR / r;
  let c = r / minR;
  //
  let cov = select(c, c * c, thinW < 0.0);
  return vec4f(pos + off * (k - 1.0), cov);
}
`;
export const MESH_VS = `
struct MVout {
  @builtin(position) @invariant clip: vec4f,
  @location(0) wp: vec3f, @location(1) @interpolate(perspective, centroid) nrm: vec3f, @location(2) @interpolate(perspective, centroid) uv: vec2f,
  @location(3) @interpolate(perspective, centroid) ext: vec4f, @location(4) lp: vec3f, @location(5) @interpolate(perspective, centroid) along: f32,
  @location(6) @interpolate(perspective, centroid) cov: vec2f, //
  @location(7) @interpolate(flat) seed: u32,
};
@group(3) @binding(0) var<uniform> meshCam: vec4f; //
@group(2) @binding(5) var<storage, read> mFade: array<vec4f>; //
@vertex fn vsMesh(v: MIn, @builtin(instance_index) ii: u32) -> MVout {
  let s = meshSkin(v);
  var o: MVout;
  let dist = distance(s.pos, frame.camPos.xyz);
  let minR = meshCam.y * dist * meshCam.x;
  let w = thinWiden(s.pos, s.off, v.thin.w, minR);
  o.clip = frame.viewProj * vec4f(w.xyz, 1.0);
  let r = abs(v.thin.w);
  o.cov = vec2f(w.w * (1.0 - mFade[ii].x), select(0.0, 1.0 - smoothstep(minR, minR * 3.0, r), r > 0.0));
  o.seed = v.seed;
  o.wp = w.xyz; o.nrm = s.nrm; o.uv = v.uv; o.ext = v.ext; o.lp = v.pos; o.along = v.wa.y;
  return o;
}
`;
export const SHEET_WGSL = `
struct ShOut {
  @builtin(position) clip: vec4f,
  @location(0) wp: vec3f, @location(1) nrm: vec3f, @location(2) uv: vec2f,
  @location(3) ext: vec4f, @location(4) lp: vec3f, @location(5) along: f32,
  @location(6) @interpolate(flat) fade: vec4f, //
  @location(7) alpha: f32,
  @location(8) sun: vec4f, @location(9) amb: vec3f, @location(10) ambB: vec3f, //lit
};
@group(2) @binding(5) var<storage, read> mFade: array<vec4f>;
@group(2) @binding(6) var sheetTex: texture_2d_array<f32>;
@group(2) @binding(7) var sheetSmp: sampler;
@vertex fn vsSheet(v: MIn, @builtin(instance_index) ii: u32) -> ShOut {
  let s = meshSkin(v);
  var o: ShOut;
  o.clip = frame.viewProj * vec4f(s.pos, 1.0);
  o.wp = s.pos; o.nrm = s.nrm; o.uv = v.uv; o.ext = v.ext; o.lp = v.pos; o.along = v.wa.y;
  o.fade = mFade[ii];
  o.alpha = v.thin.w;
  // vertex light {
  //
  let lp = s.pos + s.off;
  let L = frame.sunDir.xyz;
  let V = normalize(frame.camPos.xyz - lp);
  var N = s.nrm * inverseSqrt(max(dot(s.nrm, s.nrm), 1e-12));
  if (dot(N, V) < 0.0 && (o.fade.z < 0.5 || o.fade.z > 3.5 || (o.fade.z > 1.5 && o.fade.z < 2.5))) { N = -N; }
  let pxM = distance(lp, frame.camPos.xyz) * 2.0 / (frame.resolution.y * frame.proj[1][1]);
  let fine = 1.0 - smoothstep(1.5, 6.0, clamp(v.ext.w, 0.0, 100.0) * 0.001 / pxM);
  let trans = clamp(sMats[u32(v.ext.z + 0.5)].v[3].x, 0.0, 1.0);
  o.sun = vec4f(sunIrradiance(lp) * softCaustic(lp, N, L, fine, trans), softShadowBack(lp + L * 0.025));
  o.amb = ambientIrradiance(lp, N);
  o.ambB = ambientIrradiance(lp, normalize(vec3f(0.0, 0.9, 0.0) - V * 0.8));
  // } vertex light
  return o;
}
@fragment fn fsSheet(i: ShOut) -> @location(0) vec4f {
  let mode = i.fade.z;
  let card = mode > 0.5;
  let veined = mode > 3.5;
  let layer = i32(i.fade.y + 0.5);
  var c = clamp(textureSampleBias(sheetTex, sheetSmp, i.uv, layer, select(0.6, 0.0, card)).r, 0.0, 0.999);
  //
  let duv = dpdx(i.uv); let dvv = dpdy(i.uv);
  let la = length(duv); let lb = length(dvv);
  let lod = log2(max(sqrt(max(la, lb) * max(min(la, lb), 0.6 * max(la, lb))) * 512.0, 1e-4)) + 0.2;
  if (veined) { c = clamp(textureSampleLevel(sheetTex, sheetSmp, i.uv, layer, lod).r, 0.0, 0.999); }
  let gn = cross(dpdx(i.wp), dpdy(i.wp));
  let V = normalize(frame.camPos.xyz - i.wp);
  var N = i.nrm * inverseSqrt(max(dot(i.nrm, i.nrm), 1e-12));
  if (dot(N, V) < 0.0 && (!card || (veined || (mode > 1.5 && mode < 2.5)))) { N = -N; }
  var a: f32;
  var T = vec3f(0.0);
  var shade = 1.0;
  if (card) {
    a = c * clamp(i.alpha, 0.0, 1.0) * i.fade.x;
    if (veined) {
      //
      a = 1.0 - pow(1.0 - a, 1.0 / max(dot(N, V), 0.65));
      shade = 1.0 - 0.65 * textureSampleLevel(sheetTex, sheetSmp, i.uv, layer + 1, lod).r;
    }
    if (i.fade.w > 0.0) { a *= smoothstep(0.0, i.fade.w, abs(dot(gn * inverseSqrt(max(dot(gn, gn), 1e-30)), V))); }
  } else {
    //
    a = (1.0 - pow(1.0 - c, 1.0 / max(dot(N, V), 0.2))) * i.fade.x;
    //
    let L = frame.sunDir.xyz;
    T = L - N * dot(L, N);
    T = T * inverseSqrt(max(dot(T, T), 1e-6)) * 0.8;
  }
  if (a < 0.004) { discard; }
  if (card && !veined) { sheetDens = smoothstep(0.1, 0.6, textureSampleLevel(sheetTex, sheetSmp, i.uv, layer, max(lod, 0.0) + 2.5).r); }
  sheetSun = i.sun.xyz; sheetSh = i.sun.w; sheetAmb = i.amb; sheetAmbB = i.ambB; //lit
  let mat = u32(i.ext.z + 0.5);
  let n = select(select(2, 1, card), 0, mode > 2.5 && !veined);
  var sum = vec3f(0.0);
  for (var k = 0; k < n; k++) { sum += softRadiance(mat, i.along, 0.0, i.ext.y, i.lp, i.ext.w, normalize(N + T * (1.0 - 2.0 * f32(k))), i.wp, i.ext.x * shade, vec3f(1.0)); }
  return vec4f(applyMediumForward(sum / f32(max(n, 1)), i.wp) * a, a);
}
`;
export const MESH_SHADOW_VS = `
@vertex fn vsMeshShadow(v: MIn) -> @builtin(position) vec4f {
  let s = meshSkin(v);
  //
  let w = thinWiden(s.pos, s.off, v.thin.w, shadowView.cascade.y * 0.7);
  return shadowView.viewProj * vec4f(w.xyz, 1.0);
}
`;
