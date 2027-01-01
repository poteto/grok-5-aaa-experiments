import { SKY_MAP_WGSL } from './sky.js';
import { GI_WGSL } from './gi.js';
import { CANOPY_WGSL } from './canopy.js';
import * as air from './air.js';
import * as shadow from './shadow-wgsl.js';
import * as brdf from './brdf.js';
import * as screen from './screen.js';

export const SLICES = [
  [air, 'sky'],
  [shadow, 'shx'],
  [brdf, 'brdf'],
  [screen, 'screen'],
];
export const SLICE_PARAMS = Object.assign({}, ...SLICES.map(([m]) => m.PARAMS || {}));

export const LIGHT_WGSL = /* wgsl */ `
${SKY_MAP_WGSL}
fn vk_p5(x: f32) -> f32 { let y = x * x; return y * y * x; }
${air.WGSL}
${shadow.WGSL}
// ---------- indirect light
${GI_WGSL}
fn skyVisibility(p: vec3f, n: vec3f) -> f32 { return vk_giLeaf(p, n).a; }
fn ambientLight(p: vec3f, n: vec3f) -> vec3f {
  if (n.y > 3.5) { return vk_giSward(p, n.y - 4.0); }
  return vk_giLeaf(p, n).rgb;
}
fn envSpecular(p: vec3f, r: vec3f, roughness: f32) -> vec3f {
  return vk_giSpec(vk_giFetch(p, r), p, r, roughness) * vk_L.gi[1].w;
}
${screen.WGSL}
${brdf.WGSL}
${CANOPY_WGSL}
fn vk_debug(s: Surface, o: Lit) -> vec3f {
  let m = i32(vk_L.misc.x); let k = 1.0 / max(frame.exposure, 1e-3);
  switch m {
    case 1: { return s.albedo * k; }
    case 2: { return (normalize(s.normal) * 0.5 + 0.5) * k; }
    case 4: { return vec3f(sunShadow(s.pos + frame.sunDir * s.shadowOffset, s.geoNormal)) * k; }
    case 5: { return o.indirect; }
    case 6: { return o.direct; }
    case 7: { return vec3f(s.ao * skyVisibility(s.pos, s.normal)) * k; }
    case 8: { return vec3f(s.roughness) * k; }
    case 9: { var pal = array<vec3f, 6>(vec3f(1, 0.2, 0.2), vec3f(0.2, 1, 0.2), vec3f(0.2, 0.4, 1), vec3f(1, 1, 0.2), vec3f(1, 0.2, 1), vec3f(0.2, 1, 1));
      let i = vk_pick(s.pos); if (i < 0) { return vec3f(0.1) * k; } return pal[i] * (0.3 + 0.7 * o.shadow) * k; }
    default: { return o.color; }
  }
}

fn shadeColor(s: Surface) -> vec3f { return aerialPerspective(vk_lightR(s).color, s.pos); }
`;

export const SHADE_OUT_WGSL = /* wgsl */ `
//
fn shade(s0: Surface) -> SurfaceOut {
  let a = vk_cover(s0.alpha, s0.pos);
  let m = vk_objMotion(s0.pos, s0.prevPos);
  if (vk_DEPTH_ONLY) { return SurfaceOut(vec4f(0.0), vec4f(0.0)); }
  var s = s0; let dbg = select(0, i32(vk_L.misc.x), vk_DEBUG);
  if (dbg == 3 || dbg == 10) { s.albedo = vec3f(select(0.5, 0.4, dbg == 10)); s.metalness = 0.0; s.transmission *= 0.0; s.emission *= 0.0; if (dbg == 10) { s.roughness = 0.8; s.normal = s.geoNormal; } }
  if (frame.viewKind == VIEW_BAKE) { return SurfaceOut(vec4f(s.albedo + s.transmission * 0.5, 1.0), vec4f(normalize(s.normal), 1.0)); }
  let o = vk_lightR(s);
  if (vk_DEBUG && dbg > 0) { return vk_out(vk_debug(s, o), a, m, 0.0, s.reactive); }
  var air = airLight(s.pos);
  //
  if (s.pos.y < frame.seaLevel - 0.02 && frame.viewKind == VIEW_MAIN) { air = AirLight(vec3f(1.0), vec3f(0.0)); }
  let c = o.color * air.transmittance + air.inscatter;
  return vk_out(c, a, m, vkLuma(o.direct * air.transmittance) / max(vkLuma(c), 1e-5), s.reactive);
}
`;
