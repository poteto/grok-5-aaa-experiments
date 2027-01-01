export function seen(cam, heightAt, nx = 32, ny = 24, reach = 60) {
  const out = [];
  if (!cam?.position || !cam.target) return out;
  const P = cam.position,
    f = [0, 1, 2].map((i) => cam.target[i] - P[i]),
    fl = Math.hypot(...f) || 1;
  for (let i = 0; i < 3; i++) f[i] /= fl;
  let r = [-f[2], 0, f[0]];
  const rl = Math.hypot(r[0], r[2]) || 1;
  r = r.map((v) => v / rl);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const ty = Math.tan(((cam.fovY || 40) * Math.PI) / 360),
    tx = ty * (cam.aspect || 16 / 9);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const a = (((i + 0.5) / nx) * 2 - 1) * tx,
        b = (1 - ((j + 0.5) / ny) * 2) * ty;
      const d = [0, 1, 2].map((k) => f[k] + r[k] * a + u[k] * b),
        dl = Math.hypot(...d);
      for (let k = 0; k < 3; k++) d[k] /= dl;
      if (d[1] > -0.01) continue;
      for (let t = 1; t < reach; t += 0.1 + t * 0.02) {
        const x = P[0] + d[0] * t,
          y = P[1] + d[1] * t,
          z = P[2] + d[2] * t;
        if (y < -0.5) break;
        if (y <= heightAt(x, z)) {
          out.push({ x, z, y, foot: (t * 2 * ty) / 1080, dir: [d[0], d[2]] });
          break;
        }
      }
    }
  return out;
}

export function filmViews(E, heightAt) {
  const out = [];
  try {
    for (const s of E.layout?.shots || [])
      for (const c of [s.from, s.mid, s.to]) {
        if (!c?.position) continue;
        const pts = seen(c, heightAt).filter((p) => p.foot < 0.03);
        for (const p of pts) {
          p.shot = s.name;
          out.push(p);
        }
      }
  } catch {}
  return out;
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function viewOf(cam, tanY, aspect, outH, bias = 0) {
  const P = cam.position,
    f = cam.fwd,
    r = cam.right,
    u = cam.up,
    tanX = tanY * aspect;
  const plane = (a, s, t) => {
    const n = [0, 1, 2].map((i) => f[i] * t + a[i] * s),
      l = Math.hypot(...n);
    return [n[0] / l, n[1] / l, n[2] / l, -dot(n, P) / l];
  };
  return {
    pos: [P[0], P[1], P[2]],
    fwd: [f[0], f[1], f[2]],
    pixelAngle: (2 * tanY) / outH,
    bias,
    planes: [
      plane(r, 1, tanX),
      plane(r, -1, tanX),
      plane(u, 1, tanY),
      plane(u, -1, tanY),
      [f[0], f[1], f[2], -dot(f, P)],
    ],
  };
}

export function screenRect(cam, boxes, sizeOf, w, h, reach = Infinity) {
  const P = cam.position,
    f = cam.fwd,
    r = cam.right,
    u = cam.up,
    near = 0.05;
  let x0 = 1,
    y0 = 1,
    x1 = -1,
    y1 = -1;
  for (const b of boxes) {
    const s = sizeOf(b.l),
      bx = b.x * s - P[0],
      bz = b.y * s - P[2];
    if (
      reach < Infinity &&
      Math.hypot(Math.max(bx, 0, -bx - s), Math.max(b.lo - P[1], 0, P[1] - b.hi), Math.max(bz, 0, -bz - s)) > reach
    )
      continue;
    let front = 0,
      back = 0,
      a0 = 1e9,
      c0 = 1e9,
      a1 = -1e9,
      c1 = -1e9;
    for (let i = 0; i < 8; i++) {
      const x = bx + (i & 1 ? s : 0),
        y = (i & 2 ? b.hi : b.lo) - P[1],
        z = bz + (i & 4 ? s : 0);
      const d = x * f[0] + y * f[1] + z * f[2];
      if (d < near) {
        back++;
        continue;
      }
      front++;
      const sx = (x * r[0] + y * r[1] + z * r[2]) / (d * cam.tanX),
        sy = (x * u[0] + y * u[1] + z * u[2]) / (d * cam.tanY);
      if (sx < a0) a0 = sx;
      if (sx > a1) a1 = sx;
      if (sy < c0) c0 = sy;
      if (sy > c1) c1 = sy;
    }
    if (!front) continue;
    if (back) return [0, 0, w, h];
    if (a1 < -1 || a0 > 1 || c1 < -1 || c0 > 1) continue;
    x0 = Math.min(x0, a0);
    x1 = Math.max(x1, a1);
    y0 = Math.min(y0, c0);
    y1 = Math.max(y1, c1);
  }
  if (x0 >= x1 || y0 >= y1) return null;
  const m = 8,
    L = Math.max(0, Math.floor((x0 * 0.5 + 0.5) * w) - m),
    R = Math.min(w, Math.ceil((x1 * 0.5 + 0.5) * w) + m);
  const T = Math.max(0, Math.floor((0.5 - y1 * 0.5) * h) - m),
    B = Math.min(h, Math.ceil((0.5 - y0 * 0.5) * h) + m);
  return R > L && B > T ? [L, T, R - L, B - T] : null;
}
