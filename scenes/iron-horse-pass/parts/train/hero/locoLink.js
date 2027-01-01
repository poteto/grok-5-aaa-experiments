import { LOCO as L } from '../model/locoSpec.js';
import { LB, SB, gear } from '../model/locoRig.js';
import { circleCircle } from '../model/gear.js';
import { K } from './locoMap.js';
const G = gear().g;
const T = [-L.main + G.T[0], L.R + G.T[1]];
export const LUBE = { a: [0.03, 0.3], P: [-5.75, L.runY + 0.12], r: 0.52, z: 1.37, side: 1 };
LUBE.A0 = [T[0] + LUBE.a[0], T[1] + LUBE.a[1]];
LUBE.c = Math.hypot(LUBE.P[0] - LUBE.A0[0], LUBE.P[1] - LUBE.r - LUBE.A0[1]);
export const solveLube = (A, out = [0, 0]) =>
  circleCircle(LUBE.P[0], LUBE.P[1], LUBE.r, A[0], A[1], LUBE.c, LUBE.side, out);
LUBE.B0 = solveLube(LUBE.A0);
export const LUBE_BONE = (s) => LB.side(s) + SB.link;
const f = (v) => (+v).toFixed(5),
  v2 = (a) => `vec2f(${f(a[0])}, ${f(a[1])})`;
export const LINK_WGSL = `
// intersection of circles about the fixed pivot and the driving pin
fn hlLube(A: vec2f) -> vec2f {
  let P = ${v2(LUBE.P)}; let d = A - P; let l = max(length(d), 1e-4); let u = d / l;
  let a = (${f(LUBE.r * LUBE.r - LUBE.c * LUBE.c)} + l * l) / (2.0 * l); let h = sqrt(max(${f(LUBE.r * LUBE.r)} - a * a, 0.0));
  return P + u * a + vec2f(-u.y, u.x) * h * ${f(LUBE.side)};
}
fn hlRot(q: vec2f, c: vec2f) -> vec2f { return vec2f(c.x * q.x - c.y * q.y, c.y * q.x + c.x * q.y); }
fn hlTurn(a: vec2f, b: vec2f) -> vec2f { let x = normalize(a); let y = normalize(b); return vec2f(dot(x, y), x.x * y.y - x.y * y.x); }
// returns (position, normal) of a member vertex for driving pin A
fn hlLinkPose(p: vec3f, n: vec3f, k: u32, A: vec2f) -> array<vec3f, 2> {
  let B = hlLube(A); let P = ${v2(LUBE.P)}; let A0 = ${v2(LUBE.A0)}; let B0 = ${v2(LUBE.B0)};
  var o0 = P; var o1 = P; var c = hlTurn(B0 - P, B - P);
  if (k == 2u) { o0 = A0; o1 = A; c = hlTurn(B0 - A0, B - A); }
  return array<vec3f, 2>(vec3f(o1 + hlRot(p.xy - o0, c), p.z), vec3f(hlRot(n.xy, c), n.z));
}
fn hlLinkVs(v: VI, o0: VO) -> VO {
  var o = o0; let R0 = bn[o.bi.z]; let K = bn[o.bi.z + select(${LUBE_BONE(1)}u, ${LUBE_BONE(0)}u, v.p.z > 0.0)];
  let a = vec3f(${v2(LUBE.a)}, 0.0); let q = vec4f(a, 1.0);
  let A = rlXp(R0, rlXf(K, a)).xy;
  let Rp = Bn(R0.p0, R0.p1, R0.p2, R0.p0, R0.p1, R0.p2, R0.spin, R0.hub);
  let Ap = rlXp(Rp, rlXq(K, a)).xy;
  let s = hlLinkPose(v.p, v.n.xyz, v.mat.w, A); let sp = hlLinkPose(v.p, v.n.xyz, v.mat.w, Ap);
  o.wp = rlXf(R0, s[0]); o.pp = rlXq(R0, sp[0]); o.n = rlXd(R0, s[1]); o.ln = s[1]; o.vp = s[0]; o.cp = rlClip(o.wp);
  return o;
}
`;
export const LINK_CALL = `if (veh == 0u && v.mat.x == 3u && v.mat.z == ${K.lube}u) { return hlLinkVs(v, o); }`;
