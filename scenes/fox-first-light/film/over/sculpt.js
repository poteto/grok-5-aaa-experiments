export function apply(L) {
  L.merge(L.trees, { valley: { v: 1, farSize: 1.15, dense: 1.2 }, params: { valeSun: 1.1, valeAmb: 0.5 } });
  L.merge(L.meta, { land: { pkFine: 0.8, pkRibFine: 0.5, pkRelief: 1.3 } });
  L.merge(L.light, { k: { rlValePale: 0.4, alpMass: 0.9, rlHaze: 0.8 } });
}
