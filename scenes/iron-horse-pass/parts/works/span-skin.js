//
//
//
const CHORD = new Set(['chord', 'tie', 'stringer']);
const MAIN = new Set(['post', 'batter', 'endpost', 'raker', 'thrust', 'leg', 'column']);
const FILL = new Set([
  'brace',
  'sway',
  'girt',
  'sash',
  'strut',
  'knee',
  'strain',
  'counter',
  'web',
  'lateral',
  'swayframe',
  'diagonal',
  'stud',
  'block',
  'chock',
]);

export function orderOf(p) {
  const role = p.role,
    w = 2 * Math.max(p.hy, p.hz);
  if (p.pri) return 2;
  if (p.rib) {
    if (p.sec) return 0;
    //
    if (p.lam || p.arc || CHORD.has(role)) return 2;
    if (role === 'counter' || role === 'lateral' || role === 'swayframe') return 0.5;
    return FILL.has(role) || MAIN.has(role) ? 1 : 2;
  }
  if (p.sec) return p.main1 ? 1 : 0;
  if (CHORD.has(role)) return 2;
  if (MAIN.has(role)) return w > 0.55 || role === 'raker' || role === 'thrust' ? 2 : 1;
  if (p.main1) return 1;
  if (role === 'diagonal') return 1;
  if (FILL.has(role) || p.flat) return w > 0.6 ? 1 : 0;
  return w > 0.6 ? 1 : 0.5; //
}

//
//
const FAM = [
  [1.0, -0.25, 0.35, 0.2], //
  [1.14, -0.08, 0.3, -0.3], //
  [1.04, 0.45, -0.7, 0], //
  [0.76, -0.2, 0.2, 0.3], //
  [0.92, 0.32, -0.45, -0.2], //
  [1.0, -0.32, 0.4, 0.6], //
  [0.86, 0.05, 0.05, -0.5], //
  [1.06, -0.15, 0.3, 0.1], //
];
/*                                                                                                */
export function familyOf(r, lot, ord, free = 0) {
  const u = (r * 0.8 + lot * 0.4) % 1;
  const F = FAM[Math.min(FAM.length - 1, Math.floor(u * FAM.length))];
  //
  const k0 = ord > 2 ? 0.5 : ord >= 2 ? 0.6 : ord >= 1 ? 0.9 : 1,
    k = k0 + (1.15 - k0) * free;
  const sv = ord >= 2 && !free ? Math.max(-0.25, Math.min(F[1], 0.15)) : F[1];
  return [1 + (F[0] - 1) * k, sv * k, F[2] * k, F[3] * k];
}

/*                                                                                 */
export function forged(p, K, SHAPE) {
  if (p.lineside || p.track || p.tpl || p.wtpl || p.xi || p.traceOnly || p.hang || p.skin !== undefined) return false;
  if (!(p.s > K.T0 - 30 && p.s < K.T1 + 10)) return false;
  if (p.c[1] - K.Y(p.s) < -24) return false;
  const s = p.shape;
  return (
    s === SHAPE.TIE ||
    s === SHAPE.BOX ||
    s === SHAPE.ROD ||
    s === SHAPE.CASTING ||
    s === SHAPE.BOLT ||
    s === SHAPE.NUT ||
    s === SHAPE.HBOLT
  );
}

/*                                                                                                            */
export function chainPlies(list) {
  const runs = new Map();
  for (const p of list)
    if (p.lam && !p.of) {
      let r = runs.get(p.seed);
      if (!r) runs.set(p.seed, (r = []));
      r.push(p);
    }
  for (const r of runs.values()) {
    r.sort((a, b) => a.lam - b.lam);
    let at = r[0].lam,
      prev = null;
    for (const p of r) {
      if (prev) {
        const gap = Math.hypot(
          p.o[0] - prev.o[0] - prev.ax[0] * prev.L,
          p.o[1] - prev.o[1] - prev.ax[1] * prev.L,
          p.o[2] - prev.o[2] - prev.ax[2] * prev.L,
        );
        at = gap < 0.5 && p.lam > prev.lam ? at + prev.L : p.lam;
      }
      p.lamAt = at;
      prev = p;
    }
  }
}

/*                                                                                      */
export function boltedPlates(list, SHAPE, dot) {
  const G = new Map(),
    key = (x, y, z) => (Math.floor(x / 2) + 512) * 1048576 + (Math.floor(y / 2) + 512) * 1024 + Math.floor(z / 2) + 512;
  for (const p of list)
    if (p.shape === SHAPE.HBOLT || p.shape === SHAPE.BOLT || p.shape === SHAPE.NUT) {
      const k = key(p.o[0], p.o[1], p.o[2]);
      let l = G.get(k);
      if (!l) G.set(k, (l = []));
      l.push(p);
    }
  const out = new Set();
  for (const p of list) {
    if (p.shape !== SHAPE.TIE && p.shape !== SHAPE.BOX) continue;
    const r = p.L / 2 + 0.2;
    let hit = false;
    for (let x = p.c[0] - r; x <= p.c[0] + r + 2 && !hit; x += 2)
      for (let y = p.c[1] - r; y <= p.c[1] + r + 2 && !hit; y += 2)
        for (let z = p.c[2] - r; z <= p.c[2] + r + 2 && !hit; z += 2) {
          const l = G.get(key(x, y, z));
          if (!l) continue;
          for (const b of l) {
            const d = [b.o[0] - p.c[0], b.o[1] - p.c[1], b.o[2] - p.c[2]];
            if (
              Math.abs(dot(d, p.ax)) < p.L / 2 &&
              Math.abs(dot(d, p.ay)) < p.hy + 0.1 &&
              Math.abs(dot(d, p.az)) < p.hz + 0.05
            ) {
              hit = true;
              break;
            }
          }
        }
    if (hit) out.add(p);
  }
  return out;
}
