import { CONFIG } from './config.js';
export const LENS = { soft: 0.1, fringe: 0.8, veil: 0.008, halo: 0.03, clarity: 0.1, grain: 0.012, size: 1.3 };
export const lensOf = () => {
  const c = globalThis.__cfg?.config?.lens ?? globalThis.__cfg?.lens ?? CONFIG.lens;
  return c === false ? null : { ...LENS, ...(c || {}) };
};
/*                                                                                        */
export function lensFinal(src, K = lensOf()) {
  if (!K) return src;
  const f = (k) => (+K[k]).toFixed(5);
  const a = '  let b = textureSampleLevel(bl, s, uv, 0).rgb / 6.0;';
  const b = '  let o = clamp(of_grade(c, uv, U.e), vec3f(0), vec3f(1));';
  const e = '  return vec4f(o + n * min(vec3f(1), min(o, 1.0 - o) * 255.0), 1);';
  if (![a, b, e].every((x) => src.includes(x))) return src;
  const lib = /* wgsl */ `
fn lnY(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn lnN(p: vec2f, f: u32) -> f32 { let i = vec2i(floor(p)); let t = fract(p); let w = t * t * (3.0 - 2.0 * t); let q = vec2u(i + 4096);
  return mix(mix(hs(q, f), hs(q + vec2u(1u, 0u), f), w.x), mix(hs(q + vec2u(0u, 1u), f), hs(q + vec2u(1u, 1u), f), w.x), w.y) - 0.5; }
`;
  return src
    .replace('@fragment fn fs(', lib + '@fragment fn fs(')
    .replace(
      a,
      /* wgsl */ `  let lq = floor(max(U.e.w, 0.0) / 4096.0); let lk = select(1.0, (lq - 1.0) / 8.0, lq > 0.5);
  let px1 = U.b.y / 1080.0; let cc = (uv - 0.5) * vec2f(U.b.x / U.b.y, 1.0); let rr = length(cc);
  if (lk > 0.0) {
    let fr = cc * (rr * ${f('fringe')} * lk * px1) / U.b.xy;
    let cr = textureSampleLevel(img, s, uv + fr, 0).r; let cb = textureSampleLevel(img, s, uv - fr, 0).b;
    let c0 = textureSampleLevel(img, s, uv, 0).rgb;
    c = max(c + vec3f(cr - c0.r, 0.0, cb - c0.b), vec3f(0));
    let sp = max(px1, 1.0) / U.b.xy;
    let dg = (textureSampleLevel(img, s, uv + sp, 0).rgb + textureSampleLevel(img, s, uv - sp, 0).rgb + textureSampleLevel(img, s, uv + vec2f(sp.x, -sp.y), 0).rgb + textureSampleLevel(img, s, uv + vec2f(-sp.x, sp.y), 0).rgb) * 0.25;
    c = mix(c, dg, clamp(${f('soft')} * lk * (1.0 + rr), 0.0, 0.8));
  }
` +
        a +
        /* wgsl */ `
  if (lk > 0.0) {
    let yc = max(lnY(c), 1e-5); let yb = max(lnY(b), 1e-5);
    let dl = clamp(log2(yc / yb), -2.5, 2.5);
    c *= exp2(dl * ${f('clarity')} * lk * (1.0 - smoothstep(1.2, 2.5, abs(dl))));
    c = mix(c, b, clamp(${f('veil')} * lk, 0.0, 0.5));
    let hot = smoothstep(0.5, 2.5, yb * U.a.x);
    c += b * vec3f(1.0, 0.72, 0.55) * (${f('halo')} * lk * hot);
  }`,
    )
    .replace(
      b,
      '  let ge = vec4f(U.e.xyz, U.e.w - lq * 4096.0);\n  var o = clamp(of_grade(c, uv, ge), vec3f(0), vec3f(1));',
    )
    .replace(
      e,
      /* wgsl */ `  if (lk > 0.0) {
    let fr2 = u32(U.a.z) / 2u; let gp = fc.xy / (${f('size')} * max(px1, 0.75));
    let g1 = lnN(gp, fr2) * 1.6 + lnN(gp * 0.5 + 17.0, fr2 + 7u) * 0.7;
    let g3 = vec3f(lnN(gp + 91.0, fr2 + 3u), g1 * 0.5, lnN(gp + 53.0, fr2 + 5u));
    let y = lnY(o); let w = smoothstep(0.0, 0.12, y) * (1.0 - 0.75 * smoothstep(0.6, 1.0, y)) * (0.6 + 1.6 * y * (1.0 - y));
    o = clamp(o + (g1 + g3 * 0.35) * (${f('grain')} * lk * w), vec3f(0), vec3f(1));
  }
` + e,
    );
}
