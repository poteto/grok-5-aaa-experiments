import { TAU, add, mul, cross, norm, mix, DensityGrid, aoDirs, integrateCurve, emitTentacle } from './util.js';

export function hexRings(rng, counts, q0, q1) {
  const out = [];
  counts.forEach((n, ci) => {
    const q = mix(q0, q1, counts.length === 1 ? 0 : ci / (counts.length - 1));
    const off = (ci % 2) * 0.5 + (ci > 2 ? 0.25 * (ci % 3) : 0);
    for (let i = 0; i < n; i++) {
      const th = ((i + off) / n) * TAU + (rng.next() - 0.5) * 0.3 * (TAU / n);
      out.push({ q: q + (rng.next() - 0.5) * 0.04, th, cycle: ci, k: ci });
    }
  });
  return out;
}

export function tentacleCurve(base, up, out, L, sList, o) {
  const sideDir = norm(cross(up, out));
  const dir0 = norm(add(mul(up, Math.cos(o.lean0)), mul(out, Math.sin(o.lean0))));
  const dir1 = norm(add(dir0, mul(sideDir, o.lean1 || 0)));
  const curlPow = o.curlPow || 0,
    wigF = o.wigF || 1.5,
    wigP = o.wigP || 0;
  return integrateCurve(base, dir1, L, sList, (s, T, w) => {
    const outward = o.curl * (curlPow ? Math.pow(s, curlPow) * (curlPow + 1) : 1);
    const wig = o.wig ? o.wig * Math.sin(s * Math.PI * wigF + wigP) : 0;
    const lat = (o.lat || 0) + (o.latWig ? o.latWig * Math.cos(s * Math.PI * 1.3 + wigP * 1.7) : 0);
    let lx = T[1] * sideDir[2] - T[2] * sideDir[1],
      ly = T[2] * sideDir[0] - T[0] * sideDir[2],
      lz = T[0] * sideDir[1] - T[1] * sideDir[0];
    const ll = Math.hypot(lx, ly, lz) || 1;
    lx /= ll;
    ly /= ll;
    lz /= ll;
    const ow = outward + wig;
    w[0] = sideDir[0] * ow + lx * lat;
    w[1] = sideDir[1] * ow + ly * lat;
    w[2] = sideDir[2] * ow + lz * lat;
  });
}

export function bakeCrownAO(tents, o = {}) {
  let mn = [1e9, 1e9, 1e9],
    mx = [-1e9, -1e9, -1e9];
  for (const t of tents)
    for (const p of t.pts)
      for (let k = 0; k < 3; k++) {
        mn[k] = Math.min(mn[k], p[k]);
        mx[k] = Math.max(mx[k], p[k]);
      }
  const cell = o.cell || 0.012;
  mn = mn.map((v) => v - cell * 3);
  mx = mx.map((v) => v + cell * 3);
  const G = new DensityGrid(mn, mx, cell);
  for (const t of tents)
    for (let i = 1; i < t.pts.length; i++)
      G.segment(t.pts[i - 1], t.pts[i], (t.rad[i - 1] + t.rad[i]) * 0.5, o.density || 1);
  if (o.extra) o.extra(G);
  const dirs = aoDirs(o.dirs || 14);
  const maxD = o.maxDist || 0.12;
  const every = o.every || 1;
  for (const t of tents) {
    const n = t.pts.length;
    const ao = new Array(n);
    for (let i = 0; i < n; i++) {
      if (i % every === 0 || i === n - 1)
        ao[i] = (o.fast ? G.visibilityFast : G.visibility).call(
          G,
          t.pts[i],
          dirs,
          maxD,
          o.floorY ? o.floorY(t.pts[i]) : -1e9,
        );
    }
    if (every > 1)
      for (let i = 0; i < n; i++) {
        if (ao[i] !== undefined) continue;
        const a = i - (i % every),
          b = Math.min(a + every, n - 1);
        ao[i] = mix(ao[a], ao[b], (i - a) / (b - a));
      }
    t.ao = ao;
  }
  return G;
}

export function emitCrown(kit, rig, tents, parentIndex) {
  const sorted = tents.slice().sort((a, b) => a.th - b.th);
  for (const t of sorted) {
    const ids = rig.reserve(t.pts.length);
    t.parent = ids[parentIndex ?? ids.length - 1];
    t.ids = emitTentacle(kit, t);
  }
}
