//
//
//
//
//
//
//

//
//
const MD = 'md' + 'Air',
  MT = 'md' + 'Tr';

const TAIL = /*wgsl*/ `
// Solve back through the engine's composite so the pixel lands on 'want'.
fn alpsAirSolve(want: vec3f, A: AlAir) -> vec3f {
  let Te = max(A.T, vec3f(0.15));
  return max((want - A.L) / Te, -0.7 * A.L / Te);
}
// c seen through k times the engine's air plus 'extra' optical depth.
fn alpsAirMix(c: vec3f, A: AlAir, k: f32, extra: f32) -> vec3f {
  if (frame.tm.z < 0.5) { return c; }
  let T = alpsAirTr(A, max(A.od * k + extra, 0.0));
  return alpsAirSolve(c * T + A.S * (1.0 - T), A);
}
fn alpsOut(c: vec3f, p: vec3f) -> GOut { return GOut(vec4f(clamp(c, vec3f(-6.0), vec3f(100.0)), 1.0), motion(p, p)); }
`;

export function alpsAirWGSL(ctx) {
  const src = ctx?.commonWGSL || '';
  const has = (n) => src.includes('fn ' + n + '(');
  const valley = ['x_air_on', 'x_air_od', 'x_air_T', 'x_air_src', 'x_air_lit'].every(has);
  const w = has('x_air_w') ? 'x_air_w(o, d, t)' : '1.0';
  const seam = has('fogInt') && has('fgTr'),
    named = has('vAir');
  const own = seam
    ? 'select(exp(-od * vec3f(0.8, 1.0, 1.3)), pow(max(A.T, vec3f(1e-4)), vec3f(od / max(A.od, 1e-3))), A.od >= 1e-3)'
    : MT + '(od)';
  const tr = valley ? `return mix(${own}, x_air_T(od), A.w);` : `return ${own};`;
  return /*wgsl*/ `
// S source radiance, T transmittance, L in-scatter, od optical depth (green), w share of valley air
struct AlAir { S: vec3f, T: vec3f, L: vec3f, od: f32, w: f32 };
fn alpsAirAt(o: vec3f, d: vec3f, t0: f32, lit: bool) -> AlAir {
  let t = min(t0, 29000.0);
  var w = 0.0;
  ${valley ? `if (x_air_on()) { w = ${w}; }` : ''}
  var R = AlAir(vec3f(0.0), vec3f(1.0), vec3f(0.0), 0.0, w);
  if (w < 1.0) {
    ${
      seam
        ? named
          ? `let A = vAir(o, d, t);
    R.S = A.S; R.T = A.T; R.L = A.L; R.od = A.od;`
          : `let F = fogInt(o, d, t, 2, 0.5); let T = fgTr(F, o, d, t);
    R.S = F.rgb / max(1.0 - T, vec3f(0.02)); R.T = T; R.L = F.rgb; R.od = -log(max(T.g, 1e-4));`
        : `var v = 1.0; if (!lit) { v = fgAirVis(o, d, t, 2, 0.5); }
    let A = ${MD}(o, d, t, frame.sunE.rgb, dot(d, frame.sunDir.xyz), v, 0.0);
    R.S = A.S; R.T = A.T; R.L = A.L; R.od = ${MD}OD(o, d, t);`
    }
  }
  ${
    valley
      ? `if (w > 0.0) {
    let od = x_air_od(o, d, t); let T = x_air_T(od);
    var v = 1.0; if (!lit) { v = x_air_lit(o, d, t, 2, 0.5); }
    let S = x_air_src(d, max(od, 0.02), v);
    R.S = mix(R.S, S, w); R.T = mix(R.T, T, w); R.L = mix(R.L, S * (1.0 - T), w); R.od = mix(R.od, od, w);
  }`
      : ''
  }
  return R;
}
fn alpsAir(o: vec3f, d: vec3f, t: f32) -> AlAir { return alpsAirAt(o, d, t, false); }
fn alpsAirLit(o: vec3f, d: vec3f, t: f32) -> AlAir { return alpsAirAt(o, d, t, true); }
fn alpsAirTr(A: AlAir, od: f32) -> vec3f {
  ${tr}
}
${TAIL}`;
}
