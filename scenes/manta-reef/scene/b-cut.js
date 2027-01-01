import * as P from '../modules/physics/xtr-performed.js';
import * as FL from '../modules/wild-chase/wild-chase-flight.js';
import { groundAt } from '../modules/reef/monument/ground.js';
import { WORLD } from './b-world.js';

let C = null;
export function cutOf(ctx) {
  if (C) return C;
  const S = ctx.shared || {},
    tl = P.timelineOf(null);
  const count = FL.COUNT || 2;
  const bodies = (t) => {
    const B = P.bodies(t).slice();
    for (let k = B.length; k < count; k++) B.push(FL.liveBody(k, t));
    return B;
  };
  const events = (P.EVENTS || []).map((e) => ({
    ...e,
    pos: e.pos || FL.liveBody(e.body || 0, e.t).pos.map((v) => Math.round(v * 100) / 100),
  }));
  const floor = (x, z) => {
    const s = S.reef?.surfaceAt?.(x, z);
    return s && Number.isFinite(s.y) ? s.y : groundAt(x, z);
  };
  const rock = (x, y, z) => (S.monument ? S.monument.sdf(x, y, z) : 4);
  const sdf = (x, y, z) => Math.min(rock(x, y, z), S.reef?.sdf ? S.reef.sdf(x, y, z) : y - groundAt(x, z));
  const C0 = 0.5,
    X0 = -64,
    Z0 = -96,
    NX = 257,
    NZ = 321,
    H = new Float32Array(NX * NZ).fill(NaN);
  let seen = null;
  const raw = (x, z) => {
    const f = floor(x, z);
    if (!S.monument) return f;
    for (let y = WORLD.sea + 1; y > f;) {
      const d = rock(x, y, z);
      if (d < 0.1) return y;
      y -= Math.max(0.25, Math.min(3, d * 0.8));
    }
    return f;
  };
  const cell = (i, j) => {
    const k = j * NX + i;
    let v = H[k];
    if (v !== v) v = H[k] = raw(X0 + i * C0, Z0 + j * C0);
    return v;
  };
  const topAt = (x, z) => {
    if (seen !== (S.monument || S.reef || null)) {
      seen = S.monument || S.reef || null;
      H.fill(NaN);
    }
    const fx = Math.min(NX - 1.001, Math.max(0, (x - X0) / C0)),
      fz = Math.min(NZ - 1.001, Math.max(0, (z - Z0) / C0));
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      w = fz - j;
    return (
      (cell(i, j) * (1 - u) + cell(i + 1, j) * u) * (1 - w) + (cell(i, j + 1) * (1 - u) + cell(i + 1, j + 1) * u) * w
    );
  };
  const blocked = (a, b) => !!S.monument && S.monument.blocked(a[0], a[1], a[2], b[0], b[1], b[2]);
  const land = { sdf, rock, topAt, top: topAt, blocked, surfaceY: WORLD.sea, box: [-64, -96, 64, 64] };
  const ground = { top: topAt };
  C = {
    duration: tl.duration,
    timeline: tl,
    shots: tl.shots.map(({ id, start, end, index }) => ({ id, start, end, index })),
    camera: (t) => tl.camera(t),
    shotAt: (t) => tl.shotAt(t),
    bodies,
    count,
    get view() {
      return P.viewOf(null, ground);
    },
    events,
    eventsOf: (kind) => events.filter((e) => e.kind === kind),
    get sun() {
      return S.water?.sunDirWater || null;
    },
    land: null,
    canyon: land,
    current: WORLD.current,
    sea: WORLD.sea,
  };
  S.cut = C;
  return C;
}
