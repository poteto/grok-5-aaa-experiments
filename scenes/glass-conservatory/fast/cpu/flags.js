import { same } from './same.js';
export function expectFlags(o) {
  let done;
  const job = new Promise((r) => {
    done = r;
  });
  return { o, job, done };
}

export async function takeFlags(E, o, now) {
  if (E.o.K !== o.K || E.o.density !== o.density) return null;
  const D = await E.job;
  if (!D?.every) return null;
  const every = now();
  if (every.length !== D.every.length) return null;
  for (let i = 0; i < every.length; i++) {
    const { tris, ...f } = every[i];
    if (!same(f, D.every[i])) return null;
  }
  if (D.flags) for (const f of D.flags) f.tris = every[f.at].tris;
  return D;
}
