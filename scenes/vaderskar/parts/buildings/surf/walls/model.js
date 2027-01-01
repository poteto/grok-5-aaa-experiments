export const MODEL = /* wgsl */ `
fn wallsLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn wallsSat(c: vec3f, s: f32) -> vec3f { return max(mix(vec3f(wallsLum(c)), c, s), vec3f(0.0)); }
fn wallsCov(r: f32, c: f32, w: f32) -> f32 {
  let t = 1.0 - c;
  return clamp((r - t) / (2.0 * w) + 0.5, 0.0, 1.0) * smoothstep(0.0, 0.03, c) ;
}
fn wallsWood(T: vec3f, cls: f32) -> vec3f {
  let l = wallsLum(T);
  let grey = vec3f(1.12, 0.99, 0.89) * clamp(0.04 + l * 0.75, 0.05, 0.1);
  return mix(grey, T / max(l, 0.01) * wallsLum(grey), mix(0.36, 0.28, cls));
}
fn wallsPaint(T: vec3f, cls: f32, f: f32, d: f32, w: f32, v: f32) -> vec3f {
  let l = wallsLum(T);
  let pale = mix(T, vec3f(l) * vec3f(1.25, 0.96, 0.9), 0.26) * 1.36;
  let deep = wallsSat(T, 1.06) * vec3f(0.86, 0.82, 0.83);
  var c = mix(T, pale, clamp(f, 0.0, 1.0));
  c = mix(c, deep, clamp(-f, 0.0, 1.0));
  c *= v;
  let wood = wallsWood(T, cls) * mix(1.0, v, 0.6);
  c = mix(c, wood, w * mix(0.8, 0.86, cls));
  let wet = wallsSat(c, 0.85) * vec3f(0.5, 0.5, 0.52) + vec3f(0.004, 0.0036, 0.003);
  return mix(c, wet, clamp(d, 0.0, 1.0));
}
fn wallsOil(T: vec3f, f: f32, d: f32, w: f32, v: f32) -> vec3f {
  let l = wallsLum(T);
  var c = mix(T, wallsSat(T, 0.8) * 1.06 + 0.01, clamp(f, 0.0, 1.0) * 0.6) * mix(1.0, v, 0.5);
  c = mix(c, vec3f(0.17, 0.15, 0.125), w * 0.85);
  return mix(c, c * vec3f(0.62, 0.60, 0.57), clamp(d, 0.0, 1.0));
}
fn wallsBare(T: vec3f, f: f32, d: f32, w: f32, v: f32) -> vec3f {
  let l = wallsLum(T);
  var c = mix(T, vec3f(l) * vec3f(1.02, 1.0, 0.97) * 1.3, clamp(f, 0.0, 1.0) * 0.8);
  c = mix(c, T * vec3f(1.0, 0.86, 0.72) * 0.85, clamp(-f, 0.0, 1.0));
  c *= v * (1.0 + 0.15 * w);
  return mix(c, c * vec3f(0.5, 0.5, 0.5), clamp(d, 0.0, 1.0));
}
fn wallsModel4(T: vec3f, kind: f32, cls: f32, a: vec4f) -> vec3f {
  if (kind > 2.5) { return wallsBare(T, a.x, a.y, a.z, a.w); }
  if (kind > 1.5) { return wallsOil(T, a.x, a.y, a.z, a.w); }
  return wallsPaint(T, cls, a.x, a.y, a.z, a.w);
}
fn wallsModel(T: vec3f, kind: f32, cls: f32, a: vec4f) -> vec3f {
  return wallsModel4(T, kind, cls, vec4f(a.x * 2.0 - 1.0, a.y, a.z, a.w * 2.0));
}

fn wallsTint(c: vec3f, tint: f32) -> vec3f {
  if (tint == 0.0) { return c; }
  let l = wallsLum(c);
  var t = select(wallsSat(c, 0.86) * vec3f(0.98, 1.0, 1.14), wallsSat(c, 1.12) * vec3f(1.0, 1.03, 0.88), tint > 0.0);
  t *= l / max(wallsLum(t), 1e-4);
  return mix(c, t, abs(tint));
}
fn wallsModelW(T: vec3f, kind: f32, cls: f32, a: vec4f, s: f32, tint: f32) -> vec3f {
  if (s <= 0.0) { return wallsModel4(T, kind, cls, a); }
  let f = a.x; let d = clamp(a.y, 0.0, 1.0); let w = a.z; let v = a.w;
  let l = wallsLum(T);
  var c: vec3f;
  if (kind > 2.5) {
    c = mix(T, vec3f(l) * 1.4, clamp(f, 0.0, 1.0) * 0.85);
    c = mix(c, T * vec3f(1.0, 0.84, 0.7) * 0.75, clamp(-f, 0.0, 1.0));
    c = wallsTint(c, tint) * v * (1.0 + 0.2 * w);
    c = mix(c, c * vec3f(0.45, 0.46, 0.43), d);
  } else if (kind > 1.5) {
    c = mix(T, wallsSat(T, 0.75) * 1.1 + 0.012, clamp(f, 0.0, 1.0) * 0.7);
    c = mix(c, T * 0.9, clamp(-f, 0.0, 1.0));
    c = wallsTint(c, tint * 0.5) * mix(1.0, v, 0.7);
    c = mix(c, vec3f(0.16, 0.15, 0.135), w * 0.85);
    c = mix(c, c * vec3f(0.52, 0.52, 0.48), d);
  } else {
    let pale = mix(T, vec3f(l) * vec3f(1.45, 0.9, 0.84), 0.32) * 1.45;
    let deep = wallsSat(T, 1.06) * vec3f(0.82, 0.76, 0.78);
    c = mix(T, pale, clamp(f, 0.0, 1.0));
    c = mix(c, deep, clamp(-f, 0.0, 1.0));
    c = wallsTint(c, tint) * v;
    let g = clamp(0.045 + l * 0.95, 0.065, 0.13);
    let grey = mix(vec3f(1.1, 1.0, 0.92) * g, T / max(l, 0.01) * g, mix(0.25, 0.3, cls));
    let wood = mix(grey, wallsWood(T, cls) * 1.15, cls * 0.6) * mix(1.0, v, 0.5);
    c = mix(c, wood, w * 0.9);
    let wet = wallsSat(c, 0.8) * vec3f(0.42, 0.43, 0.40) + vec3f(0.003, 0.0035, 0.002) * d;
    c = mix(c, wet, d);
  }
  if (s < 1.0) { c = mix(wallsModel4(T, kind, cls, a), c, s); }
  return c;
}
`;
