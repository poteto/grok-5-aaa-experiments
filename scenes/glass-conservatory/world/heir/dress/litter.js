import { makeRng } from '../../gen/kit.js';
import { catalogue, build } from '../../focus/surfaces/b/soilA-forms.js';

export function scatterLitter(drifts, keep = []) {
  const C = catalogue(),
    r = makeRng(4242),
    items = [],
    protos = new Map(),
    fam = {};
  for (const e of C) (fam[e.fam] ||= []).push(e);
  for (const d of drifts)
    for (let i = 0; i < d.n; i++) {
      const L = fam[r.pick(d.fam)] || fam.fig,
        e = L[(r() * L.length) | 0];
      const a = r() * 6.283,
        q = Math.pow(r(), d.pile ? 1.1 : 0.7),
        x = d.x + Math.cos(a) * d.R * q,
        z = d.z + Math.sin(a) * d.R * q;
      if (keep.some((k) => Math.hypot(x - k[0], z - k[1]) < k[2])) continue;
      const small = !!e.small,
        lod = small ? 1 : 2,
        key = e.id * 4 + lod;
      if (!protos.has(key)) {
        const m = build(e, lod);
        protos.set(key, { d: m.d.slice(0, m.n * 20), n: m.n, idx: m.idx.slice(0, m.ni), ni: m.ni });
      }
      const up = d.pile ? d.pile * (1 - q) * r.range(0.005, 0.04) : 0,
        tilt = d.tilt ?? (d.pile ? 0.35 * (1 - q) * d.pile : 0.08);
      const g0 = d.y;
      items.push({
        x,
        z,
        y: g0 + (d.fixed || 0) + (small ? 0.004 : 0.006) + up + (d.fixed ? r() * 0.05 : 0),
        g0,
        len: e.len * r.range(0.8, 1.15) * (d.fixed ? 0.8 : 1) * (d.k || 1),
        id: e.id,
        yaw: r() * 6.283,
        ax: small ? 0 : r.range(-tilt, tilt),
        az: small ? 0 : r.range(-tilt, tilt),
        sy: small ? 1 : r.range(0.85, 1),
        decay: r.range(0.25, 0.65),
        wet: r.range(0.2, 0.45),
        ao: 1 - up * 2,
        seed: r(),
        tier: 0,
        lod,
        hard: !d.fixed,
        flat: small,
        solved: !!(d.pile || d.fixed),
        g: d.g,
        fixed: !!d.fixed,
      });
    }
  return { items, protos };
}
