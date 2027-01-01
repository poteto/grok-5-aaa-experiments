const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const hash = (i) => {
  let x = Math.imul((i | 0) ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
};
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export function track(ev) {
  const HZ = 60,
    C = new Map();
  const get = (i) => {
    let s = C.get(i);
    if (!s) {
      const e = ev(i / HZ) || {};
      const nose = [...(e.nose || e.head || e.com || [0, 0, 0])];
      s = {
        nose,
        fwd: norm(e.headFwd || e.fwd || [1, 0, 0]),
        head: [...(e.head || nose)],
        com: [...(e.com || nose)],
        shake: e.shake || 0,
      };
      C.set(i, s);
    }
    return s;
  };
  const at = (k, t) => {
    const f = t * HZ,
      i = Math.floor(f),
      u = f - i,
      a = get(i)[k],
      b = get(i + 1)[k];
    return [mix(a[0], b[0], u), mix(a[1], b[1], u), mix(a[2], b[2], u)];
  };
  const vel = (t, h = 0.04) => sub(at('nose', t + h), at('nose', t - h)).map((v) => v / (2 * h));
  return { at, vel, shake: (t) => get(Math.round(t * HZ)).shake };
}

export const PLAN = [
  {
    shot: 'listen',
    beat: 'stop',
    at: 0.83,
    win: 0.02,
    emit: 0.34,
    life: 0.42,
    gain: 1.0,
    size: 1.05,
    reach: 0.95,
    lift: 0.14,
    across: 0.92,
    seed: 3,
  },
  {
    shot: 'catch',
    beat: 'leave',
    at: -0.02,
    win: 0.02,
    emit: 0.3,
    life: 0.38,
    gain: 0.85,
    size: 0.9,
    reach: 1.1,
    spread: 0.85,
    lift: 0.13,
    curl: 0.6,
    rise: 0.5,
    across: 0.85,
    carry: 1.0,
    walk: 1,
  },
];

export function windows(shots, L) {
  const out = {};
  const find = (re) => shots.find((s) => re.test(String(s.id).toLowerCase()));
  const hold = (t) => shots.find((s) => t >= s.t0 && t < s.t1);
  const li = find(/listen/),
    ca = find(/catch|shake|emerge/);
  const a = li || hold(L.stop + 0.9),
    b = ca || hold(L.shake[1]);
  if (a) out.listen = li ? [a.t0, a.t1] : [Math.max(a.t0, L.stop), Math.min(a.t1, L.push)];
  if (b) out.catch = ca ? [b.t0, b.t1] : [Math.max(b.t0, L.clear - 0.1), b.t1];
  return out;
}

export function schedule(T, L, W, ground, plan = PLAN) {
  const beats = {
    stop: L.stop,
    gather: L.gather,
    clear: L.clear,
    shake: L.shake[0],
    shakeEnd: L.shake[1],
    leave: L.leave,
  };
  const E = [];
  plan.forEach((e, i) => {
    const w = W[e.shot];
    if (!w) return;
    const t0 = beats[e.beat] + e.at;
    let best = t0,
      bs = -1e9;
    for (let o = -e.win; o <= e.win + 1e-6; o += 1 / 60) {
      const t = t0 + o;
      if (t < w[0] - 0.3 || t > w[1] - 0.3) continue;
      let sc = 0;
      for (let k = 0; k <= 4; k++) {
        const s = t + (e.emit * k) / 4,
          p = T.at('nose', s);
        sc += (p[1] - ground(p[0], p[2])) * 4 - len(T.vel(s)) * 0.6;
      }
      sc = sc / 5 - Math.abs(o) * 1.5;
      if (sc > bs) {
        bs = sc;
        best = t;
      }
    }
    if (bs === -1e9) return;
    E.push({ ...e, t: best, from: w[0], end: Math.min(w[1], best + e.emit + e.life * 0.7), i });
  });
  return E;
}

export const NS = 16;
export const NW = 5,
  NWN = 5;

export function release(e, T, o) {
  const r = (k) => hash(e.i * 131 + k * 7 + (o.seed || 1) * 977 + (e.seed || 0) * 31);
  const S = e.size * o.size;
  const mid = e.t + e.emit * 0.5;
  let F = [0, 0, 0];
  for (let k = 0; k <= 4; k++) F = add(F, norm(T.at('fwd', e.t + (e.emit * k) / 4)));
  F = norm(F);
  const aim = (f, t) => {
    let H = norm([f[0], 0, f[2]]);
    if (o.view) {
      const v = norm([o.view[0], 0, o.view[2]]),
        side = [-v[2], 0, v[0]];
      const across = dot(H, side),
        along = dot(H, v);
      const want = e.across ?? o.across ?? 0.6;
      if (Math.abs(across) < want) {
        const sg =
          Math.abs(across) > 0.08 ? Math.sign(across) : dot(sub(T.at('nose', t), T.at('com', t)), side) >= 0 ? 1 : -1;
        H = norm(
          add(
            side.map((x) => x * sg * want),
            v,
            Math.sign(along || 1) * Math.sqrt(1 - want * want),
          ),
        );
      }
    }
    const pitch = clamp(f[1] * 0.4, -0.18, 0.2) + (e.lift || 0);
    return norm([H[0], pitch, H[2]]);
  };
  const D = aim(F, mid);
  const side = norm(cross(D, [0, 1, 0])),
    up = cross(side, D);
  const fan = o.view ? norm(cross(norm(o.view), D)) : up;
  const fanU = fan[1] < 0 ? fan.map((x) => -x) : fan,
    fanV = norm(cross(D, fanU));
  const src = (u) => {
    const tb = e.t + u * e.emit;
    const v = e.walk ? T.vel(tb + 0.12, 0.12) : T.vel(tb),
      sp = len(v),
      vm = 1.2;
    const f = norm(T.at('fwd', tb));
    return {
      tb,
      u,
      org: add(T.at('nose', tb), f, 0.002),
      vi: sp > vm ? v.map((x) => (x * vm) / sp) : v,
      dir: norm(add(D, aim(f, tb), 0.6)),
    };
  };
  const ph = r(1) * 6.28,
    ph2 = r(2) * 6.28,
    sw = r(3) < 0.5 ? -1 : 1;
  const flow = (u) => (0.35 + 0.65 * ss(0.0, 0.2, u)) * (1 - 0.45 * ss(0.75, 1.15, u));
  const P = [];
  for (let k = 0; k < NS; k++) {
    const u = k / (NS - 1);
    P.push({
      ...src(u),
      push: mix(1.0, 0.6, ss(0.3, 1, u)),
      amt: flow(u) * (0.85 + 0.3 * (0.5 + 0.5 * Math.sin(u * 17 + ph))),
      life: e.life * mix(1.0, 0.6, ss(0.3, 1, u)),
      jit: 0.9 + 0.25 * (0.5 + 0.5 * Math.sin(u * 19 + ph2)),
    });
  }
  const Wp = [];
  const lay = [
    [0.05, 0.4, 0.2, 1],
    [0.15, -0.3, -0.3, -1],
    [0.25, 0.12, -0.4, 1],
    [0.4, -0.38, 0.3, -1],
    [0.5, 0.36, 0.4, 1],
  ];
  for (let k = 0; k < NW; k++) {
    const [u, a, b] = lay[k];
    const A = a + (r(20 + k) - 0.5) * 0.2;
    const ln = (0.14 + 0.08 * r(40 + k)) / e.emit,
      nodes = [];
    for (let j = 0; j < NWN; j++) nodes.push(src(Math.min(1, u + (ln * j) / (NWN - 1))));
    Wp.push({
      ...nodes[0],
      nodes,
      off: add(
        fanU.map((x) => x * A),
        fanV,
        b,
      ),
      ph: r(30 + k) * 6.28,
      push: 0.95 + 0.2 * r(50 + k),
      amt: 0.5 + 0.25 * r(60 + k),
      life: e.life * mix(1.1, 0.7, u),
    });
  }
  const p0 = T.at('nose', e.t);
  let wind = o.wind || [0, 0, 0];
  const back = dot(wind, D);
  if (back < 0) wind = add(wind, D, -back);
  return { ...e, S, D, fanU, fanV, P, Wp, p0, ph, ph2, sw, seed: r(99) * 10, gy: o.ground(p0[0], p0[2]), wind, T };
}

export function sample(q, t, K) {
  const age = t - q.t;
  if (age <= 0 || t >= q.end || t < q.from) return null;
  const S = q.S;
  const fadeEnd = 1 - ss(q.end - 0.12, q.end, t);
  const reach = 0.2 * S * q.reach * K.reach;
  const travel = (push, a) => (reach * push * (1 - Math.exp(-a / 0.3))) / 0.74;
  const carry = (p, a, push = p.push) => {
    const d = travel(push, a);
    let x = add(p.org, p.dir, d);
    const ct = q.walk ? 0.6 : 0.12,
      cv = (q.carry || 0.25) * ct * (1 - Math.exp(-a / ct));
    x[0] += p.vi[0] * cv;
    x[2] += p.vi[2] * cv;
    x[1] += K.rise * (q.rise || 1) * 0.05 * S * Math.pow(Math.max(0, a - 0.05), 1.3);
    x = add(x, q.wind, Math.max(0, a - 0.15 * (1 - Math.exp(-a / 0.15))) * K.wind);
    const c = K.curl * (q.curl || 1) * 0.07 * d * ss(0.03, 0.35, a);
    x = add(x, q.fanU, Math.sin(q.ph + p.u * 9 + a * 4 * q.sw) * c);
    x = add(x, q.fanV, Math.cos(q.ph2 + p.u * 7 + a * 3) * c);
    return { x, d };
  };
  const radius = (d, a) => {
    const g = (K.spread || 0.3) * (q.spread || 1) * d,
      cap = 0.07 * S;
    return 0.011 * S + g / Math.sqrt(1 + (g / cap) * (g / cap)) + 0.005 * S * a;
  };
  const thin = (d) => Math.exp(-d / (0.12 * S * (K.fall || 1)));
  const floor = (x, rad) => {
    if (x[1] < q.gy + rad * 0.4) x[1] = q.gy + rad * 0.4;
    return x;
  };
  const spine = [];
  for (const p of q.P) {
    const a = t - p.tb;
    if (a < 0) {
      const f = norm(q.T.at('fwd', t));
      spine.push({
        x: add(q.T.at('nose', t), f, 0.002),
        rad: 0.01 * S,
        w: p.amt * q.gain * fadeEnd,
        lf: 0,
        a: 0,
        m: age,
      });
      break;
    }
    const { x, d } = carry(p, a);
    const rad = radius(d, a) * p.jit,
      lf = Math.min(1, a / p.life);
    const w = p.amt * thin(d) * (1 - ss(0.3, 0.95, lf)) * fadeEnd * q.gain;
    spine.push({ x: floor(x, rad), rad, w, lf, a, m: p.u * q.emit });
  }
  const wisps = [];
  for (const p of q.Wp) {
    if (t - p.tb <= 0.03) continue;
    const pts = [];
    for (let j = 0; j < NWN; j++) {
      const s = j / (NWN - 1),
        nd = p.nodes[j],
        a = Math.max(0, t - nd.tb);
      const { x, d } = carry(nd, a, p.push);
      const lf = Math.min(1, a / p.life);
      const g = Math.min(d, 0.16 * S) * (0.5 + 0.5 * K.curl);
      let y = add(x, p.off, g * 0.4);
      const an = p.ph + a * 7;
      const c = 0.1 * d * K.curl;
      y = add(y, q.fanU, Math.sin(an) * c);
      y = add(y, q.D, -Math.abs(Math.cos(an)) * c * 0.5);
      const w =
        p.amt *
        thin(d) *
        ss(0.03, 0.12, a) *
        (1 - ss(0.4, 1, lf)) *
        Math.sin(Math.PI * (0.12 + 0.8 * s)) *
        fadeEnd *
        q.gain *
        1.3;
      pts.push({ x: floor(y, 0.006), rad: 0.005 * S + 0.07 * d, w, lf, m: nd.u * q.emit });
    }
    if (pts.some((v) => v.w > 0.01)) wisps.push(pts);
  }
  if (!spine.some((s) => s.w > 0.01) && !wisps.length) return null;
  return { q, age, spine, wisps };
}
