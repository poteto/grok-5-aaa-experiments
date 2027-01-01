import * as W from '../pinned/layout.js';
import { GROWN as Phys } from '../physics/sites.js';
import { makeLightMap } from '../lighting/lightmap.js';
import { clamp, ss } from './plants-flora.js';
import { setGround, surveyed } from './plants-field.js';

export async function asset(name) {
  const url = new URL('../../assets/plants/' + name, import.meta.url);
  const b =
    url.protocol === 'file:'
      ? globalThis.process.getBuiltinModule('fs').readFileSync(url)
      : await (await fetch(url)).arrayBuffer();
  return new Uint8Array(
    await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer(),
  );
}
export async function load() {
  if (W.KEEP && !surveyed()) setGround(await asset('ground.bin'));
}

const OWN = ['perch', 'contact'],
  KEPT = ['float', 'fall', 'hang', 'drip'];

export function sites() {
  const live = new Set((Phys.SITES || []).map((s) => s.id)),
    plan = (W.SITES || []).filter((s) => s.center && s.hero !== false && (!s.hidden || live.has(s.id))),
    rig = Phys.RIG_SITES || [],
    out = [];
  for (const r of rig) {
    if (!OWN.includes(r.kind) || (r.kind === 'contact' && !plan.some((s) => s.id === r.id))) continue;
    const base = plan.find((s) => s.id === r.id) || {};
    const o = { ...base };
    for (const k in r) if (r[k] != null) o[k] = r[k];
    out.push({ ...o, own: true });
  }
  for (const s of plan) {
    if (out.some((o) => o.id === s.id)) continue;
    if (OWN.includes(s.kind)) {
      if (!rig.length) out.push({ ...s, own: true });
    } else if (KEPT.includes(s.kind)) out.push({ ...s, own: false });
  }
  return out;
}

export function rigZones() {
  const u = new Set((Phys.SITES || []).filter((s) => s.untagged).map((s) => s.id));
  return (Phys.RIG_SITES || [])
    .filter((r) => r.center && (r.untagged || u.has(r.id)) && !OWN.includes(r.kind) && !KEPT.includes(r.kind))
    .map((r) => ({ id: r.id, center: r.center, radius: r.radius || 0.8 }));
}

let LM = null;
export function install(env, addKeep) {
  if (W.LEAKS) {
    env.leaks = W.LEAKS.map((l) => ({ x: l.x, z: l.z, r: Math.max(0.35, l.r ?? 0.8), k: l.strength ?? 0.8 }));
    if (W.KEEP) {
      const m0 = env.moist,
        L = env.leaks;
      env.moist = (x, z) => {
        let w = 0;
        for (const l of L) {
          const dx = x - l.x,
            dz = z - l.z,
            r = l.r + 0.6;
          if (dx > 2 || dx < -2 || dz > 2 || dz < -2) continue;
          w = Math.max(w, l.k * Math.exp(-(dx * dx + dz * dz) / (r * r)));
        }
        const m = m0(x, z);
        return m + (1 - m) * 0.7 * w;
      };
    }
  }
  if (W.POT_SOCKETS) env.sockets = W.POT_SOCKETS;
  env.built = !!W.KEEP;
  LM ||= makeLightMap({ layout: W });
  const old = env.sky,
    c = 0.5,
    x0 = W.L.x0,
    z0 = W.L.wz0,
    nx = Math.ceil((W.L.x1 - x0) / c) + 1,
    nz = Math.ceil((W.L.z1 - z0) / c) + 1;
  const G =
    SKYG ||
    (SKYG = (() => {
      const g = new Float32Array(nx * nz);
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++) {
          const x = x0 + i * c,
            z = z0 + j * c;
          g[j * nx + i] = LM.daylight(x, 1.0, z);
        }
      let lo = 9,
        hi = 0;
      for (const v of g) {
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
      for (let i = 0; i < g.length; i++) g[i] = 0.25 + 0.65 * ss(lo, hi, g[i]);
      return g;
    })());
  env.sky = (x, z) => {
    const fx = clamp((x - x0) / c, 0, nx - 1.001),
      fz = clamp((z - z0) / c, 0, nz - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * nx + i;
    return (
      0.5 * old(x, z) +
      0.5 * ((G[k] * (1 - u) + G[k + 1] * u) * (1 - v) + (G[k + nx] * (1 - u) + G[k + nx + 1] * u) * v)
    );
  };
  env.lightMap = () => makeLightMap({ layout: W });
}
let SKYG = null;

export async function blades() {
  return null;
}
