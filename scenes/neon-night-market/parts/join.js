export const JOIN = { ladleSmear: 0.45, ladleWide: 0.6, ladleNear: 1.3, ladleFloor: 0.003, gutterDrips: 0 };
const cfg = (S) => {
  const o = S.opts?.join;
  return o === 0 || o === false ? null : { ...JOIN, ...(typeof o === 'object' ? o : {}) };
};

export function world(S) {
  const C = cfg(S);
  if (!C || C.gutterDrips || !S.drips || !S.layout?.stall) return;
  const c = S.layout.stall.counter,
    near = (p) => p[0] > c.x0 - 0.5 && p[0] < c.x1 + 0.8 && p[2] > c.z0 - 0.5 && p[2] < c.z1 + 0.5;
  S.drips = S.drips.filter((d) => !(near(d.a) && near(d.b)));
}

export function ext({ S }) {
  const o = S.opts?.join;
  if (o === 0 || o === false) return null;
  const C = { ...JOIN, ...(typeof o === 'object' ? o : {}) };
  const K = S.kitchen;
  if (!K) return null;
  return {
    order: 1000,
    passes: [
      {
        name: 'join',
        order: 1000,
        async capture(t, cam, api) {
          const lens = cam?.lens || {};
          if (!cam || cam.setup || lens.shutter !== undefined || K.user?.shutter !== undefined || !cam?.target || !K.O)
            return api.next(t, cam);
          const s0 = K.O.shutter;
          let sh = s0;
          try {
            sh = ladleShutter(K, C, t, cam, s0);
          } catch (e) {
            sh = s0;
          }
          if (sh === s0) return api.next(t, cam);
          // set on kitchen's options for this frame only; a `lens` on the camera would read as another track's own camera
          K.O.shutter = sh;
          try {
            return await api.next(t, cam);
          } finally {
            K.O.shutter = s0;
          }
        },
      },
    ],
  };
}

export function ladleShutter(K, C, t, cam, s0) {
  const D = K.drive;
  if (!(s0 > 0) || !D?.ladle || !cam?.target) return s0;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const nrm = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const xf = (M, p) => [0, 4, 8].map((o) => M[o] * p[0] + M[o + 1] * p[1] + M[o + 2] * p[2] + M[o + 3]);
  const to = sub(cam.target, cam.position),
    th = Math.tan((cam.squareFov || cam.fovY) / 2),
    size = 2 * Math.hypot(...to) * th;
  const cap = size < C.ladleNear ? C.ladleSmear : C.ladleWide;
  if (!(cap > 0) || cam.look?.shutter !== undefined) return s0;
  const f = nrm(to),
    r = nrm(cross(f, cam.up || [0, 1, 0])),
    u = cross(r, f);
  const at = (p) => {
    const d = sub(p, cam.position),
      z = Math.max(0.05, dot(d, f));
    return [dot(d, r) / z / th, dot(d, u) / z / th, z];
  };
  const cup = D.cup || [0, -0.012, 0.36],
    g = K.handles?.[1]?.b || [0, 0, 0.07],
    tip = [cup[0], cup[1] + 0.02, cup[2] - 0.052];
  const mid = [0, 1, 2].map((k) => (g[k] + tip[k]) / 2),
    dur = D.dur || 3;
  const rate = (x) => {
    const a = Math.max(0, x - 0.004),
      b = Math.min(dur, x + 0.004);
    if (b - a < 1e-4) return 0;
    const A = D.ladle(a),
      B = D.ladle(b),
      p0 = at(xf(A, g)),
      p1 = at(xf(A, tip));
    let ax = p1[0] - p0[0],
      ay = p1[1] - p0[1];
    const l = Math.hypot(ax, ay) || 1;
    ax /= l;
    ay /= l;
    let m = 0;
    for (const q of [g, mid, tip]) {
      const P = at(xf(A, q)),
        Q = at(xf(B, q));
      if (Math.abs(P[0]) > 1.15 || Math.abs(P[1]) > 1.15) continue;
      const dx = Q[0] - P[0],
        dy = Q[1] - P[1],
        w = 0.013 / P[2] / th;
      m = Math.max(m, Math.max(Math.abs(dx * ay - dy * ax), 0.6 * Math.hypot(dx, dy)) / w);
    }
    return m / (b - a);
  };
  let m = 0;
  for (let i = -4; i <= 4; i++) m = Math.max(m, rate(t + i / 60) * (1 - 0.12 * Math.abs(i)));
  if (m * s0 <= cap) return s0;
  return Math.min(s0, Math.max(C.ladleFloor, cap / m));
}
