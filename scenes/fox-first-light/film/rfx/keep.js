const f = (v) => (+v).toExponential(5);
const GT =
  'fn gT(uv: vec2f, l: i32, gx: vec2f, gy: vec2f) -> vec4f { return textureSampleGrad(hwG, repeatSmp, uv, l, gx, gy); }';

const FAR = [];
export function keepOf(SPEC, part, dflt) {
  const pick = (k) => (Array.isArray(k) ? k[(SPEC.parts || dflt).indexOf(part)] : k);
  FAR[part] = +pick(SPEC.hostKeepFar) || 0;
  const k = SPEC.hostKeep;
  if (k == null) return 1;
  const v = Array.isArray(k) ? k[(SPEC.parts || dflt).indexOf(part)] : k;
  return v == null || !Number.isFinite(+v) ? 1 : Math.min(1, Math.max(0, +v));
}

export function keepPatch(code, per, strength) {
  if (!per.some((p) => p && p.keep < 1) || !code.includes(GT)) return code;
  const A = (g) => `array<f32, 4>(${[0, 1, 2, 3].map((i) => f(per[i] ? g(per[i]) : 0)).join(', ')})`;
  const fns = `${GT}
var<private> txk_w: vec4f = vec4f(0.0);
var<private> txk_l: vec4f = vec4f(5.0);
fn txk_set(ux: vec2f, uy: vec2f, ew: f32, k: f32) {
  let fa = length(ux); let fb = length(uy); let foot = max(min(fa, fb), max(fa, fb) * 0.25);
  var a = ${A((p) => 1 - p.keep)}; var r = ${A((p) => p.reach)}; var m = ${A((p) => p.lod)};
  var fr = array<f32, 4>(${[0, 1, 2, 3].map((i) => f(per[i]?.far || FAR[i] || 0)).join(', ')});
  var w = vec4f(0.0);
  for (var i = 0; i < 4; i++) { if (a[i] > 0.0) { w[i] = a[i] * saturate(k) * select(1.0 - smoothstep(r[i] * 0.6, r[i], foot), 1.0 - smoothstep(fr[i] * 0.5, max(fr[i], 1e-6), foot), fr[i] > 0.0); } }
  if (ew > 0.6) { w.x = w.w; m[0] = m[3]; }
  txk_w = w; txk_l = vec4f(m[0], m[1], m[2], m[3]);
}
fn txk_k(l: i32) -> f32 { return txk_w[clamp(l / 2, 0, 2)]; }
// reads of layers 0-5 lean toward a coarse mip; the masks in .a of layers 3 and 5 and layers 6, 7 stay as they are
fn txk_T(uv: vec2f, l: i32, gx: vec2f, gy: vec2f) -> vec4f {
  let a = gT(uv, l, gx, gy);
  if (l > 5) { return a; }
  let w = txk_w[l / 2];
  if (w <= 0.0) { return a; }
  let c = textureSampleLevel(hwG, repeatSmp, uv, l, max(txk_l[l / 2], log2(max(max(length(gx), length(gy)) * 1024.0, 1.0))));
  var o = mix(a, c, w);
  if ((l & 1) == 0) { o = vec4f(sqrt(mix(a.rgb * a.rgb, c.rgb * c.rgb, w)), o.a); }
  else if (l == 3 || l == 5) { o.a = a.a; }
  return o;
}
fn txk_L(uv: vec2f, l: i32, lod: f32) -> vec4f {
  let a = textureSampleLevel(hwG, repeatSmp, uv, l, lod);
  let w = txk_k(l);
  if (w <= 0.0) { return a; }
  let c = textureSampleLevel(hwG, repeatSmp, uv, l, max(lod, txk_l[l / 2]));
  return vec4f(sqrt(mix(a.rgb * a.rgb, c.rgb * c.rgb, w)), mix(a.a, c.a, w));
}`;
  code = code.replace(GT, () => fns);
  code = code.replace(/(?<!fn |[\w.])gT\(uv, ([0-5]), gx, gy\)/g, 'txk_T(uv, $1, gx, gy)');
  code = code.replace('let pm = gL(uv, 0, 4.0).rgb;', 'let pm = txk_L(uv, 0, 4.0).rgb;');
  code = code.replace(
    /gSelf\(i\.gu, G\.layer, G\.h, lt, G\.depth \* hwU\.i\.y, max\(glod, 1\.0\), ignT\(i\.pos\.xy\)\)/g,
    (m) => `mix(${m}, 1.0, txk_k(G.layer))`,
  );
  return code.replace('var gThrough = vec3f(0.0);', `txk_set(ux, uy, i.e.w, ${strength}); var gThrough = vec3f(0.0);`);
}

export const SOFT = `fn txk_soft(alb: vec3f, uv: vec2f, l: i32, ux: vec2f, uy: vec2f) -> vec3f {
  let a = textureSampleGrad(hwG, repeatSmp, uv, l, ux, uy).rgb; let c = textureSampleLevel(hwG, repeatSmp, uv, l, 5.0).rgb;
  return min(alb * clamp((c * c + 0.004) / (a * a + 0.004), vec3f(0.4), vec3f(2.5)), max(alb, vec3f(0.9)));
}
`;

export const HOSTN = 'if (o.hostN != 1.0) { n = normalize(ng + (n - ng) * max(o.hostN, 0.0)); }';

export const SNOWPX = `fn tx_px(dist: f32) -> f32 { return dist * 2.0 * frame.resolution.w / abs(frame.proj[1][1]); }
fn tx_snowfoot(dist: f32, v: vec3f, gb0: vec2f) -> f32 {
  let px = tx_px(dist); let ns = normalize(mix(normalize(vec3f(-gb0.x, 1.0, -gb0.y)), vec3f(0.0, 1.0, 0.0), 0.6));
  return px * max(1.0, 0.25 / max(dot(v, ns), 0.03));
}
`;
