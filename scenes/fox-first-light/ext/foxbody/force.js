const at = (p) => new URL('../../modules/force/' + p, import.meta.url).href;
const NONE = { PARTS: [], afold: async (k, v) => v };
let H = null,
  P = null;

export function skipForce(skip) {
  if (skip && !H && !P) H = NONE;
}

function real() {
  return (P ||= import(at('hooks.js')).then((m) => (H = m)));
}
export const ready = async () => (H || (await real())).PARTS;
export const afold = async (k, v, ...a) => (H || (await real())).afold(k, v, ...a);
export const skipped = () => H === NONE;
if (typeof document !== 'undefined') real().catch(() => {});
