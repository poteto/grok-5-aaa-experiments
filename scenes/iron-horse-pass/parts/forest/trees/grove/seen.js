export async function filmViews(per = 6, every = 0) {
  let m = null;
  try {
    m = await (every ? import('../../../../shots.js') : import('../../../../vista/stage.js'));
  } catch {
    return [];
  }
  const list = m.FILM_SHOTS || m.SHOTS || [],
    cam = m.filmCamera || m.shotCamera;
  if (typeof cam !== 'function') return [];
  const out = [];
  list.forEach((S, i) => {
    if (!(S.t1 > S.t0)) return;
    const cams = [];
    if (every) per = Math.min(120, Math.max(per, Math.ceil((S.t1 - S.t0) / every) + 1));
    for (let k = 0; k < per; k++) {
      const t = S.t0 + 0.03 + ((S.t1 - S.t0 - 0.06) * k) / (per - 1);
      try {
        const c = cam(t);
        if (!c?.position || !c.target) continue;
        const p = Array.from(c.position),
          q = Array.from(c.target),
          fov = c.fovY || S.fov || 40;
        let f = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
        const l = Math.hypot(...f) || 1;
        f = f.map((v) => v / l);
        let r = [-f[2], 0, f[0]];
        const rl = Math.hypot(...r) || 1;
        r = r.map((v) => v / rl);
        const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]],
          th = Math.tan((fov * Math.PI) / 360);
        cams.push({ t, p, q, fov, f, r, u, th, ps: 486 / th });
      } catch {}
    }
    if (cams.length) out.push({ i, t0: S.t0, t1: S.t1, cams });
  });
  return out;
}

export function pxOf(c, x, y, z, H, margin = 0) {
  const dx = x - c.p[0],
    dy = y + H * 0.5 - c.p[1],
    dz = z - c.p[2],
    d = dx * c.f[0] + dy * c.f[1] + dz * c.f[2];
  if (d < 1) return 0;
  const m = H * 0.5 + margin * d;
  if (Math.abs(dx * c.r[0] + dz * c.r[2]) > (d * c.th * 16) / 9 + m) return 0;
  if (Math.abs(dx * c.u[0] + dy * c.u[1] + dz * c.u[2]) > d * c.th + m) return 0;
  return (H * c.ps) / Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function survey(views, trees, min) {
  const best = new Float32Array(trees.length),
    hits = [];
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    for (const S of views) {
      let b = 0,
        bc = null;
      for (const c of S.cams) {
        const s = pxOf(c, t.x, t.y, t.z, t.height, 0.05);
        if (s > b) {
          b = s;
          bc = c;
        }
      }
      if (b > best[i]) best[i] = b;
      if (b > min) {
        const mid = S.cams[S.cams.length >> 1],
          c = pxOf(mid, t.x, t.y, t.z, t.height, 0.05) > min * 0.7 ? mid : bc;
        const dx = c.p[0] - t.x,
          dy = c.p[1] - t.y - t.height * 0.5,
          dz = c.p[2] - t.z;
        hits.push({ i, s: b, az: Math.atan2(dz, dx), el: Math.atan2(dy, Math.hypot(dx, dz)), shot: S.i });
      }
    }
  }
  return { best, hits };
}

export function shotKeys(S, F, st, R, small, hid) {
  const N = F.length / st,
    keys = new Int16Array(N).fill(-1),
    cams = S.cams;
  for (let i = 0; i < N; i++) {
    if (hid && hid[i]) continue;
    const o = i * st,
      h = F[o + 3],
      x = F[o],
      y = F[o + 1] + h * 0.5,
      z = F[o + 2],
      m = h * 0.6 + R[i] + 2;
    let best = 1e9,
      sum = 0,
      cnt = 0;
    for (let q = 0; q < cams.length; q += q === cams.length - 2 ? 1 : 2) {
      const c = cams[q],
        dx = x - c.p[0],
        dy = y - c.p[1],
        dz = z - c.p[2],
        d = Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz));
      const f = dx * c.f[0] + dy * c.f[1] + dz * c.f[2],
        e = m + 3 + 0.06 * Math.max(f, 0);
      if (f < -e) continue;
      if (
        Math.abs(dx * c.r[0] + dz * c.r[2]) > (f * c.th * 16) / 9 + e * 1.4 ||
        Math.abs(dx * c.u[0] + dy * c.u[1] + dz * c.u[2]) > f * c.th + e * 1.2
      )
        continue;
      sum += d;
      cnt++;
      if (d < best) best = d;
    }
    if (cnt) {
      const d = 0.5 * (best + sum / cnt);
      keys[i] = Math.min(511, (Math.log2(d) * 40) | 0) + ((h * cams[0].ps) / d < small ? 512 : 0);
    }
  }
  return keys;
}
export function vpOf(c) {
  if (c.vp) return c.vp;
  const m = new Float32Array(16),
    sx = 1 / ((c.th * 16) / 9),
    sy = 1 / c.th;
  for (let i = 0; i < 3; i++) {
    m[i * 4] = c.r[i] * sx;
    m[i * 4 + 1] = c.u[i] * sy;
    m[i * 4 + 3] = c.f[i];
  }
  return (c.vp = m);
}
export function shotNear(path, p, f, th) {
  let best = null,
    bs = 1;
  for (const S of path) {
    const C = S.cams;
    for (let k = 0; k < C.length; k++) {
      const a = C[k],
        b = C[Math.min(k + 1, C.length - 1)];
      const ex = b.p[0] - a.p[0],
        ey = b.p[1] - a.p[1],
        ez = b.p[2] - a.p[2],
        L = ex * ex + ey * ey + ez * ez;
      const qx = p[0] - a.p[0],
        qy = p[1] - a.p[1],
        qz = p[2] - a.p[2];
      const u = L > 1e-8 ? Math.min(1, Math.max(0, (qx * ex + qy * ey + qz * ez) / L)) : 0;
      const d = Math.hypot(qx - ex * u, qy - ey * u, qz - ez * u);
      if (d > 5) continue;
      const gx = a.f[0] + (b.f[0] - a.f[0]) * u,
        gy = a.f[1] + (b.f[1] - a.f[1]) * u,
        gz = a.f[2] + (b.f[2] - a.f[2]) * u;
      const ang = Math.acos(Math.min(1, (gx * f[0] + gy * f[1] + gz * f[2]) / (Math.hypot(gx, gy, gz) || 1)));
      const t0 = a.th + (b.th - a.th) * u,
        z = th / t0 - 1;
      const s = Math.max(d / 5, ang / (0.04 * t0 + 0.004), z > 0 ? z / 0.03 : -z / 0.5);
      if (s < bs) {
        bs = s;
        best = S;
      }
    }
  }
  return best;
}
