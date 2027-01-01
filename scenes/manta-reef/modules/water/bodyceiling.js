import { CAL_BODY, CAL_X, GLARE_WGSL } from './color.js';

const LW = 'vec3f(0.2126, 0.7152, 0.0722)';
const BODY_CEIL_WGSL =
  GLARE_WGSL +
  `
//
var<private> wBodyN: vec3f = vec3f(0.0, -1.0, 0.0);
var<private> wBodyB: f32 = 0.0;
//
//
fn wBodyForm(k: f32) -> f32 {
  let L = W.sunDirW.xyz;
  let mu = dot(wBodyN, normalize(vec3f(L.x * 1.3, L.y, L.z * 1.3)));
  let e = exp(1.5 * mu) + 0.22 * (0.5 - 0.5 * wBodyN.y);
  return mix(1.0, clamp(pow(e / 0.609, 0.55 * k), 0.6, 1.8), wBodyB);
}
fn applyMedium(color: vec3f, worldPos: vec3f) -> vec3f {
  let c = max(color, vec3f(0.0)) * W.col[${CAL_BODY}].w;
  let fillL = dot(ambientIrradiance(worldPos, vec3f(0.0, -1.0, 0.0)), ${LW}) * W.col[${CAL_BODY + 1}].y * W.col[${CAL_BODY}].w;
  let q = wViewCoord(worldPos);
  let vd = worldPos - frame.camPos.xyz;
  let v = vd / max(q.z, 1e-3);
  let glare = wGlare(v, q.z);
  let GK = wGlareK();
  let L = wCellAt(wCell(q), 0.0);
  let back = wCellAt(wCell(vec3f(q.xy, W.vol.x)), 0.0).rgb;
  let bg = max(dot(back, ${LW}), 1e-5);
  let K = W.col[${CAL_BODY}];
  //
  let up = smoothstep(0.05, 0.6, v.y); let dn = smoothstep(0.0, 0.5, -v.y);
  var lim = exp2(mix(mix(log2(K.x), log2(K.y), up), log2(K.z), dn));
  let aw = wAway(v); let F = W.col[${CAL_X + 5}];
  lim *= mix(1.0, W.col[${CAL_BODY + 1}].x, smoothstep(0.6, 0.95, dot(v, W.sunDirW.xyz))) * mix(1.0, F.w, aw);
  //
  let v0 = dot(wBodyFinish(vec3f(0.0), L, q.z), ${LW});
  let D = max(dot(wBodyFinish(c, L, q.z), ${LW}) - v0, 1e-6);
  let room = max(lim * bg - v0, 0.6 * lim * bg);
  //
  let Dref = max(dot(wBodyFinish(vec3f(fillL), L, q.z), ${LW}) - v0, 1e-6);
  let y = Dref / room;
  let g = 1.0 / pow(1.0 + y * y * y, 0.3333);
  //
  let x = D * g / (1.7 * room);
  let o = c * (g / pow(1.0 + x * x * x, 0.3333)) * mix(1.0, wBodyForm(F.z), aw);
  //
  let hue = clamp(back / bg / max(wBodyGain(q.z) / max(dot(wBodyGain(q.z), ${LW}), 1e-5), vec3f(0.2)), vec3f(0.3), vec3f(2.5));
  let ol = dot(o, ${LW});
  return mix(o, hue * (ol / dot(hue, ${LW})), mix(W.col[${CAL_BODY + 1}].z, 1.0, GK.z * glare) * (1.0 - dn));
}
`;
const ID = 'fn applyMedium(color: vec3f, worldPos: vec3f) -> vec3f { return color; }';

const FWD = /fn applyMediumForward\(color: vec3f, worldPos: vec3f\) -> vec3f \{[^}]*\}/;
const BODY_FWD_WGSL = `fn applyMediumForward(color: vec3f, worldPos: vec3f) -> vec3f {
  let q = wViewCoord(worldPos);
  let c = wCell(q);
  let v = (worldPos - frame.camPos.xyz) / max(q.z, 1e-3);
  return max(wBodyOver(color, wCellAt(c, 0.0), wCellAt(c, 1.0).rgb, v, q.z), vec3f(0.0));
}`;
export const withBodyCeiling = (src) =>
  src.includes(ID) ? src.replace(FWD, () => BODY_FWD_WGSL).replace(ID, () => BODY_CEIL_WGSL) : src;

export const isShared = (src) => typeof src === 'string' && src.includes('// BODY_SHARED');
const SHARED_FWD_WGSL =
  GLARE_WGSL +
  `fn applyMediumForward(color: vec3f, worldPos: vec3f) -> vec3f {
  let q = wViewCoord(worldPos);
  let c = wCell(q);
  let v = (worldPos - frame.camPos.xyz) / max(q.z, 1e-3);
  return max(wSharedOver(color, wCellAt(c, 0.0), wCellAt(c, 1.0).rgb, v, q.z), vec3f(0.0));
}`;
export const withSharedWater = (src) => (src.includes(ID) ? src.replace(FWD, () => SHARED_FWD_WGSL) : src);

export const BODY_TAG = 9;
const OUT = /(return\s+vec4f\(\s*applyMedium\([^;]*\)\s*,\s*)1\.0(\s*\)\s*;)/;
export const tagBody = (src) => {
  if (isShared(src)) return src.replace(OUT, `$1${BODY_TAG}.0$2`);
  const s = src.replace(OUT, `$1${BODY_TAG}.0$2`);
  if (s === src) return s;
  const at = s.search(OUT),
    fs = s.slice(Math.max(s.lastIndexOf('@fragment', at), 0), at);
  if (!/\b(?:var|let)\s+n\s*=/.test(fs) || !/\b(?:var|let)\s+belly\s*=/.test(fs)) return s;
  return s.replace(/return\s+vec4f\(\s*applyMedium\(/, `wBodyN = n; wBodyB = belly; return vec4f(applyMedium(`);
};
