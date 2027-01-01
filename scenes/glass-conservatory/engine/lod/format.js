import { VS_ARGS, VERTEX_IN_WGSL } from '../perf/vertex-wgsl.js';
import { VLAYOUT } from '../perf/vertex.js';
import { FORMAT } from '../perf/compact.js';

export const APPLY = {
  surface: 's.ao *= 1.0 - gLight.x; s.roughness = min(1.0, sqrt(s.roughness * s.roughness + gLight.z * gLight.z));',
  sun: 'shadow *= 1.0 - gLight.y;',
};

const ENTRY = `(${VS_ARGS}) -> VOut {`;
const LIGHT = 'o.light = vertexLight(v, vi, inst, restWp, n0);';
const SURF = 'var s = materialSurface(si);';
const SUN = 'let inside = glassHouseMask(si.wp);';
const made = new Map();

export const fits = (S) => [ENTRY, LIGHT, SURF, SUN].every((k) => S.includes(k));

export function shadeFormat(compact, apply = APPLY) {
  const key = (compact ? 'dlodc' : 'dlodr') + (apply === APPLY ? '' : apply.key || 'x');
  if (made.has(key)) return made.get(key);
  const base = compact ? FORMAT.buffers : [VLAYOUT];
  const f = {
    key,
    buffers: [...base, { arrayStride: 4, attributes: [{ shaderLocation: 7, offset: 0, format: 'unorm8x4' }] }],
    patch(w) {
      if (compact) w = FORMAT.patch(w);
      const entry = compact ? ENTRY.replace('v: VIn', 'pfzIn: PfzIn') : ENTRY;
      w = w
        .replace(entry, () => entry.replace(') -> VOut', ', @location(7) dlodIn: vec4f) -> VOut'))
        .replace(LIGHT, () => 'o.light = dlodIn;')
        .replace(SURF, () => `${SURF}\n  ${apply.surface || ''}`)
        .replace(SUN, () => `${apply.sun || ''}\n  ${SUN}`);
      if (apply.wgsl) w = w.replace('struct FOut', () => apply.wgsl + '\nstruct FOut');
      return w;
    },
  };
  made.set(key, f);
  return f;
}

const q = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
export function packShade(g, k = {}) {
  const n = g.position.length / 3,
    out = new Uint8Array(n * 4),
    ka = k.ao ?? 1,
    ks = k.sun ?? 1;
  for (let i = 0; i < n; i++) {
    out[i * 4] = g.ao ? q((1 - g.ao[i]) * ka) : 0;
    out[i * 4 + 1] = g.sun ? q((1 - g.sun[i]) * ks) : 0;
    out[i * 4 + 2] = g.rough ? q(g.rough[i]) : 0;
    out[i * 4 + 3] = 255;
  }
  return out;
}
