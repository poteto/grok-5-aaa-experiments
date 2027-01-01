//
//
export const GRADE_WGSL = /* wgsl */ `
//                                                                               
fn grL(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn grAgxC(x: vec3f) -> vec3f { let x2 = x * x; let x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; }
fn grAgx(c0: vec3f, con: f32, sat: f32) -> vec3f {
  let i = mat3x3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  let o = mat3x3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  var c = i * max(c0, vec3f(1e-10));
  c = grAgxC((clamp(log2(c), vec3f(-12.47393), vec3f(4.026069)) + 12.47393) / 16.5);
  c = pow(max(c, vec3f(0)), vec3f(con)); let l = grL(c); c = l + sat * (c - l);
  return clamp(o * c, vec3f(0), vec3f(1));
}
fn grFilm(c: vec3f) -> vec3f {
  let i = mat3x3f(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  let o = mat3x3f(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  let x = i * (c * 1.25);
  let f = clamp(o * clamp((x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.4329510) + 0.238081), vec3f(0), vec3f(1)), vec3f(0), vec3f(1));
  return select(1.055 * pow(f, vec3f(1.0 / 2.4)) - 0.055, f * 12.92, f < vec3f(0.0031308));
}
//                                                                                                         
fn grBright(o: vec3f, k: f32) -> vec3f {
  if (k <= 0.0) { return o; }
  let y = grL(o); let mx = max(o.r, max(o.g, o.b));
  //                                                                          
  let w = k * (1.0 - smoothstep(0.18, 0.45, (mx - min(o.r, min(o.g, o.b))) / max(mx, 1e-3)));
  let t = clamp((y - 0.45) / 0.55, 0.0, 1.0); let yy = y + w * 0.22 * t * t * (3.0 - 2.0 * t) * (1.0 - t * 0.6);
  let q = o * (min(yy, 1.05) / max(y, 1e-4)); return clamp(q, vec3f(0), vec3f(1));
}
fn of_grade(c0: vec3f, uv: vec2f, p0: vec4f) -> vec3f {
  let bright = floor(p0.w / 4.0); let p = vec4f(p0.xyz, p0.w - bright * 4.0);
  var c = max(c0, vec3f(0)) * (1.0 - GRADE_VIG * smoothstep(0.3, 1.1, length((uv - 0.5) * vec2f(1.7778, 1.0))));
  let l0 = grL(c);
  //                                                                                                
  let toe = 1.0 + p.w * smoothstep(0.0, 0.012, l0) * (1.0 - smoothstep(0.02, 0.35, l0));
  c *= toe;
  let lum = grL(c);
  c *= mix(vec3f(1.0), mix(vec3f(0.9, 0.98, 1.12), vec3f(1.06, 1.0, 0.93), smoothstep(0.03, 0.8, lum)), p.z);
  return grBright(mix(grAgx(c, p.x, p.y), grFilm(c), GRADE_FILM), bright / 50.0);
}
`;
//
//
//
//
function finishCode(src, q) {
  const f = (k, d) => (+(q[k] ?? d)).toFixed(4);
  const a =
    '  c *= mix(vec3f(1.0), mix(vec3f(0.9, 0.98, 1.12), vec3f(1.06, 1.0, 0.93), smoothstep(0.03, 0.8, lum)), p.z);\n  return grBright(mix(grAgx(c, p.x, p.y), grFilm(c), GRADE_FILM), bright / 50.0);';
  return src.replace(
    a,
    `  let mx = max(c.r, max(c.g, c.b)); let ch = (mx - min(c.r, min(c.g, c.b))) / max(mx, 1e-6);
  let tint = mix(vec3f(1.0 - ${f('cool', 0.1)}, 0.99, 1.0 + ${f('cool', 0.1)} * 1.4), vec3f(1.0 + ${f('warm', 0.05)}, 1.0, 1.0 - ${f('warm', 0.05)} * 1.3), smoothstep(0.04, 0.9, lum));
  c *= mix(vec3f(1.0), tint / grL(tint), p.z * (1.0 - ${f('hold', 0.8)} * smoothstep(0.45, 0.9, ch)));
  let o = mix(grAgx(c, p.x, p.y), grFilm(c), GRADE_FILM);
  let y = grL(o); let yy = clamp(y + ${f('curve', 0)} * (y - 0.32) * y * (1.0 - y) * 4.0, 0.0, 1.0);
  return grBright(clamp(o * (yy / max(y, 1e-4)), vec3f(0), vec3f(1)), bright / 50.0);`,
  );
}
export const gradeCode = (g = {}) =>
  (g.finish ? finishCode(GRADE_WGSL, g.finish) : GRADE_WGSL)
    .replace('GRADE_FILM', (g.film ?? 0.6).toFixed(3))
    .replace('GRADE_VIG', (g.vignette ?? 0.35).toFixed(3));
export const GRADE_DEFAULT = {
  contrast: 1.15,
  saturation: 1.1,
  split: 0.6,
  toe: 0.4,
  film: 0.6,
  vignette: 0.35,
  bloom: 0.08,
  glare: 0.8,
};
export const gradeParams = (g) => {
  g = { ...GRADE_DEFAULT, ...g };
  return [
    g.contrast,
    g.saturation,
    g.split,
    (g.toe || 0) + 4 * Math.round(Math.min(1, Math.max(0, g.bright || 0)) * 50),
  ];
};

//
//
export function exposureFrom(samples, { key = 0.2, amount = 0.25, lo = 0.85, hi = 1.2 } = {}) {
  if (!samples.length || samples.length < 8) return 1;
  const v = samples.filter((x) => x > 1e-5).sort((a, b) => a - b);
  if (v.length < 8) return hi;
  const m = v[Math.floor(v.length * 0.8)];
  return Math.min(hi, Math.max(lo, Math.pow(key / m, amount)));
}
