import OWN from './owners.js';
import TRACK from './track.js';
import surge from '../teams/surge/index.js';
import tSurge from '../teams/surge/tune.js';
import geometry from '../teams/geometry/index.js';
import tGeometry from '../teams/geometry/tune.js';
import materials from '../teams/materials/index.js';
import tMaterials from '../teams/materials/tune.js';
import lighting from '../teams/lighting/index.js';
import tLighting from '../teams/lighting/tune.js';
import animation from '../teams/animation/index.js';
import tAnimation from '../teams/animation/tune.js';
import physics from '../teams/physics/index.js';
import tPhysics from '../teams/physics/tune.js';
import effects from '../teams/effects/index.js';
import tEffects from '../teams/effects/tune.js';
import camera from '../teams/camera/index.js';
import tCamera from '../teams/camera/tune.js';
import perf from '../teams/performance/index.js';
import tPerformance from '../teams/performance/tune.js';

export const OWNERS = OWN;
export const TEAMS = { geometry, materials, lighting, animation, physics, effects, camera, performance: perf };
const displaced = (OWN.tracks[TRACK.name] || []).filter((t) => !t.includes(':'));
for (const t of displaced) TEAMS[t] = {};
if (TRACK.name === 'surge') TEAMS.surge = surge;
const TUNE = {
  geometry: tGeometry,
  materials: tMaterials,
  lighting: tLighting,
  animation: tAnimation,
  physics: tPhysics,
  effects: tEffects,
  camera: tCamera,
  performance: tPerformance,
};
for (const t of displaced) TUNE[t] = {};
if (TRACK.name === 'surge') TUNE.surge = tSurge;

export function ownerOfModule(id) {
  if (OWN.modules[id]) return OWN.modules[id];
  const p = String(id).split('.')[0];
  return OWN.teams[p] ? p : 'engine';
}
export function ownerOfKnob(k) {
  if (k in (lighting.knobs || {}) || OWN.lightKnobs.includes(k)) return 'lighting';
  return k === 'sway' ? 'physics' : 'materials';
}
const ownsInTrack = (team, id) =>
  !!OWN.tracks[team]?.some((x) => x === ownerOfModule(id) || x === ownerOfModule(id) + ':' + id);
export const mayControl = (team, id) =>
  ownerOfModule(id) === team || ownsInTrack(team, id) || !!OWN.alsoTune[id]?.includes(team);

export function mergedTune() {
  const out = { look: {}, post: {}, station: {}, lens: {}, mods: {} },
    dropped = [];
  const guest = {};
  for (const [team, T] of Object.entries(TUNE)) {
    for (const g of ['look', 'post', 'lens'])
      for (const [k, v] of Object.entries(T[g] || {})) {
        if (
          team === 'lighting' ||
          OWN.tune[g] === team ||
          (team === 'performance' && g === 'post' && OWN.perfTune.includes(k))
        )
          out[g][k] = v;
        else dropped.push(`${team}:${g}.${k}`);
      }
    for (const [k, v] of Object.entries(T.station || {}))
      team === 'lighting' || ownerOfKnob(k) === team ? (out.station[k] = v) : dropped.push(`${team}:station.${k}`);
    for (const [id, o] of Object.entries(T.mods || {})) {
      if (
        team === 'lighting' ||
        ownerOfModule(id) === team ||
        team === 'performance' ||
        (team === 'surge' && mayControl(team, id))
      )
        out.mods[id] = { ...out.mods[id], ...o };
      else if (mayControl(team, id)) guest[id] = { ...guest[id], ...o };
      else dropped.push(`${team}:mods.${id}`);
    }
  }
  for (const id in guest) out.mods[id] = { ...guest[id], ...out.mods[id] };
  if (dropped.length) console.warn('[tune] outside team scope:', dropped.join(' '));
  return out;
}
