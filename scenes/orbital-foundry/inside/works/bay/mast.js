import { D2R, add, sub, mul, madd, dot, cross, len, dist, norm, lerp, lerp3, clamp } from './geo.js';
const segDist = (p, a, b) => {
  const d = sub(b, a),
    w = sub(p, a),
    u = clamp(dot(w, d) / (dot(d, d) || 1));
  return dist(p, madd(a, d, u));
};
const view = (C) => {
  const f = norm(sub(C.target, C.position)),
    rt = norm(cross(f, C.up || [0, 1, 0])),
    up = cross(rt, f);
  return (p) => {
    const d = sub(p, C.position),
      z = dot(d, f);
    return [dot(d, rt) / z, dot(d, up) / z, z];
  };
};
/*                                                                                                                    */
export function mastPath(H, D, bodies, cams, socks = [], grip) {
  const d = norm(H.dir),
    e0 = madd(H.at, d, -H.len / 2),
    e1 = madd(H.at, d, H.len / 2);
  const [x0, x1] = [...D.rails.x].sort((a, b) => a - b),
    s = H.at[0] < (x0 + x1) / 2 ? -1 : 1,
    rx = s < 0 ? x0 : x1;
  const near = (bodies || []).filter((p) => dist(p, H.at) < 2.2);
  const V = (cams || [])
    .filter(Boolean)
    .map(view)
    .map((v) => {
      const pts = near.map(v).filter((q) => !(q[2] < 0.1)),
        f = new Float64Array(pts.length * 4);
      pts.forEach((q, i) => f.set([q[0], q[1], q[2], 0.16 / q[2]], i * 4));
      return { v, f };
    });
  const offBar = near.filter((p) => !(dist(p, H.at) < H.len / 2 + 0.05 && segDist(p, e0, e1) < 0.2));
  let best = null;
  for (const [free, held] of [
    [e0, e1],
    [e1, e0],
  ]) {
    const o = norm(sub(held, free)),
      pen = grip && dist(grip, held) < dist(grip, free) ? 6 : 0;
    const body = offBar.filter((p) => !(dist(p, held) < 0.22));
    for (const ext of [0.08, 0.25])
      for (const dz of [-1.0, -0.6, -0.3, 0, 0.3, 0.6, 1.0])
        for (const kx of [0, 0.25, -0.15])
          for (const ky of [0.35, 0.6]) {
            const top = add(madd(held, o, ext), [0, -0.1, 0]);
            const fz = clamp(held[2] + dz, D.rails.z0 + 0.1, D.rails.z1 - 0.2);
            if (socks.some((q) => Math.abs(q[0] - rx) < 0.7 && Math.abs(q[2] - fz) < 0.3)) continue;
            const foot = [rx + s * 0.14, D.rails.y - 0.2, fz];
            const knee = add(lerp3(top, foot, ky), [s * kx, 0, 0]);
            if ((knee[0] - rx) * s < 0.1 || (top[0] - rx) * s < 0.08) continue;
            if (socks.some((q) => Math.min(segDist(q, top, knee), segDist(q, knee, foot)) < 0.3)) continue;
            const path = [held, add(madd(held, o, ext), [0, -0.02, 0]), top, knee, foot];
            let cost = pen + (dist(top, knee) + dist(knee, foot)) * 0.5 + Math.abs(kx) * 0.8 + ext * 0.5;
            const segs = [
              [held, top],
              [top, knee],
              [knee, foot],
            ];
            const cap = best ? best.cost : Infinity;
            for (const [a, b] of segs) {
              if (cost >= cap) break;
              const lx = Math.min(a[0], b[0]) - 0.41,
                hx = Math.max(a[0], b[0]) + 0.41,
                ly = Math.min(a[1], b[1]) - 0.41,
                hy = Math.max(a[1], b[1]) + 0.41,
                lz = Math.min(a[2], b[2]) - 0.41,
                hz = Math.max(a[2], b[2]) + 0.41;
              for (const p of body) {
                if (p[0] < lx || p[0] > hx || p[1] < ly || p[1] > hy || p[2] < lz || p[2] > hz) continue;
                const q = segDist(p, a, b);
                if (q < 0.4) cost += (0.4 - q) * 6;
              }
            }
            for (const { v, f } of V)
              for (let i = 1; i <= 8 && cost < cap; i++) {
                const t = i / 9,
                  m = v(t < 0.5 ? lerp3(top, knee, t * 2) : lerp3(knee, foot, t * 2 - 1)),
                  mx = m[0],
                  my = m[1],
                  mz = m[2];
                for (let j = 0; j < f.length; j += 4) {
                  const r = f[j + 3],
                    dx = mx - f[j];
                  if (dx >= r || dx <= -r) continue;
                  const dy = my - f[j + 1];
                  if (dy >= r || dy <= -r || mz > f[j + 2] + 0.1) continue;
                  const dd = Math.hypot(dx, dy);
                  if (dd < r) cost += 0.12 * (1 - dd / r) + 0.04;
                }
              }
            if (!best || cost < best.cost) best = { cost, free, held, path, top, knee, foot, rx, s };
          }
  }
  if (!best) {
    const [free, held] = e0[2] < e1[2] ? [e0, e1] : [e1, e0],
      o = norm(sub(held, free)),
      top = add(madd(held, o, 0.1), [0, -0.1, 0]);
    const foot = [rx + s * 0.14, D.rails.y - 0.2, clamp(held[2] + 0.3, D.rails.z0 + 0.1, D.rails.z1 - 0.2)],
      knee = lerp3(top, foot, 0.5);
    best = {
      free,
      held,
      path: [held, add(madd(held, o, 0.1), [0, -0.02, 0]), top, knee, foot],
      top,
      knee,
      foot,
      rx,
      s,
    };
  }
  return best;
}
