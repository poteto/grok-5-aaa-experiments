import { cullSmall } from './cull.js';
import { Geo, xfT, xfS, xfMul, xfRZ } from './geo.js';
import { LOCO } from './locoSpec.js';
import { buildLocoBody, leadTruckFrame } from './locoBody.js';
import { trailTruckFrame, trailWheelset } from './mikado.js';
import * as M from './locoMotion.js';
import { RAIL_C } from './parts.js';
import { DecalSink } from './decalsGeo.js';
import { decalUV } from './decals.js';
import { domeDecal } from './locoHero.js';
import { LB, SB, gear } from './locoRig.js';
export function buildLoco(lod, atlas, extras) {
  const { g: G } = gear(),
    L = LOCO;
  const g = new Geo(lod),
    dg = new Geo(lod);
  g.extras = extras;
  if (lod)
    cullSmall(
      g,
      lod === 1
        ? { size: 0.09, thin: 0.022, thinMoving: 0.012, inside: 0.3 }
        : { size: 0.3, thin: 0.06, thinMoving: 0.035, inside: 0.6 },
    );
  g.setBone(LB.body);
  buildLocoBody(g, G);
  const E0 = G.E(0);
  for (let i = 0; i < 4; i++) {
    g.setBone(LB.drivers[i]);
    M.driverWheelset(g, i);
    if (i === 2)
      for (const side of [1, -1]) {
        g.push(side > 0 ? xfT(0, 0, RAIL_C) : xfMul(xfT(0, 0, -RAIL_C), xfMul(xfS(1, 1, -1), xfRZ(Math.PI / 2))));
        M.buildReturnCrank(g, E0, 0, L.zEcc);
        g.pop();
      }
  }
  g.setBone(LB.leadTruck);
  leadTruckFrame(g);
  g.setBone(LB.leadWheel);
  M.leadWheelset(g);
  g.setBone(LB.trailTruck);
  trailTruckFrame(g);
  g.setBone(LB.trailWheel);
  trailWheelset(g);
  for (const s of [0, 1]) {
    const b = LB.side(s),
      zs = s === 0 ? 1 : -1;
    const on = (k, z, fn, extra = 0) => {
      g.setBone(b + k);
      g.push(xfT(extra, 0, zs * z));
      fn();
      g.pop();
    };
    for (let k = 0; k < 3; k++)
      on(SB.cpl[k], L.zCpl, () =>
        M.couplingRod(g, L.pitch, {
          R0: k === 2 ? 0.175 : 0.155,
          R1: k === 1 ? 0.175 : 0.155,
          ri0: k === 2 ? 0.095 : 0.078,
          ri1: k === 1 ? 0.095 : 0.078,
          knuckle: k !== 2 ? 0.4 : 0,
        }),
      );
    on(SB.main, L.zMain, () => M.mainRod(g, G.L));
    on(SB.xhead, L.zMain, () => {
      if (zs < 0) g.push(xfS(1, 1, -1));
      M.crosshead(g, L.main - L.cyl - L.cylLen / 2 - G.xb + 0.22, [G.dropX, G.dropZ], { kz: L.zLink - L.zMain });
      if (zs < 0) g.pop();
    });
    const ln = (k, z, len, r0, r1, w, h, taper = 1) =>
      on(k, z, () => M.link(g, len, r0 * 1.25, r1 * 1.25, w, h * 1.3, { waist: true, taper }));
    ln(SB.ecc, L.zEcc, G.Lecc, 0.062, 0.06, 0.019, 0.046, 0.8);
    on(SB.link, L.zLink, () => {
      if (zs < 0) g.push(xfS(1, 1, -1));
      M.expansionLink(g, G);
      if (zs < 0) g.pop();
    });
    on(SB.die, L.zLink, () => M.dieBlock(g));
    ln(SB.radius, L.zLink, G.Lr, 0.048, 0.05, 0.016, 0.04);
    on(SB.lever, L.zLink + 0.035, () => M.combinationLever(g, G.a, G.b));
    ln(SB.union, L.zLink + 0.05, G.Lu, 0.046, 0.046, 0.014, 0.034);
    on(SB.valve, L.zLink, () => M.valveStem(g, L.main - G.vmid - (L.cyl + L.cylLen / 2) + 0.1));
    ln(SB.lift, L.zLink - 0.04, G.Llift, 0.044, 0.044, 0.014, 0.032);
    ln(SB.arm, L.zLink - 0.04, G.Larm, 0.065, 0.046, 0.02, 0.042, 0.8);
  }
  if (atlas) {
    const d = new DecalSink(dg, atlas);
    for (const s of [1, -1]) d.side(s, -(L.cabFront + 0.8), 2.22, 0.84, 0.42, 1.526, 'cabNum', [0.95, 0.8, 0.5]);
    domeDecal(dg, decalUV(atlas, 'cabNum'), [1.0, 0.8, 0.4]);
    for (const s of [1, -1])
      d.side(s, -(L.sbFront + 0.75), 2.98, 0.34, 0.17, L.smokeboxR + 0.004, 'builder', [0.7, 0.58, 0.35]);
  }
  return { geo: g, decals: dg };
}
