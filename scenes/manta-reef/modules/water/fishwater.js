import { CAL_X, CAL_HAZE, FISH_T, COL_P, COL_T } from './color.js';

export const FISH_TAG = 0.5;
const LW = 'vec3f(0.2126, 0.7152, 0.0722)';

export const FISH_TAB_WGSL = `
fn wFishTab(r: f32, o: i32) -> vec4f {
  let x = wColIdx(r); let i = i32(min(floor(x), ${(COL_T - 2).toFixed(1)}));
  return wColTab(i, x - f32(i), o + ${FISH_T});
}
`;

export const FISH_WATER_WGSL =
  FISH_TAB_WGSL +
  `
fn wFishK() -> vec4f { return W.col[${CAL_X + 3}]; }
fn wFishK2() -> vec4f { return W.col[${CAL_X + 4}]; }
fn wFishK3() -> vec4f { return W.col[${CAL_X + 7}]; }
//
fn wFishBack(q: vec3f, v: vec3f) -> vec3f {
  let o = frame.camPos.xyz; let r = max(q.z, 1e-3);
  var tV = W.vol.x; var tR = W.vol.x;
  if (v.y > 1e-3) {
    let tS = max((SEA - o.y) / v.y, r + 1.0); tR = tS;
    let tW = tS * (seaZ(o.y) / max(SEA - o.y, 1.0)) / ${CAL_HAZE}; tV = tW;
    for (var j = 0; j < 4; j++) { let k = W.clear.x * exp(-tV / W.clear.y); tV = max(tV - (tV - k * tV - tW) / max(1.0 - k * (1.0 - tV / W.clear.y), 0.2), 0.0); }
  }
  let veil = wCellAt(wCell(vec3f(q.xy, tV)), 0.0).rgb + wCellAt(wCell(vec3f(q.xy, tR)), 1.0).rgb;
  return max(veil, vec3f(0.0)) * exp2(wFishK().x * smoothstep(0.15, 0.7, v.y));
}
fn wFishOver(src: vec3f, L: vec4f, S: vec3f, r: f32) -> vec3f {
  let H = wFishTab(r, ${COL_P + COL_T});
  let fin = wColFinishAt(src, L, r, ${FISH_T});
  let veil = wColVeilK(L.rgb, H.y) * H.x;
  let sl = dot(S, ${LW}); let keep = W.col[${CAL_X + 5}].y;
  if (sl >= 0.0 || keep <= 0.0) { return max(fin + S, vec3f(0.0)); }
  let vl = max(dot(veil, ${LW}), 1e-6);
  return max(fin + mix(S, veil * (max(sl, -0.8 * vl) / vl), keep), vec3f(0.0));
}
fn wFishSeen(src: vec3f, p: vec3f) -> vec3f {
  let q = wViewCoord(p); let c = wCell(q);
  return wFishOver(src, wCellAt(c, 0.0), wCellAt(c, 1.0).rgb, q.z);
}
// Surface radiance at p that matches the open water behind it. w: transmittance left.
fn wFishAt(p: vec3f) -> vec4f {
  let q = wViewCoord(p); let c = wCell(q);
  let v = (p - frame.camPos.xyz) / max(q.z, 1e-3);
  let bg = wFishBack(q, v); let b1 = max(dot(bg, ${LW}), 1e-4);
  let L = wCellAt(c, 0.0);
  let base = wFishOver(vec3f(0.0), L, wCellAt(c, 1.0).rgb, q.z);
  let K = wFishTab(q.z, ${COL_P + 2 * COL_T});
  let G = wFishTab(q.z, ${COL_P}).rgb * K.y; let gl = max(dot(G, ${LW}), 2e-3);
  let want = max(b1 - dot(base, ${LW}), 0.03 * b1);
  let hue = clamp((max(bg - base, vec3f(0.02 * b1)) / want) / max(G / gl, vec3f(0.1)), vec3f(0.5), vec3f(2.0));
  return vec4f(hue / dot(hue, ${LW}) * min(want / gl, 24.0), K.x);
}
`;

const OUT = /(return\s+vec4f\(\s*applyMedium\([^;]*\)\s*,\s*)1\.0(\s*\)\s*;)/g;
export const tagFish = (src) => src.replace(OUT, `$1${FISH_TAG}$2`);
const FWD = /fn applyMediumForward\(color: vec3f, worldPos: vec3f\) -> vec3f \{[^}]*\}/;

export const withFishWater = (src) =>
  src.replace(
    FWD,
    () => `${FISH_WATER_WGSL}
fn applyMediumForward(color: vec3f, worldPos: vec3f) -> vec3f { return wFishSeen(color, worldPos); }`,
  );
