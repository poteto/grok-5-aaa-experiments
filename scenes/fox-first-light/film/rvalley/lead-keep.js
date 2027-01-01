export const VKEEP = { on: false, old: false, swap: null, delta: () => 0 };
export function hold(list) {
  VKEEP.list = list.filter(Boolean).map((a) => [a, a.slice()]);
}
export function seal(delta) {
  const L = VKEEP.list.filter(([a, b]) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return true;
    return false;
  });
  VKEEP.list = L;
  VKEEP.on = true;
  VKEEP.delta = delta;
  VKEEP.swap = (old) => {
    if (old === VKEEP.old) return;
    for (const e of L) {
      const t = e[0].slice();
      e[0].set(e[1]);
      e[1] = t;
    }
    VKEEP.old = old;
  };
}
export const vkeepOld = (on) => {
  if (VKEEP.on) VKEEP.swap(on);
};
