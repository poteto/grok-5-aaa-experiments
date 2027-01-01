//
//
//
import { SPURS, EYE, ascentAt, axisAt, valleyXZ } from '../../../world/geo/ascent.js';
import { carry, carryXZ, carryBody, moved } from '../../eng/open/open-far-air.js';

const f = (v) => (Math.abs(v) < 1e-6 ? 0 : v).toFixed(4);
const v3 = (a) => `vec3f(${a.map(f).join(',')})`;
const v2 = (a) => `vec2f(${a.map(f).join(',')})`;
const G = (x, z) => ascentAt(x, z, 0);

//
const CURT = SPURS.map((S) => {
  const K = S.crest,
    a = K[0],
    b = K[K.length - 1],
    ex = b[0] - a[0],
    ez = b[2] - a[2],
    l = Math.hypot(ex, ez),
    ux = ex / l,
    uz = ez / l;
  const r = Math.hypot(b[0] - EYE[0], b[2] - EYE[2]);
  if (!moved())
    return { a: [a[0] - ux * r * 0.5, a[2] - uz * r * 0.5], b: [b[0] + ux * r * 0.35, b[2] + uz * r * 0.35], r };
  //
  const A = carry(a),
    B = carry(b),
    fx = B[0] - A[0],
    fz = B[2] - A[2],
    m = Math.hypot(fx, fz),
    R = r;
  return {
    a: [A[0] - (fx / m) * R * 0.5, A[2] - (fz / m) * R * 0.5],
    b: [B[0] + (fx / m) * R * 0.35, B[2] + (fz / m) * R * 0.35],
    r: R,
  };
});

//
const at = (K, u) => {
  const q = Math.min(0.999, u) * (K.length - 1),
    i = q | 0,
    t = q - i;
  return K[i].map((v, j) => v + (K[i + 1][j] - v) * t);
};
function behind(i, u, back, up, len, hgt, wid, k) {
  const K = SPURS[i].crest,
    p = at(K, u),
    q = at(K, Math.min(0.99, u + 0.1)),
    o = at(K, Math.max(0, u - 0.1));
  const vx = p[0] - EYE[0],
    vz = p[2] - EYE[2],
    r = Math.hypot(vx, vz),
    B = back * r;
  const x = p[0] + (vx / r) * B,
    z = p[2] + (vz / r) * B;
  let m = -1;
  for (let s = r * 0.7; s < r + B * 0.5; s += 8)
    m = Math.max(m, (G(EYE[0] + (vx / r) * s, EYE[2] + (vz / r) * s) - EYE[1]) / s);
  const sight = EYE[1] + m * (r + B),
    H = hgt * r;
  const y = Math.max(sight + up * H, G(x, z) + H * 0.2);
  return { c: [x, y, z], r: [len * r, H, wid * r], yaw: Math.atan2(q[2] - o[2], q[0] - o[0]), k };
}
function pool(u, v, len, hgt, wid, k, lift = 0) {
  const A = axisAt(u),
    [x, z] = valleyXZ(u, v);
  return { c: [x, A.y + hgt * 0.3 + lift, z], r: [len, hgt, wid], yaw: Math.atan2(A.dz, A.dx), k };
}
export const BODIES = [
  behind(0, 0.7, 0.22, 0.1, 0.22, 0.035, 0.12, 0.8),
  behind(1, 0.75, 0.2, 0.1, 0.2, 0.03, 0.1, 0.8),
  behind(2, 0.62, 0.22, 0.15, 0.24, 0.035, 0.12, 1.0),
  behind(3, 0.7, 0.18, 0.15, 0.22, 0.035, 0.1, 1.0),
  behind(4, 0.6, 0.2, 0.2, 0.26, 0.04, 0.12, 1.0),
].map((b) => {
  if (!moved()) return b;
  //
  const [x, y, z] = b.c,
    g = G(x, z),
    M = carryBody({ ...b, c: [x, Math.min(y, g + b.r[1] * 0.8), z] }),
    H = b.r[1] * 1.7;
  return {
    ...M,
    c: [M.c[0], M.c[1] + H * 0.15, M.c[2]],
    r: [M.r[0] * 0.9, H, Math.max(M.r[2] * 1.5, M.r[0] * 0.6)],
    k: b.k * 1.2,
  };
});
const OPEN = moved(),
  ZN = OPEN ? carryXZ(-1200, -2050).map(Math.round) : [0, -2050],
  ZS = OPEN ? Math.min(800, Math.round(carryXZ(-1000, 800)[1])) : 800;

const NBD = BODIES.length,
  NC = CURT.length;
export const ASCENT_AIR = /*wgsl*/ `
const X_ASC_C = array<vec4f, ${NC}>(${CURT.map((c) => `vec4f(${[...c.a, ...c.b].map(f).join(',')})`).join(',')});
const X_ASC_A = array<vec4f, ${NBD}>(${BODIES.map((b) => `vec4f(${[...b.c, b.k].map(f).join(',')})`).join(',')});
const X_ASC_B = array<vec4f, ${NBD}>(${BODIES.map((b) => `vec4f(${[1 / b.r[0], 1 / b.r[1], 1 / b.r[2], b.yaw].map(f).join(',')})`).join(',')});
struct XAsc { L: vec3f, T: vec3f };
// share of the gorge's air at a surface point
fn x_asc_w(p: vec3f) -> f32 {
  return (1.0 - smoothstep(-700.0, -120.0, p.x + 0.22 * max(-p.z, 0.0))) * smoothstep(${f(ZN[1] - 550 * (OPEN ? 1.4 : 1))}, ${f(ZN[1] + 550 * (OPEN ? 1.4 : 1))}, p.z) * (1.0 - smoothstep(${f(ZS - 300)}, ${f(ZS + 300)}, p.z));
}
fn x_asc(L0: vec3f, T0: vec3f, o: vec3f, d: vec3f, t: f32) -> XAsc {
  var R = XAsc(L0, T0);
  let hz = xa_ascHaze(); let ms = xa_ascMist();
  if (hz + ms <= 0.0 || t < 40.0) { return R; }
  let p = o + d * t;
  // nothing of ours lies east of the boundary
  if (min(o.x, p.x) > -90.0) { return R; }
  let cs = dot(d, frame.sunDir.xyz);
  let dd = normalize(vec3f(d.x, max(d.y, 0.08), d.z));
  let sky = mdAirS(dd).rgb;

  // ---- mist bodies
  if (ms > 0.0) {
    var od = 0.0; var sm = 0.0; var up = 0.0;
    for (var i = 0; i < ${NBD}; i++) {
      let A = X_ASC_A[i]; let B = X_ASC_B[i];
      let c = cos(B.w); let s = sin(B.w); let ro = o - A.xyz;
      let lo = vec3f(ro.x * c + ro.z * s, ro.y, ro.z * c - ro.x * s) * B.xyz;
      let ld = vec3f(d.x * c + d.z * s, d.y, d.z * c - d.x * s) * B.xyz;
      let a = dot(ld, ld); let b = dot(lo, ld); let D = b * b - a * (dot(lo, lo) - 1.0);
      if (D <= 0.0) { continue; }
      let sq = sqrt(D); let tc = -b / a; let hw = sq / a;
      let t0 = max(tc - hw, 0.0); let t1 = min(tc + hw, t);
      if (t1 <= t0) { continue; }
      let m = D / a; let u0 = (t0 - tc) / hw; let u1 = (t1 - tc) / hw;
      // integral of (1 - r^2), normalised so a full chord through the middle counts 1
      let k = 0.75 * m * ((u1 - u0) - (u1 * u1 * u1 - u0 * u0 * u0) / 3.0) * A.w;
      let sc = clamp(tc, t0, t1);
      let q = o + d * sc;
      let n = noise3(q * vec3f(1.0, 3.0, 1.0) * B.x * 0.35 + f32(i) * 0.37 + vec3f(frame.camPos.w * 0.0015, 0.0, 0.0));
      let n2 = noise3(q * vec3f(1.0, 2.5, 1.0) * B.x * 1.1 + 0.21);
      let brk = saturate(${OPEN ? '0.45 + (n.r - 0.5) * 4.0 + (n2.g - 0.5) * 2.2' : '0.55 + (n.r - 0.5) * 3.2 + (n2.g - 0.5) * 1.6'});
      let kk = k * brk * 1.6;
      od += kk; sm += kk * sc; up += kk * saturate(0.5 + 0.7 * (lo.y + ld.y * sc));
    }
    if (od > 1e-4) {
      let s = sm / od; let h = up / od; let q = o + d * s;
      let tm = exp(-0.75 * (1.0 - exp(-od * ms * 0.9 / 0.75)));
      let vis = mix(0.45, 1.0, smoothstep(-30.0, 30.0, q.y + 10.0 - x_air_at(q.xz).g));
      let ph = clamp(mix(hg(cs, -0.2), hg(cs, 0.55), 0.5) * 12.566, 0.8, 2.2);
      let sun = mix(vec3f(lum(frame.sunE.rgb)), frame.sunE.rgb, 0.6 * xa_ascWarm());
      let col = (vec3f(0.42, 0.50, 0.66) + sun * 0.22 * ph * vis * (0.6 + 0.6 * h)) * xa_ascGain();
      let fr = saturate(s / t); let Tf = pow(max(R.T, vec3f(0.02)), vec3f(fr));
      let Lf = R.L * (1.0 - Tf) / max(1.0 - R.T, vec3f(1e-3));
      R.L = Lf + (R.L - Lf) * tm + Tf * col * (1.0 - tm); R.T *= tm;
    }
  }
  // ---- haze stepping up behind each spur
  let w = x_asc_w(p);
  if (hz > 0.0 && w > 0.0 && t > 150.0) {
    var ly = 0.0;
    let e = d.xz * t;
    for (var i = 0; i < ${NC}; i++) {
      let C = X_ASC_C[i]; let g = C.zw - C.xy; let q = C.xy - o.xz;
      let den = e.x * g.y - e.y * g.x;
      if (abs(den) < 1e-3) { continue; }
      let s = (q.x * g.y - q.y * g.x) / den; let u = (q.x * e.y - q.y * e.x) / den;
      if (s <= 0.0 || s >= 1.0 || u <= 0.0 || u >= 1.0) { continue; }
      let past = (1.0 - s) * t;
      ly += smoothstep(0.0, 120.0 + 0.1 * s * t, past) * (1.0 - smoothstep(0.7, 1.0, u)) * smoothstep(0.0, 0.15, u);
    }
    let path = max(t - 150.0, 0.0);
    let od = (ly * 0.075 + 0.00012 * path * path / (path + 400.0)) * hz * w;
    let cap = 0.5; let oc = cap * (1.0 - exp(-od / cap));
    let th = exp(-oc * vec3f(0.8, 1.0, 1.3));
    let hue = mix(sky / max(lum(sky), 1e-3), vec3f(0.72, 1.0, 1.5), 0.5);
    let src = hue * clamp(lum(sky), 0.35, 0.8) * 0.95 * xa_ascGain() + frame.sunE.rgb * 0.01 * min(hg(cs, 0.6) * 12.566, 6.0) * xa_ascWarm();
    R.L = R.L * th + src * (1.0 - th); R.T *= th;
  }
  return R;
}
`;
