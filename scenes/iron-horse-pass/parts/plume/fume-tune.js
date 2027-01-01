//
//
//
//
//
//
//
//
//
//
//
export const TUNE = [];

const ID = [0, 0, 1, 1, 1];
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const tuneOn = () => TUNE.length > 0;
export function tuneAt(t) {
  const T = TUNE,
    n = T.length;
  if (!n) return ID;
  if (t <= T[0][0]) return T[0].slice(1);
  for (let i = 1; i < n; i++)
    if (t <= T[i][0]) {
      const u = sm(T[i - 1][0], T[i][0], t);
      return ID.map((_, j) => T[i - 1][j + 1] + (T[i][j + 1] - T[i - 1][j + 1]) * u);
    }
  return T[n - 1].slice(1);
}

//
export function tune(V) {
  if (!tuneOn()) return V;
  const adj0 = V.adj,
    dry0 = V.dry,
    prog0 = V.prog,
    set0 = V.set;
  let now = 0;
  V.set = (fr, head, t) => {
    now = t || 0;
    set0(fr, head, t);
  };
  V.adj = (q, age) => {
    adj0(q, age);
    const [dr, li, sz] = tuneAt(now - age),
      u = Math.max(age - 0.2, 0),
      run = (u * u) / (u + 1);
    q[2] += dr * run;
    q[1] += li * run;
    q[3] *= 1 + (sz - 1) * sm(0.1, 1.2, age);
    return q;
  };
  const life = (te) => Math.max(0.3, tuneAt(te)[3]);
  let inside = false;
  V.prog = (age, lk = 1) => prog0(inside ? age : age / life(now - age), lk);
  V.dry = (m, age, te, v, lk = 1) => {
    const k = life(te);
    inside = true;
    const r = dry0(m + (age / k - age) / 4, age / k, te, v, lk);
    inside = false;
    return r;
  };
  return V;
}
//
export const tuneGain = (te) => Math.log(Math.max(0.05, tuneAt(te)[4]));
export const tuneWGSL = (NS) =>
  tuneOn()
    ? `
fn ftGain(u: f32) -> f32 { let f = clamp(u * ${NS}.0 - 0.5, 1.0, ${NS - 1}.001 - 0.002); let i = u32(f); return exp(mix(pu.dsp[i].y, pu.dsp[i + 1u].y, f - f32(i))); }
`
    : 'fn ftGain(u: f32) -> f32 { return 1.0; }';
