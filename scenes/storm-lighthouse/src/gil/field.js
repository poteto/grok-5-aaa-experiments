import SEA from './sea/slot.js';
import { createCache } from './cache.js';
import AIR from './air/slot.js';

export const FIELD = {
  lo: [-106.8, -6, -93.63],
  size: [236.6106, 83.5096, 167.0193],
  dim: [136, 48, 96],
  slabs: 4,
  rigs: 2,
};
const v3 = (a) => `vec3f(${a.map((v) => (+v).toFixed(4)).join(', ')})`;

export const FIELD_WGSL = /* wgsl */ `
// #include globals
// #include math
@group(0) @binding(11) var gilTex: texture_3d<f32>;
const GIL_LO = ${v3(FIELD.lo)};
const GIL_SIZE = ${v3(FIELD.size)};
const GIL_DIM = ${v3(FIELD.dim)};
const GIL_CELL = ${(FIELD.size[0] / FIELD.dim[0]).toFixed(4)};
fn gilOn() -> f32 { return frame.stage2.x; }
fn gilQ() -> f32 { return frame.stage2.y; }
fn gilOpen() -> f32 { return frame.stage2.z; }
fn gilRig() -> f32 { return frame.stage2.w; }
fn gilUv(p: vec3f) -> vec3f { return (p - GIL_LO) / GIL_SIZE; }
fn gilCover(p: vec3f) -> f32 {
  let u = gilUv(p); let e = min(min(u.x, 1.0 - u.x) * GIL_SIZE.x, min(u.z, 1.0 - u.z) * GIL_SIZE.z);
  return saturate(e / 12.0) * frame.stage2.x;
}
fn gilSlab(p: vec3f, s: f32) -> vec4f {
  var u = clamp(gilUv(p), 0.5 / GIL_DIM, 1.0 - 0.5 / GIL_DIM);
  u.y = (u.y + s + frame.stage2.w * 4.0) / 8.0;
  return textureSampleLevel(gilTex, sampClamp, u, 0.0);
}
fn gilAmbient(p: vec3f) -> vec4f { return mix(vec4f(1.0), gilSlab(p, 0.0), gilCover(p)); }
fn gilDir(p: vec3f) -> vec4f { return mix(vec4f(0.0, 0.5, 0.0, 1.0), gilSlab(p, 1.0), gilCover(p)); }
fn gilSolid(p: vec3f) -> vec4f { return gilSlab(p, 2.0); }
fn gilUp(p: vec3f) -> vec4f { return gilSlab(p, 3.0); }
fn gilFacing(a: vec4f, d: vec4f, n: vec3f) -> vec3f { return a.rgb * max(1.0 + 1.5 * dot(d.xyz, n), 0.15); }
`;

const PLAN = { crag: 0, pier: 0, cove: 0.6 };
const pinned = (() => {
  try {
    const v = new URLSearchParams(globalThis.location?.search || '').get('q');
    return v === null || v === '' || !Number.isFinite(+v) ? null : Math.min(1, Math.max(0, +v));
  } catch {
    return null;
  }
})();

export function gilEntries(V) {
  return [11, 12, 13].map((binding) => ({ binding, visibility: V, texture: { viewDimension: '3d' } }));
}
export function gilResources(E) {
  const g = E.gil;
  return [g.field, g.sea, g.air].map((t, i) => ({ binding: 11 + i, resource: t.createView() }));
}

export function gilCreate(E) {
  const d = E.device,
    U = GPUTextureUsage;
  const mk = (label, size, format = 'rgba16float') =>
    d.createTexture({
      label,
      size,
      dimension: '3d',
      format,
      usage: U.TEXTURE_BINDING | U.COPY_DST | U.COPY_SRC | U.STORAGE_BINDING,
    });
  const [x, y, z] = FIELD.dim;
  const g =
    (E.gil =
    E.services.gil =
      {
        field: mk('gilField', [x, y * 8, z]),
        sea: mk('gilSea', SEA.size, SEA.format),
        air: mk('gilAir', AIR.size, AIR.format),
        on: E.off.has('gil') ? 0 : 1,
        q: pinned ?? 0,
        pinned,
        plan: { ...PLAN },
        open: [0.3, 0.3],
        rig: 0,
        hooks: [],
        parts: {},
        consumer: {
          name: 'gi',
          kind: 'gi',
          cost: {
            crag: [
              [0, 0],
              [0.1, 0.06],
              [0.5, 0.06],
              [1, 0.06],
            ],
            pier: [
              [0, 0],
              [0.1, 0.07],
              [0.5, 0.07],
              [1, 0.07],
            ],
            cove: [
              [0, 0],
              [0.1, 0.06],
              [0.5, 0.06],
              [1, 0.07],
            ],
            default: [
              [0, 0],
              [0.1, 0.06],
              [0.5, 0.06],
              [1, 0.07],
            ],
          },
          weight: 1,
          min: 0,
          max: 1,
          onCut: true,
          apply(q) {
            g.driven = Math.min(1, Math.max(0, q));
          },
        },
      });
  (E.services.budgetConsumers ||= {}).gi = g.consumer;
  E.lib.add('gilfield', FIELD_WGSL);
  createCache(E);
  E.lib.add('gilsea', SEA.wgsl || '');
  E.lib.add('gilair', AIR.wgsl || '');
  return g;
}

export function gilFrame(E, f) {
  const g = E.gil;
  if (!g) return;
  g.rig = f.views.keyDir[0] < -0.6 ? 0 : 1;
  const id = E.frameInfo?.shot?.id;
  g.q = g.pinned ?? g.driven ?? (E.externalCam?.() ? 0 : (g.plan[id] ?? 0));
  f.set4('stage2', E.off.has('gil') ? 0 : g.on, g.q, g.open[g.rig], g.rig);
  for (const h of g.hooks) h(f, g);
}

export async function gilLoad(E) {
  const g = E.gil;
  if (!g) return;
  await g.ready;
  if (!g.filled) g.on = 0;
  await Promise.all([SEA.load?.(E, g), AIR.load?.(E, g)]);
}
