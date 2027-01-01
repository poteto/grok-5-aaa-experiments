import { TILES, extent } from './form.js';

export const KNOBS = [1, 0.8, 1, 0.7, 0.05, 0.1, 0.8, 0, 0.4, 0.55, 0.15, 0.2, 0.6, 0, 0, 0];

export const TEXTURES = [
  { name: 'veins', rgb: 'veins.png' },
  { name: 'body', rgb: 'body.png', a: 'wear.png' },
];

const prof = TILES.map(([sh, surf]) => {
  const { R, wmax, ymin } = extent(sh);
  let pk = 0,
    pv = 0.3;
  for (const [x, y] of R)
    if (x > pk) {
      pk = x;
      pv = (y - ymin) / (1 - ymin);
    }
  return `vec4f(${pv.toFixed(3)}, ${(pk / wmax).toFixed(3)}, ${(-ymin / (1 - ymin)).toFixed(3)}, ${surf === 'strap' || surf === 'lance' ? '1.0' : '0.0'})`;
}).join(', ');

export const layer = () => ({
  id: 'Vine',
  claim: 'folTag >= 1500 && folTag < 2000',
  surface: /* wgsl */ `
fn folVineSurface(si: SurfaceIn) -> Surface {
  let K = folKnob(0); let K2 = folKnob(1); let K3 = folKnob(2); let K4 = folKnob(3);
  let t = folTag - 1500; let tile = clamp(t / 20, 0, 15);
  var PR = array<vec4f, 16>(${prof});
  let pr = PR[tile];
  let aroid = t < 400 && tile < 7;
  let uv = clamp(si.uv, vec2f(0.0), vec2f(1.0));
  let below = sqrt(saturate(1.0 - pow(saturate((pr.x - uv.y) / max(pr.x, 0.05)), 2.0)));
  let above = pow(saturate((1.0 - uv.y) / max(1.0 - pr.x, 0.05)), 0.8);
  let hw = max(select(above, below, uv.y < pr.x) * pr.y, 0.12);
  var q = si;
  q.uv = select(vec2f(0.5 + clamp((uv.x - 0.5) / hw, -0.5, 0.5), uv.y), si.uv, t >= 400 || pr.w > 0.5 || K.x <= 0.0);
  q.extra.z = select(si.extra.z, si.extra.z - 224.0, aroid && K2.w > 0.5 && K.x > 0.0);
  var s = folPrev(q);
  if (K.x <= 0.0) { return s; }
  if (t >= 400) {
    let kind = t - 400;
    let fib = vnoise(vec2f(si.uv.x * 12.0, si.uv.y * 50.0 + si.wp.y * 3.0));
    let fine = 1.0 - smoothstep(0.003, 0.015, folF.fp);
    s.albedo *= mix(1.0, 0.78 + 0.44 * fib, fine * K.x);
    if (kind >= 2) { s.roughness = max(s.roughness, 0.75); s.specular = min(s.specular, 0.3); }
    return s;
  }
  if (s.model.w < 7.5) { return s; }
  let cell = vec2f(f32(tile % 4), f32(tile / 4));
  let auv = (cell + 0.02 + uv * 0.96) * 0.25;
  let dx = clamp(folF.dx * 0.24, vec2f(-0.02), vec2f(0.02)); let dy = clamp(folF.dy * 0.24, vec2f(-0.02), vec2f(0.02));
  let A = folTexAt(auv, FOLTEX_veins, dx, dy); let B = folTexAt(auv, FOLTEX_body, dx, dy);
  let fw = max(length(folF.dx), length(folF.dy));
  let near = (1.0 - smoothstep(0.06, 0.25, fw)) * K.x;
  let under = !si.front; let face = select(1.0, -1.0, under);
  let rnd = fract(si.extra.z); let green = s.aux.z;
  let vein = A.z * near; let body = (B.x - 0.5) * 2.0 * near; let rim = (1.0 - smoothstep(0.0, 0.35, B.z)) * near;

  let g = (A.xy * 2.0 - 1.0) * select(1.0, 0.9, aroid) * K.y * near;
  s.n = folBump(normalize(mix(si.n, s.n, mix(1.0, 0.8, near))), g * face);

  var alb = s.albedo * (1.0 + K2.x); var T = s.transmission * (1.0 + K2.y);
  let deep = select(0.0, 1.0, aroid) * green * K.x;
  alb *= mix(vec3f(1.0), vec3f(0.92, 0.96, 0.98), deep);
  if (under) { alb *= mix(vec3f(1.0), vec3f(0.8, 0.84, 0.72), K3.x * K.x * green); }
  alb *= 1.0 + body * 0.16;
  T *= 1.0 + body * 0.3 + rim * 0.15;
  let vk = saturate(vein * 1.3) * K.w * green;
  alb = mix(alb, alb * select(vec3f(1.45, 1.35, 1.25), vec3f(1.3, 1.25, 1.1), under), vk * 0.4);
  T *= 1.0 - 0.35 * vk;
  let vr = saturate(B.y * 1.4) * K2.z * green * select(0.0, 1.0, tile < 4 || tile == 15) * (0.4 + 0.6 * fract(rnd * 7.3));
  alb = mix(alb, vec3f(0.16, 0.17, 0.05) * (0.8 + 0.4 * B.x), vr * 0.6);
  T = mix(T, vec3f(0.28, 0.26, 0.06) * si.extra.w, vr * 0.5);
  let worn = step(0.8, fract(rnd * 13.7)) * near * green;
  let les = smoothstep(0.6, 0.9, B.w) * worn; let scuff = smoothstep(0.15, 0.35, B.w) * near;
  alb = mix(alb, vec3f(0.1, 0.07, 0.035), les * 0.8); T *= 1.0 - 0.7 * les;
  alb = max(mix(vec3f(luma(alb)), alb, 1.0 + K3.z * green), vec3f(0.0)) * (vec3f(1.0) + K3.w * green * vec3f(0.3, 0.05, -0.4));
  s.albedo = alb; s.transmission = clamp(T, vec3f(1e-4), vec3f(0.6));

  let crown = smoothstep(-0.2, 0.6, body);
  let gloss = select(select(0.9, 0.6, tile >= 12 && tile < 14), 1.25, aroid) * K.z;
  let loc = mix(1.0, 0.55 + 0.8 * crown, near) * (1.0 - 0.6 * vk) * (1.0 - 0.5 * scuff) * (1.0 - les);
  let gc = (t % 20) / 4; let shoot = select(select(1.0, 0.65, gc == 2), 1.3, gc == 3);
  folSpec.x *= mix(1.0, gloss * loc * shoot, K.x) * select(1.0, 0.5, under);
  s.aux.x *= mix(1.0, 0.75 + 0.3 * crown, near) * K3.y * mix(1.0, shoot, K.x);
  s.aux.w = max(s.aux.w, K4.x);
  s.roughness = mix(s.roughness, s.roughness * (1.1 - 0.2 * crown), near);
  folN = normalize(mix(si.n, s.n, 0.7));
  return s;
}`,
});
