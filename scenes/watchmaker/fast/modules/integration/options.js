export const MODULE_OPTIONS = {
  optics: { dof: { taps: 28, maxCoc: 44 }, volume: { steps: 20, scale: 0.4 }, film: { contrast: 1.08 } },
  tools: {
    skip: ['smalltools', 'loupe', 'lamp'],
    tweezers: {
      deform: 'gpu',
      material: {
        baseColor: [0.58, 0.585, 0.6],
        alpha: [0.03, 0.075],
        brush: { grain: 0.8 },
        sideAlpha: [0.04, 0.08],
        wear: { amount: 0.7, alpha: 0.07, grime: 0.3, curvatureScale: 0 },
      },
    },
  },
};
export function mergeOptions(base, over = {}) {
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) {
    if (k === 'skip' && Array.isArray(v) && Array.isArray(base[k])) {
      out[k] = [...new Set([...base[k], ...v])];
      continue;
    }
    out[k] =
      v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object'
        ? mergeOptions(base[k], v)
        : v;
  }
  return out;
}
