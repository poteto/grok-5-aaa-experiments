import { bakeTextures } from '../../lib/bake.js';

const WGSL = `
//
fn chips(uv: vec2f, per: i32, seed: u32, share: f32) -> vec4f {
  let p = uv * f32(per); let i = vec2i(floor(p)); let f = p - floor(p);
  var o = vec4f(0.0); var best = 0.0;
  let aa = f32(per) / 768.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec2i(x, y); let c = tWrap(i + g, vec2i(per));
    if (tHash1(c, seed + 3u) > share) { continue; }
    let a = tHash2(c, seed); let b = tHash2(c, seed + 5u); let t = tHash2(c, seed + 9u);
    let an = t.x * 6.2832; let ax = vec2f(cos(an), sin(an)); let ay = vec2f(-ax.y, ax.x);
    let r = 0.28 + 0.3 * b.y; let len = r * (0.2 + 1.0 * b.x * b.x);
    let d = f - (vec2f(g) + a);
    let u = dot(d, ax); let q = vec2f(u - clamp(u, -len, len), dot(d, ay)) / r;
    let l = length(q);
    let w = saturate((1.0 - l) * r / aa + 0.5);
    if (w > best) {
      best = w;
      let s = q.x * ax + q.y * ay;
      o = vec4f(select(mix(-1.0, -0.35, t.y * 2.0), mix(0.4, 1.0, t.y * 2.0 - 1.0), t.y > 0.5) * w, s * w, w);
    }
  } }
  return o;
}
fn bake(uv: vec2f, layer: i32) -> vec4f {
  let a = chips(uv, 48, 3u, 0.45); let b = chips(uv + 0.37, 96, 17u, 0.6) * 0.8;
  let v = a + b * (1.0 - a.w);
  return clamp(vec4f(v.xyz * 0.5 + 0.5, v.w), vec4f(0.0), vec4f(1.0));
}
`;
export function bakeGrit(device) {
  const [t] = bakeTextures(device, { label: 'sandGrit', size: 768, layers: 1, wgsl: WGSL, lazy: true });
  return t.createView({ dimension: '2d' });
}
