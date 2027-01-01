//
//
//
export const BARS = /*wgsl*/ `
var<private> otBar: vec4f; var<private> otSide: vec2f;
fn otLens(b: vec2f, c: vec2f, r: vec2f, lean: f32) -> vec3f {
  let d = b - c; let v = d.y / r.y; let u = (d.x - lean * d.y) / (r.x * (1.0 - 0.4 * clamp(v, -1.0, 1.0)));
  return vec3f(1.0 - sqrt(u * u + v * v), u, v);
}
fn otMax(a: vec3f, b: vec3f) -> vec3f { return select(a, b, b.x > a.x); }
fn otNz(q: vec2f, s: f32, o: f32) -> vec4f { return (noise3(vec3f(q / s, o)) - vec4f(0.514, 0.507, 0.496, 0.481)) * vec4f(3.47, 3.8, 3.6, 2.85); }
fn otBars(b: vec2f, q: vec2f) -> vec4f {
  let k = smoothstep(-318.0, -300.0, b.y) * (1.0 - smoothstep(-205.0, -185.0, b.y));
  if (k <= 0.0) { return vec4f(-1.0, 0.0, 0.0, 0.0); }
  let n = otNz(q * vec2f(1.0, 0.5), 90.0, 0.3); let m = otNz(q, 22.0, 0.7);
  var L = otLens(b, vec2f(-10.0, -282.0), vec2f(5.5, 20.0), 0.22);
  L = otMax(L, otLens(b, vec2f(8.0, -260.0), vec2f(5.0, 22.0), -0.18));
  L = otMax(L, otLens(b, vec2f(-13.0, -240.0), vec2f(6.5, 18.0), 0.25));
  L = otMax(L, otLens(b, vec2f(3.0, -220.0), vec2f(4.0, 14.0), -0.2));
  otSide = L.yz;
  let h = L.x + 0.2 * n.x + 0.1 * m.y + 0.05 * m.z - 0.05;
  // riffles cross the channel between the bars and wrap their heads
  let band = 0.5 + 0.5 * sin(b.y * 0.19 + b.x * 0.1 + n.z * 1.6);
  let riff = max(smoothstep(-0.35, -0.02, h) * (0.45 - 0.3 * clamp(L.z, -1.0, 1.0)), smoothstep(0.8, 1.0, band) * 0.55) * saturate(0.6 + 0.6 * n.y + 0.3 * m.x) * smoothstep(-300.0, -275.0, b.y);
  return vec4f(mix(-1.0, h, k), saturate(riff) * k, m.w + 0.6 * m.z, n.x + 0.5 * m.x);
}
`;
const EDITS = [
  [
    'let wcov0 = B.z * wu.tune.y',
    'otBar = otBars(vec2f((i.uv.x - 0.5) * wu.grid.x, p.z), q); if (otBar.y > 0.0) { B.z = max(B.z, otBar.y * 0.4); C.x = max(C.x, otBar.y * 0.4); C.y = max(C.y, otBar.y * 0.4); B.w = max(B.w, otBar.y * 0.9); }\n  let wcov0 = B.z * wu.tune.y',
  ],
  ['let wcov = wcovS *', 'wcovS = max(wcovS, otBar.y * 0.4 * wu.tune.y);\n  let wcov = wcovS *'],
  [
    'let vy = saturate(V.y); let cosT',
    'if (otBar.x > -0.6) { H *= mix(1.0, 0.3, smoothstep(-0.5, 0.0, otBar.x)); }\n  let vy = saturate(V.y); let cosT',
  ],
  [
    'let edge = select(1.0,',
    `if (otBar.x > -0.2) {
    let e = clamp(foot * 0.05, 0.012, 0.05);
    let dry = smoothstep(-e, e, otBar.x);
    // a dark wet rim, then pale dry gravel sorted along the flow
    let rim = 1.0 - smoothstep(0.07, 0.12 + 2.0 * e, otBar.x + 0.04 * otBar.z);
    let crest = smoothstep(0.2, 0.6, otBar.x + 0.15 * otBar.w);
    var ga = mix(vec3f(0.22, 0.21, 0.195), vec3f(0.29, 0.275, 0.255), crest) * clamp(1.0 + 0.22 * otBar.z + 0.1 * otBar.w, 0.6, 1.4);
    ga = mix(ga, vec3f(0.11, 0.105, 0.1) * (1.0 + 0.2 * otBar.z), rim);
    let fl = side * otSide.x + cdir * otSide.y * 0.4; let face = 1.0 + 0.2 * dot(fl, normalize(L.xz + 1e-4)) * (1.0 - crest * 0.6);
    let E1 = mix(amb, vec3f(lum(amb)), 0.35) * 1.9 * (0.85 + 0.15 * face) + frame.sunE.rgb * sh * max(L.y, 0.0) * face;
    col = mix(col, ga * E1, dry);
  }
  let edge = select(1.0,`,
  ],
];
export const bars = (s) =>
  EDITS.every(([a]) => s.includes(a)) ? EDITS.reduce((o, [a, b]) => o.replace(a, () => b), s) + BARS : s;
