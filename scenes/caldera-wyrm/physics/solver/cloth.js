import { sub, cross, norm } from './common.js';
const flat = (a) => (a.length && typeof a[0] !== 'number' ? Array.from(a).flatMap((q) => [q[0], q[1], q[2]]) : a);

export function cloth({
  nu = 8,
  nv = 8,
  positions,
  pinned,
  arealDensity = 1,
  stretch = 2e4,
  shear = 5e3,
  bend = 20,
  pretension = 0,
  compress = 0.2,
  gravity = 9.81,
  damping = 0.5,
  addedMass = 0,
  airDensity = 1,
  drag = 1.2,
  substeps = 8,
} = {}) {
  const n = nu * nv,
    N = n * 3,
    F = (m = N) => new Float64Array(m),
    U = (k) => (k % nu) / Math.max(1, nu - 1),
    V = (k) => ((k / nu) | 0) / Math.max(1, nv - 1);
  const P = (a, k) => [a[k * 3], a[k * 3 + 1], a[k * 3 + 2]],
    r = positions
      ? Float64Array.from(flat(positions))
      : F().map((_, m) => (m % 3 === 0 ? U((m / 3) | 0) : m % 3 === 2 ? V((m / 3) | 0) : 0));
  const p = r.slice(),
    v = F(),
    old = F(),
    p0 = F(),
    p1 = F(),
    vn = F(),
    wd = F(),
    im = F(n),
    area = F(n),
    pin = new Uint8Array(n),
    free = [],
    ids = [];
  if (typeof pinned === 'function') for (let k = 0; k < n; k++) pin[k] = +!!pinned(k % nu, (k / nu) | 0, k);
  else if (pinned && pinned.length === n) pin.set(Array.from(pinned, (x) => +!!x));
  else if (pinned) for (const k of pinned) pin[k] = 1;
  else pin.fill(1, 0, nu);
  const c1 = nu - 1,
    c2 = n - nu,
    c3 = n - 1,
    quad = (a, k, du, dv) => cross(sub(P(a, k + du + dv), P(a, k)), sub(P(a, k + dv), P(a, k + du)));
  const frame = (a) => norm(quad(a, 0, c1, c2), [0, 0, 1]);
  const off = (a, k, q) => {
    const u = U(k),
      w = V(k);
    let e = 0;
    for (let d = 0; d < 3; d++)
      e +=
        q[d] *
        (a[k * 3 + d] -
          (1 - w) * ((1 - u) * a[d] + u * a[c1 * 3 + d]) -
          w * ((1 - u) * a[c2 * 3 + d] + u * a[c3 * 3 + d]));
    return e;
  };
  const A = [],
    B = [],
    L = [],
    K = [],
    mass = arealDensity + addedMass,
    ic = 1 / Math.max(compress, 1e-3);
  const link = (a, b, k, s) => {
    if ((pin[a] && pin[b]) || !(k > 0)) return;
    A.push(a);
    B.push(b);
    K.push(1 / k);
    L.push(Math.hypot(...sub(P(r, a), P(r, b))) / (1 + s));
  };
  for (let k = 0; k < n; k++) {
    const i = k % nu,
      j = (k / nu) | 0,
      x = i < nu - 1,
      z = j < nv - 1;
    if (x) link(k, k + 1, stretch, pretension);
    if (z) link(k, k + nu, stretch, pretension);
    if (x && z) {
      link(k, k + nu + 1, shear, pretension);
      link(k + 1, k + nu, shear, pretension);
      const s = Math.hypot(...quad(r, k, 1, nu)) / 8;
      for (const m of [0, 1, nu, nu + 1]) area[k + m] += s;
    }
    if (i < nu - 2) link(k, k + 2, bend, pretension);
    if (j < nv - 2) link(k, k + 2 * nu, bend, pretension);
  }
  for (let k = 0; k < n; k++)
    if (pin[k]) ids.push(k);
    else {
      free.push(k);
      im[k] = 1 / Math.max(1e-9, area[k] * mass);
    }
  const pins_ = Int32Array.from(ids),
    dyn = Int32Array.from(free),
    ia = Int32Array.from(A),
    ib = Int32Array.from(B),
    rl = Float64Array.from(L),
    al = Float64Array.from(K),
    nc = A.length;
  const normal = frame(r),
    r0 = F(n).map((_, k) => off(r, k, normal));
  function normals() {
    vn.fill(0);
    for (let j = 0; j < nv - 1; j++)
      for (let i = 0; i < nu - 1; i++) {
        const a = (j * nu + i) * 3,
          c = a + nu * 3,
          ux = p[c + 3] - p[a],
          uy = p[c + 4] - p[a + 1],
          uz = p[c + 5] - p[a + 2],
          wx = p[c] - p[a + 3],
          wy = p[c + 1] - p[a + 4],
          wz = p[c + 2] - p[a + 5];
        const x = uy * wz - uz * wy,
          y = uz * wx - ux * wz,
          z = ux * wy - uy * wx;
        for (let m = a, e = 0; e < 4; e++, m = e === 1 ? a + 3 : e === 2 ? c : c + 3) {
          vn[m] += x;
          vn[m + 1] += y;
          vn[m + 2] += z;
        }
      }
    for (let k = 0; k < N; k += 3) {
      const l = 1 / (Math.sqrt(vn[k] * vn[k] + vn[k + 1] * vn[k + 1] + vn[k + 2] * vn[k + 2]) || 1);
      vn[k] *= l;
      vn[k + 1] *= l;
      vn[k + 2] *= l;
    }
  }
  function step(dt, { pins, wind, pressure = 0, accel } = {}) {
    if (!(dt > 0)) return p;
    if (pins) {
      pins = flat(pins);
      pins_.forEach((k, m) => {
        for (let d = 0; d < 3; d++) {
          p0[k * 3 + d] = p[k * 3 + d];
          p1[k * 3 + d] = pins[(pins.length === N ? k : m) * 3 + d];
        }
      });
    }
    for (const k of dyn) {
      const w = typeof wind === 'function' ? wind(P(p, k)) : wind;
      for (let d = 0; d < 3; d++) wd[k * 3 + d] = w ? w[d] : 0;
    }
    const h = dt / substeps,
      damp = 1 / (1 + damping * h),
      inv = 1 / mass,
      own = (h * arealDensity) / mass,
      ih = 1 / (h * h);
    const ex = (accel ? accel[0] : 0) * own,
      ey = ((accel ? accel[1] : 0) - gravity) * own,
      ez = (accel ? accel[2] : 0) * own;
    for (let s = 1; s <= substeps; s++) {
      if (s & 1) normals();
      for (let m = 0; m < dyn.length; m++) {
        const o = dyn[m] * 3,
          rx = wd[o] - v[o],
          ry = wd[o + 1] - v[o + 1],
          rz = wd[o + 2] - v[o + 2];
        const c = Math.min(1 / h, 0.5 * airDensity * drag * Math.sqrt(rx * rx + ry * ry + rz * rz) * inv),
          t = 0.02 * c * h;
        const f = (c * (rx * vn[o] + ry * vn[o + 1] + rz * vn[o + 2]) + pressure * inv) * h;
        for (let d = 0; d < 3; d++) {
          const e = o + d;
          old[e] = p[e];
          v[e] = (v[e] + f * vn[e] + (d === 0 ? ex + t * rx : d === 1 ? ey + t * ry : ez + t * rz)) * damp;
          p[e] += v[e] * h;
        }
      }
      if (pins)
        for (const k of pins_)
          for (let e = k * 3; e < k * 3 + 3; e++) {
            v[e] = (p1[e] - p0[e]) / dt;
            p[e] = p0[e] + (p1[e] - p0[e]) * (s / substeps);
          }
      for (let m = 0; m < nc; m++) {
        const e = s & 1 ? m : nc - 1 - m,
          a = ia[e] * 3,
          b = ib[e] * 3,
          dx = p[b] - p[a],
          dy = p[b + 1] - p[a + 1],
          dz = p[b + 2] - p[a + 2],
          l = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (l < 1e-9) continue;
        const C = l - rl[e],
          wa = im[ia[e]],
          wb = im[ib[e]],
          f = C / ((wa + wb + al[e] * ih * (C < 0 ? ic : 1)) * l);
        p[a] += dx * f * wa;
        p[a + 1] += dy * f * wa;
        p[a + 2] += dz * f * wa;
        p[b] -= dx * f * wb;
        p[b + 1] -= dy * f * wb;
        p[b + 2] -= dz * f * wb;
      }
      for (let m = 0; m < dyn.length; m++)
        for (let e = dyn[m] * 3, z = e + 3; e < z; e++) {
          v[e] = (p[e] - old[e]) / h;
          if (!(Math.abs(v[e]) < 300)) {
            v[e] = 0;
            p[e] = old[e];
          }
        }
    }
    const q = frame(p);
    for (let d = 0; d < 3; d++) normal[d] = q[d];
    return p;
  }
  function meanDeflection() {
    const q = frame(p);
    let s = 0,
      b = 0;
    for (const k of dyn) s += off(p, k, q) - r0[k];
    for (const k of pins_) b += off(p, k, q) - r0[k];
    return dyn.length ? s / dyn.length - (pins_.length ? b / pins_.length : 0) : 0;
  }
  return { p, v, n, nu, nv, normal, step, meanDeflection };
}
