const RAD = Math.PI / 180;
const mix = (a, b, u) => a + (b - a) * u;
const mix3 = (a, b, u) => [mix(a[0], b[0], u), mix(a[1], b[1], u), mix(a[2], b[2], u)];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export function frameOn(P, S, fovY, u = 0.5, v = 0.5, aspect = 16 / 9) {
  const d = [S[0] - P[0], S[1] - P[1], S[2] - P[2]],
    l = Math.hypot(...d) || 1,
    t = Math.tan((fovY * RAD) / 2);
  const yaw = Math.atan2(d[0], -d[2]) - Math.atan((u * 2 - 1) * t * aspect),
    pitch = Math.asin(d[1] / l) + Math.atan((v * 2 - 1) * t);
  return {
    position: P.slice(),
    target: [
      P[0] + Math.sin(yaw) * Math.cos(pitch) * l,
      P[1] + Math.sin(pitch) * l,
      P[2] - Math.cos(yaw) * Math.cos(pitch) * l,
    ],
    fovY,
    focusDistance: l,
  };
}

export function shotKit(L) {
  const byId = Object.fromEntries((L.buildings || []).map((b) => [b.id, b]));
  const ground = (x, z) => Math.max(0, L.height(x, z));
  const kit = {
    L,
    ground,
    g: (x, z, h) => [x, ground(x, z) + h, z],
    b: (id, up) => {
      const b = byId[id];
      return [b.x, (b.y ?? ground(b.x, b.z)) + (up ?? (b.h || 4) * 0.5), b.z];
    },
    has: (...ids) => ids.every((i) => byId[i]),
    at: (S, az, d, h) => kit.g(S[0] + Math.sin(az * RAD) * d, S[2] - Math.cos(az * RAD) * d, h),
    frame: frameOn,
    truck: (P, S, fovY, len, { u0 = 0.5, u1 = u0, v = 0.5, fwd = 0, rise = 0, level = false } = {}) => {
      let dx = S[0] - P[0],
        dz = S[2] - P[2];
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      const h = P[1] - ground(P[0], P[2]);
      const at = (s) => {
        const x = P[0] - dz * len * s + dx * fwd * s,
          z = P[2] + dx * len * s + dz * fwd * s;
        return [x, (level ? P[1] : ground(x, z) + h) + rise * s, z];
      };
      return { from: frameOn(at(-0.5), S, fovY, u0, v), to: frameOn(at(0.5), S, fovY, u1, v) };
    },
  };
  return kit;
}

function shape(u, ease = 0.25, mode = 'both') {
  if (!ease) return u;
  const s = mode === 'out' ? 1 - (1 - u) * (1 - u) : mode === 'in' ? u * u : u * u * (3 - 2 * u);
  return mix(u, s, ease);
}

export function buildFlight(specs, L = {}) {
  const shots = [],
    lifts = [];
  let t0 = 0;
  for (const [i, s] of specs.entries()) {
    const a = s.from,
      b = { ...a, ...(s.to || {}) };
    lifts[i] = 0;
    const fa = a.focusDistance ?? dist(a.position, a.target),
      fb = s.to?.focusDistance ?? (s.to ? dist(b.position, b.target) : fa);
    const cam = (u) => {
      const e = shape(Math.min(1, Math.max(0, u)), s.ease ?? 0.25, s.easeMode);
      let position, target;
      if (s.orbit) {
        const c = s.orbit.center,
          ang = (s.orbit.deg || 0) * RAD * e,
          cs = Math.cos(ang),
          sn = Math.sin(ang);
        const rot = (p, k = 1, dy = 0) => {
          const x = (p[0] - c[0]) * k,
            z = (p[2] - c[2]) * k;
          return [c[0] + x * cs - z * sn, p[1] + dy, c[2] + x * sn + z * cs];
        };
        const k = mix(1, s.orbit.scale ?? 1, e),
          dy = (s.orbit.rise || 0) * e;
        position = rot(a.position, k, dy);
        target = rot(a.target, 1, 0);
        if (s.orbit.follow !== undefined) target = mix3(a.target, target, s.orbit.follow);
      } else {
        position = mix3(a.position, b.position, e);
        target = mix3(a.target, b.target, e);
      }
      if (lifts[i]) {
        position[1] += lifts[i];
        target[1] += lifts[i];
      }
      const o = {
        position,
        target,
        fovY: mix(a.fovY ?? 45, b.fovY ?? 45, e),
        aspect: 16 / 9,
        focusDistance: s.focus ?? mix(fa, fb, e),
        shot: s.name,
        shotIndex: i,
      };
      if (s.look) o.look = s.look;
      return o;
    };
    const mid = cam(0.5);
    shots.push({
      name: s.name,
      index: i,
      t0,
      t1: t0 + s.dur,
      kind: s.kind || 'flight',
      cut: true,
      from: cam(0),
      mid,
      to: cam(1),
      lodEye: s.lodEye || mid.position,
      clear: s.clear,
      camera: cam,
    });
    t0 = +(t0 + s.dur).toFixed(6);
  }
  const duration = t0;
  const shotAt = (t) => {
    for (let i = shots.length - 1; i > 0; i--) if (t >= shots[i].t0) return shots[i];
    return shots[0];
  };
  const flight = (t) => {
    const s = shotAt(t);
    return s.camera((t - s.t0) / (s.t1 - s.t0));
  };
  const zones = [];
  for (const s of shots) {
    const c = s.clear;
    if (c === false) continue;
    const { r = 3, len = 0, w = 0.5, drop = 0.8, floor = 0 } = c || {};
    const n = Math.max(2, Math.ceil(dist(s.from.position, s.to.position) / 1.5));
    for (let i = 0; i <= n; i++) {
      const k = s.camera(i / n),
        p = k.position,
        f = [k.target[0] - p[0], k.target[1] - p[1], k.target[2] - p[2]],
        l = Math.hypot(...f) || 1;
      zones.push({ x: p[0], y: p[1] - drop, z: p[2], r, fx: f[0] / l, fy: f[1] / l, fz: f[2] / l, len, w, floor });
    }
  }
  let bx0 = Infinity,
    bz0 = Infinity,
    bx1 = -Infinity,
    bz1 = -Infinity;
  for (const z of zones) {
    const m = z.r + z.len + 6;
    z.m = m;
    bx0 = Math.min(bx0, z.x - m);
    bx1 = Math.max(bx1, z.x + m);
    bz0 = Math.min(bz0, z.z - m);
    bz1 = Math.max(bz1, z.z + m);
  }
  const own = (x, zz) => {
    let m = Infinity;
    if (x < bx0 || x > bx1 || zz < bz0 || zz > bz1) return m;
    for (const z of zones) {
      const dx = x - z.x,
        dz = zz - z.z;
      if (Math.abs(dx) > z.m || Math.abs(dz) > z.m) continue;
      const d = Math.hypot(dx, dz);
      if (d < z.r + 4) m = Math.min(m, z.y + Math.max(0, d - z.r) * 2);
      if (z.len > 0) {
        const al = dx * z.fx + dz * z.fz;
        if (al > 0 && al < z.len) {
          const side = Math.abs(dx * z.fz - dz * z.fx),
            half = z.r * 0.5 + al * z.w;
          if (side < half) m = Math.min(m, z.y + z.fy * al - al * z.floor);
        }
      }
    }
    if (m < Infinity && L.height) m = Math.max(m, Math.max(0, L.height(x, zz)) + 0.8);
    return m;
  };
  const base = typeof L.clearance === 'function' ? L.clearance : null;
  const clearance = base ? (x, z) => Math.min(base(x, z) ?? Infinity, own(x, z)) : own;
  const fps = 10,
    data = [];
  for (let i = 0; i <= Math.round(duration * fps); i++) {
    const c = flight(i / fps);
    data.push(...c.position, ...c.target, c.fovY);
  }
  const pub = shots.map(({ camera, clear, ...s }) => s);
  const settle = (height, min = 1) => {
    for (const s of shots) {
      let need = 0;
      lifts[s.index] = 0;
      for (let k = 0; k <= 20; k++) {
        const p = s.camera(k / 20).position;
        need = Math.max(need, Math.max(0, height(p[0], p[2])) + (specs[s.index].minHeight ?? min) - p[1]);
      }
      if (need <= 0) continue;
      lifts[s.index] = need;
      Object.assign(pub[s.index], { from: s.camera(0), mid: s.camera(0.5), to: s.camera(1) });
      pub[s.index].lodEye = pub[s.index].mid.position;
    }
  };
  return {
    settle,
    duration,
    flight,
    cuts: shots.slice(1).map((s) => s.t0),
    shots: pub,
    shotAt: (t) => pub[shotAt(t).index],
    flightPath: { fps, stride: 7, data, cuts: shots.slice(1).map((s) => s.t0) },
    clearance,
  };
}
