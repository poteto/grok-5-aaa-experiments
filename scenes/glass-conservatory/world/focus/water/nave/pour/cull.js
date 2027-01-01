export const POUR_CULL = { trim: 0.5, spray: 0.6, sprayH: 0.4, margin: 0.03 };

const N = 24;
function hull(toWorld, pts) {
  const a = new Float64Array(pts.length * 3);
  pts.forEach((p, i) => a.set(toWorld(p), i * 3));
  return a;
}
function box(lo, hi) {
  const o = [];
  for (let i = 0; i < 8; i++) o.push([i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]]);
  return o;
}
function drum(x, z, r, y0, y1) {
  const o = [],
    R = r / Math.cos(Math.PI / N);
  for (const y of y1 > y0 ? [y0, y1] : [y0])
    for (let i = 0; i < N; i++) {
      const a = (i * 2 * Math.PI) / N;
      o.push([x + Math.cos(a) * R, y, z + Math.sin(a) * R]);
    }
  return o;
}

export function pourBounds(pour, W, grid, k, jet, at, C = POUR_CULL) {
  const O = W?.options,
    c = W?.churn,
    L = W?.land;
  if (!grid?.origin || !grid.dims || !(grid.dx > 0) || !O || !c || !L || !(k.radius > 0) || !pour?.toWorld) return null;
  const tw = (p) => pour.toWorld(p),
    y = c[1] || 0;
  const lo = [grid.origin[0], y - 0.05, grid.origin[2]],
    hi = grid.origin.map((v, i) => v + grid.dims[i] * grid.dx);
  const fade = k.fade >= 0 ? k.fade : k.radius * 0.45;
  const disc = Math.max(0.45, k.radius - C.trim * Math.min(fade, k.radius));
  const boil = Math.max(0.5, 0.78 * (O.churnW || 0.88));
  const sp = Math.max(0.3, O.splash ?? 1.1) / 1.1,
    spray = 0.32 + (C.spray - 0.32) * sp * sp;
  const H = [
    hull(tw, box(lo, hi)),
    hull(tw, drum(c[0], c[2], disc, y, y)),
    hull(tw, drum(c[0], c[2], boil, y, y + 0.32)),
    hull(tw, drum(L[0], L[2], spray, y, y + 0.12 + (C.sprayH - 0.12) * sp * sp)),
  ];
  if (jet) H.push(hull(tw, box(jet.lo, jet.hi)));
  if (at) H.push(hull((p) => p, drum(at[0], at[2], Math.max(0.45, (k.size || 0.6) * 0.75), at[1], at[1])));
  H.full = H.slice();
  H.full[1] = hull(tw, drum(c[0], c[2], Math.max(disc, k.radius), y, y));
  return H;
}

export function pourOnPath(r) {
  const path = r.spdPath || r.meter?.cameraAt,
    F = r.frameData;
  if (!path || !F) return false;
  let c;
  try {
    c = path(r.time ?? F[139]);
  } catch (e) {
    return false;
  }
  if (!c?.position || !c.target || !(c.fovY > 0)) return false;
  const ex = -(F[0] * F[12] + F[1] * F[13] + F[2] * F[14]),
    ey = -(F[4] * F[12] + F[5] * F[13] + F[6] * F[14]),
    ez = -(F[8] * F[12] + F[9] * F[13] + F[10] * F[14]);
  const p = c.position,
    q = c.target;
  let fx = q[0] - p[0],
    fy = q[1] - p[1],
    fz = q[2] - p[2];
  const l = Math.hypot(fx, fy, fz) || 1;
  fx /= l;
  fy /= l;
  fz /= l;
  const dx = ex - p[0],
    dy = ey - p[1],
    dz = ez - p[2],
    along = dx * fx + dy * fy + dz * fz;
  const side = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - along * along));
  const fov = 2 * Math.atan(1 / F[21]);
  return (
    along > -0.1 && along < 1.5 && side < 0.25 && -F[2] * fx - F[6] * fy - F[10] * fz > 0.995 && fov < c.fovY * 1.02
  );
}

export function pourInView(H, r) {
  return pourSeen(H, r.viewProj) || (!!H.full && pourSeen(H.full, r.viewProj) && !pourOnPath(r));
}

const PL = new Float64Array(16);

export function pourSeen(H, M, margin = POUR_CULL.margin) {
  for (let s = 0; s < 4; s++) {
    const r = s >> 1,
      g = s & 1 ? -1 : 1;
    const a = M[3] + g * M[r],
      b = M[7] + g * M[4 + r],
      c = M[11] + g * M[8 + r],
      d = M[15] + g * M[12 + r];
    const l = Math.hypot(a, b, c);
    if (!(l > 1e-9)) return true;
    PL[s * 4] = a / l;
    PL[s * 4 + 1] = b / l;
    PL[s * 4 + 2] = c / l;
    PL[s * 4 + 3] = d / l + margin;
  }
  for (const h of H) {
    let out = false;
    for (let s = 0; s < 16 && !out; s += 4) {
      out = true;
      for (let i = 0; i < h.length; i += 3)
        if (PL[s] * h[i] + PL[s + 1] * h[i + 1] + PL[s + 2] * h[i + 2] + PL[s + 3] > 0) {
          out = false;
          break;
        }
    }
    if (!out) return true;
  }
  return false;
}
