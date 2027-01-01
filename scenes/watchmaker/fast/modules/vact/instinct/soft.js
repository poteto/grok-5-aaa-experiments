export function settle(o) {
  const n = o.n || 24,
    m = o.m || 24,
    W = n + 1,
    N = W * (m + 1);
  const p = new Float32Array(N * 3),
    q = new Float32Array(N * 3),
    fix = new Uint8Array(N);
  for (let j = 0; j <= m; j++)
    for (let i = 0; i <= n; i++) {
      const k = j * W + i,
        a = o.at(i / n, j / m);
      p.set(a, k * 3);
      if (o.pin && o.pin(i / n, j / m)) fix[k] = 1;
    }
  q.set(p);
  const du = o.w / n,
    dv = o.d / m,
    dd = Math.hypot(du, dv);
  const C = [];
  const add = (a, b, r, s) => C.push(a * 3, b * 3, r, s);
  const bend = o.bend ?? 0.15;
  for (let j = 0; j <= m; j++)
    for (let i = 0; i <= n; i++) {
      const k = j * W + i;
      if (i < n) add(k, k + 1, du, 1);
      if (j < m) add(k, k + W, dv, 1);
      if (i < n && j < m) {
        add(k, k + W + 1, dd, 0.5);
        add(k + 1, k + W, dd, 0.5);
      }
      if (i < n - 1) add(k, k + 2, du * 2, bend);
      if (j < m - 1) add(k, k + 2 * W, dv * 2, bend);
    }
  const c = Float32Array.from(C),
    th = o.th || 4,
    boxes = o.boxes || [],
    balls = o.balls || [],
    fl = o.floor ?? -1e9;
  const steps = o.steps || 160,
    g = o.g || 0.6;
  const target = o.pull;
  const start = p.slice();
  for (let s = 0; s < steps; s++) {
    const tt = Math.min(1, s / (steps * 0.5));
    for (let k = 0; k < N; k++) {
      const i = k * 3;
      if (fix[k]) {
        if (target) {
          const t = target((k % W) / n, ((k / W) | 0) / m);
          for (let a = 0; a < 3; a++) p[i + a] = start[i + a] + (t[a] - start[i + a]) * tt;
        }
        continue;
      }
      for (let a = 0; a < 3; a++) {
        const v = (p[i + a] - q[i + a]) * 0.96;
        q[i + a] = p[i + a];
        p[i + a] += v;
      }
      p[i + 1] -= g;
    }
    for (let it = 0; it < (o.iters || 6); it++) {
      for (let e = 0; e < c.length; e += 4) {
        const a = c[e],
          b = c[e + 1],
          dx = p[b] - p[a],
          dy = p[b + 1] - p[a + 1],
          dz = p[b + 2] - p[a + 2],
          l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const fa = fix[a / 3],
          fb = fix[b / 3];
        if (fa && fb) continue;
        const f = ((l - c[e + 2]) / l) * c[e + 3] * (fa || fb ? 1 : 0.5);
        if (!fa) {
          p[a] += dx * f;
          p[a + 1] += dy * f;
          p[a + 2] += dz * f;
        }
        if (!fb) {
          p[b] -= dx * f;
          p[b + 1] -= dy * f;
          p[b + 2] -= dz * f;
        }
      }
      for (let k = 0; k < N; k++) {
        if (fix[k]) continue;
        const i = k * 3;
        let hit = false;
        if (p[i + 1] < fl + th) {
          p[i + 1] = fl + th;
          hit = true;
        }
        for (const B of boxes) {
          const x = p[i],
            y = p[i + 1],
            z = p[i + 2];
          const d0 = x - (B[0] - th),
            d1 = B[3] + th - x,
            d2 = y - (B[1] - th),
            d3 = B[4] + th - y,
            d4 = z - (B[2] - th),
            d5 = B[5] + th - z;
          if (d0 <= 0 || d1 <= 0 || d2 <= 0 || d3 <= 0 || d4 <= 0 || d5 <= 0) continue;
          const mn = Math.min(d0, d1, d2, d3, d4, d5);
          hit = true;
          if (mn === d3) p[i + 1] += d3;
          else if (mn === d0) p[i] -= d0;
          else if (mn === d1) p[i] += d1;
          else if (mn === d4) p[i + 2] -= d4;
          else if (mn === d5) p[i + 2] += d5;
          else p[i + 1] -= d2;
        }
        for (const B of balls) {
          const dx = p[i] - B[0],
            dy = p[i + 1] - B[1],
            dz = p[i + 2] - B[2],
            l = Math.hypot(dx, dy, dz) || 1,
            r = B[3] + th;
          if (l < r) {
            p[i] = B[0] + (dx / l) * r;
            p[i + 1] = B[1] + (dy / l) * r;
            p[i + 2] = B[2] + (dz / l) * r;
            hit = true;
          }
        }
        if (hit) for (let a = 0; a < 3; a++) q[i + a] += (p[i + a] - q[i + a]) * (o.fric ?? 0.5);
      }
    }
  }
  const sm = p.slice();
  for (let j = 1; j < m; j++)
    for (let i = 1; i < n; i++) {
      const k = (j * W + i) * 3;
      for (let a = 0; a < 3; a++)
        sm[k + a] = p[k + a] * 0.6 + 0.1 * (p[k - 3 + a] + p[k + 3 + a] + p[k - W * 3 + a] + p[k + W * 3 + a]);
    }
  const ao = new Float32Array(N).fill(1);
  for (let j = 1; j < m; j++)
    for (let i = 1; i < n; i++) {
      const k = j * W + i,
        A = (k - 1) * 3,
        B = (k + 1) * 3,
        U = (k - W) * 3,
        V = (k + W) * 3;
      const sx = Math.hypot(sm[A] - sm[B], sm[A + 1] - sm[B + 1], sm[A + 2] - sm[B + 2]) / (2 * du),
        sy = Math.hypot(sm[U] - sm[V], sm[U + 1] - sm[V + 1], sm[U + 2] - sm[V + 2]) / (2 * dv);
      ao[k] = Math.max(0.55, 1 - (2 - sx - sy) * 2.5);
    }
  return {
    n,
    m,
    at: (u, v) => {
      const k = (Math.round(v * m) * W + Math.round(u * n)) * 3;
      return [sm[k], sm[k + 1], sm[k + 2]];
    },
    ao: (u, v) => ao[Math.round(v * m) * W + Math.round(u * n)],
  };
}
