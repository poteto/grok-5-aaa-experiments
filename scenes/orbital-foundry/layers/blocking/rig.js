//
//
//
const D2R = Math.PI / 180,
  ASPECT = 16 / 9;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => mul(a, 1 / (len(a) || 1));
const mix = (a, b, t) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * t) : a + (b - a) * t);
const clamp = (x) => Math.min(1, Math.max(0, x));
export const basis = (f, up = [0, 1, 0]) => {
  f = norm(f);
  const r = norm(cross(f, up));
  return { f, r, u: cross(r, f) };
};
const rolled = (B, deg) => {
  const c = Math.cos(deg * D2R),
    s = Math.sin(deg * D2R);
  return basis(B.f, add(mul(B.u, c), B.r, s));
};

/*                                                                                   */
export function pace(kind, u) {
  u = clamp(u);
  const s = u * u * (3 - 2 * u);
  if (Array.isArray(kind)) {
    const [a, b] = kind; //
    return a * u * (1 - u) ** 2 + (3 - b) * u * u * (1 - u) + u ** 3;
  }
  if (kind === 'out') return mix(u, 1 - (1 - u) ** 2, 0.7);
  if (kind === 'in') return mix(u, u * u, 0.7);
  if (kind === 'soft') return mix(u, s, 0.6);
  return u;
}

export function pose(p) {
  const a = p.az * D2R,
    e = p.el * D2R,
    back = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
  const position = add(p.at, back, p.dist),
    B = rolled(basis(mul(back, -1)), p.roll || 0);
  const ty = Math.tan((p.fov * D2R) / 2),
    [ox, oy] = p.off || [0, 0];
  //
  let C = B;
  for (let i = 0; i < 4; i++) {
    const v = sub(p.at, position),
      z = dot(v, C.f),
      x = dot(v, C.r) / z,
      y = dot(v, C.u) / z;
    C = basis(add(add(C.f, C.r, x - ox * ty * ASPECT), C.u, y - oy * ty), B.u);
  }
  return { position, target: add(position, C.f, p.dist), up: C.u, fovY: p.fov };
}

/*                                                 */
export function unpose(k, at) {
  const v = sub(k.position, at),
    d = len(v),
    B = basis(sub(k.target, k.position), k.up),
    L = basis(B.f),
    ty = Math.tan((k.fovY * D2R) / 2);
  const w = mul(v, -1),
    z = dot(w, B.f);
  return {
    at,
    az: Math.atan2(v[0], v[2]) / D2R,
    el: Math.asin(v[1] / d) / D2R,
    dist: d,
    fov: k.fovY,
    off: [dot(w, B.r) / z / ty / ASPECT, dot(w, B.u) / z / ty],
    roll: Math.atan2(dot(B.u, L.r), dot(B.u, L.u)) / D2R,
  };
}

/*
 */
export function moveAt(m, u) {
  const p = {};
  if (m.span) u = clamp((u - m.span[0]) / (m.span[1] - m.span[0]));
  for (const k in m.from) {
    const e = pace(m.paces?.[k] ?? m.pace, u),
      a = m.from[k],
      b = m.to[k] ?? a;
    p[k] = k === 'dist' ? a * Math.pow(b / a, e) : mix(a, b, e);
    if (m.via?.[k] != null) {
      const g = 4 * e * (1 - e),
        v = m.via[k];
      p[k] = Array.isArray(v) ? p[k].map((x, i) => x + v[i] * g) : p[k] + v * g;
    }
  }
  return pose(p);
}

const rot = (v, ax, ang) => {
  const c = Math.cos(ang),
    s = Math.sin(ang);
  return add(add(mul(v, c), cross(ax, v), s), ax, dot(ax, v) * (1 - c));
};

/*
 */
export function reshoot(m, { camera, sun, planet }, Y) {
  const N = 8,
    keys = Array.from({ length: N + 1 }, (_, i) => {
      const c = moveAt(m, i / N);
      return { u: i / N, position: Y.point(c.position), target: Y.point(c.target), up: Y.dir(c.up), fovY: c.fovY };
    });
  const out = { camera: { ease: 'linear', fovY: keys[N / 2].fovY, keys }, sun, planet };
  const S = m.sky;
  if (!S) return out;
  const at = S.at ?? 0.5,
    K = camera.keys,
    j = Math.min(K.length - 2, Math.floor(at * (K.length - 1))),
    w = at * (K.length - 1) - j;
  const O = basis(
    sub(mix(K[j].target, K[j + 1].target, w), mix(K[j].position, K[j + 1].position, w)),
    K[j].up || camera.up,
  );
  const c = keys[Math.round(at * N)],
    Nw = basis(sub(c.target, c.position), c.up);
  const f = S.follow ?? 1;
  const carry = (d) => norm(mix(d, add(add(mul(Nw.r, dot(d, O.r)), Nw.u, dot(d, O.u)), Nw.f, dot(d, O.f)), f));
  //
  const nudge = (d, yaw = 0, pitch = 0, roll = 0) =>
    rot(rot(rot(d, Nw.f, -roll * D2R), Nw.r, pitch * D2R), Nw.u, -yaw * D2R);
  const sky = (d) => nudge(carry(d), S.yaw, S.pitch, S.roll);
  const lit = (d) => (S.keepSun ? nudge(d, S.sunYaw, S.sunPitch) : nudge(sky(d), S.sunYaw, S.sunPitch));
  out.sun = { ...sun, dir: lit(sun.dir), ...(sun.dirEnd ? { dirEnd: lit(sun.dirEnd) } : {}) };
  if (planet?.rotation) out.planet = { ...planet, rotation: planet.rotation.map(sky) };
  if (planet?.rotation && (S.along || S.heading)) {
    //
    const ax = norm(out.planet.rotation[1]),
      sg = dot(rot(out.sun.dir, ax, 0.1), Nw.r) > dot(out.sun.dir, Nw.r) ? 1 : -1;
    const sl = (d) => rot(d, ax, sg * (S.along || 0) * D2R);
    out.sun = { ...out.sun, dir: sl(out.sun.dir), ...(out.sun.dirEnd ? { dirEnd: sl(out.sun.dirEnd) } : {}) };
    out.planet.rotation = out.planet.rotation.map((d) => rot(d, ax, (S.heading || 0) * D2R));
  }
  return out;
}
