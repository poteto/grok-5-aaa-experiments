import { job, canWork } from './job.js';
import { stamp } from '../../engine/perf/clusters.js';

const typed = (a) => a instanceof Float32Array || a instanceof Uint32Array;
const print = (a) => stamp(a) * 65536 + (a.length & 0xffff);
const recOf = (r) => ({
  leaves: r.leaves,
  sprays: r.sprays,
  pals: r.pals,
  hidden: r.hidden,
  tail: r.tail && { leaves: r.tail.leaves, sprays: r.tail.sprays },
});
function inputOf(recs, parts) {
  const R = recs.map(recOf),
    P = [];
  for (const r of R) {
    if (!typed(r.leaves) || !typed(r.sprays) || (r.tail && (!typed(r.tail.leaves) || !typed(r.tail.sprays))))
      return null;
    if (r.hidden && !ArrayBuffer.isView(r.hidden) && !Array.isArray(r.hidden)) return null;
  }
  for (const p of parts) {
    if (p.mat !== 'leaf' || !p.geometry || p.far) continue;
    const { position, index } = p.geometry;
    if (!typed(position) || !typed(index) || (p.instances && !typed(p.instances))) return null;
    P.push({ mat: 'leaf', geometry: { position, index }, instances: p.instances });
  }
  return { recs: R, parts: P };
}
export function printOf({ recs, parts }) {
  const out = [];
  for (const r of recs) {
    out.push(print(r.leaves), print(r.sprays), r.leaves.length, r.sprays.length, JSON.stringify(r.pals));
    if (r.hidden) {
      let h = 7;
      for (let i = 0; i < r.hidden.length; i++) h = Math.imul(h ^ (r.hidden[i] ? 1 : 2), 16777619);
      out.push(h, r.hidden.length);
    } else out.push(-1);
    if (r.tail) out.push(print(r.tail.leaves), print(r.tail.sprays), r.tail.leaves.length, r.tail.sprays.length);
    else out.push(-1);
  }
  out.push(recs.length);
  for (const p of parts)
    out.push(
      print(p.geometry.position),
      print(p.geometry.index),
      p.instances ? print(p.instances) : -1,
      p.geometry.index.length,
    );
  return out;
}
let held = null;
export function startSprays(recs, parts, cproxy) {
  if (!canWork() || !recs?.length || !parts) return;
  try {
    const I = inputOf(recs, parts);
    if (I) held = { cproxy, job: job('./sprays-worker.js', { ...I, cproxy }) };
  } catch {
    held = null;
  }
}
export async function takeSprays(recs, parts, cproxy) {
  const h = held;
  held = null;
  if (!h || h.cproxy !== cproxy) return null;
  try {
    const r = await h.job;
    if (!r) return null;
    const I = inputOf(recs, parts);
    if (!I) return null;
    const a = printOf(I),
      b = r.print;
    if (a.length !== b.length) return null;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return null;
    return r;
  } catch {
    return null;
  }
}
