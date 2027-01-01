//
//
const LIB = /*wgsl*/ `
fn otCrag(i: LgIn, o: LgOut) -> LgOut {
  var r = o; let p = i.p;
  let zone = (1.0 - smoothstep(18.0, 32.0, length((p.xz - vec2f(58.0, -52.0)) * vec2f(1.0, 0.8)))) * (1.0 - smoothstep(-62.0, -52.0, p.y));
  if (zone <= 0.0) { return r; }
  let lim = i.px * 4.0;
  let k = min(1.0, lim / max(max(length(i.dx), length(i.dy)), 1e-6));
  let dx = i.dx * k; let dy = i.dy * k; let ex = dx + otX * k; let ey = dy + otY * k;
  let shear = max(length(otX * k) / max(length(dx), 1e-6), length(otY * k) / max(length(dy), 1e-6));
  let w = zone * smoothstep(0.3, 0.9, shear);
  if (w <= 0.0) { return r; }
  var g = cross(ex, ey); g = g / max(length(g), 1e-12); if (dot(g, i.n) < 0.0) { g = -g; }
  let sn = normalize(mix(g, i.bn, 0.5) + vec3f(0.0, 0.1, 0.0));
  var f0 = 0; var s0 = -9.0;
  for (var f = 0; f < 13; f++) { let s = dot(sn, LM_N[f]); if (s > s0) { s0 = s; f0 = f; } }
  let D = lmGet(f0, 0, (p + otO) * 1.1 + 7.0, ex * 0.9, ey * 0.9);
  let t = (D.a.z - 0.5) * 2.0 + (D.a.w - 0.75) * 1.5;
  let gd = D.g - r.n * dot(D.g, r.n);
  let L = frame.sunDir.xyz; let fd = normalize(vec3f(L.x, 1.0, L.z));
  r.n = normalize(r.n - gd * 0.9 * w);
  r.alb *= clamp(1.0 + w * 0.55 * t, 0.6, 1.4);
  r.ao *= clamp(1.0 + w * (1.3 * dot(-gd, fd) + 0.35 * t), 0.55, 1.5);
  return r;
}
`;
export const crag = (s) => {
  const re = /(let|var) S = (clShade\([^;]*);/;
  return re.test(s) && s.includes('fn lmGet(') ? s.replace(re, '$1 S = otCrag(I, $2);') + LIB : s;
};
