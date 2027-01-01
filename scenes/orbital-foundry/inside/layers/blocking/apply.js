//
import { reshoot } from './rig.js';

const on = (c) => {
  const p = c?.layers;
  if (p === false || p === 'off') return false;
  if (typeof p !== 'string' || p === 'on') return true;
  const n = p.split(/[+;| ]+/),
    only = n.filter((x) => !x.startsWith('-'));
  return !n.includes('-blocking') && (!only.length || only.includes('blocking'));
};

/*                                              */
export const early = (moves, id, view, Y, config) =>
  moves[id] && on(config) ? { ...reshoot(moves[id], view, Y), moved: id } : view;

export function apply(m, q, Y) {
  if (!m) return;
  const s = q.shot,
    v = s.camera.moved ? s : reshoot(m, s, Y);
  const { moved, ...camera } = v.camera;
  q.shot = { ...s, camera, sun: v.sun, planet: v.planet };
  if (m.exposure) q.shot.exposure = (s.exposure ?? 1) * m.exposure;
  if (m.exposureKeys) q.shot.exposureKeys = m.exposureKeys.map(([u, k]) => ({ u, v: (s.exposure ?? 1) * k }));
  if (m.strength) q.shot.sun = { ...q.shot.sun, strength: (q.shot.sun.strength ?? 1) * m.strength };
  if (m.look) q.shot.look = { ...s.look, ...m.look };
}
