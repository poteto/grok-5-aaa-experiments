const TINT = `
  //
  let far = smoothstep(2.5, 12.0, distance(wp, frame.camPos.xyz));
  let alb = mix(s.albedo, vec3f(dot(s.albedo, vec3f(0.3, 0.5, 0.2))), 0.6 * far);
  let tint = mix(alb / max(max(alb.r, max(alb.g, alb.b)), 1e-3), vec3f(1.0), 0.25);
`;
const HEAD = `
fn coralShade(mode: f32, s: SoftSurf, wp: vec3f, sunC: vec3f, sh: f32, amb: vec3f, ambB: vec3f) -> vec3f {
  let L = frame.sunDir.xyz;
  let nl = dot(s.N, L);
  let diff = max((nl + s.wrap) / (1.0 + s.wrap), 0.0);
  let fwd = max(dot(-L, s.V), 0.0);
`;

export const shaders = {
  name: 'coral',
  patterns: [30, 30],
  modes: [6, 8],
  sheet: 'shade',
  vertexLit: true,
  material: `
fn coralMaterial(mi: u32, pat: i32, oIn: MatOut, along: f32, u: f32, var_: f32, lp: vec3f, radMM: f32, fp: vec3f) -> MatOut {
  var o = oIn;
  let m = sMats[mi].v;
  let fq = m[6].y; let ps = m[6].z;
  let ang = u * 6.2831853;
  let cu = vec2f(cos(ang), sin(ang));
  let s = along * 60.0 + var_ * 20.0;
  let fu = fp.x * 6.2831853 * fq;
  let k = patKeep(fu);
  let kw = patKeep(fp.y * 150.0);
  var streak = 0.2; var wr = 0.5; var fine = 0.5;
  if (k > 0.0) {
    let wob = vnoise3(vec3f(cu * 1.5, s * 0.5));
    streak = mix(0.2, smoothstep(0.56, 0.76, vnoise3(vec3f(cu * fq * 1.5 + wob * 0.6, s * 0.3))), k);
    fine = mix(0.5, vnoise3(vec3f(cu * fq * 2.2, s * 0.9)), patKeep(fu * 2.2));
  }
  if (kw > 0.0) { wr = mix(0.5, vnoise3(vec3f(cu * 1.0, s * 2.5)), kw); }
  var col = mix(o.albedo, m[2].xyz * 0.85, streak * ps * (0.55 + 0.45 * along));
  col *= 0.85 + 0.3 * wr + 0.3 * (fine - 0.5);
  o.albedo = max(col, vec3f(0.0, 0.0, 0.0));
  o.cav = 0.8 + 0.2 * wr;
  o.bumpN = vec3f(wr - 0.5, (wr - 0.5) * 1.5, streak - 0.2) * 0.4;
  o.thick = m[3].w * clamp(0.6 + radMM * 0.04, 0.7, 1.6) * (1.0 + streak);
  return o;
}
`,
  shade:
    HEAD +
    TINT +
    `  //
  let tr = mix(exp(-vec3f(s.thickMM) / s.ldMM), vec3f(exp(-s.thickMM / s.ldMM.g)), far) * s.trans;
  let E = sunC * mix(sh, 1.0, 0.25);
  let nv = clamp(dot(s.N, s.V), 0.0, 1.0);
  let rim = mix(smoothstep(0.9, 0.2, nv), 0.35, clamp(s.fine, 0.0, 1.0));
  let body = alb * mix(tint, vec3f(1.0), 0.6) * (E * diff + amb) * s.cav * mix(0.85, 0.65, rim);
  let glow = alb * tr * (E * (0.5 + 0.7 * max(0.3 - 0.7 * nl, 0.0) + 1.5 * fwd * fwd) + ambB * 0.6) * (1.1 + 1.3 * rim);
  return (body + glow) * (0.2 + 0.8 * s.ao);
}
`,
  sheetShade:
    HEAD +
    `  if (mode < 6.5) {` +
    TINT +
    `    //
    //
    let edge = smoothstep(0.75, 0.1, abs(dot(s.N, s.V)));
    let tipg = 1.0 - smoothstep(1.6, 3.4, s.thickMM);
    let thin = clamp(0.45 * edge + 0.3 * tipg + 0.45 * (1.0 - sheetDens) - 0.1, 0.0, 1.0);
    let tr = mix(exp(-vec3f(s.thickMM) / s.ldMM), vec3f(exp(-s.thickMM / s.ldMM.g)), far) * s.trans;
    let E = sunC * mix(sh, 1.0, 0.15);
    let body = E * diff * 1.1 + amb;
    let thru = tr * (E * (0.38 + 0.4 * max(-nl, 0.0) + 1.2 * fwd * fwd) + ambB * 0.5);
    let ao = s.ao * mix(1.0, s.ao, 0.7) * 1.15;
    let deep = mix(mix(tint, vec3f(1.0), 0.6), vec3f(1.0), thin);
    return alb * deep * ao * (body * mix(1.15, 0.85, thin) + thru * mix(0.6, 2.0, thin));
  }` +
    TINT +
    `  //
  let sky = 0.68 + 0.6 * clamp(dot(s.N, normalize(L + vec3f(0.0, 0.8, 0.0))) * 0.5 + 0.5, 0.0, 1.0);
  return alb * (sunC * mix(sh, 1.0, 0.15) * (0.18 + 0.2 * abs(nl) + 0.48 * diff) + amb * sky + ambB * 0.2) * (0.2 + 0.8 * s.ao) * 0.96;
}
`,
};
