import { hmOn, hmCost } from './x13hm-q.js';
const C = `var<private> x13hms_k: f32 = 0.0;
var<private> x13hms_t: vec2f = vec2f(0.0);
fn x13hms_on(fp: f32) {
  let q = saturate(tx_qRelief());
  x13hms_k = q * smoothstep(0.0008, 0.0014, fp) * (1.0 - smoothstep(0.015, 0.03, fp));
  x13hms_t = vec2f(0.0);
}
fn x13hms_h(x: f32, s: f32) -> f32 { return fract(sin(x * 12.9898 + s * 78.233) * 4375.8545); }
fn x13hms_n(x: f32, s: f32) -> f32 { let i = floor(x); let t = x - i; return mix(x13hms_h(i, s), x13hms_h(i + 1.0, s), t * t * (3.0 - 2.0 * t)); }
//                                                                                                               
fn x13hms_seam(a: f32, d: f32, hw: f32, fd: f32, fa: f32, s: f32, side: f32) {
  let ad = abs(d);
  let w = max(hw * 0.9, min(fd * 0.5, 0.01));
  let n = x13hms_n(a * 2.3, s);
  let mw = min(w + max(0.008 + 0.008 * n, fd * 1.1), 0.034);
  if (ad > mw + fd) { return; }
  let u = clamp(d / w, -1.0, 1.0);
  let vis = 1.0 - smoothstep(0.004, 0.01, fa);
  let rip = (x13hms_n((a + (1.0 - u * u) * w * 0.8) * 110.0, s + 3.0) - 0.5) * vis * (0.5 + x13hms_n(a * 23.0, s + 9.0));
  let core = mk_line(d, w, fd * 0.8);
  let run = 0.7 + 0.6 * x13hms_n(a * 7.0, s + 7.0);
  let dk = core * saturate(0.38 * run - rip * 0.4);
  //                                                          
  let lw = max(w * 0.5, min(fd * 0.55, 0.007));
  let lit = mk_line(d - side * (w + lw), lw, fd * 0.8) * (0.6 + 0.8 * x13hms_n(a * 5.0, s + 11.0)) * (1.0 + rip);
  let g = (x13hms_n(a * 70.0 + d * 160.0, s + 5.0) - 0.5) * (1.0 - smoothstep(0.004, 0.009, fa));
  let mg = max(mk_line(d, mw, fd) - core, 0.0) * (0.35 + 0.65 * smoothstep(0.2, 0.6, n));
  x13hms_t += vec2f(mg * 0.2 * (1.0 + 1.6 * g) + lit * 0.5 - dk, lit) * x13hms_k * 0.7;
}
//                                             
fn x13hms_mark(e: f32, px: f32, s: f32, v: f32) {
  let c = saturate((1.0 - e) / px + 0.5);
  let rim = c * saturate((e - 0.65) / px + 0.5) * (1.0 - smoothstep(0.3, 0.7, px));
  let dk = saturate(c * 0.2 * (0.75 + 0.5 * v) + rim * 0.35) * s;
  x13hms_t.x -= dk * x13hms_k * 0.75;
}
`;
const W = `
//                                                                                 
fn x13hms_g(uv: vec2f, dx: vec2f, dy: vec2f, fp: f32) -> vec4f {
  let k = x13hms_k;
  if (k <= 0.0) { return hm_steel_sg(uv, dx, dy, fp); }
  let a = dot(dx, dx); let b = dot(dy, dy); let sw = a < b;
  let L = select(dx, dy, sw); let S = select(dy, dx, sw);
  let s = S * mix(1.0, 0.8, k);
  var g: vec4f;
  if (max(a, b) > 3.0 * min(a, b)) {
    let l = L * mix(1.0, 0.45, k); let o = L * (0.25 * k);
    g = (hm_steel_sg(uv - o, l, s, fp) + hm_steel_sg(uv + o, l, s, fp)) * 0.5;
  } else { g = hm_steel_sg(uv, L * mix(1.0, 0.8, k), s, fp); }
  return g * (1.0 + vec4f(0.0, 0.0, 0.15, 0.3) * k);
}
fn x13hms_w(uv: vec2f, v: u32, dx: vec2f, dy: vec2f) -> vec4f {
  let k = x13hms_k;
  let a = dot(dx, dx); let b = dot(dy, dy);
  if (k <= 0.0 || max(a, b) < 4.0 * min(a, b)) { return hm_steel_sw(uv, v, dx, dy); }
  let sw = a < b;
  let L = select(dx, dy, sw); let S = select(dy, dx, sw);
  let l = L * mix(1.0, 0.5, k); let o = L * (0.25 * k);
  let p = uv - o; let q = uv + o;
  return (hm_steel_sw(vec2f(p.x, clamp(p.y, -0.031, 0.031)), v, l, S) + hm_steel_sw(vec2f(q.x, clamp(q.y, -0.031, 0.031)), v, l, S)) * 0.5;
}
`;
const S = [
  [
    'fn sk_steel(c: SkCtx) -> SkSurf {',
    'fn sk_steel(c: SkCtx) -> SkSurf {\n  x13hms_k = 0.0; if (c.hull) { x13hms_on(c.fp); }',
  ],
  ['let G = hm_steel_sg(', 'let G = x13hms_g('],
  [
    'let near = 1.0 - mk_ss(0.005, 0.011, fd);',
    'let near = 1.0 - mk_ss(0.005 + 0.008 * x13hms_k, 0.011 + 0.012 * x13hms_k, fd);',
  ],
  ['let t = hm_steel_sw(', 'let t = x13hms_w('],
  ['(1.0 - mk_ss(0.0012, 0.003, fa));', '(1.0 - mk_ss(0.0012 + 0.0015 * x13hms_k, 0.003 + 0.003 * x13hms_k, fa));'],
  [
    'o.bead = saturate(cov * k * mix(show, 0.15, 1.0 - far));',
    'o.bead = saturate(cov * k * mix(show, 0.15, 1.0 - far));\n  if (x13hms_k > 0.0) { x13hms_seam(a, d, hw, fd, fa, f32(seed & 63u), select(-1.0, 1.0, key >= 0.0)); }',
  ],
  ['let sp = h + f * 0.2;', 'let sp = h + f * (0.2 - 0.1 * x13hms_k);'],
  [
    'return (1.0 - smoothstep(1.0 - w, 1.0 + w * 0.6, e)) * keep;',
    'let c0 = (1.0 - smoothstep(1.0 - w, 1.0 + w * 0.6, e)) * keep;\n  if (x13hms_k <= 0.0) { return c0; }\n  let px = max(length(o / sp * f / sp) / max(e, 0.3), 0.05) * 0.8;\n  return mix(c0, saturate((1.0 - e) / px + 0.5) * min(keep * 1.15, 1.0), x13hms_k);',
  ],
  ['cv = c0; m.tone = t0;', 'cv = c0; m.tone = t0 * (1.0 - 0.7 * x13hms_k);'],
  [
    'm.cov = cv * s;',
    'm.cov = cv * s;\n  if (x13hms_k > 0.0 && sh == 0) { let gg = clamp(fm * 0.75 / r, 1.0, 2.4); x13hms_mark(d / (r * gg), max(dot(abs(e) / max(d, 1e-5), f), 2e-4) / (r * gg), saturate(s * 1.3), fract(B.w * 5.3 + s * 7.1)); }',
  ],
  ['let lim = vec2f(0.01, 0.02);', 'let lim = vec2f(0.01, 0.02) * (1.0 + 0.6 * x13hms_k);'],
  [
    'o.alb = fin.alb; o.rough = clamp(fin.rough, 0.06, 0.8);',
    'o.alb = fin.alb; o.rough = clamp(fin.rough, 0.06, 0.8);\n  if (x13hms_k > 0.0) { o.alb *= clamp(1.0 + x13hms_t.x, 0.3, 1.5); o.sheen += 0.06 * saturate(x13hms_t.y); }',
  ],
];
const F = [
  ['var s1 = s;', 'var s1 = s;\n  x13hmf_k = 0.0; if (hull) { x13hmf_on(fp); }'],
  ['if (ad0 > max(rw + A.x * 1.5 + 0.006,', 'if (ad0 > max(rw + A.x * 1.5 + 0.006 + 0.02 * x13hmf_k,'],
  [
    'let near = 1.0 - mk_ss(0.003, 0.01, fd);',
    'let near = 1.0 - mk_ss(0.003 + 0.008 * x13hmf_k, 0.01 + 0.012 * x13hmf_k, fd);',
  ],
  [
    'let fine = 1.0 - mk_ss(0.003, 0.005, fd);',
    'let fine = 1.0 - mk_ss(0.003 + 0.005 * x13hmf_k, 0.005 + 0.008 * x13hmf_k, fd);',
  ],
  [
    'if (ad > max(cw * 1.3, min(fd * 0.5, hw * 4.0)) + fd + 0.002) { return m; }',
    'if (x13hmf_k > 0.0) { x13hmf_seam(a, d, hw, fd, fa, 17.0, select(-1.0, 1.0, dot(n, P.L.xy + 0.35 * P.V.xy) >= 0.0)); }\n  if (ad > max(cw * 1.3, min(fd * 0.5, hw * 4.0)) + fd + 0.002) { return m; }',
  ],
  ['let far = 1.0 - mk_ss(0.01, 0.022, P.fp);', 'let far = 1.0 - mk_ss(0.01 + 0.006 * x13hmf_k, 0.022, P.fp);'],
  [
    'let soft = min(fw / g, reach) + r * ft_FIN3.x * (0.75 + 0.5 * r5);',
    'let soft = min(fw / g, reach) * (1.0 - 0.2 * x13hmf_k) + r * ft_FIN3.x * (0.75 + 0.5 * r5) * (1.0 - 0.85 * x13hmf_k);',
  ],
  ['/ sqrt(g);', '/ mix(sqrt(g), 1.0, 0.5 * x13hmf_k);'],
  [
    'let vis = (1.0 - mk_ss(0.003, 0.01, max(fl.x, fl.y))) * (1.0 - P.dp);',
    'let vis = (1.0 - mk_ss(0.003 + 0.006 * x13hmf_k, 0.01 + 0.01 * x13hmf_k, max(fl.x, fl.y))) * (1.0 - P.dp);',
  ],
  [
    'cv *= st * edge;',
    'cv *= st * edge;\n  if (x13hmf_k > 0.0) { x13hmf_mark(d / g / (r * 0.95), max(fw / g / r, 0.05), saturate(st * 1.6) * edge, r4); }',
  ],
  ['m.band = max(m.band, ht * 0.3);', 'm.band = max(m.band, ht * 0.3 * (1.0 - 0.6 * x13hmf_k));'],
  [
    'return o;\n}\n\n// ----',
    'if (x13hmf_k > 0.0) { let z = x13hmf_t * saturate((o.metal - 0.5) * 2.5); o.albedo *= clamp(1.0 + z.x, 0.3, 1.5); o.sheen += 0.06 * saturate(z.y); x13hmf_k = 0.0; }\n  return o;\n}\n\n// ----',
  ],
];
function edit(src, L, add) {
  if (!hmOn) return src;
  let o = src;
  for (const [a, b] of L) {
    if (!o.includes(a)) return src;
    o = o.replace(a, () => b);
  }
  hmCost('more-steel', { lock: 0.12, work: 0.08, close: 0.11, 'work-2': 0.08, '*': 0.1 });
  return o + add;
}
export const more = (n, src) =>
  !hmOn
    ? src
    : n === 'steel'
      ? edit(src, S, C + W)
      : n === 'features'
        ? edit(src, F, C.replaceAll('x13hms_', 'x13hmf_'))
        : src;
