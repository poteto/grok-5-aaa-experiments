import { clamp, smoothstep, mix } from '../../lib/math.js';
import { WIND, nearCoast } from './coast.js';
import { wrap } from './impacts.js';
import { OPTICS, shotOf, legacyWindow, LEGACY_SEA } from '../../optics.js';
export { shotOf };
export const onScreen = (t) => shotOf(t) >= 0;
import { SCENE } from '../../sceneDesc.js';

export const SHOT_END = 15;
const pose = (c) => ({ position: c.slice(0, 3), target: c.slice(3, 6), fovY: c[6] });
const first = LEGACY_SEA.legacyObservers?.[0];
const idle = first ? pose(first.cams[0]) : null;

export function shotCam(t) {
  const h = legacyWindow(t);
  return h ? pose(h.w.cams[Math.min(h.w.cams.length - 1, Math.floor(h.d / (h.w.step || 0.5)))]) : idle;
}

export function visibility(H, s, y, t) {
  const cam = shotCam(t);
  if (!cam) return 0;
  const c = cam.position,
    tx = s.x + s.nx * 4,
    tz = s.z + s.nz * 4;
  const dx = c[0] - tx,
    dz = c[2] - tz,
    D = Math.hypot(dx, dz) || 1;
  const fx = cam.target[0] - c[0],
    fz = cam.target[2] - c[2],
    F = Math.hypot(fx, fz) || 1;
  const cosv = -(dx * fx + dz * fz) / (D * F),
    lim = Math.cos(Math.atan(Math.tan(cam.fovY / 2) * 1.7));
  const inFrame = smoothstep(lim - 0.02, lim + 0.08, cosv) * (1 - smoothstep(400, 520, D));
  if (inFrame <= 0) return 0;
  let clear = 0;
  for (const dy of [-8, 2]) {
    let ok = 1;
    for (let i = 1; i < 30; i++) {
      const f = (i / 30) ** 1.5;
      if (H(mix(tx, c[0], f), mix(tz, c[2], f)) > mix(y + dy, c[1], f)) {
        ok = 0;
        break;
      }
    }
    clear += ok / 2;
  }
  const facing = (dx * s.nx + dz * s.nz) / D;
  return inFrame * clear * mix(0.55, 1, smoothstep(-0.5, 0.5, facing));
}

export function stagedSwell(world, fallback) {
  if (!world?.height) return fallback;
  if (OPTICS.strikes)
    return OPTICS.strikes
      .map((q, i) => [q, i])
      .sort((a, b) => OPTICS.impactOrder[a[1]] - OPTICS.impactOrder[b[1]])
      .flatMap(([[x, z, t]]) => [
        [x, z, t, 6.5],
        [x, z, wrap(t - 3.6), -3],
      ]);
  const { H, shore } = nearCoast(world);
  const times = OPTICS.crests.map(wrap),
    picked = [],
    out = [];
  const merit = (s, t) =>
    cueFavour(s, t) *
    s.expo *
    s.steep *
    smoothstep(8, 30, s.top) *
    mix(0.5, 1, s.mass) *
    (1 - 0.3 * s.cav) *
    mix(0.7, 1, smoothstep(-0.3, 0.6, s.face)) *
    (1 - 0.7 * coversTower(s, 20, t + 1.5)) *
    visibility(H, s, 13, t + 1.5) ** 2 *
    openSite(H, s, t + 1.5);
  for (const t of [times[1], times[0], ...times.slice(2)]) {
    let best = null,
      bs = 0.08;
    for (const s of shore.list) {
      if (s.top < 12 || picked.some((p) => Math.abs(p.t - t) < 8 && Math.hypot(p.s.x - s.x, p.s.z - s.z) < 25))
        continue;
      const v = merit(s, t);
      if (v > bs) {
        bs = v;
        best = s;
      }
    }
    if (!best) continue;
    picked.push({ s: best, t });
    const x = best.x + best.nx * 10,
      z = best.z + best.nz * 10,
      h = 6.5;
    out.push([x, z, t, h], [x, z, wrap(t - 3.6), -3]);
  }
  return out.length ? out : fallback;
}

export function coversTower(s, h, t) {
  const cam = shotCam(t),
    T = SCENE.lighthouse.base;
  if (!cam) return 0;
  const c = cam.position,
    dx = T[0] - c[0],
    dz = T[2] - c[2],
    D = Math.hypot(dx, dz) || 1;
  let hit = 0;
  for (const drift of [0, 8, 16]) {
    const px = s.x + s.nx * 4 + WIND[0] * drift - c[0],
      pz = s.z + s.nz * 4 + WIND[1] * drift - c[2];
    const along = (px * dx + pz * dz) / D;
    if (along <= 0 || along > D + 5) continue;
    const k = D / along,
      side = (Math.abs(px * dz - pz * dx) / D) * k;
    const top = c[1] + (h + 4 - c[1]) * k;
    hit = Math.max(hit, (1 - smoothstep(7, 17, side)) * smoothstep(T[1] - 9, T[1] + 3, top));
  }
  return hit;
}

export function cueFavour(s, t) {
  const i = shotOf(t + 1.5);
  if (i < 0) return 1;
  const dt = Math.abs(wrap(t - OPTICS.crests[i] + 12) - 12),
    cam = shotCam(t + 1.5),
    T = SCENE.lighthouse.base;
  const fx = cam.target[0] - cam.position[0],
    fz = cam.target[2] - cam.position[2],
    F = Math.hypot(fx, fz) || 1;
  const side = ((-(s.x - T[0]) * fz + (s.z - T[2]) * fx) / F) * (OPTICS.crestSide[i] ?? 0);
  let k = Math.exp(-dt / 1.2) + 0.15;
  if (OPTICS.crestSide[i]) k *= mix(0.1, 1.5, smoothstep(-5, 18, side));
  return k;
}

export function farFavour(e, H) {
  const cam = shotCam(e.t + 1.5);
  if (!cam) return 1;
  const c = cam.position,
    dx = c[0] - e.st.x,
    dz = c[2] - e.st.z,
    D = Math.hypot(dx, dz) || 1;
  const fx = cam.target[0] - c[0],
    fz = cam.target[2] - c[2],
    F = Math.hypot(fx, fz) || 1;
  const inFrame = smoothstep(0.7, 0.88, -(dx * fx + dz * fz) / (D * F));
  for (let i = 2; i < 40 && H; i++) {
    const f = (i / 40) ** 1.3;
    if (
      H(mix(e.st.x + e.st.nx * 10, c[0], f), mix(e.st.z + e.st.nz * 10, c[2], f)) > mix(4 + (f < 0.1 ? 4 : 0), c[1], f)
    )
      return inFrame > 0.1 ? 0 : 0.5;
  }
  return (
    1 +
    inFrame * mix(0.3, 1, smoothstep(-0.4, 0.5, (dx * e.st.nx + dz * e.st.nz) / D)) * (onScreen(e.t + 1.5) ? 1.2 : 0.5)
  );
}

export function enclosure(H, s, t = 6) {
  const cam = shotCam(t);
  if (!cam) return 0;
  const L = Math.hypot(s.x - cam.position[0], s.z - cam.position[2]) || 1,
    fx = (s.x - cam.position[0]) / L,
    fz = (s.z - cam.position[2]) / L;
  const wall = (al, y) => {
    for (let d = -40; d <= 30; d += 1.5) if (H(s.x - fz * al + fx * d, s.z + fx * al + fz * d) > y) return d;
    return 30;
  };
  let r = 0;
  for (const y of [8, 16]) {
    const c = wall(0, y);
    const side = (g) => Math.min(wall(g * 10, y), wall(g * 16, y), wall(g * 24, y));
    r = Math.max(r, c - Math.max(side(-1), side(1)));
  }
  return r;
}

export function openSite(H, s, t) {
  if (clearFoot(H, s, t) < 0.6) return 0;
  return Math.min(1, 0.5 + 0.5 * clearFoot(H, s, t)) * (1 - smoothstep(3, 7, enclosure(H, s, t)));
}

export function clearFoot(H, s, t) {
  const cam = shotCam(t);
  if (!cam) return 1;
  const c = cam.position;
  let ok = 0;
  for (const side of [-8, 0, 8]) {
    const tx = s.x + s.nx * 6 - s.nz * side,
      tz = s.z + s.nz * 6 + s.nx * side;
    const D = Math.hypot(c[0] - tx, c[2] - tz);
    let free = 1;
    for (let d = 5; d < Math.min(D, 160); d += 2.5) {
      const f = d / D;
      if (H(mix(tx, c[0], f), mix(tz, c[2], f)) > mix(5, c[1], f)) {
        free = 0;
        break;
      }
    }
    ok += free / 3;
  }
  const dx = c[0] - s.x,
    dz = c[2] - s.z,
    facing = (dx * s.nx + dz * s.nz) / (Math.hypot(dx, dz) || 1);
  return ok * smoothstep(-0.05, 0.4, facing);
}
