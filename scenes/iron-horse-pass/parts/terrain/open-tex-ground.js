//
//
//
const LIB = /*wgsl*/ `
var<private> otK: f32; var<private> otF: f32; var<private> otR: vec4f; var<private> otS: vec4f;
var<private> otQ: vec2f; var<private> otQa: vec2f; var<private> otQb: vec2f;
fn otBegin(p: vec3f, dx: vec3f, dy: vec3f, n: vec3f) {
  let ex = dx + otX; let ey = dy + otY;
  let a0 = max(abs(dx.x * dy.z - dx.z * dy.x), 1e-9); let a1 = abs(ex.x * ey.z - ex.z * ey.x);
  otK = smoothstep(1.6, 3.0, a1 / a0);
  var g = cross(ey, ex); g = g / max(length(g), 1e-12); if (g.y < 0.0) { g = -g; }
  // how far a steep face was laid down
  otF = otK * smoothstep(0.05, 0.2, g.y - n.y) * smoothstep(0.65, 0.8, g.y);
  let w = p + otO; let o = vec2f(0.3, -0.4);
  otQ = w.xz + w.y * o; otQa = (ex.xz + ex.y * o) * 0.8; otQb = (ey.xz + ey.y * o) * 0.8;
}
fn otTap(s: f32, l: i32, off: f32) -> vec4f { return textureSampleGrad(rgDet, lSharp, otQ / s + off, l, otQa / s, otQb / s); }
fn otTapR(s: f32, l: i32, off: f32) -> vec4f { return textureSampleGrad(rgDet, lSharp, vec2f(otQ.y, -otQ.x) / s + off, l, vec2f(otQa.y, -otQa.x) / s, vec2f(otQb.y, -otQb.x) / s); }
// The bank beside the east plinth, pulled out by the widened gorge: rubble in drawn metres. xyz tilt, w tone.
fn otBank(p: vec3f, dx: vec3f, dy: vec3f, n: vec3f) -> vec4f {
  let w = (1.0 - smoothstep(16.0, 30.0, length((p.xz - vec2f(58.0, -52.0)) * vec2f(1.0, 0.8)))) * (1.0 - smoothstep(-62.0, -52.0, p.y));
  if (w <= 0.0) { return vec4f(0.0); }
  let ex = dx + otX; let ey = dy + otY; let q = p + otO;
  let U = vec3f(1.0, 0.0, 0.0); let V = normalize(vec3f(0.0, 0.7, 0.7));
  let uv = vec2f(dot(q, U), dot(q, V)) / 18.0; let a = vec2f(dot(ex, U), dot(ex, V)) / 23.0; let b = vec2f(dot(ey, U), dot(ey, V)) / 23.0;
  let R = (textureSampleGrad(rgDet, lSharp, uv, 4, a, b) - 0.5) * vec4f(2.0, 2.0, 4.0, 4.0);
  let g = U * R.x + V * R.y;
  return vec4f((g - n * dot(g, n)) * 0.9, clamp(R.z * 0.35 + R.w * 0.35, -0.45, 0.45)) * w;
}
`;
const EDITS = [
  [
    'let FSK = fsFar(p, dx, dy, N0, max(rockW, M.a.x), alb);',
    '{ let ob = otBank(p, dx, dy, N); alb *= 1.0 + ob.w; ao *= 1.0 + 0.6 * ob.w; N = normalize(N - ob.xyz); }\n  $&',
  ],
  [
    'let L = frame.sunDir.xyz;\n  // one projection per patch for the noise',
    `otBegin(p, dx, dy, mix(N0, Nb, 0.5)); if (a9K > 0.0) { otK *= 1.0 - a9K; otF *= 1.0 - a9K; }
  if (otF > 0.0) { otR = (otTap(64.0, 4, 0.63) - 0.5) * vec4f(2.0, 2.0, 4.0, 4.0); otS = (otTapR(170.0, 3, 0.21) - 0.5) * 4.0; }
  $&`,
  ],
  ['if (Nb.y < 0.72) {\n    let an = round(', 'if (Nb.y < 0.72 && otF < 0.5) {\n    let an = round('],
  [
    'let cav = (C.c.z * 2.0 - 1.0)',
    'if (otF > 0.0) { let Cb = dgCover(p.xz, max(fw, 10.0)); C.a = mix(C.a, Cb.a, otF); C.c = mix(C.c, Cb.c, otF); C.b = mix(C.b, Cb.b, otF); }\n  $&',
  ],
  [
    '// ---- cover, cut crisply by the relief',
    'if (otF > 0.0) { G = mix(G, vec3f(otR.x, 0.0, otR.y) * 0.6, otF); rel = mix(rel, otR.z * 0.6, otF); tv = mix(tv, otR.w * 0.4, otF); csh *= 1.0 - otF; }\n  $&',
  ],
  [
    '// ---- surface detail at true size',
    `if (otF > 0.0) {
    let hold = otS.z + 0.5 * otS.w - 0.6 * otR.z + 0.5 * cav;
    let b2 = smoothstep(0.35, 0.65, bare0 + 0.3 * (rel + 0.5 * n2.z)) * (1.0 - 0.95 * smoothstep(-0.6, -0.2, hold));
    bare = mix(bare, b2, otF);
  }
  $&`,
  ],
  [
    'let lean = select(0.45, 1.0, nb.y + jit * 0.5 > 0.8);',
    'let lean = select(select(0.45, 1.0, nb.y + jit * 0.5 > 0.8), 1.45, otF > 0.5);',
  ],
  [
    'let F = dgD(fq, fa, fb, 2);',
    'let oT = otF > 0.5; let F = dgD(select(fq, otQ / 90.0, oT), select(fa, otQa / 90.0, oT), select(fb, otQb / 90.0, oT), 2);',
  ],
  ['let mr = (SA.w - 0.5) * (1.0 - 0.7 * a9K);', 'let mr = (SA.w - 0.5) * (1.0 - 0.7 * a9K) * (1.0 - 0.8 * otF);'],
  [
    'var gg = G * 0.25 * smoothstep(0.4, 1.0, slope) * (1.0 - 0.4 * alp);',
    'var gg = G * 0.25 * smoothstep(0.4, 1.0, slope) * (1.0 - 0.4 * alp) * (1.0 - otF);',
  ],
  [
    'let SA = dgSite(p.xz, clamp(log2(fp / 2.5), 0.0, 5.0),',
    'let SA = dgSite(p.xz, clamp(log2(fp / 2.5) + 2.5 * otF, 0.0, 5.0),',
  ],
  [
    'let k = sr * (1.0 - 0.3 * calm) * (1.0 - a9K);',
    'let k = mix(sr * (1.0 - 0.3 * calm), max(sr, 0.8), otF) * (1.0 - a9K);',
  ],
  ['let kr = dgRes(ks / 40.0, fp) * (1.0 - a9K);', 'let kr = max(dgRes(ks / 40.0, fp), 0.8 * otF) * (1.0 - a9K);'],
  [
    'let share = mix(mix(saturate(SA.y + 0.2 * rimE),',
    'let share = mix(mix(saturate(SA.y + 0.2 * rimE + otF * (0.25 + 0.2 * otS.w)),',
  ],
];
export const ground = (s) => (s.includes('fn dgSurface(') ? EDITS.reduce((o, [a, b]) => o.replace(a, b), s) + LIB : s);
