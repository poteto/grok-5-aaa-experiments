import { SAMPLE, tight, FINE } from '../astro/fabric/x13texsuit-stream.js';
const MORE = [
  [
    'if (!rub && q.z > 0.0) { let r = @get(q.xy, t, 7u) * q.z; d += vec4f(select(r.yx, r.xy, q.w > 0.5), r.zw); }',
    'var pk = vec3f(0); if (!rub && q.z > 0.0) { let r = @get(q.xy, t, 7u) * q.z; d += vec4f(select(r.yx, r.xy, q.w > 0.5), r.zw); pk = vec3f(select(r.yx, r.xy, q.w > 0.5), r.z); }',
  ],
  [
    'return o;',
    `if (t > 0.0006 && !rub && q.z > 0.0) {
    //                                                                                          
    let kf = @far(t) * (1.0 - h.met) * mix(0.4, 1.0, smoothstep(0.1, 0.6, dot(i.ng, V)));
    if (kf > 0.0) {
      let w = q.z * (1.0 - smoothstep(0.008, 0.016, select(abs(@s.y), length(kp), q.y < 0.108)));
      let u = @more(uv * 0.8 + f32(reg) * 0.037, t * 0.7, 4u);
      let m = vec4f(pk.xy * 1.2, 0.0, clamp(-pk.z * 4.0, -1.0, 1.0)) + vec4f(u.xy, 0.0, u.w) * (0.5 * w);
      o = @deep(o, i, m * kf, 0.8, 0.0, kf * max(w, 0.5 * q.z), vec2f(0.9, 1.1));
    }
  }
  let kn = @near(t) * (1.0 - h.met) * mix(0.4, 1.0, smoothstep(0.1, 0.6, dot(i.ng, V)));
  if (kn > 0.0 && !rub) {
    var m = @more(uv * ws + f32(reg) * 0.037, t * ws.x * 1.4, 1u) * (kn * (1.0 - 0.5 * saturate(h.web)));
    if (q.z > 0.0) { let u = @more(q.xy, t, 3u) * (q.z * kn); m += vec4f(select(u.yx, u.xy, q.w > 0.5), u.zw); }
    return @deep(o, i, m, 0.8, 0.0, kn, vec2f(0.9, 1.1));
  }
  return o;`,
  ],
];
export const x13texsuitGlove = () =>
  SAMPLE('x13texsuit_g') +
  tight(
    FINE(
      `
var<private> @s: vec4f; //                                                                  
var<private> @m: f32;
var<private> @a: f32;
var<private> @cap: f32;
fn @row(d: f32, a: f32, k0: f32) {
  let k = k0 * @m;
  if (glv_full && k > 0.05 && abs(d) < 0.0165 && (@s.z <= 0.0 || abs(d) < abs(@s.y))) { @s = vec4f(a, d, k, @a); }
}

fn @apply(o0: MkOut, i: MkIn, V: vec3f, h: GlvH, reg: u32, ex: vec4f, t: f32) -> MkOut {
  if (t >= 0.005) { return o0; }
  var o = o0; var uv = i.uv; let rub = h.rub > 0.5; let cuff = reg == 10u;
  var q = @s; var kp = vec2f(1.0);
  q.y += 0.126; q.z = saturate(q.z * select(1.0, 1.6, cuff));
  if (reg < 5u) {
    let c = max(ex.w, 0.01); uv.x -= c * floor(uv.x / c + select(0.5, 0.0, rub && @cap < 0.5));
    kp = vec2f(uv.x, uv.y - select(ex.x + 0.002, ex.y, uv.y > 0.5 * (ex.x + ex.y)));
    if (reg > 0u && uv.y < 0.5 * ex.x + 0.01) { kp.y = uv.y - 0.02; }
  }
  if (reg == 8u) { let e = uv.x - 0.012; kp = vec2f(uv.x - 0.014 - 0.03 * clamp(round((uv.x - 0.014) / 0.03), -2.0, 1.0), uv.y - 0.095 + 6.0 * e * e); }
  //                                                                     
  if (length(kp) < 0.016 && (q.z <= 0.0 || abs(@s.y) > 0.004)) { q = vec4f(kp + vec2f(0.018 + 0.036 * f32(reg & 3u), 0.018 + 0.036 * f32(glv_seed % 3u)), 1.0, 1.0); }
  let ws = select(vec2f(1.0), vec2f(0.7, 0.4), h.web > 0.5);
  var d = @get(uv * ws + f32(reg) * 0.037, t * ws.x, select(1u, select(4u, 5u, @cap > 0.5), rub)) * select(1.0, 1.3, cuff) * (1.0 - 0.5 * saturate(h.web));
  if (!rub && q.z > 0.0) { let r = @get(q.xy, t, 7u) * q.z; d += vec4f(select(r.yx, r.xy, q.w > 0.5), r.zw); }
  d *= (1.0 - smoothstep(0.003, 0.005, t)) * (1.0 - h.met) * mix(0.4, 1.0, smoothstep(0.1, 0.6, dot(i.ng, V)));
  let s0 = -dot(d.xy, vec2f(0.39, 0.7));
  let s = 0.7 * s0 / sqrt(0.49 + s0 * s0);
  o.s.albedo = min(o.s.albedo * (1.0 + d.z) * exp2(s), vec3f(0.97));
  o.s.n = normalize(o.s.n - i.tangent * d.x - i.btan * d.y);
  o.s.rough = clamp(o.s.rough + d.w, 0.15, 1.0);
  o.selfShadow = max(o.selfShadow, saturate(-d.z * 1.2 - s * 0.3));
  return o;
}
`,
      MORE,
    ),
    'x13texsuit_g',
  );
