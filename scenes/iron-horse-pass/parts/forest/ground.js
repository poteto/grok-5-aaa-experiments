import * as __adapt from '../../core/eng/adapt.js';
//
//
import { clamp, ss, Field } from './snoise.js';
import { camera, keyAt } from './vista.js';

//
//
//
export async function steadyGround(ctx) {
  const T = ctx.terrain;
  if (typeof T.baseHeightAt !== 'function' || typeof T.rockAt !== 'function') return ctx;
  const H = T.baseHeightAt;
  let base = null;
  try {
    const g = T.grids,
      land = await import('../terrain/land.js');
    if (g?.[0]?.baseH && land.makeApi)
      base = land.makeApi({ grids: [{ ...g[0], heights: g[0].baseH }, ...g.slice(1)] });
  } catch {
    base = null;
  }
  base = __adapt.ownQueries(ctx, T, base);
  const half = (T.grids?.[0]?.half ?? 256) - 2,
    inside = (x, z) => Math.abs(x) < half && Math.abs(z) < half;
  const waterAt =
    base?.waterAt ||
    (T.waterAt &&
      ((x, z) => {
        const w = T.waterAt(x, z);
        if (!w || typeof w !== 'object' || !inside(x, z)) return w;
        const d = w.y - H(x, z);
        return d > 0 ? { ...w, depth: d } : null;
      }));
  //
  const relief = (x, z) => {
    const cv = T.coverAt?.(x, z);
    if (!cv || (cv.rock || 0) < 0.3) return 0;
    const o = base?.coverAt?.(x, z);
    if (!o) return clamp((cv.rock - 0.4) * 1.5, 0, 1);
    const t = 0.8 * (T.talusAt?.(x, z) || 0);
    //
    let keep = -1;
    for (const key of ['forest', 'soil', 'grass'])
      if ((o[key] || 0) > 0.02) {
        keep = (cv[key] || 0) / o[key];
        break;
      }
    if (keep < 0) {
      if (Math.abs(cv.rock - o.rock) + Math.abs((cv.scree || 0) - (o.scree || 0)) < 1e-4) return 0;
      const os = o.scree || 0,
        tot = o.rock + os,
        now = cv.rock + (cv.scree || 0);
      if (Math.abs(1 - tot) > 0.05) keep = (1 - now) / (1 - tot);
      else return cv.rock > t && t < 0.5 ? cv.rock : clamp(cv.rock - 0.3, 0, 1);
    }
    return clamp(cv.rock - clamp(keep, 0, 1) * o.rock, 0, 1);
  };
  //
  //
  const surfaceAt = (x, z) => {
    const y = H(x, z);
    if (!inside(x, z)) return y;
    const slope = Math.hypot(H(x + 2.5, z) - H(x - 2.5, z), H(x, z + 2.5) - H(x, z - 2.5)) / 5;
    return slope > 0.95 && relief(x, z) > 0.6 - 0.3 * (slope - 0.95) ? y + 1 : y;
  };
  const view = Object.assign(Object.create(T), {
    heightAt: H,
    surfaceAt,
    ...(waterAt ? { waterAt } : {}),
    ...(base?.normalAt ? { normalAt: base.normalAt } : {}),
  });
  return Object.create(ctx, { terrain: { value: view, enumerable: true } });
}

//
//
//
export function clearApron(T, L, shots) {
  if (typeof T.apronAt !== 'function') return null;
  const half = T.grids?.[0]?.half ?? 256,
    C = 2,
    N = Math.round((2 * half) / C);
  const A = new Field(N, half),
    pts = [];
  for (let k = 0; k < N * N; k++) {
    const x = A.cx(k),
      z = A.cz(k),
      a = T.apronAt(x, z) || 0;
    A.d[k] = a;
    if (a > 0.3) pts.push({ k, x, z, y: T.heightAt(x, z) });
  }
  if (!pts.length) return null;
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (const p of pts) {
    x0 = Math.min(x0, p.x);
    x1 = Math.max(x1, p.x);
    z0 = Math.min(z0, p.z);
    z1 = Math.max(z1, p.z);
  }
  const sun = L.SUN_DIR,
    sl = Math.hypot(...sun),
    S3 = [sun[0] / sl, sun[1] / sl, sun[2] / sl],
    hl = Math.hypot(S3[0], S3[2]),
    sx = S3[0] / hl,
    sz = S3[2] / hl,
    rise = S3[1] / hl;
  const lit = (p) => {
    for (let d = 3; d < 900; d *= 1.12) if (T.heightAt(p.x + sx * d, p.z + sz * d) > p.y + 0.6 + rise * d) return false;
    return true;
  };
  const front = L.trainFrontS || ((t) => -130 + 7 * t);
  const near = (x, z, m) => x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m;
  //
  const views = [];
  for (const sh of shots)
    for (let s = 0; s < 6; s++) {
      const c = camera(keyAt(sh, (s + 0.5) / 6)),
        f = front(c.t),
        hits = [],
        rays = [];
      for (let b = 1; b <= 21; b += 2.5) for (const up of [1, 2.2, 3.4, 4.6, 6]) rays.push(L.trackAt(f - b, 0, up));
      for (const b of [-3, -7]) for (const up of [1.5, 3.5]) rays.push(L.trackAt(f - b, 0, up));
      for (const e of rays) {
        const d = [e[0] - c.p[0], e[1] - c.p[1], e[2] - c.p[2]],
          l = Math.hypot(...d);
        const u = d.map((v) => v / l);
        for (let t = l + 3; t < l + 400; t += 1.5) {
          const x = c.p[0] + u[0] * t,
            y = c.p[1] + u[1] * t,
            z = c.p[2] + u[2] * t;
          if (!A.inside(x, z)) break;
          if (T.heightAt(x, z) > y) {
            if (A.at(x, z) > 0.3 || A.at(x - sx * 4, z - sz * 4) > 0.3) hits.push([x, y + 0.5, z]);
            break;
          }
        }
      }
      views.push({ i: sh.i ?? shots.indexOf(sh), sh, c, f, hits });
    }
  const count = {};
  for (const v of views) count[v.i] = (count[v.i] || 0) + v.hits.length;
  //
  const lead = Object.keys(count)
      .map(Number)
      .sort((a, b) => count[b] - count[a])[0],
    focused = count[lead] >= 6;
  const seen = focused ? views.filter((v) => v.i === lead) : [];
  const others = views.filter((v) => !(focused && v.i === lead));
  const hits = seen.flatMap((v) => v.hits);
  //
  const W = new Float32Array(N * N);
  for (const p of pts) {
    let w = 1;
    if (hits.length) {
      let b = 1e9;
      for (const h of hits) b = Math.min(b, (h[0] - p.x) ** 2 + (h[2] - p.z) ** 2);
      w = ss(45, 12, Math.sqrt(b));
    }
    if (w > 0.05 && !lit(p)) w *= 0.1;
    W[p.k] = w;
  }
  const wAt = (x, z) => (A.inside(x, z) ? W[A.idx(x, z)] : 0);
  //
  const backing = (t, list, body) => {
    let s = 0;
    const r = t.radius || 2;
    for (const v of list) {
      const g = v.c.proj(t.x, t.y + t.height * 0.6, t.z);
      if (!g || Math.abs(g.x) > 1.1 || Math.abs(g.y) > 1.1) continue;
      let n = 0;
      const rx = r / g.w / v.c.tw,
        ry = (t.height * 0.4) / g.w / v.c.th;
      for (const b of body ? [2, 8, 14, 20] : [6, 12, 18, 24, 30, 38])
        for (const up of body ? [2, 3.5] : [6, 9, 12, 15]) {
          const e = v.c.proj(...L.trackAt(v.f - b, 0, up));
          if (e && e.w < g.w && Math.abs(e.x - g.x) < rx + 0.02 && Math.abs(e.y - g.y) < ry + 0.03) n++;
        }
      s += n;
    }
    return s;
  };
  const out = { removed: { apron: 0, shade: 0, view: 0 }, kept: 0, cells: pts.length, lead };
  const shadeOf = (t) => {
    //
    let s = 0;
    const r = (t.radius || 1) * 0.9,
      R = Math.ceil(r / C);
    for (let u = 0.25; u <= 1; u += 0.15) {
      const y = t.y + t.height * u;
      for (let d = 0; d < 140; d += C) {
        const x = t.x - sx * d,
          z = t.z - sz * d;
        if ((sx > 0 ? x < x0 : x > x1) || (sz > 0 ? z < z0 : z > z1)) break;
        const yy = y - rise * d,
          g = T.heightAt(x, z);
        if (yy > g) continue;
        for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) s += wAt(x + i * C, z + j * C);
        break;
      }
    }
    return (s * C * C) / Math.max(1, 2 * R + 1); //
  };
  const blocksView = (t) => {
    const h = t.height,
      r = t.radius || 1;
    let n = 0;
    for (const v of seen)
      for (const e of v.hits) {
        const o = v.c.p,
          dx = e[0] - o[0],
          dz = e[2] - o[2],
          l2 = dx * dx + dz * dz,
          u = ((t.x - o[0]) * dx + (t.z - o[2]) * dz) / l2;
        if (u <= 0 || u >= 1) continue;
        const px = o[0] + dx * u - t.x,
          pz = o[2] + dz * u - t.z;
        if (px * px + pz * pz > r * r) continue;
        const yy = o[1] + (e[1] - o[1]) * u - t.y;
        if (yy > 0 && yy < h && ++n >= 3) return true;
      }
    return false;
  };
  return {
    out,
    on: (x, z) => A.inside(x, z) && A.at(x, z) > 0.3,
    test(t) {
      if (t.hero || !near(t.x, t.z, 150)) return false;
      const a = A.inside(t.x, t.z)
        ? Math.max(A.at(t.x, t.z), A.at(t.x + 2, t.z), A.at(t.x - 2, t.z), A.at(t.x, t.z + 2), A.at(t.x, t.z - 2))
        : 0;
      if (a > 0.3) {
        out.removed.apron++;
        return true;
      }
      if (t.skip || t.species === 'log' || t.height < 1.5) return false;
      const sh = shadeOf(t),
        view = blocksView(t);
      if (sh < 12 && !view) return false;
      const back =
        backing(t, others, false) +
        backing(t, others, true) +
        (t.species === 'larch' ? 0 : 0.5 * backing(t, seen, false));
      const cost = sh + (view ? 40 : 0);
      if (back > 0 && cost < 12 + 10 * back) {
        out.kept++;
        return false;
      }
      out.removed[view ? 'view' : 'shade']++;
      return true;
    },
  };
}
