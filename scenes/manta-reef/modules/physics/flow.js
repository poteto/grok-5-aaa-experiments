import { bodyAt, mantaSkin, companionAt, companionSkin } from './xtr-performed.js';

import * as layout from '../../scene/layout.js';
import { SURGE, AXIS } from './surge.js';
import { SURGE_CONFIG } from './surge-config.js';
import { companions } from './manta-body.js';

const T = layout.DURATION,
  HZ = 8,
  N = Math.round(T * HZ),
  DT = T / N;
const wrap = (t) => ((t % T) + T) % T;

export const OPEN = SURGE_CONFIG.open ?? layout.mantaPath?.open === true;
const PRE = OPEN ? Math.round((SURGE_CONFIG.wake?.life ?? 5) * HZ + HZ) : 0;
const near = (i) => (OPEN ? Math.max(0, Math.min(N - 1, i)) : (i + N) % N);
const key = (t) => (OPEN ? Math.max(0, Math.min(N - 1, Math.round(t / DT))) : Math.round(wrap(t) / DT) % N);
const frame = (at, t) => {
  const t0 = OPEN ? Math.max(0, t - 0.1) : wrap(t - 0.1),
    t1 = OPEN ? Math.min(T - 0.05, t + 0.1) : wrap(t + 0.1),
    h = OPEN ? t1 - t0 : 0.2;
  const b = at(t),
    a = at(t0).pos,
    c = at(t1).pos;
  let v = [0, 1, 2].map((k) => (c[k] - a[k]) / h);
  if (Math.hypot(...v) > 6) v = Array.from(b.vel || [0, 0, 0]);
  const f = Array.from(b.fwd),
    u = Array.from(b.up);
  return {
    p: Array.from(b.pos),
    f,
    u,
    r: [u[1] * f[2] - u[2] * f[1], u[2] * f[0] - u[0] * f[2], u[0] * f[1] - u[1] * f[0]],
    v,
    sp: Math.hypot(...v),
    span: b.span || (b.radii ? b.radii[0] * 2 : 3.6),
  };
};

export const WAKE = { life: 5, tau: 1.8, strength: 0.7, sink: 0.22, core: 0.16, reach: 1.6, ...SURGE_CONFIG.wake };

let BODIES = null;

export async function loadFlow(reload = false) {
  if (BODIES && !reload) return BODIES;
  const mk = (at, skin) => {
    const F = [];
    for (let i = 0; i < N; i++) F.push(frame(at, i * DT));
    const cache = new Map(),
      hgt = F.map((B, i) => {
        const S = Float32Array.from(skin(i * DT));
        cache.set(i, S);
        let h = 0;
        for (let k = 0; k < S.length; k += 3)
          h += (S[k] - B.p[0]) * B.u[0] + (S[k + 1] - B.p[1]) * B.u[1] + (S[k + 2] - B.p[2]) * B.u[2];
        return h / (S.length / 3);
      });
    const down = hgt.map(
        (_, i) => (hgt[near(i - 1)] - hgt[near(i + 1)]) / ((OPEN ? near(i + 1) - near(i - 1) : 2) * DT),
      ),
      top = Math.max(1e-3, ...down.map(Math.abs));
    F.forEach((B, i) => {
      let a = 0;
      for (let k = -3; k <= 3; k++) a += down[near(i + k)] / 7;
      B.effort = top < 0.02 ? 0.8 : 0.45 + 0.75 * Math.min(1, Math.max(0, (a / top) * 1.6));
    });
    const pre = [];
    if (PRE) {
      const back = (t) => Array.from(at(t).pos),
        q = back(-1),
        gap = Math.hypot(q[0] - F[0].p[0], q[1] - F[0].p[1], q[2] - F[0].p[2]);
      const own =
        gap > 0.05 && gap < 4 && Math.hypot(...[0, 1, 2].map((c) => q[c] - F[N - Math.round(1 / DT)].p[c])) > 0.05;
      for (let i = PRE; i > 0; i--) {
        const t = -i * DT;
        pre.push({ ...F[0], p: own ? back(t) : F[0].p.map((x, c) => x + F[0].v[c] * t) });
      }
    }
    return { F, pre, skin, cache, span: F[0].span };
  };
  BODIES = [mk(bodyAt, mantaSkin)];
  for (let i = 0; i < companions(); i++)
    BODIES.push(
      mk(
        (t) => companionAt(i, t),
        (t) => companionSkin(i, t),
      ),
    );
  return BODIES;
}

export const bodyFrame = (i, t) => BODIES[i].F[key(t)];
export const bodyCount = () => BODIES.length;

export function skinAt(i, t) {
  const B = BODIES[i],
    k = key(t);
  let s = B.cache.get(k);
  if (!s) B.cache.set(k, (s = Float32Array.from(B.skin(k * DT))));
  return s;
}

export function closestPass(p) {
  let d = 1e9,
    t = 0,
    w = 0;
  BODIES.forEach((B, i) =>
    B.F.forEach((F, k) => {
      const e = Math.hypot(F.p[0] - p[0], F.p[1] - p[1], F.p[2] - p[2]);
      if (e < d) {
        d = e;
        t = k * DT;
        w = i;
      }
    }),
  );
  return { d, t, i: w };
}

export function wakeVel(x, y, z, t, out = [0, 0, 0]) {
  out[0] = out[1] = out[2] = 0;
  const tt = OPEN ? Math.max(0, Math.min(T - 1e-6, t)) : wrap(t),
    k0 = Math.floor(tt / DT),
    fr = tt / DT - k0,
    M = OPEN ? Math.min(PRE, Math.round(WAKE.life / DT)) : Math.round(WAKE.life / DT);
  for (const B of BODIES) {
    let best = 1e9,
      bj = -1;
    for (let j = 0; j < M; j += 2) {
      const F = OPEN && k0 < j ? B.pre[PRE + k0 - j] : B.F[(k0 - j + N) % N],
        dx = F.p[0] - x,
        dy = F.p[1] - y,
        dz = F.p[2] - z,
        e = dx * dx + dy * dy + dz * dz;
      if (e < best) {
        best = e;
        bj = j;
      }
    }
    const lim = WAKE.reach * B.span;
    if (best > lim * lim) continue;
    let F = OPEN && k0 < bj ? B.pre[PRE + k0 - bj] : B.F[(k0 - bj + N) % N];
    const along = ((x - F.p[0]) * F.f[0] + (y - F.p[1]) * F.f[1] + (z - F.p[2]) * F.f[2]) / Math.max(F.sp, 0.3);
    const age = (bj + fr) * DT - along;
    const ramp = Math.min(1, Math.max(0, (age + 0.4) / 0.8));
    if (ramp <= 0) continue;
    const a = Math.max(age, 0),
      env =
        ramp * ramp * (3 - 2 * ramp) * Math.exp(-a / WAKE.tau) * Math.min(1, Math.max(0, (WAKE.life - 0.5 - a) / 1.5));
    const dx = x - F.p[0],
      dy = y - (F.p[1] - WAKE.sink * a),
      dz = z - F.p[2];
    const s = dx * F.r[0] + dy * F.r[1] + dz * F.r[2],
      h = dx * F.u[0] + dy * F.u[1] + dz * F.u[2];
    const half = 0.39 * B.span,
      rc = WAKE.core * B.span * (1 + 0.35 * a);
    let vs = 0,
      vh = 0;
    for (const sg of [-1, 1]) {
      const es = s - sg * half,
        eh = h,
        q = es * es + eh * eh + rc * rc;
      const g = (sg * 2 * rc) / q;
      vs += -eh * g;
      vh += es * g;
    }
    const far = Math.min(1, Math.max(0, (lim - Math.sqrt(best)) / (0.5 * lim)));
    const m = WAKE.strength * F.sp * F.effort * env * far;
    if (h < 0) {
      const o =
        Math.min(1, -h / (0.6 * B.span)) *
        Math.tanh(s / (0.25 * B.span)) *
        Math.exp(-(s * s) / (0.6 * B.span * B.span));
      vs += 0.6 * o;
      vh *= 0.8;
    }
    const carry = 0.35 * m * Math.exp(-(s * s) / (half * half * 1.5) - (h * h) / (0.5 * half * half));
    for (let c = 0; c < 3; c++) out[c] += m * (vs * F.r[c] + vh * F.u[c]) + carry * F.f[c];
  }
  return out;
}

const tmp = [0, 0, 0];

export function flowVel(x, y, z, t, out = [0, 0, 0]) {
  SURGE.velAt(x, y, z, t, out);
  wakeVel(x, y, z, t, tmp);
  for (let c = 0; c < 3; c++) out[c] += tmp[c] + SURGE.current[c];
  return out;
}

export function wakeDrift(p, relax = 3) {
  const d = new Float32Array(N * 3),
    o = [0, 0, 0],
    v = [0, 0, 0];
  let peak = 0;
  const c = closestPass(p);
  if (c.d < WAKE.reach * BODIES[c.i].span + 0.5)
    for (let pass = OPEN ? 1 : 0; pass < 2; pass++)
      for (let k = 0; k < N; k++) {
        wakeVel(p[0], p[1], p[2], k * DT, v);
        for (let e = 0; e < 3; e++) {
          o[e] += (v[e] - o[e] / relax) * DT;
          d[k * 3 + e] = o[e];
        }
        peak = Math.max(peak, Math.hypot(...o));
      }
  return { n: N, dt: DT, d, peak };
}

export const FLOW = {
  surge: SURGE,
  current: SURGE.current,
  axis: [AXIS[0], 0, AXIS[1]],
  period: SURGE.period,
  duration: T,
  open: OPEN,
  wake: WAKE,
  config: SURGE_CONFIG,
  part: (name, opt) => {
    const c = SURGE_CONFIG[name];
    if (opt === false || (c === false && !opt)) return false;
    return { ...(c || {}), ...(typeof opt === 'object' ? opt : {}) };
  },
  load: loadFlow,
  bodyCount,
  bodyFrame,
  skinAt,
  closestPass,
  wakeVel,
  flowVel,
  wakeDrift,
  surgeVel: (x, y, z, t, o = [0, 0, 0]) => SURGE.velAt(x, y, z, t, o),
  surgeDisp: (x, y, z, t, o = [0, 0, 0]) => SURGE.dispAt(x, y, z, t, o),
};
