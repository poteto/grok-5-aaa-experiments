//
const CPD = 1004.7,
  CPV = 1846.1,
  CL = 4218,
  LV = 2.501e6,
  EPS = 0.622;
const esat = (t) => 611.21 * Math.exp(((18.678 - t / 234.5) * t) / (257.14 + t));
const qsat = (t, p) => {
  const e = Math.min(esat(t), p * 0.98);
  return (EPS * e) / (p - (1 - EPS) * e);
};
const enth = (qt, qv, t) => (1 - qt) * CPD * t + qv * (LV + CPV * t) + (qt - qv) * CL * t;

export const F_LO = 0.0008,
  F_HI = 0.6,
  F_N = 128;
export const fAt = (i) => F_LO * Math.pow(F_HI / F_LO, i / (F_N - 1));

/*                                                          */
export function condensationTable({ air = 1, rh = 0.6, p = 84000, exit = 190, water = 0.38 } = {}) {
  const qa = rh * qsat(air, p),
    ha = enth(qa, qa, air),
    h0 = enth(water, water, exit);
  const out = new Float32Array(F_N);
  for (let i = 0; i < F_N; i++) {
    const f = fAt(i),
      qt = f * water + (1 - f) * qa,
      h = f * h0 + (1 - f) * ha;
    let lo = -40,
      hi = 300;
    const qv = (t) => Math.min(qt, qsat(t, p));
    for (let k = 0; k < 40; k++) {
      const m = (lo + hi) / 2;
      if (enth(qt, qv(m), m) < h) lo = m;
      else hi = m;
    }
    const t = (lo + hi) / 2,
      v = qv(t),
      ql = qt - v;
    const rho = p / (287.05 * (t + 273.15) * (1 + 0.608 * v));
    out[i] = ql * rho * 1000;
  }
  return out;
}
