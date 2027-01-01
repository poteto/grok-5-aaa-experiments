export const OWNERS = [
  { name: 'chisel', load: () => import('./chisel/index.js') },
  { name: 'wall', load: () => import('./wall/index.js') },
  { name: 'dress', load: () => import('./dress/index.js') },
  { name: 'talus', load: () => import('./talus/index.js') },
  { name: 'shelfrock', load: () => import('../ascent/index.js') },
  { name: 'crag-sculpt', load: () => import('./crag-sculpt/index.js') },
  { name: 'p4east', load: () => import('./p4east/index.js') },
  { name: 'p4gorge', load: () => import('./p4gorge/index.js') },
  { name: 'p4talus', load: () => import('./p4talus/index.js') },
  { name: 'p4grove', load: () => import('./p4grove/index.js') },
  { name: 'p4west', load: () => import('./p4west/index.js') },
];
