export const HOST_ROW = 6,
  HOST_ROWS = 4;

const FN = /* wgsl */ `
fn pkHostSeg(a: vec3f, b: vec3f, p: vec3f, R_: vec3f, U_: vec3f, lo: f32, hi: f32) -> f32 {
  let ab = vec2f(dot(b - a, R_), dot(b - a, U_)); let ap = vec2f(dot(p - a, R_), dot(p - a, U_));
  let q = ap - ab * clamp(dot(ap, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
  let d = length(vec2f(q.x, select(q.y * 0.5, q.y, q.y > 0.0)));
  return 1.0 - smoothstep(lo, hi, d);
}
fn pkHostKeep(p: vec3f, t0: f32) -> f32 {
  let A = ex_pwcake_store(${HOST_ROW}); if (A.w <= 0.0) { return 1.0; }
  let B = ex_pwcake_store(${HOST_ROW + 1}); let C = ex_pwcake_store(${HOST_ROW + 2}); let D = ex_pwcake_store(${HOST_ROW + 3});
  if (t0 < C.w || t0 > D.w) { return 1.0; }
  let R_ = vec3f(frame.view[0].x, frame.view[1].x, frame.view[2].x); let U_ = vec3f(frame.view[0].y, frame.view[1].y, frame.view[2].y);
  let s = B.w;
  let m = max(max(pkHostSeg(A.xyz, B.xyz, p, R_, U_, 0.09 * s, 0.15 * s), pkHostSeg(B.xyz, C.xyz, p, R_, U_, 0.06 * s, 0.11 * s)),
    pkHostSeg(D.xyz, A.xyz, p, R_, U_, 0.05 * s, 0.09 * s));
  return 1.0 - A.w * m;
}
`;
const G = 'fn grain(vi: u32, ii: u32) -> QV {',
  AT = 'let a = cov * pow(rp / half_, 0.8) * fade * select(1.0, 0.6, k > 3.7);';
export const hostLog = { hit: [], miss: [] };
export function hostCode(code, label) {
  if (
    !/^snowair\./.test(label || '') ||
    !code.includes(G) ||
    code.includes('fn pkHostKeep(') ||
    !code.includes('fn ex_pwcake_store(')
  )
    return code;
  const i = code.indexOf(G),
    j = code.indexOf(AT, i);
  if (j < 0 || !code.slice(i, j).includes('let p = ') || !code.slice(i, j).includes('e.p.w')) {
    hostLog.miss.push(label);
    return code;
  }
  hostLog.hit.push(label);
  return (
    code.slice(0, i) + FN + code.slice(i, j) + AT.slice(0, -1) + ' * pkHostKeep(p, e.p.w);' + code.slice(j + AT.length)
  );
}
