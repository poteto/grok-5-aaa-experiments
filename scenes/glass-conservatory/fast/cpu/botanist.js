import { job, canWork } from './job.js';
import { same } from './same.js';

const READS = { cover: ['drop-fern-leaf'], fern: ['drop-fern-leaf'], fig: ['drop-leaf', 'drop-bark'] };
const held = new WeakMap();

function inputs(acts, slot) {
  const want = READS[slot],
    out = [];
  for (const a of acts) {
    const parts = a.parts
      .filter((p) => want.includes(p.name))
      .map((p) => {
        const g = {};
        if (p.geometry)
          for (const k in p.geometry) {
            if (ArrayBuffer.isView(p.geometry[k])) g[k] = p.geometry[k];
            else if (Array.isArray(p.geometry[k])) throw new Error('plain array');
          }
        return { name: p.name, mat: p.mat, geometry: p.geometry ? g : p.geometry, bind: p.bind };
      });
    if (parts.length) out.push({ id: a.id, parts, struck: a.struck });
  }
  return out;
}
const copy = (L) =>
  L.map((a) => ({
    id: a.id,
    struck: a.struck?.map((s) => s.slice()),
    parts: a.parts.map((p) => {
      const g = {};
      for (const k in p.geometry) g[k] = p.geometry[k].slice();
      return {
        name: p.name,
        mat: p.mat,
        geometry: p.geometry ? g : p.geometry,
        bind: ArrayBuffer.isView(p.bind) ? p.bind.slice() : (p.bind?.slice?.() ?? p.bind),
      };
    }),
  }));

export function startSlots(E, slots, tab, tune, poseOf) {
  if (!canWork() || Object.keys(tune).some((k) => k.startsWith('b8_'))) return;
  let H = held.get(E);
  if (!H) held.set(E, (H = new Map()));
  const acts = (E.acts || [])
    .filter((a) => a?.parts)
    .map((a) => ({ id: a.id, parts: a.parts, struck: a.data?.frondTint?.map((f) => [f[0], f[1]]), a }));
  for (const slot of slots) {
    if (!READS[slot] || H.has(slot)) continue;
    const I = inputs(acts, slot);
    if (I.length !== 1) continue;
    const act = acts.find((a) => a.id === I[0].id).a,
      M = poseOf(act);
    H.set(slot, {
      I: copy(I),
      tab,
      tune: JSON.stringify(tune),
      job: job('./botanist-worker.js', { slot, acts: I, tab, tune, M, nb: act.bones }),
    });
  }
}
export function dropSlots(E) {
  held.delete(E);
}

export async function takeSlot(E, slot, S, acts, tabOf, tune, skinOf) {
  const H = held.get(E),
    h = H?.get(slot);
  if (!h) return null;
  H.delete(slot);
  try {
    if (h.tune !== JSON.stringify(tune) || !same(h.I, inputs(acts, slot)) || !same(h.tab, tabOf())) return null;
    const R = await h.job;
    if (!R) return null;
    const gone = R.gone.map((id) => S.get(id));
    if (gone.some((p) => !p?.ev || S.taken.has(p.id)) || R.jobs.some((j) => j.from.some((id) => !S.get(id)?.ev)))
      return null;
    const F = R.floor;
    for (let i = 0; i < F.length; i += 3) if (F[i + 2] < S.B.ground(F[i], F[i + 1]) + 0.02) return null;
    const Q = R.asked;
    for (let i = 0; i < Q.length; i += 3) if (S.B.blocked(Q[i], Q[i + 1], Q[i + 2], [])) return null;
    const jobs = R.jobs.map((j) => {
      const from = j.from.map((id) => S.get(id));
      if (j.skin) j.o = { ...j.o, skin: skinOf() };
      delete j.skin;
      return { ...j, from, ev: from[0].ev, src: from.length === 1 ? from[0].geo || from[0].wood : null };
    });
    for (const p of gone) S.taken.add(p.id);
    return { slot, jobs, gone, st: R.st };
  } catch {
    return null;
  }
}
