export const SHADE = /* wgsl */ `
fn detailAt(base: u32, f: f32) -> f32 {
  let x = clamp(f, 0.0, 1.0) * 11.0; let i = min(u32(x), 10u);
  let a = detailD(base + i / 4u)[i % 4u]; let j = i + 1u; let b = detailD(base + j / 4u)[j % 4u];
  return mix(a, b, x - f32(i));
}
fn detailPost(s0: BS, c: vec3f, mat: u32) -> BS {
  var s = s0;
  if (gKind0 != 1u && gKind0 != 2u && gKind0 != 8u) { return s; }
  let A = detailP(0u);
  if (A.w < 0.5 || mat == 15u) { return s; }
  let B = detailP(1u);
  let k = detailK().x;
  let base = u32(A.x); let n = u32(A.y);
  let q = gQ; let f = q.x / max(gP.o.w, 0.01);
  let below = max(detailAt(base, f) - q.y, 0.0);
  let above = max(q.y - detailAt(base + 3u, f), 0.0);
  let clad = gMode != 2u && gMode != 3u;
  let o = max(A.z, 0.05);
  let d = max(below + B.y, 0.0) + 0.03;
  let hide = 1.0 - d / sqrt(d * d + o * o * 3.0);
  var occ = 1.0 - 0.8 * hide;
  let gd = above + B.z * 0.6;
  occ *= 1.0 - 0.45 * (1.0 - gd / sqrt(gd * gd + 0.25));
  occ *= 1.0 - 0.4 * (1.0 - smoothstep(0.0, 0.2, above));
  var sunK = 1.0;
  if (gMode == 2u) {
    let z = -dot(gW - gP.o.xyz, gP.n.xyz);
    occ *= mix(0.95, 0.45, smoothstep(-0.03, 0.1, z));
  } else if (clad && n > 0u) {
    let L = hSunDir(); let ln = dot(L, gP.n.xyz);
    let lo = vec2f(dot(L, gP.u.xyz), dot(L, gP.v.xyz)) / max(ln, 0.15);
    for (var i = 0u; i < n; i++) {
      let r = detailD(base + 6u + i * 2u);
      let e = max(max(r.xy - q, q - r.zw), vec2f(0.0));
      if (e.x > 0.6 || e.y > 0.6) { continue; }
      let und = select(1.0, 2.4, q.y < r.y);
      let dist = length(vec2f(e.x, e.y / und));
      occ *= 1.0 - 0.55 * exp(-dist / max(0.06, gPx * 1.2));
      if (gFine < 0.5 && ln > 0.0) {
        let t = q + lo * 0.06;
        let in2 = min(t - r.xy, r.zw - t);
        sunK = min(sunK, 1.0 - 0.8 * smoothstep(-gPx, gPx, min(in2.x, in2.y)));
      }
    }
  }
  occ = max(mix(1.0, occ, k), 0.15);
  s.ao *= occ;
  s.alb *= mix(1.0, occ, 0.6) * (1.0 + 0.07 * k);
  s.sh *= sunK;
  return s;
}
`;
