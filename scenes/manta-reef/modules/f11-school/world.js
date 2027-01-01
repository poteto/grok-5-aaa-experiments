export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const nrm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const rng = (seed) => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export function viewOf(c) {
  const f = nrm(sub(c.target, c.position)),
    r = nrm(cross(f, [0, 1, 0])),
    u = cross(r, f),
    ty = Math.tan(((c.fovY || 54) * Math.PI) / 360);
  return { p: Array.from(c.position), f, r, u, ty, tx: (ty * 16) / 9, focal: 360 / ty };
}

export const project = (v, p) => {
  const d = sub(p, v.p),
    z = dot(d, v.f),
    q = z > 1e-3 ? z : 1e-3;
  return [dot(d, v.r) / q / v.tx, dot(d, v.u) / q / v.ty, z];
};

export const toPx = (v, p) => {
  const q = project(v, p);
  return [(q[0] * 0.5 + 0.5) * 1280, (0.5 - q[1] * 0.5) * 720, q[2]];
};
export const ray = (v, x, y) => nrm([0, 1, 2].map((i) => v.f[i] + v.r[i] * x * v.tx + v.u[i] * y * v.ty));

export const unproject = (v, x, y, z) =>
  [0, 1, 2].map((i) => v.p[i] + (v.f[i] + v.r[i] * x * v.tx + v.u[i] * y * v.ty) * z);

export function makeWorld({ camera, bodies, shots, sdf, duration = 36 }) {
  const HZ = 4,
    N = Math.round(duration * HZ),
    B = [],
    V = [];
  for (let i = 0; i <= N; i++) {
    const t = Math.min(duration - 1e-3, i / HZ);
    B.push(
      bodies(t).map((b) => ({
        pos: Array.from(b.pos),
        fwd: Array.from(b.fwd),
        up: Array.from(b.up || [0, 1, 0]),
        span: b.span || 3.5,
      })),
    );
    V.push(viewOf(camera(t)));
  }
  const idx = (t) => clamp(Math.round(t * HZ), 0, N);
  const shotAt = (t) => {
    for (let i = shots.length - 1; i > 0; i--) if (t >= shots[i].t0 - 1e-9) return i;
    return 0;
  };
  const views = (s, n = 8) =>
    Array.from({ length: n }, (_, i) => {
      const sh = shots[s],
        t = sh.t0 + 0.05 + ((sh.t1 - sh.t0 - 0.1) * i) / Math.max(1, n - 1);
      return { ...viewOf(camera(t)), t, bodies: B[idx(t)] };
    });
  const held = (s) => viewOf(camera((shots[s].t0 + shots[s].t1) / 2));
  const approach = (p, a = 0, b = duration) => {
    let d = 1e9,
      at = 0,
      k = 0;
    for (let i = idx(a); i <= idx(b); i++)
      B[i].forEach((m, j) => {
        const e = Math.hypot(m.pos[0] - p[0], (m.pos[1] - p[1]) * 1.6, m.pos[2] - p[2]);
        if (e < d) {
          d = e;
          at = i / HZ;
          k = j;
        }
      });
    return { d, t: at, body: k };
  };
  const outside = (v, p, m) => {
    const q = project(v, p),
      c = project(v, m.pos);
    if (c[2] < 0.5 || q[2] < 0.1) return 9;
    const r = (m.span * 0.5) / c[2];
    return Math.hypot(((q[0] - c[0]) * v.tx) / r, ((q[1] - c[1]) * v.ty) / (r * 0.7));
  };
  const clearLine = (a, b) => {
    const d = sub(b, a),
      L = len(d);
    for (let t = 0.5; t < L - 0.4;) {
      const e = sdf(a[0] + (d[0] * t) / L, a[1] + (d[1] * t) / L, a[2] + (d[2] * t) / L);
      if (e < 0.05) return false;
      t += Math.max(0.25, Math.min(1.5, e * 0.8));
    }
    return true;
  };
  const seen = (s, p, { margin = 0.95, far = 20, n = 10 } = {}) => {
    let c = 0,
      d = 0,
      ov = 0;
    for (const v of views(s, n)) {
      const q = project(v, p);
      if (q[2] < 1 || q[2] > far || Math.abs(q[0]) > margin || Math.abs(q[1]) > margin || !clearLine(v.p, p)) continue;
      c++;
      d += q[2];
      if (outside(v, p, v.bodies[0]) < 1.15) ov++;
    }
    return { share: c / n, depth: c ? d / c : 99, over: ov / n };
  };
  const travelPx = (s, at, step = 0.1) => {
    const v = held(s),
      P = [];
    for (let t = shots[s].t0; t <= shots[s].t1; t += step) P.push(toPx(v, at(t)));
    let best = 0;
    for (let i = 0; i < P.length; i += 2)
      for (let j = i + 2; j < P.length; j += 2) best = Math.max(best, Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]));
    return best;
  };
  return {
    camera,
    bodies,
    shots,
    sdf,
    shotAt,
    view: (t) => V[idx(t)],
    bodiesAt: (t) => B[idx(t)],
    views,
    held,
    approach,
    outside,
    clearLine,
    seen,
    travelPx,
    project,
    toPx,
    ray,
    unproject,
  };
}
