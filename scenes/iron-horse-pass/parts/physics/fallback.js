//
import { clamp, curve, apply, norm, isVec, rotate, num } from './util.js';

/*                                                      */
function solidDist(o) {
  if (isVec(o.a) && isVec(o.b)) {
    const d = [0, 1, 2].map((i) => o.b[i] - o.a[i]),
      L2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1,
      r = o.radius > 0 ? o.radius : 0.15;
    return (p) => {
      const v = [p[0] - o.a[0], p[1] - o.a[1], p[2] - o.a[2]],
        u = clamp((v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / L2);
      return Math.hypot(v[0] - u * d[0], v[1] - u * d[1], v[2] - u * d[2]) - r;
    };
  }
  const q = isVec(o.quaternion, 4) ? o.quaternion : [0, Math.sin(num(o.yaw, 0) / 2), 0, Math.cos(num(o.yaw, 0) / 2)],
    qi = [-q[0], -q[1], -q[2], q[3]],
    h = [0, 1, 2].map((i) => Math.abs(o.half[i]));
  return (p) => {
    const e = rotate(
      qi,
      [0, 1, 2].map((i) => p[i] - o.center[i]),
    ).map((x, i) => Math.abs(x) - h[i]);
    return Math.min(Math.max(...e), 0) + Math.hypot(...e.map((x) => Math.max(x, 0)));
  };
}

/*                                                                                                   */
function stillSheet(C) {
  const { nu, nv } = C,
    O = C.origin,
    U = C.u,
    V = C.v,
    at = (i, k) => [0, 1, 2].map((j) => O[j] + (U[j] * i) / (nu - 1) + (V[j] * k) / (nv - 1));
  let n = norm([U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]]);
  if (isVec(C.back)) n = norm(C.back);
  else if (n[2] * O[2] < 0) n = n.map((x) => -x);
  const H = new Float64Array(nu * nv),
    S = (C.colliders || []).slice(0, 16).map(solidDist),
    gap = 0.03,
    drop = Math.hypot(...V) / (nv - 1),
    out = new Array(nu * nv);
  const off = (p, h) => p.map((x, j) => x + n[j] * h);
  if (S.length)
    for (let i = 0; i < nu; i++) {
      for (let k = 0; k < nv; k++) {
        const p = at(i, k);
        let top = 0;
        for (let h = 1.2; h > 0;) {
          const q = off(p, h);
          let d = 9;
          for (const f of S) d = Math.min(d, f(q) - gap);
          if (d < 0.003) {
            top = h;
            break;
          }
          h -= Math.max(d, 0.01);
        }
        H[k * nu + i] = Math.max(top, k ? H[(k - 1) * nu + i] : 0); //
      }
      for (let k = nv - 2; k >= 0; k--) H[k * nu + i] = Math.max(H[k * nu + i], H[(k + 1) * nu + i] - 0.6 * drop);
      for (let k = 0; k < nv; k++) H[k * nu + i] = Math.min(H[k * nu + i], k * drop);
    }
  for (let k = 0; k < nv; k++) for (let i = 0; i < nu; i++) out[k * nu + i] = off(at(i, k), H[k * nu + i]);
  return out;
}

export function fallbackCore(env, desc) {
  const V = desc.train.vehicles,
    E = env.E,
    R = env.driver / 2,
    Y = [0, 1, 0];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const quat = (x, y, z) => {
    //
    const [m00, m10, m20] = x,
      [m01, m11, m21] = y,
      [m02, m12, m22] = z,
      tr = m00 + m11 + m22;
    let q;
    if (tr > 0) {
      const s = Math.sqrt(tr + 1) * 2;
      q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4];
    } else if (m00 > m11 && m00 > m22) {
      const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
      q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
    } else if (m11 > m22) {
      const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
      q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s];
    } else {
      const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
      q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
    }
    return q;
  };
  const frame = (s) => {
    const position = env.at(s),
      a = env.at(s - 0.5),
      b = env.at(s + 0.5),
      forward = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]),
      right = norm(cross(forward, Y)),
      up = cross(right, forward);
    return { position, forward, up, right, grade: forward[1], curvature: 0, cant: 0 };
  };
  const speed = (t) => (env.sAt(t + 0.1) - env.sAt(t - 0.1)) / 0.2,
    full = Math.max(1, ...env.F.map((r) => r[3] || 0)),
    eff = env.F.map((r) => [r[0], (r[3] || 0) / full]);
  const a = E.driver_slip?.[0] ?? 1e9,
    b = E.grip_returns ?? a + 1;
  //
  const slip = (t) => (t > a && t < b ? 5 * Math.sin((Math.PI * (t - a)) / (b - a)) ** 2 : 0),
    over = (t) => {
      const u = clamp((t - a) / (b - a));
      return 5 * (b - a) * (u / 2 - Math.sin(2 * Math.PI * u) / (4 * Math.PI));
    };
  const trainAt = (t) => {
    const s = env.sAt(t),
      v = speed(t),
      e = curve(eff, t),
      sl = slip(t),
      w = s + over(t),
      c = (Math.PI * R) / 2;
    return {
      s,
      speed: v,
      accel: (speed(t + 0.25) - speed(t - 0.25)) * 2,
      effort: e,
      crank: w / R,
      slip: sl,
      tractiveEffort: e * full * 1e3,
      wheelDistance: w,
      beats: w / c,
      beatRate: (v + sl) / c,
      adhesion: sl ? 0.12 : 0.3,
      sand: curve(desc.train.sand, t, 0),
      demand: e * full * 1e3,
    };
  };
  const off = [];
  V.reduce((o, v, i) => {
    if (i) o += v.coupling?.gap || 0;
    off.push(o);
    return o + v.length;
  }, 0);
  const bodyAt = (i, t) => {
    const sup = V[i].supports || [V[i].length * 0.14, V[i].length * 0.86],
      s = env.sAt(t) - off[i],
      p = env.at(s - sup[0]),
      q = env.at(s - sup[1]),
      x = norm([p[0] - q[0], p[1] - q[1], p[2] - q[2]]),
      z = norm(cross(x, Y)),
      y = cross(z, x);
    return { position: p.map((c, k) => c + x[k] * sup[0]), quaternion: quat(x, y, z) };
  };
  let nb = 0,
    nc = 0;
  const lay = V.map((v) => {
    const sup = v.supports || [v.length * 0.14, v.length * 0.86],
      ax =
        v.axles ||
        sup.flatMap((s) => [
          { station: s - 0.84, radius: 0.42 },
          { station: s + 0.84, radius: 0.42 },
        ]);
    const m = {
      body: nb,
      trucks: [nb + 1, nb + 2],
      wheels: ax.map((_, k) => nb + 3 + k),
      contacts: [nc, ax.length * 2],
    };
    nb += 3 + ax.length;
    nc += ax.length * 2;
    return { m, sup, ax };
  });
  let ncl = 0;
  const cm = (desc.cloth || []).map((c) => {
    const m = { first: ncl, nu: c.nu, nv: c.nv, carrier: c.carrier ?? -1 };
    ncl += c.nu * c.nv;
    return m;
  });
  const sheets = cm.map((c, n) => stillSheet(desc.cloth[n]));
  const nbent = desc.trestle.bents.length,
    s0 = desc.trestle.bents[0].s,
    nd = Math.floor((desc.trestle.bents[nbent - 1].s - s0) / 0.5) + 1;
  const z = (n) => new Float32Array(n),
    out = {
      bodies: z(nb * 8),
      vehicles: z(V.length * 8),
      contacts: z(nc * 8),
      deck: z(nd * 4),
      plants: z(desc.plants.length * 8),
      particles: z(0),
      steam: z(0),
      cloth: z(ncl * 8),
    };
  const W = desc.wind,
    windTable = env.windTable(W.direction[0], W.direction[1], W.speed, W.turbulence),
    wd = env.windFromTable(windTable, W.turbulence, env.ground);
  const ev =
      a < 1e8
        ? [
            [a, 6],
            [b, 7],
          ]
        : [],
    events = new Float32Array(ev.flatMap(([t, k]) => [t, k, ...env.at(env.sAt(t)), 0, R, 0]));
  const put = (i, p, q, ang = 0) => out.bodies.set([p[0], p[1], p[2], ang, ...q], i * 8);
  return {
    isFallback: true,
    out,
    count: { particles: 0, steam: 0 },
    events,
    windTable,
    trainAt,
    bodyAt,
    trackAt: frame,
    meta: {
      duration: env.duration,
      bakeMs: 0,
      memoryBytes: 0,
      vehicles: lay.map((l) => l.m),
      deck: { s0, ds: 0.5, count: nd },
      plants: desc.plants.length,
      particles: { capacity: 0, kinds: ['dust', 'grit', 'drop', 'needle', 'leaf', 'straw', 'chip'] },
      steam: { capacity: 0, total: 0, jets: desc.jets.map((j) => ({ kind: j.kind, first: 1, end: 1 })) },
      cloth: cm,
      spans: [],
      eventKinds: ['exhaust', 'coupler', 'joint', 'flange', 'stone', 'splash', 'slip', 'grip'],
    },
    evaluate(t) {
      t = clamp(t, 0, env.duration);
      const q = trainAt(t);
      lay.forEach(({ m, sup, ax }, i) => {
        const P = bodyAt(i, t),
          s = q.s - off[i];
        put(m.body, P.position, P.quaternion);
        sup.forEach((st, k) => {
          const f = frame(s - st);
          put(m.trucks[k], f.position, quat(f.forward, f.up, f.right));
        });
        ax.forEach((A, k) => {
          const f = frame(s - A.station);
          put(m.wheels[k], f.position, quat(f.forward, f.up, f.right), (A.driven ? q.wheelDistance : s) / A.radius);
          for (let g = 0; g < 2; g++)
            out.contacts.set(
              [...env.at(s - A.station, g ? 0.75 : -0.75), (V[i].mass * 4.9) / ax.length, 800, 0, 0, 0],
              (m.contacts[0] + 2 * k + g) * 8,
            );
        });
        out.vehicles.set([s, q.speed, 0, 0, 0, 0, 0, 0], i * 8);
      });
      cm.forEach((c, n) => {
        const C = desc.cloth[n],
          P = c.carrier >= 0 ? bodyAt(c.carrier, t) : { position: [0, 0, 0], quaternion: [0, 0, 0, 1] },
          o = apply(P, [0, 0, 0]),
          nn = apply(P, norm(cross(C.u, C.v)));
        for (let k = 0; k < c.nv; k++)
          for (let i = 0; i < c.nu; i++)
            out.cloth.set(
              [...apply(P, sheets[n][k * c.nu + i]), 1, nn[0] - o[0], nn[1] - o[1], nn[2] - o[2], 0],
              (c.first + k * c.nu + i) * 8,
            );
      });
      return out;
    },
    air: wd.at,
    sway: () => [0, 0, 0],
    plantFreq: (k, h) => (k === 'grass' ? 1.7 : clamp(5 / Math.max(h, 2), 0.2, 3)),
    deckAt: () => ({ dy: 0, lateral: 0, twist: 0, shake: 0 }),
    locate(x, y, zz) {
      const q = env.project(x, zz);
      return Math.abs(q.lat) < 24 ? { s: q.s, lateral: q.lat } : null;
    },
    snapshot: () => null,
  };
}
