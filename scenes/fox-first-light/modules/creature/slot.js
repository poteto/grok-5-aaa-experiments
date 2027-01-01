export const MODULES = [
  { name: 'foxGen', load: async () => ({ create: (await import('./host.js')).prestart }), before: 'sky' },
  {
    name: 'foxCoat',
    load: async () => ({
      create: (ctx) => {
        ctx.world.fox?.hero?.prepareContact();
        ctx.world.fox?.hero?.claimSnow?.();
        return null;
      },
    }),
    after: 'physicsLate',
    authored: true,
  },
];

export const BODY = () => import('./lead-wrap.js');
export const COAT = null;
