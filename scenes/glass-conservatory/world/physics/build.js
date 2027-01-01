import { ACTS } from './acts/index.js';
import { swept } from './swept.js';

export function gather(parts, id) {
  const mine = parts.filter((p) => p.rig && (p.rig.site === id || p.rig.site?.id === id));
  if (!mine.length) return null;
  const seen = new Map(),
    plants = [],
    out = [];
  let n = 0;
  for (const p of mine) {
    const skin = p.skin || p.geometry.skin;
    if (!skin) continue;
    const first = p.rig.plants[0],
      key = p.rig.group ?? (first ? `${first.id}|${first.nodes[0]?.pts[0]}|${p.rig.plants.length}` : '');
    if (!seen.has(key)) {
      seen.set(key, n);
      plants.push(...p.rig.plants);
      n += p.rig.plants.reduce((s, q) => s + q.nodes.length, 0);
    }
    const off = seen.get(key),
      s = Float32Array.from(skin);
    if (off) for (let i = 0; i < s.length; i += 2) if (s[i] >= 0) s[i] += off;
    const { skin: _, ...geometry } = p.geometry;
    out.push({ name: p.name, mat: p.mat, geometry, skin: s, doubleSided: true });
  }
  return out.length ? { rig: { plants }, parts: out, keys: [] } : null;
}
export async function buildSite(site, seed, built, visits) {
  const make = ACTS[site.act] || ACTS[site.kind];
  if (!make) return null;
  const t0 = performance.now();
  if (built) {
    built = trimRig(built, { center: site.center, radius: site.radius, max: site.maxNodes });
    if (!built.rig.plants.some((p) => p.nodes.some((n) => n.role)) && !site.untagged) built = null;
  }
  let act;
  try {
    act = await make({
      seed: (site.seed ?? seed) >>> 0,
      start: site.start,
      duration: site.duration,
      at: site.at,
      yaw: site.yaw || 0,
      ...(built ? { built } : {}),
      ...(site.view ? { view: site.view } : {}),
      ...(site.opts || {}),
      ...(visits ? { visits } : {}),
    });
  } catch (e) {
    if (!built) throw e;
    console.warn(site.id + ': supplied plants failed, using stand-ins: ' + e);
    return buildSite(site, seed, null, visits);
  }
  if (!act && built) return buildSite(site, seed, null, visits);
  if (!act) return null;
  if (site.dropMax) {
    const m = site.dropMax,
      k = site.dropScale || 1,
      fit = (r) => ((r *= k) < m * 0.7 ? r : m * 0.7 + m * 0.3 * (1 - Math.exp(-(r - m * 0.7) / (m * 0.6))));
    for (let i = 3; i < act.data.drops.length; i += 8) act.data.drops[i] = fit(act.data.drops[i]);
    for (let i = 8; i < (act.data.spray?.length || 0); i += 10) act.data.spray[i] = fit(act.data.spray[i]);
  }
  act.data.meta = {
    id: site.id,
    name: site.name || act.name,
    list: !!site.list,
    wetness: site.wetness,
    ms: Math.round(performance.now() - t0),
    external: !!built,
    ...(site.owned ? { owned: true } : {}),
  };
  if (!built && site.clear) act.data.meta.swept = swept(act, site);
  return { data: act.data, parts: act.parts.map((p) => ({ ...p })) };
}

export function trimRig(built, { center, radius = 1, max = 28, keepRoles = true } = {}) {
  let base = 0;
  const flat = [];
  const len3 = (p) => {
    let s = 0;
    for (let i = 1; i < p.length; i++)
      s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2]);
    return s;
  };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const plants = built.rig.plants.map((p) => ({
    ...p,
    nodes: p.nodes.map((n) => ({ ...n, pts: n.pts.map((q) => Array.from(q)) })),
  }));
  for (const p of plants) {
    p.nodes.forEach((n, k) => {
      if (typeof n.w === 'number') n.w = n.pts.map(() => n.w);
      if (typeof n.r === 'number') n.r = [n.r, n.r];
      if (n.r && n.r.length > 2) n.r = [n.r[0], n.r[n.r.length - 1]];
      if (n.w && n.w.length !== n.pts.length) {
        const w = n.w,
          m = n.pts.length - 1;
        n.w = n.pts.map((_, i) => {
          const f = (i / m) * (w.length - 1),
            a = Math.min(w.length - 2, f | 0);
          return w.length < 2 ? w[0] : w[a] + (w[a + 1] - w[a]) * (f - a);
        });
      }
      const L = len3(n.pts),
        r0 = n.r?.[0] || 0;
      const thick = (n.kind === 'stem' && r0 > 0.025) || n.kind === 'trunk' || n.kind === 'root' || L < 0.01;
      flat.push({ p, n, k, i: base + k, L, thick, d: Math.min(...n.pts.map((q) => dist(q, center))) });
    });
    for (let k = 0; k < p.nodes.length; k++) {
      const e = flat[base + k];
      e.par = e.n.parent >= 0 && e.n.parent < k ? flat[base + e.n.parent] : null;
      if (!e.par) e.n.parent = -1;
    }
    base += p.nodes.length;
  }
  const keep = new Set(),
    take = (e) => {
      for (; e && !e.thick && !keep.has(e); e = e.par) keep.add(e);
    };
  if (keepRoles) for (const e of flat) if (e.n.role) take(e);
  const cand = flat
    .filter((e) => !e.thick && e.d < radius && e.L > 0.06 && (e.n.kind !== 'stem' || e.p.kind === 'vine'))
    .sort((a, b) => a.d - a.L * 0.5 - (b.d - b.L * 0.5));
  for (const e of cand) {
    if (keep.size >= max) break;
    take(e);
  }
  for (const e of flat) {
    if (!keep.has(e)) {
      e.n.fixed = true;
      e.n.segs = 1;
    } else e.n.segs ??= e.n.role ? 5 : 3;
  }
  for (const p of plants) if (!p.nodes.some((n) => n.role) && flat.some((e) => e.n.role)) p.tier ??= 'mid';
  return { ...built, parts: built.parts, rig: { ...built.rig, plants } };
}
