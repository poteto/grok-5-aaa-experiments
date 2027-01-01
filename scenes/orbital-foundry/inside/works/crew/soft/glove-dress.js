export const GLOVE_WGSL = /* wgsl */ `
// length, first joint, second joint, uv radius
const sd_dig = array<vec4f, 5>(vec4f(0.097, 0.045, 0.072, 0.0116), vec4f(0.106, 0.049, 0.080, 0.0118), vec4f(0.101, 0.046, 0.076, 0.0113), vec4f(0.083, 0.037, 0.060, 0.0103), vec4f(0.101, 0.044, 0.075, 0.0131));
fn sd_glove(role: u32, uv: vec2f, edge: f32, base: vec3f, f: f32) {
  sdlay = 1u; sddk = 0.3; sdpitch = 0.0034; sduv = uv + 0.03;
  let n1 = sd_n(uv * vec2f(60.0, 50.0)); let n2 = sd_n(uv * vec2f(40.0, 80.0) + 7.0);
  //                                              
  var d = 1.0; var n = vec2f(0, 1); var H = 0.0018; var col = vec3f(0.20, 0.215, 0.23); var rib = uv.y; var use_ = 0.2; var cr = saturate(edge); var pad = role < 12u;
  if (role == 10u) {
    let di = clamp(i32(floor((uv.y + 0.1) / 0.37)), 0, 4); let L = sd_dig[di]; let s = uv.y - f32(di) * 0.37;
    let an = cw_wrap(uv.x / L.w); let aa = abs(an); let sg = sign(an);
    let side = (aa - 1.8) * L.w; let jd = min(abs(s - L.y), abs(s - L.z)) - 0.0035;
    let td = s - (L.x - 0.012 - 0.008 * saturate(aa / 3.14)); let pd = min(min(side, jd), s - 0.008);
    d = -max(pd, td);
    if (side < jd && td < pd) { n = vec2f(-sg, 0); }
    if (td > 0.0) { rib = 1e3; }
    let sd = (aa - 1.25) * L.w; let k = 1.0 - sd_in(0.002 - d, f);
    let w = max(0.002, f); let z = sd / w; let e = exp(-z * z) * k;
    sdg.x = sg * z * e * 1.2 * min(1.0, 0.004 / w); sdcav = e * 0.7;
    sd_row(s, abs(sd) - 0.0036, vec2f(sg * sign(sd), 0), k);
    use_ = 0.15 + 0.5 * saturate(s / L.x); sduv.x = an * L.w;
  } else if (role == 11u) {
    let an = uv.x / 0.036;
    d = -min(min((-cos(an) - 0.45) * 0.036, 0.039 - abs(uv.y - 0.069)), abs(uv.y - 0.068 + (an - 3.14) * 0.012) - 0.003);
    rib = uv.y + uv.x * 0.5; use_ = 0.4;
  } else {
    cr = 0.0; rib = uv.x * 1.5;
    var v = uv.y - 0.034; var hw = 0.008; col = base * vec3f(0.86, 0.84, 0.79);
    if (role == 12u) {
      sd_row(uv.x + uv.y, edge - 0.005, vec2f(0.707, -0.707), 1.0);
      sdcav = (1.0 - smoothstep(0.0, 0.007, edge)) * 0.7;
      //                                        
      let fan = mix(0.7, 1.0, saturate((uv.y - 0.02) / 0.07)); let u = fract((uv.x / fan + 0.0105) / 0.024) - 0.5;
      let cd = (0.5 - abs(u)) * 0.024 * fan; let inner = smoothstep(0.006, 0.012, edge) * smoothstep(0.035, 0.055, uv.y);
      sdg = vec2f(-sin(u * 6.2832) * 0.16 * inner, 0.0) + vec2f(0.06, 0.16) * sin((uv.y * 0.9 + uv.x * 0.4) * 448.8 + n1 * 5.0) * smoothstep(0.4, 0.8, n2);
      sdcav = max(sdcav, (1.0 - smoothstep(0.0, 0.005, cd)) * 0.18 * inner);
      sd_row(uv.y, cd, vec2f(-sign(u), 0), inner * 0.45);
      use_ = 0.1 + 0.3 * smoothstep(0.04, 0.1, uv.y);
    } else {
      v = uv.y + 0.012; hw = 0.011; H = 0.003; col = base * vec3f(0.62, 0.60, 0.56);
      sdg.x = cos(uv.x * 785.4 + n1 * 3.0) * 0.3 * sd_vis(0.008, f) * step(hw, abs(v));
    }
    d = abs(v) - hw; n = vec2f(0, sign(v));
    sd_row(uv.x, d + 0.003, n, 0.8);
  }
  let m = sd_in(-d, f);
  //                        
  let ph = (uv.y + (n1 - 0.5) * 0.01) * 966.6;
  let cw = smoothstep(0.2, 0.75, cr) * sd_vis(0.006, f) * (1.0 - m) * (0.4 + 0.6 * smoothstep(0.3, 0.6, n2));
  sdg.y += cos(ph) * 0.3 * cw; sdcav = max(sdcav, cw * saturate(-sin(ph)) * 0.5);
  sd_lift(d, n, H, f);
  let vr = sd_vis(0.0045, f) * step(rib, 100.0) * select(0.4, 1.0, pad); let rph = rib * 1396.3;
  sdc = col * (1.0 + 0.15 * sin(rph) * vr); sdcov = m;
  if (pad) { sdg = mix(sdg, vec2f(0, cos(rph) * 0.3 * vr), smoothstep(0.001, 0.003, -d)); sdhard = m; sdrough = 0.6; if (m > 0.5) { sdlay = 4u; sdst.z = 0.0; } }
  else { sdg.x += cos(rph) * 0.3 * vr * m; }
  if (role == 13u) {
    //                                
    let u = uv.x - 0.2827 * round(uv.x / 0.2827); let v = uv.y + 0.012;
    let b = sd_box(vec2f(u, v), vec2f(0.015, 0.013), 0.004); let bm = sd_in(-b.x, f);
    let slot = sd_in(min(0.002 - abs(abs(u) - 0.01), 0.008 - abs(v)), f);
    sd_over(mix(vec3f(0.6, 0.61, 0.63), vec3f(0.05), slot), bm);
    sdg -= b.yz * (1.0 - saturate(-b.x / 0.003)) * bm * 0.6;
    sdmet = bm * (1.0 - slot); sdhard = bm; sdrough = 0.4;
    if (bm > 0.5) { sddk = 0.0; sdst.z = 0.0; }
  }
  sdtone = 1.04 - 0.22 * smoothstep(0.5, 0.95, use_ * 0.7 + n1 * 0.6);
}
`;
