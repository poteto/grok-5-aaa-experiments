import { bloom } from '../../physics/bloom.js';
import { GROWN } from '../../physics/sites.js';

export function cut(g, hit, keep) {
  const P = g.position,
    I = g.index,
    nv = P.length / 3,
    par = new Int32Array(nv),
    bad = new Uint8Array(nv);
  for (let v = 0; v < nv; v++) par[v] = v;
  const find = (i) => {
    while (par[i] !== i) i = par[i] = par[par[i]];
    return i;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = find(I[t]);
    par[find(I[t + 1])] = a;
    par[find(I[t + 2])] = a;
  }
  for (let v = 0; v < nv; v++)
    if ((!keep || !keep(v)) && hit(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], v)) bad[find(v)] = 1;
  const J = [];
  for (let t = 0; t < I.length; t += 3) if (!bad[find(I[t])]) J.push(I[t], I[t + 1], I[t + 2]);
  return { ...g, index: Uint32Array.from(J) };
}

export async function dress(built, S, o = {}) {
  const site = GROWN.SITES.find((s) => s.id === 'perch');
  if (!site) return [];
  const b = await bloom(built || null, { ...site, act: 'perch' }, { seed: (site.seed ?? o.seed ?? 1) >>> 0 });
  if (!b) return [];
  const nodes = b.rig.plants[0].nodes,
    root = (i) => {
      while (nodes[i]?.parent >= 0) i = nodes[i].parent;
      return i;
    };
  const hero = root(nodes.findIndex((n) => n.role === 'perch'));
  const loc = (x, y, z) => {
    const dx = x - S.o[0],
      dz = z - S.o[2];
    return [S.c * dx - S.s * dz, y - S.o[1], S.s * dx + S.c * dz];
  };
  const R = o.r ?? 0.16,
    drop = o.drop ?? 0.2;
  const hit = (x, y, z) => {
    const [a, h, c] = loc(x, y, z),
      d = Math.hypot(a - (o.cx || 0), c);
    return (
      (d < R && h > -drop) ||
      (Math.abs(a) < 0.7 && h > -0.06 && c > -0.25 && c < 0.5) ||
      (c > 0.1 && Math.abs(a) < 0.25 + c * 0.3 && h > -0.12 + c * 0.2)
    );
  };
  const out = [];
  for (const p of b.parts) {
    const company = p.skin[0] < 0;
    if (!company && !o.side) continue;
    let g = p.geometry;
    if (!company) {
      const J = [];
      for (let t = 0; t < g.index.length; t += 3)
        if (root(p.skin[g.index[t] * 2]) !== hero) J.push(g.index[t], g.index[t + 1], g.index[t + 2]);
      g = { ...g, index: Uint32Array.from(J) };
    }
    g = cut(g, hit);
    if (o.bare && company && g.extra) g = cut(g, (x, y, z, v) => g.extra[v * 4] === 4);
    if (!g.index.length) continue;
    const n = g.position.length / 3,
      bind = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) {
      bind[v * 3] = bind[v * 3 + 1] = 1;
      bind[v * 3 + 2] = 1;
    }
    out.push({ name: 'crt-dress-' + out.length, mat: p.mat, geometry: g, bind, doubleSided: true });
  }
  return out;
}
