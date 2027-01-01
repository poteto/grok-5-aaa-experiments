const BOX = [-2.95, -19.54, -2.7, -19.4],
  DROP = 0.009;
const inside = (P, v) => {
  const x = P[v * 3],
    y = P[v * 3 + 1],
    z = P[v * 3 + 2];
  return x > BOX[0] && x < BOX[2] && z > BOX[1] && z < BOX[3] && y > -0.05 && y < 0.06;
};

export function seatMoss(parts, split, log = {}) {
  const out = [];
  for (const p of parts) {
    const g = p.geometry,
      nm = p.name || '',
      lit = /^nave_floor-litter/.test(nm);
    if (p.j8n || p.instances || !g?.index || !(lit ? g.extra : /^(paveB-moss|detail-mosscore)$/.test(nm))) {
      out.push(p);
      continue;
    }
    const P = g.position,
      I = g.index,
      E = g.extra;
    const cut = split(g, (t) => {
      const v = I[t];
      return inside(P, v) && (!lit || Math.round(E[v * 4]) === 2);
    });
    if (!cut) {
      out.push(p);
      continue;
    }
    log[nm] = cut.taken.index.length / 3;
    const { perf, ...rest } = p,
      Q = cut.taken.position.slice();
    for (let i = 1; i < Q.length; i += 3) Q[i] -= DROP;
    if (cut.rest.index.length) out.push({ ...rest, geometry: cut.rest, j8nFrom: p.j8nFrom || p });
    out.push({ ...rest, name: nm + '-moss-was', geometry: cut.taken, j8n: 'old', j8nFrom: undefined });
    out.push({
      ...rest,
      name: nm + '-moss',
      geometry: { ...cut.taken, position: Q },
      j8n: 'new',
      castShadow: false,
      j8nFrom: undefined,
    });
  }
  return out;
}
