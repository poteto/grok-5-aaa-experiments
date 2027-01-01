export const L = { CL: 16, NCL: 4, NPRIM: 96, PW: 12, ND: 20, NE: 3, MAXW: 240, MAXH: 135 };
L.PRIM = L.CL + L.NCL * 4;

L.TMP = L.PRIM + L.NPRIM * L.PW;
L.TMP2 = L.TMP + L.NPRIM * 6;
L.ENV = L.TMP2 + L.NPRIM * 6;
L.SM = 24;
L.SH = L.ENV + L.NCL * L.NE * L.ND;
L.NP = 8;
L.PT = L.SH + (L.NCL * L.SM * L.SM) / 4;
L.NSP = 8;
L.SP = L.PT + L.NCL * L.NP * 2;
L.GRID = L.SP + L.NSP * 3;
L.TINT = L.GRID + L.MAXW * L.MAXH * 2;
L.ROWS = L.TINT + L.MAXW * L.MAXH;
export const GI_CREW_WGSL = /* wgsl */ `
var<private> giCrewTint: vec3f;
fn giCrewTerm(p: vec3f, n: vec3f) -> vec4f {
  let none = vec4f(0, 0, 0, 1); let C = giCrewData[0];
  if (C.w < 0.5) { return none; }
  let Bd = giCrewData[8]; if (distance(p, Bd.xyz) > Bd.w) { return none; }
  let R = giCrewData[1]; let U = giCrewData[2]; let F = giCrewData[3]; let S = giCrewData[7];
  let q = p - C.xyz; let z = dot(q, F.xyz); if (z < 0.05) { return none; }
  let g = ((vec2f(dot(q, R.xyz), -dot(q, U.xyz)) / z * 0.5 + 0.5) * S.xy - S.zw) / F.w;
  let g0 = floor(g); let t = g - g0; let sz = clamp(vec2i(i32(R.w), i32(U.w)), vec2i(1), vec2i(${L.MAXW}, ${L.MAXH}));
  var acc = vec4f(0); var ws = 0.0; giCrewTint = vec3f(0); let tinted = giCrewData[4].x > 0.0; let tol = 1.0 / (0.03 + z * 0.004 * F.w);
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1u); let c = clamp(vec2i(g0) + o, vec2i(0), sz - 1);
    let i = ${L.GRID} + (c.y * sz.x + c.x) * 2; let G1 = giCrewData[i + 1];
    if (G1.w <= 0.0) { continue; }
    var e = (G1.w - z) * tol; e *= e; let cs = saturate(dot(n, G1.xyz));
    let w = (mix(1.0 - t.x, t.x, f32(o.x)) * mix(1.0 - t.y, t.y, f32(o.y)) + 0.02) / (1.0 + e * e) * (0.1 + cs * cs);
    acc += giCrewData[i] * w; ws += w;
    if (tinted) { giCrewTint += giCrewData[${L.TINT} + c.y * sz.x + c.x].rgb * w; }
  }
  giCrewTint *= saturate(ws * 20.0) / max(ws, 1e-6);
  return mix(none, acc / max(ws, 1e-6), saturate(ws * 20.0));
}
fn giCrew(p: vec3f, n: vec3f, ind: vec3f, mover: f32) -> vec3f { giCrewTint = vec3f(0); let T = giCrewTerm(p, n); return ind * T.a * (1.0 + giCrewTint) + T.rgb; }
fn giCrewVis(p: vec3f, d: vec3f, width: f32) -> vec4f { return vec4f(0); }
`;
