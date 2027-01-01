//
//
//
export const CAP_TAG = 0x5c01;

const cache = new WeakMap();

//
function fanOf(tris) {
  const key = (q) => q.map((v) => Math.round(v * 500)).join(','),
    at = new Map();
  tris.forEach((t, i) => {
    for (const q of t) {
      const k = key(q);
      if (!at.has(k)) at.set(k, []);
      at.get(k).push(i);
    }
  });
  let best = [];
  for (const L of at.values()) if (L.length > best.length) best = L;
  return best.length >= 6 ? best.map((i) => tris[i]) : null;
}

//
export function rolled(model, F) {
  const M = model.mesh,
    P = M.positions,
    N = M.normals,
    I = M.indices;
  let n = 0;
  for (const p of model.parts || []) {
    if (
      p.shipSkin !== 'coverTile' ||
      !p.count ||
      (p.bounds?.max && (p.bounds.max[0] < F.xa - 0.5 || p.bounds.min[0] > F.xa))
    )
      continue;
    for (let i = p.start; i < p.start + p.count; i += 3) {
      const a = I[i] * 3,
        b = I[i + 1] * 3;
      if (P[a] > F.xa - 0.1 || P[a] < F.xa - 0.5 || N[a] > -0.3 || N[a] < -0.995) continue;
      if (Math.abs(N[a] - N[b]) < 1e-3 || Math.hypot(P[a + 1] - F.a[1], P[a + 2] - F.a[2]) > 1.2) continue;
      if (++n >= 24) return true;
    }
  }
  return false;
}

function plate(model, env, smooth) {
  const M = model.mesh,
    P = M?.positions,
    N = M?.normals,
    I = M?.indices;
  if (!P || !N || !I) return null;
  const list = [];
  (env.profile?.flaps || []).forEach((F, n) => {
    if (!(F.xa > 0) || !F.a || rolled(model, F)) return;
    const x0 = F.xa - (F.aft ?? 0.06),
      tris = [];
    for (const p of model.parts || []) {
      if (p.shipSkin || !p.count || (p.bounds?.max && (p.bounds.max[0] < x0 - 0.1 || p.bounds.min[0] > x0 + 0.1)))
        continue;
      for (let i = p.start; i < p.start + p.count; i += 3) {
        const a = I[i] * 3;
        if (N[a] > -0.99 || Math.abs(P[a] - x0) > 0.08) continue;
        const t = [a, I[i + 1] * 3, I[i + 2] * 3].map((k) => [P[k], P[k + 1], P[k + 2]]);
        if (t.every((q) => Math.abs(q[0] - x0) < 0.08 && Math.hypot(q[1] - F.a[1], q[2] - F.a[2]) < 1.5)) tris.push(t);
      }
    }
    const fan = fanOf(tris);
    if (!fan) return;
    const all = fan.flat();
    const mid = (i) => (Math.min(...all.map((q) => q[i])) + Math.max(...all.map((q) => q[i]))) / 2,
      cy = mid(1),
      cz = mid(2);
    const b = new env.Buf(256);
    for (const t of fan) {
      let nrm = [-1, 0, 0];
      if (smooth < 1) {
        //
        const e = t[1].map((v, i) => v - t[0][i]),
          g = t[2].map((v, i) => v - t[0][i]);
        let f = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]];
        const l = (Math.hypot(...f) || 1) * (f[0] > 0 ? -1 : 1);
        f = f.map((v) => v / l);
        const m = [-smooth + f[0] * (1 - smooth), f[1] * (1 - smooth), f[2] * (1 - smooth)],
          ml = Math.hypot(...m);
        nrm = m.map((v) => v / ml);
      }
      //
      b.tri(...t.map((q) => b.vert([q[0] - 0.006, q[1], q[2]], nrm, q[1] - cy, q[2] - cz)));
    }
    list.push({ b, part: env.ownPart('steel', { name: `skin-steel-cap-${F.id || n}`, tag: CAP_TAG, mirror: 'flap' }) });
  });
  return list.length ? env.assemble('skin-steel-caps', list) : null;
}

export function caps(ctx, env, smooth = 1) {
  if (!env.Buf || !env.assemble || !env.ownPart || !(smooth > 0)) return [];
  try {
    const it = (ctx.items || []).find((q) => q.model?.parts?.some((p) => p.shipSkin === 'coverSteel'));
    if (!it) return [];
    const key = it.model.mesh || it.model;
    if (!cache.has(key)) cache.set(key, plate(it.model, env, smooth));
    const m = cache.get(key);
    return m ? [{ id: 'skin-steel-caps', model: m, castShadow: false }] : [];
  } catch (e) {
    console.warn('steel: caps', e);
    return [];
  }
}
