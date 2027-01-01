const TRIMS = { light4: true, snow1: false };
export function apply(L) {
  L.meta.direct.establish = {
    pivot: [-5.9, -1.2],
    bearing: -12,
    dist: 14.5,
    eye: 2.5,
    w: 15.87,
    feet: 0.1,
    x: 0.57,
    fStop: 11,
    holdAt: 150,
    ease: 0.2,
    truck: 2.3,
    dolly: 0.4,
    lift: 0.1,
  };
  if (L.meta.direct.stalk.w > 4.5) {
    L.meta.direct.stalk.w = 4.4;
    L.meta.cameraEdit.stalk.w = 4.4;
  }
  if (L.meta.edit?.listen) Object.assign(L.meta.edit.listen, { eye: 0.72, feet: 0.18, x: 0.37 });
  L.merge(L.trees, { frame: { to: 60, leftFrom: 90, far: 90, mid: [] } });
  L.meta.coverOpen = [[-9.7, -7.8, 2.4]];
  if (TRIMS.light4)
    L.merge(L.light, {
      k: {
        rlMist: 0.55,
        rlMistWarm: 0.6,
        rlMistSun: 0.9,
        rlShaft: 1.6,
        rlShaftCap: 1.8,
        rlFieldSnow: 0.6,
        rlBlur: 0.8,
        rlVale: 0.6,
        rlValeStep: 0.6,
      },
    });
  if (TRIMS.snow1) L.merge(L.meta, { options: { rsnow: { bleed: 0.6, drift: 0.7, dens: 0.85 } } });
  L.merge(L.light, {
    k: {
      rlMist: 0.35,
      rlContrast: 1.3,
      rlField: 1.3,
      rlFieldSnow: 0.85,
      rlBlur: 0.65,
      wideTop: 0.4,
      wideSide: 1.4,
      wideShade: 0.7,
      rlDepth: 1.4,
    },
  });
}
