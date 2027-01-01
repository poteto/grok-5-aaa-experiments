import { SITES } from '../../../../layout.js';
import { open, library, expand, plantsOf, cutPlants, evict, partHooks } from './core.js';
const MAT = 'leafBloom';

function soften(g) {
  const C = g.color,
    E = g.extra;
  for (let i = 0; i < C.length; i += 4) {
    if (E[i] !== 1) continue;
    const l = 0.3 * C[i] + 0.6 * C[i + 1] + 0.1 * C[i + 2];
    for (let k = 0; k < 3; k++) C[i + k] = Math.min(1, (l + (C[i + k] - l) * 0.8) * 1.05);
    C[i + 3] = 0.15 + 0.85 * C[i + 3];
  }
  return g;
}
export async function generate() {
  const t = performance.now(),
    D = await open('bloom/flowers.bin'),
    out = expand(D, library(D));
  const parts = out.map((o) =>
    o.name === 'perch'
      ? {
          name: 'bloom-perch',
          mat: MAT,
          geometry: soften(o.geometry),
          doubleSided: true,
          lod: true,
          keep: true,
          bk: 'flowers',
        }
      : {
          name: 'bloom-' + o.name,
          mat: MAT,
          geometry: o.geometry,
          bkSpans: o.spans,
          doubleSided: true,
          lod: true,
          keep: true,
          bk: 'flowers',
        },
  );
  if (!parts.length) return parts;
  parts[0].bkHead = { evict: D.H.evict, kept: D.H.kept };
  parts[0].bkMs = Math.round(performance.now() - t);
  return parts;
}

const ROOM = 1.8,
  EVENTS = SITES.filter(
    (s) => s.center && s.hero !== false && !s.hidden && !['gust', 'drift', 'flight'].includes(s.kind),
  );
const nearEvent = (x, z, r = ROOM) => EVENTS.some((s) => Math.hypot(x - s.center[0], z - s.center[2]) < r);

function late(parts, ctx) {
  const mine = parts.filter((p) => p.bkSpans);
  if (!mine.length) return parts;
  const zones = [];
  for (const s of EVENTS) zones.push([s.center[0], s.center[2], ROOM - 0.2]);
  const C = 0.25,
    cells = new Set(),
    key = (x, z) => (Math.floor(x / C) + 512) * 1024 + Math.floor(z / C) + 512;
  const scan = (g, M) => {
    if (!g?.extra || !g.index) return;
    const E = g.extra,
      P = g.position,
      I = g.index;
    let hit = false;
    for (let i = 0; i < I.length; i += 9) {
      const v = I[i];
      if (Math.floor(E[v * 4] + 0.005) !== 4) continue;
      const c = E[v * 4 + 2] >> 5;
      if (c !== 15 && c !== 16 && c !== 21 && c !== 19 && c !== 4) continue;
      if (c === 16 && Math.abs(E[v * 4 + 1] - 0.3) < 0.004) continue;
      if (M) {
        hit = true;
        break;
      }
      cells.add(key(P[v * 3], P[v * 3 + 2]));
    }
    if (hit) for (let i = 0; i < M.length; i += 16) cells.add(key(M[i + 3], M[i + 11]));
  };
  for (const a of ctx.engine?.acts || []) for (const p of a.parts || []) if (p.mat === 'leaf') scan(p.geometry);
  for (const p of parts)
    if (!p.bk && !p.bkTag && p.mat === 'leaf' && !p.far && !/-was/.test(p.name || '')) scan(p.geometry, p.instances);
  const clash = (at, r) => {
    if (zones.some((z) => Math.hypot(z[0] - at[0], z[1] - at[2]) < z[2] + r * 0.5)) return true;
    const e = r + 0.15;
    for (let x = -e; x <= e; x += C)
      for (let z = -e; z <= e; z += C) if (x * x + z * z <= e * e && cells.has(key(at[0] + x, at[2] + z))) return true;
    return false;
  };
  const gone = new Set();
  let n = 0;
  const out = parts
    .map((p) => {
      if (!p.bkSpans) return p;
      const bad = p.bkSpans.filter((s) => s[2] && clash(s[2], s[3]));
      if (!bad.length) return p;
      n += bad.length;
      const I = p.geometry.index,
        J = new Uint32Array(I.length);
      let k = 0;
      for (const s of p.bkSpans) {
        if (bad.includes(s)) {
          gone.add(s[4]);
          continue;
        }
        J.set(I.subarray(s[0], s[1]), k);
        k += s[1] - s[0];
      }
      return k ? { ...p, geometry: { ...p.geometry, index: J.slice(0, k) }, perf: undefined } : null;
    })
    .filter(Boolean);
  if (ctx.engine?.bkBloom?.flowers) ctx.engine.bkBloom.flowers.yielded = n;
  return out;
}

export default partHooks({
  id: 'flowers',
  mat: MAT,
  file: 'bloom/flowers',
  make: generate,
  late,
  pick(parts, H) {
    const plants = plantsOf(parts),
      keys = new Set(),
      stay = new Set((H.kept || []).map((k) => k[0]));
    for (const e of plants.values())
      if (
        e.petal > 0 &&
        Math.abs(e.age - 0.35) < 0.004 &&
        (e.cls === 15 || e.cls === 16 || e.cls === 21) &&
        !stay.has(e.k) &&
        !nearEvent((e.lo[0] + e.hi[0]) / 2, (e.lo[2] + e.hi[2]) / 2)
      )
        keys.add(e.k);
    return { plants, keys, stay };
  },
  swap(parts, H, { plants, keys, stay }) {
    parts = evict(
      parts,
      H.evict?.filter((d) => !nearEvent(d[0], d[1], ROOM - 0.4)),
      plants,
      keys,
    );
    for (const k of stay) keys.delete(k);
    return cutPlants(parts, keys);
  },
});
