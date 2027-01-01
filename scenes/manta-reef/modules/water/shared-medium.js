const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const unit = (c) => {
  const l = Math.max(lum(c), 1e-12);
  return c.map((v) => v / l);
};
const sat = (x) => Math.min(Math.max(x, 0), 1);
const sm = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const blendOf = (O) => sat((O.strength - 0.05) / 0.06);

export function resolve(O) {
  const t = blendOf(O),
    o = { ...O };
  for (const k in O.by) o[k] = O.by[k][0] + (O.by[k][1] - O.by[k][0]) * t;
  return o;
}

export function follow(O0, C) {
  const O = resolve(O0),
    o = { ...C };
  for (const k in O.follow || {}) {
    const f = O.follow[k];
    if (k in C && O[f] !== undefined) o[k] = C[k] * O[f];
  }
  return o;
}

export function extinction(O) {
  return O.on > 0 ? Math.max(O.k, 0) : 0;
}

export function pathOf(O, r) {
  const A = Math.max(O.ease, 0.1),
    d = Math.max(r - O.onset, 0),
    u = Math.min(d / A, 1);
  return A * u * u * u * (1 - 0.5 * u) + Math.max(d - A, 0);
}

export function transmit(O, r, share = 1) {
  const y = extinction(O) * pathOf(O, r) * share;
  return (1 - O.fwd) * Math.exp(-y) + O.fwd * Math.exp(-y * O.fwdK);
}

export function mediumAt(O0, r, env, fish = false, settled = false) {
  const O = settled ? O0 : resolve(O0),
    share = fish ? O.fishK : 1;
  const { B, cEff, Kd } = env;
  const T1 = transmit(O, r, share);
  const tau = -Math.log(Math.max(T1, 1e-6));
  const p = env.baked(r),
    p0 = env.baked(Math.min(r, O.onset));
  const T = Math.exp(-B[2] * p0 * O.near) * T1 * (1 - O.dim * (1 - Math.exp(-2 * tau)));
  const have = 1 - Math.exp(-cEff * Math.max(p, 0.05));
  const w0 = 1 - Math.exp(-cEff * p0 * O.nearS);
  const want = w0 + (O.vInf - w0) * (1 - Math.exp(-tau * O.back));
  const veil = Math.min(want / have, 8);
  const on = O.on > 0 ? 1 : 0.15;
  const cx = on * pathOf({ onset: O.wb, ease: O.cEase }, r) * O.ck;
  const dep = O.cast0 + O.castMax * (1 - Math.exp(-(((O.castK * cx) / O.castMax) ** O.castP)));
  let cast = env.cast(Kd.map((q, b) => (q + B[b] * 0.8) * dep)).map(Math.log);
  const ex = Math.max(cast[1] - 0.5 * (cast[0] + cast[2]), 0) * O.olive * 0.5;
  cast = [Math.exp(cast[0] + ex), Math.exp(cast[1] - ex), Math.exp(cast[2])];
  const bl = O.cool * (1 - Math.exp(-cx / 8));
  const col = unit(cast.map((v, j) => v * env.neutral[j] * [1 - 0.6 * bl, 1, 1 + bl][j]));
  const end = sm(60, 95, r);
  const ct = cx * 0.1;
  const a = 1 / (1 + ((r * on) / O.reach) ** 2);
  const fd = fish ? 1 - Math.exp(-on * Math.max(r - O.fishFrom, 0) * O.fishC) : 0;
  const M = {
    T: col.map((v) => v * T * (1 - end)),
    a,
    cap: O.capFar + (1.9 - O.capFar) * a,
    veil: veil + (1 - veil) * end,
    neutral:
      (O.vFar * on + (O.vNeutral - O.vFar * on) / (1 + ((Math.max(r - O.wb, 0) * O.ck) / O.vReach) ** O.vP)) *
      (1 - end),
    merge: O.mergeMax * (1 - Math.exp(-((cx * O.merge) ** O.mergeP))),
    chroma: O.sat * (O.satMin + (1 - O.satMin) * Math.exp(-ct * O.chroma)),
    warm: O.warmMin + (1 - O.warmMin) * Math.exp(-ct * O.warmK),
    con: O.con + (O.conFar - O.con) * sm(6, 17, r),
    gain: O.gain,
    keep: T1,
  };
  if (fish) {
    const fm = 1 - Math.exp(-on * Math.max(r - O.fishFrom - O.fishLag, 0) * O.fishC * O.fishM);
    M.merge = 1 - (1 - M.merge) * (1 - fm);
    M.chroma *= 1 - 0.8 * fm;
    M.warm *= 1 - fd;
    M.neutral *= 1 - 0.6 * fm;
  }
  return M;
}
