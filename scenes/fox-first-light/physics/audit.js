import { G, clamp } from './util.js';
import { createProbeData, makeProbe, sampleTerrain, B } from './probe.js';
import { Clip } from './timeline.js';

export function differentiate(P, n, h, w, seg) {
  const V = new Float64Array(3 * n),
    A = new Float64Array(3 * n);
  w = Math.max(1, Math.min(w, (n - 1) >> 1));
  if (n < 3) return { V, A };
  let r0 = 0,
    r1 = -1;
  for (let i = 0; i < n; i++) {
    if (i > r1) {
      r0 = i;
      r1 = i;
      if (seg) while (r1 < n - 1 && seg[r1 + 1] === seg[i]) r1++;
      else r1 = n - 1;
    }
    let lo = r0,
      hi = r1,
      ww = w;
    if (hi - lo < 4) {
      lo = 0;
      hi = n - 1;
    } else ww = Math.min(w, (hi - lo) >> 1);
    const s = clamp(i - ww, lo, hi - 2 * ww),
      m = 2 * ww + 1,
      c = s + ww;
    let s2 = 0,
      s4 = 0;
    for (let j = -ww; j <= ww; j++) {
      const u = j * h;
      s2 += u * u;
      s4 += u ** 4;
    }
    const u0 = (i - c) * h;
    for (let k = 0; k < 3; k++) {
      const ref = P[3 * c + k];
      let y0 = 0,
        y1 = 0,
        y2 = 0;
      for (let j = -ww; j <= ww; j++) {
        const u = j * h,
          y = P[3 * (c + j) + k] - ref;
        y0 += y;
        y1 += u * y;
        y2 += u * u * y;
      }
      const b2 = (m * y2 - s2 * y0) / (m * s4 - s2 * s2);
      A[3 * i + k] = 2 * b2;
      V[3 * i + k] = y1 / s2 + 2 * b2 * u0;
    }
  }
  return { V, A };
}

export function projectCone(f, o, mu, cap, coh = 0) {
  const x = f[o],
    y = f[o + 1],
    z = f[o + 2],
    r = Math.hypot(x, z);
  if (y >= 0 && y <= cap && r <= mu * y + coh) return;
  const yt = cap === Infinity ? Math.max(y, 0) + r + 1 + coh : cap,
    rt = mu * yt + coh;
  let best = Infinity,
    br = 0,
    by = 0;
  const seg = (ax, ay, bx, byy) => {
    const dx = bx - ax,
      dy = byy - ay,
      l = dx * dx + dy * dy,
      u = l > 0 ? clamp(((r - ax) * dx + (y - ay) * dy) / l, 0, 1) : 0;
    const px = ax + u * dx,
      py = ay + u * dy,
      d = (px - r) ** 2 + (py - y) ** 2;
    if (d < best) {
      best = d;
      br = px;
      by = py;
    }
  };
  seg(coh, 0, rt, yt);
  seg(0, 0, coh, 0);
  if (cap !== Infinity) seg(0, yt, rt, yt);
  const s = r > 1e-12 ? br / r : 0;
  f[o] = x * s;
  f[o + 1] = by;
  f[o + 2] = z * s;
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function distribute(
  F,
  tau,
  cs,
  { arm = 0.3, wt = 1, eps = 1e-3, epsT = 0.02, iters = 100, parallel = false } = {},
) {
  const m = cs.length;
  if (!m) return [];
  const fr = cs.map((c) => {
    const n = c.n || [0, 1, 0];
    let t = Math.abs(n[0]) < 0.9 ? cross(n, [1, 0, 0]) : cross(n, [0, 0, 1]);
    const l = Math.hypot(...t);
    t = t.map((v) => v / l);
    const R = [t, n, cross(t, n)],
      r = c.r.map((v) => v / arm);
    return { R, M: R.map((a) => cross(r, a)), mu: c.mu, cap: c.cap ?? Infinity, coh: c.coh || 0, w: c.weight || 1 };
  });
  const mean = fr.reduce((s, c) => s + c.w, 0) / m;
  for (const c of fr) c.w /= mean;
  const wsum = m,
    tq = tau.map((v) => v / arm);
  const X = new Float64Array(3 * m),
    SF = [0, 0, 0],
    ST = [0, 0, 0];
  const toL = (c, v, o) => {
    for (let k = 0; k < 3; k++) X[o + k] = c.R[k][0] * v[0] + c.R[k][1] * v[1] + c.R[k][2] * v[2];
  };
  const acc = (i, sg) => {
    const c = fr[i];
    for (let k = 0; k < 3; k++) {
      const v = sg * X[3 * i + k];
      for (let a = 0; a < 3; a++) {
        SF[a] += v * c.R[k][a];
        ST[a] += v * c.M[k][a];
      }
    }
  };
  const proj = (i) => projectCone(X, 3 * i, fr[i].mu, fr[i].cap, fr[i].coh);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const rem = [0, 0, 0];
  const chase = (target, passes) => {
    for (let p = 0; p < passes; p++) {
      for (let a = 0; a < 3; a++) rem[a] = target[a] - SF[a];
      if (Math.hypot(...rem) < 1e-10) return;
      for (let i = 0; i < m; i++) {
        acc(i, -1);
        const c = fr[i],
          share = p < 4 ? Math.max(c.w / wsum, 1 / m) : 1;
        for (let k = 0; k < 3; k++) X[3 * i + k] += share * dot(c.R[k], rem);
        proj(i);
        acc(i, 1);
        for (let a = 0; a < 3; a++) rem[a] = target[a] - SF[a];
      }
    }
  };
  fr.forEach((c, i) => {
    toL(
      c,
      F.map((v) => (v * c.w) / wsum),
      3 * i,
    );
    proj(i);
    acc(i, 1);
  });
  chase(F, 40);
  const goal = SF.slice();
  if (parallel && m > 1 && fr.every((c) => dot(c.R[1], fr[0].R[1]) > 0.999)) {
    const gn = dot(fr[0].R[1], goal),
      tang = Math.sqrt(Math.max(0, dot(goal, goal) - gn * gn));
    const amax = fr.map((c) =>
      Math.max(
        0,
        Math.min(
          gn > 1e-9
            ? Math.min(c.cap / gn, tang - c.mu * gn > 1e-9 ? c.coh / (tang - c.mu * gn) : Infinity)
            : tang > 1e-9
              ? c.coh / tang
              : 1,
        ),
      ),
    );
    if ((gn > 1e-9 || tang > 1e-9) && amax.reduce((x, y) => x + y, 0) >= 1 - 1e-9) {
      const mm = cs.map((c) =>
        cross(
          c.r.map((v) => v / arm),
          goal,
        ),
      );
      const a = fr.map((c) => c.w / wsum),
        tot = [0, 0, 0];
      const settle = () => {
        let lo = -10,
          hi = 10;
        for (let k = 0; k < 50; k++) {
          const mid = (lo + hi) / 2;
          let sm = 0;
          for (let i = 0; i < m; i++) sm += clamp(a[i] - mid, 0, amax[i]);
          sm > 1 ? (lo = mid) : (hi = mid);
        }
        for (let i = 0; i < m; i++) a[i] = clamp(a[i] - (lo + hi) / 2, 0, amax[i]);
      };
      settle();
      let lip = 1e-3;
      for (let i = 0; i < m; i++) lip += wt * dot(mm[i], mm[i]) + 1e-2 / fr[i].w;
      for (let it = 0; it < iters / 2; it++) {
        tot.fill(0);
        for (let i = 0; i < m; i++) for (let k = 0; k < 3; k++) tot[k] += a[i] * mm[i][k];
        let dmax = 0;
        for (let i = 0; i < m; i++) {
          const d = (wt * dot(mm[i], tot) + (1e-2 / fr[i].w) * a[i]) / lip;
          a[i] -= d;
          dmax = Math.max(dmax, Math.abs(d));
        }
        settle();
        if (dmax < 1e-6) break;
      }
      return a.map((v) => goal.map((x) => x * v));
    }
  }
  const W = 20;
  const Hinv = fr.map((c) => {
    const Hm = new Float64Array(9);
    c.e = [epsT / c.w, eps / c.w, epsT / c.w];
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) Hm[3 * i + j] = (i === j ? W + c.e[i] : 0) + wt * dot(c.M[i], c.M[j]);
    const [a, b, cc, , e, f, , , k] = Hm,
      A = e * k - f * f,
      Bb = cc * f - b * k,
      C = b * f - cc * e,
      det = a * A + b * Bb + cc * C;
    return [A, Bb, C, Bb, a * k - cc * cc, b * cc - a * f, C, b * cc - a * f, a * e - b * b].map((v) => v / det);
  });
  const g = [0, 0, 0],
    eF = [0, 0, 0],
    eT = [0, 0, 0];
  for (let it = 0; it < iters; it++) {
    let moved = 0;
    for (let i = 0; i < m; i++) {
      const c = fr[i],
        Hi = Hinv[i],
        o = 3 * i;
      for (let a = 0; a < 3; a++) {
        eF[a] = W * (SF[a] - goal[a]);
        eT[a] = wt * (ST[a] - tq[a]);
      }
      for (let k = 0; k < 3; k++) g[k] = dot(c.R[k], eF) + dot(c.M[k], eT) + c.e[k] * X[o + k];
      const x0 = X[o],
        y0 = X[o + 1],
        z0 = X[o + 2];
      acc(i, -1);
      for (let k = 0; k < 3; k++) X[o + k] -= Hi[3 * k] * g[0] + Hi[3 * k + 1] * g[1] + Hi[3 * k + 2] * g[2];
      proj(i);
      acc(i, 1);
      moved += Math.abs(X[o] - x0) + Math.abs(X[o + 1] - y0) + Math.abs(X[o + 2] - z0);
    }
    if (moved < 1e-9) break;
  }
  chase(goal, 12);
  return fr.map((c, i) =>
    [0, 1, 2].map((a) => c.R[0][a] * X[3 * i] + c.R[1][a] * X[3 * i + 1] + c.R[2][a] * X[3 * i + 2]),
  );
}

const vec = (v) => (Array.isArray(v) || ArrayBuffer.isView(v) ? [v[0], v[1], v[2]] : [v.x, v.y, v.z]);

export function auditKinematic(o) {
  const { duration, mass } = o,
    hz = o.hz || 60,
    t0 = o.t0 || 0,
    g = o.gravity ?? G,
    mu = o.mu ?? 0.6,
    cohP = o.cohesion || 0;
  const n = Math.max(2, Math.round(duration * hz) + 1),
    h = 1 / hz,
    time = (i) => t0 + i * h;
  const ground = o.ground || (() => 0),
    surf = o.surface || ((x, z) => ground(x, z));
  const feet = o.feet || [];
  const w = Math.max(1, Math.round((o.smoothing ?? 0.035) * hz));
  const cGap = o.contactGap ?? 0.01,
    cSpeed = o.contactSpeed ?? Infinity,
    minStance = o.minStance ?? 0.03,
    maxSink = o.maxSink ?? 0;
  const BW = mass * g;
  const P = new Float64Array(3 * n);
  let x0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    z1 = -Infinity;
  const grow = (p) => {
    x0 = Math.min(x0, p[0]);
    x1 = Math.max(x1, p[0]);
    z0 = Math.min(z0, p[2]);
    z1 = Math.max(z1, p[2]);
  };
  const chk = (v, what, t) => {
    const p = vec(v);
    if (!(isFinite(p[0]) && isFinite(p[1]) && isFinite(p[2])))
      throw new Error(`auditKinematic: ${what} is not finite at t=${t}`);
    return p;
  };
  for (let i = 0; i < n; i++) {
    const p = chk(o.com(time(i)), 'com', time(i));
    P.set(p, 3 * i);
    grow(p);
  }
  const tracks = feet.map((f, j) => {
    const Q = new Float64Array(3 * n),
      gap = new Float64Array(n),
      on = new Uint8Array(n),
      sp = new Float64Array(n),
      sink = new Float64Array(n),
      clr = new Float64Array(n);
    const A0 = f.maxSink ?? maxSink;
    for (let i = 0; i < n; i++) {
      const t = time(i),
        p = chk(f.pos(t), f.name || 'foot', t);
      Q.set(p, 3 * i);
      grow(p);
      const s = surf(p[0], p[2], t),
        u = ground(p[0], p[2]),
        d = p[1] - s,
        allow = typeof A0 === 'function' ? A0(t, p[0], p[2]) : A0;
      clr[i] = d;
      gap[i] = d >= 0 ? (f.buried ? 0 : d) : -Math.max(0, -d - allow);
      sink[i] = Math.max(0, d >= 0 ? u - s : Math.min(u - p[1], Math.max(0, u - s) + allow));
    }
    for (let i = 1; i < n; i++) sp[i] = Math.hypot(Q[3 * i] - Q[3 * i - 3], Q[3 * i + 2] - Q[3 * i - 1]) / h;
    const sunk = !f.planted && (typeof A0 === 'function' || A0 > 0),
      R = Math.round(0.75 * hz);
    for (let i = 0; i < n; i++) {
      if (f.planted) {
        on[i] = f.planted(time(i)) ? 1 : 0;
        continue;
      }
      if (clr[i] > cGap) continue;
      if (sunk) {
        let fl = 0;
        for (let j = Math.max(0, i - R); j <= Math.min(n - 1, i + R); j++) fl = Math.min(fl, clr[j]);
        if (clr[i] > fl + cGap) continue;
      }
      const v = Math.min(i > 0 ? sp[i] : Infinity, i < n - 1 ? sp[i + 1] : Infinity);
      on[i] = v <= cSpeed ? 1 : 0;
    }
    if (!f.planted)
      for (let i = 1; i < n - 1; i++) {
        if (on[i] && !on[i - 1]) {
          let j = i;
          while (j < n && on[j]) j++;
          if ((j - i) * h < minStance && j < n) on.fill(0, i, j);
          i = j;
        }
      }
    const cen = (i) => Math.max(sp[i], i < n - 1 ? sp[i + 1] : 0);
    if (!f.planted)
      for (let i = 0; i < n; i++) {
        if (!on[i]) continue;
        let j = i;
        while (j < n - 1 && on[j + 1]) j++;
        const mid = Array.from(sp.subarray(i + 1 + ((j - i) >> 2), j + 1 - ((j - i) >> 2))).sort((x, y) => x - y),
          cut = Math.max(0.15, 3 * (mid[mid.length >> 1] || 0));
        const cap = Math.min(Math.round(0.1 * hz), (j - i) >> 2);
        for (let a = 0; a < cap && cen(i + a) > cut; a++) on[i + a] = 0;
        for (let a = 0; a < cap && cen(j - a) > cut; a++) on[j - a] = 0;
        i = j;
      }
    return {
      f,
      name: f.name || 'foot' + j,
      area: f.area || (f.radius ? Math.PI * f.radius ** 2 : 0.002),
      Q,
      gap,
      on,
      sp,
      sink,
    };
  });
  const seg = new Uint8Array(n);
  for (const k of tracks) for (let i = 0; i < n; i++) seg[i] |= k.on[i];
  const { V, A } = differentiate(P, n, h, w, seg);
  let L = null,
    Tq = null;
  if (o.angMom) {
    L = new Float64Array(3 * n);
    for (let i = 0; i < n; i++) L.set(vec(o.angMom(time(i))), 3 * i);
    Tq = differentiate(L, n, h, w).V;
  } else if (o.torque) {
    Tq = new Float64Array(3 * n);
    for (let i = 0; i < n; i++) Tq.set(vec(o.torque(time(i))), 3 * i);
  }
  const T = createProbeData({
    source: 'audit',
    t0,
    hz,
    n,
    duration,
    gravity: g,
    switches: o.switches || {},
    bodies: [{ name: o.name || 'body', torque: !!Tq }],
    trim: w + 1,
    colliders: tracks.map((k) => ({ name: k.name, kind: k.f.kind || 'foot', coat: 0, static: false, body: 0 })),
  });
  const D = T.D,
    events = (o.events || []).slice();
  D.limits = { ...(o.limits || {}) };
  D.info = {
    mu,
    cohesion: cohP,
    smoothing: w / hz,
    maxSink,
    maxForce: o.maxForce ?? null,
    contactSource: feet.every((f) => f.planted) ? 'declared' : feet.some((f) => f.planted) ? 'mixed' : 'detected',
    surface: o.surface ? 'given' : 'static',
  };
  const normalAt = (x, z) => {
    if (!o.slopes) return [0, 1, 0];
    const e = 0.05,
      a = (ground(x + e, z) - ground(x - e, z)) / (2 * e),
      b = (ground(x, z + e) - ground(x, z - e)) / (2 * e),
      l = Math.hypot(a, 1, b);
    return [-a / l, 1 / l, -b / l];
  };
  for (let i = 0; i < n; i++) {
    const c = [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
    const F = [A[3 * i] / g, A[3 * i + 1] / g + 1, A[3 * i + 2] / g];
    const tau = Tq ? [Tq[3 * i] / BW, Tq[3 * i + 1] / BW, Tq[3 * i + 2] / BW] : [0, 0, 0];
    const act = tracks.filter((k) => k.on[i]);
    const cs = act.map((k) => {
      const p = [k.Q[3 * i], k.Q[3 * i + 1], k.Q[3 * i + 2]];
      return {
        p,
        r: p.map((v, a) => v - c[a]),
        n: normalAt(p[0], p[2]),
        mu: k.f.mu ?? mu,
        coh: ((k.f.cohesion ?? cohP) * k.area) / BW,
        cap: k.f.maxForce ?? Infinity,
        weight: k.f.weight || k.area,
      };
    });
    if (o.maxForce && cs.length && Math.hypot(...F) > o.maxForce) {
      const nr = cs[0].n,
        fn = F[0] * nr[0] + F[1] * nr[1] + F[2] * nr[2];
      if (fn > o.maxForce) {
        const free = distribute(
          F.map((v) => (v * o.maxForce) / fn),
          tau,
          cs,
          { wt: 0.5, iters: 20, parallel: !Tq },
        );
        cs.forEach((q, j) => {
          q.cap = Math.min(q.cap, Math.max(0, free[j][0] * q.n[0] + free[j][1] * q.n[1] + free[j][2] * q.n[2]));
        });
      }
    }
    const sol = distribute(F, tau, cs, { wt: Tq ? 1 : 0.5, parallel: !Tq });
    const tot = [0, 0, 0];
    for (const s of sol) for (let a = 0; a < 3; a++) tot[a] += s[a] * BW;
    let fric = 0;
    if (cs.length) {
      const nr = cs[0].n,
        fn = F[0] * nr[0] + F[1] * nr[1] + F[2] * nr[2],
        ft = Math.hypot(F[0] - fn * nr[0], F[1] - fn * nr[1], F[2] - fn * nr[2]);
      const avail =
        (cs.reduce((s, q) => s + q.mu, 0) / cs.length) * Math.max(0, fn) + cs.reduce((s, q) => s + q.coh, 0);
      if (ft > avail + 0.05) fric = Math.min(100, ft / Math.max(avail, 0.05));
    }
    const ob = T.bodyRow(i, 0);
    D.body[ob] = mass;
    for (let a = 0; a < 3; a++) {
      D.body[ob + B.com + a] = c[a];
      D.body[ob + B.vel + a] = V[3 * i + a];
      D.body[ob + B.ext + a] = tot[a];
      D.body[ob + B.acc + a] = A[3 * i + a];
      if (L) D.body[ob + B.L + a] = L[3 * i + a];
      if (Tq) D.body[ob + B.tq + a] = Tq[3 * i + a];
    }
    tracks.forEach((k, j) => {
      const p = [k.Q[3 * i], k.Q[3 * i + 1], k.Q[3 * i + 2]],
        r = Math.sqrt(k.area / Math.PI),
        oc = T.colRow(i, j);
      D.col.set([p[0], p[1] + r * 0.5, p[2], p[0], p[1] + r * 0.5, p[2], r * 0.5, r * 0.5], oc);
      const row = {
        collider: k.name,
        other: 'ground',
        material: o.material || '',
        pos: p,
        area: k.area,
        sink: k.sink[i],
        gap: k.gap[i],
      };
      if (k.on[i]) {
        const q = act.indexOf(k),
          f = sol[q].map((v) => v * BW),
          s = cs[q],
          fn = f[0] * s.n[0] + f[1] * s.n[1] + f[2] * s.n[2];
        const limN = Math.max(0, s.mu * fn) + s.coh * BW,
          ft = Math.hypot(f[0] - fn * s.n[0], f[1] - fn * s.n[1], f[2] - fn * s.n[2]);
        const grip = fric > 1 ? fric : limN > 1e-9 ? Math.min(1, ft / limN) : 0;
        const cont = i > 0 && k.on[i - 1];
        T.contact(
          {
            ...row,
            normal: s.n,
            force: f,
            pressure: fn / k.area,
            limit: limN,
            grip,
            slip: cont && k.f.slip !== false ? k.sp[i] : 0,
            intended: true,
          },
          { body: 0 },
        );
        if (!cont && i > 0)
          events.push({
            type: 'touchdown',
            t: time(i),
            collider: k.name,
            pos: p,
            vel: [0, 1, 2].map((a) => (p[a] - k.Q[3 * i - 3 + a]) / h),
            force: Math.hypot(...f),
            derived: true,
          });
      } else {
        if (i > 0 && k.on[i - 1])
          events.push({
            type: 'liftoff',
            t: time(i),
            collider: k.name,
            pos: p,
            vel: [0, 1, 2].map((a) => (p[a] - k.Q[3 * i - 3 + a]) / h),
            force: 0,
            derived: true,
          });
        if (k.gap[i] < 0) T.contact({ ...row, intended: false }, { body: 0, derived: true, noSupport: true });
      }
    });
    T.endFrame();
  }
  D.ground = sampleTerrain(ground, x0 - 0.5, z0 - 0.5, x1 + 0.5, z1 + 0.5, 0.05);
  events.sort((a, b) => a.t - b.t);
  const clip = new Clip();
  Object.assign(clip, { t0, hz, n, duration, events, meta: { source: 'audit', switches: D.switches } });
  clip.extra.probe = T.finish();
  const probe = makeProbe(clip, { height: o.ground ? ground : undefined, surface: o.surface });
  Object.defineProperty(probe, 'clip', { value: clip, enumerable: false });
  return probe;
}

export function auditClip(clip, o) {
  const p = makeProbe(clip),
    { com, feet, planted, ...rest } = o;
  const cache = new Map(),
    at = (t) => {
      let s = cache.get(t);
      if (!s) {
        s = Object.fromEntries(p.sample(t, { colliders: true }).colliders.map((c) => [c.name, c]));
        cache.set(t, s);
      }
      return s;
    };
  const mid = (t, name) => {
    const c = at(t)[name];
    return c.a.map((v, k) => (v + c.b[k]) / 2);
  };
  const D = clip.extra.probe,
    names = feet || D.colliders.filter((c) => c.kind === 'foot').map((c) => c.name);
  const sole = (t, name) => {
    const c = at(t)[name],
      lo = c.a[1] - c.ra <= c.b[1] - c.rb,
      q = lo ? c.a : c.b;
    return [q[0], q[1] - (lo ? c.ra : c.rb), q[2]];
  };
  return auditKinematic({
    t0: p.t0,
    hz: p.hz,
    duration: (D.n - 1) / p.hz,
    gravity: p.gravity,
    switches: p.switches,
    ground: (x, z) => p.groundAt(x, z, p.t0).h0,
    surface: (x, z, t) => p.ground(x, z, t + 1 / 15),
    ...rest,
    com: typeof com === 'function' ? com : (t) => mid(t, com),
    feet: names.map((name) => {
      const c = at(p.t0)[name];
      return {
        name,
        area: Math.PI * c.ra * c.ra,
        pos: (t) => sole(t, name),
        planted: planted && ((t) => planted(name, t)),
      };
    }),
  });
}
