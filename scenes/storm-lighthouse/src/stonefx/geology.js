const nrm = (a) => {
  const l = Math.hypot(...a);
  return a.map((v) => +(v / l).toFixed(5));
};
export const DIP = 3;
export const DIPDIR = nrm([-0.42, -0.91]);
const r = (DIP * Math.PI) / 180,
  sn = Math.sin(r),
  cs = Math.cos(r);
export const ORIGIN = [20, 0, -20];
export const N = nrm([DIPDIR[0] * sn, cs, DIPDIR[1] * sn]);
export const U = nrm([-DIPDIR[1], 0, DIPDIR[0]]);
export const T = nrm([-DIPDIR[0] * cs, sn, -DIPDIR[1] * cs]);

export const KEY_A = nrm([-0.8, 0.58, -0.36]);
export const KEY_B = nrm([-0.82, 0.55, 0.12]);
export const PKG = 9.0;

const v3 = (a) => `vec3f(${a.map((v) => v.toFixed(5)).join(', ')})`;

export const GEO_WGSL = /* wgsl */ `
const ST_O = ${v3(ORIGIN)}; const ST_U = ${v3(U)}; const ST_N = ${v3(N)}; const ST_T = ${v3(T)};
const ST_KEY_A = ${v3(KEY_A)}; const ST_KEY_B = ${v3(KEY_B)};
fn stPcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn stHash(i: i32, k: i32) -> f32 { return f32(stPcg(u32(i + 4096) * 7919u + u32(k) * 104729u)) / 4294967296.0; }
fn stFrame() -> mat3x3f { return mat3x3f(ST_U, ST_N, ST_T); }
fn stGeo(P: vec3f) -> vec3f {
  let p = P - ST_O; let u = dot(p, ST_U); let t = dot(p, ST_T);
  return vec3f(u, dot(p, ST_N) + 1.6 * sin(u * 0.045 + 1.0) + 0.5 * sin(u * 0.13 + t * 0.07), t);
}
fn stB(i: i32, k: i32) -> f32 { return f32(i) + (stHash(i, k) - 0.5) * 0.7; }
fn stPart(x: f32, k: i32) -> vec3f {
  var i = i32(floor(x)); var a = stB(i, k); var b = stB(i + 1, k);
  if (x < a) { i -= 1; b = a; a = stB(i, k); } else if (x > b) { i += 1; a = b; b = stB(i + 1, k); }
  return vec3f(f32(i), x - a, b - x);
}
struct StBed { id: i32, pk: i32, lo: f32, hi: f32, hard: f32, tone: f32, warm: f32, hardP: f32 };
fn stBed(s: f32) -> StBed {
  var o: StBed; let c = stPart(s / ${PKG.toFixed(1)}, 11); let pk = i32(c.x); let pa = c.y * ${PKG.toFixed(1)}; let th = (c.y + c.z) * ${PKG.toFixed(1)};
  let ph = stHash(pk, 129); let hardP = select(0.55 + 0.45 * (ph - 0.28) / 0.72, 0.15 + ph, ph < 0.28);
  let nb = max(1.0, floor(th / select(6.0, 9.0, hardP > 0.5) + 0.5));
  let d = stPart(pa / th * nb, 100 + ((pk + 4096) % 997));
  let id = pk * 16 + i32(d.x) + 2;
  o.id = id; o.pk = pk; o.lo = d.y * th / nb; o.hi = d.z * th / nb; o.hardP = hardP;
  o.hard = clamp(hardP + (stHash(id, 21) - 0.5) * 0.35, 0.0, 1.0);
  o.tone = 0.6 * stHash(pk, 13) + 0.4 * stHash(id, 22); o.warm = 0.7 * stHash(pk, 14) + 0.3 * stHash(id, 23);
  return o;
}
fn stKeySel(keyDir: vec3f) -> f32 { return step(keyDir.x, -0.6); }
fn stKey(keyDir: vec3f) -> vec3f { return select(ST_KEY_B, ST_KEY_A, keyDir.x < -0.6); }
`;
