export const MODULES = [
  { name: 'earlyGpu', load: () => import('./early.js'), after: 'sky' },
  { name: 'shadowCache', load: () => import('./shadowcache.js') },
];
