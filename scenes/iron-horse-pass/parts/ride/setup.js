import { buildScene } from './scene.js';
export function sceneFor(ctx) {
  const L = ctx.layout,
    tr = ctx.train,
    rig = tr.rig,
    P = ctx.physics;
  const sp = L.SPANS?.[0] || { s0: -10, s1: 18 };
  let works = ctx.works;
  if (!works?.bents?.length) {
    const bents = [];
    for (let s = L.TRESTLE.sStart; s < sp.s0 - 1; s += 4.25) bents.push({ s, height: s === L.TRESTLE.sStart ? 0 : 12 });
    bents.push({ s: sp.s0, height: 16 }, { s: sp.s1, height: 0 });
    works = { bents, truss: { s0: sp.s0, s1: sp.s1, top: -0.9, bottom: -4.4, halfGauge: 2, panels: 8 }, members: [] };
  }
  const vehicles = (P?.desc?.train?.vehicles || tr.vehicles).map((v, i) => ({
    ...v,
    offset: tr.vehicles?.[i]?.offset,
  }));
  const front = (t) => (rig?.stationOf ? rig.stationOf(0, t) : tr.frontS(t));
  const sec = rig?.secondary;
  const side = sec
    ? (i, t) => {
        const k = Math.min(sec.n - 1, Math.max(0, Math.round((t - sec.t0) * sec.hz)));
        return sec.data[(k * sec.nv + Math.min(i, sec.nv - 1)) * (sec.data.length / (sec.n * sec.nv)) + 8];
      }
    : () => 0;
  const wind = Array.from(P?.wind?.mean || [1.2, 0, 2.8]);
  const air = P?.air ? (x, y, z, t) => P.air(x, y, z, t) : null;
  return buildScene({ L, works, vehicles, front, side, wind, air });
}
