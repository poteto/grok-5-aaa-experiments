import * as LAY from '../layout.js';
import { DET, GSTRIP, PATCH, envPlan } from './lit/route.js';
import { MEDIUM, SKY, LOOK, MEDIUM_WGSL } from './lit/medium.js';
export { MEDIUM, SKY, LOOK, MEDIUM_WGSL };
const f = (x) => x.toFixed(7);
export const CACHE = [
  { n: 80, nz: 16, half: 220, top: 120 },
  { n: 80, nz: 10, half: LAY.GRIDS?.[1]?.half ? Math.min(2000, LAY.GRIDS[1].half - 40) : 1500, top: 450 },
  { n: 80, nz: 6, half: LAY.GRIDS?.[2]?.half ? LAY.GRIDS[2].half - 300 : 13500, top: 2000 },
];
export const LAYER_K = 3.0;
export const layerH = (c, k) => (c.top * (Math.exp((LAYER_K * k) / (c.nz - 1)) - 1)) / (Math.exp(LAYER_K) - 1) + 0.6;
//
export const DETAIL = DET;
//
export const GDETAIL = { ...GSTRIP, n: GSTRIP.w, H: GSTRIP.h + PATCH.atlasH, half: 200 };
const EP = envPlan();
export const ENV_PROBES = [...EP.route, ...EP.river].map((q) => q.p);
export const ENV_N = 128,
  ENV_MIPS = 5;

//
export const SKY_WGSL = /*wgsl*/ `
fn skyUV(d: vec3f) -> vec2f { let e = asin(clamp(d.y, -1.0, 1.0)) / 1.5707963; return vec2f(atan2(d.z, d.x) / 6.2831853 + 0.5, 0.5 - 0.5 * sign(e) * sqrt(abs(e))); }
fn octWrap(v: vec2f) -> vec2f { return (1.0 - abs(v.yx)) * select(vec2f(-1.0), vec2f(1.0), v >= vec2f(0.0)); }
fn octUV(d: vec3f) -> vec2f { // y-up octahedral
  var p = d.xz / (abs(d.x) + abs(d.y) + abs(d.z));
  if (d.y < 0.0) { p = octWrap(p); }
  return p * 0.5 + 0.5;
}
fn octDir(uv: vec2f) -> vec3f {
  var p = uv * 2.0 - 1.0; let y = 1.0 - abs(p.x) - abs(p.y);
  if (y < 0.0) { p = octWrap(p); }
  return normalize(vec3f(p.x, y, p.y));
}
`;
