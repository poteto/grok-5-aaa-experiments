import { clear } from './clear.js';
import { SITES } from './sites.js';

export function siteVolumes(acts) {
  const V = [];
  for (const a of acts) {
    const s = SITES.find((s) => s.id === a.id);
    if (!s || !s.clear) continue;
    const r = s.clear,
      c = s.center;
    if (!a.data.meta?.external) {
      V.push({ center: c, radius: r * 0.5 });
      for (const v of a.data.meta?.swept || []) V.push(v);
    }
    if (s.eye && s.sight !== false)
      V.push({ a: s.eye, b: c.map((v, i) => v + (s.eye[i] - v) * 0.08), radius: 0.15, radius1: r * 0.6 });
    for (const v of s.also || []) V.push(v);
  }
  return V;
}
export function makeSpace(parts, acts, { clearOn = true } = {}) {
  const rep = {},
    t = performance.now();
  try {
    const V = clearOn ? siteVolumes(acts) : [];
    if (V.length) {
      rep.clear = {};
      parts = clear(parts, V, { report: rep.clear });
    }
    rep.clearMs = performance.now() - t;
    const e = rep.clear?.error;
    if (e) {
      console.warn('physics space: ' + e);
      (globalThis.physicsErrors ||= []).push('space: ' + e);
    }
  } catch (e) {
    console.warn('physics space: ' + e);
    (globalThis.physicsErrors ||= []).push('space: ' + (e.stack || e));
  }
  return { parts, report: rep };
}
