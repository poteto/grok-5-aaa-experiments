export const FX = 128,
  FY = 72,
  FZ = 64,
  NEARZ = 10,
  FARZ = 10000;
const LR = Math.log(FARZ / NEARZ).toFixed(5);

const common = `const l_HN = ${NEARZ.toFixed(1)}; const l_HF = ${FARZ.toFixed(1)}; const l_FZ = ${FZ.toFixed(1)};
fn l_hz(s: f32) -> f32 { return l_HN * exp(s * ${LR}); }`;

export const hazeLookup = `
@in tex3 l_tHaze; ${common}
fn l_hazeUV(uv: vec2f, z: f32) -> vec4f {
  let s = sat(log(max(z, l_HN) / l_HN) / ${LR}) * l_FZ; let a = textureSampleLevel(l_tHaze, sLin, vec3f(uv, (max(s, 1.0) - 0.5) / l_FZ), 0.0);
  return mix(vec4f(0, 0, 0, 1), a, sat(z / l_hz(1.0 / l_FZ))); }
`;

export const hazeFn = `
const l_AH = 650.0;
const l_AN = 450.0;
fn l_nearK(t: f32) -> f32 { return t - l_AN * (1.0 - exp(-t / l_AN)); }
fn l_depthOD(o: vec3f, rd: vec3f, t: f32) -> f32 {
  let h0 = clamp(o.y - POND.y, 0.0, 6000.0); let k = rd.y * t / l_AH;
  let e0 = exp(-h0 / l_AH); var m = e0;
  if (abs(k) > 1e-3) { m = min(e0 * (1.0 - exp(-clamp(k, -8.0, 30.0))) / k, 1.2); }
  let near = l_nearK(t);
  let od = (7.0e-4 * m + 0.6e-4) * near;
  return (od / (1.0 + od * 0.25)) * l_u.x5.z; }
fn l_airT(o: vec3f, rd: vec3f, t: f32) -> vec3f { return exp(-l_depthOD(o, rd, t) * vec3f(0.9, 1.0, 1.12)); }
fn l_airSig(y: f32, t: f32) -> f32 {
  return (7.0e-4 * exp(-max(y - POND.y, 0.0) / l_AH) + 0.6e-4) * (1.0 - exp(-t / l_AN)) * l_u.x5.z;
}

fn l_airCol(rd: vec3f, t: f32) -> vec3f {
  let hm = max(F.eye.y - POND.y + rd.y * t * 0.65, 0.0);

  let open = mix(l_u.x8.x, 1.5, smoothstep(50.0, 1100.0, hm)) * mix(0.7, 1.1, smoothstep(-0.5, 0.0, rd.y));

  var shd = 0.0;
  for (var i = 0; i < 3; i++) {
    let q = F.eye.xyz + rd * (t * (0.45 + 0.25 * f32(i))); let sm = l_sTap((q.xz - l_S2.xy) / l_S2.z + 0.5, 2.0);
    shd += smoothstep(-150.0, 200.0, q.y - sm.x + 30.0);
  }
  let h = rd.xz / max(length(rd.xz), 1e-4); let hc = lightSky(normalize(vec3f(h.x, 0.04, h.y)));

  let a0 = vec3f(0.085, 0.135, 0.20);
  let a1 = mix(a0, hc / max(luma(hc), 1e-4) * luma(a0), l_u.z0.x);
  let mu = dot(h, normalize(SUN.xz)); let lit = shd / 3.0;
  let a2 = a1 + mix(SUNC, vec3f(luma(SUNC)), 0.4) / luma(SUNC) * luma(a0) * l_u.z0.y * lit * (0.35 + 0.65 * pow(0.5 + 0.5 * mu, 3.0));
  let sky = a2 * open * l_u.x6.z * mix(1.0 - l_u.x8.z, 1.0 + 0.3 * l_u.x8.z, lit);
  let far = smoothstep(5000.0, 18000.0, t) * smoothstep(-0.2, 0.03, rd.y);
  if (far <= 0.0) { return sky; }
  return mix(sky, mix(sky, hc, 0.55), far); }

fn l_keep(c: vec3f, A: vec3f) -> vec3f {
  return mix(A, vec3f(1.0) - (vec3f(1.0) - A) * 0.45, smoothstep(0.8, 4.0, c.r) * sat(1.5 - c.g / max(c.r, 1e-3) * 3.0));
}
fn lightHaze(p: vec3f) -> vec4f {
  let c = F.vp * vec4f(p - F.eye.xyz, 1.0); if (c.w <= 0.0) { return vec4f(0, 0, 0, 1); }
  let h = l_hazeUV(c.xy / c.w * vec2f(0.5, -0.5) + 0.5, c.w);
  let d = p - F.eye.xyz; let t = max(length(d), 1e-3); let rd = d / t; let am = l_airT(F.eye.xyz, rd, t).y;
  return vec4f((h.rgb + (1.0 - am) * l_airCol(rd, t) * h.a), h.a * am); }
`;

export const injectWgsl = (head, fxsun) =>
  head +
  `
@out tex3 o: rgba16float; ${fxsun}
@compute @workgroup_size(8,8,1) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${FX}u || id.y >= ${FY}u) { return; }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(${FX}.0, ${FY}.0); let nn = uv * vec2f(2, -2) + vec2f(-1, 1);
  let r = F.fwd.xyz + F.right.xyz * nn.x + F.up.xyz * nn.y; let rd = normalize(r);
  let z = l_hz((f32(id.z) + 0.5) / l_FZ);
  var p = F.eye.xyz + r * z; let sh = l_shadowAt(p.xz);
  let dz = max(p.y - sh.z, 0.0);
  let drift = WIND * F.eye.w * 2.5;
  let air = 1.5e-5 * l_u.hz.x * exp(-max(p.y + 100.0, 0.0) / 1000.0) * smoothstep(0.0, 300.0, z);
  let rv = p.xz - VENT.xz; let nearV = exp(-dot(rv, rv) / (1200.0 * 1200.0));
  let aloft = 7e-5 * nearV * l_u.hz.x * smoothstep(100.0, 400.0, p.y) * (1.0 - smoothstep(1200.0, 2200.0, p.y)) * smoothstep(50.0, 400.0, z);

  var mist = 0.0; let fh = exp(-max(p.y - POND.y, -20.0) / 45.0);
  if (fh > 0.05 && z < 7000.0 && l_u.hz.y > 0.0) {
    let q = vec3f(p.x - drift.x, p.y * 2.5, p.z - drift.y) / 1800.0; let fz = textureSampleLevel(tNoise3, sRep, q, 0.0);
    mist = 1.0e-3 * l_u.hz.y * fh * smoothstep(0.45, 0.8, fz.w * 0.6 + fz.x * 0.4) * smoothstep(60.0, 500.0, z) * (1.0 - smoothstep(80.0, 250.0, dz)) * (1.0 - 0.7 * smoothstep(250.0, 700.0, F.eye.y - POND.y));
  }
  let sig = air + aloft + mist; let thick = mist / (sig + 1e-9);
  let V = l_vol(vec3f(p.x, max(p.y, sh.z + 4.0), p.z));
  var sv = l_sunRaw(sh, p.y, 10.0 + z * 0.01); if (sv > 0.0) { sv *= l_fxSun(p) * l_cloud(sh); }
  let mu = dot(rd, SUN);
  let ph = mix(min(l_hg(mu, 0.5), 0.2), 1.0 / (4.0 * PI), 0.5);
  let direct = SUNC * PI * ph * sv * l_u.hz.z;
  let sky = SKYC * l_u.amb.x * mix(0.3 + 0.7 * V.vis, 1.1, sat(dz / 400.0)) * 0.6;
  let gl = l_soft((l_trim(V.c * l_u.hz.w, 0.2) + l_vent(p)) * (0.06 + 0.14 * thick), 2.2);
  let tt = z * length(r);

  let ph2 = mix(1.0 / (4.0 * PI), min(l_hg(mu, 0.5), 0.16), 0.5);
  let lit = mix(SUNC, vec3f(luma(SUNC)), 0.3) * PI * ph2 * sv * l_airSig(p.y, tt) * l_u.x7.z * exp(-tt * 0.12e-3) / (1.0 + tt * 1.5e-4);
  let S = (direct + sky + gl) * 0.95;
  textureStore(o, id, vec4f((S * sig + lit) * 1000.0, sig * 1000.0)); }`;

export const integrateWgsl = (core) =>
  core +
  common +
  `
@in tex3 a; @out tex3 o: rgba16float;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${FX}u || id.y >= ${FY}u) { return; }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(${FX}.0, ${FY}.0); let nn = uv * vec2f(2, -2) + vec2f(-1, 1);
  let sc = length(F.fwd.xyz + F.right.xyz * nn.x + F.up.xyz * nn.y);
  var L = vec3f(0); var T = 1.0; var z0 = 0.0;
  for (var i = 0; i < ${FZ}; i++) { let z1 = l_hz(f32(i + 1) / l_FZ); let s = textureLoad(a, vec3i(vec2i(id.xy), i), 0);
    let a1 = exp(-s.a * 1e-3 * (z1 - z0) * sc); L += T * s.rgb / max(s.a, 1e-6) * (1.0 - a1); T *= a1; z0 = z1;
    textureStore(o, vec3i(vec2i(id.xy), i), vec4f(L, T)); } }`;
