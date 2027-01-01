import { SLOTS, neutral, SPACE } from '../../evo/params.js';

const lit = (v) => {
  const s = String(Math.fround(v));
  return '(' + (/[.e]/.test(s) ? s : s + '.0') + ')';
};
const RE = /frame\.ev(\d+)\.([xyzw])\b/g;

export function slotsOf(engine) {
  const vals = engine.evo?.fitted;
  if (!vals) return null;
  const P = {
    ...neutral(),
    ...(Object.keys(vals).length ? { on: 1, ...vals } : {}),
    waveScale: engine.evo.P.waveScale,
  };
  for (const k in SPACE) if (SPACE[k].length === 2) P[k] = Math.max(0, Math.min(SPACE[k][1] - 1, Math.round(P[k])));
  return Float32Array.from(SLOTS.flat().map((n) => P[n]));
}

export function specialized(engine, code, build) {
  const used = [...new Set([...code.matchAll(RE)].map((m) => +m[1] * 4 + 'xyzw'.indexOf(m[2])))];
  const ok = !/frame\.ev\d/.test(code.replace(RE, ''));
  const S = { pipe: null, key: null, pending: null, failed: null, want: null, age: 0, ready: Promise.resolve() };
  const same = (a, b) => {
    if (!a) return false;
    for (const i of used) if (a[i] !== b[i]) return false;
    return true;
  };
  const make = (slots) => {
    const key = Float32Array.from(slots);
    S.pending = key;
    let p;
    try {
      p = Promise.resolve(build(code.replace(RE, (_, i, c) => lit(key[+i * 4 + 'xyzw'.indexOf(c)]))));
    } catch (e) {
      p = Promise.reject(e);
    }
    return p.then(
      (pipe) => {
        if (S.pending === key) {
          S.pipe = pipe;
          S.key = key;
          S.pending = null;
        }
      },
      () => {
        S.failed = key;
        if (S.pending === key) S.pending = null;
      },
    );
  };
  S.pick = (generic) => {
    if (!ok || !engine.evo) return generic;
    const live = engine.evo.slots;
    if (S.pipe && same(S.key, live)) return S.pipe;
    if (!same(S.pending, live) && !same(S.failed, live)) {
      if (same(S.want, live)) {
        if (++S.age > 30) make(live);
      } else {
        S.want = Float32Array.from(live);
        S.age = 0;
      }
    }
    return generic;
  };
  S.start = () => {
    const first = ok && slotsOf(engine);
    if (first && !S.pending && !S.pipe) S.ready = make(first);
    return S.ready;
  };
  if (engine.evo) S.start();
  else (engine.specialized ||= []).push(S);
  return S;
}

export function startSpecialized(engine) {
  for (const S of engine.specialized || []) S.start();
}
export const specializedReady = (engine) => Promise.all((engine.specialized || []).map((S) => S.ready));
