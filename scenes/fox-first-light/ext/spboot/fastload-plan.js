export const PLAN = {
  v: 1,
  res: [1920, 1080],
  seed: 1,
  src: '64b03fce093084c8',
  spstill: {
    sharp: {
      'hunt:herowood': 1.08,
      'hunt:cover': 2,
      'hunt:land': 1.46,
      'catch:herowood': 1,
      'catch:trees': 0,
      'catch:cover': 0,
      'catch:land': 0,
      'listen:herowood': 1,
      'listen:trees': 0,
      'listen:cover': 0,
      'listen:land': 0,
      'stalk:trees': 1,
      'stalk:cover': 0,
      'stalk:land': 0,
      'exit:trees': 0,
      'exit:land': 1.46,
      'establish:land': 1.58,
    },
    dropMods: { hunt: ['trees'] },
    per: {
      'hunt 8.82-11.00': {
        keep: ['herowood', 'cover', 'land'],
        sharp: { herowood: 1.08, cover: 2, land: 1.46 },
        noLite: ['trees'],
      },
      'catch 11.00-13.83': {
        keep: ['herowood', 'trees', 'cover', 'land'],
        sharp: { herowood: 1, trees: 0, cover: 0, land: 0 },
      },
      'listen 6.42-8.82': {
        keep: ['herowood', 'trees', 'cover', 'land'],
        sharp: { herowood: 1, trees: 0, cover: 0, land: 0 },
      },
      'stalk 2.77-6.41': { keep: ['trees', 'cover', 'land'], sharp: { trees: 1, cover: 0, land: 0 } },
      'exit 13.83-16.90': { keep: ['trees', 'land'], sharp: { trees: 0, land: 1.46 } },
      'establish 0.00-2.77': { keep: ['land'], sharp: { land: 1.58 } },
    },
  },
  spcrust: {
    frame: { stalk: 15.6, listen: 15.4, hunt: 16, catch: 15.8 },
    cost: { hunt: 3.05, catch: 3.86, stalk: 2.95 },
    keepShots: ['hunt', 'catch', 'stalk', 'listen'],
    crisp: { hunt: 0.49, catch: 0.55, stalk: 0.55, listen: 0.46 },
    gain: { hunt: 1.43, catch: 2.09, stalk: 2.06, listen: 2.14 },
    learned: '1e4992657a2ba369',
  },
  spcards: {
    keepShots: ['hunt', 'exit', 'establish', 'stalk', 'catch', 'listen'],
    sharp: { hunt: 1.45, exit: 1.41, establish: 1.35, stalk: 0, catch: 0, listen: 0 },
    mods: { hunt: 'trees', exit: 'trees', establish: 'trees', stalk: 'trees', catch: 'trees', listen: 'trees' },
  },
  trust: { share: true, boot: true, kernel: true },
};

export function isFastloadOn(ctx, part) {
  if (ctx?.options?.fastload === false) return false;
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('fastload') === '0') return false;
  if (part && PLAN.trust && PLAN.trust[part] === false) return false;
  return true;
}
export function planMatches(ctx, w, h) {
  return isFastloadOn(ctx) && w >= 640 && Math.abs(w / h - 16 / 9) < 0.06 && (ctx?.options?.seed ?? 1) === PLAN.seed;
}
