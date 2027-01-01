import * as VAST from '../../world/geo/vast.js';
export function declaredReach(L, T) {
  const r = T?.rapids || L?.CROSSING?.rapids || VAST.CROSSING?.rapids;
  return Array.isArray(r) && r.length >= 2 && Number.isFinite(r[0] + r[1])
    ? [Math.min(r[0], r[1]), Math.max(r[0], r[1])]
    : null;
}
function declaredFoam(L, T) {
  const src = [T, L?.CROSSING, VAST.CROSSING, ...Object.values(VAST)].find(
    (o) => o && typeof o === 'object' && typeof o.whiteAt === 'function',
  );
  if (!src) return null;
  const z0 = -600,
    dz = 5,
    v = [];
  let any = false;
  try {
    for (let z = z0; z <= 600; z += dz) {
      const w = Math.min(1, Math.max(0, +src.whiteAt(z) || 0));
      v.push(w);
      if (w > 0.05) any = true;
    }
  } catch {
    return null;
  }
  return any ? { z0, dz, v } : null;
}
function declaredLedges(L) {
  const l = L?.CROSSING?.ledges || VAST.CROSSING?.ledges;
  if (!Array.isArray(l) || !l.length) return null;
  const out = [];
  for (const e of l) {
    if (!Array.isArray(e) || !Number.isFinite(e[0])) continue;
    const [z, len = 20, drop = 2, lane = 0] = e;
    let x = null;
    try {
      if (VAST.riverX && VAST.riverHalf) {
        const q = VAST.riverX(z + 3) + lane * VAST.riverHalf(z + 3);
        if (Number.isFinite(q)) x = q;
      }
    } catch {
      x = null;
    }
    out.push({ z, len: +len || 20, drop: +drop || 1, lane: +lane || 0, x });
  }
  return out.length ? out : null;
}
function declaredBlocks(L) {
  let l = L?.CROSSING?.blocks || VAST.CROSSING?.blocks;
  try {
    if (typeof l === 'function') l = l();
  } catch {
    return null;
  }
  if (!Array.isArray(l) || !l.length) return null;
  const out = [];
  for (const e of l.slice(0, 4000)) {
    if (!e) continue;
    const [x, z, r, top] =
      Array.isArray(e) || ArrayBuffer.isView(e) ? e : [e.x, e.z, e.r ?? e.radius, e.top ?? e.h ?? e.height ?? 0.5];
    if (Number.isFinite(x + z + r + top) && r > 0.15) out.push([+x, +z, +r, +top]);
  }
  return out.length ? out : null;
}
export const declaredPlan = (L, T) => ({
  reach: declaredReach(L, T),
  given: declaredFoam(L, T),
  ledges: declaredLedges(L),
  blocks: declaredBlocks(L),
});
const OWN = /^(channel|solve|gpuflow|trace|pass|shader|cascade\w*)\.js$/;
export async function otherRocks(P) {
  if (!+P('riverRocks', 1)) return false;
  const at = (f) => new URL('./' + f, import.meta.url).href,
    text = async (f) => {
      const r = await fetch(at(f));
      return r.ok ? r.text() : '';
    };
  try {
    let named = true;
    const host = await text('index.js').catch(() => '');
    if (host) {
      named = host.includes('riverrocks');
      if (!named)
        for (const [, f] of host.matchAll(/['"]\.\/([\w.-]+\.js)['"]/g))
          if (!OWN.test(f) && (await text(f).catch(() => '')).includes('riverrocks')) {
            named = true;
            break;
          }
    }
    if (!named) return false;
    return !!(await import(at('riverrocks.js')));
  } catch {
    return false;
  }
}
