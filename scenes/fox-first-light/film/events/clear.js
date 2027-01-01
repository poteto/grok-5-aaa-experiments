import { eye, see } from './sight.js';
import { qrot } from './util.js';

const ASP = 16 / 9;
const cache = new WeakMap();

export function allViews(F, step = 0.1) {
  const all = F.shots || [],
    t1 = F.cut?.t1 ?? 20,
    t0 = F.cut?.t0 ?? 0;
  const sig =
    all
      .map((s) => {
        const c = s.at((s.t0 + s.t1) / 2);
        return s.id + s.t0 + c.position.join() + c.target.join() + c.fovY;
      })
      .join('|') + step;
  const hit = cache.get(F);
  if (hit && hit.sig === sig) return hit.v;
  const out = [];
  let hx = 1,
    hz = 0;
  const head = (t) => {
    for (let k = 0; k < 6; k += 0.4)
      for (const q of [t - k, t + k]) {
        const a = F.foxAt(Math.max(0, q - 0.2)),
          b = F.foxAt(q + 0.2),
          dx = b[0] - a[0],
          dz = b[2] - a[2],
          l = Math.hypot(dx, dz);
        if (l > 0.06) return [dx / l, dz / l];
      }
    return [hx, hz];
  };
  all.forEach((s, si) => {
    for (let t = Math.max(s.t0, t0) + 0.02; t < Math.min(s.t1, t1); t += step) {
      const c = F.foxAt(t);
      if (!c) continue;
      [hx, hz] = head(t);
      const v = eye(s.at(t)),
        m = see(v, c);
      if (!m) continue;
      const g = F.height(c[0], c[2]);
      let x0 = 1e9,
        x1 = -1e9,
        y0 = 1e9,
        y1 = -1e9;
      for (const [k, y] of [
        [0.45, 0.1],
        [0.45, -0.1],
        [-0.55, 0.06],
        [-0.55, -0.12],
        [0, 0.13],
        [0.2, -0.25],
        [-0.2, -0.25],
      ]) {
        const q = see(v, [c[0] + hx * k, Math.max(g, c[1] + y), c[2] + hz * k]);
        if (!q) continue;
        x0 = Math.min(x0, q[0]);
        x1 = Math.max(x1, q[0]);
        y0 = Math.min(y0, q[1]);
        y1 = Math.max(y1, q[1]);
      }
      const f = see(v, [c[0], g, c[2]]);
      if (f && c[1] - g < 0.6) y0 = Math.min(y0, f[1]);
      if (x1 < -ASP || x0 > ASP || y1 < -1 || y0 > 1) continue;
      out.push({ v, t, s, si, x0, x1, y0, y1, z: m[2], c, step });
    }
  });
  cache.set(F, { sig, v: out });
  return out;
}

export function overlap(views, pts, pad = 0.04, need = 1) {
  const M = new Map();
  if (!pts.length) return M;
  let cx = 0,
    cy = 0,
    cz = 0;
  for (const p of pts) {
    cx += p[0];
    cy += p[1];
    cz += p[2];
  }
  const C = [cx / pts.length, cy / pts.length, cz / pts.length];
  let R = 0;
  for (const p of pts) R = Math.max(R, Math.hypot(p[0] - C[0], p[1] - C[1], p[2] - C[2]));
  R += pad;
  for (const w of views) {
    const q0 = see(w.v, C);
    if (q0 && q0[2] > R) {
      const e = R / ((q0[2] - R) * w.v.ty);
      if (q0[0] + e < w.x0 || q0[0] - e > w.x1 || q0[1] + e < w.y0 || q0[1] - e > w.y1) continue;
    }
    let nf = 0,
      nb = 0;
    for (const p of pts) {
      const q = see(w.v, p);
      if (!q) continue;
      const e = pad / (q[2] * w.v.ty);
      if (q[0] > w.x0 - e && q[0] < w.x1 + e && q[1] > w.y0 - e && q[1] < w.y1 + e) {
        if (q[2] < w.z - 0.05) {
          if (++nf >= need) break;
        } else nb++;
      }
    }
    if (nf < need && nb < need) continue;
    let o = M.get(w.si);
    if (!o) M.set(w.si, (o = { front: 0, back: 0, first: w.t, s: w.s }));
    if (nf >= need) o.front += w.step;
    else o.back += w.step;
  }
  return M;
}

export const shotIndex = (all, t) => {
  let i = 0;
  while (i < all.length - 1 && t >= all[i + 1].t0 - 1e-7) i++;
  return i;
};

export function blocks(o, si, own, LP) {
  if (o.front > 0.05) return true;
  const s = o.s,
    leap = LP && s.t0 <= LP.impact && s.t1 > LP.impact;
  if (leap) return o.back > 0.3;
  if (si === own - 1 && o.first > s.t1 - 0.8) return false;
  return o.back > 0.6;
}

export function outline(e, f, cell = 0.07) {
  const B = e.bake,
    D = B.D,
    seen = new Set(),
    out = [];
  for (const M of [e.wood, e.snow]) {
    if (!M?.nv) continue;
    const st = Math.max(1, Math.floor(M.nv / 2500));
    for (let i = 0; i < M.nv; i += st) {
      const V = M.V,
        o = (f * B.nb + V[i * 20 + 3]) * 8,
        s = D[o + 3];
      if (s < 0.1) continue;
      const r = qrot([D[o + 4], D[o + 5], D[o + 6], D[o + 7]], [V[i * 20] * s, V[i * 20 + 1] * s, V[i * 20 + 2] * s]);
      const p = [r[0] + D[o], r[1] + D[o + 1], r[2] + D[o + 2]];
      const k = Math.floor(p[0] / cell) + ',' + Math.floor(p[1] / cell) + ',' + Math.floor(p[2] / cell);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(p);
    }
  }
  return out;
}

export function clearShots(F, e) {
  const all = F.shots || [],
    cfg = e.cfg || {};
  const given = Array.isArray(cfg.unseen) ? [cfg.unseen] : [];
  e.hide = given.slice();
  if (!all.length || !e.bake || cfg.unseen === false || cfg.cross === true || !cfg.staged) return e.hide;
  const own = shotIndex(all, e.at),
    V = allViews(F);
  const lift = (p) => p[1] - F.height(p[0], p[2]) > 0.08;
  const pre = outline(e, 0).filter(lift),
    post = outline(e, e.bake.N - 1).filter(lift);
  const need = 2,
    ids = [];
  const A = overlap(
      V.filter((w) => w.si < own),
      pre,
      0.02,
      need,
    ),
    Z = overlap(
      V.filter((w) => w.si > own),
      post,
      0.02,
      need,
    );
  for (const [si, o] of [...A, ...Z])
    if (blocks(o, si, own, F.leap)) {
      const s = all[si];
      e.hide.push([si === 0 ? -1e9 : s.t0, si === all.length - 1 ? 1e9 : s.t1]);
    }
  for (const s of all) {
    const m = (s.t0 + s.t1) / 2;
    if (e.hide.some((h) => m >= h[0] && m < h[1])) ids.push(s.id);
  }
  if (ids.length) e.stats.leftOut = ids;
  else delete e.stats.leftOut;
  return e.hide;
}
