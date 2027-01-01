import { job, canWork } from './job.js';
import { stamp } from '../../engine/perf/clusters.js';
import { splats } from '../../engine/spd/load/habitat.js';

const reads = (p) => {
  const leaf = p.mat === 'leaf' || p.mat === 'blade',
    ni = p.instances ? p.instances.length / 16 : 1;
  return {
    geometry: {
      position: p.geometry.position,
      index: p.geometry.index,
      extra: leaf && !(ni > 40) && !p.rig ? p.geometry.extra : undefined,
    },
    instances: p.instances,
    mat: p.mat,
    rig: !!p.rig,
  };
};

const extraOf = (E) => {
  if (!E || E.length % 4) return E;
  const n = E.length / 4,
    o = new Float32Array(n);
  for (let i = 0; i < n; i++) o[i] = E[i * 4];
  return o;
};
const typed = (a) => a == null || a instanceof Float32Array || a instanceof Uint32Array;
const print = (a) => (a == null ? -1 : stamp(a) * 65536 + (a.length & 0xffff));
export function printOf(L) {
  const out = new Float64Array(L.length * 6);
  L.forEach((p, i) => {
    if (!p) return;
    const o = i * 6,
      g = p.geometry;
    out[o] =
      1 +
      (p.mat === 'leaf' ? 1 : p.mat === 'blade' ? 2 : 0) +
      (p.rig ? 4 : 0) +
      (p.instances ? 8 : 0) +
      (g.extraStep === 1 ? 16 : 0);
    out[o + 1] = print(g.position);
    out[o + 2] = print(g.index);
    out[o + 3] = print(g.extra);
    out[o + 4] = print(p.instances);
    out[o + 5] = g.index.length;
  });
  return out;
}
const inputOf = (parts) => {
  const L = [];
  for (const p of parts) {
    if (!splats(p)) {
      L.push(null);
      continue;
    }
    const q = reads(p),
      g = q.geometry;
    if (
      !typed(g.position) ||
      !typed(g.index) ||
      (g.extra != null && !(g.extra instanceof Float32Array)) ||
      !typed(q.instances)
    )
      return null;
    if (g.extra) {
      g.extraStep = g.extra.length % 4 ? 4 : 1;
      g.extra = extraOf(g.extra);
    }
    L.push(q);
  }
  return L;
};

let held = null;
export function startHabitat(parts) {
  if (!canWork() || !parts) return;
  try {
    const L = inputOf(parts);
    if (L) held = job('./habitat-worker.js', { parts: L });
  } catch {
    held = null;
  }
}
export async function takeHabitat(parts) {
  const h = held;
  held = null;
  if (!h) return null;
  try {
    const r = await h;
    if (!r) return null;
    const L = inputOf(parts);
    if (!L) return null;
    const a = printOf(L),
      b = r.print;
    if (a.length !== b.length) return null;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return null;
    return r.grid;
  } catch {
    return null;
  }
}
