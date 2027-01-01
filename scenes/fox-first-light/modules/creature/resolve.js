export const seedWGSL = /* wgsl */ `
@group(2) @binding(0) var sd: texture_depth_2d;
@fragment fn fs(@builtin(position) p: vec4f) -> @builtin(frag_depth) f32 { return textureLoad(sd, vec2i(p.xy), 0); }
`;
export const resolveWGSL = /* wgsl */ `
@group(2) @binding(0) var mc: texture_multisampled_2d<f32>;
@group(2) @binding(1) var ma: texture_multisampled_2d<f32>;
@group(2) @binding(2) var md: texture_depth_multisampled_2d;
@group(2) @binding(3) var sc: texture_2d<f32>;
override SOLO: bool = false;
struct RO { @location(0) c: vec4f, @location(1) v: vec2f, @location(2) n: vec4f, @builtin(frag_depth) d: f32 };
@fragment fn fs(@builtin(position) p: vec4f) -> RO {
  let px = vec2i(p.xy);
  var acc = vec4f(0.0); var cnt = 0.0; var best = 0.0; var bi = 0;
  for (var s = 0; s < 4; s++) {
    let c = textureLoad(mc, px, s);
    if (c.a > 0.0) {
      acc += c; cnt += 1.0;
      let d = textureLoad(md, px, s);
      if (d > best) { best = d; bi = s; }
    }
  }
  if (cnt == 0.0) { discard; }
  let a = textureLoad(ma, px, bi);
  if (SOLO) { return RO(vec4f(acc.rgb * 0.25, cnt * 0.25), a.xy, vec4f(a.zw, 0.8, 2.0), best); }
  let bg = textureLoad(sc, px, 0);
  let cov = cnt * 0.25;
  var fg = acc.rgb / cnt;
  // brings back some of the fibre contrast that temporal filtering removes
  if (cnt == 4.0) { let w3 = vec3f(0.2126, 0.7152, 0.0722); var sm = 0.0; var ws = 0.0; let lc = dot(fg, w3);
    for (var k = 0; k < 8; k++) { let an = f32(k) * 0.7854 + 0.3; let o2 = textureLoad(mc, max(px + vec2i(round(vec2f(cos(an), sin(an)) * 3.0)), vec2i(0)), 0); if (o2.a > 0.0) { sm += dot(o2.rgb, w3); ws += 1.0; } }
    if (ws > 4.0 && lc > 1e-5) { fg *= pow(clamp(lc / max(sm / ws, 1e-5), 0.75, 1.33), 0.5); } }
  let fa = saturate((acc.a / cnt - 0.1) / 0.9);
  let c = mix(bg.rgb, fg, cov);
  let lw = vec3f(0.2126, 0.7152, 0.0722);
  let ba = select(0.6, saturate((bg.a - 0.02) / 0.96), bg.a < 0.995);
  let lf = dot(fg, lw) * cov; let lb = dot(bg.rgb, lw) * (1.0 - cov);
  let fr = (fa * lf + ba * lb) / max(lf + lb, 1e-6);
  var o: RO;
  o.c = vec4f(c, 0.02 + 0.96 * fr);
  o.v = a.xy; o.n = vec4f(a.zw, 0.8, 2.0); o.d = best;
  return o;
}
`;
