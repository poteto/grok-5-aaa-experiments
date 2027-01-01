import { specimen } from '../bot.js';
import { load } from './lib.js';
import { warmPalms } from '../../../../../fast/cpu/palm.js';
import { KNOBS, SHADE, WGSL } from './shade.js';

export default specimen({
  slot: 'palm',
  knobs: KNOBS,
  load: (tune) => {
    const D = load();
    if (tune?.botswap !== 0) warmPalms(D);
    return D;
  },
  skins: [
    {
      name: 'botPalm',
      modes: [60, 61, 62, 63, 64, 65],
      wgsl: WGSL,
      shade: SHADE,
      tex0: { file: 'palm-c.webp', alpha: 'palm-d.webp', srgb: false },
      tex1: { file: 'palm-n.webp', alpha: 'palm-w.webp' },
    },
  ],
  swapFile: () => import('./swap.js'),
});
