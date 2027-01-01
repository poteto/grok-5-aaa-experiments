export const G = 9.81;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function rng(seed) {
  let a = (seed >>> 0) ^ 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function osc(st, i, w, zeta, a, dt) {
  const x0 = st[i] - a / (w * w),
    v0 = st[i + 1],
    xo = a / (w * w);
  if (zeta < 0.999) {
    const wd = w * Math.sqrt(1 - zeta * zeta),
      e = Math.exp(-zeta * w * dt),
      c = Math.cos(wd * dt),
      s = Math.sin(wd * dt);
    st[i] = xo + e * (x0 * c + ((v0 + zeta * w * x0) / wd) * s);
    st[i + 1] = e * (v0 * c - ((zeta * w * v0 + w * w * x0) / wd) * s);
  } else if (zeta <= 1.001) {
    const e = Math.exp(-w * dt),
      b = v0 + w * x0;
    st[i] = xo + e * (x0 + b * dt);
    st[i + 1] = e * (v0 - w * b * dt);
  } else {
    const r = w * Math.sqrt(zeta * zeta - 1),
      l1 = -zeta * w + r,
      l2 = -zeta * w - r;
    const c1 = (v0 - l2 * x0) / (l1 - l2),
      c2 = x0 - c1,
      e1 = Math.exp(l1 * dt),
      e2 = Math.exp(l2 * dt);
    st[i] = xo + c1 * e1 + c2 * e2;
    st[i + 1] = c1 * l1 * e1 + c2 * l2 * e2;
  }
}

export function segSeg(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, out) {
  const ux = bx - ax,
    uy = by - ay,
    uz = bz - az,
    vx = dx - cx,
    vy = dy - cy,
    vz = dz - cz,
    rx = ax - cx,
    ry = ay - cy,
    rz = az - cz;
  const a = ux * ux + uy * uy + uz * uz,
    e = vx * vx + vy * vy + vz * vz,
    f = vx * rx + vy * ry + vz * rz;
  let s = 0,
    t = 0;
  if (a <= 1e-12 && e <= 1e-12) {
    out[0] = out[1] = 0;
    return out;
  }
  if (a <= 1e-12) t = clamp(f / e, 0, 1);
  else {
    const c = ux * rx + uy * ry + uz * rz;
    if (e <= 1e-12) s = clamp(-c / a, 0, 1);
    else {
      const b = ux * vx + uy * vy + uz * vz,
        den = a * e - b * b;
      s = den > 1e-14 ? clamp((b * f - c * e) / den, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a, 0, 1);
      }
    }
  }
  out[0] = s;
  out[1] = t;
  return out;
}

export function capsuleDist(c, x, y, z, out, grow = 0) {
  const a = c.a,
    b = c.b,
    ux = b[0] - a[0],
    uy = b[1] - a[1],
    uz = b[2] - a[2],
    l2 = ux * ux + uy * uy + uz * uz;
  const u = l2 > 1e-12 ? clamp(((x - a[0]) * ux + (y - a[1]) * uy + (z - a[2]) * uz) / l2, 0, 1) : 0;
  let nx = x - a[0] - ux * u,
    ny = y - a[1] - uy * u,
    nz = z - a[2] - uz * u;
  const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
  if (l > 1e-9) {
    nx /= l;
    ny /= l;
    nz /= l;
  } else {
    nx = 0;
    ny = 1;
    nz = 0;
  }
  out[0] = l - (c.ra + (c.rb - c.ra) * u) - grow;
  out[1] = nx;
  out[2] = ny;
  out[3] = nz;
  out[4] = u;
  return out;
}

export function cloneState(v) {
  if (v === null || typeof v !== 'object') return v;
  if (ArrayBuffer.isView(v)) return v.slice();
  if (Array.isArray(v)) return v.map(cloneState);
  if (v instanceof Map) return new Map([...v].map(([k, x]) => [k, cloneState(x)]));
  const o = {};
  for (const k in v) o[k] = cloneState(v[k]);
  return o;
}

export function hashArrays(list, h = 0x811c9dc5) {
  for (const a of list) {
    if (!a) continue;
    const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    for (let i = 0; i < b.length; i++) {
      h ^= b[i];
      h = Math.imul(h, 0x01000193);
    }
  }
  return h >>> 0;
}
