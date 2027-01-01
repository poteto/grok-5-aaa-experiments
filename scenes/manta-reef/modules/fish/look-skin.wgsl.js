export const SKIN_WGSL = `
//
fn skinNoise(q: vec2f, f: vec2f, px: f32) -> f32 {
  let vis = 1.0 - smoothstep(0.2, 0.6, px * max(f.x, f.y));
  if (vis <= 0.0) { return 0.0; }
  return (vnoise2(q * f) - 0.5) * vis;
}

//
//
fn skinGrain(q: vec2f, seed: f32, px: f32, k: f32) -> vec4f {
  let y = q.y * (1.0 + 0.9 * (q.x - 0.4) * (q.x - 0.4));
  let n = 70.0 * k;
  let v = 1.0 - smoothstep(0.2, 0.5, px * n);
  var c = vec2f(0.0);
  if (v > 0.0) {
    let r = y * n;
    let cell = vec2f(floor(q.x * n * 1.2 + 0.5 * floor(r)), floor(r)) + floor(seed * 61.0);
    c = (vec2f(hash12(cell), hash12(cell + 7.7)) - 0.5) * v;
  }
  return vec4f(c, c.x, 1.0 - v);
}

//
fn anisoGGX(N: vec3f, T: vec3f, B: vec3f, V: vec3f, L: vec3f, at: f32, ab: f32) -> f32 {
  let H = safeNormalize(V + L, N);
  let nl = max(dot(N, L), 0.0); let nv = max(dot(N, V), 1e-3); let nh = max(dot(N, H), 0.0);
  let th = dot(T, H) / at; let bh = dot(B, H) / ab;
  let d = th * th + bh * bh + nh * nh;
  return vSmith(nv, nl, sqrt(at * ab)) * nl / (PI * at * ab * d * d);
}

//
//
fn waterField(lc: LightCtx, back: vec3f, e: f32, width: f32, shadow: f32) -> vec3f {
  let lb = dot(back, FISH_LW);
  let sky = (lc.up + lc.sun * 0.6) / PI;
  let skyN = mix(sky / max(dot(sky, FISH_LW), 1e-5), vec3f(0.40, 1.15, 1.28), 0.6);
  let k = 2.8 / (1.0 + 1.2 * width);
  let g = exp(k * clamp(e, -0.35, 0.9));
  let g2 = g / (1.0 + 0.16 * g) * 1.16;
  let hue = mix(back / max(lb, 1e-4), skyN, clamp(0.45 + 0.8 * e, 0.3, 0.85));
  //
  let level = mix(lb, min(lb, 0.8 * dot(sky, FISH_LW) + 0.4 * lb), 0.4);
  return hue * (level * g2 * mix(0.7, 1.0, shadow));
}
`;
