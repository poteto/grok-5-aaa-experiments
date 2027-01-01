import { SITES } from '../../../stage/drop.js';
import { lookOf } from './look-switch.js';
import { fernGate, fernCode, fixedK, fernEntry, fernParts } from './look-fern.js';

const RE = /fn\s+materialSurface\s*\(/;
const IS_FIG = 'i32(floor(si.extra.x + 0.005)) == 1 && u32(max(si.extra.z + 0.0001, 0.0)) == 7u';

export function matteSource(src, fern = false) {
  if (typeof src !== 'string' || !RE.test(src) || src.includes('motLeafBase')) return null;
  let body;
  if (
    /var<private>\s+folO\s*:/.test(src) &&
    /folO\.f0\s*=/.test(src) &&
    /folO\.sa\s*=/.test(src) &&
    /folO\.sb\s*=/.test(src) &&
    /folO\.hair\s*=/.test(src) &&
    /var<private>\s+folWho/.test(src)
  )
    body = `if (folWho != 0 && ${IS_FIG}) { folO.f0 *= 0.6; folO.sa = max(folO.sa * 1.5, 0.3); folO.sb = max(folO.sb * 1.5, 0.3); folO.hair = max(folO.hair, 0.3); s.roughness = max(s.roughness, 0.75); }`;
  else if (src.includes('s.aux = vec4f(even') && src.includes('folSpec ='))
    body = `if (s.model.w > 7.5 && ${IS_FIG}) { s.aux.x *= 0.6; s.model.x *= 0.3; s.roughness = max(s.roughness, 0.78); folSpec.x *= 0.7; folSpec.y = 0.0; }`;
  else return null;
  const gated = fern && src.includes('folSpec =') ? fernGate(src) : null;
  if (fern && !gated) return null;
  if (gated) return gated.replace(RE, 'fn motLeafBase(') + fernCode(fixedK()) + fernEntry('motLeafBase', body);
  return (
    src.replace(RE, 'fn motLeafBase(') +
    `\nfn materialSurface(si: SurfaceIn) -> Surface {\n  var s = motLeafBase(si);\n  ${body}\n  return s;\n}\n`
  );
}

export function matteFigLeaves(engine) {
  const L = lookOf(SITES[0]?.opts?.look);
  if (!L.matte) return;
  const made = new Map();
  for (const a of engine?.acts || []) {
    if (a.id !== 'drop' || !a.parts) continue;
    const m0 = L.fern && a.data?.frondTint && a.parts.find((p) => p.name === 'drop-leaf')?.material,
      w0 = m0?.wgsl && matteSource(m0.wgsl, true);
    const moved = w0 && fernParts(a.parts, a.data.frondTint, { ...m0, name: 'mot-figleaf', wgsl: w0, noMerge: true });
    if (moved) {
      a.parts = moved;
      continue;
    }
    a.parts = a.parts.map((p) => {
      const m = p.material;
      if (p.name !== 'drop-leaf' || !m?.wgsl) return p;
      if (!made.has(m)) {
        const w = matteSource(m.wgsl);
        made.set(m, w ? { ...m, name: 'mot-figleaf', wgsl: w, noMerge: true } : m);
      }
      return { ...p, material: made.get(m) };
    });
  }
}
