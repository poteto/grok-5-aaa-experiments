//
const GROUPS = [
  [7, ['bodies', 'vehicles', 'contacts']],
  [8, ['deck']],
  [16, ['plants']],
  [32, ['particles']],
  [64, ['steam']],
  [128, ['cloth']],
];

export function lazyTables(core, raw) {
  const n = GROUPS.length,
    want = new Float64Array(n).fill(0),
    have = new Float64Array(n).fill(NaN),
    out = {},
    view = {};
  const fill = (g) => {
    if (have[g] !== want[g]) {
      raw(want[g], GROUPS[g][0]);
      have[g] = want[g];
    }
  };
  for (const k in core.out) view[k] = core.out[k];
  GROUPS.forEach(([, names], g) => {
    for (const k of names)
      Object.defineProperty(out, k, {
        enumerable: true,
        get() {
          fill(g);
          return view[k];
        },
      });
  });
  const C = core.count,
    count = {};
  Object.defineProperty(count, 'particles', {
    enumerable: true,
    get() {
      fill(3);
      return C.particles;
    },
  });
  Object.defineProperty(count, 'steam', {
    enumerable: true,
    get() {
      fill(4);
      return C.steam;
    },
  });
  core.out = out;
  core.count = count;
  return (t, mask = 255) => {
    for (let g = 0; g < n; g++) if (mask & GROUPS[g][0]) want[g] = t;
    return out;
  };
}
