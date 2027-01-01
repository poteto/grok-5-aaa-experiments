export const EDGE_WGSL = /* wgsl */ `
// Share of full sun on a point of snow, from its brightness and warmth.
fn rs_sunned(c: vec3f, rf: f32) -> f32 {
  return smoothstep(0.55, 0.9, luma(c) / rf) * smoothstep(1.05, 1.4, c.r / max(c.b, 1e-5));
}
fn rs_tapE(uv: vec2f, rf: f32) -> f32 {
  let c = textureSampleLevel(dofColor, linearSmp, uv, 0.0).rgb;
  // fur and bark are far warmer than lit snow, and spray is neutral
  let mx = max(maxc(c), 1e-5);
  return rs_sunned(c, rf) * (1.0 - smoothstep(0.7, 0.85, (c.r - c.b) / mx));
}
// Returns light (in units of sunlit snow) that reaches this shaded point from lit snow around it.
fn rs_edges(nt: vec4f, uv: vec2f, zr: f32, c0: vec3f, blur: f32) -> vec3f {
  let k = ex_rsnow_data(0).x * rs_bleed() * rs_edge() * rs_unshade(nt.z);
  if (k <= 0.0) { return vec3f(0.0); }
  let rf = max(ex_rsnow_data(0).w, 1e-4);
  let mx = max(maxc(c0), 1e-5);
  let recv = (1.0 - smoothstep(0.1, 0.6, rs_sunned(c0, rf))) * (1.0 - smoothstep(0.55, 0.75, (c0.r - c0.b) / mx));
  if (recv <= 0.0) { return vec3f(0.0); }
  let z = linearDepth(zr);
  let pxw = z * 2.0 * X.c.w / frame.proj[1][1];
  let sc = X.c.y / 1080.0;
  // e-folding length of the sideways spread, in pixels across and along the view
  let L = max(rs_reach(), 0.005) * 0.3;
  let r0 = L / pxw;
  let farK = smoothstep(1.2 * sc, 3.0 * sc, r0);
  if (farK <= 0.0) { return vec3f(0.0); }
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let rd = normalize((vec4f(ndc.x / frame.proj[0][0], ndc.y / frame.proj[1][1], -1.0, 0.0) * frame.view).xyz);
  let graze = clamp(abs(dot(rd, normalize(mix(vec3f(0.0, 1.0, 0.0), octDecode(nt.xy), 0.5)))), 0.04, 1.0);
  let rx = clamp(r0, 2.0 * sc, 10.0 * sc) + blur * 0.3;
  let ry = clamp(r0 * graze, 1.8 * sc, 6.0 * sc) + blur * 0.3;
  // three equal shares of an exponential profile on each side: -log(1 - 0.9 (i + 0.5) / 3)
  let D = vec3f(0.163, 0.598, 1.386);
  var acc = vec4f(0.0); var accF = vec2f(0.0);
  for (var i = 0; i < 3; i++) {
    let d = D[i];
    let oy = vec2f(0.0, d * ry) * X.c.zw; let ox = vec2f(d * rx, 0.0) * X.c.zw;
    let t = vec4f(rs_tapE(uv + oy, rf), rs_tapE(uv - oy, rf), rs_tapE(uv + ox, rf), rs_tapE(uv - ox, rf));
    let wf = f32(i) * 0.4;
    acc += t * (1.0 - wf); accF += vec2f(max(t.x, t.y) - min(t.x, t.y), max(t.z, t.w) - min(t.z, t.w)) * wf;
  }
  // a sliver of shade lit from both sides keeps its core
  let n1 = (max(acc.x, acc.y) - 0.7 * min(acc.x, acc.y)) / 1.8;
  let n2 = (max(acc.z, acc.w) - 0.7 * min(acc.z, acc.w)) / 1.8;
  let gn = max(n1, n2 * 0.85) + 0.2 * min(n1, n2);
  let gf = max(accF.x, accF.y * 0.85) / 1.2;
  let b = rs_blue();
  let tn = mix(vec3f(1.0), vec3f(0.75, 0.95, 1.25), b);
  let tf = mix(vec3f(1.0), vec3f(0.5, 0.85, 1.5), b);
  // keep the grain of the surface
  let grain = clamp(luma(c0) / (0.38 * rf), 0.6, 1.4);
  let hold = 1.0 - 0.6 * rs_unmoved(nt.z);
  return (tn * gn * 0.18 + tf * gf * 0.09) * grain * recv * hold * farK * k;
}
`;
