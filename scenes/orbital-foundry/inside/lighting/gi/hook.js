import { LOOKUP } from './in-a/wgsl.js';
import { MIX, mixOf } from './in-a/mix.js';
export const GI_ENV_WGSL = `fn giEnv(p: vec3f, r: vec3f, rough: f32, env: vec3f) -> vec3f { return env; }`;

export const GI_HIT_WGSL =
  `@group(1) @binding(0) var<storage, read> giInAD: array<vec4u>;\n` +
  LOOKUP +
  `
fn giIrr(p: vec3f, n: vec3f) -> vec3f { return giInASurf(p, n, false).E; }
`;
export function giHitHost(device, core) {
  const G = globalThis.__giInA;
  if (!G) return null;
  const entries = [{ binding: 0, visibility: 4, buffer: { type: 'read-only-storage' } }],
    layout = device.createBindGroupLayout({ entries }),
    memo = {};
  return {
    entries,
    layout,
    bind(shot, lay) {
      const id = shot?.shot?.id ?? shot?.id,
        S = G.byShot[id] || Object.values(G.byShot)[0],
        mk = (l) => device.createBindGroup({ layout: l, entries: [{ binding: 0, resource: { buffer: S.buf } }] });
      return lay ? mk(lay) : (memo[S.id] ||= mk(layout));
    },
  };
}

export const GI_NO_ENGINE_CACHE = true;
export const GI_NO_ENGINE_BVH = true;

export const GI_IRR_HAS_DIRECT = true;

export function giLamps(shot) {
  const id = typeof shot === 'string' ? shot : (shot?.shot?.id ?? shot?.id),
    M = MIX[id],
    m = mixOf(id);
  if (!M) return [];
  const w = (g) => Math.min(4, Math.max(0.25, g === 2 ? m.weights.practical : m.weights.flood));
  return M.lamps.map((l) => ({
    position: l.slice(0, 3),
    direction: l.slice(8, 11),
    color: l.slice(4, 7).map((v) => (v * w(l[12])) / 6),
    radius: l[3],
    range: l[7] || 30,
    cone: l[11] > -1.5 ? Math.acos(l[11]) : Math.PI,
    panel: !!l[13],
  }));
}
