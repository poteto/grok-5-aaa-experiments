import {
  G,
  clamp,
  sstep,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  norm,
  lerp3,
  fin,
  v3,
  table,
} from '../solver/common.js';

export const PAD_IDS = ['hindL', 'hindR', 'foreL', 'foreR'];
const NOMINAL = [
  [-3.0, -1.9],
  [-2.6, 1.9],
  [3.2, -3.9],
  [3.6, 3.7],
];
const HZ = 30,
  T0 = -3;

export function markGentle(strikes) {
  const power = (s) => len(s.impulse) * (0.5 + (s.strength ?? 0.7));
  for (const kind of ['contact', 'release']) {
    const ss = strikes.filter((s) => s.kind === kind),
      top = Math.max(0, ...ss.map(power));
    const hard = ss.filter((s) => power(s) >= 0.5 * top).map((s) => s.t),
      lo = Math.min(...hard),
      hi = Math.max(...hard);
    for (const s of ss) {
      const r = power(s) / (top || 1),
        gap = kind === 'contact' ? s.t - hi : lo - s.t;
      if (r < 0.5 && gap > (r < 0.2 ? 0.6 : 1.0)) s.gentle = true;
    }
  }
  return strikes;
}

export function findTimes(film, C, duration) {
  let TD = C?.touchdown ?? film.touchdown,
    TO = C?.liftoff ?? film.liftoff;
  if (C && Array.isArray(C.events) && C.events.some((e) => e.kind === 'contact')) {
    TD = Math.min(...C.events.filter((e) => e.kind === 'contact').map((e) => e.t));
    const rel = C.events.filter((e) => e.kind === 'release').map((e) => e.t);
    if (rel.length) TO = Math.max(...rel);
  }
  if (!Number.isFinite(TD) && film.path && !(C && 'touchdown' in C && C.touchdown === null)) {
    for (let t = 0; t <= duration; t += 0.1) {
      const g = film.path(t).grounded || 0;
      if (!Number.isFinite(TD) && g > 0.95) TD = t;
      else if (Number.isFinite(TD) && g < 0.95 && !Number.isFinite(TO)) {
        TO = t;
        break;
      }
    }
  }
  if (C && 'touchdown' in C && C.touchdown === null) return [null, null];
  if (!Number.isFinite(TD)) return [null, null];
  return [TD, Number.isFinite(TO) && TO > TD ? TO : duration + 8];
}

export function perchFrame(film, W, t) {
  const p = film.perch || W.perch || { position: [0, 0, 0] };
  let f = p.forward || p.heading || (t != null && film.path ? film.path(t).forward : [1, 0, 0]);
  f = norm([f[0], 0, f[2]], [1, 0, 0]);
  return { position: v3(p.position), forward: f, right: cross(f, [0, 1, 0]), radius: p.radius || 6 };
}

export function creatureInput({ C = {}, film, W, ground, groundNormal, duration = 30 }) {
  const [TD, TO] = findTimes(film, C, duration);
  const perch = perchFrame(film, W, TD == null ? null : (TD + Math.min(TO, duration)) / 2);
  const mass = C.mass > 0 ? C.mass : 5000,
    n = Math.round((duration + 5) * HZ) + 1;
  const T = (i) => T0 + i / HZ,
    idx = (t) => clamp(Math.round((t - T0) * HZ), 0, n - 1);
  const skel = Array.isArray(C.skeleton) ? C.skeleton : null,
    hasPose = !!skel && typeof C.pose === 'function';
  const bone = {};
  if (skel) skel.forEach((b, i) => (bone[b.name] = i));
  const rad = (i, k) => {
    const r = skel[i].radius ?? skel[i].r ?? 0.3;
    return typeof r === 'number' ? r : r[k];
  };
  const full = hasPose && typeof C.contacts === 'function';
  const hasState = typeof C.state === 'function';
  const body = table(n, HZ, T0, 24),
    B = body.d,
    beat = new Float32Array(n);
  const step = full ? 1 : 6;
  const put = (i, s) => {
    const o = i * 24,
      pos = v3(s.position);
    const f = norm(fin(s.forward) ? s.forward : perch.forward, perch.forward),
      r = norm(fin(s.right) ? s.right : cross(f, [0, 1, 0]), [0, 0, 1]),
      u = norm(fin(s.up) ? s.up : cross(r, f));
    const L = fin(s.wingL) ? s.wingL : madd(pos, r, -15),
      R = fin(s.wingR) ? s.wingR : madd(pos, r, 15);
    B.set(
      [
        ...pos,
        ...(fin(s.velocity) ? v3(s.velocity) : [0, 0, 0]),
        ...f,
        ...u,
        ...r,
        ...v3(L),
        ...v3(R),
        s.grounded || 0,
        s.flap ?? 0.5,
        s.fold || 0,
      ],
      o,
    );
    beat[i] = Number.isFinite(s.wingbeat) ? s.wingbeat : (((T(i) * 0.6) % 1) + 1) % 1;
  };
  const fromPath = (t) => {
    const q = film.path(t),
      g = q.grounded || 0;
    return {
      position: q.center || [q.position[0], q.position[1] + 4.4 * g, q.position[2]],
      velocity: q.velocity,
      forward: q.forward,
      grounded: g,
      flap: q.effort,
      fold: q.fold ?? (g > 0.98 ? 1 : 0),
    };
  };
  for (let i = 0; i < n; i += step) {
    const tq = clamp(T(i), -2, duration + 2);
    let s = hasState ? C.state(tq) : null;
    if (!s || !fin(s.position)) {
      const q = fromPath(tq);
      s = { ...q, ...(s || {}), position: q.position };
    }
    put(i, s);
    if (step > 1 && i + step >= n && i < n - 1)
      for (let k = i + 1; k < n; k++) B.copyWithin(k * 24, i * 24, i * 24 + 24);
  }
  if (step > 1)
    for (let i = 0; i + step < n; i += step)
      for (let j = 1; j < step; j++) {
        for (let k = 0; k < 24; k++)
          B[(i + j) * 24 + k] = B[i * 24 + k] + (B[(i + step) * 24 + k] - B[i * 24 + k]) * (j / step);
      }
  if (step > 1) for (let i = 0; i < n; i++) beat[i] = (((T(i) * 0.5) % 1) + 1) % 1;
  const get3 = (i, k) => [B[i * 24 + k], B[i * 24 + k + 1], B[i * 24 + k + 2]];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1),
      b = Math.min(n - 1, i + 1);
    if (!full || step > 1) B.set(mul(sub(get3(b, 0), get3(a, 0)), HZ / (b - a)), i * 24 + 3);
  }
  const tailIds = skel ? skel.map((b, i) => i).filter((i) => /^tail\d*$/i.test(skel[i].name)) : [];
  const useTail = hasPose && tailIds.length >= 3;
  const tail = { radii: new Float32Array(15), joints: table(n, HZ, T0, 45) };
  const wingB = ['L', 'R'].map((s) => ['humerus' + s, 'wrist' + s, 'f2c' + s, 'f4c' + s].map((k) => bone[k]));
  const useWing = hasPose && wingB.flat().every((k) => k !== undefined);
  const wing = useWing ? table(n, HZ, T0, 12) : null;
  const J = (j, b, e) => [j[b * 6 + e * 3], j[b * 6 + e * 3 + 1], j[b * 6 + e * 3 + 2]];
  if (useTail) {
    const at = (u) => {
      const x = clamp(u) * tailIds.length;
      const k = Math.min(tailIds.length - 1, Math.floor(x));
      return [tailIds[k], x - k];
    };
    for (let k = 0; k <= 14; k++) {
      const [b, w] = at(k / 14);
      tail.radii[k] = rad(b, 0) + (rad(b, 1) - rad(b, 0)) * w;
    }
  } else for (let k = 0; k <= 14; k++) tail.radii[k] = 1.0 * Math.pow(1 - k / 14, 1.25) + 0.06;
  for (let i = 0; i < n && (useTail || useWing); i++) {
    const j = C.pose(T(i)).joints;
    if (useTail)
      for (let k = 0; k <= 14; k++) {
        const x = (k / 14) * tailIds.length,
          m = Math.min(tailIds.length - 1, Math.floor(x + 1e-6));
        tail.joints.d.set(lerp3(J(j, tailIds[m], 0), J(j, tailIds[m], 1), clamp(x - m)), i * 45 + k * 3);
      }
    if (useWing)
      wingB.forEach((w, s) => {
        const a = J(j, w[0], 0),
          b = J(j, w[1], 0),
          c = J(j, w[2], 1),
          d = J(j, w[3], 1);
        let nr = norm(cross(sub(c, a), sub(d, b)), get3(i, 9));
        if (s === 0) nr = mul(nr, -1);
        wing.d.set([...mul(add(add(a, b), add(c, d)), 0.25), ...nr], i * 12 + s * 6);
      });
  }
  if (wing) {
    const i = idx(2);
    for (let s = 0; s < 2; s++) {
      const o = i * 12 + s * 6 + 3;
      if (dot([wing.d[o], wing.d[o + 1], wing.d[o + 2]], get3(i, 9)) < 0)
        for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) wing.d[k * 12 + s * 6 + 3 + c] *= -1;
    }
  }
  if (!useTail)
    for (let i = 0; i < n; i++) {
      const p = get3(i, 0),
        f = get3(i, 6),
        r = get3(i, 12),
        st = clamp(sstep(TD ?? 1e9, (TD ?? 1e9) + 1.5, T(i)) * (1 - sstep((TO ?? 1e9) - 0.6, TO ?? 1e9, T(i))));
      for (let k = 0; k <= 14; k++) {
        const u = k / 14,
          q = madd(
            madd(p, f, -(2.5 + 10 * u)),
            r,
            0.6 * Math.sin((T(i) - 0.5 * u) * Math.PI - u * 4) * u * u + 1.5 * u * u * st,
          );
        q[1] -= 0.5 * u * u * (1 - st) + 2.9 * sstep(0, 0.6, u) * st;
        q[1] = Math.max(q[1], ground(q[0], q[2]) + tail.radii[k] * 0.8);
        tail.joints.d.set(q, i * 45 + k * 3);
      }
    }
  const shapes = Array.isArray(C.contactShapes) ? C.contactShapes : [];
  const ids = shapes.length
    ? shapes
        .filter((s) => !/^tail/.test(s.id))
        .map((s) => s.id)
        .slice(0, 8)
    : PAD_IDS;
  const near = (t) => TD != null && t > TD - 1.5 && t < TO + 1.5;
  const samples = new Array(n).fill(null);
  if (typeof C.contacts === 'function')
    for (let i = 0; i < n; i++) if (near(T(i)) || i % 10 === 0) samples[i] = C.contacts(T(i));
  const pads = ids.map((id, k) => {
    const sh = shapes.find((s) => s.id === id) || {},
      hind = sh.kind ? sh.kind !== 'knuckle' : !/fore/i.test(id);
    return {
      id,
      kind: hind ? 'pad' : 'knuckle',
      halfLength: sh.halfLength || (hind ? 1.0 : 0.6),
      halfWidth: sh.halfWidth || (hind ? 0.8 : 0.5),
      height: sh.height || 0.5,
      claws: sh.claws || null,
      side: /L$/.test(id) ? -1 : /R$/.test(id) ? 1 : k % 2 ? 1 : -1,
      track: table(n, HZ, T0, 16),
    };
  });
  const evs = Array.isArray(C.events) ? C.events : [];
  const strikes = [];
  const frac = 1 / pads.length;
  if (samples.some((s) => s)) {
    let last = pads.map(() => null);
    for (let i = 0; i < n; i++) {
      const cs = samples[i];
      pads.forEach((P, k) => {
        const c = cs ? cs.find((c) => c.id === P.id) : last[k];
        if (c) last[k] = c;
        const pos = c && fin(c.position) ? c.position : get3(i, 0),
          pl = !!(cs && c && (c.planted ?? c.load > 0.01));
        const fo = pl && fin(c.force) ? c.force : [0, pl ? -mass * G * frac * (c.load || 0) : 0, 0];
        const nr = c && fin(c.normal) ? c.normal : [0, 1, 0],
          fw = c && fin(c.forward) ? c.forward : perch.forward,
          fl = Math.hypot(fw[0], fw[2]) || 1;
        P.track.d.set(
          [
            pos[0],
            pos[1],
            pos[2],
            0,
            0,
            0,
            fo[0],
            fo[1],
            fo[2],
            nr[0],
            nr[1],
            nr[2],
            fw[0] / fl,
            fw[2] / fl,
            pl ? clamp(c.load ?? 1) : 0,
            pl ? 1 : 0,
          ],
          i * 16,
        );
      });
    }
  } else {
    const active = pads.slice(0, TD == null ? 0 : 4);
    pads.forEach((P, k) => {
      for (let i = 0; i < n; i++)
        P.track.d.set([...get3(i, 0), 0, 0, 0, 0, 0, 0, 0, 1, 0, perch.forward[0], perch.forward[2], 0, 0], i * 16);
    });
    if (active.length) {
      const mid = (TD + Math.min(TO, duration)) / 2,
        s = hasState ? C.state(mid) : {};
      const feet = (s.feet || [])
        .filter((f) => fin(f.position) && (f.contact === undefined || f.contact > 0.1))
        .slice(0, 4);
      if (feet.length >= 1 && feet.length < 4) pads.length = feet.length;
      const sp = clamp((TO - TD) / 8, 0.4, 1);
      pads.forEach((P, k) => {
        const [fa, ra] = NOMINAL[k] || [0, 0];
        let q = feet[k] ? v3(feet[k].position) : madd(madd(perch.position, perch.forward, fa), perch.right, ra);
        if (feet[k]) {
          P.id = feet[k].id || PAD_IDS[k];
          const side = dot(sub(q, perch.position), perch.right);
          P.side = side < 0 ? -1 : 1;
          P.kind = 'pad';
          Object.assign(P, { halfLength: 1.0, halfWidth: 0.8 });
        }
        q = [q[0], ground(q[0], q[2]), q[2]];
        const nr = groundNormal(q[0], q[2]);
        const tc = TD + [0, 0.12, 0.55, 0.68][k] * sp,
          tr = TO - [0.25, 0.2, 0.03, 0][k] * sp,
          share = mass / pads.length;
        for (let i = 0; i < n; i++) {
          const t = T(i),
            pl = t >= tc && t < tr;
          if (!pl) continue;
          const bump = (c, w) => Math.exp(-(((t - c) / w) ** 2)),
            on = sstep(tc, tc + 0.1, t) * (1 - sstep(tr - 0.1, tr, t));
          const fy = share * G * on * (1 + 1.8 * bump(tc + 0.25, 0.3) + 1.2 * bump(tr - 0.25, 0.25));
          const fx = share * G * (0.35 * bump(tc + 0.3, 0.35) - 0.5 * bump(tr - 0.2, 0.25)) * on;
          P.track.d.set(
            [
              ...q,
              0,
              0,
              0,
              perch.forward[0] * fx,
              -fy,
              perch.forward[2] * fx,
              ...nr,
              perch.forward[0],
              perch.forward[2],
              clamp((fy / (share * G)) * 0.8),
              1,
            ],
            i * 16,
          );
        }
      });
    }
  }
  for (const P of pads) {
    const d = P.track.d;
    for (let i = 1; i < n - 1; i++)
      if (!d[i * 16 + 15])
        for (let c = 0; c < 3; c++)
          d[i * 16 + 3 + c] = clamp(((d[i * 16 + 16 + c] - d[i * 16 - 16 + c]) * HZ) / 2, -60, 60);
  }
  pads.forEach((P, k) => {
    const d = P.track.d;
    for (let i = 1; i < n; i++) {
      const a = d[(i - 1) * 16 + 15],
        b = d[i * 16 + 15];
      if (a === b) continue;
      const kind = b ? 'contact' : 'release',
        j = b ? i : i - 1;
      const ev = full ? evs.find((e) => e.kind === kind && e.id === P.id && Math.abs(e.t - T(i)) < 0.3) : null;
      const t = ev ? ev.t : T(i) - 0.5 / HZ;
      const position = ev && fin(ev.position) ? v3(ev.position) : [d[j * 16], d[j * 16 + 1], d[j * 16 + 2]];
      const normal = [d[j * 16 + 9], d[j * 16 + 10], d[j * 16 + 11]];
      let velocity = ev && fin(ev.velocity) ? v3(ev.velocity) : get3(idx(kind === 'contact' ? t - 0.3 : t + 0.2), 3);
      if (kind === 'contact') {
        velocity = [...velocity];
        velocity[1] = Math.min(velocity[1], -2.0);
        if (len(velocity) > 10) velocity = mul(norm(velocity), 10);
      } else {
        velocity = [...velocity];
        velocity[1] = Math.max(velocity[1], 2.0);
      }
      const m = mass * Math.min(0.5, 1.2 / pads.length);
      const mag =
        ev && Number.isFinite(ev.impulse) ? ev.impulse : ev && fin(ev.impulse) ? len(ev.impulse) : len(velocity) * m;
      const impulse =
        kind === 'contact' ? mul(norm(velocity), mag) : mul(norm([velocity[0], velocity[1] + 1, velocity[2]]), -mag);
      strikes.push({
        kind,
        id: P.id,
        pad: k,
        t,
        position,
        normal,
        velocity,
        impulse,
        mass: m,
        strength: ev?.strength ?? clamp(len(velocity) / 5, 0.4, 1),
      });
    }
  });
  strikes.sort((a, b) => a.t - b.t);
  markGentle(strikes);
  let strokes = evs
    .filter((e) => e.kind === 'stroke' && fin(e.position))
    .map((e) => ({
      t: e.t,
      position: v3(e.position),
      direction: norm(fin(e.direction) ? e.direction : [0, -1, 0], [0, -1, 0]),
      speed: e.speed || 12,
      radius: e.radius || 12,
      duration: 0.8,
    }));
  if (!strokes.length)
    for (let i = 1; i < n; i++) {
      const ph = (b) => (((b - 0.3) % 1) + 1) % 1,
        e = B[i * 24 + 22];
      if (ph(beat[i]) < ph(beat[i - 1]) && e > 0.4 && B[i * 24 + 23] < 0.6 && T(i) > -1 && T(i) < duration) {
        const f = get3(i, 6);
        strokes.push({
          t: T(i),
          position: madd(get3(i, 0), [0, -1, 0], 2),
          direction: norm([-f[0] * 0.25, -1, -f[2] * 0.25]),
          speed: 18 * e,
          radius: 12,
          duration: 1.0,
        });
      }
    }
  for (const s of strokes) s.clearance = Math.max(0, s.position[1] - ground(s.position[0], s.position[2]));
  const limb = ['thighL', 'shinL', 'toesL', 'thighR', 'shinR', 'toesR', 'forearmL', 'forearmR', 'f1aL', 'f1aR'].filter(
    (b) => bone[b] !== undefined,
  );
  const capsules = (t) => {
    const out = [],
      tj = tail.joints.at(t);
    for (let k = 2; k < 14; k += 2)
      out.push({
        a: [tj[k * 3], tj[k * 3 + 1], tj[k * 3 + 2]],
        b: [tj[k * 3 + 6], tj[k * 3 + 7], tj[k * 3 + 8]],
        ra: tail.radii[k],
        rb: Math.max(0.08, tail.radii[k + 2]),
      });
    if (hasPose && limb.length > 3) {
      const j = C.pose(t).joints;
      for (const b of limb)
        out.push({
          a: J(j, bone[b], 0),
          b: J(j, bone[b], 1),
          ra: rad(bone[b], 0),
          rb: Math.max(0.15, rad(bone[b], 1)),
        });
    } else
      for (const P of pads) {
        const o = P.track.at(t),
          p = [o[0], o[1] + 0.5, o[2]];
        out.push({ a: p, b: add(p, [0, 1.5, 0]), ra: P.halfWidth, rb: P.halfWidth * 0.7 });
      }
    return out;
  };
  return {
    full,
    hasTail: useTail,
    duration,
    hz: HZ,
    n,
    t0: T0,
    mass,
    TD,
    TO,
    perch,
    body,
    beat,
    wing,
    tail,
    pads,
    strikes,
    strokes,
    capsules,
    membrane: C.membrane && typeof C.membrane.sample === 'function' ? C.membrane : null,
    hasLimbs: hasPose && limb.length > 3,
  };
}
