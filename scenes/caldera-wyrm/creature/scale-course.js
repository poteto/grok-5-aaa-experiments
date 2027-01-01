const G = 9.81,
  HZ = 60,
  T0 = -6,
  T1 = 36,
  N = (T1 - T0) * HZ + 1,
  dt = 1 / HZ;
const T = (i) => T0 + i * dt,
  I = (t) => Math.round((t - T0) * HZ);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, u) => a + (b - a) * u;
const sm = (a, b, x) => {
  const u = clamp((x - a) / (b - a), 0, 1);
  return u * u * u * (u * (u * 6 - 15) + 10);
};

function track(K) {
  const n = K.length,
    m = new Array(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const a = (K[i][1] - K[i - 1][1]) / (K[i][0] - K[i - 1][0]),
      b = (K[i + 1][1] - K[i][1]) / (K[i + 1][0] - K[i][0]);
    m[i] = a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  }
  return (t) => {
    if (t <= K[0][0]) return K[0][1];
    if (t >= K[n - 1][0]) return K[n - 1][1];
    let i = 0;
    while (t > K[i + 1][0]) i++;
    const h = K[i + 1][0] - K[i][0],
      u = (t - K[i][0]) / h,
      p = K[i][1],
      d = K[i + 1][1] - p,
      v0 = m[i] * h,
      v1 = m[i + 1] * h;
    return (
      p +
      u * (v0 + u * u * (10 * d - 6 * v0 - 4 * v1 + u * (-15 * d + 8 * v0 + 7 * v1 + u * (6 * d - 3 * v0 - 3 * v1))))
    );
  };
}
function blur(a, r, passes = 2) {
  let s = Float64Array.from(a);
  for (let p = 0; p < passes; p++) {
    const o = new Float64Array(s.length);
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += s[clamp(k, 0, s.length - 1)];
    for (let i = 0; i < s.length; i++) {
      o[i] = acc / (2 * r + 1);
      acc += s[clamp(i + r + 1, 0, s.length - 1)] - s[clamp(i - r, 0, s.length - 1)];
    }
    s = o;
  }
  return s;
}
const qAxis = (x, y, z, a) => {
  const s = Math.sin(a / 2);
  return [x * s, y * s, z * s, Math.cos(a / 2)];
};
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qrot = (q, v) => {
  const tx = 2 * (q[1] * v[2] - q[2] * v[1]),
    ty = 2 * (q[2] * v[0] - q[0] * v[2]),
    tz = 2 * (q[0] * v[1] - q[1] * v[0]);
  return [
    v[0] + q[3] * tx + q[1] * tz - q[2] * ty,
    v[1] + q[3] * ty + q[2] * tx - q[0] * tz,
    v[2] + q[3] * tz + q[0] * ty - q[1] * tx,
  ];
};

export function buildCourse(K, guide, yaw, roll, ground) {
  const A = () => new Float64Array(N),
    X0 = A(),
    Y0 = A(),
    Z0 = A(),
    H0 = A(),
    R0 = A(),
    X = A(),
    Y = A(),
    Z = A(),
    H = A(),
    V = A(),
    B = A(),
    Wt = A(),
    D = A();
  let last = yaw(0);
  for (let i = 0; i < N; i++) {
    const t = T(i),
      p = guide(t);
    X[i] = X0[i] = p[0];
    Y[i] = Y0[i] = p[1];
    Z[i] = Z0[i] = p[2];
    let a = yaw(t);
    a += 2 * Math.PI * Math.round((last - a) / (2 * Math.PI));
    H[i] = H0[i] = last = a;
    R0[i] = roll(t);
  }
  const rate0 = (i) => {
    const a = clamp(i - 3, 0, N - 1),
      b = clamp(i + 3, 0, N - 1);
    return (H0[b] - H0[a]) / ((b - a) * dt);
  };
  const sp0 = (i) => {
    const a = clamp(i - 2, 0, N - 1),
      b = clamp(i + 2, 0, N - 1);
    return Math.hypot(X0[b] - X0[a], Z0[b] - Z0[a]) / ((b - a) * dt);
  };
  const gain = K.gain ?? 1.1,
    maxB = K.maxBank ?? 0.5,
    clear = K.clear ?? 19;
  const leg = (L, at, dir) => {
    if (!L) return;
    const i0 = I(at),
      kr = L.turn && track(L.turn),
      sp = L.speed && track(L.speed),
      lf = L.lift ? track(L.lift) : () => 0,
      bk = L.bank && track(L.bank),
      bl = L.blend ?? 2;
    let x = X0[i0],
      z = Z0[i0],
      a = H0[i0];
    const end = dir < 0 ? 0 : N - 1;
    for (let i = i0 + dir; i >= 0 && i < N; i += dir) {
      const t = T(i),
        tm = t - (dir * dt) / 2,
        w = sm(0, bl, Math.abs(tm - at));
      const k = kr ? lerp(rate0(i), kr(tm), w) : rate0(i),
        v = sp ? lerp(sp0(i), sp(tm), w) : sp0(i);
      a += (dir * k * dt) / 2;
      x += dir * Math.cos(a) * v * dt;
      z += dir * Math.sin(a) * v * dt;
      a += (dir * k * dt) / 2;
      if (kr || sp) {
        X[i] = x;
        Z[i] = z;
        H[i] = a;
      }
      V[i] = v;
      Wt[i] = sm(0, bl, Math.abs(t - at));
      D[i] = lf(t) * sm(0, 1, Math.abs(t - at));
      const want = bk ? bk(t) : clamp(Math.atan((v * k) / G) * gain, -maxB, maxB);
      B[i] = (want - R0[i]) * Wt[i];
    }
    const st = 6,
      n = Math.floor(Math.abs(end - i0) / st) + 1,
      need = new Float64Array(n);
    for (let j = 0; j < n; j++) {
      const i = i0 + dir * j * st;
      let g = -1e9;
      for (let q = 0; q <= 8; q++) {
        const r = q < 8 ? 14 : 0,
          h = ground(X[i] + r * Math.cos(q * 0.785), Z[i] + r * Math.sin(q * 0.785));
        if (Number.isFinite(h)) g = Math.max(g, h);
      }
      need[j] = clamp(g + clear - (Y0[i] + D[i]), 0, Math.max(0, -D[i]) + 30);
    }
    for (let j = 1; j < n; j++) need[j] = Math.max(need[j], need[j - 1] - 0.5);
    for (let j = n - 2; j >= 0; j--) need[j] = Math.max(need[j], need[j + 1] - 0.5);
    const s = blur(need, 8);
    for (let i = i0 + dir; i >= 0 && i < N; i += dir) {
      const q = Math.min(n - 1.001, Math.abs(i - i0) / st),
        j = q | 0;
      Y[i] = Y0[i] + D[i] + lerp(s[j], s[j + 1], q - j) * sm(0, 1.5, Math.abs(T(i) - at));
    }
  };
  leg(K.in, K.inAt ?? 10.5, -1);
  leg(K.out, K.outAt ?? 24, 1);
  const inAt = K.inAt ?? 10.5,
    outAt = K.outAt ?? 24;
  const P = A();
  for (let i = 6; i < N - 6; i++)
    if (Wt[i] > 0 || D[i])
      P[i] = clamp(
        Math.atan(
          (D[i + 6] - D[i - 6] + (Y[i + 6] - Y0[i + 6] - D[i + 6]) - (Y[i - 6] - Y0[i - 6] - D[i - 6])) /
            (12 * dt) /
            Math.max(V[i], 12),
        ) * (K.pitch ?? 0.7),
        -0.25,
        0.25,
      );
  const Bs = blur(B, 18),
    Ps = blur(P, 24);
  const Q = new Float64Array(N * 4),
    O = new Float64Array(N * 3),
    DK = A();
  for (let i = 0; i < N; i++) {
    const t = T(i),
      away = t < inAt ? inAt - t : t > outAt ? t - outAt : 0,
      e = sm(0, 0.6, away);
    if (away <= 0) {
      Q[i * 4 + 3] = 1;
      continue;
    }
    const dh = H[i] - H0[i],
      f0 = [Math.cos(H0[i]), Math.sin(H0[i])],
      r0 = [-f0[1], f0[0]];
    const qy = qAxis(0, 1, 0, -dh),
      qr = qAxis(f0[0], 0, f0[1], Bs[i] * e),
      qp = qAxis(r0[0], 0, r0[1], Ps[i] * e);
    const q = qmul(qy, qmul(qp, qr));
    Q.set(q, i * 4);
    const c = qrot(q, [X0[i], Y0[i], Z0[i]]);
    O[i * 3] = X[i] - c[0];
    O[i * 3 + 1] = Y[i] - c[1];
    O[i * 3 + 2] = Z[i] - c[2];
    const a = clamp(i - 6, 0, N - 1),
      b = clamp(i + 6, 0, N - 1);
    DK[i] = ((H[b] - H[a] - (H0[b] - H0[a])) / ((b - a) * dt)) * e;
  }
  const DKs = blur(DK, 12);
  const fr = (t) => clamp((t - T0) * HZ, 0, N - 1.001);
  const lin = (arr, t) => {
    const f = fr(t),
      i = f | 0;
    return arr[i] + (arr[i + 1] - arr[i]) * (f - i);
  };
  const active = (t) => (t < inAt && !!K.in) || (t > outAt && !!K.out);
  const at = (t) => {
    const f = fr(t),
      i = f | 0,
      u = f - i,
      q = [0, 1, 2, 3].map((k) => lerp(Q[i * 4 + k], Q[i * 4 + 4 + k], u)),
      l = Math.hypot(...q) || 1;
    return {
      q: q.map((v) => v / l),
      o: [0, 1, 2].map((k) => lerp(O[i * 3 + k], O[i * 3 + 3 + k], u)),
      dk: lerp(DKs[i], DKs[i + 1], u),
    };
  };
  const pos = (t) => (active(t) ? [lin(X, t), lin(Y, t), lin(Z, t)] : guide(t));
  return {
    active,
    at,
    position: pos,
    yaw: (t) => (active(t) ? lin(H, t) : yaw(t)),
    bank: (t) => lin(R0, t) + lin(Bs, t),
    velocity: (t) => {
      const a = pos(t - 0.05),
        b = pos(t + 0.05);
      return [(b[0] - a[0]) * 10, (b[1] - a[1]) * 10, (b[2] - a[2]) * 10];
    },
    lead: K.lead ?? 0.8,
    trail: K.trail ?? 0.5,
  };
}

export function carry(course, A, BONES, BI) {
  const NB = BONES.length,
    O = A.origin;
  const neck = [],
    tail = [];
  for (let n = 1; BI['neck' + n] !== undefined; n++) neck.push(BI['neck' + n]);
  for (let n = 1; BI['tail' + n] !== undefined; n++) tail.push(BI['tail' + n]);
  const share = new Float64Array(NB),
    grp = new Int8Array(NB);
  BONES.forEach((b, i) => {
    const ni = neck.indexOf(i),
      ti = tail.indexOf(i);
    if (ni >= 0) {
      share[i] = (ni + 1) / neck.length;
      grp[i] = 1;
    } else if (ti >= 0) {
      share[i] = (ti + 1) / tail.length;
      grp[i] = 2;
    } else if (b.parent >= 0 && grp[b.parent] === 1) {
      share[i] = share[b.parent];
      grp[i] = 1;
    }
  });
  let C = course;
  const bend = (g, s, dk) => (g === 1 ? s * dk * C.lead : -s * s * dk * C.trail);
  const pt = (M, p) => {
    const r = qrot(M.q, p);
    return [r[0] + M.o[0], r[1] + M.o[1], r[2] + M.o[2]];
  };
  const headAt = (X, b) => {
    const j = b * 8,
      r = qrot([X[j], X[j + 1], X[j + 2], X[j + 3]], BONES[b].head);
    return [r[0] + X[j + 4], r[1] + X[j + 5], r[2] + X[j + 6]];
  };
  const bendQ = (g, s, dk) => qAxis(0, 1, 0, -bend(g, s, dk));
  const self = {
    set(c) {
      C = c;
    },
    get course() {
      return C;
    },
    on: (t) => !!C && C.active(t),
    pose(t, X, ch) {
      if (!self.on(t)) return X;
      const M = C.at(t),
        piv = [null, neck.length ? headAt(X, neck[0]) : null, tail.length ? headAt(X, tail[0]) : null];
      const ro = qrot(M.q, O),
        off = [ro[0] + M.o[0] - O[0], ro[1] + M.o[1] - O[1], ro[2] + M.o[2] - O[2]];
      for (let b = 0; b < NB; b++) {
        const j = b * 8;
        let q = [X[j], X[j + 1], X[j + 2], X[j + 3]],
          p = [X[j + 4], X[j + 5], X[j + 6]];
        const g = grp[b];
        if (g && M.dk) {
          const c = piv[g],
            bq = bendQ(g, share[b], M.dk),
            r = qrot(bq, [p[0] - c[0], p[1] - c[1], p[2] - c[2]]);
          q = qmul(bq, q);
          p = [r[0] + c[0], r[1] + c[1], r[2] + c[2]];
        }
        const q2 = qmul(M.q, q),
          p2 = qrot(M.q, p);
        X[j] = q2[0];
        X[j + 1] = q2[1];
        X[j + 2] = q2[2];
        X[j + 3] = q2[3];
        X[j + 4] = p2[0] + off[0];
        X[j + 5] = p2[1] + off[1];
        X[j + 6] = p2[2] + off[2];
      }
      if (ch && ch.length > 14) ch.set(qrot(M.q, [ch[12], ch[13], ch[14]]), 12);
      return X;
    },
    point(t, p) {
      return self.on(t) ? pt(C.at(t), p) : p;
    },
    dir(t, d) {
      return self.on(t) ? qrot(C.at(t).q, d) : d;
    },
    state(t, s) {
      if (!self.on(t)) return s;
      const M = C.at(t),
        P = (p) => pt(M, p),
        Dv = (d) => qrot(M.q, d);
      const bq = bendQ(1, 0.75, M.dk),
        c = [s.position[0] + s.forward[0] * 3, s.position[1] + s.forward[1] * 3, s.position[2] + s.forward[2] * 3];
      const hp = (p) => {
        const r = qrot(bq, [p[0] - c[0], p[1] - c[1], p[2] - c[2]]);
        return P([r[0] + c[0], r[1] + c[1], r[2] + c[2]]);
      };
      const dv = C.velocity(t),
        v0 = A.state(t).velocity,
        g0 = C.oldVel(t);
      const rv = Dv([v0[0] - g0[0], v0[1] - g0[1], v0[2] - g0[2]]);
      const h = s.head,
        w = s.downwash;
      return {
        ...s,
        position: P(s.position),
        velocity: [dv[0] + rv[0], dv[1] + rv[1], dv[2] + rv[2]],
        forward: Dv(s.forward),
        up: Dv(s.up),
        right: Dv(s.right),
        head: {
          ...h,
          position: hp(h.position),
          forward: Dv(qrot(bq, h.forward)),
          mouth: hp(h.mouth),
          eyeL: hp(h.eyeL),
          eyeR: hp(h.eyeR),
        },
        downwash: { ...w, position: P(w.position), direction: Dv(w.direction) },
        wingtips: s.wingtips.map(P),
      };
    },
    subject(t, s) {
      return self.on(t) ? { ...s, position: pt(C.at(t), s.position) } : s;
    },
    occluders(t, o) {
      if (!self.on(t)) return o;
      const M = C.at(t);
      for (const c of o.capsules || o) {
        c.a = pt(M, c.a);
        c.b = pt(M, c.b);
      }
      for (const s of o.sheets || []) s.points = s.points.map((p) => pt(M, p));
      return o;
    },
    rawPose(t, r) {
      if (!self.on(t)) return r;
      const M = C.at(t);
      for (let b = 0; b < NB; b++) {
        r.q.set(qmul(M.q, Array.from(r.q.subarray(b * 4, b * 4 + 4))), b * 4);
        r.t.set(pt(M, r.t.subarray(b * 3, b * 3 + 3)), b * 3);
      }
      for (let k = 0; k < r.joints.length; k += 3) r.joints.set(pt(M, r.joints.subarray(k, k + 3)), k);
      return r;
    },
  };
  return self;
}

export function courseFor(K, film, A, ground) {
  const guide = film.flight?.position || film.center;
  const yaw = (t) => {
    const f = film.path(t).forward;
    return Math.atan2(f[2], f[0]);
  };
  const dbg = A.debug,
    roll = dbg?.rollC && dbg.I ? (t) => dbg.rollC[dbg.I(t)] : (t) => -Math.asin(clamp(A.state(t).right[1], -1, 1));
  const C = buildCourse(K, guide, yaw, roll, ground);
  C.oldVel = (t) => {
    const a = guide(t - 0.05),
      b = guide(t + 0.05);
    return [(b[0] - a[0]) * 10, (b[1] - a[1]) * 10, (b[2] - a[2]) * 10];
  };
  return C;
}

export function attach(K, film, A, ground, BONES, BI, physics) {
  if (!K || !film || !A.lands || typeof film.path !== 'function') return null;
  try {
    const H = carry(courseFor(K, film, A, ground), A, BONES, BI);
    H.rebuild = (K2) => H.set(K2 ? courseFor(K2, film, A, ground) : null);
    if (physics && typeof physics.simulate === 'function') {
      const sim = physics.simulate;
      physics.simulate = async (...a) => {
        const c = H.course;
        H.set(null);
        try {
          return await sim.apply(physics, a);
        } finally {
          H.set(c);
        }
      };
    }
    A.__carry = H;
    return H;
  } catch (e) {
    console.warn('scale course skipped:', e);
    return null;
  }
}
