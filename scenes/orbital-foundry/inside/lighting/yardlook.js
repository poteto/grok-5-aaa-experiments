//
//
//

const HUE = [1, 0.4, 0.1];
export const YARD_LOOK = {
  minFocus: 150,
  //
  dawn: {
    rig: {
      glow: 0.07,
      coolRest: -0.04,
      rest: 1.7,
      subj: 1.3,
      subjSun: 2.5,
      restSun: 2.5,
      warm: 0.25,
      limb: 1,
      dome: 0.06,
      domeOut: 1,
      domeCol: [1, 0.8, 0.62],
      rim: 0.32,
      rimW: 4,
      rimRest: 0.5,
      rimNear: 0.75,
    },
    grade: { split: 0.3, bright: 0.5, glare: 0.1 },
    rise: {},
    lights: {
      reachK: 1.4,
      steep: 3,
      bounce: 0.12,
      bfall: 1.6,
      peak: 0.2,
      shrink: 0.85,
      under: 0.5,
      stopK: 0.75,
      coreK: 0.8,
      wrap: 0.35,
      metal: 0.4,
      hue2: HUE,
      furnace: { gain: 1.7, knee: 2.6 },
    },
  },
  //
  day: {
    rig: { subjSun: 1.9, restSun: 2.0, subj: 1.4, rest: 1.5, coolRest: 0, warm: 0.06, rake: 0.6 },
    close: { sunGain: 2.1, ind: 1.3, contrast: 1.1, rake: 0.65, occ: 0.8, dirK: 0.35, warm: 0.05 },
    lights: {
      reachK: 1.4,
      steep: 3,
      bounce: 0.15,
      bfall: 1.4,
      peak: 1.2,
      shrink: 0.8,
      wrap: 0.35,
      metal: 0.35,
      hue2: HUE,
      furnace: { gain: 1.5, knee: 2.2 },
      spot: { gain: 0.6 },
    },
  },
};

const obj = (x) => (x && typeof x === 'object' ? x : {});
export function yardLookOf(s, C) {
  const o = C.yardLook;
  if (o === false) return null;
  const P = { ...YARD_LOOK, ...obj(o) };
  if (!(s.focus?.radius >= P.minFocus)) return null;
  const night = s.back > 0.3 || !(s.info.irradiance || [1]).some((v) => v > 0.05);
  const own = obj(s.shot.look?.yardTrim),
    k = own.kind || (night ? 'dawn' : 'day'),
    B = YARD_LOOK[k],
    Q = own.rig
      ? {
          ...obj(obj(o)[k]),
          rig: { ...obj(obj(o)[k]).rig, ...own.rig },
          grade: { ...obj(obj(o)[k]).grade, ...own.grade },
        }
      : obj(obj(o)[k]);
  return {
    kind: k,
    rig: { ...B.rig, ...Q.rig },
    close: night ? null : { ...B.close, ...Q.close },
    grade: { ...B.grade, ...Q.grade },
    rise: B.rise || null,
    lights: [B.lights, obj(Q.lights)],
  };
}
const freed = (s) => !!(s.shot.look?.yardFree || s.shot.look?.rig?.free);

/*                             */
export function yardTrims(s, base, mine) {
  const y = s.ylook;
  if (!y) return { ...base, ...mine };
  const own = freed(s) ? [{}, mine] : [mine, y.rig];
  const T = { ...base, ...own[0], ...own[1] };
  T.grade = freed(s) ? { ...base.grade, ...y.grade, ...mine?.grade } : { ...base.grade, ...mine?.grade, ...y.grade };
  return T;
}
/*                                          */
/*                                                                                             */
export function yardClose(s, look, shot, set) {
  const y = s.ylook;
  if (!y?.close || !s.close || s.close.lit < 0.5 || look.clean === 0) return look;
  if (s.yclose?.from === look) return s.yclose.to;
  const to = { ...look, ...y.close };
  if (freed(s)) Object.assign(to, shot);
  else to.owns = [...(look.owns || []), ...Object.keys(y.close)];
  for (const k in set) if (k in y.close) to[k] = set[k];
  s.yclose = { from: look, to };
  return to;
}
