const per = (v, i) => (typeof v === 'number' ? v : v[i]);
const flat = (a) =>
  Float64Array.from(a.length && typeof a[0] !== 'number' ? Array.from(a).flatMap((q) => [q[0], q[1], q[2]]) : a);
const hyp = (x, y, z) => Math.sqrt(x * x + y * y + z * z),
  F = (n) => new Float64Array(n);

export function spring({ hz = 2, damping = 0.5, limit = Infinity, gain = 1 } = {}) {
  const x = [0, 0, 0],
    v = [0, 0, 0],
    w = 2 * Math.PI * Math.max(hz, 1e-3),
    c = 2 * damping * w;
  return {
    x,
    v,
    step(accel, dt, goal) {
      if (!(dt > 0)) return x;
      const m = Math.min(32, Math.ceil(dt * w * 4)),
        h = dt / m;
      for (let s = 0; s < m; s++) {
        const r = hyp(x[0], x[1], x[2]) / limit,
          k = w * w * (1 + 3 * r ** 4),
          den = 1 / (1 + c * h + k * h * h);
        for (let i = 0; i < 3; i++) {
          v[i] = (v[i] + h * (k * ((goal ? goal[i] : 0) - x[i]) - gain * ((accel && accel[i]) || 0))) * den;
          x[i] += h * v[i];
        }
        const l = hyp(x[0], x[1], x[2]);
        if (!(l < 1e12)) {
          x.fill(0);
          v.fill(0);
        } else if (l > limit) {
          const o = Math.max(0, (v[0] * x[0] + v[1] * x[1] + v[2] * x[2]) / (l * l));
          for (let i = 0; i < 3; i++) {
            v[i] -= o * x[i];
            x[i] *= limit / l;
          }
        }
      }
      return x;
    },
  };
}

export function chain({
  points,
  radii = 0.1,
  density = 1000,
  stiffness = 10,
  damping = 0.6,
  maxOffset = Infinity,
  ground = null,
  friction = 0.8,
  gravity = 9.81,
  inertia = 1,
  coupling = 200,
  rest = 1,
  rigid = 1,
  substeps = 2,
}) {
  const p = flat(points),
    n = (p.length / 3) | 0,
    N = n * 3,
    v = F(N),
    o = F(N),
    u = F(N),
    tg = p.slice(),
    tv = F(N),
    ta = F(N),
    q = F(N),
    f = F(N);
  const L = F(n),
    fl = F(n),
    R = F(n),
    st = new Uint8Array(n),
    contact = new Float32Array(n),
    mass = new Float32Array(n);
  const seg = (a, i) => hyp(a[i * 3] - a[i * 3 - 3], a[i * 3 + 1] - a[i * 3 - 2], a[i * 3 + 2] - a[i * 3 - 1]);
  for (let i = 0; i < n; i++) {
    R[i] = per(radii, i) ?? 0.1;
    mass[i] = density * Math.PI * R[i] ** 2 * (n > 1 ? seg(p, i || 1) : 2 * R[i]);
  }
  let fresh = true;
  function step(T, dt, accel) {
    if (!(dt > 0) || !n) return p;
    if (T.length && typeof T[0] !== 'number') T = flat(T);
    for (let k = 0; k < N; k++) {
      const w = (T[k] - tg[k]) / dt;
      ta[k] = accel ? accel[k] : fresh ? 0 : 0.5 * (ta[k] + (w - tv[k]) / dt);
      tv[k] = w;
    }
    fresh = false;
    const h = dt / substeps;
    for (let i = 1; i < n; i++) {
      L[i] = seg(T, i);
      const g = ground ? ground(p[i * 3], p[i * 3 + 2], i) : null;
      fl[i] = Number.isFinite(g) ? g + rest * R[i] : -Infinity;
    }
    for (let s = 1; s <= substeps; s++) {
      const a = s / substeps;
      for (let k = 0; k < N; k++) q[k] = tg[k] + (T[k] - tg[k]) * a;
      for (let i = 1; i < n; i++) {
        const k2 = per(stiffness, i) ** 2,
          e = per(inertia, i),
          nx = i < n - 1 ? 3 : 0;
        for (let j = i * 3; j < i * 3 + 3; j++)
          f[j] = -k2 * o[j] + coupling * (o[j - 3] + o[j + nx] - 2 * o[j]) - e * ta[j];
        f[i * 3 + 1] -= per(gravity, i);
      }
      p[0] = q[0];
      p[1] = q[1];
      p[2] = q[2];
      for (let i = 1; i < n; i++) {
        const j = i * 3,
          w = per(stiffness, i),
          c = 2 * per(damping, i) * w,
          den = 1 / (1 + c * h + (w * w + 2 * coupling) * h * h),
          px = p[j],
          pz = p[j + 2];
        u[j + 1] = (u[j + 1] + h * f[j + 1]) * den;
        o[j + 1] += h * u[j + 1];
        if (st[i]) {
          const N_ = Math.max(-f[j + 1], 0.5),
            pull = Math.sqrt(f[j] ** 2 + f[j + 2] ** 2);
          let wx = st[i] === 1 ? 0 : u[j] + tv[j],
            wz = st[i] === 1 ? 0 : u[j + 2] + tv[j + 2];
          if (st[i] === 1 && pull > friction * N_) st[i] = 2;
          if (st[i] === 2) {
            wx = tv[j] + (wx - tv[j] + h * f[j]) * den;
            wz = tv[j + 2] + (wz - tv[j + 2] + h * f[j + 2]) * den;
            const sp = Math.sqrt(wx * wx + wz * wz),
              dec = 0.65 * friction * N_ * h;
            if (sp <= dec) {
              wx = wz = 0;
              if (pull <= friction * N_) st[i] = 1;
            } else {
              wx *= 1 - dec / sp;
              wz *= 1 - dec / sp;
            }
          }
          u[j] = wx - tv[j];
          u[j + 2] = wz - tv[j + 2];
          o[j] = px + h * wx - q[j];
          o[j + 2] = pz + h * wz - q[j + 2];
        } else
          for (let d = j; d < j + 3; d += 2) {
            u[d] = (u[d] + h * f[d]) * den;
            o[d] += h * u[d];
          }
        const lim = per(maxOffset, i),
          ol = hyp(o[j], o[j + 1], o[j + 2]);
        if (ol > lim)
          for (let d = j; d < j + 3; d++) {
            o[d] *= lim / ol;
            u[d] *= 0.9;
          }
        let ax = q[j] + o[j] - p[j - 3],
          ay = q[j + 1] + o[j + 1] - p[j - 2],
          az = q[j + 2] + o[j + 2] - p[j - 1];
        const l = hyp(ax, ay, az) || 1e-9,
          sc = 1 + rigid * (L[i] / l - 1);
        ax *= sc;
        ay *= sc;
        az *= sc;
        const fy = fl[i] - p[j - 2],
          on = ay <= fy + (st[i] ? 0.01 : 0) && (ay <= fy || f[j + 1] < 0);
        if (on) {
          ay = Math.min(fy, L[i]);
          if (rigid >= 1) {
            const hl = Math.sqrt(ax * ax + az * az) || 1e-9,
              k = Math.sqrt(L[i] ** 2 - ay * ay) / hl;
            ax *= k;
            az *= k;
          }
        }
        p[j] = p[j - 3] + ax;
        p[j + 1] = p[j - 2] + ay;
        p[j + 2] = p[j - 1] + az;
        const cx = p[j] - q[j] - o[j],
          cy = p[j + 1] - q[j + 1] - o[j + 1],
          cz = p[j + 2] - q[j + 2] - o[j + 2],
          cl = cx * cx + cy * cy + cz * cz;
        o[j] += cx;
        o[j + 1] += cy;
        o[j + 2] += cz;
        if (cl > 1e-18) {
          const d = (u[j] * cx + u[j + 1] * cy + u[j + 2] * cz) / cl;
          if (d < 0) {
            u[j] -= d * cx;
            u[j + 1] -= d * cy;
            u[j + 2] -= d * cz;
          }
        }
        st[i] = on ? st[i] || 2 : 0;
        if (s === substeps)
          contact[i] += ((on ? Math.min(1, 0.4 + Math.max(0, -f[j + 1]) / 15) : 0) - contact[i]) * Math.min(1, 12 * dt);
      }
    }
    for (let k = 0; k < N; k++) {
      if (!Number.isFinite(o[k] + u[k])) {
        o[k] = u[k] = 0;
        p[k] = T[k];
      }
      v[k] = tv[k] + u[k];
      tg[k] = T[k];
    }
    return p;
  }
  return { p, v, contact, mass, step };
}
