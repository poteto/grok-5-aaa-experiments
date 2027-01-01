import { SPEED, spdOff, spdCheck } from './state.js';
import { strip } from './wgsl.js';
import { STEPS } from './steps.js';

export function rewrite(code, own, ctx, steps = STEPS, off = spdOff) {
  const at = code.indexOf(own);
  if (at < 0 || !own) {
    for (const s of steps) off(s.name, 'plume code not found in the march');
    return { code, done: [], after: [] };
  }
  let S = { pre: code.slice(0, at), own: strip(own), post: code.slice(at + own.length) };
  const done = [],
    after = [];
  for (const s of steps) {
    try {
      const r = s.run({ ...S }, ctx);
      S = r.S || r;
      if (r.after) after.push(r.after);
      done.push(s.name);
    } catch (e) {
      off(s.name, e);
    }
  }
  return { code: S.pre + S.own + S.post, done, after };
}

export async function spdMarch(E, name, code, wisp, o) {
  const steps = STEPS.filter((s) => SPEED.active.includes(s.name));
  const ctx = { E, K: wisp.K || {} };
  let r = rewrite(code, wisp.march, ctx, steps);
  if (!r.done.length) return E.compute(name, code, o);
  try {
    await spdCheck(E, r.code);
  } catch (e) {
    const good = [];
    for (const s of steps.filter((s) => r.done.includes(s.name))) {
      try {
        await spdCheck(E, rewrite(code, wisp.march, ctx, [...good, s], () => {}).code);
        good.push(s);
      } catch (e2) {
        spdOff(s.name, e2);
      }
    }
    r = rewrite(code, wisp.march, ctx, good);
    if (!r.done.length) return E.compute(name, code, o);
  }
  try {
    await Promise.all(r.after.map((f) => f(E)));
    return await E.compute(name, r.code, o);
  } catch (e) {
    for (const n of r.done) spdOff(n, 'compile failed: ' + String(e.message).slice(0, 200));
    return E.compute(name, code, o);
  }
}
export const spdMarcher = (E, wisp) => (name, code, o) => spdMarch(E, name, code, wisp, o);
