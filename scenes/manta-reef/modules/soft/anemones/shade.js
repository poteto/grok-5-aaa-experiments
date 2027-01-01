import { RIPPLE_WGSL } from '../core/ripple.wgsl.js';

export const ANEM_SHADERS = {
  name: 'anem',
  patterns: [20, 20],
  modes: [4, 5],
  material:
    RIPPLE_WGSL +
    `
fn anemMaterial(mi: u32, pat: i32, oIn: MatOut, along: f32, u: f32, var_: f32, lp: vec3f, radMM: f32, fp: vec3f) -> MatOut {
  var o = oIn;
  let m = sMats[mi].v;
  let h = fract(var_ * 13.71 + 0.37);
  let h2 = fract(var_ * 29.13 + 0.61);
  let h3 = fract(var_ * 47.77 + 0.13);
  let g = smoothstep(m[0].w, m[1].w + (h - 0.5) * 0.35, along);
  //
  let amount = clamp(0.75 + (var_ - 0.5) * 1.4 + (h2 - 0.5) * 0.5, 0.15, 1.15) * m[6].y;
  let start = m[2].w + (h - 0.5) * 0.18;
  let tg = smoothstep(start, min(start + 0.17 + 0.08 * h3, 1.0), along) * amount;
  let tipc = mix(mix(m[2].xyz, vec3f(m[3].zw, m[7].x), smoothstep(0.25, 0.85, mix(h3, var_, 0.4))), m[1].xyz * 1.5, 0.35 * h);
  let tone = mix(vec3f(1.1, 0.98, 0.9), vec3f(0.9, 1.04, 1.08), mix(h2, var_, 0.5));
  o.albedo = mix(mix(m[0].xyz, m[1].xyz, g) * tone, tipc, min(tg, 1.0)) * (1.0 + (h - 0.5) * m[7].y);
  o.trans = m[3].x * mix(m[6].w, 1.0, smoothstep(0.15, 0.95, along));
  o.exc = (lp - m[4].xyz) * m[4].w;
  o.sheen = m[6].z;
  o.spec = h3; //
  //
  let d = vec2f(cos(m[7].w), sin(m[7].w));
  let ph = ripplePhase(lp.xz, d, frame.camFwd.w) - vec2f(along * 0.9);
  o.ao = 1.0 - m[7].z * 0.5 + m[7].z * 0.8 * (sin(ph.x) + 0.5 * sin(ph.y)) * rippleGust(lp.xz, frame.camFwd.w) * smoothstep(0.2, 0.9, along);
  o.thick = along;
  o.cav = 1.0;
  o.wrap = m[5].w + 16.0;
  return o;
}
`,
  shade: `
fn anemShade(mode: f32, s: SoftSurf, wp: vec3f, sunC: vec3f, sh: f32, amb: vec3f, ambB: vec3f) -> vec3f {
  let L = frame.sunDir.xyz;
  if (mode > 4.5) {
    let N = s.N; let V = s.V;
    let nl = dot(N, L); let nv = clamp(dot(N, V), 0.0, 1.0);
    let E = sunC * mix(0.15, 1.0, sh);
    let fill = s.fluor * dot(E * (0.5 + 0.5 * nl) + amb, vec3f(0.0, 0.3, 1.0)) * (1.0 + 1.0 * s.fine);
    if (s.trans > 0.0) {
      //
      let peak = max(max(s.albedo.r, max(s.albedo.g, s.albedo.b)), 1e-3);
      let tc = s.albedo / peak * (0.25 + 0.75 * peak);
      let fwd = clamp(0.5 - 0.5 * dot(L, V), 0.0, 1.0);
      let front = s.albedo * (E * max((nl + 0.3) / 1.3, 0.0) + amb) * (1.0 - 0.45 * s.trans);
      let thru = tc * s.trans * (E * (0.35 + 0.65 * max(-nl, 0.0)) * (0.7 + 1.2 * fwd * fwd) + ambB * 0.8);
      return (front + thru) * s.ao + fill;
    }
    //
    var c = s.albedo * (E * max((nl + 0.35) / 1.35, 0.0) + amb * (0.85 + 0.4 * N.y)) * s.ao * (0.8 + 0.2 * nv) + fill;
    let H = normalize(V + L);
    let nh = max(dot(N, H), 0.0);
    let sharp = mix(mix(90.0, 30.0, s.rough), 12.0, s.fine);
    let lobe = pow(nh, sharp) * mix(4.0, 1.2, s.fine) + 0.5 * pow(nh, 10.0);
    let F = 0.05 + 0.95 * pow(1.0 - nv, 5.0);
    let R = reflect(-V, N);
    //
    let sky = smoothstep(0.35, 0.95, R.y);
    let band = smoothstep(0.6, 0.78, R.y) * (1.0 - smoothstep(0.82, 0.95, R.y));
    let env = ambB * (sky * (0.3 + 1.2 * F) + 0.7 * band + 0.6 * F) * mix(1.0, 0.5, s.fine);
    c += s.spec * (E * lobe * smoothstep(0.0, 0.2, nl) * mix(1.0, 0.7, s.fine) + env) * s.ao;
    return c;
  }
  let fine = clamp(s.fine, 0.0, 1.0);
  //
  let own = mix(s.rough, s.rough * 0.65, fine);
  let cv = s.fluorExc * vec3f(1.0, 2.0, 1.0) + vec3f(0.0, 1.0, 0.0);
  let C = cv * inverseSqrt(max(dot(cv, cv), 1e-6));
  let nb = mix(C, s.N, own);
  let N = nb * inverseSqrt(max(dot(nb, nb), 1e-6));
  let nl = dot(N, L);
  let e = s.ao;
  let along = clamp(s.thickMM, 0.0, 1.0);
  let outer = smoothstep(0.35, 1.0, e) * s.trans;
  let peak = max(max(s.albedo.r, max(s.albedo.g, s.albedo.b)), 1e-3);
  let tint = s.albedo / peak;
  let nv = clamp(dot(s.N, s.V), 0.0, 1.0);
  //
  let flank = mix(smoothstep(0.95, 0.3, nv), 0.5, max(fine * 0.65, 0.7 * smoothstep(0.88, 1.0, along)));
  //
  let deep = mix(tint * mix(tint, vec3f(1.0), 0.7), vec3f(1.0), smoothstep(0.3, 0.95, e));
  let E = sunC * mix(0.35, 1.0, sh);
  let A = mix(amb, ambB, 0.5) * mix(0.9, 1.06, smoothstep(-0.4, 0.3, s.fluorExc.y));
  let cl = mix(clamp(nl * 0.7 + 0.3, 0.0, 1.0), clamp(dot(C, L) * 0.8 + 0.3, 0.0, 1.0), 0.3);
  //
  let q = (s.fluorExc + vec3f(0.0, 0.08, 0.0)) * vec3f(1.0, 1.7, 1.0);
  let off = q - s.V * dot(q, s.V);
  let sil = smoothstep(0.45, 1.05, length(off)) * smoothstep(-0.6, 0.2, off.y);
  var col = s.albedo * deep * (E * (0.18 + 0.85 * cl) + A) * (0.3 + 0.44 * e * e) * mix(vec3f(1.1), mix(tint, vec3f(1.0), 0.6) * 0.72, flank) * (1.0 - 0.2 * sil);
  //
  let rim = smoothstep(0.45, 1.0, 1.0 - clamp(dot(C, s.V), 0.0, 1.0));
  let fwd = clamp(0.5 - 0.5 * dot(L, s.V), 0.0, 1.0);
  let tipg = smoothstep(0.45, 1.0, along);
  let tc = mix(tint * mix(tint, vec3f(1.0), 0.4 + 0.4 * flank), vec3f(1.0), 0.05 + 0.1 * flank) * s.ldMM * 0.1 * (0.4 + peak);
  let glow = (0.6 + 0.9 * rim * rim + 1.0 * sil + 0.5 * tipg * (0.5 + s.spec)) * (0.65 + 0.95 * flank) + 0.2 * flank * (1.0 - fine);
  col += tc * (E * (0.6 + 1.6 * fwd * fwd) + ambB * 1.4) * outer * s.sheen * glow;
  //
  return col / (1.0 + 0.15 * max(col - vec3f(0.8), vec3f(0.0)));
}
`,
};
