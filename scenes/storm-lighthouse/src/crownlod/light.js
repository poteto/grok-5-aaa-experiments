import CFG from './config.js';
const B = CFG.bold ? 1.3 : 1;
export default {
  name: 'light',
  knobs: { llRock: B, llBend: 0.35, llTread: 1, llDark: 1, llForm: 1, llTex: 1, llComp: 0.35 },
  wgsl: /* wgsl */ `
fn llDir(P: vec3f, N: vec3f, V: vec3f) -> vec3f { return glKeyDir(); }
fn llBend(N: vec3f, I: LodIn, R: LodOut, V: vec3f, k: f32) -> vec3f {
  let d = R.n - I.N;
  if (dot(d, d) < 1e-6) { return N; }
  let n = normalize(N + d * su.llBend * k * (1.0 - I.turf));
  return normalize(n + V * max(0.0, 0.1 - dot(n, V)));
}
fn llMat(M0: Mat, I: LodIn, R: LodOut, k: f32) -> Mat {
  var M = M0; let d = (R.n - I.N) * k * (1.0 - I.turf);
  M.n = normalize(M.n + d * 0.4);
  return M;
}
fn llLight(o0: StLit, M: Mat, I: LodIn, R: LodOut, V: vec3f, L: vec3f, k: f32) -> StLit { return o0; }
fn llClay(I: LodIn, R: LodOut, L: vec3f, aoS: f32) -> vec3f {
  let N = normalize(gN + (R.n - I.N) * (1.0 - su.llBend)); let Lk = stKey(frame.keyDir.xyz);
  let occ = mix(0.3, 1.0, saturate(gRock.sky / 0.7)) * mix(1.0, aoS, 0.5) * (1.0 - 0.4 * gRock.cav);
  let ao = mix(0.35, 1.0, R.ao);
  return vec3f(0.14) * ((0.08 + 0.25 * saturate(N.y * 0.5 + 0.5)) * occ * ao + 0.9 * saturate(dot(N, Lk)) * gRock.key * mix(1.0, ao, 0.6)) * su.stGExp;
}
`,
};
