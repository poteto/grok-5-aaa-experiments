import { farHook } from '../fargi/shared.js';

export const FL_N = 384;
export const FL_LEVELS = [160, 1280, 12800];
import { WIDE_WGSL, WIDE_AIR } from './widefield.js';
import { GI_WGSL, GI_SHIM } from './giwgsl.js';
import { RL_BACK, RL_SHIM, RL_CORE, RL_SHADE, RL_ROW, RL_ROWS, FL_TILES } from './remap.js';
export const FL_ROWS = RL_ROW + RL_ROWS;
export const FL_MAP = { size: [FL_N * 2, FL_N * FL_TILES], format: 'rgba16float' };

const f = (v) => (+v).toFixed(5);

const BACKEND =
  /* wgsl */ `
fn flP(i: i32) -> vec4f { return ex_light_data(i); }
const FL_TEX = ${f(FL_N)};
fn flExt(lv: i32) -> f32 { let E = flP(1); return select(select(E.z, E.y, lv == 1), E.x, lv == 0); }
fn flTile(xz: vec2f, lv: i32, col: f32) -> vec4f {
  let e = flExt(lv);
  let uv = clamp(xz / e + 0.5, vec2f(0.5 / FL_TEX), vec2f(1.0 - 0.5 / FL_TEX));
  return textureSampleLevel(keyMap, linearSmp, vec2f((uv.x + col) * 0.5, (uv.y + f32(lv)) / 11.0), 0.0);
}
struct FlLand { a: vec4f, b: vec4f, tex: f32 };   // a: ground, ceiling, penumbra, sky vis ; b: canopy, canopy sun, bounce sun, mist
fn flLandAt(xz: vec2f) -> FlLand {
  let E = flP(1);
  let r = max(abs(xz.x), abs(xz.y)) * 2.0;
  var lv = 2;
  if (r < E.x) { lv = 0; } else if (r < E.y) { lv = 1; }
  var o: FlLand;
  let ex = flExt(lv);
  o.a = flTile(xz, lv, 0.0); o.b = flTile(xz, lv, 1.0); o.tex = ex / FL_TEX;
  let w = smoothstep(0.8, 0.98, r / ex);
  if (w > 0.0 && lv < 2) {
    o.a = mix(o.a, flTile(xz, lv + 1, 0.0), w); o.b = mix(o.b, flTile(xz, lv + 1, 1.0), w);
    o.tex = mix(o.tex, flExt(lv + 1) / FL_TEX, w);
  }
  return o;
}
fn flLandA(xz: vec2f) -> vec4f {
  let E = flP(1);
  let r = max(abs(xz.x), abs(xz.y)) * 2.0;
  var lv = 2;
  if (r < E.x) { lv = 0; } else if (r < E.y) { lv = 1; }
  var a = flTile(xz, lv, 0.0);
  let w = smoothstep(0.8, 0.98, r / flExt(lv));
  if (w > 0.0 && lv < 2) { a = mix(a, flTile(xz, lv + 1, 0.0), w); }
  return a;
}
fn flOn() -> f32 { return flP(0).x; }
// One tap, no blending between levels.
fn flLandF(xz: vec2f) -> vec4f {
  let E = flP(1); let r = max(abs(xz.x), abs(xz.y)) * 2.0;
  let a = r < E.x; let b = r < E.y;
  let e = select(select(E.z, E.y, b), E.x, a); let lv = select(select(2.0, 1.0, b), 0.0, a);
  let uv = clamp(xz / e + 0.5, vec2f(0.5 / FL_TEX), vec2f(1.0 - 0.5 / FL_TEX));
  return textureSampleLevel(keyMap, linearSmp, vec2f(uv.x * 0.5, (uv.y + lv) / 11.0), 0.0);
}
fn flLandFB(xz: vec2f) -> vec4f {
  let E = flP(1); let r = max(abs(xz.x), abs(xz.y)) * 2.0;
  let a = r < E.x; let b = r < E.y;
  let e = select(select(E.z, E.y, b), E.x, a); let lv = select(select(2.0, 1.0, b), 0.0, a);
  let uv = clamp(xz / e + 0.5, vec2f(0.5 / FL_TEX), vec2f(1.0 - 0.5 / FL_TEX));
  return textureSampleLevel(keyMap, linearSmp, vec2f(uv.x * 0.5 + 0.5, (uv.y + lv) / 11.0), 0.0);
}
// Broken shadows of trunks up-sun, in light space. The fade at the edges is baked in.
fn flAlpCeil(xz: vec2f) -> f32 { return flTile(xz, 2, 1.0).w; }
// Mist in the gaps between layers: x height of its top, y density.
fn flGap(xz: vec2f) -> vec2f { let uv = clamp(xz / 12000.0 + 0.5, vec2f(0.003), vec2f(0.997)); return textureSampleLevel(keyMap, linearSmp, vec2f(uv.x * 0.5, (uv.y + 3.0) / 11.0), 0.0).zw; }
// Light on the large masses of the range: x incidence of the key on the smoothed land, y its broad visibility.
fn flMass(xz: vec2f) -> vec2f { return flTile(xz, 3, 1.0).zw; }
fn flWideTile(uv: vec2f, col: f32) -> vec4f { let c = clamp(uv, vec2f(0.5 / FL_TEX), vec2f(1.0 - 0.5 / FL_TEX)); return textureSampleLevel(keyMap, linearSmp, vec2f((c.x + col) * 0.5, (c.y + 4.0) / 11.0), 0.0); }
fn flGobo(p: vec3f) -> f32 {
  if (flP(92).x > 0.0) { return rlMap(p).x; }
  let k = flP(0).w;
  if (k <= 0.0) { return 1.0; }
  let q = p - flP(9).xyz; let X = flP(35); let Y = flP(36);
  let uv = clamp(vec2f(dot(q, X.xyz) * X.w, dot(q, Y.xyz) * Y.w) + 0.5, vec2f(0.001), vec2f(0.999));
  let g = textureSampleLevel(keyMap, linearSmp, vec2f(uv.x, (min(uv.y, 1.0 - 0.5 / FL_TEX) + 3.0) / 11.0), 0.0).xy;
  let t = mix(g.x, g.y, flP(17).w);
  let R = flP(8).w;
  return mix(1.0, t, k * (1.0 - smoothstep(R * 0.6, R, abs(dot(q, frame.sunDir.xyz)))));
}
// Opening kept clear over the leap, from push-off to the powder above the impact. 0..1.
// Opening of sun around the fox in the wide shot. 0..1.
fn flPool(p: vec3f) -> f32 {
  let W = flP(61).x;
  if (W <= 0.0) { return 0.0; }
  let Q = flP(63); let F = vec2f(flP(7).w, flP(9).w); let o = p.xz - Q.xy;
  let e = vec2f(dot(o, vec2f(-F.y, F.x)), dot(o, F)) / max(Q.zw, vec2f(0.1));
  let e2 = dot(e, e);
  if (e2 > 1.6) { return 0.0; }
  // an uneven rim, as an opening between crowns has
  let n = textureSampleLevel(noiseTex, repeatSmp, p.xz / 23.0 + 0.4, 0.0).r - 0.5;
  return W * (1.0 - smoothstep(0.55, 0.95, sqrt(e2) + n * 0.7)) * (1.0 - smoothstep(1.5, 3.0, abs(p.y - flP(24).z)));
}
// The strip of ground the fox's own shadow falls on. x 1 inside it, y metres down-sun of the body.
fn flOwnShade(p: vec3f) -> vec2f {
  let F = flP(71);
  if (F.w <= 0.0) { return vec2f(0.0); }
  let q = p - F.xyz; let al = -dot(q, frame.sunDir.xyz);
  if (al < -1.0 || al > 14.0) { return vec2f(0.0); }
  let e = length(vec2f(dot(q, flP(35).xyz) / 0.95, dot(q, flP(36).xyz) / 0.6));
  return vec2f(F.w * (1.0 - smoothstep(0.8, 1.3, e)), al);
}
fn flHunt(p: vec3f) -> f32 {
  let O = flP(19);
  let q = p - O.xyz; let R = flP(20).x;
  if (O.w <= 0.0 || dot(q, q) > R * R * 1.5) { return flPool(p); }
  let H = flP(18); let L = frame.sunDir.xyz;
  let uv = (vec2f(dot(q, flP(35).xyz), dot(q, flP(36).xyz)) - H.xy) / H.zw;
  if (dot(uv, uv) > 3.0) { return flPool(p); }
  let n = textureSampleLevel(noiseTex, repeatSmp, uv * 0.35 + 0.2, 0.0).r - 0.5;
  let n2 = textureSampleLevel(noiseTex, repeatSmp, uv * vec2f(1.3, 0.4) + 0.6, 0.0).g - 0.5;
  let e = length(uv) + n * 0.6 + n2 * 0.5;
  let along = abs(dot(q, L));
  return max((1.0 - smoothstep(0.75, 1.15, e)) * (1.0 - smoothstep(R * 0.6, R, along)) * O.w, flPool(p));
}
` +
  RL_BACK +
  GI_WGSL +
  `
`;

const SHIM_BACKEND =
  /* wgsl */ `
fn flP(i: i32) -> vec4f {
  switch i {
    case 0: { return vec4f(0.0); }
    case 1: { return vec4f(160.0, 1280.0, 12800.0, 14.0); }
    case 2: { return vec4f(1.0, 1.0, 1.0, 0.6); }
    case 3: { return vec4f(skyIrradiance(vec3f(0.0, 1.0, 0.0)), 1.0); }
    case 4: { return vec4f(skyIrradiance(vec3f(0.0, -1.0, 0.0)), 1.0); }
    case 5: { return vec4f(0.00025, 0.002, 0.0, 0.0); }
    case 6: { return vec4f(0.05, 0.0, 1.0, 1.0); }
    case 7: { return vec4f(1.0, 1.0, 1.0, 0.0); }
    case 8: { return vec4f(0.1, 10.0, 5.0, 40.0); }
    case 16: { return vec4f(0.0, 1.0, 1.0, 1.0); }
    case 21: { return vec4f(1.0, 0.0, 0.0, 0.0); }
    case 23: { return vec4f(1000.0, 0.0, 0.6, 1.0); }
    case 25: { return vec4f(1.5, 1.0, 0.0, 0.6); }
    case 27: { return vec4f(0.0, 3.0, 10.0, 0.0); }
    case 32: { return vec4f(0.0, 0.0, 400.0, 1.0); }
    case 34: { return vec4f(1.0, 0.5, 0.0, 1.0); }
    case 28: case 29: case 37: { return vec4f(1.0, 1.0, 1.0, 0.0); }
    case 38: { return vec4f(1.0, 1.0, 1.0, 1.0); }
    default: { return vec4f(0.0); }
  }
}
struct FlLand { a: vec4f, b: vec4f, tex: f32 };
fn flLandAt(xz: vec2f) -> FlLand { var o: FlLand; o.a = vec4f(0.0, -1000.0, 1.0, 1.0); o.b = vec4f(0.0, 1.0, 0.5, 0.0); o.tex = 1.0; return o; }
fn flLandA(xz: vec2f) -> vec4f { return vec4f(0.0, -1000.0, 1.0, 1.0); }
fn flOn() -> f32 { return 0.0; }
fn flLandF(xz: vec2f) -> vec4f { return vec4f(0.0, -1000.0, 1.0, 1.0); }
fn flLandFB(xz: vec2f) -> vec4f { return vec4f(0.0, 1.0, 0.5, 0.0); }
fn flGobo(p: vec3f) -> f32 { return 1.0; }
fn flWideTile(uv: vec2f, col: f32) -> vec4f { return vec4f(0.0); }
fn flAlpCeil(xz: vec2f) -> f32 { return -1000.0; }
fn flGap(xz: vec2f) -> vec2f { return vec2f(-1000.0, 0.0); }
fn flMass(xz: vec2f) -> vec2f { return vec2f(0.0, 1.0); }
fn flPool(p: vec3f) -> f32 { return 0.0; }
fn flHunt(p: vec3f) -> f32 { return 0.0; }
fn flOwnShade(p: vec3f) -> vec2f { return vec2f(0.0); }
` +
  RL_SHIM +
  GI_SHIM;

const CORE =
  /* wgsl */ `
const FL_LW = vec3f(0.2126, 0.7152, 0.0722);
const FL_SNOW = 1.0; const FL_BARK = 3.0; const FL_ROCK = 4.0; const FL_LEAF = 0.5; const FL_TWIG = 0.6; const FL_GROUND = 5.0;
fn flLum(c: vec3f) -> f32 { return dot(c, FL_LW); }
fn flSat(c: vec3f, s: f32) -> vec3f { return max(mix(vec3f(flLum(c)), c, s), vec3f(0.0)); }
` +
  WIDE_WGSL +
  RL_CORE +
  `

// Height of the ground under xz, from the baked map.
fn flGround(xz: vec2f) -> f32 { return flLandA(xz).x; }

fn flCeil(a: vec4f, y: f32, bias: f32) -> f32 {
  let w = max(a.z, 0.02);
  return smoothstep(-w, w, y + bias - a.y);
}
// Sun passing the land itself (ridges, hills), at any distance.
fn flLandVis(p: vec3f) -> f32 {
  let k = flP(0).y;
  if (k <= 0.0) { return 1.0; }
  let a = flLandA(p.xz);
  return mix(1.0, flCeil(a, max(p.y, a.x), flP(17).x), k);
}
// Share of the lookup that lies beyond the shadow cascades.
fn flBeyond(p: vec3f) -> f32 { let s = frame.cascadeSplits.w; return smoothstep(s * 0.85, s, viewDepth(p)); }
// Sun through distant woods, broken into world-fixed flecks.
fn flFarCanopy(p: vec3f, l: FlLand) -> f32 {
  let k = flP(0).z;
  if (k <= 0.0) { return 1.0; }
  let h = max(p.y - l.a.x, 0.0) / max(flP(1).w, 1.0);
  var t = mix(l.b.y, 1.0, smoothstep(0.2, 1.1, h));
  let B = flP(16);
  if (B.x > 0.0 && t < 0.98) {
    let L = frame.sunDir.xyz; let ax = normalize(vec2f(-L.z, L.x));
    let q = vec2f(dot(p.xz, ax), dot(p.xz, L.xz) * clamp(L.y * 1.3, 0.14, 0.5) + p.y * 2.0) * B.y;
    let d = length(p - frame.camPos.xyz);
    let pxw = d * 2.0 * frame.resolution.w / abs(frame.proj[1][1]);
    let n1 = textureSampleLevel(noiseTex, repeatSmp, q * 0.012, 0.0).r;
    let n2 = textureSampleLevel(noiseTex, repeatSmp, q * 0.05 + 0.3, 0.0).g;
    let fine = 1.0 - smoothstep(0.3, 1.5, pxw);
    let n = (n1 - 0.5) * 2.2 + (n2 - 0.5) * 2.0 * fine;
    let amt = B.x * (1.0 - smoothstep(2.0, 8.0, pxw));
    t = mix(t, smoothstep(0.0, 1.0, saturate(t + n * 1.2 * (1.0 - abs(2.0 * t - 1.0) * 0.6))), amt);
  }
  return mix(1.0, t, k);
}
fn flKeyL(p: vec3f, l: FlLand) -> f32 {
  let P = flP(0);
  var v = mix(1.0, flCeil(l.a, max(p.y, l.a.x), flP(17).x * max(1.0, l.tex * 0.5)), P.y);
  let b = flBeyond(p);
  if (b > 0.0) { v *= mix(1.0, max(flFarCanopy(p, l), rlGap(p)), b); }
  return v * flGobo(p);
}
fn flKey(p: vec3f) -> f32 {
  let P = flP(0);
  if (P.x <= 0.0) { return 1.0; }
  var l: FlLand;
  if (flBeyond(p) > 0.0) { l = flLandAt(p.xz); } else {
    l.a = flLandA(p.xz);
    let E = flP(1); let r = max(abs(p.x), abs(p.z)) * 2.0;
    l.tex = select(select(E.z, E.y, r < E.y), E.x, r < E.x) / FL_TEX;
  }
  return flKeyL(p, l);
}
// The same for lookups made many times per pixel.
fn flKeyFast(p: vec3f) -> f32 {
  let P = flP(0);
  let a = flLandF(p.xz);
  var v = mix(1.0, flCeil(a, max(p.y, a.x), flP(17).x + 0.002 * max(abs(p.x), abs(p.z))), P.y * P.x);
  let b = flBeyond(p) * P.z * P.x;
  if (b > 0.0) {
    let h = max(p.y - a.x, 0.0) / max(flP(1).w, 1.0);
    v *= mix(1.0, max(mix(flLandFB(p.xz).y, 1.0, smoothstep(0.2, 1.1, h)), rlGap(p)), b);
  }
  return v * flGobo(p);
}

// ---- crowns ----
// 0 on the ground .. 1 up among the crowns.
fn flCrownW(p: vec3f, l: FlLand) -> f32 {
  let S = flP(24);
  let h = smoothstep(3.0, 11.0, p.y - l.a.x);
  if (h <= 0.0) { return 0.0; }
  let away = smoothstep(14.0, 40.0, length(p.xz - S.xy));
  return h * mix(S.w, 1.0, away);
}
// World-fixed variation from grove to grove, so a stand does not light as one sheet.
fn flGrove(p: vec3f) -> f32 {
  let L = frame.sunDir.xyz; let ax = normalize(vec2f(-L.z, L.x));
  let u = dot(p.xz, ax); let a = dot(p.xz, normalize(L.xz));
  // beams of low sun between groves: long along the sun, narrow across it
  let q = vec2f(u / 70.0, (p.y - a * L.y) / 60.0 + a / 900.0);
  let n = textureSampleLevel(noiseTex, repeatSmp, q, 0.0).r;
  let m = textureSampleLevel(noiseTex, repeatSmp, vec2f(u / 420.0, a / 1500.0) + 0.37, 0.0).g;
  let far = smoothstep(150.0, 600.0, length(p.xz - flP(24).xy));
  let v = mix((n - 0.5) * 3.2 + (m - 0.5) * 1.5, (m - 0.5) * 3.5, far);
  return smoothstep(-0.45, 0.45, v);
}
// Share of sun that reaches height p through the stand, from the baked map.
fn flStandSun(p: vec3f, l: FlLand) -> f32 {
  let h = max(p.y - l.a.x, 0.0) / max(flP(1).w, 1.0);
  let land = mix(1.0, flCeil(l.a, max(p.y, l.a.x), 1.0), flP(0).y);
  return land * mix(l.b.y, 1.0, smoothstep(0.1, 0.9, h));
}
// Opens the shade inside a stand: bare twigs pass more low sun than solid casters do.
fn flCrownOpen(p: vec3f, c: f32) -> f32 {
  let k = flP(21).z;
  if (k <= 0.0 || c > 0.99) { return c; }
  var l: FlLand; l.a = flLandF(p.xz);
  let w = flCrownW(p, l);
  if (w <= 0.0) { return c; }
  let g = mix(1.0, 0.35 + 1.3 * flGrove(p), flP(25).z);
  return mix(c, 1.0, saturate(k * w * g));
}
// 1 in the strip of near wood directly behind the arc of the leap, seen from the hunt camera.
fn flCalm(p: vec3f) -> f32 {
  let V = flP(33); let o = p.xz - flP(24).xy;
  let d = dot(o, V.xy); let s = abs(dot(o, vec2f(-V.y, V.x)) - V.z);
  let w = V.w * (1.0 + max(d, 0.0) / 14.0);
  let y = p.y - flP(24).z;
  var c = (1.0 - smoothstep(w * 0.6, w * 1.4, s)) * smoothstep(2.0, 5.0, d) * (1.0 - smoothstep(60.0, 160.0, d)) * (1.0 - smoothstep(2.0 + d * 0.06, 4.0 + d * 0.1, y));
  let W = flP(61);
  if (W.x > 0.0) {
    let Q = flP(63); let F = vec2f(flP(7).w, flP(9).w); let o2 = p.xz - Q.xy;
    let d2 = dot(o2, F); let w2 = Q.z * (1.0 + max(d2, 0.0) / 14.0);
    c = max(c, W.x * W.w * (1.0 - smoothstep(w2 * 0.7, w2 * 1.5, abs(dot(o2, vec2f(-F.y, F.x))))) * smoothstep(Q.w, Q.w + 6.0, d2) * (1.0 - smoothstep(80.0, 200.0, d2)) * (1.0 - smoothstep(2.0 + d2 * 0.05, 5.0 + d2 * 0.1, y)));
  }
  return c;
}
// Gain on direct sun for crowns at p. 1 on the ground.
fn flCrownGainL(p: vec3f, l: FlLand) -> vec3f {
  let K = flP(21);
  if (flOn() <= 0.0) { return vec3f(1.0); }
  let w = flCrownW(p, l);
  if (w <= 0.0) { return vec3f(1.0); }
  let v = normalize(p - frame.camPos.xyz);
  let fwd = saturate(dot(v, frame.sunDir.xyz));
  let g = max(mix(1.0, 0.3 + 1.4 * flGrove(p), flP(25).z), 0.1);
  let wm = flP(27).x; let t = vec3f(1.0 + wm * 0.4, 1.0 + wm * 0.4, max(1.0 - wm * 1.6, 0.1));
  let Y = flP(32); let dist = length(p.xz - flP(24).xy);
  let layer = mix(Y.w, 1.0 + Y.y, smoothstep(25.0, Y.z, dist));
  let calm = 1.0 - Y.x * flCalm(p);
  return mix(vec3f(1.0), t / dot(t, FL_LW) * K.x * g * layer * calm * (1.0 + K.w * fwd * fwd * 2.0), w);
}
fn flCrownGain(p: vec3f) -> vec3f { var l: FlLand; l.a = flLandF(p.xz); return flCrownGainL(p, l); }
// For crowns drawn after the occlusion pass: carries the gold of direct light itself.
fn flCrownSun(p: vec3f) -> vec3f { return frame.sunColor.rgb * flP(4).w * giDirect() * flCrownGain(p) * mix(vec3f(1.0), flP(28).rgb, flP(34).z); }
fn flCrownAmb(p: vec3f, n: vec3f) -> vec3f {
  let l = flLandAt(p.xz); let h = max(p.y - l.a.x, 0.0); let g = giFetch(p.xz, h);
  var a = vec3f(0.0);
  if (g.w > 0.0) { let e = giEval(g, n); a = giMix(e); }
  if (g.w < 1.0) { a = mix(flAmb0(p, n, l) * mix(vec3f(1.0), flP(29).rgb, flP(34).z), a, g.w); }
  return a * flP(3).w;
}
// Position among the ridges behind the stage: 0 up to the first, 1 at the second, 2 at the third and beyond.
fn flRidge(p: vec3f) -> f32 {
  let R = flP(53); let d = length(p.xz - flP(24).xy);
  return smoothstep(mix(R.y, R.z, 0.35), mix(R.y, R.z, 0.85), d) + smoothstep(mix(R.z, R.w, 0.3), mix(R.z, R.w, 0.9), d);
}
// Land behind the hunt. x how far into its layers p lies, y share of the warm light on its upper parts.
fn flBack(p: vec3f) -> vec2f {
  let B = flP(12);
  if (B.x + B.w <= 0.0) { return vec2f(0.0); }
  let S = flP(24); let o = p.xz - S.xy; let d = max(length(o), 1.0); let n0 = flP(8).x;
  if (d < n0 * 0.5) { return vec2f(0.0); }
  let deep = B.w * saturate(0.45 * smoothstep(0.95, 1.25, d / n0) + 0.55 * saturate(log2(d / n0) * 0.9) + 0.05);
  var top = 0.0;
  if (B.x > 0.0) {
    let V = flP(33).xy; let u = dot(o, vec2f(-V.y, V.x)) / d;
    let n = textureSampleLevel(noiseTex, repeatSmp, vec2f(u * 9.0, d / 2500.0) + 0.21, 0.0).r;
    let span = B.z - B.y;
    top = B.x * smoothstep(B.y, B.z, (p.y - S.z) / d + (n - 0.5) * span * 1.6) * smoothstep(n0 * 0.5, n0 * 0.9, d) * mix(0.55, 1.25, smoothstep(0.35, 0.65, n));
  }
  return vec2f(deep, top);
}
// Sun reaching the upper crowns behind the hunt; u runs up the tree.
fn flBackVis(p: vec3f, v: f32, u: f32) -> f32 {
  if (flP(12).x <= 0.0) { return v; }
  return max(v, saturate(flBack(p).y * smoothstep(0.3, 0.9, u) * 1.0));
}
// Share of that light carried as a broad fill through a conifer, so its tiers of boughs do not sharpen.
fn flBackFill(p: vec3f) -> f32 { if (flP(12).x <= 0.0) { return 0.0; } return saturate(flBack(p).y * 1.3); }
// Warmth drains from sunlit surfaces as they recede.
fn flDrainW(d: f32) -> f32 { return saturate(flP(70).x * saturate(log2(max(d, 50.0) / 50.0) / 5.0)); }
fn flDrain(p: vec3f) -> vec3f { return mix(vec3f(1.0), vec3f(0.8, 1.03, 1.32), flDrainW(length(p - frame.camPos.xyz))); }
var<private> flDw: f32 = 0.0;
fn flDrainAt(p: vec3f) { flDw = flDrainW(length(p - frame.camPos.xyz)); flWm = flWideMid(p); }
fn flDrained(c: vec3f) -> vec3f { return flWideWood(flSat(c, 1.0 - 0.6 * flDw) * mix(vec3f(1.0), vec3f(0.94, 1.0, 1.12), flDw), flWm); }
// Shade on wood near the camera is plainer than open snow shade and cools as it recedes.
fn flWoodTint(d: f32) -> vec3f { return mix(vec3f(1.0), vec3f(1.26, 1.0, 0.66), saturate(flP(72).w) * (1.0 - flP(52).w) * (1.0 - smoothstep(5.0, 11.0, log2(max(d, 1.0))))); }
// Broad, world-fixed variation of hue from grove to grove and slope to slope, so the middle distance is not one cast.
fn flPatch(p: vec3f) -> f32 {
  let n = textureSampleLevel(noiseTex, repeatSmp, p.xz / 900.0 + 0.41, 0.0).g;
  let m = textureSampleLevel(noiseTex, repeatSmp, p.xz / 260.0 + 0.73, 0.0).r;
  return smoothstep(0.38, 0.62, n * 0.6 + m * 0.4);
}
fn flPatchTint(p: vec3f, d: f32) -> vec3f {
  let k = flP(77).w * smoothstep(40.0, 150.0, d) * (1.0 - smoothstep(2500.0, 5000.0, d));
  if (k <= 0.0) { return vec3f(1.0); }
  return mix(vec3f(1.0), mix(vec3f(0.92, 1.0, 1.14), vec3f(1.12, 1.0, 0.82), flPatch(p)), k);
}
// Broken shade of the wood carried on behind the closer shots, past where the shadow maps end. 1 open .. 0 shaded.
fn flRearShade(p: vec3f) -> f32 {
  let L = frame.sunDir.xyz; let lh = normalize(L.xz + vec2f(1e-5, 0.0));
  let u = dot(p.xz, vec2f(-lh.y, lh.x)); let a = dot(p.xz, lh);
  let n1 = textureSampleLevel(noiseTex, repeatSmp, vec2f(u / 60.0, a / 400.0) + 0.29, 0.0).r;
  let n2 = textureSampleLevel(noiseTex, repeatSmp, vec2f(u / 320.0, a / 700.0) + 0.83, 0.0).g;
  return smoothstep(0.5, 0.62, n1 * 0.55 + n2 * 0.45);
}
// 1 where the lens of a closer shot blurs fine detail away.
fn flSoft(d: f32) -> f32 { let s = flP(76).z; return select(0.0, smoothstep(s, s + 8.0, d), s > 0.0); }
// Sun on crowns that light themselves and cap the shared gain. con 1 for needles.
fn flStandGain(p: vec3f, con: f32) -> vec3f {
  let A = flP(47); let B = flP(50);
  if (A.g <= 0.0) { return vec3f(1.0); }
  let r = flRidge(p);
  // the third ridge steps back from the second
  let g = mix(A.rgb, B.rgb, saturate(r)) * mix(vec3f(1.0), vec3f(0.9, 0.92, 1.0), saturate(flP(53).x * saturate(r - 1.0)));
  let k = mix(vec3f(1.0), vec3f(0.82, 0.84, 0.88), flP(20).w * smoothstep(60.0, 200.0, length(p.xz - flP(24).xy)));
  let bk = mix(vec3f(1.0), vec3f(0.6, 0.66, 0.78), flP(55).z * smoothstep(60.0, 250.0, length(p.xz - flP(24).xy)));
  flDrainAt(p);
  var o = mix(g, 1.0 + (g - 1.0) * B.w, saturate(con)) * k * bk * flDrain(p);
  if (flP(79).w > 0.0) { o *= mix(1.0, flP(79).w, smoothstep(25.0, 70.0, length(p - frame.camPos.xyz))); }
  let tp = flBack(p).y;
  return o * mix(vec3f(1.0), mix(vec3f(1.0, 0.95, 0.85), vec3f(2.6, 1.9, 1.15), saturate(con)), tp);
}
fn flStandAmb(p: vec3f) -> vec3f {
  let A = flP(47);
  if (A.g <= 0.0) { return vec3f(1.0); }
  let gw = giW(p.xz); if (gw >= 1.0) { return vec3f(1.0); }
  let r = saturate(flRidge(p));
  let d = length(p.xz - flP(24).xy);
  let first = 1.0 + flP(58).y * smoothstep(60.0, max(flP(53).y, 80.0), d);
  var o = mix(vec3f(A.w * first), flP(54).rgb, r) * mix(vec3f(1.0), vec3f(1.09, 0.965, 1.13), flP(17).y);
  if (flP(72).w > 0.0) { let dc = length(p - frame.camPos.xyz); o *= flWoodTint(dc) * flPatchTint(p, dc); if (flP(79).w > 0.0) { o *= mix(1.0, flP(79).w, smoothstep(25.0, 70.0, dc)); } }
  let B = flP(12);
  if (B.w > 0.0 && d > flP(8).x * 0.5) {
    // behind the hunt: the foot of each slope sits deeper, its upper ranks catch more sky
    let e = (p.y - flP(24).z) / d; let span = B.z - B.y;
    o *= mix(vec3f(1.0), mix(vec3f(0.9, 0.93, 1.03), vec3f(1.25, 1.25, 1.3), smoothstep(B.y - span, B.z, e)), saturate(B.w) * smoothstep(flP(8).x * 0.5, flP(8).x, d));
  }
  return mix(o, vec3f(1.0), gw);
}
// Direct light leaving bare winter twigs: drawn toward a muted rose brown, whatever gold it arrived with,
// and held well under sunlit snow. h is the height of the tree; young growth takes less. ice 1 for frost.
fn flTwig(c: vec3f, h: f32, ice: f32) -> vec3f {
  let K = flP(58); let F = flP(60);
  if (K.z <= 0.0) { return c; }
  let l0 = max(flLum(c), 1e-6);
  let l = l0 * mix(K.w, 1.0, smoothstep(5.0, 9.0, h));
  let x = l / mix(K.z, F.w, ice); let x2 = x * x;
  return flDrained(mix(c / l0, mix(F.rgb, vec3f(1.0), 0.3 * ice), flP(57).x)) * (l * inverseSqrt(sqrt(1.0 + x2 * x2)));
}
// Whole light leaving a crown: where sun outweighs sky the warmth is held to that of the usual mix.
fn flTwigMix(c: vec3f) -> vec3f {
  let l = max(flLum(c), 1e-6);
  let w = (c.r - c.b) / l;
  let k = saturate((w - 1.0) / max(w, 1e-3)) * flP(57).x;
  return mix(c, vec3f(l), k);
}
fn flHeroSun(p: vec3f) -> vec3f { let k = flP(59).w; return flCrownSun(p) * select(vec3f(1.0), flStandGain(p, 0.0) * k, k > 0.0); }
fn flCrownAlb(c: vec3f) -> vec3f { return flSat(c, select(1.0, flP(34).w, flP(34).w > 0.0)); }

// Sky visibility at p from terrain and canopy, 0..1.
fn flSkyL(p: vec3f, l: FlLand) -> f32 {
  let h = max(p.y - l.a.x, 0.0);
  let open = smoothstep(0.0, 1.0, h / max(flP(1).w * 1.2, 1.0)) * saturate(l.b.x * 3.0);
  let v = mix(l.a.w, max(l.a.w, 0.95), open);
  return mix(1.0, v, flP(2).z);
}
fn flSkyVis(p: vec3f) -> f32 { let l = flLandAt(p.xz); let g = giFetch(p.xz, max(p.y - l.a.x, 0.0)); return mix(flSkyL(p, l), saturate(g.q.z), g.w); }

// Radiance leaving the snow around p.
fn flBounceL(p: vec3f, l: FlLand) -> vec3f {
  let g = giFetch(p.xz, max(p.y - l.a.x, 0.3));
  if (g.w >= 1.0) { return giPre(giMix(giEval(g, vec3f(0.0, -1.0, 0.0))), 0.0); }
  if (g.w > 0.0) { return mix(flBounce0(p, l), giPre(giMix(giEval(g, vec3f(0.0, -1.0, 0.0))), 0.0), g.w); }
  return flBounce0(p, l);
}
fn flBounce0(p: vec3f, l: FlLand) -> vec3f {
  let up = flP(3).rgb;
  let sun = frame.sunColor.rgb * max(frame.sunDir.y, 0.03) / PI;
  let near = vec3f(0.88, 0.91, 0.95) * (sun * l.b.z + up * mix(1.0, l.a.w, flP(2).z));
  let h = max(p.y - l.a.x, 0.0);
  return mix(near, flP(4).rgb, 1.0 - exp(-h / 25.0)) * flP(2).y;
}
fn flBounce(p: vec3f) -> vec3f { return flBounceL(p, flLandAt(p.xz)); }

fn flMulti(v: f32, alb: vec3f) -> vec3f {
  let a = 2.0404 * alb - 0.3324; let b = -4.7951 * alb + 0.6417; let c = 2.7552 * alb + 0.6903;
  return max(vec3f(v), ((v * a + b) * v + c) * v);
}
// Indirect irradiance / pi arriving on a surface facing n: sky above, snow below.
fn flAmbL(p: vec3f, n: vec3f, l: FlLand) -> vec3f {
  let g = giFetch(p.xz + n.xz * 0.2, max(p.y - l.a.x, 0.0));
  if (g.w <= 0.0) { return flAmb0(p, n, l); }
  let a = giPre(giMix(giEval(g, n)), 0.0);
  if (g.w >= 1.0) { return a; }
  return mix(flAmb0(p, n, l), a, g.w);
}
fn flAmb0(p: vec3f, n: vec3f, l: FlLand) -> vec3f {
  let sh = skyIrradiance(n);
  let w = saturate(0.5 + 0.5 * n.y);
  let up = flP(3).rgb; let avg = max(flP(4).rgb, vec3f(1e-4));
  let vis = flSkyL(p, l);
  // what the land and trunks hide returns as dim light off them
  let sky = max(sh - (1.0 - w) * avg, up * w * 0.35) * flP(2).x;
  let hid = (1.0 - vis) * w;
  let bo = flBounce0(p, l);
  var a = sky * vis + bo * (1.0 - w) + hid * (bo * 0.45 + up * 0.1);
  let K = flP(21);
  if (K.y > 0.0) {
    // up in the crowns: open sky, and sunlight scattered on through the twigs around
    let cw = flCrownW(p, l);
    if (cw > 0.0) {
      let g = mix(1.0, 0.5 + flGrove(p), flP(25).z);
      let side = 0.6 + 0.8 * saturate(dot(n, frame.sunDir.xyz) * 0.5 + 0.5);
      let sc = frame.sunColor.rgb * (0.05 * side * g * mix(0.3, 1.0, flStandSun(p, l)));
      a += (up * 0.9 + sc * 0.6) * K.y * cw;
    }
  }
  return a;
}
// View of indirect light alone.
fn giView(p: vec3f, n: vec3f, l: FlLand, e: vec2f, w: f32, fur: bool, k: vec3f, far: vec3f) -> vec3f {
  if (fur) { return giCoat(n) * flP(94).w; }
  var a = giMix(e); if (w < 1.0) { a = mix(select(flAmb0(p, n, l), far, flP(95).w > 1.5), a, w); }
  return a * min(k, vec3f(2.0));
}
fn flAmbient(p: vec3f, n: vec3f, ao: f32) -> vec3f { return flAmbL(p, n, flLandAt(p.xz)) * ao * flP(3).w; }
fn flSunColor() -> vec3f { return frame.sunColor.rgb * flP(4).w; }

// Self-shadowing of relief finer than the shadow map, from cavity visibility (Chan 2018).
fn flMicro(nl: f32, ao: f32) -> f32 {
  let ap = 2.0 * ao * ao;
  return mix(1.0, saturate(abs(nl) + ap - 1.0), flP(2).w);
}

// ---- air ----
fn flOD(h0: f32, dy: f32, d: f32, k: f32) -> f32 {
  let a = exp(clamp(-k * h0, -30.0, 6.0));
  let x = clamp(k * dy, -30.0, 30.0);
  var i = 1.0 - 0.5 * x;
  if (abs(x) > 1e-3) { i = (1.0 - exp(-x)) / x; }
  return a * i * d;
}
// Optical depth of the air between camera and p: x clear air and haze, y low mist.
fn flAirOD(ro: vec3f, rd: vec3f, d: f32) -> vec2f {
  let A = flP(5); let B = flP(6);
  return vec2f(A.x * flOD(ro.y - A.z, rd.y * d, d, A.y), A.w * flOD(ro.y - B.y, rd.y * d, d, B.x));
}
const FL_RAY = vec3f(0.55, 1.0, 2.1);   // spectral shape of extinction in clear air, relative to green
const FL_AER = vec3f(0.9, 1.0, 1.15);   // winter aerosol
// Extinction split into clear air and aerosol.
fn flHazeT(od: f32, d: f32) -> vec3f {
  let r = min(od, 1.3e-5 * d);
  return exp(-(r * FL_RAY + (od - r) * FL_AER));
}
fn flAirTrans(od: vec2f) -> vec3f { return exp(-(od.x * FL_AER + vec3f(od.y))); }
// Dawn shaping of the sky: soft blue above, paling downward to a warm band on the horizon, strongest toward the sun.
// W.rgb warm horizon hue, U.rgb upper hue, U.w height of the warm band, flP(29).w reference luminance of the clear sky.
fn flDawn(c: vec3f, d: vec3f) -> vec3f {
  let W = flP(30); let U = flP(31);
  if (W.w <= 0.0) { return c; }
  let L = frame.sunDir.xyz;
  let az = dot(normalize(d.xz + vec2f(1e-5, 0.0)), normalize(L.xz));
  let toward = saturate(az * 0.5 + 0.5);
  let t2 = toward * toward;
  let el = max(d.y, 0.0);
  let hgt = U.w * mix(0.8, 1.2, t2);
  let band = exp(-el / hgt);
  let l = max(flLum(c), 1e-5);
  let hue0 = c / l;
  let warm = mix(vec3f(1.07, 0.99, 0.95), W.rgb, t2);
  let pale = mix(vec3f(0.92, 1.01, 1.2), vec3f(0.80, 1.02, 1.45), t2);
  let upper = mix(hue0, U.rgb, 0.85);
  let mid = mix(upper, pale, saturate(exp(-el / 0.2) * 1.6));
  let h = mix(mid, warm, saturate(band * 1.25));
  // brightness follows a designed falloff; the baked sky and its clouds modulate it
  let ref_ = max(flP(29).w, 1e-4);
  let want = ref_ * (0.85 + 0.95 * exp(-el / 0.22) + 0.25 * band * t2);
  let rel = clamp(l / ref_, 0.05, 20.0);
  let lum = want * pow(rel, 0.25);
  return mix(c, h / flLum(h) * lum, W.w);
}
// Radiance of an endless path through the air along rd.
fn flAirLight(rd: vec3f, vis: f32) -> vec3f {
  let B = flP(6); let C = flP(26);
  let hz = normalize(vec3f(rd.x, clamp(rd.y, 0.03, 0.5), rd.z));
  var sky = skyRadianceLod(hz, 3.0) * select(1.0, C.w, C.w > 0.0);
  let up = flP(3).rgb;
  // shaded air keeps the sky's share only
  let shade = select(up * vec3f(0.85, 0.97, 1.2) * 0.9, C.rgb, C.w > 0.0);
  if (C.w > 0.0) {
    let dawn = flDawn(sky / C.w, normalize(vec3f(rd.x, max(rd.y, 0.04), rd.z))) * C.w;
    let cool = shade / max(flLum(shade), 1e-5) * flLum(sky);
    sky = mix(cool, dawn, flP(34).y);
  }
  return mix(min(shade, sky), sky, saturate(mix(1.0, vis, B.z))) * flP(7).rgb * B.w;
}
// Radiance of thick mist. Lit mist stays within about three times its shaded value.
fn flMistLight(rd: vec3f, vis: f32, k: f32) -> vec3f {
  let c = dot(rd, frame.sunDir.xyz);
  let ph = mix(phaseHG(c, 0.6), 0.0796, 0.45);
  let amb = flP(3).rgb * 1.25 + flP(4).rgb * 0.25;
  var s = frame.sunColor.rgb * ph * k * vis;
  let cap = 2.2 * flLum(amb); let sl = flLum(s);
  s *= 1.0 / sqrt(1.0 + (sl / cap) * (sl / cap));
  return (amb + s) * mix(vec3f(1.0), flP(7).rgb, 0.6);
}
// Optical depth of the low air lying over the basin around the stage, and a point inside it.
fn flBasin(ro: vec3f, rd: vec3f, d: f32) -> vec4f {
  let M = flP(22); let N = flP(23);
  if (M.x <= 0.0) { return vec4f(ro, 0.0); }
  let o = ro.xz - flP(24).xy;
  let a = max(dot(rd.xz, rd.xz), 1e-6); let b = dot(o, rd.xz); let c0 = dot(o, o);
  // leave the clear disc around the stage, stop at the outer edge
  let di = b * b - a * (c0 - 900.0);
  var t0 = 0.0;
  if (di > 0.0) { let e = (-b + sqrt(di)) / a; if (c0 < 900.0) { t0 = max(e, 0.0); } }
  let dq = b * b - a * (c0 - 490000.0);
  if (dq <= 0.0) { return vec4f(ro, 0.0); }
  let t1 = min(d, (-b + sqrt(dq)) / a);
  if (t1 <= t0) { return vec4f(ro, 0.0); }
  let len = t1 - t0;
  let p0 = ro + rd * t0;
  // eases in over the first stretch
  let ease = len * len / (len + 30.0);
  var od = M.x * flOD(max(p0.y - M.z, -6.0), rd.y * len, ease, M.y);
  let pm = ro + rd * (t0 + len * 0.6);
  if (N.y > 0.0) {
    let q = pm.xz / 900.0 + vec2f(pm.y / 300.0, 0.0);
    let n = textureSampleLevel(noiseTex, repeatSmp, q, 0.0).r;
    let n2 = textureSampleLevel(noiseTex, repeatSmp, (ro + rd * (t0 + len * 0.25)).xz / 400.0 + 0.5, 0.0).g;
    od *= max(0.0, 1.0 + N.y * ((n - 0.5) * 2.6 + (n2 - 0.5) * 1.4));
  }
  od = N.w * (1.0 - exp(-od / N.w));
  return vec4f(pm, od);
}
struct FlAir { L: vec3f, T: vec3f };
// The visible dawn: apricot low down, rising through rose to a soft lavender. Returns hue and luminance.
fn flSkyDawn(d: vec3f, l: f32, cl: f32) -> vec3f {
  let V = flP(73);
  let az = dot(normalize(d.xz + vec2f(1e-5, 0.0)), normalize(frame.sunDir.xz));
  let tw = saturate(az * 0.5 + 0.5); let t2 = tw * tw;
  let el = max(d.y, 0.0) / (V.y * mix(0.8, 1.15, t2));
  let low = mix(vec3f(1.45, 0.94, 0.66), vec3f(1.8, 0.90, 0.36), t2);
  let rose = mix(vec3f(1.18, 0.95, 1.06), vec3f(1.34, 0.94, 0.78), t2);
  var h = mix(mix(low, rose, smoothstep(0.03, 0.17, el)), vec3f(0.86, 0.98, 1.6), smoothstep(0.13, 0.36, el));
  h = mix(h, vec3f(1.55, 0.88, 0.70), cl);
  h = max(mix(vec3f(flLum(h)), h, V.w), vec3f(0.02));
  h /= flLum(h);
  let ref_ = max(flP(29).w, 1e-4);
  return rlSky(h * (ref_ * V.z * (0.95 + 0.8 * exp(-el / 0.25) + 0.2 * t2 * exp(-el / 0.15)) * pow(clamp(l / ref_, 0.05, 20.0), 0.15) * (1.0 + 0.25 * cl)), d, cl);
}
// Optical depth of the one air curve at distance d. Knots double in distance from 10 m.
fn flCurve(d: f32) -> f32 {
  if (d < 10.0) { return flP(64).x * d * 0.1; }
  let x = min(log2(d * 0.1), 10.999); let i = i32(x); let j = i + 1;
  return mix(flP(64 + i / 4)[i % 4], flP(64 + j / 4)[j % 4], x - f32(i));
}
fn flCurveOD(ro: vec3f, rd: vec3f, d: f32) -> f32 {
  var od = flCurve(d);
  let A = flP(5); let y0 = flP(24).z;
  // thicker in the valley below, thinner over the heights
  let k = A.y;
  let hk = flOD(ro.y - y0, rd.y * d, 1.0, k);
  od *= mix(1.0, clamp(hk, 0.45, 1.8), flP(68).w);
  let p = ro + rd * d;
  // each ridge behind the stage carries a little more
  let RG = flP(53);
  if (RG.x > 0.0 && d > 100.0) { let rg = flRidge(p); od *= 1.0 + RG.x * flP(54).w * 0.25 * (0.4 * saturate(rg) + 0.6 * saturate(rg - 1.0)); }
  // between the layers of the range, and at its foot
  let ly = flP(58).x;
  if (ly > 0.0 && d > 800.0) {
    let Z = vec2f(flP(46).w, flP(56).w); let R = flP(46).x; let h0 = flP(45).w;
    let lay = saturate((d - Z.x) / max(Z.y - Z.x, 500.0));
    let foot = 1.0 - smoothstep(h0 - R * 0.5, h0 + R * 1.5, p.y);
    od *= 1.0 + ly * smoothstep(800.0, 2000.0, d) * (0.35 * lay + 0.1 * foot - 0.2);
  }
  // the upper faces stand clear of the lower air
  if (flP(79).y > 0.0 && d > 1200.0) { od *= 1.0 - flP(79).y * smoothstep(flP(45).w, flP(45).w + flP(46).x * 2.0, p.y) * smoothstep(1200.0, 2400.0, d); }
  return max(od, 0.0);
}
// Radiance of the air along rd at distance d: plain near the camera, cooler far off, warmer toward the sun.
fn flCurveL(rd: vec3f, d: f32, vis: f32) -> vec3f {
  let N = flP(67); let F = flP(68); let W = flP(69);
  var c = mix(N.rgb, F.rgb, smoothstep(1.0, 7.5, log2(max(d, 20.0) / 20.0)));
  let l = flLum(c);
  let cs = dot(rd, frame.sunDir.xyz);
  let tw = saturate(dot(normalize(rd.xz + vec2f(1e-5, 0.0)), normalize(frame.sunDir.xz)) * 0.5 + 0.5);
  let w = saturate(W.w * (0.25 + 0.75 * tw * tw) * (0.45 + 0.55 * vis) * (1.0 - 0.7 * smoothstep(300.0, 3000.0, d)));
  c = mix(c, W.rgb * l, w);
  let fw = saturate(cs); let f4 = fw * fw * fw * fw;
  return c * (mix(0.88, 1.06, vis) + 0.35 * f4 * f4 * vis);
}
` +
  WIDE_AIR +
  `
// The mist of the wood lies in front of whatever air is behind it.
fn rlMistOver(a: FlAir, ro: vec3f, rd: vec3f, d: f32) -> FlAir {
  var o = a;
  let m = rlMist(ro, rd, d);
  if (m.x > 0.0) { let t = exp(-m.x); o.L = a.L * t + rlMistL(rd, m.y) * (1.0 - t); o.T = a.T * t; }
  return o;
}
fn flAirAt(ro: vec3f, rd: vec3f, d: f32) -> FlAir { return rlMistOver(flAirFar(ro, rd, d), ro, rd, d); }
fn flAirFar(ro: vec3f, rd: vec3f, d: f32) -> FlAir {
  let wk = flP(80).x;
  if (wk > 0.0 && d > 40.0 && flP(67).w > 0.0) {
    let od0 = min(flCurve(d), flP(67).w);
    let c0 = flCurveL(rd, d, 1.0);
    var w = flWideAir(ro, rd, d, od0, c0);
    if (wk < 1.0) { let b = flAirAt0(ro, rd, d); w.T = mix(b.T, w.T, wk); w.L = mix(b.L, w.L, wk); }
    return w;
  }
  return flAirAt0(ro, rd, d);
}
fn flAirAt0(ro: vec3f, rd: vec3f, d: f32) -> FlAir {
  var o: FlAir;
  let cap = flP(67).w;
  if (cap <= 0.0) {
    let od0 = flAirOD(ro, rd, d); o.T = flAirTrans(od0); o.L = flAirLight(rd, 1.0) * (1.0 - o.T); return o;
  }
  var od = flCurveOD(ro, rd, d);
  let p = ro + rd * d;
  let M = flP(70);
  // low air and valley mist thicken the curve where they lie, by a bounded share
  var low = 0.0;
  if (M.z > 0.0 && d > 15.0) {
    let A = flP(5); let B = flP(6); let V = flP(22);
    let pm = ro + rd * (d * 0.7);
    var m = A.w * exp(clamp(-B.x * (pm.y - B.y), -20.0, 1.5)) * d;
    if (V.x > 0.0) {
      let len = min(d, max(length(p.xz - flP(24).xy) - 20.0, 0.0));
      m += V.x * exp(clamp(-V.y * max(pm.y - V.z, -8.0), -20.0, 1.5)) * len * len / (len + 40.0);
    }
    low = M.z * (1.0 - exp(-m / max(od * 1.5 + 0.02, 1e-3)));
    // thinner where it would lie over the foot of the range
    if (flP(79).z > 0.0) { low *= mix(1.0, flP(79).z, smoothstep(1000.0, 3000.0, d)); }
    od *= 1.0 + low;
  }
  var mist = 0.0;
  let mk = flP(11).w;
  if (mk > 0.0 && d > 400.0) {
    let g = flGap(p.xz);
    let th = 15.0 + d * 0.015;
    mist = g.y * smoothstep(-th * 0.6, th, g.x - p.y);
    if (mist > 0.01) {
      let V = flP(33).xy;
      let q = vec2f(dot(p.xz, vec2f(-V.y, V.x)) + dot(p.xz, V) * 0.5, p.y);
      let n = textureSampleLevel(noiseTex, repeatSmp, q / vec2f(2400.0, 700.0) + vec2f(frame.camPos.w * 0.0003, 0.3), 0.0).r;
      mist *= mk * 0.6 * smoothstep(0.28, 0.65, n + (mist - 0.5) * 0.4);
    }
  }
  od += mist;
  if (flP(98).w > 0.0) { od *= rlAirKeep(d); }
  // a soft ceiling keeps contrast inside every layer
  let k0 = cap * 0.7;
  if (od > k0) { let e = cap - k0; od = k0 + e * (1.0 - exp(-(od - k0) / e)); }
  // share of the path in sunlight
  let q = ro + rd * (d * 0.8); let a = flLandF(q.xz);
  let vis = mix(1.0, flCeil(a, max(q.y, a.x), 4.0 + d * 0.02), flP(0).y * flP(6).z);
  var c = flCurveL(rd, d, vis) * (1.0 + 0.5 * saturate(mist));
  if (d > 100.0 && flP(77).w > 0.0) { c *= mix(vec3f(1.0), flPatchTint(p, d), 0.7); }
  // far land lying on the horizon melts into the sky behind it
  let hz = M.w * rlHorizon(d, rd.y);
  if (hz > 0.0) {
    let ref_ = flP(29).w;
    let sk = flSkyDawn(normalize(vec3f(rd.x, max(rd.y, 0.002), rd.z)), ref_ * 1.6, 0.0) * flP(74).x;
    c = mix(c, sk, hz); od = mix(od, 3.0, hz * hz);
  }
  let t = exp(-od);
  o.T = vec3f(t); o.L = c * (1.0 - t);
  return o;
}
// The same for geometry on or beside the stage.
fn flAirNearAt(ro: vec3f, rd: vec3f, d: f32) -> FlAir {
  var o: FlAir;
  if (flP(67).w > 0.0) {
    let t = exp(-flCurve(d));
    o.T = vec3f(t); o.L = flCurveL(rd, d, 1.0) * (1.0 - t);
    return rlMistOver(o, ro, rd, d);
  }
  let od2 = flAirOD(ro, rd, d);
  let od = od2.x + od2.y;
  let C = flP(26);
  let up = flP(3).rgb;
  let shade = select(up * vec3f(0.85, 0.97, 1.2) * 0.9, C.rgb, C.w > 0.0);
  let sky = skyRadianceLod(normalize(vec3f(rd.x, clamp(rd.y, 0.03, 0.5), rd.z)), 3.0) * select(1.0, C.w, C.w > 0.0);
  let air = mix(shade / max(flLum(shade), 1e-5) * flLum(sky), sky, saturate(flP(34).y)) * flP(7).rgb * flP(6).w;
  let t = exp(-od);
  o.T = vec3f(t); o.L = air * (1.0 - t);
  return o;
}
fn flAirNear(c: vec3f, p: vec3f) -> vec3f {
  let ro = frame.camPos.xyz; let v = p - ro; let d = max(length(v), 1e-3);
  let a = flAirNearAt(ro, v / d, d);
  return c * a.T + a.L;
}
fn flAirT(p: vec3f) -> f32 {
  let ro = frame.camPos.xyz; let v = p - ro; let d = max(length(v), 1e-3); let rd = v / d;
  if (flP(80).x > 0.0 && d > 40.0 && flP(67).w > 0.0) { return flAirAt(ro, rd, d).T.g; }
  if (flP(67).w > 0.0) { return exp(-min(flCurveOD(ro, rd, d) * rlAirKeep(d), flP(67).w) - rlMist(ro, rd, d).x); }
  let od = flAirOD(ro, rd, d);
  return exp(-(od.x + od.y + flBasin(ro, rd, d).w));
}
// Only for colour drawn after the air pass (transparents). Opaque surfaces get air automatically.
fn flAir(c: vec3f, p: vec3f) -> vec3f {
  let ro = frame.camPos.xyz; let v = p - ro; let d = max(length(v), 1e-3);
  let a = flAirAt(ro, v / d, d);
  return c * a.T + a.L;
}
// Compresses the excess of sun on faces turned toward a low sun, keeping their order. x is irradiance / pi-free N.L.
fn flRoll(x: f32) -> f32 {
  let k = flP(25).x; let ly = max(frame.sunDir.y, 0.06); let f0 = (0.6 * ly + 0.4 * (ly + 0.3) / 1.3) * 1.15;
  if (k <= 0.0 || x <= f0) { return x; }
  return f0 * exp2(k * tanh(log2(x / f0) / k));
}
// First sun on high far ground: warmer light above, cooler shade below. x direct gain, then ambient gain.
fn flPeakW(p: vec3f, d: f32) -> f32 { return smoothstep(900.0, 2200.0, d) * flP(39).w; }
fn flPeakSun(p: vec3f, d: f32) -> vec3f {
  let A = flP(37); let h = smoothstep(A.w, A.w + flP(38).w, p.y);
  return mix(vec3f(1.0), A.rgb * mix(0.8, 1.15, h), flPeakW(p, d));
}
fn flPeakShade(p: vec3f, d: f32) -> vec3f {
  let A = flP(38); let h = smoothstep(flP(37).w, flP(37).w + A.w, p.y);
  return mix(vec3f(1.0), A.rgb * mix(0.85, 1.1, h), flPeakW(p, d));
}
// First sun on the upper faces of high far ground. x weight of the treatment, y light arriving on normal n.
fn flAlpW(p: vec3f) -> f32 {
  let A = flP(44);
  if (A.w <= 0.0) { return 0.0; }
  let h0 = flP(45).w;
  return A.w * smoothstep(h0, h0 + flP(46).x, p.y) * smoothstep(1000.0, 1800.0, length(p.xz - flP(24).xy));
}
fn flAlpLitV(p: vec3f, ng: vec3f, n: vec3f, own: f32) -> f32 {
  let K = flP(44).xyz; let Q = flP(56); let bd = flP(8).z;
  var g = dot(ng, K); var d = dot(n, K);
  // under the true sun the finer shadow of the land itself adds its edges
  var vis = mix(smoothstep(-30.0 - 40.0 * bd, 20.0, p.y + 20.0 + 25.0 * bd - flAlpCeil(p.xz)), own, max(Q.x, 0.0));
  // under a swung key, shadows of nearby ribs finer than that ceiling
  if (Q.x < 0.0) { vis *= 1.0 + Q.x * (0.92 - own); }
  // a few large shapes: the mass of each face decides, ribs and couloirs ride on it
  let ms = flP(70).y; var mm = vec2f(0.0, 1.0);
  if (ms > 0.0) {
    let m = flMass(p.xz);
    let rel = d - g; let rib = g - m.x;
    g = mix(g, m.x + rib * 0.35, ms); d = mix(d, m.x + rib * 0.45 + rel * 0.6, ms);
    vis = mix(vis, mix(smoothstep(0.3, 0.7, m.y), vis, 0.3), ms); mm = m;
  }
  let gate = smoothstep(-0.08 - 0.1 * bd, 0.12 - 0.04 * bd, g);
  // raking response: faces turned to the key burn, grazing ones fall away, so ribs stand off their couloirs
  let x = max(mix(g, d, 0.75) + 0.04 + 0.06 * bd, 0.0) * Q.z;
  let soft = 1.0 - exp(-x * 1.8);
  // with reach, grazing faces of the body hold a share of the light while the order of the faces stays
  let rake = mix(1.7 * smoothstep(0.02, 1.4, x), 1.75 * (1.0 - exp(-1.5 * x * (0.6 + 0.4 * min(x, 1.5)))), bd);
  // the highest faces burn brightest
  let up = mix(mix(0.8, 0.92, bd), 1.25, smoothstep(flP(45).w, flP(45).w + flP(46).x * 2.2, p.y));
  var o = vis * gate * mix(soft, rake, Q.y) * up;
  // inside a lit mass the light holds together; outside it only the odd rib catches
  if (ms > 0.0) { let big = smoothstep(-0.05, 0.25, mm.x); o = mix(o, mix(o * 0.6, max(o, 0.65 * up * smoothstep(0.3, 0.7, mm.y) * smoothstep(-0.25, 0.1, dot(ng, K))), big), ms * 0.7); }
  return flWideLit(p, ng, n, o, vis);
}
// Shade inside the couloirs of high ground: hollows and faces turned from the key sink deeper and cooler.
fn flAlpShade(p: vec3f, ng: vec3f, hollow: f32, lit: f32) -> vec3f {
  let k = flP(57).y;
  var away = saturate(0.6 - dot(ng, flP(44).xyz) * 1.5);
  if (flP(70).y > 0.0) { away = mix(away, saturate(0.6 - flMass(p.xz).x * 2.0), flP(70).y); }
  let v = 1.0 - k * saturate(hollow * 1.3 + away * 0.6) * (1.0 - saturate(lit));
  return mix(vec3f(0.9, 0.98, 1.16), vec3f(1.0), v) * v * flWideShade(p);
}
// Open shade on the high faces, lifted so it stays about two stops under the lit snow.
fn flAlpFill(lit: f32) -> vec3f { let k = flP(8).y; return mix(vec3f(k) * mix(vec3f(1.0), vec3f(1.3, 1.02, 0.6), saturate(k - 1.0)), vec3f(1.0), saturate(lit)); }
// Light of the high faces as it leaves the occlusion pass, which multiplies far sunlit ground by flAlpPost.
fn flAlpPost(p: vec3f) -> vec3f {
  let d = length(p - frame.camPos.xyz); let Y = flP(32);
  return flP(28).rgb * (1.0 + Y.y * smoothstep(120.0, Y.z, d)) * flPeakSun(p, d);
}
// Rock under the same light, in proportion to its albedo. The light on it is plainer than on snow.
fn flAlpRock(p: vec3f, alb: vec3f, lit: f32) -> vec3f {
  let G = max(flAlpPost(p), vec3f(1e-3));
  let c = flP(45).rgb * G; let l = max(flLum(c), 1e-6);
  return alb / 0.85 * mix(c / l, vec3f(1.6, 1.0, 0.25), 0.85) / G * (l * lit * flP(46).y);
}
fn flAlpLit(p: vec3f, ng: vec3f, n: vec3f) -> f32 { return flAlpLitV(p, ng, n, select(smoothstep(-40.0, 30.0, p.y + 25.0 - flAlpCeil(p.xz)), 0.92, flP(56).x < 0.0)); }
// Sunlit snow slopes far off stay under the level of the high faces, keeping their order.
fn flFarHold(c: vec3f, p: vec3f) -> vec3f {
  let cap = flP(57).w;
  if (cap <= 0.0) { return c; }
  let w = smoothstep(150.0, 600.0, length(p.xz - flP(24).xy));
  if (w <= 0.0) { return c; }
  // untouched up to the knee, then a long shoulder
  let l = max(flLum(c), 1e-5); let x = l / cap;
  if (x <= 0.8) { return c; }
  let e = x - 0.8;
  return c * mix(1.0, (0.8 + e / (1.0 + e / 1.2)) / x, w);
}
// Airborne snow in sunlight takes the colour of the sunlit ground under it and stays near its brightness.
fn flSpray(c: vec3f, vis: f32) -> vec3f {
  let S = flP(49);
  if (S.w <= 0.0) { return c; }
  let l = max(flLum(c), 1e-5); let ref_ = flP(46).z;
  let k0 = ref_ * 1.4;
  let held = select(l, k0 + (l - k0) / (1.0 + (l - k0) / (ref_ * 0.8)), l > k0);
  let w = S.w * saturate(vis) * smoothstep(0.3, 0.8, l / max(ref_, 1e-4));
  return mix(c / l, S.rgb, w) * mix(l, held, S.w);
}
// Broad forward sheen of low sun on snow.
fn flSheen(n: vec3f, v: vec3f) -> f32 {
  let L = frame.sunDir.xyz;
  let r = reflect(-v, n);
  let c = saturate(dot(r, L));
  let g = 1.0 - saturate(dot(n, v));
  return (c * c * c * c * 0.6 + pow(c, 24.0) * 0.8) * (0.4 + g * g) * flP(39).x;
}
`;

const SHADE =
  /* wgsl */ `
// ---- cascades ----
fn flTap(ci: i32, p: vec3f, n: vec3f, rot: f32, taps: i32) -> f32 {
  let texel = frame.cascadeTexel[ci]; let L = frame.sunDir.xyz;
  let nl = saturate(dot(n, L)); let sn = sqrt(1.0 - nl * nl);
  let M = frame.shadowMat[ci];
  let sp = M * vec4f(p + n * texel * (0.8 + 1.6 * sn) + L * texel * 0.5, 1.0);
  let uv = sp.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.001)) || any(uv > vec2f(0.999)) || sp.z <= 0.0) { return -1.0; }
  let dim = f32(textureDimensions(shadowMap).x);
  let z = sp.z + texel * 0.6 / frame.cascadeDepth[ci];
  // receiver plane slope keeps wide kernels off the surface at grazing light
  let r0 = vec3f(M[0].x, M[1].x, M[2].x); let r1 = vec3f(M[0].y, M[1].y, M[2].y); let r2 = vec3f(M[0].z, M[1].z, M[2].z);
  let s0 = dot(r0, r0); let s1 = dot(r1, r1); let s2 = dot(r2, r2);
  let gz = sqrt(s2) / max(dot(n, r2) / sqrt(s2), 0.15);
  let dz = clamp(vec2f(-2.0 * dot(n, r0) / s0, 2.0 * dot(n, r1) / s1) * gz, vec2f(-8.0), vec2f(8.0));
  let rad = max(frame.params.x, 1.0) / dim;
  var s = 0.0;
  let cs = cos(rot); let si = sin(rot);
  for (var i = 0; i < taps; i++) {
    let a = f32(i) * 2.39996; let r = sqrt((f32(i) + 0.5) / f32(taps)) * rad;
    let o0 = vec2f(cos(a), sin(a)) * r; let o = vec2f(o0.x * cs - o0.y * si, o0.x * si + o0.y * cs);
    s += textureSampleCompareLevel(shadowMap, shadowSmp, uv + o, ci, z + dot(dz, o));
  }
  return s / f32(taps);
}
fn flCasc(p: vec3f, n: vec3f, px: vec2f, taps: i32) -> f32 {
  let vd = viewDepth(p);
  var ci = cascadeIndex(vd);
  let rot = fract(52.9829189 * fract(dot(px + 5.588238 * (frame.misc.x % 64.0), vec2f(0.06711056, 0.00583715)))) * TAU;
  var s = -1.0; var t = 0.0;
  for (var k = 0; k < 5; k++) {
    if (ci > 3) { break; }
    let v = flTap(ci, p, n, rot, select(taps, 4, s >= 0.0));
    if (s >= 0.0) { if (v >= 0.0) { s = mix(s, v, t); } break; }
    if (v >= 0.0) {
      s = v; let split = frame.cascadeSplits[ci];
      if (ci == 3) { s = mix(s, 1.0, smoothstep(split * 0.85, split, vd)); break; }
      t = saturate((vd - split * 0.88) / (split * 0.12));
      if (t <= 0.0) { break; }
    }
    ci++;
  }
  return select(s, 1.0, s < 0.0);
}
// Over the leap, shade from distant casters is lifted; shade from anything within a few metres stays.
fn flLift(p: vec3f, c: f32) -> f32 {
  if (c > 0.99) { return c; }
  let h = flHunt(p);
  if (h <= 0.0) { return c; }
  let own = flOwnShade(p);
  let q = p + frame.sunDir.xyz * mix(4.0, max(4.0, own.y + 1.5), step(0.01, own.x));
  var ci = cascadeIndex(viewDepth(q));
  let sp = frame.shadowMat[ci] * vec4f(q, 1.0); let uv = sp.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return c; }
  let far = 1.0 - textureSampleCompareLevel(shadowMap, shadowSmp, uv, ci, sp.z);
  return max(c, h * far);
}
// Cheaper opening for particles and many-tap lookups.
fn flHuntF(p: vec3f) -> f32 {
  let O = flP(19); let q = p - O.xyz; let R = flP(20).x;
  let H = flP(18);
  let uv = (vec2f(dot(q, flP(35).xyz), dot(q, flP(36).xyz)) - H.xy) / max(H.zw, vec2f(0.1));
  return (1.0 - smoothstep(0.5, 1.3, dot(uv, uv))) * (1.0 - smoothstep(R * 0.6, R, abs(dot(q, frame.sunDir.xyz)))) * O.w;
}
` +
  RL_SHADE +
  `
fn flLiftF(p: vec3f, c: f32) -> f32 {
  if (flP(92).x > 0.0 && c < 0.99) { return rlOpen(p, c, rlGapT(p)); }
  let q0 = p - flP(19).xyz; let R = flP(20).x;
  if (c > 0.99 || (dot(q0, q0) > R * R && flPool(p) <= 0.0)) { return c; }
  return flLift(p, c);
}
fn flMedia(p: vec3f, c: f32) -> f32 {
  let P = flP(0); let a = flLandF(p.xz);
  if (flP(92).x > 0.0) { let m = rlMap(p); return max(c, max(flHuntF(p), max(m.y * 0.8, m.z * flP(115).x))) * mix(1.0, flCeil(a, max(p.y, a.x), flP(17).x), P.y * P.x) * m.x; }
  return max(c, flHuntF(p)) * mix(1.0, flCeil(a, max(p.y, a.x), flP(17).x), P.y * P.x) * flGobo(p);
}
// Full sun visibility: shadow cascades near, land and distant woods everywhere.
fn flSunVis(p: vec3f, n: vec3f, px: vec2f) -> f32 {
  let k = flKey(p);
  if (k <= 0.001) { return 0.0; }
  return k * flLiftF(p, flCasc(p, n, px, select(6, 4, flP(34).x < 0.75)));
}
// One or two taps, for vertex shaders, twigs and particles.
fn flSunVisCheap(p: vec3f) -> f32 { return flSunVisW(p, 0.0); }
// The same averaged over a disc of radius rad metres across the sun, for stems lit once per segment.
fn flSunVisW(p: vec3f, rad: f32) -> f32 {
  let k = flKeyFast(p);
  if (k <= 0.001) { return 0.0; }
  var ci = cascadeIndex(viewDepth(p));
  for (var i = 0; i < 4; i++) {
    if (ci > 3) { break; }
    let sp = frame.shadowMat[ci] * vec4f(p, 1.0);
    let uv = sp.xy * vec2f(0.5, -0.5) + 0.5;
    if (all(uv > vec2f(0.001)) && all(uv < vec2f(0.999)) && sp.z > 0.0) {
      let tx = 1.0 / f32(textureDimensions(shadowMap).x);
      let o = max(1.2, rad / max(frame.cascadeTexel[ci], 1e-5)) * tx;
      let n = select(2, 6, rad > 0.0); var s = 0.0;
      for (var j = 0; j < n; j++) {
        let a = f32(j) * 2.39996 + 0.46;
        s += textureSampleCompareLevel(shadowMap, shadowSmp, uv + select(vec2f(1.0, 0.5) * (1.0 - 2.0 * f32(j)), vec2f(cos(a), sin(a)) * sqrt((f32(j) + 0.5) / 6.0), n > 2) * o, ci, sp.z);
      }
      s /= f32(n);
      if (flP(92).x > 0.0 && s < 0.99) { s = rlOpen(p, s, rlGapT(p)); }
      return k * mix(flCrownOpen(p, max(s, max(flHuntF(p), flPool(p)))), 1.0, flBeyond(p));
    }
    ci++;
  }
  return k;
}

// ---- surfaces ----
struct FlSurf {
  p: vec3f, n: vec3f, ng: vec3f, albedo: vec3f,
  rough: f32, ao: f32, f0: f32, trans: f32, snow: f32, vis: f32, wrap: f32,
};
struct FlOut { color: vec3f, direct: vec3f, ambient: vec3f, vis: f32 };
fn flSurf(p: vec3f, n: vec3f, albedo: vec3f) -> FlSurf {
  var s: FlSurf; s.p = p; s.n = n; s.ng = n; s.albedo = albedo;
  s.rough = 0.8; s.ao = 1.0; s.f0 = 0.04; s.trans = 0.0; s.snow = 0.0; s.vis = 1.0; s.wrap = 0.0;
  return s;
}
fn flF(f0: f32, c: f32) -> f32 { let m = saturate(1.0 - c); let m2 = m * m; return f0 + (1.0 - f0) * m2 * m2 * m; }
fn flSpec(n: vec3f, v: vec3f, l: vec3f, rough: f32, f0: f32) -> f32 {
  let h = normalize(v + l); let nl = max(dot(n, l), 1e-4); let nv = max(dot(n, v), 1e-3); let nh = saturate(dot(n, h));
  let a = max(rough * rough, 0.01); let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0;
  let D = a2 / (PI * d * d);
  let V = 0.5 / max(nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2), 1e-4);
  return min(D * V * flF(f0, dot(v, h)) * nl, 8.0);
}
// Rough diffuse (energy-preserving Oren-Nayar fit), times N.L, divided by pi.
fn flDiff(n: vec3f, v: vec3f, l: vec3f, rough: f32, nl: f32) -> f32 {
  let nv = max(dot(n, v), 0.02);
  let s = dot(l, v) - nl * nv;
  let st = select(s, s / max(max(nl, nv), 0.05), s > 0.0);
  let A = 1.0 / (1.0 + 0.2878 * rough);
  return max(nl, 0.0) * A * (1.0 + rough * st) / PI;
}
// Snow response (fitted to a Monte Carlo reference), times N.L.
fn flSnowBRDF(n: vec3f, l: vec3f, v: vec3f) -> vec3f {
  let nb = select(n, normalize(n + l * (0.12 - dot(n, l))), dot(n, l) < 0.12);
  let di = dot(nb, l); let dv = dot(nb, v);
  let I = clamp(di, 0.04, 1.0); let O = clamp(dv, 0.04, 1.0);
  let H = clamp(dot(l, v) - di * dv, -1.0, 1.0);
  let T = max(1.0 + H + I * O, 0.0); let D1 = 0.0214583 + T; let io = vec2f(I, O);
  let R = 1.0 - 0.853689 / (1.0 + io * (1.55898 + 6.79719 * io)); let S = I + O;
  let nf = -0.0566573 / (I + 0.1) + 1.37313 + I * (-0.562924 + 0.308677 * I);
  let F = nf * ((0.0946763 * inverseSqrt(D1) / D1 + 0.269462 / (0.103356 + T)) / (S + 0.188658) + 1.15 * R.x * R.y);
  let G = (0.944918 + 0.127841 * I) * (0.937358 + (0.478442 * I - 0.220266) * (O - 0.6667) + H * ((0.0682704 * H * H * H + 0.258476) / (S + 0.063806) - 0.485782 / (0.3 + T)));
  let Lo = (0.499938 + I + 0.1576 * (1.0 - I)) * (0.428571 + 0.857143 * O);
  var b = max(vec3f(mix(F, G, 0.8)) - vec3f(0.0224834, 0.0151269, 0.0103259) * Lo, vec3f(0.0));
  let x = max(b - 1.0, vec3f(0.0));
  b = min(b, vec3f(1.0)) + x / (1.0 + x);
  return b / PI;
}

fn flLightV(s: FlSurf, v: vec3f, vis: f32, l: FlLand) -> FlOut {
  let L = frame.sunDir.xyz; let E = flSunColor(); let B = flP(16);
  let nl = dot(s.n, L); let ngl = dot(s.ng, L);
  let term = smoothstep(-0.12 - s.wrap * 0.5, 0.12, ngl);
  var o: FlOut; o.vis = vis * s.vis;
  var d = vec3f(0.0);
  if (o.vis > 0.001) {
    let mic = mix(flMicro(nl, s.ao), 1.0, s.snow * 0.7);
    let sh = o.vis * term * mic;
    if (s.snow < 0.999) {
      let w = s.wrap;
      var df = flDiff(s.n, v, L, s.rough, nl);
      if (w > 0.0) { df = max(df, saturate((nl + w) / (1.0 + w)) / ((1.0 + w) * PI)); }
      d = (s.albedo * (df / (1.0 + df * 1.2)) + vec3f(flSpec(s.n, v, L, s.rough, s.f0) * B.z * step(0.0, nl))) * sh;
      if (s.trans > 0.0) {
        let back = pow(saturate(dot(v, -L) * 0.8 + 0.2), 4.0) * (1.0 + flP(39).y);
        d += s.albedo * s.albedo * (s.trans * B.w * o.vis * (saturate(0.3 - nl) * 0.5 + back * 0.8) / PI) * 2.0;
      }
    }
    if (s.snow > 0.001) {
      // the same response the ground uses
      let gate = smoothstep(-0.03, 0.08, ngl);
      let wg = mix(max(ngl, 0.0), max((ngl + 0.3) / 1.3, 0.0) * gate, 0.4); let w0 = flRoll(wg);
      let irr = max(mix(mix(max(nl, 0.0), max((nl + 0.3) / 1.3, 0.0) * gate, 0.4) * w0 / max(wg, 1e-3), w0 + 1.3 * (nl - ngl) * max(gate, 0.3), 0.6), 0.0);
      var sn = flSnowBRDF(s.n, L, v) * irr * s.albedo * 1.06;
      sn *= o.vis * mic;
      sn += (vec3f(flSpec(s.n, v, L, 0.6, 0.018)) * 0.2 + vec3f(flSheen(s.n, v) * 0.06)) * o.vis * gate;
      if (s.trans > 0.0) { sn += vec3f(0.92, 0.96, 1.0) * s.trans * o.vis * (1.0 - gate * 0.7) * (0.08 + 0.12 * pow(saturate(dot(v, -L)), 4.0)) / PI * 2.0; }
      // light carried through the thin edge of a pillow of snow
      if (flP(93).z > 0.0) { sn += vec3f(1.0, 0.97, 0.95) * (flP(93).z * o.vis * (1.0 - smoothstep(-0.05, 0.3, ngl)) * smoothstep(-0.7, -0.1, ngl) * (0.05 + 0.08 * pow(1.0 - saturate(dot(s.n, v)), 2.0))); }
      d = mix(d, sn, s.snow);
    }
    let cz = flP(39).z;
    if (cz > 0.0 && s.snow < 0.5) { d *= 1.0 - cz * flCalm(s.p); }
    d *= E;
  }
  let gh = max(s.p.y - l.a.x, 0.0);
  let G = giFetch(s.p.xz + s.ng.xz * 0.25, gh);
  var amb0 = vec3f(0.0); var ge = vec2f(0.0);
  if (G.w > 0.0) { ge = giEval(G, s.n); if (s.snow < 1.0) { ge = mix(giSolid(G, s.p.xz, gh, s.n, s.ng), ge, s.snow); } amb0 = giPre(giMixS(G, ge, s.ng, flP(96).w * (1.0 - s.snow)), s.snow) * mix(flP(97).w * GI_BARK, vec3f(1.0 / 1.15), s.snow); }
  if (G.w < 1.0) { amb0 = mix(flAmb0(s.p, s.n, l), amb0, G.w); }
  let amb = amb0 * flP(3).w * mix(1.0, 1.15, s.snow);
  // pale bark keeps more of its cavities under the traced light
  let occ = mix(flMulti(s.ao, s.albedo), vec3f(s.ao), 0.5 * G.w * (1.0 - s.snow));
  let snowOcc = exp(-vec3f(1.0, 0.75, 0.5) * (1.0 - s.ao) * 0.9);
  var a = s.albedo * amb * mix(occ, snowOcc, s.snow);
  // sky reflection, occluded
  let nv = max(dot(s.n, v), 1e-3);
  let r = reflect(-v, s.n);
  let fr = s.f0 + (max(1.0 - s.rough, s.f0) - s.f0) * pow(1.0 - nv, 5.0);
  let so = saturate(pow(nv + s.ao, exp2(-16.0 * s.rough - 1.0)) - 1.0 + s.ao);
  var env = vec3f(0.0);
  if (G.w > 0.0) { let re = mix(giEval(G, r), ge, s.snow); env = mix(giMix(re), skyRadianceLod(r, s.rough * 6.0) * saturate(re.x) + flP(91).rgb * re.y, smoothstep(-0.1, 0.25, r.y)); }
  if (G.w < 1.0) { env = mix(mix(flBounce0(s.p, l), skyRadianceLod(r, s.rough * 6.0) * flSkyL(s.p, l) * flP(2).x, smoothstep(-0.1, 0.25, r.y)), env, G.w); }
  a += env * fr * so * mix(1.0 - 0.6 * s.rough, 0.15, s.snow) * B.z;
  o.direct = d; o.ambient = a; o.color = d + a;
  return o;
}
fn flLight(s: FlSurf, px: vec2f) -> FlOut {
  let l = flLandAt(s.p.xz);
  let v = normalize(frame.camPos.xyz - s.p);
  var vis = 0.0;
  if (dot(s.ng, frame.sunDir.xyz) > -0.12 - s.wrap * 0.5 || s.trans > 0.0 || (s.snow > 0.5 && flP(93).z > 0.0 && dot(s.ng, frame.sunDir.xyz) > -0.7)) {
    vis = 1.0; if (flOn() > 0.0) { vis = flKeyL(s.p, l); }
    if (vis * s.vis > 0.001) { vis *= flLiftF(s.p, flCasc(s.p, s.ng, px, select(select(6, 4, flP(34).x < 0.75), 3, flSoft(viewDepth(s.p)) > 0.5))); }
  }
  return flLightV(s, v, vis, l);
}
// One call: lit radiance, with the ambient share recorded for gOut()/flOut().
fn flShade(s: FlSurf, px: vec2f) -> vec3f {
  let o = flLight(s, px);
  setAmbientFraction(o.ambient, o.color);
  return o.color;
}
// Snow lying on ground or on objects. tint multiplies fresh snow albedo (use vec3f(1.0)).
fn flSnow(p: vec3f, n: vec3f, ng: vec3f, ao: f32, tint: vec3f, px: vec2f) -> vec3f {
  var s = flSurf(p, n, vec3f(0.93, 0.95, 0.97) * tint); s.ng = ng; s.ao = ao; s.snow = 1.0; s.rough = 0.6; s.f0 = 0.018;
  return flShade(s, px);
}
// Twigs, grass, needles: t along the fibre, n outward from the clump. Safe in vertex and compute shaders.
fn flFiber(p: vec3f, t: vec3f, n: vec3f, albedo: vec3f, ao: f32, trans: f32) -> vec3f {
  let l = flLandAt(p.xz);
  let L = frame.sunDir.xyz; let v = normalize(frame.camPos.xyz - p);
  let vis = flSunVisCheap(p + L * 0.05);
  let tl = dot(t, L); let kk = sqrt(max(1.0 - tl * tl, 0.0));
  let side = saturate(dot(n, L) * 0.5 + 0.5);
  let back = pow(saturate(dot(v, -L) * 0.8 + 0.2), 4.0);
  let gl = flP(39).y * (1.0 - flCrownW(p, l));
  let d = albedo * flSunColor() * flCrownGainL(p, l) * vis * giDirect() * (kk * mix(0.35, 1.0, side) * 0.32 / PI * 1.6 + trans * flP(16).w * (back * 0.5 * (1.0 + gl) + 0.12 * saturate(dot(v, -L)) * (1.0 + gl)) / PI * (0.5 + albedo)) * mix(0.5, 1.0, ao) * (1.0 - flP(39).z * flCalm(p));
  let a = albedo * flAmbL(p, n, l) * flP(3).w * flMulti(ao, albedo);
  setAmbientFraction(a, d + a);
  return d + a;
}
// Distant crowns and forest seen as a mass. depth 0 at the outer surface .. 1 deep inside.
fn flCanopy(p: vec3f, n: vec3f, albedo: vec3f, depth: f32, snow: f32) -> vec3f {
  let l = flLandAt(p.xz);
  let L = frame.sunDir.xyz; let v = normalize(frame.camPos.xyz - p);
  let vis = flSunVisCheap(p);
  let nl = dot(n, L);
  let self_ = exp(-depth * 3.0) * saturate(nl * 0.7 + 0.35);
  let c = dot(v, -L);
  let ph = 0.7 + 1.6 * pow(saturate(c), 6.0) * (1.0 - depth);
  let alb = mix(albedo, vec3f(0.85, 0.88, 0.92), snow);
  let d = alb * flSunColor() * flCrownGainL(p, l) * vis * self_ * ph * 0.55 / PI;
  let a = alb * flAmbL(p, n, l) * flP(3).w * exp(-depth * 1.5);
  setAmbientFraction(a, d + a);
  return d + a;
}
// G-buffer output for surfaces lit through this interface.
fn flOut(color: vec3f, vel: vec2f, n: vec3f, rough: f32, cls: f32) -> GOut {
  return gOut(color, vel, n, rough, cls + select(0.0, 8.0, flOn() > 0.0));
}
`;

const slim = (s0) =>
  farHook(s0)
    .replace(/^[ \t]*\/\/.*\n/gm, '')
    .replace(/^[ \t]+/gm, '');
export const FL_WGSL = slim(
  BACKEND +
    CORE +
    SHADE +
    /* wgsl */ `
fn keyVis(p: vec3f) -> f32 { return flKey(p); }
fn flLiftC(p: vec3f, c: f32) -> f32 { return flCrownOpen(p, flLiftF(p, c)); }
fn keyVisCoat(p: vec3f) -> f32 {
  if (flOn() <= 0.0) { return 1.0; }
  let l = flLandAt(p.xz);
  var v = mix(1.0, flCeil(l.a, max(p.y, l.a.x), flP(17).x * max(1.0, l.tex)), flP(0).y);
  let b = flBeyond(p);
  if (b > 0.0) { v *= mix(1.0, flFarCanopy(p, l), b); }
  if (flP(92).x > 0.0) { return v * mix(1.0, rlMap(p).w, flP(105).w); }
  return v * mix(1.0, flGobo(p), flP(17).z);
}
`,
);
export const FL_SHIM = SHIM_BACKEND + CORE + SHADE;
