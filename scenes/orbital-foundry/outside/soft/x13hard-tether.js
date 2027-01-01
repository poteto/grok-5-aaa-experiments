export const X13HARD_TETHER = /* wgsl */ `
fn x13hard_tether(c0: vec3f, uv: vec2f, e: vec4f, f: f32) -> vec3f {
  var c = c0;
  if (e.w <= 0.0) { return c; }
  let hw = max(e.x, 0.005); let y = uv.x; let s = uv.y;
  let d = min(s, e.w - s);
  //                                                                 
  let kp = 1.0 - mk_ss(0.0012, 0.0035, f);
  let rib = y / 0.0032; let col = floor(rib);
  let tw = mk_pulses(s / 0.0045 + col * 0.25, 0.55, f / 0.0045);
  let groove = mk_pulses(rib, 0.25, f / 0.0032);
  c *= 1.0 + (tw - 0.55) * 0.22 * kp - (groove - 0.25) * 0.25 * kp;
  //               
  let ed = hw - abs(y);
  c *= 1.0 - 0.12 * (1.0 - mk_ss(0.002, 0.004 + f, ed));
  //                                                              
  if (d < 0.11) {
    let q = vec2f(d - 0.045, y); let h = vec2f(0.022, hw * 0.68);
    let bx = mk_rect(q, h);
    let n = normalize(vec2f(h.y, h.x));
    let xx = min(abs(dot(q, n)), abs(dot(q, vec2f(n.x, -n.y)))) + max(bx, 0.0) * 10.0;
    let bar = min(abs(d - 0.075), abs(d - 0.081)) + max(abs(y) - h.y, 0.0) * 10.0;
    let dash = mix(0.7, mk_pulses((d + y) / 0.005, 0.7, f / 0.005), kp);
    let st = max(max(mk_line(bx, 0.0011, f), mk_line(xx, 0.0011, f)) * dash, mk_line(bar, 0.0014, f));
    let lum = mk_lum(c);
    let thread = select(vec3f(0.62, 0.58, 0.5), vec3f(0.16, 0.13, 0.1), lum > 0.3);
    c *= 1.0 - 0.08 * (1.0 - mk_ss(0.085, 0.09, d));
    c *= 1.0 - 0.3 * mk_line(d - 0.088, 0.0015, f);
    c = mix(c, thread, saturate(st) * 0.85);
  }
  //                                         
  let soil = mk_ss(0.45, 0.75, mk_vn(vec2f(s * 9.0, y * 60.0), 137u)) * (0.25 + 0.75 * (1.0 - mk_ss(0.05, 0.4, d)));
  return c * mix(vec3f(1.0), vec3f(0.74, 0.72, 0.69), soil);
}
`;
