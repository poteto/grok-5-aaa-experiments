import { pourPlace, pourAdopt, pourDescribe } from './flow.js';
import { pourCutRim, pourFillRim, pourWetStone } from './stone.js';
import { pourPool } from './pool.js';
import { PourSim, pourLoad } from './render.js';

export const pourOn = (t) =>
  +(t.poursim ?? 1) !== 0 && +(t.j8_pour ?? 1) !== 0 && +(t.nave_pour ?? 1) !== 0 && t.pour !== 0;

export default {
  env({ engine, device }) {
    const P = (engine.pourPlace = pourPlace());
    pourAdopt(P);
    const s = P.spills[0];
    engine.hrAirFalls = [
      ...(engine.hrAirFalls || []),
      { at: s.to, drop: s.from[1] - s.to[1], strength: 1, dir: s.out },
    ];
    engine.pourLoading = pourLoad(device, engine.options?.tune || {});
    engine.pourLoading.catch(() => {});
  },
  materials(M, ctx) {
    if (M.stone) M.stone = pourWetStone(M.stone, ctx.K, false);
    if (M.rock) M.rock = pourWetStone(M.rock, ctx.K, true);
  },
  prepare(parts) {
    const p = parts.find((p) => p.name === 'ground-fountain');
    if (p?.geometry?.position) pourCutRim(p.geometry);
    const b = parts.find((p) => p.name === 'ground-bowl');
    if (b?.geometry?.position) pourFillRim(b.geometry);
    return parts;
  },
  pool(m, info, { K, engine }) {
    return info.streams?.[1] ? pourPool(m, info, K, engine.pourPlace) : m;
  },
  build({ engine, K }) {
    if (!engine.pour) return null;
    const S = (engine.pourSim = new PourSim(engine, K, engine.pourPlace, engine.pourLoading));
    engine.wtrNaveFalls = pourDescribe(engine.pourPlace, S);
    return { dispose: () => S.dispose() };
  },
};
