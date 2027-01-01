function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len = (a) => Math.hypot(a[0], a[1], a[2]),
  norm = (a) => mul(a, 1 / (len(a) || 1));
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  mix = (a, b, t) => a + (b - a) * t;

export const MURMUR = {
  seed: 3,
  span: 1.7,
  sep: 4.5,
  rate: 15,
  scale: 0.8,
  keep: 27,
  flight: [{ n: 60, a: [0.75, 0.3], b: [0.5, 0.45], d: [8, 2], burst: 0.4, r: [11, 3.5, 8] }],
  flight2: [{ n: 50, a: [0.7, 0.1], b: [0.4, 0.55], d: [12, 6], burst: 0.5, r: [10, 3.5, 7] }],
  landing: [{ n: 60, a: [0.6, -0.1], b: [0.8, 0.5], d: [10, 16], burst: 0.4, r: [10, 4, 8], abs: true, out: true }],
  perched: [{ n: 16, a: [0.5, 0.3], b: [1.0, 0.5], d: [14, 18], burst: 2, r: [5, 2, 5], abs: true }],
  launch: [{ n: 54, a: [0.45, 0.35], b: [0.75, 0.5], d: [12, 16], burst: 0.38, r: [10, 4, 8], abs: true }],
  order: ['flight', 'none', 'flight2', 'flight', 'none'],
  flight3: [{ n: 36, a: [-0.75, 0.55], b: [-1.1, 0.4], d: [12, 10], burst: 0.15, r: [9, 3, 7], back: true }],
};

export function simulateFlocks(film, opt = {}) {
  const O = { ...MURMUR, ...opt },
    R = rng(O.seed),
    S = film.samples,
    G = film.ground,
    dtS = S[1].t - S[0].t,
    dur = S[S.length - 1].t;
  const at = (t) => S[clamp(Math.round(t / dtS), 0, S.length - 1)];
  const ground = (x, z) => {
    const i = clamp(Math.round((x - G.x0) / G.step), 0, G.nx - 1),
      j = clamp(Math.round((z - G.z0) / G.step), 0, G.nz - 1);
    return G.h[j * G.nx + i];
  };
  const cam = (s) => {
    const f = norm(sub(s.c, s.e)),
      r = norm(cross(f, [0, 1, 0]));
    return {
      e: s.e,
      f,
      r,
      u: cross(r, f),
      ty: Math.tan((s.fov * Math.PI) / 360),
      tx: (Math.tan((s.fov * Math.PI) / 360) * 16) / 9,
    };
  };
  const body = (s) => add(s.p, [0, 4 * s.g, 0]);
  const gs = () => (R() + R() + R() - 1.5) * 1.4;
  const flocks = [];
  let nf_ = 0;
  for (const sh of film.shots) {
    const t0 = sh.start,
      t1 = sh.end,
      L = t1 - t0,
      sm = at(t0 + L / 2),
      cm = cam(sm),
      D = len(sub(body(sm), cm.e));
    if (D > 400) continue;
    const inS = (t) => at(clamp(t, t0 + 0.05, t1 - 0.1));
    const side = dot(sm.f, cm.r) >= 0 ? 1 : -1;
    const kind =
      t0 < film.touchdown && t1 > film.touchdown
        ? 'landing'
        : t0 < film.liftoff && t1 > film.liftoff
          ? 'launch'
          : t0 >= film.touchdown && t1 <= film.liftoff + 0.5
            ? 'perched'
            : 'flight';
    if (kind === 'perched' && D * cm.tx < 18.5) continue;
    const set = kind === 'flight' ? O.order[nf_++ % O.order.length] : kind;
    for (const F of (O.shots && O.shots[sh.name]) || O[set] || []) {
      const n = Math.round(F.n * O.scale),
        tb = kind === 'landing' ? film.touchdown - 0.5 : kind === 'launch' ? film.liftoff - 0.2 : t0 + L * F.burst;
      const goal = (t) => {
        const s = inS(t),
          c = cam(s),
          d = sub(body(s), c.e),
          z = dot(d, c.f),
          k = (t - t0) / L;
        let x = mix(F.a[0], F.b[0], k) * side,
          y = mix(F.a[1], F.b[1], k);
        if (!F.abs) {
          const kx = Math.min(1, 40 / (z * c.tx));
          x = x * kx + dot(d, c.r) / z / c.tx;
          y = y * kx + dot(d, c.u) / z / c.ty;
        }
        x = clamp(x, F.abs ? -1.2 : -0.72, F.abs ? 1.2 : 0.72);
        y = clamp(y, -0.65, 0.5);
        const zz = z + mix(F.d[0], F.d[1], k);
        const g = mad(mad(mad(c.e, c.f, zz), c.r, x * zz * c.tx), c.u, y * zz * c.ty);
        g[1] = Math.max(g[1], ground(g[0], g[2]) + 8);
        return g;
      };
      const pre = 1.0,
        dt = 1 / O.rate,
        nf = Math.ceil(L * O.rate) + 1,
        np = Math.round(pre * O.rate);
      const GT = [];
      for (let k = -np - 8; k < nf + 8; k++) GT.push(goal(t0 + k * dt));
      const gs_ = (k) => {
        let a = [0, 0, 0];
        for (let j = -6; j <= 6; j++) a = add(a, GT[clamp(k + np + 8 + j, 0, GT.length - 1)]);
        return mul(a, 1 / 13);
      };
      const P = new Float32Array(n * 3),
        V = new Float32Array(n * 3),
        off = new Float32Array(n * 3),
        alarm = new Float32Array(n),
        esc = new Float32Array(n * 3),
        ph = new Float32Array(n),
        grp = new Uint8Array(n);
      const g0 = gs_(-np),
        v0 = mul(sub(gs_(1), gs_(0)), O.rate);
      const ax = norm([cm.r[0], 0, cm.r[2]]),
        az = norm([cm.f[0], 0, cm.f[2]]);
      const lobes = [0, 1, 2].map((i) => [(i - 1) * 0.9 + gs() * 0.3, (i - 1) * 0.5 + gs() * 0.4, gs() * 0.6]);
      const escG = [0, 1, 2, 3].map((i) => {
        let a = (i / 4) * 6.283 + R();
        if (!F.back) a = (side > 0 ? 0 : Math.PI) + side * ((i / 3) * 2.4 - 1.2 + R() * 0.3);
        return norm(add(add(mul(ax, Math.cos(a)), [0, Math.sin(a) * 0.8, 0]), mul(az, 0.3 + gs() * 0.4)));
      });
      for (let i = 0; i < n; i++) {
        const l = lobes[i % 3];
        grp[i] = (i >> 1) % 4;
        ph[i] = R() * 6.283;
        const u = l[0] * 0.7 + gs() * 0.55,
          o = add(
            add(mul(ax, u * F.r[0] * 1.15), [0, (Math.sin(u * 2.2 + l[2]) * 0.7 + gs() * 0.5) * F.r[1], 0]),
            mul(az, (l[2] + gs() * 0.7) * F.r[2]),
          );
        off.set(o, i * 3);
        P.set(add(g0, o), i * 3);
        V.set(add(v0, [gs(), gs() * 0.5, gs()]), i * 3);
        esc.set(norm(add(add(escG[grp[i]], mul(norm(o), 0.6)), [gs() * 0.3, gs() * 0.3, gs() * 0.3])), i * 3);
      }
      const pos = new Float32Array(nf * n * 3),
        al = new Float32Array(nf * n),
        A = new Float32Array(n * 3);
      const nb = Array.from({ length: n }, (_, i) =>
        Array.from({ length: 6 }, () => (R() * n) | 0).map((j, q) => (q < 4 ? (i + 3 * (q + 1)) % n : j)),
      );
      for (let k = -np; k < nf; k++) {
        const t = t0 + k * dt,
          s = inS(t),
          dp = body(s),
          g = gs_(k),
          gv = mul(sub(gs_(k + 1), gs_(k - 1)), O.rate / 2),
          c = cam(s);
        for (let i = 0; i < n; i++) {
          const o = i * 3,
            p = [P[o], P[o + 1], P[o + 2]],
            v = [V[o], V[o + 1], V[o + 2]];
          let sep = [0, 0, 0],
            ali = [0, 0, 0],
            coh = [0, 0, 0],
            na = 0;
          for (const j of nb[i]) {
            const q = j * 3,
              d = [p[0] - P[q], p[1] - P[q + 1], p[2] - P[q + 2]],
              l = len(d) + 1e-3;
            if (l < O.sep) sep = mad(sep, d, ((O.sep - l) / l) * 5);
            ali = add(ali, [V[q], V[q + 1], V[q + 2]]);
            coh = mad(coh, d, -1 / 6);
            na = Math.max(na, alarm[j]);
          }
          ali = sub(mul(ali, 1 / 6), v);
          const dd = sub(p, dp),
            dl = len(dd);
          if (t > tb && alarm[i] === 0 && (dl < 40 + (t - tb) * 40 || na > 0.25)) alarm[i] = 0.01;
          if (alarm[i] > 0) alarm[i] = Math.min(1, alarm[i] + dt * 2.5);
          const a = alarm[i],
            w = Math.sin(t * 1.3 + ph[i] * 0.3 + grp[i]);
          const home = add(
            mad(g, [off[o], off[o + 1] + w * 1.2, off[o + 2]], 1 + a * 1.3),
            mul(esc.subarray(o, o + 3), a * Math.min(12, (t - tb) * 9)),
          );
          let acc = add(mul(sub(home, p), 2.2 - a), mul(sub(gv, v), 1.6));
          acc = add(add(add(acc, sep), mul(ali, 0.8)), mul(coh, 0.1 * (1 - a)));
          acc = mad(acc, [esc[o], esc[o + 1], esc[o + 2]], 10 * a * Math.max(0, 1 - (t - tb) / 1.5));
          const ahead = mad(dp, s.v, 0.5),
            da = sub(p, ahead),
            la = Math.min(dl, len(da));
          if (la < O.keep) {
            let away = norm(
              sub(
                dd,
                mul(norm(s.v[0] || s.v[2] ? s.v : [1, 0, 0]), dot(dd, norm(s.v[0] || s.v[2] ? s.v : [1, 0, 0])) * 0.8),
              ),
            );
            acc = mad(acc, away, (O.keep - la) * 4);
          }
          {
            const rd = sub(p, c.e),
              zb = dot(rd, c.f),
              zd = dot(sub(dp, c.e), c.f),
              q = mad(c.e, rd, zd / Math.max(zb, 1)),
              off2 = sub(q, mad(dp, c.r, side * 3)),
              ox = dot(off2, c.r),
              oy = dot(off2, c.u),
              e2 = Math.hypot(ox / 19, oy / 13);
            if (e2 < 1) acc = mad(acc, norm(add(mul(c.r, ox / 19), mul(c.u, oy / 13))), (1 - e2) * 70);
          }
          const dc = sub(p, c.e),
            lc = len(dc);
          if (lc < 35) acc = mad(acc, norm(dc), (35 - lc) * 3);
          const gh = p[1] - ground(p[0], p[2]);
          if (gh < 6) acc[1] += (6 - gh) * 8;
          const am = len(acc);
          if (am > 45) acc = mul(acc, 45 / am);
          A.set(acc, o);
        }
        for (let i = 0; i < n * 3; i++) {
          V[i] += A[i] * dt;
          P[i] += V[i] * dt;
        }
        if (k >= 0) {
          pos.set(P, k * n * 3);
          al.set(alarm, k * n);
        }
      }
      flocks.push({ shot: sh.name, start: t0, end: t1, n, span: O.span, pos, alarm: al });
    }
  }
  return { rate: O.rate, flocks };
}
