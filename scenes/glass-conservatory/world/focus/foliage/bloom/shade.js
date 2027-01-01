import { LIMB, EYE } from './forms.js';
const v3 = (c) => `vec3f(${c.map((x) => x.toFixed(3)).join(', ')})`;
const PETAL = /* wgsl */ `
const FOL_LIMB = array<vec3f, 4>(${LIMB.map(v3).join(', ')});
const FOL_EYE = array<vec3f, 4>(${EYE.map(v3).join(', ')});
fn folPetal(si: SurfaceIn, ux: vec2f, uy: vec2f, wx: vec3f, wy: vec3f) -> Surface {
  var s = defaultSurface(si);
  let ex = si.extra; let code = floor(ex.y + 0.001); let pal = i32(floor(code / 10.0 + 0.01));
  let kind = i32(code) - pal * 10; let reach = fract(ex.y + 0.001);
  let rnd = fract(ex.z); let tr = ex.w;
  let q = vec2f(si.uv.x * 2.0 - 1.0, saturate(si.uv.y)); let a = saturate(abs(q.x));
  let fu = (abs(ux.x) + abs(uy.x)) * 2.0; let fv = abs(ux.y) + abs(uy.y);
  let under = !si.front;
  var alb = max(si.col.rgb, vec3f(0.002));
  var ao = mix(0.85, si.col.a, 0.5);
  var gq = vec2f(0.0); var vein = 0.0; var thin = 0.5; var eye = 0.0;
  if (kind >= 2 && kind != 3) {
    let nV = select(select(5.0, 6.0, kind == 4), 7.0, kind == 5);
    let f = q.x * nV * (1.15 - 0.35 * q.y) + rnd * 5.0 + 0.35 * sin(q.y * 5.0 + rnd * 20.0 + q.x * 3.0);
    let fade = saturate(1.2 - fu * nV * 2.5);
    let fr = fract(f) - 0.5;
    let vary = 0.5 + 0.5 * sin(floor(f) * 12.9898 + rnd * 78.2);
    vein = (1.0 - smoothstep(0.02, 0.16, abs(fr))) * fade * vary * (1.0 - smoothstep(0.4, 0.9, q.y)) * smoothstep(0.0, 0.15, q.y);
    let along = q.y + 0.16 * a * a - 0.06 * vein - 0.05 * exp(-q.x * q.x * 8.0);
    let soft = 0.07 + fv;
    eye = 1.0 - smoothstep(reach - soft, reach + soft, along);
    if (pal > 0) {
      var L = FOL_LIMB; var E = FOL_EYE; let k = clamp(pal - 1, 0, 3);
      let sh = alb.r / L[k].r;
      let ec = mix(E[k] * vec3f(0.35, 0.18, 0.15), E[k], smoothstep(0.03, 0.2, q.y));
      alb = mix(alb, ec * sh, eye);
    }
    let rim = smoothstep(0.7, 1.0, q.y + 0.25 * a * a);
    thin = saturate(0.25 + 0.6 * q.y + 0.35 * rim);
    let streak = (1.0 - smoothstep(reach - 0.05, reach + 0.22, q.y + 0.2 * a)) * vein;
    alb *= 1.0 - vec3f(0.03, 0.1, 0.08) * vein * (0.6 + streak);
    let l = luma(alb);
    alb = mix(alb, mix(alb, vec3f(l), 0.2) * 1.1, rim * 0.6);
    let crease = exp(-q.x * q.x * 60.0) * (1.0 - q.y);
    alb *= 1.0 - 0.08 * crease;
    let near = 1.0 / (1.0 + max(fu, fv) * 12.0);
    gq = vec2f(q.x * 0.35 + sign(q.x) * crease * 0.5 + fr * 0.2 * fade * vary, (q.y - 0.45) * 0.3);
    gq.y += sin(q.y * 11.0 + rnd * 30.0 + q.x * 2.0) * smoothstep(0.5, 1.0, a) * 0.18 * near;
    if (under) { gq = -gq; alb = mix(alb, vec3f(luma(alb)), 0.18) * 0.92; }
  }
  let mx = max(max(alb.r, alb.g), max(alb.b, 1e-3));
  let deepc = alb * pow(alb / mx, vec3f(0.35));
  let T = deepc * tr * mix(0.55, 1.35, thin) * (1.0 - 0.25 * vein);
  let c2 = cross(wy, si.n); let c1 = cross(si.n, wx); let sg = select(1.0, -1.0, dot(wx, c2) < 0.0);
  let t1 = (c2 * ux.x + c1 * uy.x) * sg; let t2 = (c2 * ux.y + c1 * uy.y) * sg;
  s.n = normalize(si.n - t1 * (inverseSqrt(max(dot(t1, t1), 1e-30)) * gq.x) - t2 * (inverseSqrt(max(dot(t2, t2), 1e-30)) * gq.y));
  s.albedo = min(alb, vec3f(0.9));
  s.transmission = clamp(T, vec3f(1e-4), vec3f(0.6));
  s.transFwd = 0.3;
  s.roughness = select(mix(0.62, 0.72, eye), 0.5, kind == 4);
  let pit = kind == 3 && reach < 0.2;
  s.specular = select(0.3, 0.0, pit);
  s.sheen = select(select(0.22, 0.1, under) * ao, 0.0, pit);
  s.ao = ao * 0.95;
  s.model = vec4f(0.0, 0.0, 0.0, 6.0);
  s.aux = vec4f(0.0, 0.0, 0.0, 0.9);
  return s;
}
fn materialSurface(si: SurfaceIn) -> Surface {
  let ux = dpdx(si.uv); let uy = dpdy(si.uv); let wx = dpdx(si.wp); let wy = dpdy(si.wp);
  if (i32(floor(si.extra.x + 0.005)) == 4 && si.extra.y > 1.99 && si.extra.y < 50.0) { return folPetal(si, ux, uy, wx, wy); }
  return folPetalPrev(si);
}
`;
export function withPetals(src) {
  const re = /fn\s+materialSurface\s*\(/;
  return !src || !re.test(src) || src.includes('fn folPetal(') ? src : src.replace(re, 'fn folPetalPrev(') + PETAL;
}
