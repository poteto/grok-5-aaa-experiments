const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);

export function camera(c) {
  const p = c.p || c.position,
    f = c.f || nrm(sub(c.target, c.position)),
    r = c.r || nrm(cross(f, [0, 1, 0])),
    u = c.u || cross(r, f),
    th = c.th || Math.tan((c.squareFov || c.fovY) / 2);
  return {
    p,
    f,
    r,
    u,
    th,
    to(x, y, z) {
      const d = [x - p[0], y - p[1], z - p[2]],
        w = dot(d, f);
      return [0.5 + (0.5 * dot(d, r)) / (w * th), 0.5 - (0.5 * dot(d, u)) / (w * th), w];
    },
    ray(sx, sy) {
      const a = (sx - 0.5) * 2 * th,
        b = (0.5 - sy) * 2 * th;
      return nrm([0, 1, 2].map((i) => f[i] + r[i] * a + u[i] * b));
    },
  };
}

function segDist(x, y, pts) {
  if (pts.length === 1) return Math.hypot(x - pts[0][0], y - pts[0][1]);
  let best = 1e9;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i],
      [bx, by] = pts[i + 1],
      dx = bx - ax,
      dy = by - ay,
      l = dx * dx + dy * dy || 1e-9;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / l);
    best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return best;
}
const brush = (d, w, soft = 0.7) => {
  const t = clamp((w - d) / (w * soft));
  return t * t * (3 - 2 * t);
};

export function onNodes(food, s, cam) {
  const { N, P } = food,
    o = 0,
    C = camera(cam);
  const S = new Float32Array(N * 3),
    Z = 96,
    zb = new Float32Array(Z * Z).fill(1e9);
  for (let i = 0; i < N; i++) {
    const q = C.to(P[o + i * 3], P[o + i * 3 + 1], P[o + i * 3 + 2]);
    S.set(q, i * 3);
    const a = Math.floor(q[0] * Z),
      b = Math.floor(q[1] * Z);
    if (a >= 0 && b >= 0 && a < Z && b < Z && q[2] < zb[a + b * Z]) zb[a + b * Z] = q[2];
  }
  const out = new Float32Array(N),
    pen = s.depth ?? 0.05;
  for (let i = 0; i < N; i++) {
    const x = S[i * 3],
      y = S[i * 3 + 1];
    let w = brush(segDist(x, y, s.pts), s.w, s.soft);
    if (w <= 0) continue;
    if (pen < 1) {
      const a = Math.min(Z - 1, Math.max(0, Math.floor(x * Z))),
        b = Math.min(Z - 1, Math.max(0, Math.floor(y * Z)));
      let z0 = 1e9;
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const aa = a + k,
            bb = b + j;
          if (aa >= 0 && bb >= 0 && aa < Z && bb < Z) z0 = Math.min(z0, zb[aa + bb * Z]);
        }
      w *= 1 - clamp((S[i * 3 + 2] - z0 - pen * 0.5) / pen);
    }
    out[i] = w;
  }
  return out;
}

export function liftToMass(s, cam, box) {
  const C = camera(cam),
    z = dot(sub(box.c, C.p), C.f);
  const pts = s.pts.map(([x, y]) => {
    const d = C.ray(x, y),
      k = z / dot(d, C.f);
    return [0, 1, 2].map((i) => (C.p[i] + d[i] * k - box.c[i]) / box.e[i]);
  });
  return { C, pts, r: s.w * 2 * z * C.th, soft: s.soft, box0: box };
}

export function massWeight(L, box, x, y, z) {
  const { C } = L,
    d = [x - box.c[0], y - box.c[1], z - box.c[2]];
  const px = dot(d, C.r),
    py = dot(d, C.u);
  return brush(segDist(px, py, L.now), L.rNow, L.soft);
}
export function placeMass(L, box) {
  const { C } = L;
  L.now = L.pts.map((q) => {
    const d = [q[0] * box.e[0], q[1] * box.e[1], q[2] * box.e[2]];
    return [dot(d, C.r), dot(d, C.u)];
  });
  const sc = (b) => Math.cbrt(b.e[0] * b.e[1] * b.e[2]);
  L.rNow = L.r * clamp(sc(box) / sc(L.box0), 0.6, 1.5);
}

export function onWok(s, cam, M, n, ch) {
  const C = camera(cam),
    K = 2.6077;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = (((i + 0.5) / n) * 2 - 1) * 0.22,
        z = (((j + 0.5) / n) * 2 - 1) * 0.22,
        y = K * (x * x + z * z);
      const q = C.to(x, y, z);
      const w = brush(segDist(q[0], q[1], s.pts), s.w, s.soft);
      if (w > 0) M[(i + j * n) * 4 + ch] += w * (s.k ?? 1);
    }
}

export const mirror = (v, n) => {
  const d = 2 * dot(v, n);
  return nrm([d * n[0] - v[0], d * n[1] - v[1], d * n[2] - v[2]]);
};
