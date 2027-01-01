import { image } from './core.js';
import { mipGenerator } from '../../../../../engine/gpu.js';
import { L } from '../../../../layout.js';

export const WGSL = /* wgsl */ `
var<private> bkAmb: vec2f = vec2f(1.0, 1.0);
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let ux = dpdx(si.uv); let uy = dpdy(si.uv); let wx = dpdx(si.wp); let wy = dpdy(si.wp);
  let kind = i32(si.extra.x + 0.5); let wear = si.extra.y; let rnd = si.extra.z; let fin = si.extra.w;
  let under = !si.front;
  let dw = length(wx) + length(wy);
  let far = saturate(dw * 120.0);
  var tc = vec3f(0.5); var g = vec2f(0.0); var th = 0.5;
  if (kind != 2) {
    tc = textureSampleGrad(matTex0, anisoSamp, si.uv, ux, uy).rgb;
    let tn = textureSampleGrad(matTex1, anisoSamp, si.uv, ux, uy);
    g = (tn.xy * 2.0 - 1.0) * M.p[1].x; th = tn.z;
  }
  var alb = tc * si.col.rgb * 4.0;
  let ao = mix(0.75, si.col.a, 0.5);
  var T = vec3f(1e-3); var rough = 0.6; var spec = 0.4;
  var model = vec4f(0.0, 0.0, 0.0, 6.0); var aux = vec4f(0.0, 0.0, 0.0, 1.0);
  let h1 = fract(rnd * 13.73); let h2 = fract(rnd * 29.31 + 0.37);
  let q = (fract(si.uv * 8.0) - 0.03) / 0.94;
  let qx = q.x * 2.0 - 1.0;
  bkAmb = vec2f(1.0, 1.0);
  if (kind == 0) {
    alb *= M.p[0].x * (0.9 + 0.2 * h1);
    let green = saturate((alb.g / max(alb.r, 1e-3) - 1.0) * 4.0);
    T = alb * vec3f(1.35, 1.2, 0.5) * (0.95 - 0.6 * th) * (0.8 + 0.4 * h2);
    T.r = mix(T.r, min(T.r, T.g * 0.95), green);
    if (under) { alb = alb * vec3f(1.3, 1.22, 1.5); g = -g * 0.6; }
    g = g * 0.55 + vec2f(qx * 0.25 * (0.5 + h2), (q.y - 0.5) * 0.3 * (h1 - 0.3)) * select(1.0, -1.0, under);
    let gloss = saturate(fin) * select(1.0, 0.3, under);
    let s2 = mix(0.16, 0.04, gloss) * (0.8 + 0.4 * h2) + 0.03 * far + 0.2 * (1.0 - green);
    rough = sqrt(sqrt(s2)); spec = 0.46;
    model = vec4f(gloss * 0.5 / (1.0 + dw * 40.0), -0.3 + (h2 - 0.5) * 0.8, green * 0.8, 10.0);
    aux = vec4f(mix(0.6, 0.85, gloss) * (1.0 - 0.4 * th) * mix(0.4, 1.0, green), clamp((ao - 0.8) * 0.8, -0.5, 0.15), green, 1.0 - 0.5 * step(0.85, h1) * gloss);
    s.transFwd = 0.22;
  } else if (kind == 1) {
    alb *= M.p[0].y;
    let mx = max(max(alb.r, alb.g), max(alb.b, 1e-3));
    T = alb * pow(alb / mx, vec3f(0.45)) * mix(1.15, 0.5, th) * M.p[0].w;
    if (under) { alb = mix(alb, vec3f(luma(alb)), 0.12) * 0.92; g = -g; }
    g *= 0.45;
    rough = mix(0.68, 0.45, saturate(fin)); spec = mix(0.25, 0.4, saturate(fin));
    s.sheen = 0.12 * ao * (1.0 - saturate(fin));
    s.transFwd = 0.3;
    T *= M.p[1].y;
    bkAmb = vec2f(M.p[1].z * mix(0.75, 1.0, ao), 1.0);
    aux.w = 1.0;
  } else if (kind == 2) {
    alb = si.col.rgb * M.p[0].x;
    T = alb * 0.25; rough = mix(0.75, 0.4, saturate(fin)); spec = 0.3;
    bkAmb = vec2f(0.8, 1.0);
  } else if (kind == 3) {
    alb *= M.p[0].z;
    let wet = saturate(wear);
    alb *= mix(1.0, 0.75, wet);
    if (under) { g = -g; alb *= 0.92; }
    g *= 0.7;
    T = alb * vec3f(0.5, 0.42, 0.3) * (1.0 - 0.6 * th);
    rough = mix(0.78, 0.42, wet * (1.0 - th * 0.5)); spec = mix(0.25, 0.45, wet);
    bkAmb = vec2f(1.0, 1.0); aux.w = 0.7;
  } else if (kind == 4) {
    alb *= M.p[0].z;
    let hgt = si.wp.y - ${(L.water ?? -0.22).toFixed(3)};
    if (under) {
      alb = mix(alb, vec3f(0.05, 0.045, 0.03), 0.5) * (0.9 + 0.2 * th); g = -g;
      T = alb * 0.4; rough = 0.65; spec = 0.3;
    } else {
      let wf = tnoise(si.wp.xz * 1.7 + rnd * 3.0) + (wear - 0.6) * 0.8 - (th - 0.5) * 0.3;
      let wet = smoothstep(0.62, 0.66, wf) * (1.0 - smoothstep(0.012, 0.03, hgt)) * smoothstep(0.93, 0.985, si.n.y);
      let raised = smoothstep(0.015, 0.06, hgt);
      T = alb * vec3f(1.3, 1.3, 0.6) * (0.06 + 0.4 * raised) * (1.2 - 0.6 * th);
      g = g * 0.6 * (1.0 - wet * 0.85);
      rough = mix(mix(0.36, 0.5, saturate(fin)) + (th - 0.5) * 0.12 + (h1 - 0.5) * 0.08 + far * 0.05, 0.22, wet);
      spec = mix(0.5, 0.32, th * 0.7) * M.p[1].w; alb *= mix(1.0, 0.9, wet);
      aux.w = mix(0.5, 0.0, wet);
    }
    s.transFwd = 0.25;
  } else {
    alb *= M.p[0].z;
    g *= 0.9; T = alb * 0.2; rough = 0.85; spec = 0.2; s.sheen = 0.25 * ao;
    bkAmb = vec2f(0.9, 1.0); aux.w = 0.8;
  }
  let c2 = cross(wy, si.n); let c1 = cross(si.n, wx); let sg = select(1.0, -1.0, dot(wx, c2) < 0.0);
  let t1 = (c2 * ux.x + c1 * uy.x) * sg; let t2 = (c2 * ux.y + c1 * uy.y) * sg;
  s.n = norm_safe(si.n - t1 * (inverseSqrt(max(dot(t1, t1), 1e-30)) * g.x) - t2 * (inverseSqrt(max(dot(t2, t2), 1e-30)) * g.y));
  s.albedo = clamp(alb, vec3f(0.0), vec3f(0.9));
  s.transmission = clamp(T, vec3f(1e-4), vec3f(0.6));
  s.roughness = rough; s.specular = spec; s.ao = ao * 0.95;
  s.model = model; s.aux = aux;
  return s;
}`;

export const SHADE = /* wgsl */ `
fn xShade(si: SurfaceIn, s: Surface) -> vec3f {
  let lit = shade(si, s);
  let ind = gInd; gInd = ind * bkAmb.x;
  return max(lit - ind, vec3f(0.0)) * mix(1.0, si.col.a, 0.0 * M.p[2].x) + gInd;
}`;

export const DEFAULTS = [1, 1, 1, 1, 1, 0.8, 0.78, 1, 0.3, 0, 0, 0];

const mips = new WeakMap();
async function texture(device, p, srgb) {
  const b = await image(p),
    w = b.width,
    h = b.height;
  const format = srgb ? 'rgba8unorm-srgb' : 'rgba8unorm',
    U = GPUTextureUsage;
  const t = device.createTexture({
    size: [w, h, 1],
    format,
    mipLevelCount: Math.floor(Math.log2(Math.max(w, h))) + 1,
    usage: U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT,
  });
  device.queue.copyExternalImageToTexture({ source: b }, { texture: t }, [w, h]);
  let g = mips.get(device);
  if (!g) mips.set(device, (g = mipGenerator(device)));
  g(t, format, 1);
  return t;
}
export async function material(engine, name, file, over = {}) {
  const [tex0, tex1] = await Promise.all([
    texture(engine.device, `${file}-c.webp`, true),
    texture(engine.device, `${file}-n.webp`),
  ]);
  const params = DEFAULTS.slice();
  for (const k in over) params[k] = over[k];
  return {
    kind: 'custom',
    name,
    wgsl: WGSL,
    shadeWgsl: SHADE,
    tex0,
    tex1,
    params,
    doubleSided: true,
    noMerge: true,
    translucentShadow: true,
    giMode: 'foliage',
  };
}
