export const LEVEL_COLORS = [
  [0.9, 0.1, 0.1],
  [1.0, 0.5, 0.05],
  [0.95, 0.9, 0.1],
  [0.2, 0.8, 0.2],
  [0.1, 0.6, 1.0],
  [0.5, 0.3, 1.0],
  [0.5, 0.5, 0.5],
];

export const LOD_WGSL = /* wgsl */ `
fn lodLevelColor(l: i32) -> vec3f {
  var c = array<vec3f, 7>(${LEVEL_COLORS.map((c) => `vec3f(${c.map((v) => v.toFixed(2)).join(', ')})`).join(', ')});
  return c[clamp(l, 0, 6)];
}
fn lodPixels(e: f32, d: f32, tanHalf: f32, height: f32) -> f32 { return e * height / (2.0 * max(d, 0.05) * tanHalf); }
`;
export const lodPixels = (e, d, tanHalf, height) => (e * height) / (2 * Math.max(d, 0.05) * tanHalf);

export function lodControl(engine) {
  const S = engine.services;
  if (S.lod) return S.lod;
  const o = engine.options?.lodcore || {};
  const C = { error: o.error ?? 1, shadowError: o.shadowError ?? 3, debug: o.debug ?? 0, on: o.on ?? 1 };
  const systems = new Map();
  const hide = (k, v) => Object.defineProperty(C, k, { value: v, enumerable: false, configurable: true });
  hide('enabled', () => C.on > 0.5 && !engine.off?.has('lod'));
  hide('register', (name, sys) => {
    systems.set(name, sys);
    return C;
  });
  hide('stats', async () => {
    const r = {};
    for (const [k, s] of systems) r[k] = await s.stats?.();
    return r;
  });
  hide('systems', systems);
  S.lod = C;
  globalThis.LOD = C;
  class LodModule {
    static id = 'lod';
  }
  const m = new LodModule();
  m.look = C;
  m.order = 50;
  m.modId = 'lod';
  m.team = 'performance';
  engine.modules.push(m);
  return C;
}
