import * as body from './body/index.js';
import { createControl } from './control.js';

import * as wings from './wings/index.js';
import * as land from './land/index.js';
const PARTS = { body, wings, land };

function quietModules(d) {
  if (typeof d.pushErrorScope !== 'function' || d.__geoQuiet) return;
  const prev = d.createShaderModule;
  d.__geoQuiet = true;
  d.createShaderModule = function (desc) {
    if (!/^geo[/-]/.test(desc?.label || '')) return prev.call(d, desc);
    d.pushErrorScope('validation');
    try {
      return prev.call(d, desc);
    } finally {
      d.popErrorScope().catch(() => {});
    }
  };
}

export function createGeo(E) {
  const o = E.ctx?.options?.geo;
  if (o === false || !E.device) return null;
  const G = (E.geo = {});
  quietModules(E.device);
  for (const [k, m] of Object.entries(PARTS)) {
    if (o?.skip?.includes(k)) continue;
    try {
      G[k] = m.create(E);
    } catch (e) {
      console.warn('geo ' + k + ': off:', e.message);
    }
  }
  const all = () =>
    Object.keys(PARTS)
      .map((k) => G[k])
      .filter(Boolean);
  let C = null;
  try {
    C = E.geoControl = createControl(E, all);
  } catch (e) {
    console.warn('geo control: off:', e.message);
  }
  return {
    parts: G,
    stats: () => ({ ...Object.fromEntries(all().map((p) => [p.name, p.stats?.()])), ...(C && { budget: C.stats() }) }),
    dispose() {
      C?.dispose();
      E.geoControl = null;
      all().forEach((p) => {
        try {
          p.dispose?.(true);
        } catch {}
      });
    },
  };
}
