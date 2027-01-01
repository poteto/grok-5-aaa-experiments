export const GI_N = 96,
  GI_L = 6,
  GI_TILES = 2;
export const GI_LEVELS = [
  { x0: -17, z0: -22, size: 28.8 },
  { x0: -100, z0: -128, size: 192 },
];
export const GI_HMIN = 0.12,
  GI_H0 = 0.45;
const f = (v) => (+v).toFixed(5);
const [A, B] = GI_LEVELS;

export const GI_WGSL = /* wgsl */ `
struct FlGI { s: vec4f, b: vec4f, q: vec4f, w: f32 };
const GI_AT = vec2f(768.0, ${(9 + GI_TILES) * 384}.0);
fn giEdge(xz: vec2f, o: vec3f) -> f32 { let c = (xz - o.xy) * o.z; let m = min(c, 1.0 - c); return min(m.x, m.y); }
fn giW(xz: vec2f) -> f32 { return saturate(giEdge(xz, vec3f(${f(B.x0)}, ${f(B.z0)}, ${f(1 / B.size)})) * 8.0) * flP(52).w; }
// The same weight for the response of bark, which the far light sets for itself.
fn giNear(xz: vec2f) -> f32 { return giW(xz); }
fn giTap(c: vec2f, t: f32) -> vec4f {
  let row = floor(t / 8.0); let col = t - row * 8.0;
  return textureSampleLevel(keyMap, linearSmp, (vec2f(col, row) * ${f(GI_N)} + c + vec2f(0.0, 3456.0)) / GI_AT, 0.0);
}
fn giLevel(xz: vec2f, k: f32, lv: f32) -> FlGI {
  let o = select(vec3f(${f(B.x0)}, ${f(B.z0)}, ${f(1 / B.size)}), vec3f(${f(A.x0)}, ${f(A.z0)}, ${f(1 / A.size)}), lv < 0.5);
  let c = clamp((xz - o.xy) * o.z * ${f(GI_N)}, vec2f(0.5), vec2f(${f(GI_N - 0.5)}));
  let k0 = min(floor(k), ${f(GI_L - 2)}); let t = k - k0;
  let i = (lv * ${f(GI_L)} + k0) * 3.0;
  var g: FlGI;
  g.s = giTap(c, i); g.b = giTap(c, i + 1.0); g.q = giTap(c, i + 2.0);
  if (t > 0.01) { g.s = mix(g.s, giTap(c, i + 3.0), t); g.b = mix(g.b, giTap(c, i + 4.0), t); g.q = mix(g.q, giTap(c, i + 5.0), t); }
  g.w = 1.0;
  return g;
}
// h: height above the ground
fn giFetch(xz: vec2f, h: f32) -> FlGI {
  var g: FlGI; g.w = giW(xz);
  if (g.w <= 0.0) { return g; }
  let k = clamp(log2(max(h - ${f(GI_HMIN)}, 0.0) / ${f(GI_H0)} + 1.0), 0.0, ${f(GI_L - 1)});
  let w = g.w;
  g = giLevel(xz, k, select(1.0, 0.0, giEdge(xz, vec3f(${f(A.x0)}, ${f(A.z0)}, ${f(1 / A.size)})) > 0.0));
  g.w = w;
  return g;
}
// x sky, y bounced sun
// Bounced sun is held as its mean over all sides (b.x), on an upward face (b.z), on a downward face (q.y) and
// its lean across (b.yw), so that a strong pool below cannot push the light on upward faces under zero.
fn giSide(g: FlGI) -> f32 { return max(2.0 * g.b.x - 0.5 * (g.b.z + g.q.y), 0.0); }
fn giEval(g: FlGI, n: vec3f) -> vec2f {
  let p2 = 1.5 * n.y * n.y - 0.5;
  let lean = dot(g.b.yw, n.xz); var bo: f32;
  if (n.y > 0.0) { let w = pow(n.y, 0.8); bo = mix(giSide(g) + lean / max(sqrt(max(1.0 - n.y * n.y, 0.0)), 0.05), g.b.z, w); }
  else { bo = mix(giSide(g), g.q.y, -n.y) + lean; }
  return max(vec2f(g.s.x + dot(g.s.yzw, n) + g.q.x * p2, bo), vec2f(0.0));
}
// Light traced on the surface of each stem near the stage: an index of 0.5 m cells
// naming up to four stems, then per stem seven rings of eight facings.
const GI_SB = vec3f(-32.0, -68.0, 64.0);
fn giStemAt(id: i32, k: i32, i: i32) -> vec2i { return vec2i(128 + (id % 8) * 80 + k * 10 + i, 3936 + id / 8); }
fn giRing(h: f32) -> f32 {
  var H = array<f32, 7>(0.25, 0.7, 1.4, 2.4, 3.8, 6.0, 9.0);
  var k = 0.0; for (var i = 0; i < 6; i++) { k += saturate((h - H[i]) / (H[i + 1] - H[i])); } return k;
}
fn giRingTap(id: i32, k: i32, a: f32) -> vec2f { let c = vec2f(giStemAt(id, k, 1)) + vec2f(a + 0.5, 0.5); return textureSampleLevel(keyMap, linearSmp, c / GI_AT, 0.0).xy; }
// xy light on the stem's surface facing n, z how far that surface leads over the grid
fn giStem(xz: vec2f, h: f32, n: vec3f) -> vec3f {
  let q = xz - GI_SB.xy; let c = vec2i(floor(q * 2.0));
  if (any(c < vec2i(0)) || any(c > vec2i(127)) || h > 11.0) { return vec3f(0.0); }
  let ids = textureLoad(keyMap, c + vec2i(0, 3936), 0);
  if (ids.x < 0.5) { return vec3f(0.0); }
  let k = giRing(h); let k0 = min(i32(k), 5); let t = k - f32(k0);
  var best = -1; var bd = 1e9;
  for (var i = 0; i < 4; i++) {
    let id = i32(ids[i] + 0.5) - 1; if (id < 0) { break; }
    let m = mix(textureLoad(keyMap, giStemAt(id, k0, 0), 0), textureLoad(keyMap, giStemAt(id, k0 + 1, 0), 0), t);
    let d = length(q - m.xy) - m.z; if (d < bd) { bd = d; best = id; }
  }
  let w = (1.0 - smoothstep(0.25, 0.6, bd)) * (1.0 - smoothstep(9.0, 11.0, h)) * smoothstep(0.3, 0.7, length(n.xz));
  if (w <= 0.0) { return vec3f(0.0); }
  let a = fract(atan2(n.z, n.x) / 6.2831853 + 1.0) * 8.0;
  return vec3f(mix(giRingTap(best, k0, a), giRingTap(best, k0 + 1, a), t), w);
}
// Light on solid wood. Around a stem the surface-traced light replaces the grid's; tilt and the relief of the bark
// keep the grid's response to them. k widens the contrast around the stem about its own mean.
fn giSolid(g: FlGI, xz: vec2f, h: f32, n: vec3f, ng: vec3f) -> vec2f {
  var e = giEval(g, n);
  let K = flP(93).xy;
  let l = length(ng.xz); if (l < 0.05) { return e; }
  let nh = vec3f(ng.x, 0.0, ng.z) / l;
  let eh = giEval(g, nh);
  let mean = max(vec2f(g.s.x - 0.5 * g.q.x, giSide(g)), vec2f(1e-4));
  var side = eh;
  if (K.y > 0.0) { let S = giStem(xz, h, nh); side = mix(eh, S.xy, S.z * K.y); }
  let wide = mean * pow(max(side, vec2f(1e-4)) / mean, vec2f(max(K.x, 0.01)));
  let t = smoothstep(0.2, 0.6, l);
  e.x *= clamp(mix(1.0, wide.x / max(eh.x, 1e-4), t), 0.2, 3.0);
  // bounce on the stem's own surface takes over outright; tilt keeps the grid's share of it
  e.y = mix(e.y, side.y * select(1.0, clamp(e.y / max(eh.y, 1e-4), 0.5, 2.0), eh.y > 1e-4), t);
  // relief of the bark answers the leading direction of each light here
  let lb = vec3f(g.b.y, 0.5 * (g.b.z - g.q.y), g.b.w) / max(g.b.x, 1e-3);
  return e * vec2f(clamp(1.0 + 1.4 * dot(n - ng, g.s.yzw / max(g.s.x, 1e-3)), 0.65, 1.45), clamp(1.0 + 1.5 * dot(n - ng, lb), 0.65, 1.45));
}
// Leading direction of the traced light at p, for relief finer than the proxy.
fn giLead(p: vec3f, h: f32, d: vec3f) -> vec3f {
  let g = giFetch(p.xz, h); if (g.w <= 0.0) { return d; }
  let v = g.s.yzw / max(g.s.x, 1e-3) + vec3f(0.0, 0.3, 0.0);
  return normalize(mix(d, normalize(v), g.w));
}
fn giMix(e: vec2f) -> vec3f { return flP(52).rgb * e.x + flP(91).rgb * e.y; }
// The broad key above the sun is warmer than the dome. On upright surfaces the light above the mean around the
// stem is mostly that key, so its colour leans toward the sun's; below the mean it leans to the dome.
fn giMixS(g: FlGI, e: vec2f, n: vec3f, k: f32) -> vec3f {
  let c = giMix(e); let mean = max(g.s.x - 0.5 * g.q.x, 1e-3);
  let x = clamp((e.x / mean - 0.95) * 2.5, -1.0, 1.0) * k * (1.0 - abs(n.y));
  let lw = vec3f(0.2126, 0.7152, 0.0722); let l = dot(c, lw);
  let warm = flP(91).rgb / max(dot(flP(91).rgb, lw), 1e-5); let cool = flP(52).rgb / max(dot(flP(52).rgb, lw), 1e-5);
  let h = c / max(l, 1e-5);
  return mix(h, select(cool, mix(cool, warm, 0.75), x > 0.0), abs(x)) * l;
}
// What to hand the composite so that c leaves it unchanged. The composite lays a gain over the shade of snow
// (row 95) and of everything else (row 97), and a tint over both (row 29).
fn giPre(c: vec3f, snow: f32) -> vec3f {
  let g = select(vec3f(1.0), mix(flP(97).rgb, flP(95).rgb, snow), flP(92).x > 0.0);
  return c / max(g * flP(29).rgb, vec3f(0.05));
}
// The ground shader's own gain on sky light, measured against open sky.
const GI_GROUND = vec3f(1.55, 1.435, 1.33);
// hue of the bark albedo added with that response; the traced bounce carries its own warmth
const GI_BARK = vec3f(1.03, 1.0, 0.96);
// Mean light arriving from all sides, for air and thin fibres: two taps.
fn giMean(xz: vec2f, h: f32) -> vec4f {
  let w = giW(xz); if (w <= 0.0) { return vec4f(0.0); }
  let lv = select(1.0, 0.0, giEdge(xz, vec3f(${f(A.x0)}, ${f(A.z0)}, ${f(1 / A.size)})) > 0.0);
  let o = select(vec3f(${f(B.x0)}, ${f(B.z0)}, ${f(1 / B.size)}), vec3f(${f(A.x0)}, ${f(A.z0)}, ${f(1 / A.size)}), lv < 0.5);
  let c = clamp((xz - o.xy) * o.z * ${f(GI_N)}, vec2f(0.5), vec2f(${f(GI_N - 0.5)}));
  let k = round(clamp(log2(max(h - ${f(GI_HMIN)}, 0.0) / ${f(GI_H0)} + 1.0), 0.0, ${f(GI_L - 1)}));
  let i = (lv * ${f(GI_L)} + k) * 3.0;
  return vec4f(giMix(vec2f(giTap(c, i).x, giTap(c, i + 1.0).x)), w);
}
// Direct light is hidden in the views of indirect light.
fn giDirect() -> f32 { return select(1.0, 0.0, flP(52).w > 0.0 && flP(91).w > 0.0); }
// The probe at the fox, solved once a frame.
fn giCoat(n: vec3f) -> vec3f {
  let q = vec3f(flP(40).w, flP(101).w, flP(104).w);
  return max(flP(40).rgb + flP(101).rgb * n.x + flP(104).rgb * n.z + flP(41).rgb * max(n.y, 0.0) + q * max(-n.y, 0.0), vec3f(0.0));
}
`;
export const GI_SHIM = /* wgsl */ `
struct FlGI { s: vec4f, b: vec4f, q: vec4f, w: f32 };
fn giW(xz: vec2f) -> f32 { return 0.0; }
fn giNear(xz: vec2f) -> f32 { return 0.0; }
fn giFetch(xz: vec2f, h: f32) -> FlGI { var g: FlGI; g.w = 0.0; return g; }
fn giEval(g: FlGI, n: vec3f) -> vec2f { return vec2f(0.0); }
fn giMix(e: vec2f) -> vec3f { return vec3f(0.0); }
fn giMixS(g: FlGI, e: vec2f, n: vec3f, k: f32) -> vec3f { return vec3f(0.0); }
fn giSolid(g: FlGI, xz: vec2f, h: f32, n: vec3f, ng: vec3f) -> vec2f { return vec2f(0.0); }
fn giLead(p: vec3f, h: f32, d: vec3f) -> vec3f { return d; }
fn giPre(c: vec3f, snow: f32) -> vec3f { return c; }
const GI_GROUND = vec3f(1.0);
const GI_BARK = vec3f(1.0);
fn giMean(xz: vec2f, h: f32) -> vec4f { return vec4f(0.0); }
fn giDirect() -> f32 { return 1.0; }
fn giCoat(n: vec3f) -> vec3f { return vec3f(0.0); }
`;
