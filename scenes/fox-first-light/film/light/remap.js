import { SF_WGSL } from './sunfield.js';

export const CM = { nu: 1536, nv: 768, u0: -110, u1: 50, uc: -2, uk: 9, v0: -16, v1: 20, vc: 0, vk: 5 };
export const FL_TILES = 11;
export const RL_ROW = 92,
  RL_ROWS = 28;

const f = (v) => (+v).toFixed(5);
const fu0 = Math.asinh((CM.u0 - CM.uc) / CM.uk),
  fu1 = Math.asinh((CM.u1 - CM.uc) / CM.uk);
const fv0 = Math.asinh((CM.v0 - CM.vc) / CM.vk),
  fv1 = Math.asinh((CM.v1 - CM.vc) / CM.vk);

export const RL_BACK =
  SF_WGSL +
  /* wgsl */ `
fn rlMap0(p: vec3f) -> vec4f {
  let K = flP(92);
  let q = p - flP(9).xyz;
  let al = abs(dot(q, frame.sunDir.xyz));
  if (al > K.w) { return vec4f(1.0, 0.0, 0.0, 1.0); }
  let u = (asinh((dot(q, flP(35).xyz) - ${f(CM.uc)}) / ${f(CM.uk)}) - ${f(fu0)}) / ${f(fu1 - fu0)};
  let v = (asinh((dot(q, flP(36).xyz) - ${f(CM.vc)}) / ${f(CM.vk)}) - ${f(fv0)}) / ${f(fv1 - fv0)};
  let c = clamp(vec2f(v, u), vec2f(0.001), vec2f(0.999));
  let m = textureSampleLevel(keyMap, linearSmp, vec2f(c.x, (7.0 + c.y * 2.0) / ${f(FL_TILES)}), 0.0);
  let e = 1.0 - smoothstep(K.w * 0.7, K.w, al);
  return vec4f(mix(1.0, m.x, 0.9 * e), 0.0, m.z * e, mix(1.0, m.w, 0.9 * e));
}
// Direct sun from the world-space field over the earlier composed map. What the field lets in where that map
// was dark opens through z; shade of the nearest real casters stays.
fn rlMap(p: vec3f) -> vec4f {
  if (flP(92).x <= 0.0) { return vec4f(1.0, 0.0, 0.0, 1.0); }
  let s = sfAt(p);
  var o = vec4f(1.0, 0.0, 0.0, 1.0);
  if (s.y > s.x || s.z < 1.0) { o = rlMap0(p); }
  if (s.z <= 0.0) { return o; }
  let m = max(s.x, s.y * o.x);
  let r = vec4f(m, 0.0, select(0.0, max(o.z, saturate(s.x / max(m, 1e-3))), m > 1e-3), max(s.x, s.y * o.w));
  return mix(o, r, s.z);
}
`;
export const RL_SHIM = /* wgsl */ `
fn rlMap(p: vec3f) -> vec4f { return vec4f(1.0, 0.0, 0.0, 1.0); }
`;

export const RL_CORE = /* wgsl */ `
fn rlOn() -> f32 { return flP(92).x; }
// Sun let through the gaps of the one light field.
fn rlGap(p: vec3f) -> f32 { let k = flP(115).x; if (k <= 0.0) { return 0.0; } return rlMap(p).z * k; }
// Low mist in the wood: x density weight, y floor height, z share of sun in the column.
fn rlMistAt(xz: vec2f) -> vec3f { let M = flP(111); return flWideTile((xz - M.xy) * M.z + 0.5, 1.0).yzw; }
fn rlMistD(p: vec3f) -> f32 { let m = rlMistAt(p.xz); return flP(111).w * m.x * exp(-max(p.y - m.y, 0.0) * flP(112).x); }
// Optical depth of the mist along a ray and the share of it in sunlight.
fn rlMist(ro: vec3f, rd: vec3f, d: f32) -> vec2f {
  let M = flP(111);
  if (M.w <= 0.0) { return vec2f(0.0); }
  let N = flP(112);
  let half_ = 0.47 / M.z;
  let o = ro.xz - M.xy;
  let inv = 1.0 / select(rd.xz, vec2f(1e-5), abs(rd.xz) < vec2f(1e-5));
  let ta = (-half_ - o) * inv; let tb = (half_ - o) * inv;
  let lo = min(ta, tb); let hi = max(ta, tb);
  var t0 = max(max(lo.x, lo.y), 0.0); var t1 = min(min(hi.x, hi.y), d);
  if (rd.y > 1e-4) { t1 = min(t1, (N.z - ro.y) / rd.y); } else if (ro.y > N.z) { t0 = max(t0, (N.z - ro.y) / min(rd.y, -1e-5)); }
  if (t1 <= t0) { return vec2f(0.0); }
  var od = 0.0; var lit = 0.0;
  let span = t1 - t0;
  var ta0 = t0; var pa = ro + rd * ta0; var ma = rlMistAt(pa.xz);
  for (var i = 1; i <= 8; i++) {
    let f = f32(i) / 8.0;
    let tb0 = t0 + span * f * (0.4 + 0.6 * f);
    let pb = ro + rd * tb0; let mb = rlMistAt(pb.xz);
    let ha = max(pa.y - ma.y, 0.0); let hb = max(pb.y - mb.y, 0.0);
    let w = 0.5 * (ma.x + mb.x) * flOD(ha, hb - ha, tb0 - ta0, N.x);
    od += w; lit += w * 0.5 * (ma.z + mb.z);
    ta0 = tb0; pa = pb; ma = mb;
  }
  lit /= max(od, 1e-6);
  od *= M.w;
  return vec2f(N.y * (1.0 - exp(-od / N.y)), lit);
}
// Forward scattering of the mist, 1 seen from the side.
fn rlPhase(rd: vec3f) -> f32 {
  let c = dot(rd, frame.sunDir.xyz); let g = 0.6;
  let h = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5);
  return clamp(mix(1.0, h * 1.58, 0.6), 0.6, 3.0);
}
fn rlMistL(rd: vec3f, lit: f32) -> vec3f { return flP(113).rgb + flP(114).rgb * (lit * rlPhase(rd)); }
// Weight of the far range seen behind the hunt.
fn rlFarW(p: vec3f) -> f32 {
  let A = flP(99);
  if (A.w <= 0.0) { return 0.0; }
  let o = p.xz - flP(24).xy; let d = length(o);
  if (d < A.z * 0.7) { return 0.0; }
  let B = flP(100);
  let c = dot(o / d, B.xy);
  return A.w * smoothstep(B.z - 0.06, B.z + 0.02, c) * smoothstep(A.z * 0.7, A.z, d) * smoothstep(A.x, A.x + A.y, p.y);
}
// Light on that range: faces turned to its key take the first sun. The threshold is solved at load.
fn rlFarLit(p: vec3f, n: vec3f) -> f32 {
  let K = flP(108); let A = flP(99);
  let x = dot(n, K.xyz) - K.w;
  let up = mix(0.8, 1.2, smoothstep(A.x, A.x + A.y * 4.0, p.y));
  return smoothstep(-0.06, 0.1, x) * (0.75 + 0.5 * saturate(x * 3.0)) * up;
}
// Share of air kept in front of far land in the close shots.
fn rlAirKeep(d: f32) -> f32 { return mix(1.0, 0.5, saturate(flP(98).w) * flP(98).z * smoothstep(500.0, 2000.0, d)); }
fn rlHorizon(d: f32, y: f32) -> f32 {
  let k = saturate(flP(98).w);
  return mix(smoothstep(2500.0, 9000.0, d) * (1.0 - smoothstep(0.0, 0.05, abs(y))), 0.5 * smoothstep(7000.0, 16000.0, d) * (1.0 - smoothstep(0.0, 0.012, abs(y))), k);
}
// Richer dawn: clear gold low down, a narrow pale seam, then a deeper clean blue.
fn rlSky(c: vec3f, d: vec3f, cl: f32) -> vec3f {
  let k = flP(100).w;
  if (k <= 0.0) { return c; }
  let V = flP(73);
  let az = dot(normalize(d.xz + vec2f(1e-5, 0.0)), normalize(frame.sunDir.xz));
  let tw = saturate(az * 0.5 + 0.5); let t2 = tw * tw;
  let el = max(d.y, 0.0) / (V.y * mix(0.75, 1.3, t2));
  let low = mix(vec3f(1.3, 0.96, 0.74), flP(107).rgb, t2);
  let seam = mix(vec3f(1.08, 0.98, 1.02), vec3f(1.22, 0.98, 0.74), t2);
  let mid = vec3f(0.74, 1.0, 1.72);
  var h = mix(low, seam, smoothstep(0.02, 0.12, el));
  h = mix(h, mid, smoothstep(0.08, 0.24, el));
  h = mix(h, flP(106).rgb, smoothstep(0.18, 0.45, el));
  h = mix(h, mix(vec3f(1.5, 0.9, 0.66), vec3f(1.7, 0.92, 0.45), t2), saturate(cl * 1.3));
  h /= flLum(h);
  let ref_ = max(flP(29).w, 1e-4);
  let cs = saturate(dot(d, frame.sunDir.xyz));
  let l = ref_ * V.z * (0.78 + 0.95 * exp(-el / 0.2) + 0.3 * t2 * exp(-el / 0.12) + 0.5 * pow(cs, 8.0)) * (1.0 + 0.4 * cl) * (1.0 - 0.12 * flP(98).z);
  return mix(c, h * l, saturate(k));
}
`;

export const RL_SHADE = /* wgsl */ `
// Opens shade of distant real casters inside the composed openings; shade of near casters stays.
fn rlGapT(p: vec3f) -> f32 { let m = rlMap(p); return max(m.y * flP(93).w, m.z * flP(115).x); }
fn rlOpen(p: vec3f, c: f32, g: f32) -> f32 {
  if (g <= 0.01 || c > 0.99) { return c; }
  let own = flOwnShade(p);
  let q = p + frame.sunDir.xyz * mix(flP(105).z, max(flP(105).z, own.y + 1.5), step(0.01, own.x));
  var ci = cascadeIndex(viewDepth(q));
  for (var i = 0; i < 4; i++) {
    if (ci > 3) { break; }
    let sp = frame.shadowMat[ci] * vec4f(q, 1.0); let uv = sp.xy * vec2f(0.5, -0.5) + 0.5;
    if (all(uv > vec2f(0.0)) && all(uv < vec2f(1.0))) { return max(c, g * (1.0 - textureSampleCompareLevel(shadowMap, shadowSmp, uv, ci, sp.z))); }
    ci++;
  }
  return max(c, g);
}
fn rlLand(p: vec3f, c: f32) -> f32 {
  if (flP(92).x <= 0.0) { return c; }
  let m = rlMap(p);
  let F = flP(115);
  return rlOpen(p, c, max(m.y, m.z * F.x * F.y)) * m.x;
}
`;
