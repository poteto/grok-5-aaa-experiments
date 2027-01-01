import { L } from '../../../layout.js';

const WL = (L.water ?? -0.22).toFixed(3);
const CODE = /* wgsl */ `
fn folPadSurface(si: SurfaceIn, ux: vec2f, uy: vec2f, wx: vec3f, wy: vec3f) -> Surface {
  var s = defaultSurface(si);
  let wear = si.extra.x - 7.0; let age = si.extra.y; let rnd = fract(si.extra.z); let wetK = si.extra.w;
  let p = si.uv * 2.0 - 1.0; let r = length(p); let o = vec2f(rnd * 7.1, rnd * 3.3);
  let A = textureSampleGrad(matTex0, repSamp, p * 0.3 + o, ux * 0.6, uy * 0.6);
  let B = textureSampleGrad(matTex0, repSamp, p * 1.1 + o.yx, ux * 2.2, uy * 2.2);
  let fw = max(length(ux), length(uy)) * 2.0;
  let near = 1.0 / (1.0 + fw * 30.0);
  let h = si.wp.y - (${WL});
  var alb = si.col.rgb * vec3f(0.92, 0.9, 1.0) * (0.86 + 0.28 * A.r) * (0.93 + 0.14 * B.g);
  s.ao = 0.79;
  s.model = vec4f(0.0, 0.0, 0.0, 6.0);
  if (wear > 0.93 || !si.front) {
    s.albedo = select(alb, mix(alb, vec3f(0.05, 0.022, 0.018), 0.6), wear <= 0.93);
    s.roughness = 0.62; s.specular = 0.3; s.transmission = max(alb * 0.5, vec3f(1e-3)); s.transFwd = 0.2;
    s.aux = vec4f(0.0, 0.0, 0.0, 0.8);
    return s;
  }
  let ang = atan2(p.x, p.y) / TAU + 0.5;
  let nv = 13.0 + floor(rnd * 5.0);
  let warp = (A.r - 0.5) * 0.35 + (B.r - 0.5) * 0.06;
  let q = ang * nv + rnd * 3.0 + warp;
  let cell = floor(q); let f = fract(q) - 0.5;
  let arc = TAU * max(r, 0.05) / nv;
  let fork = 0.25 * smoothstep(0.45, 0.85, r);
  let dv = (abs(abs(f) - fork)) * arc;
  let vw = mix(0.008, 0.003, r);
  let aa = max(fw, 0.002);
  let vein = (1.0 - smoothstep(vw, vw + aa * 1.5, dv)) * saturate(vw * 2.5 / aa) * smoothstep(0.08, 0.3, r) * (1.0 - smoothstep(0.7, 0.95, r));
  let net = (1.0 - smoothstep(0.0, 0.12, B.a)) * near * smoothstep(0.3, 0.6, r) * 0.15;
  alb = mix(alb, alb * vec3f(1.22, 1.16, 1.05), saturate(vein * 0.7 + net));
  alb = mix(alb, alb * 1.2, 1.0 - smoothstep(0.02, 0.06, r));
  alb *= mix(vec3f(1.0), vec3f(1.0, 0.86, 0.85), smoothstep(0.95, 1.0, r + (B.r - 0.5) * 0.04));
  let spotF = B.b * 0.7 + A.r * 0.5 - (1.16 - wear * 0.25);
  let spot = smoothstep(0.0, 0.03, spotF) * step(0.05, wear);
  let halo = smoothstep(-0.08, 0.0, spotF) * step(0.05, wear) * (1.0 - spot);
  alb = mix(alb, alb * vec3f(1.6, 1.25, 0.7), halo * 0.6);
  alb = mix(alb, vec3f(0.05, 0.032, 0.018) * (0.7 + 0.6 * B.g), spot);
  let hj = hash22(vec2f(cell, rnd * 91.0)) - 0.5;
  let rad = p / max(r, 1e-3); let tng = vec2f(-rad.y, rad.x);
  let bulge = -sin(f * TAU) * 0.035 * smoothstep(0.1, 0.5, r);
  var g = tng * (bulge + hj.x * 0.04) + rad * hj.y * 0.04 + (A.rg - 0.5) * 0.12 + (B.gr - 0.5) * 0.08 * near;
  let low = 1.0 - smoothstep(0.008, 0.02, h);
  let wf = A.r * 0.8 + B.r * 0.2 + (wetK - 0.5) * 0.3 + low * 0.08 - r * 0.12;
  let wet = smoothstep(0.66, 0.7, wf) * step(0.7, wetK) * smoothstep(0.95, 0.99, si.n.y);
  g *= 1.0 - wet * 0.8;
  let c2 = cross(wy, si.n); let c1 = cross(si.n, wx); let sg = select(1.0, -1.0, dot(wx, c2) < 0.0);
  let t1 = (c2 * ux.x + c1 * uy.x) * sg; let t2 = (c2 * ux.y + c1 * uy.y) * sg;
  s.n = normalize(si.n - t1 * (inverseSqrt(max(dot(t1, t1), 1e-30)) * g.x) - t2 * (inverseSqrt(max(dot(t2, t2), 1e-30)) * g.y));
  var rough = 0.38 + (A.r - 0.5) * 0.1 + hj.x * 0.06 + age * 0.07 + (1.0 - near) * 0.06;
  rough = mix(mix(rough, 0.28, wet), 0.8, spot);
  s.albedo = alb * mix(1.0, 0.92, wet);
  s.roughness = rough;
  s.specular = mix(0.5, 0.3, vein * 0.6 + spot * 0.4);
  let raised = smoothstep(0.012, 0.04, h) * smoothstep(0.4, 0.9, r);
  s.transmission = max(alb * vec3f(1.6, 1.5, 0.6) * (0.08 + 0.6 * raised), vec3f(1e-3));
  s.transFwd = 0.25;
  s.aux = vec4f(0.0, 0.0, 0.0, mix(0.35, 0.0, wet));
  return s;
}
fn materialSurface(si: SurfaceIn) -> Surface {
  let ux = dpdx(si.uv); let uy = dpdy(si.uv); let wx = dpdx(si.wp); let wy = dpdy(si.wp);
  if (si.extra.x > 6.99 && si.extra.x < 7.99 && M.q[3].w < 0.5) { return folPadSurface(si, ux, uy, wx, wy); }
  return folPadBase(si);
}
`;

export function padShading(M) {
  const re = /fn\s+materialSurface\s*\(/;
  if (!M.leaf?.wgsl || !re.test(M.leaf.wgsl) || M.leaf.wgsl.includes('folPadSurface')) return;
  M.leaf = { ...M.leaf, wgsl: M.leaf.wgsl.replace(re, 'fn folPadBase(') + CODE };
}
