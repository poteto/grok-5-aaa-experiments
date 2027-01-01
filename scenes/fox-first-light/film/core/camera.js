import { shots as LAYOUT_SHOTS, CUT, OLD_T0, meta, vec3, warn } from './layout.js';
import { canonBeat } from '../../engine/timeline.js';
import { TIMELINE } from '../../world/staging.js';

export const SENSOR_HEIGHT_MM = 20.25;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const snap = (t) => Math.round(t * 60) / 60;
const ease = (u) => u * u * (3 - 2 * u);

const OLD = [
  ['stalk', 0, 4.5],
  ['listen', 4.5, 6.82],
  ['crouch', 6.82, 7.23],
  ['pounce', 7.23, 7.95],
  ['impact', 7.95, 8.65],
  ['catch', 8.65, 10.46],
  ['shake', 10.46, 11.38],
  ['handle', 11.38, 12],
  ['exit', 12, 15],
];
const STATIC = [
  ['stalk', 0, 7.3],
  ['listen', 7.3, 9.62],
  ['crouch', 9.62, 10.03],
  ['pounce', 10.03, 10.75],
  ['impact', 10.75, 11.45],
  ['catch', 11.45, 13.26],
  ['shake', 13.26, 14.18],
  ['handle', 14.18, 14.8],
  ['exit', 14.8, 20],
].map(([id, t0, t1]) => ({ id, t0, t1 }));

const FALLBACK = [
  {
    id: 'establish',
    beats: ['establish'],
    t0: 0,
    t1: 2,
    position: [30, 14, 40],
    target: [-20, 0, -60],
    fovY: 40,
    fStop: 11,
  },
  {
    id: 'stalk',
    beats: ['stalk'],
    t0: 2,
    t1: 4.5,
    position: [-2.6, 0.6, 12],
    target: [-1.5, 0.45, -0.1],
    fovY: 10,
    fStop: 4,
  },
  {
    id: 'hunt',
    beats: ['listen', 'crouch', 'pounce', 'impact', 'catch', 'shake', 'handle'],
    t0: 4.5,
    t1: 12,
    position: [-0.6, 0.55, 13],
    target: [-0.6, 0.4, 0.1],
    fovY: 6.5,
    fStop: 4.5,
  },
  {
    id: 'leave',
    beats: ['exit'],
    t0: 12,
    t1: 15,
    position: [0.5, 0.9, 14],
    target: [2.5, 0.5, -0.5],
    fovY: 14,
    fStop: 5.6,
  },
];

const state = {
  moments: null,
  shots: [],
  src: null,
  clock: null,
  track: null,
  ground: () => 0,
  hook: null,
  beats: STATIC,
  establish: null,
  window: { ...CUT },
};
export const cameraState = state;

const beatList = (b) =>
  (b == null ? [] : Array.isArray(b) ? b : String(b).split(/[\s,+|]+/)).filter(Boolean).map(String);
const canon = (id) => {
  const c = canonBeat(id);
  return c === 'dig'
    ? 'emerge'
    : /^(establ|vista|aerial|landscape|scene|opener|overview|panorama)/i.test(id)
      ? 'establish'
      : c;
};
const findBeat = (L, id) =>
  L.find((b) => b.id === id) ||
  L.find((b) => canon(b.id) === canon(id)) ||
  (canon(id) === 'rest' ? L.find((b) => canon(b.id) === 'handle') : null);

export const fovDeg = (v, d = 20) => {
  v = +v;
  if (!(v > 0)) return d;
  return v < 1.75 ? (v * 180) / Math.PI : Math.min(v, 120);
};

function plan(src, beats, clock) {
  const W = state.window;
  let S = src.map((q, i) => ({
    q,
    i,
    id: String(q.id ?? 'shot' + i),
    beats: beatList(q.beats ?? q.beat),
    a: +q.t0,
    b: +q.t1,
  }));
  S = S.filter((s) => vec3(s.q.position) || typeof s.q.position === 'function' || s.q.camera || s.q.keys);
  if (!S.length) return plan(FALLBACK, beats, 'film');
  const timed = S.every((s) => Number.isFinite(s.a) && Number.isFinite(s.b) && s.b > s.a);
  if (timed) S.sort((p, q) => p.a - q.a);
  const isEst = (s) =>
    s.beats.length
      ? canon(s.beats[0]) === 'establish'
      : canon(s.id) === 'establish' || (s === S[0] && /^wide/i.test(s.id));
  const byBeat = (t) => {
    if (t <= 0) return t + OLD_T0;
    if (t >= 15) return (findBeat(beats, 'exit')?.t0 ?? 14.8) + (t - 12);
    const o = OLD.find((q) => t >= q[1] && t < q[2]),
      b = o && findBeat(beats, o[0]);
    if (!b) return t + OLD_T0;
    const u = (t - o[1]) / (o[2] - o[1]);
    if (o[0] === 'stalk') return b.t1 - (o[2] - t);
    if (o[0] === 'exit') return b.t0 + (t - o[1]);
    return b.t0 + u * (b.t1 - b.t0);
  };
  for (const s of S) {
    s.est = isEst(s);
    s.span = s.beats
      .filter((b) => canon(b) !== 'establish')
      .map((b) => findBeat(beats, b))
      .filter(Boolean);
  }
  const stalkEnd = findBeat(beats, 'stalk')?.t1 ?? 7.3;
  let mode = clock || meta.clock || 'film';
  if (mode === 'film' && timed && S[S.length - 1].b > 17.5 && !clock && !meta.clock) {
    mode = 'scene';
    warn('shot times run past 17.5 s; read on the scene clock');
  }
  const toScene = (t) => (mode === 'scene' ? t : t + OLD_T0);
  const cuts = [W.t0];
  for (let k = 1; k < S.length; k++) {
    const p = S[k - 1],
      s = S[k];
    let c;
    if (mode === 'scene' || mode === 'exact') c = timed ? toScene(s.a) : s.span[0]?.t0;
    else if (p.est && !s.est) {
      const first = s.span[0];
      if (!timed) c = first && canon(first.id) !== 'stalk' ? first.t0 : W.t0 + OLD_T0;
      else {
        c =
          S[0].a > -0.5 && s.a < 4.4
            ? W.t0 + Math.max(s.a - S[0].a, 2.5)
            : Math.max(byBeat(s.a), W.t0 + Math.min(s.a - S[0].a, 2.5));
        if (c < stalkEnd && c > stalkEnd - 1.2 && s.a < 4.4) c = Math.max(W.t0 + 2.5, stalkEnd - 1.2);
      }
    } else if (p.est && s.est) c = W.t0 + (timed ? s.a - S[0].a : 1.5 * k);
    else {
      const nb = s.span[0],
        pb = p.span[p.span.length - 1];
      if (timed) {
        c = byBeat(s.a);
        const ob = nb && OLD.find((o) => canon(o[0]) === canon(nb.id));
        if (ob && nb !== pb && canon(nb.id) !== 'stalk' && Math.abs(s.a - ob[1]) < 0.2) c = nb.t0;
        else
          for (const b of beats)
            if (Math.abs(b.t0 - c) < 0.12) {
              c = b.t0;
              break;
            }
      } else if (nb && nb !== pb) c = nb.t0;
      else c = pb ? pb.t1 : cuts[k - 1] + 2;
    }
    if (!Number.isFinite(c)) c = cuts[k - 1] + 2;
    cuts.push(clamp(c, cuts[k - 1] + 0.3, W.t1 - 0.3 * (S.length - k)));
  }
  cuts.push(W.t1);
  if (mode !== 'exact' && mode !== 'scene') {
    const po = findBeat(beats, 'pounce'),
      im = findBeat(beats, 'impact');
    if (po && im)
      for (let k = 1; k < S.length; k++)
        if (cuts[k] > po.t0 + 0.01 && cuts[k] < im.t0 + 0.5) {
          const owner =
            S[k].beats.some((b) => canon(b) === 'pounce') || !S[k - 1].beats.some((b) => canon(b) === 'pounce');
          const c = owner ? Math.max(cuts[k - 1] + 0.3, po.t0 - 0.2) : Math.min(cuts[k + 1] - 0.3, im.t1);
          warn(
            `cut into '${S[k].id}' moved from ${cuts[k].toFixed(2)} to ${c.toFixed(2)} to hold pounce and impact together`,
          );
          cuts[k] = c;
        }
  }
  const out = S.map((s, k) => ({
    id: s.id,
    beats: s.beats,
    t0: k ? snap(cuts[k]) : cuts[0],
    t1: k < S.length - 1 ? snap(cuts[k + 1]) : cuts[k + 1],
    establish: s.est,
    src: s.q,
    note: s.q.note,
    map: mode === 'film' ? byBeat : toScene,
    a0: timed ? (mode === 'film' ? byBeat(s.a) : toScene(s.a)) : cuts[k],
    a1: timed ? (mode === 'film' ? byBeat(s.b) : toScene(s.b)) : cuts[k + 1],
  }));
  let e = null;
  for (const s of out) {
    if (s.establish) e = s.t1;
    else break;
  }
  state.establish = e;
  return out;
}

const HZ = 30;
function sampleTrack(foxAt, ground) {
  const n = Math.ceil(20.5 * HZ) + 1,
    com = new Float32Array(n * 3),
    head = new Float32Array(n * 3),
    g = new Float32Array(n),
    top = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const e = foxAt(Math.min(20, i / HZ)),
      c = e.com || e.root,
      h = e.head || c;
    com.set(c, i * 3);
    head.set(h, i * 3);
    g[i] = ground(c[0], c[2]);
    top[i] = e.bounds?.max?.[1] ?? Math.max(c[1] + 0.2, h[1] + 0.12);
  }
  return { n, com, head, g, top };
}
function at(arr, t) {
  const n = arr.length / 3,
    f = clamp(t * HZ, 0, n - 1.001),
    i = f | 0,
    u = f - i,
    o = i * 3;
  return [mix(arr[o], arr[o + 3], u), mix(arr[o + 1], arr[o + 4], u), mix(arr[o + 2], arr[o + 5], u)];
}

export const moments = () => ({ ...(TIMELINE.moments?.() || {}), ...(state.moments || {}) });

export function cutFor(M, t0min = 0, t1max = 20) {
  const stop = M.stop ?? M.stalkEnd ?? 7,
    check = Number.isFinite(M.check) ? M.check : stop - 2.6,
    leave = M.firstStepAway ?? M.leave ?? 14;
  const lead = meta.cutLead ?? 4,
    tail = meta.cutTail ?? 3.7;
  return { t0: snap(clamp(check - lead, t0min, stop - 1)), t1: snap(clamp(leave + tail, leave + 1, t1max)) };
}

function findLeap(T) {
  const M = moments(),
    po = findBeat(state.beats, 'pounce'),
    im = findBeat(state.beats, 'impact');
  const gi = (t) => T.g[clamp(Math.round(t * HZ), 0, T.n - 1)],
    hi = (t) => at(T.com, t)[1] - gi(t);
  let impact = Number.isFinite(M.impact) ? M.impact : (im?.t0 ?? 10.75);
  if (im && Math.abs(im.t0 - impact) > 0.5) impact = im.t0;
  const lo = M.liftOff ?? M.launch;
  let launch = Number.isFinite(lo) && lo < impact - 0.15 && lo > impact - 2 ? lo : (po?.t0 ?? impact - 0.6);
  let apex = launch,
    best = -1e9,
    top = -1e9;
  for (let t = launch; t <= impact; t += 1 / HZ) {
    const h = hi(t);
    if (h > best) {
      best = h;
      apex = t;
    }
    top = Math.max(top, T.top[clamp(Math.round(t * HZ), 0, T.n - 1)] - gi(t));
  }
  const push =
    Number.isFinite(M.push) && M.push <= launch && M.push > launch - 0.8
      ? M.push
      : po && po.t0 <= launch && po.t0 > launch - 0.8
        ? po.t0
        : launch - 0.15;
  const from = at(T.com, launch),
    to = at(T.com, impact),
    coil = at(T.com, push - 0.1),
    land = at(T.com, impact + 0.2),
    d = [to[0] - from[0], 0, to[2] - from[2]],
    l = Math.hypot(d[0], d[2]);
  const cr = findBeat(state.beats, 'crouch');
  const shake = Array.isArray(M.shake)
    ? M.shake
    : Number.isFinite(M.shakeStart)
      ? [M.shakeStart, M.shakeStop ?? M.shakeEnd ?? M.shakeStart + 0.9]
      : [impact + 1.7, impact + 2.6];
  return {
    gather: M.gather ?? cr?.t0 ?? launch - 0.4,
    push,
    launch,
    apex,
    impact,
    clear: M.headClear ?? impact + 1.1,
    leave: M.firstStepAway ?? impact + 3.1,
    shake,
    check: M.check,
    stop: M.stop ?? M.stalkEnd,
    coil,
    land,
    from,
    to,
    peak: at(T.com, apex),
    height: best,
    top: Math.max(top, best + 0.2),
    length: l,
    dir: l > 0.05 ? [d[0] / l, 0, d[2] / l] : [1, 0, 0],
  };
}

function operate(s) {
  const T = state.track,
    q = s.src,
    dur = s.t1 - s.t0;
  const n = Math.max(2, Math.ceil(dur * HZ) + 1);
  const subj = (t) => {
    const c = at(T.com, t),
      g = T.g[clamp(Math.round(t * HZ), 0, T.n - 1)];
    return [c[0], g + 0.3 + 0.35 * clamp(c[1] - g - 0.3, -0.2, 1.2), c[2]];
  };
  const mean = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const p = subj(s.t0 + i / HZ);
    for (let k = 0; k < 3; k++) mean[k] += p[k] / n;
  }
  s.mean = mean;
  const LP = state.leap,
    mv = [LP.to[0] - BASE_IMPACT[0], 0, LP.to[2] - BASE_IMPACT[1]];
  s.shift = null;
  if (
    !s.establish &&
    q.pin !== false &&
    !q.camera &&
    Math.hypot(mv[0], mv[2]) > 0.35 &&
    s.t1 > LP.gather - 3 &&
    s.t0 < LP.leave + 1
  )
    s.shift = mv;
  const base = pose(s, s.t0 + dur / 2);
  const d = len(sub(base.target, base.position)),
    half = (Math.tan((base.fovY * Math.PI) / 360) * d * 16) / 9;
  s.width = 2 * half;
  const off = len(sub(base.target, mean));
  let k = q.follow;
  if (k === true) k = 0.8;
  if (k === false) k = 0;
  {
    const f = norm(sub(base.target, base.position)),
      m = norm(sub(mean, base.position));
    s.sees = dot(f, m) > Math.cos(Math.atan(Math.tan((base.fovY * Math.PI) / 360) * 1.6));
  }
  const fdist = len(sub(mean, base.position)),
    fhalf = (Math.tan((base.fovY * Math.PI) / 360) * fdist * 16) / 9;
  const holds = !s.establish && LP.impact > s.t0 && LP.impact < s.t1;
  s.leap = holds;
  const fixed = s.establish || q.camera || typeof q.target === 'function' || q.targetEnd || q.to?.target || q.keys;
  if (!Number.isFinite(k))
    k = fixed
      ? 0
      : off < Math.max(2.5, half * 1.2) && 2 * half < 30
        ? holds
          ? 0.6
          : 0.7
        : s.sees && 2 * fhalf < 30
          ? 0.3
          : 0;
  s.follow = k;
  s.hunt = !s.establish && (k > 0 || (off < Math.max(3, half * 1.3) && d < 80) || (s.sees && fdist < 80));
  const lag = q.lag ?? 0.45,
    w = 2 / Math.max(0.1, lag),
    dt = 1 / HZ;
  const ref = Number.isFinite(q.tRef)
    ? subj(s.map(q.tRef))
    : q.anchor === 'start'
      ? subj(s.t0)
      : q.anchor === 'mid'
        ? subj(s.t0 + dur / 2)
        : q.anchor === 'mean'
          ? mean
          : subj(clamp((s.a0 + s.a1) / 2, 0, 20));
  const tr = new Float32Array(n * 3),
    x = subj(s.t0),
    v = [0, 0, 0];
  const f0 = norm(sub(base.target, base.position)),
    c0 = base.position.map((p, i) => p + f0[i] * fdist);
  s.open = null;
  s.ride = null;
  if (holds && q.leapRoom !== false && !q.camera && !q.keys && k > 0 && 2 * fhalf < 8) {
    ride(s, n, tr, c0, f0, fdist, fhalf);
    s.track = tr;
    return;
  }
  if (k > 0) {
    const x0 = subj(s.t0 + 0.3);
    for (let c = 0; c < 3; c++) x[c] = mix(x[c], x0[c], 0.5);
    for (let i = 0; i < n; i++) {
      const t = s.t0 + i * dt,
        goal = subj(t + 0.15);
      for (let c = 0; c < 3; c++) {
        const acc = w * w * (goal[c] - x[c]) - 2 * w * v[c];
        v[c] += acc * dt;
        x[c] += v[c] * dt;
      }
      let o = [0, 1, 2].map((c) => (x[c] - ref[c]) * k * (c === 1 ? (q.followV ?? q.followY ?? 0.5) : 1));
      if (q.contain !== false && !s.establish) {
        const f = f0,
          r = norm([-f[2], 0, f[0]]);
        const rel = sub(subj(t), [c0[0] + o[0], c0[1] + o[1], c0[2] + o[2]]);
        const sx = dot(rel, r),
          lim = Math.max(0.1, fhalf * 0.78 - 0.45),
          ex = Math.abs(sx) - lim;
        if (ex > 0) {
          const push = Math.sign(sx) * ex;
          for (let c = 0; c < 3; c++) o[c] += r[c] * push;
        }
      }
      tr.set(o, i * 3);
    }
    smooth(tr, n, 6, 2);
  }
  s.track = tr;
  if (holds && q.leapRoom !== false && !q.camera) {
    const want = Math.max(LP.top + 0.1, q.leapTop ?? meta.leapTop ?? 0);
    const mid = (LP.launch + LP.impact) / 2,
      c = cameraOf(s, mid),
      f = norm(sub(c.target, c.position));
    const r = norm([-f[2], 0, f[0]]),
      up = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const ty = Math.tan((c.fovY * Math.PI) / 360),
      tx = (ty * 16) / 9;
    const P = [mix(LP.from[0], LP.to[0], 0.5), 0, mix(LP.from[2], LP.to[2], 0.5)],
      g = state.ground(P[0], P[2]);
    P[1] = g;
    const rel = sub(P, c.position),
      z = dot(rel, f);
    if (z > 1) {
      const y0 = dot(rel, up) / z,
        y1 = dot(sub([P[0], g + want, P[2]], c.position), up) / z;
      const xs = [LP.from, LP.to].map((p) => {
        const q2 = sub(p, c.position);
        return dot(q2, r) / dot(q2, f);
      });
      const x0 = Math.min(...xs) - 0.6 / z,
        x1 = Math.max(...xs) + 0.6 / z;
      const lo = Math.min(mix(-ty, y0 - 0.2 / z, 0.7), y0 - 0.12 / z),
        hi = Math.max(ty, y1 + 0.1 / z);
      const k2 = clamp(Math.max((hi - lo) / 2 / ty, (x1 - x0) / 2 / tx), 1, q.leapMax ?? meta.leapMax ?? 1.15);
      let dy = 0,
        dx = 0;
      if (y1 + 0.1 / z > ty) dy = Math.max(0, Math.max((lo + hi) / 2, y1 + 0.1 / z - ty * k2));
      if (x1 > tx * k2) dx = x1 - tx * k2;
      else if (x0 < -tx * k2) dx = x0 + tx * k2;
      if (k2 > 1.01 || dy > 1e-3 || dx)
        s.open = {
          k: k2,
          off: [0, 1, 2].map((i) => (up[i] * dy + r[i] * dx) * len(sub(c.target, c.position))),
          a: LP.launch - (q.leapLead ?? 0.9),
          b: LP.launch + 0.05,
          c: LP.impact + 0.35,
          d: LP.impact + 1.8,
        };
    }
  }
}

function smooth(tr, n, R, passes, S = 3) {
  const sm = new Float32Array(n * S);
  for (let pass = 0; pass < passes; pass++) {
    for (let i = 0; i < n; i++)
      for (let c = 0; c < S; c++) {
        let a = 0;
        for (let j = -R; j <= R; j++) a += tr[clamp(i + j, 0, n - 1) * S + c];
        sm[i * S + c] = a / (2 * R + 1);
      }
    tr.set(sm);
  }
}

function ride(s, n, tr, c0, f, z, half) {
  const T = state.track,
    q = s.src,
    LP = state.leap,
    dt = 1 / HZ;
  const r = norm([-f[2], 0, f[0]]),
    up = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const X = (p) => dot(sub(p, c0), r),
    Y = (p) => dot(sub(p, c0), up);
  const G = (p) => [p[0], state.ground(p[0], p[2]), p[2]];
  const W = 2 * half,
    H = (W * 9) / 16;
  const xc = X(LP.coil),
    xl = X(LP.land),
    sg = xl >= xc ? 1 : -1,
    span = Math.abs(xl - xc);
  const g0 = Y(G(LP.coil)),
    g1 = Y(G(LP.land));
  const want = Math.max(LP.top + 0.08, q.leapTop ?? meta.leapTop ?? 0);
  const gA = Y(G(LP.peak)),
    topY = Y([LP.peak[0], state.ground(LP.peak[0], LP.peak[2]) + want, LP.peak[2]]);
  const floor0 = clamp((g0 + H / 2) / H, 0.1, 0.4),
    head = 0.07;
  const kMax = q.leapMax ?? meta.leapMax ?? 1.15;
  const need = (topY - gA) / (1 - head - 0.06) / H;
  const kz = clamp(need, 1, kMax),
    H2 = H * kz;
  const y0 = g0 - floor0 * H + H / 2,
    y1 = g1 - floor0 * H + H / 2;
  const yA = Math.max(g0 - floor0 * H + H2 / 2, topY + head * H2 - H2 / 2);
  const lead = q.leapFrom ?? 0.15,
    trail = q.leapTo ?? 0.12;
  const xa = xc + sg * Math.min(lead * W, span * 0.5 + 0.05 * W);
  const xb = xa + sg * Math.max(0, span - (xa - xc) * sg - trail * W);
  let xr = 0,
    gr = 0,
    m = 0;
  for (let t = Math.min(LP.shake[0], s.t1); t <= Math.min(LP.leave, s.t1) + 1e-3; t += 0.1) {
    const p = at(T.com, t);
    xr += X(p);
    gr += Y(G(p));
    m++;
  }
  xr /= m;
  gr /= m;
  const xrest = mix(xb, xr, 0.8),
    yrest = gr - floor0 * H + H / 2;
  const tA = Math.max(s.t0, LP.push - (q.leapLead ?? 0.35)),
    tB = LP.impact + 0.3;
  const rA = LP.clear - 0.2,
    rB = Math.max(rA + 0.8, Math.min(LP.shake[1], rA + 1.6));
  const uA = LP.push - 0.7,
    uB = LP.apex - 0.03,
    dA = LP.apex - 0.02,
    dB = LP.impact + 0.12,
    dC = LP.impact + 1.0;
  const E = (a, b, t) => ease(clamp((t - a) / Math.max(1e-3, b - a), 0, 1));
  const pre = new Float32Array(n),
    zoom = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = s.t0 + i * dt;
    pre[i] = (X(at(T.com, Math.min(t, LP.push))) - xc) * s.follow;
  }
  smooth(pre, n, 10, 2, 1);
  const zA = LP.push - 0.9,
    zB = LP.push,
    zC = LP.impact + 0.3,
    zD = Math.max(zC + 1, Math.min(LP.shake[0] + 0.3, zC + 2.2));
  for (let i = 0; i < n; i++) {
    const t = s.t0 + i * dt;
    let x = mix(xa + pre[i] * (1 - E(tA - 1, tA, t)), xb, E(tA, tB, t));
    x = mix(x, xrest, E(rA, rB, t));
    const lift = (zoom[i] = mix(1, kz, E(zA, zB, t) * (1 - E(zC, zD, t)))) - 1,
      hold = lift * H * (0.5 - floor0);
    const base = (t < dA ? y0 : y1) + hold,
      top = Math.max(yA, base),
      mid = mix(y1 + hold, top, 0.25);
    let y = t < dA ? mix(base, top, E(uA, uB, t)) : t < dB ? mix(top, mid, E(dA, dB, t)) : mix(mid, base, E(dB, dC, t));
    y = mix(y, yrest + hold, E(rA, rB, t));
    const fx = X(at(T.com, t)),
      lim = Math.max(0.1, half - 0.6);
    if (fx - x > lim) x = fx - lim;
    else if (x - fx > lim) x = fx + lim;
    for (let c = 0; c < 3; c++) tr[i * 3 + c] = r[c] * x + up[c] * y;
  }
  smooth(tr, n, 3, 2);
  s.ride = { zoom, k: kz, pan: Math.abs(xb - xa), rise: yA - y0 };
}

const BASE_IMPACT = meta.impactAt || [-0.24, 0.15];
const val = (v, t, s) => (typeof v === 'function' ? v(t, s) : v);
function pose(s, t) {
  const c = pose0(s, t);
  if (s.shift) for (const k of ['position', 'target']) c[k] = [c[k][0] + s.shift[0], c[k][1], c[k][2] + s.shift[2]];
  return c;
}
function pose0(s, t) {
  const q = s.src,
    u0 = clamp((t - s.t0) / Math.max(1e-3, s.t1 - s.t0), 0, 1),
    u = q.ease === 'linear' ? u0 : q.ease === 'inout' ? ease(u0) : mix(u0, ease(u0), 0.5);
  if (q.keys?.length) {
    const K = q.keys,
      kt = (k) => (k.u != null ? k.u : k.t != null ? (k.t - (q.t0 ?? 0)) / ((q.t1 ?? 1) - (q.t0 ?? 0)) : 0);
    let i = 0;
    while (i < K.length - 2 && u0 > kt(K[i + 1])) i++;
    const A = K[i],
      B = K[Math.min(K.length - 1, i + 1)],
      w = ease(clamp((u0 - kt(A)) / Math.max(1e-4, kt(B) - kt(A)), 0, 1));
    const fa = fovDeg(A.fovY ?? q.fovY),
      fb = fovDeg(B.fovY ?? q.fovY);
    return {
      position: mix3(vec3(A.position), vec3(B.position), w),
      target: mix3(vec3(A.target), vec3(B.target), w),
      fovY: mix(fa, fb, w),
    };
  }
  const p0 = vec3(val(q.position, t, s)) || [0, 1, 12],
    g0 = vec3(val(q.target, t, s)) || s.mean || [0, 0.3, 0];
  const to = q.to || q.end || {};
  const p1 = vec3(q.positionEnd ?? q.position2 ?? q.endPosition ?? to.position),
    g1 = vec3(q.targetEnd ?? q.target2 ?? q.endTarget ?? to.target);
  const f0 =
    q.fovY != null
      ? fovDeg(val(q.fovY, t, s))
      : q.focalMm
        ? (360 / Math.PI) * Math.atan(SENSOR_HEIGHT_MM / 2 / q.focalMm)
        : 20;
  const f1 = q.fovYEnd ?? to.fovY;
  return {
    position: p1 ? mix3(p0, p1, u) : p0.slice(),
    target: g1 ? mix3(g0, g1, u) : g0.slice(),
    fovY: f1 ? mix(f0, fovDeg(f1), u) : f0,
  };
}

export function shotIndex(t) {
  const S = state.shots;
  let i = 0;
  while (i < S.length - 1 && t >= S[i + 1].t0 - 1e-7) i++;
  return i;
}
export const shotAt = (t) => state.shots[shotIndex(t)];

export function cameraOf(s, t) {
  const q = s.src,
    T = state.track;
  let c = pose(s, t);
  if (s.track && s.follow > 0) {
    const o = at(s.track, t - s.t0);
    c.target = [c.target[0] + o[0], c.target[1] + o[1], c.target[2] + o[2]];
    if (q.dolly) c.position = [c.position[0] + o[0] * q.dolly, c.position[1], c.position[2] + o[2] * q.dolly];
  }
  if (s.ride && s.ride.k > 1.001) {
    const Z = s.ride.zoom,
      fi = clamp((t - s.t0) * HZ, 0, Z.length - 1.001),
      i = fi | 0;
    c.fovY = (360 / Math.PI) * Math.atan(Math.tan((c.fovY * Math.PI) / 360) * mix(Z[i], Z[i + 1], fi - i));
  }
  if (s.open) {
    const O = s.open,
      w = ease(clamp((t - O.a) / (O.b - O.a), 0, 1)) * (1 - ease(clamp((t - O.c) / (O.d - O.c), 0, 1)));
    if (w > 0) {
      c.target = c.target.map((v, i) => v + O.off[i] * w);
      c.fovY = (360 / Math.PI) * Math.atan(Math.tan((c.fovY * Math.PI) / 360) * mix(1, O.k, w));
    }
  }
  const env = {
    shot: s,
    leap: state.leap,
    world: state.world,
    u: clamp((t - s.t0) / (s.t1 - s.t0), 0, 1),
    fox: (tt) => at(T.com, tt ?? t),
    head: (tt) => at(T.head, tt ?? t),
    ground: state.ground,
    base: c,
  };
  if (typeof q.camera === 'function') c = { ...c, ...q.camera(t, s, env) };
  if (state.hook) {
    const r = state.hook(c, t, s, env);
    if (r) c = { ...c, ...r };
  }
  c.fovY = fovDeg(c.fovY);
  if (q.clampGround !== false) {
    const g = state.ground(c.position[0], c.position[2]) + 0.15;
    if (c.position[1] < g) c.position = [c.position[0], g, c.position[2]];
  }
  const f = sub(c.target, c.position),
    d = len(f) || 1,
    fw = f.map((v) => v / d);
  let focus = c.focusDist ?? c.focusDistance ?? q.focusDist ?? q.focusDistance;
  if (!(focus > 0)) {
    focus = d;
    if ((s.hunt || (s.establish && s.sees && len(sub(at(T.com, t), c.position)) < 60)) && T) {
      const h = at(T.head, t),
        m = at(T.com, t),
        z = dot(sub(mix3(m, h, 0.6), c.position), fw);
      if (z > 0.3) focus = z;
    }
  }
  const focalMm = SENSOR_HEIGHT_MM / 2 / Math.tan((c.fovY * Math.PI) / 360);
  const fStop = +(c.fStop ?? q.fStop) || (s.establish ? 11 : 4);
  return {
    position: c.position,
    target: c.target,
    fovY: c.fovY,
    focalMm,
    fStop,
    focusDist: focus,
    sensorHeightMm: SENSOR_HEIGHT_MM,
    frameWidth: (2 * Math.tan((c.fovY * Math.PI) / 360) * focus * 16) / 9,
    shotId: s.id,
    ev: c.ev ?? q.ev ?? 0,
    explicitStop: +(c.fStop ?? q.fStop) > 0,
    ...(c.up || q.up ? { up: c.up || q.up } : {}),
  };
}

export function authoredCamera(t) {
  if (!state.shots.length) setupCamera({});
  return cameraOf(shotAt(t), t);
}

const guessFox = (t) => {
  if (t < 7) {
    const x = t < 4.4 ? -2.2 - (4.4 - t) * 1.6 : mix(-2.2, -1.6, (t - 4.4) / 2.6);
    return { com: [x, 0.3, (x + 1.6) * 0.25] };
  }
  if (t < 10.1) return { com: [-1.6, 0.25, 0] };
  if (t < 10.75)
    return { com: [mix(-1.6, -0.2, (t - 10.1) / 0.65), 0.25 + 0.6 * Math.sin(((t - 10.1) / 0.65) * 3.14), 0.1] };
  const u = Math.max(0, t - 14) * 1.5;
  return { com: [-0.4 - u, 0.25, 0.3 - u * 0.75] };
};

export function setupCamera({ src, clock, foxAt, ground, beats, hook, window, world, moments } = {}) {
  if (moments) state.moments = moments;
  if (world) state.world = world;
  if (src) state.src = src;
  if (clock) state.clock = clock;
  if (ground) state.ground = ground;
  if (beats?.length) state.beats = beats;
  if (hook !== undefined) state.hook = hook;
  if (window) state.window = { ...window };
  if (foxAt) state.foxAt = foxAt;
  state.track = sampleTrack(state.foxAt || guessFox, state.ground);
  state.leap = findLeap(state.track);
  state.shots = plan(state.src || (LAYOUT_SHOTS.length ? LAYOUT_SHOTS : FALLBACK), state.beats, state.clock);
  for (const s of state.shots) operate(s);
  return state.shots;
}
export const foxAt = (t) => at(state.track.com, t);
export const leap = () => state.leap;
