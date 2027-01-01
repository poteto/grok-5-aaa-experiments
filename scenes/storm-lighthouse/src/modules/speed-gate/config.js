import { SHOT_LIST as RT } from '../../core/retime.js';
export { RT };
export const CONF = {
  idle: true,
  warm: true,
  groups: [
    {
      name: 'liquid',
      shot: null,
      off: 'liquid',
      ids: ['liquid.burst', 'liquid.seam', 'liquid.seam.mute', 'liquid.surface'],
      clock: {
        'liquid.burst': { byOffset: false, byId: false, bySeam: false },
        'liquid.seam': { byOffset: false, byId: false, bySeam: false },
        'liquid.seam.mute': { byOffset: false, byId: false, bySeam: false },
        'liquid.surface': { byOffset: false, byId: false, bySeam: false },
      },
      free: ['liquid.mist', 'liquid.mistback'],
      prefix: 'liquid.',
    },
    {
      name: 'pierliquid',
      shot: 'pier',
      off: 'pierliquid',
      ids: ['pier.burst', 'pier.seam', 'pier.seam.mute', 'pier.surface'],
      clock: {
        'pier.burst': { byOffset: false, byId: false, bySeam: false },
        'pier.seam': { byOffset: false, byId: false, bySeam: false },
        'pier.seam.mute': { byOffset: false, byId: false, bySeam: false },
        'pier.surface': { byOffset: false, byId: false, bySeam: true },
      },
      free: ['pier.join', 'pier.wet'],
      prefix: 'pier.',
    },
    {
      name: 'reachliquid',
      shot: 'crag',
      off: 'reachliquid',
      ids: ['reach.burst', 'reach.seam', 'reach.seam.mute', 'reach.surface'],
      clock: {
        'reach.burst': { byOffset: false, byId: false, bySeam: false },
        'reach.seam': { byOffset: false, byId: false, bySeam: false },
        'reach.seam.mute': { byOffset: false, byId: false, bySeam: false },
        'reach.surface': { byOffset: false, byId: false, bySeam: true },
      },
      prefix: 'reach.',
    },
  ],
};
