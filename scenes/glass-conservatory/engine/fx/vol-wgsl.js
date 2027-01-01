import { COMMON_WGSL } from '../shaders/common.js';
import { U, B } from '../frame/base.js';

const HDR_U = /* wgsl */ `
struct VU { lo: vec4f, hi: vec4f, g0: vec4f, gi: vec4f, k: vec4f, k2: vec4f };`;

export const BAKE =
  COMMON_WGSL +
  HDR_U +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> V: VU;
@group(1) @binding(1) var dst: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(dst); if (any(id >= dim)) { return; }
  let p = V.g0.xyz + (vec3f(id) + 0.5) / vec3f(dim) / V.gi.xyz;
  var wide = 0.0;
  for (var k = 0; k < 48; k++) {
    let f = (f32(k) + 0.5) / 48.0; let a = f32(k) * 2.39996; let dir = vec2f(cos(a), sin(a));
    wide += sunVisVolume(p + (F.ssvX.xyz * dir.x + F.ssvY.xyz * dir.y) * sqrt(f) * 1.6).x;
  }
  wide /= 48.0;
  let amb = probeAmbientMean(p).rgb;
  textureStore(dst, id, vec4f(amb, wide));
}`;

export const VOLUME = (src) =>
  COMMON_WGSL +
  HDR_U +
  U(1) +
  B(['cz', 'nz:3', 'fld:3', 'lit:3', 'V:VU'], 1) +
  /* wgsl */ `
fn hg(mu: f32, g: f32) -> f32 { return (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * mu, 1.5)); }
fn draine(mu: f32, g: f32, a: f32) -> f32 { return hg(mu, g) * (1.0 + a * mu * mu) / (1.0 + a * (1.0 + 2.0 * g * g) / 3.0); }
fn N3(p: vec3f) -> f32 { return textureSampleLevel(nz, repSamp, p, 0.0).r; }
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let z = textureLoad(cz, min(vec2i(i.uv * vec2f(textureDimensions(cz))), vec2i(textureDimensions(cz)) - 1), 0).a;
  let vp = vpos(i.uv, 1.0); let rd0 = P.right.xyz * vp.x + P.up.xyz * vp.y + P.fwd.xyz; let rl = length(rd0); let rd = rd0 / rl;
  let ro = F.camPos.xyz; let tEnd = min(z * rl, 40.0);
  let inv = 1.0 / select(rd, vec3f(1e-5), abs(rd) < vec3f(1e-5));
  let ta = (V.lo.xyz - ro) * inv; let tb = (V.hi.xyz - ro) * inv;
  let t0 = max(max(max(min(ta.x, tb.x), min(ta.y, tb.y)), min(ta.z, tb.z)), 0.3);
  let t1 = min(min(min(max(ta.x, tb.x), max(ta.y, tb.y)), max(ta.z, tb.z)), tEnd);
  var L = vec3f(0.0); var T = 1.0;
  if (t1 > t0) {
    let mu = dot(rd, F.sunDir.xyz);
    let ph0 = 0.45 * hg(mu, 0.75) + 0.55 * draine(mu, 0.5, 6.0);
    let ph = ph0 / (1.0 + ph0 * 2.2);
    const n = 24; let j = ign(i.pos.xy); let len = t1 - t0; let tm = P.fr.w;
    let sc0 = F.sunColor.rgb * F.skyHorizon.rgb; let sunC = mix(sc0 * vec3f(1.05, 1.0, 0.92), vec3f(luma(sc0)) * vec3f(0.96, 1.0, 1.05), 0.3) * ph * P.vol.w;
    let c0 = ssvCoord(ro).xyz; let cd = ssvCoord(ro + rd).xyz - c0;
    let s0 = vec2f(dot(F.ssvX.xyz, ro), dot(F.ssvY.xyz, ro)); let sd = vec2f(dot(F.ssvX.xyz, rd), dot(F.ssvY.xyz, rd));
    let wdir = vec3f(F.wind.x, 0.0, F.wind.y);
    let drift = wdir * tm * 0.12 + vec3f(0.0, tm * 0.03, 0.0);
    var acc = vec3f(0.0); var od = 0.0;
    var prev = 0.0;
    for (var s = 0; s < n; s++) {
      let f1 = f32(s + 1) / f32(n); let e = len * f1 * (0.5 + 0.5 * f1); let a = prev; let dt = e - a; prev = e;
      let ts = t0 + a + dt * j; let p = ro + rd * ts; let uvw = (p - V.g0.xyz) * V.gi.xyz;
      let fl = textureSampleLevel(fld, linSamp, uvw, 0.0);
      if (fl.r < 0.004) { continue; }
      let lt = textureSampleLevel(lit, linSamp, uvw, 0.0);

      let q = p - drift - gustCarry(p, tm);
      let n1 = N3(q * vec3f(0.09, 0.16, 0.09));
      let air = P.vol.x * fl.r * 2.5 * (V.k.x * (0.55 + 0.9 * n1) + 2.6 * fl.b * (0.6 + 0.8 * n1));
      var mist = 0.0;
      if (fl.g + fl.a > 0.01) {
        let n2 = N3(q * vec3f(0.22, 0.42, 0.22) + vec3f(0.0, -tm * 0.02 * fl.a, 0.0) + n1 * 0.2);
        mist = P.vol.y * fl.g * 1.6 * smoothstep(0.3, 0.8, n2 * 0.7 + n1 * 0.5) + P.vol.z * fl.a * (0.2 + 1.5 * n2);
      }
      let fade = mix(0.25, 1.0, smoothstep(0.5, 4.5, ts)) * P.pr.w * dt;
      let sep = mix(V.k.y, V.k.z, smoothstep(0.15, 0.85, lt.a));
      var vis = 0.0; var visW = 0.0;
      if (lt.a > 0.004) {
        for (var k = 0; k < 2; k++) {
          let u = t0 + a + dt * (f32(k) + j) * 0.5; let c = c0 + cd * u;
          let v = ssvCmp(c.xy, c.z);
          if (v > 0.0) { let sm = s0 + sd * u; let st = tnoise(sm * vec2f(0.5, 0.38));
            visW += v * mix(1.0, smoothstep(0.52, 0.62, st) * 2.5, V.k.w); vis += v; }
        }
      }
      vis *= 0.5; visW *= 0.5;
      if (vis > 0.0) { let ck = cloudSun(p); vis *= ck; visW *= ck; }
      let amb = lt.rgb * V.k2.x * stormAmb();
      acc += (sunC * (visW * sep * air * (0.35 + 0.65 * smoothstep(0.3, 2.5, p.y)) + vis * 0.8 * mist) + amb * (air * 0.3 + mist)) * fade;
      od += (air + mist) * fade;
    }
    T = exp(-od); L = acc * (0.5 + 0.5 * T);
  }
  {
    let far = select(min(z * rl, 140.0), 140.0, z >= 900.0);
    let sk = select(1.0, 1.0 - smoothstep(0.05, 0.4, rd.y), z >= 900.0);
    let ex = min(max(min(max(ta.x, tb.x), min(max(ta.y, tb.y), max(ta.z, tb.z))), 0.0), 40.0);
    let e = max(far - min(ex - 1.5, 30.0), 0.0);
    let pm = ro + rd * (ex + e * 0.4);
    let sheet = 0.7 + 0.6 * N3((pm * vec3f(0.02, 0.006, 0.02)) - vec3f(F.wind.x, -0.3, F.wind.y) * P.fr.w * 0.05);
    let tr = exp(-e * (0.004 + 0.012 * rainNow()) * sheet * sk);
    let mu2 = saturate(dot(rd, F.sunDir.xyz));
    let hzc = mix(vec3f(luma(shIrradiance(vec3f(0.0, 1.0, 0.0)))), shIrradiance(vec3f(0.0, 1.0, 0.0)), 0.5) * stormAmb() * 0.3
      + F.sunColor.rgb * vec3f(1.0, 0.95, 0.85) * (0.002 + 0.03 * mu2 * mu2 * mu2) * (1.0 - stormK());
    L += T * (1.0 - tr) * hzc; T *= tr;
  }
  return vec4f(L, T);
}`;

export const ACCUMV =
  U(0) +
  B(['cur', 'hist', 'mv', 'sm:s', 'K:vec4f']) +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let dim = vec2i(textureDimensions(cur)); let p = vec2i(i.pos.xy);
  let c = textureLoad(cur, p, 0);
  var m1 = vec4f(0.0); var m2 = vec4f(0.0); var m3 = vec4f(0.0);
  for (var k = 0; k < 9; k++) {
    let o = vec2i(k % 3 - 1, k / 3 - 1); let s = textureLoad(cur, clamp(p + o * 2, vec2i(0), dim - 1), 0); m1 += s;
    m2 += s * s;
    m3 += textureLoad(cur, clamp(p + o, vec2i(0), dim - 1), 0);
  }
  m1 /= 9.0; m3 /= 9.0; let sd = sqrt(max(m2 / 9.0 - m1 * m1, vec4f(0.0)));
  let v = textureLoad(mv, min(vec2i(i.uv * P.res.xy), vec2i(P.res.xy) - 1), 0).xy;
  let uv = i.uv + v * K.z;
  if (P.fr.y > 0.5 || any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return mix(m3, m1, 0.6); }
  let h = clamp(textureSampleLevel(hist, sm, uv, 0.0), m1 - sd * K.y, m1 + sd * K.y);
  return mix(h, mix(c, m3, 0.5), max(K.x, 1.0 / (P.fr.x + 1.0)));
}`;

export const COMBINE =
  U(0) +
  B(['col', 'vol', 'cz', 'dep:d']) +
  /* wgsl */ `
fn zAt(p: vec2i) -> f32 { return min(P.pr.z / max(textureLoad(dep, p, 0), 1e-7), 1000.0); }
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy); let c = textureLoad(col, p, 0).rgb; let z = zAt(p);
  let dim = vec2f(textureDimensions(vol)); let b = i.uv * dim - 0.5; let b0 = floor(b); let f = b - b0;
  var g = vec4f(0.0); var ws = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2f(f32(k & 1), f32(k >> 1)); let q = vec2i(clamp(b0 + o, vec2f(0.0), dim - 1.0));
    let w = (mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) + 0.01) / (0.02 + abs(textureLoad(cz, q, 0).a - z) / z * 10.0);
    g += textureLoad(vol, q, 0) * w; ws += w;
  }
  g /= ws;
  return vec4f(min((c * g.a + g.rgb) * P.fr.z, vec3f(60.0)), z);
}`;
