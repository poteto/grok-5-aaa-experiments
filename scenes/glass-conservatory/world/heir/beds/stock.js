import { decode } from '../../focus/foliage/skin/occl-shade.js';

const TAXA = /(athyrium|thelypteris|dryopteris|davallia|nephrolepis)/;
function namesOf(s) {
  const a = new Set();
  for (const g of s.groups || []) {
    for (const m of g.meshes || []) a.add(m.p?.name || '');
    for (let i = 0; i < (g.inst || []).length; i += 2) a.add(g.inst[i].p.name || '');
  }
  return [...a].join('|');
}

export function lookOf(G, s) {
  if (s._look) return s._look;
  const resp = G.engine?.occl?.resp?.get('leaf'),
    R = resp?.wrap ? resp.R.cls[1] : null;
  const a = [0, 0, 0, 0, 0];
  let n = 0,
    dead = 0,
    all = 0,
    area = 0;
  const take = (p, g, k, off = 0, sc = 1) => {
    const C = g.color,
      E = g.extra,
      P = g.position,
      I = g.index;
    if (p.mat !== 'leaf' || !C || !E || !I) return;
    const nt = (I.length / 3) | 0,
      st = Math.max(1, (nt / k) | 0);
    for (let t = 0; t < nt; t += st) {
      const i = I[t * 3],
        o = i * 4;
      if (E[o] >= 2.9) continue;
      all++;
      if (E[o] - Math.floor(E[o] + 0.005) > 0.5 || C[o] > C[o + 1] * 0.8) {
        dead++;
        continue;
      }
      const A = i * 3,
        B = I[t * 3 + 1] * 3,
        D = I[t * 3 + 2] * 3,
        ux = P[B] - P[A],
        uy = P[B + 1] - P[A + 1],
        uz = P[B + 2] - P[A + 2],
        vx = P[D] - P[A],
        vy = P[D + 1] - P[A + 1],
        vz = P[D + 2] - P[A + 2];
      area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * st * sc * sc;
      a[0] += C[o];
      a[1] += C[o + 1];
      a[2] += C[o + 2];
      a[3] += R && p.occlCoded ? R.fromU(decode(C[o + 3]) + off) : (C[o + 3] - 0.85) * 2;
      a[4] += E[o + 3];
      n++;
    }
  };
  for (const pr of G.proto(s)) take(pr.part, pr.geometry, 500);
  for (const g of s.groups || [])
    for (let i = 0; i < (g.inst || []).length; i += 2) {
      const p = g.inst[i].p,
        M = p.instances,
        o = g.inst[i + 1] * 16;
      take(p, p.geometry, 80, M[o + 15] || 0, Math.hypot(M[o], M[o + 1], M[o + 2]));
    }
  const m = Math.max(1, n),
    col = [a[0] / m, a[1] / m, a[2] / m];
  return (s._look = {
    col,
    occ: a[3] / m,
    tr: a[4] / m,
    dead: all ? dead / all : 1,
    n,
    area,
    full: area / (Math.PI * s.radius * s.radius),
    blue: col[2] / (col[1] || 1),
    light: n ? Math.log(col[1] / 0.062) + (a[3] / m) * 0.8 : 0,
  });
}

function round(s) {
  const A = s.pts,
    c = new Float32Array(8);
  let t = 0;
  for (let i = 0; i < A.length; i += 3) {
    const x = A[i] - s.root[0],
      z = A[i + 2] - s.root[2];
    if (Math.hypot(x, z) < s.radius * 0.3) continue;
    c[((Math.atan2(z, x) + Math.PI) / (Math.PI / 4)) & 7]++;
    t++;
  }
  let e = 0;
  for (const v of c) e += Math.min(v, t / 8);
  return t ? e / t : 0;
}

export function gather(G) {
  const ferns = [],
    palms = [],
    seen = new Map();
  for (const p of G.orig) {
    const s = p.s;
    if (
      s.litter ||
      s.stump ||
      s.patch ||
      s.pot ||
      s.host ||
      p.added ||
      p.event ||
      s.comp ||
      !s.groups?.length ||
      s.nSpray ||
      s.bloom > 0.05 ||
      (s.above ?? 0) > 0.5
    )
      continue;
    const lean = Math.hypot(s.lean[0], s.lean[1]) / Math.max(0.1, s.radius);
    if (s.kind === 'fern' && s.species === 'fern') {
      if (
        s.height < 0.4 ||
        s.height > 1.3 ||
        s.tris < 1800 ||
        s.tris > 65000 ||
        lean > 0.4 ||
        s.radius > s.height * 1.6 ||
        s.radius < s.height * 0.55
      )
        continue;
      const nm = namesOf(s),
        fine = /regrown/.test(nm) || (!!s.x && s.tris > 8000);
      if (!fine && !s.stamped && s.nInst < 5) continue;
      if (s.stamped) {
        const c = seen.get(nm) || 0;
        if (c >= 1) continue;
        seen.set(nm, c + 1);
      }
      const rd = round(s);
      if (rd < (fine ? 0.5 : 0.6)) continue;
      const L = lookOf(G, s);
      if (L.n < 20 || L.dead > 0.06) continue;
      ferns.push({
        s,
        id: p.id,
        taxon: TAXA.exec(nm)?.[1] || s.taxon || '',
        fine,
        airy: /regrown-(doorway|opening)/.test(nm),
        hall: s.root[2] > -9,
        round: rd,
        ...L,
      });
    } else if (
      (s.kind === 'palm' || s.kind === 'treefern') &&
      s.height > 2.4 &&
      s.tris > 8000 &&
      s.tris < 70000 &&
      lean < 0.35
    )
      palms.push({ s, id: p.id, round: round(s), lean });
  }
  return { ferns, palms };
}
