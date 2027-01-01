export const QUALITY = {
  full: {},
  live: {
    oneSample: 1,
    lod: 1,
    shRes: 1024,
    cheapCast: 1,
    castCell: 0.008,
    cheapShade: 1,
    shade: { pcf: 4, vox: 4, minE: 0.002 },
    splitShade: 1,
    aoHalf: 1,
    aoTaps: 8,
    fireLights: 4,
    voxN: 80,
    fastVox: 1,
    fastFood: 1,
  },
};
export const DEFAULT_QUALITY = 'full';

export const levelOf = (q) => (['live', 'low', 'fast', 'realtime'].includes(q) ? 'live' : 'full');
