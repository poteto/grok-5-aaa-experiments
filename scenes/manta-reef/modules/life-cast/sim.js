import { bodies as bodies8, timelineOf } from '../physics/xtr-performed.js';

import { C, NC } from './rig.js';

const TAU = Math.PI * 2;
export const HZ = 30;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const wrapA = (a) => a - TAU * Math.round(a / TAU);
export function rng(seed) {
  let s = Math.imul(seed + 1, 2654435761) >>> 0 || 1;
  for (let i = 0; i < 4; i++) {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
  }
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

const G0 = {
  cruise: 1.0,
  burst: 4.2,
  fMin: 1.6,
  fMax: 7,
  drag: 0.8,
  turn: 3.2,
  bank: 0.2,
  row: 1,
  flap: 0,
  gait: 2.4,
  pHz: 2.2,
  amp: 1.4,
  lift: 0.45,
  range: 1.2,
  rest: [0.6, 2.2],
  dip: 0.5,
  feed: 0.6,
  fear: 2.4,
  dash: 0.5,
};
const g = (o) => ({ ...G0, ...o });
export const GAIT = {
  parrot: g({ cruise: 1.0, flap: 1, lift: 0.4, range: 1.6, dip: 0.4, feed: 0.7, rest: [1.0, 2.6], pHz: 1.8 }),
  angel: g({ cruise: 0.9, lift: 0.4, range: 1.0, dip: 0.45, feed: 0.7, rest: [0.8, 2.4], turn: 3.4, pHz: 2.2 }),
  butterfly: g({
    cruise: 1.2,
    lift: 0.3,
    range: 0.8,
    dip: 0.55,
    feed: 0.6,
    rest: [0.5, 1.6],
    pHz: 3,
    turn: 4.2,
    fMin: 2.4,
    fMax: 9,
  }),
  surgeon: g({
    cruise: 1.5,
    flap: 1,
    gait: 3.0,
    lift: 0.45,
    range: 1.4,
    dip: 0.55,
    feed: 0.5,
    rest: [0.5, 1.4],
    pHz: 2.8,
    turn: 4,
    fMin: 2.4,
    fMax: 9,
    dash: 0.6,
  }),
  batfish: g({
    cruise: 0.7,
    lift: 1.1,
    range: 1.3,
    dip: 0.15,
    feed: 0.3,
    rest: [1.5, 3.5],
    pHz: 1.6,
    turn: 2.2,
    row: 0.7,
    gait: 1.6,
    fear: 1.8,
    dash: 0.05,
    bank: 0.12,
  }),
  sweetlips: g({
    cruise: 0.8,
    lift: 0.6,
    range: 1.2,
    dip: 0.25,
    feed: 0.4,
    rest: [1.2, 3],
    row: 0.4,
    gait: 0.6,
    amp: 1.5,
    pHz: 1.8,
    dash: 0.5,
  }),
  unicorn: g({
    cruise: 1.3,
    flap: 1,
    gait: 2.8,
    lift: 1.0,
    range: 2.0,
    dip: 0.4,
    feed: 0.35,
    rest: [0.5, 1.3],
    pHz: 2.4,
    dash: 0.6,
  }),
  grouper: g({
    cruise: 0.8,
    lift: 0.45,
    range: 1.4,
    dip: 0.45,
    feed: 0.5,
    rest: [1.5, 3.5],
    row: 0.3,
    gait: 0.5,
    pHz: 1.2,
    turn: 2.6,
    fear: 2.0,
    dash: 0.5,
    amp: 1.5,
  }),
  wrasse: g({ cruise: 1.0, lift: 0.5, range: 1.4, dip: 0.5, feed: 0.6, rest: [0.8, 2.4], pHz: 2.0 }),
  goatfish: g({
    cruise: 1.0,
    lift: 0.16,
    range: 1.0,
    dip: 0.5,
    feed: 1,
    rest: [1.8, 3.5],
    row: 0.5,
    gait: 0.8,
    pHz: 2.6,
    ground: 1,
  }),
  idol: g({
    cruise: 1.2,
    lift: 0.5,
    range: 1.2,
    dip: 0.5,
    feed: 0.6,
    rest: [0.6, 1.8],
    pHz: 2.8,
    turn: 3.8,
    fMin: 2.2,
    fMax: 9,
  }),
};

function canopyField(buf) {
  const nx = 192,
    nz = 224,
    x0 = -24,
    z0 = -32,
    cell = 0.25;
  if (!buf || buf.byteLength !== nx * nz) return null;
  const A = new Uint8Array(buf),
    H = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      let m = 0;
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const u = i + a,
            v = j + b;
          if (u >= 0 && v >= 0 && u < nx && v < nz) m = Math.max(m, A[v * nx + u]);
        }
      H[j * nx + i] = m ? m / 12 - 20 : -99;
    }
  return (x, z) => {
    const i = Math.floor((x - x0) / cell),
      j = Math.floor((z - z0) / cell);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -99 : H[j * nx + i];
  };
}

export async function makeEnv(ctx, canopyBuf) {
  const { layout, shared } = ctx,
    P = shared?.physics || {},
    reef = shared?.reef || {};
  const T = layout.DURATION || 36,
    q = [0, 0, 0];
  const macro = layout.macroHeight || (() => -15);
  const can = canopyField(canopyBuf);
  const raw = reef.sdf
    ? (x, y, z) => {
        q[0] = x;
        q[1] = y;
        q[2] = z;
        return reef.sdf(q);
      }
    : (x, y, z) => y - macro(x, z);
  const hard = can
    ? (x, y, z) => {
        const d = raw(x, y, z),
          c = y - can(x, z);
        return c < d ? c : d;
      }
    : raw;
  const soft = [];
  const addSoft = (c, r) => {
    if (c && r > 0.1 && Number.isFinite(c[0] + c[1] + c[2])) soft.push(c[0], c[1], c[2], r);
  };
  try {
    for (const o of shared?.soft?.kit?.orgs || [])
      addSoft(o?.centerW || o?.pos, (o?.radius || 0) * (o?.scale || 1) * 0.85);
    for (const o of shared?.heroLife?.taken || []) addSoft(o?.center || o?.pos, (o?.r || 0) * 0.8);
    for (const o of shared?.lifeGrowth?.sites || [])
      if (o?.pos) {
        const r = o.radius || 0.5,
          h = o.height || r;
        addSoft([o.pos[0], o.pos[1] + h * 0.4, o.pos[2]], r + 0.1);
        if (h > r) addSoft([o.pos[0], o.pos[1] + h - r * 0.6, o.pos[2]], r * 0.8 + 0.1);
      }
  } catch (e) {}
  const grid = new Map(),
    key = (i, j) => (i + 100) * 1000 + j + 100;
  for (let i = 0; i < soft.length; i += 4) {
    const R = soft[i + 3] + 2;
    for (let a = Math.floor((soft[i] - R) / 2); a <= Math.floor((soft[i] + R) / 2); a++)
      for (let b = Math.floor((soft[i + 2] - R) / 2); b <= Math.floor((soft[i + 2] + R) / 2); b++) {
        const k = key(a, b);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(i);
      }
  }
  const sdf = (x, y, z) => {
    let d = hard(x, y, z);
    const L = grid.get(key(Math.floor(x / 2), Math.floor(z / 2)));
    if (L)
      for (const i of L) {
        const e = Math.hypot(x - soft[i], y - soft[i + 1], z - soft[i + 2]) - soft[i + 3];
        if (e < d) d = e;
      }
    return d;
  };
  const top0 = P.ground?.top || macro,
    top = can ? (x, z) => Math.max(top0(x, z), can(x, z)) : top0,
    bed = P.ground?.bed || top,
    sand = P.ground?.sand || (() => 0);
  let flow = P.flow || null;
  try {
    if (flow?.load) await flow.load();
  } catch (e) {
    flow = null;
  }
  const src = (t) => {
    try {
      if (P.bodies) return [].concat(bodies8(t) || []);
    } catch (e) {}
    const m = layout.mantaAt?.(t / T);
    return m ? [{ pos: m.position, fwd: m.forward, up: [0, 1, 0], span: 3.6 }] : [];
  };
  const BH = 20,
    K = Math.round(T * BH),
    tab = [];
  for (let k = 0; k <= K; k++)
    tab.push(
      src(Math.min(k / BH, T - 0.05)).map((b, i) => {
        const f = b.fwd || b.forward || [0, 0, 1],
          l = Math.hypot(f[0], f[2]) || 1,
          span = b.span || 3.6;
        return {
          x: b.pos[0],
          y: b.pos[1],
          z: b.pos[2],
          fx: f[0] / l,
          fz: f[2] / l,
          f: Array.from(f),
          u: Array.from(b.up || [0, 1, 0]),
          span,
          a: span * 0.5,
          h: span * (i ? 0.22 : 0.18),
          c: span * 0.32,
        };
      }),
    );
  for (let k = 0; k <= K; k++)
    tab[k].forEach((b, i) => {
      const i0 = Math.max(0, k - 2),
        i1 = Math.min(K, k + 2),
        A = tab[i0][i],
        B = tab[i1][i],
        n = (i1 - i0) / BH;
      b.vx = (B.x - A.x) / n;
      b.vy = (B.y - A.y) / n;
      b.vz = (B.z - A.z) / n;
      if (Math.hypot(b.vx, b.vy, b.vz) > 8) {
        const sp = 2;
        b.vx = b.f[0] * sp;
        b.vy = b.f[1] * sp;
        b.vz = b.f[2] * sp;
      }
    });
  const bodies = (t) => tab[clamp(Math.round(t * BH), 0, K)];
  const gap = (b, x, y, z) => {
    const dx = x - b.x,
      dy = y - b.y,
      dz = z - b.z,
      al = dx * b.fx + dz * b.fz,
      ac = dx * b.fz - dz * b.fx;
    const e = Math.hypot(ac / b.a, dy / b.h, al / b.c),
      r = Math.hypot(dx, dy, dz);
    return e < 1e-3 ? -b.h : r * (1 - 1 / e);
  };
  const grad = (x, y, z, o) => {
    const e = 0.12;
    o[0] = sdf(x + e, y, z) - sdf(x - e, y, z);
    o[1] = sdf(x, y + e, z) - sdf(x, y - e, z);
    o[2] = sdf(x, y, z + e) - sdf(x, y, z - e);
    const l = Math.hypot(o[0], o[1], o[2]);
    if (l < 1e-6) {
      o[0] = 0;
      o[1] = 1;
      o[2] = 0;
    } else {
      o[0] /= l;
      o[1] /= l;
      o[2] /= l;
    }
    return o;
  };
  const disp = flow?.surgeDisp
    ? (x, y, z, t, o) => flow.surgeDisp(x, y, z, t, o)
    : (x, y, z, t, o) => {
        o[0] = o[1] = o[2] = 0;
        return o;
      };
  const wake = flow?.wakeVel
    ? (x, y, z, t, o) => flow.wakeVel(x, y, z, t, o)
    : (x, y, z, t, o) => {
        o[0] = o[1] = o[2] = 0;
        return o;
      };
  const TL8 = timelineOf(shared?.timeline || undefined);
  let ST = { shots: TL8.shots.map((s, index) => ({ index, id: s.id, t0: s.start, t1: s.end })) };
  const mkView = (c) => {
    const p = c.position,
      d = c.target.map((v, i) => v - p[i]),
      n = Math.hypot(...d),
      f = d.map((v) => v / n);
    const h = Math.hypot(f[0], f[2]) || 1,
      r = [-f[2] / h, 0, f[0] / h],
      u = [-r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1]];
    const ty = Math.tan((c.fovY * Math.PI) / 360),
      tx = ty * (16 / 9),
      dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    return {
      position: p,
      forward: f,
      right: r,
      up: u,
      fovY: c.fovY,
      project(w) {
        const v = [w[0] - p[0], w[1] - p[1], w[2] - p[2]],
          z = dot(v, f);
        return z > 0.05 ? [dot(v, r) / z / tx, dot(v, u) / z / ty, z] : null;
      },
      unproject(x, y, z) {
        return [0, 1, 2].map((i) => p[i] + (f[i] + r[i] * x * tx + u[i] * y * ty) * z);
      },
    };
  };
  const camAt = TL8.camera;
  const shots = ST?.shots || [{ index: 0, t0: 0, t1: T }];
  const V = [];
  for (let i = 0; i <= T * 4; i++) {
    const t = Math.min(i / 4, T - 1e-3);
    V.push(ST?.viewAt ? ST.viewAt(t) : mkView(camAt(t)));
  }
  const view = (t) => V[clamp(Math.round(t * 4), 0, V.length - 1)];
  return { T, sdf, hard, top, bed, sand, bodies, gap, grad, disp, wake, flow, view, views: V, shots, src };
}

export function track(out, n, extra) {
  return {
    ...extra,
    track: out,
    sample(t, o) {
      const f = clamp(t * HZ, 0, n - 1.001),
        i = Math.floor(f),
        p = i * NC,
        a =
          Math.hypot(out[p + NC] - out[p], out[p + NC + 1] - out[p + 1], out[p + NC + 2] - out[p + 2]) > 0.5
            ? 0
            : f - i;
      for (let c = 0; c < NC; c++) o[c] = out[p + c] + (out[p + NC + c] - out[p + c]) * a;
      return o;
    },
    at(t) {
      const p = clamp(Math.round(t * HZ), 0, n - 1) * NC;
      return [out[p], out[p + 1], out[p + 2]];
    },
  };
}

export function simulate(env, spec) {
  const G = spec.gait,
    L = spec.size,
    R = rng(spec.seed * 7919 + 3);
  const bold = R(),
    dt = 1 / 60,
    pre = 1.5,
    n = Math.round(env.T * HZ) + 1,
    out = new Float32Array(n * NC);
  const clear = G.ground ? Math.max(0.1, L * 0.35) : Math.max(0.2, L * 0.5);
  const S = {
    x: spec.start[0],
    y: spec.start[1],
    z: spec.start[2],
    yaw: spec.yaw,
    pitch: 0,
    pw: 0,
    roll: 0,
    rv: 0,
    w: 0,
    u: 0.3 * L,
    vy: 0,
    ph: R() * TAU,
    amp: 0.3,
    f: G.fMin,
    pph: R() * TAU,
    peff: 0.6,
    bL: 0,
    bR: 0,
    spread: 0.6,
    lag: 0,
    lagv: 0,
    lv: 0,
    lvv: 0,
    mode: 'go',
    timer: 4,
    goal: spec.spots[0],
    kickT: 0,
    kicking: false,
    coil: 0,
    coilK: 0,
    cdir: 1,
    fear: 0,
    fearT: -9,
    feed: 0,
    dip: 0,
    lean: 0,
    face: spec.yaw,
    dash: false,
    back: 0,
    alt: 3.14,
    arc: 0,
    leg0: 1,
    beat: 0,
    on: true,
    jerk: 0,
    jerkT: 0,
    acc: 0,
  };
  const own = 0.85 + 0.3 * R();
  const logn = (med, sg) => med * Math.exp(sg * Math.sqrt(-2 * Math.log(R() + 1e-6)) * Math.cos(TAU * R()));
  const setLeg = () => {
    S.leg0 = Math.max(0.3, Math.hypot(S.goal[0] - S.x, S.goal[2] - S.z));
    S.arc = (R() < 0.5 ? -1 : 1) * (0.35 + 0.3 * R());
    S.on = true;
    S.beat = 0.35 + 0.4 * R();
  };
  const bend = [0, 0, 0],
    hist = new Float32Array(64),
    gr = [0, 0, 0],
    wv = [0, 0, 0],
    dsp = [0, 0, 0];
  const cD = G.drag / L,
    dragA = (u) => cD * u * Math.abs(u) + 0.4 * u;
  const events = (spec.events || []).slice().sort((a, b) => a.t - b.t);
  let ei = 0;
  const log = [];
  const ah = {};
  let hi = 0,
    minSdf = 9,
    carry = [0, 0, 0];
  const next = (t) => {
    let best = null,
      bs = -1e9;
    S.pace = 0;
    S.stay = 0;
    S.hold2 = undefined;
    S.staged = false;
    S.eta = undefined;
    S.via = null;
    S.hover = false;
    for (const p of S.spots || spec.spots) {
      const d = Math.hypot(p[0] - S.x, p[2] - S.z);
      if (d < L * 1.0) continue;
      const turn = Math.abs(wrapA(Math.atan2(p[0] - S.x, p[2] - S.z) - S.yaw));
      const s = R() * 1.0 + Math.min(d, 2.5) * 1.8 - (turn > 2.4 ? 0.3 : 0) - Math.abs(p[1] - S.y);
      if (s > bs) {
        bs = s;
        best = p;
      }
    }
    S.goal = best || (S.spots || spec.spots)[0];
    S.mode = 'go';
    S.timer = 6;
    S.dash = R() < G.dash;
    setLeg();
    const turn = wrapA(Math.atan2(S.goal[0] - S.x, S.goal[2] - S.z) - S.yaw);
    if (S.dash || Math.abs(turn) > 1.2) startle(S.dash ? 0.9 : 0.6, Math.sign(turn) || 1);
  };
  const startle = (k, dir, wind = 0.2 + 0.12 * k) => {
    S.mode = 'wind';
    S.timer = wind;
    S.coil = k;
    S.coilK = k;
    S.cdir = dir;
  };
  const steps = Math.round((env.T + pre) * 60);
  for (let k = 0; k <= steps; k++) {
    const t = k / 60 - pre,
      tc = Math.max(0, t);
    S.timer -= dt;
    while (ei < events.length && t >= events[ei].t) {
      const e = events[ei++];
      if (e.kind === 'dash' || e.kind === 'flee') {
        S.goal = e.to;
        S.dash = true;
        S.big = true;
        S.eta = undefined;
        S.via = null;
        S.pace = 0;
        S.stay = 0;
        S.hold2 = undefined;
        S.flee = e.kind === 'flee' ? t : -9;
        setLeg();
        S.arc *= 0.4;
        startle(
          1,
          Math.sign(wrapA(Math.atan2(e.to[0] - S.x, e.to[2] - S.z) - S.yaw)) || 1,
          e.kind === 'flee' ? 0.2 : 0.32,
        );
        S.leanT = e.lean || 0;
        log.push({ t, kind: e.kind });
      } else if (e.kind === 'go') {
        S.goal = e.to;
        S.mode = 'go';
        S.timer = 10;
        S.dash = false;
        S.big = false;
        S.pace = e.pace || 0;
        S.stay = e.stay || 0;
        S.hold2 = e.face;
        S.eta = e.eta;
        S.via = e.via;
        S.hover = e.hover;
        setLeg();
        const tn = wrapA(Math.atan2(e.to[0] - S.x, e.to[2] - S.z) - S.yaw);
        if (e.kick) {
          S.dash = true;
          S.big = true;
          S.eta = undefined;
          S.via = null;
          S.arc *= 0.5;
          startle(1, Math.sign(tn) || 1, 0.3);
          log.push({ t, kind: 'dash' });
        } else if (Math.abs(tn) > 0.8 && S.u < 0.6 * L) startle(0.7, Math.sign(tn));
      } else if (e.kind === 'home') {
        S.spots = e.spots;
        if (S.mode === 'go' && !e.spots.includes(S.goal) && t < 0) S.goal = e.spots[0];
      } else if (e.kind === 'feed') {
        S.mode = 'feed';
        S.timer = e.dur || 2.5;
        S.t0 = t;
        S.dip = -G.dip;
        S.face = e.face ?? S.yaw;
        S.lean = 0.1;
        S.goal = [S.x, e.y ?? S.y, S.z];
        S.staged = e.staged;
        if (e.staged) S.dip = -0.2;
        log.push({ t, kind: 'feed' });
      }
    }
    let threat = 0,
      nb = null,
      nearM = 99;
    const B = env.bodies(tc);
    for (const b of B) {
      const now = env.gap(b, S.x, S.y, S.z);
      const ax = b.x + b.vx * 2,
        ay = b.y + b.vy * 2,
        az = b.z + b.vz * 2;
      ah.x = ax;
      ah.y = ay;
      ah.z = az;
      ah.fx = b.fx;
      ah.fz = b.fz;
      ah.a = b.a;
      ah.h = b.h;
      ah.c = b.c;
      const fut = env.gap(ah, S.x, S.y, S.z);
      nearM = Math.min(nearM, now, fut);
      const th = sstep((spec.fear || G.fear) * (1.2 - 0.4 * bold), 0.4, Math.min(now, fut));
      if (th > threat) {
        threat = th;
        nb = b;
      }
    }
    if (
      threat > 0.4 &&
      t - S.fearT > 8 &&
      t > 0.3 &&
      !spec.calm &&
      (spec.fear ? t > spec.fearFrom : bold < 0.6 || threat > 0.8)
    ) {
      S.fearT = t;
      let best = null,
        bs = -1e9;
      for (const p of S.spots || spec.spots) {
        const s =
          env.gap(nb, p[0], p[1], p[2]) -
          Math.max(0, p[1] - S.y) * 10 -
          (p[1] - S.y) * 2 -
          0.3 * Math.hypot(p[0] - S.x, p[2] - S.z);
        if (s > bs) {
          bs = s;
          best = p;
        }
      }
      if (best) {
        const b2 = [best[0], best[1], best[2]];
        for (let n = 0; n < 10 && env.sdf(b2[0], b2[1] - 0.15, b2[2]) > 0.5 && b2[1] > S.y - 1.2; n++) b2[1] -= 0.15;
        b2[1] = Math.min(b2[1], S.y);
        best = b2;
      }
      if (best) {
        S.goal = best;
        S.dash = threat > 0.7 || bold < 0.25 || !!spec.fear;
        S.flee = t;
        S.eta = undefined;
        S.via = null;
        S.pace = 1.8;
        S.stay = 0;
        S.hide = clamp(logn(2.5, 0.5), 1, 6);
        setLeg();
        startle(S.dash ? 0.9 : 0.5, Math.sign(wrapA(Math.atan2(best[0] - S.x, best[2] - S.z) - S.yaw)) || 1, 0.12);
        log.push({ t, kind: 'react' });
      }
    }
    const hiding = t - (S.flee ?? -9) < 2 + (S.hide || 3);
    S.fear += ((hiding ? 1 : threat * 0.5) - S.fear) * (1 - Math.exp(-dt * (hiding ? 5 : 0.4)));
    let dx = S.goal[0] - S.x,
      dy = S.goal[1] - S.y,
      dz = S.goal[2] - S.z;
    const hd = Math.hypot(dx, dz);
    let want = 0,
      hold = 0,
      dip = 0,
      lean = 0,
      feed = 0,
      spread = -1,
      drive = 0,
      brake = 0,
      rowE = 0.5,
      backF = 0;
    const uBL = S.u / L;
    let yawGoal = Math.atan2(dx, dz) + (S.mode === 'go' ? S.arc * clamp(hd / S.leg0, 0, 1) : 0),
      turnK = 1;
    if (S.mode === 'wind') {
      hold = 1;
      turnK = 0.5;
      spread = 1;
      brake = 0.3;
      rowE = 1;
      if (S.timer < 0) {
        S.mode = 'go';
        S.timer = 6;
        S.kicking = true;
        S.kickT = 0.35 + 0.45 * S.coilK + (S.big ? 0.5 : 0);
        S.snap = t;
      }
    } else if (S.mode === 'go') {
      if (S.eta !== undefined) S.pace = clamp((hd / Math.max(S.eta - t, 0.4) / L) * 1.1, 0.4, 2.2);
      want = S.dash
        ? G.burst * 0.8
        : S.via
          ? S.pace
          : Math.min(S.pace || G.cruise * (1.05 + 0.25 * bold), 0.5 + (hd / L) * 0.8);
      if (!S.dash) {
        S.beat -= dt;
        if (S.beat < 0) {
          S.on = !S.on;
          S.beat = S.on ? 0.4 + 0.5 * R() : 0.15 + 0.35 * R();
        }
        want *= S.on ? 1.5 : 0.6;
      }
      if (S.dash && S.big && t - S.snap < 0.6) {
        S.kicking = true;
        S.kickT = Math.max(S.kickT, 0.1);
      }
      if (S.dash && (hd < L * 1.0 || t - S.snap > 0.6)) {
        S.dash = false;
        S.big = false;
        S.glide = t;
        S.kicking = false;
        S.kickT = 1.0;
      }
      if (S.via && (hd < L * 0.8 || t > S.eta + 0.5)) {
        S.goal = S.via.to;
        S.eta = S.via.eta;
        S.via = null;
        S.timer = 10;
      } else if ((hd < L * 0.5 + Math.max(0, S.u) * 0.35 && t - (S.glide ?? -9) > 0.9) || S.timer < 0) {
        S.staged = false;
        S.mode = R() < G.feed * (spec.high ? 0.3 : 1) ? 'feed' : 'hover';
        S.timer = clamp(logn(0.3 * (G.rest[0] + G.rest[1]), 0.4), 0.3, 2.5) + (hiding ? 2 : 0);
        S.t0 = t;
        S.dip = S.mode === 'feed' ? -G.dip * (0.7 + 0.3 * R()) : (R() - 0.5) * 0.2;
        S.lean = (R() - 0.5) * 0.16;
        S.face = S.yaw + (R() - 0.5) * 0.8;
        if (spec.face !== undefined) {
          let a = spec.face;
          if (Math.cos(a - S.yaw) < 0) a += Math.PI;
          S.face = a + (R() - 0.5) * 0.9;
        }
        if (hiding) {
          S.mode = 'hover';
          S.dip = 0;
        }
        if (S.stay) {
          S.timer = S.stay;
          if (S.hold2 !== undefined) S.face = S.hold2;
        }
        if (S.hover) {
          S.mode = 'hover';
          S.dip = 0;
        }
        S.pace = 0;
        S.stay = 0;
        S.hold2 = undefined;
        S.eta = undefined;
        S.via = null;
        S.hover = false;
      }
    } else if (S.mode === 'feed' || S.mode === 'hover') {
      hold = 1;
      yawGoal = S.face;
      turnK = 0.5;
      const e = sstep(0, 0.5, t - S.t0) * sstep(0, 0.5, S.timer);
      lean = S.lean * e;
      spread = 0.95;
      rowE = 0.9;
      brake = clamp(uBL * 2, 0, 1);
      if (S.mode === 'feed') {
        const jab = Math.max(0, Math.sin((t - S.t0) * (G.ground ? 9 : 7)));
        dip = S.dip * e - 0.08 * jab * e;
        feed = e;
        backF = e * (Math.sin((t - S.t0) * 5) * 0.35);
        if (!S.staged) dy -= e * Math.min(0.25, G.lift * 0.5);
        if (S.timer < 0.5) {
          backF = -0.6;
          brake = 0;
        }
      } else {
        dip = S.dip * e + 0.04 * Math.sin(t * 1.3 + bold * 9);
        S.jerkT -= dt;
        if (S.jerkT < 0) {
          S.jerkT = 0.5 + R();
          S.jerk = (R() - 0.5) * 0.4;
        }
        yawGoal += S.jerk * e;
      }
      if (S.timer < 0) next(t);
    }
    if (S.fear > 0.05 && !G.ground) dy -= S.fear * Math.min(0.6, 0.3 + G.lift * 0.5);
    if (spec.rest) {
      const [r0, r1, drop] = spec.rest;
      const w = Math.max(sstep(r0 - 0.5, r0 - 3.5, t), sstep(r1, r1 + 2.5, t));
      if (w > 0) dy = mix(dy, Math.min(dy, Math.max(env.top(S.x, S.z) + 0.8, S.goal[1] - drop) - S.y), w);
    }
    const d0 = env.sdf(S.x, S.y, S.z);
    if (t >= 0) minSdf = Math.min(minSdf, d0);
    let lift = 0;
    if (d0 < clear * 1.3) {
      env.grad(S.x, S.y, S.z, gr);
      lift = (clear * 1.3 - d0) / clear;
    }
    if (k % 6 === 0) {
      S.avoid = 0;
      S.climb = 0;
      if (!hold) {
        const reach = L + Math.max(S.u, 0.5 * L) * 0.8;
        const free = (a, up) =>
          Math.min(
            env.sdf(S.x + Math.sin(a) * reach * 0.5, S.y + up * reach * 0.5, S.z + Math.cos(a) * reach * 0.5),
            env.sdf(S.x + Math.sin(a) * reach, S.y + up * reach, S.z + Math.cos(a) * reach),
          );
        if (free(yawGoal, 0) < clear) {
          if (free(yawGoal, 0.6) > clear * 1.2) S.climb = 0.5;
          else {
            let best = -1e9;
            for (const o of [0.6, -0.6, 1.2, -1.2]) {
              const s = Math.min(free(yawGoal + o, 0.2), clear * 2) - Math.abs(o) * 0.1;
              if (s > best) {
                best = s;
                S.avoid = o;
              }
            }
            S.climb = 0.2;
          }
        }
      }
    }
    if (!hold) yawGoal += S.avoid || 0;
    const err = wrapA(yawGoal - S.yaw),
      snap = t - (S.snap ?? -9) < 0.5;
    const turning = !hold && Math.abs(err) > 0.3;
    if (turning) want = Math.max(want, 0.9);
    const arcMax = Math.max(uBL, 0) / (snap ? 0.45 : 0.7);
    const wMax = Math.min(arcMax, (snap ? 7.5 : G.turn * clamp(1.8 / (Math.max(uBL, 0) + 0.8), 0.6, 1.4)) * turnK);
    const acc = snap ? err * 110 - S.w * 10 : (clamp(err * 3.2, -wMax, wMax) - S.w) * 10;
    S.w = clamp(S.w + acc * dt, -wMax, wMax);
    S.yaw += S.w * dt;
    if (S.mode !== 'wind') S.coil = Math.max(0, S.coil - dt * 2.2);
    let thrust = 0,
      fT = G.fMin * 0.7,
      aT = hold ? 0.1 + 0.06 * Math.sin(t * 1.9 + bold * 7) : 0.08;
    const tailG = sstep(G.gait - 0.4, G.gait + 0.8, Math.max(want, uBL * 0.8));
    if (!hold) {
      S.kickT -= dt;
      const rowing = tailG < 0.5;
      const fk = clamp((want + 0.8) / 0.7, G.fMin, G.fMax),
        burst = Math.min(1.2, (2 + R()) / fk),
        duty = 0.3 + 0.6 * sstep(0.5, 3, want);
      if (
        !S.kicking &&
        S.kickT < 0 &&
        (rowing ? want - uBL > 1.4 || Math.abs(err) > 1.6 : want - uBL > -0.1 || Math.abs(err) > 1.0)
      ) {
        S.kicking = true;
        S.kickT = rowing ? 0.3 : burst;
      }
      if (S.kicking && S.kickT < 0) {
        S.kicking = false;
        S.kickT = rowing ? 1 + R() : clamp(burst * (1 / duty - 1), 0.25, 2);
      }
      if (S.kicking) drive = 1;
      rowE = drive ? 0.1 : mix(0.6, 1.1, clamp(want, 0, 1)) * (1 - tailG) * (S.on ? 1 : 0.35) * Math.max(G.row, 0.5);
      if (!rowing && !drive) aT = 0.12;
      if (uBL > want + 0.6 && t - (S.glide ?? -9) > 0.9) brake = clamp(uBL - want - 0.4, 0, 1);
      if (drive) {
        fT = fk;
        aT = 1.0 + 0.3 * clamp(want + 0.8 - uBL, 0, 1) + 0.15 * Math.max(0, S.pitch);
      }
    }
    S.f += (fT - S.f) * (1 - Math.exp(-dt * 15));
    S.amp += (aT - S.amp) * (1 - Math.exp(-dt * (aT > S.amp ? 22 : 6)));
    S.ph += TAU * S.f * dt;
    const pulse = 0.3 + 1.4 * (0.5 + 0.5 * Math.cos(2 * (S.ph - 5.5)));
    if (drive)
      thrust =
        (dragA((want + 0.8) * L) + (snap ? 6 + 8 * (S.coilK || 0) : 4) * L * clamp(want + 0.8 - uBL, 0, 1)) * pulse;
    S.peff += (rowE - S.peff) * (1 - Math.exp(-dt * 8));
    S.pph += TAU * G.pHz * (0.8 + 1.0 * clamp(uBL / 3, 0, 1) + 0.2 * S.peff) * dt;
    S.alt += ((uBL < 0.5 ? 3.14 : 0) - S.alt) * (1 - Math.exp(-dt * 4));
    if (!hold && !drive) {
      const st = G.flap ? 0.6 + 0.8 * Math.abs(Math.sin(S.pph)) : 0.4 + 1.8 * Math.max(0, Math.sin(S.pph));
      const push = S.on || tailG > 0.5 ? clamp(1.3 + (want - uBL) * 3, 0, 3.5) : 0.2;
      thrust = dragA(want * L) * push * st * (tailG > 0.5 ? 0.5 : 1);
    }
    const inside = clamp(Math.abs(S.w) / G.turn, 0, 1) * 0.8;
    S.bL += (clamp(brake + (S.w > 0 ? inside : 0), 0, 1) - S.bL) * (1 - Math.exp(-dt * 10));
    S.bR += (clamp(brake + (S.w < 0 ? inside : 0), 0, 1) - S.bR) * (1 - Math.exp(-dt * 10));
    const br = snap ? 0 : 0.5 * (S.bL + S.bR) * (brake > 0 ? 1.3 : 0.4);
    if (turning && uBL < 0.9) thrust = Math.max(thrust, dragA(0.9 * L) + 4 * L * (0.9 - uBL));
    const du = thrust + backF * L * 2 - dragA(S.u) - (turning ? 0 : br * 3 * S.u) - (hold ? 1.5 * S.u : 0);
    S.u += du * dt;
    S.acc += (du / L - S.acc) * (1 - Math.exp(-dt * 5));
    let vyT = clamp(dy * 1.5, -0.6 - 0.6 * S.fear, 0.6) + (hold ? 0 : (S.climb || 0) * 0.6);
    if (nearM < 5 && vyT > 0 && d0 > clear) vyT *= sstep(3, 5, nearM);
    S.vy += (vyT - S.vy) * (1 - Math.exp(-dt * 3));
    const tilt = clamp(-S.acc * 0.06, -0.08, 0.11) + 0.1 * brake;
    const pT = hold
      ? dip + tilt * 0.5
      : clamp(Math.atan2(S.vy, Math.max(S.u, 0.5)) * 0.6, S.dash || S.fear > 0.3 ? -0.5 : -0.3, 0.3) + tilt;
    S.pw += ((pT - S.pitch) * 16 - S.pw * 7) * dt;
    S.pitch += clamp(S.pw, -2, 2) * dt;
    S.x += Math.sin(S.yaw) * S.u * dt;
    S.z += Math.cos(S.yaw) * S.u * dt;
    S.y += S.vy * dt;
    if (lift > 0) {
      const p = Math.min(lift, 1.5) * 0.8 * dt;
      S.x += gr[0] * p;
      S.y += gr[1] * p;
      S.z += gr[2] * p;
    }
    if (k % 8 === 0) env.wake(S.x, S.y, S.z, tc, wv);
    for (let c = 0; c < 3; c++) carry[c] += (wv[c] * 0.5 - carry[c] * 0.5) * dt;
    const rollT =
      clamp(S.w * Math.max(uBL, 0.6) * G.bank * 0.5, -G.bank, G.bank) + lean + (snap ? S.leanT || S.cdir * 0.3 : 0);
    if (!snap && S.mode !== 'wind') S.leanT = 0;
    S.rv += ((rollT - S.roll) * 40 - S.rv * 10) * dt;
    S.roll += S.rv * dt;
    const spT =
      spread >= 0 ? spread : clamp(0.25 + 1.0 * br + (1.2 * Math.abs(S.w)) / G.turn - 0.3 * sstep(1.0, 2.5, uBL), 0, 1);
    S.spread += (spT - S.spread) * (1 - Math.exp(-dt * (spT > S.spread ? 14 : 7)));
    S.feed += (feed - S.feed) * (1 - Math.exp(-dt * 5));
    S.lagv += (-S.lag * 200 - S.lagv * 6 + clamp(acc, -150, 150) * 2.5 - S.w * 30) * dt;
    S.lag = clamp(S.lag + S.lagv * dt, -1.8, 1.8);
    S.lvv += (-S.lv * 50 - S.lvv * 7 - S.pw * 12) * dt;
    S.lv = clamp(S.lv + S.lvv * dt, -1, 1);
    const curv = (S.w / Math.max(S.u, 0.9 * L)) * L * (hold ? 0.5 : 1);
    const since = t - (S.snap ?? -9);
    const coil =
      S.mode === 'wind'
        ? S.cdir * 3.6 * S.coilK
        : since < 0.14
          ? S.cdir * 3.6 * S.coilK
          : since < 0.45
            ? -S.cdir * 2.0 * S.coilK * Math.sin(((since - 0.14) / 0.31) * Math.PI)
            : 0;
    hist[hi] = clamp(
      clamp(curv * 1.8 + (hold ? 0 : 0.7) * err, hold ? -0.8 : -2.2, hold ? 0.8 : 2.2) + coil,
      -3.6,
      3.6,
    );
    const lagN = S.coil > 0.2 ? 4 : clamp(Math.round((0.8 / clamp(uBL, 2, 4)) * 60), 4, 24);
    const h = [hist[hi], hist[(hi - (lagN >> 1) + 64) & 63], hist[(hi - lagN + 64) & 63]];
    hi = (hi + 1) & 63;
    const kb = 1 - Math.exp(-dt * (S.coil > 0.2 ? 25 : 12));
    for (let c = 0; c < 3; c++) bend[c] += (h[c] - bend[c]) * kb;
    if (t >= -1e-6 && k % 2 === 0) {
      const o = Math.round(t * HZ) * NC;
      env.disp(S.x, S.y, S.z, tc, dsp);
      const sw = (G.ground ? 0.15 : spec.high ? 0.6 : 0.4) * (1 - 0.7 * S.feed);
      out[o] = S.x + dsp[0] * sw + carry[0];
      out[o + 1] = S.y + dsp[1] * sw + carry[1] + 0.01 * L * S.peff * Math.sin(S.pph);
      out[o + 2] = S.z + dsp[2] * sw + carry[2];
      out[o + 3] = S.yaw;
      out[o + 4] = S.pitch;
      out[o + 5] = S.roll;
      out[o + 6] = S.ph;
      out[o + 7] = S.amp * G.amp * own;
      out[o + 8] = S.pph;
      out[o + 9] = S.peff;
      out[o + 10] = S.bL;
      out[o + 11] = S.bR;
      out[o + 12] = S.spread;
      out[o + 13] = bend[0];
      out[o + 14] = bend[1];
      out[o + 15] = bend[2];
      out[o + 16] = S.lag;
      out[o + 17] = S.lv;
      out[o + 18] = clamp(-S.rv * 0.25, -0.4, 0.4);
      out[o + 19] = S.cdir * S.coil * 0.5;
      out[o + 20] = S.feed;
      out[o + 21] = S.alt;
      S.sq = (S.sq || 0) + (clamp(S.acc * 0.03, -1, 1) - (S.sq || 0)) * 0.25;
      out[o + 22] = S.sq;
    }
  }
  return track(out, n, {
    sp: spec.sp,
    size: L,
    seed: R(),
    variant: R(),
    build: 0.96 + 0.08 * R(),
    alt: 2.6,
    wave: 0.85 + 0.3 * R(),
    log,
    minSdf,
    name: spec.name,
    shot: spec.shot,
    role: spec.role,
  });
}
