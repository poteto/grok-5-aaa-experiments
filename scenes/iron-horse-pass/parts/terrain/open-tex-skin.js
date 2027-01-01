//
//
//
const LIB = /*wgsl*/ `
fn otNz(q: vec3f, s: f32) -> vec4f { return (noise3(q / s) - vec4f(0.514, 0.507, 0.496, 0.481)) * vec4f(3.47, 3.8, 3.6, 2.85); }
fn otH(c: vec2f) -> vec3f { var q = fract(vec3f(c.xyx) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
// One round body per cell: xy offset from its centre in radii, z a random value, w 1 inside.
fn otCell(q: vec2f, s: f32, share: f32, e: f32) -> vec4f {
  let g = q / s; let c = floor(g); let h = otH(c);
  let r = 0.24 + 0.2 * h.z; let d = (g - c - 0.5 - (h.xy - 0.5) * (1.0 - 2.0 * r)) / r;
  let on = step(fract(h.x * 7.1 + h.y * 3.3), share);
  return vec4f(d, h.z, on * (1.0 - smoothstep(1.0 - e / (r * s), 1.0 + e / (r * s), length(d))));
}
fn otSkin(I: FlintIn) -> FlintOut {
  var J = I; J.aux.a = 0.0; J.aux.g = max(I.aux.g, 0.7);
  var O = ledge_mat(J);
  let foot = sqrt(max(length(I.dx) * length(I.dy), 1e-8)); let e = clamp(foot * 0.4, 0.02, 0.3);
  var gf = normalize(cross(I.dx, I.dy) + I.gn * 1e-9); if (dot(gf, I.gn) < 0.0) { gf = -gf; }
  let g = normalize(mix(I.gn, gf, 0.5));
  let key = normalize(frame.sunDir.xyz + vec3f(0.0, 0.8, 0.0));
  // plane nearest the face, for the flat patterns
  let an = abs(g) + vec3f(0.0, 0.12, 0.0);
  var U = vec3f(1.0, 0.0, 0.0); var V = vec3f(0.0, 1.0, 0.0);
  if (an.y > max(an.x, an.z)) { V = vec3f(0.0, 0.0, 1.0); } else if (an.x > an.z) { U = vec3f(0.0, 0.0, 1.0); }
  let q = vec2f(dot(I.p, U), dot(I.p, V)); let a = vec2f(dot(I.dx, U), dot(I.dx, V)) * 0.8; let b = vec2f(dot(I.dy, U), dot(I.dy, V)) * 0.8;
  let k2 = normalize(vec2f(dot(key, U), dot(key, V)) + vec2f(0.1, 0.3));
  let p = I.p;
  let n1 = otNz(p, 90.0); let n2 = otNz(p + 31.0, 32.0); let n3 = otNz(p + 7.0, 11.0);
  let hum = clamp((n3.w - otNz(p + 7.0 + key * 0.5, 11.0).w) * 1.0 + (n2.w - otNz(p + 31.0 + key * 1.4, 32.0).w) * 0.8, -1.0, 1.0);
  let run = otNz(p * vec3f(1.0, 0.25, 1.0) + 13.0, 24.0);
  let G1 = textureSampleGrad(ledgeG, fRep, q / 7.0, a / 7.0, b / 7.0).rgb - 0.5;
  let G2 = textureSampleGrad(ledgeG, fRep, q.yx / 16.0 + 0.41, a.yx / 16.0, b.yx / 16.0).rgb - 0.5;
  let gr = arG(q / 11.0, a / 11.0, b / 11.0);
  let rel = clamp(O.albedo.g / max(I.albedo.g, 0.02) - 1.0, -0.6, 0.6);
  let w = 0.03 + 0.15 * e;
  // rock keeps the steep ribs
  let rk = smoothstep(-w, w, (0.47 - g.y) * 2.2 + 0.22 * n1.x + 0.16 * n2.y + 0.1 * n3.x + 0.5 * rel);
  let sc = smoothstep(-w, w, 0.35 * run.x + 0.2 * n1.y + 0.12 * n2.z + 0.08 * n3.z + 0.7 * G2.z - 0.22 + 0.5 * (0.75 - g.y)) * (1.0 - rk);
  let tf = 1.0 - rk - sc;
  let rc = O.albedo * clamp(1.0 + 0.6 * rel + 0.15 * n2.x + 0.14 * run.y + 0.2 * hum, 0.6, 1.45);
  let st = G1.xy * 0.7 + G2.yx;
  var scc = vec3f(0.15, 0.142, 0.13) * clamp(1.0 + 1.3 * G1.z + 1.1 * G2.z + 0.18 * run.y + 1.0 * dot(-st, k2), 0.45, 1.6);
  scc = mix(scc, vec3f(0.085, 0.08, 0.05), 0.45 * smoothstep(0.4, 1.2, n2.x + 0.5 * n3.y));
  let cure = saturate(0.55 + 0.4 * n1.z + 0.3 * n2.x + 0.2 * run.z);
  let tc = mix(vec3f(0.072, 0.088, 0.036), vec3f(0.17, 0.14, 0.07), cure) * clamp(1.0 + 0.28 * n3.x + 2.4 * gr.z + 1.2 * G2.z + 0.6 * hum + 0.2 * n3.w, 0.4, 1.8);
  var c = rc * rk + scc * sc + tc * tf;
  var tilt = st * 1.3 * sc + gr.xy * 1.2 * tf;
  var cav = 1.0 - 0.2 * saturate(-G2.z * 3.0) * sc - 0.2 * saturate(-n3.w) * tf;
  let B = otCell(q + n3.xy * 0.1, 4.5, 0.08 + 0.3 * sc, e);
  let bw = B.w * (1.0 - rk);
  c = mix(c, vec3f(0.15, 0.145, 0.138) * (0.7 + 0.5 * B.z) * clamp(1.0 + 0.55 * dot(B.xy, k2) + G2.z * 1.5, 0.45, 1.5), bw);
  tilt += -B.xy * 0.9 * bw;
  // scrub in colonies, each crown with its own shade
  let share = saturate(0.6 + 0.4 * n1.w + 0.3 * n2.y) * tf;
  let q1 = q + n3.zw * 0.12 + 7.0; let q2 = q + n3.wz * 0.25 + 3.0;
  let S = otCell(q1, 3.4, share, e); let S2 = otCell(q2, 6.0, share * 0.7, e);
  let shd = max(otCell(q1 + k2 * 0.8, 3.4, share, e).w, otCell(q2 + k2 * 1.3, 6.0, share * 0.7, e).w);
  let K = select(S, S2, S2.w > S.w);
  let kl = dot(K.xy, k2) + 0.4 * n3.y;
  let kc = mix(vec3f(0.045, 0.058, 0.028), vec3f(0.13, 0.105, 0.042), saturate(K.z * 0.8 + 0.3 * n2.w)) * clamp(1.0 + 0.7 * kl + 1.5 * gr.z, 0.45, 1.8);
  c = mix(c * (1.0 - 0.45 * shd), kc, K.w);
  tilt = mix(tilt, -K.xy, K.w);
  let t3 = -(U * tilt.x + V * tilt.y);
  let n0 = normalize(mix(I.gn, gf, 0.3));
  O.albedo = c; O.n = normalize(mix(normalize(n0 + (t3 - n0 * dot(t3, n0))), O.n, rk));
  O.cav = mix(I.cav * cav, O.cav, rk); O.rough = mix(0.95, O.rough, rk); O.sun = I.sun * (1.0 - 0.6 * shd * (1.0 - K.w));
  return O;
}
`;
const AT = 'if (abs(I.aux.b * 255.0 - 100.0) < 6.0) { return ledge_mat(I); }';
export const skin = (s) =>
  s.includes(AT) && s.includes('var ledgeG') && s.includes('fn arG(')
    ? s.replace(
        AT,
        'if (abs(I.aux.b * 255.0 - 100.0) < 6.0) { if (abs(I.uv.x - 1.6) < 0.05) { return otSkin(I); } return ledge_mat(I); }',
      ) + LIB
    : s;
