export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
export const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
export const vec3 = (v, d) =>
  v && v.length >= 3 && Number.isFinite(v[0] + v[1] + v[2]) ? [+v[0], +v[1], +v[2]] : d.slice();
export const wrapAngle = (a) => a - TAU * Math.round(a / TAU);

export function hashSeed(seed) {
  let h = 0x9e3779b9;
  const s = seed === undefined || seed === null ? '0' : String(seed);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
  }
  h = Math.imul(h ^ (h >>> 16), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (lo, hi) => lo + (hi - lo) * next();
  next.gauss = () => (next() + next() + next() + next() - 2) * 1.7320508;
  return next;
}

export function hnoise(i, k) {
  let h = Math.imul(i + 0x27d4eb2d, 0x165667b1) ^ Math.imul(k + 0x61c88647, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

export function makeFloor(env, x0, z0, x1, z1, cellWanted) {
  const f =
    env && typeof env.floor === 'function' ? env.floor : env && Number.isFinite(env.floor) ? () => env.floor : null;
  if (!f) return { at: () => -1e9, top: () => -1e9, exact: () => -1e9, none: true };
  const w = x1 - x0,
    d = z1 - z0;
  const cell = Math.max(cellWanted, Math.sqrt((w * d) / 40000));
  const nx = Math.ceil(w / cell) + 2,
    nz = Math.ceil(d / cell) + 2;
  const inv = 1 / cell;
  const g = new Float64Array(nx * nz).fill(NaN);
  const get = (i, j) => {
    const k = j * nx + i;
    let v = g[k];
    if (v !== v) {
      v = f(x0 + i * cell, z0 + j * cell);
      if (!(v > -1e9 && v < 1e9)) v = -1e9;
      g[k] = v;
    }
    return v;
  };
  const at = (x, z) => {
    let fx = (x - x0) * inv,
      fz = (z - z0) * inv;
    fx = fx < 0 ? 0 : fx > nx - 1.001 ? nx - 1.001 : fx;
    fz = fz < 0 ? 0 : fz > nz - 1.001 ? nz - 1.001 : fz;
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j;
    const k = j * nx + i;
    let a = g[k],
      b = g[k + 1],
      c = g[k + nx],
      e = g[k + nx + 1];
    if (a !== a) a = get(i, j);
    if (b !== b) b = get(i + 1, j);
    if (c !== c) c = get(i, j + 1);
    if (e !== e) e = get(i + 1, j + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v;
  };
  const top = (x, z) => {
    let fx = (x - x0) * inv,
      fz = (z - z0) * inv;
    fx = fx < 0 ? 0 : fx > nx - 1.001 ? nx - 1.001 : fx;
    fz = fz < 0 ? 0 : fz > nz - 1.001 ? nz - 1.001 : fz;
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * nx + i;
    let a = g[k],
      b = g[k + 1],
      c = g[k + nx],
      e = g[k + nx + 1];
    if (a !== a) a = get(i, j);
    if (b !== b) b = get(i + 1, j);
    if (c !== c) c = get(i, j + 1);
    if (e !== e) e = get(i + 1, j + 1);
    const s = a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v;
    return s + 0.3 * (Math.max(a, b, c, e) - s);
  };
  const exact = (x, z) => {
    const v = f(x, z);
    return v > -1e9 && v < 1e9 ? v : -1e9;
  };
  return { at, top, exact, none: false, cell };
}

export function makeCeiling(env) {
  const c = env ? env.ceiling : 0;
  if (typeof c === 'function') return { at: (x, z) => num(c(x, z), 0), constant: null };
  const v = num(c, 0);
  return { at: () => v, constant: v };
}

export function newManta() {
  return {
    on: false,
    p: new Float64Array(3),
    r: new Float64Array(3),
    u: new Float64Array(3),
    f: new Float64Array(3),
    v: new Float64Array(3),
    speed: 0,
    span: 3.3,
    rx: 1,
    ry: 1,
    rz: 1,
    off: 0,
  };
}
function setN(o, v, d) {
  const a = v && v.length >= 3 ? v : d;
  let l = Math.hypot(a[0], a[1], a[2]);
  if (!(l > 1e-9)) {
    o[0] = d[0];
    o[1] = d[1];
    o[2] = d[2];
    return;
  }
  l = 1 / l;
  o[0] = a[0] * l;
  o[1] = a[1] * l;
  o[2] = a[2] * l;
}
export function readManta(env, t, M, opt) {
  const m = env && typeof env.manta === 'function' ? env.manta(t) : null;
  if (!m || !m.pos || !Number.isFinite(m.pos[0] + m.pos[1] + m.pos[2])) {
    M.on = false;
    return M;
  }
  M.on = true;
  const p = [m.pos[0], m.pos[1], m.pos[2]];
  let v = vec3(m.vel, [0, 0, 0]);
  const fwd = m.fwd ? [m.fwd[0], m.fwd[1], m.fwd[2]] : null,
    up = m.up ? [m.up[0], m.up[1], m.up[2]] : null,
    right = m.right ? [m.right[0], m.right[1], m.right[2]] : null;
  const span = m.span,
    radii = m.radii && m.radii.length >= 3 ? [m.radii[0], m.radii[1], m.radii[2]] : null,
    offset = m.offset;
  if (!m.vel) {
    const m2 = env.manta(t + 0.05);
    if (m2 && m2.pos) v = vec3([(m2.pos[0] - p[0]) * 20, (m2.pos[1] - p[1]) * 20, (m2.pos[2] - p[2]) * 20], v);
  }
  M.v[0] = v[0];
  M.v[1] = v[1];
  M.v[2] = v[2];
  M.speed = Math.hypot(v[0], v[1], v[2]);
  setN(M.f, fwd && Math.hypot(fwd[0], fwd[1], fwd[2]) > 1e-9 ? fwd : v, [0, 0, -1]);
  setN(M.u, up, [0, 1, 0]);
  if (right && Math.hypot(right[0], right[1], right[2]) > 1e-9) setN(M.r, right, [1, 0, 0]);
  else {
    const f = M.f,
      u = M.u;
    setN(M.r, [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]], [1, 0, 0]);
  }
  M.span = num(span, 0) > 0 ? span : 3.3;
  const k = opt.mantaRadii;
  if (radii) {
    M.rx = Math.max(0.01, radii[0]);
    M.ry = Math.max(0.01, radii[1]);
    M.rz = Math.max(0.01, radii[2]);
    M.off = num(offset, 0);
  } else {
    M.rx = Math.max(0.01, k[0] * M.span);
    M.ry = Math.max(0.01, k[1] * M.span);
    M.rz = Math.max(0.01, k[2] * M.span);
    M.off = opt.mantaOffset * M.span;
  }
  M.p[0] = p[0] + M.f[0] * M.off;
  M.p[1] = p[1] + M.f[1] * M.off;
  M.p[2] = p[2] + M.f[2] * M.off;
  return M;
}

export function pushOut(M, P, i, pad) {
  const rx = M.rx + pad,
    ry = M.ry + pad,
    rz = M.rz + pad;
  const dx = P[i] - M.p[0],
    dy = P[i + 1] - M.p[1],
    dz = P[i + 2] - M.p[2];
  const R = Math.max(rx, ry, rz);
  if (dx * dx + dy * dy + dz * dz > R * R) return false;
  let x = (dx * M.r[0] + dy * M.r[1] + dz * M.r[2]) / rx;
  let y = (dx * M.u[0] + dy * M.u[1] + dz * M.u[2]) / ry;
  let z = (dx * M.f[0] + dy * M.f[1] + dz * M.f[2]) / rz;
  let e = Math.sqrt(x * x + y * y + z * z);
  if (e >= 1) return false;
  if (e < 1e-6) {
    x = 0;
    y = 1;
    z = 0;
    e = 1;
  }
  const zz = z * 0.6;
  const l = Math.sqrt(x * x + y * y + zz * zz) || 1;
  let ox = x / l,
    oy = y / l,
    oz = zz / l;
  const b = x * ox + y * oy + z * oz,
    c = x * x + y * y + z * z - 1;
  const s = -b + Math.sqrt(Math.max(0, b * b - c)) + 1e-4;
  x += ox * s;
  y += oy * s;
  z += oz * s;
  x *= rx;
  y *= ry;
  z *= rz;
  P[i] = M.p[0] + M.r[0] * x + M.u[0] * y + M.f[0] * z;
  P[i + 1] = M.p[1] + M.r[1] * x + M.u[1] * y + M.f[1] * z;
  P[i + 2] = M.p[2] + M.r[2] * x + M.u[2] * y + M.f[2] * z;
  return true;
}

export function cleanKeys(keys) {
  if (!keys || !keys.length) return [];
  const out = [];
  if (typeof keys[0] === 'number') {
    if (keys.length === 4) return [[keys[0], keys[1], keys[2], keys[3]]];
    if (keys.length === 3) return [[NaN, keys[0], keys[1], keys[2]]];
    return out;
  }
  for (const k of keys) {
    if (!k) continue;
    if (k.length === 3) out.push([NaN, +k[0], +k[1], +k[2]]);
    else if (k.length >= 4 && Number.isFinite(k[0] + k[1] + k[2] + k[3])) out.push([+k[0], +k[1], +k[2], +k[3]]);
  }
  if (out.length && Number.isFinite(out[0][0])) {
    const f = out.filter((k) => Number.isFinite(k[0])).sort((a, b) => a[0] - b[0]);
    return f.filter((k, i) => i === 0 || k[0] - f[i - 1][0] > 1e-6);
  }
  return out;
}

export function keySampler(K, extrap) {
  const n = K.length;
  const T = K.map((k, i) => {
    const a = K[Math.max(0, i - 1)],
      b = K[Math.min(n - 1, i + 1)];
    const dt = b[0] - a[0] || 1;
    return [(b[1] - a[1]) / dt, (b[2] - a[2]) / dt, (b[3] - a[3]) / dt];
  });
  return (t, o) => {
    if (n === 1) {
      o[0] = K[0][1];
      o[1] = K[0][2];
      o[2] = K[0][3];
      return o;
    }
    if (t <= K[0][0] || t >= K[n - 1][0]) {
      const i = t <= K[0][0] ? 0 : n - 1,
        k = K[i],
        d = t - k[0];
      const e = extrap > 0 ? Math.sign(d) * extrap * (1 - Math.exp(-Math.abs(d) / extrap)) : d;
      o[0] = k[1] + T[i][0] * e;
      o[1] = k[2] + T[i][1] * e * 0.5;
      o[2] = k[3] + T[i][2] * e;
      return o;
    }
    let lo = 0,
      hi = n - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (K[m][0] <= t) lo = m;
      else hi = m;
    }
    const h = K[hi][0] - K[lo][0],
      s = (t - K[lo][0]) / h,
      s2 = s * s,
      s3 = s2 * s;
    const a = 2 * s3 - 3 * s2 + 1,
      b = (s3 - 2 * s2 + s) * h,
      c = -2 * s3 + 3 * s2,
      d = (s3 - s2) * h;
    for (let j = 0; j < 3; j++) o[j] = a * K[lo][j + 1] + b * T[lo][j] + c * K[hi][j + 1] + d * T[hi][j];
    return o;
  };
}

export function makeFocus(keys, win, carrier) {
  const K = cleanKeys(keys);
  if (!K.length) return null;
  if (!Number.isFinite(K[0][0])) {
    const k = K[0];
    return (t, o) => {
      o[0] = k[1];
      o[1] = k[2];
      o[2] = k[3];
      return 1;
    };
  }
  const samp = keySampler(K, 0.5),
    c0 = [0, 0, 0],
    c1 = [0, 0, 0];
  return (t, o) => {
    let w = 0,
      best = 0,
      joined = false;
    for (let i = 0; i < K.length; i++) {
      const d = (t - K[i][0]) / win,
        g = Math.exp(-d * d);
      if (i && Math.abs(t - K[i][0]) < Math.abs(t - K[best][0])) best = i;
      if (g > w) w = g;
      if (i + 1 < K.length && t > K[i][0] && t < K[i + 1][0] && K[i + 1][0] - K[i][0] < 2.5 * win) joined = true;
    }
    if (joined || !carrier) {
      samp(t, o);
      return joined ? 1 : w;
    }
    const k = K[best];
    carrier(k[0], c0);
    carrier(t, c1);
    o[0] = k[1] + c1[0] - c0[0];
    o[1] = k[2] + c1[1] - c0[1];
    o[2] = k[3] + c1[2] - c0[2];
    return w;
  };
}

export function resample(S, nS, n, dt, out, frames, fps) {
  const ratio = 1 / (fps * dt);
  for (let f = 0; f < frames; f++) {
    const x = f * ratio;
    let k = Math.min(nS - 1, Math.floor(x + 1e-7));
    const u = clamp(x - k, 0, 1);
    const o = f * n * 8,
      a = k * n * 8;
    if (u < 1e-6 || k === nS - 1) {
      for (let i = 0; i < n * 8; i++) out[o + i] = S[a + i];
      continue;
    }
    const b = a + n * 8;
    for (let i = 0; i < n * 8; i++) out[o + i] = S[a + i] + (S[b + i] - S[a + i]) * u;
  }
}

export function resampleHermite(S, nS, n, dt, out, frames, fps) {
  resample(S, nS, n, dt, out, frames, fps);
  for (let f = 0; f < frames; f++) {
    const x = f / fps / dt,
      k = Math.min(nS - 1, Math.floor(x + 1e-7)),
      u = clamp(x - k, 0, 1);
    if (u < 1e-6 || k === nS - 1) continue;
    const u2 = u * u,
      u3 = u2 * u,
      h0 = 2 * u3 - 3 * u2 + 1,
      h1 = (u3 - 2 * u2 + u) * dt,
      h2 = -2 * u3 + 3 * u2,
      h3 = (u3 - u2) * dt;
    for (let i = 0; i < n * 8; i += 8) {
      const o = f * n * 8 + i,
        a = k * n * 8 + i,
        b = a + n * 8;
      for (let j = 0; j < 3; j++) out[o + j] = h0 * S[a + j] + h1 * S[a + 3 + j] + h2 * S[b + j] + h3 * S[b + 3 + j];
    }
  }
}

export function smoothChannel(D, n, frames, c, w) {
  if (w <= 0 || frames < 3) return;
  const tmp = new Float64Array(frames),
    st = n * 8,
    passes = w;
  for (let i = 0; i < n; i++) {
    const o = i * 8 + c;
    for (let f = 0; f < frames; f++) tmp[f] = D[o + f * st];
    for (let p = 0; p < passes; p++) {
      let prev = tmp[0];
      for (let f = 1; f < frames - 1; f++) {
        const cur = tmp[f];
        tmp[f] = 0.25 * (prev + tmp[f + 1]) + 0.5 * cur;
        prev = cur;
      }
    }
    for (let f = 0; f < frames; f++) D[o + f * st] = tmp[f];
  }
}
