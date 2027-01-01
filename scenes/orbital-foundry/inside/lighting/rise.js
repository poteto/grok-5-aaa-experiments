//
//
//
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len = (a) => Math.hypot(a[0], a[1], a[2]);
const nm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const ss = (x, a, b) => {
  x = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
const mix = (a, b, t) => a + (b - a) * t,
  mix3 = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

export const RISE = {
  key: 0.6, //
  face: -0.5, //
  lift: 0.08, //
  shadow: 0.06,
  reach: 0.45,
  wrap: 0.2,
  metal: 0.4,
  early: [1, 0.55, 0.28],
  late: [1, 0.75, 0.53],
  from: 0.0,
  to: 2.4, //
  sweep: 0.9,
  stop: -0.8,
  fall: 1.1, //
  low: [0.15, 0.3, 0.8], //
  high: [1.3, 1.5, 1.1], //
  glowOn: 0.85, //
};

/*                                       */
export function riseOf(s) {
  const q = s.shot.sun;
  if (!q?.dir || !q.dirEnd || len(sub(q.dir, q.dirEnd)) < 0.01) return null;
  const a = q.aboveLimbDeg,
    b = q.aboveLimbEndDeg,
    known = Number.isFinite(a) && Number.isFinite(b);
  return known && b > a && a < 1.5 ? { a, b } : null;
}
export function riseAt(s, t, R) {
  const r = s.rise,
    u = Math.min(1, Math.max(0, (t - s.info.t0) / Math.max(1e-3, s.info.t1 - s.info.t0)));
  return ss(mix(r.a, r.b, u), R.from, R.to);
}
/*                                                */
export function riseTrims(T, x, R) {
  const k = R.low.map((v, i) => mix(v, R.high[i], x));
  return {
    ...T,
    subjSun: T.subjSun * k[0],
    restSun: T.restSun * k[0],
    rim: T.rim * k[1],
    dome: T.dome * k[1],
    subj: T.subj * k[2],
    rest: T.rest * k[2],
    riseK: k,
  };
}

/*                                                                                 */
export function packRise(F, o, r, cam, K, x, R) {
  const { S, V, U } = r,
    W = nm(add(U, V, -dot(U, V))),
    side = [W[1] * V[2] - W[2] * V[1], W[2] * V[0] - W[0] * V[2], W[0] * V[1] - W[1] * V[0]];
  const sg = dot(r.sun, side) >= 0 ? 1 : -1,
    f = R.face,
    up = mix(R.lift - 0.15, R.lift + 0.1, x);
  const h = Math.sqrt(Math.max(0.05, 1 - f * f - up * up)),
    d = nm(
      add(
        add(
          V.map((v) => v * f),
          side,
          sg * h,
        ),
        W,
        up,
      ),
    );
  //
  const rad = Math.max(...S.H),
    ax = nm(
      add(
        V.map((v) => -v * 0.8),
        side,
        sg,
      ),
    ),
    C = sub(S.C, cam);
  const edge = mix(0.9, R.stop, Math.min(1, x / Math.max(0.1, R.sweep)));
  const E2 = R.fall;
  const c = mix3(R.early, R.late, x),
    y = lum(c),
    E = R.key * K * ss(x, 0, 0.7);
  F.set([...d, edge], o + 8);
  F.set([...c.map((v) => (v / y) * E), E2], o + 20);
  F.set([...ax.map((v) => v / rad), dot(ax, C) / rad], o + 24);
  F.set([R.shadow, R.reach * rad, R.wrap, R.metal], o + 28);
}

export const RISE_COMMON = /* wgsl */ `
fn rsOn() -> bool { return ltRigOn() && ltF.k6[5].w > 0.0; }
//                            
fn rsAt(p: vec3f) -> f32 { let A = ltF.k6[6]; return smoothstep(ltF.k6[2].w - 0.1, ltF.k6[2].w + ltF.k6[5].w, dot(A.xyz, p) - A.w); }
fn rsC(n: vec3f) -> f32 { let w = ltF.k6[7].z; return clamp((dot(n, ltF.k6[2].xyz) + w) / (1.0 + w), 0.0, 1.0); }
`;
