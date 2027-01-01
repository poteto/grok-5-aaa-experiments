export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const HZ = 10;
export const PRE = 4,
  POST = 1.5;

export function viewOf(c) {
  const p = Array.from(c.position),
    d = [0, 1, 2].map((i) => c.target[i] - p[i]),
    l = Math.hypot(...d) || 1,
    f = d.map((v) => v / l);
  const h = Math.hypot(f[0], f[2]) || 1,
    r = [-f[2] / h, 0, f[0] / h],
    u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const ty = Math.tan(((c.fovY || 52) * Math.PI) / 360);
  return {
    p,
    f,
    r,
    u,
    ty,
    focal: 360 / ty,
    at: (x, y, z) => {
      x -= p[0];
      y -= p[1];
      z -= p[2];
      const q = Math.max(x * f[0] + y * f[1] + z * f[2], 0.01);
      return [(x * r[0] + z * r[2]) / q / ((ty * 16) / 9), (x * u[0] + y * u[1] + z * u[2]) / q / ty, q];
    },
  };
}

function axisOf(S, sh, i) {
  let a = sh.axis || (typeof S.axis === 'function' ? S.axis(sh.t0 + 0.5, i) : S.axis);
  if (typeof a === 'number') a = [Math.cos(a), Math.sin(a)];
  if (a && a.length === 3) a = [a[0], a[2]];
  if (!a) a = [Math.cos(0.14), Math.sin(0.14)];
  const l = Math.hypot(a[0], a[1]) || 1;
  return [a[0] / l, a[1] / l];
}

export function series(ta, hz, n, w) {
  const A = new Float32Array(n * w);
  const at = (t, o) => {
    const q = clamp((t - ta) * hz, 0, n - 1.001),
      i = q | 0,
      a = q - i,
      b = i * w;
    for (let e = 0; e < w; e++) o[e] = A[b + e] + (A[b + w + e] - A[b + e]) * a;
    return o;
  };
  return { A, at, ta, hz, n, w };
}

export function carried(get, t0, len, gain) {
  const n = Math.ceil(len * HZ) + 2,
    R = series(t0, HZ, n, 6),
    A = R.A,
    u = [0, 0, 0],
    x = [0, 0, 0],
    m = [0, 0, 0];
  for (let k = 0; k < n; k++) {
    get(t0 + k / HZ, u);
    for (let a = 0; a < 3; a++) {
      A[k * 6 + a] = x[a];
      A[k * 6 + 3 + a] = u[a] * gain;
      m[a] += x[a] / n;
      x[a] += (u[a] * gain) / HZ;
    }
  }
  for (let k = 0; k < n; k++) for (let a = 0; a < 3; a++) A[k * 6 + a] -= m[a];
  return R;
}

export function shotField(S, cut, i, clear) {
  const sh = S.SHOTS[i],
    t0 = sh.t0,
    next = S.SHOTS[i + 1]?.t0;
  const t1 =
      sh.t1 ?? (sh.len ? t0 + sh.len : (cut.shots.find((c) => Math.abs(c.start - t0) < 1e-3)?.end ?? next ?? t0 + 7)),
    len = t1 - t0;
  const cam = (t) => (S.camera ? S.camera(clamp(t, t0, t1 - 1e-3)) : cut.camera(clamp(t, t0, t1 - 1e-3)));
  const read = S.ambient || S.velocity,
    P = [0, 0, 0];
  const ta = t0 - PRE,
    tb = t1 + POST;
  const vel = (x, y, z, t, o) => {
    P[0] = x;
    P[1] = y;
    P[2] = z;
    o[0] = o[1] = o[2] = 0;
    const r = read(P, clamp(t, ta, tb), o, i) || o;
    if (r !== o) {
      o[0] = r[0];
      o[1] = r[1];
      o[2] = r[2];
    }
    if (!(Number.isFinite(o[0]) && Number.isFinite(o[1]) && Number.isFinite(o[2]))) o[0] = o[1] = o[2] = 0;
    return o;
  };
  const axis = axisOf(S, sh, i);
  const views = [0.1, 0.3, 0.5, 0.7, 0.9].map((q) => viewOf(cam(t0 + q * len)));
  const view = views[2];
  const pts = [];
  for (const v of [views[0], views[2], views[4]])
    for (let k = -1; k <= 1; k++)
      for (const d of [4, 8]) {
        const p = [0, 1, 2].map((a) => v.p[a] + v.f[a] * d + v.r[a] * k * d * 0.45);
        if (clear(p[0], p[1], p[2]) > 0.5) pts.push(p);
      }
  if (!pts.length) pts.push(view.p);
  const n = Math.ceil((tb - ta) * HZ) + 1,
    O = series(ta, HZ, n, 3),
    u = [0, 0, 0];
  let ref = 0.2;
  for (let k = 0; k < n; k++) {
    const t = ta + k / HZ;
    for (const p of pts) {
      vel(p[0], p[1], p[2], t, u);
      for (let a = 0; a < 3; a++) O.A[k * 3 + a] += u[a] / pts.length;
    }
    if (t >= t0 && t <= t1) ref = Math.max(ref, Math.hypot(O.A[k * 3], O.A[k * 3 + 2]));
  }
  const open = (t, o) => O.at(t, o);
  const cells = new Map(),
    q = [0, 0, 0];
  const local = (p, own = 0.6) => {
    const key = p.map((v) => Math.round(v / 1.5)).join(',');
    let L = cells.get(key);
    if (!L) {
      L = series(ta, HZ, n, 3);
      const s = [p[0], p[1] + 0.4, p[2]];
      for (let e = 0; e < 6 && clear(s[0], s[1], s[2]) < 0.3; e++) s[1] += 0.3;
      for (let k = 0; k < n; k++) {
        const t = ta + k / HZ;
        vel(s[0], s[1], s[2], t, u);
        open(t, q);
        for (let a = 0; a < 3; a++) L.A[k * 3 + a] = own * u[a] + (1 - own) * q[a];
      }
      cells.set(key, L);
    }
    return L.at;
  };
  const probe = [];
  for (let t = t0 + 0.1; t < t1; t += 0.5) probe.push([t, viewOf(cam(t))]);
  const seen = (p, far = 30, m = 1) => {
    const ts = [];
    for (const [t, v] of probe) {
      const s = v.at(p[0], p[1], p[2]);
      if (s[2] > 1 && s[2] < far && Math.abs(s[0]) < m && Math.abs(s[1]) < m) ts.push(t);
    }
    return { share: ts.length / probe.length, t: ts.length ? ts[ts.length >> 1] : null };
  };
  const carry = clamp(1.0 / ref, 0.5, 1.3);
  return {
    i,
    sh,
    id: sh.id ?? i,
    t0,
    t1,
    len,
    ta,
    tb,
    axis,
    cam,
    vel,
    views,
    view,
    open,
    local,
    ref,
    seen,
    carry,
    main: carried(open, t0, len, carry),
  };
}

export function across(F, p, k) {
  const v = F.seen(p, 34, 1.2),
    e = v.t === null ? F.view.p : F.cam(v.t).position,
    vx = p[0] - e[0],
    vz = p[2] - e[2],
    vl = Math.hypot(vx, vz) || 1,
    [ax, az] = F.axis;
  let rx = -vz / vl,
    rz = vx / vl;
  if (rx * ax + rz * az < 0) {
    rx = -rx;
    rz = -rz;
  }
  const an = clamp(Math.atan2(ax * rz - az * rx, ax * rx + az * rz), -0.8, 0.8) * k;
  return [Math.cos(an), Math.sin(an)];
}

export function stem(F, get, { f = 1.0, z = 0.72, lag = 0, turn = [1, 0], even = 0.8 } = {}) {
  const hz = 20,
    n = Math.ceil((F.tb - F.ta) * hz) + 1,
    R = series(F.ta, hz, n, 2),
    A = R.A;
  const u = [0, 0, 0],
    x = [0, 0],
    v = [0, 0],
    w = 2 * Math.PI * f,
    dt = 1 / hz / 2,
    [c, s] = turn;
  const ax = F.axis[0] * c - F.axis[1] * s,
    az = F.axis[0] * s + F.axis[1] * c;
  for (let k = 0; k < n; k++) {
    get(F.ta + k / hz - lag, u);
    let dx = u[0] / F.ref,
      dz = u[2] / F.ref;
    const dl = Math.hypot(dx, dz) + 1e-6,
      g = Math.tanh(dl * 1.3) / dl;
    dx *= g;
    dz *= g;
    const gx = dx * c - dz * s,
      gz = dx * s + dz * c;
    if (k === 0) {
      x[0] = gx;
      x[1] = gz;
    }
    for (let i = 0; i < 2; i++) {
      v[0] += (w * w * (gx - x[0]) - 2 * z * w * v[0]) * dt;
      x[0] += v[0] * dt;
      v[1] += (w * w * (gz - x[1]) - 2 * z * w * v[1]) * dt;
      x[1] += v[1] * dt;
    }
    A[k * 2] = x[0];
    A[k * 2 + 1] = x[1];
  }
  let lo = 1e9,
    hi = -1e9,
    kl = 0,
    kh = 0;
  for (let k = Math.round(PRE * hz); k <= Math.min(n - 1, Math.round((PRE + F.len) * hz)); k++) {
    const a = A[k * 2] * ax + A[k * 2 + 1] * az;
    if (a < lo) {
      lo = a;
      kl = k;
    }
    if (a > hi) {
      hi = a;
      kh = k;
    }
  }
  const span = hi - lo,
    own = clamp(0.75 + 0.25 * (span / 1.5), 0.75, 1),
    g = span > 0.05 ? own / Math.max(span, 0.3) : 0,
    dc = ((lo + hi) / 2) * even;
  for (let k = 0; k < n; k++) {
    A[k * 2] = (A[k * 2] - ax * dc) * g;
    A[k * 2 + 1] = (A[k * 2 + 1] - az * dc) * g;
  }
  return { at: R.at, axis: [ax, az], lo: F.ta + kl / hz, hi: F.ta + kh / hz, span };
}

export function unwrap(F, j, n, T) {
  let t = (j / n) * T;
  const mid = (F.t0 + F.t1) / 2;
  t += Math.round((mid - t) / T) * T;
  return t;
}

export function give(F, max) {
  const hz = 20,
    dt = 1 / hz,
    n = Math.ceil(F.len * hz) + 2,
    R = series(F.t0, hz, n, 3),
    x = [0, 0, 0],
    u = [0, 0, 0];
  let peak = 0;
  for (let k = -3 * hz; k < n; k++) {
    F.open(F.t0 + k * dt - 0.3, u);
    for (let a = 0; a < 3; a++) x[a] += (u[a] * 0.3 - x[a] * 0.9) * dt;
    if (k >= 0) {
      R.A.set(x, k * 3);
      peak = Math.max(peak, Math.hypot(x[0], x[1], x[2]));
    }
  }
  const s = peak > 1e-4 ? max / peak : 0;
  for (let k = 0; k < n * 3; k++) R.A[k] *= s;
  const o = [0, 0, 0];
  return (t) => R.at(t, o);
}
