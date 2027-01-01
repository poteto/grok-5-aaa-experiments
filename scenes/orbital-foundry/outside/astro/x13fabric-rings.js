export const RING_CODE = /* wgsl */ `
//                                                         
fn x13fabric_ring(uv: vec2f, f: f32, coloured: bool) -> vec4f {
  //                          
  var R = 0.0; var hw = 0.008;
  if (abs(uv.y - 0.066) < 0.014) { R = 0.066; hw = 0.01; }
  else if (abs(uv.y - 0.091) < 0.012) { R = 0.091; hw = 0.007; }
  else if (abs(uv.y - 0.11) < 0.014) { R = 0.11; hw = 0.008; }
  else if (abs(uv.y - 0.198) < 0.02) { R = 0.2; hw = 0.014; }
  if (R == 0.0) { return vec4f(0); }
  let a = uv.x / R / 6.2831853; let y = uv.y - R;
  let C = R * 6.2831853;
  //               
  let P = 0.0045; let gv = as_fade(P, f);
  let ph = y / P * 6.2831853;
  var dark = (0.5 + 0.5 * cos(ph)) * select(0.1, 0.04, coloured) * gv + 0.02 * (1.0 - gv);
  var du = 0.0; var dv = sin(ph) * select(0.2, 0.08, coloured) * gv;
  //                                                                            
  let n = select(6.0, 3.0, R < 0.08);
  let cell = fract(a * n + 0.25) - 0.5; let t = cell * C / n;
  let lv = max(as_fade(0.006, f), 0.3);
  let tick = (fract(t / 0.005 + 0.5) - 0.5) * 0.005;
  let grp = step(abs(t), 0.0125) * step(abs(y), hw * 0.55);
  let mark = max(as_aa(tick, 0.0007, f) * grp, as_aa(t - 0.03, 0.004, f) * as_aa(y, hw * 0.3, f)) * lv;
  dark = max(dark, mark * 0.45);
  du += clamp(tick / 0.001, -1.0, 1.0) * mark * 0.3;
  //                                                         
  let w = as_n(vec2f(a * 9.0, y * 120.0 + R * 50.0)) * 0.65 + as_n(vec2f(a * 40.0, y * 600.0)) * 0.35;
  let wear = smoothstep(0.58, 0.75, w) * select(0.6, 1.0, coloured);
  return vec4f(dark, du, dv, wear);
}
`;
import './x13texmore.js';
export const RING_APPLY = `
      let x13c = (max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b))) > 0.2;
      let x13r = x13fabric_ring(uv, f, x13c);
      if (any(x13r != vec4f(0))) {
        c *= 1.0 - x13r.x; cav *= 1.0 - 0.5 * x13r.x;
        c = mix(c, select(c * 0.78, vec3f(0.7, 0.7, 0.72), x13c), x13r.w * 0.7);
        r += 0.12 * x13r.w + 0.1 * x13r.x;
        s.n = as_bump(i, x13r.y, x13r.z);
      }`;
