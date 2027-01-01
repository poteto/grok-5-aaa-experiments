//
//

import { poolState } from './melt_launch.js';
import { trailStart, shapeColumn, sloshPool } from './melt_flow.js';
import { IRON_STYLES, jetted, jet, bath } from './melt_iron.js';
export const NS = 160; //
export const HDR = 16; //
export const PROW = 3; //
export const STRIDE = HDR + NS * PROW;

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const norm = (a, fb = [0, 1, 0]) => {
  const l = len(a);
  return l > 1e-9 ? mul(a, 1 / l) : fb.slice();
};
const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
export const gauss = (x, w) => Math.exp(-(x * x) / (w * w));

export function vec(v, fb = null) {
  if (v && !Array.isArray(v) && !ArrayBuffer.isView(v))
    v = v.pos || v.position || (v.x != null ? [v.x, v.y, v.z] : null);
  return v && v.length >= 3 && isFinite(v[0] + v[1] + v[2]) ? [+v[0], +v[1], +v[2]] : fb && fb.slice();
}
//
export function point(v, fb = null) {
  if (v && v.values && v.values.length && (v.values[0].length >= 3 || v.values.length >= 3)) {
    const flat = typeof v.values[0] === 'number',
      A = flat
        ? Array.from({ length: (v.values.length / 3) | 0 }, (_, i) => [
            v.values[3 * i],
            v.values[3 * i + 1],
            v.values[3 * i + 2],
          ])
        : v.values.map((p) => vec(p, [0, 0, 0]));
    const dt = v.dt || 1 / 60,
      t0 = v.t0 || 0,
      n = A.length;
    v = (t) => {
      if (n < 2) return A[0];
      const x = clamp((t - t0) / dt, 0, n - 1),
        i = Math.min(n - 2, x | 0);
      return lerp3(A[i], A[i + 1], x - i);
    };
  }
  if (typeof v === 'function') {
    const last = vec(tryCall(v, 0), fb || [0, 0, 0]);
    const f = (t) => vec(v(t), last);
    f.moving = true;
    return f;
  }
  const c = vec(v, fb);
  if (!c) return null;
  const f = () => c;
  f.moving = false;
  return f;
}
function tryCall(f, t) {
  try {
    return f(t);
  } catch (e) {
    return null;
  }
}
export function chan(c, d) {
  if (c == null) return null;
  if (typeof c === 'number') return isFinite(c) ? Object.assign(() => c, { moving: false, c }) : null;
  if (typeof c === 'function')
    return Object.assign(
      (t) => {
        const v = +c(t);
        return isFinite(v) ? v : d;
      },
      { moving: true },
    );
  if (c.values && c.values.length) {
    const v = c.values,
      n = v.length,
      dt = c.dt || 1 / 60,
      t0 = c.t0 || 0;
    return Object.assign(
      (t) => {
        if (n < 2) return +v[0] || 0;
        const x = clamp((t - t0) / dt, 0, n - 1),
          i = Math.min(n - 2, x | 0);
        return +v[i] + (v[i + 1] - v[i]) * (x - i) || 0;
      },
      { moving: true },
    );
  }
  return null;
}
//
export function kelvinCh(c, d) {
  const f = chan(c, d);
  if (!f) return null;
  if (!f.moving) return f.c > 0 ? f : null;
  return Object.assign(
    (t) => {
      const v = f(t);
      return v > 0 ? v : d;
    },
    { moving: true },
  );
}
const ch = (c, d) => chan(c, d) || Object.assign(() => d, { moving: false, c: d });
//
export function ease(f, w = 0.3) {
  if (!f || !f.moving) return f;
  //
  const dq = w / 8,
    box = (j) => {
      let s = 0;
      for (let i = -3; i <= 3; i++) s += f((j + i) * dq);
      return s / 7;
    };
  return Object.assign(
    (t) => {
      const x = t / dq,
        j = Math.floor(x);
      return mix(box(j), box(j + 1), x - j);
    },
    { moving: true },
  );
}

export function frameOf(d) {
  const u = norm(cross(d, [0, 1, 0]), [0, 0, 1]);
  const v = Math.abs(d[1]) > 0.98 ? norm(cross(d, [0, 0, 1]), [1, 0, 0]) : u;
  return [v, cross(d, v)];
}
//
function stableFrame(d, ref) {
  let u = madd(ref, d, -dot(ref, d));
  if (len(u) < 1e-3) u = frameOf(d)[0];
  u = norm(u);
  return [u, cross(d, u)];
}

export function hashU(x) {
  x = x >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}
export const rnd = (a, b = 0) => hashU((hashU(a | 0) ^ Math.imul(b | 0, 0x9e3779b1)) + 0x632be5ab) / 4294967296;
function strHash(s) {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

//
function noise1(seed, x) {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * f * (f * (f * 6 - 15) + 10);
  const a = rnd(seed, i),
    b = rnd(seed, i + 1);
  return (a + (b - a) * u) * 2 - 1;
}

//
//
export const RAMP_MIN = 800,
  RAMP_MAX = 3400,
  RAMP_N = 256;
const KEYS = [
  [800, 1, 0.03, 0],
  [1100, 1, 0.06, 0.0],
  [1400, 1, 0.1, 0.002],
  [1650, 1, 0.16, 0.006],
  [1900, 1, 0.25, 0.02],
  [2150, 1, 0.38, 0.06],
  [2450, 1, 0.54, 0.16],
  [2900, 1, 0.72, 0.4],
  [3400, 1, 0.85, 0.65],
];
export const RAMP_K = 0.8;
export function rampLum(T) {
  const L = RAMP_K * Math.exp(17000 * (1 / 1950 - 1 / T)) * sstep(800, 1100, T);
  return L < 2.5 ? L : 2.5 + 5 * (1 - Math.exp(-(L - 2.5) / 5));
}
export function ramp(T) {
  T = clamp(T, RAMP_MIN, RAMP_MAX);
  let i = 0;
  while (i < KEYS.length - 2 && T > KEYS[i + 1][0]) i++;
  const a = KEYS[i],
    b = KEYS[i + 1],
    w = (T - a[0]) / (b[0] - a[0]);
  const r = 1,
    g = mix(a[2], b[2], w),
    bl = mix(a[3], b[3], w),
    L = rampLum(T) / (0.2126 * r + 0.7152 * g + 0.0722 * bl);
  return [r * L, g * L, bl * L];
}
export function rampTable() {
  const o = new Float32Array(RAMP_N * 4);
  for (let i = 0; i < RAMP_N; i++) {
    const T = RAMP_MIN + ((RAMP_MAX - RAMP_MIN) * i) / (RAMP_N - 1);
    o.set([...ramp(T), rampLum(T)], i * 4);
  }
  return o;
}
//
export function displayK(K) {
  const d = K - 1950;
  return 1950 + (d > 0 ? 700 * Math.tanh(d / 800) : 900 * Math.tanh(d / 1000));
}

//
//
export function bodyRho(m, x, y, z) {
  const x2 = x * x;
  return (
    1 +
    m[0] * (1.5 * x2 - 0.5) +
    m[1] * x * (2.5 * x2 - 1.5) +
    m[2] * (4.375 * x2 * x2 - 3.75 * x2 + 0.375) +
    m[3] * (y * y - z * z) +
    m[4] * 2 * y * z +
    m[5] * 2 * x * z +
    m[6] * 2 * x * y +
    m[7] * y * (y * y - 3 * z * z) +
    m[8] * z * (3 * y * y - z * z) +
    m[9] * (5 * x2 - 1) * y * 1.2 +
    m[10] * (5 * x2 - 1) * z * 1.2
  );
}
const DIRS = (() => {
  const n = 160,
    o = [];
  for (let i = 0; i < n; i++) {
    const x = 1 - (2 * (i + 0.5)) / n,
      r = Math.sqrt(1 - x * x),
      a = i * 2.39996323;
    o.push([x, r * Math.cos(a), r * Math.sin(a)]);
  }
  return o;
})();
function rhoVolume(m) {
  let s = 0,
    mx = 0;
  for (const d of DIRS) {
    const r = bodyRho(m, d[0], d[1], d[2]);
    s += r * r * r;
    if (r > mx) mx = r;
  }
  return [s / DIRS.length, mx];
}

//
function rotRows(axis, ang) {
  const [x, y, z] = axis,
    c = Math.cos(ang),
    s = Math.sin(ang),
    k = 1 - c;
  return [
    [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
    [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
    [z * x * k - y * s, z * y * k + x * s, c + z * z * k],
  ];
}

//
export const pace = (R) => clamp(Math.pow(3 / R, 0.4), 0.5, 2.0);

//
function makePath(pts) {
  //
  const P = pts.filter((p, i) => i === 0 || len(sub(p, pts[i - 1])) > 1e-6);
  if (P.length < 2) return null;
  const ext = [sub(mul(P[0], 2), P[1]), ...P, sub(mul(P[P.length - 1], 2), P[P.length - 2])];
  const S = [];
  if (P.length === 2) {
    for (let i = 0; i <= 16; i++) S.push(lerp3(P[0], P[1], i / 16));
  } else
    for (let i = 1; i < ext.length - 2; i++)
      for (let j = 0; j < 24; j++) {
        const u = j / 24,
          [a, b, c, d] = ext.slice(i - 1, i + 3);
        S.push(
          [0, 1, 2].map(
            (k) =>
              0.5 *
              (2 * b[k] +
                (c[k] - a[k]) * u +
                (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u +
                (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u),
          ),
        );
      }
  if (P.length > 2) S.push(P[P.length - 1]);
  const acc = [0];
  for (let i = 1; i < S.length; i++) acc.push(acc[i - 1] + len(sub(S[i], S[i - 1])));
  const L = acc[acc.length - 1];
  const d0 = norm(sub(S[1], S[0])),
    d1 = norm(sub(S[S.length - 1], S[S.length - 2]));
  const at = (s) => {
    if (s <= 0) return madd(S[0], d0, s);
    if (s >= L) return madd(S[S.length - 1], d1, s - L);
    let lo = 0,
      hi = acc.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (acc[m] <= s) lo = m;
      else hi = m;
    }
    return lerp3(S[lo], S[hi], (s - acc[lo]) / (acc[hi] - acc[lo] || 1));
  };
  return { L, at };
}

export const STYLE = {
  slag: { K: 2000, cool: 280, crustS: 0.4, crustC: 0.48, inst: 1.0, wob: 1.0, light: 1.0 },
  steel: { K: 1960, cool: 260, crustS: 0.12, crustC: 0.12, inst: 1.15, wob: 1.15, light: 1.0 },
  churn: { K: 1960, cool: 300, crustS: 0.42, crustC: 0.46, inst: 1.0, wob: 1.05, light: 1.05 },
  pour: { K: 1990, cool: 240, crustS: 0.2, crustC: 0.22, inst: 0.9, wob: 1.05, light: 1.05, flow: 1 },
  forge: { K: 1970, cool: 260, crustS: 0.16, crustC: 0.2, inst: 1.1, wob: 1.15, light: 1.05, flow: 1 },
  //
  surge: {
    K: 1990,
    cool: 200,
    crustS: 0.2,
    crustC: 0.22,
    inst: 1.0,
    wob: 1.1,
    light: 1.05,
    hot: { heavy: 1, splash: 1, lobe: 1, spill: 0.8, reach: 16 },
  },
  blaze: {
    K: 2050,
    cool: 160,
    crustS: 0.1,
    crustC: 0.1,
    inst: 1.2,
    wob: 1.4,
    light: 1.05,
    hot: { heavy: 1.2, splash: 1.5, lobe: 1.25, shed: 1, spill: 0.8, reach: 14 },
  },
  ...IRON_STYLES,
};

export function makeModel(d, i, seed, st, duration) {
  const id = String(d.id ?? d.name ?? 'melt' + i);
  const sd = hashU(strHash(id) ^ hashU((seed | 0) * 7919 + (num(d.seed, 0) | 0) * 104729 + 17));
  const ph = Array.from({ length: 12 }, (_, k) => rnd(sd, 1000 + k) * 6.2832);
  const cIn = d.center ?? d.centre ?? d.position;
  let kind = d.kind;
  if (!['stream', 'charge', 'transfer'].includes(kind)) {
    const same =
      d.a &&
      d.b &&
      typeof d.a !== 'function' &&
      typeof d.b !== 'function' &&
      len(sub(vec(d.a, [0, 0, 0]), vec(d.b, [1, 0, 0]))) < 1e-6;
    kind = d.path || d.arrive ? 'transfer' : d.a && d.b && !same ? 'stream' : 'charge';
  }
  const R = clamp(num(d.radius, num(d.size, 2)), 0.05, 200);
  const M = {
    id,
    kind,
    R,
    sd,
    ph,
    st,
    d,
    K: ease(kelvinCh(d.kelvin ?? d.temperature ?? d.temp, st.K) || ch(null, st.K)),
    I: ease(ch(d.intensity, 1), 0.6),
    inst: ch(d.instability ?? d.wobble, 1),
    lightGain: num(d.light, num(d.lightGain, 1)),
    pace: pace(R) * num(d.pace, 1),
  };
  const crustIn = chan(d.crust, 0.3);
  M.crustCh = crustIn;
  if (kind === 'stream') initStream(M, d, cIn);
  else if (kind === 'transfer') initTransfer(M, d, cIn, duration);
  else {
    M.pool = d.pooled;
    M.Q = {};
    M.c = point(cIn ?? d.a, [0, 0, 0]);
    const defAxis =
      d.a && d.b && len(sub(vec(d.b, [1, 0, 0]), vec(d.a, [0, 0, 0]))) > 1e-6
        ? norm(sub(vec(d.b), vec(d.a)))
        : norm([Math.cos(ph[0]), 0.4 * Math.sin(ph[1]), Math.sin(ph[0])]);
    M.axis = point(d.axis, defAxis);
    M.ref = frameOf(norm(M.axis(0)))[0];
    M.stretch = ease(
      ch(d.stretch ?? (d.squeeze != null && typeof d.squeeze === 'number' ? 1 / d.squeeze : d.aspect), 1),
      0.5,
    );
  }
  M.churn = num(d.churn, 1);
  M.spinAxis = norm([0.35 + 0.3 * Math.sin(ph[2]), Math.cos(ph[3]), Math.sin(ph[3])]);
  M.off = [(sd & 255) / 8, ((sd >> 8) & 255) / 8, ((sd >> 16) & 255) / 8];
  return M;
}

function initStream(M, d, cIn) {
  const R = M.R;
  M.a = point(d.a ?? cIn, [0, 0, 0]);
  const a0 = M.a(0);
  M.b = point(d.b, [a0[0] + 12 * R, a0[1], a0[2]]);
  let L = len(sub(M.b(0), a0));
  if (L < 0.5 * R) {
    L = 12 * R;
    const A = M.a;
    M.b = Object.assign((t) => add(A(t), [L, 0, 0]), { moving: A.moving });
  }
  M.L0 = L;
  M.ref = frameOf(norm(sub(M.b(0), a0)))[0];
  let coils = d.coils ?? [];
  if (typeof coils === 'number')
    coils = Array.from({ length: clamp(coils | 0, 0, 12) }, (_, k) => (k + 1) / ((coils | 0) + 1));
  M.coils = (Array.isArray(coils) ? coils : [])
    .map((c) => clamp(+c, 0, 1))
    .filter(isFinite)
    .slice(0, 12);
  //
  M.U = clamp(num(d.speed, R * 4.8 * M.pace), 0.05 * R, 60 * R);
  M.cool = num(d.cooling ?? d.cool, M.st.cool);
  M.pinch = clamp(num(d.pinch, 0.13), 0, 0.4);
  const clear = Math.min(num(d.clearance, 2.6 * R), num(d.coilRadius, 9 * R) * 0.8);
  M.rmax = clamp(clear / R, 1.1, 2.8);
  M.t0 = num(d.t0 ?? d.start, -Infinity);
  M.t1 = num(d.t1 ?? d.stop, Infinity);
  M.embed = num(d.embed, 0.8 * R) / R;
  //
  M.back = clamp(num(d.launchDepth, M.embed * R) / R, 0, 6);
  M.bore = d.bore != null || d.launchDepth != null ? clamp(num(d.bore, 1.3 * R) / R, 0.4, 3) : 0;
  M.flare = num(d.flare, 1);
  M.swirl = num(d.swirl, 0.06);
  M.slug = clamp(num(d.slug, 0), 0, 1);
  M.taper = clamp(num(d.taper, 0), 0, 1);
  M.impact = num(d.impact, Infinity);
  if (M.slug) M.rmax = Math.max(M.rmax, 2 + M.slug);
  if (M.st.hot && isFinite(M.impact)) {
    M.hitEnd = num(d.launch?.end, isFinite(M.t0) && isFinite(M.t1) ? M.impact + M.t1 - M.t0 : Infinity);
    M.rmax = Math.max(M.rmax, 4);
  }
}

function initTransfer(M, d, cIn, duration) {
  M.t0 = num(d.t0 ?? d.start, 0);
  const D = num(duration, 10);
  const raw = Array.isArray(d.path) ? d.path.map((p) => vec(p)).filter(Boolean) : null;
  if (typeof d.path === 'function') {
    M.pathF = d.path;
  } else if (raw && raw.length >= 2) {
    M.path = makePath(raw);
    M.fixedPath = true;
  }
  if (!M.path && !M.pathF) {
    M.a = point(d.a ?? cIn, [0, 0, 0]);
    M.b = point(d.b, add(M.a(0), [10 * M.R, 0, 0]));
    M.arc = d.arc != null ? (typeof d.arc === 'number' ? d.arc : vec(d.arc)) : null;
  }
  const P0 = pathFor(M, M.t0);
  M.t1 = Math.max(
    M.t0 + 0.5,
    num(
      d.t1 ?? d.end,
      M.t0 + clamp(P0.L / (M.R * 4 * M.pace), 1.5, Math.max(2, Math.min(8, D - M.t0 > 2 ? D - M.t0 : 8))),
    ),
  );
  const e0 = norm(sub(P0.at(M.R), P0.at(0)), [1, 0, 0]);
  M.ref = frameOf(norm(sub(P0.at(P0.L), P0.at(0)), e0))[0];
  M.arrive = d.arrive === true ? 'pool' : (d.arrive ?? d.end_mode ?? (d.pool ? 'pool' : d.normal ? 'pool' : 'receive'));
  M.recv = d.normal ? point(d.normal) : null;
  M.maxStretch = clamp(num(d.stretch, 1.9), 1, 3.5);
  M.spread = clamp(num(d.spread, 0.42), 0.25, 1);
  M.cool = num(d.cooling ?? d.cool, M.st.cool * 0.8);
  M.L0 = P0.L;
}
function pathFor(M, t) {
  if (M.fixedPath) return M.path;
  if (M.pathF) {
    const pts = [];
    for (let i = 0; i <= 12; i++) pts.push(vec(M.pathF(i / 12, t), [0, 0, 0]));
    return makePath(pts) || makePath([pts[0], add(pts[0], [M.R * 4, 0, 0])]);
  }
  const a = M.a(t);
  let b = M.b(t);
  if (len(sub(a, b)) < 1e-4) b = add(a, [M.R * 4, 0, 0]);
  if (M.pathCache && !M.a.moving && !M.b.moving) return M.pathCache;
  let pts = [a, b];
  if (M.arc != null) {
    const dir = norm(sub(b, a));
    let off = M.arc;
    if (typeof off === 'number') {
      let up = madd([0, 1, 0], dir, -dir[1]);
      if (len(up) < 0.1) up = frameOf(dir)[0];
      off = mul(norm(up), off);
    }
    const m = add(mul(add(a, b), 0.5), off);
    pts = [0, 0.25, 0.5, 0.75, 1].map((u) => {
      const c = sub(mul(m, 2), mul(add(a, b), 0.5));
      return lerp3(lerp3(a, c, u), lerp3(c, b, u), u);
    });
  }
  return (M.pathCache = makePath(pts));
}
//
const prog = (u) => {
  u = clamp(u, 0, 1);
  return u * u * u * (u * (u * 6 - 15) + 10) * 0.75 + u * u * (3 - 2 * u) * 0.25;
};
const dprog = (u) => (u <= 0 || u >= 1 ? 0 : 0.75 * 30 * u * u * (1 - u) * (1 - u) + 0.25 * 6 * u * (1 - u));

//
function presence(I) {
  const u = clamp(I / 0.5, 0, 1);
  return u * u * (3 - 2 * u) * 0.5 + u * 0.5;
}

//
//
export function evaluate(M, t, full = true) {
  const S =
    M.S || (M.S = { modes: new Float64Array(11), prof: M.kind === 'stream' ? new Float32Array(NS * PROW * 4) : null });
  if (S.t === t && (S.full || !full)) return S;
  S.t = t;
  S.full = full;
  const I = clamp(M.I(t), 0, 8);
  S.I = I;
  S.T = displayK(M.K(t));
  S.pres = presence(I);
  S.size = Math.max(0.04, Math.sqrt(S.pres));
  S.vis = 1;
  S.inst = clamp(M.inst(t), 0, 2.5);
  S.clock = t * M.pace * M.churn;
  if (jetted(M)) (M.kind === 'stream' ? jet : bath)(M, S, t, full);
  else if (M.kind === 'stream') evalStream(M, S, t, full);
  else evalBody(M, S, t);
  return S;
}

function evalStream(M, S, t, full) {
  const R = M.R,
    a = M.a(t),
    b = M.b(t);
  const dv = sub(b, a),
    Lm = Math.max(len(dv), 0.5 * R),
    L = Lm / R;
  S.ax = norm(dv, [1, 0, 0]);
  [S.ux, S.uy] = stableFrame(S.ax, M.ref);
  S.o = a;
  S.L = L;
  const U = M.U / R;
  //
  const head = isFinite(M.t0) ? (t - M.t0) * U : 1e9,
    tail = isFinite(M.t1) ? (t - M.t1) * U : -1e9;
  //
  S.mouth = typeof M.d.mouth === 'function' ? clamp(M.d.mouth(t) / R, 0, 4) : 0;
  const xa = Math.max(-M.back - S.mouth, M.st.hot ? trailStart(M, tail) : tail),
    xb = Math.min(L + M.embed, head);
  //
  const since = t - M.impact,
    pile = isFinite(since) && since > 0 ? Math.exp((-since * U) / 7) * sstep(0, 0.08, since) : 0;
  S.xa = xa;
  S.xb = xb;
  if (M.st.hot) S.xLit = Math.max(xa, tail); //
  S.vis *= sstep(0, 1.2, xb - xa);
  //
  S.throat = 1;
  if (isFinite(M.impact) && isFinite(M.t0) && head < L * 0.5) {
    const lead = 0.6 * Math.min(M.back, 1),
      open = clamp((0.4 * M.U) / R, 2, Math.max(0.45 * L, 0.5)),
      u = clamp((head + lead) / (open + lead), 0, 1);
    S.throat = u * (1.6 - 0.6 * u) * sstep(0, 0.25, u);
    if (u < 1) S.vis = Math.min(S.throat, 1) * sstep(0, 0.01, xb - xa);
  }
  const cw = clamp(2.2, L * 0.03, Math.max(2.2, L / 12));
  const coil = (x, w) => {
    let s = 0;
    for (const c of M.coils) s = Math.max(s, gauss(x - c * L, w));
    return s;
  };
  const lam = Math.max(7.5, L / (NS / 9)); //
  const sd = M.sd;
  const surgeAt = (m) => 0.65 * noise1(sd + 1, m / (lam * 3.1)) + 0.35 * noise1(sd + 2, m / (lam * 1.3));
  S.tempAt = (f) => {
    const x = f * L,
      m = x - U * t;
    return S.T + M.cool * (0.35 - f) * 1.0 + (M.coils.length ? 70 * coil(x - 0.8, cw * 1.3) - 15 : 0) + 35 * surgeAt(m);
  };
  if (!full || S.vis <= 0.001) return;
  const span = xb - xa,
    pad = Math.min(0.6, span * 0.1);
  const x0 = xa - pad,
    x1 = xb + pad,
    dx = (x1 - x0) / (NS - 1);
  S.x0 = x0;
  S.x1 = x1;
  const P = S.prof,
    A = M._s || (M._s = new Float64Array(NS));
  const inst = S.inst * M.st.inst;
  const room = Math.max(0, M.rmax - 1.25);
  const wander = Math.min(0.42 * inst, room * 0.6);
  const cr0 = M.crustCh ? clamp(M.crustCh(t), 0, 1) : M.st.crustS;
  const launched = isFinite(M.impact);
  const headFree = launched ? 1 - sstep(-0.5, 2.5, head - L) : head < L + M.embed ? sstep(0, 3, L + M.embed - head) : 0;
  const rmaxCap = launched ? 2.3 : Math.min(1.75, 1 + (M.rmax - 1) * 0.75);
  const vis = S.size * (S.throat < 1 ? S.throat : 0.4 + 0.6 * S.vis);
  //
  const PER = 400,
    wrap = Math.floor((-U * t) / PER) * PER;
  let bnd = 0;
  const tmp = M._w || (M._w = new Float64Array(NS * 6));
  for (let i = 0; i < NS; i++) {
    const x = x0 + i * dx,
      f = clamp(x / L, 0, 1),
      m = x - U * t;
    const free =
      sstep(0, Math.min(4, L * 0.3), x) * (launched ? 1 : sstep(L + 0.5, L - Math.min(3.5, L * 0.3) + 0.5, x));
    const cc = coil(x, cw),
      hold = 1 - 0.7 * coil(x, cw * 1.5);
    const grow = 0.35 + 0.65 * sstep(0, 0.7, f);
    //
    const wn = m / lam;
    let w =
      0.75 * noise1(sd + 3, wn * 1.15) +
      0.4 * noise1(sd + 4, wn * 2.1 + 0.13 * t * M.pace) +
      0.22 * Math.sin(wn * 6.283 + 1.7 * noise1(sd + 5, wn * 0.4));
    //
    w += 0.18 * Math.sin(wn * 4.1 - t * 1.3 * M.pace + M.ph[0]);
    let r = 1 + (0.36 * w * grow + 0.2 * surgeAt(m)) * inst * (0.25 + 0.75 * free) * (1 - 0.5 * cc);
    r *= 1 - M.pinch * cc;
    //
    r += M.flare * (0.18 * gauss(x + 0.3, 1.4) + 0.3 * gauss(x - L - 0.6, 2.0));
    let capK = 1.05;
    if (launched) {
      const hs = head - x,
        sl = 1.5 + M.slug;
      //
      r *= 1 - 0.12 * M.taper * sstep(4, 16, hs);
      if (isFinite(tail)) r *= mix(1, mix(0.7, 1, sstep(0, 5, x - tail)), M.taper);
      r += headFree * ((0.32 + M.slug) * gauss(hs - sl, 1.3 + M.slug) - 0.16 * gauss(hs - (4.2 + 2 * M.slug), 1.5));
      r += pile * (0.6 + M.slug) * gauss(x - L + 0.6, 1.6);
      capK = 1.0;
    } else if (headFree > 0) r += headFree * (0.32 * gauss(x - (xb - 1.3), 1.1) - 0.12 * gauss(x - (xb - 4), 1.4));
    if (r > rmaxCap * 0.92 && rmaxCap !== 1.75) {
      const k = rmaxCap * 0.92,
        s = rmaxCap - k;
      r = k + s * Math.tanh((r - k) / s);
    }
    if (M.bore) r = mix(Math.min(r, M.bore), r, sstep(-0.5, 1.5, x + S.mouth));
    r = Math.max(r, launched ? 0.4 : 0.5) * vis;
    const cap = Math.min(r * capK, span * 0.5);
    let s2 = r * r;
    const ea = (x - xa) / cap,
      eb = (xb - x) / cap;
    const e = Math.min(ea, eb);
    if (e < 1) s2 = r * r * (e > 0 ? 2 * e - e * e : 2 * e - 0.3 * e * e);
    A[i] = s2;
    const g = wander * free * hold * (0.5 + 0.5 * grow);
    const o = i * 6;
    tmp[o] = g * (noise1(sd + 6, m / (lam * 1.7)) + 0.5 * Math.sin((m / lam) * 1.3 + t * 0.7 * M.pace));
    tmp[o + 1] = g * (noise1(sd + 7, m / (lam * 1.9)) + 0.5 * Math.sin((m / lam) * 1.1 - t * 0.6 * M.pace + 2));
    const q2 = Math.min(0.16, 0.1 * inst) * free * (0.4 + 0.6 * grow);
    tmp[o + 2] = q2 * noise1(sd + 8, m / (lam * 1.1));
    tmp[o + 3] = q2 * noise1(sd + 9, m / (lam * 1.2));
    const q3 = Math.min(0.08, 0.05 * inst) * free;
    const an = noise1(sd + 10, m / (lam * 1.5)) * 3 + (m / lam) * 0.5;
    tmp[o + 4] = q3 * Math.cos(an);
    tmp[o + 5] = q3 * Math.sin(an);
    const k = i * 12;
    P[k + 6] = m - wrap;
    P[k + 7] = S.tempAt(f) + 40 * clamp((r - 1) * -3, -1, 1);
    P[k + 10] = cr0 * (M.d.crustFlat ? 1 : mix(0.55, 1.45, sstep(0.05, 0.95, f))) * (1 - 0.35 * cc);
    //
    P[k + 11] = clamp(1 / Math.max(r / Math.max(vis, 0.05), 0.6), 0.7, 1.6);
  }
  if (M.st.hot && launched) shapeColumn(M, S, t, A, tmp, P, x0, dx, L, xb, vis);
  for (let i = 0; i < NS; i++) {
    const k = i * 12,
      o = i * 6,
      i0 = Math.max(0, i - 1),
      i1 = Math.min(NS - 1, i + 1);
    P[k] = tmp[o];
    P[k + 1] = tmp[o + 1];
    P[k + 2] = A[i];
    P[k + 3] = (A[i1] - A[i0]) / ((i1 - i0) * dx);
    P[k + 4] = tmp[o + 2];
    P[k + 5] = tmp[o + 3];
    P[k + 8] = tmp[o + 4];
    P[k + 9] = tmp[o + 5];
    if (A[i] > 0)
      bnd = Math.max(
        bnd,
        Math.hypot(tmp[o], tmp[o + 1]) +
          Math.sqrt(A[i]) * (1 + 1.4 * Math.hypot(tmp[o + 2], tmp[o + 3]) + Math.hypot(tmp[o + 4], tmp[o + 5])),
      );
  }
  S.bound = bnd + 0.05;
  S.agit = inst;
  S.crust = cr0;
}

function evalBody(M, S, t) {
  const ph = M.ph,
    m = S.modes,
    R = M.R;
  //
  const w2 = 1.75 * M.pace,
    w3 = w2 * 1.94,
    w4 = w2 * 3;
  let amp = S.inst * 0.07 * M.st.wob,
    stretch = 1,
    asym = 0,
    sq = 0,
    bendY = 0,
    bendZ = 0,
    strain = 1,
    T = S.T;
  let crust = M.crustCh ? clamp(M.crustCh(t), 0, 1) : M.st.crustC;
  const beat = 0.75 + 0.25 * Math.sin(t * w2 * 0.23 + ph[5]);
  let agit = S.inst;
  if (M.kind === 'charge') {
    S.o = M.c(t);
    S.ax = norm(M.axis(t), [1, 0, 0]);
    stretch = clamp(M.stretch(t), 0.35, 3.5);
    if (M.pool) {
      const Q = poolState(M.pool, t, M.Q);
      if (Q.size <= 0) S.vis = 0;
      S.vis *= sstep(0, 0.03, Q.fill);
      S.size *= Math.max(Q.size, 0.05);
      stretch = Q.stretch;
      T += Q.dT;
      sq = 0.05;
      amp = amp * 0.7 + 0.07 * Q.ring;
      agit += 0.8 * Q.ring;
      crust = clamp(crust * (1 - 0.4 * clamp(Q.ring, 0, 1)), 0, 1);
    }
    strain = Math.sqrt(Math.max(stretch, 1 / stretch));
  } else {
    const P = pathFor(M, t),
      D = M.t1 - M.t0,
      u = (t - M.t0) / D,
      s = prog(u) * P.L;
    const v = dprog(u) / 1.78; //
    const vpk = (1.78 * P.L) / D / (R * M.pace); //
    const k = clamp(vpk / 4, 0.4, 1);
    //
    const vs = dprog(u - 0.04) / 1.78;
    const after = t - M.t1,
      before = M.t0 - t;
    const ring = after > 0 ? Math.exp(-after * 0.9 * Math.sqrt(M.pace)) * sstep(0, 0.25, after) : 0;
    const ant = before > 0 ? sstep(1.6, 0, before) * 0.1 : (1 - sstep(0, 0.25, u)) * 0.1;
    stretch = 1 + (M.maxStretch - 1) * k * Math.min(1.2, vs * 1.1) + ant * (u < 0.3 ? 1 : 0);
    stretch *= 1 - 0.14 * ring * Math.sin(after * w2 * 2.2);
    asym = -0.035 * vs * k;
    let c = P.at(s);
    const h = Math.max(R * 1.2, P.L * 0.06);
    const pa = P.at(s - h),
      pb = P.at(s + h);
    let ax = norm(sub(pb, pa), [1, 0, 0]);
    const bulge = sub(c, mul(add(pa, pb), 0.5)); //
    let settle = 0;
    if (M.arrive === 'pool') {
      settle = sstep(0.78, 1.0, u) * 0.55 + 0.45 * sstep(0, 0.9 / Math.sqrt(M.pace), after);
      const nrm = norm(M.recv ? M.recv(t) : mul(ax, -1));
      //
      const into = mul(nrm, -1);
      if (M.recv) {
        const w = sstep(0.6, 0.95, u);
        if (w > 0) ax = slerp(ax, into, w);
      }
      stretch = mix(stretch, M.spread, settle) * (1 + 0.1 * ring * Math.sin(after * w2 * 2.2) * settle);
      sq = 0.06 * settle;
    }
    S.ax = ax;
    [S.ux, S.uy] = stableFrame(ax, M.ref);
    //
    const bk = ((1 - settle) * sstep(1.1, 1.6, stretch)) / ((h / R) * (h / R) * R);
    bendY = clamp(dot(bulge, S.ux) * bk, -0.08, 0.08);
    bendZ = clamp(dot(bulge, S.uy) * bk, -0.08, 0.08);
    S.o = c;
    S.settle = settle;
    strain = Math.sqrt(Math.max(stretch, 1 / stretch));
    const flown = sstep(0, 1, u);
    T += M.cool * (0.3 - 0.5 * flown) - (after > 0 ? M.cool * 0.4 * (1 - Math.exp(-after / 8)) : 0);
    crust = clamp(crust * (0.9 + 0.2 * flown + (after > 0 ? 0.3 * (1 - Math.exp(-after / 8)) : 0)) - 0.12 * v, 0, 1);
    amp *= (1 + 0.9 * ring + 0.5 * v) * (1 - 0.4 * settle);
    agit += 0.6 * ring + 0.4 * v;
  }
  [S.ux, S.uy] = stableFrame(S.ax, M.ref);
  amp = Math.min(amp, 0.16) * beat;
  const o = (w, p) => Math.sin(w * t + p);
  m[0] = amp * (M.kind === 'transfer' ? 1.2 : 0.9) * o(w2, ph[0]);
  m[1] = asym + amp * 0.35 * o(w3, ph[1]);
  m[2] = -sq + amp * 0.18 * o(w4, ph[2]); //
  m[3] = amp * o(w2 * 1.03, ph[3]);
  m[4] = amp * o(w2 * 0.97, ph[4]);
  m[5] = amp * 0.8 * o(w2 * 1.06, ph[6]);
  m[6] = amp * 0.8 * o(w2 * 0.95, ph[7]);
  m[7] = amp * 0.6 * o(w3, ph[8]);
  m[8] = amp * 0.6 * o(w3 * 1.04, ph[9]);
  m[9] = amp * 0.55 * o(w3 * 0.97, ph[10]);
  m[10] = amp * 0.55 * o(w3 * 1.02, ph[11]);
  if (M.pool) {
    //
    const k = 0.5 + 0.5 * sstep(0.1, 0.8, M.Q.fill),
      q = M.Q.ring * 0.035,
      w = w3 * 2.2 * t;
    m[3] += 0.07 * k * Math.cos(ph[0]);
    m[4] += 0.07 * k * Math.sin(ph[0]);
    m[7] += 0.06 * k * Math.cos(ph[2]) + q * Math.sin(w);
    m[8] += 0.06 * k * Math.sin(ph[2]) + q * Math.cos(w * 0.9);
    m[5] += 0.08 * k * Math.sin(ph[7]);
    m[6] += 0.08 * k * Math.cos(ph[9]);
    m[1] = -0.05 + 0.5 * m[1];
  }
  if (M.pool && M.st.hot) stretch = sloshPool(M, S, t, m);
  const [vol, mx] = rhoVolume(m);
  const sc = Math.cbrt(1 / vol) * S.size;
  S.A = Math.pow(stretch, 2 / 3) * sc;
  S.B = Math.pow(stretch, -1 / 3) * sc;
  S.stretch = stretch;
  if (M.kind === 'transfer' && S.settle > 0) S.o = madd(S.o, S.ax, -(S.A * 0.8) * R * S.settle); //
  if (M.pool) S.o = madd(S.o, S.ax, -(S.A * (1 - M.pool.sink)) * R);
  if (M.pool && M.st.hot) S.o = madd(madd(S.o, S.ux, S.sloshY * S.B * R * 0.6), S.uy, S.sloshZ * S.B * R * 0.6);
  S.bendY = bendY;
  S.bendZ = bendZ;
  const ex = S.A * mx;
  S.x0 = -ex - 0.05;
  S.x1 = ex + 0.05;
  S.bound = S.B * mx + Math.hypot(bendY, bendZ) * ex * ex + 0.05;
  if (M.pool && M.st.hot && S.vis > 0) {
    //
    let ax = 0,
      rr = 0;
    for (let s = 1; s >= -1; s -= 2)
      for (let d of DIRS) {
        const r2 = 1 - d[0] * d[0],
          q = bodyRho(m, s * d[0], s * d[1], s * d[2]) + 1.05 * S.lobe * r2;
        ax = Math.max(ax, q * Math.abs(d[0]));
        rr = Math.max(rr, q * Math.sqrt(r2));
      }
    S.x0 = -(S.A * ax * 1.04) - 0.05;
    S.x1 = -S.x0;
    S.bound = S.B * rr * 1.04 + 0.05;
  }
  S.Tb = T;
  S.crust = crust;
  S.strain = strain;
  S.agit = agit;
  S.rot = rotRows(M.spinAxis, S.clock * 0.4 + ph[4]);
  if (M.st.flow || (M.st.hot && !M.pool)) {
    //
    //
    const ang = 0.5 * S.clock * 0.4 + ph[4];
    const roll = rotRows([1, 0, 0], M.kind === 'transfer' ? ang * 0.5 : ang * 1.6);
    if (M.kind === 'transfer') S.rot = roll;
    else if (M.pool) {
      //
      const tilt = rotRows([0, 0, 1], 1.35),
        mm = (a, b) => a.map((r) => [0, 1, 2].map((j) => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j]));
      S.rot = mm(tilt, rotRows([1, 0, 0], ang * 0.3));
    } else {
      const tilt = rotRows([0, 0, 1], 0.3 * Math.sin(S.clock * 0.21 + ph[2]));
      S.rot = tilt.map((r) => [0, 1, 2].map((j) => r[0] * roll[0][j] + r[1] * roll[1][j] + r[2] * roll[2][j]));
    }
  }
}
function slerp(a, b, w) {
  const c = clamp(dot(a, b), -1, 1),
    th = Math.acos(c);
  if (th < 1e-3) return b;
  if (th > 3.1) return norm(lerp3(a, b, w), a);
  const s = Math.sin(th);
  return norm(add(mul(a, Math.sin((1 - w) * th) / s), mul(b, Math.sin(w * th) / s)));
}
//
export function volumeOf(M, t) {
  const S = evaluate(M, t);
  if (M.kind === 'stream') {
    let v = 0;
    for (let i = 0; i < NS; i++) v += Math.max(0, S.prof[i * 12 + 2]);
    return ((Math.PI * v * (S.x1 - S.x0)) / (NS - 1)) * M.R ** 3;
  }
  return (4 / 3) * Math.PI * S.A * S.B * S.B * rhoVolume(S.modes)[0] * M.R ** 3;
}
