import * as W from '../../layout.js';
import * as F from '../../gen/plants-field.js';
import * as Shared from '../../gen/plants-shared.js';
import * as FP from '../../gen/arch-frame-plan.js';
import { STAGES } from '../../stage/index.js';
import { cameraAt, SHOTS } from '../../camera.js';
import * as HP from '../plan.js';
import { region } from './region.js';

export { SHOTS, cameraAt };

let NEW = !!HP.PLAN?.ready;
export const planOn = () => NEW;
export function usePlan(on = true) {
  NEW = !!on && !!HP.PLAN?.ready;
  EV = null;
  return NEW;
}
export function planFor(engine, o = {}) {
  const t = engine?.options?.tune || {};
  return o.plan ?? (!!HP.PLAN?.ready && t.heir !== 0 && t.h_garden !== 0 && !engine?.genOpts?.draft);
}
const pl = (k) => HP[k] ?? HP.PLAN?.[k];

export const sunDir = () => (NEW && (pl('SUN') || HP.PLAN.sun)) || W.SUN_DIR || [0.718, 0.559, -0.415];
export const waterY = (x, z) => {
  if (NEW) {
    if (z != null && z < -9.3 && pl('RAV')) return pl('RAV').water;
    return pl('WATER') ?? -0.32;
  }
  return W.L?.water ?? -0.22;
};

let loaded = null;
export const loadWorld = () =>
  (loaded ||= Promise.resolve()
    .then(() => Shared.load())
    .catch(() => {}));

export const v15Ground = (x, z) => {
  try {
    const h = F.surfH(x, z);
    if (Number.isFinite(h)) return h;
  } catch {}
  return W.groundH ? W.groundH(x, z) : 0;
};

export const oldGround = (x, z) => {
  if (NEW) {
    const h = pl('groundAt')(x, z);
    if (Number.isFinite(h)) return h;
  }
  return v15Ground(x, z);
};
export const plantable = (x, z, pad = 0.05) => {
  if (NEW) return !!pl('plantable')(x, z);
  try {
    return F.canPlant(x, z, pad);
  } catch {
    return W.plantable ? W.plantable(x, z, pad) : true;
  }
};
export const waterD = (x, z) => (NEW ? pl('waterD')(x, z) : W.poolSD ? W.poolSD(x, z) : 9);
export const inWater = (x, z) =>
  waterD(x, z) < -0.1 && !(NEW && HP.inCascade && HP.inCascade(HP.toU(x, z), HP.toV(x, z), 0.3));
export const indoors = (x, y, z, m = 0.05) => (W.inside ? W.inside(x, y, z, m) : true);
export const roofAt = (x, z) => (W.roofAt ? W.roofAt(x, z) : 20);
export const potted = (x, y, z) =>
  !NEW &&
  (W.POT_SOCKETS || []).some(
    (s) => Math.hypot(s.pos[0] - x, s.pos[2] - z) < (s.r || 0.15) + 0.2 && Math.abs(s.pos[1] - y) < 0.4,
  );

export function camera(shot, u = 0.5) {
  const s = typeof shot === 'number' ? null : SHOTS.find((q) => q.name === shot);
  if (!s && typeof shot !== 'number') throw new Error('plant: no shot ' + shot);
  const t = s ? s.t0 + (s.t1 - s.t0) * u : shot,
    c = cameraAt(t);
  return { eye: Array.from(c.position), at: Array.from(c.target), fov: c.fovY, t };
}
export function eyes(per = 3) {
  const o = [];
  for (const s of SHOTS)
    for (let i = 0; i < per; i++) {
      try {
        o.push(camera(s.name, per === 1 ? 0.5 : 0.1 + (0.8 * i) / (per - 1)));
      } catch {}
    }
  return o;
}

let EV = null;
export function events(r = 1.5) {
  if (EV && EV.r === r) return EV.out;
  const out = [],
    S = sunDir();
  for (const st of STAGES) {
    const s = (st.SITES || []).find((q) => q.center && !q.hidden);
    if (!s) continue;
    const c = s.show?.center || s.center,
      sh = st.SHOT || {},
      sight = [],
      sun = [];
    for (const e of [s.eye, sh.p0, sh.p1])
      if (e) sight.push(region({ capsule: [...e, ...c, 0.3, Math.max(0.4, (s.frameWidth || 1.3) * 0.45)] }));
    for (const q of st.SIGHTLINES || []) sight.push(region({ capsule: [...q.from, ...q.to, q.r + 0.1] }));
    for (const q of s.also || [])
      if (q.a && q.b) sight.push(region({ capsule: [...q.a, ...q.b, q.radius, q.radius1 ?? q.radius] }));
    const w = Math.max(0.8, (s.radius || 0.5) + 0.3);
    sun.push(region({ capsule: [...c, c[0] + S[0] * 14, c[1] + S[1] * 14, c[2] + S[2] * 14, w] }));
    out.push({ id: st.n || s.id, c: Array.from(c), r: Math.max(r, s.radius || 0), sight, sun });
  }
  if (!out.length)
    for (const [id, c] of [
      ['perch', [0.75, 0.93, 3.14]],
      ['drop', [-2.96, 0.26, -19.24]],
    ])
      out.push({ id, c, r, sight: [], sun: [] });
  EV = { r, out };
  return out;
}

export function roomAt(x, y, z, iron = true) {
  let d = 9;
  try {
    d = F.shellD(x, y, z, z < -9.25);
  } catch {
    d = roofAt(x, z) - 0.2 - y;
  }
  if (!iron || z < -9.25) return d;
  const R = FP.RING,
    FR = W.FRAME || FP.FRAME;
  if (R) {
    const dx = x - R.cx,
      dz = z - R.cz,
      l = Math.hypot(dx, dz) || 1e-3;
    const band = Math.max(
      l / Math.hypot(dx / (R.ai - 0.15), dz / (R.bi - 0.15)) - l,
      l - l / Math.hypot(dx / (R.a + 0.25), dz / (R.b + 0.25)),
    );
    d = Math.min(d, Math.max(band, R.y - R.g - 0.15 - y, y - R.y - 1.05));
  }
  for (const b of FR?.solid || [])
    d = Math.min(d, Math.max(b[0] - x, x - b[3], b[1] - y, y - b[4], b[2] - z, z - b[5]));
  for (const c of FR?.columns || []) {
    const q = Math.hypot(x - c[0], z - c[1]) - (c[2] || 0.1) - 0.1;
    if (q < d) d = q;
  }
  return d;
}
