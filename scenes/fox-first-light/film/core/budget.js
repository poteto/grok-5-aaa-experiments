export const SAVE_OPTS = {
  ao: { slices: 1, steps: 6, temporal: 0.92 },
  volumetric: { grid: [192, 108, 56] },
  lens: { taps: 16, ntaps: 10 },
  perf: { scale: 0.87 },
};
export const SAVE_TUNE = { 'post.mbThreshold': 10 };
export function saveOpts(o) {
  const out = { ...o };
  for (const k in SAVE_OPTS) out[k] = { ...SAVE_OPTS[k], ...(o[k] || {}) };
  return out;
}

export const TRIM = {};

Object.assign(TRIM, { 'coat.fleck': 0.85, 'coat.fleckK': 0.8 });

Object.assign(TRIM, { 'grit.body': 1.2, 'grit.clumps': 0.02 });
