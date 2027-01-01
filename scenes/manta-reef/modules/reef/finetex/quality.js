export const RANGE = {
  reach: [0.55, 0.55, 1.6],
  bias: [1.0, 0.5, 0.0],
  blocks: [0.5, 1, 3],
  steps: [0, 0, 4],
  far: [12, 400, 400],
  rich: [3, 3, 30],
  form: [0, 0, 1],
  taps: [0, 0, 3],
};

export const mapQ = (q, [a, b, c]) => (q < 0 ? b + (a - b) * -q : b + (c - b) * q);
const ease = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function qualityAt(q) {
  const o = {};
  for (const k in RANGE) o[k] = mapQ(q, RANGE[k]);
  const [, r0, r1] = RANGE.rich;
  o.rich = r0 * (r1 / r0) ** Math.max(q, 0);
  o.form = ease(0, 0.6, q);
  const up = Math.max(q, 0),
    soft = up * up * (2 - up);
  o.reach = RANGE.reach[1] + (RANGE.reach[2] - RANGE.reach[1]) * soft;
  o.wide = 0.6 * (1 - soft);
  o.fine = 1;
  o.mid = 1;
  if (q < 0) {
    o.fine = 1 - ease(0, 0.7, -q);
    o.far = 100 * (RANGE.far[0] / 100) ** (1 - (1 + q) ** 1.6);
    o.mid = 1 - 0.3 * ease(0.5, 1, -q);
  }
  return o;
}

export const COST = {
  '1-turn': [
    [-1, -0.2],
    [0, 0],
    [0.5, 0.4],
    [1, 0.76],
  ],
  '2-descend': [
    [-1, -0.34],
    [0, 0],
    [0.5, 0.6],
    [1, 1.14],
  ],
  '3-turn': [
    [-1, -0.61],
    [0, 0],
    [0.5, 0.78],
    [1, 1.46],
  ],
  '4-turn': [
    [-1, -0.19],
    [0, 0],
    [0.5, 0.31],
    [1, 0.55],
  ],
  default: [
    [-1, -0.33],
    [0, 0],
    [0.5, 0.53],
    [1, 0.99],
  ],
};

export const COST_ABS = {
  '1-turn': [
    [-1, 0.45],
    [0, 0.65],
    [0.5, 1.05],
    [1, 1.41],
  ],
  '2-descend': [
    [-1, 0.44],
    [0, 0.78],
    [0.5, 1.38],
    [1, 1.92],
  ],
  '3-turn': [
    [-1, 0.51],
    [0, 1.12],
    [0.5, 1.9],
    [1, 2.58],
  ],
  '4-turn': [
    [-1, 0.34],
    [0, 0.53],
    [0.5, 0.84],
    [1, 1.08],
  ],
  default: [
    [-1, 0.44],
    [0, 0.77],
    [0.5, 1.3],
    [1, 1.76],
  ],
};

for (const T of [COST, COST_ABS]) for (const k of Object.keys(T)) if (k !== 'default') T[k.split('-')[0]] = T[k];

const FAMILIES = ['finetex', 'skinDetail'];
export const textureConsumers = () => FAMILIES.map((k) => globalThis[k]?.consumer).filter(Boolean);
export function registerTextures(budget) {
  return textureConsumers().map((c) => budget.add(c));
}
