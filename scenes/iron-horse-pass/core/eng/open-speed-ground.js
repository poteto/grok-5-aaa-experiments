//
//
const G = 256,
  X0 = -1080,
  Z0 = -1380,
  SPAN = 2048,
  NH = 256,
  HX = -1000,
  HZ = -1100,
  HS = 2000;
const f = (v) => (+v).toFixed(1);
export const groundLayers = (W, D) => (2 * G * G) / (W * D);
const head = (W, NY, D) => `const OWG = ${G}; const OWG0 = vec2f(${f(X0)}, ${f(Z0)}); const OWGS = ${(G - 1) / SPAN};
fn owGAt(i: vec2i, l: i32) -> vec3i { let n = i.y * OWG + i.x; return vec3i(n % ${W}, ${NY} + l * ${(G * G) / (W * D)} + n / ${W * D}, (n / ${W}) % ${D}); }\n`;

export const groundWGSL = (W, NY, D) =>
  head(W, NY, D) +
  `
fn owGTap(i: vec2i, t: vec2f, l: i32) -> vec4f {
  return mix(mix(textureLoad(owLut, owGAt(i, l), 0), textureLoad(owLut, owGAt(i + vec2i(1, 0), l), 0), t.x),
    mix(textureLoad(owLut, owGAt(i + vec2i(0, 1), l), 0), textureLoad(owLut, owGAt(i + vec2i(1, 1), l), 0), t.x), t.y);
}
// xyz: offset back to the source. w: 1 where this map serves.
fn owGroundOff(q: vec3f) -> vec4f {
  let u = (q.xz - OWG0) * OWGS;
  if (any(u < vec2f(0.0)) || any(u >= vec2f(f32(OWG - 1)))) { return vec4f(0.0); }
  let i = vec2i(u); let t = u - vec2f(i);
  let a = owGTap(i, t, 0); let s = owGTap(i, t, 1); let d = q.y - a.w;
  let k = select(s.y, s.x, d > 0.0);
  return vec4f(a.x, a.y + d * (k - 1.0), a.z, s.z);
}
`;

export const groundBake = (W, NY, D, base) =>
  head(W, NY, D) +
  `
fn owGH(p: vec2f) -> f32 {
  let u = clamp((p - vec2f(${f(HX)}, ${f(HZ)})) * ${(NH - 1) / HS}, vec2f(0.0), vec2f(${f(NH - 1.001)}));
  let i = vec2i(u); let w = u - vec2f(i); let n = ${base} + i.y * ${NH} + i.x;
  return mix(mix(owH[n], owH[n + 1], w.x), mix(owH[n + ${NH}], owH[n + ${NH} + 1], w.x), w.y);
}
// source rise per drawn metre, leaving the ground in direction sg
fn owGSlope(p: vec2f, h: f32, g: f32, sg: f32) -> f32 {
  var a = 0.0; var da = 0.0;
  for (var i = 1; i <= 12; i++) {
    let b = f32(i) * 2.0; let yy = h + sg * b; let db = (yy + owMove(vec3f(p.x, yy, p.y)).y - g) * sg;
    if (db >= 6.0) { return (a + (b - a) * saturate((6.0 - da) / max(db - da, 1e-4))) / 6.0; }
    if (db < da) { break; }
    a = b; da = db;
  }
  return min((a + 6.0 - da) / 6.0, 4.0);
}
@compute @workgroup_size(8, 8) fn ground(@builtin(global_invocation_id) id: vec3u) {
  let q = OWG0 + vec2f(id.xy) / OWGS; var p = q;
  for (var i = 0; i < 16; i++) {
    let o = owMove(vec3f(p.x, owGH(p), p.y)); let r = p + o.xz - q; p -= r * 0.65;
    if (dot(r, r) < 0.002) { break; }
  }
  let h = owGH(p); let o = owMove(vec3f(p.x, h, p.y)); let g = h + o.y;
  textureStore(owOut, owGAt(vec2i(id.xy), 0), vec4f(p.x - q.x, -o.y, p.y - q.y, g));
  textureStore(owOut, owGAt(vec2i(id.xy), 1), vec4f(owGSlope(p, h, g, 1.0), owGSlope(p, h, g, -1.0), owH[${base + NH * NH}], 0.0));
}
`;
export const GROUND_N = NH * NH + 1,
  GROUND_GROUPS = G / 8;
export function groundHeights(T, out, base) {
  for (let j = 0; j < NH; j++)
    for (let i = 0; i < NH; i++) {
      const v = T.heightAt(HX + (i / (NH - 1)) * HS, HZ + (j / (NH - 1)) * HS);
      out[base + j * NH + i] = Number.isFinite(v) ? v : 0;
    }
  out[base + NH * NH] = 1;
}
