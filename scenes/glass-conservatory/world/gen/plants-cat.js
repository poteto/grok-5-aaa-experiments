const T = {
  fig: ['fig', 'tree', 6, 9, 0.65, 0.8, 0.5, 0, 250000],
  ficus2: ['fig', 'tree', 4, 7, 0.45, 0.8, 0.45, 0, 70000],
  kentia: ['palm', 'palm', 1.0, 5.5, 0.5, 0.6, 0.45, 1, 14000],
  areca: ['palm', 'palm', 1.0, 4.5, 0.42, 0.75, 0.45, 1, 11000],
  fanpalm: ['palm', 'palm', 0.6, 3.5, 0.6, 0.65, 0.45, 1, 7000],
  treefern: ['treefern', 'fern', 1.0, 4.2, 0.7, 0.4, 0.85, 1, 30000],
  monstera: ['aroid', 'broad', 0.6, 2.4, 0.6, 0.6, 0.55, 1, 8000],
  alocasia: ['aroid', 'broad', 0.5, 2.0, 0.55, 0.6, 0.75, 2, 6000],
  colocasia: ['aroid', 'broad', 0.4, 1.5, 0.6, 0.6, 0.9, 2, 5000],
  philodendron: ['aroid', 'broad', 0.5, 1.6, 0.7, 0.5, 0.65, 2, 6000],
  banana: ['broad', 'broad', 1.4, 4.5, 0.5, 0.85, 0.65, 1, 12000],
  strelitzia: ['broad', 'broad', 1.2, 3.6, 0.4, 0.9, 0.4, 1, 7000],
  lyrata: ['broad', 'tree', 1.0, 3.2, 0.3, 0.8, 0.4, 1, 7000],
  fern: ['fern', 'fern', 0.25, 1.2, 0.9, 0.35, 0.75, 2, 2500],
  maiden: ['fern', 'fern', 0.2, 0.7, 0.9, 0.3, 0.9, 3, 2000],
  nest: ['fern', 'broad', 0.3, 0.9, 0.8, 0.4, 0.8, 2, 2000],
  calathea: ['under', 'broad', 0.3, 1.0, 0.6, 0.45, 0.65, 2, 2000],
  begonia: ['under', 'broad', 0.25, 1.0, 0.6, 0.5, 0.7, 2, 2000],
  shrub: ['under', 'tree', 0.7, 2.8, 0.4, 0.65, 0.45, 1, 5000],
  cover: ['cover', 'grass', 0.05, 0.3, 2.0, 0.4, 0.75, 3, 400],
  litter: ['cover', 'grass', 0.02, 0.1, 5, 0.4, 0.5, 4, 150],
  lantana: ['flower', 'tree', 0.5, 1.4, 0.55, 0.9, 0.4, 2, 6000],
  clivia: ['flower', 'grass', 0.4, 0.8, 0.6, 0.55, 0.5, 2, 3000],
  canna: ['flower', 'broad', 0.8, 1.8, 0.3, 0.9, 0.75, 2, 3500],
  impatiens: ['flower', 'broad', 0.25, 0.6, 0.8, 0.6, 0.8, 2, 2500],
  orchid: ['flower', 'broad', 0.3, 0.7, 0.5, 0.6, 0.7, 4, 3000],
  pothos: ['climb', 'vine', 1.5, 7, 0.1, 0.6, 0.6, 4, 12000],
  creeper: ['climb', 'vine', 1.5, 6, 0.4, 0.5, 0.6, 4, 20000],
  hanging: ['climb', 'vine', 0.6, 3.5, 0.1, 0.6, 0.6, 4, 3000],
  bromeliad: ['epi', 'grass', 0.25, 0.7, 0.7, 0.6, 0.6, 4, 2000],
  staghorn: ['epi', 'fern', 0.5, 1.3, 0.6, 0.5, 0.75, 4, 4000],
  airfern: ['epi', 'fern', 0.3, 0.8, 1.0, 0.45, 0.8, 4, 2000],
  lily: ['water', 'broad', 0.1, 0.3, 4, 0.8, 1, 4, 8000],
  marginal: ['water', 'grass', 0.3, 1.4, 0.35, 0.6, 1, 4, 1500],
};
export const SPECIES = {};
for (const [k, [group, kind, h0, h1, k_, I, moist, cls, cost]] of Object.entries(T))
  SPECIES[k] = { name: k, group, kind, h: [h0, h1], k: k_, niche: { I, moist }, cls, cost };
export const crownR = (name, h) => {
  const s = SPECIES[name];
  return s.cls <= 2 && s.kind !== 'palm' && s.kind !== 'fern'
    ? s.k * Math.pow(h / ((s.h[0] + s.h[1]) / 2), -0.2) * h
    : s.k * h * (s.kind === 'palm' || name === 'treefern' ? mixk(s, h) : 1);
};
function mixk(s, h) {
  return Math.min(1.6, Math.pow(h / ((s.h[0] + s.h[1]) / 2), -0.4));
}

export const costOf = (name, h, q = 0.5) => {
  const s = SPECIES[name],
    m = (s.h[0] + s.h[1]) / 2;
  return 1.3 * s.cost * Math.min(1.8, Math.max(0.4, h / m)) * (0.35 + 1.1 * q + (q > 0.85 ? 4 * (q - 0.85) : 0));
};
