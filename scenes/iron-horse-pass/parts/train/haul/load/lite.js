//
//
//
//
//
//
//
//
export const LITE = 0;

//
//
//
export const LITE_D = {
  1: [null, null, [20, 115], [20, 115]],
  2: [
    [10, 200],
    [16, 150],
    [20, 115],
    [20, 138],
  ],
};
LITE_D[3] = LITE_D[2];
//
export const LITE_SPAN = [[22.3, 24.7]];

let table = null,
  full = null,
  lite = null,
  now = 0;
export const liteStats = { level: 0, d: null };

/*                                                                    */
export function haulLiteTable(L) {
  table = L;
  full = lite = null;
}

const put = (on) => {
  const D = on ? lite : full;
  for (let i = 0; i < 4; i++) table[i] = D[i];
  liteStats.d = table.slice(0, 4);
};
const inSpan = (t) => LITE_SPAN.some(([a, b]) => t >= a - 1e-4 && t < b - 1e-4);

export function setLite(v) {
  if (!table) return;
  const k = Math.max(0, Math.min(3, Math.round(+v) || 0)),
    D = LITE_D[k];
  liteStats.level = k;
  if (D) {
    full ||= table.slice(0, 4);
    lite = full.map((f, i) => (D[i] ? f.map((x, j) => Math.min(x, D[i][j])) : f));
    put(k < 3 || inSpan(now));
  } else if (full) {
    put(false);
    full = lite = null;
  }
  liteStats.d = table.slice(0, 4);
}

/*                                       */
export function liteClock(rig) {
  if (!rig?.update || rig.haulLite) return;
  const upd = rig.update;
  rig.haulLite = true;
  rig.update = (t, fr) => {
    now = t;
    if (liteStats.level === 3 && lite) {
      const on = inSpan(t);
      if ((table[0] === lite[0]) !== on) put(on);
    }
    return upd.call(rig, t, fr);
  };
}

export function applyLite(ctx) {
  if (ctx?.quality === 'ref') return setLite(0);
  if (ctx?.watch) ctx.watch('haullite', LITE, setLite, { min: 0, max: 3, step: 1 });
  else setLite(ctx?.param ? ctx.param('haullite', LITE) : LITE);
}
