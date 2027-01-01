import { Falls } from './render.js';
import { patchFoam } from './foam.js';
import { cutRim, fillRim, wetStone } from './stone.js';
import { NAVE_SPILLS, naveClumps } from '../flow.js';

const IMP = {
  scale: 1.15,
  cloudSize: 1.0,
  froth: 1.0,
  churn: 1.2,
  fingers: 1.3,
  drops: 1.2,
  height: 1.1,
  gain: 0.78,
  cloud: 1.0,
  wave: 1.0,
};

export default {
  materials(M, { K }) {
    if (M.stone) M.stone = wetStone(M.stone, K, false);
    if (M.rock) M.rock = wetStone(M.rock, K, true);
  },
  prepare(parts) {
    const p = parts.find((p) => p.name === 'ground-fountain');
    if (p?.geometry?.position) cutRim(p.geometry);
    const b = parts.find((p) => p.name === 'ground-bowl');
    if (b?.geometry?.position) fillRim(b.geometry);
    return parts;
  },
  pool(m, info, { K, engine }) {
    if (!info.streams?.[1]) return m;
    engine.wtrNaveStreams = info.streams;
    if (info.basin && info.name !== 'ground-bowl') return m;
    return patchFoam(m, K, info.basin);
  },
  build({ engine, K }) {
    const pour = engine.pour;
    if (!pour) return null;
    const r = engine.renderer;
    const F = (engine.wtrNaveFalls = new Falls(r, pour, K, engine.wtrNaveStreams?.[0]));
    const imp = engine.impact;
    if (imp) {
      const base = { ...imp.tune },
        at0 = imp.at.slice(),
        dir0 = imp.dir.slice(),
        s = NAVE_SPILLS[0];
      const prep = imp.prepare,
        arr = imp.arrival?.bind(imp);
      if (arr)
        imp.arrival = (t) =>
          F.k > 0.001
            ? Math.max(
                0.1,
                1 +
                  (arr(t) - 1) * 0.4 +
                  0.55 * F.knob(5) * (naveClumps(t - s.time - 0.02) + naveClumps(t - s.time - 0.06)) * 0.6,
              )
            : arr(t);
      imp.prepare = (enc) => {
        const on = F.k > 0.001,
          g = F.knob(5);
        for (const n in IMP) imp.tune[n] = on ? base[n] * (1 + (IMP[n] - 1) * g) : base[n];
        imp.at = on ? s.coreAt.slice() : at0;
        imp.dir = on ? s.out.slice() : dir0;
        if (engine.wtrSim?.splash) engine.wtrSim.splash.at = imp.at;
        prep(enc);
      };
    }
    return { dispose: () => F.dispose() };
  },
};
