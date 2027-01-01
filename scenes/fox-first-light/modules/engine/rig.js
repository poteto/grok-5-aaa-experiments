const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const SNOW = {
  sss: 24,
  glints: 25,
  detail: 26,
  rubble: 27,
  keep: 28,
  diffuse: 29,
  rubK: 30,
  trans: 31,
  relief: 32,
  albedo: 33,
  cavity: 34,
  crease: 35,
  ripple: 14,
  rubVar: 15,
};
export function create({ renderer: r, world: W }) {
  const P = {
    sun: 1,
    sunSat: 1,
    sunWarm: 0,
    sky: 1,
    skySat: 1,
    skyWarm: 0,
    skyDir: 1,
    bounce: 0,
    snowSun: 1,
    snowSky: 1,
    snowGrain: 1,
    snowSharp: 1,
    snowCrisp: 0,
    stand: 0,
    stand0: 5,
    standW: 10,
    grass: 1,
    grassSat: 1,
    haze: 1,
    skyBg: 1,
    standSun: 0.5,
    standFog: 1,
    fogKeep: 1,
    snowKeep: 0.5,
    fogCore: 0,
    skyCool: 0,
    wood: 1,
    lowShade: 0,
    lowH: 2.5,
  };
  (W.tunables ||= {}).rig = P;
  if (W.snow?.tp) {
    const S = (W.tunables.snow = {});
    for (const k in SNOW) S[k] = W.snow.tp[SNOW[k]];
  }
  const mixc = (c, g, s, w) => {
    const l = lum(c),
      t = [1 + w, 1, 1 - w],
      n = lum(t);
    return [0, 1, 2].map((i) => (((l + (c[i] - l) * s) * t[i]) / n) * g);
  };
  return {
    name: 'rig',
    order: -1000,
    update() {
      if (!r.rig0) r.rig0 = { color: [...r.sun.color], sh: Float32Array.from(r.sh) };
      const { color, sh } = r.rig0;
      r.sun.color = mixc(color, P.sun, P.sunSat, P.sunWarm);
      for (let k = 0; k < 9; k++) {
        const c = mixc([sh[4 * k], sh[4 * k + 1], sh[4 * k + 2]], P.sky * (k ? P.skyDir : 1), P.skySat, P.skyWarm);
        r.sh.set(c, 4 * k);
      }
      if (P.bounce) {
        const b = mixc(r.sun.color, (P.bounce * Math.max(r.sun.dir[1], 0.05)) / Math.PI, 0.6, 0);
        for (let i = 0; i < 3; i++) {
          r.sh[i] += (b[i] * 0.5) / 0.282095;
          r.sh[4 + i] -= (b[i] * 0.5) / 0.488603;
        }
      }
      r.settings.params2 = [P.snowSun, P.snowSky, P.snowGrain, P.snowSharp];
      r.settings.lk = [
        P.stand,
        P.stand0,
        P.standW,
        P.snowCrisp,
        P.grass,
        P.grassSat,
        P.haze,
        P.skyBg,
        1,
        P.standSun,
        P.standFog,
        P.fogKeep,
        1,
        1,
        0,
        P.snowKeep,
        P.fogCore,
        P.skyCool,
        P.wood,
        1,
        1,
        P.lowShade,
        P.lowH,
        1,
      ];
      if (W.tunables.snow) for (const k in SNOW) W.snow.tp[SNOW[k]] = W.tunables.snow[k];
    },
  };
}
