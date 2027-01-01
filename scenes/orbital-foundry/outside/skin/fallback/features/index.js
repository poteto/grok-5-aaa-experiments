//
//
export const legacy = true;
export function wgsl(env) {
  const { f, look: L } = env;
  return /* wgsl */ `
//                                                                                     
fn skn_feat0(p: vec2f, fp: f32, o0: SknS) -> SknS {
  var o = o0;
  for (var k = 0; k < skn_ops_N; k++) {
    let v = skn_ops[k]; let cc = (v.xy + v.zw) * 0.5; let hs = (v.zw - v.xy) * 0.5;
    let od = skn_rr(p - cc, hs, 0.2);
    if (abs(od - 0.3) < 0.3) { let dw = skn_weld(od - 0.3, p.x + p.y, fp, 900u + u32(k), 1.0); o.c *= mix(vec3f(1.0), skn_temper(dw.y), saturate(0.7 * skn_TINT)); o.c *= 1.0 - 0.35 * dw.x; o.r += 0.08 * dw.y; }
    if (od < 0.3) { o.r += 0.02; o.sl *= 0.6; }
  }
  for (var k = 0; k < skn_pan_N; k++) {
    let v = skn_pan[k]; let cc = (v.xy + v.zw) * 0.5; let hs = (v.zw - v.xy) * 0.5;
    if (skn_rr(p - cc, hs, 0.15) < 0.0) { o.sl *= 0.3; }
  }
  return o;
}
`;
}
