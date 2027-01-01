import { timelineOf } from '../../physics/xtr-performed.js';

import { reefField } from '../corals/placement.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

function segmentClear(F, a, b, skip) {
  const dx = a[0] - b[0],
    dy = a[1] - b[1],
    dz = a[2] - b[2],
    L = Math.hypot(dx, dy, dz) || 1,
    ix = dx / L,
    iy = dy / L,
    iz = dz / L,
    q = [0, 0, 0];
  for (let t = skip, i = 0; i < 120 && t < L - 0.3; i++) {
    q[0] = b[0] + ix * t;
    q[1] = b[1] + iy * t;
    q[2] = b[2] + iz * t;
    if (q[1] > F.ceiling) {
      if (iy >= 0) return true;
      t += (q[1] - F.ceiling) / -iy + 0.01;
      continue;
    }
    const s0 = F.sub(q);
    if (s0 > 2.2) {
      t += s0 - 2.0;
      continue;
    }
    if (s0 < 0.02) return false;
    const s = F.split ? Math.min(s0, F.coral(q)) : F.sdf(q);
    if (s < 0.02) return false;
    t += Math.max(s * 0.9, 0.06);
  }
  return true;
}

export function crestField(ctx, F, cfg, place) {
  const { shared } = ctx,
    RF = reefField(ctx, place);
  if (!RF.real) return null;
  const T = F.duration,
    camAt = timelineOf(shared.timeline || undefined).camera,
    nb = F.bodyCount();
  const view = (t) => {
    const c = camAt(Math.min(t, T - 1e-3)),
      d = [0, 1, 2].map((i) => c.target[i] - c.position[i]),
      l = Math.hypot(...d) || 1,
      f = d.map((v) => v / l);
    const hl = Math.hypot(f[0], f[2]) || 1,
      r = [-f[2] / hl, 0, f[0] / hl],
      u = [-r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1]];
    const ty = Math.tan(((c.fovY || 50) * Math.PI) / 360);
    return { t, p: Array.from(c.position), f, r, u, ty, tx: (ty * 16) / 9 };
  };
  const proj = (v, x, y, z) => {
    const a = x - v.p[0],
      b = y - v.p[1],
      c = z - v.p[2],
      d = a * v.f[0] + b * v.f[1] + c * v.f[2];
    if (d < 0.5) return null;
    return [(a * v.r[0] + b * v.r[1] + c * v.r[2]) / d / v.tx, (a * v.u[0] + b * v.u[1] + c * v.u[2]) / d / v.ty, d];
  };
  let shots = (timelineOf(shared.timeline || undefined).shots || []).filter((s) => s.end > s.start);
  if (!shots.length) shots = [{ start: 0, end: T }];
  const views = [],
    guard = [];
  shots.forEach((s, i) => {
    const len = s.end - s.start,
      n = Math.min(8, Math.max(3, Math.round(len / 2.2)));
    for (let k = 0; k < n; k++) views.push({ ...view(s.start + ((k + 0.5) / n) * len), shot: i });
  });
  const gstep = Math.max(0.4, T / 240);
  for (let t = gstep / 2; t < T; t += gstep) {
    const v = view(t);
    v.m = [];
    for (let b = 0; b < nb; b++) {
      const B = F.bodyFrame(b, t),
        q = proj(v, ...B.p);
      if (q && Math.abs(q[0]) < 1.5 && Math.abs(q[1]) < 1.5) v.m.push({ q, R: (B.span || 3.6) * 0.5 });
    }
    guard.push(v);
  }
  const track = [];
  for (let b = 0; b < nb; b++) for (let t = 0; t < T; t += Math.max(0.5, T / 200)) track.push(F.bodyFrame(b, t));
  const gap = (x, y, z) => {
    let g = 9;
    for (const B of track) {
      const dx = x - B.p[0],
        dy = y - B.p[1],
        dz = z - B.p[2],
        h = (B.span || 3.6) * 0.5;
      if (Math.abs(dx) > 10 || Math.abs(dz) > 10) continue;
      const s = clamp(dx * B.r[0] + dy * B.r[1] + dz * B.r[2], -h, h);
      g = Math.min(g, Math.hypot(dx - B.r[0] * s, dy - B.r[1] * s, dz - B.r[2] * s));
    }
    return g;
  };
  const near = cfg.minCamDist,
    far = Math.max(cfg.maxCamDist, near + 2),
    sweet = near + 3.5;
  const crowds = (x, y, z, h, rad) => {
    for (const v of guard) {
      const q = proj(v, x, y + h * 0.55, z);
      if (!q) continue;
      const ry = (h * 0.5) / q[2] / v.ty,
        rx = (rad + h * 0.2) / q[2] / v.tx;
      if (Math.abs(q[0]) > 1.05 + rx || Math.abs(q[1]) > 1.05 + ry) continue;
      if (q[2] < near * 0.82 || (q[2] < near * 1.25 && q[1] < -0.9)) return true;
      for (const { q: m, R } of v.m) {
        if (q[2] > m[2] + 6) continue;
        const mx = (R * 0.9) / m[2] / v.tx + rx * 0.6 + 0.01,
          my = (R * 0.45) / m[2] / v.ty + ry * 0.8 + 0.01;
        if (Math.abs(q[0] - m[0]) < mx && Math.abs(q[1] - m[1]) < my) return true;
      }
    }
    return false;
  };
  const Q = [0, 0, 0];
  const topAt = (x, z) => {
    const s = RF.surface(x, z);
    if (!s || !Number.isFinite(s.y)) return null;
    let y = s.y + 2.2;
    Q[0] = x;
    Q[2] = z;
    for (let i = 0; i < 40 && y > s.y; i++) {
      Q[1] = y;
      const d = RF.sdf(Q);
      if (d < 0.03) break;
      y -= Math.max(d, 0.05);
    }
    return { y: Math.max(y, s.y), bed: s.y, sand: s.kind === 'sand' ? 1 : s.sand || 0 };
  };
  const xs = views.map((v) => v.p[0]),
    zs = views.map((v) => v.p[2]),
    pad = far + 6;
  const X0 = Math.min(...xs) - pad,
    X1 = Math.max(...xs) + pad,
    Z0 = Math.min(...zs) - pad,
    Z1 = Math.max(...zs) + pad;
  const cell = Math.max(0.5, Math.sqrt(((X1 - X0) * (Z1 - Z0)) / 9000)),
    nx = Math.ceil((X1 - X0) / cell) + 1,
    nz = Math.ceil((Z1 - Z0) / cell) + 1;
  const H = new Float32Array(nx * nz).fill(-1e3),
    rock = new Uint8Array(nx * nz);
  let hi = -1e3;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const t = topAt(X0 + i * cell, Z0 + j * cell);
      if (!t) continue;
      H[j * nx + i] = t.y;
      rock[j * nx + i] = t.sand > 0.35 ? 0 : 1;
      hi = Math.max(hi, t.y);
    }
  RF.ceiling = hi + 3;
  const top = (x, z) => {
    const i = Math.round((x - X0) / cell),
      j = Math.round((z - Z0) / cell);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1e3 : H[j * nx + i];
  };
  const outer = { ...RF, sub: RF.sdf };
  const clear = (c, x, y, z) => {
    for (let i = 2; i < 15; i++) {
      const k = i / 16;
      if (c[1] + (y - c[1]) * k < top(c[0] + (x - c[0]) * k, c[2] + (z - c[2]) * k) - 0.3) return false;
    }
    return true;
  };
  const behind = (c, x, y, z) => {
    const l = Math.hypot(x - c[0], y - c[1], z - c[2]),
      dx = (x - c[0]) / l,
      dy = (y - c[1]) / l,
      dz = (z - c[2]) / l;
    for (let m = 0.8; m < 10; m += 0.7) if (top(x + dx * m, z + dz * m) > y + dy * m) return clamp((m - 2) / 7);
    return 1;
  };
  const skyAt = (c, p) => {
    const l = Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]),
      to = (m) => [0, 1, 2].map((i) => p[i] + ((p[i] - c[i]) / l) * m);
    return segmentClear(RF, to(9), p, 0.7) ? 1 : segmentClear(RF, to(4), p, 0.7) ? 0.5 : 0;
  };
  const seen = (x, y, z, h, fine, only = -1) => {
    const per = new Float32Array(views.length);
    let sky = 0,
      w = 0,
      sum = 0,
      best = 0;
    views.forEach((v, i) => {
      if (only >= 0 && v.shot !== only) return;
      const q = proj(v, x, y + h * 0.6, z);
      if (!q || q[2] < near || q[2] > far || Math.abs(q[0]) > 0.85 || Math.abs(q[1]) > 0.82) return;
      if (!clear(v.p, x, y + h * 0.7, z)) return;
      let s;
      if (fine) {
        const a = [x, y + h * 0.8, z],
          b = [x, y + h * 0.5, z];
        if (!segmentClear(RF, v.p, a, 0.3)) return;
        const low = segmentClear(RF, v.p, b, 0.3);
        s = (0.55 * skyAt(v.p, a) + (low ? 0.45 * skyAt(v.p, b) : 0)) * (low ? 1 : 0.7);
      } else s = 0.6 * behind(v.p, x, y + h * 0.85, z) + 0.4 * behind(v.p, x, y + h * 0.55, z);
      const k = 1.3 * Math.exp(-Math.max(0, q[2] - sweet) / 2.5) * (1 - 0.5 * clamp((Math.abs(q[0]) - 0.6) / 0.3));
      per[i] = k * (0.15 + s * s);
      sky += s * k;
      w += k;
      sum += per[i];
      if (per[i] > per[best]) best = i;
    });
    return { per, sky: w ? sky / w : 0, w, sum, best };
  };
  const grid = [];
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      if (!rock[j * nx + i]) continue;
      const x = X0 + i * cell,
        z = Z0 + j * cell,
        y = H[j * nx + i] - 0.15;
      let ring = 0;
      for (let k = 0; k < 8; k++)
        ring += Math.max(y - 4, top(x + Math.cos(k * 0.785) * 2, z + Math.sin(k * 0.785) * 2)) / 8;
      if (y - ring >= -0.5) grid.push({ x, y, z, crest: y - ring });
    }
  const budget = Math.max(30, Math.min(90, Math.round(450 / shots.length)));
  const byShot = shots.map((_, sh) => {
    const L = [];
    for (const c of grid) {
      const S = seen(c.x, c.y, c.z, 1.3, false, sh);
      if (S.w && S.sky > 0.05) L.push([S.sum * (0.7 + 0.5 * clamp(c.crest)), c]);
    }
    L.sort((a, b) => b[0] - a[0]);
    const out = [],
      tried = [];
    for (const [, c] of L) {
      if (tried.length >= budget) break;
      if (tried.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 0.7)) continue;
      tried.push(c);
      const t = topAt(c.x, c.z);
      if (!t) continue;
      const y = Math.max(t.bed, t.y - 0.12),
        g = gap(c.x, y + 1.2, c.z);
      if (g < 1.0) continue;
      const S = seen(c.x, y, c.z, 1.3, true, sh);
      if (!S.w) continue;
      const v = views[S.best],
        q = proj(v, c.x, y + 0.8, c.z);
      if (!q) continue;
      out.push({ x: c.x, y, z: c.z, g, ...S, v, q, sh, merit: S.sum * (1 + 0.6 * clamp((4.5 - g) / 3)) });
    }
    return out.sort((a, b) => b.merit - a.merit);
  });
  const taken = [],
    placed = [];
  const rank = (sh, apart = 1.4) =>
    (byShot[sh] || []).filter(
      (c) =>
        !c.dead &&
        taken.every((o) => Math.hypot(o[0] - c.x, o[2] - c.z) > apart) &&
        placed.every((o) => {
          if (o.sh !== sh) return true;
          const q = proj(c.v, o.x, o.y + 0.8, o.z);
          return !q || Math.abs(q[0] - c.q[0]) > 0.22;
        }),
    );
  const take = (c) => {
    taken.push([c.x, c.y, c.z]);
    placed.push(c);
  };
  return { byShot, shots: shots.length, rank, take, taken, placed, crowds, gap, seen, topAt, outer, RF, F, views };
}
