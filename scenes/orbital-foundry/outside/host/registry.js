//
//
export const SLOTS = {
  astro: () => import('../astro/index.js'),
  gear: () => import('../gear/index.js'),
  hands: () => import('../hands/index.js'),
  look: () => import('../look/index.js'),
  ship: () => import('../ship/index.js'),
  skin: () => import('../skin/index.js'),
  soft: () => import('../soft/index.js'),
  steel: () => import('../steel/index.js'),
};
//
export const KITS = {
  cachefolds: () => import('../kits/cachefolds/index.js'),
  'lod-suit': () => import('../kits/lod-suit/index.js'),
  'lod-hard': () => import('../kits/lod-hard/index.js'),
  'lod-bag': () => import('../kits/lod-bag/index.js'),
};
//
export const HOOKS = {
  close: () => import('../astro/shots/close/index.js'),
  lock: () => import('../astro/shots/lock/index.js'),
};
//
export const SETTINGS = {
  energy: 1,
  from: {
    ship: 'ship/drop-14',
    look: 'light/drop-3',
    hands: 'hands/drop-10',
    gear: 'gear/drop-8',
    astro: 'astro-b/drop-10',
    soft: 'lock/drop-11',
    skin: 'surface/drop-4',
    crew2: 'astro-a/perf-14',
    speed: 'speed/drop-5',
    'shots/close': 'close/drop-9',
    close: 'close/drop-9',
    fabric: 'fabric/drop-4',
    'shots/lock': 'lock/drop-11',
    lock: 'lock/drop-11',
    lod: 'lod/v5',
    'kit:lod-hard': 'lod-hard/drop-6',
    'lod-hard': 'lod-hard/drop-6',
    'kit:lod-suit': 'lod-suit/drop-5',
    'lod-suit': 'lod-suit/drop-5',
    'body.js': 'astro-b/drop-13',
    'field.js': 'astro-b/drop-13',
    'gloves.js': 'astro-b/drop-13',
    'holdlayer.js': 'astro-b/drop-13',
    'astro-b': 'astro-b/drop-13',
    handles: 'handles/drop-1',
    'kit:lod-bag': 'bag/drop-2',
    bag: 'bag/drop-3',
  },
};
