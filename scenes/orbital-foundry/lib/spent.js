// Lets go of CPU copies of data that only loading needed, once the film is built. Called by lib/texkit_host.js.
//
const G = globalThis;
const PARTS = [];
export const part = (f) => PARTS.push(f);

export function spent(eng) {
  if (G.__cfg?.keepSpent) return;
  const M = (G.__spentMB ||= {}),
    seen = new Set();
  let n = 0;
  const count = (v) => {
    if (ArrayBuffer.isView(v) && !seen.has(v.buffer)) {
      seen.add(v.buffer);
      n += v.buffer.byteLength;
    }
  };
  const drop = (o, ...ks) => {
    for (const k of ks)
      if (o && ArrayBuffer.isView(o[k])) {
        count(o[k]);
        o[k] = null;
      }
  };
  const step = (what, f) => {
    n = 0;
    try {
      f();
    } catch (e) {
      console.warn('spent ' + what + ': ' + (e?.message || e));
    }
    M[what] = Math.round(n / 1048576);
  };
  //
  let S = new Uint32Array(0);
  const share = (list) => {
    let max = 0;
    for (const [o, k] of list) max = Math.max(max, o[k].length);
    if (max > S.length) S = new Uint32Array(max);
    for (const [o, k] of list) {
      count(o[k]);
      const __s = S.subarray(0, o[k].length);
      globalThis.__mf?.(o[k]);
      o[k] = __s;
    }
    n -= max * 4;
  };
  for (const f of (G.__beforeSpent || []).splice(0))
    try {
      f(eng);
    } catch (e) {
      console.warn('spent before: ' + (e?.message || e));
    }
  //
  const assets = new Set();
  for (const I of eng?.scene?.instances || [])
    for (const e of Object.values(I.assets || {}))
      if (e?.a?.committed && e.a.g && !e.a.cuts && !e.a.keepSpent) assets.add(e.a);
  const tally = (v) => {
    n += v;
  };
  for (const part of PARTS) part({ eng, G, M, assets, step, drop, count, share, tally });
  for (const [what, f] of (G.__spent || []).splice(0))
    step(what, () => {
      n += f() || 0;
    });
}
