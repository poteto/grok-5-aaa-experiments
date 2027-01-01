const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const u = cl((x - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const r2 = (x) => Math.round(x * 100) / 100;

export const TOL = {
  route: 0.6,
  routeMean: 0.3,
  mate: 0.8,
  cam: 0.5,
  camDeg: 4,
  keep: 0.8,
  keepDeg: 20,
  intact: 0.4,
  intactDeg: 8,
  intactNear: 0.8,
  intactCam: 0.3,
  intactCamDeg: 4,
  intactFov: 2,
};

export function unpack(P, floor) {
  const n = Math.round(P.T * 4),
    shotOf = (t) => P.shots.findIndex((s) => t < s.t1);
  const idx = (t) => {
    const x = cl(t * 4, 0, n - 1.0001),
      k = x | 0;
    return [k, x - k];
  };
  return {
    T: P.T,
    shots: P.shots,
    floor,
    hulls: P.hulls,
    cam(t) {
      let [k, u] = idx(t);
      if (shotOf(k / 4) !== shotOf((k + 1) / 4)) {
        if (shotOf(t) === shotOf((k + 1) / 4)) k++;
        u = 0;
      }
      const C = P.cam,
        g = (i) => C[k * 7 + i] + (C[Math.min(n - 1, k + 1) * 7 + i] - C[k * 7 + i]) * u;
      return { pos: [g(0), g(1), g(2)], fwd: [g(3), g(4), g(5)], fov: g(6) };
    },
    bodies: P.bodies.map((B, b) => {
      const cut = (k) =>
        Math.hypot(B[k * 3 + 3] - B[k * 3], B[k * 3 + 4] - B[k * 3 + 1], B[k * 3 + 5] - B[k * 3 + 2]) > 2;
      const seg = [0];
      for (let k = 1; k < n; k++) seg.push(seg[k - 1] + (cut(k - 1) ? 1 : 0));
      return {
        span: P.spans[b],
        seg: (t) => seg[cl(Math.round(t * 4), 0, n - 1)],
        jumps: seg[n - 1],
        at(t) {
          const [k, u0] = idx(t),
            u = seg[k] === seg[k + 1] ? u0 : 0;
          return [0, 1, 2].map((i) => B[k * 3 + i] + (B[k * 3 + 3 + i] - B[k * 3 + i]) * u);
        },
      };
    }),
  };
}

export function floorOf(L) {
  const x0 = -40,
    z0 = -50,
    n = 81,
    m = 91,
    H = new Float32Array(n * m);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) H[j * n + i] = L && L.macroHeight ? L.macroHeight(x0 + i, z0 + j) : -15;
  return (x, z) => {
    const fx = Math.min(n - 1.001, Math.max(0, x - x0)),
      fz = Math.min(m - 1.001, Math.max(0, z - z0)),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * n + i;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + n] * (1 - u) + H[k + n + 1] * u) * v;
  };
}

function basis(c) {
  let [fx, fy, fz] = c.fwd;
  const l = Math.hypot(fx, fy, fz) || 1;
  fx /= l;
  fy /= l;
  fz /= l;
  const h = Math.hypot(fx, fz) || 1,
    r = [-fz / h, 0, fx / h],
    u = [-r[2] * fy, r[2] * fx - r[0] * fz, r[0] * fy];
  const ty = Math.tan((c.fov * Math.PI) / 360);
  return { p: c.pos, f: [fx, fy, fz], r, u, ty, tx: ty * (16 / 9) };
}
export function project(W, t, q) {
  const B = basis(W.cam(t)),
    v = [q[0] - B.p[0], q[1] - B.p[1], q[2] - B.p[2]],
    d = (a) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2],
    z = d(B.f);
  return z > 0.05 ? [d(B.r) / z / B.tx, d(B.u) / z / B.ty, z] : null;
}
function clear(W, t, q) {
  const c = W.cam(t).pos;
  for (let i = 2; i < 12; i++) {
    const k = i / 12;
    if (c[1] + (q[1] - c[1]) * k < W.floor(c[0] + (q[0] - c[0]) * k, c[2] + (q[2] - c[2]) * k) - 0.1) return false;
  }
  return true;
}

export function seen(W, t, q, far = 18) {
  const s = project(W, t, q);
  if (!s || s[2] < 1.5) return 0;
  const v =
    (1 - ss(0.75, 1.05, Math.abs(s[0]))) * (1 - ss(0.75, 1.05, Math.abs(s[1]))) * (1 - ss(far * 0.7, far, s[2]));
  return v > 0 && clear(W, t, q) ? v : 0;
}

const shotIdx = (W, t) => {
  const i = W.shots.findIndex((s) => t < s.t1);
  return i < 0 ? W.shots.length - 1 : i;
};

export function mapTime(A, B, t) {
  const i = shotIdx(A, t),
    a = A.shots[i];
  let b = B.shots.find((s) => s.id === a.id);
  if (!b && A.shots.length === B.shots.length) b = B.shots[i];
  if (b) return b.t0 + ((t - a.t0) / (a.t1 - a.t0)) * (b.t1 - b.t0);
  return (t / A.T) * B.T;
}

function inset(A, B, t, w, before, after) {
  const a = A.shots[shotIdx(A, t)],
    b = B.shots[shotIdx(B, w)],
    len = b.t1 - b.t0;
  const lo = Math.min(before, t - a.t0, len / 3),
    hi = Math.min(after, a.t1 - t, len / 2);
  return cl(w, b.t0 + Math.max(0, lo), b.t1 - Math.max(0, hi));
}
const angle = (a, b) =>
  (Math.acos(cl((a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b) || 1), -1, 1)) * 180) /
  Math.PI;

export function compare(A, B) {
  const o = { route: 0, routeMean: 0, mate: 0, cam: 0, camDeg: 0, fov: 0 };
  const n = Math.round(B.T * 4);
  for (let i = 0; i < n; i++) {
    const t = i / 4,
      s = mapTime(A, B, t),
      d = dist(A.bodies[0].at(s), B.bodies[0].at(t));
    o.route = Math.max(o.route, d);
    o.routeMean += d / n;
    for (let b = 1; b < Math.min(A.bodies.length, B.bodies.length); b++)
      o.mate = Math.max(o.mate, dist(A.bodies[b].at(s), B.bodies[b].at(t)));
    const c = A.cam(s),
      e = B.cam(t);
    o.cam = Math.max(o.cam, dist(c.pos, e.pos));
    o.camDeg = Math.max(o.camDeg, angle(c.fwd, e.fwd));
    o.fov = Math.max(o.fov, Math.abs(c.fov - e.fov));
  }
  for (const k in o) o[k] = r2(o[k]);
  const edit = A.shots.length !== B.shots.length || A.shots.some((s, i) => Math.abs(s.t0 - B.shots[i].t0) > 0.01);
  return {
    ...o,
    bodies: B.bodies.length,
    changed: {
      route: o.route > TOL.route || o.routeMean > TOL.routeMean,
      mates: o.mate > TOL.mate || A.bodies.length !== B.bodies.length,
      camera: o.cam > TOL.cam || o.camDeg > TOL.camDeg || o.fov > 2 || edit,
      edit,
      duration: Math.abs(A.T - B.T) > 0.01,
      staged: !edit && Math.abs(A.T - B.T) <= 0.01 && o.cam <= 1.5,
    },
  };
}

export function intactAt(A, B, t) {
  const s = A.shots[shotIdx(A, t)];
  if (Math.abs(A.T - B.T) > 0.01 || !B.shots.some((q) => Math.abs(q.t0 - s.t0) < 0.01 && Math.abs(q.t1 - s.t1) < 0.01))
    return false;
  for (let x = s.t0; x < s.t1 - 0.01; x += 0.5) {
    const c = A.cam(x),
      e = B.cam(x);
    if (
      dist(c.pos, e.pos) > TOL.intactCam ||
      angle(c.fwd, e.fwd) > TOL.intactCamDeg ||
      dist(A.bodies[0].at(x), B.bodies[0].at(x)) > TOL.intactNear
    )
      return false;
  }
  return true;
}

export function planFixed(A, B, list, log = []) {
  const staged = compare(A, B).changed.staged;
  return list.map((c) => {
    if (intactAt(A, B, c.t)) return { ...c, t0: c.t };
    let t = inset(A, B, c.t, cl(mapTime(A, B, c.t), 0.5, B.T - 0.5), 1, 1.5);
    const ok = (W, x) => seen(W, x, c.pos, 14),
      f0 = A.cam(c.t).fwd;
    const turn = (x) => angle(f0, B.cam(x).fwd) / 90;
    if (!staged && ok(A, c.t) > 0.3 && (ok(B, t) < 0.3 || turn(t) > 0.7)) {
      let bc = 1e9,
        bt = t;
      for (let x = 1; x < B.T - 1; x += 0.5) {
        const s = B.shots[shotIdx(B, x)];
        if (x - s.t0 < 1 || s.t1 - x < 1.5) continue;
        const v = ok(B, x);
        if (v < 0.3) continue;
        const k = 0.05 * Math.abs(x - t) - v + turn(x);
        if (k < bc) {
          bc = k;
          bt = x;
        }
      }
      if (bc === 1e9) log.push(`dive at ${c.t}s: its anemone is never in view now`);
      t = bt;
    }
    if (Math.abs(t - c.t) > 0.01) log.push(`dive ${c.t}s -> ${r2(t)}s`);
    return { ...c, t0: c.t, t: r2(t) };
  });
}

export function planMerit(A, B, merit, meets, log = [], own = []) {
  const out = merit.map((m) => {
    const hit = meets.find((q) => Math.abs(q.t0 - m.t) < 1.2 && (m.k === 'scatter' || Math.abs(q.t0 - m.t) < 0.6));
    const t = hit ? hit.t + (m.t - hit.t0) : mapTime(A, B, m.t);
    if (hit && Math.abs(t - m.t) > 0.01) log.push(`escort ${m.k} ${m.t}s -> ${r2(t)}s`);
    return { ...m, t: r2(t), _hit: !!hit };
  });
  let res = out
    .filter(
      (m) =>
        m.t < B.T - 0.3 &&
        (m._hit || !out.some((h) => h._hit && Math.abs(h.t - m.t) < 1.2 && meets.some((q) => q.t !== q.t0))),
    )
    .sort((a, b) => a.t - b.t)
    .map(({ _hit, ...m }) => m);
  const like = merit.find((m) => m.k === 'scatter');
  if (like)
    for (const o of own)
      if (!o.body) {
        const t = r2(o.t - 0.4);
        res = [...res.filter((m) => m.t < t - 1 || m.t > t + 1.4), { ...like, t }].sort((a, b) => a.t - b.t);
        log.push(`escort scatter added at ${t}s`);
      }
  return res;
}
