const STAGE = { dist: null, height: null, truck: 0, dolly: 0, lift: 0, foxSize: 0, crop: 0, wCap: 0, mark: null };

export const EDIT = {
  shots: 4,
  lead: 3.82,
  stalkIn: -1.04,
  shedLead: 0.56,
  shedCue: true,
  huntIn: 0,
  exitIn: 0.6,
  tail: 3.66,
  minStalk: 2.6,
  maxStalk: 4.2,
  minOpen: 2.4,
  three: { open: 4.2, huntIn: -1.3 },
  establish: {
    w: 14,
    wGrow: 14.5,
    size: 0,
    least: 0.055,
    authored: true,
    d: 13,
    eye: 1.4,
    low: 1.3,
    drop: 1.0,
    eyeMin: 1.0,
    closer: 0.2,
    closerMax: 0.4,
    dMin: 8,
    fovMax: 70,
    floor: 0.17,
    floorMin: 0.15,
    sky: 0.06,
    skyMin: 0.045,
    fStop: 11,
    drift: 0.25,
    cross: 0.2,
    pace: 0.05,
    behind: 0.03,
    match: 0.06,
    turn: 0,
    ...STAGE,
  },
  stalk: { w: 5.6, d: 15, eye: null, floor: 0.26, fStop: 2.8, follow: 0.8, room: 0.04 },
  hunt: {
    w: 2.3,
    wMin: 2.3,
    wMax: 2.9,
    wLeap: 2.5,
    d: 14,
    eye: null,
    floor: 0.13,
    floorLow: 0.04,
    floorLand: 0.065,
    fStop: 5.6,
    from: 0.38,
    rest: 0.53,
    openMax: 0.12,
    head: 0.15,
    pace: 0.34,
    lead: 0.45,
    settle: 0.7,
    leapTop: 0,
    az: [0, 20],
    steady: true,
    wHold: 2.5,
    floorHold: 0.1,
    headHold: 0.1,
    tiltMax: 0.03,
    fromHold: 0.36,
    restHold: 0.58,
    paceHold: 0.28,
    leadHold: 0.35,
    settleHold: 0.5,
  },
  exit: {
    w: 10,
    wGrow: 10.5,
    least: 0.065,
    authored: true,
    d: 11,
    eye: 0.9,
    low: 0.9,
    drop: 0.6,
    eyeMin: 0.75,
    closer: 0.22,
    closerMax: 0.4,
    dMin: 7,
    fovMax: 70,
    floor: 0.2,
    floorMin: 0.17,
    sky: 0.07,
    skyMin: 0.04,
    keep: 0.2,
    turn: 0,
    back: 1.4,
    rise: 0.25,
    fStop: 11,
    late: 0.45,
    share: 0.3,
    pace: 0.1,
    ahead: 0.04,
    split: null,
    wSplit: 10,
    orbit: 9,
    aside: 0.3,
    swing: 0.2,
    ...STAGE,
  },
  sway: 0.0025,
};

const ASP = 16 / 9,
  HZ = 30,
  D2R = Math.PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const fin = Number.isFinite;
const num = (...v) => v.find(fin);
const snap = (t) => Math.round(t * 60) / 60;
const mj = (u) => ((u = clamp(u, 0, 1)), u * u * u * (u * (u * 6 - 15) + 10));
const E = (a, b, t) => mj((t - a) / Math.max(1e-3, b - a));

const glide = (u) => {
  u = clamp(u, 0, 1);
  const k = u + 0.17 * u * (1 - u);
  return 0.6 * (k * k * (3 - 2 * k)) + 0.4 * mj(k);
};
const arr = (n, f) => Float64Array.from({ length: n }, (_, i) => f(i));
function smooth(a, sig) {
  const n = a.length,
    out = new Float64Array(n);
  if (sig < 0.3 || n < 3) {
    out.set(a);
    return out;
  }
  const R = Math.ceil(sig * 2.5),
    w = [];
  let ws = 0;
  for (let k = -R; k <= R; k++) ws += w[k + R] = Math.exp(-0.5 * (k / sig) ** 2);
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let k = -R; k <= R; k++) v += a[clamp(i + k, 0, n - 1)] * w[k + R];
    out[i] = v / ws;
  }
  return out;
}
const hash = (s) => {
  const x = Math.sin(s * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const wander = (t, s, f = 0.3) =>
  0.55 * Math.sin(6.283 * f * t + 6.28 * hash(s)) +
  0.3 * Math.sin(6.283 * f * 1.73 * t + 6.28 * hash(s + 1)) +
  0.15 * Math.sin(6.283 * f * 2.91 * t + 6.28 * hash(s + 2));
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

const RAD = (n) =>
  /^(pelvis|spine|chest)/.test(n)
    ? 0.12
    : /^neck/.test(n)
      ? 0.08
      : n === 'head'
        ? 0.065
        : n === 'jaw'
          ? 0.03
          : /^ear/.test(n)
            ? 0.012
            : /^tail/.test(n)
              ? 0.075
              : /scap|hum|fem/.test(n)
                ? 0.06
                : /toe/.test(n)
                  ? 0.015
                  : 0.025;

export function bodyOf(bones, matrices) {
  const P = [];
  bones.forEach((b, i) => {
    if (/^eye/.test(b.name)) return;
    const r = RAD(b.name),
      a = b.head,
      c = b.tail;
    const dy = /^(pelvis|spine|chest)/.test(b.name) ? -0.02 : 0;
    P.push([i, a[0], a[1] + dy, a[2], r]);
    if (/^(tail8|head|ear.2|.*toe)$/.test(b.name)) P.push([i, c[0], c[1], c[2], b.name === 'head' ? 0.02 : r * 0.8]);
  });
  return (t) => {
    const m = matrices(t),
      out = new Float32Array(P.length * 4);
    P.forEach(([i, x, y, z, r], k) => {
      const o = 16 * i;
      out[k * 4] = m[o] * x + m[o + 4] * y + m[o + 8] * z + m[o + 12];
      out[k * 4 + 1] = m[o + 1] * x + m[o + 5] * y + m[o + 9] * z + m[o + 13];
      out[k * 4 + 2] = m[o + 2] * x + m[o + 6] * y + m[o + 10] * z + m[o + 14];
      out[k * 4 + 3] = r;
    });
    return out;
  };
}
function boxBody(S) {
  return (t) => {
    const s = S(t),
      c = s.c,
      f = s.f,
      out = [];
    for (const [a, y, r] of [
      [-0.55, -0.08, 0.07],
      [-0.3, -0.03, 0.08],
      [-0.15, 0, 0.1],
      [0, 0, 0.1],
      [0.15, 0, 0.1],
      [0.15, -0.28, 0.02],
      [-0.17, -0.28, 0.02],
    ])
      out.push(c[0] + f[0] * a, c[1] + y, c[2] + f[1] * a, r);
    out.push(
      s.h[0],
      s.h[1],
      s.h[2],
      0.08,
      s.h[0],
      s.h[1] + 0.1,
      s.h[2],
      0.02,
      s.h[0] + f[0] * 0.1,
      s.h[1] - 0.04,
      s.h[2] + f[1] * 0.1,
      0.02,
    );
    return Float32Array.from(out);
  };
}

const CANON = {
  stalk: /^(stalk|walk|approach|prowl|creep|trot)/,
  listen: /^(listen|freeze|pause|alert|locate)/,
  crouch: /^(crouch|gather|windup|coil|anticip|prepare|load)/,
  pounce: /^(pounce|flight|jump|leap|dive|launch|strike)/,
  impact: /^(impact|land|plunge|crash|buried)/,
  emerge: /^(emerge|reveal|rise|recover|surface|catch|burst)/,
  shake: /^shak/,
  exit: /^(exit|leave|depart|end|outro|retreat)/,
};
const beat = (L, k) => L.find((b) => b.id === k) || L.find((b) => CANON[k].test(String(b.id).toLowerCase()));

export function readTake(src) {
  const dur = src.duration || 20,
    n = Math.ceil(dur * HZ) + 1,
    S = [];
  for (let i = 0; i < n; i++) {
    const e = src.at(i / HZ),
      c = [...(e.com || e.root)],
      h = e.head ? [...e.head] : [c[0] + 0.3, c[1] + 0.08, c[2]];
    let f = e.fwd ? [e.fwd[0], e.fwd[2]] : [h[0] - c[0], h[2] - c[2]];
    const l = Math.hypot(f[0], f[1]) || 1;
    S.push({ c, h, f: [f[0] / l, f[1] / l], g: src.ground(c[0], c[2]), shake: e.shake || 0 });
  }
  const I = (t) => clamp(Math.round(t * HZ), 0, n - 1),
    at = (t) => S[I(t)];
  const sp = smooth(
    arr(n, (i) => {
      const a = S[Math.max(0, i - 4)].c,
        b = S[Math.min(n - 1, i + 4)].c;
      return (Math.hypot(b[0] - a[0], b[2] - a[2]) * HZ) / 8;
    }),
    4,
  );
  const speed = (t) => sp[I(t)];
  const C = src.moments || {},
    L = src.beats || [],
    LP = src.leap || {};
  const M = {};
  M.impact = num(LP.impact, C.impact, C.land, beat(L, 'impact')?.t0, 10.75);
  const lo = num(C.liftOff, C.liftoff, LP.launch, C.launch, beat(L, 'pounce')?.t0);
  M.launch = lo < M.impact - 0.15 && lo > M.impact - 2 ? lo : M.impact - 0.55;
  const pu = num(C.push, LP.push, beat(L, 'pounce')?.t0);
  M.push = pu <= M.launch && pu > M.launch - 0.8 ? pu : M.launch - 0.17;
  let best = -1e9;
  M.apex = mix(M.launch, M.impact, 0.5);
  for (let t = M.launch; t <= M.impact; t += 1 / HZ) {
    const s = at(t),
      y = s.c[1] - s.g;
    if (y > best) {
      best = y;
      M.apex = t;
    }
  }
  M.height = best;
  M.stop = clamp(
    num(C.stop, LP.stop, C.stalkEnd, beat(L, 'listen')?.t0, beat(L, 'stalk')?.t1, M.push - 3),
    1,
    M.push - 0.8,
  );
  M.gather = clamp(num(C.gather, C.crouch, LP.gather, beat(L, 'crouch')?.t0, M.push - 0.6), M.stop, M.push - 0.1);
  M.clear = clamp(
    num(C.headClear, C.emerge, LP.clear, beat(L, 'emerge')?.t0, M.impact + 1.1),
    M.impact + 0.3,
    M.impact + 4,
  );
  const ex = [...L].reverse().find((b) => CANON.exit.test(String(b.id).toLowerCase()));
  M.leave = clamp(num(C.firstStepAway, C.leave, LP.leave, ex?.t0, M.clear + 2), M.clear + 0.5, dur - 1);
  const sb = beat(L, 'shake');
  let s0 = num(C.shakeStart, C.shake?.[0], LP.shake?.[0], sb?.t0),
    s1 = num(C.shakeStop, C.shakeEnd, C.shake?.[1], LP.shake?.[1], sb?.t1);
  if (!(s0 > M.impact && s1 > s0)) {
    s0 = s1 = mix(M.clear, M.leave, 0.5);
  }
  M.shake0 = s0;
  M.shake1 = Math.min(s1, M.leave);
  let valid = clamp(src.valid || 0, 0, M.stop - 1),
    vmax = 0;
  for (let t = valid; t < M.stop; t += 0.1) vmax = Math.max(vmax, speed(t));
  let go = valid;
  while (go < M.stop - 1 && speed(go + 0.15) < 0.4 * vmax) go += 0.05;
  M.valid = go > 0 ? go + 0.08 : 0;
  let meas = null;
  if (vmax > 0.5) {
    let tp = valid;
    for (let t = valid; t < M.stop; t += 0.05) if (speed(t) > 0.8 * vmax) tp = t;
    for (let t = tp; t < M.stop; t += 0.05)
      if (speed(t) < 0.45 * vmax) {
        meas = t + 0.1;
        break;
      }
  }
  const ck = num(C.check, LP.check);
  M.check = ck > valid && ck < M.stop - 0.3 ? ck : (meas ?? M.stop - 2.6);
  if (meas !== null && vmax > 1.2 && Math.abs(meas - M.check) > 1) M.check = meas;
  M.vmax = vmax;
  M.pass = null;
  const lerp = (t) => {
    const f = clamp(t * HZ, 0, n - 1.001),
      i = f | 0,
      u = f - i;
    return [mix(S[i].c[0], S[i + 1].c[0], u), mix(S[i].c[2], S[i + 1].c[2], u)];
  };
  for (let t = M.check + 0.5; t > Math.max(valid, M.check - 2); t -= 0.01) {
    const p = lerp(t - 0.15),
      q = lerp(t + 0.15),
      c = lerp(t),
      dx = q[0] - p[0],
      dz = q[1] - p[1],
      l = Math.hypot(dx, dz);
    if (l / 0.3 < 0.9) continue;
    let clear = 9;
    for (let k = 0.5; k <= 1.6; k += 0.2) {
      const e = lerp(t + k);
      clear = Math.min(clear, ((e[0] - c[0]) * dx + (e[1] - c[1]) * dz) / l);
    }
    if (clear > 0.52) {
      M.pass = t;
      break;
    }
  }
  const cache = new Map(),
    body = src.body || boxBody(at);
  const cloud = (t) => {
    const k = I(t);
    let p = cache.get(k);
    if (!p) {
      p = body(k / HZ);
      cache.set(k, p);
    }
    return p;
  };
  return { M, at, speed, cloud, dur, ground: src.ground, beats: L, hole: src.hole };
}

export function editOf(M, dur = 20, o = EDIT) {
  let c2 = M.stop + o.huntIn;
  if (M.gather - c2 > 3.4) c2 = M.gather - 2.6;
  c2 = Math.min(c2, M.push - 1.4);
  const c3 = Math.max(M.leave + o.exitIn, M.shake1 + 0.2);
  const end = Math.min(dur, Math.max(M.leave + o.tail, c3 + 2.5));
  if (o.shots === 3) {
    const c = Math.max(M.check + 0.6, M.stop + o.three.huntIn);
    const a = Math.max(M.valid, Math.min(c - o.three.open, M.check - 2.4));
    return { cuts: [a, c, c3, end].map(snap), roles: ['establish', 'hunt', 'exit'] };
  }
  let c1 = M.check + o.stalkIn;
  if (fin(M.pass) && o.shedLead > 0) c1 = Math.min(c1, Math.max(M.pass - o.shedLead, c1 - 0.6));
  c1 = clamp(c1, c2 - o.maxStalk, c2 - o.minStalk);
  let a = Math.max(M.valid, Math.min(M.check - o.lead, c1 - 3.2));
  if (c1 - a < o.minOpen) c1 = Math.min(a + o.minOpen, c2 - 1.8);
  return { cuts: [a, c1, c2, c3, end].map(snap), roles: ['establish', 'stalk', 'hunt', 'exit'] };
}

const yawOf = (dx, dz) => Math.atan2(dx, -dz);
const dirOf = (y) => [Math.sin(y), -Math.cos(y)];

function readLayout(L) {
  const out = {},
    S = Array.isArray(L?.shots) ? L.shots : [];
  for (const q of S) {
    if (!q) continue;
    const id = String(q.id || '').toLowerCase(),
      b = []
        .concat(q.beats || [])
        .join(' ')
        .toLowerCase();
    const role =
      q.role && EDIT[q.role]
        ? q.role
        : /estab|open|wide|vista/.test(id) || /^estab/.test(b)
          ? 'establish'
          : /hunt|pounce|leap/.test(id) || /pounce|impact/.test(b)
            ? 'hunt'
            : /exit|leave|depart|clos/.test(id) || /exit|leave/.test(b)
              ? 'exit'
              : /stalk|approach|trot|walk/.test(id) || /stalk/.test(b)
                ? 'stalk'
                : null;
    if (!role || out[role]) continue;
    const k0 = q.keys?.[0] || q,
      p = k0.position || q.position,
      g = k0.target || q.target;
    if (!p || !g || !fin(p[0]) || !fin(g[0])) continue;
    const d = Math.hypot(g[0] - p[0], g[2] - p[2]);
    if (!(d > 1)) continue;
    let fov = k0.fovY ?? q.fovY;
    fov = fov < 1.75 ? fov / D2R : fov;
    if (!(fov > 0) && q.focalMm > 0) fov = (2 * Math.atan(10.125 / q.focalMm)) / D2R;
    const gy = L.height ? L.height(g[0], g[2]) : 0;
    out[role] = {
      id: q.id,
      q,
      pos: [p[0], p[1], p[2]],
      tgt: [g[0], g[1], g[2]],
      yaw: yawOf(g[0] - p[0], g[2] - p[2]),
      d,
      eye: p[1] - gy,
      pitch: Math.atan2(g[1] - p[1], d),
      w: fov > 0 ? 2 * Math.tan((fov * D2R) / 2) * d * ASP : null,
      fStop: q.fStop,
    };
  }
  return out;
}
const pt3 = (v, H) => {
  if (!v) return null;
  if (Array.isArray(v) || ArrayBuffer.isView(v))
    return v.length >= 3 ? [v[0], v[1], v[2]] : v.length === 2 ? [v[0], H(v[0], v[1]), v[1]] : null;
  if (typeof v === 'object' && fin(v.x) && fin(v.z)) return [v.x, fin(v.y) ? v.y : H(v.x, v.z), v.z];
  return null;
};

const MASSIFS = new WeakMap();
function findMassif(L, H, Q = {}) {
  if (L && typeof L === 'object' && MASSIFS.has(L)) return MASSIFS.get(L);
  const r = scanMassif(L, H, Q);
  if (L && typeof L === 'object') MASSIFS.set(L, r);
  return r;
}
function scanMassif(L, H, Q) {
  const isPeak = (h) => h && /massif|peak|summit|mountain|volcano|cone|range/i.test(h.kind || '');
  const list = (v) =>
    (Array.isArray(v) ? v : v && typeof v === 'object' ? [v, ...[].concat(v.peaks || v.summits || [])] : []).filter(
      (q) => q && fin(q.x) && fin(q.z),
    );
  let named = [L.massif, L.peak, L.summit, L.range, L.peaks, L.summits, L.mountains, L.meta?.massif].flatMap(list);
  if (!named.length) named = (Array.isArray(L.heroes) ? L.heroes : []).filter((h) => isPeak(h) && fin(h.x) && fin(h.z));
  const el = (p) => p[1] / (Math.hypot(p[0], p[2]) || 1);
  const view = Q.establish || Q.exit;
  let top = null,
    R = 1500;
  for (const m of named.slice(0, 12)) {
    const r = clamp(m.r || (m.size || m.h || 800) * 1.5, 300, 4000);
    let t = [m.x, H(m.x, m.z), m.z];
    for (let i = -6; i <= 6; i++)
      for (let j = -6; j <= 6; j++) {
        const x = m.x + (i * r) / 12,
          z = m.z + (j * r) / 12,
          y = H(x, z);
        if (y > t[1]) t = [x, y, z];
      }
    if (!top || el(t) > el(top)) {
      top = t;
      R = r;
    }
  }
  const sky = [];
  const axis = top ? yawOf(top[0], top[2]) : view ? view.yaw : null;
  if (axis == null) return null;
  const N = 20,
    span = 40 * D2R,
    reach = 9000;
  for (let i = -N; i <= N; i++) {
    const y = axis + (i / N) * span,
      [fx, fz] = dirOf(y);
    let best = null,
      be = -1;
    for (let d = 1200; d < reach; d *= 1.16) {
      const x = fx * d,
        z = fz * d,
        h = H(x, z),
        e = h / d;
      if (e > be) {
        be = e;
        best = [x, h, z];
      }
    }
    sky.push({ yaw: y, e: be, p: best });
  }
  if (!top) {
    for (const q of sky) if (Math.abs(q.yaw - axis) < 30 * D2R && q.e > 0.08 && (!top || q.e > el(top))) top = q.p;
    if (!top) return null;
  } else {
    let hi = null;
    for (const q of sky) if (Math.abs(q.yaw - axis) < 24 * D2R && (!hi || q.e > hi.e)) hi = q;
    if (hi && hi.e > el(top) * 1.06) top = hi.p;
  }
  let st = Math.max(R / 64, Math.hypot(top[0], top[2]) * 0.012);
  for (let it = 0; it < 3; it++, st /= 4) {
    const [cx, , cz] = top;
    for (let i = -4; i <= 4; i++)
      for (let j = -4; j <= 4; j++) {
        const x = cx + i * st,
          z = cz + j * st,
          y = H(x, z);
        if (y > top[1]) top = [x, y, z];
      }
  }
  const D = Math.hypot(top[0], top[2]) || 1,
    ux = top[0] / D,
    uz = top[2] / D,
    e0 = top[1] / D,
    y0 = yawOf(top[0], top[2]);
  let ws = 0,
    wc = 0;
  for (const q of sky) {
    const o = wrap(q.yaw - y0);
    if (Math.abs(o) > 0.3) continue;
    const w = Math.max(0, q.e / e0 - 0.75);
    ws += w;
    wc += w * o;
  }
  const off = ws > 0 ? clamp((0.7 * wc) / ws, -0.06, 0.06) * D : 0;
  return {
    top,
    R,
    body: [top[0] - uz * off, top[1], top[2] + ux * off],
    sky: sky.map((q) => q.p).filter(Boolean),
    elev: Math.atan(e0),
  };
}

function findVista(L, H, from) {
  let v =
    L.vista ??
    L.meta?.vista ??
    L.vistas ??
    (Array.isArray(L.shots) ? L.shots.find((q) => q?.vista && /hunt/.test(q.id || ''))?.vista : null) ??
    (L.heroes || []).find((h) => /vista/i.test(h.kind || ''));
  if (!v) return null;
  if (Array.isArray(v) && v[0] && typeof v[0] === 'object') v = v.find((q) => /hunt/.test(q.shot || '')) || v[0];
  else if (v.hunt && typeof v.hunt === 'object') v = v.hunt;
  if (v.shot && !/hunt|pounce|leap/.test(String(v.shot))) return null;
  const r = {
    fx: fin(v.fx) ? v.fx : fin(v.screenX) ? v.screenX - 0.5 : null,
    from: pt3(v.from ?? v.eye ?? v.camera, H),
  };
  const ha = num(v.halfAngle, v.half, fin(v.angle) ? v.angle / 2 : undefined);
  r.half = fin(ha) ? (ha < 0.3 ? ha : ha * D2R) : 2 * D2R;
  r.p = pt3(v.target ?? v.point ?? v.to ?? v.look ?? (typeof v.at === 'function' ? null : v.at) ?? v, H);
  const o = r.from ? [r.from[0], r.from[2]] : from;
  const d = v.dir ?? v.direction;
  if (d && d.length >= 2) r.yaw = d.length >= 3 ? yawOf(d[0], d[2]) : yawOf(d[0], d[1]);
  else if (r.p) r.yaw = yawOf(r.p[0] - o[0], r.p[2] - o[1]);
  else if (fin(v.bearing ?? v.az ?? v.yaw ?? v)) {
    const a = v.bearing ?? v.az ?? v.yaw ?? v;
    r.yaw = fin(v.yaw) && Math.abs(a) <= 6.3 ? a : a * D2R;
  } else return null;
  const [fx, fz] = dirOf(r.yaw),
    far = clamp(mix(num(v.near) ?? 16, num(v.far) ?? 600, 0.1), 40, 120);
  r.aim = (d && d.length >= 2) || !r.p ? [o[0] + fx * far, o[1] + fz * far] : [r.p[0], r.p[2]];
  return r;
}

function siteOf(L, role, list) {
  const isShed = (e) => e && !e.off && (/shed/.test(e.id || e.kind || '') || /arch|bough/.test(e.kind || ''));
  const ev = (Array.isArray(list) ? list : Array.isArray(L?.events) ? L.events : []).find(isShed);
  if (ev && ev.pos && (!ev.shot || ev.shot === role)) {
    const p = pt3(ev.pos, () => 0),
      sc = ev.scale || 1,
      d = ev.dir || [0, 0, 0];
    if (p) return { p: [p[0] + d[0] * 0.6 * sc, p[2] + d[2] * 0.6 * sc], r: 0.7 * sc, t: ev.t, fixed: true };
  }
  const h = (Array.isArray(L?.heroes) ? L.heroes : []).find(
    (q) => q && q.kind === 'event-shed' && fin(q.x) && fin(q.z),
  );
  if (h) return { p: [h.x, h.z], r: 0.7, t: h.t, fixed: true };
  const e = (Array.isArray(L?.eventSites) ? L.eventSites : []).find(
    (q) =>
      q &&
      (q.shot === role || (!q.shot && role === 'stalk' && /shed/.test(q.id || ''))) &&
      (q.tip || (fin(q.x) && fin(q.z))),
  );
  if (!e) return null;
  const gust = (ev?.cause || e.cause) === 'gust' || !e.tip;
  const p = pt3(gust ? (e.tip ? e.alt : e) : e.tip, () => 0);
  return p ? { p: [p[0], p[2]], r: 0.7, t: ev?.t ?? e.t, fixed: false, touch: !gust } : null;
}

function eventBox(e, R) {
  const f = e.focus,
    st = e.stats || {},
    half = clamp(0.5 * (st.spanM || 1.4) + 0.35, 0.6, 1.4);
  const c = R.P(f[0], f[1], f[2]),
    k = R.D / c[2];
  let lo = c[0] - half * k,
    hi = c[0] + half * k,
    top = c[1] + 0.6 * k;
  if (e.lo && e.hi) {
    let a = 1e9,
      b = -1e9;
    for (const x of [e.lo[0], e.hi[0]])
      for (const z of [e.lo[2], e.hi[2]]) {
        const q = R.P(x, f[1], z)[0];
        a = Math.min(a, q);
        b = Math.max(b, q);
      }
    lo = Math.max(lo, a);
    hi = Math.min(hi, b);
    const g = st.root ? st.root[1] : e.lo[1];
    top = R.P(f[0], Math.min(e.hi[1], g + (st.topM || 1.2) + 0.3), f[2])[1];
  }
  if (lo > hi) {
    lo = c[0] - half * k;
    hi = c[0] + half * k;
  }
  if (st.root) {
    const q = R.P(st.root[0], st.root[1], st.root[2])[0];
    lo = Math.min(lo, Math.max(q, c[0] - 1.6 * k));
    hi = Math.max(hi, Math.min(q, c[0] + 1.6 * k));
  }
  return { lo, hi, top };
}

function stemBox(e, R) {
  const st = e.stats || {},
    f = e.focus;
  if (!st.root) return eventBox(e, R);
  const c = R.P(f[0], f[1], f[2]),
    k = R.D / c[2],
    q = R.P(st.root[0], st.root[1], st.root[2])[0];
  const reach = clamp(st.spanM || 1.2, 0.5, 2.4) * k,
    dir = c[0] >= q ? 1 : -1;
  let far = q + dir * reach;
  if (e.lo && e.hi) {
    let a = 1e9,
      b = -1e9;
    for (const x of [e.lo[0], e.hi[0]])
      for (const z of [e.lo[2], e.hi[2]]) {
        const v = R.P(x, f[1], z)[0];
        a = Math.min(a, v);
        b = Math.max(b, v);
      }
    far = dir > 0 ? Math.min(far, b) : Math.max(far, a);
  }
  far = dir > 0 ? Math.max(far, c[0]) : Math.min(far, c[0]);
  const top = R.P(f[0], st.root[1] + Math.min(1.8, (st.topM || 1) + Math.min(0.8, st.riseM || 0.2)), f[2])[1];
  return { lo: Math.min(q, far) - 0.1 * k, hi: Math.max(q, far) + 0.1 * k, top };
}

function followPath(K, R, n, a, sig) {
  const s = Math.max(1, sig * HZ),
    pad = Math.ceil(s * 2.5);
  const x = arr(n + 2 * pad, (j) => {
    const c = K.at(clamp(a + (j - pad) / HZ, 0, K.dur)).c;
    return R.P(c[0], c[1], c[2])[0];
  });
  return smooth(x, s).slice(pad, pad + n);
}

function rig(K, C, aim, pitch = 0) {
  const yaw = yawOf(aim[0] - C[0], aim[2] - C[2]),
    D = Math.hypot(aim[0] - C[0], aim[2] - C[2]);
  const [fx, fz] = dirOf(yaw),
    rx = -fz,
    rz = fx,
    cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  const F = [fx * cp, sp, fz * cp],
    U = [-fx * sp, cp, -fz * sp];
  const P = (x, y, z) => {
    const dx = x - C[0],
      dy = y - C[1],
      dz = z - C[2],
      d = Math.max(0.5, dx * F[0] + dy * F[1] + dz * F[2]);
    return [((dx * rx + dz * rz) / d) * D, ((dx * U[0] + dy * U[1] + dz * U[2]) / d) * D, d];
  };
  const cam = (X, Y, W) => {
    const tx = X / D,
      ty = Y / D,
      dir = [F[0] + rx * tx + U[0] * ty, F[1] + U[1] * ty, F[2] + rz * tx + U[2] * ty];
    const fovY = (2 * Math.atan(W / ASP / 2 / D / Math.hypot(1, tx, ty))) / D2R;
    return { position: C.slice(), target: [C[0] + dir[0] * D, C[1] + dir[1] * D, C[2] + dir[2] * D], fovY };
  };
  return { C, D, yaw, P, cam, r: [rx, rz], f: [fx, fz] };
}
function place(K, at, yaw, d, eye) {
  const [fx, fz] = dirOf(yaw),
    x = at[0] - fx * d,
    z = at[1] - fz * d,
    g = K.ground(at[0], at[1]);
  return [x, Math.max(g + eye, K.ground(x, z) + 0.3), z];
}

function tripod(K, Q, at, slack) {
  const [fx, fz] = dirOf(Q.yaw);
  let C = Q.pos.slice();
  const depth = (c) => (at[0] - c[0]) * fx + (at[1] - c[2]) * fz,
    side = (c) => -(at[0] - c[0]) * fz + (at[1] - c[2]) * fx;
  let moved = false;
  if (Math.abs(side(C)) > slack || Math.abs(depth(C) - Q.d) > Math.max(slack, 0.4 * Q.d)) {
    const a = depth(C) - Q.d,
      o = side(C);
    C = [C[0] + fx * a - fz * o, C[1], C[2] + fz * a + fx * o];
    moved = true;
  }
  if (moved) C[1] = K.ground(at[0], at[1]) + Q.eye;
  C[1] = Math.max(C[1], K.ground(C[0], C[2]) + 0.3);
  return { C, yaw: Q.yaw, d: depth(C), moved };
}
const rigAt = (K, S, pitch) => {
  const [fx, fz] = dirOf(S.yaw);
  return rig(K, S.C, [S.C[0] + fx * S.d, 0, S.C[2] + fz * S.d], pitch);
};

function rigOn(K, S, at, W, floor) {
  const g = K.ground(at[0], at[1]);
  return rigAt(K, S, Math.atan2(g - S.C[1], S.d) + Math.atan(((0.5 - floor) * W) / ASP / S.d));
}
function freeStand(K, at, yaw, d, eye) {
  return { C: place(K, at, yaw, d, eye), yaw, d, moved: true };
}

function track(K, R, a, b) {
  const n = Math.max(4, Math.ceil((b - a) * HZ) + 1),
    T = (i) => a + i / HZ,
    I = (t) => clamp(Math.round((t - a) * HZ), 0, n - 1);
  const o = {
    n,
    T,
    I,
    a,
    b,
    x: new Float64Array(n),
    gy: new Float64Array(n),
    cy: new Float64Array(n),
    lo: new Float64Array(n),
    hi: new Float64Array(n),
    vl: new Float64Array(n),
    vh: new Float64Array(n),
    dep: new Float64Array(n),
    S: [],
  };
  for (let i = 0; i < n; i++) {
    const t = Math.min(K.dur, T(i)),
      s = K.at(t),
      p = K.cloud(t);
    o.S.push(s);
    let lo = 1e9,
      hi = -1e9,
      vl = 1e9,
      vh = -1e9;
    for (let k = 0; k < p.length; k += 4) {
      const q = R.P(p[k], Math.max(p[k + 1], s.g), p[k + 2]),
        r = (p[k + 3] / q[2]) * R.D;
      lo = Math.min(lo, q[0] - r);
      hi = Math.max(hi, q[0] + r);
      vl = Math.min(vl, q[1] - r);
      vh = Math.max(vh, q[1] + r);
    }
    const c = R.P(s.c[0], s.c[1], s.c[2]),
      g = R.P(s.c[0], s.g, s.c[2]);
    o.lo[i] = lo;
    o.hi[i] = hi;
    o.vl[i] = Math.max(vl, g[1] - 0.02);
    o.vh[i] = vh;
    o.gy[i] = g[1];
    o.cy[i] = c[1];
    o.x[i] = mix(c[0], (lo + hi) / 2, 0.5);
    const e = s.h[1] > s.g + 0.05 ? s.h : s.c;
    o.dep[i] = Math.hypot(e[0] - R.C[0], e[1] - R.C[1], e[2] - R.C[2]);
  }
  const rng = (t0, t1) => [I(t0), Math.max(I(t0), I(t1))];
  o.avg = (A, t0, t1) => {
    const [i, j] = rng(t0, t1);
    let s = 0;
    for (let k = i; k <= j; k++) s += A[k];
    return s / (j - i + 1);
  };
  o.max = (A, t0, t1) => {
    const [i, j] = rng(t0, t1);
    let s = -1e9;
    for (let k = i; k <= j; k++) s = Math.max(s, A[k]);
    return s;
  };
  o.min = (A, t0, t1) => {
    const [i, j] = rng(t0, t1);
    let s = 1e9;
    for (let k = i; k <= j; k++) s = Math.min(s, A[k]);
    return s;
  };
  return o;
}

const fit = (x, lo, hi, W, m = 0.06) => {
  const h = W * (0.5 - m);
  return hi - lo > 2 * h ? (lo + hi) / 2 : clamp(x, hi - h, lo + h);
};

function contain(A, L, H, Z, sc, m0, m1, i0 = 0, i1 = A.length - 1) {
  const n = A.length;
  for (let it = 0; it < 3; it++) {
    const c = new Float64Array(n);
    let any = false;
    for (let i = i0; i <= i1; i++) {
      const s = Z[i] * sc,
        lo = H[i] - (0.5 - m1) * s,
        hi = L[i] + (0.5 - m0) * s;
      const v = lo > hi ? (lo + hi) / 2 - A[i] : A[i] < lo ? lo - A[i] : A[i] > hi ? hi - A[i] : 0;
      if (Math.abs(v) > 1e-4) {
        c[i] = v;
        any = true;
      }
    }
    if (!any) break;
    for (let i = 0; i < i0; i++) c[i] = c[i0];
    for (let i = i1 + 1; i < n; i++) c[i] = c[i1];
    const R = 12,
      d = arr(n, (i) => {
        let m = 0;
        for (let k = Math.max(0, i - R); k <= Math.min(n - 1, i + R); k++) if (Math.abs(c[k]) > Math.abs(m)) m = c[k];
        return m;
      });
    const sm = smooth(d, 6);
    for (let i = 0; i < n; i++) A[i] += sm[i] * 1.1;
  }
}

function bake(R, K, X, Y, Z, o) {
  const n = K.n,
    F = smooth(K.dep, 5),
    tab = new Float64Array(n * 4);
  for (let i = 0; i < n; i++) {
    const t = K.T(i),
      j = Math.max(0, i - 3),
      k = Math.min(n - 1, i + 3);
    const en = clamp(((Math.abs(X[k] - X[j]) / Z[i]) * HZ) / 6 / 0.2, 0, 1),
      amp = (o.sway ?? EDIT.sway) * (1 + en) * Z[i] * (o.calm ? o.calm(t) : 1);
    tab[i * 4] = X[i] + amp * wander(t, o.seed, 0.33);
    tab[i * 4 + 1] = Y[i] + amp * 0.6 * wander(t, o.seed + 3, 0.27);
    tab[i * 4 + 2] = Z[i];
    tab[i * 4 + 3] = F[i];
  }
  const get = (t, c) => {
    const f = clamp((t - K.a) * HZ, 0, n - 1.0001),
      i = f | 0,
      u = f - i,
      g = (q) =>
        q < 0 ? 2 * tab[c] - tab[4 + c] : q > n - 1 ? 2 * tab[(n - 1) * 4 + c] - tab[(n - 2) * 4 + c] : tab[q * 4 + c];
    const p0 = g(i - 1),
      p1 = g(i),
      p2 = g(i + 1),
      p3 = g(i + 2);
    return p1 + 0.5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0)));
  };
  return {
    at: (t) => ({ ...R.cam(get(t, 0), get(t, 1), get(t, 2)), focusDist: get(t, 3), fStop: o.fStop }),
    get,
    R,
    K,
  };
}

const xz = (s) => [s.c[0], s.c[2]];
const mid2 = (a, b, u = 0.5) => [mix(a[0], b[0], u), mix(a[1], b[1], u)];

const evenPan = (u) => ((u = clamp(u, 0, 1)), 0.7 * mj(u) + 0.3 * u * u * (3 - 2 * u));

function steadyHunt(K, a, b, o, S, V) {
  const M = K.M,
    { yaw, d } = S,
    coil = xz(K.at(M.push - 0.1)),
    land = xz(K.at(M.impact + 0.2)),
    mid = mid2(coil, land);
  if (!o.fixed) {
    const D5 = EDIT.hunt,
      own = (k) => o[k] !== D5[k];
    o = { ...o };
    if (own('floor') && !own('floorHold')) {
      o.floorHold = o.floor;
      o.floorSet = true;
      o.spend = true;
    }
    if (own('w') && !own('wHold')) {
      o.wHold = 0;
      o.wSet = true;
    }
    if (own('rest') && !own('restHold')) o.restHold = o.rest;
    if (own('from') && !own('fromHold')) o.fromHold = o.from;
    if (own('lead') && !own('leadHold')) o.leadHold = o.lead;
    if (own('settle') && !own('settleHold')) o.settleHold = o.settle;
    if (own('pace') && !own('paceHold')) o.paceHold = o.pace;
  }
  let W = o.fixed ? o.w : Math.max(o.w, o.wHold || 0);
  const R = rigOn(K, S, mid, W, o.fixed ? o.floorHold : o.floor),
    T = track(K, R, a, b),
    { n, I } = T;
  const tPre = Math.max(a, Math.min(M.push - 0.3, Math.max(M.gather, M.push - 1.2)));
  const xa = T.avg(T.x, tPre, M.push),
    xb = T.avg(T.x, M.impact, M.impact + 0.4);
  const sg = xb >= xa ? 1 : -1,
    span = Math.abs(xb - xa);
  const tEnd = Math.min(b, M.leave + 0.1),
    tRest = clamp(M.shake0, M.clear, tEnd);
  const tOut = clamp(M.clear, a, tEnd),
    xc = mix(0.5 * (T.avg(T.lo, tOut, tEnd) + T.avg(T.hi, tOut, tEnd)), T.avg(T.x, tRest, tEnd), 0.3);
  const postLo = T.min(T.lo, M.impact, tEnd),
    postHi = T.max(T.hi, M.impact, tEnd);
  const h0 = Math.max(a, Math.min(tPre, M.stop + 0.3)),
    preLo = T.min(T.lo, h0, M.push),
    preHi = T.max(T.hi, h0, M.push);
  const g0 = T.avg(T.gy, tPre, M.push),
    g1 = T.avg(T.gy, M.impact, tEnd),
    gA = T.gy[I(M.apex)];
  const top = Math.max(T.max(T.vh, M.push, M.impact + 0.2), gA + (o.leapTop || 0));
  const gLo = Math.min(g0, g1),
    gHi = Math.max(g0, g1);
  const step = gHi - gLo,
    level = o.levelHold || step < (0.12 * W) / ASP;
  const short = top - gLo - ((1 - o.floorHold - o.headHold) * W) / ASP;
  const give = level ? clamp(short, 0, Math.min(step, ((o.tiltMax || 0) * W) / ASP)) : 0;
  const gRef = o.floorSet ? (g0 + g1) / 2 + (g1 < g0 ? give / 2 : 0) : gLo + (g1 < g0 ? give : 0);
  const need = ((top - (level ? gRef : Math.min(g0, gA))) / (1 - o.floorHold - o.headHold)) * ASP;
  const wTop = Math.max(o.wMax, W);
  if (!o.fixed) {
    const grow = o.wSet || o.spend ? Math.min(need, Math.max(W, Math.min(o.wLeap || W, W * 1.06))) : need;
    W = clamp(Math.max(W, (postHi - postLo) / 0.86, (preHi - preLo) / 0.86, grow), Math.min(o.wMin, o.w), wTop);
  }
  const Hh = W / ASP,
    Z = arr(n, () => W);
  if (o.spend) {
    const lack = (top - (level ? gRef : g0)) / Hh - (1 - o.floorHold - 0.08);
    if (lack > 0) o.floorHold -= Math.min(lack, 0.04, Math.max(0, o.floorHold - 0.12));
  }
  const headMin = o.spend ? 0.08 : Math.min(o.headHold, 0.06);
  const m0 = Math.max(a, M.push - o.leadHold),
    m1 = Math.min(M.impact + o.settleHold, Math.max(M.impact + 0.25, M.clear));
  const hole = K.hole || K.at(M.impact + 0.1).h,
    hx = R.P(hole[0], hole[1], hole[2])[0],
    spray = 0.3;
  const away = T.x[I(b)],
    lo2 = Math.min(postLo, hx - spray, away - 0.2),
    hi2 = Math.max(postHi, hx + spray, away + 0.2);
  const wide = clamp(span / (0.6 * W), 0, 1);
  let x1 = fit(xa + sg * Math.min((0.5 - o.fromHold) * W, 0.3 * span), preLo, preHi, W, 0.08);
  let x2 = xc - sg * (o.restHold - 0.5) * W * wide;
  if ((xb - x2) * sg > 0.2 * W) x2 = xb - sg * 0.2 * W;
  x2 = fit(x2, lo2, hi2, W, 0.08);
  let vx = null,
    vw = 0;
  if (V) {
    vx = R.P(V.aim[0], R.C[1], V.aim[1])[0];
    vw = Math.tan(V.half) * R.D;
    const reach = 0.5 * W + vw - Math.min(2 * vw, 0.22 * W);
    const pull = (x, lim) => {
      const dv = clamp(x, vx - reach, vx + reach) - x;
      return Math.abs(dv) > 0.3 * W ? x : x + clamp(dv, -lim * W, lim * W);
    };
    const p1 = fit(pull(x1, 0.04), preLo, preHi, W, 0.08),
      p2 = fit(pull(x2, 0.05), lo2, hi2, W, 0.08);
    if ((p2 - p1) * sg <= (x2 - x1) * sg + 0.02 * W) {
      x1 = p1;
      x2 = p2;
    }
  }
  let n0 = m0,
    n1 = m1;
  if (fin(o.panHold)) {
    const c = (x1 + x2) / 2,
      hp = Math.max(0, o.panHold) / 2;
    x1 = c - sg * hp;
    x2 = c + sg * hp;
  } else if (o.paceHold > 0) {
    const most = Math.min(
        (o.paceHold * W * (m1 - m0)) / 1.76,
        Math.max(0.42 * span, Math.max(preHi, hi2) - Math.min(preLo, lo2) - 0.84 * W),
      ),
      over = (x2 - x1) * sg - most;
    if (over > 0) {
      x2 = fit(x2 - sg * over * 0.7, lo2, hi2, W, 0.07);
      x1 = fit(x1 + sg * Math.max(0, (x2 - x1) * sg - most), preLo, preHi, W, 0.08);
      const left = (x2 - x1) * sg - most;
      if (left > 0 && (x2 - x1) * sg > (o.paceHold * W * (m1 - m0)) / 1.76) {
        const more = Math.min(1.0, (1.76 * left) / (o.paceHold * W));
        n0 = Math.max(a, m0 - 0.5 * more);
        n1 = m1 + 0.5 * more;
      }
    }
  }
  if ((x2 - x1) * sg < 0) x2 = x1;
  let pre = null;
  const xin = fit(x1, T.min(T.lo, a, a + 0.5), T.max(T.hi, a, a + 0.5), W, 0.1);
  if (Math.abs(xin - x1) > 0.03 * W && (x1 - xin) * sg > 0) {
    const e = Math.min(n0, Math.max(a + 1, M.stop + 0.5));
    pre = arr(n, (i) => mix(xin, x1, 1 - (1 - clamp((T.T(i) - a) / (e - a), 0, 1)) ** 2));
  }
  const X = arr(n, (i) => mix(pre ? pre[i] : x1, x2, evenPan((T.T(i) - n0) / (n1 - n0))));
  const top2 = T.max(T.vh, M.impact + 0.5, tEnd),
    top0 = T.max(T.vh, a, M.push);
  const base = (g) => g + (0.5 - o.floorHold) * Hh,
    under = top - (0.5 - o.headHold) * Hh;
  let y0, y1;
  if (level) {
    const yb = base(gRef),
      spare = Math.max(0, yb - under);
    y0 = y1 = Math.max(yb - (o.floorSet ? 0 : Math.min(0.5 * spare, 0.05 * Hh)), Math.max(top0, top2) - 0.4 * Hh);
    if (g1 < g0) y1 -= give;
    else if (!o.floorSet) y0 -= give;
  } else {
    y0 = Math.max(base(g0), top0 - 0.4 * Hh);
    y1 = Math.max(base(g1), top2 - 0.4 * Hh);
  }
  const yMid = mix(y0, y1, evenPan((M.apex - n0) / (n1 - n0)));
  const rise = o.riseHold === false ? 0 : Math.max(0, top - (0.5 - headMin) * Hh - yMid);
  const Y = arr(n, (i) => {
    const t = T.T(i);
    return (
      mix(y0, y1, evenPan((t - n0) / (n1 - n0))) +
      (rise > 0.005 ? rise * E(Math.max(a, M.push - 0.8), M.apex, t) * (1 - E(M.apex, M.impact + 1.1, t)) : 0)
    );
  });
  if (!fin(o.panHold)) contain(X, T.lo, T.hi, Z, 1, 0.04, 0.04, 0, I(tEnd));
  const VL = arr(n, (i) => Math.max(T.vl[i], T.gy[i] - 0.04 * Hh));
  if (o.riseHold !== false) contain(Y, VL, T.vh, Z, 1 / ASP, 0.02, 0.04, 0, I(tEnd));
  const B = bake(R, T, X, Y, Z, { fStop: o.fStop, seed: 31, sway: o.sway * 0.5, calm: (t) => 1 - E(n0 - 0.5, n0, t) });
  const seen = (x) => (vx == null ? 0 : Math.max(0, Math.min(x + W / 2, vx + vw) - Math.max(x - W / 2, vx - vw)) / W);
  B.info = {
    w: W,
    d,
    az: -yaw / D2R,
    m0: n0,
    m1: n1,
    open: 0,
    pan: Math.abs(x2 - x1),
    rise,
    tilt: Math.abs(y1 - y0),
    steady: true,
    floor: o.floorHold,
    headroom: 0.5 - (top - yMid - rise) / Hh,
    top: ((top - gA) * T.dep[I(M.apex)]) / R.D,
    span,
    vista: V ? [seen(x1), seen(x2)] : null,
  };
  return B;
}

function solveHunt(K, a, b, Q, o, L, H) {
  const M = K.M,
    coil = xz(K.at(M.push - 0.1)),
    land = xz(K.at(M.impact + 0.2)),
    mid = mid2(coil, land);
  let W = o.w;
  const lx = land[0] - coil[0],
    lz = land[1] - coil[1],
    ll = Math.hypot(lx, lz);
  const alongX = ll > 0.3 && lx / ll > 0.9;
  const keep = (y) => (alongX && o.az ? clamp(y, -o.az[1] * D2R, -o.az[0] * D2R) : y);
  const sideOff = (y) => {
    if (ll <= 0.3) return 0;
    const s = yawOf(lz, -lx),
      s2 = s + Math.PI;
    return wrap(y - (Math.abs(wrap(s - y)) < Math.abs(wrap(s2 - y)) ? s : s2));
  };
  let V = findVista(L, H, mid),
    S;
  if (Q && Math.abs(sideOff(Q.yaw)) < 50 * D2R) {
    S = tripod(K, Q, mid, 2.5);
    if (o.eye != null) S.C[1] = Math.max(K.ground(mid[0], mid[1]) + o.eye, K.ground(S.C[0], S.C[2]) + 0.3);
  } else {
    const d = clamp(Q?.d ?? o.d, 10, 22);
    let yaw = Q?.yaw ?? -8 * D2R;
    const off = sideOff(yaw);
    if (Math.abs(off) > 35 * D2R) yaw = yaw - off + Math.sign(off) * 25 * D2R;
    yaw = keep(yaw);
    if (V) {
      const half = Math.atan(W / 2 / d),
        vy = yawOf(V.aim[0] - mid[0], V.aim[1] - mid[1]);
      const dv = wrap(vy - Math.atan((V.fx ?? -0.17) * 2 * Math.tan(half)) - yaw);
      if (Math.abs(dv) < 30 * D2R) yaw = keep(yaw + clamp(dv, -12 * D2R, 12 * D2R));
    }
    S = freeStand(K, mid, yaw, d, o.eye ?? Q?.eye ?? 0.8);
  }
  if (V && Math.abs(wrap(yawOf(V.aim[0] - S.C[0], V.aim[1] - S.C[2]) - S.yaw)) > 20 * D2R) V = null;
  if (o.steady) return steadyHunt(K, a, b, o, S, V);
  const { yaw, d } = S;
  const R = rigOn(K, S, mid, W, o.floor),
    T = track(K, R, a, b);
  const { n, I } = T;
  const tPre = Math.max(a, Math.min(M.push - 0.3, Math.max(M.gather, M.push - 1.2)));
  const xa = T.avg(T.x, tPre, M.push),
    xb = T.avg(T.x, M.impact, M.impact + 0.4);
  const sg = xb >= xa ? 1 : -1,
    span = Math.abs(xb - xa);
  const tEnd = Math.min(b, M.leave + 0.1),
    tRest = clamp(M.shake0, M.clear, tEnd);
  const tOut = clamp(M.clear, a, tEnd),
    xc = mix(0.5 * (T.avg(T.lo, tOut, tEnd) + T.avg(T.hi, tOut, tEnd)), T.avg(T.x, tRest, tEnd), 0.3);
  const postLo = T.min(T.lo, M.impact, tEnd),
    postHi = T.max(T.hi, M.impact, tEnd);
  const topA = T.max(T.vh, M.push, M.impact + 0.2) - T.gy[I(M.apex)];
  W = clamp(
    Math.max(W, (postHi - postLo) / 0.86, (span - 0.95) / 0.32, ((topA / 0.85) * ASP) / (1 + o.openMax + 0.08)),
    Math.min(o.wMin, o.w),
    Math.max(o.wMax, o.w),
  );
  const Hh = W / ASP,
    floor = o.floor;
  const m0 = Math.max(a, M.push - o.lead),
    m1 = Math.min(M.impact + o.settle, Math.max(M.impact + 0.4, M.clear));
  const g0 = T.avg(T.gy, tPre, M.push),
    g1 = T.avg(T.gy, M.impact, tEnd);
  const gA = T.gy[I(M.apex)],
    top = Math.max(T.max(T.vh, M.push, M.impact + 0.2), gA + (o.leapTop || 0));
  let hA = M.apex,
    hB = M.apex;
  for (let i = I(M.push); i <= I(M.impact); i++)
    if (T.vh[i] > top - 0.12) {
      hA = Math.min(hA, T.T(i));
      hB = Math.max(hB, T.T(i));
    }
  hA = Math.max(hA, M.launch);
  hB = Math.min(hB, M.impact - 0.15);
  const gLow = Math.min(g0, gA),
    spend = Math.max(0, o.floor - o.floorLow);
  const needV = (top - gLow) / (1 - o.head - Math.min(o.floor, o.floorLow)) / Hh - 1;
  let open = clamp(Math.max(needV, (o.wLeap || 0) / W - 1), 0, o.openMax);
  if (open < 0.015) open = 0;
  const zA = Math.max(a, M.push - (open > 0.06 ? 1.1 : 0.9)),
    zB = M.push + 0.1,
    zC = Math.max(hB, M.impact - 0.15),
    zD = Math.max(zC + 0.6, m1);
  const Z = arr(n, (i) => {
    const t = T.T(i);
    return W * (1 + open * E(zA, zB, t) * (1 - E(zC, zD, t)));
  });
  const lead = Math.min((0.5 - o.from) * W, 0.06 * W + span * 0.4);
  const h0 = Math.max(a, Math.min(tPre, M.stop + 0.3));
  let x1 = fit(xa + sg * lead, T.min(T.lo, h0, M.push), T.max(T.hi, h0, M.push), W, 0.09);
  const hole = K.hole || K.at(M.impact + 0.1).h,
    hx = R.P(hole[0], hole[1], hole[2])[0],
    spray = 0.3;
  const away = T.x[I(b)],
    lo2 = Math.min(postLo, hx - spray, away - 0.2),
    hi2 = Math.max(postHi, hx + spray, away + 0.2);
  let x2 = xc - sg * (o.rest - 0.5) * W;
  if ((xb - x2) * sg > 0.16 * W) x2 = xb - sg * 0.16 * W;
  x2 = fit(x2, lo2, hi2, W, 0.08);
  let vx = null,
    vw = 0;
  if (V) {
    vx = R.P(V.aim[0], R.C[1], V.aim[1])[0];
    vw = Math.tan(V.half) * R.D;
    const reach = 0.5 * W + vw - Math.min(2 * vw, 0.22 * W);
    const pull = (x, lim) => {
      const dv = clamp(x, vx - reach, vx + reach) - x;
      return Math.abs(dv) > 0.3 * W ? x : x + clamp(dv, -lim * W, lim * W);
    };
    const p1 = fit(pull(x1, 0.05), T.min(T.lo, h0, M.push), T.max(T.hi, h0, M.push), W, 0.07),
      p2 = fit(pull(x2, 0.08), lo2, hi2, W, 0.08);
    const len0 = (x2 - x1) * sg;
    x1 = p1;
    x2 = p2;
    if ((x2 - x1) * sg > len0 + 0.02 * W) {
      const extra = (x2 - x1) * sg - len0 - 0.02 * W;
      x2 = fit(x2 - sg * extra, lo2, hi2, W, 0.08);
      const rest = (x2 - x1) * sg - len0 - 0.02 * W;
      if (rest > 0) x1 = fit(x1 + sg * rest, T.min(T.lo, h0, M.push), T.max(T.hi, h0, M.push), W, 0.07);
    }
  }
  if (o.pace > 0) {
    const most = (o.pace * W * (1 + 0.8 * open) * (m1 - m0)) / 1.6,
      over = (x2 - x1) * sg - most;
    if (over > 0) {
      x1 = fit(x1 + sg * Math.min(over, 0.05 * W), T.min(T.lo, h0, M.push), T.max(T.hi, h0, M.push), W, 0.09);
      x2 = fit(x2 - sg * Math.max(0, (x2 - x1) * sg - most), lo2, hi2, W, 0.08);
      const left = (x2 - x1) * sg - most;
      if (left > 0) x1 = fit(x1 + sg * left, T.min(T.lo, h0, M.push), T.max(T.hi, h0, M.push), W, 0.08);
    }
  }
  if ((x2 - x1) * sg < 0) x2 = x1;
  let pre = null;
  const xin = fit(x1, T.min(T.lo, a, a + 0.5), T.max(T.hi, a, a + 0.5), W, 0.1);
  if (Math.abs(xin - x1) > 0.03 * W && (x1 - xin) * sg > 0) {
    const e = Math.min(m0, Math.max(a + 1, M.stop + 0.5));
    pre = arr(n, (i) => mix(xin, x1, 1 - (1 - clamp((T.T(i) - a) / (e - a), 0, 1)) ** 2));
  }
  const X = arr(n, (i) => mix(pre ? pre[i] : x1, x2, glide((T.T(i) - m0) / (m1 - m0))));
  const base = (g) => g + (0.5 - floor) * Hh;
  const top2 = T.max(T.vh, M.impact + 0.5, tEnd),
    top0 = T.max(T.vh, a, M.push);
  const y0 = Math.max(base(g0), top0 - (0.5 - 0.1) * Hh),
    y1 = Math.max(base(g1), top2 - (0.5 - 0.1) * Hh);
  const H2 = Hh * (1 + open);
  const need = top - (0.5 - o.head) * H2;
  const yA = y0 + (0.5 - floor) * (H2 - Hh),
    bodyA = 0.5 * (T.vl[I(M.apex)] + T.vh[I(M.apex)]);
  const follow =
    Math.min(gA + (0.5 - Math.min(floor, o.floorLow)) * H2, bodyA - (0.54 - 0.5) * H2, top - (0.5 - 0.2) * H2) - yA;
  const rise = Math.max(need - yA, Math.min(0.04, spend) * Hh, Math.min(follow, 0.12 * Hh));
  const uA = Math.max(a, M.push - 0.4),
    uB = hA,
    dA = Math.max(Math.min(hB, M.apex), hA + 0.01),
    dC = Math.max(M.impact + 0.6, m1);
  const gI = T.gy[I(M.impact)],
    wI = Z[I(M.impact)],
    hI = wI / ASP,
    yI = mix(y0, y1, E(uB, dC, M.impact)) + ((0.5 - floor) * (wI - W)) / ASP;
  const roomI = gI + (0.5 - Math.min(floor, o.floorLand)) * hI - yI,
    dnI = rise > 0 ? clamp(1 - roomI / rise, 0, 1) : 0,
    e2 = E(dA, dC, M.impact);
  let dB = M.impact + 0.4,
    kI = 0.75;
  for (let k = 0; k <= 8; k++) {
    dB = Math.max(dA + 0.4, M.impact + 0.4 - 0.03 * k);
    const e1 = E(dA, dB, M.impact);
    kI = e1 > e2 + 1e-3 ? clamp((dnI - e2) / (e1 - e2), 0.75, 1) : 0.75;
    if (kI * e1 + (1 - kI) * e2 >= dnI - 0.01) break;
  }
  const Y = arr(n, (i) => {
    const t = T.T(i),
      w = Z[i],
      lift = ((0.5 - floor) * (w - W)) / ASP;
    const up = E(uA, uB, t),
      dn = kI * E(dA, dB, t) + (1 - kI) * E(dA, dC, t);
    return mix(y0, y1, E(uB, dC, t)) + lift + rise * up * (1 - dn);
  });
  contain(X, T.lo, T.hi, Z, 1, 0.04, 0.04, 0, I(tEnd));
  const VL = arr(n, (i) => Math.max(T.vl[i], T.gy[i] - 0.04 * Hh));
  contain(Y, VL, T.vh, Z, 1 / ASP, 0.03, 0.08, 0, I(tEnd));
  const B = bake(R, T, X, Y, Z, { fStop: o.fStop, seed: 31, sway: o.sway, calm: (t) => 1 - E(m0 - 0.3, m0, t) });
  const seen = (x) => (vx == null ? 0 : Math.max(0, Math.min(x + W / 2, vx + vw) - Math.max(x - W / 2, vx - vw)) / W);
  B.info = {
    w: W,
    d,
    az: -yaw / D2R,
    m0,
    m1,
    open,
    pan: Math.abs(x2 - x1),
    rise,
    top: ((top - gA) * T.dep[I(M.apex)]) / R.D,
    span,
    vista: V ? [seen(x1), seen(x2)] : null,
  };
  return B;
}

const elevOn = (C, yaw, p) => {
  const [fx, fz] = dirOf(yaw);
  return Math.atan2(p[1] - C[1], Math.max(0.5, (p[0] - C[0]) * fx + (p[2] - C[2]) * fz));
};

function tiltFit(g, s, floor, sky) {
  const a = 2 * floor - 1,
    b = 1 - 2 * sky;
  let p = (g + s) / 2,
    h = 0.3;
  for (let i = 0; i < 12; i++) {
    h = (Math.tan(s - p) - Math.tan(g - p)) / (b - a);
    p = s - Math.atan(b * h);
  }
  return { p, h };
}

function crestIn(massif, C, yaw, half) {
  let best = massif.top,
    be = elevOn(C, yaw, best);
  for (const q of massif.sky || []) {
    if (Math.abs(wrap(yawOf(q[0] - C[0], q[2] - C[2]) - yaw)) > half) continue;
    const e = elevOn(C, yaw, q);
    if (e > be) {
      be = e;
      best = q;
    }
  }
  return best;
}

function wideStand(K, S0, at, feet, len, massif, o, W0) {
  const gm = K.ground(at[0], at[1]),
    [fx, fz] = dirOf(S0.yaw),
    eye0 = S0.C[1] - gm;
  const stand = (d, eye) => {
    const adv = S0.d - d,
      x = S0.C[0] + fx * adv,
      z = S0.C[2] + fz * adv;
    return {
      C: [x, Math.max(gm + eye, K.ground(x, z) + 0.35), z],
      yaw: S0.yaw,
      d,
      moved: S0.moved || Math.abs(adv) > 0.01 || Math.abs(eye - eye0) > 0.01,
    };
  };
  const measure = (S, floor, sky) => {
    let g = 9;
    for (const f of feet) g = Math.min(g, elevOn(S.C, S.yaw, f));
    const crest = crestIn(massif, S.C, S.yaw, 22 * D2R),
      s = elevOn(S.C, S.yaw, crest);
    const F = tiltFit(g, s, floor, sky);
    return { ...F, g, s, crest, w: 2 * F.h * S.d * ASP };
  };
  const own = eye0 < o.low + 0.2;
  const eye = own ? eye0 : Math.max(o.low, eye0 - o.drop);
  const dMin = Math.min(S0.d, Math.max(o.dMin, S0.d * (1 - o.closerMax))),
    dNear = Math.max(dMin, S0.d * (1 - o.closer));
  const wKeep = Math.max(W0, len / o.least, o.wFit || 0),
    wGrow = Math.min(wKeep, Math.max(W0, o.wGrow || 0, own ? Math.max(o.wFit || 0, o.wMax || 0) : 0));
  let d = S0.d,
    S = stand(d, eye),
    floor = o.floor,
    sky = o.sky,
    M = measure(S, floor, sky);
  for (let k = 1; k <= 6 && M.w > wGrow && dNear < S0.d; k++) {
    d = mix(S0.d, dNear, k / 6);
    S = stand(d, eye);
    M = measure(S, floor, sky);
  }
  if (M.w > wKeep) {
    for (let k = 1; k <= 8; k++) {
      const u = k / 8;
      floor = mix(o.floor, Math.min(o.floor, o.floorMin), u);
      sky = mix(o.sky, Math.min(o.sky, o.skyMin), u);
      S = stand(mix(d, dMin, u), mix(eye, Math.min(eye, o.eyeMin), u));
      M = measure(S, floor, sky);
      if (M.w <= wKeep) break;
    }
  }
  const hMax = Math.tan((o.fovMax * D2R) / 2);
  let W = Math.max(W0, M.w),
    h = Math.min(hMax, W / ASP / 2 / S.d);
  W = 2 * h * S.d * ASP;
  const spare = Math.max(0, (1 - M.h / h) * (1 - floor - sky));
  const fl = floor + spare * 0.3;
  const pitch = M.g - Math.atan((2 * fl - 1) * h);
  return { S, W, floor: fl, sky, pitch, crest: M.crest, closer: S0.d - S.d, drop: S0.C[1] - S.C[1] };
}

const aimAt = (S, X) => ({ ...S, yaw: S.yaw + Math.atan(X / S.d) });
const foxLen = (K, S, at, a, b, W, floor) => {
  const T0 = track(K, rigOn(K, S, at, W, floor), a, b);
  return clamp(
    T0.avg(
      arr(T0.n, (i) => T0.hi[i] - T0.lo[i]),
      a,
      b,
    ),
    0.85,
    1.2,
  );
};
const feetOf = (K, a, b) =>
  [0, 0.25, 0.5, 0.75, 1].map((u) => {
    const s = K.at(mix(a, b, u));
    return [s.c[0], s.g, s.c[2]];
  });

function solveOpen(K, a, b, Q, o, massif, endAt) {
  const p0 = xz(K.at(a)),
    p1 = xz(K.at(b)),
    mid = mid2(p0, p1);
  let S = Q ? tripod(K, Q, mid, 8) : freeStand(K, mid, -12 * D2R, o.d, o.eye);
  let floor = o.floor,
    sky = o.sky,
    W = o.w,
    held = false,
    G = null;
  const len = foxLen(K, S, mid, a, b, W, floor),
    gm = K.ground(mid[0], mid[1]);
  if (o.size > 0) W = len / o.size;
  if (Q?.w > 0 && o.authored) W = Math.max(W, Math.min(Q.w, len / o.least));
  if (massif && Math.abs(wrap(yawOf(massif.top[0] - S.C[0], massif.top[2] - S.C[2]) - S.yaw)) < 35 * D2R) {
    held = true;
    G = wideStand(K, S, mid, feetOf(K, a, b), len, massif, o, W);
    ({ S, W, floor, sky } = G);
  }
  let R = held ? rigAt(K, S, G.pitch) : rigOn(K, S, mid, W, floor);
  let T = track(K, R, a, b);
  const n = T.n,
    Hh = W / ASP;
  const sg = T.x[n - 1] >= T.x[0] ? 1 : -1;
  let travel, pan, xc;
  for (let it = 0; it < 2; it++) {
    travel = Math.abs(T.x[n - 1] - T.x[0]);
    const cross = Math.min(travel, o.cross * W);
    pan = clamp(
      Math.min(Math.max(o.drift * travel, travel - cross), Math.max(o.pace * W * (b - a), travel - 0.36 * W)),
      0,
      travel,
    );
    const xm = (T.x[0] + T.x[n - 1]) / 2;
    let at = 0.5 - sg * o.behind;
    if (endAt != null) at = mix(at, clamp(endAt - (sg * 0.5 * (travel - pan)) / W + sg * o.match, 0.42, 0.58), 0.5);
    xc = xm - (at - 0.5) * W;
    if (held) {
      const mx = R.P(...massif.top)[0];
      xc = clamp(xc, mx - 0.22 * W, mx + 0.22 * W);
    }
    if (sg > 0) xc = fit(xc, T.lo[0] + pan / 2, T.hi[n - 1] - pan / 2, W, 0.24);
    if (sg < 0) xc = fit(xc, T.lo[n - 1] + pan / 2, T.hi[0] - pan / 2, W, 0.24);
    if (!held || it || Math.abs(xc) < 0.03 * W) break;
    R = rigAt(K, aimAt(S, xc), G.pitch);
    T = track(K, R, a, b);
  }
  const prog = smooth(
    arr(n, (i) => clamp(((T.x[i] - T.x[0]) * sg) / Math.max(travel, 1e-3), 0, 1)),
    15,
  );
  const stops = K.speed(b - 0.3) < 0.4 * K.speed(a + 0.3);
  const X = arr(n, (i) => xc + sg * pan * ((stops ? mix(i / (n - 1), prog[i], 0.8) : i / (n - 1)) - 0.5));
  const gl = T.min(T.gy, a, b);
  let y = (held ? gl : mix(T.avg(T.gy, a, b), gl, 0.5)) + (0.5 - floor) * Hh;
  if (held)
    y = Math.min(Math.max(y, R.P(...G.crest)[1] - (0.5 - sky) * Hh), gl + (0.5 - Math.min(floor, o.floorMin)) * Hh);
  const Y = arr(n, () => y),
    Z = arr(n, () => W);
  const B = bake(R, T, X, Y, Z, { fStop: o.fStop, seed: 7, sway: o.sway * 0.3 });
  B.info = {
    w: W,
    d: S.d,
    az: -S.yaw / D2R,
    pan,
    moved: S.moved,
    eye: S.C[1] - gm,
    closer: G?.closer || 0,
    drop: G?.drop || 0,
    size:
      T.avg(
        arr(n, (i) => T.hi[i] - T.lo[i]),
        a,
        b,
      ) / W,
  };
  if (held) {
    const m = R.P(...massif.top);
    B.info.summit = [0.5 + (m[0] - xc) / W, 0.5 + (m[1] - y) / Hh];
  }
  return B;
}

function solveStalk(K, a, b, Q, o, L, events = [], list) {
  const M = K.M;
  let W = o.w;
  if (!o.stand && (o.track ?? W < 5))
    o = {
      ...o,
      track: true,
      follow: o.follow === EDIT.stalk.follow ? 0.85 : o.follow,
      room: o.room === EDIT.stalk.room ? 0.06 : o.room,
    };
  const p0 = xz(K.at(a)),
    p1 = xz(K.at(b)),
    pc = xz(K.at(clamp(M.check, a, b))),
    mid = mid2(pc, p1);
  const S = o.stand || (Q ? tripod(K, Q, mid, 4) : freeStand(K, mid, -4 * D2R, o.d, o.eye ?? 1.0));
  if (!o.stand && Q && o.eye != null)
    S.C[1] = Math.max(K.ground(mid[0], mid[1]) + o.eye, K.ground(S.C[0], S.C[2]) + 0.3);
  const R = rigOn(K, S, mid, W, o.floor),
    T = track(K, R, a, b),
    n = T.n;
  const sg = T.x[n - 1] >= T.x[0] ? 1 : -1;
  const sx = smooth(T.x, 5),
    end = T.avg(T.x, b - 0.4, b),
    travel = Math.abs(sx[n - 1] - sx[0]);
  let rest = end + sg * o.room * W;
  let span = Math.max(travel * o.follow, travel - 0.2 * W);
  const v = Math.max(((Math.abs(sx[Math.min(n - 1, 6)] - sx[0]) * HZ) / 6) * o.follow, 1e-3);
  const dur = clamp((3 * span) / v, 0.8, b - a);
  let u = (i) => (1 - clamp(i / HZ / dur, 0, 1)) ** 3;
  if (o.track) {
    const P = followPath(K, R, n, a, o.lag ?? 0.28),
      pe = P[n - 1],
      tot = Math.max(1e-3, (pe - P[0]) * sg);
    span = clamp(o.follow, 0, 1) * tot;
    const U = arr(n, (i) => clamp(((pe - P[i]) * sg) / tot, 0, 1.2));
    u = (i) => U[i];
  }
  let ev = null;
  const built = events.find((e) => e && e.focus && e.at >= a - 0.2 && e.at < b && !/brush/.test(e.kind || e.id || ''));
  if (built && o.track)
    ev = {
      ...stemBox(built, R),
      t0: clamp(built.at - 0.3, a, b),
      t1: clamp(Math.min(built.t1 ?? b, built.at + 1.3), a, b),
      lim: W < 4.5 ? 0.12 : 0.18,
      grow: true,
      id: built.id,
    };
  else if (built)
    ev = {
      ...eventBox(built, R),
      t0: clamp(built.at - 0.3, a, b),
      t1: clamp(Math.min(built.t1 ?? b, built.at + 1.8), a, b),
      lim: 0.2,
      grow: true,
      id: built.id,
    };
  else {
    const site = o.shed !== false && siteOf(L, 'stalk', list);
    if (site) {
      let t = site.t;
      if (!fin(t) && site.touch) {
        let bd = 1.5;
        for (let q = a; q < Math.min(b, M.check + 0.3); q += 0.05) {
          const c = K.at(q).c,
            dd = Math.hypot(c[0] - site.p[0], c[2] - site.p[1]);
          if (dd < bd) {
            bd = dd;
            t = q;
          }
        }
      } else if (!fin(t)) t = a + 1.2;
      const g = K.ground(site.p[0], site.p[1]),
        c = R.P(site.p[0], g, site.p[1]),
        k = R.D / c[2];
      if (fin(t) && t >= a - 0.2 && t < b)
        ev = {
          lo: c[0] - site.r * k,
          hi: c[0] + site.r * k,
          top: c[1] + 1.3 * k,
          t0: Math.max(a, t - 0.3),
          t1: Math.min(b, t + 1.6),
          lim: site.fixed ? 0.2 : 0.12,
          grow: site.fixed,
          id: 'site',
        };
    }
  }
  let held = null;
  if (ev && o.shed !== false && o.track) {
    const i0 = T.I(ev.t0),
      i1 = Math.max(i0, T.I(ev.t1));
    if (ev.grow || Math.abs((ev.lo + ev.hi) / 2 - rest) < 0.7 * W) {
      const need = Math.max(T.max(T.hi, ev.t0, ev.t1), ev.hi) - Math.min(T.min(T.lo, ev.t0, ev.t1), ev.lo);
      const range = (sp) => {
        let lo = -1e9,
          hi = 1e9;
        for (let i = i0; i <= i1; i += 2) {
          const c = -sg * sp * u(i);
          lo = Math.max(lo, Math.max(ev.hi, T.hi[i]) - 0.45 * W - c);
          hi = Math.min(hi, Math.min(ev.lo, T.lo[i]) + 0.45 * W - c);
        }
        return [lo, hi];
      };
      let [lo, hi] = range(span);
      for (let k = 0; k < 3 && lo > hi && need < 0.9 * W; k++) {
        span *= 0.93;
        [lo, hi] = range(span);
      }
      let want = lo > hi ? (lo + hi) / 2 : clamp(rest, lo, hi);
      let flo = -1e9,
        fhi = 1e9;
      for (let i = 0; i < n; i += 2) {
        const c = -sg * span * u(i);
        flo = Math.max(flo, T.hi[i] - 0.36 * W - c);
        fhi = Math.min(fhi, T.lo[i] + 0.36 * W - c);
      }
      want = flo > fhi ? (flo + fhi) / 2 : clamp(want, flo, fhi);
      rest += clamp(want - rest, -ev.lim * W, ev.lim * W);
      held = ev.id || 'event';
    }
  } else if (ev && o.shed !== false) {
    const i0 = T.I(ev.t0),
      i1 = Math.max(i0, T.I(ev.t1));
    const need = Math.max(T.max(T.hi, ev.t0, b), ev.hi) - Math.min(T.min(T.lo, ev.t0, b), ev.lo);
    if (need < 1.25 * W && (ev.grow || Math.abs((ev.lo + ev.hi) / 2 - rest) < 0.62 * W)) {
      if (ev.grow && need / 0.9 > W && !o.fixed) W = Math.min(o.w * 1.15, need / 0.9);
      const drift = span * (u(i0) - u(i1));
      if (need + drift > 0.9 * W) span *= clamp(1 - (need + drift - 0.9 * W) / Math.max(drift, 1e-3), 0.5, 1);
      let lo = -1e9,
        hi = 1e9;
      for (let i = i0; i <= i1; i += 3) {
        const c = -sg * span * u(i);
        lo = Math.max(lo, Math.max(ev.hi, T.hi[i]) - 0.45 * W - c);
        hi = Math.min(hi, Math.min(ev.lo, T.lo[i]) + 0.45 * W - c);
      }
      lo = Math.max(lo, T.max(T.hi, ev.t1, b) - 0.4 * W);
      hi = Math.min(hi, T.min(T.lo, ev.t1, b) + 0.4 * W);
      const want = lo > hi ? (lo + hi) / 2 : clamp(rest, lo, hi);
      rest += clamp(want - rest, -ev.lim * W, ev.lim * W);
      held = ev.id || 'event';
    }
  }
  const X = arr(n, (i) => rest - sg * span * u(i));
  const gs = smooth(T.gy, 12),
    gEnd = T.avg(T.gy, b - 0.5, b);
  let lift = 0;
  if (held) lift = clamp(ev.top - ((0.5 - 0.06) * W) / ASP - (gEnd + ((0.5 - o.floor) * W) / ASP), 0, (0.05 * W) / ASP);
  const Y = o.track
      ? arr(n, () => mix(gEnd, T.avg(T.gy, a, b), 0.5) + ((0.5 - o.floor) * W) / ASP + lift)
      : arr(n, (i) => mix(gEnd, gs[i], 0.5) + ((0.5 - o.floor) * W) / ASP + lift),
    Z = arr(n, () => W);
  contain(X, T.lo, T.hi, Z, 1, 0.08, 0.08);
  const B = bake(R, T, X, Y, Z, { fStop: o.fStop, seed: 17, sway: o.sway });
  B.info = { w: W, d: S.d, az: -S.yaw / D2R, pan: span, moved: S.moved, shed: held };
  if (held) {
    const i = T.I(ev.t1);
    B.info.shedAt = [0.5 + (ev.lo - X[i]) / W, 0.5 + (ev.hi - X[i]) / W];
  }
  return B;
}

const carry = (u) => {
  u = clamp(u, 0, 1);
  const A = 0.4,
    Bq = 0.6,
    v = 1 / (1 - A / 2 - Bq / 2);
  if (u < A) return v * (u / 2 - (A / (2 * Math.PI)) * Math.sin((Math.PI * u) / A));
  const r = 1 - u;
  return 1 - v * (r / 2 - (Bq / (2 * Math.PI)) * Math.sin((Math.PI * r) / Bq));
};

function alike(A, B) {
  if (!A || !B) return true;
  return Math.abs(wrap(A.yaw - B.yaw)) < 12 * D2R && Math.hypot(A.pos[0] - B.pos[0], A.pos[2] - B.pos[2]) < 8;
}

function blocked(L, C, K, a, b) {
  let n = 0;
  for (const h of Array.isArray(L?.heroes) ? L.heroes : []) {
    if (
      !h ||
      !fin(h.x) ||
      !fin(h.z) ||
      h.inHeight ||
      !/birch|tree|spruce|pine|snag|trunk/i.test(h.kind || '') ||
      (h.size ?? 10) < 3
    )
      continue;
    for (let i = 0; i <= 8; i++) {
      const f = K.at(mix(a, b, i / 8)).c,
        dx = f[0] - C[0],
        dz = f[2] - C[2],
        u = ((h.x - C[0]) * dx + (h.z - C[2]) * dz) / (dx * dx + dz * dz);
      if (u > 0 && u < 1 && Math.hypot(C[0] + dx * u - h.x, C[2] + dz * u - h.z) < 0.6) n++;
    }
  }
  return n;
}

function pullBack(K, a, b, B, G, o) {
  const R = B.R,
    T = B.K,
    n = T.n,
    C1 = R.C,
    [fx, fz] = R.f;
  const yawAt = (c) => yawOf(c.target[0] - c.position[0], c.target[2] - c.position[2]);
  const pitchOf = (c) =>
    Math.atan2(c.target[1] - c.position[1], Math.hypot(c.target[0] - c.position[0], c.target[2] - c.position[2]));
  const c1 = B.at(b),
    hB = Math.tan((c1.fovY * D2R) / 2),
    y1 = yawAt(c1),
    pB = pitchOf(c1),
    dy0 = wrap(yawAt(B.at(a)) - y1);
  const ease = (u) => ((u = clamp(u, 0, 1)), 0.5 * u + 0.5 * (1 - (1 - u) * (1 - u)));
  const U = arr(n, (i) => ease((T.T(i) - a) / (b - a)));
  const back0 = Math.min(o.back || 0, Math.max(0, R.D - o.dMin + 1.5));
  const fMin = o.floorMin + 0.006,
    lim = 2 * fMin - 1,
    sky0 = Math.min(G.sky, 0.035),
    top = 1 - 2 * sky0;
  const foot = (i) => [T.S[i].c[0], T.S[i].g, T.S[i].c[2]];
  const g1 = elevOn(C1, y1, foot(n - 1)),
    s1 = elevOn(C1, y1, G.crest);
  for (const k of [1, 0.75, 0.5]) {
    const back = back0 * k,
      room = Math.max(0, C1[1] - K.ground(C1[0] + fx * back, C1[2] + fz * back) - 0.4);
    let rise = clamp((o.rise || 0) * k, 0, room);
    const C0 = (r) => [C1[0] + fx * back, C1[1] - r, C1[2] + fz * back];
    const c0 = C0(0),
      off = wrap(yawOf(T.S[0].c[0] - c0[0], T.S[0].c[2] - c0[2]) - (y1 + dy0)),
      most0 = Math.atan(0.4 * hB * ASP);
    const dy = dy0 + (Math.abs(off) > most0 ? off - Math.sign(off) * most0 : 0);
    const need = (r) => tiltFit(elevOn(C0(r), y1 + dy, foot(0)), elevOn(C0(r), y1 + dy, G.crest), fMin, sky0).h;
    while (need(rise) > hB && rise < Math.min(room, 0.45) - 1e-3) rise = Math.min(room, 0.45, rise + 0.05);
    if (back < 0.05 && rise < 0.02) return null;
    const pos = (u) => [C1[0] + fx * back * (1 - u), C1[1] - rise * (1 - u), C1[2] + fz * back * (1 - u)];
    const gE = arr(n, (i) => elevOn(pos(U[i]), y1 + dy * (1 - U[i]), foot(i)));
    const sE = arr(n, (i) => elevOn(pos(U[i]), y1 + dy * (1 - U[i]), G.crest));
    let h = hB;
    for (let i = 0; i < n; i++) h = Math.max(h, tiltFit(gE[i], sE[i], fMin + 0.004, sky0).h);
    if (h > hB * 1.1) continue;
    let p1 = pB;
    if (h > hB) p1 = Math.min(s1 - Math.atan((1 - 2 * G.sky) * h), g1 - Math.atan(lim * h));
    const f1 = 0.5 + (0.5 * Math.tan(g1 - p1)) / h,
      f0 = Math.max(fMin, Math.min(f1, o.floor));
    let p0 = Math.max(gE[0] - Math.atan((2 * f0 - 1) * h), sE[0] - Math.atan(top * h));
    for (let i = 0; i < n; i++) {
      const u = U[i],
        most = gE[i] - Math.atan(lim * h),
        least = sE[i] - Math.atan(top * h);
      if (u > 0.9) break;
      if (mix(p0, p1, u) < least) p0 = (least - p1 * u) / (1 - u);
      if (mix(p0, p1, u) > most) p0 = (most - p1 * u) / (1 - u);
    }
    let ok = true;
    for (let i = 0; i < n && ok; i++) {
      const u = U[i],
        p = mix(p0, p1, u),
        C = pos(u),
        s = T.S[i].c,
        [dx, dz] = dirOf(y1 + dy * (1 - u));
      const ex = s[0] - C[0],
        ez = s[2] - C[2],
        z = Math.max(0.5, ex * dx + ez * dz),
        x = (-ex * dz + ez * dx) / z / (h * ASP);
      if (Math.tan(sE[i] - p) > h * 0.97 || Math.abs(x) > 0.72 || Math.tan(gE[i] - p) < (2 * o.floorMin - 1) * h)
        ok = false;
    }
    if (!ok) continue;
    const F = smooth(
      arr(n, (i) => {
        const C = pos(U[i]),
          s = T.S[i].c;
        return Math.hypot(s[0] - C[0], s[1] - C[1], s[2] - C[2]);
      }),
      5,
    );
    const fovY = (2 * Math.atan(h)) / D2R;
    const at = (t) => {
      const u = ease((t - a) / (b - a)),
        C = pos(u),
        p = mix(p0, p1, u),
        [dx, dz] = dirOf(y1 + dy * (1 - u)),
        D = R.D - back * (1 - u);
      const f = clamp((t - a) * HZ, 0, n - 1.0001),
        i = f | 0;
      return {
        position: C,
        target: [C[0] + dx * Math.cos(p) * D, C[1] + Math.sin(p) * D, C[2] + dz * Math.cos(p) * D],
        fovY,
        focusDist: mix(F[i], F[i + 1], f - i),
        fStop: o.fStop,
      };
    };
    return { at, get: B.get, R, K: T, info: { ...B.info, w: 2 * h * R.D * ASP, back, rise } };
  }
  return null;
}

function solveExit(K, a, b, Q, o, massif, open, L) {
  const split = o.split ?? (open && alike(open.Q, Q));
  let W = split && o.w === EDIT.exit.w ? o.wSplit : o.w;
  const p0 = xz(K.at(a)),
    p1 = xz(K.at(b)),
    mid = mid2(p0, p1, 0.45);
  let yaw = (Q?.yaw ?? -10 * D2R) - o.turn * D2R,
    S = Q && !o.turn ? tripod(K, Q, mid, 5) : null;
  const ex = p1[0] - p0[0],
    ez = p1[1] - p0[1],
    el = Math.hypot(ex, ez),
    off = el > 1 ? wrap(yawOf(ex, ez) - yaw) : 0;
  if (Math.abs(off) > 100 * D2R || (!S && Math.abs(off) > 75 * D2R)) {
    yaw += Math.sign(off) * Math.min(Math.abs(off) - 75 * D2R, 30 * D2R);
    S = null;
  }
  S ||= freeStand(K, mid, yaw, clamp(Q?.d ?? o.d, 10, 24), clamp(Q?.eye ?? o.eye, 0.6, 2.5));
  let turned = 0;
  const gm = K.ground(mid[0], mid[1]);
  const orbit =
    o.orbit === EDIT.exit.orbit && massif ? o.orbit * mix(1, 0.6, E(0.25, 0.35, massif.elev || 0)) : o.orbit;
  if (split && orbit && !o.turn) {
    const eye = S.C[1] - gm,
      d = S.d;
    const flank = (y) => Math.sin(Math.abs(wrap(yawOf(ex, ez) - y)));
    let best = null;
    for (const k of [1, -1]) {
      const y = S.yaw + k * orbit * D2R,
        T2 = freeStand(K, mid, y, d, eye);
      const sc =
        (el > 1 ? flank(y) : 0) - 0.5 * blocked(L, T2.C, K, a, b) + Math.min(0.3, Math.abs(wrap(y - open.yaw)));
      if (!best || sc > best.sc) best = { sc, T2, k };
    }
    S = best.T2;
    turned = -best.k * orbit;
  }
  let floor = Math.max(o.floor, o.floorMin),
    reveal = false,
    drop = 0,
    G = null;
  const moves = o.back > 0.05 || o.rise > 0.02;
  if (Q?.w > 0 && o.authored) W = Math.max(W, Math.min(Q.w, 1 / o.least));
  if (
    massif &&
    o.reveal !== false &&
    Math.abs(wrap(yawOf(massif.top[0] - S.C[0], massif.top[2] - S.C[2]) - S.yaw)) < 35 * D2R
  ) {
    const len = foxLen(K, S, mid, a, b, W, floor);
    G = wideStand(
      K,
      S,
      mid,
      feetOf(K, moves ? mix(a, b, 0.8) : a, b),
      len,
      massif,
      { ...o, floor: floor + 0.008, floorMin: o.floorMin + 0.008, sky: moves ? Math.max(o.sky, 0.06) : o.sky },
      W,
    );
    const e = K.at(b - 0.2),
      R0 = rigAt(K, G.S, G.pitch);
    if (Math.abs(R0.P(...massif.top)[0] - R0.P(e.c[0], e.g, e.c[2])[0]) / G.W < 0.5) {
      reveal = true;
      ({ S, W, floor, drop } = G);
    } else G = null;
  }
  let R = G ? rigAt(K, S, G.pitch) : rigOn(K, S, mid, W, floor);
  let T = track(K, R, a, b);
  const n = T.n,
    Hh = W / ASP;
  const sg = T.x[n - 1] >= T.x[0] ? 1 : -1;
  const len = b - a,
    m0 = a + Math.min(o.late, len * 0.3),
    m1 = b - Math.min(0.45, len * 0.15);
  const calm = (o.pace * W * (m1 - m0)) / 2;
  let travel, pan, x0;
  for (let it = 0; it < 2; it++) {
    travel = Math.abs(T.x[n - 1] - T.x[0]);
    pan = clamp(Math.max(Math.min(travel * o.share, calm), travel - 0.5 * W), 0, travel);
    x0 = T.x[0] + sg * (clamp((0.5 * (travel - pan)) / W, 0.05, 0.2) - (o.ahead || 0)) * W;
    if (reveal) {
      const mx = R.P(...massif.body)[0],
        xe = x0 + sg * pan;
      const kp = o.keep * mix(1, 0.6, E(0.25, 0.35, massif.elev || 0));
      x0 += clamp(xe, mx - kp * W, mx + kp * W) - xe;
      x0 = fit(x0, Math.min(T.lo[0], T.lo[n - 1] - sg * pan), Math.max(T.hi[0], T.hi[n - 1] - sg * pan), W, 0.22);
      const xc = x0 + (sg * pan) / 2;
      if (it || Math.abs(xc) < 0.03 * W) break;
      R = rigAt(K, aimAt(S, xc), G.pitch);
      T = track(K, R, a, b);
      continue;
    } else if (split && open && !turned) {
      const m = massif ? R.P(...massif.top)[0] : 0,
        side = open.mark < 0.5 ? 1 : -1;
      const want = m - side * o.aside * W - sg * pan;
      x0 += clamp(want - x0, -o.swing * W, o.swing * W);
      x0 = fit(x0, Math.min(T.lo[0], T.lo[n - 1] - sg * pan), Math.max(T.hi[0], T.hi[n - 1] - sg * pan), W, 0.16);
    } else if (Q && !S.moved && !split) x0 += clamp(-(x0 + sg * pan), -0.04 * W, 0.04 * W);
    break;
  }
  const X = arr(n, (i) => x0 + sg * pan * carry((T.T(i) - m0) / (m1 - m0)));
  const g0 = T.avg(T.gy, a, a + 0.5),
    g1 = T.avg(T.gy, b - 0.5, b),
    up = (0.5 - floor) * Hh;
  const gs = smooth(T.gy, 12),
    lim = (0.5 - o.floorMin - 0.005) * Hh;
  const lowest = smooth(
    arr(n, (i) => {
      let m = 1e9;
      for (let k = Math.max(0, i - 15); k <= Math.min(n - 1, i + 15); k++) m = Math.min(m, T.gy[k]);
      return m;
    }),
    6,
  );
  const want = reveal ? R.P(...G.crest)[1] - (0.5 - G.sky) * Hh : -1e9;
  const gl = T.min(T.gy, moves ? mix(a, b, 0.8) : a, b),
    still = Math.min(Math.max(gl + up, want), gl + lim);
  const Y = reveal
      ? arr(n, () => still)
      : smooth(
          arr(n, (i) => {
            const u = carry((T.T(i) - m0) / (m1 - m0));
            const y = clamp(mix(g0, g1, u) + up, gs[i] + up - 0.015 * Hh, gs[i] + up + 0.015 * Hh);
            return Math.min(y, lowest[i] + lim);
          }),
          6,
        ),
    Z = arr(n, () => W);
  if (!(reveal && moves)) for (let i = 0; i < n; i++) Y[i] = Math.min(Y[i], T.gy[i] + lim);
  contain(X, T.lo, T.hi, Z, 1, 0.07, 0.07);
  const B = bake(R, T, X, Y, Z, { fStop: o.fStop, seed: 53, sway: o.sway * 0.4 });
  B.info = {
    w: W,
    d: S.d,
    az: -S.yaw / D2R,
    pan,
    travel,
    moved: S.moved,
    split: !!split,
    turned,
    reveal,
    eye: S.C[1] - gm,
    drop,
    closer: G?.closer || 0,
    size:
      T.avg(
        arr(n, (i) => T.hi[i] - T.lo[i]),
        a,
        b,
      ) / W,
  };
  if (massif) {
    const m = R.P(...massif.top);
    B.info.summit = [0.5 + (m[0] - X[n - 1]) / W, 0.5 + (m[1] - Y[n - 1]) / Hh];
  }
  if (reveal && moves)
    return pullBack(K, a, b, B, G, o) || solveExit(K, a, b, Q, { ...o, back: 0, rise: 0 }, massif, open, L);
  return B;
}

const staged = (o, role) =>
  !!o &&
  (o.dist > 0 ||
    fin(o.height) ||
    !!o.truck ||
    !!o.dolly ||
    !!o.lift ||
    o.crop > 0 ||
    o.wCap > 0 ||
    o.foxSize > 0 ||
    fin(o.mark) ||
    (role === 'establish' && !!o.turn));

function solveStaged(K, a, b, Q, o, massif, role, endAt) {
  const exit = role === 'exit';
  const p0 = xz(K.at(a)),
    p1 = xz(K.at(b)),
    mid = mid2(p0, p1, exit ? 0.45 : 0.5),
    gm = K.ground(mid[0], mid[1]);
  const yaw0 = (Q?.yaw ?? (exit ? -10 : -12) * D2R) - (o.turn || 0) * D2R;
  let S0 = Q && !o.turn ? tripod(K, Q, mid, exit ? 5 : 8) : freeStand(K, mid, yaw0, Q?.d ?? o.d, Q?.eye ?? o.eye);
  const eye = fin(o.height) ? o.height : S0.C[1] - gm;
  let d = clamp(o.dist > 0 ? o.dist : S0.d, 3, 200),
    wSize = 0;
  if (o.foxSize > 0) {
    const S1 = { C: place(K, mid, yaw0, d, eye), yaw: yaw0, d },
      T1 = track(K, rigOn(K, S1, mid, 10, o.floor), a, b);
    wSize =
      clamp(
        T1.avg(
          arr(T1.n, (i) => T1.hi[i] - T1.lo[i]),
          a,
          b,
        ),
        0.5,
        1.3,
      ) / clamp(o.foxSize, 0.02, 0.5);
    if (!(o.dist > 0) && massif && o.reveal !== false) {
      const feet = feetOf(K, a, b),
        fl = clamp(o.floor, 0.03, 0.6),
        sk = o.crop > 0 ? -clamp(o.crop, 0, 0.6) : o.sky;
      const fits = (q) => {
        const c = place(K, mid, yaw0, q, eye),
          y = yaw0 + 0.5 * wrap(yawOf(massif.top[0] - c[0], massif.top[2] - c[2]) - yaw0);
        let g = 9;
        for (const f of feet) g = Math.min(g, elevOn(c, y, f));
        return tiltFit(g, elevOn(c, y, crestIn(massif, c, y, 15 * D2R)), fl, sk).h * 2 * q * ASP <= wSize;
      };
      let lo = 5,
        hi = 80;
      if (fits(lo)) {
        for (let k = 0; k < 14; k++) {
          const q = (lo + hi) / 2;
          if (fits(q)) lo = q;
          else hi = q;
        }
      }
      d = lo;
    }
  }
  const C =
    o.dist > 0 || wSize
      ? place(K, mid, yaw0, d, eye)
      : [S0.C[0], Math.max(gm + eye, K.ground(S0.C[0], S0.C[2]) + 0.3), S0.C[2]];
  const n = Math.max(4, Math.ceil((b - a) * HZ) + 1),
    tt = (i) => Math.min(b, a + i / HZ);
  const S = Array.from({ length: n }, (_, i) => K.at(tt(i)));
  const [fx, fz] = dirOf(yaw0),
    rx = -fz,
    rz = fx;
  const sg = (p1[0] - p0[0]) * rx + (p1[1] - p0[1]) * rz >= 0 ? 1 : -1;
  const side = clamp(o.truck || 0, -0.5 * d, 0.5 * d) * sg,
    fwd = clamp(o.dolly || 0, -0.5 * d, 0.5 * d),
    up = clamp(o.lift || 0, -5, 5);
  const ease = exit ? (u) => ((u = clamp(u, 0, 1)), 0.6 * u + 0.4 * (1 - (1 - u) * (1 - u))) : (u) => clamp(u, 0, 1);
  const off = (u) => {
    const k = u - 0.5;
    return [C[0] + (rx * side + fx * fwd) * k, C[1] + up * k, C[2] + (rz * side + fz * fwd) * k];
  };
  let raise = 0;
  for (let k = 0; k <= 8; k++) {
    const c = off(k / 8);
    raise = Math.max(raise, K.ground(c[0], c[2]) + 0.35 - c[1]);
  }
  const pos = (u) => {
    const c = off(u);
    c[1] += raise;
    return c;
  };
  const P = S.map((_, i) => pos(ease((tt(i) - a) / (b - a))));
  const Cm = pos(0.5);
  const floor = clamp(o.floor, 0.03, 0.6),
    crop = clamp(o.crop || 0, 0, 0.6),
    sky = crop > 0 ? -crop : o.sky;
  const held =
    !!massif &&
    o.reveal !== false &&
    Math.abs(wrap(yawOf(massif.top[0] - Cm[0], massif.top[2] - Cm[2]) - yaw0)) < 40 * D2R;
  const hMax = Math.tan((o.fovMax * D2R) / 2),
    hOf = (w) => w / ASP / 2 / d;
  let W0 = o.w,
    cap = o.wCap > 0 ? o.wCap : Infinity;
  if (o.size > 0) W0 = foxLen(K, { C: Cm, yaw: yaw0, d }, mid, a, b, W0, floor) / o.size;
  if (Q?.w > 0 && o.authored && !(o.size > 0)) W0 = Math.max(W0, Math.min(Q.w, 1 / o.least));
  if (wSize) {
    W0 = wSize;
    if (o.dist > 0) cap = Math.min(cap, wSize);
  }
  let yaw = yaw0,
    h = hOf(W0),
    pitch = 0,
    crest = null,
    hNeed = 0;
  for (let it = 0; it < 3; it++) {
    let g = 9;
    for (let i = 0; i < n; i++) g = Math.min(g, elevOn(P[i], yaw, [S[i].c[0], S[i].g, S[i].c[2]]));
    h = Math.max(hOf(W0), hNeed);
    if (held) {
      crest = crestIn(massif, Cm, yaw, Math.min(22 * D2R, Math.atan(h * ASP)));
      let s = -9;
      for (const i of [0, n - 1]) s = Math.max(s, elevOn(P[i], yaw, crest));
      if (s > g + 0.02) h = Math.max(h, tiltFit(g, s, floor, sky).h);
    }
    if (cap < Infinity) h = Math.min(h, hOf(cap));
    h = Math.min(h, hMax);
    pitch = g - Math.atan((2 * floor - 1) * h);
    if (it === 2) break;
    const [dx, dz] = dirOf(yaw),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch),
      hw = h * ASP;
    const tx = (c, x, y, z) => {
      const ex = x - c[0],
        ey = y - c[1],
        ez = z - c[2],
        f = ex * dx + ez * dz;
      return (-ex * dz + ez * dx) / Math.max(0.5, f * cp + ey * sp);
    };
    let lo = 9,
      hi = -9;
    for (let i = 0; i < n; i += 2) {
      const q = tx(P[i], S[i].c[0], S[i].g, S[i].c[2]),
        r = 0.5 / d;
      lo = Math.min(lo, q - r);
      hi = Math.max(hi, q + r);
    }
    const W = 2 * hw,
      xm = (lo + hi) / 2;
    let at = 0.5 - sg * (exit ? (o.ahead || 0) * 0.5 : o.behind);
    if (!exit && endAt != null) at = mix(at, clamp(endAt - (sg * 0.5 * (hi - lo)) / W + sg * o.match, 0.42, 0.58), 0.5);
    let xc = xm - (at - 0.5) * W,
      m = 0.2;
    if (held) {
      const mx = tx(Cm, ...massif.top);
      if (fin(o.mark)) {
        xc = mx - (o.mark - 0.5) * W;
        m = 0.12;
      } else xc = clamp(xc, mx - 0.2 * W, mx + 0.2 * W);
    }
    if (hi - lo > 0.84 * W && it === 0) hNeed = (hi - lo) / 0.8 / 2 / ASP;
    xc = fit(xc, lo, hi, W, m);
    yaw += Math.atan(xc * cp);
  }
  const [dx, dz] = dirOf(yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch),
    W = 2 * h * d * ASP,
    fovY = (2 * Math.atan(h)) / D2R;
  const F = smooth(
    arr(n, (i) => Math.hypot(S[i].c[0] - P[i][0], S[i].c[1] - P[i][1], S[i].c[2] - P[i][2])),
    5,
  );
  const at = (t) => {
    const c = pos(ease((t - a) / (b - a))),
      f = clamp((t - a) * HZ, 0, n - 1.0001),
      i = f | 0;
    return {
      position: c,
      target: [c[0] + dx * cp * d, c[1] + sp * d, c[2] + dz * cp * d],
      fovY,
      focusDist: mix(F[i], F[i + 1], f - i),
      fStop: o.fStop,
    };
  };
  const R = rigAt(K, { C: Cm, yaw, d }, pitch),
    T = track(K, R, a, b);
  const info = {
    staged: true,
    w: W,
    d,
    az: -yaw / D2R,
    pan: 0,
    moved: true,
    eye: Cm[1] - gm,
    truck: side * sg,
    dolly: fwd,
    lift: up,
    mm: 10.125 / h,
    size:
      T.avg(
        arr(T.n, (i) => T.hi[i] - T.lo[i]),
        a,
        b,
      ) / W,
    from: P[0],
    to: P[n - 1],
  };
  if (exit) info.reveal = held;
  if (massif) {
    const m = R.P(...massif.top);
    info.summit = [0.5 + m[0] / W, 0.5 + m[1] / (W / ASP)];
  }
  return { at, get: (t, c) => (c === 2 ? W : c === 3 ? d : 0), R, K: T, info };
}

function direct1(K, s, o) {
  const B = s.B,
    a = s.t0,
    b = s.t1,
    tm = (a + b) / 2,
    c0 = B.at(tm);
  let mx = 0,
    mz = 0,
    mg = 0;
  const n = 24;
  for (let i = 0; i < n; i++) {
    const q = K.at(mix(a, b, (i + 0.5) / n));
    mx += q.c[0] / n;
    mz += q.c[2] / n;
    mg += q.g / n;
  }
  if (o.pivot) {
    mx = o.pivot[0];
    mz = o.pivot[1];
    mg = K.ground(mx, mz);
  }
  const ease = (u) => {
    u = clamp(u, 0, 1);
    const k = o.ease ?? 0.3;
    return mix(u, mj(u), k);
  };
  const fStop = o.fStop ?? s.fStop;
  const focus = (p, f, t) => {
    const q = K.at(t).c;
    return Math.max(0.5, (q[0] - p[0]) * f[0] + (q[1] - p[1]) * f[1] + (q[2] - p[2]) * f[2]);
  };
  const unit = (v) => {
    const l = Math.hypot(...v) || 1;
    return v.map((x) => x / l);
  };
  const L3 = (p, q, u) => p.map((v, i) => mix(v, q[i], u));
  let at;
  if (o.position && o.target) {
    const e = o.to || {},
      fov = o.fovY ?? (o.mm ? (2 * Math.atan(10.125 / o.mm)) / D2R : c0.fovY);
    at = (t) => {
      const u = ease((t - a) / (b - a)),
        p = L3(o.position, e.position || o.position, u),
        g = L3(o.target, e.target || o.target, u);
      return {
        position: p,
        target: g,
        fovY: mix(fov, e.fovY ?? fov, u),
        focusDist: o.focusDist ?? focus(p, unit(g.map((v, i) => v - p[i])), t),
        fStop,
      };
    };
  } else {
    const rot = (o.turn || 0) * D2R,
      cs = Math.cos(rot),
      sn = Math.sin(rot);
    const R = (x, z) => [x * cs + z * sn, -x * sn + z * cs];
    const d0 = Math.hypot(c0.position[0] - mx, c0.position[2] - mz),
      d1 = o.dist ?? d0,
      k = d1 / d0;
    const dy = fin(o.eye) ? mg + o.eye - c0.position[1] : 0;
    const ty0 = Math.tan((c0.fovY * D2R) / 2);
    const zoom =
      (o.mm
        ? 10.125 / o.mm / ty0
        : fin(o.fovY)
          ? Math.tan((o.fovY * D2R) / 2) / ty0
          : fin(o.w)
            ? o.w / (2 * ty0 * d1 * ASP)
            : 1 / k) * (o.zoom || 1);
    const [vx, vz] = R((mx - c0.position[0]) / d0, (mz - c0.position[2]) / d0);
    const rx = -vz,
      rz = vx;
    const place = (c, u) => {
      const [px, pz] = R((c.position[0] - mx) * k, (c.position[2] - mz) * k);
      const m = u - 0.5,
        side = (o.truck || 0) * m,
        fwd = (o.dolly || 0) * m;
      return [mx + px + rx * side + vx * fwd, c.position[1] + dy + (o.lift || 0) * m, mz + pz + rz * side + vz * fwd];
    };
    const aim = (c, p) => {
      const f = unit(c.target.map((v, i) => v - c.position[i]));
      const dep = Math.max(1, (mx - c.position[0]) * f[0] + (mg - c.position[1]) * f[1] + (mz - c.position[2]) * f[2]);
      const g = c.position.map((v, i) => v + f[i] * dep),
        [gx, gz] = R(g[0] - mx, g[2] - mz);
      const G = [mx + gx, g[1], mz + gz],
        hold = o.hold ?? 1;
      if (hold < 1) {
        const P0 = place(c, 0.5);
        for (let i = 0; i < 3; i++) G[i] += (p[i] - P0[i]) * (1 - hold);
      }
      return G;
    };
    const dirOf = (yaw, pit) => [Math.sin(yaw) * Math.cos(pit), Math.sin(pit), -Math.cos(yaw) * Math.cos(pit)];
    const base = (t) => (o.lock ? c0 : B.at(t));
    const raw = (t, u) => {
      const c = base(t),
        p = place(c, u),
        G = aim(c, p),
        v = G.map((x, i) => x - p[i]);
      return {
        p,
        yaw: Math.atan2(v[0], -v[2]),
        pit: Math.atan2(v[1], Math.hypot(v[0], v[2])),
        ty: Math.tan((c.fovY * D2R) / 2) * zoom,
      };
    };
    const M0 = raw(tm, 0.5);
    let dp = (o.tilt || 0) * D2R;
    if (fin(o.feet)) {
      const el = Math.atan2(mg - M0.p[1], Math.hypot(mx - M0.p[0], mz - M0.p[2]));
      dp += el - Math.atan((2 * o.feet - 1) * M0.ty) - M0.pit;
    }
    const dyaw = Math.atan((o.shift || 0) * 2 * M0.ty * ASP);
    at = (t) => {
      const r = raw(t, ease((t - a) / (b - a))),
        f = dirOf(r.yaw - dyaw, r.pit + dp),
        D = Math.max(2, d1);
      return {
        position: r.p,
        target: r.p.map((v, i) => v + f[i] * D),
        fovY: (2 * Math.atan(r.ty)) / D2R,
        focusDist: o.focusDist ?? focus(r.p, f, t),
        fStop,
      };
    };
  }
  const c = at(tm),
    f = unit(c.target.map((v, i) => v - c.position[i])),
    d = Math.hypot(mx - c.position[0], mz - c.position[2]);
  const info = {
    ...B.info,
    direct: true,
    w: 2 * Math.tan((c.fovY * D2R) / 2) * d * ASP,
    d,
    eye: c.position[1] - mg,
    mm: 10.125 / Math.tan((c.fovY * D2R) / 2),
    bearing: Math.atan2(f[0], -f[2]) / D2R,
    pitch: Math.asin(f[1]) / D2R,
    from: at(a).position,
    to: at(b).position,
  };
  delete info.summit;
  return { ...B, at, info };
}

export const PRESETS = {
  c31: {
    stalk: { eye: 0.55, dist: 13, w: 3.5, feet: 0.26, fStop: 3.5, truck: 0.3 },
    hunt: { eye: 0.55, dist: 13, w: 2.6, feet: 0.16, fStop: 4 },
  },
};
const ROLES = ['establish', 'stalk', 'hunt', 'exit'];

const RIDE = new Set(['truck', 'dolly', 'lift', 'hold', 'ease', 'fStop', 'focusDist']);
const unit3 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const look = (yaw, pit) => [Math.sin(yaw) * Math.cos(pit), Math.sin(pit), -Math.cos(yaw) * Math.cos(pit)];
const angles = (p, g) => [
  Math.atan2(g[0] - p[0], -(g[2] - p[2])),
  Math.atan2(g[1] - p[1], Math.hypot(g[0] - p[0], g[2] - p[2])),
];
const tanOf = (c) => Math.tan((c.fovY * D2R) / 2);

function onScreen(p, yaw, pit, ty, q) {
  const f = look(yaw, pit),
    r = [Math.cos(yaw), 0, Math.sin(yaw)],
    u = [-Math.sin(yaw) * Math.sin(pit), Math.cos(pit), Math.cos(yaw) * Math.sin(pit)];
  const v = [q[0] - p[0], q[1] - p[1], q[2] - p[2]],
    z = Math.max(0.05, v[0] * f[0] + v[1] * f[1] + v[2] * f[2]);
  return [
    0.5 + (0.5 * (v[0] * r[0] + v[2] * r[2])) / z / (ty * ASP),
    0.5 + (0.5 * (v[0] * u[0] + v[1] * u[1] + v[2] * u[2])) / z / ty,
  ];
}

function directOf(L, opt, Q) {
  const A = L?.meta?.direct || L?.direct || {},
    B = opt.direct || {},
    all = { ...A, ...B },
    out = {};
  for (const role of ROLES) {
    const id = Q[role]?.id,
      pick = (S) => S[role] ?? (id != null ? S[id] : undefined);
    const a = pick(A),
      b = pick(B);
    let o = a && b && typeof a === 'object' && typeof b === 'object' ? { ...a, ...b } : (b ?? a);
    if (o === false) continue;
    const name = (o && o.preset) ?? all.preset,
      P = PRESETS[name]?.[role];
    if (!o && !P) continue;
    o = { ...(P || {}), ...(typeof o === 'object' ? o : {}) };
    const own = { ...(typeof a === 'object' ? a : {}), ...(typeof b === 'object' ? b : {}) };
    if (P && (own.mm || fin(own.fovY)) && !fin(own.w)) delete o.w;
    if (P && own.position) o = { fStop: P.fStop, ...own };
    if (o.compat ?? all.compat) o.compat = true;
    else if (!(o.free ?? all.free) && !P && Object.keys(o).every((k) => RIDE.has(k))) o.ride = true;
    out[role] = o;
  }
  return out;
}

function freeWide(K, a, b, S, W, floor, follow, fStop) {
  const R = rigOn(K, S, mid2(xz(K.at(a)), xz(K.at(b))), W, floor),
    T = track(K, R, a, b),
    n = T.n;
  const P = followPath(K, R, n, a, 0.6),
    xm = (P[0] + P[n - 1]) / 2,
    k = clamp(follow || 0, 0, 1.5);
  const X = arr(n, (i) => xm + k * (P[i] - xm));
  const y = T.avg(T.gy, a, b) + ((0.5 - floor) * W) / ASP;
  const B = bake(
    R,
    T,
    X,
    arr(n, () => y),
    arr(n, () => W),
    { fStop, seed: 7, sway: 0 },
  );
  B.info = { w: W, d: S.d, pan: Math.abs(X[n - 1] - X[0]) };
  return B;
}

function calmHold(K, a, b, S, W, floor, o, fStop) {
  const R = rigOn(K, S, mid2(xz(K.at(a)), xz(K.at(b))), W, floor),
    T = track(K, R, a, b),
    n = T.n;
  const [u0, u1] = o.hold || [0.15, 0.75],
    h0 = mix(a, b, u0),
    h1 = mix(a, b, u1);
  const rest = (T.avg(T.lo, h0, h1) + T.avg(T.hi, h0, h1)) / 2 - ((o.at ?? 0.5) - 0.5) * W;
  const sig = (o.lag ?? 0.5) * HZ,
    pad = Math.ceil(sig * 2.5);
  const raw = arr(n + 2 * pad, (j) => {
    const c = K.at(clamp(a + (j - pad) / HZ, 0, K.dur)).c;
    return R.P(c[0], c[1], c[2])[0];
  });
  const P = smooth(raw, sig).slice(pad, pad + n),
    p0 = T.avg(P, h0, h1),
    dead = o.dead ?? 0.08,
    k = o.follow ?? 0.5;
  const soft = (v) => {
    const m = Math.abs(v);
    return Math.sign(v) * (m < 2 * dead ? (m * m) / (4 * dead) : m - dead);
  };
  const X = arr(n, (i) => rest + k * soft(P[i] - p0));
  if (o.room > 0)
    contain(
      X,
      T.lo,
      T.hi,
      arr(n, () => W),
      1,
      o.room,
      o.room,
    );
  const y = T.avg(T.gy, h0, h1) + ((0.5 - floor) * W) / ASP;
  const B = bake(
    R,
    T,
    X,
    arr(n, () => y),
    arr(n, () => W),
    { fStop, seed: 7, sway: 0 },
  );
  B.info = { w: W, d: S.d, pan: Math.abs(X[n - 1] - X[0]), calm: true };
  return B;
}

function direct(K, s, o, E, Q, L, events, list) {
  const role = s.role,
    a = s.t0,
    b = s.t1,
    tm = (a + b) / 2,
    len = b - a,
    M = K.M;
  const wide = role === 'establish' || role === 'exit';
  let mx = 0,
    mz = 0,
    mg = 0;
  const N = 24;
  for (let i = 0; i < N; i++) {
    const q = K.at(mix(a, b, (i + 0.5) / N));
    mx += q.c[0] / N;
    mz += q.c[2] / N;
    mg += q.g / N;
  }
  const pv = o.pivot || o.at;
  if (pv) {
    mx = pv[0];
    mz = pv[1];
    mg = K.ground(mx, mz);
  }
  const PV = [mx, mg, mz];
  const [s0, s1] = Array.isArray(o.over) ? o.over : [0, 1];
  const ease = (u) => {
    u = clamp((u - s0) / Math.max(1e-3, s1 - s0), 0, 1);
    const k = o.ease ?? 0.3;
    return mix(u, mj(u), k);
  };
  const fStop = o.fStop ?? s.fStop;
  const focus = (p, f, t) => {
    const q = K.at(t).c;
    return Math.max(0.5, (q[0] - p[0]) * f[0] + (q[1] - p[1]) * f[1] + (q[2] - p[2]) * f[2]);
  };
  const L3 = (p, q, u) => p.map((v, i) => mix(v, q[i], u));
  const tyOf = (e, d) =>
    e.mm ? 10.125 / e.mm : fin(e.fovY) ? Math.tan((e.fovY * D2R) / 2) : fin(e.w) ? e.w / (2 * d * ASP) : null;
  const side = o.truck || 0,
    fwd = o.dolly || 0,
    up = o.lift || 0;
  let at,
    B,
    info = {};
  const own5 = role === 'hunt' && !fin(o.feet) && E.floor !== EDIT.hunt.floor;
  const operate = (S, W, floor) => {
    if (role === 'hunt') {
      const ho = {
        ...E,
        fixed: true,
        w: W,
        floorHold: floor,
        sway: o.sway ?? 0,
        leadHold: o.lead ?? E.leadHold,
        settleHold: o.settle ?? E.settleHold,
        paceHold: o.pace ?? E.paceHold,
        panHold: o.lock ? 0 : fin(o.pan) ? o.pan : undefined,
        riseHold: o.lock || o.rise === false ? false : true,
        levelHold: !!o.level,
        fromHold: o.from ?? (E.from !== EDIT.hunt.from ? E.from : E.fromHold),
        restHold: o.rest ?? (E.rest !== EDIT.hunt.rest ? E.rest : E.restHold),
      };
      if (fin(o.feet) || fin(o.pitch) || fin(o.horizon)) {
        ho.tiltMax = 0;
        ho.floorSet = true;
      } else if (own5) {
        ho.floorSet = true;
        ho.spend = true;
      }
      return steadyHunt(K, a, b, ho, S, null);
    }
    if (role === 'stalk') {
      const so = {
        ...E,
        stand: S,
        fixed: true,
        track: true,
        w: W,
        floor,
        follow: o.lock ? 0 : (o.follow ?? 0.85),
        room: o.room ?? 0.06,
        sway: o.sway ?? 0,
        shed: o.shed,
        lag: o.lag,
      };
      return solveStalk(K, a, b, Q, so, L, events, list);
    }
    if (o.calm && !o.lock) return calmHold(K, a, b, S, W, floor, o.calm === true ? {} : o.calm, fStop);
    return freeWide(K, a, b, S, W, floor, o.lock ? 0 : (o.follow ?? 0), fStop);
  };
  if (o.position && o.target) {
    const e = o.to || {},
      d = Math.max(1, Math.hypot(mx - o.position[0], mz - o.position[2]));
    const t0 = tyOf(o, d) ?? (s.B ? tanOf(s.B.at(tm)) : 0.3),
      fov = o.fovY ?? (2 * Math.atan(t0)) / D2R;
    const t1 = tyOf(e, d),
      fov1 = e.fovY ?? (t1 ? (2 * Math.atan(t1)) / D2R : fov);
    const [y0] = angles(o.position, o.target),
      [vx, vz] = dirOf(y0),
      rx = -vz,
      rz = vx;
    const mv = [rx * side + vx * fwd, up, rz * side + vz * fwd],
      hold = o.hold ?? 1;
    let X = null;
    if (!o.lock && (fin(o.pan) ? o.pan > 0 : o.pan === true || o.follow > 0)) {
      const [, p0] = angles(o.position, o.target),
        W = 2 * t0 * d * ASP;
      const R = rigAt(K, { C: o.position, yaw: y0, d }, p0),
        T = track(K, R, a, b);
      if (role === 'hunt') {
        const tPre = Math.max(a, M.push - 1),
          xa = T.avg(T.x, tPre, M.push),
          xb = T.avg(T.x, M.impact, M.impact + 0.4);
        const pan = (fin(o.pan) ? o.pan : Math.max(0, Math.abs(xb - xa) - 0.36 * W)) * (xb >= xa ? 1 : -1);
        const m0 = Math.max(a, M.push - (o.lead ?? E.leadHold)),
          m1 = M.impact + (o.settle ?? E.settleHold);
        X = arr(T.n, (i) => pan * (evenPan((T.T(i) - m0) / (m1 - m0)) - 0.5));
        info = { pan: Math.abs(pan), m0, m1, steady: true };
      } else {
        const P = followPath(K, R, T.n, a, role === 'stalk' ? 0.28 : 0.6),
          xm = P[T.I(tm)];
        X = arr(T.n, (i) => (o.follow || 0) * (P[i] - xm));
        info = { pan: Math.abs(X[T.n - 1] - X[0]) };
      }
      B = { R, K: T, get: (t, c) => (c === 0 ? X[T.I(t)] : c === 2 ? W : 0) };
    }
    at = (t) => {
      const u = ease((t - a) / len),
        m = u - 0.5;
      let p = L3(o.position, e.position || o.position, u),
        g = L3(o.target, e.target || o.target, u);
      if (side || fwd || up) {
        p = p.map((v, i) => v + mv[i] * m);
        g = g.map((v, i) => v + mv[i] * m * (1 - hold));
      }
      if (X) {
        const f = clamp((t - a) * HZ, 0, X.length - 1.0001),
          i = f | 0,
          [y, pt] = angles(p, g),
          l = Math.hypot(g[0] - p[0], g[1] - p[1], g[2] - p[2]),
          v = look(y + Math.atan(mix(X[i], X[i + 1], f - i) / d), pt);
        g = p.map((c, k) => c + v[k] * l);
      }
      return {
        position: p,
        target: g,
        fovY: mix(fov, fov1, u),
        focusDist: o.focusDist ?? focus(p, unit3(g.map((v, i) => v - p[i])), t),
        fStop,
      };
    };
    info.exact = true;
  } else {
    const p0 = xz(K.at(a)),
      p1 = xz(K.at(b));
    const mid =
      role === 'hunt'
        ? mid2(xz(K.at(M.push - 0.1)), xz(K.at(M.impact + 0.2)))
        : role === 'stalk'
          ? mid2(xz(K.at(clamp(M.check, a, b))), p1)
          : mid2(p0, p1, role === 'exit' ? 0.45 : 0.5);
    const S0 = Q
      ? tripod(K, Q, mid, role === 'hunt' ? 2.5 : role === 'stalk' ? 4 : role === 'exit' ? 5 : 8)
      : freeStand(K, mid, (role === 'hunt' ? -8 : role === 'stalk' ? -4 : -10) * D2R, E.d, E.eye ?? 1);
    const d0 = Math.max(0.5, Math.hypot(S0.C[0] - mx, S0.C[2] - mz)),
      d1 = Math.max(0.5, o.dist ?? d0);
    let yaw = yawOf(mx - S0.C[0], mz - S0.C[2]);
    if (fin(o.az)) yaw = -o.az * D2R;
    else if (fin(o.bearing)) yaw = o.bearing * D2R;
    yaw -= (o.turn || 0) * D2R;
    const [vx, vz] = dirOf(yaw),
      rx = -vz,
      rz = vx;
    const eye = fin(o.eye) ? o.eye : !wide && fin(E.eye) ? E.eye : null;
    const C = [mx - vx * d1, eye != null ? mg + eye : S0.C[1], mz - vz * d1];
    let ty = tyOf(o, d1);
    const given = ty != null;
    if (!given) {
      let W =
        role === 'hunt'
          ? E.w !== EDIT.hunt.w
            ? E.w
            : Math.max(E.w, E.wHold || 0)
          : role === 'stalk'
            ? E.w
            : Q?.w > 0
              ? Q.w
              : E.w;
      if (wide) {
        const T0 = track(K, rigOn(K, { C, yaw, d: d1 }, mid, W, 0.2), a, b),
          fl = clamp(
            T0.avg(
              arr(T0.n, (i) => T0.hi[i] - T0.lo[i]),
              a,
              b,
            ),
            0.65,
            1.3,
          );
        W = Math.min(W, fl / (o.least ?? 0.07));
      }
      ty = W / (2 * d1 * ASP);
    }
    if (o.size > 0 && !given) {
      const T0 = track(K, rigOn(K, { C, yaw, d: d1 }, mid, 10, 0.2), a, b);
      ty =
        clamp(
          T0.avg(
            arr(T0.n, (i) => T0.hi[i] - T0.lo[i]),
            a,
            b,
          ),
          0.5,
          1.3,
        ) /
        o.size /
        (2 * d1 * ASP);
    }
    ty = clamp(ty * (o.zoom || 1), Math.tan(0.9 * D2R), Math.tan(55 * D2R));
    const W = 2 * ty * d1 * ASP;
    const floor = fin(o.feet)
      ? clamp(o.feet, 0, 0.8)
      : role === 'hunt'
        ? own5
          ? E.floor
          : E.floorHold
        : role === 'stalk'
          ? E.floor
          : 0.2;
    B = operate({ C, yaw, d: d1, moved: true }, W, floor);
    info = { ...B.info };
    const c0 = B.at(tm),
      base = (t) => (o.lock ? c0 : B.at(t));
    const [yawM] = angles(c0.position, c0.target);
    const cr = role === 'hunt' && !o.lock && info.rise > 0.005 ? B.at(Math.max(a, (info.m0 ?? tm) - 0.5)) : c0,
      pitM = angles(cr.position, cr.target)[1];
    let dp = (o.tilt || 0) * D2R;
    const el = Math.atan2(mg - C[1], d1);
    if (fin(o.pitch)) dp += o.pitch * D2R - pitM;
    else if (fin(o.horizon)) dp += -Math.atan((2 * o.horizon - 1) * ty) - pitM;
    else if (fin(o.feet)) dp += el - Math.atan((2 * o.feet - 1) * ty) - pitM;
    let dyaw = -Math.atan((o.shift || 0) * 2 * ty * ASP);
    if (fin(o.x)) {
      let y = yawM;
      for (let i = 0; i < 5; i++)
        y +=
          (Math.atan((onScreen(C, y, pitM + dp, ty, PV)[0] - 0.5) * 2 * ty * ASP) -
            Math.atan((o.x - 0.5) * 2 * ty * ASP)) /
          Math.max(0.5, Math.cos(pitM + dp));
      dyaw += wrap(y - yawM);
      if (fin(o.feet) && !fin(o.pitch) && !fin(o.horizon))
        for (let i = 0; i < 3; i++)
          dp += Math.atan((onScreen(C, y, pitM + dp, ty, PV)[1] - 0.5) * 2 * ty) - Math.atan((o.feet - 0.5) * 2 * ty);
    }
    const hold = o.hold ?? 1,
      far = o.holdAt > 0 ? o.holdAt : null;
    const e = o.to || {},
      ty1 = tyOf(e, d1) ?? (e.zoom ? ty * e.zoom : ty);
    const sweep = (e.bearing || 0) * D2R,
      tilt1 = (e.tilt || 0) * D2R;
    at = (t) => {
      const u = ease((t - a) / len),
        m = u - 0.5,
        c = base(t);
      let [y, pt] = angles(c.position, c.target);
      const f = look(y, pt),
        dep = far ?? Math.max(1, (mx - C[0]) * f[0] + (mg - C[1]) * f[1] + (mz - C[2]) * f[2]);
      const off = [(rx * side + vx * fwd) * m, up * m, (rz * side + vz * fwd) * m],
        p = [C[0] + off[0], C[1] + off[1], C[2] + off[2]];
      if (side || fwd || up)
        [y, pt] = angles(
          p,
          [0, 1, 2].map((i) => C[i] + f[i] * dep + off[i] * (1 - hold)),
        );
      const v = look(y + dyaw + sweep * u, pt + dp + tilt1 * u),
        D = Math.max(2, d1),
        tt = ty1 === ty ? ty : mix(ty, ty1, u);
      return {
        position: p,
        target: [p[0] + v[0] * D, p[1] + v[1] * D, p[2] + v[2] * D],
        fovY: (2 * Math.atan(tt)) / D2R,
        focusDist: o.focusDist ?? focus(p, v, t),
        fStop,
      };
    };
  }
  const c = at(tm),
    [yb, pb] = angles(c.position, c.target),
    d = Math.max(0.5, Math.hypot(mx - c.position[0], mz - c.position[2])),
    ty = tanOf(c);
  if (!B) {
    const R = rigAt(K, { C: c.position, yaw: yb, d }, pb),
      T = track(K, R, a, b),
      W = 2 * ty * d * ASP;
    B = { R, K: T, get: (t, k) => (k === 2 ? W : 0) };
  }
  let x0 = 9,
    x1 = -9,
    f0 = 9,
    f1 = -9,
    sz = 0,
    cnt = 0;
  for (let i = 0; i <= 12; i++) {
    const t = mix(a, b - 0.02, i / 12),
      q = K.at(t),
      k = at(t),
      [y, p] = angles(k.position, k.target),
      tt = tanOf(k);
    const [u, v] = onScreen(k.position, y, p, tt, [q.c[0], q.g, q.c[2]]);
    x0 = Math.min(x0, u);
    x1 = Math.max(x1, u);
    f0 = Math.min(f0, v);
    f1 = Math.max(f1, v);
    if (i % 3 === 0) {
      const P = K.cloud(t);
      let lo = 9,
        hi = -9;
      for (let j = 0; j < P.length; j += 4) {
        const w = onScreen(k.position, y, p, tt, [P[j], P[j + 1], P[j + 2]])[0];
        lo = Math.min(lo, w);
        hi = Math.max(hi, w);
      }
      sz += hi - lo + 0.04 / (2 * tt * d * ASP);
      cnt++;
    }
  }
  delete info.vista;
  delete info.moved;
  const out = {
    ...info,
    direct: true,
    w: 2 * ty * d * ASP,
    d,
    eye: c.position[1] - mg,
    mm: 10.125 / ty,
    bearing: yb / D2R,
    az: -wrap(yawOf(mx - c.position[0], mz - c.position[2])) / D2R,
    pitch: pb / D2R,
    horizon: 0.5 - (0.5 * Math.tan(pb)) / ty,
    pivot: PV,
    truck: side,
    dolly: fwd,
    lift: up,
    from: at(a).position,
    to: at(b).position,
    size: sz / cnt,
    foxX: [x0, x1],
    feet: [f0, f1],
  };
  const warn = [];
  if (x0 < 0.03 || x1 > 0.97 || f0 < 0 || f1 > 1) warn.push('fox leaves the frame');
  if (wide && out.size < 0.055) warn.push('fox under 5.5% of the width');
  if (role === 'hunt' && (fin(o.feet) || fin(o.pitch) || fin(o.horizon) || o.tilt) && !info.exact) {
    let top = -9;
    for (let i = -3; i <= 3; i++) {
      const t = M.apex + i * 0.05,
        k = at(t),
        [y, p] = angles(k.position, k.target),
        P = K.cloud(t);
      for (let j = 0; j < P.length; j += 4)
        top = Math.max(top, onScreen(k.position, y, p, tanOf(k), [P[j], P[j + 1] + 0.5 * P[j + 3], P[j + 2]])[1]);
    }
    out.headroom = 1 - top;
    if (top > 1) warn.push('leap leaves the top of the frame');
  }
  for (const q of [out.from, out.to])
    if (q[1] < K.ground(q[0], q[2]) + 0.15) {
      warn.push('camera under 0.15 m above ground');
      break;
    }
  if (warn.length) out.warn = warn;
  return { ...B, at, info: out };
}

function glideOver(K, role, a, b, B, o, fStop) {
  if (!o.truck && !o.dolly && !o.lift) return B;
  const D = direct1(
    K,
    { role, t0: a, t1: b, B, fStop },
    { truck: o.truck, dolly: o.dolly, lift: o.lift, hold: o.hold, ease: o.ease },
  );
  Object.assign(D.info, { truck: o.truck || 0, dolly: o.dolly || 0, lift: o.lift || 0 });
  return D;
}

export function solve(K, L, opt = {}, events = [], list = null) {
  const plan = solveBase(K, L, opt, events, list),
    E = opt.edit || L?.meta?.edit;
  const i = plan.shots.findIndex((s) => s.role === 'hunt');
  if (!E || i < 0) return plan;
  try {
    const s = plan.shots[i],
      Q = readLayout(L),
      o = { sway: EDIT.sway, ...EDIT.exit, ...(opt.exit || {}) };
    const a = E.listen ? snap(clamp(K.M.push + (E.before ?? -0.5), s.t0 + 0.8, K.M.push)) : s.t0;
    const b = E.catch ? snap(clamp(K.M.impact + (E.after ?? 0.9), K.M.impact + 0.3, s.t1 - 0.8)) : s.t1;
    const beats = (t0, t1) => K.beats.filter((e) => e.t1 > t0 + 0.05 && e.t0 < t1 - 0.05).map((e) => e.id);
    const mk = (id, t0, t1) => {
      const d = { ...E[id] },
        q = { role: d.as || 'exit', t0, t1, fStop: d.fStop ?? 4.5, B: null };
      const B = direct(K, q, d, { ...o, ...(EDIT[q.role] || {}) }, Q.hunt, L, [], null);
      return { role: id, id, beats: beats(t0, t1), t0, t1, fStop: q.fStop, B, q: { ...(s.q || {}), id } };
    };
    const mid = { ...s, t0: a, t1: b, beats: beats(a, b), B: { ...s.B, at: (t) => s.B.at(clamp(t, a, b)) } };
    const own = E.useAlt && E.alt ? E.alt : E.hunt;
    if (own) {
      const d = { ...directOf(L, opt, Q).hunt, ...own };
      mid.B = direct(
        K,
        { role: 'hunt', t0: a, t1: b, fStop: s.fStop, B: null },
        d,
        { sway: EDIT.sway, ...EDIT.hunt, ...(opt.hunt || {}) },
        Q.hunt,
        L,
        [],
        null,
      );
      if (fin(own.fStop)) mid.fStop = own.fStop;
    }
    plan.shots.splice(
      i,
      1,
      ...(E.listen ? [mk('listen', s.t0, a)] : []),
      mid,
      ...(E.catch ? [mk('catch', b, s.t1)] : []),
    );
  } catch (e) {
    console.warn('[camera] split failed', e);
  }
  return plan;
}
function solveBase(K, L, opt = {}, events = [], list = null) {
  const Q = readLayout(L),
    ALL = directOf(L, opt, Q),
    DIR = {};
  for (const k in ALL) if (!ALL[k].ride) DIR[k] = ALL[k];
  let plan;
  try {
    plan = solveAll(K, L, opt, events, list, DIR);
  } catch (e) {
    if (!Object.keys(DIR).length) throw e;
    console.warn('[camera] direct settings failed, using the solved cameras', e);
    plan = solve0(K, L, opt, events, list, {});
  }
  for (const s of plan.shots) {
    const o = ALL[s.role];
    if (!o?.ride) continue;
    s.B = direct1(K, s, o);
    Object.assign(s.B.info, { truck: o.truck || 0, dolly: o.dolly || 0, lift: o.lift || 0 });
    if (fin(o.fStop)) s.fStop = o.fStop;
  }
  return plan;
}
function solveAll(K, L, opt, events, list, DIR) {
  if (Object.values(DIR).some((d) => d.compat)) {
    const still = { truck: 0, dolly: 0, lift: 0 };
    const plan = solve0(
      K,
      L,
      {
        ...opt,
        hunt: { ...(opt.hunt || {}), ...still, steady: false },
        stalk: { ...(opt.stalk || {}), ...still, track: false },
      },
      events,
      list,
      {},
    );
    for (const s of plan.shots) {
      const o = DIR[s.role];
      if (o) {
        s.B = o.compat ? direct1(K, s, o) : s.B;
        if (fin(o.fStop)) s.fStop = o.fStop;
      }
    }
    if (Object.values(DIR).every((d) => d.compat)) return plan;
    const p2 = solve0(K, L, opt, events, list, Object.fromEntries(Object.entries(DIR).filter(([, d]) => !d.compat)));
    p2.shots = p2.shots.map((s, i) => (DIR[s.role]?.compat ? plan.shots[i] : s));
    return p2;
  }
  return solve0(K, L, opt, events, list, DIR);
}

function solve0(K, L, opt, events, list, DIR) {
  const o = { ...EDIT, ...opt };
  for (const k of ['establish', 'stalk', 'hunt', 'exit', 'three'])
    o[k] = { sway: o.sway, ...EDIT[k], ...(opt[k] || {}) };
  const H = (x, z) => {
    const h = L?.height ? L.height(x, z) : 0;
    return fin(h) ? h : 0;
  };
  const ed = editOf(K.M, K.dur, o),
    Q = readLayout(L),
    massif = DIR.establish && DIR.exit ? null : findMassif(L || {}, H, Q);
  const dir = (role, a, b) => {
    const s = { role, t0: a, t1: b, fStop: o[role].fStop, B: null },
      D = DIR[role];
    if (D.position && D.target && !D.mm && !fin(D.fovY) && !fin(D.w))
      s.B = {
        at: () => ({
          fovY: Q[role]?.w
            ? (2 * Math.atan(Q[role].w / ASP / 2 / Q[role].d)) / D2R
            : (2 * Math.atan(o[role].w / ASP / 2 / o[role].d)) / D2R,
        }),
      };
    return direct(K, s, D, o[role], Q[role], L, events, list);
  };
  const shots = [];
  for (let i = ed.roles.length - 2; i >= 0; i--) {
    const role = ed.roles[i],
      a = ed.cuts[i],
      b = ed.cuts[i + 1],
      q = Q[role];
    const nx = shots[0]?.B,
      endAt = nx ? clamp(0.5 + (nx.K.x[0] - nx.get(nx.K.a, 0)) / nx.get(nx.K.a, 2), 0.3, 0.7) : null;
    const B = DIR[role]
      ? dir(role, a, b)
      : role === 'establish'
        ? staged(o.establish, role)
          ? solveStaged(K, a, b, q, o.establish, massif, role, endAt)
          : solveOpen(K, a, b, q, o.establish, massif, endAt)
        : role === 'stalk'
          ? glideOver(K, role, a, b, solveStalk(K, a, b, q, o.stalk, L, events, list), o.stalk, o.stalk.fStop)
          : glideOver(K, role, a, b, solveHunt(K, a, b, q, o.hunt, L || {}, H), o.hunt, o.hunt.fStop);
    shots.unshift({ role, a, b, B });
  }
  const O = shots[0].B,
    tm = (shots[0].a + shots[0].b) / 2;
  const open = {
    Q: Q.establish,
    yaw: O.R.yaw,
    mark: massif ? 0.5 + (O.R.P(...massif.top)[0] - O.get(tm, 0)) / O.get(tm, 2) : 0.4,
  };
  const k = ed.roles.length - 1;
  shots.push({
    role: 'exit',
    a: ed.cuts[k],
    b: ed.cuts[k + 1],
    B: DIR.exit
      ? dir('exit', ed.cuts[k], ed.cuts[k + 1])
      : staged(o.exit, 'exit')
        ? solveStaged(K, ed.cuts[k], ed.cuts[k + 1], Q.exit, o.exit, massif, 'exit')
        : solveExit(K, ed.cuts[k], ed.cuts[k + 1], Q.exit, o.exit, massif, open, L),
  });
  const out = shots.map(({ role, a, b, B }) => {
    const q = Q[role],
      beats = K.beats.filter((e) => e.t1 > a + 0.05 && e.t0 < b - 0.05).map((e) => e.id);
    if (role === 'establish') beats.unshift('establish');
    return {
      role,
      id: q?.id || role,
      beats,
      t0: a,
      t1: b,
      fStop: fin(DIR[role]?.fStop) ? DIR[role].fStop : o[role].fStop,
      B,
      q: q?.q,
    };
  });
  return { cut: { t0: ed.cuts[0], t1: ed.cuts[ed.cuts.length - 1] }, shots: out, M: K.M, massif };
}
