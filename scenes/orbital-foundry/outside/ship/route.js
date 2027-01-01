//
//
const R = 4.5,
  DEG = 180 / Math.PI / R;
const d2 = (a, b) => Math.hypot(b[0] - a[0], (b[1] - a[1]) / DEG);

//
export const HOLDS = [];

/*                                        */
export function routeOf(L) {
  const rail = (id) => L.rails?.find((r) => r.id === id),
    fw = rail('fwd'),
    af = rail('aft');
  const h = fw?.h ?? 0.12;
  const holds = HOLDS.map((q, i) => ({ run: 'hold', kind: 'hold', h, id: `hold-${i}`, ...q }));
  const routes = {};
  if (fw && af) {
    const fAft = fw.from[0] < fw.to[0] ? fw.from : fw.to,
      aFwd = af.from[0] > af.to[0] ? af.from : af.to;
    //
    routes.foot = ['sill', 'fwd', 'push', 'aft'];
    routes.bay = ['sill', 'fwd', 'push', 'aft'];
    routes.shortcut = { from: fAft, to: aFwd, gap: +d2(fAft, aFwd).toFixed(2) };
  }
  return { links: [], holds, routes };
}
