import { SITES } from './sites.js';
import * as PLAN from '../layout.js';
import { playAct } from './act.js';
import { ACTS } from './acts/index.js';
import { actsOn, cachedAct, actUsed, actsDone } from '../../engine/spd/load/cache-acts.js';

export const hasAct = (s) => !!(ACTS[s.act] || ACTS[s.kind]);
export function revive(r) {
  if (!r) return null;
  const a = playAct(r.data, r.parts),
    m = r.data.meta || {};
  return Object.assign(a, { id: m.id, name: m.name || a.name, list: m.list, wetness: m.wetness, ms: m.ms });
}

let pool = null;
function start() {
  if (pool) return pool;
  const n = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 4) >> 1));
  const idle = [],
    q = [],
    wait = new Map();
  let made = 0,
    seq = 0;
  const feed = (w) => {
    const j = q.shift();
    if (j) w.postMessage(j);
    else idle.push(w);
  };
  const spawn = () => {
    made++;
    const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => {
      wait.get(data.id)?.(data);
      wait.delete(data.id);
      feed(w);
    };
    w.onerror = (e) => {
      for (const f of wait.values()) f({ error: 'physics worker: ' + e.message });
      wait.clear();
    };
    return w;
  };
  pool = {
    run: (j) =>
      new Promise((res) => {
        j.id = ++seq;
        wait.set(j.id, res);
        if (idle.length) idle.pop().postMessage(j);
        else if (made < n) spawn().postMessage(j);
        else q.push(j);
      }),
    stop() {
      for (const w of idle.splice(0)) {
        w.terminate();
        made--;
      }
      if (!wait.size) pool = null;
    },
  };
  return pool;
}

const VISITS = PLAN.VISITS || [];
const visitsFor = (s) => {
  const v = VISITS.filter((v) => v.site === s.id).map((v) => ({
    ...v,
    landAt: v.landAt - s.start,
    leaveAt: v.leaveAt - s.start,
    ...(Array.isArray(v.flutters)
      ? { flutters: v.flutters.filter(Array.isArray).map(([a, b, ...r]) => [a - s.start, b - s.start, ...r]) }
      : {}),
  }));
  return v.length ? v : undefined;
};
const job = (s, seed, built, early) => {
  const j = { site: s, seed, built, visits: s.kind === 'perch' ? visitsFor(s) : undefined },
    run = (j) => start().run(j),
    done = (r) => {
      if (r.error) {
        console.warn(`physics ${s.id}: ${r.error}`);
        (globalThis.physicsErrors ||= []).push(`${s.id}: ${r.error}`);
      }
      return revive(r.r);
    };
  return actsOn ? cachedAct(j, early, run, done) : (async () => run(j).then(done))();
};

export function preload(seed) {
  return SITES.filter((s) => hasAct(s) && s.act !== 'sway').map((s) => ({ s, p: job(s, seed, undefined, true) }));
}
export async function loadActs(engine, parts = []) {
  if (engine.acts) return engine.acts;
  const early = new Map((engine.physicsJobs || []).map((j) => [j.s.id, j.p]));
  const { gather } = await import('./build.js');
  const jobs = SITES.filter(hasAct).map((s) => {
    const b = s.external ? gather(parts, s.id) : null,
      own = early.get(s.id);
    return b ? job(s, engine.seed, b).then((a) => actUsed(s.id, a) || own) : own || job(s, engine.seed);
  });
  globalThis.fastNeed?.(new URL('../../assets/focus/engine/spd/acts.bin', import.meta.url));
  const acts = (await Promise.all(jobs)).filter(Boolean);
  actsDone();
  pool?.stop();
  return acts;
}

export async function preparePhysics(engine, parts) {
  const acts = await loadActs(engine, parts);
  engine.acts = acts;
  const used = new Set(acts.map((a) => a.id));
  if (!used.size) return parts;
  const held = [],
    out = parts.filter((p) => {
      if (!p.rig || !used.has(p.rig.site?.id ?? p.rig.site)) return true;
      held.push(p);
      return false;
    });
  const own = acts
    .filter((a) => !a.data.meta?.external && held.some((p) => (p.rig.site?.id ?? p.rig.site) === a.id))
    .map((a) => `-site-${a.id}-`);
  if (own.length)
    for (let i = out.length - 1; i >= 0; i--) if (own.some((k) => out[i].name?.includes(k))) out.splice(i, 1);
  for (const p of held)
    for (const k of ['anchors', 'hosts'])
      if (p[k]) {
        const i = out.findIndex((q) => q.gen === p.gen && !q[k]);
        if (i >= 0) out[i] = { ...out[i], [k]: k === 'anchors' ? p[k].filter((a) => !a.rig) : p[k] };
      }
  return out;
}
